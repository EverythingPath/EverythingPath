import { describe, expect, test } from 'vitest';
import { representativeArchetypeCatalog } from '../../convex/lib/representativeArchetypeCatalog';
import {
  representativeClassCatalog,
  representativeClassCounterparts,
  representativeClassFeatureSchedules,
} from '../../convex/lib/representativeClassCatalog';
import { representativeEquipmentCatalog } from '../../convex/lib/representativeItemCatalog';
import { representativeSelectionCatalog } from '../../convex/lib/representativeSelectionCatalog';
import { representativeSpellEffectCatalog } from '../../convex/lib/representativeSpellEffectCatalog';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import {
  abilityKeys,
  abilityTargets,
  calculateCharacterSheet,
  type Ability,
  type CharacterSheetCatalogEntry,
  type CharacterSheetInput,
  type ResolveOptions,
  type SheetEntry,
} from './character-sheet';
import { weaponChoiceMatches } from './character-sheet-attack-types';
import type {
  AttackLine,
  AttackRoutineState,
  ResolvedAttackRoutine,
  WeaponDetail,
} from './character-sheet-attacks';

// party-feat-rules (PRD #251): the party's feats whose rules the sheet
// writes by hand, through the public calculator. Every expected number is
// worked from the book on the page cited beside it, never read from the
// sheet. Each feat is held as its imported Catalog Entry (its catalog key is
// its rule identity) or, where a built-in exists, as the built-in too.

const keys = {
  dervishDance: 'pf1-content/d6QNMzuR0Sy1CE4I',
  dragonStyle: 'pf1-content/VELtWb5IvSZzThdx',
  dragonFerocity: 'pf1-content/ylnxyX4kccdSNziU',
  crusadersFlurry: 'pf1-content/Llfr5Gcj7DmCJzwi',
  arcaneStrike: 'pf1/QvlxYVVsBDlykPKe',
} as const;

/** CRB Table 6–4 (pp. 142–143) weapons, with Foundry's base-type spelling. */
const weapons = {
  scimitar: {
    baseType: 'Scimitar',
    proficiency: 'martial',
    handedness: 'oneHanded',
    attackType: 'melee',
    dice: '1d6',
    damageTypes: ['slashing'],
    threat: 18,
    mult: 2,
    strengthDamage: 'melee',
  },
  longsword: {
    baseType: 'Longsword',
    proficiency: 'martial',
    handedness: 'oneHanded',
    attackType: 'melee',
    dice: '1d8',
    damageTypes: ['slashing'],
    threat: 19,
    mult: 2,
    strengthDamage: 'melee',
  },
  dagger: {
    baseType: 'Dagger',
    proficiency: 'simple',
    handedness: 'light',
    attackType: 'melee',
    dice: '1d4',
    damageTypes: ['piercing'],
    threat: 19,
    mult: 2,
    thrown: true,
    strengthDamage: 'melee',
    rangeIncrement: 10,
  },
  longbow: {
    baseType: 'Longbow',
    proficiency: 'martial',
    handedness: 'twoHanded',
    attackType: 'ranged',
    dice: '1d8',
    damageTypes: ['piercing'],
    threat: 20,
    mult: 3,
    strengthDamage: 'bow',
    rangeIncrement: 100,
  },
  // Bestiary p. 301: a Medium claw 1d4, a bite 1d6, both primary.
  claw: {
    baseType: 'Claw',
    proficiency: 'always',
    naturalAttack: { type: 'claw' },
  },
  bite: {
    baseType: 'Bite',
    proficiency: 'always',
    naturalAttack: { type: 'bite' },
  },
} satisfies Record<string, WeaponDetail>;
type WeaponName = keyof typeof weapons;
type ShieldName = 'heavy-steel-shield' | 'buckler';

type FeatSpec = { key: string; choice?: string; id?: string };
type PartySheet = {
  /** Base attack bonus from a manual row; none with class levels. */
  bab?: number;
  /** Class rule identities and their level counts, in recorded order. */
  levels?: readonly (readonly [string, number])[];
  scores?: Partial<Record<Ability, number>>;
  /** Gear weapons; the first is the routine's main weapon. */
  gear?: readonly WeaponName[];
  shields?: readonly ShieldName[];
  feats?: readonly FeatSpec[];
  routine?: Partial<AttackRoutineState>;
  /** Switched-on Routine Options, by feat key or class-feature identity. */
  options?: readonly string[];
  entries?: readonly SheetEntry[];
  catalogEntries?: readonly CharacterSheetCatalogEntry[];
};

const featId = (key: string) => `feat-def:${key}`;
const featNames: Record<string, string> = {
  [keys.dervishDance]: 'Dervish Dance',
  [keys.dragonStyle]: 'Dragon Style',
  [keys.dragonFerocity]: 'Dragon Ferocity',
  [keys.crusadersFlurry]: "Crusader's Flurry",
};

/** A feat Catalog Entry under its rule identity, with no Modifier. */
function featDefinition(
  key: string,
  modifiers: CharacterSheetCatalogEntry['modifiers'] = [],
): CharacterSheetCatalogEntry {
  return {
    _id: featId(key),
    name: featNames[key] ?? key,
    ruleIdentity: key,
    modifiers,
    detail: { kind: 'feat', featTypes: ['combat'] },
  } as CharacterSheetCatalogEntry;
}

