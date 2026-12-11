/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import type { FunctionReturnType } from 'convex/server';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { releaseFixture } from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import {
  createScopedReleaseBuilder,
  readCommittedManifest,
} from '../tests/catalog/release-scope-round-trip';
import { selectCharacterAuthority } from '../tests/character-authority';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';

// party-feat-rules (PRD #251): the party's feats whose rules the sheet
// writes by hand, through the public functions a signed-in player's client
// calls. On the party release narrowed to characters 2, 6 and 7, in an
// ORDINARY campaign (no fixture seeds), sheets shaped like builds 6 and 7
// (the design's probe: class levels in the build's order, the probe's
// scores, the weapon and the feats) and the bow case (character 2's Weapon
// Focus "composite longbow"; the gate leaves the Ranger out of the release,
// so a Bloodrager 7 stands in with the same base attack bonus, +7, as in
// convex/featDataGaps.integration.test.ts). Then a reduced campaign-mvp-v1
// release of Arcane Strike and Dragon Ferocity, the two of these feats the
// MVP release imports, each a root of its reduced manifest (no committed
// root reaches a feat alone), built as convex/catalogReleaseScope.integration.test.ts
// builds one; a built-in class in the fixture campaign holds each. Every
// expected line is worked from the book on the page in its comment, never
// read from the calculation. Characters by number only.

const modules = import.meta.glob('./**/*.ts');
const slow = 600_000;

const keys = {
  cleric: 'pf1/SjFqQceVeVBzBwgn',
  monk: 'pf1/W8dxwZ1CZiwLKsqr',
  bloodrager: 'pf1/E27lMw9YNOAjS009',
  // packs/class-abilities: the core Flurry of Blows (CRB p. 57).
  flurry: 'pf1/JKJoHy5NveXGaZqv',
  scimitar: 'pf1/SjYkpvZqfgvh0EAd',
  compositeLongbow: 'pf1/msTiRxZVnecbPCA8',
  arrow: 'pf1/23HXFjpPnuLFOylm',
  weaponFocus: 'pf1/n250dFlbykAIAg5Z',
  dervishDance: 'pf1-content/d6QNMzuR0Sy1CE4I',
  crusadersFlurry: 'pf1-content/Llfr5Gcj7DmCJzwi',
  dragonStyle: 'pf1-content/VELtWb5IvSZzThdx',
  dragonFerocity: 'pf1-content/ylnxyX4kccdSNziU',
} as const;
const arcaneStrike = 'pf1/QvlxYVVsBDlykPKe';

type Scores = Record<
  | 'strength'
  | 'dexterity'
  | 'constitution'
  | 'intelligence'
  | 'wisdom'
  | 'charisma',
  number
>;
type Fixture = Awaited<ReturnType<typeof releaseFixture>>;

let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>>;
let party: Fixture;
let partyCampaign: Id<'campaign'>;
let scoped: Awaited<ReturnType<typeof createScopedReleaseBuilder>>;
let mvpFixture: Fixture;

/** An ordinary campaign in the fixture: no fixture seeds. */
const ordinaryCampaign = (fixture: Fixture) =>
  fixture.t.run((ctx) =>
    ctx.db.insert('campaign', {
      name: 'Ordinary',
      description: '',
      organizationId: 'org',
      ownerId: 'test|owner',
    }),
  );

/** The reduced campaign-mvp-v1 rows, each its own root. */
const mvpRows = [arcaneStrike, keys.dragonFerocity];

beforeAll(async () => {
  builder = await createPartyReleaseBuilder(['2', '6', '7']);
  const first = await builder.build({ number: 1 });
  party = await releaseFixture(modules);
  await selectCharacterAuthority(party.t, 'sheet');
  await installPartyRelease(party.t, {
    artifactPath: first.artifactPath,
    number: 1,
    activate: true,
  });
  partyCampaign = await ordinaryCampaign(party);
  scoped = await createScopedReleaseBuilder({
    committed: await readCommittedManifest(),
    rows: mvpRows,
    extraRoots: mvpRows,
  });
  const mvp = await scoped.build({
    name: 'mvp',
    manifestPath: await scoped.manifest('mvp', mvpRows),
  });
  // A reduced manifest drifts from the committed one, so it never
  // qualifies; its gates still write the artifact.
  if (!mvp.artifact)
    throw new Error(`The MVP build wrote no artifact: ${mvp.message}`);
  mvpFixture = await releaseFixture(modules);
  await selectCharacterAuthority(mvpFixture.t, 'sheet');
  await installPartyRelease(mvpFixture.t, {
    artifactPath: mvp.artifactPath,
    number: 1,
    activate: true,
  });
}, 1_800_000);
afterAll(async () => {
  await builder?.dispose();
  await scoped?.dispose();
});

