import { describe, expect, test } from 'vitest';
import {
  representativeAdditionalClassFeatures,
  representativeClassCatalog,
  representativeClassCounterparts,
  representativeClassFeatureSchedules,
} from '../../convex/lib/representativeClassCatalog';
import {
  abilityKeys,
  abilityTargets,
  calculateCharacterSheet,
  type CharacterSheetCatalogEntry,
  type CharacterSheetInput,
  type SheetEntry,
} from './character-sheet';
import type { AttackLine } from './character-sheet-attacks';
import type { CreatureSize } from './character-sheet-creature-sizes';
import {
  monkUnarmedDamageDice,
  resolveMonkUnarmedStrike,
} from './character-sheet-monk-unarmed';

// monk-unarmed-damage (PRD #251): the sheet supplies a monk's unarmed damage
// from its monk levels. Every expected die is the book's:
// - Core Rulebook Table 3–10: Monk, Unarmed Damage (CRB pp. 56–58; PRD
//   coreRulebook/classes/monk.html :357-376), and its Small or Large Monk
//   Unarmed Damage table (:393-400);
// - Pathfinder Unchained Table 1–2: Monk, Unarmed Damage (PU p. 14; PRD
//   unchained/classes/monk.html :375-394), and its Small or Large table
//   (:421-434).
// Both books print the same dice: Medium 1d6 (1st–3rd), 1d8 (4th–7th),
// 1d10 (8th–11th), 2d6 (12th–15th), 2d8 (16th–19th), 2d10 (20th); Small 1d4,
// 1d6, 1d8, 1d10, 2d6, 2d8; Large 1d8, 2d6, 2d8, 3d6, 3d8, 4d8. Without
// monk levels the unarmed strike is CRB p. 182's 1d3 nonlethal.

/** [first level, last level, Small, Medium, Large] of each printed row. */
const printedRows = [
  [1, 3, '1d4', '1d6', '1d8'],
  [4, 7, '1d6', '1d8', '2d6'],
  [8, 11, '1d8', '1d10', '2d8'],
  [12, 15, '1d10', '2d6', '3d6'],
  [16, 19, '2d6', '2d8', '3d8'],
  [20, 20, '2d8', '2d10', '4d8'],
] as const;

/** The imported classes and feature (Foundry v11.11 packs, reviewed aliases). */
const imported = {
  monk: 'pf1/W8dxwZ1CZiwLKsqr',
  unchainedMonk: 'pf1/5mQIOIw4hDhlREPo',
  unarmedStrike: 'pf1/a4SPdPuOFdmfJdHN',
};

const seededClasses = representativeClassCatalog.map(
  (definition): CharacterSheetCatalogEntry => ({
    ...definition,
    _id: definition.ruleIdentity,
    detail: {
      ...definition.detail,
      counterpartOf: representativeClassCounterparts[definition.ruleIdentity],
      featuresByLevel:
        representativeClassFeatureSchedules[definition.ruleIdentity] ?? [],
    },
  }),
);

/**
 * Imported copies of the two monks: each links the shared imported Unarmed
 * Strike at 1st level, as packs/classes/monk*.yaml do.
 */
function importedClass(
  seeded: string,
  ruleIdentity: string,
): CharacterSheetCatalogEntry {
  const definition = seededClasses.find((row) => row._id === seeded);
  if (definition?.detail?.kind !== 'class') throw new Error(seeded);
  return {
    ...definition,
    _id: ruleIdentity,
    ruleIdentity,
    detail: {
      ...definition.detail,
      counterpartOf: undefined,
      featuresByLevel: [
        { classLevel: 1, catalogEntryId: imported.unarmedStrike },
      ],
    },
  };
}
const importedDefinitions: CharacterSheetCatalogEntry[] = [
  importedClass('monk', imported.monk),
  importedClass('unchained-monk', imported.unchainedMonk),
  {
    _id: imported.unarmedStrike,
    ruleIdentity: imported.unarmedStrike,
    name: 'Unarmed Strike',
    modifiers: [],
    detail: { kind: 'classFeature' },
  },
];

/**
 * A sheet with these Class Levels in order (class Catalog Entry IDs), Str 14
 * and an unarmed strike routine. `withFeatures: false` leaves out the
 * feature definitions, so no Unarmed Strike row is granted.
 */
