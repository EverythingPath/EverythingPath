// @vitest-environment node
// unchained-link (PRD #251): the reviewed map of the four Pathfinder
// Unchained classes to their originals (scripts/catalog/unchained-counterparts.ts),
// what the import writes from it, and what the sheet makes of the link on the
// classes as imported (root's decision 2026-12-05; ORCH research
// unchained-counterpart-link, Q5).
import { readdir, readFile } from 'node:fs/promises';
import { afterAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { importCatalog } from '../../scripts/catalog/import';
import { pcgenPin, pins } from '../../scripts/catalog/inventory';
import { pcgenOwnerSelection } from '../../scripts/catalog/pcgen-owners';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import { unchainedCounterparts } from '../../scripts/catalog/unchained-counterparts';
import { importedCatalogEntrySchema } from '../../src/lib/catalog/imported-entry-schema';
import {
  calculateCharacterSheet,
  type CharacterSheetInput,
} from '../../src/lib/character-sheet';
import {
  ownerEmissionFoundryFiles,
  pcgenOwnerEmissionFiles,
} from '../fixtures/pcgen-file-lists/owner-emission-files';
import { materializePinnedTree, pinnedRecordFile, pinnedStore } from './pinned-sources';
import { character } from './rule-value-sheets';

/**
 * The four pairs, each Unchained class's pf1 key to its original's, as
 * reviewed (PCGen pu_abilities_class.lst:114-117), stated here apart from
 * the production map.
 */
const expectedPairs = {
  'pf1/W3EjUgYLJ1D9qDKw': 'pf1/g3pq7xWWdUVYw6ai',
  'pf1/5mQIOIw4hDhlREPo': 'pf1/W8dxwZ1CZiwLKsqr',
  'pf1/5tsZI6zk29yX1ckA': 'pf1/24b0LaabeAlUx5gN',
  'pf1/5iDrtRQMuIhLymUA': 'pf1/BrnHPJ2EVSQSyNQ8',
};
const monk = 'pf1/W8dxwZ1CZiwLKsqr';
const unchainedMonk = 'pf1/5mQIOIw4hDhlREPo';
const scaledFist = 'everythingpath/monk-scaled-fist';

/**
 * The refusals of a map's rows: one for each key of a row that is not a
 * class record at the pin (no store record, or a record whose `type` is not
 * `class`), naming the row and the key.
 */
async function rowRefusals(map: Readonly<Record<string, string>>) {
  const refusals: string[] = [];
  for (const [unchained, original] of Object.entries(map))
    for (const key of [unchained, original]) {
      const file = await pinnedRecordFile(key).catch(() => undefined);
      const type = file
        ? (parse(await readFile(`${pinnedStore}/${file}`, 'utf8')) as {
            type?: unknown;
          }).type
        : undefined;
      if (type !== 'class')
        refusals.push(
          `${unchained} → ${original}: ${key} is not a class at the pin`,
        );
    }
  return refusals;
}

describe('the reviewed map', () => {
  it('names four pairs, each key a class at the pin', async () => {
    expect(unchainedCounterparts).toEqual(expectedPairs);
    expect(await rowRefusals(unchainedCounterparts)).toEqual([]);
  });

  it('refuses a row whose original is a class feature, and one whose key the pin lacks', async () => {
    expect(
      await rowRefusals({
        // Stunning Fist (pf1 packs/class-abilities), not a class.
        [unchainedMonk]: 'pf1/2ausI8g6SsmbOpgF',
        'pf1/0000000000000000': monk,
      }),
    ).toEqual([
      'pf1/5mQIOIw4hDhlREPo → pf1/2ausI8g6SsmbOpgF: pf1/2ausI8g6SsmbOpgF is not a class at the pin',
      'pf1/0000000000000000 → pf1/W8dxwZ1CZiwLKsqr: pf1/0000000000000000 is not a class at the pin',
    ]);
  });
});

/** Every class record of the pinned store (pf1 packs/classes). */
const classFiles = (
  await readdir(`${pinnedStore}/pf1/${pins.pf1.directory}/classes`)
).map((name) => `pf1/${pins.pf1.directory}/classes/${name}`);
/**
 * The class features the Monk and Monk (Unchained) records link (their
 * `links.classAssociations`), from the store, so each class as imported
 * grants all of them.
 */
const monkFeatureFiles = [
  'style-strikes-uc.0eJ9MA8iVuOG8VJi',
  'stunning-fist.2ausI8g6SsmbOpgF',
  'ki-pool.2Og23i3rRXu5QQlg',
  'ac-bonus-mnk.4zVndIJ8NMWWzl1T',
  'timeless-body.5JlthJkVGEHPZypG',
  'ki-pool-uc.7BfYNNkYjjBevun8',
  'purity-of-body.82G7gl4C1AvtSHI4',
  'still-mind.8VUae7CIgCidvSfg',
  'unarmed-strike.a4SPdPuOFdmfJdHN',
  'diamond-soul.bCdFkzKiVg52ufhu',
  'improved-evasion.Cc2eFfhJYlClCGEH',
  'fast-movement-mnk.CK5L0YJDENqBxLqv',
  'empty-body.dtnkUkinLVIl1b2T',
  'maneuver-training.E7enBZN7FCsoyIof',
  'perfect-self-uc.hp7tP0bRAj8eNqN9',
  'flurry-of-blows.JKJoHy5NveXGaZqv',
  'evasion.KQYCRLEdD4bGA5ak',
  'slow-fall.M4bXVPXouXroIt90',
  'quivering-palm.n4SWyKVcdmZK4t7d',
  'tongue-of-the-sun-and-moon.NKzRm45051DUHkd5',
  'perfect-self.NNEU7hzPSu2LTyZv',
  'diamond-body.nRffrQSKTqjeBAO5',
  'ki-powers-uc.NsP31IshAuY4gv0s',
  'flurry-of-blows-uc.TaBxJdJQp5SFDPyn',
  'still-mind-umk.TTn7hey3SfqaTsLr',
  'tongue-of-the-sun-and-moon-uc.TX1sNG0DXRxr9Tlx',
  'flawless-mind.TXGAg84E7T6MFA8v',
  'bonus-feat-mnk.VjHjPja5QABBgRvR',
  'high-jump.WJEF9WHs27kaFYJL',
  'abundant-step.XJtvco1XWggmr5LU',
  'wholeness-of-body.ZPrMO00Iz2SfrNMq',
].map((name) => `pf1/${pins.pf1.directory}/class-abilities/${name}.yaml`);
const scaledFistSelection = pcgenOwnerSelection.filter(
  ({ key }) => key === 'Monk Archetype ~ Scaled Fist',
);
const tree = await materializePinnedTree([
  ...new Set([
    ...classFiles,
    ...monkFeatureFiles,
    ...ownerEmissionFoundryFiles,
    ...pcgenOwnerEmissionFiles.map(
      (path) => `pcgen/${pcgenPin.directory}/${path}`,
    ),
  ]),
]);
afterAll(() => tree.dispose());
const artifact = await importCatalog({
  systemPath: tree.systemPath,
  contentPath: tree.contentPath,
  remaps: JSON.parse(
    await readFile('scripts/catalog/reviewed-remaps.json', 'utf8'),
  ) as unknown,
  curation: reviewedCuration,
  pcgen: { path: tree.pcgenPath, selection: scaledFistSelection },
  wholeCorpus: false,
});

describe('the import', () => {
  it('writes each Unchained class its original’s key, and no other class of the pinned store a link', () => {
    const classes = artifact.catalog.entries.filter(
      ({ detail }) => detail.kind === 'class',
    );
    expect(classes.length).toBe(classFiles.length);
    expect(
      Object.fromEntries(
        classes.flatMap(({ externalKey, detail }) =>
          'counterpartOf' in detail && detail.counterpartOf !== undefined
            ? [[externalKey, detail.counterpartOf]]
            : [],
        ),
      ),
    ).toEqual(expectedPairs);
  });
});

describe('the imported class schema', () => {
  /** The imported Monk (Unchained) body with `counterpartOf` set to `value`, or without the field. */
  const withLink = (value?: unknown) => {
    const body = artifact.catalog.entries.find(
      ({ externalKey }) => externalKey === unchainedMonk,
    );
    if (!body) throw new Error('The import emits no Monk (Unchained)');
    const { counterpartOf: _link, ...detail } = body.detail as Record<
      string,
      unknown
    >;
    return {
      ...body,
      detail: value === undefined ? detail : { ...detail, counterpartOf: value },
    };
  };

  it('refuses an empty link and a link that is not a catalog key', () => {
    for (const value of ['', 'Monk', 'pf1/W8dxwZ1CZiwLKsqr/'])
      expect(
        importedCatalogEntrySchema.safeParse(withLink(value)).success,
        JSON.stringify(value),
      ).toBe(false);
  });

  it('parses a class body with the original’s key, and one without the field', () => {
    expect(
      importedCatalogEntrySchema.parse(withLink(monk)).detail,
    ).toMatchObject({ kind: 'class', counterpartOf: monk });
    expect(
      importedCatalogEntrySchema.parse(withLink()).detail,
    ).not.toHaveProperty('counterpartOf');
  });
});

/**
 * A Character of these class levels on the classes as imported, its
 * favored class the first one's, and each Class Level saving the favored
 * class bonus `hp`, with an archetype or none.
 */
function sheetOf(
  levels: readonly (readonly [string, number])[],
  archetype?: string,
) {
  const input = character(artifact, levels, { archetype });
  const favored = levels[0]?.[0];
  if (!favored) throw new Error('Name at least one class level.');
  const sheetInput: CharacterSheetInput = {
    ...input,
    entries: input.entries.map((entry) =>
      entry.kind === 'base'
        ? { ...entry, state: { ...entry.state, favoredClassIds: [favored] } }
        : entry.kind === 'classLevel'
          ? {
              ...entry,
              state: { ...entry.state, favoredClassBonus: { choice: 'hp' } },
            }
          : entry,
    ),
  };
  return calculateCharacterSheet(sheetInput);
}

const checksOf = (
  result: ReturnType<typeof calculateCharacterSheet>,
  checks: readonly string[],
) =>
  result.warnings
    .filter(({ check }) => checks.includes(check))
    .map(({ check, subject }) => `${check} ${subject}`)
    .sort();

describe('the sheet, on the classes as imported', () => {
  it('Monk 1 / Monk (Unchained) 1, favored class Monk: one version per Character names the Monk, and the Unchained level is a favored one', () => {
    expect(
      checksOf(
        sheetOf([
          [monk, 1],
          [unchainedMonk, 1],
        ]),
        ['classVersions', 'favoredClassBonusNotFavored'],
      ),
    ).toEqual(['classVersions class:pf1/W8dxwZ1CZiwLKsqr']);
  });

  it('Scaled Fist on a Monk (Unchained) 4: the archetype written for the original Monk warns that it cannot replace the Unchained Monk’s features', () => {
    expect(
      checksOf(sheetOf([[unchainedMonk, 4]], scaledFist), [
        'archetypeUnchainedMonk',
        'archetypeClass',
      ]),
    ).toEqual(['archetypeUnchainedMonk archetype-row']);
  });

  it('Monk (Unchained) 8: each of its 22 class-feature Grant Keys has the Monk as its source', () => {
    const sources = sheetOf([[unchainedMonk, 8]]).resolvedEntries.flatMap(
      ({ entry }) =>
        'grantKey' in entry && entry.grantKey ? [entry.grantKey.source] : [],
    );
    expect(sources).toEqual(Array.from({ length: 22 }, () => monk));
  });
});
