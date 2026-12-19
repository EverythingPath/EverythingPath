/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { expect, test } from 'vitest';
import {
  releaseFingerprint,
  verifyCatalogReleaseManifest,
  type CatalogReleaseManifest,
} from '../src/lib/catalog/release-schema';
import { featRows } from '../tests/catalog-limits-release';
import {
  activationArgs,
  allocateReleaseIdentities,
  buildRelease,
  prepare,
  reconcile,
  releaseFixture,
  writeBatch,
} from '../tests/catalog-release-fixture';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';

// release-header (PRD #251, LA7): the release document holds its manifest
// without the batches, which are in rows of their own, at most 32 to a row.
// Every catalog read takes the document (a sheet read, each part of the
// catalog list, each reconciliation step), and only preparation reads the
// batches: on release 19 they were 23 kB of the 25 kB document. A document
// stored before the rows existed holds its batches until `compactManifests`
// moves them, and preparation reads either form.

const modules = import.meta.glob('./**/*.ts');

type Fixture = Awaited<ReturnType<typeof releaseFixture>>;

/** The release's document, and its rows of batches in manifest order. */
async function readStored({ t }: Fixture, releaseNumber = 1) {
  return t.run(async (ctx) => {
    const release = await ctx.db
      .query('catalogRelease')
      .withIndex('by_releaseNumber', (q) =>
        q.eq('releaseNumber', releaseNumber),
      )
      .unique();
    if (!release) throw new Error('Missing release');
    const rows = await ctx.db
      .query('catalogReleaseBatches')
      .withIndex('by_releaseId_and_firstBatchIndex', (q) =>
        q.eq('releaseId', release._id),
      )
      .collect();
    return {
      release,
      firsts: rows.map((row) => row.firstBatchIndex),
      batches: rows.flatMap((row) => row.batches),
    };
  });
}

/** Stores the release as a document did before its batches were rows. */
async function holdBatchesInDocument(
  { t }: Fixture,
  batches: NonNullable<Doc<'catalogRelease'>['manifest']['batches']>,
  releaseNumber = 1,
) {
  await t.run(async (ctx) => {
    const release = await ctx.db
      .query('catalogRelease')
      .withIndex('by_releaseNumber', (q) =>
        q.eq('releaseNumber', releaseNumber),
      )
      .unique();
    if (!release) throw new Error('Missing release');
    const rows = await ctx.db
      .query('catalogReleaseBatches')
      .withIndex('by_releaseId_and_firstBatchIndex', (q) =>
        q.eq('releaseId', release._id),
      )
      .collect();
    for (const row of rows)
      await ctx.db.delete('catalogReleaseBatches', row._id);
    await ctx.db.patch('catalogRelease', release._id, {
      manifest: { ...release.manifest, batches },
    });
  });
}

const inspect = ({ t }: Fixture, releaseNumber = 1) =>
  t.query(internal.catalogRelease.inspect, { releaseNumber });

test('a prepared release holds its manifest without the batches, which are in a row of their own in manifest order, and the status still answers the manifest whole', async () => {
  const fixture = await releaseFixture(modules);
  // 250 Feats: more than two batches of at most 100 rows.
  const artifact = await prepare(fixture.t, featRows(0, 250));
  expect(artifact.manifest.batches.length).toBeGreaterThan(2);
  const stored = await readStored(fixture);
  expect(stored.release.manifest).not.toHaveProperty('batches');
  expect(stored.release.batchCount).toBe(artifact.manifest.batches.length);
  expect(stored.batches).toEqual(artifact.manifest.batches);
  expect(stored.firsts).toEqual([0]);
  const status = await inspect(fixture);
  expect(status.manifest).toEqual(artifact.manifest);
  await verifyCatalogReleaseManifest(status.manifest);
  // Beginning the same release again answers the same manifest.
  const again = await fixture.t.mutation(internal.catalogRelease.begin, {
    manifest: artifact.manifest,
  });
  expect(again).toEqual(status);
  expect(
    await fixture.t.query(internal.catalogRelease.manifestsHoldingBatches, {}),
  ).toEqual([]);
});

