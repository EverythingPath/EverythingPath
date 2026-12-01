// @vitest-environment node
import { z } from 'zod';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { reviewedCuration as curation } from '../../scripts/catalog/reviewed-curation-data';
import {
  importCatalog,
  draftCatalogCuration,
} from '../../scripts/catalog/import';
import {
  sourceDescription,
  upstreamRecord,
} from '../../scripts/catalog/records';
import provenance from '../fixtures/feats-333/provenance.json';
import preview from '../fixtures/feats-333/preview.json';

const inputs = {
  systemPath: resolve('tests/fixtures/feats-333/pf1'),
  contentPath: resolve('tests/fixtures/feats-333/pf1-content'),
  remaps: [],
  curation,
  wholeCorpus: false,
};
function entry(name: string) {
  const row = preview.entries.find((row) => row.name === name);
  if (!row) throw new Error(`Missing feat: ${name}`);
  return row;
}

it('reproduces all numeric and readable note output with 13 checked descriptions and zero required mechanics', async () => {
  const artifact = await importCatalog(inputs);
  const facts = (row: {
    externalKey: string;
    modifiers: unknown;
    sources?: unknown;
    situationalNotes?: unknown;
  }) => ({
    externalKey: row.externalKey,
    modifiers: row.modifiers,
    sources: row.sources,
    situationalNotes: row.situationalNotes,
  });
  expect(artifact.catalog.entries).toHaveLength(13);
  expect(artifact.catalog.entries.map(facts)).toEqual(
    preview.entries.map(facts),
  );
  expect(artifact.curation.summary).toMatchObject({
    required: 0,
    checked: 0,
    drafted: 0,
    missing: 0,
    descriptions: { candidates: 13, checked: 13, drafted: 0 },
  });
  expect(artifact.curation.passed).toBe(true);
  expect(artifact.curation.stale).toEqual([]);
  expect(artifact.curation.unresolvedMechanics).toEqual([]);
  const descriptions = curation.records.filter((r) =>
    provenance.candidates.some((c) => c.externalKey === r.externalKey),
  );
  expect(descriptions).toHaveLength(13);
  expect(descriptions.every((r) => r.status === 'checked')).toBe(true);
  expect(
    artifact.catalog.entries.every(
      (e) => (e.situationalNotes?.length ?? 0) > 0,
    ),
  ).toBe(true);
});

it('applies explicit Lunge description review outside the scanner predicate and invalidates changed source text', async () => {
  const unrevised = await draftCatalogCuration({
    ...inputs,
    curation: { records: [] },
    descriptions: true,
    wholeCorpus: false,
  });
  expect(unrevised.added).toHaveLength(6);
  expect(
    unrevised.added.some((r) => r.externalKey === entry('Lunge').externalKey),
  ).toBe(false);
  const scratchRoot = resolve('.scratch/curation-333');
  await mkdir(scratchRoot, { recursive: true });
  const root = await mkdtemp(join(scratchRoot, 'changed-lunge-'));
  try {
    await cp(resolve('tests/fixtures/feats-333/pf1'), join(root, 'pf1'), {
      recursive: true,
      dereference: true,
    });
    await cp(
      resolve('tests/fixtures/feats-333/pf1-content'),
      join(root, 'pf1-content'),
      { recursive: true, dereference: true },
    );
    const paths = {
      ...inputs,
      systemPath: join(root, 'pf1'),
      contentPath: join(root, 'pf1-content'),
      wholeCorpus: false,
    };
    const before = await importCatalog(paths);
    expect(
      before.catalog.entries.find((r) => r.name === 'Lunge')?.modifiers,
    ).toEqual(entry('Lunge').modifiers);
    const source = provenance.candidates.find(
      (c) => c.externalKey === entry('Lunge').externalKey,
    );
    if (!source) throw new Error('Missing Lunge source');
    const filename = join(paths.systemPath, source.source.path);
    const raw = upstreamRecord.parse(parse(await readFile(filename, 'utf8')));
    raw.system.description = {
      ...z.record(z.string(), z.unknown()).parse(raw.system.description),
      value: sourceDescription(raw).replace('-2 penalty', '-3 penalty'),
    };
    await writeFile(filename, stringify(raw));
    const changed = await importCatalog(paths);
    expect(
      changed.catalog.entries.find((r) => r.name === 'Lunge')?.modifiers,
    ).toEqual([]);
    expect(changed.curation.stale).toContainEqual(
      expect.objectContaining({
        externalKey: entry('Lunge').externalKey,
        kind: 'description',
      }),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