const proficientBase: SheetEntry = {
  _id: 'base-row',
  kind: 'base',
  active: true,
  catalogEntryId: 'base',
  state: {
    kind: 'base',
    proficiencies: {
      added: [
        { category: 'simple' },
        { category: 'martial' },
        { category: 'shield' },
      ],
      removed: [],
    },
  },
};

/** The manual base attack bonus row and its definition, when one is set. */
function babRows(bab: number | undefined) {
  if (bab === undefined) return { entries: [], definitions: [] };
  return {
    entries: [
      {
        _id: 'bab-row',
        kind: 'manual',
        active: true,
        catalogEntryId: 'bab',
        state: { kind: 'manual' },
      } satisfies SheetEntry,
    ],
    definitions: [
      {
        _id: 'bab',
        ruleIdentity: 'bab',
        modifiers: [
          { target: 'bab' as const, bonusType: 'untyped' as const, value: bab },
        ],
      } satisfies CharacterSheetCatalogEntry,
    ],
  };
}

function classLevelEntries(
  levels: NonNullable<PartySheet['levels']>,
): SheetEntry[] {
  return levels
    .flatMap(([identity, count]) =>
      Array.from({ length: count }, () => identity),
    )
    .map((classEntryId, index) => ({
      _id: `level-${index + 1}`,
      kind: 'classLevel',
      active: true,
      state: {
        kind: 'classLevel',
        position: index + 1,
        classEntryId,
        hpGained: 5,
      },
    }));
}

function itemEntries(
  gear: readonly WeaponName[],
  shields: readonly ShieldName[],
): SheetEntry[] {
  return [
    ...[...new Set(gear)].map((name) => `weapon:${name}` as const),
    ...shields,
  ].map((catalogEntryId) => ({
    _id: `item:${catalogEntryId.replace(/^weapon:/, '')}`,
    kind: 'item',
    active: true,
    catalogEntryId,
    state: { kind: 'item' },
  }));
}

/** The one routine, on the first gear weapon (or the unarmed strike). */
function routineEntry({
  gear = [],
  routine = {},
  options = [],
}: PartySheet): SheetEntry {
  const [main] = gear;
  const weapon: WeaponDetail | undefined = main ? weapons[main] : undefined;
  return {
    _id: 'routine',
    kind: 'attackRoutine',
    active: true,
    state: {
      kind: 'attackRoutine',
      name: 'Routine',
      weaponEntryId: main ? `item:${main}` : 'unarmed',
      hands: weapon?.handedness === 'twoHanded' ? 'two' : 'one',
      mode: weapon?.attackType === 'ranged' ? 'ranged' : 'melee',
      options: options.map((option) =>
        option.includes('/') ? featId(option) : option,
      ),
      ...routine,
    },
  };
}

function featEntries(feats: readonly FeatSpec[]): SheetEntry[] {
  return feats.map(({ key, choice, id }) => ({
    _id: `feat:${id ?? key}`,
    kind: 'feat',
    active: true,
    catalogEntryId: featId(key),
    state: { kind: 'feat', ...(choice === undefined ? {} : { choice }) },
  }));
}

const classDefinitions = representativeClassCatalog.map(
  (definition) =>
    ({
      ...definition,
      _id: definition.ruleIdentity,
      detail: {
        ...definition.detail,
        counterpartOf: representativeClassCounterparts[definition.ruleIdentity],
        featuresByLevel:
          representativeClassFeatureSchedules[definition.ruleIdentity] ?? [],
      },
    }) as CharacterSheetCatalogEntry,
);

function itemDefinitions(
  gear: readonly WeaponName[],
  shields: readonly ShieldName[],
): CharacterSheetCatalogEntry[] {
  return [
    ...[...new Set(gear)].map(
      (name): CharacterSheetCatalogEntry => ({
        _id: `weapon:${name}`,
        name: weapons[name].baseType,
        ruleIdentity: name,
        modifiers: [],
        detail: { kind: 'item', weapon: weapons[name] },
      }),
    ),
    ...shields.map((name) => {
      const definition = representativeEquipmentCatalog.find(
        (row) => row.ruleIdentity === name,
      );
      if (!definition) throw new Error(`Missing seeded ${name}`);
      return { ...definition, _id: name } as CharacterSheetCatalogEntry;
    }),
  ];
}

/** Each held feat's definition, unless the sheet supplies its own. */
function featDefinitions(
  feats: readonly FeatSpec[],
  supplied: readonly CharacterSheetCatalogEntry[],
) {
  const own = new Set(supplied.map((definition) => definition.ruleIdentity));
  return [...new Set(feats.map(({ key }) => key))]
    .filter((key) => !own.has(key))
    .map((key) => featDefinition(key));
}

function partySheet(sheet: PartySheet): CharacterSheetInput {
  const {
    levels = [],
    scores = {},
    gear = [],
    shields = [],
    feats = [],
    entries = [],
    catalogEntries = [],
  } = sheet;
  const bab = babRows(sheet.bab);
  return {
    characterKind: 'pc',
    entries: [
      proficientBase,
      ...bab.entries,
      ...classLevelEntries(levels),
      ...itemEntries(gear, shields),
      routineEntry(sheet),
      ...featEntries(feats),
      ...entries,
    ],
    catalogEntries: [
      {
        _id: 'base',
        ruleIdentity: 'base',
        modifiers: abilityKeys.map((ability) => ({
          target: abilityTargets[ability],
          bonusType: 'base' as const,
          value: scores[ability] ?? 10,
        })),
      },
      ...bab.definitions,
      ...classDefinitions,
      ...representativeArchetypeCatalog,
      ...itemDefinitions(gear, shields),
      ...featDefinitions(feats, catalogEntries),
      ...catalogEntries,
    ],
  };
}

