/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { releaseFixture } from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { pcgen716IdentityFiles } from '../tests/fixtures/pcgen-file-lists/identity-files';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { selectCharacterAuthority } from '../tests/character-authority';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import buildsJson from '../scripts/catalog/party/party-builds.json' with { type: 'json' };
import { parsePartyBuilds } from '../scripts/catalog/party/party-builds';
import {
  conditionalOf,
  localSituations,
  resolved,
} from '../tests/situational-sheet';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';

// party-situation-records (PRD #251, LA1 and LA5): Rage, Bloodrage,
// Well-Versed and Blood Sanctuary show their printed numbers as conditional
// lines, and the Cloak of Resistance +2 gives its saves. On the committed
// party release narrowed to characters 1 (for its Cloak of Resistance +2),
// 3, 4, 7, 10 and 13, built from the pinned store and installed by the
// operator, in an ORDINARY campaign (no fixture seeds), through the public
// functions a signed-in player's client calls: each feature's drafted record
// (scripts/catalog/reviewed-curation.json)
// gives Situational Modifiers under one local Situation, applied only when a
// player picks it, so every ordinary line and statistic is what the rules
// give without them; picked, every number the scores feed follows. Expected
// values are the books' (page in a comment), never read from the sheet.
// Characters by number only.

const modules = import.meta.glob('./**/*.ts');
const slow = 1_800_000;

const keys = {
  barbarian: 'pf1/g3pq7xWWdUVYw6ai',
  bloodrager: 'pf1/E27lMw9YNOAjS009',
  bard: 'pf1/6GjOjO6r3R06fLwE',
  rage: 'pf1/WSqWT9ZIshtC5vlV',
  madDog: 'everythingpath/barbarian-mad-dog',
  madDogRage: 'everythingpath/barbarian-mad-dog-rage',
  greaterRage: 'pf1/IWNz5tJCnpig4UtX',
  bloodrage: 'pf1/5op6M5xchCJNsYRt',
  bloodSanctuary: 'pf1/xvBGDYUbsE4Ozean',
  wellVersed: 'pf1/wew6ophJrcab24m6',
  ranseur: 'pf1/naiJiv2t267Xyi09',
  rapier: 'pf1/LA6TC5679iOXDNwq',
  cleric: 'pf1/SjFqQceVeVBzBwgn',
  monk: 'pf1/W8dxwZ1CZiwLKsqr',
  dragonDisciple: 'everythingpath/dragon-disciple',
  daylight: 'pf1-content/LVToSTaVYtVk7Sa3',
  lucerneHammer: 'pf1/oXoCHa3VES4B98oz',
  cloak1: 'pf1/MrxwYWWezbJTZLog',
  cloak2: 'pf1/PIbBQB3Ijy20VkcZ',
} as const;
const raging = { local: 'while raging' };
const bloodraging = { local: 'while bloodraging' };
const sanctuary = { local: 'against spells that he or an ally casts' };
const wellVersed = {
  local: 'against bardic performance, sonic, and language-dependent effects',
};
/**
 * The Mad Dog's Rage: a party PCGen entry outside the launch inventory, whose
 * drafted per-day record already read "curation record not reviewed"; the
 * drafted structure record keeps both (fix r1).
 */
const MAD_DOG_RAGE_LABEL = {
  state: 'unverified',
  reasons: ['outside the launch inventory', 'curation record not reviewed'],
};
/** A drafted record's label on a feature the proof registry does not list. */
const DRAFTED_LABEL = {
  state: 'unverified',
  reasons: ['unproven mechanism', 'curation record not reviewed'],
};

const builds = parsePartyBuilds(buildsJson);
const releaseIds = ['1', '3', '4', '7', '10', '13'] as const;
type PartyId = (typeof releaseIds)[number];
function buildOf(id: PartyId) {
  const found = builds.characters.find((row) => row.id === id);
  if (found?.kind !== 'character') throw new Error(`No build ${id}`);
  return found;
}
type Group = keyof ReturnType<typeof buildOf>['keys'];
const keysOf = (id: PartyId, group: Group) =>
  (buildOf(id).keys[group] ?? []).flatMap((entry) =>
    entry.kind === 'matched' ? [entry.key] : [],
  );
function allKeysOf(id: PartyId) {
  const { race, keys: groups } = buildOf(id);
  return [
    ...(race.kind === 'matched' ? [race.key] : []),
    ...Object.values(groups)
      .flat()
      .flatMap((entry) => (entry?.kind === 'matched' ? [entry.key] : [])),
  ];
}

let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>> | undefined;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
let campaignId: Id<'campaign'>;
let released: Map<string, Id<'catalogEntry'>>;
beforeAll(async () => {
  // With the PCGen records, as the party release ships them (fix r1): 4's
  // Mad Dog and 7's Dragon Disciple.
  builder = await createPartyReleaseBuilder(releaseIds, {
    pcgenFiles: pcgen716IdentityFiles,
  });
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
  const wanted = [
    ...Object.values(keys),
    ...releaseIds.flatMap((id) => allKeysOf(id)),
  ];
  released = new Map(
    await fixture.t.run(async (ctx) => {
      const pairs: [string, Id<'catalogEntry'>][] = [];
      for (const key of new Set(wanted)) {
        const rows = await ctx.db
          .query('catalogEntry')
          .withIndex('by_scope_and_ruleIdentity', (q) =>
            q.eq('scope', 'global').eq('ruleIdentity', key),
          )
          .take(2);
        if (rows.length === 1 && rows[0]) pairs.push([key, rows[0]._id]);
      }
      return pairs;
    }),
  );
}, slow);
afterAll(async () => {
  await builder?.dispose();
});

