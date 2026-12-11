/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import buildsJson from '../scripts/catalog/party/party-builds.json' with { type: 'json' };
import {
  parsePartyBuilds,
  type PartyCharacter,
} from '../scripts/catalog/party/party-builds';
import { releaseFixture } from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { selectCharacterAuthority } from '../tests/character-authority';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';

// monk-unarmed-damage (PRD #251, LA5): a monk's unarmed strike deals its
// printed damage. On the party release narrowed to characters 6 and 7, a
// player in an ORDINARY campaign (no fixture seeds) builds imported monks
// and a non-monk through the public functions; the same monks of the
// built-in classes are built in the fixture campaign. Then characters 6 and
// 7, as far as the release holds their builds. Every expected line is
// derived from the rules in its comment, never read from the calculation.
// Characters by number only.
//
// Table 3–10: Monk (CRB pp. 56–58) and Pathfinder Unchained's Table 1–2
// (PU p. 14) give a Medium monk's unarmed damage: 1d6 from 1st level, 1d8
// from 4th. A monk's unarmed strike takes full Strength and deals lethal or
// nonlethal damage (CRB p. 58; PU p. 14). Without monk levels the unarmed
// strike is 1d3 nonlethal (CRB p. 182). Every sheet here has Strength 14
// (+2): Str 14, Dex 10, Con 12, Int 10, Wis 14, Cha 10 (the test's own; no
// committed file gives 6's or 7's scores).

const modules = import.meta.glob('./**/*.ts');
const slow = 600_000;

const keys = {
  monk: 'pf1/W8dxwZ1CZiwLKsqr',
  cleric: 'pf1/SjFqQceVeVBzBwgn',
  // packs/class-abilities: the Unarmed Strike both monks link at 1st level
  // (CRB p. 58, PU p. 14) and the core Flurry of Blows (CRB p. 57).
  unarmedStrike: 'pf1/a4SPdPuOFdmfJdHN',
  flurry: 'pf1/JKJoHy5NveXGaZqv',
};
const scores = {
  strength: 14,
  dexterity: 10,
  constitution: 12,
  intelligence: 10,
  wisdom: 14,
  charisma: 10,
};

const builds = parsePartyBuilds(buildsJson);
function partyBuild(id: '6' | '7') {
  const found = builds.characters.find(
    (row): row is Extract<PartyCharacter, { kind: 'character' }> =>
      row.id === id && row.kind === 'character',
  );
  if (found?.levels.kind !== 'written')
    throw new Error(`Character ${id} has no written levels`);
  return { ...found, levels: found.levels };
}
/** The matched keys a party build names in every group but its spells. */
function partyKeys(build: ReturnType<typeof partyBuild>) {
  return [
    ...(build.race.kind === 'matched' ? [build.race.key] : []),
    ...Object.entries(build.keys)
      .filter(([group]) => group !== 'spells')
      .flatMap(([, entries]) =>
        (entries ?? []).flatMap((entry) =>
          entry.kind === 'matched' ? [entry.key] : [],
        ),
      ),
  ];
}

let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>>;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
let ordinary: Id<'campaign'>;
let released: Map<string, Id<'catalogEntry'>>;

