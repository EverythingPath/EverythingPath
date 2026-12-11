/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { releaseFixture } from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { importReleasedEntries } from '../tests/catalog/released-entries';
import {
  featDefinition,
  type FeatDefinition,
} from '../tests/catalog/released-feat-sheet';
import { selectCharacterAuthority } from '../tests/character-authority';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import { api } from './_generated/api';
import { globalDefinition } from './lib/catalogCandidateDefinition';
import type { Id } from './_generated/dataModel';

// feat-data-gaps (PRD #251, LA2 and LA5): on the committed party scope
// narrowed to characters 2, 4, 6, 10 and 12, released and activated, in an
// ORDINARY campaign, sheets are built through the public functions a
// signed-in player's client calls, and the attack lines the curation
// records change are read before and after: Weapon Focus's +1 on the chosen
// weapon and Deadly Aim's ranged damage. Characters by number only.
//
// Every sheet adds martial weapon proficiency by hand (`setManualProficiency`),
// so no line carries the -4 for a martial weapon the Character's classes do
// not give (CRB p. 141): the imported classes give their own proficiencies
// since class-proficiencies, so it matters only where a class lacks the
// weapon's (the Cleric and the Monk): the lines are the feats' arithmetic.
// Each takes the scores of the party cases (convex/partySheets.integration.test.ts:
// Str 10, Dex 10, Con 14, Int 16, Wis 12, Cha 18); a race the builds file
// leaves open is a Human whose +2 is left unchosen, as there. Every number
// is worked from the Core Rulebook (CRB) on the page cited; none is read
// from the sheet. Character 2 is a Ranger 7, but the gate leaves the Ranger
// out of the release as a dependent omission
// (tests/catalog/archetype-structures-686.test.ts), so its cases stand it in
// with a Bloodrager 7: the same full base attack bonus, +7, as the research's
// probe did.
//
// The Greater feats and Weapon Specialization are on no party build, so the
// narrowed party release holds none of them. Their case installs each as
// the released feat integration files do (tests/catalog/released-feat-integration.ts
// `insert`): the importer's body of the pinned record with the committed
// curation (`importReleasedEntries`, `featDefinition`), as a definition of
// that one Character, then selects it through `selectEntry`. The shared
// party release gains no row.

const modules = import.meta.glob('./**/*.ts');
const slow = 600_000;

const key = {
  human: 'pf1/e6IaBxKgMxy1yKlr',
  orc: 'pf1/JOuAdPAOTat7d5v6',
  barbarian: 'pf1/g3pq7xWWdUVYw6ai',
  cleric: 'pf1/SjFqQceVeVBzBwgn',
  monk: 'pf1/W8dxwZ1CZiwLKsqr',
  bloodrager: 'pf1/E27lMw9YNOAjS009',
  paladin: 'pf1/ohptcds1d5oG6Bjh',
  compositeLongbow: 'pf1/msTiRxZVnecbPCA8',
  arrow: 'pf1/23HXFjpPnuLFOylm',
  battleAxe: 'pf1/JIljkqPWhmvAPYbI',
  ranseur: 'pf1/naiJiv2t267Xyi09',
  scimitar: 'pf1/SjYkpvZqfgvh0EAd',
  lucerneHammer: 'pf1/oXoCHa3VES4B98oz',
  glaive: 'pf1/wKIv4yCj8L3ADceU',
  weaponFocus: 'pf1/n250dFlbykAIAg5Z',
  deadlyAim: 'pf1/K4FEFu94JKOP2l51',
} as const;

/** The feats no party build holds, installed per Character (above). */
const unreleased = {
  greaterWeaponFocus: 'pf1/IER2MzJrjSvxMlNS',
  weaponSpecialization: 'pf1/YLCvMNeAF9V31m1h',
  greaterWeaponSpecialization: 'pf1/asmQDyDYTtuXg8b4',
} as const;