function idOf(key: string) {
  const id = released.get(key);
  if (!id) throw new Error(`The release has no stored identity for ${key}.`);
  return id;
}
const has = (key: string) => released.has(key);

type Scores = Record<
  | 'strength'
  | 'dexterity'
  | 'constitution'
  | 'intelligence'
  | 'wisdom'
  | 'charisma',
  number
>;
const scoresOf = (changes: Partial<Scores>): Scores => ({
  strength: 10,
  dexterity: 10,
  constitution: 10,
  intelligence: 10,
  wisdom: 10,
  charisma: 10,
  ...changes,
});
/**
 * The committed party cases' scores (tests/catalog/rule-values-d3.test.ts:
 * Con 14, Int 16, Wis 12, Cha 18, the others 10), as
 * classSituationalParty.integration.test.ts and partySheets.integration.test.ts
 * save them; 10 with Constitution 12 ("10: Bloodrager 4, Constitution 12").
 */
const caseScores = scoresOf({
  constitution: 14,
  intelligence: 16,
  wisdom: 12,
  charisma: 18,
});

/** A Character in the ordinary campaign: its race, scores, class levels in order and an unarmed routine. */
async function character(
  label: string,
  {
    race,
    scores,
    levels,
  }: {
    race?: string;
    scores: Scores;
    levels: readonly (readonly [classKey: string, count: number])[];
  },
) {
  const characterId = await fixture.owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name: `Character ${label}`,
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
  if (race)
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
  let level = 0;
  const addLevel = async (classKey: string) => {
    level += 1;
    if (level === 1) {
      const levelOne = (await read()).entries.find(
        (row) => row.kind === 'classLevel',
      );
      if (!levelOne) throw new Error('No first class level');
      await fixture.owner.mutation(api.characterSheet.editClassLevel, {
        ...write,
        entryId: levelOne._id,
        classEntryId: idOf(classKey),
        operationId: `level-1-${label}`,
      });
    } else
      await fixture.owner.mutation(api.characterSheet.addClassLevel, {
        ...write,
        classEntryId: idOf(classKey),
        operationId: `level-${level}-${label}`,
      });
  };
  for (const [classKey, count] of levels)
    for (let index = 0; index < count; index++) await addLevel(classKey);
  const unarmed = await fixture.owner.mutation(
    api.characterSheet.createAttackRoutine,
    {
      ...write,
      weaponEntryId: 'unarmed',
      name: 'Unarmed',
      operationId: `unarmed-${label}`,
    },
  );
  /** Selects released entries (gear, features), returning each new sheet entry by key. */
  const select = async (selected: readonly string[]) => {
    const made: Record<string, string> = {};
    for (const key of selected)
      made[key] = String(
        await fixture.owner.mutation(api.characterSheet.selectEntry, {
          ...write,
          catalogEntryId: idOf(key),
          operationId: `select-${key}-${label}`,
        }),
      );
    return made;
  };
  return { write, read, unarmed: String(unarmed), addLevel, select };
}
type Made = Awaited<ReturnType<typeof character>>;
type Sheet = Awaited<ReturnType<Made['read']>>;
type Calculated = Sheet['calculated'] | ReturnType<typeof resolved>;

