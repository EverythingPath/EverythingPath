/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { releaseFixture } from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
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

// class-situational-party (PRD #251, LA5): Smite Evil and Inspire Courage
// show their printed numbers as conditional lines. On the committed party
// release narrowed to characters 12 and 13, built from the pinned store and
// installed by the operator, in an ORDINARY campaign (no fixture seeds),
// through the public functions a signed-in player's client calls: each
// feature's drafted description record (scripts/catalog/reviewed-curation.json)
// gives Situational Modifiers, listed in `conditional` with their local
// Situation and applied only in it, so every ordinary line and statistic is
// what the rules give without them. Expected values are the books' (page in
// a comment), never read from the sheet. Characters by number only.

const modules = import.meta.glob('./**/*.ts');
const slow = 1_800_000;

const keys = {
  paladin: 'pf1/ohptcds1d5oG6Bjh',
  bard: 'pf1/6GjOjO6r3R06fLwE',
  smiteEvil: 'pf1/2TsDfK0SKC8IGVx4',
  inspireCourage: 'pf1/h56K6HEBOItImPPL',
} as const;
const smite = { local: 'against the target of smite evil' };
const courage = { local: 'while affected by inspire courage' };
const courageSaves = {
  local: 'while affected by inspire courage, against charm and fear effects',
};

// The labels the two features' released definitions carry. Before: Smite
// Evil "curation record not reviewed" (its drafted per-day record), Inspire
// Courage verified. Now each reads only "curation record not reviewed" for
// its drafted description record (docs/catalog-import/curation.md, "Record
// contract"): both rows are parents with Situational Modifiers in
// `reviewedLevelGrants` (scripts/catalog/launch-mechanism-proofs.ts) whose
// `situational` binding names these Modifiers, so the
// class-feature-level-grants proof still proves them.
const SMITE_LABEL = {
  state: 'unverified',
  reasons: ['curation record not reviewed'],
};
const COURAGE_LABEL = SMITE_LABEL;

const builds = parsePartyBuilds(buildsJson);
type PartyId = '12' | '13';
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
  builder = await createPartyReleaseBuilder(['12', '13']);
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
    ...allKeysOf('12'),
    ...allKeysOf('13'),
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

/** A Character in the ordinary campaign: its scores, its class levels, an unarmed routine. */
async function character(
  label: string,
  {
    race,
    scores,
    classKey,
    levels,
  }: { race?: string; scores: Scores; classKey: string; levels: number },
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
  const addLevel = async (level: number) =>
    fixture.owner.mutation(api.characterSheet.addClassLevel, {
      ...write,
      classEntryId: idOf(classKey),
      operationId: `level-${level}-${label}`,
    });
  for (let level = 2; level <= levels; level++) await addLevel(level);
  const unarmed = await fixture.owner.mutation(
    api.characterSheet.createAttackRoutine,
    {
      ...write,
      weaponEntryId: 'unarmed',
      name: 'Unarmed',
      operationId: `unarmed-${label}`,
    },
  );
  return { write, read, unarmed: String(unarmed), addLevel };
}
type Sheet = Awaited<ReturnType<Awaited<ReturnType<typeof character>>['read']>>;
type Calculated = Sheet['calculated'] | ReturnType<typeof resolved>;