const scores = {
  strength: 10,
  dexterity: 10,
  constitution: 14,
  intelligence: 16,
  wisdom: 12,
  charisma: 18,
};

let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>>;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
let campaignId: Id<'campaign'>;
const released = new Map<string, Id<'catalogEntry'>>();
const definitions = new Map<string, FeatDefinition>();

beforeAll(async () => {
  builder = await createPartyReleaseBuilder(['2', '4', '6', '10', '12']);
  const first = await builder.build({ number: 1 });
  fixture = await releaseFixture(modules);
  await selectCharacterAuthority(fixture.t, 'sheet');
  await installPartyRelease(fixture.t, {
    artifactPath: first.artifactPath,
    number: 1,
    activate: true,
  });
  campaignId = await fixture.t.run((ctx) =>
    ctx.db.insert('campaign', {
      name: 'Ordinary',
      description: '',
      organizationId: 'org',
      ownerId: 'test|owner',
    }),
  );
  const found = await fixture.t.run(async (ctx) => {
    const pairs: [string, Id<'catalogEntry'>][] = [];
    for (const ruleIdentity of Object.values(key)) {
      const definition = await globalDefinition(ctx, ruleIdentity);
      if (definition) pairs.push([ruleIdentity, definition._id]);
    }
    return pairs;
  });
  for (const [ruleIdentity, id] of found) released.set(ruleIdentity, id);
  const { entries } = await importReleasedEntries(Object.values(unreleased));
  for (const ruleIdentity of Object.values(unreleased))
    definitions.set(
      ruleIdentity,
      featDefinition(entries, ruleIdentity, 'resolver'),
    );
}, slow);
afterAll(async () => {
  await builder?.dispose();
});

function idOf(ruleIdentity: string) {
  const id = released.get(ruleIdentity);
  if (!id)
    throw new Error(`The release has no stored identity for ${ruleIdentity}.`);
  return id;
}

type Routine = {
  weapon: string;
  hands: 'one' | 'two';
  mode: 'melee' | 'ranged';
  ammunition?: string;
};

/**
 * A sheet of `levels` (class key and level, in order) with the race, the
 * scores, martial proficiency by hand, the weapons and one routine for each
 * weapon named in `routines`, by name.
 */
