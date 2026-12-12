/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { releaseFixture } from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { selectCharacterAuthority } from '../tests/character-authority';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import { pcgen716IdentityFiles } from '../tests/fixtures/pcgen-file-lists/identity-files';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';

// uncanny-dodge (PRD #251, LA1): a Character with an active Uncanny Dodge
// "cannot be caught flat-footed" and keeps its Dexterity bonus to AC
// (Barbarian, PRD coreRulebook/classes/barbarian.html:414; Bloodrager,
// advancedClassGuide/classes/bloodrager.html:453), so its flat-footed AC
// keeps Dexterity and its flat-footed CMD keeps Dexterity ("A flat-footed
// creature does not add its Dexterity bonus to its CMD", CRB p. 199). On the
// committed party release narrowed to characters 4, 7 and 10, built with the
// pinned #716 PCGen files (so the Mad Dog and the Dragon Disciple are
// released) and installed by the operator, in an ORDINARY campaign (no
// fixture seeds), through the public functions a signed-in player's client
// calls. The builds record no scores, so each case sets them: Constitution 14,
// Intelligence 16, Wisdom 12, Charisma 18 (the committed party cases',
// partySituationRecords.integration.test.ts) and Dexterity 14 (+2), so that
// Dexterity shows. Expected values are the books' arithmetic, never read from
// the sheet. Characters by number only.

const modules = import.meta.glob('./**/*.ts');
const slow = 1_800_000;

const keys = {
  orc: 'pf1/JOuAdPAOTat7d5v6',
  tiefling: 'pf1/nVjKDLZSRONzYm8f',
  human: 'pf1/e6IaBxKgMxy1yKlr',
  barbarian: 'pf1/g3pq7xWWdUVYw6ai',
  bloodrager: 'pf1/E27lMw9YNOAjS009',
  monk: 'pf1/W8dxwZ1CZiwLKsqr',
  dragonDisciple: 'everythingpath/dragon-disciple',
  madDog: 'everythingpath/barbarian-mad-dog',
  uncannyDodge: 'pf1/7WaQxnVaaoL4AGr8',
} as const;
const scores = {
  strength: 10,
  dexterity: 14,
  constitution: 14,
  intelligence: 16,
  wisdom: 12,
  charisma: 18,
};