function routineOf(input: CharacterSheetInput, options?: ResolveOptions) {
  const routine = calculateCharacterSheet(input, options).attackRoutines.find(
    (row) => row.entryId === 'routine',
  );
  if (!routine) throw new Error('No routine');
  return routine;
}

/** A line as "<attack> <dice>+<damage>". */
const text = (line: AttackLine) => {
  const damage = line.damageBonus.total;
  return `${line.attackBonus.total} ${line.damageDice}${damage < 0 ? '' : '+'}${damage}`;
};
const lines = (routine: ResolvedAttackRoutine) => ({
  single: routine.single.map(text),
  full: routine.full.map(text),
});
const abilityRows = (line: AttackLine) => [
  ...line.attackBonus.applied
    .filter(({ sheetEntryId }) => sheetEntryId.startsWith('builtin:ability'))
    .map(({ entryName, value }) => `attack ${entryName} ${value}`),
  ...line.damageBonus.applied
    .filter(({ sheetEntryId }) => sheetEntryId.startsWith('builtin:ability'))
    .map(({ entryName, value }) => `damage ${entryName} ${value}`),
];

// Inner Sea World Guide p. 286, Dervish Dance: "When wielding a scimitar
// with one hand, you can use your Dexterity modifier instead of your
// Strength modifier on melee attack and damage rolls. ... You cannot use
// this feat if you are carrying a weapon or shield in your off hand."
// Base attack bonus +3, Strength 12 (+1), Dexterity 18 (+4); scimitar 1d6
// (CRB Table 6–4).
describe('Dervish Dance', () => {
  const dervish = { key: keys.dervishDance };
  const nimble = { strength: 12, dexterity: 18 };

  test('a scimitar in one hand takes Dexterity on attack and damage: +7, 1d6+4', () => {
    const routine = routineOf(
      partySheet({
        bab: 3,
        scores: nimble,
        gear: ['scimitar'],
        feats: [dervish],
      }),
    );
    expect(lines(routine)).toEqual({ single: ['7 1d6+4'], full: ['7 1d6+4'] });
    expect(abilityRows(routine.single[0]!)).toEqual([
      'attack Dexterity (Dervish Dance) 4',
      'damage Dexterity to damage (Dervish Dance) 4',
    ]);
  });

  test('without the feat the scimitar takes Strength: +4, 1d6+1', () => {
    expect(
      lines(
        routineOf(partySheet({ bab: 3, scores: nimble, gear: ['scimitar'] })),
      ),
    ).toEqual({ single: ['4 1d6+1'], full: ['4 1d6+1'] });
  });

  // Each case below reads the numbers it reads without the feat.
  test.each([
    {
      name: 'two hands: Strength ×1½ of +1 is +1 (CRB p. 141)',
      sheet: { routine: { hands: 'two' as const } },
      expected: { single: ['4 1d6+1'], full: ['4 1d6+1'] },
    },
    {
      name: 'a dagger in the off hand: −4 main and −8 off (CRB Table 8–7, a light off-hand weapon), the dagger ½ Strength of +1 is +0',
      sheet: {
        gear: ['scimitar', 'dagger'] as WeaponName[],
        routine: {
          offHand: {
            kind: 'weapon' as const,
            weaponEntryId: 'item:dagger',
            mode: 'melee' as const,
          },
        },
      },
      expected: { single: ['4 1d6+1'], full: ['0 1d6+1', '-4 1d4+0'] },
    },
    {
      name: 'a heavy steel shield, proficient',
      sheet: { shields: ['heavy-steel-shield'] as ShieldName[] },
      expected: { single: ['4 1d6+1'], full: ['4 1d6+1'] },
    },
    {
      name: 'a buckler, which counts as a shield here',
      sheet: { shields: ['buckler'] as ShieldName[] },
      expected: { single: ['4 1d6+1'], full: ['4 1d6+1'] },
    },
    {
      name: 'a longsword, not a scimitar: 1d8',
      sheet: { gear: ['longsword'] as WeaponName[] },
      expected: { single: ['4 1d8+1'], full: ['4 1d8+1'] },
    },
    {
      name: 'a thrown scimitar, not a melee attack: Dexterity +4 and −4 improvised to attack, Strength to damage (CRB pp. 141–142)',
      sheet: { routine: { mode: 'thrown' as const } },
      expected: { single: ['3 1d6+1'], full: ['3 1d6+1'] },
    },
  ])('does not apply with $name', ({ sheet, expected }) => {
    const base = { bab: 3, scores: nimble, gear: ['scimitar'] as WeaponName[] };
    for (const feats of [[], [dervish]])
      expect(
        lines(routineOf(partySheet({ ...base, ...sheet, feats }))),
      ).toEqual(expected);
  });

  // A saved off-hand reference the routine cannot resolve leaves the off hand
  // empty: the routine skips the off-hand attacks, and the scimitar is
  // wielded alone. Base attack bonus +3 and Dexterity +4 make +7; 1d6 and
  // Dexterity +4.
  test.each([
    {
      name: 'a dagger that is switched off',
      entries: (input: CharacterSheetInput) =>
        input.entries.map(
          (row): SheetEntry =>
            row._id === 'item:dagger' && row.kind === 'item'
              ? { ...row, active: false }
              : row,
        ),
    },
    {
      name: 'a dagger that no longer exists',
      entries: (input: CharacterSheetInput) =>
        input.entries.filter((row) => row._id !== 'item:dagger'),
    },
  ])('applies when the saved off hand is $name: +7, 1d6+4', ({ entries }) => {
    const input = partySheet({
      bab: 3,
      scores: nimble,
      gear: ['scimitar', 'dagger'],
      feats: [dervish],
      routine: {
        offHand: {
          kind: 'weapon',
          weaponEntryId: 'item:dagger',
          mode: 'melee',
        },
      },
    });
    const routine = routineOf({ ...input, entries: entries(input) });
    expect(routine.warnings.map((warning) => warning.message)).toEqual([
      expect.stringContaining('Off-hand attacks are skipped.'),
    ]);
    expect(lines(routine)).toEqual({ single: ['7 1d6+4'], full: ['7 1d6+4'] });
  });

  // Inner Sea World Guide p. 286: the scimitar is wielded in one hand and
  // nothing is carried in the other; a bite is not carried. With the bite
  // as the main entry, the routine resolves the scimitar as its one
  // manufactured weapon and has no off-hand attack: +3 + Dex 4 = +7, 1d6+4.
  // Bestiary p. 302: the bite beside a weapon is secondary: +3 − 5 + Str 1
  // = −1, 1d6 + ½ Str (+0).
  test('a bite as the main entry and the scimitar as the off-hand entry: the scimitar +7, 1d6+4', () => {
    const routine = routineOf(
      partySheet({
        bab: 3,
        scores: nimble,
        gear: ['bite', 'scimitar'],
        feats: [dervish],
        routine: {
          offHand: {
            kind: 'weapon',
            weaponEntryId: 'item:scimitar',
            mode: 'melee',
          },
        },
      }),
    );
    expect(
      routine.full.map((line) => [line.weaponEntryId, line.hand, text(line)]),
    ).toEqual([
      ['item:bite', 'main', '-1 1d6+0'],
      ['item:scimitar', 'main', '7 1d6+4'],
    ]);
  });

  test('Strength the better: Strength 18 (+4), Dexterity 12 (+1) keeps Strength, +7, 1d6+4', () => {
    const routine = routineOf(
      partySheet({
        bab: 3,
        scores: { strength: 18, dexterity: 12 },
        gear: ['scimitar'],
        feats: [dervish],
      }),
    );
    expect(lines(routine)).toEqual({ single: ['7 1d6+4'], full: ['7 1d6+4'] });
    expect(abilityRows(routine.single[0]!)).toEqual([
      'attack Strength 4',
      'damage Strength to damage 4',
    ]);
  });

  // CRB p. 57 and Table: Monk (p. 56): a monk 4 flurries at base attack
  // bonus +4 (the monk level) −2, two attacks; Dexterity +4 for Strength +1.
  test('a core flurry with the scimitar takes Dexterity on every attack: +6/+6, 1d6+4', () => {
    const sheet = (feats: FeatSpec[]) =>
      partySheet({
        levels: [['monk', 4]],
        scores: nimble,
        gear: ['scimitar'],
        feats,
        options: ['monk-flurry'],
      });
    expect(lines(routineOf(sheet([]))).full).toEqual(['3 1d6+1', '3 1d6+1']);
    expect(lines(routineOf(sheet([dervish])))).toEqual({
      single: ['7 1d6+4'],
      full: ['6 1d6+4', '6 1d6+4'],
    });
    // The scimitar is no monk weapon without Crusader's Flurry: the lines
    // stay with the flurry warning (CRB p. 57), Dervish Dance or not.
    expect(
      routineOf(sheet([dervish])).warnings.map((warning) => warning.check),
    ).toContain('flurryWeapon');
  });
});