/** The stored global identity of a released key. */
async function releasedId(fixture: Fixture, key: string) {
  const rows = await fixture.t.run((ctx) =>
    ctx.db
      .query('catalogEntry')
      .withIndex('by_scope_and_ruleIdentity', (q) =>
        q.eq('scope', 'global').eq('ruleIdentity', key),
      )
      .take(2),
  );
  const [row] = rows;
  if (rows.length !== 1 || !row)
    throw new Error(`The release has no single stored identity for ${key}.`);
  return row._id;
}

type Sheet = NonNullable<FunctionReturnType<typeof api.characterSheet.read>>;
type Routine = Sheet['calculated']['attackRoutines'][number];
type Line = Routine['full'][number];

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
 * A Character the player creates: its scores, then its Class Levels in
 * order, each a class Catalog Entry ID (released, or a built-in read from
 * the new sheet's catalog).
 */
async function createCharacter({
  fixture,
  campaignId,
  label,
  scores,
  levels,
}: {
  fixture: Fixture;
  campaignId: Id<'campaign'>;
  label: string;
  scores: Scores;
  levels: (sheet: Sheet) => Promise<Id<'catalogEntry'>[]>;
}) {
  const { owner } = fixture;
  const characterId = await owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name: label,
    kind: 'pc',
    operationId: `create-${label}`,
  });
  const write = { organizationId: 'org', campaignId, characterId };
  const read = async () => {
    const sheet = withSheetCatalog(
      await owner.query(api.characterSheet.read, { characterId }),
    );
    if (!sheet) throw new Error('No sheet');
    return sheet;
  };
  await owner.mutation(api.characterSheet.editBaseScores, {
    ...write,
    scores,
    operationId: 'scores',
  });
  const created = await read();
  const levelOne = created.entries.find((row) => row.kind === 'classLevel');
  if (!levelOne) throw new Error('No first class level');
  for (const [index, classEntryId] of (await levels(created)).entries())
    if (index === 0)
      await owner.mutation(api.characterSheet.editClassLevel, {
        ...write,
        entryId: levelOne._id,
        classEntryId,
        operationId: 'level-1',
      });
    else
      await owner.mutation(api.characterSheet.addClassLevel, {
        ...write,
        classEntryId,
        operationId: `level-${index + 1}`,
      });
  let operation = 0;
  const op = (name: string) => `${name}-${++operation}`;
  return {
    read,
    /** Selects a Catalog Entry (an item or a feat), with its choice. */
    select: (catalogEntryId: Id<'catalogEntry'>, choice?: string) =>
      owner.mutation(api.characterSheet.selectEntry, {
        ...write,
        catalogEntryId,
        ...(choice === undefined ? {} : { choice }),
        operationId: op('select'),
      }),
    /** Records a held Selection's choice. */
    choose: (entryId: Id<'characterSheetEntry'>, choice: string) =>
      owner.mutation(api.characterSheet.editSelection, {
        ...write,
        entryId,
        choice,
        operationId: op('choose'),
      }),
    routine: (state: {
      name: string;
      weaponEntryId: Id<'characterSheetEntry'> | 'unarmed';
      hands: 'one' | 'two';
      mode: 'melee' | 'ranged';
      ammunitionEntryId?: Id<'characterSheetEntry'>;
    }) =>
      owner.mutation(api.characterSheet.createAttackRoutine, {
        ...write,
        ...state,
        operationId: op('routine'),
      }),
    /** Switches these Routine Options on in a routine. */
    switchOn: (
      entryId: Id<'characterSheetEntry'>,
      options: Id<'catalogEntry'>[],
    ) =>
      owner.mutation(api.characterSheet.editAttackRoutine, {
        ...write,
        entryId,
        options,
        operationId: op('switch'),
      }),
    /** A routine as the sheet calculates it. */
    async calculated(entryId: Id<'characterSheetEntry'>) {
      const found = (await read()).calculated.attackRoutines.find(
        (row) => row.entryId === entryId,
      );
      if (!found) throw new Error(`No routine ${entryId}`);
      return found;
    },
  };
}
type Character = Awaited<ReturnType<typeof createCharacter>>;

