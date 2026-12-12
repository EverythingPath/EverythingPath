// @vitest-environment node
// feat-data-gaps (PRD #251, LA2 and LA5): the party's feats whose numbers the
// pinned records do not carry get them as reviewed curation records
// (scripts/catalog/reviewed-curation.json), data the importer reads. Each
// case imports the feats from the pinned store with the committed curation
// and asserts what the importer emits for them and what the public resolver
// computes from it on an attack routine. Every expected number is the Core
// Rulebook's (PZO1110), its page beside it; none is read from the sheet.
import { describe, expect, it } from 'vitest';
import { importedCatalogEntrySchema } from '../../src/lib/catalog/imported-entry-schema';
import {
  abilityKeys,
  abilityTargets,
  calculateCharacterSheet,
  type CharacterSheetCatalogEntry,
  type CharacterSheetInput,
  type SheetEntry,
} from '../../src/lib/character-sheet';
import type { WeaponDetail } from '../../src/lib/character-sheet-attacks';
import { importReleasedEntries } from './released-entries';

const feat = {
  weaponFocus: 'pf1/n250dFlbykAIAg5Z',
  greaterWeaponFocus: 'pf1/IER2MzJrjSvxMlNS',
  weaponSpecialization: 'pf1/YLCvMNeAF9V31m1h',
  greaterWeaponSpecialization: 'pf1/asmQDyDYTtuXg8b4',
  deadlyAim: 'pf1/K4FEFu94JKOP2l51',
  shieldFocus: 'pf1/7mD4ZksvKFaorAfj',
  endurance: 'pf1/ehqx8txNRGMaNOPt',
} as const;

// The generic Bite and Claw natural attacks (monster-abilities) a sheet
// adds for a bite or claws (docs/character-sheet/attacks.md, "Natural
// attacks"); their base types are "Bite" and "Claw".
const natural = {
  bite: 'pf1/szjeStouwI3F3WdP',
  claw: 'pf1/MZnbCVzqpvPsMvfT',
} as const;

const { entries } = await importReleasedEntries([
  ...Object.values(feat),
  ...Object.values(natural),
]);

function emitted(key: string) {
  const entry = entries.get(key);
  if (!entry) throw new Error(`The import emits no ${key}.`);
  return importedCatalogEntrySchema.parse(entry);
}
/** What the import emits for a feat: its Modifiers and its Notes. */
const outputsOf = (key: string) => {
  const { modifiers, situationalNotes } = emitted(key);
  return { modifiers, situationalNotes: situationalNotes ?? [] };
};

