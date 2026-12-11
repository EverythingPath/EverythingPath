import { describe, expect, test } from 'vitest';
import { representativeArchetypeCatalog } from '../../convex/lib/representativeArchetypeCatalog';
import {
  representativeClassCatalog,
  representativeClassCounterparts,
  representativeClassFeatureSchedules,
} from '../../convex/lib/representativeClassCatalog';
import { representativeEquipmentCatalog } from '../../convex/lib/representativeItemCatalog';
import {
  calculateCharacterSheet,
  type Ability,
  type CharacterSheetCatalogEntry,
  type SheetEntry,
} from './character-sheet';
import {
  getConditionDefinition,
  type ConditionKey,
} from './character-sheet-conditions';
import {
  baseClass,
  baseScores,
  classLevelSheet,
} from './character-sheet-rule-value-fixture';

// uncanny-dodge (PRD #251): "She cannot be caught flat-footed ... She still
// loses her Dexterity bonus to AC if immobilized" (Barbarian, CRB p. 34;
// Rogue, CRB p. 69; Bloodrager, ACG p. 15). A Character with an active
// Uncanny Dodge keeps its Dexterity bonus (up to the armor's maximum) and its
// dodge bonuses on the flat-footed AC line, its Dexterity on the flat-footed
// CMD, and loses neither to the Flat-Footed condition; every other condition
// that denies Dexterity still does. Armor Class: 10 + armor + Dexterity +
// dodge (CRB p. 179); CMD: 10 + BAB + Strength + Dexterity (CRB p. 199), and
// "A flat-footed creature does not add its Dexterity bonus to its CMD". The
// built-in Barbarian has a full BAB (Table: Barbarian, CRB p. 31), the Rogue
// three quarters (Table: Rogue, CRB p. 68). Every expected value below is
// that arithmetic, never read from the sheet.

const IMPORTED_UNCANNY_DODGE = 'pf1/7WaQxnVaaoL4AGr8';

const builtInCatalog: CharacterSheetCatalogEntry[] = [
  ...representativeClassCatalog.map(
    (definition) =>
      ({
        ...definition,
        _id: definition.ruleIdentity,
        detail: {
          ...definition.detail,
          counterpartOf:
            representativeClassCounterparts[definition.ruleIdentity],
          featuresByLevel:
            representativeClassFeatureSchedules[definition.ruleIdentity] ?? [],
        },
      }) as CharacterSheetCatalogEntry,
  ),
  ...(representativeArchetypeCatalog as CharacterSheetCatalogEntry[]),
];

/** CRB Table 6–6 (pp. 151–152): armor +6, maximum Dexterity bonus +3. */
const breastplate = (() => {
  const seed = representativeEquipmentCatalog.find(
    (entry) => entry.ruleIdentity === 'breastplate',
  );
  if (!seed) throw new Error('No seeded breastplate');
  return { ...seed, _id: 'breastplate' } as CharacterSheetCatalogEntry;
})();
/** Dodge (CRB p. 122): "+1 dodge bonus to your AC". */
const dodgeFeat: CharacterSheetCatalogEntry = {
  _id: 'dodge',
  ruleIdentity: 'pf1/JreaiTHdyWFNj3Tb',
  name: 'Dodge',
  modifiers: [{ target: 'ac', bonusType: 'dodge', value: 1 }],
  detail: { kind: 'feat', featTypes: ['combat'], repeatable: 'no' },
};
const conditionCatalog = (key: ConditionKey): CharacterSheetCatalogEntry => ({
  _id: `condition-${key}`,
  ruleIdentity: getConditionDefinition(key).ruleIdentity,
  modifiers: [],
  detail: { kind: 'condition', conditionKey: key },
});
const conditionRow = (key: ConditionKey): SheetEntry => ({
  _id: `${key}-row`,
  kind: 'condition',
  active: true,
  catalogEntryId: `condition-${key}`,
  state: { kind: 'condition' },
});

