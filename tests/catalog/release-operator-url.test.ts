// @vitest-environment node
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildCatalogRelease } from '../../scripts/catalog/release-batches';
import { runCatalogReleaseCommand } from '../../scripts/catalog/release-command';
import { runCatalogReleaseOperator } from '../../scripts/catalog/release-operator';
import {
  MAX_RELEASE_BATCH_ROWS,
  releaseFingerprint,
  validateCatalogReleaseArtifact,
  type ReleaseRow,
} from '../../src/lib/catalog/release-schema';

// The operator names its target explicitly and the URL must be that
// deployment's: https://<name>(.<region>)?.convex.cloud, nothing else (#753,
// owner decision 2026-10-16). The check runs before any credential or remote
// I/O, for every target kind, production included (#413).
let directory: string;
let keyFile: string;
let requested: string[];
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'release-operator-url-'));
  keyFile = join(directory, 'admin.key');
  await writeFile(keyFile, 'synthetic-admin-key');
  requested = [];
  vi.stubGlobal('fetch', (url: unknown) => {
    requested.push(String(url));
    return Promise.resolve(
      new Response(JSON.stringify({ status: 'success', value: null })),
    );
  });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(directory, { recursive: true, force: true });
});

const active = (
  name: string,
  url: string,
  targetKind: string,
  adminKeyFile = keyFile,
) =>
  runCatalogReleaseOperator({
    args: [
      'active',
      '--deployment-name',
      name,
      '--deployment-url',
      url,
      '--target-kind',
      targetKind,
      '--admin-key-file',
      adminKeyFile,
    ],
  });
// A refusal must come before any credential I/O: with a key file that does
// not exist, reading it first would fail with ENOENT instead.
const refused = (name: string, url: string, targetKind: string) =>
  expect(
    active(name, url, targetKind, join(directory, 'missing.key')),
  ).rejects.toThrow(
    'Deployment URL must match the explicitly named deployment.',
  );

const targetKinds = ['preview', 'development', 'production'] as const;
const keyTypes = {
  preview: 'preview',
  development: 'dev',
  production: 'prod',
} as const;

it('binds a local operator to the backend instance before sending its key', async () => {
  const name = 'ep-e2e-11111111-1111-1111-1111-111111111111';
  const url = 'http://127.0.0.1:3210';
  vi.stubGlobal('fetch', (input: string, options?: RequestInit) => {
    requested.push(input);
    if (input.endsWith('/instance_name')) {
      expect(options?.headers).toBeUndefined();
      return Promise.resolve(new Response(name));
    }
    return Promise.resolve(
      new Response(JSON.stringify({ status: 'success', value: null })),
    );
  });
  // A local backend's key names its instance and no kind.
  await writeFile(keyFile, `${name}|synthetic-admin-key`);
  await expect(active(name, url, 'local')).resolves.toBe(null);
  expect(requested).toEqual([`${url}/instance_name`, `${url}/api/function`]);
  await expect(
    active('ep-dev-111111111111', url, 'local', join(directory, 'missing.key')),
  ).rejects.toThrow('Local Convex instance does not match');
  for (const unsafe of [
    'http://localhost:3210',
    'http://192.168.1.2:3210',
    'https://quiet-otter-123.convex.cloud',
  ])
    await refused(name, unsafe, 'local');
});

it.each(targetKinds)(
  'accepts the named deployment’s plain or regional URL for a %s target',
  async (targetKind) => {
    await writeFile(
      keyFile,
      `${keyTypes[targetKind]}:quiet-otter-123|synthetic-admin-key`,
    );
    for (const url of [
      'https://quiet-otter-123.convex.cloud',
      'https://quiet-otter-123.eu-west-1.convex.cloud',
    ]) {
      requested = [];
      await expect(active('quiet-otter-123', url, targetKind)).resolves.toBe(
        null,
      );
      expect(requested).toHaveLength(1);
      expect(requested[0]?.startsWith(`${url}/api/`)).toBe(true);
    }
  },
);