function sheet(
  levels: readonly (readonly [string, number])[],
  { withFeatures = true }: { withFeatures?: boolean } = {},
): CharacterSheetInput {
  const classRows = levels.flatMap(([id, count]) =>
    Array.from({ length: count }, () => id),
  );
  return {
    characterKind: 'pc',
    entries: [
      {
        _id: 'base-row',
        kind: 'base',
        active: true,
        catalogEntryId: 'base',
        state: { kind: 'base' },
      },
      ...classRows.map(
        (classEntryId, index): SheetEntry => ({
          _id: `level-${index + 1}`,
          kind: 'classLevel',
          active: true,
          state: {
            kind: 'classLevel',
            position: index + 1,
            classEntryId,
            hpGained: 5,
          },
        }),
      ),
      {
        _id: 'fists',
        kind: 'attackRoutine',
        active: true,
        state: {
          kind: 'attackRoutine',
          name: 'Fists',
          weaponEntryId: 'unarmed',
          hands: 'one',
          mode: 'melee',
          options: [],
        },
      },
    ],
    catalogEntries: [
      {
        _id: 'base',
        ruleIdentity: 'base',
        modifiers: abilityKeys.map((ability) => ({
          target: abilityTargets[ability],
          bonusType: 'base' as const,
          value: ability === 'strength' ? 14 : 10,
        })),
      },
      ...seededClasses,
      ...(withFeatures ? representativeAdditionalClassFeatures : []),
      ...importedDefinitions,
    ],
  };
}

function unarmedLine(input: CharacterSheetInput, size?: CreatureSize) {
  const calculated = calculateCharacterSheet(input, size ? { size } : {});
  const line = calculated.attackRoutines.find((row) => row.entryId === 'fists')
    ?.single[0];
  if (!line) throw new Error('No unarmed line');
  return { line, calculated };
}
const dice = (input: CharacterSheetInput, size?: CreatureSize) =>
  unarmedLine(input, size).line.damageDice;
/** The granted row of a feature definition, by its Catalog Entry ID. */
function grantedRow(
  calculated: ReturnType<typeof calculateCharacterSheet>,
  catalogEntryId: string,
) {
  return calculated.resolvedEntries.find(
    ({ entry, counting }) =>
      counting &&
      'catalogEntryId' in entry &&
      entry.catalogEntryId === catalogEntryId,
  )?.entry._id;
}
const lineFacts = (line: AttackLine) => ({
  damageDice: line.damageDice,
  damageBonus: line.damageBonus.total,
  damageKind: line.damageKind,
});

describe('the table, by monk level (Table 3–10, Medium)', () => {
  test.each(
    printedRows.flatMap(([first, last, , medium]) => [
      [first, medium],
      [last, medium],
    ]),
  )('monk level %i reads %s', (level, medium) => {
    expect(monkUnarmedDamageDice(level)).toBe(medium);
  });
  test('no die below 1st level', () => {
    expect(monkUnarmedDamageDice(0)).toBeUndefined();
  });
});

describe.each([
  ['Monk', 'monk'],
  ['Monk (Unchained)', 'unchained-monk'],
])('a %s’s unarmed line', (_name, classId) => {
  test.each(printedRows.flatMap(([first, last]) => [first, last]))(
    'at monk level %i reads the printed Medium die',
    (level) => {
      const row = printedRows.find(([, last]) => level <= last);
      expect(dice(sheet([[classId, level]]))).toBe(row?.[3]);
    },
  );
  test.each(
    printedRows.map(([first, last, small, medium, large]) => ({
      first,
      last,
      small,
      medium,
      large,
    })),
  )(
    'levels $first–$last: Small $small, Medium $medium, Large $large, as the Small or Large table prints',
    ({ first, last, small, medium, large }) => {
      for (const level of new Set([first, last])) {
        const input = sheet([[classId, level]]);
        expect(dice(input, 'small'), `${level} small`).toBe(small);
        expect(dice(input, 'medium'), `${level} medium`).toBe(medium);
        expect(dice(input, 'large'), `${level} large`).toBe(large);
      }
    },
  );
  // CRB p. 58, PU p. 14: full Strength (+2 at Str 14), lethal or nonlethal.
  test('takes full Strength and deals lethal or nonlethal damage', () => {
    expect(lineFacts(unarmedLine(sheet([[classId, 1]])).line)).toEqual({
      damageDice: '1d6',
      damageBonus: 2,
      damageKind: 'lethalOrNonlethal',
    });
  });
  test('names the class’s Unarmed Strike row as the source of its dice', () => {
    const { line, calculated } = unarmedLine(sheet([[classId, 4]]));
    const row = grantedRow(calculated, `${classId}-unarmed-strike`);
    expect(row).toBeDefined();
    expect(line.damageDiceSource.sheetEntryId).toBe(row);
  });
  test('names the first Class Level when the sheet holds no Unarmed Strike row', () => {
    const input = sheet(
      [
        ['fighter', 1],
        [classId, 4],
      ],
      { withFeatures: false },
    );
    expect(unarmedLine(input).line.damageDiceSource.sheetEntryId).toBe(
      'level-2',
    );
  });
});