test('the document does not grow with the release: one of 3,300 rows, whose batches fill more than one row, is no larger than one of 20', async () => {
  const store = async (count: number) => {
    const fixture = await releaseFixture(modules);
    const artifact = await prepare(fixture.t, featRows(0, count));
    const stored = await readStored(fixture);
    expect(stored.batches).toEqual(artifact.manifest.batches);
    expect((await inspect(fixture)).manifest).toEqual(artifact.manifest);
    return { ...stored, bytes: JSON.stringify(stored.release).length };
  };
  const small = await store(20);
  const large = await store(3_300);
  expect(small.firsts).toEqual([0]);
  // More than 32 batches of at most 100 rows: a second row from batch 32 on.
  expect(large.batches.length).toBeGreaterThan(32);
  expect(large.firsts).toEqual([0, 32]);
  // Counts and fingerprints of the same width: a few digits apart.
  expect(Math.abs(large.bytes - small.bytes)).toBeLessThan(16);
  expect(large.bytes).toBeLessThan(2_500);
}, 120_000);

test('a release whose document still holds its batches is prepared as before, and compactManifests moves them to rows without changing the manifest', async () => {
  const fixture = await releaseFixture(modules);
  const { t } = fixture;
  // The first release has more batches than one row holds.
  const first = await prepare(t, featRows(0, 3_300));
  await holdBatchesInDocument(fixture, first.manifest.batches);
  expect((await inspect(fixture)).manifest).toEqual(first.manifest);
  // A second release, begun as a document stored before the rows existed
  // and written batch by batch from that form.
  const { buildCatalogRelease } =
    await import('../scripts/catalog/release-batches');
  const { catalogRuntimeCompatibility } =
    await import('../src/lib/catalog/runtime-compatibility');
  const second = await buildCatalogRelease({
    releaseNumber: 2,
    baseRelease: null,
    compatibility: catalogRuntimeCompatibility,
    inputs: {
      upstream: {},
      remaps: {},
      curation: {},
      localData: {},
      parsers: {},
      sanitizers: {},
      ruleResources: {},
      legal: {},
      attribution: {},
    },
    rows: featRows(0, 150, 32),
  });
  await t.mutation(internal.catalogRelease.begin, {
    manifest: second.manifest,
  });
  await holdBatchesInDocument(fixture, second.manifest.batches, 2);
  const [firstBatch, secondBatch] = second.batches;
  if (!firstBatch || !secondBatch) throw new Error('Expected two batches');
  // Its commitments are read from the document: another batch's rows refuse.
  await expect(
    t.mutation(writeBatch, {
      releaseNumber: 2,
      batchIndex: 0,
      rows: secondBatch,
    }),
  ).rejects.toThrow('Catalog Release batch differs from immutable output');
  const written = await t.mutation(writeBatch, {
    releaseNumber: 2,
    batchIndex: 0,
    rows: firstBatch,
  });
  expect(written).toMatchObject({ nextBatchIndex: 1 });
  expect(written.manifest).toEqual(second.manifest);
  // The same release begun again is the same manifest, from the document.
  expect(
    await t.mutation(internal.catalogRelease.begin, {
      manifest: second.manifest,
    }),
  ).toEqual(written);

  expect(
    await t.query(internal.catalogRelease.manifestsHoldingBatches, {}),
  ).toEqual([1, 2]);
  expect(
    await t.mutation(internal.catalogRelease.compactManifests, {}),
  ).toEqual({ releaseNumbers: [1, 2], isDone: true });
  for (const [releaseNumber, artifact] of [
    [1, first],
    [2, second],
  ] as const) {
    const stored = await readStored(fixture, releaseNumber);
    expect(stored.release.manifest).not.toHaveProperty('batches');
    expect(stored.batches).toEqual(artifact.manifest.batches);
    expect(stored.firsts).toEqual(releaseNumber === 1 ? [0, 32] : [0]);
    const status = await inspect(fixture, releaseNumber);
    expect(status.manifest).toEqual(artifact.manifest);
    expect(await releaseFingerprint(status.manifest)).toBe(
      await releaseFingerprint(artifact.manifest),
    );
  }
  // Preparation goes on from the rows, which hold the same commitments, and
  // a second run moves nothing.
  await expect(
    t.mutation(writeBatch, {
      releaseNumber: 2,
      batchIndex: 1,
      rows: firstBatch,
    }),
  ).rejects.toThrow('Catalog Release batch differs from immutable output');
  expect(
    await t.mutation(writeBatch, {
      releaseNumber: 2,
      batchIndex: 1,
      rows: secondBatch,
    }),
  ).toMatchObject({ nextBatchIndex: 2 });
  expect(
    await t.mutation(internal.catalogRelease.compactManifests, {}),
  ).toEqual({ releaseNumbers: [], isDone: true });
  expect(
    await t.query(internal.catalogRelease.manifestsHoldingBatches, {}),
  ).toEqual([]);
}, 120_000);

