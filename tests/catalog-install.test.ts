// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  checkSavedCatalog,
  fetchCatalog,
  inspectCachedPair,
  installDiagnostic,
  localPair,
  stageCatalog,
  updateCatalog,
} from '../scripts/catalog-install/cache';
import {
  inspectUpgrade,
  readCatalogLock,
} from '../scripts/catalog-install/lock';
import { catalogRuntimeCompatibility } from '../src/lib/catalog/runtime-compatibility';
import {
  releaseByteCount,
  releaseFingerprint,
  releaseInputCategories,
} from '../src/lib/catalog/release-schema';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'catalog-install-'));
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(root, { recursive: true, force: true });
});

function options() {
  return {
    root,
    path: join(root, 'release-7.json'),
    environment: { EP_CATALOG_CACHE: join(root, 'cache') },
  };
}

const partyScopes = [
  'campaign-party-v1',
  'campaign-party-v2',
  'campaign-party-v3',
  'campaign-party-v4',
];
const partyIds = [...Array.from({ length: 13 }, (_, i) => String(i + 1)), '4c'];

it('keeps the committed catalog lock compatible with the running calculator', async () => {
  const lock = await readCatalogLock(process.cwd());
  expect(partyScopes).toContain(lock.scope);
  expect(lock.calculation).toBe(catalogRuntimeCompatibility.calculation);
  expect(lock.schema).toBe(catalogRuntimeCompatibility.schema);
});

/** A real manifest and batch for a tiny test scope. No importers or private source data. */
async function fixture({
  status = 'QUALIFIED',
  scope = 'campaign-party-v1',
  ids = partyIds,
  calculation = String(catalogRuntimeCompatibility.calculation),
  comparison = false,
} = {}) {
  const binding = { version: scope };
  const qualification = {
    status,
    findings: [],
    counts: { failed: 0 },
    characters: ids.map((id) => ({ id, served: true, failing: [] })),
  };
  const rows = [{ subject: 'row', outcome: 'included', key: 'test/example' }];
  const batch = [
    {
      kind: 'report',
      key: 'content:scope',
      payload: { binding, qualification },
    },
    { kind: 'report', key: 'content:scope:0', payload: rows },
  ];
  const batches = [
    {
      fingerprint: await releaseFingerprint(batch),
      rowCount: batch.length,
      byteCount: releaseByteCount(batch),
    },
  ];
  const inputs = Object.fromEntries(
    releaseInputCategories.map((key) => [key, '0'.repeat(64)]),
  );
  const compatibility = { ...catalogRuntimeCompatibility, calculation };
  const baseRelease = comparison
    ? { releaseNumber: 6, artifactFingerprint: '1'.repeat(64) }
    : null;
  const body = {
    formatVersion: 1,
    releaseNumber: 7,
    inputs,
    compatibility,
    baseRelease,
    batches,
    inputFingerprint: await releaseFingerprint({
      inputs,
      compatibility,
      baseRelease,
    }),
    outputFingerprint: await releaseFingerprint(batches),
  };
  const artifactFingerprint = await releaseFingerprint(body);
  const artifact = {
    manifest: { ...body, artifactFingerprint },
    batches: [batch],
  };
  const report = {
    binding,
    qualification,
    release: { artifactFingerprint, coverageComplete: true },
    rows,
  };
  await writeFile(options().path, JSON.stringify(artifact));
  const reportPath = join(root, 'release-7.scope.json');
  await writeFile(reportPath, JSON.stringify(report));
  return { artifact, report, reportPath };
}

it.each(partyScopes)(
  'accepts qualified installs and upgrades for %s',
  async (scope) => {
    await fixture({ scope });
    const lock = await updateCatalog(options());
    expect(lock.scope).toBe(scope);
    expect(await readCatalogLock(root)).toEqual(lock);
    expect((await fetchCatalog(options())).characters).toEqual(partyIds);

    const { artifact } = await fixture({ scope, comparison: true });
    const upgrade = await inspectUpgrade(
      await localPair(options().path),
      '1'.repeat(64),
    );
    expect(upgrade.artifactFingerprint).toBe(
      artifact.manifest.artifactFingerprint,
    );
  },
);