/** A built-in definition on a fixture campaign's sheet, by rule identity. */
function builtInClass(sheet: Sheet, ruleIdentity: string) {
  const found = sheet.catalogEntries.find(
    (row) => row.ruleIdentity === ruleIdentity,
  );
  if (!found) throw new Error(`No built-in ${ruleIdentity}`);
  return found._id;
}

const lines = async (character: Character, entryId: Id<'characterSheetEntry'>) => {
  const routine = await character.calculated(entryId);
  return {
    single: routine.single.map(lineText),
    full: routine.full.map(lineText),
  };
};
const weaponWarnings = (routine: Routine) =>
  routine.warnings
    .filter(({ check }) => check === 'flurryWeapon')
    .map(({ message }) => message);

describe('the party release, in an ordinary campaign', () => {
  const id = (key: string) => releasedId(party, key);

  // Build 6 (Cleric 5 / Monk 1), the probe's scores Str 12 (+1), Dex 18
  // (+4). Base attack bonus +3 (Cleric 5, CRB Table 3–6) +0 (Monk 1, Table
  // 3–10). The −4 stays: neither class gives scimitar proficiency (CRB
  // p. 141; the Cleric's favored weapon is prose; an open owner question).
  // Scimitar 1d6 (CRB Table 6–4). Inner Sea World Guide p. 286: Dervish
  // Dance takes Dex for Str on attack and damage, one-handed: +3 −4 +4 = +3,
  // 1d6+4 (today +3 −4 +1 = +0, 1d6+1). CRB p. 57: the core flurry's base
  // attack bonus is the Cleric's +3 with the monk level +1 for the Monk's,
  // −2: +2 −4 +4 = +2 on both, 1d6+4 (today −1, 1d6+1).
  test(
    "6: Dervish Dance gives the scimitar Dexterity, and Crusader's Flurry's recorded scimitar ends the flurry warning",
    async () => {
      const six = await createCharacter({
        fixture: party,
        campaignId: partyCampaign,
        label: 'character-6',
        scores: {
          strength: 12,
          dexterity: 18,
          constitution: 12,
          intelligence: 10,
          wisdom: 16,
          charisma: 10,
        },
        levels: async () => [
          ...(await Promise.all(Array.from({ length: 5 }, () => id(keys.cleric)))),
          await id(keys.monk),
        ],
      });
      const scimitar = await six.select(await id(keys.scimitar));
      const strike = await six.routine({
        name: 'Scimitar',
        weaponEntryId: scimitar,
        hands: 'one',
        mode: 'melee',
      });
      const flurry = await six.routine({
        name: 'Scimitar flurry',
        weaponEntryId: scimitar,
        hands: 'one',
        mode: 'melee',
      });
      await six.switchOn(flurry, [await id(keys.flurry)]);
      expect(await lines(six, strike)).toEqual({
        single: ['+0 1d6+1 lethal'],
        full: ['+0 1d6+1 lethal'],
      });
      expect((await lines(six, flurry)).full).toEqual([
        '-1 1d6+1 lethal',
        '-1 1d6+1 lethal flurry',
      ]);

      await six.select(await id(keys.dervishDance));
      expect(await lines(six, strike)).toEqual({
        single: ['+3 1d6+4 lethal'],
        full: ['+3 1d6+4 lethal'],
      });
      expect((await lines(six, flurry)).full).toEqual([
        '+2 1d6+4 lethal',
        '+2 1d6+4 lethal flurry',
      ]);

      // Ultimate Combat p. 94: the favored weapon is the feat's recorded
      // choice; with none, the warning says where to record it.
      const notMonk =
        "Scimitar isn't a monk weapon. A flurry of blows uses only unarmed strikes and monk weapons; Scimitar flurry keeps its flurry attacks.";
      expect(weaponWarnings(await six.calculated(flurry))).toEqual([notMonk]);
      const crusader = await six.select(await id(keys.crusadersFlurry));
      expect(weaponWarnings(await six.calculated(flurry))).toEqual([
        `${notMonk} Crusader's Flurry has no favored weapon recorded: record your deity's favored weapon as the feat's choice on the sheet.`,
      ]);
      await six.choose(crusader, 'scimitar');
      expect(weaponWarnings(await six.calculated(flurry))).toEqual([]);
      // No number changes with Crusader's Flurry.
      expect((await lines(six, flurry)).full).toEqual([
        '+2 1d6+4 lethal',
        '+2 1d6+4 lethal flurry',
      ]);
    },
    slow,
  );

  // Build 7 (Bloodrager 4 / Monk 1), the probe's scores Str 18 (+4). Base
  // attack bonus +4 (Bloodrager 4, full) +0 (Monk 1): +8 with Str. Monk 1's
  // unarmed strike 1d6 with full Strength (CRB p. 58). The core flurry: +4
  // with the monk level +1, −2: +3 +4 = +7 on both. Ultimate Combat p. 98:
  // Dragon Style's first unarmed strike takes 1½× Str (+6), and with Dragon
  // Ferocity 2× (+8) and the other unarmed strikes 1½× (+6).
  test(
    '7: Dragon Style switched on gives the first unarmed strike 2× Strength and the others 1½× with Dragon Ferocity; off, nothing moves',
    async () => {
      const seven = await createCharacter({
        fixture: party,
        campaignId: partyCampaign,
        label: 'character-7',
        scores: {
          strength: 18,
          dexterity: 14,
          constitution: 14,
          intelligence: 10,
          wisdom: 12,
          charisma: 12,
        },
        levels: async () => [
          ...(await Promise.all(
            Array.from({ length: 4 }, () => id(keys.bloodrager)),
          )),
          await id(keys.monk),
        ],
      });
      const fists = await seven.routine({
        name: 'Fists',
        weaponEntryId: 'unarmed',
        hands: 'one',
        mode: 'melee',
      });
      await seven.select(await id(keys.dragonStyle));
      await seven.select(await id(keys.dragonFerocity));
      expect(await lines(seven, fists)).toEqual({
        single: ['+8 1d6+4 lethalOrNonlethal'],
        full: ['+8 1d6+4 lethalOrNonlethal'],
      });
      expect(
        (await seven.calculated(fists)).options.map(
          ({ name, switchedOn }) => `${name} ${switchedOn ? 'on' : 'off'}`,
        ),
      ).toContain('Dragon Style off');

      await seven.switchOn(fists, [await id(keys.dragonStyle)]);
      expect(await lines(seven, fists)).toEqual({
        single: ['+8 1d6+8 lethalOrNonlethal'],
        full: ['+8 1d6+8 lethalOrNonlethal'],
      });
      await seven.switchOn(fists, [
        await id(keys.dragonStyle),
        await id(keys.flurry),
      ]);
      expect((await lines(seven, fists)).full).toEqual([
        '+7 1d6+8 lethalOrNonlethal',
        '+7 1d6+6 lethalOrNonlethal flurry',
      ]);
    },
    slow,
  );

  // Character 2's Weapon Focus "composite longbow" (CRB p. 136) on a
  // Bloodrager 7: base attack bonus +7, Dex 10, two attacks (+7/+2); a
  // composite longbow 1d8 with Str 10's +0 (CRB Table 6–4). Foundry gives
  // the composite longbow the base type Longbow, and the reviewed table
  // matches the choice: +1 on every bow line.
  test(
    "the bow case: 2's Weapon Focus (composite longbow) adds +1 to every bow line",
    async () => {
      const bow = await createCharacter({
        fixture: party,
        campaignId: partyCampaign,
        label: 'character-2-bow',
        scores: {
          strength: 10,
          dexterity: 10,
          constitution: 14,
          intelligence: 16,
          wisdom: 12,
          charisma: 18,
        },
        levels: async () =>
          Promise.all(Array.from({ length: 7 }, () => id(keys.bloodrager))),
      });
      const longbow = await bow.select(await id(keys.compositeLongbow));
      const arrows = await bow.select(await id(keys.arrow));
      const routine = await bow.routine({
        name: 'Bow',
        weaponEntryId: longbow,
        hands: 'two',
        mode: 'ranged',
        ammunitionEntryId: arrows,
      });
      expect(await lines(bow, routine)).toEqual({
        single: ['+7 1d8+0 lethal'],
        full: ['+7 1d8+0 lethal', '+2 1d8+0 lethal'],
      });
      await bow.select(await id(keys.weaponFocus), 'composite longbow');
      expect(await lines(bow, routine)).toEqual({
        single: ['+8 1d8+0 lethal'],
        full: ['+8 1d8+0 lethal', '+3 1d8+0 lethal'],
      });
    },
    slow,
  );
});

