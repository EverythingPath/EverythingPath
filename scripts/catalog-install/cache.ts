import { randomUUID } from 'node:crypto';
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  CatalogInstallError,
  checkFileHashes,
  inspectRelease,
  readCatalogLock,
  type CatalogLock,
  type ReleaseFiles,
} from './lock.ts';

type Environment = Readonly<Record<string, string | undefined>>;
type Options = { root: string; environment: Environment };

function paths(directory: string, name = 'release') {
  return {
    artifact: join(directory, name + '.json'),
    report: join(directory, name + '.scope.json'),
  };
}

// Equivalent JSON can have different bytes. Preserve each immutable pair.
function releaseKey(lock: CatalogLock) {
  return [
    lock.artifactFingerprint,
    lock.artifact.sha256,
    lock.report.sha256,
  ].join('/');
}

function cachePaths(environment: Environment, lock: CatalogLock) {
  if (environment.EP_CATALOG_CACHE?.trim() === '')
    throw new CatalogInstallError(
      'Set EP_CATALOG_CACHE to a private cache directory or unset it.',
    );
  const cache =
    environment.EP_CATALOG_CACHE ??
    join(homedir(), '.cache', 'everythingpath', 'releases');
  return paths(join(cache, releaseKey(lock)));
}

async function readPair(pair: ReturnType<typeof paths>) {
  return {
    artifact: await readFile(pair.artifact),
    report: await readFile(pair.report),
  };
}

async function writeAtomic(path: string, bytes: Buffer | string) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  try {
    await writeFile(temporary, bytes, { mode: 0o600, flag: 'wx' });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function savePair(pair: ReturnType<typeof paths>, files: ReleaseFiles) {
  await writeAtomic(pair.artifact, files.artifact);
  await writeAtomic(pair.report, files.report);
}

export async function localPair(path: string) {
  if (
    !path.endsWith('.json') ||
    path.endsWith('.scope.json') ||
    path.includes('://')
  )
    throw new CatalogInstallError(
      'Supply a trusted local release JSON file and keep its .scope.json file beside it.',
    );
  return readPair({
    artifact: path,
    report: path.slice(0, -5) + '.scope.json',
  });
}

/** Only an explicit operator command can change the lock. Never deploy from here. */
export async function updateCatalog({
  root,
  environment,
  path,
}: Options & { path: string }) {
  const files = await localPair(path);
  const { lock } = await inspectRelease(files);
  await savePair(cachePaths(environment, lock), files);
  await writeAtomic(
    join(root, 'catalog.lock.json'),
    JSON.stringify(lock, null, 2) + '\n',
  );
  return lock;
}

async function download(url: URL, token: string | undefined, expected: number) {
  const response = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    redirect: 'error',
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok || !response.body)
    throw new CatalogInstallError(
      'Could not fetch the pinned release. Check the private source and access token.',
    );
  const reader = response.body.getReader();
  const bytes = Buffer.alloc(expected);
  let length = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (length + value.byteLength > expected) {
      await reader.cancel();
      throw new CatalogInstallError('The download exceeds its locked size.');
    }
    bytes.set(value, length);
    length += value.byteLength;
  }
  return bytes.subarray(0, length);
}

async function fromSource(environment: Environment, lock: CatalogLock) {
  const source = environment.EP_CATALOG_SOURCE;
  if (!source)
    throw new CatalogInstallError(
      'Missing locked release. Run pnpm catalog:fetch /path/to/release.json or set EP_CATALOG_SOURCE.',
    );
  if (!source.includes('://'))
    return readPair(paths(join(source, releaseKey(lock))));
  const base = new URL(source);
  if (
    base.protocol !== 'https:' ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  )
    throw new CatalogInstallError(
      'Use a private directory or an HTTPS base URL without credentials or query parameters.',
    );
  base.pathname = base.pathname.replace(/\/?$/, '/') + releaseKey(lock) + '/';
  const token = environment.EP_CATALOG_TOKEN;
  return {
    artifact: await download(
      new URL('release.json', base),
      token,
      lock.artifact.bytes,
    ),
    report: await download(
      new URL('release.scope.json', base),
      token,
      lock.report.bytes,
    ),
  };
}

function missing(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

/** Offline inspection must never populate the cache or fall back to a server. */
export async function inspectCachedPair(
  environment: Environment,
  lock: CatalogLock,
) {
  const files = await readPair(cachePaths(environment, lock)).catch(
    (error: unknown) => {
      if (!missing(error)) throw error;
      return undefined;
    },
  );
  return files && inspectRelease(files, lock);
}

export async function fetchCatalog({
  root,
  environment,
  path,
}: Options & { path?: string }) {
  const expected = await readCatalogLock(root);
  const pair = cachePaths(environment, expected);
  const cached = path
    ? undefined
    : await readPair(pair).catch((error: unknown) => {
        if (!missing(error)) throw error;
        return undefined;
      });
  const files =
    cached ??
    (await (path ? localPair(path) : fromSource(environment, expected)));
  const result = await inspectRelease(files, expected);
  if (!cached) await savePair(pair, files);
  return { ...result, files };
}

/** Preserve a prior trial and refuse a silent content change, even after an interrupted migration. */
export async function stageCatalog({
  root,
  environment,
  directory,
}: Options & { directory: string }) {
  const { lock, files, characters } = await fetchCatalog({ root, environment });
  const folder = join(directory, 'release');
  const name = `release-${lock.releaseNumber}`;
  const destination = paths(folder, name);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  for (const file of await readdir(folder)) {
    if (
      /^release-\d+(?:\.scope)?\.json$/.test(file) &&
      !file.startsWith(name + '.')
    )
      throw new CatalogInstallError(
        'The trial uses a different catalog release number.',
      );
  }
  const absent: (keyof ReleaseFiles)[] = [];
  for (const key of ['artifact', 'report'] as const) {
    const prior = await readFile(destination[key]).catch((error: unknown) => {
      if (!missing(error)) throw error;
      return undefined;
    });
    if (prior && !prior.equals(files[key]))
      throw new CatalogInstallError(
        'The trial contains different release files. Keep the trial or start a fresh one.',
      );
    if (!prior) absent.push(key);
  }
  for (const key of absent) await writeAtomic(destination[key], files[key]);
  return {
    artifact: destination.artifact,
    releaseNumber: lock.releaseNumber,
    calculation: lock.calculation,
    characters,
  };
}

export async function checkSavedCatalog(
  root: string,
  directory: string,
  releaseNumber: number,
) {
  const lock = await readCatalogLock(root);
  if (lock.releaseNumber !== releaseNumber)
    throw new CatalogInstallError(
      'The trial uses a different catalog release number.',
    );
  const previous = await readPair(
    paths(join(directory, 'release'), `release-${releaseNumber}`),
  );
  checkFileHashes(previous, lock);
}

export function installDiagnostic(error: unknown) {
  return error instanceof CatalogInstallError
    ? error.message
    : 'Could not load catalog files. Check the file paths, access permissions and private source.';
}
