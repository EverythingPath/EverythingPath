/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { releaseFixture } from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { selectCharacterAuthority } from '../tests/character-authority';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';

// feat-rule-aliases (PRD #251, LA2 and LA5): the hand-written feat rules
// reach imported feats. On the party release narrowed to characters 1, 2, 5,
// 6, 9, 10 and 11, a player in an ORDINARY campaign (no fixture seeds) builds
// a Human Bloodrager 7 through the public functions and takes each
// imported feat; the same character in the fixture campaign takes the
// built-in feat of the same rule and reads the same lines. Every expected
// line is derived from the rules in its comment (CRB pages), never read
// from the calculation. Characters by number only.
//
// The sheet: base attack bonus +7 (Bloodrager, full BAB), Strength 16 (+3),
// Dexterity 18 (+4) and Intelligence 13 (Combat Expertise's prerequisite,
// CRB p. 119), a Human whose +2 is left unchosen. The imported
// Bloodrager's simple and martial weapon proficiencies do not reach the
// sheet (a −4 "Not proficient" on its martial weapons, seen in the
// research probe), so the player records martial proficiency by hand, as
// the builder lets one; that is not this slice's rule.
//
// Weapons (CRB pp. 142–149): a battleaxe (one-handed, 1d8), a throwing
// axe (light, 1d6), a longbow (1d8, no Strength to damage) with arrows,
// and an unarmed strike (1d3, nonlethal without Improved Unarmed Strike).

const modules = import.meta.glob('./**/*.ts');
const slow = 600_000;

const keys = {
  human: 'pf1/e6IaBxKgMxy1yKlr',
  bloodrager: 'pf1/E27lMw9YNOAjS009',
  battleaxe: 'pf1/JIljkqPWhmvAPYbI',
  throwingAxe: 'pf1/gAs85NM90mIR4O4Z',
  longbow: 'pf1/msTiRxZVnecbPCA8',
  arrows: 'pf1/23HXFjpPnuLFOylm',
  lucerneHammer: 'pf1/oXoCHa3VES4B98oz',
  agileBreastplate: 'pf1/q2HbIx7a7YpGJ3Kn',
};
/** The familiar classes: the imported key and the built-in class. */
const familiarClasses = {
  witch: ['pf1/RC4D4WFT5kRKkdqp', 'witch'],
  wizard: ['pf1/0c4lYDywj6bQ0i8r', 'wizard'],
  sorcerer: ['pf1/AoWSbnuTSGIxmv61', 'sorcerer'],
} as const;
/** Each feat: its imported key and the built-in feat's rule identity. */
const feats = {
  twoWeaponFighting: ['pf1/Ee7JHADKEK37tTHs', 'two-weapon-fighting'],
  doubleSlice: ['pf1/VK8TgwfjeomMwGjd', 'double-slice'],
  weaponFinesse: ['pf1/vWiTqHC4Y3Xn1Pme', 'weapon-finesse'],
  improvedUnarmedStrike: ['pf1/2aTFNMs3pW6nUBlr', 'improved-unarmed-strike'],
  pointBlankShot: ['pf1/8rsFtye3PwM6CKli', 'point-blank-shot'],
  rapidShot: ['pf1/NABgOSBRECIREaha', 'rapid-shot'],
  powerAttack: ['pf1/FUW5mIXHNBBIQ1Sq', 'power-attack'],
  combatExpertise: ['pf1/NFxHebU1XhEs5WJh', 'combat-expertise'],
  lunge: ['pf1/xq2TFr7bsYBBHOi5', 'lunge'],
  combatReflexes: ['pf1/h9nHYLxXvIXBTmup', 'combat-reflexes'],
  weaponFocus: ['pf1/n250dFlbykAIAg5Z', 'weapon-focus'],
} as const;
type Feat = keyof typeof feats;

let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>>;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
let ordinary: Id<'campaign'>;
let released: Map<string, Id<'catalogEntry'>>;

