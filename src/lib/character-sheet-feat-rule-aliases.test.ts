import { describe, expect, test } from 'vitest';
import {
  abilityKeys,
  abilityTargets,
  calculateCharacterSheet,
  type CatalogModifier,
  type CharacterSheetCatalogEntry,
  type CharacterSheetInput,
  type SheetEntry,
} from './character-sheet';
import type { WeaponDetail } from './character-sheet-attacks';
import {
  prerequisiteSheet,
  selectedFeat,
} from './character-sheet-prerequisite-fixture';
import { representativeSelectionCatalog } from '../../convex/lib/representativeSelectionCatalog';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import { resolveRoutineOptionChoices } from './character-sheet-routine-options';
import { ruleKeyMatches } from './character-sheet-rule-keys';

// feat-rule-aliases: each hand-written feat rule's slug and the Foundry key
// its imported feat has, reviewed against the pinned packs/feats yaml (name
// and page; ep-orch feat-rule-aliases/aliases.tsv). Arcane Strike's alias
// came later, with its curation record (party-feat-rules).
const featAliases = [
  ['two-weapon-fighting', 'pf1/Ee7JHADKEK37tTHs'],
  ['improved-two-weapon-fighting', 'pf1/3fNdl7eIUJ5d5fwg'],
  ['greater-two-weapon-fighting', 'pf1/ieltigobtFrlTXIt'],
  ['double-slice', 'pf1/VK8TgwfjeomMwGjd'],
  ['two-weapon-rend', 'pf1/tGDNVHHZnNFPPgiY'],
  ['shield-master', 'pf1/yB4JlE2GC1MYlweS'],
  ['weapon-finesse', 'pf1/vWiTqHC4Y3Xn1Pme'],
  ['improved-unarmed-strike', 'pf1/2aTFNMs3pW6nUBlr'],
  ['multiattack', 'pf1/RmhtvELGu73iR8yh'],
  ['precise-shot', 'pf1/53urYIbYYpQuoSLd'],
  ['quick-draw', 'pf1/WKIVfdosc5SqYzmP'],
  ['rapid-reload', 'pf1/11ClnanF4PdEPd9g'],
  ['improved-critical', 'pf1/TbOPtIL8Fv8obXtP'],
  ['power-attack', 'pf1/FUW5mIXHNBBIQ1Sq'],
  ['deadly-aim', 'pf1/K4FEFu94JKOP2l51'],
  ['combat-expertise', 'pf1/NFxHebU1XhEs5WJh'],
  ['rapid-shot', 'pf1/NABgOSBRECIREaha'],
  ['manyshot', 'pf1/w23dO02t0poRrno0'],
  ['vital-strike', 'pf1/26k1Gi7t5BoqxhIj'],
  ['improved-vital-strike', 'pf1/DorPGQ2mifJbMKH8'],
  ['greater-vital-strike', 'pf1/zKNk7a4XxXsygJ67'],
  ['lunge', 'pf1/xq2TFr7bsYBBHOi5'],
  ['medusas-wrath', 'pf1/sOCyCmNxe2MBbEaI'],
] as const;