it.each([
  { scope: 'campaign-party-v0' },
  { scope: 'campaign-party-v5' },
  { scope: 'campaign-party-v02' },
  { scope: 'campaign-party-v4-preview' },
  { scope: 'campaign-party-v2', status: 'FAILED' },
  { scope: 'campaign-party-v3', ids: partyIds.slice(0, -1) },
  { scope: 'campaign-party-v4', ids: [...partyIds.slice(0, -1), '4'] },
  { scope: 'campaign-party-v4', ids: [...partyIds.slice(0, -1), '14'] },
])('rejects invalid party installs and upgrades %o', async (changes) => {
  await fixture(changes);
  await expect(updateCatalog(options())).rejects.toThrow(
    /QUALIFIED|does not match/,
  );
  await fixture({ ...changes, comparison: true });
  await expect(
    inspectUpgrade(await localPair(options().path), '1'.repeat(64)),
  ).rejects.toThrow(/"binding"|"qualification"|does not match/);
});

it('requires the lock, report and artifact to agree even between supported scopes', async () => {
  const { reportPath, report } = await fixture({ scope: 'campaign-party-v4' });
  const lock = await updateCatalog(options());
  await writeFile(
    join(root, 'catalog.lock.json'),
    JSON.stringify({ ...lock, scope: 'campaign-party-v3' }),
  );
  await expect(fetchCatalog(options())).rejects.toThrow('identity differs');
  await writeFile(
    reportPath,
    JSON.stringify({ ...report, binding: { version: 'campaign-party-v3' } }),
  );
  await expect(updateCatalog(options())).rejects.toThrow('does not match');
});

it('fetches a locked pair once, stages offline and protects previously staged files', async () => {
  const { root, environment, path } = options();
  await fixture();
  const lock = await updateCatalog({ root, environment, path });
  expect(await readCatalogLock(root)).toEqual(lock);
  expect(lock.releaseNumber).toBe(7);
  const newCache = { EP_CATALOG_CACHE: join(root, 'new-cache') };
  await fetchCatalog({
    root,
    environment: {
      ...newCache,
      EP_CATALOG_SOURCE: environment.EP_CATALOG_CACHE,
    },
  });
  const stage = { root, environment: newCache, directory: join(root, 'trial') };
  const result = await stageCatalog(stage);
  expect(result.characters).toHaveLength(14);
  expect(await readFile(result.artifact)).toEqual(await readFile(path));
  await checkSavedCatalog(root, stage.directory, 7);
  await expect(checkSavedCatalog(root, stage.directory, 8)).rejects.toThrow(
    'release number',
  );
  await writeFile(result.artifact, 'other data');
  await expect(checkSavedCatalog(root, stage.directory, 7)).rejects.toThrow(
    'differ',
  );
  await expect(stageCatalog(stage)).rejects.toThrow(
    'trial contains different release files',
  );
  expect(await readFile(result.artifact, 'utf8')).toBe('other data');
});

it('refuses a blank cache override before saving private files', async () => {
  await fixture();
  await expect(
    updateCatalog({ ...options(), environment: { EP_CATALOG_CACHE: '  ' } }),
  ).rejects.toThrow('EP_CATALOG_CACHE');
});

it('preserves interrupted trials even if only an older report exists', async () => {
  await fixture();
  const { root, environment } = options();
  await updateCatalog(options());
  const directory = join(root, 'trial');
  await mkdir(join(directory, 'release'), { recursive: true });
  await writeFile(join(directory, 'release', 'release-6.scope.json'), '{}');
  await expect(stageCatalog({ root, environment, directory })).rejects.toThrow(
    'release number',
  );
  await expect(
    readFile(join(directory, 'release', 'release-7.json')),
  ).rejects.toMatchObject({ code: 'ENOENT' });
});

it('can reuse different serializations of one release offline', async () => {
  const { artifact } = await fixture();
  const { root, environment, path } = options();
  const original = await updateCatalog(options());
  await writeFile(path, JSON.stringify(artifact, null, 2));
  const formatted = await updateCatalog(options());
  expect(formatted.artifactFingerprint).toBe(original.artifactFingerprint);
  expect(formatted.artifact.sha256).not.toBe(original.artifact.sha256);
  await writeFile(join(root, 'catalog.lock.json'), JSON.stringify(original));
  expect((await fetchCatalog({ root, environment })).lock).toEqual(original);
});

it.each([
  { status: 'FAILED' },
  { scope: 'campaign-mvp-v1' },
  { calculation: 'sha256:' + '1'.repeat(64) },
  { comparison: true },
])('refuses to pin incompatible or incomplete content %o', async (changes) => {
  await fixture(changes);
  await expect(updateCatalog(options())).rejects.toThrow(
    /QUALIFIED|standalone/,
  );
  await expect(readFile(join(root, 'catalog.lock.json'))).rejects.toMatchObject(
    { code: 'ENOENT' },
  );
});