/** A routine's first single-attack line: the unarmed one by its id, a weapon's by its sheet entry. */
function lineOf(calculated: Calculated, id: string) {
  const found = calculated.attackRoutines.find(
    (routine) =>
      String(routine.entryId) === id || String(routine.weaponEntryId) === id,
  )?.single[0];
  if (!found) throw new Error(`Missing the routine ${id}`);
  return found;
}
/** Each line's [attack, damage] totals, by name. */
function linesOf(calculated: Calculated, routines: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(routines).map(([name, id]) => {
      const found = lineOf(calculated, id);
      return [name, [found.attackBonus.total, found.damageBonus.total]];
    }),
  );
}
/** The ordinary statistics the records can reach. */
function statisticsOf(calculated: Calculated) {
  const { derivedStatistics: statistics, abilities } = calculated;
  return {
    strength: abilities.strength.score,
    constitution: abilities.constitution.score,
    hp: calculated.breakdowns.hp.total,
    ac: statistics.ac.total,
    touchAc: statistics.touchAc.total,
    cmb: statistics.cmb.total,
    cmd: statistics.cmd.total,
    fortitude: statistics.fortitude.total,
    reflex: statistics.reflex.total,
    will: statistics.will.total,
  };
}
/** No ordinary total takes a contribution of the feature. */
function expectNotApplied(calculated: Calculated, key: string) {
  const { derivedStatistics: statistics, breakdowns } = calculated;
  for (const [name, statistic] of Object.entries({
    'ability.str': breakdowns['ability.str'],
    'ability.con': breakdowns['ability.con'],
    hp: breakdowns.hp,
    ac: statistics.ac,
    touchAc: statistics.touchAc,
    flatFootedAc: statistics.flatFootedAc,
    cmb: statistics.cmb,
    cmd: statistics.cmd,
    fortitude: statistics.fortitude,
    reflex: statistics.reflex,
    will: statistics.will,
  }))
    expect(
      statistic.applied.some(({ source }) => source === key),
      name,
    ).toBe(false);
}
function formulaWarnings(sheet: Sheet) {
  return sheet.calculated.warnings.filter(({ check }) =>
    ['unsupportedFormula', 'formulaDependency'].includes(check),
  );
}
/** The verification label of a feature's released definition, as the sheet reads it. */
function labelOf(sheet: Sheet, key: string) {
  return sheet.catalogEntries.find((row) => row.ruleIdentity === key)
    ?.verification;
}
/** The rule identities of the sheet's counting rows. */
function countingKeys(sheet: Sheet) {
  return sheet.calculated.resolvedEntries.flatMap(({ entry, counting }) =>
    'catalogEntryId' in entry && counting
      ? sheet.catalogEntries
          .filter((row) => String(row._id) === String(entry.catalogEntryId))
          .map((row) => row.ruleIdentity)
      : [],
  );
}
/** A feature's per-day maxima, by the name of the first source, as "<value> <unit>". */
function maximumOf(calculated: Calculated, name: string) {
  return calculated.dailyMaxima
    .filter(({ sources }) => sources[0]?.name === name)
    .map(({ value, unit }) => `${value} ${unit}`);
}
/** A rager's conditional lines: Strength, Constitution, Will, AC and the family AC reaches. */
function ragerLines(calculated: Calculated, key: string) {
  const { breakdowns, derivedStatistics: statistics } = calculated;
  return {
    strength: conditionalOf(breakdowns['ability.str'], key),
    constitution: conditionalOf(breakdowns['ability.con'], key),
    will: conditionalOf(statistics.will, key),
    ac: conditionalOf(statistics.ac, key),
    touchAc: conditionalOf(statistics.touchAc, key),
    flatFootedAc: conditionalOf(statistics.flatFootedAc, key),
    cmd: conditionalOf(statistics.cmd, key),
    // Not on the derived lines: they follow the scores once picked.
    hp: conditionalOf(breakdowns.hp, key),
    fortitude: conditionalOf(statistics.fortitude, key),
    cmb: conditionalOf(statistics.cmb, key),
  };
}
const ragerExpected = (
  scores: number,
  will: number,
  situation: { local: string },
) => {
  const morale = (value: number) => [{ value, bonusType: 'morale', situation }];
  const penalty = [{ value: -2, bonusType: 'untyped', situation }];
  return {
    strength: morale(scores),
    constitution: morale(scores),
    will: morale(will),
    ac: penalty,
    touchAc: penalty,
    flatFootedAc: penalty,
    cmd: penalty,
    hp: [],
    fortitude: [],
    cmb: [],
  };
};
/** The sheet in one feature's local Situation, found on its Strength line. */
function inSituation(sheet: Sheet, key: string, situation: { local: string }) {
  const requested = localSituations(
    sheet.calculated.breakdowns['ability.str'],
    key,
    situation.local,
  );
  expect(requested, `${key} ${situation.local}`).toHaveLength(1);
  return resolved(sheet, requested);
}
/** The sheet in a save feature's local Situation, found on its Will line. */
function inSaveSituation(
  sheet: Sheet,
  key: string,
  situation: { local: string },
) {
  const requested = localSituations(
    sheet.calculated.derivedStatistics.will,
    key,
    situation.local,
  );
  expect(requested, `${key} ${situation.local}`).toHaveLength(1);
  return resolved(sheet, requested);
}
const saveLines = (calculated: Calculated, key: string) =>
  Object.fromEntries(
    (['fortitude', 'reflex', 'will'] as const).map((save) => [
      save,
      conditionalOf(calculated.derivedStatistics[save], key),
    ]),
  );
const onEachSave = (value: number, situation: { local: string }) => {
  const line = [{ value, bonusType: 'untyped', situation }];
  return { fortitude: line, reflex: line, will: line };
};