async function sheetOf({
  label,
  race,
  levels,
  routines,
}: {
  label: string;
  race: string;
  levels: readonly (readonly [classKey: string, level: number])[];
  routines: Record<string, Routine>;
}) {
  const characterId = await fixture.owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name: `Feat data gaps ${label}`,
    kind: 'pc',
    operationId: `create-${label}`,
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
    catalogEntryId: idOf(race),
    operationId: `race-${label}`,
  });
  await fixture.owner.mutation(api.characterSheet.editBaseScores, {
    ...write,
    scores,
    operationId: `scores-${label}`,
  });
  await fixture.owner.mutation(api.characterSheet.setManualProficiency, {
    ...write,
    proficiency: { category: 'martial' },
    disposition: 'added',
    operationId: `martial-${label}`,
  });
  let position = 0;
  for (const [classKey, count] of levels)
    for (let level = 1; level <= count; level++, position++) {
      if (position === 0) {
        const first = (await read()).entries.find(
          (row) => row.kind === 'classLevel',
        );
        if (!first) throw new Error('No first class level');
        await fixture.owner.mutation(api.characterSheet.editClassLevel, {
          ...write,
          entryId: first._id,
          classEntryId: idOf(classKey),
          operationId: `level-${label}-${position}`,
        });
      } else
        await fixture.owner.mutation(api.characterSheet.addClassLevel, {
          ...write,
          classEntryId: idOf(classKey),
          operationId: `level-${label}-${position}`,
        });
    }
  const items = new Map<string, Id<'characterSheetEntry'>>();
  const itemOf = async (ruleIdentity: string) => {
    const known = items.get(ruleIdentity);
    if (known) return known;
    const entryId = await fixture.owner.mutation(
      api.characterSheet.selectEntry,
      {
        ...write,
        catalogEntryId: idOf(ruleIdentity),
        operationId: `item-${label}-${ruleIdentity}`,
      },
    );
    items.set(ruleIdentity, entryId);
    return entryId;
  };
  const routineIds: Record<string, Id<'characterSheetEntry'>> = {};
  for (const [name, routine] of Object.entries(routines)) {
    const weaponEntryId = await itemOf(routine.weapon);
    const ammunitionEntryId = routine.ammunition
      ? await itemOf(routine.ammunition)
      : undefined;
    routineIds[name] = await fixture.owner.mutation(
      api.characterSheet.createAttackRoutine,
      {
        ...write,
        name,
        weaponEntryId,
        hands: routine.hands,
        mode: routine.mode,
        ...(ammunitionEntryId && { ammunitionEntryId }),
        operationId: `routine-${label}-${name}`,
      },
    );
  }
  /** Each routine's options as the sheet calculates them, by name. */
  const options = async () => {
    const { calculated } = await read();
    return Object.fromEntries(
      Object.entries(routineIds).map(([name, entryId]) => [
        name,
        calculated.attackRoutines
          .find((row) => row.entryId === entryId)
          ?.options.map(
            (option) =>
              `${option.name} ${option.switchedOn ? 'on' : 'off'} ${option.available ? 'available' : 'unavailable'} ${option.applicable ? 'applicable' : 'inapplicable'}`,
          ),
      ]),
    );
  };
  /** Every routine's lines, each as "<single|full> <attack> <dice>+<damage>". */
  const lines = async () => {
    const { calculated } = await read();
    return Object.fromEntries(
      Object.entries(routineIds).map(([name, entryId]) => {
        const routine = calculated.attackRoutines.find(
          (row) => row.entryId === entryId,
        );
        if (!routine) throw new Error(`No routine ${name}`);
        const show =
          (kind: string) => (line: (typeof routine.single)[number]) =>
            `${kind} ${line.attackBonus.total} ${line.damageDice}${line.damageBonus.total < 0 ? '' : '+'}${line.damageBonus.total}`;
        return [
          name,
          [
            ...routine.single.map(show('single')),
            ...routine.full.map(show('full')),
          ],
        ];
      }),
    );
  };
  const take = async (ruleIdentity: string, choice?: string) => {
    const definition = definitions.get(ruleIdentity);
    // A feat no party build holds: this Character's own definition (above).
    const catalogEntryId = definition
      ? await fixture.t.run((ctx) =>
          ctx.db.insert('catalogEntry', {
            scope: 'character',
            characterId,
            ...definition,
            stacksWithItself: false,
          }),
        )
      : idOf(ruleIdentity);
    return fixture.owner.mutation(api.characterSheet.selectEntry, {
      ...write,
      catalogEntryId,
      ...(choice !== undefined && { choice }),
      operationId: `feat-${label}-${ruleIdentity}-${choice ?? ''}`,
    });
  };
  const switchOn = (routine: string, options: readonly string[]) => {
    const entryId = routineIds[routine];
    if (!entryId) throw new Error(`No routine ${routine}`);
    return fixture.owner.mutation(api.characterSheet.editAttackRoutine, {
      ...write,
      entryId,
      options: options.map(idOf),
      operationId: `options-${label}-${routine}-${options.length}`,
    });
  };
  return { lines, options, take, switchOn, read };
}