describe('the reviewed feat aliases', () => {
  test.each(featAliases)('%s matches its imported key %s', (slug, key) => {
    expect(ruleKeyMatches(key, slug)).toBe(true);
    expect(ruleKeyMatches(slug, slug)).toBe(true);
    // Each imported key is the one feat's: it matches no other feat rule.
    expect(
      featAliases
        .filter(([other]) => other !== slug)
        .filter(([other]) => ruleKeyMatches(key, other)),
    ).toEqual([]);
  });

  test('the table holds 23 feats, each with one key', () => {
    expect(new Set(featAliases.map(([slug]) => slug)).size).toBe(23);
    expect(new Set(featAliases.map(([, key]) => key)).size).toBe(23);
  });

  // The familiar classes (packs/classes: witch APG pp. 65–71, wizard CRB
  // pp. 77–83, sorcerer CRB pp. 70–77): one key each, no other class's.
  test.each([
    ['witch', 'pf1/RC4D4WFT5kRKkdqp'],
    ['wizard', 'pf1/0c4lYDywj6bQ0i8r'],
    ['sorcerer', 'pf1/AoWSbnuTSGIxmv61'],
  ])('the class %s matches its imported key %s', (slug, key) => {
    expect(ruleKeyMatches(key, slug)).toBe(true);
    expect(
      ['witch', 'wizard', 'sorcerer']
        .filter((other) => other !== slug)
        .filter((other) => ruleKeyMatches(key, other)),
    ).toEqual([]);
  });

  test('Boon Companion has no alias; Arcane Strike has one (party-feat-rules)', () => {
    expect(
      ruleKeyMatches('pf1-content/04Yb91pxWzmAQ4Yg', 'boon-companion'),
    ).toBe(false);
    expect(ruleKeyMatches('pf1/QvlxYVVsBDlykPKe', 'arcane-strike')).toBe(true);
  });

  // Only the table's own keys: an inherited property name is no rule key.
  test.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])(
    '%s matches nothing, either way',
    (name) => {
      expect(ruleKeyMatches('pf1/FUW5mIXHNBBIQ1Sq', name)).toBe(false);
      expect(ruleKeyMatches(name, 'power-attack')).toBe(false);
      expect(ruleKeyMatches(name, name)).toBe(true);
    },
  );
});

type Feat = {
  identity: string;
  choice?: string;
  modifiers?: readonly CatalogModifier[];
};

const longsword: WeaponDetail = {
  baseType: 'longsword',
  proficiency: 'martial',
  handedness: 'oneHanded',
  attackType: 'melee',
  dice: '1d8',
  damageTypes: ['slashing'],
  threat: 19,
  mult: 2,
  strengthDamage: 'melee',
};
const shortSword: WeaponDetail = {
  baseType: 'short sword',
  proficiency: 'martial',
  handedness: 'light',
  attackType: 'melee',
  dice: '1d6',
  damageTypes: ['piercing'],
  threat: 19,
  mult: 2,
  strengthDamage: 'melee',
};

/**
 * A base attack bonus +11 sheet with one melee routine and the given feats,
 * each its own definition. `options` switches feats on in the routine.
 */
function featSheet({
  feats,
  weapon = longsword,
  unarmed = false,
  strength = 18,
  dexterity = 14,
  options = [],
}: {
  feats: readonly Feat[];
  weapon?: WeaponDetail;
  unarmed?: boolean;
  strength?: number;
  dexterity?: number;
  options?: readonly number[];
}): CharacterSheetInput {
  const featRows = feats.map(
    ({ choice }, index): SheetEntry => ({
      _id: `feat-row-${index}`,
      kind: 'feat',
      active: true,
      catalogEntryId: `feat-${index}`,
      state: { kind: 'feat', ...(choice ? { choice } : {}) },
    }),
  );
  const featDefinitions = feats.map(
    ({ identity, modifiers = [] }, index): CharacterSheetCatalogEntry => ({
      _id: `feat-${index}`,
      ruleIdentity: identity,
      name: `Feat ${index}`,
      detail: { kind: 'feat' },
      modifiers,
    }),
  );
  return {
    characterKind: 'pc',
    entries: [
      {
        _id: 'base-row',
        kind: 'base',
        active: true,
        catalogEntryId: 'base',
        state: {
          kind: 'base',
          proficiencies: { added: [{ category: 'martial' }], removed: [] },
        },
      },
      {
        _id: 'bab-row',
        kind: 'manual',
        active: true,
        catalogEntryId: 'bab',
        state: { kind: 'manual' },
      },
      {
        _id: 'weapon-row',
        kind: 'item',
        active: true,
        catalogEntryId: 'weapon',
        state: { kind: 'item' },
      },
      {
        _id: 'routine',
        kind: 'attackRoutine',
        active: true,
        state: {
          kind: 'attackRoutine',
          name: 'Routine',
          weaponEntryId: unarmed ? 'unarmed' : 'weapon-row',
          hands: 'one',
          mode: 'melee',
          ...(options.length
            ? { options: options.map((index) => `feat-${index}`) }
            : {}),
        },
      },
      ...featRows,
    ],
    catalogEntries: [
      {
        _id: 'base',
        ruleIdentity: 'base',
        modifiers: abilityKeys.map((ability) => ({
          target: abilityTargets[ability],
          bonusType: 'base' as const,
          value:
            ability === 'strength'
              ? strength
              : ability === 'dexterity'
                ? dexterity
                : 10,
        })),
      },
      {
        _id: 'bab',
        ruleIdentity: 'bab',
        modifiers: [{ target: 'bab', bonusType: 'untyped', value: 11 }],
      },
      {
        _id: 'weapon',
        name: weapon.baseType,
        ruleIdentity: weapon.baseType,
        modifiers: [],
        detail: { kind: 'item', weapon },
      },
      ...featDefinitions,
    ],
  };
}