describe('Rage (Core Rulebook p. 32-34)', () => {
  // Strength 16 (+3), Dexterity 12 (+1), Constitution 14 (+2). Table:
  // Barbarian (p. 31): 8th level BAB +8, Fort +6, Ref +2, Will +2; 11th BAB
  // +11, Fort +7, Ref +3, Will +3. No armor: Fast Movement adds nothing
  // here; Uncanny Dodge (from 2nd level, p. 34) keeps Dexterity on the
  // flat-footed AC and CMD (uncanny-dodge).
  const scores = scoresOf({ strength: 16, dexterity: 12, constitution: 14 });

  test('a Barbarian 8 lists Strength and Constitution +4, Will +2 and AC −2 while raging; unpicked, every ordinary line is the rules’ without them; picked, every number the scores feed follows', async () => {
    const barbarian = await character('barbarian-8', {
      scores,
      levels: [[keys.barbarian, 8]],
    });
    const gear = await barbarian.select([keys.ranseur, keys.rapier]);
    const routines = {
      unarmed: barbarian.unarmed,
      ranseur: gear[keys.ranseur] ?? '',
      rapier: gear[keys.rapier] ?? '',
    };
    const sheet = await barbarian.read();
    expect(formulaWarnings(sheet)).toEqual([]);
    const { calculated } = sheet;
    // "+4 morale bonus to her Strength and Constitution, as well as a +2
    // morale bonus on Will saves ... a –2 penalty to Armor Class" (p. 32),
    // once each.
    expect(ragerLines(calculated, keys.rage)).toEqual(
      ragerExpected(4, 2, raging),
    );
    // Unpicked, by the rules: attack BAB 8 + Strength 3 on every line;
    // damage Strength 3, the two-handed Ranseur 1.5 × 3 = 4 (p. 178). AC 10
    // + 1 Dexterity, touch the same. CMB 8 + 3; CMD 10 + 8 + 3 + 1 (p.
    // 199). Fortitude 6 + 2, Reflex 2 + 1, Will 2 + 0. Hit points the sheet
    // derives: Constitution +2 a Hit Die, 8 × 2 (no rolled hit points
    // entered). Rage: 4 + 2 + 2 × 7 = 20 rounds a day (p. 32).
    const ordinaryLines = {
      unarmed: [11, 3],
      ranseur: [11, 4],
      rapier: [11, 3],
    };
    const ordinary = {
      strength: 16,
      constitution: 14,
      hp: 16,
      ac: 11,
      touchAc: 11,
      cmb: 11,
      cmd: 22,
      fortitude: 8,
      reflex: 3,
      will: 2,
    };
    expect(linesOf(calculated, routines)).toEqual(ordinaryLines);
    expect(statisticsOf(calculated)).toEqual(ordinary);
    // Uncanny Dodge: "She cannot be caught flat-footed" (p. 34), so the
    // flat-footed AC keeps Dexterity, 10 + 1, and the flat-footed CMD too,
    // 10 + 8 + 3 + 1.
    expect(calculated.derivedStatistics.flatFootedAc.total).toBe(11);
    expect(calculated.derivedStatistics.flatFootedCmd.total).toBe(22);
    expectNotApplied(calculated, keys.rage);
    expect(statisticsOf(resolved(sheet, []))).toEqual(ordinary);
    expect(maximumOf(calculated, 'Rage')).toEqual(['20 rounds']);
    // Picked: Strength 20 (+5) and Constitution 18 (+4). Attack +2 on every
    // line; damage +2 one-handed and unarmed, +3 two-handed (1.5 × 5 = 7,
    // from 4); CMB +2; CMD +2 Strength −2 AC, unchanged ("any penalties to
    // a creature's AC also apply to its CMD", p. 199); AC and touch −2;
    // Fortitude +2 (Constitution), Will +2 (morale); hit points +2 a Hit
    // Die, 8 × 4 ("2 hit points per Hit Dice", p. 32).
    const picked = inSituation(sheet, keys.rage, raging);
    expect(linesOf(picked, routines)).toEqual({
      unarmed: [13, 5],
      ranseur: [13, 7],
      rapier: [13, 5],
    });
    expect(statisticsOf(picked)).toEqual({
      ...ordinary,
      strength: 20,
      constitution: 18,
      hp: 32,
      ac: 9,
      touchAc: 9,
      cmb: 13,
      cmd: 22,
      fortitude: 10,
      will: 4,
    });
    expect(picked.derivedStatistics.flatFootedAc.total).toBe(
      calculated.derivedStatistics.flatFootedAc.total - 2,
    );
    // A known gap, queued as `rage-rounds-temporary-con`: "Temporary
    // increases to Constitution, such as those gained from rage ... do not
    // increase the total number of rounds that a barbarian can rage per day"
    // (p. 32), but the picked view recomputes the rounds from the raised
    // Constitution (4 + 4 + 14 = 22). The record's Note says so in the book's
    // words; the ordinary maximum above is right.
    expect(maximumOf(picked, 'Rage')).toEqual(['22 rounds']);
    expect(labelOf(sheet, keys.rage)).toEqual(DRAFTED_LABEL);
  });

  test('a Barbarian 11 lists +6, +6 and +3 once each, Greater Rage on the sheet adding none (p. 34)', async () => {
    const barbarian = await character('barbarian-11', {
      scores,
      levels: [[keys.barbarian, 11]],
    });
    const sheet = await barbarian.read();
    expect(formulaWarnings(sheet)).toEqual([]);
    const { calculated } = sheet;
    const counting = calculated.resolvedEntries.flatMap(
      ({ entry, counting }) =>
        'catalogEntryId' in entry && counting
          ? sheet.catalogEntries
              .filter((row) => String(row._id) === String(entry.catalogEntryId))
              .map((row) => row.ruleIdentity)
          : [],
    );
    expect(counting).toEqual(
      expect.arrayContaining([keys.rage, keys.greaterRage]),
    );
    expect(ragerLines(calculated, keys.rage)).toEqual(
      ragerExpected(6, 3, raging),
    );
    expect(ragerLines(calculated, keys.greaterRage)).toEqual({
      strength: [],
      constitution: [],
      will: [],
      ac: [],
      touchAc: [],
      flatFootedAc: [],
      cmd: [],
      hp: [],
      fortitude: [],
      cmb: [],
    });
    // Unpicked: Fortitude 7 + 2, Will 3, hit points 11 × 2. Picked: Strength
    // 22, Constitution 20 (+5): Fortitude 7 + 5, Will 3 + 3, hit points 11 ×
    // 5, AC 11 − 2.
    const ordinary = statisticsOf(calculated);
    expect(ordinary).toMatchObject({
      strength: 16,
      constitution: 14,
      hp: 22,
      fortitude: 9,
      will: 3,
      ac: 11,
    });
    expect(statisticsOf(inSituation(sheet, keys.rage, raging))).toMatchObject({
      strength: 22,
      constitution: 20,
      hp: 55,
      fortitude: 12,
      will: 6,
      ac: 9,
    });
  });
});

