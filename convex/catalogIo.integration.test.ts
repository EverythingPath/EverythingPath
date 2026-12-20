/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { parse } from 'convex-helpers/validators';
import { catalogReleaseRowValidator } from '../src/lib/catalog/release-validators';
import { expect, test } from 'vitest';
import reviewedCastingTables from '../scripts/catalog/reviewed-casting-tables.json';
import {
  featRows,
  releasedRetirement,
  selectRelease,
} from '../tests/catalog-limits-release';
import {
  activationArgs,
  allocateReleaseIdentities,
  buildRelease,
  prepare,
  reconcile,
  releaseFixture,
  setMigrationAuthority,
} from '../tests/catalog-release-fixture';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import { defaultCastingTables } from '../src/lib/character-sheet-casting-tables';
import {
  parseReleaseJson,
  releaseByteCount,
  releaseFingerprint,
  type ReleaseRow,
} from '../src/lib/catalog/release-schema';
import { api, internal } from './_generated/api';
import type { MutationCtx } from './_generated/server';
import { releaseRow } from './lib/catalogCandidateDefinition';

const modules = import.meta.glob('./**/*.ts');
preloadCalledConvexModules({ modules, testFile: import.meta.url });

async function measure(ctx: MutationCtx, call: () => Promise<unknown>) {
  const before = await ctx.meta.getTransactionMetrics();
  await call();
  const after = await ctx.meta.getTransactionMetrics();
  return {
    bytes: after.bytesRead.used - before.bytesRead.used,
    documents: after.documentsRead.used - before.documentsRead.used,
    writes: after.documentsWritten.used - before.documentsWritten.used,
  };
}

async function manifestForBatches(rows: unknown[][]) {
  const { manifest: seed } = await buildRelease();
  const batches = await Promise.all(
    rows.map(async (batch) => ({
      fingerprint: await releaseFingerprint(batch),
      rowCount: batch.length,
      byteCount: releaseByteCount(batch),
    })),
  );
  const { artifactFingerprint: _fingerprint, ...body } = {
    ...seed,
    batches,
    outputFingerprint: await releaseFingerprint(batches),
  };
  return {
    ...body,
    artifactFingerprint: await releaseFingerprint(body),
  };
}

test('evidence-only batches write just progress and cannot repeat an omitted key across batches', async () => {
  const { t } = await releaseFixture(modules);
  const rows = [
    {
      kind: 'report' as const,
      key: 'curation:unused:1',
      payload: { review: 'private' },
    },
  ];
  const manifest = await manifestForBatches([rows, rows]);
  await t.mutation(internal.catalogRelease.begin, { manifest });
  const write = internal.catalogRelease.writeBatch;
  const args = {
    releaseNumber: 1,
    batchIndex: 0,
    rows,
    progressOnly: true as const,
  };
  const upload = () =>
    t.run((ctx) => measure(ctx, () => ctx.runMutation(write, args)));
  expect((await upload()).writes).toBe(1);
  expect((await upload()).writes).toBe(0);
  await expect(t.mutation(write, { ...args, batchIndex: 1 })).rejects.toThrow(
    'Duplicate',
  );
  expect(
    await t.run((ctx) => ctx.db.query('catalogReleaseRow').first()),
  ).toBeNull();
});