describe('Weapon Focus on a released sheet', () => {
  test(
    "10 (Bloodrager 4) with Weapon Focus (Lucerne Hammer): the lucerne hammer's attack lines +1, the battle axe's unchanged (CRB p. 136)",
    async () => {
      const sheet = await sheetOf({
        label: 'weapon-focus',
        race: key.human,
        levels: [[key.bloodrager, 4]],
        routines: {
          hammer: { weapon: key.lucerneHammer, hands: 'two', mode: 'melee' },
          axe: { weapon: key.battleAxe, hands: 'one', mode: 'melee' },
        },
      });
      // BAB +4 (the bloodrager's full progression, Advanced Class Guide),
      // Str 10 (+0); lucerne hammer 1d12, two-handed (Str x1.5 of 0)
      // (Advanced Player's Guide Table 4-1, p. 177); battle axe 1d8,
      // one-handed (CRB Table 6-4). No iterative below BAB +6.
      expect(await sheet.lines()).toEqual({
        hammer: ['single 4 1d12+0', 'full 4 1d12+0'],
        axe: ['single 4 1d8+0', 'full 4 1d8+0'],
      });
      await sheet.take(key.weaponFocus, 'Lucerne Hammer');
      expect(await sheet.lines()).toEqual({
        hammer: ['single 5 1d12+0', 'full 5 1d12+0'],
        axe: ['single 4 1d8+0', 'full 4 1d8+0'],
      });
    },
    slow,
  );
});

describe('the Greater feats on a released sheet', () => {
  test(
    "Weapon Focus, Greater Weapon Focus, Weapon Specialization and Greater Weapon Specialization (Lucerne Hammer) on 10's Bloodrager 4: the lucerne hammer's lines +2 attack and +4 damage, the battle axe's unchanged (CRB pp. 126, 136-137)",
    async () => {
      const sheet = await sheetOf({
        label: 'greater-feats',
        race: key.human,
        levels: [[key.bloodrager, 4]],
        routines: {
          hammer: { weapon: key.lucerneHammer, hands: 'two', mode: 'melee' },
          axe: { weapon: key.battleAxe, hands: 'one', mode: 'melee' },
        },
      });
      // As the Weapon Focus case: BAB +4, Str +0; lucerne hammer 1d12
      // (Advanced Player's Guide Table 4-1, p. 177), battle axe 1d8 (CRB
      // Table 6-4).
      const axe = ['single 4 1d8+0', 'full 4 1d8+0'];
      expect(await sheet.lines()).toEqual({
        hammer: ['single 4 1d12+0', 'full 4 1d12+0'],
        axe,
      });
      for (const ruleIdentity of [
        key.weaponFocus,
        unreleased.greaterWeaponFocus,
        unreleased.weaponSpecialization,
        unreleased.greaterWeaponSpecialization,
      ])
        await sheet.take(ruleIdentity, 'Lucerne Hammer');
      // Weapon Focus +1 attack (CRB p. 136) and Greater Weapon Focus +1 more
      // (p. 126): +2; Weapon Specialization +2 damage (p. 137) and Greater
      // Weapon Specialization +2 more (p. 126): +4. Each pair's bonuses
      // stack, as the Greater feats' text says.
      expect(await sheet.lines()).toEqual({
        hammer: ['single 6 1d12+4', 'full 6 1d12+4'],
        axe,
      });
      // The Fighter-level prerequisites (Fighter 4, 8 and 12; no Fighter is in
      // the narrowed party release) are unmet on this Bloodrager, but each
      // feat's prerequisites import as one unchecked text, so the sheet
      // checks none and shows no prerequisite warning. Its one warning on
      // these feats is the slot budget: four general feats against a
      // 4th-level character's two (CRB p. 30, a feat at 1st and 3rd level).
      // Neither touches a line.
      expect(
        [...definitions.values()].map(({ prerequisites }) =>
          prerequisites?.map((prerequisite) =>
            'kind' in prerequisite ? prerequisite.kind : 'anyOf',
          ),
        ),
      ).toEqual([['unchecked'], ['unchecked'], ['unchecked']]);
      expect(
        (await sheet.read()).calculated.warnings
          .filter(({ subject }) => subject === 'feat:general')
          .map(({ message }) => message),
      ).toEqual(['General feats exceed the 2-feat allowance.']);
    },
    slow,
  );
});