beforeAll(async () => {
  builder = await createPartyReleaseBuilder([
    '1',
    '2',
    '5',
    '6',
    '9',
    '10',
    '11',
  ]);
  const first = await builder.build({ number: 1 });
  fixture = await releaseFixture(modules);
  await selectCharacterAuthority(fixture.t, 'sheet');
  await installPartyRelease(fixture.t, {
    artifactPath: first.artifactPath,
    number: 1,
    activate: true,
  });
  ordinary = await fixture.t.run((ctx) =>
    ctx.db.insert('campaign', {
      name: 'Ordinary',
      description: '',
      organizationId: 'org',
      ownerId: 'test|owner',
    }),
  );
  const found = await fixture.t.run(async (ctx) => {
    const found: Record<string, Id<'catalogEntry'>> = {};
    for (const key of [
      ...Object.values(keys),
      ...Object.values(feats).map(([key]) => key),
      ...Object.values(familiarClasses).map(([key]) => key),
    ]) {
      const rows = await ctx.db
        .query('catalogEntry')
        .withIndex('by_scope_and_ruleIdentity', (q) =>
          q.eq('scope', 'global').eq('ruleIdentity', key),
        )
        .take(2);
      const [row] = rows;
      if (rows.length === 1 && row) found[key] = row._id;
    }
    return found;
  });
  released = new Map(Object.entries(found));
}, 1_800_000);
afterAll(async () => {
  await builder?.dispose();
});

function releasedId(key: string) {
  const id = released.get(key);
  if (!id) throw new Error(`The release lacks ${key}`);
  return id;
}

type Where = 'imported' | 'built-in';
type Sheet = NonNullable<
  Awaited<
    ReturnType<typeof fixture.owner.query<typeof api.characterSheet.read>>
  >
>;
type Line = Sheet['calculated']['attackRoutines'][number]['full'][number];

const signed = (value: number) => (value >= 0 ? `+${value}` : `${value}`);
/** One attack line: hand, attack bonus, damage and what is not lethal or extra. */
function lineText(line: Line) {
  return [
    line.hand,
    signed(line.attackBonus.total),
    `${line.damageDice}${signed(line.damageBonus.total)}`,
    ...(line.damageKind && line.damageKind !== 'lethal'
      ? [line.damageKind]
      : []),
    ...(line.extraAttack ? [line.extraAttack.kind] : []),
  ].join(' ');
}

/**
 * A character the player builds: race, scores, class levels, items, a
 * martial proficiency recorded by hand, and attack routines. `where`
 * decides its campaign: imported feats in the ordinary campaign, built-in
 * feats in the fixture campaign.
 */