function calculate({
  classes,
  scores,
  armor = false,
  dodge = false,
  conditions = [],
  extra = [],
  catalog = [],
}: {
  classes: readonly string[];
  scores: Partial<Record<Ability, number>>;
  armor?: boolean;
  dodge?: boolean;
  conditions?: readonly ConditionKey[];
  extra?: readonly SheetEntry[];
  catalog?: readonly CharacterSheetCatalogEntry[];
}) {
  const statistics = calculateCharacterSheet(
    classLevelSheet(
      classes,
      [
        ...(armor
          ? [
              {
                _id: 'armor-row',
                kind: 'item',
                active: true,
                catalogEntryId: 'breastplate',
                state: { kind: 'item' },
              } satisfies SheetEntry,
            ]
          : []),
        ...(dodge
          ? [
              {
                _id: 'dodge-row',
                kind: 'feat',
                active: true,
                catalogEntryId: 'dodge',
                state: { kind: 'feat' },
              } satisfies SheetEntry,
            ]
          : []),
        ...conditions.map(conditionRow),
        ...extra,
      ],
      [
        baseScores(scores),
        ...builtInCatalog,
        breastplate,
        dodgeFeat,
        ...conditions.map(conditionCatalog),
        ...catalog,
      ],
    ),
  ).derivedStatistics;
  return {
    statistics,
    totals: {
      ac: statistics.ac.total,
      touchAc: statistics.touchAc.total,
      flatFootedAc: statistics.flatFootedAc.total,
      cmd: statistics.cmd.total,
      flatFootedCmd: statistics.flatFootedCmd.total,
    },
  };
}
const levels = (classKey: string, count: number) =>
  Array.from({ length: count }, () => classKey);
const dexterity = (
  applied: readonly { sheetEntryId: string; value: number }[],
) =>
  applied
    .filter(({ sheetEntryId }) => sheetEntryId === 'builtin:dexterity')
    .map(({ value }) => value);

describe('Uncanny Dodge at the level the class gains it', () => {
  // Dexterity 14 (+2), Strength 10 (+0), no armor.
  const scores = { dexterity: 14 };

  test('a Barbarian 1 loses Dexterity when flat-footed; a Barbarian 2 keeps it (CRB p. 34)', () => {
    // Barbarian 1: BAB +1. AC 10 + 2; flat-footed 10. CMD 10 + 1 + 0 + 2;
    // flat-footed 10 + 1 + 0.
    expect(
      calculate({ classes: levels('barbarian', 1), scores }).totals,
    ).toEqual({
      ac: 12,
      touchAc: 12,
      flatFootedAc: 10,
      cmd: 13,
      flatFootedCmd: 11,
    });
    // Barbarian 2: BAB +2, Uncanny Dodge. AC 12 flat-footed too; CMD
    // 10 + 2 + 0 + 2 flat-footed too.
    expect(
      calculate({ classes: levels('barbarian', 2), scores }).totals,
    ).toEqual({
      ac: 12,
      touchAc: 12,
      flatFootedAc: 12,
      cmd: 14,
      flatFootedCmd: 14,
    });
  });

  test('a Rogue 3 loses Dexterity when flat-footed; a Rogue 4 keeps it (CRB p. 69)', () => {
    // Rogue 3: BAB +2. AC 12, flat-footed 10; CMD 10 + 2 + 0 + 2, flat-footed 12.
    expect(calculate({ classes: levels('rogue', 3), scores }).totals).toEqual({
      ac: 12,
      touchAc: 12,
      flatFootedAc: 10,
      cmd: 14,
      flatFootedCmd: 12,
    });
    // Rogue 4: BAB +3, Uncanny Dodge. AC 12 flat-footed too; CMD
    // 10 + 3 + 0 + 2 flat-footed too.
    expect(calculate({ classes: levels('rogue', 4), scores }).totals).toEqual({
      ac: 12,
      touchAc: 12,
      flatFootedAc: 12,
      cmd: 15,
      flatFootedCmd: 15,
    });
  });

  test('an imported class linking the imported Uncanny Dodge at 2nd level keeps Dexterity from that level (ACG p. 15)', () => {
    const imported: CharacterSheetCatalogEntry[] = [
      baseClass('imported-rager', 'Rager', [
        { classLevel: 2, catalogEntryId: 'imported-uncanny-dodge' },
      ]),
      {
        _id: 'imported-uncanny-dodge',
        ruleIdentity: IMPORTED_UNCANNY_DODGE,
        name: 'Uncanny Dodge',
        modifiers: [],
        detail: { kind: 'classFeature' },
      },
    ];
    // Three-quarters BAB: +0 at 1st, +1 at 2nd. 1st: CMD 10 + 0 + 0 + 2,
    // flat-footed 10; 2nd: CMD 10 + 1 + 0 + 2, flat-footed too.
    expect(
      calculate({
        classes: levels('imported-rager', 1),
        scores,
        catalog: imported,
      }).totals,
    ).toEqual({
      ac: 12,
      touchAc: 12,
      flatFootedAc: 10,
      cmd: 12,
      flatFootedCmd: 10,
    });
    expect(
      calculate({
        classes: levels('imported-rager', 2),
        scores,
        catalog: imported,
      }).totals,
    ).toEqual({
      ac: 12,
      touchAc: 12,
      flatFootedAc: 12,
      cmd: 13,
      flatFootedCmd: 13,
    });
  });

  test('an archetype that replaces Uncanny Dodge leaves a dormant feature and no rule (Scout, APG p. 134)', () => {
    // Rogue 4 Scout: BAB +3; the replaced feature is dormant, so the
    // flat-footed lines lose Dexterity: AC 10, CMD 10 + 3 + 0.
    const scout = calculate({
      classes: levels('rogue', 4),
      scores,
      extra: [
        {
          _id: 'scout-row',
          kind: 'archetype',
          active: true,
          catalogEntryId: 'rogue-scout',
          state: { kind: 'archetype' },
        },
      ],
    });
    expect(scout.totals).toEqual({
      ac: 12,
      touchAc: 12,
      flatFootedAc: 10,
      cmd: 15,
      flatFootedCmd: 13,
    });
  });

  test('the built-in and the imported Uncanny Dodge held together apply the rule once', () => {
    const both = calculate({
      classes: levels('barbarian', 2),
      scores,
      extra: [
        {
          _id: 'imported-row',
          kind: 'classFeature',
          active: true,
          catalogEntryId: 'imported-uncanny-dodge',
          state: { kind: 'classFeature' },
        },
      ],
      catalog: [
        {
          _id: 'imported-uncanny-dodge',
          ruleIdentity: IMPORTED_UNCANNY_DODGE,
          name: 'Uncanny Dodge',
          modifiers: [],
          detail: { kind: 'classFeature' },
        },
      ],
    });
    expect(both.totals).toEqual({
      ac: 12,
      touchAc: 12,
      flatFootedAc: 12,
      cmd: 14,
      flatFootedCmd: 14,
    });
    expect(dexterity(both.statistics.flatFootedAc.applied)).toEqual([2]);
    expect(dexterity(both.statistics.flatFootedCmd.applied)).toEqual([2]);
  });
});