it('refuses a mismatch between the report and its bound summary or rows, preserving the previous lock', async () => {
  const { reportPath, report } = await fixture();
  const lock = await updateCatalog(options());
  await writeFile(
    reportPath,
    JSON.stringify({ ...report, rows: [{ key: 'test/other' }] }),
  );
  await expect(updateCatalog(options())).rejects.toThrow('does not match');
  await writeFile(
    reportPath,
    JSON.stringify({ ...report, binding: { ...report.binding, extra: true } }),
  );
  await expect(updateCatalog(options())).rejects.toThrow('does not match');
  expect(await readCatalogLock(root)).toEqual(lock);
});

it('checks locked bytes and embedded batch fingerprints independently', async () => {
  const { artifact } = await fixture();
  const { environment, path } = options();
  const lock = await updateCatalog(options());
  artifact.batches[0]?.pop();
  await writeFile(path, JSON.stringify(artifact));
  await expect(fetchCatalog(options())).rejects.toThrow(
    'differ from catalog.lock.json',
  );
  await expect(updateCatalog(options())).rejects.toThrow('intact');
  await writeFile(
    join(
      environment.EP_CATALOG_CACHE,
      lock.artifactFingerprint,
      lock.artifact.sha256,
      lock.report.sha256,
      'release.scope.json',
    ),
    '{}',
  );
  await expect(fetchCatalog({ root, environment })).rejects.toThrow(
    'differ from catalog.lock.json',
  );
});

it('uses only the configured HTTPS host for a private download and rejects redirects, oversized data and plaintext transport', async () => {
  const { reportPath } = await fixture();
  const lock = await updateCatalog(options());
  const environment = {
    EP_CATALOG_SOURCE: 'https://example.invalid/releases',
    EP_CATALOG_TOKEN: 'private',
    EP_CATALOG_CACHE: join(root, 'new-cache'),
  };
  const request = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', request);
  await expect(
    fetchCatalog({
      root,
      environment: {
        ...environment,
        EP_CATALOG_SOURCE: 'http://example.invalid',
      },
    }),
  ).rejects.toThrow('HTTPS');
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValueOnce(
    new Response('x'.repeat(lock.artifact.bytes + 1)),
  );
  await expect(fetchCatalog({ root, environment })).rejects.toThrow(
    'locked size',
  );
  request.mockResolvedValueOnce(
    new Response(await readFile(options().path, 'utf8')),
  );
  request.mockResolvedValueOnce(
    new Response(await readFile(reportPath, 'utf8')),
  );
  expect((await fetchCatalog({ root, environment })).lock).toEqual(lock);
  for (const [url, init] of request.mock.calls) {
    expect(url).toBeInstanceOf(URL);
    expect(url instanceof URL ? url.href : '').toMatch(
      new RegExp(
        '^https://example\\.invalid/releases/' +
          [
            lock.artifactFingerprint,
            lock.artifact.sha256,
            lock.report.sha256,
          ].join('/') +
          '/release(\\.scope)?\\.json$',
      ),
    );
    expect(init).toMatchObject({
      redirect: 'error',
      headers: { Authorization: 'Bearer private' },
    });
  }
  expect(installDiagnostic(new Error('private data'))).not.toContain(
    'private data',
  );
});

it('inspects an upgrade against its base without accepting it as a fresh install', async () => {
  const { artifact, report, reportPath } = await fixture({ comparison: true });
  const files = await localPair(options().path);
  const base = '1'.repeat(64);
  expect(await inspectUpgrade(files, base)).toMatchObject({
    releaseNumber: 7,
    artifactFingerprint: artifact.manifest.artifactFingerprint,
  });
  await expect(inspectUpgrade(files, '2'.repeat(64))).rejects.toThrow('base');
  await expect(updateCatalog(options())).rejects.toThrow('standalone release');
  await writeFile(
    reportPath,
    JSON.stringify({ ...report, rows: [{ subject: 'mismatch' }] }),
  );
  await expect(
    inspectUpgrade(await localPair(options().path), base),
  ).rejects.toThrow('does not match');
});

it('inspects only the offline bytes, leaving a missing cache untouched', async () => {
  await fixture();
  const lock = await updateCatalog(options());
  expect((await inspectCachedPair(options().environment, lock))?.lock).toEqual(
    lock,
  );
  const empty = join(root, 'empty');
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  expect(
    await inspectCachedPair(
      { EP_CATALOG_CACHE: empty, EP_CATALOG_SOURCE: 'https://example.invalid' },
      lock,
    ),
  ).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
  await expect(readFile(empty)).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(
    inspectUpgrade(await localPair(options().path), '1'.repeat(64)),
  ).rejects.toThrow('base');
});