async function buildCharacter({
  where,
  label,
  level,
  scores,
  items,
  martial,
  routines,
}: {
  where: Where;
  label: string;
  level: number;
  scores: Record<
    | 'strength'
    | 'dexterity'
    | 'constitution'
    | 'intelligence'
    | 'wisdom'
    | 'charisma',
    number
  >;
  items: (keyof typeof keys)[];
  martial: boolean;
  routines: Record<
    string,
    (item: (key: keyof typeof keys) => string) => Record<string, unknown>
  >;
}) {
  const campaignId = where === 'imported' ? ordinary : fixture.campaignId;
  const characterId = await fixture.owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name: `${label} (${where})`,
    kind: 'pc',
    operationId: `create-${label}-${where}`,
  });
  const write = { organizationId: 'org', campaignId, characterId };
  const read = async () => {
    const sheet = withSheetCatalog(
      await fixture.owner.query(api.characterSheet.read, { characterId }),
    );
    if (!sheet) throw new Error('No sheet');
    return sheet;
  };
  await fixture.owner.mutation(api.characterSheet.selectRace, {
    ...write,
    catalogEntryId: releasedId(keys.human),
    operationId: 'race',
  });
  await fixture.owner.mutation(api.characterSheet.editBaseScores, {
    ...write,
    scores,
    operationId: 'scores',
  });
  const levelOne = (await read()).entries.find(
    (row) => row.kind === 'classLevel',
  );
  if (!levelOne) throw new Error('No first class level');
  await fixture.owner.mutation(api.characterSheet.editClassLevel, {
    ...write,
    entryId: levelOne._id,
    classEntryId: releasedId(keys.bloodrager),
    operationId: 'level-1',
  });
  for (let next = 2; next <= level; next++)
    await fixture.owner.mutation(api.characterSheet.addClassLevel, {
      ...write,
      classEntryId: releasedId(keys.bloodrager),
      operationId: `level-${next}`,
    });
  if (martial)
    await fixture.owner.mutation(api.characterSheet.setManualProficiency, {
      ...write,
      proficiency: { category: 'martial' },
      disposition: 'added',
      operationId: 'martial',
    });
  const itemRows = new Map<keyof typeof keys, string>();
  for (const item of items)
    itemRows.set(
      item,
      await fixture.owner.mutation(api.characterSheet.selectEntry, {
        ...write,
        catalogEntryId: releasedId(keys[item]),
        operationId: `item-${item}`,
      }),
    );
  const item = (key: keyof typeof keys) => {
    const row = itemRows.get(key);
    if (!row) throw new Error(`No ${key}`);
    return row;
  };
  const routineIds = new Map<string, string>();
  for (const [name, args] of Object.entries(routines))
    routineIds.set(
      name,
      await fixture.owner.mutation(api.characterSheet.createAttackRoutine, {
        ...write,
        name,
        ...args(item),
        operationId: `routine-${name}`,
        // Safe cast: each case gives one routine's public arguments.
      } as Parameters<
        typeof fixture.owner.mutation<
          typeof api.characterSheet.createAttackRoutine
        >
      >[1]),
    );
  /** The feat's definition: the released one, or the built-in seed. */
  const featDefinition = async (feat: Feat) => {
    const [key, builtIn] = feats[feat];
    if (where === 'imported') return releasedId(key);
    const found = (await read()).catalogEntries.find(
      (row) => row.ruleIdentity === builtIn,
    );
    if (!found) throw new Error(`No built-in ${builtIn}`);
    return found._id;
  };
  let switches = 0;
  const routineId = (name: string) => {
    const id = routineIds.get(name);
    if (!id) throw new Error(`No routine ${name}`);
    return id;
  };
  return {
    read,
    async take(feat: Feat, choice?: string) {
      const catalogEntryId = await featDefinition(feat);
      await fixture.owner.mutation(api.characterSheet.selectEntry, {
        ...write,
        catalogEntryId,
        ...(choice ? { choice } : {}),
        operationId: `feat-${feat}`,
      });
      return catalogEntryId;
    },
    /** Takes the imported feat, in either campaign. */
    async takeImported(feat: Feat) {
      const catalogEntryId = releasedId(feats[feat][0]);
      await fixture.owner.mutation(api.characterSheet.selectEntry, {
        ...write,
        catalogEntryId,
        operationId: `feat-${feat}-imported`,
      });
      return catalogEntryId;
    },
    /** Switches these definitions on, in this order, in one routine. */
    async switchOnIds(name: string, ids: Id<'catalogEntry'>[]) {
      await fixture.owner.mutation(api.characterSheet.editAttackRoutine, {
        ...write,
        entryId: routineId(name) as Id<'characterSheetEntry'>,
        options: ids,
        operationId: `switch-${name}-${ids.join('-')}-${(switches += 1)}`,
      });
    },
    /**
     * The first line's Modifiers from these definitions, [entry, value]: an
     * option Modifier names its definition; a hand-written one, its row's.
     */
    async optionSources(name: string, ids: readonly Id<'catalogEntry'>[]) {
      const { sheet, routine } = await this.routine(name);
      const rows = new Map<string, string>(
        sheet.entries.flatMap((row) =>
          'catalogEntryId' in row && row.catalogEntryId
            ? [[row._id, row.catalogEntryId]]
            : [],
        ),
      );
      const from = (
        applied: readonly {
          catalogEntryId?: string;
          sheetEntryId: string;
          value: number;
        }[] = [],
      ) =>
        applied.flatMap(({ catalogEntryId, sheetEntryId, value }) => {
          const entry = catalogEntryId ?? rows.get(sheetEntryId);
          return ids.some((id) => id === entry) ? [[entry, value]] : [];
        });
      const [first] = routine.full;
      return {
        attack: from(first?.attackBonus.applied),
        damage: from(first?.damageBonus.applied),
      };
    },
    /** Switches these feats on, and only these, in one routine. */
    async switchOn(name: string, on: Feat[]) {
      await fixture.owner.mutation(api.characterSheet.editAttackRoutine, {
        ...write,
        entryId: routineId(name) as Id<'characterSheetEntry'>,
        options: await Promise.all(on.map(featDefinition)),
        operationId: `switch-${name}-${on.join('-')}`,
      });
    },
    async routine(name: string) {
      const sheet = await read();
      const found = sheet.calculated.attackRoutines.find(
        (row) => row.entryId === routineId(name),
      );
      if (!found) throw new Error(`No routine ${name}`);
      return { sheet, routine: found };
    },
    async lines(name: string) {
      const { routine } = await this.routine(name);
      return routine.full.map(lineText);
    },
  };
}

