// @vitest-environment node
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import keys from '../../scripts/catalog/spells-516-candidates.json';
import { reviewedCuration as curation } from '../../scripts/catalog/reviewed-curation-data';
import { importCatalog } from '../../scripts/catalog/import';
import { reviewedAdmission } from '../../src/lib/catalog/reviewed-data';
import { review } from '../fixtures/spells-516/data';
import { assessBatchAdmission } from './batch-admission';
import { withAliasedNoticeAdmissions } from './aliased-notice-admissions';

const fixtureRoot = resolve('tests/fixtures/spells-516');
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
const launch = review.launchReassessment;
// Wave CL2 (#525 and #537) admits Forceful Hand and Owl's Wisdom; Clenched
// Fist and Owl's Wisdom, Mass, which link them, follow the gate (option B,
// laterMoves). Bounded, without their links, they still fail.
const laterMoved = (launch.laterMoves ?? []).map((move) => move.externalKey);
const waveAdmitted = launch.admittedKeys.filter(
  (key) => !laterMoved.includes(key),
);
/**
 * The wave's admitted rows, with Bull's Strength since PZO9413's alias and
 * Disfiguring Touch since PZO1139's (notice-alias-1).
 */
const admittedNow = withAliasedNoticeAdmissions(waveAdmitted, keys);
const ours = (rows: { externalKey: string }[]) =>
  rows
    .map((current) => current.externalKey)
    .filter((key) => keys.includes(key))
    .sort();

it('invalidates the exact checked description when the source bonus text changes', async () => {
  const work = resolve('.scratch/spells-516-test-work');
  await mkdir(work, { recursive: true });
  const root = await mkdtemp(join(work, 'changed-description-'));
  temporary.push(root);
  await cp(fixtureRoot, root, { recursive: true, dereference: true });
  const sourcePath = join(
    root,
    'pf1/packs/spells/protection-from-spells.0kppkhsencd6tzvh.yaml',
  );
  const raw = await readFile(sourcePath, 'utf8');
  expect(raw).toContain('+8 resistance bonus');
  await writeFile(
    sourcePath,
    raw.replace('+8 resistance bonus', '+9 resistance bonus'),
  );
  const changed = await importCatalog({
    ...inputs,
    systemPath: join(root, 'pf1'),
    contentPath: join(root, 'pf1-content'),
    wholeCorpus: false,
  });
  expect(changed.curation.stale).toContainEqual(
    expect.objectContaining({
      externalKey: 'pf1/0kppkhsencd6tzvh',
      kind: 'description',
    }),
  );
  expect(changed.curation.summary.descriptions.checked).toBe(43);
  expect(
    changed.curation.applied.some(
      (record) => record.externalKey === 'pf1/0kppkhsencd6tzvh',
    ),
  ).toBe(false);
  expect(
    changed.catalog.entries.find(
      (entry) => entry.externalKey === 'pf1/0kppkhsencd6tzvh',
    )?.modifiers,
  ).toEqual([]);
  // Protection from Spells is an admitted launch row: the changed body
  // invalidates its binding, and only it leaves the admitted rows.
  expect(launch.admittedKeys).toContain('pf1/0kppkhsencd6tzvh');
  expect(
    ours(
      assessBatchAdmission({ artifact: changed, ...reviewedAdmission })
        .admitted,
    ),
  ).toEqual(admittedNow.filter((key) => key !== 'pf1/0kppkhsencd6tzvh'));
});