it.each(targetKinds)(
  'refuses any other URL for a %s target before any remote call',
  async (targetKind) => {
    for (const url of [
      // Another deployment's name.
      'https://other-otter-1.convex.cloud',
      'https://other-otter-1.eu-west-1.convex.cloud',
      // An extra label, or a region that is not a plain region label.
      'https://quiet-otter-123.eu-west-1.extra.convex.cloud',
      'https://quiet-otter-123.extra.eu-west-1.convex.cloud',
      'https://quiet-otter-123.eu_west-1.convex.cloud',
      'https://quiet-otter-123.EU-WEST-1.convex.cloud',
      // Not a convex.cloud host, or not exactly the origin.
      'https://quiet-otter-123.convex.site',
      'https://quiet-otter-123.convex.cloud.example.com',
      'http://quiet-otter-123.convex.cloud',
      'https://quiet-otter-123.convex.cloud:443',
      'https://quiet-otter-123.convex.cloud/',
      'https://quiet-otter-123.convex.cloud/api',
      'https://quiet-otter-123.convex.cloud?x=1',
      'https://quiet-otter-123.eu-west-1.convex.cloud#x',
      // Userinfo, before or after the host.
      'https://x@quiet-otter-123.convex.cloud',
      'https://quiet-otter-123.convex.cloud@evil.com',
      'https://quiet-otter-123.eu-west-1.convex.cloud@evil.com',
      // Trailing dots.
      'https://quiet-otter-123.convex.cloud.',
      'https://quiet-otter-123.eu-west-1.convex.cloud.',
      // Unicode, IDN and punycode look-alikes (Cyrillic о and е).
      'https://quiet-\u043etter-123.convex.cloud',
      'https://quiet-otter-123.conv\u0435x.cloud',
      'https://xn--quiet-tter-123-xxx.convex.cloud',
      'https://quiet-otter-123.xn--convx-xxx.cloud',
      // Percent-encoded hosts.
      'https://quiet%2Dotter-123.convex.cloud',
      'https://quiet-otter-123%2Econvex.cloud',
      'https://quiet-otter-123.convex%2Ecloud',
      // Uppercase scheme, name or domain.
      'HTTPS://quiet-otter-123.convex.cloud',
      'Https://quiet-otter-123.convex.cloud',
      'https://QUIET-OTTER-123.convex.cloud',
      'https://quiet-otter-123.CONVEX.CLOUD',
      'https://quiet-otter-123.Convex.cloud',
    ])
      await refused('quiet-otter-123', url, targetKind);
    for (const [name, url] of [
      ['Quiet Otter', 'https://Quiet Otter.convex.cloud'],
      ['QUIET-OTTER-123', 'https://QUIET-OTTER-123.convex.cloud'],
      ['quiet-\u043etter-123', 'https://quiet-\u043etter-123.convex.cloud'],
      ['xn--quiet-tter-123-xxx', 'https://quiet-otter-123.convex.cloud'],
      ['quiet%2Dotter-123', 'https://quiet%2Dotter-123.convex.cloud'],
    ] as const)
      await refused(name, url, targetKind);
    // An empty name is refused even earlier, still before the key.
    await expect(
      active(
        '',
        'https://.convex.cloud',
        targetKind,
        join(directory, 'missing.key'),
      ),
    ).rejects.toThrow('--deployment-name is required.');
    // The control: an accepted URL does read the missing key, and fails on it.
    await expect(
      active(
        'quiet-otter-123',
        'https://quiet-otter-123.convex.cloud',
        targetKind,
        join(directory, 'missing.key'),
      ),
    ).rejects.toMatchObject({ code: 'ENOENT' });
    expect(requested).toEqual([]);
  },
);

it('indexes a prepared release and packs each window under the requested write epoch without selecting it', async () => {
  const args = [
    'optimize',
    '--number',
    '19',
    '--write-epoch',
    '4',
    '--target-kind',
  ];
  await expect(
    runCatalogReleaseOperator({ args: [...args, 'production'] }),
  ).rejects.toThrow('requires --production');
  expect(requested).toEqual([]);
  const name = 'quiet-otter-123';
  await writeFile(keyFile, `dev:${name}|synthetic-admin-key`);
  const parts = [
    { kind: 'feat', after: null, through: 20 },
    { kind: 'feat', after: 20, through: 35 },
    { kind: 'class', after: null, through: 19 },
  ];
  const responses = [true, parts, 'packed', 'existing', 'skipped'];
  const calls: unknown[] = [];
  vi.stubGlobal('fetch', (_url: string, options: RequestInit) => {
    if (typeof options.body !== 'string') throw new Error('Expected JSON');
    calls.push(JSON.parse(options.body));
    return Promise.resolve(
      new Response(
        JSON.stringify({ status: 'success', value: responses.shift() }),
      ),
    );
  });
  const result = await runCatalogReleaseOperator({
    args: [
      ...args,
      'development',
      '--deployment-name',
      name,
      '--deployment-url',
      `https://${name}.convex.cloud`,
      '--admin-key-file',
      keyFile,
    ],
  });
  expect(result).toEqual({
    releaseNumber: 19,
    indexed: true,
    packed: 1,
    existing: 1,
    skipped: 1,
  });
  const target = { releaseNumber: 19, writeEpoch: 4 };
  expect(calls).toMatchObject([
    { path: 'catalogRelease:indexCastingTables', args: target },
    { path: 'catalogChoices:packPlan', args: {} },
    ...parts.map((part) => ({
      path: 'catalogChoices:packReleasePart',
      args: { ...target, part },
    })),
  ]);
});