describe('Bloodrage and Blood Sanctuary (Advanced Class Guide p. 15-16)', () => {
  test('a Bloodrager 4 lists Strength and Constitution +4, Will +2 and AC −2 while bloodraging and +2 on each save against spells that he or an ally casts; unpicked, every ordinary line is the rules’ without them', async () => {
    // Strength 16 (+3), Dexterity 12 (+1), Constitution 14 (+2). Table:
    // Bloodrager (p. 14): 4th level BAB +4, Fort +4, Ref +1, Will +1.
    const bloodrager = await character('bloodrager-4', {
      scores: scoresOf({ strength: 16, dexterity: 12, constitution: 14 }),
      levels: [[keys.bloodrager, 4]],
    });
    const gear = await bloodrager.select([keys.lucerneHammer]);
    const routines = {
      unarmed: bloodrager.unarmed,
      lucerneHammer: gear[keys.lucerneHammer] ?? '',
    };
    const sheet = await bloodrager.read();
    expect(formulaWarnings(sheet)).toEqual([]);
    const { calculated } = sheet;
    expect(ragerLines(calculated, keys.bloodrage)).toEqual(
      ragerExpected(4, 2, bloodraging),
    );
    // "He gains a +2 bonus on saving throws against spells that he or an
    // ally casts" (p. 16), untyped, on each save.
    expect(saveLines(calculated, keys.bloodSanctuary)).toEqual(
      onEachSave(2, sanctuary),
    );
    // Unpicked: attack 4 + 3; damage 3, the two-handed Lucerne Hammer 1.5
    // × 3 = 4. AC 10 + 1. CMB 4 + 3, CMD 10 + 4 + 3 + 1. Fortitude 4 + 2,
    // Reflex 1 + 1, Will 1. Hit points 4 × 2. Bloodrage: 4 + 2 + 2 × 3 = 12
    // rounds a day (p. 15).
    const ordinary = {
      strength: 16,
      constitution: 14,
      hp: 8,
      ac: 11,
      touchAc: 11,
      cmb: 7,
      cmd: 18,
      fortitude: 6,
      reflex: 2,
      will: 1,
    };
    expect(linesOf(calculated, routines)).toEqual({
      unarmed: [7, 3],
      lucerneHammer: [7, 4],
    });
    expect(statisticsOf(calculated)).toEqual(ordinary);
    expectNotApplied(calculated, keys.bloodrage);
    expectNotApplied(calculated, keys.bloodSanctuary);
    expect(maximumOf(calculated, 'Bloodrage')).toEqual(['12 rounds']);
    // Bloodraging: Strength 20 (+5), Constitution 18 (+4).
    const picked = inSituation(sheet, keys.bloodrage, bloodraging);
    expect(linesOf(picked, routines)).toEqual({
      unarmed: [9, 5],
      lucerneHammer: [9, 7],
    });
    expect(statisticsOf(picked)).toEqual({
      ...ordinary,
      strength: 20,
      constitution: 18,
      hp: 16,
      ac: 9,
      touchAc: 9,
      cmb: 9,
      cmd: 18,
      fortitude: 8,
      will: 3,
    });
    // The same known gap as Rage's, `rage-rounds-temporary-con`: the picked
    // view's rounds read the raised Constitution, 4 + 4 + 2 × 3 = 14 (the
    // rules: 12, as above).
    expect(maximumOf(picked, 'Bloodrage')).toEqual(['14 rounds']);
    // Against spells he or an ally casts: +2 on each save, nothing else.
    expect(
      statisticsOf(inSaveSituation(sheet, keys.bloodSanctuary, sanctuary)),
    ).toEqual({ ...ordinary, fortitude: 8, reflex: 4, will: 3 });
    expect(labelOf(sheet, keys.bloodrage)).toEqual(DRAFTED_LABEL);
    expect(labelOf(sheet, keys.bloodSanctuary)).toEqual(DRAFTED_LABEL);
  });
});

describe('Well-Versed (Core Rulebook p. 38) and the Cloak of Resistance (p. 507)', () => {
  test('a Bard 2 lists +4 on each save against bardic performance, sonic, and language-dependent effects; with the Cloak of Resistance +2 its saves are 2 higher, and with the +1 cloak too still 2: resistance bonuses do not stack', async () => {
    // All scores 10. Table: Bard (p. 36): 2nd level Fort +0, Ref +3, Will +3.
    const bard = await character('bard-2', {
      scores: scoresOf({}),
      levels: [[keys.bard, 2]],
    });
    let sheet = await bard.read();
    expect(formulaWarnings(sheet)).toEqual([]);
    expect(saveLines(sheet.calculated, keys.wellVersed)).toEqual(
      onEachSave(4, wellVersed),
    );
    const saves = (calculated: Calculated) => {
      const { fortitude, reflex, will } = statisticsOf(calculated);
      return { fortitude, reflex, will };
    };
    expect(saves(sheet.calculated)).toEqual({
      fortitude: 0,
      reflex: 3,
      will: 3,
    });
    expectNotApplied(sheet.calculated, keys.wellVersed);
    expect(saves(inSaveSituation(sheet, keys.wellVersed, wellVersed))).toEqual({
      fortitude: 4,
      reflex: 7,
      will: 7,
    });
    expect(labelOf(sheet, keys.wellVersed)).toEqual(DRAFTED_LABEL);
    // "a +1 to +5 resistance bonus on all saving throws" (p. 507): the +2.
    await bard.select([keys.cloak2]);
    sheet = await bard.read();
    expect(saves(sheet.calculated)).toEqual({
      fortitude: 2,
      reflex: 5,
      will: 5,
    });
    // A second resistance bonus: the higher applies (p. 179: bonuses of
    // the same type don't stack).
    await bard.select([keys.cloak1]);
    sheet = await bard.read();
    expect(saves(sheet.calculated)).toEqual({
      fortitude: 2,
      reflex: 5,
      will: 5,
    });
    expect(labelOf(sheet, keys.cloak2)).toEqual(DRAFTED_LABEL);
  });
});