// CRB p. 294: haste's extra attack and its +1 on attack rolls.
const haste = (() => {
  const definition = representativeSpellEffectCatalog.find(
    (row) => row.sourceKey === 'haste',
  );
  if (definition?.detail.kind !== 'spellEffect')
    throw new Error('Missing seeded haste');
  return {
    entries: [
      {
        _id: 'effect:haste',
        kind: 'spellEffect',
        active: true,
        catalogEntryId: 'haste',
        state: {
          kind: 'spellEffect',
          casterLevel: definition.detail.defaultCasterLevel,
        },
      } satisfies SheetEntry,
    ],
    catalogEntries: [
      { ...definition, _id: 'haste' } as CharacterSheetCatalogEntry,
    ],
  };
})();

// Ultimate Combat p. 98, Dragon Style: "you can add 1-1/2 times your
// Strength bonus on the damage roll for your first unarmed strike on a given
// round"; Dragon Ferocity: "While using Dragon Style, increase your Strength
// bonus on unarmed strike damage rolls by an additional one-half your
// Strength bonus, to a total of double your Strength bonus on the first
// attack and 1-1/2 times your Strength bonus on the other attacks." A monk 1
// with Strength 18 (+4): unarmed strike 1d6 (CRB Table: Monk, p. 56), base
// attack bonus +0; a core flurry at monk level −2 (CRB p. 57), two attacks.
// Strength's +4 becomes 6 (1½×) and 8 (2×) on the first, 6 (1½×) on others.
describe('Dragon Style and Dragon Ferocity', () => {
  const style = { key: keys.dragonStyle };
  const ferocity = { key: keys.dragonFerocity };
  const unarmed = { monkUnarmedStrike: { dice: '1d6', sheetEntryId: 'monk' } };
  const monk = (sheet: Omit<PartySheet, 'levels'> = {}): CharacterSheetInput =>
    partySheet({ levels: [['monk', 1]], scores: { strength: 18 }, ...sheet });
  const dragonRows = (line: AttackLine) =>
    line.damageBonus.applied
      .filter(({ sheetEntryId }) => sheetEntryId.startsWith('feat:'))
      .map(({ entryName, value }) => `${entryName} ${value}`);

  test('the style alone: the first unarmed strike 1d6+6, the others 1d6+4', () => {
    const single = routineOf(
      monk({ feats: [style], options: [keys.dragonStyle] }),
      unarmed,
    );
    expect(lines(single).single).toEqual(['4 1d6+6']);
    expect(single.single.map(dragonRows)).toEqual([['Dragon Style 2']]);
    const flurry = routineOf(
      monk({ feats: [style], options: [keys.dragonStyle, 'monk-flurry'] }),
      unarmed,
    );
    expect(lines(flurry).full).toEqual(['3 1d6+6', '3 1d6+4']);
  });

  test('with Dragon Ferocity: the first 1d6+8, the others 1d6+6', () => {
    const routine = routineOf(
      monk({
        feats: [style, ferocity],
        options: [keys.dragonStyle, 'monk-flurry'],
      }),
      unarmed,
    );
    expect(lines(routine)).toEqual({
      single: ['4 1d6+8'],
      full: ['3 1d6+8', '3 1d6+6'],
    });
    expect(routine.full.map(dragonRows)).toEqual([
      ['Dragon Style 2', 'Dragon Ferocity 2'],
      ['Dragon Ferocity 2'],
    ]);
  });

  // An odd bonus: Strength 20 (+5); 1½× is 7 and 2× is 10, rounded down.
  test('an odd Strength bonus rounds the total down: +5 gives 7 and 10', () => {
    const routine = routineOf(
      monk({
        scores: { strength: 21 },
        feats: [style, ferocity],
        options: [keys.dragonStyle, 'monk-flurry'],
      }),
      unarmed,
    );
    expect(lines(routine).full).toEqual(['4 1d6+10', '4 1d6+7']);
  });

  test('a haste line is another line: 1d6+6 with Ferocity, nothing more without', () => {
    const routine = (feats: FeatSpec[]) =>
      routineOf(
        monk({
          feats,
          options: [keys.dragonStyle],
          entries: haste.entries,
          catalogEntries: haste.catalogEntries,
        }),
        unarmed,
      );
    expect(lines(routine([style, ferocity])).full).toEqual([
      '5 1d6+8',
      '5 1d6+6',
    ]);
    expect(lines(routine([style])).full).toEqual(['5 1d6+6', '5 1d6+4']);
  });

  // CRB p. 202 and Table 8–7: no Two-Weapon Fighting, a light off hand:
  // −4 and −8. CRB p. 57: a monk adds his full Strength bonus on every
  // unarmed strike, the off hand's too (+4).
  test('an off-hand unarmed strike is another line: Strength once, +2 more with Ferocity', () => {
    const routine = (feats: FeatSpec[]) =>
      routineOf(
        monk({
          feats,
          options: [keys.dragonStyle],
          routine: {
            offHand: {
              kind: 'weapon',
              weaponEntryId: 'unarmed',
              mode: 'melee',
            },
          },
        }),
        unarmed,
      );
    expect(lines(routine([style, ferocity])).full).toEqual([
      '0 1d6+8',
      '-4 1d6+6',
    ]);
    expect(lines(routine([style])).full).toEqual(['0 1d6+6', '-4 1d6+4']);
  });

  // Core Rulebook p. 130, Medusa's Wrath: two extra unarmed strikes in a
  // full attack. With a scimitar in the main hand and an unarmed strike in
  // the off hand, the routine lists the two Medusa's Wrath strikes first:
  // the first of them is the routine's first unarmed line and
  // gains ½ of Strength's +4: 6; the others keep Strength once, +4.
  test("a Medusa's Wrath strike listed first is the first unarmed line: +6, the others +4", () => {
    const routine = routineOf(
      monk({
        gear: ['scimitar'],
        feats: [style, { key: 'medusas-wrath' }],
        catalogEntries: [builtInFeat('medusas-wrath')],
        options: [keys.dragonStyle, featId('medusas-wrath')],
        routine: {
          offHand: { kind: 'weapon', weaponEntryId: 'unarmed', mode: 'melee' },
        },
      }),
    );
    const strikes = routine.full.filter(
      ({ attackKind }) => attackKind === 'unarmed',
    );
    expect(
      strikes.map(({ hand, extraAttack }) => [hand, extraAttack?.kind]),
    ).toEqual([
      ['main', 'medusasWrath'],
      ['main', 'medusasWrath'],
      ['off', undefined],
    ]);
    expect(strikes.map(({ damageBonus }) => damageBonus.total)).toEqual([
      6, 4, 4,
    ]);
    expect(strikes.map(dragonRows)).toEqual([['Dragon Style 2'], [], []]);
  });

  // CRB p. 122, Double Slice: the off-hand weapon adds the full Strength
  // bonus. Base attack bonus +3, Strength 18 (+4), a scimitar in the main
  // hand and an unarmed strike (1d3) in the off hand: +3 − 8 (a light off
  // hand without Two-Weapon Fighting, CRB Table 8–7) + 4 = −1. Its damage
  // starts at Strength +4, and Dragon Ferocity adds half the bonus, +2: 6.
  test('Dragon Ferocity adds half to what the line has: an off-hand strike with Double Slice, 4 then 6', () => {
    const routine = (feats: FeatSpec[]) =>
      routineOf(
        partySheet({
          bab: 3,
          scores: { strength: 18 },
          gear: ['scimitar'],
          feats: [{ key: 'double-slice' }, ...feats],
          catalogEntries: [builtInFeat('double-slice')],
          options: [keys.dragonStyle],
          routine: {
            offHand: {
              kind: 'weapon',
              weaponEntryId: 'unarmed',
              mode: 'melee',
            },
          },
        }),
      );
    const offHand = (feats: FeatSpec[]) =>
      routine(feats)
        .full.filter((line) => line.hand === 'off')
        .map(text);
    expect(offHand([style])).toEqual(['-1 1d3+4']);
    expect(offHand([style, ferocity])).toEqual(['-1 1d3+6']);
  });

  test('a Strength bonus of 0 or less adds nothing', () => {
    for (const [strength, expected] of [
      [10, '0 1d6+0'],
      [8, '-1 1d6-1'],
    ] as const)
      expect(
        lines(
          routineOf(
            monk({
              scores: { strength },
              feats: [style, ferocity],
              options: [keys.dragonStyle],
            }),
            unarmed,
          ),
        ).single,
      ).toEqual([expected]);
  });

  test('the option off: Strength once, and the style is offered', () => {
    const routine = routineOf(
      monk({ feats: [style, ferocity], options: ['monk-flurry'] }),
      unarmed,
    );
    expect(lines(routine)).toEqual({
      single: ['4 1d6+4'],
      full: ['3 1d6+4', '3 1d6+4'],
    });
    expect(
      routine.options.map(({ name, switchedOn }) => [name, switchedOn]),
    ).toContainEqual(['Dragon Style', false]);
  });

  // Ultimate Combat p. 98: Dragon Ferocity works "while using Dragon Style",
  // so only while the style's option is on.
  test('Dragon Ferocity without Dragon Style: no option and no damage', () => {
    const routine = routineOf(
      monk({ feats: [ferocity], options: ['monk-flurry'] }),
      unarmed,
    );
    expect(lines(routine)).toEqual({
      single: ['4 1d6+4'],
      full: ['3 1d6+4', '3 1d6+4'],
    });
    expect(routine.options.map(({ name }) => name)).not.toContain(
      'Dragon Ferocity',
    );
  });

  // Bestiary p. 302: a claw beside manufactured or unarmed attacks is
  // secondary, −5 and ½ Strength. Natural attacks gain nothing.
  test('a claw beside the fists gains nothing', () => {
    const routine = (options: string[]) =>
      routineOf(
        monk({
          gear: ['claw'],
          feats: [style, ferocity],
          options,
          routine: {
            weaponEntryId: 'unarmed',
            hands: 'one',
            mode: 'melee',
            naturalAttackEntryIds: ['item:claw'],
          },
        }),
        unarmed,
      );
    const off = routine([]).full;
    const on = routine([keys.dragonStyle]).full;
    expect(on.map(text)).toEqual(['4 1d6+8', off.map(text)[1]]);
    // The claw: secondary, +0 − 5 + 4 = −1; 1d4 and ½ Strength, +2.
    expect(on.map(text)[1]).toBe('-1 1d4+2');
    expect(on[1]?.attackKind).toBe('natural');
    expect(on[1]?.damageBonus).toEqual(off[1]?.damageBonus);
  });

  test('without an unarmed strike the style is not offered, and switched on it notes no effect', () => {
    const scimitar = (options: string[]) =>
      routineOf(
        monk({
          gear: ['scimitar'],
          feats: [style, ferocity],
          options,
        }),
        unarmed,
      );
    expect(scimitar([]).options.map(({ name }) => name)).not.toContain(
      'Dragon Style',
    );
    const on = scimitar([keys.dragonStyle]);
    expect(lines(on).single).toEqual(lines(scimitar([])).single);
    expect(on.optionNotes).toContain(
      'Dragon Style needs an unarmed strike in this routine. It has no effect here.',
    );
    expect(
      on.options.find(({ name }) => name === 'Dragon Style')?.applicable,
    ).toBe(false);
  });
});