describe('Deadly Aim on a released sheet', () => {
  test(
    "2's Deadly Aim at base attack bonus +7 (a Bloodrager 7): the composite longbow's damage +4 with the option on and +0 off, the battle axe unchanged (CRB p. 121)",
    async () => {
      const sheet = await sheetOf({
        label: 'deadly-aim',
        race: key.human,
        levels: [[key.bloodrager, 7]],
        routines: {
          bow: {
            weapon: key.compositeLongbow,
            hands: 'two',
            mode: 'ranged',
            ammunition: key.arrow,
          },
          axe: { weapon: key.battleAxe, hands: 'one', mode: 'melee' },
        },
      });
      // BAB +7 (full, as 2's Ranger 7): +7/+2 (an iterative at +6, CRB p.
      // 178). Composite longbow 1d8, Dex 10 (+0), Str 10 adds nothing; battle
      // axe 1d8, Str +0 (CRB Table 6-4).
      const off = {
        bow: ['single 7 1d8+0', 'full 7 1d8+0', 'full 2 1d8+0'],
        axe: ['single 7 1d8+0', 'full 7 1d8+0', 'full 2 1d8+0'],
      };
      expect(await sheet.lines()).toEqual(off);
      await sheet.take(key.deadlyAim);
      expect(await sheet.lines()).toEqual(off);
      // One option offered in each routine, though the imported feat is a
      // Routine Option twice over: by its alias (feat-rule-aliases,
      // src/lib/character-sheet-rule-keys.ts) and by its record's
      // `condition.option`.
      expect(await sheet.options()).toEqual({
        bow: ['Deadly Aim off available applicable'],
        axe: ['Deadly Aim off available applicable'],
      });
      // At BAB +7: -2 on ranged attack rolls and +4 on ranged damage rolls
      // (-1/+2, and -1/+2 more at BAB +4).
      await sheet.switchOn('bow', [key.deadlyAim]);
      expect(await sheet.lines()).toEqual({
        bow: ['single 5 1d8+4', 'full 5 1d8+4', 'full 0 1d8+4'],
        axe: ['single 7 1d8+0', 'full 7 1d8+0', 'full 2 1d8+0'],
      });
      // The option on the battle axe's routine as well: Deadly Aim is ranged
      // only, so its melee line is the line with the option off. The option
      // is switched on, supplied by the feat Selection and applicable (a
      // data-only option has no hand-written rule that refuses a melee
      // routine; its Modifiers name ranged targets); a dropped Selection
      // would read unavailable.
      await sheet.switchOn('axe', [key.deadlyAim]);
      expect(await sheet.lines()).toEqual({
        bow: ['single 5 1d8+4', 'full 5 1d8+4', 'full 0 1d8+4'],
        axe: ['single 7 1d8+0', 'full 7 1d8+0', 'full 2 1d8+0'],
      });
      expect(await sheet.options()).toEqual({
        bow: ['Deadly Aim on available applicable'],
        axe: ['Deadly Aim on available applicable'],
      });
      await sheet.switchOn('bow', []);
      expect(await sheet.lines()).toEqual({
        bow: ['single 7 1d8+0', 'full 7 1d8+0', 'full 2 1d8+0'],
        axe: ['single 7 1d8+0', 'full 7 1d8+0', 'full 2 1d8+0'],
      });
      await sheet.switchOn('axe', []);
      expect(await sheet.lines()).toEqual(off);
    },
    slow,
  );
});