describe('imported monks, found by the reviewed rule-key aliases', () => {
  test.each([
    ['Monk', imported.monk],
    ['Monk (Unchained)', imported.unchainedMonk],
  ])('an imported %s 4 reads 1d8 from its Unarmed Strike row', (_name, id) => {
    const { line, calculated } = unarmedLine(sheet([[id, 4]]));
    expect(line.damageDice).toBe('1d8');
    expect(line.damageDiceSource.sheetEntryId).toBe(
      grantedRow(calculated, imported.unarmedStrike),
    );
  });
});

describe('each version counts its own levels', () => {
  test('Monk 2 and Unchained Monk 2 read 1d6, not the 4th-level 1d8', () => {
    expect(
      dice(
        sheet([
          ['monk', 2],
          ['unchained-monk', 2],
        ]),
      ),
    ).toBe('1d6');
  });
  // A sheet may hold both versions; it warns `classVersions`. #406: the
  // same-named Unarmed Strike (UC) is not granted beside the core one, so
  // the Unchained class holds no row of its own and its first Class Level
  // (level 5) is the source.
  test('Monk 4 and Unchained Monk 8 read the better die, 1d10', () => {
    const { line, calculated } = unarmedLine(
      sheet([
        ['monk', 4],
        ['unchained-monk', 8],
      ]),
    );
    expect(line.damageDice).toBe('1d10');
    expect(grantedRow(calculated, 'unchained-monk-unarmed-strike')).toBe(
      undefined,
    );
    expect(line.damageDiceSource.sheetEntryId).toBe('level-5');
    expect(
      calculated.warnings.filter(({ check }) => check === 'classVersions'),
    ).toHaveLength(1);
  });
  test('Monk 12 and Unchained Monk 1 read the better die, 2d6', () => {
    expect(
      dice(
        sheet([
          ['monk', 12],
          ['unchained-monk', 1],
        ]),
      ),
    ).toBe('2d6');
  });
});

/**
 * The sheet as the public move leaves it (`moveClassLevel`): the Class Level
 * `entryId` takes `position` and the others are renumbered around it, while
 * the rows keep their order in the input, as the server reads them.
 */
function movedTo(
  input: CharacterSheetInput,
  entryId: string,
  position: number,
): CharacterSheetInput {
  const levels = input.entries
    .filter((entry) => entry.kind === 'classLevel')
    .sort((a, b) => a.state.position - b.state.position);
  const moved = levels.find((entry) => entry._id === entryId);
  if (!moved) throw new Error(entryId);
  const order = levels.filter((entry) => entry !== moved);
  order.splice(position - 1, 0, moved);
  const positions = new Map(
    order.map((entry, index) => [entry._id, index + 1]),
  );
  return {
    ...input,
    entries: input.entries.map((entry) =>
      entry.kind === 'classLevel'
        ? {
            ...entry,
            state: { ...entry.state, position: positions.get(entry._id) ?? 0 },
          }
        : entry,
    ),
  };
}
/** The same sheet with its rows in reverse input order. */
const reversed = (input: CharacterSheetInput): CharacterSheetInput => ({
  ...input,
  entries: [...input.entries].reverse(),
});

describe('the fallback source is the first Class Level by position', () => {
  // Monk 4 then Unchained Monk 8: level-5 to level-12 are Unchained, and no
  // Unchained Unarmed Strike row is granted (#406, above).
  const mixed = () =>
    sheet([
      ['monk', 4],
      ['unchained-monk', 8],
    ]);
  test('a later Unchained Class Level moved ahead of the first is the source', () => {
    const { line } = unarmedLine(movedTo(mixed(), 'level-6', 5));
    expect(line.damageDice).toBe('1d10');
    expect(line.damageDiceSource.sheetEntryId).toBe('level-6');
  });
  test('the source does not depend on the input order', () => {
    expect(
      unarmedLine(reversed(mixed())).line.damageDiceSource.sheetEntryId,
    ).toBe('level-5');
  });
  // The die counts each version's levels, wherever they stand.
  test('the die does not depend on the order', () => {
    for (const input of [
      mixed(),
      reversed(mixed()),
      movedTo(mixed(), 'level-6', 5),
      movedTo(mixed(), 'level-12', 1),
      movedTo(mixed(), 'level-1', 12),
    ])
      expect(dice(input)).toBe('1d10');
  });
});

