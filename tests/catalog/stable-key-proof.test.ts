// @vitest-environment node
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  launchInventoryDocuments,
  parseLaunchInventoryDocument,
  serializeLaunchInventoryDocument,
} from '../../scripts/catalog/launch-inventory-document';
import {
  encodingProof,
  projectionProof,
  recordsFile,
  scopeDocuments,
  streamedJsonSha256,
} from '../../scripts/catalog/stable-key-proof';
import { serializeLaunchVerification } from '../../scripts/catalog/launch-verification';

const checkpoints = parseLaunchInventoryDocument(
  JSON.parse(
    readFileSync(
      new URL(
        '../../scripts/catalog/scopes/campaign-mvp-v1.checkpoints.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ),
);
const audit = { contracts: [], accounting: [], edges: [], citations: [] };

/** Seven small scope documents in the writer's order, sharing the printed checkpoints. */
function scope(changed?: string): [string, unknown][] {
  return scopeDocuments.map((name) => {
    if (name === changed) return [name, { changed: true }];
    if (name.endsWith('.core.json') || name.endsWith('.advanced.json'))
      return [name, audit];
    if (name === 'campaign-mvp-v1.json') return [name, { edges: [], rows: [] }];
    if (name === 'campaign-mvp-v1.checkpoints.json') return [name, checkpoints];
    return [name, { checkpoints }];
  });
}

function files(encoded: { documents: object; records: unknown }) {
  return new Map([
    ...Object.entries(encoded.documents).map(
      ([name, document]) =>
        [name, serializeLaunchInventoryDocument(document)] as const,
    ),
    [recordsFile, serializeLaunchInventoryDocument(encoded.records)] as const,
  ]);
}

const v4 = { encoding: 'campaign-inventory-records-v4' } as const;

it('accepts the encoder-written v4 form of v3 files: same order, bytes, counts and expansions', () => {
  const v3 = launchInventoryDocuments(scope());
  const proof = encodingProof({
    before: files(v3),
    after: files(launchInventoryDocuments(scope(), v4)),
  });
  expect(proof.failures).toEqual([]);
  const count = v3.records.records.length;
  expect(count).toBeGreaterThan(1);
  expect(proof.lines).toContain(`ok   record count: v3 ${count}, v4 ${count}`);
  expect(
    proof.lines.filter((line) => line.includes('expansion sha256')),
  ).toHaveLength(scopeDocuments.length);
});

it('refuses a v4 form whose document says something else', () => {
  const changed = 'campaign-mvp-v1.companions.json';
  const proof = encodingProof({
    before: files(launchInventoryDocuments(scope())),
    after: files(launchInventoryDocuments(scope(changed), v4)),
  });
  expect(proof.failures).toEqual(
    expect.arrayContaining([
      expect.stringMatching(new RegExp(`^${changed}: v3 converted`)),
      expect.stringMatching(new RegExp(`^${changed}: expansion sha256`)),
    ]),
  );
});

it('refuses a v4 dictionary missing a record', () => {
  const after = files(launchInventoryDocuments(scope(), v4));
  const table = JSON.parse(after.get(recordsFile) ?? '') as {
    records: Record<string, unknown>;
  };
  const [dropped] = Object.keys(table.records);
  if (dropped === undefined) throw new Error('Expected a shared record.');
  delete table.records[dropped];
  after.set(recordsFile, serializeLaunchInventoryDocument(table));
  expect(() =>
    encodingProof({
      before: files(launchInventoryDocuments(scope())),
      after,
    }),
  ).toThrow(/Dangling v4 reference/);
});

it('hashes a value as JSON.stringify writes it', () => {
  const value = { b: [1, 'two', null, { c: true }], a: 'é"' };
  expect(streamedJsonSha256(value)).toBe(
    createHash('sha256').update(JSON.stringify(value)).digest('hex'),
  );
});

// A projection as its writer stores it: `rule/` rows as keys and one record.
const hash = (digit: string) => digit.repeat(64);
const projectionRow = (key: string, verified: 'admission'[] = []) => ({
  key,
  verified,
  mechanisms: [],
  prose: [],
  evidence: [],
});
function projection(
  inputs: Record<string, string>,
  rows = [projectionRow('row')],
) {
  return serializeLaunchVerification({
    version: 1,
    scopeVersion: 'campaign-mvp-v1',
    binding: {
      launchScopeIdentity: `sha256:${hash('1')}`,
      calculationIdentity: `sha256:${hash('2')}`,
      proofsSha256: hash('3'),
      gate: {
        extractionFingerprint: hash('4'),
        reviewedInputsFingerprint: hash('5'),
        legalResourcesFingerprint: hash('6'),
        upstream: [],
      },
      inputs,
      packages: {
        parsers: { dependencyVersions: {}, resolutionSha256: hash('9') },
        imports: {},
      },
    },
    rows,
  });
}
const rowsLine = (count: number) =>
  `the ${count} rows, as parseLaunchVerification decodes them, are equal`;

it('accepts a projection that moves only input hashes, each with its file', () => {
  const blobs = {
    before: { 'a.json': hash('a'), 'b.ts': hash('b') },
    after: { 'a.json': hash('c'), 'b.ts': hash('b') },
  };
  const proof = projectionProof({
    before: projection(blobs.before),
    after: projection(blobs.after),
    blobSha256: (side, path) =>
      blobs[side][path as keyof (typeof blobs)['before']] ?? null,
  });
  expect(proof.failures).toEqual([]);
  expect(proof.lines).toContain(
    'ok   the text diff is 1 changed lines of 36, each a moved input-hash line',
  );
});

it('refuses a projection whose rows move or whose input hash is not its file', () => {
  const proof = projectionProof({
    before: projection({ 'a.json': hash('a') }),
    after: projection({ 'a.json': hash('d') }, [
      projectionRow('row', ['admission']),
    ]),
    blobSha256: (side) => (side === 'before' ? hash('a') : hash('c')),
  });
  expect(proof.failures).toEqual([
    'everything outside binding.inputs is equal (identities, fingerprints, packages, proofs)',
    rowsLine(1),
    `input a.json moves with its file: ${hash('a')} -> ${hash('d')}`,
    expect.stringMatching(/^the text diff is \d+ changed lines of 37,/),
  ]);
});

describe('the projection proof over the stored rule rows', () => {
  const inputs = { 'a.json': hash('a') };
  const rows = [
    projectionRow('pf1/a'),
    projectionRow('rule/core/a'),
    projectionRow('rule/core/b'),
  ];
  const before = projection(inputs, rows);
  const edited = (
    change: (stored: {
      ruleRows: { record: { mechanisms: string[] }; keys: string[] };
    }) => void,
  ) => {
    const stored = JSON.parse(before) as Parameters<typeof change>[0];
    change(stored);
    return projectionProof({
      before,
      after: `${JSON.stringify(stored, null, 2)}\n`,
      blobSha256: () => hash('a'),
    });
  };

  it('passes an unchanged projection, counting its decoded rows', () => {
    const proof = projectionProof({
      before,
      after: before,
      blobSha256: () => hash('a'),
    });
    expect(proof.failures).toEqual([]);
    expect(proof.lines).toContain(`ok   ${rowsLine(3)}`);
  });

  it('fails the rows line when a rule key is removed', () => {
    const proof = edited(({ ruleRows }) => ruleRows.keys.pop());
    expect(proof.lines).toContain(`FAIL ${rowsLine(2)}`);
  });

  it('fails the rows line when a rule key is added', () => {
    const proof = edited(({ ruleRows }) => ruleRows.keys.push('rule/core/c'));
    expect(proof.lines).toContain(`FAIL ${rowsLine(4)}`);
  });

  it('fails the rows line when the rule rows’ shared record changes', () => {
    const proof = edited(({ ruleRows }) =>
      ruleRows.record.mechanisms.push('Class-list and granted-spell metadata'),
    );
    expect(proof.lines).toContain(`FAIL ${rowsLine(3)}`);
  });
});