/** The Human Bloodrager 7 of the cases. */
const bloodrager = (where: Where, label: string) =>
  buildCharacter({
    where,
    label,
    level: 7,
    scores: {
      strength: 16,
      dexterity: 18,
      constitution: 12,
      intelligence: 13,
      wisdom: 10,
      charisma: 10,
    },
    items: ['battleaxe', 'throwingAxe', 'longbow', 'arrows'],
    martial: true,
    routines: {
      twoWeapon: (item) => ({
        weaponEntryId: item('battleaxe'),
        hands: 'one',
        mode: 'melee',
        offHand: {
          kind: 'weapon',
          weaponEntryId: item('throwingAxe'),
          mode: 'melee',
        },
      }),
      axe: (item) => ({
        weaponEntryId: item('battleaxe'),
        hands: 'one',
        mode: 'melee',
      }),
      axeTwoHanded: (item) => ({
        weaponEntryId: item('battleaxe'),
        hands: 'two',
        mode: 'melee',
      }),
      light: (item) => ({
        weaponEntryId: item('throwingAxe'),
        hands: 'one',
        mode: 'melee',
      }),
      unarmed: () => ({
        weaponEntryId: 'unarmed',
        hands: 'one',
        mode: 'melee',
      }),
      bow: (item) => ({
        weaponEntryId: item('longbow'),
        hands: 'two',
        mode: 'ranged',
        ammunitionEntryId: item('arrows'),
      }),
    },
  });