/** Selects each archetype on its class, as the build names them. */
async function selectArchetypes(
  write: Awaited<ReturnType<typeof character>>['write'],
  archetypes: readonly (readonly [archetypeKey: string, classKey: string])[],
) {
  for (const [archetypeKey, classKey] of archetypes)
    await fixture.owner.mutation(api.characterSheet.setArchetypeSelected, {
      ...write,
      catalogEntryId: idOf(archetypeKey),
      classEntryId: idOf(classKey),
      selected: true,
      operationId: `archetype-${archetypeKey}`,
    });
}

/**
 * A party character as its build names it: race, scores, class levels, its
 * archetypes on their classes, feats and traits in their slots, then each
 * class feature and item the sheet holds in no row yet (one an archetype
 * replaces is held, so never added by hand), and gear.
 */
async function partyCharacter(
  id: PartyId,
  {
    scores,
    levels,
    archetypes = [],
  }: {
    scores: Scores;
    levels: readonly (readonly [classKey: string, count: number])[];
    archetypes?: readonly (readonly [archetypeKey: string, classKey: string])[];
  },
) {
  const { race } = buildOf(id);
  const made = await character(`party-${id}`, {
    race: race.kind === 'matched' && has(race.key) ? race.key : undefined,
    scores,
    levels,
  });
  await selectArchetypes(made.write, archetypes);
  const slots = (await made.read()).calculated.selectionRules.slots;
  const positions = (wanted: (slot: (typeof slots)[number]) => boolean) =>
    slots.filter(wanted).flatMap((slot) =>
      Array.from({ length: slot.count }, (_, position) => ({
        slotId: slot.id,
        position,
      })),
    );
  const featPositions = [
    ...positions((slot) => slot.id === 'feat:general'),
    ...positions((slot) => slot.kind === 'feat' && slot.id !== 'feat:general'),
  ];
  const traitPositions = positions((slot) => slot.id === 'trait:general');
  for (const [group, at] of [
    ['feats', featPositions],
    ['traits', traitPositions],
  ] as const)
    for (const [index, key] of keysOf(id, group).filter(has).entries()) {
      const position = at[index];
      if (position)
        await fixture.owner.mutation(api.characterSheet.fillSelectionSlot, {
          ...made.write,
          ...position,
          catalogEntryId: idOf(key),
          operationId: `${group}-${key}`,
        });
      else
        await fixture.owner.mutation(api.characterSheet.selectEntry, {
          ...made.write,
          catalogEntryId: idOf(key),
          operationId: `${group}-${key}`,
        });
    }
  const weapons: Record<string, string> = {};
  for (const group of [
    'racialTraits',
    'bloodlinesAndDomains',
    'classFeatures',
    'equipment',
  ] as const) {
    const sheet = await made.read();
    const present = new Set(
      sheet.calculated.resolvedEntries.flatMap(({ entry }) =>
        'catalogEntryId' in entry
          ? sheet.catalogEntries
              .filter((row) => String(row._id) === String(entry.catalogEntryId))
              .map((row) => row.ruleIdentity)
          : [],
      ),
    );
    for (const key of keysOf(id, group).filter(has))
      if (!present.has(key)) {
        const entryId = await fixture.owner.mutation(
          api.characterSheet.selectEntry,
          {
            ...made.write,
            catalogEntryId: idOf(key),
            operationId: `${group}-${key}`,
          },
        );
        weapons[key] = String(entryId);
      }
  }
  return { ...made, weapons };
}