describe('the MVP release', () => {
  const id = (key: string) => releasedId(mvpFixture, key);

  // Amendment 1: Dragon Ferocity works only while Dragon Style's option is
  // on. A built-in Monk 1, Str 14 (+2), holds the released Dragon Ferocity,
  // which the MVP release imports, without Dragon Style, which it does not:
  // base attack bonus +0, 1d6 (CRB Table 3–10), full Strength.
  test(
    'Dragon Ferocity without Dragon Style: no option and no damage',
    async () => {
      const monk = await createCharacter({
        fixture: mvpFixture,
        campaignId: mvpFixture.campaignId,
        label: 'monk-ferocity',
        scores: {
          strength: 14,
          dexterity: 10,
          constitution: 12,
          intelligence: 10,
          wisdom: 14,
          charisma: 10,
        },
        levels: async (sheet) => [builtInClass(sheet, 'monk')],
      });
      const fists = await monk.routine({
        name: 'Fists',
        weaponEntryId: 'unarmed',
        hands: 'one',
        mode: 'melee',
      });
      const before = await lines(monk, fists);
      expect(before).toEqual({
        single: ['+2 1d6+2 lethalOrNonlethal'],
        full: ['+2 1d6+2 lethalOrNonlethal'],
      });
      await monk.select(await id(keys.dragonFerocity));
      expect(await lines(monk, fists)).toEqual(before);
      expect(
        (await monk.calculated(fists)).options.map(({ name }) => name),
      ).not.toContain('Dragon Ferocity');
    },
    slow,
  );

  // CRB p. 118: Arcane Strike, +1 and +1 per five caster levels. A built-in
  // Wizard 5 in the fixture campaign (the MVP release's Wizard links several
  // hundred rows) holds the released Arcane Strike: arcane caster level 5,
  // +2. Base attack bonus +2 (CRB Table 3–19), Str 14 (+2); a wizard's
  // unarmed strike is 1d3 nonlethal (CRB p. 182). The built-in Arcane
  // Strike beside it is the same Routine Option (the alias): once.
  test(
    'the released Arcane Strike adds +2 at arcane caster level 5, once beside the built-in',
    async () => {
      const wizard = await createCharacter({
        fixture: mvpFixture,
        campaignId: mvpFixture.campaignId,
        label: 'wizard-arcane-strike',
        scores: {
          strength: 14,
          dexterity: 10,
          constitution: 12,
          intelligence: 16,
          wisdom: 10,
          charisma: 10,
        },
        levels: async (sheet) =>
          Array.from({ length: 5 }, () => builtInClass(sheet, 'wizard')),
      });
      const fists = await wizard.routine({
        name: 'Fists',
        weaponEntryId: 'unarmed',
        hands: 'one',
        mode: 'melee',
      });
      expect((await lines(wizard, fists)).single).toEqual([
        '+4 1d3+2 nonlethal',
      ]);
      const released = await id(arcaneStrike);
      await wizard.select(released);
      await wizard.switchOn(fists, [released]);
      expect((await lines(wizard, fists)).single).toEqual([
        '+4 1d3+4 nonlethal',
      ]);
      const builtIn = (await wizard.read()).catalogEntries.find(
        (row) => row.ruleIdentity === 'arcane-strike',
      );
      if (!builtIn) throw new Error('No built-in Arcane Strike');
      await wizard.select(builtIn._id);
      await wizard.switchOn(fists, [released, builtIn._id]);
      expect((await lines(wizard, fists)).single).toEqual([
        '+4 1d3+4 nonlethal',
      ]);
    },
    slow,
  );
});
