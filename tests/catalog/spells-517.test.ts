// @vitest-environment node
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import review from '../../scripts/catalog/legal/spells-517.json';
import { reviewedCuration as curation } from '../../scripts/catalog/reviewed-curation-data';
import { importCatalog } from '../../scripts/catalog/import';
import { reviewedAdmission } from '../../src/lib/catalog/reviewed-data';
import { assessWithUnclearedHolds } from './uncleared-holds';

const keys = review.candidates.map((row) => row.externalKey);
const fixtureRoot = resolve('tests/fixtures/spells-517');
const inputs = {
  systemPath: join(fixtureRoot, 'pf1'),
  contentPath: join(fixtureRoot, 'pf1-content'),
  candidateKeys: keys,
  remaps: [],
  curation,
  wholeCorpus: false,
};
const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporary
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

it('invalidates the exact checked description if Blur’s source miss chance changes', async () => {
  const work = resolve('.scratch/spells-517-test-work');
  await mkdir(work, { recursive: true });
  const root = await mkdtemp(join(work, 'changed-description-'));
  temporary.push(root);
  await cp(fixtureRoot, root, { recursive: true, dereference: true });
  const sourcePath = join(root, 'pf1/packs/spells/blur.18kryvj2dfuymk9d.yaml');
  const raw = await readFile(sourcePath, 'utf8');
  expect(raw).toContain('20% miss chance');
  await writeFile(
    sourcePath,
    raw.replace('20% miss chance', '30% miss chance'),
  );
  const artifact = await importCatalog({
    ...inputs,
    systemPath: join(root, 'pf1'),
    contentPath: join(root, 'pf1-content'),
    wholeCorpus: false,
  });
  expect(artifact.curation.stale).toContainEqual(
    expect.objectContaining({
      externalKey: 'pf1/18kryvj2dfuymk9d',
      kind: 'description',
    }),
  );
  expect(
    artifact.curation.applied.some(
      (row) => row.externalKey === 'pf1/18kryvj2dfuymk9d',
    ),
  ).toBe(false);
  expect(
    artifact.catalog.entries.find(
      (row) => row.externalKey === 'pf1/18kryvj2dfuymk9d',
    )?.modifiers,
  ).toEqual([]);
  expect(
    assessWithUnclearedHolds({ artifact, ...reviewedAdmission }).admitted,
  ).toEqual([]);
});