/** A seeded built-in feat under the fixture's feat id. */
function builtInFeat(key: string): CharacterSheetCatalogEntry {
  const seeded = representativeSelectionCatalog.find(
    (definition) => definition.ruleIdentity === key,
  );
  if (!seeded) throw new Error(`Missing seeded feat ${key}`);
  return { ...seeded, _id: featId(key) } as CharacterSheetCatalogEntry;
}

// A recorded weapon choice matches a base type
// when equal once trimmed, case-folded and with separator runs as one space,
// or through the reviewed table (Foundry's composite bows; build 7's claws).
describe('The weapon choice match', () => {
  test.each([
    ['Longsword', 'Longsword'],
    ['longsword', 'Longsword'],
    [' Scimitar ', 'Scimitar'],
    ['SCIMITAR', 'Scimitar'],
    // A base type that holds a hyphen, spelled with a space, an underscore
    // or runs of them; and a hyphen for a space the other way.
    ['two-bladed sword', 'Two-Bladed Sword'],
    ['two bladed sword', 'Two-Bladed Sword'],
    ['Two_Bladed  Sword', 'Two-Bladed Sword'],
    ['heavy-crossbow', 'Heavy Crossbow'],
    // The table, each row as the sheets may spell it.
    ['composite longbow', 'Longbow'],
    ['Composite Longbow', 'Longbow'],
    ['composite-longbow', 'Longbow'],
    ['composite shortbow', 'Shortbow'],
    ['Composite_Shortbow', 'Shortbow'],
    ['claws', 'Claw'],
    ['Claws', 'Claw'],
    ['claw', 'Claw'],
  ])('%j matches the base type %j', (choice, baseType) => {
    expect(weaponChoiceMatches(choice, baseType)).toBe(true);
  });

  test.each([
    // A longer or another name: no stemming, no fuzzy match.
    ['Longswords', 'Longsword'],
    ['Longsword +1', 'Longsword'],
    ['long sword', 'Longsword'],
    ['bites', 'Bite'],
    ['scimitars', 'Scimitar'],
    // A different bow.
    ['composite longbow', 'Shortbow'],
    ['composite shortbow', 'Longbow'],
    ['longbow', 'Shortbow'],
    // An empty choice or base type.
    ['', 'Longsword'],
    ['   ', 'Longsword'],
    [undefined, 'Longsword'],
    [null, 'Longsword'],
    ['Longsword', undefined],
    [undefined, undefined],
  ])('%j does not match the base type %j', (choice, baseType) => {
    expect(weaponChoiceMatches(choice, baseType)).toBe(false);
  });

  // CRB p. 136: Weapon Focus, "+1 bonus on all attack rolls you make using
  // the selected weapon"; base attack bonus +7, Strength and Dexterity 10.
  const focus = (gear: WeaponName, choice: string) =>
    lines(
      routineOf(
        partySheet({
          bab: 7,
          gear: [gear],
          feats: [{ key: 'weapon-focus', choice }],
          catalogEntries: [builtInFeat('weapon-focus')],
        }),
      ),
    ).single;

  test('Weapon Focus "composite longbow" adds +1 to the longbow: 8, 1d8+0', () => {
    expect(focus('longbow', 'composite longbow')).toEqual(['8 1d8+0']);
    expect(focus('longbow', 'longbow')).toEqual(['8 1d8+0']);
    expect(focus('longbow', 'Shortbow')).toEqual(['7 1d8+0']);
  });

  // Bestiary p. 301: a sole claw, 1d4, Strength ×1½ of +0.
  test('Weapon Focus "claws" adds +1 to the claw, "bites" to nothing', () => {
    expect(focus('claw', 'claws')).toEqual(['8 1d4+0']);
    expect(focus('claw', 'bites')).toEqual(['7 1d4+0']);
    expect(focus('bite', 'bite')).toEqual(['8 1d6+0']);
  });

  // CRB p. 127: Improved Critical doubles the scimitar's 18–20 to 15–20.
  test('Improved Critical matches the scimitar however the choice is spelled', () => {
    const threat = (choice: string) =>
      routineOf(
        partySheet({
          bab: 8,
          gear: ['scimitar'],
          feats: [{ key: 'improved-critical', choice }],
          catalogEntries: [builtInFeat('improved-critical')],
        }),
      ).single[0]?.criticalThreat.total;
    expect(threat(' SCIMITAR ')).toBe(15);
    expect(threat('scimitar')).toBe(15);
    expect(threat('scimitars')).toBe(18);
  });
});