test('a legacy upload can finish and compact only against its exact archived batches', async () => {
  const { t } = await releaseFixture(modules);
  const { manifest, batches } = await buildRelease([
    ...featRows(0, 1),
    {
      kind: 'report',
      key: 'curation:unused:0',
      payload: { review: 'private' },
    },
    { kind: 'report', key: 'retirement:kept', payload: { kind: 'resource' } },
    {
      kind: 'report',
      key: 'content:scope',
      payload: {
        binding: { version: 'v1' },
        qualification: { status: 'FAILED', audit: 'private' },
      },
    },
  ]);
  await t.mutation(internal.catalogRelease.begin, { manifest });
  const release = await t.run((ctx) => ctx.db.query('catalogRelease').unique());
  if (!release || batches.length !== 1)
    throw new Error('Expected one release batch');
  await t.run((ctx) =>
    ctx.db.patch('catalogRelease', release._id, { lastEvidenceKey: undefined }),
  );
  const args = {
    releaseNumber: 1,
    batchIndex: 0,
    rows: (batches[0] ?? []).map((row) =>
      parse(catalogReleaseRowValidator, row),
    ),
  };
  await t.mutation(internal.catalogRelease.writeBatch, args);
  const compact = internal.catalogRelease.compactEvidence;
  const proof = { ...args, artifactFingerprint: manifest.artifactFingerprint };
  await expect(t.mutation(compact, proof)).rejects.toThrow('prepared');
  await t.mutation(internal.catalogRelease.finalize, { releaseNumber: 1 });
  await expect(
    t.mutation(compact, { ...proof, writeEpoch: 3 }),
  ).rejects.toThrow('RELOAD_REQUIRED');
  await expect(
    t.mutation(compact, { ...proof, artifactFingerprint: 'wrong' }),
  ).rejects.toThrow('archived');
  await expect(
    t.mutation(compact, { ...proof, rows: args.rows.slice(1) }),
  ).rejects.toThrow('differs from immutable output');
  const getRows = () =>
    t.run((ctx) => ctx.db.query('catalogReleaseRow').take(50));
  const before = await getRows();
  const evidence = before.find((row) => row.key === 'curation:unused:0');
  if (!evidence) throw new Error('Missing legacy evidence');
  await t.run((ctx) =>
    ctx.db.patch('catalogReleaseRow', evidence._id, {
      payload: { review: 'different' },
    }),
  );
  await expect(t.mutation(compact, proof)).rejects.toThrow(
    'differs from the archived release',
  );
  expect(await getRows()).toHaveLength(before.length);
  await t.run((ctx) =>
    ctx.db.patch('catalogReleaseRow', evidence._id, {
      payload: evidence.payload,
    }),
  );
  expect(await t.mutation(compact, proof)).toEqual({ removed: 6, reduced: 1 });
  expect(await t.mutation(compact, proof)).toEqual({ removed: 0, reduced: 0 });
  const after = await getRows();
  expect(after.filter((row) => row.key !== 'content:scope')).toEqual(
    before.filter(
      (row) => row.kind !== 'report' || row.key === 'retirement:kept',
    ),
  );
  expect(after.find((row) => row.key === 'content:scope')?.payload).toEqual({
    binding: { version: 'v1' },
    qualification: { status: 'FAILED' },
  });
  expect(
    (await t.query(internal.catalogRelease.inspect, { releaseNumber: 1 }))
      .manifest,
  ).toEqual(manifest);
});

test('preparation verifies all evidence but stores only runtime rows and activation decisions', async () => {
  const { t } = await releaseFixture(modules);
  const scope = {
    binding: { version: 'v1' },
    qualification: { status: 'QUALIFIED' },
  };
  const rows: ReleaseRow[] = [
    ...Array.from({ length: 205 }, (_, i) => ({
      kind: 'report' as const,
      key: 'curation:unused:' + i,
      payload: { explanation: 'x'.repeat(1000) },
    })),
    {
      kind: 'report' as const,
      key: 'content:scope',
      payload: { ...scope, audit: 'x'.repeat(10000) },
    },
    {
      kind: 'report' as const,
      key: 'retirement:kept',
      payload: { kind: 'resource', status: 'held' },
    },
  ];
  const artifact = await prepare(t, rows);
  const status = await t.query(internal.catalogRelease.inspect, {
    releaseNumber: 1,
  });
  expect(status.manifest).toEqual(artifact.manifest);
  expect(status.stagedRows).toBe(artifact.batches.flat().length);
  const stored = await t.run((ctx) =>
    ctx.db.query('catalogReleaseRow').take(20),
  );
  expect(
    stored
      .filter((row) => row.kind === 'report')
      .map(({ key, payload }) => ({ key, payload })),
  ).toEqual([
    { key: 'content:scope', payload: scope },
    { key: 'retirement:kept', payload: { kind: 'resource', status: 'held' } },
  ]);
});

test('discovery reads each incoming definition once, including conversion to its stored identity', async () => {
  const { t } = await releaseFixture(modules);
  await prepare(t, featRows(0, 4, 20_000));
  await allocateReleaseIdentities(t);
  const runId = await t.mutation(internal.catalogReleaseImpact.start, {
    releaseNumber: 1,
  });
  const reads = await t.run((ctx) =>
    measure(ctx, () =>
      ctx.runMutation(internal.catalogReleaseImpact.discover, { runId }),
    ),
  );
  expect(reads.writes).toBe(5);
  expect(reads.bytes).toBeLessThan(100_000);
});