describe('what Uncanny Dodge keeps', () => {
  test('armor limits the kept Dexterity to its maximum (breastplate, CRB p. 151)', () => {
    // Dexterity 18 (+4) in a breastplate (+6, maximum Dexterity +3): AC
    // 10 + 6 + 3. Barbarian 1: flat-footed 10 + 6; CMD 10 + 1 + 0 + 4
    // (armor limits AC only), flat-footed 10 + 1 + 0. Barbarian 2: AC 19
    // flat-footed too; CMD 10 + 2 + 0 + 4 flat-footed too.
    const scores = { dexterity: 18 };
    expect(
      calculate({ classes: levels('barbarian', 1), scores, armor: true })
        .totals,
    ).toEqual({
      ac: 19,
      touchAc: 13,
      flatFootedAc: 16,
      cmd: 15,
      flatFootedCmd: 11,
    });
    const kept = calculate({
      classes: levels('barbarian', 2),
      scores,
      armor: true,
    });
    expect(kept.totals).toEqual({
      ac: 19,
      touchAc: 13,
      flatFootedAc: 19,
      cmd: 16,
      flatFootedCmd: 16,
    });
    expect(dexterity(kept.statistics.flatFootedAc.applied)).toEqual([3]);
  });

  test('the Dodge feat stays on the flat-footed AC, and once on the flat-footed CMD (CRB p. 122)', () => {
    // Dexterity 14 (+2), Dodge +1. Barbarian 1: AC 10 + 2 + 1, flat-footed
    // 10; CMD 10 + 1 + 0 + 2 + 1, flat-footed 10 + 1 + 0 + 1 (dodge stays
    // on CMD as before). Barbarian 2: AC 13 flat-footed too; CMD
    // 10 + 2 + 0 + 2 + 1 flat-footed too.
    const scores = { dexterity: 14 };
    expect(
      calculate({ classes: levels('barbarian', 1), scores, dodge: true })
        .totals,
    ).toEqual({
      ac: 13,
      touchAc: 13,
      flatFootedAc: 10,
      cmd: 14,
      flatFootedCmd: 12,
    });
    const kept = calculate({
      classes: levels('barbarian', 2),
      scores,
      dodge: true,
    });
    expect(kept.totals).toEqual({
      ac: 13,
      touchAc: 13,
      flatFootedAc: 13,
      cmd: 15,
      flatFootedCmd: 15,
    });
    expect(
      kept.statistics.flatFootedCmd.applied.filter(
        ({ bonusType }) => bonusType === 'dodge',
      ),
    ).toHaveLength(1);
  });

  test('a negative Dexterity modifier applies with and without the rule', () => {
    // Dexterity 8 (−1): AC 10 − 1 on every line. Barbarian 1: CMD
    // 10 + 1 + 0 − 1; Barbarian 2: 10 + 2 + 0 − 1.
    const scores = { dexterity: 8 };
    expect(
      calculate({ classes: levels('barbarian', 1), scores }).totals,
    ).toEqual({
      ac: 9,
      touchAc: 9,
      flatFootedAc: 9,
      cmd: 10,
      flatFootedCmd: 10,
    });
    expect(
      calculate({ classes: levels('barbarian', 2), scores }).totals,
    ).toEqual({
      ac: 9,
      touchAc: 9,
      flatFootedAc: 9,
      cmd: 11,
      flatFootedCmd: 11,
    });
  });
});