let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>> | undefined;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
let campaignId: Id<'campaign'>;
let released: Map<string, Id<'catalogEntry'>>;
beforeAll(async () => {
  builder = await createPartyReleaseBuilder(['4', '7', '10'], {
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
  released = new Map(
    await fixture.t.run(async (ctx) => {
      const pairs: [string, Id<'catalogEntry'>][] = [];
      for (const key of Object.values(keys)) {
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

/** A Character in the ordinary campaign: its race, the case's scores and its class levels in order. */
async function character(
  label: string,
  {
    race,
    levels,
  }: {
    race: string;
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
  for (const [classKey, count] of levels)
    for (let index = 0; index < count; index++) {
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
    }
  return { write, read };
}
type Sheet = Awaited<ReturnType<Awaited<ReturnType<typeof character>>['read']>>;

/** The AC and CMD lines' totals. */
function defensesOf({ calculated }: Sheet) {
  const statistics = calculated.derivedStatistics;
  return {
    ac: statistics.ac.total,
    touchAc: statistics.touchAc.total,
    flatFootedAc: statistics.flatFootedAc.total,
    cmd: statistics.cmd.total,
    flatFootedCmd: statistics.flatFootedCmd.total,
  };
}
/** The Dexterity line on the flat-footed AC and CMD, by value. */
function flatFootedDexterity({ calculated }: Sheet) {
  const statistics = calculated.derivedStatistics;
  const dexterity = (
    applied: readonly { sheetEntryId: string; value: number }[],
  ) =>
    applied
      .filter(({ sheetEntryId }) => sheetEntryId === 'builtin:dexterity')
      .map(({ value }) => value);
  return {
    flatFootedAc: dexterity(statistics.flatFootedAc.applied),
    flatFootedCmd: dexterity(statistics.flatFootedCmd.applied),
  };
}
/** Each Uncanny Dodge row of the sheet: whether it is dormant and whether it counts. */
function uncannyDodgeRows(sheet: Sheet) {
  return sheet.calculated.resolvedEntries.flatMap(
    ({ entry, dormant, counting }) =>
      'catalogEntryId' in entry &&
      sheet.catalogEntries.some(
        (row) =>
          String(row._id) === String(entry.catalogEntryId) &&
          row.ruleIdentity === keys.uncannyDodge,
      )
        ? [{ dormant, counting }]
        : [],
  );
}

describe('the party', () => {
  test('character 10 (Human Bloodrager 4) keeps Dexterity on the flat-footed AC and CMD', async () => {
    const ten = await character('10', {
      race: keys.human,
      levels: [[keys.bloodrager, 4]],
    });
    const sheet = await ten.read();
    expect(uncannyDodgeRows(sheet)).toEqual([
      { dormant: false, counting: true },
    ]);
    // Human, its +2 unchosen: Dexterity 14 (+2), Strength 10. Table:
    // Bloodrager (bloodrager.html:376-379), 4th: BAB +4; Uncanny Dodge at 2nd
    // (:453). AC 10 + 2, flat-footed too; CMD 10 + 4 + 0 + 2, flat-footed
    // too.
    expect(defensesOf(sheet)).toEqual({
      ac: 12,
      touchAc: 12,
      flatFootedAc: 12,
      cmd: 16,
      flatFootedCmd: 16,
    });
    expect(flatFootedDexterity(sheet)).toEqual({
      flatFootedAc: [2],
      flatFootedCmd: [2],
    });
  });

  test('character 7 (Tiefling Bloodrager 4, Monk 1, Dragon Disciple 3) keeps Dexterity on the flat-footed AC and CMD', async () => {
    const seven = await character('7', {
      race: keys.tiefling,
      levels: [
        [keys.bloodrager, 4],
        [keys.monk, 1],
        [keys.dragonDisciple, 3],
      ],
    });
    const sheet = await seven.read();
    expect(uncannyDodgeRows(sheet)).toEqual([
      { dormant: false, counting: true },
    ]);
    // Tiefling: +2 Dexterity (advancedRaceGuide/featuredRaces/
    // tieflings.html:358): Dexterity 16 (+3). BAB: Bloodrager 4 +4, Monk 1
    // +0, Dragon Disciple 3 +2 (the #716 table, characterSheetDragonDisciple
    // 716.integration.test.ts): +6. Monk AC Bonus: Wisdom 12 (+1) to AC and
    // CMD, unarmored (coreRulebook/classes/monk.html:383). Natural Armor
    // Increase +1 from Dragon Disciple 1st (dragonDisciple.html:363); Ability
    // Boost, Strength +2 from Dragon Disciple 2nd (:364): Strength 12 (+1).
    // AC 10 + 3 + 1 + 1, touch without the natural armor; flat-footed keeps
    // Dexterity: 15. CMD 10 + 6 + 1 + 3 + 1, flat-footed too.
    expect(defensesOf(sheet)).toEqual({
      ac: 15,
      touchAc: 14,
      flatFootedAc: 15,
      cmd: 21,
      flatFootedCmd: 21,
    });
    expect(flatFootedDexterity(sheet)).toEqual({
      flatFootedAc: [3],
      flatFootedCmd: [3],
    });
  });

  test('character 4 (Orc Barbarian 8, Mad Dog) has no Uncanny Dodge, so its flat-footed lines lose Dexterity; without the archetype they keep it', async () => {
    const four = await character('4', {
      race: keys.orc,
      levels: [[keys.barbarian, 8]],
    });
    await fixture.owner.mutation(api.characterSheet.setArchetypeSelected, {
      ...four.write,
      classEntryId: idOf(keys.barbarian),
      catalogEntryId: idOf(keys.madDog),
      selected: true,
      operationId: 'mad-dog-4',
    });
    const sheet = await four.read();
    // Mad Dog's Pack Tactics "replaces uncanny dodge" (Animal Archive p. 9;
    // the reviewed structure record, tests/catalog/party-structures-662.test.ts).
    expect(uncannyDodgeRows(sheet)).toEqual([
      { dormant: true, counting: false },
    ]);
    // Orc: +4 Strength (Advanced Race Guide p. 141): Strength 14 (+2),
    // Dexterity 14 (+2). Table: Barbarian (barbarian.html:358), 8th: BAB +8.
    // AC 10 + 2; flat-footed 10. CMD 10 + 8 + 2 + 2; flat-footed
    // 10 + 8 + 2.
    expect(defensesOf(sheet)).toEqual({
      ac: 12,
      touchAc: 12,
      flatFootedAc: 10,
      cmd: 22,
      flatFootedCmd: 20,
    });
    expect(flatFootedDexterity(sheet)).toEqual({
      flatFootedAc: [],
      flatFootedCmd: [],
    });
    // Without the archetype the Barbarian's Uncanny Dodge (barbarian.html:414)
    // counts from 2nd level: flat-footed AC 12, CMD 22.
    await fixture.owner.mutation(api.characterSheet.setArchetypeSelected, {
      ...four.write,
      classEntryId: idOf(keys.barbarian),
      catalogEntryId: idOf(keys.madDog),
      selected: false,
      operationId: 'mad-dog-4-off',
    });
    const without = await four.read();
    expect(uncannyDodgeRows(without)).toEqual([
      { dormant: false, counting: true },
    ]);
    expect(defensesOf(without)).toEqual({
      ac: 12,
      touchAc: 12,
      flatFootedAc: 12,
      cmd: 22,
      flatFootedCmd: 22,
    });
  });

  test('character 4 (Orc Barbarian 8, Mad Dog) with its replaced Uncanny Dodge kept: the kept Grant counts, so its flat-footed lines keep Dexterity, with the advisory warning', async () => {
    const four = await character('4-kept', {
      race: keys.orc,
      levels: [[keys.barbarian, 8]],
    });
    await fixture.owner.mutation(api.characterSheet.setArchetypeSelected, {
      ...four.write,
      classEntryId: idOf(keys.barbarian),
      catalogEntryId: idOf(keys.madDog),
      selected: true,
      operationId: 'mad-dog-4-kept',
    });
    const released = await four.read();
    // As released, the Mad Dog replaces Uncanny Dodge (Animal Archive p. 9):
    // Strength 14 (+2), Dexterity 14 (+2), BAB +8. Flat-footed AC 10;
    // flat-footed CMD 10 + 8 + 2.
    expect(uncannyDodgeRows(released)).toEqual([
      { dormant: true, counting: false },
    ]);
    expect(defensesOf(released)).toMatchObject({
      flatFootedAc: 10,
      flatFootedCmd: 20,
    });
    const replaced = released.calculated.resolvedEntries.find(
      ({ entry, dormant }) =>
        dormant &&
        'catalogEntryId' in entry &&
        String(entry.catalogEntryId) === String(idOf(keys.uncannyDodge)),
    );
    if (
      !replaced ||
      !('grantKey' in replaced.entry) ||
      !replaced.entry.grantKey
    )
      throw new Error('No replaced Uncanny Dodge Grant');
    // Keep: the player's decision that a dormant entry counts anyway, with an
    // advisory warning (docs/character-sheet/grants-and-dormant-entries.md,
    // "Keep").
    await fixture.owner.mutation(api.characterSheet.setDormantEntryKept, {
      ...four.write,
      target: { grantKey: replaced.entry.grantKey },
      kept: true,
      operationId: 'keep-4',
    });
    const kept = await four.read();
    expect(uncannyDodgeRows(kept)).toEqual([{ dormant: true, counting: true }]);
    // Kept, Uncanny Dodge (barbarian.html:414) counts: flat-footed AC 10 + 2
    // Dexterity; flat-footed CMD 10 + 8 BAB + 2 Strength, plus 2 Dexterity.
    expect(defensesOf(kept)).toMatchObject({
      flatFootedAc: 12,
      flatFootedCmd: 22,
    });
    expect(
      kept.calculated.warnings
        .filter(({ check }) => check === 'keptDormant')
        .map(({ message }) => message),
    ).toEqual(['Uncanny Dodge: kept, although Mad Dog replaces it.']);
  });
});