test('saving daily counters reads only the sheet base and retrying writes nothing', async () => {
  const fixture = await releaseFixture(modules);
  const { t, owner, scope } = fixture;
  await setMigrationAuthority(t, 'sheet');
  await selectRelease(fixture, [
    {
      kind: 'resource',
      key: 'builtin:casting-tables',
      payload: parseReleaseJson({ definitions: defaultCastingTables }),
    },
  ]);
  const save = () =>
    owner.run((ctx) =>
      measure(ctx, () =>
        ctx.runMutation(api.characterSheet.savePlay, {
          ...scope,
          expectedRevision: 0,
          data: { rows: [{ key: 'wand', value: 3 }] },
        }),
      ),
    );
  const saved = await save();
  const retried = await save();
  expect(saved.writes).toBe(1);
  expect(retried.writes).toBe(0);
  expect(saved.documents).toBeLessThan(14);
  expect(saved.bytes).toBeLessThan(12_000);
  const sheet = await owner.query(api.characterSheet.read, {
    ...scope,
    separateChoices: true,
    includeLegalInputs: false,
  });
  expect(
    sheet?.entries.find((row) => row.kind === 'base')?.play?.revision,
  ).toBe(1);
});

test('daily counters refuse a foreign base and an incompatible selection', async () => {
  const fixture = await releaseFixture(modules);
  const { t, owner, scope, create } = fixture;
  await setMigrationAuthority(t, 'sheet');
  const other = await create('Other');
  await selectRelease(fixture, featRows(0, 1));
  const save = () =>
    owner.mutation(api.characterSheet.savePlay, {
      ...scope,
      expectedRevision: 0,
      data: { rows: [] },
    });
  await t.run(async (ctx) => {
    const base = await ctx.db
      .query('characterSheetEntry')
      .withIndex('by_characterId_and_kind_and_active', (q) =>
        q.eq('characterId', scope.characterId).eq('kind', 'base'),
      )
      .unique();
    if (base?.kind !== 'base') throw new Error('Missing base');
    await ctx.db.patch('catalogEntry', base.catalogEntryId, {
      characterId: other,
    });
  });
  await expect(save()).rejects.toThrow(
    'Base scores do not belong to this Character',
  );
  await t.run(async (ctx) => {
    const control = await ctx.db.query('catalogReleaseControl').unique();
    if (!control) throw new Error('Missing selection');
    await ctx.db.patch('catalogReleaseControl', control._id, {
      schemaIdentity: 'unknown',
    });
  });
  await expect(save()).rejects.toThrow('fails closed');
});

test('interactive reads use the bundled casting tables only when they match the selected release', async () => {
  const fixture = await releaseFixture(modules);
  const { t, owner, scope } = fixture;
  await setMigrationAuthority(t, 'sheet');
  await selectRelease(fixture, [
    {
      kind: 'resource',
      key: 'builtin:casting-tables',
      payload: parseReleaseJson({ definitions: reviewedCastingTables }),
    },
  ]);
  const args = { ...scope, separateChoices: true, includeLegalInputs: false };
  const read = () =>
    owner.run((ctx) =>
      measure(ctx, () => ctx.runQuery(api.characterSheet.read, args)),
    );
  const fast = await read();
  const sheet = await owner.query(api.characterSheet.read, args);
  expect(fast.bytes).toBeLessThan(14_000);
  expect(sheet?.catalogView?.resources.castingTables).toEqual(
    defaultCastingTables,
  );
  const release = await t.run((ctx) => ctx.db.query('catalogRelease').unique());
  if (!release) throw new Error('Expected the selected release');
  expect(release.castingTablesFingerprint).toBe(
    await releaseFingerprint(defaultCastingTables),
  );
  const index = internal.catalogRelease.indexCastingTables;
  // Prepared releases can have no index or one that includes source metadata.
  const raw = await releaseFingerprint(reviewedCastingTables);
  for (const castingTablesFingerprint of [undefined, raw]) {
    await t.run((ctx) =>
      ctx.db.patch('catalogRelease', release._id, { castingTablesFingerprint }),
    );
    expect((await read()).bytes).toBeGreaterThan(fast.bytes * 3);
    expect(await owner.query(api.characterSheet.read, args)).toEqual(sheet);
    await expect(
      t.mutation(index, { releaseNumber: 1, writeEpoch: 3 }),
    ).rejects.toThrow('RELOAD_REQUIRED');
    expect(await t.mutation(index, { releaseNumber: 1 })).toBe(true);
    expect(await t.mutation(index, { releaseNumber: 1 })).toBe(false);
    expect((await read()).bytes).toBe(fast.bytes);
  }
  const row = await t.run((ctx) =>
    releaseRow(ctx, release._id, 'resource', 'builtin:casting-tables'),
  );
  expect(row?.payload).toEqual({ definitions: reviewedCastingTables });
});