describe('the curation records give the printed numbers', () => {
  it('Weapon Focus: +1 on attack rolls with the chosen weapon (CRB p. 136)', () => {
    expect(outputsOf(feat.weaponFocus)).toEqual({
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 1,
          condition: { weapon: '$choice' },
        },
      ],
      situationalNotes: [
        {
          text: 'You can gain this feat multiple times. Its effects do not stack. Each time you take the feat, it applies to a new type of weapon.',
        },
      ],
    });
  });

  it('Greater Weapon Focus: +1 more on attack rolls with the chosen weapon (CRB p. 126)', () => {
    expect(outputsOf(feat.greaterWeaponFocus)).toEqual({
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 1,
          condition: { weapon: '$choice' },
        },
      ],
      situationalNotes: [
        {
          text: 'This bonus stacks with other bonuses on attack rolls, including those from Weapon Focus. You can gain Greater Weapon Focus multiple times. Its effects do not stack. Each time you take the feat, it applies to a new type of weapon.',
        },
      ],
    });
  });

  it('Greater Weapon Specialization: +2 more on damage rolls with the chosen weapon (CRB p. 126)', () => {
    expect(outputsOf(feat.greaterWeaponSpecialization)).toEqual({
      modifiers: [
        {
          target: 'damage',
          bonusType: 'untyped',
          value: 2,
          condition: { weapon: '$choice' },
        },
      ],
      situationalNotes: [
        {
          text: 'This bonus to damage stacks with other damage roll bonuses, including any you gain from Weapon Specialization. You can gain Greater Weapon Specialization multiple times. Its effects do not stack. Each time you take the feat, it applies to a new type of weapon.',
        },
      ],
    });
  });

  it("Deadly Aim: the ranged damage is the option's Modifier, with no Situation (CRB p. 121)", () => {
    expect(outputsOf(feat.deadlyAim)).toEqual({
      modifiers: [
        {
          target: 'attack.ranged',
          bonusType: 'untyped',
          value: { formula: '-(1 + floor(@bab / 4))' },
          condition: { option: true },
        },
        {
          target: 'damage.ranged',
          bonusType: 'untyped',
          value: { formula: '2 * (1 + floor(@bab / 4))' },
          condition: { option: true },
        },
      ],
      situationalNotes: [
        {
          text: 'Choose before attacking: −1 ranged attack for +2 ranged damage, each increasing by the same amounts per 4 BAB from +4, until your next turn. Bonus damage excludes touch attacks and effects that do not deal hit point damage.',
        },
      ],
    });
  });

  it('Endurance: +4 on the listed Swim checks and Fortitude saves, each in its own Situation, and a Note for the rest (CRB p. 122)', () => {
    expect(outputsOf(feat.endurance)).toEqual({
      modifiers: [
        {
          target: 'skill.swm',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'Swim checks made to resist nonlethal damage from exhaustion',
            },
          },
        },
        {
          target: 'save.fort',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'Fortitude saves made to avoid nonlethal damage from hot or cold environments, or to resist damage from suffocation',
            },
          },
        },
      ],
      situationalNotes: [
        {
          text: '+4 on Constitution checks made to continue running, to avoid nonlethal damage from a forced march, to hold your breath, and to avoid nonlethal damage from starvation or thirst. You may sleep in light or medium armor without becoming fatigued.',
        },
      ],
    });
  });

  it('Shield Focus keeps its Note and no Modifier: no condition states "while a shield is in use" (feat-rules-party)', () => {
    expect(outputsOf(feat.shieldFocus)).toEqual({
      modifiers: [],
      situationalNotes: [
        { text: 'Increase the AC bonus of any shield you are using by 1.' },
      ],
    });
  });
});

// A Character with no class: a base attack bonus row, Str 14 (+2) and Dex 16
// (+3), proficient with martial weapons, a longsword and a longbow, each in
// its own routine. The weapons' statistics are the Core Rulebook's (Table
// 6-4): longsword 1d8 19-20/x2, longbow 1d8 x3, 100 ft. With `naturals`,
// the imported Bite and Claw too, each in its own routine.
const weapon = (detail: WeaponDetail) => detail;
const baseItems: CharacterSheetCatalogEntry[] = [
  {
    _id: 'longsword',
    name: 'Longsword',
    ruleIdentity: 'longsword',
    modifiers: [],
    detail: {
      kind: 'item',
      weapon: weapon({
        baseType: 'Longsword',
        proficiency: 'martial',
        handedness: 'oneHanded',
        attackType: 'melee',
        dice: '1d8',
        damageTypes: ['slashing'],
        threat: 19,
        mult: 2,
        strengthDamage: 'melee',
      }),
    },
  },
  {
    _id: 'longbow',
    name: 'Longbow',
    ruleIdentity: 'longbow',
    modifiers: [],
    detail: {
      kind: 'item',
      weapon: weapon({
        baseType: 'Longbow',
        proficiency: 'martial',
        handedness: 'twoHanded',
        attackType: 'ranged',
        dice: '1d8',
        damageTypes: ['piercing'],
        threat: 20,
        mult: 3,
        rangeIncrement: 100,
        strengthDamage: 'bow',
      }),
    },
  },
];

/** An imported feat as the resolver takes it: its emitted Modifiers and Notes. */
function featDefinition(key: string): CharacterSheetCatalogEntry {
  const { name, modifiers, situationalNotes } = emitted(key);
  return {
    _id: key,
    name,
    ruleIdentity: key,
    modifiers: modifiers as CharacterSheetCatalogEntry['modifiers'],
    ...(situationalNotes && {
      situationalNotes:
        situationalNotes as CharacterSheetCatalogEntry['situationalNotes'],
    }),
    detail: { kind: 'feat' },
  };
}

type Taken = { key: string; choice?: string };

/** An imported natural attack as the resolver takes it: its emitted detail. */
function naturalDefinition(key: string): CharacterSheetCatalogEntry {
  const { name, detail } = emitted(key);
  return {
    _id: key,
    name,
    ruleIdentity: key,
    modifiers: [],
    detail: detail as CharacterSheetCatalogEntry['detail'],
  };
}