describe.each(['imported', 'built-in'] as const)('%s feats', (where) => {
  test(
    'two-weapon feats, Weapon Finesse and Improved Unarmed Strike',
    async () => {
      const sheet = await bloodrager(where, 'melee');
      // No feats. Battleaxe: BAB 7 + Str 3 = +10/+5, 1d8+3. Two weapons
      // with a light off hand, untrained (CRB p. 202): −4 main, −8 off:
      // +6/+1 and off hand +2; the off hand adds half Strength, 1d6+1.
      expect(await sheet.lines('twoWeapon')).toEqual([
        'main +6 1d8+3',
        'main +1 1d8+3',
        'off +2 1d6+1',
      ]);
      // Two-Weapon Fighting (CRB p. 136): −2 and −2 with a light off hand.
      await sheet.take('twoWeaponFighting');
      expect(await sheet.lines('twoWeapon')).toEqual([
        'main +8 1d8+3',
        'main +3 1d8+3',
        'off +8 1d6+1',
      ]);
      // Double Slice (CRB p. 122): the full Strength bonus on the off hand.
      await sheet.take('doubleSlice');
      expect(await sheet.lines('twoWeapon')).toEqual([
        'main +8 1d8+3',
        'main +3 1d8+3',
        'off +8 1d6+3',
      ]);
      // Weapon Finesse (CRB p. 136): Dexterity (+4) for Strength (+3) on a
      // light weapon or unarmed strike: the throwing axe +11/+6, unarmed
      // +11/+6, the off-hand axe +9; the battleaxe keeps Strength.
      await sheet.take('weaponFinesse');
      expect(await sheet.lines('light')).toEqual([
        'main +11 1d6+3',
        'main +6 1d6+3',
      ]);
      expect(await sheet.lines('twoWeapon')).toEqual([
        'main +8 1d8+3',
        'main +3 1d8+3',
        'off +9 1d6+3',
      ]);
      expect(await sheet.lines('unarmed')).toEqual([
        'main +11 1d3+3 nonlethal',
        'main +6 1d3+3 nonlethal',
      ]);
      // Improved Unarmed Strike (CRB p. 128): lethal or nonlethal.
      await sheet.take('improvedUnarmedStrike');
      expect(await sheet.lines('unarmed')).toEqual([
        'main +11 1d3+3 lethalOrNonlethal',
        'main +6 1d3+3 lethalOrNonlethal',
      ]);
    },
    slow,
  );

  test(
    'Rapid Shot is a Routine Option',
    async () => {
      const sheet = await bloodrager(where, 'ranged');
      // Longbow: BAB 7 + Dex 4 = +11/+6, 1d8 (no Strength to damage).
      expect(await sheet.lines('bow')).toEqual([
        'main +11 1d8+0',
        'main +6 1d8+0',
      ]);
      // Rapid Shot's prerequisites (CRB p. 132): Dex 13 and Point-Blank
      // Shot, whose +1 is only within 30 feet (a Situation, CRB p. 131), so
      // it leaves these lines alone.
      await sheet.take('pointBlankShot');
      expect(await sheet.lines('bow')).toEqual([
        'main +11 1d8+0',
        'main +6 1d8+0',
      ]);
      await sheet.take('rapidShot');
      await sheet.switchOn('bow', ['rapidShot']);
      // Rapid Shot (CRB p. 132): one extra attack at the highest bonus and
      // −2 on every attack: +9, +9, +4.
      expect(await sheet.lines('bow')).toEqual([
        'main +9 1d8+0',
        'main +9 1d8+0 rapidShot',
        'main +4 1d8+0',
      ]);
    },
    slow,
  );

  test(
    'Power Attack, Combat Expertise and Lunge apply once each',
    async () => {
      const sheet = await bloodrager(where, 'options');
      for (const feat of ['powerAttack', 'combatExpertise', 'lunge'] as const)
        await sheet.take(feat);
      // Power Attack (CRB p. 131) at BAB 7: 1 + floor(7/4) = 2 steps, −2 on
      // melee attacks and +4 damage one-handed, +6 two-handed (Str 16
      // two-handed adds floor(4.5) = 4).
      await sheet.switchOn('axe', ['powerAttack']);
      await sheet.switchOn('axeTwoHanded', ['powerAttack']);
      expect(await sheet.lines('axe')).toEqual([
        'main +8 1d8+7',
        'main +3 1d8+7',
      ]);
      expect(await sheet.lines('axeTwoHanded')).toEqual([
        'main +8 1d8+10',
        'main +3 1d8+10',
      ]);
      // What each line is made of: BAB, Strength and one Power Attack.
      const { sheet: read, routine } = await sheet.routine('axe');
      const [first] = routine.full;
      expect(
        first?.attackBonus.applied.map(({ value }) => value).sort(),
      ).toEqual([-2, 3, 7].sort());
      expect(
        first?.damageBonus.applied.map(({ value }) => value).sort(),
      ).toEqual([3, 4].sort());
      // The sheet's CMB (CRB p. 199): BAB 7 + Str 3 = 10. Its option
      // Modifiers (Power Attack's and Combat Expertise's −2) apply only in
      // a routine that switches them on, never to the sheet's own total.
      const cmb = read.calculated.derivedStatistics.cmb;
      expect(cmb.total).toBe(10);
      expect(cmb.applied.map(({ value }) => value).sort()).toEqual(
        [3, 7].sort(),
      );
      // Each option Modifier on CMB is held once, as a conditional one.
      expect(
        cmb.conditional.map(({ entryName, value }) => `${entryName} ${value}`),
      ).toEqual(['Power Attack -2', 'Combat Expertise -2']);
      // Combat Expertise (CRB p. 119) at BAB 7: −2 on melee attacks, once.
      await sheet.switchOn('axe', ['combatExpertise']);
      expect(await sheet.lines('axe')).toEqual([
        'main +8 1d8+3',
        'main +3 1d8+3',
      ]);
      // Both: −4 on attacks and +4 damage.
      await sheet.switchOn('axe', ['powerAttack', 'combatExpertise']);
      expect(await sheet.lines('axe')).toEqual([
        'main +6 1d8+7',
        'main +1 1d8+7',
      ]);
      // Lunge (CRB p. 130): no change to the lines, +5 ft. reach as a note.
      await sheet.switchOn('axe', ['lunge']);
      expect(await sheet.lines('axe')).toEqual([
        'main +10 1d8+3',
        'main +5 1d8+3',
      ]);
      const { routine: lunged } = await sheet.routine('axe');
      expect(lunged.optionNotes).toEqual([
        'Lunge: +5 ft. reach for melee attacks until the end of your turn.',
      ]);
    },
    slow,
  );
});