beforeAll(async () => {
  builder = await createPartyReleaseBuilder(['6', '7']);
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
  const wanted = [
    ...Object.values(keys),
    ...partyKeys(partyBuild('6')),
    ...partyKeys(partyBuild('7')),
  ];
  const found = await fixture.t.run(async (ctx) => {
    const pairs: [string, Id<'catalogEntry'>][] = [];
    for (const key of new Set(wanted)) {
      const rows = await ctx.db
        .query('catalogEntry')
        .withIndex('by_scope_and_ruleIdentity', (q) =>
          q.eq('scope', 'global').eq('ruleIdentity', key),
        )
        .take(2);
      const [row] = rows;
      if (rows.length === 1 && row) pairs.push([key, row._id]);
    }
    return pairs;
  });
  released = new Map(found);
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
/** One line: attack bonus, damage, damage kind and any extra attack's kind. */
const lineText = (line: Line) =>
  [
    signed(line.attackBonus.total),
    `${line.damageDice}${signed(line.damageBonus.total)}`,
    line.damageKind ?? 'lethal',
    ...(line.extraAttack ? [line.extraAttack.kind] : []),
  ].join(' ');

/**
 * A character the player creates in a campaign, with the scores above, its
 * Class Levels in order and an unarmed strike routine, "Fists".
 */
async function createCharacter({
  where,
  label,
  levels,
  race,
}: {
  where: Where;
  label: string;
  /**
   * Class Catalog Entry IDs in level order, or a reading of them from the
   * new sheet's catalog (a built-in class belongs to its Character).
   */
  levels:
    | readonly Id<'catalogEntry'>[]
    | ((sheet: Sheet) => Id<'catalogEntry'>[]);
  race?: Id<'catalogEntry'>;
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
  if (race)
    await fixture.owner.mutation(api.characterSheet.selectRace, {
      ...write,
      catalogEntryId: race,
      operationId: 'race',
    });
  await fixture.owner.mutation(api.characterSheet.editBaseScores, {
    ...write,
    scores,
    operationId: 'scores',
  });
  const created = await read();
  const levelOne = created.entries.find((row) => row.kind === 'classLevel');
  if (!levelOne) throw new Error('No first class level');
  const classIds = typeof levels === 'function' ? levels(created) : levels;
  for (const [index, classEntryId] of classIds.entries())
    if (index === 0)
      await fixture.owner.mutation(api.characterSheet.editClassLevel, {
        ...write,
        entryId: levelOne._id,
        classEntryId,
        operationId: 'level-1',
      });
    else
      await fixture.owner.mutation(api.characterSheet.addClassLevel, {
        ...write,
        classEntryId,
        operationId: `level-${index + 1}`,
      });
  const fists = await fixture.owner.mutation(
    api.characterSheet.createAttackRoutine,
    {
      ...write,
      name: 'Fists',
      weaponEntryId: 'unarmed',
      hands: 'one',
      mode: 'melee',
      operationId: 'fists',
    },
  );
  const routine = async () => {
    const sheet = await read();
    const found = sheet.calculated.attackRoutines.find(
      (row) => row.entryId === fists,
    );
    if (!found) throw new Error('No Fists routine');
    return { sheet, routine: found };
  };
  return {
    write,
    read,
    routine,
    async lines() {
      return (await routine()).routine.full.map(lineText);
    },
    /** Switches these Routine Options on in Fists. */
    async switchOn(options: Id<'catalogEntry'>[]) {
      await fixture.owner.mutation(api.characterSheet.editAttackRoutine, {
        ...write,
        entryId: fists as Id<'characterSheetEntry'>,
        options,
        operationId: `switch-${options.join('-')}`,
      });
    },
  };
}
type Character = Awaited<ReturnType<typeof createCharacter>>;

/** The sheet's counting row of a definition, by its rule identity. */
function countingRow(sheet: Sheet, ruleIdentity: string) {
  const definitions = new Set(
    sheet.catalogEntries
      .filter((row) => row.ruleIdentity === ruleIdentity)
      .map((row) => String(row._id)),
  );
  return sheet.calculated.resolvedEntries.find(
    ({ entry, counting }) =>
      counting &&
      'catalogEntryId' in entry &&
      definitions.has(String(entry.catalogEntryId)),
  )?.entry._id;
}
/** The definition of a built-in class on a fixture campaign's sheet. */
function builtInClass(sheet: Sheet, ruleIdentity: string) {
  const found = sheet.catalogEntries.find(
    (row) => row.ruleIdentity === ruleIdentity,
  );
  if (!found) throw new Error(`No built-in ${ruleIdentity}`);
  return found._id;
}
/** The unarmed single line's dice source: the sheet's row of this rule. */
async function expectDiceFrom(character: Character, ruleIdentity: string) {
  const { sheet, routine } = await character.routine();
  const row = countingRow(sheet, ruleIdentity);
  expect(row, ruleIdentity).toBeDefined();
  expect(routine.single[0]?.damageDiceSource.sheetEntryId).toBe(row);
}

describe('imported monks in an ordinary campaign', () => {
  test(
    'a Monk 1 strikes for 1d6 with full Strength, lethal or nonlethal',
    async () => {
      const monk = await createCharacter({
        where: 'imported',
        label: 'monk-1',
        levels: [releasedId(keys.monk)],
      });
      // Monk 1: base attack bonus +0, Str +2.
      expect(await monk.lines()).toEqual(['+2 1d6+2 lethalOrNonlethal']);
      await expectDiceFrom(monk, keys.unarmedStrike);
    },
    slow,
  );

  test(
    'a Monk 4 strikes for 1d8, and its flurry of blows carries the same die',
    async () => {
      const monk = await createCharacter({
        where: 'imported',
        label: 'monk-4',
        levels: Array.from({ length: 4 }, () => releasedId(keys.monk)),
      });
      // Monk 4: base attack bonus +3, Str +2.
      expect(await monk.lines()).toEqual(['+5 1d8+2 lethalOrNonlethal']);
      await expectDiceFrom(monk, keys.unarmedStrike);
      // CRB p. 57: a flurry's base attack bonus is the monk level (+4), −2
      // on every attack, one extra attack; Table 3–10 prints +2/+2 at 4th.
      // Every flurry attack takes full Strength.
      await monk.switchOn([releasedId(keys.flurry)]);
      expect(await monk.lines()).toEqual([
        '+4 1d8+2 lethalOrNonlethal',
        '+4 1d8+2 lethalOrNonlethal flurry',
      ]);
    },
    slow,
  );

  test(
    'a Cleric 4, no monk, keeps the 1d3 nonlethal unarmed strike',
    async () => {
      const cleric = await createCharacter({
        where: 'imported',
        label: 'cleric-4',
        levels: Array.from({ length: 4 }, () => releasedId(keys.cleric)),
      });
      // Cleric 4: base attack bonus +3, Str +2; no Improved Unarmed Strike.
      expect(await cleric.lines()).toEqual(['+5 1d3+2 nonlethal']);
    },
    slow,
  );
});

describe('built-in monks in the fixture campaign', () => {
  test.each([
    // Monk: base attack bonus +3 at 4th (CRB Table 3–10).
    ['monk', '+5 1d8+2 lethalOrNonlethal'],
    // Unchained Monk: full base attack bonus, +4 at 4th (PU Table 1–2).
    ['unchained-monk', '+6 1d8+2 lethalOrNonlethal'],
  ])(
    'a built-in %s 4 strikes for 1d8 from its Unarmed Strike row',
    async (classIdentity, line) => {
      const monk = await createCharacter({
        where: 'built-in',
        label: `${classIdentity}-4`,
        levels: (sheet) =>
          Array.from({ length: 4 }, () => builtInClass(sheet, classIdentity)),
      });
      expect(await monk.lines()).toEqual([line]);
      await expectDiceFrom(monk, `${classIdentity}-unarmed-strike`);
    },
    slow,
  );

  // Monk 4 then Unchained Monk 8: the sheet warns `classVersions`, and no
  // Unchained Unarmed Strike row is granted beside the core one (#406), so
  // the Unchained Monk's first Class Level by position is the source of its
  // 8th-level 1d10 (PU Table 1–2). The public move renumbers the positions;
  // the rows keep the order the server reads them in.
  test(
    'moving a later Unchained Class Level ahead of the first makes it the 1d10 source',
    async () => {
      const monk = await createCharacter({
        where: 'built-in',
        label: 'monk-4-unchained-8',
        levels: (sheet) => [
          ...Array.from({ length: 4 }, () => builtInClass(sheet, 'monk')),
          ...Array.from({ length: 8 }, () =>
            builtInClass(sheet, 'unchained-monk'),
          ),
        ],
      });
      const levelAt = (sheet: Sheet, position: number) =>
        sheet.entries.find(
          (row) => row.kind === 'classLevel' && row.state.position === position,
        )?._id;
      const source = async () => {
        const { sheet, routine } = await monk.routine();
        const line = routine.single[0];
        return {
          sheet,
          dice: line?.damageDice,
          from: line?.damageDiceSource.sheetEntryId,
        };
      };
      const before = await source();
      const fifth = levelAt(before.sheet, 5);
      const sixth = levelAt(before.sheet, 6);
      if (!fifth || !sixth) throw new Error('No 5th or 6th Class Level');
      expect([before.dice, before.from]).toEqual(['1d10', fifth]);

      await fixture.owner.mutation(api.characterSheet.moveClassLevel, {
        ...monk.write,
        entryId: sixth as Id<'characterSheetEntry'>,
        position: 5,
        operationId: 'move-6-to-5',
      });
      const after = await source();
      expect(levelAt(after.sheet, 5)).toBe(sixth);
      expect([after.dice, after.from]).toEqual(['1d10', sixth]);
    },
    slow,
  );

  // Spec, round 2: #406 grants only the core Unarmed Strike here, but the
  // player can select the Unchained one beside it; the Unchained Monk's
  // 1d10 then names that Selection.
  test(
    'Monk 4 then Unchained Monk 8 with the Unchained Unarmed Strike selected: 1d10 names the Selection',
    async () => {
      const monk = await createCharacter({
        where: 'built-in',
        label: 'monk-4-unchained-8-selected',
        levels: (sheet) => [
          ...Array.from({ length: 4 }, () => builtInClass(sheet, 'monk')),
          ...Array.from({ length: 8 }, () =>
            builtInClass(sheet, 'unchained-monk'),
          ),
        ],
      });
      const { sheet } = await monk.routine();
      expect(countingRow(sheet, 'unchained-monk-unarmed-strike')).toBe(
        undefined,
      );
      await fixture.owner.mutation(api.characterSheet.selectEntry, {
        ...monk.write,
        catalogEntryId: builtInClass(sheet, 'unchained-monk-unarmed-strike'),
        operationId: 'select-unchained-unarmed-strike',
      });
      const { routine } = await monk.routine();
      expect(routine.single[0]?.damageDice).toBe('1d10');
      await expectDiceFrom(monk, 'unchained-monk-unarmed-strike');
    },
    slow,
  );
});

// A released Monk and a built-in Unchained Monk share no class family (the
// released Monk names no counterpart), so the sheet warns nothing and grants
// both Unarmed Strikes. The released one's rule key is both versions', but
// its Grant comes from the Monk's levels: the Unchained Monk's 8th-level
// 1d10 (PU Table 1–2) names the Unchained Monk's own row, in either order.
// With that Grant switched off, its first Class Level by position.
describe('a released Monk 4 with a built-in Unchained Monk 8', () => {
  test.each([
    ['Monk first', 'monk', 5],
    ['Unchained Monk first', 'unchained', 1],
  ] as const)(
    '%s: both Grants count and 1d10 names the Unchained Monk’s own row',
    async (_name, first, firstUnchained) => {
      const monk = await createCharacter({
        where: 'built-in',
        label: `released-monk-4-unchained-8-${first}`,
        levels: (sheet) => {
          const monkLevels = Array.from({ length: 4 }, () =>
            releasedId(keys.monk),
          );
          const unchained = Array.from({ length: 8 }, () =>
            builtInClass(sheet, 'unchained-monk'),
          );
          return first === 'monk'
            ? [...monkLevels, ...unchained]
            : [...unchained, ...monkLevels];
        },
      });
      const { sheet, routine } = await monk.routine();
      expect(routine.single[0]?.damageDice).toBe('1d10');
      expect(countingRow(sheet, keys.unarmedStrike)).toBeDefined();
      await expectDiceFrom(monk, 'unchained-monk-unarmed-strike');
      expect(
        sheet.calculated.warnings.filter(
          ({ check }) => check === 'classVersions',
        ),
      ).toEqual([]);

      const own = sheet.calculated.resolvedEntries.find(
        ({ entry }) =>
          entry._id === countingRow(sheet, 'unchained-monk-unarmed-strike'),
      )?.entry;
      if (!own || !('grantKey' in own) || !own.grantKey)
        throw new Error('No Unchained Unarmed Strike Grant');
      await fixture.owner.mutation(api.characterSheet.editGrantState, {
        ...monk.write,
        grantKey: own.grantKey,
        state: { active: false },
        operationId: 'switch-off-unchained-unarmed-strike',
      });
      const after = await monk.routine();
      const line = after.routine.single[0];
      const level = after.sheet.entries.find(
        (row) =>
          row.kind === 'classLevel' && row.state.position === firstUnchained,
      )?._id;
      expect(level).toBeDefined();
      expect([line?.damageDice, line?.damageDiceSource.sheetEntryId]).toEqual([
        '1d10',
        level,
      ]);
    },
    slow,
  );
});

/**
 * Characters 6 and 7 as far as the narrowed release holds their builds:
 * the race, the Class Levels of each released class in the build's order,
 * then every released row the build names that the sheet does not already
 * hold. The release holds neither Dragon Disciple (7) nor the Ecclesitheurge
 * (6) and Scaled Fist (7) Archetypes, which `--pcgen` emits, so 7 is a
 * Bloodrager 4 / Monk 1 here and the archetypes are left out; none of them
 * changes a monk's unarmed damage.
 */
async function partyCharacter(id: '6' | '7') {
  const build = partyBuild(id);
  const classKey = (name: string) =>
    (build.keys.classes ?? []).flatMap((entry) =>
      entry.kind === 'matched' && entry.name === name ? [entry.key] : [],
    )[0];
  const levels = build.levels.build.now.flatMap(({ class: name, level }) => {
    const key = classKey(name);
    const classId = key ? released.get(key) : undefined;
    return classId ? Array.from({ length: level }, () => classId) : [];
  });
  const character = await createCharacter({
    where: 'imported',
    label: `character-${id}`,
    levels,
    race:
      build.race.kind === 'matched' ? releasedId(build.race.key) : undefined,
  });
  for (const group of [
    'racialTraits',
    'bloodlinesAndDomains',
    'feats',
    'traits',
    'classFeatures',
    'equipment',
  ] as const)
    for (const entry of build.keys[group] ?? []) {
      const catalogEntryId =
        entry.kind === 'matched' ? released.get(entry.key) : undefined;
      if (!catalogEntryId) continue;
      const sheet = await character.read();
      const held = sheet.calculated.resolvedEntries.some(
        ({ entry: row }) =>
          'catalogEntryId' in row && row.catalogEntryId === catalogEntryId,
      );
      if (!held)
        await fixture.owner.mutation(api.characterSheet.selectEntry, {
          ...character.write,
          catalogEntryId,
          operationId: `${group}-${catalogEntryId}`,
        });
    }
  return character;
}

describe('the party', () => {
  test(
    '6 (Cleric 5 / Monk 1): the unarmed line reads 1d6',
    async () => {
      const six = await partyCharacter('6');
      const { routine } = await six.routine();
      // Monk 1: 1d6 (Table 3–10), Str +2, lethal or nonlethal; base attack
      // bonus +3 (Cleric 5) +0 (Monk 1). Under Weapon Finesse the unarmed
      // strike keeps Strength (+2), because Dexterity (+0) is lower.
      expect(routine.full.map(lineText)).toEqual([
        '+5 1d6+2 lethalOrNonlethal',
      ]);
      await expectDiceFrom(six, keys.unarmedStrike);
    },
    slow,
  );

  // domain-granted-spells: the checked Glory and Healing records
  // (reviewed-granted-spells.json). Cleric 5 at Wisdom 19 (+4): CRB Table
  // 3–5 4/3/2/1 per day for 0 to 3rd, the bonus spells 1/1/1 (Table 1–3)
  // and one domain slot from 1st (CRB p. 38). 6's Restoration and Heroism
  // Subdomains have no route yet (subdomain-route), so at 2nd and 3rd level
  // the sheet lists the parent domain's spell, Cure Moderate Wounds and
  // Searing Light, where the subdomain's (Remove Disease, Heroism) would
  // replace it.
  test(
    '6 (Cleric 5 / Monk 1, Wisdom 19): the Glory and Healing Domains give one domain slot at each spell level it casts and their spells to 3rd, the parent domain’s at 2nd and 3rd',
    async () => {
      const six = await partyCharacter('6');
      await fixture.owner.mutation(api.characterSheet.editBaseScores, {
        ...six.write,
        scores: { ...scores, wisdom: 19 },
        operationId: 'scores-wisdom-19',
      });
      const casting = (await six.read()).calculated.spellcastings.find(
        ({ classTag }) => classTag === 'cleric',
      );
      expect(
        casting?.slots.map(
          ({ spellLevel, base, bonus, extra, total }) =>
            `${spellLevel}: ${base} + ${bonus} + ${extra} = ${total}`,
        ),
      ).toEqual([
        '0: 4 + 0 + 0 = 4',
        '1: 3 + 1 + 1 = 5',
        '2: 2 + 1 + 1 = 4',
        '3: 1 + 1 + 1 = 3',
      ]);
      expect(casting?.extraSlots).toEqual([
        { kind: 'domain', label: '+1 domain' },
      ]);
      expect(
        casting?.grantedSpells.map(
          ({ spellLevel, ruleIdentity, sources, domainSlotOnly }) =>
            `${spellLevel} ${ruleIdentity} ${sources.map(({ name }) => name).join(', ')}${domainSlotOnly ? ' (domain slot only)' : ''}`,
        ),
      ).toEqual([
        '1 pf1/xoc3vhg3btmfjauq Healing Domain', // Cure Light Wounds
        '1 pf1/y2uhoqr4itdbw5g4 Glory Domain', // Shield of Faith
        '2 pf1/hl9l92qfalq6c55z Glory Domain (domain slot only)', // Bless Weapon
        '2 pf1/e67esdjp4nojtbr7 Healing Domain', // Cure Moderate Wounds
        '3 pf1/norn02g8zdsspf2j Healing Domain', // Cure Serious Wounds
        '3 pf1/dnet1tyxbsnwailm Glory Domain', // Searing Light
      ]);
    },
    slow,
  );

  // Feral Combat Training (Ultimate Combat; feat-rules-party) is
  // taken but applies no rule today: it stays text, so no natural attack
  // takes the monk's die and it adds no attack to a flurry. 7's Draconic
  // Claws (BLO) (bloodline) and Maw or Claw (race) rows carry no weapon, so
  // its sheet has no claw line, before this slice or after.
  test(
    '7 (Bloodrager 4 / Monk 1): the unarmed line reads 1d6, and no claw takes it',
    async () => {
      const seven = await partyCharacter('7');
      const { sheet, routine } = await seven.routine();
      // Monk 1: 1d6 (Table 3–10), lethal or nonlethal. Base attack bonus
      // +4 (Bloodrager 4, full) +0 (Monk 1); Str 14 with the Belt of Giant
      // Strength +2's enhancement is 16 (+3), to attack and damage. The
      // imported Amulet of Mighty Fists +1 carries no Modifier (its
      // unarmed attack and damage changes are unmapped; launch-gear.ts
      // lists it out), and Dragon Style's first-strike Strength applies
      // only in a routine that switches its option on (party-feat-rules),
      // which Fists does not.
      expect(routine.full.map(lineText)).toEqual([
        '+7 1d6+3 lethalOrNonlethal',
      ]);
      await expectDiceFrom(seven, keys.unarmedStrike);
      const build = partyBuild('7');
      const named = (name: string) =>
        [
          ...(build.keys.racialTraits ?? []),
          ...(build.keys.classFeatures ?? []),
          ...(build.keys.feats ?? []),
        ].flatMap((entry) =>
          entry.kind === 'matched' && entry.name === name ? [entry.key] : [],
        )[0] ?? name;
      for (const name of [
        'Draconic Claws (BLO)',
        'Maw or Claw',
        'Feral Combat Training',
      ])
        expect(countingRow(sheet, named(name)), name).toBeDefined();
      // claws-blo-admit: 7's Claws are the bloodrager's Draconic Claws
      // (BLO), not the Sorcerer's bloodline power (root's decision of
      // 2026-12-05, point 5).
      expect(named('Draconic Claws (BLO)')).toBe('pf1/spv8qbvCfZ1QPyQf');
      expect(countingRow(sheet, 'pf1-content/m6ykBqHvKlI8SLse')).toBe(
        undefined,
      );
      expect(
        sheet.calculated.attackRoutines.flatMap((row) =>
          row.full.filter((line) => line.attackKind === 'natural'),
        ),
      ).toEqual([]);
    },
    slow,
  );
});