function sheet({
  bab,
  feats = [],
  bowOptions = [],
  naturals = false,
}: {
  bab: number;
  feats?: readonly Taken[];
  bowOptions?: readonly string[];
  naturals?: boolean;
}): CharacterSheetInput {
  /** A routine `<weapon>-routine` for the weapon's sheet row. */
  const routine = (
    weaponEntryId: string,
    { ranged = false, options = [] as readonly string[] } = {},
  ): SheetEntry => ({
    _id: `${weaponEntryId}-routine`,
    kind: 'attackRoutine',
    active: true,
    state: {
      kind: 'attackRoutine',
      name: weaponEntryId,
      weaponEntryId,
      hands: ranged ? 'two' : 'one',
      mode: ranged ? 'ranged' : 'melee',
      ...(options.length > 0 && { options: [...options] }),
    },
  });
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
          proficiencies: {
            added: [{ category: 'simple' }, { category: 'martial' }],
            removed: [],
          },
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
        _id: 'sword',
        kind: 'item',
        active: true,
        catalogEntryId: 'longsword',
        state: { kind: 'item' },
      },
      {
        _id: 'bow',
        kind: 'item',
        active: true,
        catalogEntryId: 'longbow',
        state: { kind: 'item' },
      },
      routine('sword'),
      routine('bow', { ranged: true, options: bowOptions }),
      ...(naturals
        ? Object.entries(natural).flatMap(([name, catalogEntryId]) => [
            {
              _id: name,
              kind: 'item' as const,
              active: true,
              catalogEntryId,
              state: { kind: 'item' as const },
            },
            routine(name),
          ])
        : []),
      ...feats.map(
        ({ key, choice }, index): SheetEntry => ({
          _id: `feat-${index}`,
          kind: 'feat',
          active: true,
          catalogEntryId: key,
          state: { kind: 'feat', ...(choice !== undefined && { choice }) },
        }),
      ),
    ],
    catalogEntries: [
      {
        _id: 'base',
        ruleIdentity: 'fixture-base',
        modifiers: abilityKeys.map((ability) => ({
          target: abilityTargets[ability],
          bonusType: 'base' as const,
          value:
            ability === 'strength' ? 14 : ability === 'dexterity' ? 16 : 10,
        })),
      },
      {
        _id: 'bab',
        ruleIdentity: 'fixture-bab',
        modifiers: [{ target: 'bab', bonusType: 'untyped', value: bab }],
      },
      ...baseItems,
      ...Object.values(feat).map(featDefinition),
      ...Object.values(natural).map(naturalDefinition),
    ],
  };
}

/** Each routine's single attack as "<attack> <dice>+<damage>". */
function lines(
  input: CharacterSheetInput,
  routines: readonly string[] = ['sword', 'bow'],
) {
  const result = calculateCharacterSheet(input, {});
  const line = (entryId: string) => {
    const first = result.attackRoutines.find((row) => row.entryId === entryId)
      ?.single[0];
    if (!first) throw new Error(`No attack line for ${entryId}`);
    const damage = first.damageBonus.total;
    return `${first.attackBonus.total} ${first.damageDice}${damage < 0 ? '' : '+'}${damage}`;
  };
  return Object.fromEntries(
    routines.map((name) => [name, line(`${name}-routine`)]),
  );
}