// One sheet in the fixture campaign holds the built-in and the imported
// feat of one alias, each with its real Modifiers: the built-in's
// (representativeSelectionCatalog) and the reviewed curation's. Switched on
// together they are one rule: the first in the routine's recorded order
// applies, its hand-written effect and option Modifiers; the other changes
// nothing in that routine.
describe('a feat held as the built-in and as the imported feat', () => {
  test(
    'Combat Expertise and Power Attack apply once, either alone as before',
    async () => {
      const sheet = await bloodrager('built-in', 'twice');
      const expertise = {
        builtIn: await sheet.take('combatExpertise'),
        imported: await sheet.takeImported('combatExpertise'),
      };
      const power = {
        builtIn: await sheet.take('powerAttack'),
        imported: await sheet.takeImported('powerAttack'),
      };
      const switchedOn = async (name: string) =>
        (await sheet.routine(name)).routine.options
          .filter((option) => option.switchedOn)
          .map(({ catalogEntryId, applicable }) => [
            catalogEntryId,
            applicable,
          ]);
      // Combat Expertise (CRB p. 119) at BAB 7: −2 on melee attacks. The
      // battleaxe's +10/+5 1d8+3 becomes +8/+3 with either feat, and with
      // both, in either recorded order: not +6/+1. The first recorded
      // applies, and the −2 on the line is its option Modifier.
      for (const [first, second] of [
        [expertise.builtIn],
        [expertise.imported],
        [expertise.builtIn, expertise.imported],
        [expertise.imported, expertise.builtIn],
      ] as const) {
        const ids = second ? [first, second] : [first];
        await sheet.switchOnIds('axe', ids);
        expect(await sheet.lines('axe')).toEqual([
          'main +8 1d8+3',
          'main +3 1d8+3',
        ]);
        expect(await switchedOn('axe')).toEqual(
          second
            ? [
                [first, true],
                [second, false],
              ]
            : [[first, true]],
        );
        expect(await sheet.optionSources('axe', ids)).toEqual({
          attack: [[first, -2]],
          damage: [],
        });
      }
      // Power Attack (CRB p. 131) at BAB 7: −2 and +4 one-handed, +6
      // two-handed, with either feat or both, in either recorded order:
      // +8/+3 1d8+7 and 1d8+10. The −2 and +4 are the first recorded
      // definition's.
      for (const [first, second] of [
        [power.builtIn],
        [power.imported],
        [power.builtIn, power.imported],
        [power.imported, power.builtIn],
      ] as const) {
        const ids = second ? [first, second] : [first];
        await sheet.switchOnIds('axe', ids);
        await sheet.switchOnIds('axeTwoHanded', ids);
        expect(await sheet.lines('axe')).toEqual([
          'main +8 1d8+7',
          'main +3 1d8+7',
        ]);
        expect(await sheet.lines('axeTwoHanded')).toEqual([
          'main +8 1d8+10',
          'main +3 1d8+10',
        ]);
        expect(await switchedOn('axe')).toEqual(
          second
            ? [
                [first, true],
                [second, false],
              ]
            : [[first, true]],
        );
        expect(await sheet.optionSources('axe', ids)).toEqual({
          attack: [[first, -2]],
          damage: [[first, 4]],
        });
      }
      // What the line is made of with both on: BAB, Strength and one Power
      // Attack, on the attack and on the damage.
      const { sheet: read, routine } = await sheet.routine('axe');
      const [first] = routine.full;
      expect(
        first?.attackBonus.applied.map(({ value }) => value).sort(),
      ).toEqual([-2, 3, 7].sort());
      expect(
        first?.damageBonus.applied.map(({ value }) => value).sort(),
      ).toEqual([3, 4].sort());
      // CMB (CRB p. 199): BAB 7 + Str 3 = 10. The option Modifiers on CMB
      // are the sheet's Situations, one per feat definition, outside every
      // routine: none applies to the total, each −2 waits as its own.
      const cmb = read.calculated.derivedStatistics.cmb;
      expect(cmb.total).toBe(10);
      expect(cmb.applied.map(({ value }) => value).sort()).toEqual(
        [3, 7].sort(),
      );
      expect(
        cmb.conditional.map(({ entryName, value }) => `${entryName} ${value}`),
      ).toEqual([
        'Combat Expertise -2',
        'Combat Expertise -2',
        'Power Attack -2',
        'Power Attack -2',
      ]);
      // The read names each Situation's definition: both Power Attacks', as
      // the CMB Situations belong to the sheet, not to a routine's order.
      expect(
        cmb.conditional
          .filter(({ entryName }) => entryName === 'Power Attack')
          .map(({ catalogEntryId }) => catalogEntryId)
          .sort(),
      ).toEqual([power.builtIn, power.imported].sort());
    },
    slow,
  );
});