function routineOf(input: CharacterSheetInput) {
  const routine = calculateCharacterSheet(input).attackRoutines[0];
  if (!routine) throw new Error('No routine');
  return routine;
}
const attacks = (input: CharacterSheetInput) =>
  routineOf(input).full.map((line) => line.attackBonus.total);
const damage = (input: CharacterSheetInput) =>
  routineOf(input).full.map(
    (line) => `${line.damageDice}+${line.damageBonus.total}`,
  );

describe('a feat rule fires for the built-in feat and its imported key', () => {
  // CRB p. 136, an attack feat: Weapon Finesse uses Dexterity on a light
  // weapon. BAB +11 gives +11/+6/+1; Strength 12 adds +1, Dexterity 20 +5.
  test.each(['weapon-finesse', 'pf1/vWiTqHC4Y3Xn1Pme'])(
    'Weapon Finesse as %s',
    (identity) => {
      const sheet = (feats: Feat[]) =>
        featSheet({ feats, weapon: shortSword, strength: 12, dexterity: 20 });
      expect(attacks(sheet([]))).toEqual([12, 7, 2]);
      expect(attacks(sheet([{ identity }]))).toEqual([16, 11, 6]);
      // Damage keeps Strength: 1d6 + 1.
      expect(damage(sheet([{ identity }]))).toEqual([
        '1d6+1',
        '1d6+1',
        '1d6+1',
      ]);
    },
  );

  // CRB p. 128: Improved Unarmed Strike lets an unarmed strike deal lethal
  // damage; without it the strike is nonlethal (CRB p. 182).
  test.each(['improved-unarmed-strike', 'pf1/2aTFNMs3pW6nUBlr'])(
    'Improved Unarmed Strike as %s',
    (identity) => {
      const kinds = (feats: Feat[]) =>
        routineOf(featSheet({ feats, unarmed: true })).full.map(
          (line) => line.damageKind,
        );
      expect(kinds([])).toEqual(['nonlethal', 'nonlethal', 'nonlethal']);
      expect(kinds([{ identity }])).toEqual([
        'lethalOrNonlethal',
        'lethalOrNonlethal',
        'lethalOrNonlethal',
      ]);
    },
  );

  // CRB p. 131, a Routine Option: Power Attack at BAB +11 is 1 + floor(11/4)
  // = 3 steps: −3 on attack rolls and +6 damage with a one-handed weapon.
  // Strength 18 adds +4: +15/+10/+5 and 1d8+4 become +12/+7/+2 and 1d8+10.
  test.each(['power-attack', 'pf1/FUW5mIXHNBBIQ1Sq'])(
    'Power Attack as %s',
    (identity) => {
      const routine = routineOf(featSheet({ feats: [{ identity }] }));
      expect(routine.options.map((option) => option.ruleIdentity)).toEqual([
        identity,
      ]);
      const on = featSheet({ feats: [{ identity }], options: [0] });
      expect(attacks(on)).toEqual([12, 7, 2]);
      expect(damage(on)).toEqual(['1d8+10', '1d8+10', '1d8+10']);
    },
  );

  // CRB p. 127, a choice feat: Improved Critical doubles the chosen weapon's
  // threat range, 19–20 to 17–20; the choice is the Selection's own.
  test.each(['improved-critical', 'pf1/TbOPtIL8Fv8obXtP'])(
    'Improved Critical as %s',
    (identity) => {
      const threat = (feats: Feat[]) =>
        routineOf(featSheet({ feats })).full[0]?.criticalThreat.total;
      expect(threat([])).toBe(19);
      expect(threat([{ identity, choice: 'longsword' }])).toBe(17);
      expect(threat([{ identity, choice: 'short sword' }])).toBe(19);
    },
  );

  // CRB p. 132: Rapid Shot needs a ranged or thrown main weapon. In a
  // longsword routine it has no effect (+15/+10/+5 stays), and the imported
  // feat is marked not applicable as the built-in is.
  test.each(['rapid-shot', 'pf1/NABgOSBRECIREaha'])(
    'Rapid Shot as %s is not applicable in a melee routine',
    (identity) => {
      const sheet = featSheet({ feats: [{ identity }], options: [0] });
      expect(attacks(sheet)).toEqual([15, 10, 5]);
      const routine = routineOf(sheet);
      expect(routine.optionNotes).toEqual([
        'Feat 0 needs a ranged or thrown main weapon. It has no effect in this routine.',
      ]);
      expect(
        routine.options.map(({ ruleIdentity, applicable }) => [
          ruleIdentity,
          applicable,
        ]),
      ).toEqual([[identity, false]]);
    },
  );
});