describe('the resolver applies them to the routine lines', () => {
  // BAB 7, Str +2, Dex +3: longsword +9 1d8+2 (melee: BAB + Str, damage +
  // Str); longbow +10 1d8+0 (ranged: BAB + Dex; a longbow adds no Str bonus,
  // only a Str penalty).
  const without = { sword: '9 1d8+2', bow: '10 1d8+0' };

  it('a sheet with none of them: the lines the book gives', () => {
    expect(lines(sheet({ bab: 7 }))).toEqual(without);
  });

  it('Weapon Focus (Longbow) adds +1 to the longbow line only (CRB p. 136)', () => {
    expect(
      lines(
        sheet({
          bab: 7,
          feats: [{ key: feat.weaponFocus, choice: 'Longbow' }],
        }),
      ),
    ).toEqual({ sword: '9 1d8+2', bow: '11 1d8+0' });
  });

  it('Weapon Focus with no choice changes nothing; "composite longbow" matches the longbow through party-feat-rules’ reviewed table (Foundry gives the composite longbow the base type Longbow)', () => {
    expect(
      lines(sheet({ bab: 7, feats: [{ key: feat.weaponFocus }] })),
    ).toEqual(without);
    expect(
      lines(
        sheet({
          bab: 7,
          feats: [{ key: feat.weaponFocus, choice: 'composite longbow' }],
        }),
      ),
    ).toEqual({ sword: '9 1d8+2', bow: '11 1d8+0' });
  });

  it('Greater Weapon Focus stacks with Weapon Focus: +2 on the chosen weapon (CRB p. 126)', () => {
    expect(
      lines(
        sheet({
          bab: 7,
          feats: [
            { key: feat.weaponFocus, choice: 'Longsword' },
            { key: feat.greaterWeaponFocus, choice: 'Longsword' },
          ],
        }),
      ),
    ).toEqual({ sword: '11 1d8+2', bow: '10 1d8+0' });
  });

  it('Greater Weapon Specialization stacks with Weapon Specialization: +4 damage on the chosen weapon (CRB pp. 126, 137)', () => {
    expect(
      lines(
        sheet({
          bab: 7,
          feats: [
            { key: feat.weaponSpecialization, choice: 'Longsword' },
            { key: feat.greaterWeaponSpecialization, choice: 'Longsword' },
          ],
        }),
      ),
    ).toEqual({ sword: '9 1d8+6', bow: '10 1d8+0' });
  });

  // CRB p. 121: −1 ranged attack and +2 ranged damage; at base attack bonus
  // +4 and every +4 after, −1 and +2 more. Longbow +BAB+3, 1d8+0 without it.
  it.each([
    { bab: 1, on: '3 1d8+2', off: '4 1d8+0' },
    { bab: 4, on: '5 1d8+4', off: '7 1d8+0' },
    { bab: 7, on: '8 1d8+4', off: '10 1d8+0' },
    { bab: 8, on: '8 1d8+6', off: '11 1d8+0' },
    { bab: 12, on: '11 1d8+8', off: '15 1d8+0' },
  ])(
    'Deadly Aim at base attack bonus $bab: the longbow line $on with the option on, $off with it off; the longsword line unchanged',
    ({ bab, on, off }) => {
      const sword = `${bab + 2} 1d8+2`;
      expect(
        lines(
          sheet({
            bab,
            feats: [{ key: feat.deadlyAim }],
            bowOptions: [feat.deadlyAim],
          }),
        ),
      ).toEqual({ sword, bow: on });
      expect(lines(sheet({ bab, feats: [{ key: feat.deadlyAim }] }))).toEqual({
        sword,
        bow: off,
      });
    },
  );

  // Builds 4c (bite) and 7 (claws and bite) take Weapon Focus for a natural
  // attack, as the party's paper sheets write it. Bite and claw are the
  // natural attacks' base types (Bestiary p. 301), each its own routine:
  // BAB 7, Str +2; with two natural attacks neither is the sole one, so each
  // primary attack adds Str x1 (Bestiary p. 301), +2. Bite 1d6, claw 1d4.
  // The imported records are Foundry's legacy weapon shape (`baseTypes`,
  // which the stored sheet refuses): no base type reaches the sheet, so the
  // match party-feat-rules adds has nothing to compare (natural attacks
  // reach a stored sheet with feral-combat-training).
  const naturalLines = { bite: '9 1d6+2', claw: '9 1d4+2' };
  it.each([
    { build: '4c', choice: 'bite' },
    { build: '7', choice: 'claws' },
    { build: '7', choice: 'bite' },
  ])(
    'limit: $build’s Weapon Focus ($choice) changes no line, because the imported Bite and Claw carry Foundry’s `baseTypes` list and no base type the sheet reads (the choice itself now matches: party-feat-rules)',
    ({ choice }) => {
      const routines = ['bite', 'claw'];
      expect(lines(sheet({ bab: 7, naturals: true }), routines)).toEqual(
        naturalLines,
      );
      expect(
        lines(
          sheet({
            bab: 7,
            naturals: true,
            feats: [{ key: feat.weaponFocus, choice }],
          }),
          routines,
        ),
      ).toEqual(naturalLines);
    },
  );
});
