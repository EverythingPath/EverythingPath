/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import { releaseFixture } from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { selectCharacterAuthority } from '../tests/character-authority';
import buildsJson from '../scripts/catalog/party/party-builds.json' with { type: 'json' };
import { parsePartyBuilds } from '../scripts/catalog/party/party-builds';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

// party-importer-gaps (PRD #251, LA1 and LA5): three numbers the import lost
// on the party's sheets. On a Catalog Release of the committed party scope
// narrowed to the rows of characters 11 and 13, built from the pinned store
// and installed by the operator (tests/catalog/party-release-install.ts), in
// an ORDINARY campaign (no fixture seeds), each sheet is built as its build
// names it through the public functions a signed-in player's client calls:
// - 13's Bardic Knowledge adds half the bard level, minimum 1, on all ten
//   Knowledge skills (CRB p. 35), from its drafted change replacements;
// - 13's Arcane Armor Training (CRB p. 118, "Light Armor Proficiency") is met
//   by the Bard's light armor proficiency (PRD coreRulebook/classes/
//   bard.html:404), so it is not warned;
// - 11's Fleet-Footed gives Run as a bonus feat (ARG p. 22), in a slot of
//   the trait's that takes Run only, apart from 11's own feat slots.
// Expected values are the books', never read from the sheet. Characters by
// number only.

const modules = import.meta.glob('./**/*.ts');
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const slow = 1_800_000;
const keys = {
  bard: 'pf1/6GjOjO6r3R06fLwE',
  wizard: 'pf1/0c4lYDywj6bQ0i8r',
  arcaneArmorTraining: 'pf1/3v85ul6tGGBZbtBg',
  fleetFooted: 'pf1-content/hxoLQ9KV97O3emnL',
  run: 'pf1/bXeW4kLCErPBFpNB',
  toughness: 'pf1/8snLqsJN4LLL00Nq',
  improvedInitiative: 'pf1/Uuiu3p982omhMEPj',
} as const;
const knowledgeSkills = [
  'skill.kar',
  'skill.kdu',
  'skill.ken',
  'skill.kge',
  'skill.khi',
  'skill.klo',
  'skill.kna',
  'skill.kno',
  'skill.kpl',
  'skill.kre',
] as const;

const builds = parsePartyBuilds(buildsJson);
const releaseIds = ['11', '13'] as const;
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