describe('the Flat-Footed condition and the conditions that still deny Dexterity', () => {
  const scores = { dexterity: 14 };

  test('the Flat-Footed condition takes no Dexterity from a Character with the rule', () => {
    // Barbarian 1, flat-footed: AC and touch AC 10, CMD 10 + 1 + 0.
    expect(
      calculate({
        classes: levels('barbarian', 1),
        scores,
        conditions: ['flat-footed'],
      }).totals,
    ).toEqual({
      ac: 10,
      touchAc: 10,
      flatFootedAc: 10,
      cmd: 11,
      flatFootedCmd: 11,
    });
    // Barbarian 2, flat-footed: as without it (AC 12, CMD 14).
    const kept = calculate({
      classes: levels('barbarian', 2),
      scores,
      conditions: ['flat-footed'],
    });
    expect(kept.totals).toEqual({
      ac: 12,
      touchAc: 12,
      flatFootedAc: 12,
      cmd: 14,
      flatFootedCmd: 14,
    });
    expect(kept.statistics.ac.suppressed).toEqual([]);
  });

  test('Stunned beside Flat-Footed still denies Dexterity to AC (CRB Appendix 2, Stunned)', () => {
    // Stunned: −2 to AC and no Dexterity bonus to AC: AC 10 − 2 on the AC,
    // touch and flat-footed lines. CMD: the −2 applies ("any penalties to a
    // creature's AC also apply to its CMD", CRB p. 199) and only flat-footed
    // takes CMD's Dexterity. Barbarian 1: CMD 10 + 1 + 0 − 2. Barbarian 2:
    // CMD 10 + 2 + 0 + 2 − 2, as Stunned alone gives it.
    expect(
      calculate({
        classes: levels('barbarian', 1),
        scores,
        conditions: ['flat-footed', 'stunned'],
      }).totals,
    ).toEqual({ ac: 8, touchAc: 8, flatFootedAc: 8, cmd: 9, flatFootedCmd: 9 });
    const stunned = calculate({
      classes: levels('barbarian', 2),
      scores,
      conditions: ['flat-footed', 'stunned'],
    });
    expect(stunned.totals).toEqual({
      ac: 8,
      touchAc: 8,
      flatFootedAc: 8,
      cmd: 12,
      flatFootedCmd: 12,
    });
    expect(stunned.statistics.ac.suppressed).toContainEqual(
      expect.objectContaining({
        sheetEntryId: 'builtin:dexterity',
        suppressedBy: 'stunned-row',
      }),
    );
    expect(dexterity(stunned.statistics.flatFootedAc.applied)).toEqual([]);
  });

  test('Pinned beside Flat-Footed still denies Dexterity to AC: Uncanny Dodge does not help the immobilized (CRB Appendix 2, Pinned)', () => {
    // Pinned: −4 to AC and no Dexterity bonus to AC: AC 10 − 4 on the AC,
    // touch and flat-footed lines. Barbarian 2: CMD 10 + 2 + 0 + 2 − 4.
    const pinned = calculate({
      classes: levels('barbarian', 2),
      scores,
      conditions: ['flat-footed', 'pinned'],
    });
    expect(pinned.totals).toEqual({
      ac: 6,
      touchAc: 6,
      flatFootedAc: 6,
      cmd: 10,
      flatFootedCmd: 10,
    });
    expect(pinned.statistics.touchAc.suppressed).toContainEqual(
      expect.objectContaining({
        sheetEntryId: 'builtin:dexterity',
        suppressedBy: 'pinned-row',
      }),
    );
  });
});