// Ultimate Combat p. 94, Crusader's Flurry: "You can use your deity's
// favored weapon as if it were a monk weapon." The favored weapon is the
// feat's recorded choice; no deity is looked up. A monk 4 with a
// scimitar flurries at +3 (monk level 4 −2, Strength 12's +1) either way:
// the flurry keeps its lines with a weapon that isn't a monk weapon (CRB
// p. 57; #414), so the feat changes the warning and no number.
describe("Crusader's Flurry", () => {
  const monk = (
    feats: FeatSpec[],
    scores: PartySheet['scores'] = { strength: 12 },
  ) =>
    routineOf(
      partySheet({
        levels: [['monk', 4]],
        scores,
        gear: ['scimitar'],
        feats,
        options: ['monk-flurry'],
      }),
    );
  const weaponWarnings = (routine: ResolvedAttackRoutine) =>
    routine.warnings
      .filter(({ check }) => check === 'flurryWeapon')
      .map(({ message }) => message);
  const notMonk =
    "Scimitar isn't a monk weapon. A flurry of blows uses only unarmed strikes and monk weapons; Routine keeps its flurry attacks.";

  test('a matching choice: the scimitar is a monk weapon, no warning, the same lines', () => {
    for (const choice of ['Scimitar', ' scimitar ']) {
      const routine = monk([{ key: keys.crusadersFlurry, choice }]);
      expect(weaponWarnings(routine)).toEqual([]);
      expect(lines(routine).full).toEqual(['3 1d6+1', '3 1d6+1']);
    }
    expect(lines(monk([])).full).toEqual(['3 1d6+1', '3 1d6+1']);
  });

  test('no choice recorded: the warning stays and says where to record the favored weapon', () => {
    expect(weaponWarnings(monk([{ key: keys.crusadersFlurry }]))).toEqual([
      `${notMonk} Crusader's Flurry has no favored weapon recorded: record your deity's favored weapon as the feat's choice on the sheet.`,
    ]);
  });

  test('another weapon recorded, or no feat: the warning stays as it was', () => {
    expect(
      weaponWarnings(
        monk([{ key: keys.crusadersFlurry, choice: 'Longsword' }]),
      ),
    ).toEqual([notMonk]);
    expect(weaponWarnings(monk([]))).toEqual([notMonk]);
  });

  // Build 6's pair: with Dervish Dance (Inner Sea World Guide p. 286) the
  // flurry takes Dexterity 18's +4 on attack and damage: +6/+6, 1d6+4.
  test('with Dervish Dance the scimitar flurry takes Dexterity, warning-free', () => {
    const routine = monk(
      [
        { key: keys.crusadersFlurry, choice: 'scimitar' },
        { key: keys.dervishDance },
      ],
      { strength: 12, dexterity: 18 },
    );
    expect(lines(routine)).toEqual({
      single: ['7 1d6+4'],
      full: ['6 1d6+4', '6 1d6+4'],
    });
    expect(weaponWarnings(routine)).toEqual([]);
  });
});