test('rows that are not the batches the document counts refuse the manifest, and compactManifests refuses a document whose release already has rows', async () => {
  const fixture = await releaseFixture(modules);
  const { t } = fixture;
  const artifact = await prepare(t, featRows(0, 250));
  const takeRow = () =>
    t.run(async (ctx) => {
      const last = (await ctx.db.query('catalogReleaseBatches').collect()).at(
        -1,
      );
      if (!last) throw new Error('Missing row of batches');
      await ctx.db.delete('catalogReleaseBatches', last._id);
      const { _id, _creationTime, ...row } = last;
      return row;
    });
  type Row = Awaited<ReturnType<typeof takeRow>>;
  const putRow = (row: Row) =>
    t.run(async (ctx) => {
      await ctx.db.insert('catalogReleaseBatches', row);
    });
  const row = await takeRow();
  const refusal = 'Catalog Release manifest batches are incomplete';
  await expect(inspect(fixture)).rejects.toThrow(refusal);
  await expect(
    t.mutation(internal.catalogRelease.begin, { manifest: artifact.manifest }),
  ).rejects.toThrow(refusal);
  // A row that starts past the first batch, and one a batch short, are no
  // better.
  await putRow({ ...row, firstBatchIndex: 1 });
  await expect(inspect(fixture)).rejects.toThrow(refusal);
  await takeRow();
  await putRow({ ...row, batches: row.batches.slice(1) });
  await expect(inspect(fixture)).rejects.toThrow(refusal);
  // Nor are two rows that both start at the first batch.
  await takeRow();
  await putRow(row);
  await putRow(row);
  await expect(inspect(fixture)).rejects.toThrow(refusal);

  // A document that holds its batches beside rows of its own: nothing moves.
  const compact = () =>
    t.mutation(internal.catalogRelease.compactManifests, {});
  const inconsistent = 'Catalog Release 1 manifest batches are inconsistent';
  await t.run(async (ctx) => {
    const release = await ctx.db.query('catalogRelease').first();
    if (!release) throw new Error('Missing release');
    await ctx.db.patch('catalogRelease', release._id, {
      manifest: { ...release.manifest, batches: artifact.manifest.batches },
    });
  });
  await expect(compact()).rejects.toThrow(inconsistent);
  expect((await readStored(fixture)).firsts).toEqual([0, 0]);
  // Nor does one whose batches are not the number it counts, or do not
  // reproduce its manifest's fingerprints: the refusal names the release.
  const [firstBatch, ...others] = artifact.manifest.batches;
  if (!firstBatch) throw new Error('Missing batch');
  await holdBatchesInDocument(fixture, others);
  await expect(compact()).rejects.toThrow(inconsistent);
  await holdBatchesInDocument(fixture, [...others, firstBatch]);
  await expect(compact()).rejects.toThrow(
    'Catalog Release 1 manifest does not verify: Catalog Release manifest fingerprint mismatch.',
  );
  const stored = await readStored(fixture);
  expect(stored.firsts).toEqual([]);
  expect(stored.release.manifest.batches).toEqual([...others, firstBatch]);
  expect(
    await t.query(internal.catalogRelease.manifestsHoldingBatches, {}),
  ).toEqual([1]);
});

test('a release whose document still holds its batches is finalized, activated and the comparison base of the next release, whose reconciliation reads it', async () => {
  const fixture = await releaseFixture(modules);
  const { t, scope } = fixture;
  const first = await buildRelease(featRows(0, 120));
  await t.mutation(internal.catalogRelease.begin, { manifest: first.manifest });
  await holdBatchesInDocument(fixture, first.manifest.batches);
  for (const [batchIndex, rows] of first.batches.entries())
    await t.mutation(writeBatch, { releaseNumber: 1, batchIndex, rows });
  const finalized = await t.mutation(internal.catalogRelease.finalize, {
    releaseNumber: 1,
  });
  expect(finalized).toMatchObject({ state: 'prepared' });
  expect(finalized.manifest).toEqual(first.manifest);
  // Finalized again it answers the same, and its batches stay where they
  // were.
  expect(
    await t.mutation(internal.catalogRelease.finalize, { releaseNumber: 1 }),
  ).toEqual(finalized);
  expect((await readStored(fixture)).release.manifest.batches).toEqual(
    first.manifest.batches,
  );
  await allocateReleaseIdentities(t);
  await t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(await reconcile(t, scope.characterId)),
  );
  // The next release is begun against it and reconciled from it.
  const second = await prepare(t, featRows(0, 130), 2, {
    releaseNumber: 1,
    artifactFingerprint: first.manifest.artifactFingerprint,
  });
  await allocateReleaseIdentities(t, 2);
  const runId = await reconcile(t, scope.characterId, 2);
  // Moving the selected release's batches changes neither manifest, and the
  // reconciled release is activated after it.
  expect(
    await t.mutation(internal.catalogRelease.compactManifests, {}),
  ).toEqual({ releaseNumbers: [1], isDone: true });
  expect((await inspect(fixture)).manifest).toEqual(first.manifest);
  expect((await inspect(fixture, 2)).manifest).toEqual(second.manifest);
  await t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(runId, 2),
  );
  expect(
    await t.query(internal.catalogReleaseActivation.status, {}),
  ).toMatchObject({ releaseNumber: 2 });
}, 120_000);

