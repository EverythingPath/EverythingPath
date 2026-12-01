// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';
import review from '../../scripts/catalog/legal/spells-521.json';
import { reviewedCuration as curation } from '../../scripts/catalog/reviewed-curation-data';
import { importCatalog } from '../../scripts/catalog/import';
import { upstreamRecord } from '../../scripts/catalog/records';
import { reviewedAdmission } from '../../src/lib/catalog/reviewed-data';
import provenance from '../fixtures/spells-521/provenance.json';
import preview from '../fixtures/spells-521/preview.json';
import { isWaveCl7Row } from './launch-reassessment';
import { assessBatchAdmission } from './batch-admission';

const keys = review.candidates.map((row) => row.externalKey);
// Wave CL6 (#517, #519 and #520) re-assesses and admits Wrath, which Shared
// Wrath (#519) reaches, in place.
const WRATH = 'pf1/5zrqn8bj3jxm05pl';
const waveCl7 = review.candidates.filter((row) => isWaveCl7Row(row));
const waveCl7Admitted = waveCl7
  .filter((row) => row.disposition === 'admitted')
  .map((row) => row.externalKey);
const fixtureRoot = resolve('tests/fixtures/spells-521');
const inputs = {
  systemPath: join(fixtureRoot, 'pf1'),
  contentPath: join(fixtureRoot, 'pf1-content'),
  candidateKeys: keys,
  remaps: [],
  curation,
  wholeCorpus: false,
};

it('reproduces the held-only preview with all Sources and separate outstanding calculation diagnostics', async () => {
  const artifact = await importCatalog(inputs);
  expect(artifact.catalog.entries).toEqual(preview.entries);
  expect(artifact.comparison.summary).toMatchObject({
    upstreamRecords: 100,
    admitted: 100,
    excluded: 0,
    unassigned: 0,
  });
  expect(artifact.catalog.entries.map((row) => row.externalKey).sort()).toEqual(
    [...keys].sort(),
  );
  expect(artifact.curation.passed).toBe(true);
  expect(artifact.curation.summary).toMatchObject({
    required: 0,
    checked: 0,
    missing: 0,
    descriptions: { candidates: 100, checked: 100, drafted: 0 },
  });
  expect(artifact.curation.unresolvedMechanics).toEqual([]);
  expect(
    artifact.catalog.entries.reduce(
      (count, row) => count + (row.situationalNotes?.length ?? 0),
      0,
    ),
  ).toBe(109);
  const outstanding = review.candidates.filter(
    (row) => row.mechanicsReview.outstanding.length > 0,
  );
  expect(outstanding).toHaveLength(51);
  expect(
    artifact.curation.unresolvedDescriptions
      .map((row) => row.externalKey)
      .sort(),
  ).toEqual(outstanding.map((row) => row.externalKey).sort());
  for (const row of artifact.curation.unresolvedDescriptions) {
    const candidate = outstanding.find(
      (candidate) => candidate.externalKey === row.externalKey,
    );
    expect(
      row.diagnostics
        .filter((diagnostic) => diagnostic.kind === 'unresolved')
        .map((diagnostic) => diagnostic.text)
        .sort(),
    ).toEqual([...(candidate?.mechanicsReview.outstanding ?? [])].sort());
  }
  for (const entry of artifact.catalog.entries) {
    expect(entry.detail.kind).toBe('spell');
    expect(entry.modifiers, entry.name).toEqual([]);
    expect(entry.sourceKey, entry.name).toBeUndefined();
    const source = provenance.rawSources.find(
      (row) => row.externalKey === entry.externalKey,
    );
    if (!source) throw new Error(`Missing Spell fixture ${entry.externalKey}`);
    const raw = upstreamRecord.parse(
      parse(await readFile(join(inputs.systemPath, source.path), 'utf8')),
    );
    const sources = z
      .array(
        z.object({
          id: z.string().optional(),
          name: z.string().optional(),
          pages: z.union([z.string(), z.number()]),
        }),
      )
      .parse(raw.system.sources);
    expect(entry.sources).toEqual(
      sources.map((row) => ({
        book: row.id ?? row.name,
        pages: String(row.pages),
      })),
    );
  }
  const gate = assessBatchAdmission({ artifact, ...reviewedAdmission });
  // The committed preview predates waves CL6 and CL7, which admit Wrath and
  // 12 class-list-only Spells.
  expect(gate.admitted.map((row) => row.externalKey).sort()).toEqual(
    [WRATH, ...waveCl7Admitted].sort(),
  );
  expect(
    [
      ...new Set(
        [
          ...gate.admitted,
          ...gate.held,
          ...gate.failures,
          ...gate.dependentOmissions,
        ].map((row) => row.externalKey),
      ),
    ].sort(),
  ).toEqual([...keys].sort());
});