// The party's Weapon Focus builds whose stored choice, saved as the weapon's
// name on the sheet, matches its base type (the `$choice` match,
// src/lib/character-sheet-attack-types.ts `weaponChoiceMatches`): each build's
// class and level now (scripts/catalog/party/party-builds.json) and its
// weapon, the line before and after Weapon Focus.
describe('the party builds Weapon Focus now reaches', () => {
  test.each([
    {
      build: '4 (Orc Barbarian 8, Weapon Focus (Ranseur))',
      label: 'party-4',
      race: key.orc,
      levels: [[key.barbarian, 8]] as const,
      weapon: key.ranseur,
      choice: 'Ranseur',
      // BAB +8 (the barbarian's full progression): +8/+3; the Orc's +4
      // racial Str (Bestiary p. 222) makes Str 14 (+2); ranseur 2d4,
      // two-handed: Str x1.5 = +3 (CRB Table 6-4).
      before: ['single 10 2d4+3', 'full 10 2d4+3', 'full 5 2d4+3'],
      after: ['single 11 2d4+3', 'full 11 2d4+3', 'full 6 2d4+3'],
    },
    {
      build: '6 (Human Cleric 5 / Monk 1, Weapon Focus (Scimitar))',
      label: 'party-6',
      race: key.human,
      levels: [
        [key.cleric, 5],
        [key.monk, 1],
      ] as const,
      weapon: key.scimitar,
      choice: 'Scimitar',
      // BAB +3 (cleric 5, three-quarters) + 0 (monk 1, three-quarters);
      // scimitar 1d6, one-handed, Str +0 (CRB Table 6-4).
      before: ['single 3 1d6+0', 'full 3 1d6+0'],
      after: ['single 4 1d6+0', 'full 4 1d6+0'],
    },
    {
      build: '10 (Human Bloodrager 4, Weapon Focus (Lucerne Hammer))',
      label: 'party-10',
      race: key.human,
      levels: [[key.bloodrager, 4]] as const,
      weapon: key.lucerneHammer,
      choice: 'Lucerne Hammer',
      // BAB +4 (full); lucerne hammer 1d12, two-handed, Str +0 (Advanced
      // Player's Guide Table 4-1, p. 177).
      before: ['single 4 1d12+0', 'full 4 1d12+0'],
      after: ['single 5 1d12+0', 'full 5 1d12+0'],
    },
    {
      build: '12 (Human Paladin 4, Weapon Focus (Glaive))',
      label: 'party-12',
      race: key.human,
      levels: [[key.paladin, 4]] as const,
      weapon: key.glaive,
      choice: 'Glaive',
      // BAB +4 (the paladin's full progression); glaive 1d10, two-handed, Str
      // +0 (CRB Table 6-4).
      before: ['single 4 1d10+0', 'full 4 1d10+0'],
      after: ['single 5 1d10+0', 'full 5 1d10+0'],
    },
  ])(
    '$build: the weapon line +1',
    async ({ label, race, levels, weapon, choice, before, after }) => {
      const sheet = await sheetOf({
        label,
        race,
        levels,
        routines: {
          weapon: {
            weapon,
            hands: weapon === key.scimitar ? 'one' : 'two',
            mode: 'melee',
          },
        },
      });
      expect(await sheet.lines()).toEqual({ weapon: before });
      await sheet.take(key.weaponFocus, choice);
      expect(await sheet.lines()).toEqual({ weapon: after });
    },
    slow,
  );

  test(
    "party-feat-rules: 2's Weapon Focus (composite longbow) at base attack bonus +7 (a Bloodrager 7): the composite longbow's base type is Longbow, and the reviewed table matches the choice to it, so every bow line gains +1 (CRB p. 136)",
    async () => {
      const sheet = await sheetOf({
        label: 'party-2',
        race: key.human,
        levels: [[key.bloodrager, 7]],
        routines: {
          bow: {
            weapon: key.compositeLongbow,
            hands: 'two',
            mode: 'ranged',
            ammunition: key.arrow,
          },
        },
      });
      expect(await sheet.lines()).toEqual({
        bow: ['single 7 1d8+0', 'full 7 1d8+0', 'full 2 1d8+0'],
      });
      await sheet.take(key.weaponFocus, 'composite longbow');
      expect(await sheet.lines()).toEqual({
        bow: ['single 8 1d8+0', 'full 8 1d8+0', 'full 3 1d8+0'],
      });
    },
    slow,
  );
});