describe('a feat held as the built-in and as the imported feat', () => {
  const both = (slug: string, key: string, choice?: string) => [
    { identity: slug, ...(choice ? { choice } : {}) },
    { identity: key, ...(choice ? { choice } : {}) },
  ];

  test('both Power Attacks are offered and, switched on together, apply once', () => {
    const feats = both('power-attack', 'pf1/FUW5mIXHNBBIQ1Sq');
    expect(
      routineOf(featSheet({ feats })).options.map(
        ({ ruleIdentity }) => ruleIdentity,
      ),
    ).toEqual(['power-attack', 'pf1/FUW5mIXHNBBIQ1Sq']);
    // The same −3/+6 as one Power Attack (above), not −6/+12. The first
    // switched on applies; the other changes nothing in this routine.
    const on = featSheet({ feats, options: [0, 1] });
    expect(attacks(on)).toEqual([12, 7, 2]);
    expect(damage(on)).toEqual(['1d8+10', '1d8+10', '1d8+10']);
    expect(
      routineOf(on).options.map(({ ruleIdentity, applicable }) => [
        ruleIdentity,
        applicable,
      ]),
    ).toEqual([
      ['power-attack', true],
      ['pf1/FUW5mIXHNBBIQ1Sq', false],
    ]);
  });

  // CRB p. 119: Combat Expertise's −1 on melee attacks, and −1 more at BAB +4
  // and every 4 after, is each definition's option Modifier: at BAB +11, −3.
  // +15/+10/+5 becomes +12/+7/+2 with either feat or both, never −6.
  test.each([
    { order: 'built-in first', options: [0, 1] },
    { order: 'imported first', options: [1, 0] },
  ])(
    'two Combat Expertises switched on apply one option Modifier ($order)',
    ({ options }) => {
      const penalty: CatalogModifier = {
        target: 'attack.melee',
        bonusType: 'untyped',
        value: { formula: '-(1 + floor(@bab / 4))' },
        condition: { option: true },
      };
      const feats = both('combat-expertise', 'pf1/NFxHebU1XhEs5WJh').map(
        (feat) => ({ ...feat, modifiers: [penalty] }),
      );
      expect(attacks(featSheet({ feats }))).toEqual([15, 10, 5]);
      expect(attacks(featSheet({ feats, options: [0] }))).toEqual([12, 7, 2]);
      expect(attacks(featSheet({ feats, options: [1] }))).toEqual([12, 7, 2]);
      const on = featSheet({ feats, options });
      expect(attacks(on)).toEqual([12, 7, 2]);
      // The first in the routine's recorded order applies.
      expect(
        routineOf(on).options.map(({ catalogEntryId, applicable }) => [
          catalogEntryId,
          applicable,
        ]),
      ).toEqual([
        [`feat-${options[0]}`, true],
        [`feat-${options[1]}`, false],
      ]);
    },
  );

  test('two Weapon Finesse Selections apply Dexterity once', () => {
    const sheet = featSheet({
      feats: both('weapon-finesse', 'pf1/vWiTqHC4Y3Xn1Pme'),
      weapon: shortSword,
      strength: 12,
      dexterity: 20,
    });
    expect(attacks(sheet)).toEqual([16, 11, 6]);
  });

  test('two Improved Criticals for one weapon double its range once', () => {
    // CRB p. 127; #237 A15: threat-range expanders do not stack.
    const sheet = featSheet({
      feats: both('improved-critical', 'pf1/TbOPtIL8Fv8obXtP', 'longsword'),
    });
    expect(routineOf(sheet).full[0]?.criticalThreat.total).toBe(17);
  });
});