test('compactManifests moves whole releases, at most 4,096 batches a call, and says when more are left', async () => {
  const fixture = await releaseFixture(modules);
  const { t } = fixture;
  const { manifest: seed } = await buildRelease(featRows(0, 20));
  // Five releases of 1,024 batches, the most a manifest names, stored as
  // documents were before the rows existed.
  const manifests: CatalogReleaseManifest[] = [];
  for (let releaseNumber = 1; releaseNumber <= 5; releaseNumber++) {
    const batches = await Promise.all(
      Array.from({ length: 1_024 }, async (_, index) => ({
        fingerprint: await releaseFingerprint([releaseNumber, index]),
        rowCount: 1,
        byteCount: 1,
      })),
    );
    const { artifactFingerprint: _seeded, ...body } = {
      ...seed,
      releaseNumber,
      batches,
      outputFingerprint: await releaseFingerprint(batches),
    };
    manifests.push({
      ...body,
      artifactFingerprint: await releaseFingerprint(body),
    });
  }
  await t.run(async (ctx) => {
    for (const manifest of manifests)
      await ctx.db.insert('catalogRelease', {
        releaseNumber: manifest.releaseNumber,
        state: 'prepared',
        baseReleaseNumber: null,
        manifest,
        nextBatchIndex: 1_024,
        batchCount: 1_024,
        stagedRows: 0,
        reportCategories: [],
        legalKeys: [],
      });
  });
  expect(
    await t.mutation(internal.catalogRelease.compactManifests, {}),
  ).toEqual({ releaseNumbers: [1, 2, 3, 4], isDone: false });
  expect(
    await t.query(internal.catalogRelease.manifestsHoldingBatches, {}),
  ).toEqual([5]);
  expect(
    await t.mutation(internal.catalogRelease.compactManifests, {}),
  ).toEqual({ releaseNumbers: [5], isDone: true });
  for (const manifest of manifests)
    expect((await inspect(fixture, manifest.releaseNumber)).manifest).toEqual(
      manifest,
    );
  // The most batches a manifest names are 32 rows of 32.
  const stored = await readStored(fixture, 5);
  expect(stored.release.manifest).not.toHaveProperty('batches');
  expect(stored.firsts).toEqual(
    Array.from({ length: 32 }, (_, index) => index * 32),
  );
}, 120_000);

test('compactManifests is fenced by maintenance and a stale Write Epoch as every release writer is', async () => {
  const fixture = await releaseFixture(modules);
  const { t } = fixture;
  const artifact = await prepare(t, featRows(0, 120));
  await holdBatchesInDocument(fixture, artifact.manifest.batches);
  const run = await t.mutation(internal.initialMigration.start, {
    operationId: 'compact-gate',
    expectedEpoch: 0,
    frontendBuild: 'build',
    catalogManifest: 'manifest',
    maintenanceBudgetMs: 60000,
  });
  await expect(
    t.mutation(internal.catalogRelease.compactManifests, {}),
  ).rejects.toThrow('MAINTENANCE');
  await t.mutation(internal.initialMigration.abortBeforeActivation, {
    runId: run.runId,
    epoch: run.epoch,
  });
  await expect(
    t.mutation(internal.catalogRelease.compactManifests, {}),
  ).rejects.toThrow('RELOAD_REQUIRED');
  expect(
    await t.mutation(internal.catalogRelease.compactManifests, {
      writeEpoch: 2,
    }),
  ).toEqual({ releaseNumbers: [1], isDone: true });
});