function evidenceArtifact(count: number) {
  return buildCatalogRelease({
    releaseNumber: 19,
    compatibility: { schema: 'schema', calculation: 'calculation' },
    inputs: {
      upstream: [],
      remaps: [],
      curation: [],
      localData: [],
      parsers: [],
      sanitizers: [],
      ruleResources: [],
      legal: [],
      attribution: [],
    },
    rows: Array.from(
      { length: count },
      (_, index): ReleaseRow => ({
        kind: 'report',
        key: `curation:unused:${index}`,
        payload: { review: 'private' },
      }),
    ),
  });
}

it('rejects misordered evidence before contacting a deployment or binding a release number', async () => {
  const { manifest, batches } = await evidenceArtifact(
    MAX_RELEASE_BATCH_ROWS + 1,
  );
  // Reverse entire batches and renew both commitments so only their order is wrong.
  const { artifactFingerprint: _original, ...body } = manifest;
  body.batches.reverse();
  body.outputFingerprint = await releaseFingerprint(body.batches);
  const artifact = await validateCatalogReleaseArtifact({
    manifest: { ...body, artifactFingerprint: await releaseFingerprint(body) },
    batches: batches.reverse(),
  });
  const path = join(directory, 'release.json');
  await writeFile(path, JSON.stringify(artifact));
  await expect(
    runCatalogReleaseOperator({
      args: [
        'prepare',
        '--artifact',
        path,
        '--target-kind',
        'local',
        '--deployment-name',
        'ep-e2e-11111111-1111-1111-1111-111111111111',
        '--deployment-url',
        'http://127.0.0.1:3210',
        '--admin-key-file',
        keyFile,
      ],
    }),
  ).rejects.toThrow('out-of-order Catalog Release evidence');
  expect(requested).toEqual([]);

  const begin = vi.fn(async (): Promise<never> => {
    throw new Error('Unexpected request');
  });
  await expect(
    runCatalogReleaseCommand({
      command: { kind: 'prepare', artifact },
      adapter: { begin, writeBatch: begin, finalize: begin, inspect: begin },
    }),
  ).rejects.toThrow('out-of-order Catalog Release evidence');
  expect(begin).not.toHaveBeenCalled();
});

it('checks the entire private archive before compacting evidence from a named release', async () => {
  const artifact = await evidenceArtifact(1);
  const path = join(directory, 'release.json');
  const name = 'quiet-otter-123';
  await writeFile(keyFile, `prod:${name}|synthetic-admin-key`);
  const args = [
    'compact-evidence',
    '--artifact',
    path,
    '--number',
    '19',
    '--target-kind',
    'production',
    '--deployment-name',
    name,
    '--deployment-url',
    `https://${name}.convex.cloud`,
    '--admin-key-file',
    keyFile,
    '--write-epoch',
    '4',
  ];
  await expect(runCatalogReleaseOperator({ args })).rejects.toThrow(
    'requires --production',
  );
  args.push('--production');
  await writeFile(path, JSON.stringify({ ...artifact, batches: [] }));
  await expect(runCatalogReleaseOperator({ args })).rejects.toThrow(
    'batch inventory mismatch',
  );
  expect(requested).toEqual([]);
  await writeFile(path, JSON.stringify(artifact));
  const calls: unknown[] = [];
  vi.stubGlobal('fetch', (_url: string, options: RequestInit) => {
    if (typeof options.body !== 'string') throw new Error('Expected JSON');
    calls.push(JSON.parse(options.body));
    return Promise.resolve(
      new Response(
        JSON.stringify({
          status: 'success',
          value: { removed: 1, reduced: 0 },
        }),
      ),
    );
  });
  expect(await runCatalogReleaseOperator({ args })).toEqual({
    releaseNumber: 19,
    removed: 1,
    reduced: 0,
  });
  expect(calls).toMatchObject([
    {
      path: 'catalogRelease:compactEvidence',
      args: {
        releaseNumber: 19,
        artifactFingerprint: artifact.manifest.artifactFingerprint,
        batchIndex: 0,
        rows: artifact.batches[0],
        writeEpoch: 4,
      },
    },
  ]);
});