test('a different release casting table takes precedence over the bundled data', async () => {
  const fixture = await releaseFixture(modules);
  const { t, owner, scope } = fixture;
  await setMigrationAuthority(t, 'sheet');
  const tables = structuredClone(defaultCastingTables);
  const row = tables.tables['prepared-full'].rows[0];
  if (!row) throw new Error('Missing casting row');
  row.spellsPerDay[1] = 7;
  await selectRelease(fixture, [
    {
      kind: 'resource',
      key: 'builtin:casting-tables',
      payload: parseReleaseJson({ definitions: tables }),
    },
  ]);
  const sheet = await owner.query(api.characterSheet.read, {
    ...scope,
    separateChoices: true,
    includeLegalInputs: false,
  });
  expect(sheet?.catalogView?.resources.castingTables).toEqual(tables);
});

test('one packed picker window preserves retirements and live campaign choices and can be rebuilt after damage', async () => {
  const fixture = await releaseFixture(modules);
  const { t, owner, outsider, campaignId, scope } = fixture;
  await setMigrationAuthority(t, 'sheet');
  const rows = featRows(0, 191, 1400);
  const held = featRows(191, 192);
  await selectRelease(
    fixture,
    [...rows, ...held.map(releasedRetirement)],
    [...rows, ...held],
  );
  const campaign = { campaignId, organizationId: scope.organizationId };
  const { parts } = await owner.query(
    api.catalogChoices.releaseParts,
    campaign,
  );
  expect(await t.query(internal.catalogChoices.packPlan, {})).toEqual(parts);
  expect(parts).toHaveLength(1);
  const [part] = parts;
  if (!part) throw new Error('Missing window');
  const args = { ...campaign, part };
  const pack = { releaseNumber: 1, part };
  const packWindow = internal.catalogChoices.packReleasePart;
  const read = () => owner.query(api.catalogChoices.releasePart, args);
  const cost = () =>
    owner.run((ctx) =>
      measure(ctx, () => ctx.runQuery(api.catalogChoices.releasePart, args)),
    );
  const before = await cost();
  const original = await read();
  expect(original.heldDefinitionIds).toHaveLength(1);
  await expect(
    t.mutation(packWindow, { ...pack, writeEpoch: 3 }),
  ).rejects.toThrow('RELOAD_REQUIRED');
  expect(await t.mutation(packWindow, pack)).toBe('packed');
  const after = await cost();
  expect(after.bytes).toBeLessThan(before.bytes / 2);
  expect(after.documents).toBeLessThanOrEqual(before.documents - 190);
  expect(await read()).toEqual(original);
  expect(await t.mutation(packWindow, pack)).toBe('existing');
  expect(
    (
      await t.run((ctx) =>
        measure(ctx, () => ctx.runMutation(packWindow, pack)),
      )
    ).writes,
  ).toBe(0);
  await expect(
    outsider.query(api.catalogChoices.releasePart, args),
  ).rejects.toThrow('You do not have access to this org');
  await t.run(async (ctx) => {
    const stored = await ctx.db.query('catalogChoicePack').unique();
    if (!stored) throw new Error('Missing pack');
    await ctx.db.patch('catalogChoicePack', stored._id, {
      compressed: new ArrayBuffer(1),
    });
  });
  expect(await read()).toEqual(original);
  expect(await t.mutation(packWindow, pack)).toBe('packed');
  const [first] = original.definitions;
  if (!first) throw new Error('Missing definition');
  await t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'campaign',
      campaignId,
      copiedFrom: first._id,
      campaignPreference: true,
      ruleIdentity: first.ruleIdentity,
      name: 'Preferred feat',
      sources: [],
      modifiers: [],
      stacksWithItself: false,
      detail: { kind: 'feat' },
    }),
  );
  expect((await read()).definitions).toEqual(original.definitions.slice(1));
  expect(await owner.query(api.catalogChoices.releasePart, { part })).toEqual(
    original,
  );
}, 60000);