// Character 10 of the party (Human Bloodrager 4, its build in
// party-builds.json): Strength 10, Power Attack, Combat Reflexes, Weapon
// Focus (the Lucerne Hammer) and a Lucerne Hammer (two-handed, 1d12,
// CRB p. 150). Weapon Focus's +1 is the imported feat's curation record
// (feat-data-gaps), and the saved choice "lucerne hammer" matches the
// hammer's base type Lucerne Hammer once case-folded (party-feat-rules).
describe('character 10', () => {
  test(
    'its Lucerne Hammer lines with Power Attack off and on, attack and damage final',
    async () => {
      const sheet = await buildCharacter({
        where: 'imported',
        label: 'character 10',
        level: 4,
        scores: {
          strength: 10,
          dexterity: 10,
          constitution: 12,
          intelligence: 16,
          wisdom: 12,
          charisma: 18,
        },
        items: ['lucerneHammer', 'agileBreastplate'],
        martial: false,
        routines: {
          hammer: (item) => ({
            weaponEntryId: item('lucerneHammer'),
            hands: 'two',
            mode: 'melee',
          }),
        },
      });
      await sheet.take('powerAttack');
      await sheet.take('combatReflexes');
      await sheet.take('weaponFocus', 'lucerne hammer');
      // Off: 1d12 and Strength 10's +0. BAB 4 gives one attack: +4, Str
      // +0, Weapon Focus +1 (CRB p. 136); the Bloodrager's martial weapon
      // and medium armor proficiencies (Advanced Class Guide, the class's
      // Weapon and Armor Proficiency) leave no penalty.
      const off = (await sheet.routine('hammer')).routine;
      expect(off.full.map((line) => line.damageDice)).toEqual(['1d12']);
      expect(off.full.map((line) => line.damageBonus.total)).toEqual([0]);
      expect(off.full.map((line) => line.attackBonus.total)).toEqual([5]);
      // On: Power Attack at BAB 4 is 1 + floor(4/4) = 2 steps: −2 on the
      // attack and, two-handed, +6 damage (2 × 2 × 1.5).
      await sheet.switchOn('hammer', ['powerAttack']);
      const on = (await sheet.routine('hammer')).routine;
      expect(on.full.map((line) => line.damageBonus.total)).toEqual([6]);
      expect(on.full.map((line) => line.attackBonus.total)).toEqual([3]);
      expect(
        on.full.map(
          (line, index) =>
            line.attackBonus.total - (off.full[index]?.attackBonus.total ?? 0),
        ),
      ).toEqual([-2]);
    },
    slow,
  );
});

// The familiar classes (feat-rule-aliases fix round 1): a Witch, Wizard or
// Sorcerer 6 links a cat (Bestiary p. 131; Tiny, Dex 15) as its familiar
// through its first Class Level. The familiar table (CRB pp. 82–83; the
// witch's familiar, APG p. 67, uses it) at master class level 5–6: natural
// armour +3, Intelligence 8, and Alertness, improved evasion, share spells
// and empathic link (1st), deliver touch spells (3rd) and speak with master
// (5th). The cat's AC: 10 + Dex 2 + size 2 + natural armour 3 = 17. The
// imported class in the ordinary campaign reads as the built-in class does
// in the fixture campaign.
type FamiliarClass = keyof typeof familiarClasses;

async function readSheet(characterId: Id<'character'>) {
  const sheet = withSheetCatalog(
    await fixture.owner.query(api.characterSheet.read, { characterId }),
  );
  if (!sheet) throw new Error('No sheet');
  return sheet;
}

/** A master of the class at level 6: the released class, or the built-in. */
async function familiarMaster(where: Where, name: FamiliarClass) {
  const [key, builtIn] = familiarClasses[name];
  const campaignId = where === 'imported' ? ordinary : fixture.campaignId;
  const label = `${name}-${where}`;
  const characterId = await fixture.owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name: `Master ${label}`,
    kind: 'pc',
    operationId: `master-${label}`,
  });
  const master = { organizationId: 'org', campaignId, characterId };
  await fixture.owner.mutation(api.characterSheet.editBaseScores, {
    ...master,
    scores: {
      strength: 10,
      dexterity: 14,
      constitution: 12,
      intelligence: 16,
      wisdom: 10,
      charisma: 16,
    },
    operationId: `master-scores-${label}`,
  });
  const before = await readSheet(characterId);
  const classEntryId =
    where === 'imported'
      ? releasedId(key)
      : before.catalogEntries.find(
          (row) => row.ruleIdentity === builtIn && row.detail?.kind === 'class',
        )?._id;
  if (!classEntryId) throw new Error(`No ${name} class`);
  const levelOne = before.entries.find((row) => row.kind === 'classLevel');
  if (!levelOne) throw new Error('No first class level');
  await fixture.owner.mutation(api.characterSheet.editClassLevel, {
    ...master,
    entryId: levelOne._id,
    classEntryId,
    hpGained: 6,
    operationId: `master-level-1-${label}`,
  });
  for (let next = 2; next <= 6; next++)
    await fixture.owner.mutation(api.characterSheet.addClassLevel, {
      ...master,
      classEntryId,
      operationId: `master-level-${next}-${label}`,
    });
  return { campaignId, label, characterId, levelOneId: levelOne._id };
}