describe('the party', () => {
  test('character 4 (Orc Mad Dog Barbarian 8), as released with the PCGen records: the Mad Dog’s Rage holds the rage, 14 rounds by its effective level 5, and lists +4, +4, +2 and −2 while raging; its ordinary lines and statistics are the rules’ without them; picked, every number the scores feed follows', async () => {
    const four = await partyCharacter('4', {
      scores: caseScores,
      levels: [[keys.barbarian, 8]],
      archetypes: [[keys.madDog, keys.barbarian]],
    });
    const sheet = await four.read();
    expect(formulaWarnings(sheet)).toEqual([]);
    const { calculated } = sheet;
    // The premise (fix r1): the Mad Dog's Rage replaces Rage ("A mad dog
    // gains this ability at 4th level, except that her effective barbarian
    // level for the ability is equal to her barbarian level - 3"): the sheet
    // counts the Mad Dog's Rage, and Rage is in no counting row.
    const counting = countingKeys(sheet);
    expect(counting).toContain(keys.madDogRage);
    expect(counting).not.toContain(keys.rage);
    // Rounds by the effective level, 8 − 3 = 5: 4 + Constitution 2 + 2 × (5
    // − 1) = 14 (Core Rulebook p. 32), from the Mad Dog's own drafted per-day
    // record.
    expect(maximumOf(calculated, 'Rage')).toEqual(['14 rounds']);
    const routines = {
      unarmed: four.unarmed,
      whip: four.weapons['pf1/OPTlPwKg2NyQAjhe'] ?? '',
      ranseur: four.weapons[keys.ranseur] ?? '',
    };
    // Effective level 5: +4, +4, +2 and −2 (p. 32), once, on the Mad Dog's
    // Rage; Rage itself lists none.
    expect(ragerLines(calculated, keys.madDogRage)).toEqual(
      ragerExpected(4, 2, raging),
    );
    expect(Object.values(ragerLines(calculated, keys.rage)).flat()).toEqual([]);
    // Orc (Advanced Race Guide p. 141): +4 Strength, −2 Intelligence, Wisdom
    // and Charisma: Strength 14 (+2), Constitution 14 (+2), Wisdom 10.
    // Table: Barbarian (p. 31), 8th: BAB +8, Fort +6, Ref +2, Will +2.
    // Chainmail (Table 6-6, p. 150): armor +6, maximum Dexterity +2,
    // medium, proficient (p. 31). Ranseur two-handed: 8 + 2, damage 1.5 × 2
    // = 3; the whip is exotic, so −4 on attack (p. 141): 8 + 2 − 4, damage
    // 2; unarmed 8 + 2, damage 2. AC 10 + 6, touch 10. CMB 8 + 2, CMD 10 +
    // 8 + 2. Fortitude 6 + 2, Reflex 2, Will 2. Hit points 8 × 2.
    const ordinary = {
      strength: 14,
      constitution: 14,
      hp: 16,
      ac: 16,
      touchAc: 10,
      cmb: 10,
      cmd: 20,
      fortitude: 8,
      reflex: 2,
      will: 2,
    };
    expect(linesOf(calculated, routines)).toEqual({
      unarmed: [10, 2],
      whip: [6, 2],
      ranseur: [10, 3],
    });
    expect(statisticsOf(calculated)).toEqual(ordinary);
    expectNotApplied(calculated, keys.madDogRage);
    // Raging: Strength 18 (+4), Constitution 18 (+4). Attack +2 on every
    // line; damage +2 unarmed and whip, +3 two-handed (1.5 × 4 = 6, from 3);
    // AC and touch −2; CMB +2; CMD +2 Strength −2 AC (p. 199), unchanged;
    // Fortitude +2 (Constitution), Will +2 (morale); hit points +2 a Hit Die,
    // 8 × 4.
    const picked = inSituation(sheet, keys.madDogRage, raging);
    expect(linesOf(picked, routines)).toEqual({
      unarmed: [12, 4],
      whip: [8, 4],
      ranseur: [12, 6],
    });
    expect(statisticsOf(picked)).toEqual({
      ...ordinary,
      strength: 18,
      constitution: 18,
      hp: 32,
      ac: 14,
      touchAc: 8,
      cmb: 12,
      cmd: 20,
      fortitude: 10,
      will: 4,
    });
    expect(labelOf(sheet, keys.madDogRage)).toEqual(MAD_DOG_RAGE_LABEL);
  });

  test('character 10 (Bloodrager 4, Constitution 12): Bloodrage lists +4, +4, +2 and −2 and Blood Sanctuary +2 on each save, its ordinary lines and statistics are unchanged, and the labels are the drafted records’', async () => {
    const ten = await partyCharacter('10', {
      scores: { ...caseScores, constitution: 12 },
      levels: [[keys.bloodrager, 4]],
    });
    const sheet = await ten.read();
    // No archetype: the class's own Bloodrage holds the bloodrage.
    expect(countingKeys(sheet)).toContain(keys.bloodrage);
    expect(formulaWarnings(sheet)).toEqual([]);
    const { calculated } = sheet;
    const routines = {
      unarmed: ten.unarmed,
      lucerneHammer: ten.weapons[keys.lucerneHammer] ?? '',
    };
    expect(ragerLines(calculated, keys.bloodrage)).toEqual(
      ragerExpected(4, 2, bloodraging),
    );
    expect(saveLines(calculated, keys.bloodSanctuary)).toEqual(
      onEachSave(2, sanctuary),
    );
    // Human, its +2 unchosen: Strength 10, Dexterity 10, Constitution 12
    // (+1), Wisdom 12 (+1). Table: Bloodrager (p. 14), 4th: BAB +4, Fort +4,
    // Ref +1, Will +1. Agile Breastplate (Ultimate Equipment p. 10): armor +6,
    // medium, proficient (p. 14). Lucerne Hammer two-handed 4, damage 0;
    // unarmed 4, 0. AC 10 + 6, touch 10. CMB 4, CMD 14. Fortitude 4 + 1,
    // Reflex 1, Will 1 + 1. Hit points 4 × 1.
    const ordinary = {
      strength: 10,
      constitution: 12,
      hp: 4,
      ac: 16,
      touchAc: 10,
      cmb: 4,
      cmd: 14,
      fortitude: 5,
      reflex: 1,
      will: 2,
    };
    expect(linesOf(calculated, routines)).toEqual({
      unarmed: [4, 0],
      lucerneHammer: [4, 0],
    });
    expect(statisticsOf(calculated)).toEqual(ordinary);
    expectNotApplied(calculated, keys.bloodrage);
    expectNotApplied(calculated, keys.bloodSanctuary);
    // Bloodraging: Strength 14 (+2), Constitution 16 (+3): the hammer 1.5 ×
    // 2 = 3.
    const picked = inSituation(sheet, keys.bloodrage, bloodraging);
    expect(linesOf(picked, routines)).toEqual({
      unarmed: [6, 2],
      lucerneHammer: [6, 3],
    });
    expect(statisticsOf(picked)).toEqual({
      ...ordinary,
      strength: 14,
      constitution: 16,
      hp: 12,
      ac: 14,
      touchAc: 8,
      cmb: 6,
      cmd: 14,
      fortitude: 7,
      will: 4,
    });
    expect(labelOf(sheet, keys.bloodrage)).toEqual(DRAFTED_LABEL);
    expect(labelOf(sheet, keys.bloodSanctuary)).toEqual(DRAFTED_LABEL);
  });

  test('character 13 (Bard 3, then 4, Charisma 18): Well-Versed lists +4 on each save, its ordinary saves are unchanged, and its label is the drafted record’s', async () => {
    const thirteen = await partyCharacter('13', {
      scores: caseScores,
      levels: [[keys.bard, 3]],
    });
    // Table: Bard (p. 36): 3rd Fort +1, Ref +3, Will +3; 4th Fort +1, Ref
    // +4, Will +4. Constitution +2, Dexterity 0, Wisdom +1; the Cloak of
    // Resistance +1: +1 on each (as classSituationalParty's 13).
    for (const [level, ordinary] of [
      [3, { fortitude: 4, reflex: 4, will: 5 }],
      [4, { fortitude: 4, reflex: 5, will: 6 }],
    ] as const) {
      if (level === 4) await thirteen.addLevel(keys.bard);
      const sheet = await thirteen.read();
      const label = `Bard ${level}`;
      expect(formulaWarnings(sheet), label).toEqual([]);
      expect(saveLines(sheet.calculated, keys.wellVersed), label).toEqual(
        onEachSave(4, wellVersed),
      );
      const { fortitude, reflex, will } = statisticsOf(sheet.calculated);
      expect({ fortitude, reflex, will }, label).toEqual(ordinary);
      expectNotApplied(sheet.calculated, keys.wellVersed);
      const versed = statisticsOf(
        inSaveSituation(sheet, keys.wellVersed, wellVersed),
      );
      expect(
        {
          fortitude: versed.fortitude,
          reflex: versed.reflex,
          will: versed.will,
        },
        label,
      ).toEqual({
        fortitude: ordinary.fortitude + 4,
        reflex: ordinary.reflex + 4,
        will: ordinary.will + 4,
      });
      expect(labelOf(sheet, keys.wellVersed), label).toEqual(DRAFTED_LABEL);
    }
  });

  test('character 7 (Tiefling Bloodrager 4, Monk 1, Dragon Disciple 3), as released with the PCGen records: Bloodrage holds the bloodrage and lists +4, +4, +2 and −2 by its 4 bloodrager levels and Blood Sanctuary +2 on each save; picked, the scores feed every number', async () => {
    // As released (fix r1): the PCGen records bring the Dragon Disciple,
    // which does not replace Bloodrage. The release holds 7's Scaled Fist
    // back (Product Identity on its description), so no released build
    // selects it; a Monk archetype could not replace Bloodrage either.
    const levels = [
      [keys.bloodrager, 4],
      [keys.monk, 1],
      [keys.dragonDisciple, 3],
    ] as const;
    const hitDice = levels.reduce((sum, [, count]) => sum + count, 0);
    const seven = await partyCharacter('7', {
      scores: caseScores,
      levels,
    });
    const sheet = await seven.read();
    expect(countingKeys(sheet)).toContain(keys.bloodrage);
    const { calculated } = sheet;
    // "+4 morale bonus to his Strength and Constitution and a +2 morale
    // bonus on Will saving throws ... –2 penalty to Armor Class" (Advanced
    // Class Guide p. 15): Greater Bloodrage at 11th bloodrager level only
    // (p. 16), so the Dragon Disciple levels add nothing here.
    expect(ragerLines(calculated, keys.bloodrage)).toEqual(
      ragerExpected(4, 2, bloodraging),
    );
    expect(saveLines(calculated, keys.bloodSanctuary)).toEqual(
      onEachSave(2, sanctuary),
    );
    expectNotApplied(calculated, keys.bloodrage);
    expectNotApplied(calculated, keys.bloodSanctuary);
    const ordinary = statisticsOf(calculated);
    // Bloodraging: Strength and Constitution 4 higher; Constitution 14 + any
    // item or race bonus is even, so +2 to its modifier: hit points +2 a
    // Hit Die ("2 hit points per Hit Dice", p. 15), Fortitude +2; Will +2
    // morale; CMB +2 (Strength); AC and touch −2; CMD +2 −2.
    const picked = statisticsOf(
      inSituation(sheet, keys.bloodrage, bloodraging),
    );
    expect(picked).toEqual({
      ...ordinary,
      strength: ordinary.strength + 4,
      constitution: ordinary.constitution + 4,
      hp: ordinary.hp + 2 * hitDice,
      ac: ordinary.ac - 2,
      touchAc: ordinary.touchAc - 2,
      cmb: ordinary.cmb + 2,
      fortitude: ordinary.fortitude + 2,
      will: ordinary.will + 2,
    });
    expect(labelOf(sheet, keys.bloodrage)).toEqual(DRAFTED_LABEL);
    expect(labelOf(sheet, keys.bloodSanctuary)).toEqual(DRAFTED_LABEL);
  });

  test('character 3 (Aasimar Cleric 8): the Aasimar’s Daylight is 1 use a day', async () => {
    const three = await partyCharacter('3', {
      scores: caseScores,
      levels: [[keys.cleric, 8]],
    });
    const sheet = await three.read();
    // "Aasimars can use daylight once per day as a spell-like ability"
    // (Bestiary p. 7; Advanced Race Guide p. 86).
    const daylight = sheet.calculated.dailyMaxima.filter(({ sources }) =>
      sources.some(({ name }) =>
        name.startsWith('Spell-Like Ability (Aasimar)'),
      ),
    );
    expect(daylight.map(({ value, unit }) => `${value} ${unit}`)).toEqual([
      '1 uses',
    ]);
    // The trait is outside the launch inventory, as before; the drafted
    // record adds its own reason.
    expect(labelOf(sheet, keys.daylight)).toEqual({
      state: 'unverified',
      reasons: ['outside the launch inventory', 'curation record not reviewed'],
    });
  });
});
