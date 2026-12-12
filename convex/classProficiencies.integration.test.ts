/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import { releaseFixture } from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { selectCharacterAuthority } from '../tests/character-authority';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

// class-proficiencies (PRD #251, #720): an imported class gives the weapon
// and armour proficiencies its record structures. On a Catalog Release of
// the committed party scope narrowed to the rows of characters 10, 11 and
// 12, built from the pinned store and installed by the operator
// (tests/catalog/party-release-install.ts), in an ORDINARY campaign (no
// fixture seeds, so no built-in class), every sheet below is built through
// the public functions a signed-in player's client calls. The release's
// tree holds its rows' records and, as import context, the base-weapon
// records its classes name (tests/catalog/party-sheet-release.ts), so its
// Wizard resolves all five of its named weapons, as the full import does
// (tests/catalog/class-proficiencies.test.ts).
// Characters by number only.

const modules = import.meta.glob('./**/*.ts');
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const slow = 120_000;
const keys = {
  bloodrager: 'pf1/E27lMw9YNOAjS009',
  paladin: 'pf1/ohptcds1d5oG6Bjh',
  wizard: 'pf1/0c4lYDywj6bQ0i8r',
  lucerneHammer: 'pf1/oXoCHa3VES4B98oz',
  agileBreastplate: 'pf1/q2HbIx7a7YpGJ3Kn',
  lightCrossbow: 'pf1/RWbjRwSPsuPAUDhw',
  glaive: 'pf1/wKIv4yCj8L3ADceU',
  fullPlate: 'pf1/h65qEp22nsyRoeRa',
} as const;
type Key = keyof typeof keys;

let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>>;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
let ordinary: Id<'campaign'>;
const released = new Map<Key, Id<'catalogEntry'>>();
beforeAll(async () => {
  builder = await createPartyReleaseBuilder(['10', '11', '12']);
  const release = await builder.build({ number: 1 });
  fixture = await releaseFixture(modules);
  // Character sheets, as the operator makes them available.
  await selectCharacterAuthority(fixture.t, 'sheet');
  await installPartyRelease(fixture.t, {
    artifactPath: release.artifactPath,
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
    const pairs: [Key, Id<'catalogEntry'>][] = [];
    for (const [name, key] of Object.entries(keys) as [Key, string][]) {
      const rows = await ctx.db
        .query('catalogEntry')
        .withIndex('by_scope_and_ruleIdentity', (q) =>
          q.eq('scope', 'global').eq('ruleIdentity', key),
        )
        .take(2);
      if (rows.length === 1 && rows[0]) pairs.push([name, rows[0]._id]);
    }
    return pairs;
  });
  for (const [name, id] of found) released.set(name, id);
}, slow);
afterAll(async () => {
  await builder?.dispose();
});

function idOf(name: Key) {
  const id = released.get(name);
  if (!id) throw new Error(`The release has no stored identity for ${name}.`);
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

/**
 * A character of `levels` levels of one imported class, then `then`'s levels
 * of a second one, in the ordinary campaign.
 */
async function sheetOf({
  name,
  classKey,
  levels,
  scores,
  then,
}: {
  name: string;
  classKey: Key;
  levels: number;
  scores: Scores;
  then?: { classKey: Key; levels: number };
}) {
  const characterId = await fixture.owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId: ordinary,
    name,
    kind: 'pc',
    operationId: `create-${name}`,
  });
  const scope = { organizationId: 'org', campaignId: ordinary, characterId };
  const read = async () => {
    const sheet = await fixture.owner.query(api.characterSheet.read, {
      characterId,
    });
    if (!sheet) throw new Error('No sheet');
    return sheet;
  };
  await fixture.owner.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    scores,
    operationId: 'scores',
  });
  const levelOne = (await read()).entries.find(
    (row) => row.kind === 'classLevel',
  );
  if (!levelOne) throw new Error('No first class level');
  await fixture.owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: levelOne._id,
    classEntryId: idOf(classKey),
    hpGained: 6,
    operationId: 'level-1',
  });
  for (let level = 2; level <= levels; level++)
    await fixture.owner.mutation(api.characterSheet.addClassLevel, {
      ...scope,
      classEntryId: idOf(classKey),
      operationId: `level-${level}`,
    });
  for (let level = 1; level <= (then?.levels ?? 0); level++)
    await fixture.owner.mutation(api.characterSheet.addClassLevel, {
      ...scope,
      classEntryId: idOf(then?.classKey ?? classKey),
      operationId: `then-level-${level}`,
    });
  const take = (item: Key) =>
    fixture.owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: idOf(item),
      operationId: `take-${item}`,
    });
  const wear = async (item: Key) => {
    const entryId = await take(item);
    await fixture.owner.mutation(api.characterSheet.editEquipment, {
      ...scope,
      entryId,
      active: true,
      operationId: `wear-${item}`,
    });
  };
  /** Taking a weapon gives it its default Attack Routine, named after it. */
  const wield = async (item: Key) => {
    await take(item);
  };
  return { read, wear, wield };
}
type Sheet = Awaited<ReturnType<Awaited<ReturnType<typeof sheetOf>>['read']>>;