/** A cat (creature only) linked as the master's familiar by its first level. */
async function linkedCat(
  name: FamiliarClass,
  master: Awaited<ReturnType<typeof familiarMaster>>,
) {
  const { campaignId, label } = master;
  const catId = await fixture.owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name: `Cat ${label}`,
    kind: 'npc',
    operationId: `cat-${label}`,
  });
  const cat = { organizationId: 'org', campaignId, characterId: catId };
  await fixture.owner.mutation(api.characterSheet.editBaseScores, {
    ...cat,
    scores: {
      strength: 3,
      dexterity: 15,
      constitution: 8,
      intelligence: 2,
      wisdom: 12,
      charisma: 7,
    },
    operationId: `cat-scores-${label}`,
  });
  const catLevel = (await readSheet(catId)).entries.find(
    (row) => row.kind === 'classLevel',
  );
  if (catLevel)
    await fixture.owner.mutation(api.characterSheet.deleteClassLevel, {
      ...cat,
      entryId: catLevel._id,
      operationId: `cat-creature-only-${label}`,
    });
  const relationshipId = await fixture.owner.mutation(
    api.companionRelationships.link,
    {
      associatedCharacterId: master.characterId,
      companionCharacterId: catId,
      kind: 'familiar',
      sources: [
        {
          key: 'class',
          label: `${name} familiar`,
          enabled: true,
          sheetEntryId: master.levelOneId,
        },
      ],
      operationId: `link-${label}`,
    },
  );
  await fixture.owner.mutation(api.characterSheetFamiliars.selectBaseCreature, {
    characterId: catId,
    relationshipId,
    baseCreatureKey: 'cat',
    operationId: `cat-base-${label}`,
  });
  return { catId, relationshipId };
}

describe.each(['imported', 'built-in'] as const)(
  'a familiar of an %s class',
  (where) => {
    test.each(Object.keys(familiarClasses) as FamiliarClass[])(
      '%s 6 with a cat',
      async (name) => {
        const master = await familiarMaster(where, name);
        const { catId, relationshipId } = await linkedCat(name, master);
        const stored = await fixture.t.run((ctx) =>
          ctx.db.get('companionRelationship', relationshipId),
        );
        expect(stored?.sources.map(({ ruleKind }) => ruleKind)).toEqual([
          `${name}Familiar`,
        ]);
        const calculated = (await readSheet(catId)).calculated;
        const familiar = calculated.familiar;
        expect(familiar?.progression).toEqual({
          intelligence: 8,
          level: 6,
          naturalArmor: 3,
          specialAbilities: [
            'Alertness',
            'Improved evasion',
            'Share spells',
            'Empathic link',
            'Deliver touch spells',
            'Speak with master',
          ],
          spellResistance: null,
        });
        // The master's levels of its own class: 6, as familiar progression.
        expect(
          familiar?.linkedInputs
            .filter(
              ({ input }) =>
                input.kind === 'familiarProgressionLevels' ||
                input.kind === 'classLevels',
            )
            .map(({ input, value }) => [
              input.kind === 'classLevels'
                ? `classLevels ${input.classRuleIdentity}`
                : input.kind,
              value,
            ]),
        ).toEqual(
          expect.arrayContaining([
            [`classLevels ${familiarClasses[name][1]}`, 6],
            ['familiarProgressionLevels', 6],
          ]),
        );
        expect(calculated.derivedStatistics.ac.total).toBe(17);
        expect(
          calculated.derivedStatistics.ac.applied
            .map(({ entryName, value }) => `${entryName} ${value}`)
            .sort(),
        ).toEqual(['Base AC 10', 'Dexterity 2', 'Familiar 3', 'Size 2'].sort());
      },
      slow,
    );
  },
);