test('the same picker window reads the new release immediately after activation', async () => {
  const fixture = await releaseFixture(modules);
  const { t, owner, scope } = fixture;
  await setMigrationAuthority(t, 'sheet');
  await selectRelease(fixture, featRows(0, 4, 50));
  const [part] = await t.query(internal.catalogChoices.packPlan, {});
  if (!part) throw new Error('Missing window');
  expect(
    await t.mutation(internal.catalogChoices.packReleasePart, {
      releaseNumber: 1,
      part,
    }),
  ).toBe('packed');
  const read = () => owner.query(api.catalogChoices.releasePart, { part });
  const old = await read();
  const first = await t.query(internal.catalogRelease.inspect, {
    releaseNumber: 1,
  });
  await prepare(t, featRows(0, 4, 200), 2, {
    releaseNumber: 1,
    artifactFingerprint: first.manifest.artifactFingerprint,
  });
  const runId = await reconcile(t, scope.characterId, 2);
  expect(await read()).toEqual(old);
  await t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(runId, 2),
  );
  const current = await read();
  expect(current.definitions).not.toEqual(old.definitions);
  expect(current.definitions).toHaveLength(4);
  expect(
    await t.mutation(internal.catalogChoices.packReleasePart, {
      releaseNumber: 2,
      part,
    }),
  ).toBe('packed');
  expect(await read()).toEqual(current);
});

test('an oversized window remains readable without a pack', async () => {
  const fixture = await releaseFixture(modules);
  const { t, owner } = fixture;
  await selectRelease(fixture, featRows(0, 55, 20000));
  const [part] = await t.query(internal.catalogChoices.packPlan, {});
  if (!part) throw new Error('Missing window');
  expect(
    await t.mutation(internal.catalogChoices.packReleasePart, {
      releaseNumber: 1,
      part,
    }),
  ).toBe('skipped');
  expect(
    await t.run((ctx) => ctx.db.query('catalogChoicePack').first()),
  ).toBeNull();
  const answer = await owner.query(api.catalogChoices.releasePart, { part });
  expect(answer.definitions).toHaveLength(55);
});

test('upload checks one indexed commitment and retries cheaply past the first group of 32 batches', async () => {
  const { t } = await releaseFixture(modules);
  const rows = featRows(0, 199).map((row) => [
    parse(catalogReleaseRowValidator, row),
  ]);
  const manifest = await manifestForBatches(rows);
  await t.mutation(internal.catalogRelease.begin, { manifest });
  const write = internal.catalogRelease.writeBatch;
  for (const [batchIndex, batch] of rows.slice(0, 33).entries())
    expect(
      await t.mutation(write, {
        releaseNumber: 1,
        batchIndex,
        rows: batch,
        progressOnly: true,
      }),
    ).toEqual({ nextBatchIndex: batchIndex + 1 });
  const args = { releaseNumber: 1, batchIndex: 32, rows: rows[32] ?? [] };
  const retry = (progressOnly?: true) =>
    t.run((ctx) =>
      measure(ctx, () => ctx.runMutation(write, { ...args, progressOnly })),
    );
  const full = await retry();
  const small = await retry(true);
  expect(small.writes).toBe(0);
  expect(small.bytes).toBeLessThan(full.bytes / 3);
  expect(await t.mutation(write, args)).toMatchObject({
    manifest,
    nextBatchIndex: 33,
  });
  await expect(
    t.mutation(write, { ...args, progressOnly: true, batchIndex: 31 }),
  ).rejects.toThrow('differs from immutable output');
  await t.run(async (ctx) => {
    const groups = await ctx.db.query('catalogReleaseBatches').collect();
    const group = groups.find((row) => row.firstBatchIndex === 32);
    if (!group) throw new Error('Expected the second group');
    await ctx.db.delete('catalogReleaseBatches', group._id);
  });
  await expect(retry(true)).rejects.toThrow('manifest batches are incomplete');
});