/**
 * The first single-attack line of each Attack Routine, by its name (a
 * weapon's default routine is named after it): the total and each applied
 * part as "<source>: <value>", sorted.
 */
function lines(sheet: Sheet) {
  return Object.fromEntries(
    sheet.calculated.attackRoutines.map((routine) => {
      const line = routine.single[0];
      return [
        routine.name,
        line
          ? {
              total: line.attackBonus.total,
              from: line.attackBonus.applied
                .map(({ entryName, value }) => `${entryName}: ${value}`)
                .sort(),
            }
          : null,
      ];
    }),
  );
}
const granted = (sheet: Sheet) =>
  sheet.calculated.proficiencies.grants
    .map(({ name, proficiency }) =>
      'category' in proficiency
        ? `${name}: ${proficiency.category}`
        : 'baseType' in proficiency
          ? `${name}: ${proficiency.baseType}`
          : `${name}: group ${proficiency.group}`,
    )
    .sort();

const probeScores: Scores = {
  strength: 16,
  dexterity: 14,
  constitution: 12,
  intelligence: 16,
  wisdom: 10,
  charisma: 16,
};

describe('an imported class is proficient as printed', () => {
  test(
    'an imported Bloodrager 4 in a breastplate attacks with a Lucerne Hammer at +7, with no penalty for weapon or armour',
    async () => {
      // Advanced Class Guide, the Bloodrager: all simple and martial
      // weapons, light and medium armour, shields but tower shields. The
      // Lucerne Hammer is a martial two-handed weapon and the Agile
      // Breastplate medium armour: Strength 16 gives +3 and four levels of
      // full base attack bonus +4, so +7. Before this slice the line read
      // -1: both "Not proficient" -4s on top.
      const sheet = await sheetOf({
        name: 'Bloodrager 4',
        classKey: 'bloodrager',
        levels: 4,
        scores: probeScores,
      });
      await sheet.wear('agileBreastplate');
      await sheet.wield('lucerneHammer');
      const read = await sheet.read();
      expect(granted(read)).toEqual([
        'Bloodrager: light',
        'Bloodrager: martial',
        'Bloodrager: medium',
        'Bloodrager: shield',
        'Bloodrager: simple',
      ]);
      expect(lines(read)).toEqual({
        'Lucerne Hammer': {
          total: 7,
          from: ['Bloodrager 4: 4', 'Strength: 3'],
        },
      });
      expect(read.calculated.equipment.nonproficiencyAttackPenalty).toBe(0);
    },
    slow,
  );

  test(
    'an imported Wizard 4 is proficient with its light crossbow, not with a Lucerne Hammer nor, in a breastplate, with the armour',
    async () => {
      // Core Rulebook p. 78: the Wizard is proficient with the light
      // crossbow, and with no martial weapon and no armour. Dexterity 14
      // gives +2 and four levels of half base attack bonus +2, so the
      // crossbow reads +4 (before this slice 0, with its "Not proficient"
      // -4); the Lucerne Hammer, outside the list, keeps its -4: Strength
      // +3, +2, -4, so +1, as before this slice. In the Agile Breastplate
      // (armour check penalty -4) each line also takes the armour's -4: the
      // crossbow 0 (before this slice -4), the hammer -3.
      const sheet = await sheetOf({
        name: 'Wizard 4',
        classKey: 'wizard',
        levels: 4,
        scores: probeScores,
      });
      await sheet.wield('lightCrossbow');
      await sheet.wield('lucerneHammer');
      const unarmoured = await sheet.read();
      expect(granted(unarmoured)).toEqual([
        'Wizard: Club',
        'Wizard: Dagger',
        'Wizard: Heavy Crossbow',
        'Wizard: Light Crossbow',
        'Wizard: Quarterstaff',
      ]);
      expect(lines(unarmoured)).toEqual({
        'Light Crossbow': { total: 4, from: ['Dexterity: 2', 'Wizard 4: 2'] },
        'Lucerne Hammer': {
          total: 1,
          from: [
            'Not proficient: Lucerne Hammer: -4',
            'Strength: 3',
            'Wizard 4: 2',
          ],
        },
      });
      await sheet.wear('agileBreastplate');
      const armoured = await sheet.read();
      expect(lines(armoured)).toEqual({
        'Light Crossbow': {
          total: 0,
          from: [
            'Dexterity: 2',
            'Not proficient: Agile Breastplate: -4',
            'Wizard 4: 2',
          ],
        },
        'Lucerne Hammer': {
          total: -3,
          from: [
            'Not proficient: Agile Breastplate: -4',
            'Not proficient: Lucerne Hammer: -4',
            'Strength: 3',
            'Wizard 4: 2',
          ],
        },
      });
      expect(armoured.calculated.equipment.nonproficiencyAttackPenalty).toBe(
        -4,
      );
    },
    slow,
  );

  test(
    'a Wizard 2 / Bloodrager 2 has both classes’ proficiencies, each once: the Lucerne Hammer and the breastplate without penalty',
    async () => {
      // Core Rulebook p. 78 and Advanced Class Guide pp. 15-22: a character
      // with levels in two classes has each class's proficiencies; a class's
      // grants count once however many levels it has. The Lucerne Hammer
      // (martial) and the Agile Breastplate (medium) come from the Bloodrager
      // only: Strength +3, base attack bonus +1 (Wizard 2) +2 (Bloodrager 2),
      // so +6.
      const sheet = await sheetOf({
        name: 'Wizard 2 / Bloodrager 2',
        classKey: 'wizard',
        levels: 2,
        scores: probeScores,
        then: { classKey: 'bloodrager', levels: 2 },
      });
      await sheet.wear('agileBreastplate');
      await sheet.wield('lucerneHammer');
      const read = await sheet.read();
      expect(granted(read)).toEqual([
        'Bloodrager: light',
        'Bloodrager: martial',
        'Bloodrager: medium',
        'Bloodrager: shield',
        'Bloodrager: simple',
        'Wizard: Club',
        'Wizard: Dagger',
        'Wizard: Heavy Crossbow',
        'Wizard: Light Crossbow',
        'Wizard: Quarterstaff',
      ]);
      expect(lines(read)).toEqual({
        'Lucerne Hammer': {
          total: 6,
          from: ['Bloodrager 2: 2', 'Strength: 3', 'Wizard 2: 1'],
        },
      });
      expect(read.calculated.equipment.nonproficiencyAttackPenalty).toBe(0);
    },
    slow,
  );
});