// CRB p. 118, Arcane Strike: "your weapons deal +1 damage ... For every five
// caster levels you possess, this bonus increases by +1, to a maximum of +5
// at 20th level." The imported feat's damage is its drafted curation record's
// option Modifier; the alias makes it the built-in's one Routine Option.
// Base attack bonus +5, Strength 10: the longsword reads 1d8+0 without it.
describe('Arcane Strike', () => {
  const record = reviewedCuration.records.find(
    (row) =>
      row.externalKey === keys.arcaneStrike && row.kind === 'description',
  );
  // Without the record the imported feat carries no Modifier, and the cases
  // below fail rather than the file.
  const outputs = record && 'outputs' in record ? record.outputs : [];
  const imported = featDefinition(
    keys.arcaneStrike,
    outputs.flatMap((output) => {
      if (output.kind !== 'modifier') return [];
      const { kind: _, ...modifier } = output;
      return [modifier];
    }),
  );
  const damage = (
    feats: FeatSpec[],
    options: string[],
    arcaneCasterLevel: number,
  ) =>
    lines(
      routineOf(
        partySheet({
          bab: 5,
          gear: ['longsword'],
          feats,
          options,
          catalogEntries: [imported, builtInFeat('arcane-strike')],
        }),
        { arcaneCasterLevel },
      ),
    ).single;
  const importedFeat = { key: keys.arcaneStrike };
  const builtIn = { key: 'arcane-strike' };

  test.each([
    [1, 1],
    [4, 1],
    [5, 2],
    [19, 4],
    [20, 5],
    [25, 5],
  ])(
    'the imported feat at arcane caster level %i: +%i damage',
    (level, bonus) => {
      expect(damage([importedFeat], [keys.arcaneStrike], level)).toEqual([
        `5 1d8+${bonus}`,
      ]);
      expect(damage([importedFeat], [], level)).toEqual(['5 1d8+0']);
    },
  );

  test.each([
    [1, 1],
    [5, 2],
    [20, 5],
  ])('the built-in at arcane caster level %i: +%i damage', (level, bonus) => {
    expect(damage([builtIn], [featId('arcane-strike')], level)).toEqual([
      `5 1d8+${bonus}`,
    ]);
  });

  test('the built-in and the imported feat held and switched on together apply once', () => {
    expect(
      damage(
        [builtIn, importedFeat],
        [featId('arcane-strike'), keys.arcaneStrike],
        5,
      ),
    ).toEqual(['5 1d8+2']);
  });

  // Base attack bonus +5; longsword 1d8 (CRB Table 6–4), Strength +0. At
  // arcane caster level 25 the built-in's formula gives 1 + 5 = +6 and the
  // record's is capped at +5: the first recorded option wins.
  test.each([
    {
      first: 'the built-in',
      options: [featId('arcane-strike'), keys.arcaneStrike],
      expected: '5 1d8+6',
    },
    {
      first: 'the imported feat',
      options: [keys.arcaneStrike, featId('arcane-strike')],
      expected: '5 1d8+5',
    },
  ])(
    'both held at arcane caster level 25 with $first recorded first: $expected',
    ({ options, expected }) => {
      expect(damage([builtIn, importedFeat], options, 25)).toEqual([expected]);
    },
  );

  test('the record notes that the weapons are treated as magic', () => {
    expect(outputs).toContainEqual({
      kind: 'note',
      text: 'For 1 round, your weapons are treated as magic for the purpose of overcoming damage reduction.',
    });
  });
});