/**
 * The resolver on a sheet holding these definitions, each on its own active
 * row (`row:<id>`), with `options` switched on in one routine in this order.
 */
function resolveOptions(
  definitions: readonly CharacterSheetCatalogEntry[],
  options: readonly string[],
) {
  const routine: Extract<SheetEntry, { kind: 'attackRoutine' }> = {
    _id: 'routine',
    kind: 'attackRoutine',
    active: true,
    state: {
      kind: 'attackRoutine',
      name: 'Routine',
      weaponEntryId: 'unarmed',
      hands: 'one',
      mode: 'melee',
      options: [...options],
    },
  };
  const rows = definitions.map(
    ({ _id, detail }): SheetEntry =>
      detail?.kind === 'classFeature'
        ? {
            _id: `row:${_id}`,
            kind: 'classFeature',
            active: true,
            catalogEntryId: _id,
            state: { kind: 'classFeature' },
          }
        : {
            _id: `row:${_id}`,
            kind: 'feat',
            active: true,
            catalogEntryId: _id,
            state: { kind: 'feat' },
          },
  );
  return resolveRoutineOptionChoices({
    routine,
    input: {
      characterKind: 'pc',
      entries: [routine, ...rows],
      catalogEntries: [...definitions],
    },
    hasUnarmedStrike: true,
  });
}
/** Each switched-on option's entry and whether it applies, in order. */
const applicable = (choices: ReturnType<typeof resolveOptions>) =>
  choices.views.map(({ catalogEntryId, applicable }) => [
    catalogEntryId,
    applicable,
  ]);
const recordedOrders = [
  { order: 'built-in first', options: ['built-in', 'imported'] },
  { order: 'imported first', options: ['imported', 'built-in'] },
] as const;

describe('a class feature option that is one rule', () => {
  // CRB p. 57: a Monk has one Flurry of Blows. The built-in `monk-flurry`
  // and the imported feature pf1/JKJoHy5NveXGaZqv are one rule by the match:
  // switched on together, the first in the routine's recorded order applies,
  // its effect and its option Modifiers; the other is not applicable.
  const flurries = (
    [
      ['built-in', 'monk-flurry'],
      ['imported', 'pf1/JKJoHy5NveXGaZqv'],
    ] as const
  ).map(
    ([_id, ruleIdentity]): CharacterSheetCatalogEntry => ({
      _id,
      ruleIdentity,
      name: 'Flurry of Blows',
      modifiers: [],
      detail: { kind: 'classFeature' },
    }),
  );

  test.each(recordedOrders)(
    'both Flurries of Blows switched on apply once ($order)',
    ({ options: [first, second] }) => {
      const choices = resolveOptions(flurries, [first, second]);
      expect(applicable(choices)).toEqual([
        [first, true],
        [second, false],
      ]);
      // One Modifier source, and the effect is the same option's.
      expect(choices.routineOptions).toEqual([first]);
      expect(choices.effects.flurry).toEqual({
        sheetEntryId: `row:${first}`,
        name: 'Flurry of Blows',
        identity: 'monk-flurry',
      });
    },
  );
});