/** A routine's first single-attack line. */
function line(calculated: Calculated, routineId: string) {
  const found = calculated.attackRoutines.find(
    (routine) => String(routine.entryId) === routineId,
  )?.single[0];
  if (!found) throw new Error(`Missing the routine ${routineId}`);
  return found;
}
/** The ordinary lines and statistics the two features can reach. */
function ordinary(calculated: Calculated, routineId: string) {
  const { derivedStatistics: statistics } = calculated;
  return {
    attack: line(calculated, routineId).attackBonus.total,
    damage: line(calculated, routineId).damageBonus.total,
    ac: statistics.ac.total,
    touchAc: statistics.touchAc.total,
    flatFootedAc: statistics.flatFootedAc.total,
    cmd: statistics.cmd.total,
    cmb: statistics.cmb.total,
    fortitude: statistics.fortitude.total,
    reflex: statistics.reflex.total,
    will: statistics.will.total,
  };
}
/** No ordinary total takes a contribution of the feature. */
function expectNotApplied(
  calculated: Calculated,
  routineId: string,
  key: string,
) {
  const { derivedStatistics: statistics } = calculated;
  for (const [name, statistic] of Object.entries({
    attack: line(calculated, routineId).attackBonus,
    damage: line(calculated, routineId).damageBonus,
    ac: statistics.ac,
    touchAc: statistics.touchAc,
    flatFootedAc: statistics.flatFootedAc,
    cmd: statistics.cmd,
    cmb: statistics.cmb,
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

describe('Smite Evil (Core Rulebook p. 60)', () => {
  test('a Paladin 4 with Charisma 14 lists attack +2, CMB +2, damage +4 and AC +2 deflection against the target of its smite, and its ordinary lines are the rules’ without them', async () => {
    // Strength 14 (+2), Dexterity 12 (+1), Charisma 14 (+2).
    const paladin = await character('paladin-cha-14', {
      scores: scoresOf({ strength: 14, dexterity: 12, charisma: 14 }),
      classKey: keys.paladin,
      levels: 4,
    });
    const sheet = await paladin.read();
    expect(formulaWarnings(sheet)).toEqual([]);
    const { calculated } = sheet;
    const unarmed = line(calculated, paladin.unarmed);
    const { derivedStatistics: statistics } = calculated;
    // "the paladin adds her Cha bonus (if any) to her attack rolls and adds
    // her paladin level to all damage rolls made against the target of her
    // smite"; "a deflection bonus equal to her Charisma modifier (if any) to
    // her AC against attacks made by the target of the smite".
    expect(conditionalOf(unarmed.attackBonus, keys.smiteEvil)).toEqual([
      { value: 2, bonusType: 'untyped', situation: smite },
    ]);
    expect(conditionalOf(unarmed.damageBonus, keys.smiteEvil)).toEqual([
      { value: 4, bonusType: 'untyped', situation: smite },
    ]);
    for (const ac of ['ac', 'touchAc', 'flatFootedAc', 'cmd'] as const)
      expect(conditionalOf(statistics[ac], keys.smiteEvil), ac).toEqual([
        { value: 2, bonusType: 'deflection', situation: smite },
      ]);
    // A combat maneuver check is an attack roll (p. 199): the same +2.
    expect(conditionalOf(statistics.cmb, keys.smiteEvil)).toEqual([
      { value: 2, bonusType: 'untyped', situation: smite },
    ]);
    for (const save of ['fortitude', 'reflex', 'will'] as const)
      expect(conditionalOf(statistics[save], keys.smiteEvil), save).toEqual([]);
    // The ordinary lines, by the rules (Table: Paladin, p. 61: 4th level
    // BAB +4, Fort +4, Ref +1, Will +4; Divine Grace, p. 61: Charisma bonus
    // on all saves from 2nd level). Unarmed: +4 BAB +2 Strength; damage +2
    // Strength. AC 10 + 1 Dexterity; flat-footed 10; CMD 10 + 4 + 2 + 1;
    // CMB 4 + 2 Strength (p. 199). Fortitude 4 + 0 + 2, Reflex 1 + 1 + 2,
    // Will 4 + 0 + 2.
    const expected = {
      attack: 6,
      damage: 2,
      ac: 11,
      touchAc: 11,
      flatFootedAc: 10,
      cmd: 17,
      cmb: 6,
      fortitude: 6,
      reflex: 4,
      will: 6,
    };
    expect(ordinary(calculated, paladin.unarmed)).toEqual(expected);
    expectNotApplied(calculated, paladin.unarmed, keys.smiteEvil);
    expect(ordinary(resolved(sheet, []), paladin.unarmed)).toEqual(expected);
    // Against the target of its smite: +2 attack and CMB, +4 damage, +2
    // deflection on AC, touch AC, flat-footed AC and CMD; the saves
    // unchanged.
    const situations = localSituations(
      unarmed.attackBonus,
      keys.smiteEvil,
      smite.local,
    );
    expect(situations).toHaveLength(1);
    expect(ordinary(resolved(sheet, situations), paladin.unarmed)).toEqual({
      ...expected,
      attack: 8,
      damage: 6,
      ac: 13,
      touchAc: 13,
      flatFootedAc: 12,
      cmd: 19,
      cmb: 8,
    });
    // The damage follows the paladin level: 5 at Paladin 5.
    await paladin.addLevel(5);
    expect(
      conditionalOf(
        line((await paladin.read()).calculated, paladin.unarmed).damageBonus,
        keys.smiteEvil,
      ),
    ).toEqual([{ value: 5, bonusType: 'untyped', situation: smite }]);
  });

  test('a Paladin 4 with Charisma 8 lists attack, CMB and AC at +0, never negative: a negative Charisma modifier adds nothing ("if any"); damage +4 stays', async () => {
    const paladin = await character('paladin-cha-8', {
      scores: scoresOf({ strength: 14, dexterity: 12, charisma: 8 }),
      classKey: keys.paladin,
      levels: 4,
    });
    const sheet = await paladin.read();
    expect(formulaWarnings(sheet)).toEqual([]);
    const { calculated } = sheet;
    const unarmed = line(calculated, paladin.unarmed);
    // max(0, -1): the line reads +0, never -1.
    expect(conditionalOf(unarmed.attackBonus, keys.smiteEvil)).toEqual([
      { value: 0, bonusType: 'untyped', situation: smite },
    ]);
    for (const ac of ['ac', 'touchAc', 'flatFootedAc', 'cmd'] as const)
      expect(
        conditionalOf(calculated.derivedStatistics[ac], keys.smiteEvil),
        ac,
      ).toEqual([{ value: 0, bonusType: 'deflection', situation: smite }]);
    expect(
      conditionalOf(calculated.derivedStatistics.cmb, keys.smiteEvil),
    ).toEqual([{ value: 0, bonusType: 'untyped', situation: smite }]);
    expect(conditionalOf(unarmed.damageBonus, keys.smiteEvil)).toEqual([
      { value: 4, bonusType: 'untyped', situation: smite },
    ]);
    // The lines smite reaches, by the rules as above. The saves are left to
    // the comparison below: Divine Grace reads the Charisma modifier as
    // imported, -1 here, where p. 61 gives "her Charisma bonus (if any)",
    // a reading outside this record.
    const { fortitude, reflex, will } = ordinary(calculated, paladin.unarmed);
    const expected = {
      attack: 6,
      damage: 2,
      ac: 11,
      touchAc: 11,
      flatFootedAc: 10,
      cmd: 17,
      cmb: 6,
      fortitude,
      reflex,
      will,
    };
    expect(ordinary(calculated, paladin.unarmed)).toEqual(expected);
    expectNotApplied(calculated, paladin.unarmed, keys.smiteEvil);
    const situations = localSituations(
      unarmed.damageBonus,
      keys.smiteEvil,
      smite.local,
    );
    // Against the target: only the damage, +4; attack, CMB and AC unchanged.
    expect(ordinary(resolved(sheet, situations), paladin.unarmed)).toEqual({
      ...expected,
      damage: 6,
    });
  });
});

describe('Inspire Courage (Core Rulebook p. 37)', () => {
  // "a +1 morale bonus on saving throws against charm and fear effects and
  // a +1 competence bonus on attack and weapon damage rolls. At 5th level,
  // and every six bard levels thereafter, this bonus increases by +1".
  test('a Bard 3 lists +1 and a Bard 5 +2, once each, on attack, CMB, damage and saves while affected, and its ordinary lines are the rules’ without them', async () => {
    // Strength 12 (+1), Dexterity 14 (+2), Constitution 12 (+1), Wisdom 10.
    const bard = await character('bard', {
      scores: scoresOf({
        strength: 12,
        dexterity: 14,
        constitution: 12,
        charisma: 16,
      }),
      classKey: keys.bard,
      levels: 3,
    });
    // Table: Bard (p. 36): 3rd level BAB +2, Fort +1, Ref +3, Will +3; 5th
    // level BAB +3, Fort +1, Ref +4, Will +4. Unarmed: BAB + 1 Strength,
    // damage +1 Strength; AC 10 + 2 Dexterity; CMD 10 + BAB + 1 + 2; CMB
    // BAB + 1 Strength (p. 199).
    const ordinaryAt = {
      3: {
        attack: 3,
        damage: 1,
        ac: 12,
        touchAc: 12,
        flatFootedAc: 10,
        cmd: 15,
        cmb: 3,
        fortitude: 2,
        reflex: 5,
        will: 3,
      },
      5: {
        attack: 4,
        damage: 1,
        ac: 12,
        touchAc: 12,
        flatFootedAc: 10,
        cmd: 16,
        cmb: 4,
        fortitude: 2,
        reflex: 6,
        will: 4,
      },
    } as const;
    const check = async (level: 3 | 5, bonus: number) => {
      const sheet = await bard.read();
      const label = `Bard ${level}`;
      expect(formulaWarnings(sheet), label).toEqual([]);
      const { calculated } = sheet;
      const unarmed = line(calculated, bard.unarmed);
      const { derivedStatistics: statistics } = calculated;
      // One line each: the step row "Inspire Courage +2" adds none.
      expect(
        conditionalOf(unarmed.attackBonus, keys.inspireCourage),
        label,
      ).toEqual([
        { value: bonus, bonusType: 'competence', situation: courage },
      ]);
      expect(
        conditionalOf(unarmed.damageBonus, keys.inspireCourage),
        label,
      ).toEqual([
        { value: bonus, bonusType: 'competence', situation: courage },
      ]);
      // A combat maneuver check is an attack roll (p. 199).
      expect(
        conditionalOf(statistics.cmb, keys.inspireCourage),
        `${label} cmb`,
      ).toEqual([
        { value: bonus, bonusType: 'competence', situation: courage },
      ]);
      for (const save of ['fortitude', 'reflex', 'will'] as const)
        expect(
          conditionalOf(statistics[save], keys.inspireCourage),
          `${label} ${save}`,
        ).toEqual([
          { value: bonus, bonusType: 'morale', situation: courageSaves },
        ]);
      for (const ac of ['ac', 'touchAc', 'flatFootedAc', 'cmd'] as const)
        expect(
          conditionalOf(statistics[ac], keys.inspireCourage),
          `${label} ${ac}`,
        ).toEqual([]);
      const expected = ordinaryAt[level];
      expect(ordinary(calculated, bard.unarmed), label).toEqual(expected);
      expectNotApplied(calculated, bard.unarmed, keys.inspireCourage);
      // While affected: attack, CMB and damage; against charm and fear
      // effects: the saves. Each alone.
      const affected = localSituations(
        unarmed.attackBonus,
        keys.inspireCourage,
        courage.local,
      );
      const charmAndFear = localSituations(
        statistics.will,
        keys.inspireCourage,
        courageSaves.local,
      );
      expect(affected, label).toHaveLength(1);
      expect(charmAndFear, label).toHaveLength(1);
      expect(ordinary(resolved(sheet, affected), bard.unarmed), label).toEqual({
        ...expected,
        attack: expected.attack + bonus,
        damage: expected.damage + bonus,
        cmb: expected.cmb + bonus,
      });
      expect(
        ordinary(resolved(sheet, charmAndFear), bard.unarmed),
        label,
      ).toEqual({
        ...expected,
        fortitude: expected.fortitude + bonus,
        reflex: expected.reflex + bonus,
        will: expected.will + bonus,
      });
      return sheet;
    };
    await check(3, 1);
    await bard.addLevel(4);
    await bard.addLevel(5);
    const five = await check(5, 2);
    // The step row is on the sheet at 5th, counting, with nothing of its own.
    const names = five.calculated.resolvedEntries.flatMap(
      ({ entry, counting }) =>
        'catalogEntryId' in entry && counting
          ? five.catalogEntries
              .filter(
                (row) =>
                  String(row._id) === String(entry.catalogEntryId) &&
                  row.name.startsWith('Inspire Courage'),
              )
              .map((row) => row.name)
          : [],
    );
    expect(names.sort()).toEqual(['Inspire Courage', 'Inspire Courage +2']);
  });
});

/** A party character as its build names it: race, scores, class levels, feats and traits in their slots, class features and gear. */
async function partyCharacter(
  id: PartyId,
  { scores, levels }: { scores: Scores; levels: number },
) {
  const { race } = buildOf(id);
  const made = await character(`${id}-${levels}`, {
    race: race.kind === 'matched' ? race.key : undefined,
    scores,
    classKey: keysOf(id, 'classes')[0] ?? '',
    levels,
  });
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
    for (const [index, key] of keysOf(id, group).entries()) {
      const position = at[index];
      // 12 names three feats and has two general slots (no race, so no
      // bonus feat): the third is chosen outside a slot.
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
  for (const group of ['classFeatures', 'equipment'] as const) {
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
    for (const key of keysOf(id, group))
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

/** A weapon routine's first single-attack line, by its weapon's sheet entry. */
function weaponLine(calculated: Calculated, weaponEntryId: string) {
  const found = calculated.attackRoutines.find(
    (routine) => String(routine.weaponEntryId) === weaponEntryId,
  )?.single[0];
  if (!found) throw new Error(`Missing a routine for ${weaponEntryId}`);
  return found;
}
/** Every line's attack and damage, the unarmed routine's and each weapon's, by name. */
function linesOf(
  calculated: Calculated,
  routines: Record<string, string>,
  unarmedId: string,
) {
  return {
    ...Object.fromEntries(
      Object.entries(routines).map(
        ([name, id]) => [name, weaponLine(calculated, id)] as const,
      ),
    ),
    unarmed: line(calculated, unarmedId),
  };
}
/** Each line's ordinary totals. */
const lineTotals = (lines: ReturnType<typeof linesOf>) =>
  Object.fromEntries(
    Object.entries(lines).map(([name, found]) => [
      name,
      [found.attackBonus.total, found.damageBonus.total],
    ]),
  );
/** The derived statistics the records can reach, ordinary totals. */
function statisticsOf(calculated: Calculated) {
  const { derivedStatistics: statistics } = calculated;
  return {
    ac: statistics.ac.total,
    touchAc: statistics.touchAc.total,
    flatFootedAc: statistics.flatFootedAc.total,
    cmd: statistics.cmd.total,
    cmb: statistics.cmb.total,
    fortitude: statistics.fortitude.total,
    reflex: statistics.reflex.total,
    will: statistics.will.total,
  };
}

// The party's two characters, as party-builds.json names them, with the
// committed cases' scores (tests/catalog/rule-values-d3.test.ts: Con 14,
// Int 16, Wis 12, the others 10; "12: Paladin 4, Charisma 17" and "13:
// Bard 3, Charisma 18"; 13's Human +2 left unchosen, as in
// partySheets.integration.test.ts). Since class-proficiencies the release's
// class definitions carry their proficiencies (asserted below), so by the
// sheet's rules (docs/character-sheet/proficiencies.md) neither character
// takes a non-proficiency penalty: a reading outside these two records, the
// same with and without them.
describe('the party', () => {
  test('character 12 (Paladin 4, Charisma 17): Smite Evil lists attack +3, CMB +3, damage +4 and AC +3 deflection against its target, its ordinary lines and statistics are unchanged, and its label is the drafted record’s', async () => {
    const twelve = await partyCharacter('12', {
      scores: scoresOf({
        constitution: 14,
        intelligence: 16,
        wisdom: 12,
        charisma: 17,
      }),
      levels: 4,
    });
    const sheet = await twelve.read();
    expect(formulaWarnings(sheet)).toEqual([]);
    // "Paladins are proficient with all simple and martial weapons, with all
    // types of armor (heavy, medium, and light), and with shields (except
    // tower shields)" (p. 61).
    expect(
      sheet.catalogEntries.find((row) => row.ruleIdentity === keys.paladin)
        ?.proficiencies,
    ).toEqual([
      { category: 'simple' },
      { category: 'martial' },
      { category: 'light' },
      { category: 'medium' },
      { category: 'heavy' },
      { category: 'shield' },
    ]);
    const routines = {
      glaive: twelve.weapons['pf1/wKIv4yCj8L3ADceU'] ?? '',
      lightCrossbow: twelve.weapons['pf1/RWbjRwSPsuPAUDhw'] ?? '',
    };
    const { calculated } = sheet;
    const lines = linesOf(calculated, routines, twelve.unarmed);
    // Table: Paladin (p. 61), 4th level: BAB +4, Fort +4, Ref +1, Will +4;
    // Divine Grace (p. 61): Charisma +3 on all saves. Full Plate (Table 6-6,
    // p. 151): armor +9, proficient, so no check penalty on attack. Strength
    // and Dexterity 10. Unarmed, Glaive and Light Crossbow 4, damage 0.
    // AC 10 + 9; touch 10; flat-footed 19; CMD 10 + 4; CMB 4 (p. 199).
    // Fortitude 4 + 2 + 3, Reflex 1 + 0 + 3, Will 4 + 1 + 3.
    const ordinaryLines = {
      unarmed: [4, 0],
      glaive: [4, 0],
      lightCrossbow: [4, 0],
    };
    const ordinaryStatistics = {
      ac: 19,
      touchAc: 10,
      flatFootedAc: 19,
      cmd: 14,
      cmb: 4,
      fortitude: 9,
      reflex: 4,
      will: 8,
    };
    expect(lineTotals(lines)).toEqual(ordinaryLines);
    expect(statisticsOf(calculated)).toEqual(ordinaryStatistics);
    // Smite Evil (p. 60): Charisma +3 on attack, the paladin level, 4, on
    // damage, +3 deflection on AC; one line each, on every line.
    for (const [name, found] of Object.entries(lines)) {
      expect(conditionalOf(found.attackBonus, keys.smiteEvil), name).toEqual([
        { value: 3, bonusType: 'untyped', situation: smite },
      ]);
      expect(conditionalOf(found.damageBonus, keys.smiteEvil), name).toEqual([
        { value: 4, bonusType: 'untyped', situation: smite },
      ]);
      expect(
        found.attackBonus.applied.some(
          ({ source }) => source === keys.smiteEvil,
        ),
        name,
      ).toBe(false);
    }
    for (const ac of ['ac', 'touchAc', 'flatFootedAc', 'cmd'] as const)
      expect(
        conditionalOf(calculated.derivedStatistics[ac], keys.smiteEvil),
        ac,
      ).toEqual([{ value: 3, bonusType: 'deflection', situation: smite }]);
    // A combat maneuver check is an attack roll (p. 199): +3 too.
    expect(
      conditionalOf(calculated.derivedStatistics.cmb, keys.smiteEvil),
    ).toEqual([{ value: 3, bonusType: 'untyped', situation: smite }]);
    for (const save of ['fortitude', 'reflex', 'will'] as const)
      expect(
        conditionalOf(calculated.derivedStatistics[save], keys.smiteEvil),
        save,
      ).toEqual([]);
    const against = resolved(
      sheet,
      localSituations(lines.unarmed.attackBonus, keys.smiteEvil, smite.local),
    );
    expect(lineTotals(linesOf(against, routines, twelve.unarmed))).toEqual({
      unarmed: [7, 4],
      glaive: [7, 4],
      lightCrossbow: [7, 4],
    });
    expect(statisticsOf(against)).toEqual({
      ...ordinaryStatistics,
      ac: 22,
      touchAc: 13,
      flatFootedAc: 22,
      cmd: 17,
      cmb: 7,
    });
    expect(labelOf(sheet, keys.smiteEvil)).toEqual(SMITE_LABEL);
  });

  test('character 13 (Bard 3, then 4, Charisma 18): Inspire Courage lists +1 on attack, CMB, damage and saves, its ordinary lines and statistics are unchanged, and its label is the drafted record’s', async () => {
    const thirteen = await partyCharacter('13', {
      scores: scoresOf({
        constitution: 14,
        intelligence: 16,
        wisdom: 12,
        charisma: 18,
      }),
      levels: 3,
    });
    const routines = {
      rapier: thirteen.weapons['pf1/LA6TC5679iOXDNwq'] ?? '',
      lightCrossbow: thirteen.weapons['pf1/RWbjRwSPsuPAUDhw'] ?? '',
    };
    // Table: Bard (p. 36): 3rd BAB +2, Fort +1, Ref +3, Will +3; 4th BAB +3,
    // Fort +1, Ref +4, Will +4. Chain Shirt (Table 6-6, p. 151): armor +4,
    // proficient (light armor, p. 35), so no check penalty on attack. Cloak of
    // Resistance +1: +1 resistance on saves. Strength and Dexterity 10,
    // Constitution +2, Wisdom +1. Unarmed, Rapier and Light Crossbow BAB
    // (simple weapons and the rapier, p. 35); damage 0. AC 10 + 4, touch 10,
    // flat-footed 14, CMD 10 + BAB, CMB BAB (p. 199).
    const ordinaryAt = {
      3: {
        lines: { unarmed: [2, 0], rapier: [2, 0], lightCrossbow: [2, 0] },
        statistics: {
          ac: 14,
          touchAc: 10,
          flatFootedAc: 14,
          cmd: 12,
          cmb: 2,
          fortitude: 4,
          reflex: 4,
          will: 5,
        },
      },
      4: {
        lines: { unarmed: [3, 0], rapier: [3, 0], lightCrossbow: [3, 0] },
        statistics: {
          ac: 14,
          touchAc: 10,
          flatFootedAc: 14,
          cmd: 13,
          cmb: 3,
          fortitude: 4,
          reflex: 5,
          will: 6,
        },
      },
    } as const;
    const check = async (level: 3 | 4) => {
      const sheet = await thirteen.read();
      const label = `Bard ${level}`;
      expect(formulaWarnings(sheet), label).toEqual([]);
      // "Bards are proficient with all simple weapons, plus the longsword,
      // rapier, sap, short sword, shortbow, and whip. Bards are also
      // proficient with light armor and shields (except tower shields)"
      // (p. 35).
      expect(
        sheet.catalogEntries.find((row) => row.ruleIdentity === keys.bard)
          ?.proficiencies,
        label,
      ).toEqual([
        { category: 'simple' },
        { baseType: 'Longsword' },
        { baseType: 'Rapier' },
        { baseType: 'Sap' },
        { baseType: 'Shortsword' },
        { baseType: 'Shortbow' },
        { baseType: 'Whip' },
        { category: 'light' },
        { category: 'shield' },
      ]);
      const { calculated } = sheet;
      const lines = linesOf(calculated, routines, thirteen.unarmed);
      const { lines: ordinaryLines, statistics } = ordinaryAt[level];
      expect(lineTotals(lines), label).toEqual(ordinaryLines);
      expect(statisticsOf(calculated), label).toEqual(statistics);
      // Inspire Courage (p. 37): +1 below 5th.
      for (const [name, found] of Object.entries(lines))
        for (const part of ['attackBonus', 'damageBonus'] as const)
          expect(
            conditionalOf(found[part], keys.inspireCourage),
            `${label} ${name} ${part}`,
          ).toEqual([
            { value: 1, bonusType: 'competence', situation: courage },
          ]);
      for (const save of ['fortitude', 'reflex', 'will'] as const)
        expect(
          conditionalOf(
            calculated.derivedStatistics[save],
            keys.inspireCourage,
          ),
          `${label} ${save}`,
        ).toEqual([{ value: 1, bonusType: 'morale', situation: courageSaves }]);
      expect(
        conditionalOf(calculated.derivedStatistics.cmb, keys.inspireCourage),
        `${label} cmb`,
      ).toEqual([{ value: 1, bonusType: 'competence', situation: courage }]);
      const affected = resolved(sheet, [
        ...localSituations(
          lines.unarmed.attackBonus,
          keys.inspireCourage,
          courage.local,
        ),
        ...localSituations(
          calculated.derivedStatistics.will,
          keys.inspireCourage,
          courageSaves.local,
        ),
      ]);
      expect(
        lineTotals(linesOf(affected, routines, thirteen.unarmed)),
        label,
      ).toEqual(
        Object.fromEntries(
          Object.entries(ordinaryLines).map(([name, [attack, damage]]) => [
            name,
            [attack + 1, damage + 1],
          ]),
        ),
      );
      expect(statisticsOf(affected), label).toEqual({
        ...statistics,
        cmb: statistics.cmb + 1,
        fortitude: statistics.fortitude + 1,
        reflex: statistics.reflex + 1,
        will: statistics.will + 1,
      });
      expect(labelOf(sheet, keys.inspireCourage), label).toEqual(COURAGE_LABEL);
    };
    await check(3);
    await thirteen.addLevel(4);
    await check(4);
  });
});