// Unchained levels first: the Unchained Monk's Unarmed Strike is granted at
// its 1st level, and #406 leaves the core one, granted later, not counting.
describe('Unchained Monk levels first', () => {
  test('Unchained Monk 8 then Monk 4 read 1d10 from the Unchained Unarmed Strike row', () => {
    const { line, calculated } = unarmedLine(
      sheet([
        ['unchained-monk', 8],
        ['monk', 4],
      ]),
    );
    expect(line.damageDice).toBe('1d10');
    expect(grantedRow(calculated, 'monk-unarmed-strike')).toBe(undefined);
    expect(line.damageDiceSource.sheetEntryId).toBe(
      grantedRow(calculated, 'unchained-monk-unarmed-strike'),
    );
  });
  test('Unchained Monk 1 then Monk 12 read 2d6 from the Monk’s first Class Level', () => {
    const { line } = unarmedLine(
      sheet([
        ['unchained-monk', 1],
        ['monk', 12],
      ]),
    );
    expect(line.damageDice).toBe('2d6');
    expect(line.damageDiceSource.sheetEntryId).toBe('level-2');
  });
});

// An imported Monk and a built-in Unchained Monk are two class families
// (the imported one names no counterpart), so nothing warns and each
// version's Unarmed Strike is granted. The imported Unarmed Strike's rule
// key is both versions' (`character-sheet-rule-keys.ts`), but its Grant
// comes from the Monk's levels: the Unchained Monk's 1d10 names its own row.
describe('an imported Monk with a built-in Unchained Monk', () => {
  const crossed = (
    order: 'monk first' | 'unchained first',
    withFeatures = true,
  ) =>
    sheet(
      order === 'monk first'
        ? [
            [imported.monk, 4],
            ['unchained-monk', 8],
          ]
        : [
            ['unchained-monk', 8],
            [imported.monk, 4],
          ],
      { withFeatures },
    );
  test.each(['monk first', 'unchained first'] as const)(
    '%s: both Grants count and 1d10 names the Unchained Unarmed Strike row',
    (order) => {
      const { line, calculated } = unarmedLine(crossed(order));
      expect(line.damageDice).toBe('1d10');
      expect(grantedRow(calculated, imported.unarmedStrike)).toBeDefined();
      const own = grantedRow(calculated, 'unchained-monk-unarmed-strike');
      expect(own).toBeDefined();
      expect(line.damageDiceSource.sheetEntryId).toBe(own);
      expect(
        calculated.warnings.filter(({ check }) => check === 'classVersions'),
      ).toEqual([]);
    },
  );
  // Without the Unchained Unarmed Strike's definition no row of its own is
  // granted; the imported Monk's row is still not the Unchained Monk's.
  test.each([
    ['monk first', 'level-5'],
    ['unchained first', 'level-1'],
  ] as const)(
    '%s, no Unchained Unarmed Strike row: 1d10 names its first Class Level (%s)',
    (order, level) => {
      const { line, calculated } = unarmedLine(crossed(order, false));
      expect(line.damageDice).toBe('1d10');
      expect(grantedRow(calculated, imported.unarmedStrike)).toBeDefined();
      expect(line.damageDiceSource.sheetEntryId).toBe(level);
    },
  );
});

// Spec, round 2: #406 grants only the first version's Unarmed Strike, but a
// Selection of the other version's can stand beside that Grant; when that
// version's die wins, the Selection is the source.
test('Monk 4 then Unchained Monk 8 with a Selection of the Unchained Unarmed Strike: 1d10 names the Selection', () => {
  const input = sheet([
    ['monk', 4],
    ['unchained-monk', 8],
  ]);
  const selection: SheetEntry = {
    _id: 'selected-unarmed-strike',
    kind: 'classFeature',
    active: true,
    catalogEntryId: 'unchained-monk-unarmed-strike',
    state: { kind: 'classFeature' },
  };
  const { line } = unarmedLine({
    ...input,
    entries: [...input.entries, selection],
  });
  expect(line.damageDice).toBe('1d10');
  expect(line.damageDiceSource.sheetEntryId).toBe('selected-unarmed-strike');
});

describe('levels of other classes add nothing', () => {
  test('Monk 4 / Fighter 4 reads the 4th-level 1d8, not the 8th-level 1d10', () => {
    expect(
      dice(
        sheet([
          ['monk', 4],
          ['fighter', 4],
        ]),
      ),
    ).toBe('1d8');
  });
  test('without monk levels: the built-in 1d3 nonlethal and no option', () => {
    const input = sheet([['fighter', 4]]);
    expect(resolveMonkUnarmedStrike(input)).toBeUndefined();
    expect(lineFacts(unarmedLine(input).line)).toEqual({
      damageDice: '1d3',
      damageBonus: 2,
      damageKind: 'nonlethal',
    });
  });
});

test('a caller-supplied monk unarmed strike still wins', () => {
  const calculated = calculateCharacterSheet(sheet([['monk', 1]]), {
    monkUnarmedStrike: { dice: '2d6', sheetEntryId: 'caller' },
  });
  const line = calculated.attackRoutines[0]?.single[0];
  expect([line?.damageDice, line?.damageDiceSource.sheetEntryId]).toEqual([
    '2d6',
    'caller',
  ]);
});