describe('Power Attack held twice, its real definitions', () => {
  // The built-in seed and the imported feat with its reviewed curation's
  // Modifiers (#330): each carries one option Modifier, its CMB penalty
  // (CRB p. 131). The applied Catalog Entry is the first recorded one's.
  const seeded = representativeSelectionCatalog.find(
    ({ ruleIdentity }) => ruleIdentity === 'power-attack',
  );
  const curated = reviewedCuration.records.find(
    (record) =>
      record.externalKey === 'pf1/FUW5mIXHNBBIQ1Sq' &&
      record.kind === 'description',
  );
  if (!seeded || !curated || !('outputs' in curated))
    throw new Error('No Power Attack');
  const definitions: CharacterSheetCatalogEntry[] = [
    {
      _id: 'built-in',
      ruleIdentity: seeded.ruleIdentity,
      name: seeded.name,
      modifiers: seeded.modifiers,
      detail: seeded.detail,
    },
    {
      _id: 'imported',
      ruleIdentity: 'pf1/FUW5mIXHNBBIQ1Sq',
      name: 'Power Attack',
      modifiers: curated.outputs.flatMap((output) => {
        if (output.kind !== 'modifier') return [];
        const { kind: _, ...modifier } = output;
        return [modifier];
      }),
      detail: { kind: 'feat', featTypes: ['combat'], repeatable: 'unreviewed' },
    },
  ];

  test('each definition carries one CMB option Modifier', () => {
    expect(definitions.map(({ modifiers }) => modifiers)).toEqual([
      [
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: { formula: '-(1 + floor(@bab / 4))' },
          condition: { option: true },
        },
      ],
      [
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: { formula: '-1 - floor(@bab / 4)' },
          condition: { option: true },
        },
      ],
    ]);
  });

  test.each(recordedOrders)(
    'both switched on, the first applies ($order)',
    ({ options: [first, second] }) => {
      const choices = resolveOptions(definitions, [first, second]);
      expect(applicable(choices)).toEqual([
        [first, true],
        [second, false],
      ]);
      expect(choices.routineOptions).toEqual([first]);
      expect(choices.effects.powerAttack).toEqual({
        sheetEntryId: `row:${first}`,
        name: 'Power Attack',
      });
    },
  );
});

describe('a feat prerequisite through the matching function', () => {
  const powerAttack = (identity: string): CharacterSheetCatalogEntry => ({
    _id: 'power',
    ruleIdentity: identity,
    modifiers: [],
    detail: { kind: 'feat' },
  });
  // CRB p. 119: Cleave requires Power Attack.
  const cleave = (requires: string): CharacterSheetCatalogEntry => ({
    _id: 'cleave',
    ruleIdentity: 'cleave',
    modifiers: [],
    detail: { kind: 'feat' },
    prerequisites: [{ feat: requires }],
  });
  const met = (held: string, requires: string) =>
    calculateCharacterSheet(
      prerequisiteSheet(
        [selectedFeat('power', 0), selectedFeat('cleave', 1)],
        [powerAttack(held), cleave(requires)],
      ),
    ).prerequisites.find((check) => check.entryId === 'cleave')?.met;

  test.each([
    {
      clause: 'the slug',
      by: 'the imported feat',
      held: 'pf1/FUW5mIXHNBBIQ1Sq',
      requires: 'power-attack',
    },
    {
      clause: 'the imported key',
      by: 'the built-in',
      held: 'power-attack',
      requires: 'pf1/FUW5mIXHNBBIQ1Sq',
    },
  ])('a clause naming $clause is met by $by', ({ held, requires }) => {
    expect(met(held, requires)).toBe(true);
  });

  test('a clause naming another feat stays unmet', () => {
    expect(met('pf1/FUW5mIXHNBBIQ1Sq', 'deadly-aim')).toBe(false);
    expect(met('power-attack', 'pf1/K4FEFu94JKOP2l51')).toBe(false);
  });

  // A clause is any string: an inherited property name matches no feat and
  // the calculation does not throw, whichever side names it.
  test.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])(
    'a clause or a feat named %s',
    (name) => {
      expect(met('power-attack', name)).toBe(false);
      expect(met('pf1/FUW5mIXHNBBIQ1Sq', name)).toBe(false);
      expect(met(name, 'power-attack')).toBe(false);
    },
  );
});