let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>> | undefined;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
let campaignId: Id<'campaign'>;
let released: Map<string, Id<'catalogEntry'>>;
beforeAll(async () => {
  builder = await createPartyReleaseBuilder(releaseIds);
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
  const wanted = new Set<string>([
    ...Object.values(keys),
    ...releaseIds.flatMap((id) => {
      const { race } = buildOf(id);
      return [
        ...(race.kind === 'matched' ? [race.key] : []),
        ...keysOf(id, 'racialTraits'),
        ...keysOf(id, 'feats'),
      ];
    }),
  ]);
  released = new Map(
    await fixture.t.run(async (ctx) => {
      const pairs: [string, Id<'catalogEntry'>][] = [];
      for (const key of wanted) {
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

/**
 * The committed party cases' scores (tests/catalog/rule-values-d3.test.ts:
 * Con 14, Int 16, Wis 12, Cha 18, the others 10), as
 * partySheets.integration.test.ts saves them.
 */
const caseScores = {
  strength: 10,
  dexterity: 10,
  constitution: 14,
  intelligence: 16,
  wisdom: 12,
  charisma: 18,
};

type Placement = Record<string, 'general' | 'trait'>;
type CharacterWrites = {
  write: {
    organizationId: string;
    campaignId: Id<'campaign'>;
    characterId: Id<'character'>;
  };
  read: () => Promise<NonNullable<Awaited<ReturnType<typeof readSheet>>>>;
};
async function readSheet(characterId: Id<'character'>) {
  return fixture.owner.query(api.characterSheet.read, { characterId });
}

/** A new sheet of the party character, its race chosen and the case scores. */
async function createCharacter(
  id: PartyId,
  levels: number,
): Promise<CharacterWrites> {
  const characterId = await fixture.owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name: `Character ${id} at ${levels}`,
    kind: 'pc',
    operationId: `create-${id}-${levels}`,
  });
  const write = { organizationId: 'org', campaignId, characterId };
  const read = async () => {
    const sheet = await readSheet(characterId);
    if (!sheet) throw new Error('No sheet');
    return sheet;
  };
  const { race } = buildOf(id);
  if (race.kind === 'matched')
    await fixture.owner.mutation(api.characterSheet.selectRace, {
      ...write,
      catalogEntryId: idOf(race.key),
      operationId: 'race',
    });
  await fixture.owner.mutation(api.characterSheet.editBaseScores, {
    ...write,
    scores: caseScores,
    operationId: 'scores',
  });
  return { write, read };
}

/** The first Class Level set to the class, then levels up to `levels`. */
async function addClassLevels(
  { write, read }: CharacterWrites,
  classKey: string,
  levels: number,
) {
  const levelOne = (await read()).entries.find(
    (row) => row.kind === 'classLevel',
  );
  if (!levelOne) throw new Error('No first class level');
  await fixture.owner.mutation(api.characterSheet.editClassLevel, {
    ...write,
    entryId: levelOne._id,
    classEntryId: idOf(classKey),
    operationId: 'level-1',
  });
  for (let level = 2; level <= levels; level++)
    await fixture.owner.mutation(api.characterSheet.addClassLevel, {
      ...write,
      classEntryId: idOf(classKey),
      operationId: `level-${level}`,
    });
}

/** The build's racial traits the race did not already grant. */
async function addRacialTraits({ write, read }: CharacterWrites, id: PartyId) {
  const granted = await read();
  const present = new Set(
    granted.calculated.resolvedEntries.flatMap(({ entry }) =>
      'catalogEntryId' in entry
        ? granted.catalogEntries
            .filter((row) => String(row._id) === String(entry.catalogEntryId))
            .map((row) => row.ruleIdentity)
        : [],
    ),
  );
  for (const key of keysOf(id, 'racialTraits'))
    if (!present.has(key))
      await fixture.owner.mutation(api.characterSheet.selectEntry, {
        ...write,
        catalogEntryId: idOf(key),
        operationId: `trait-${key}`,
      });
}

/** Whether an open position of a slot takes the feat, by `place` or its list. */
function takes(
  { slotId, feats }: { slotId: string; feats?: string[] },
  key: string,
  place: Placement,
) {
  const placed = place[key];
  if (placed) return (slotId === 'feat:general') === (placed === 'general');
  return feats ? feats.includes(String(idOf(key))) : true;
}

/** The build's feats, each in the first open position that takes it. */
async function addFeats(
  { write, read }: CharacterWrites,
  id: PartyId,
  { place, omit }: { place: Placement; omit: string[] },
) {
  const slots = (await read()).calculated.selectionRules.slots
    .filter((slot) => slot.kind === 'feat')
    .sort(
      (left, right) =>
        Number(right.id === 'feat:general') -
        Number(left.id === 'feat:general'),
    );
  const open = slots.flatMap((slot) =>
    Array.from({ length: slot.count }, (_, position) => ({
      slotId: slot.id,
      position,
      feats: slot.feats,
    })),
  );
  for (const key of keysOf(id, 'feats').filter((key) => !omit.includes(key))) {
    const index = open.findIndex((position) => takes(position, key, place));
    const [position] = open.splice(index, 1);
    if (index < 0 || !position) throw new Error(`No open slot takes ${key}`);
    await fixture.owner.mutation(api.characterSheet.fillSelectionSlot, {
      ...write,
      slotId: position.slotId,
      position: position.position,
      catalogEntryId: idOf(key),
      operationId: `feat-${key}`,
    });
  }
}

/**
 * A party character as its build names it: its race, the case scores,
 * `levels` levels of the class, the racial traits its race does not grant,
 * and its feats, each in the first open slot that takes it (a slot that
 * lists feats only for a listed one), the general slot first. `place` puts a
 * feat in the general slot or a racial trait's slot instead, whatever that
 * slot lists; `omit` leaves a feat out. The sheet comes with `reload`, a
 * fresh read through the public query.
 */
async function partyCharacter(
  id: PartyId,
  classKey: string,
  {
    levels,
    place = {},
    omit = [],
  }: { levels: number; place?: Placement; omit?: string[] },
) {
  const character = await createCharacter(id, levels);
  await addClassLevels(character, classKey, levels);
  await addRacialTraits(character, id);
  await addFeats(character, id, { place, omit });
  return Object.assign(await character.read(), { reload: character.read });
}
type Sheet = Omit<Awaited<ReturnType<typeof partyCharacter>>, 'reload'>;

/** Each Knowledge skill's total and its parts, as "<name>: <value>". */
function knowledgeOf(sheet: Sheet) {
  return Object.fromEntries(
    knowledgeSkills.map((skill) => {
      const breakdown = sheet.calculated.breakdowns[skill];
      return [
        skill,
        {
          total: breakdown.total,
          from: breakdown.applied.map(
            ({ entryName, value }) => `${entryName}: ${value}`,
          ),
        },
      ];
    }),
  );
}
/** The rows of one released key on the sheet. */
function rowsOf(sheet: Sheet, key: string) {
  const id = String(idOf(key));
  return sheet.calculated.resolvedEntries.filter(
    ({ entry }) =>
      'catalogEntryId' in entry && String(entry.catalogEntryId) === id,
  );
}

describe('character 13 (Human Bard)', () => {
  test.each([
    // CRB p. 35: half of 3 is 1 (rounded down); Intelligence 16 is +3, and
    // 13 has no ranks: 3 + 1 = 4 on each Knowledge skill.
    [3, 1, 4],
    // Half of 4 is 2: 3 + 2 = 5.
    [4, 2, 5],
  ])(
    'at Bard %i, Bardic Knowledge adds +%i on all ten Knowledge skills (%i each), and Arcane Armor Training is met by the Bard’s light armor proficiency',
    async (level, bonus, total) => {
      const sheet = await partyCharacter('13', keys.bard, { levels: level });
      expect(knowledgeOf(sheet)).toEqual(
        Object.fromEntries(
          knowledgeSkills.map((skill) => [
            skill,
            {
              total,
              from: ['Intelligence: 3', `Bardic Knowledge: ${bonus}`],
            },
          ]),
        ),
      );
      const [training] = rowsOf(sheet, keys.arcaneArmorTraining);
      expect(training).toMatchObject({ counting: true });
      expect(
        sheet.calculated.prerequisites
          .filter(({ entryId }) => entryId === training?.entry._id)
          .map(({ met, view }) => [view, met]),
      ).not.toContainEqual(['current', false]);
      expect(
        sheet.calculated.warnings.filter(({ check }) =>
          check.startsWith('prerequisites.'),
        ),
      ).toEqual([]);
    },
    slow,
  );
});

describe('character 11 (Elf Wizard with Fleet-Footed)', () => {
  /** The sheet's feat slots, as the rule counts them. */
  const featSlotsOf = (sheet: Sheet) =>
    sheet.calculated.selectionRules.slots
      .filter(({ kind }) => kind === 'feat')
      .map(({ id, label, count, used, feats }) => ({
        id,
        label,
        count,
        used,
        feats,
      }));
  /** The warnings of the feat slots, the selection and the prerequisites. */
  const slotWarningsOf = (sheet: Sheet) =>
    sheet.calculated.warnings
      .filter(
        ({ check }) =>
          check.startsWith('featSlot') ||
          check.startsWith('selection') ||
          check.startsWith('prerequisites.'),
      )
      .map(({ check, kind, subject, message }) => ({
        check,
        kind,
        subject,
        message,
      }));
  const fleetSlotOf = (sheet: Sheet) =>
    `feat:${rowsOf(sheet, keys.fleetFooted)[0]?.entry._id}:0`;
  // Table: Character Advancement and Level-Dependent Bonuses (PRD
  // coreRulebook/classes.html:365-372): feats at 1st and 3rd level, two by
  // Wizard 4; ARG p. 22: Run as a bonus feat, in the trait's slot.
  const generalSlot = {
    id: 'feat:general',
    label: expect.any(String),
    count: 2,
    used: 2,
    feats: undefined,
  };

  test(
    'at Wizard 4, Run sits in Fleet-Footed’s own slot, which takes Run only, beside Toughness and Improved Initiative in its two feat slots, with no warning, and stays there on a reload',
    async () => {
      const sheet = await partyCharacter('11', keys.wizard, { levels: 4 });
      const fleetSlot = fleetSlotOf(sheet);
      expect(featSlotsOf(sheet)).toEqual([
        generalSlot,
        {
          id: fleetSlot,
          label: 'Fleet-Footed feats',
          count: 1,
          used: 1,
          feats: [String(idOf(keys.run))],
        },
      ]);
      const [run] = rowsOf(sheet, keys.run);
      expect(run).toMatchObject({
        counting: true,
        entry: {
          kind: 'feat',
          selectionSource: {
            kind: 'slot',
            grantedBy: {
              kind: 'entry',
              entryId: rowsOf(sheet, keys.fleetFooted)[0]?.entry._id,
            },
            slotIndex: 0,
          },
        },
      });
      expect(
        sheet.calculated.prerequisites.filter(
          ({ entryId }) => entryId === run?.entry._id,
        ),
      ).toEqual([]);
      for (const key of [keys.toughness, keys.improvedInitiative])
        expect(rowsOf(sheet, key), key).toMatchObject([{ counting: true }]);
      expect(slotWarningsOf(sheet)).toEqual([]);
      // The saved Selection, read again through the public query.
      const reloaded = await sheet.reload();
      expect(rowsOf(reloaded, keys.run)).toEqual([run]);
      expect(featSlotsOf(reloaded)).toEqual(featSlotsOf(sheet));
      expect(slotWarningsOf(reloaded)).toEqual([]);
    },
    slow,
  );

  test(
    'at Wizard 4 without Run, Fleet-Footed’s slot is empty and the sheet says one feat remains to select',
    async () => {
      const sheet = await partyCharacter('11', keys.wizard, {
        levels: 4,
        omit: [keys.run],
      });
      const fleetSlot = fleetSlotOf(sheet);
      expect(featSlotsOf(sheet)).toEqual([
        generalSlot,
        {
          id: fleetSlot,
          label: 'Fleet-Footed feats',
          count: 1,
          used: 0,
          feats: [String(idOf(keys.run))],
        },
      ]);
      expect(slotWarningsOf(sheet)).toEqual([
        {
          check: 'featSlotBudget',
          kind: 'incomplete',
          subject: fleetSlot,
          message: '1 fleet-footed feat remains to select.',
        },
      ]);
    },
    slow,
  );

  test(
    'at Wizard 4 with Improved Initiative in Fleet-Footed’s slot and Run in a general one, every feat counts and the sheet warns that Improved Initiative is not the slot’s feat',
    async () => {
      const sheet = await partyCharacter('11', keys.wizard, {
        levels: 4,
        place: { [keys.improvedInitiative]: 'trait', [keys.run]: 'general' },
      });
      expect(featSlotsOf(sheet)).toEqual([
        generalSlot,
        {
          id: fleetSlotOf(sheet),
          label: 'Fleet-Footed feats',
          count: 1,
          used: 1,
          feats: [String(idOf(keys.run))],
        },
      ]);
      for (const key of [keys.toughness, keys.improvedInitiative, keys.run])
        expect(rowsOf(sheet, key), key).toMatchObject([{ counting: true }]);
      // ARG p. 22: the slot takes Run only; the slot offers every feat and
      // the sheet warns.
      expect(slotWarningsOf(sheet)).toEqual([
        {
          check: 'featSlotType',
          kind: 'rules',
          subject: rowsOf(sheet, keys.improvedInitiative)[0]?.entry._id,
          message: 'Improved Initiative does not match this bonus feat slot.',
        },
      ]);
    },
    slow,
  );
});