// The party's martial builds, with the class levels and the weapons and
// armour their builds name (scripts/catalog/party/party-builds.json); no race
// (10's Human adds nothing to these lines, 12's is open). No committed file
// gives their base scores: the party cases' scores
// (convex/partySheets.integration.test.ts: Strength 10, Dexterity 10,
// Constitution 14, Intelligence 16, Wisdom 12, Charisma 18; 10's
// Constitution 12).
const caseScores: Scores = {
  strength: 10,
  dexterity: 10,
  constitution: 14,
  intelligence: 16,
  wisdom: 12,
  charisma: 18,
};

describe("the party's martial builds lose their non-proficiency penalties", () => {
  test(
    'character 10 (Bloodrager 4) attacks with its Lucerne Hammer at +4 in its Agile Breastplate',
    async () => {
      // Base attack bonus +4, Strength +0. Before this slice: -4, with
      // "Not proficient" -4 for the hammer and -4 for the breastplate.
      const sheet = await sheetOf({
        name: '10',
        classKey: 'bloodrager',
        levels: 4,
        scores: { ...caseScores, constitution: 12 },
      });
      await sheet.wear('agileBreastplate');
      await sheet.wield('lucerneHammer');
      expect(lines(await sheet.read())).toEqual({
        'Lucerne Hammer': {
          total: 4,
          from: ['Bloodrager 4: 4', 'Strength: 0'],
        },
      });
    },
    slow,
  );

  test(
    'character 12 (Paladin 4) attacks with its Glaive and its Light Crossbow at +4 each in its Full Plate',
    async () => {
      // Core Rulebook p. 61: the Paladin is proficient with all simple and
      // martial weapons and all armour. Base attack bonus +4, Strength and
      // Dexterity +0. Before this slice each line read -6: "Not proficient"
      // -4 for the weapon and the Full Plate's -6.
      const sheet = await sheetOf({
        name: '12',
        classKey: 'paladin',
        levels: 4,
        scores: caseScores,
      });
      await sheet.wear('fullPlate');
      await sheet.wield('glaive');
      await sheet.wield('lightCrossbow');
      const read = await sheet.read();
      expect(lines(read)).toEqual({
        Glaive: { total: 4, from: ['Paladin 4: 4', 'Strength: 0'] },
        'Light Crossbow': { total: 4, from: ['Dexterity: 0', 'Paladin 4: 4'] },
      });
      expect(read.calculated.equipment.nonproficiencyAttackPenalty).toBe(0);
    },
    slow,
  );
});