describe('Arcane Strike joins the aliases (party-feat-rules)', () => {
  // CRB p. 118: the built-in's damage is its option Modifier. The imported
  // feat is the same Routine Option through its alias, whatever its own
  // Modifiers (its curation record gives the damage).
  const arcaneStrike: CatalogModifier = {
    target: 'damage',
    bonusType: 'untyped',
    value: { formula: '1 + floor(@casterLevel / 5)' },
    condition: { option: true },
  };
  test('the built-in and the imported feat are both offered', () => {
    const offered = (feat: Feat) =>
      routineOf(featSheet({ feats: [feat] })).options.map(
        ({ ruleIdentity }) => ruleIdentity,
      );
    expect(
      offered({ identity: 'arcane-strike', modifiers: [arcaneStrike] }),
    ).toEqual(['arcane-strike']);
    expect(offered({ identity: 'pf1/QvlxYVVsBDlykPKe' })).toEqual([
      'pf1/QvlxYVVsBDlykPKe',
    ]);
  });
});

type Repeatable = 'no' | 'unreviewed';

describe('a bonus feat slot and the duplicate warning', () => {
  const feat = (
    _id: string,
    ruleIdentity: string,
    repeatable: Repeatable = 'no',
  ): CharacterSheetCatalogEntry => ({
    _id,
    ruleIdentity,
    name: 'Power Attack',
    modifiers: [],
    detail: { kind: 'feat', featTypes: ['combat'], repeatable },
  });
  /** A Fighter 1 whose bonus feat slot names one feat, filled by `held`. */
  const slotted = (names: string, held: string) => {
    const input = prerequisiteSheet(
      [selectedFeat('held')],
      [feat('held', held)],
    );
    input.catalogEntries = input.catalogEntries.map((definition) =>
      definition._id === 'fighter'
        ? {
            ...definition,
            grantsSlots: [{ kind: 'feat', count: 1, feats: [names] }],
          }
        : definition,
    );
    input.entries = input.entries.map((entry) =>
      entry._id === 'held' && entry.kind === 'feat'
        ? {
            ...entry,
            selectionSource: {
              kind: 'slot',
              grantedBy: { kind: 'entry', entryId: 'level-1' },
            },
            state: {
              ...entry.state,
              slot: { grantedBy: { kind: 'entry', entryId: 'level-1' } },
            },
          }
        : entry,
    );
    return calculateCharacterSheet(input).warnings.some(
      ({ check }) => check === 'featSlotType',
    );
  };
  test.each([
    { names: 'power-attack', held: 'pf1/FUW5mIXHNBBIQ1Sq', warns: false },
    { names: 'pf1/FUW5mIXHNBBIQ1Sq', held: 'power-attack', warns: false },
    { names: 'power-attack', held: 'power-attack', warns: false },
    { names: 'deadly-aim', held: 'pf1/FUW5mIXHNBBIQ1Sq', warns: true },
  ])(
    'a slot naming $names, filled by $held: warns $warns',
    ({ names, held, warns }) => {
      expect(slotted(names, held)).toBe(warns);
    },
  );

  // The duplicate warning is not this slice's: the import marks a feat's
  // repeatability `unreviewed` (scripts/catalog/details.ts), and the check
  // skips such a feat, so it compares exact identities as before.
  test('no duplicate warning for the built-in and the imported Power Attack until feat-repeatability reviews imported repeatability', () => {
    const duplicates = (held: readonly (readonly [string, Repeatable])[]) =>
      calculateCharacterSheet(
        prerequisiteSheet(
          held.map((_, index) => selectedFeat(`feat-${index}`, index)),
          held.map(([identity, repeatable], index) =>
            feat(`feat-${index}`, identity, repeatable),
          ),
        ),
      )
        .warnings.filter(({ check }) => check === 'featDuplicate')
        .map(({ subject }) => subject);
    // The built-in Power Attack is `no` (representativeSelectionCatalog).
    expect(
      duplicates([
        ['power-attack', 'no'],
        ['pf1/FUW5mIXHNBBIQ1Sq', 'unreviewed'],
      ]),
    ).toEqual([]);
    // The control: the built-in held twice is warned, as on the base.
    expect(
      duplicates([
        ['power-attack', 'no'],
        ['power-attack', 'no'],
      ]),
    ).toEqual(['feat-1']);
  });
});
