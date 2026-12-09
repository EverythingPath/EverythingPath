/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { FunctionReturnType } from 'convex/server';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import {
  releaseFixture,
  setMigrationAuthority,
} from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

// spell-browser-release-list (PRD #251, LA2): under a selected Catalog
// Release the Spell browser lists the release's Spells of a Spellcasting's
// list for a Character with no index rows for them, from the release's
// metadata and each Spell's global definition, without writing any. The
// release is the committed party scope narrowed to the rows of characters 3
// and 13, built from the pinned store and installed by the operator
// (tests/catalog/party-release-install.ts, as partySheets.integration.test.ts
// installs it). Every read and write below is a public function a signed-in
// player's client calls. Characters by number only.

const modules = import.meta.glob('./**/*.ts');
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const slow = 120_000;
const bard = 'pf1/6GjOjO6r3R06fLwE';
const cleric = 'pf1/SjFqQceVeVBzBwgn';
const grease = 'pf1/ik9u3eel5vfwrtb5';

/** The release's Bard list (13's class), by name, at its Bard levels. */
const bardList = [
  'Chord of Shards L1',
  'Cure Critical Wounds L4',
  'Cure Light Wounds L1',
  'Cure Light Wounds, Mass L5',
  'Cure Moderate Wounds L2',
  'Cure Serious Wounds L3',
  'Dancing Lights L0',
  'Daylight L3',
  'Detect Magic L0',
  "Eagle's Splendor L2",
  'Freedom of Movement L4',
  'Glitterdust L2',
  'Grease L1',
  'Hideous Laughter L1',
  'Mage Hand L0',
  'Mending L0',
  'Mirror Image L2',
  'Open/Close L0',
  'Read Magic L0',
  'Resistance L0',
  'Saving Finale L1',
  'Silence L2',
  'Suggestion L2',
  'Suggestion, Mass L5',
  'Summon Instrument L0',
];
/** The Bard list by level, the fixture campaign's Haste at 3. */
const bardLevels = [
  'Dancing Lights L0',
  'Detect Magic L0',
  'Mage Hand L0',
  'Mending L0',
  'Open/Close L0',
  'Read Magic L0',
  'Resistance L0',
  'Summon Instrument L0',
  'Chord of Shards L1',
  'Cure Light Wounds L1',
  'Grease L1',
  'Hideous Laughter L1',
  'Saving Finale L1',
  'Cure Moderate Wounds L2',
  "Eagle's Splendor L2",
  'Glitterdust L2',
  'Mirror Image L2',
  'Silence L2',
  'Suggestion L2',
  'Cure Serious Wounds L3',
  'Daylight L3',
  'Haste L3',
  'Cure Critical Wounds L4',
  'Freedom of Movement L4',
  'Cure Light Wounds, Mass L5',
  'Suggestion, Mass L5',
];
/** The release's Cleric list (3's class), by name, at its Cleric levels. */
const clericList = [
  'Air Walk L4',
  "Badger's Ferocity L3",
  'Breath of Life L5',
  'Cure Critical Wounds L4',
  'Cure Critical Wounds, Mass L8',
  'Cure Light Wounds L1',
  'Cure Light Wounds, Mass L5',
  'Cure Moderate Wounds L2',
  'Cure Serious Wounds L3',
  'Daylight L3',
  'Death Ward L4',
  'Detect Evil L1',
  'Detect Magic L0',
  "Eagle's Splendor L2",
  'Freedom of Movement L4',
  'Grace L2',
  'Guardian Armor L1',
  'Guidance L0',
  'Harm L6',
  'Heal L6',
  'Heal, Mass L9',
  'Mending L0',
  'Prayer L3',
  'Purify Food and Drink L0',
  'Read Magic L0',
  'Regenerate L7',
  'Resist Energy L2',
  'Resistance L0',
  'Restoration L4',
  'Restoration, Lesser L2',
  'Shield of Faith L1',
  'Silence L2',
];

let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>>;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
beforeAll(async () => {
  builder = await createPartyReleaseBuilder(['3', '13']);
  const first = await builder.build({ number: 1 });
  fixture = await releaseFixture(modules);
  await installPartyRelease(fixture.t, {
    artifactPath: first.artifactPath,
    number: 1,
    activate: true,
  });
}, slow);
afterAll(async () => {
  await builder?.dispose();
});

/** The stored global definition of a key (a read). */
async function globalId(key: string) {
  return await fixture.t.run(async (ctx) => {
    const row = await ctx.db
      .query('catalogEntry')
      .withIndex('by_scope_and_ruleIdentity', (q) =>
        q.eq('scope', 'global').eq('ruleIdentity', key),
      )
      .unique();
    if (!row) throw new Error(`No global ${key}`);
    return row._id;
  });
}

type Scope = {
  organizationId: string;
  campaignId: Id<'campaign'>;
  characterId: Id<'character'>;
};

/** A new Character of `campaignId` that takes one level of `classKey`. */
async function newCaster(
  campaignId: Id<'campaign'>,
  name: string,
  classKey: string,
) {
  const characterId = await fixture.owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name,
    kind: 'pc',
    operationId: `create-${name}`,
  });
  const scope: Scope = { organizationId: 'org', campaignId, characterId };
  const sheet = await fixture.owner.query(api.characterSheet.read, scope);
  const levelOne = sheet?.entries.find((row) => row.kind === 'classLevel');
  if (!levelOne) throw new Error('No first class level');
  const castingClassId = await globalId(classKey);
  await fixture.owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: levelOne._id,
    classEntryId: castingClassId,
    operationId: `level-${name}`,
  });
  return { scope, castingClassId };
}
type Caster = Awaited<ReturnType<typeof newCaster>>;

type BrowseResult = FunctionReturnType<typeof api.characterSheetSpells.browse>;
type BrowseRow = BrowseResult['page'][number];
type Filters = {
  spellLevel?: number;
  school?: string;
  search?: string;
  includeOtherLists?: boolean;
};

/** One browser page. */
async function browsePage(
  { scope, castingClassId }: Caster,
  filters: Filters,
  paginationOpts: {
    cursor: string | null;
    numItems: number;
  },
): Promise<BrowseResult> {
  return await fixture.owner.query(api.characterSheetSpells.browse, {
    ...scope,
    castingClassId,
    catalogReleaseNumber: 1,
    ...filters,
    paginationOpts,
  });
}

/** Every browser row with these filters, page by page to the end. */
async function browseAll(caster: Caster, filters: Filters = {}, numItems = 25) {
  const rows: BrowseRow[] = [];
  let cursor: string | null = null;
  for (let call = 0; call < 200; call++) {
    const page = await browsePage(caster, filters, { cursor, numItems });
    expect(page.page.length).toBeLessThanOrEqual(numItems);
    rows.push(...page.page);
    if (page.isDone) return rows;
    cursor = page.continueCursor;
  }
  throw new Error('Spell browser did not finish');
}
const named = (rows: readonly BrowseRow[]) =>
  rows.map((row) => `${row.name} L${row.spellLevel}`);
async function levels(caster: Caster) {
  const shown: string[] = [];
  for (const spellLevel of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    shown.push(...named(await browseAll(caster, { spellLevel })));
  return shown;
}

/** Every index row of a Character (a read). */
async function indexRowCount(characterId: Id<'character'>) {
  return await fixture.t.run(
    async (ctx) =>
      (
        await ctx.db
          .query('spellCatalogIndex')
          .withIndex('by_characterId_and_ruleIdentity', (q) =>
            q.eq('characterId', characterId),
          )
          .collect()
      ).length,
  );
}

test('a new Bard 1 browses the release’s 25 Bard Spells at their levels, writing no index row', async () => {
  const bardCaster = await newCaster(fixture.campaignId, 'bard', bard);
  const before = await indexRowCount(bardCaster.scope.characterId);
  // The fixture campaign's two seeded Spells: Haste is on the Bard list at
  // 3 and not in this release, so its index row shows it as before.
  expect(named(await browseAll(bardCaster))).toEqual([...bardList, 'Haste L3']);
  expect(await levels(bardCaster)).toEqual(bardLevels);
  const page = await browseAll(bardCaster, { spellLevel: 1 });
  expect(page.map(({ onList, recorded }) => ({ onList, recorded }))).toEqual(
    Array.from({ length: 5 }, () => ({ onList: true, recorded: false })),
  );
  expect(
    await fixture.owner.query(api.characterSheetSpells.browserInfo, {
      ...bardCaster.scope,
      castingClassId: bardCaster.castingClassId,
      catalogReleaseNumber: 1,
    }),
  ).toEqual({
    levels: [0, 1, 2, 3, 4, 5],
    defaultLevel: 0,
    schools: ['abj', 'con', 'div', 'enc', 'evo', 'ill', 'trs'],
    catalogReleaseNumber: 1,
  });
  // Paging by threes shows each Spell once, none skipped.
  expect(named(await browseAll(bardCaster, {}, 3))).toEqual([
    ...bardList,
    'Haste L3',
  ]);
  expect(await indexRowCount(bardCaster.scope.characterId)).toBe(before);
});

test('a new Cleric 1 browses the release’s 32 Cleric Spells at their levels', async () => {
  const caster = await newCaster(fixture.campaignId, 'cleric', cleric);
  const rows = await browseAll(caster);
  expect(rows).toHaveLength(32);
  expect(named(rows)).toEqual(clericList);
  expect(named(await browseAll(caster, { spellLevel: 1 }))).toEqual([
    'Cure Light Wounds L1',
    'Detect Evil L1',
    'Guardian Armor L1',
    'Shield of Faith L1',
  ]);
});

/** Index rows for the release's Spells `keep` names, as recording or installing them writes them. */
async function writeIndexRows(
  caster: Caster,
  keep: (name: string) => boolean = () => true,
) {
  await fixture.t.run(async (ctx) => {
    for (const row of await ctx.db
      .query('catalogReleaseSpellIndex')
      .collect()) {
      if (row.classTag !== '*' || !keep(row.name)) continue;
      const definition = await ctx.db
        .query('catalogEntry')
        .withIndex('by_scope_and_ruleIdentity', (q) =>
          q.eq('scope', 'global').eq('ruleIdentity', row.ruleIdentity),
        )
        .unique();
      if (!definition) throw new Error(`No global ${row.ruleIdentity}`);
      const bardLevel = row.levels.bard;
      await ctx.db.insert('spellCatalogIndex', {
        characterId: caster.scope.characterId,
        castingClassId: caster.castingClassId,
        catalogEntryId: definition._id,
        ruleIdentity: row.ruleIdentity,
        name: row.name,
        level: bardLevel ?? row.level,
        school: row.school,
        levels: row.levels,
        available: bardLevel !== undefined,
        recorded: false,
      });
    }
  });
}

/** Rows with other lists, a Spell off the Bard list marked. */
const withLists = (rows: readonly BrowseRow[]) =>
  rows.map(
    (row) => `${row.name} L${row.spellLevel}${row.onList ? '' : ' other'}`,
  );
/** A search's rows come by relevance: its names in alphabetical order. */
const sorted = (names: readonly string[]) => [...names].sort();

/**
 * Each filter's rows, literal: the release's Spells by their metadata (on
 * the Bard list at their Bard level, off it at their lowest), in name order,
 * then the fixture campaign's seeded Spells (Breeze, off the Bard list, at
 * 0; Haste on it at 3), which this release does not hold.
 */
async function expectFilters(caster: Caster) {
  expect(named(await browseAll(caster, { spellLevel: 2 }, 4))).toEqual([
    'Cure Moderate Wounds L2',
    "Eagle's Splendor L2",
    'Glitterdust L2',
    'Mirror Image L2',
    'Silence L2',
    'Suggestion L2',
  ]);
  expect(named(await browseAll(caster, { school: 'evo' }, 4))).toEqual([
    'Chord of Shards L1',
    'Dancing Lights L0',
    'Daylight L3',
    'Saving Finale L1',
  ]);
  expect(
    named(await browseAll(caster, { spellLevel: 1, school: 'con' }, 4)),
  ).toEqual(['Cure Light Wounds L1', 'Grease L1']);
  const cures = [
    'Cure Critical Wounds L4',
    'Cure Light Wounds L1',
    'Cure Light Wounds, Mass L5',
    'Cure Moderate Wounds L2',
    'Cure Serious Wounds L3',
  ];
  expect(sorted(named(await browseAll(caster, { search: 'cure' }, 4)))).toEqual(
    cures,
  );
  expect(
    sorted(
      named(await browseAll(caster, { search: 'cure', school: 'con' }, 4)),
    ),
  ).toEqual(cures);
  expect(named(await browseAll(caster, { search: 'hideous' }, 4))).toEqual([
    'Hideous Laughter L1',
  ]);
  expect(
    withLists(await browseAll(caster, { includeOtherLists: true }, 4)),
  ).toEqual([
    'Air Walk L4 other',
    "Badger's Ferocity L2 other",
    'Breath of Life L5 other',
    'Burning Hands L1 other',
    'Chord of Shards L1',
    'Cure Critical Wounds L4',
    'Cure Critical Wounds, Mass L8 other',
    'Cure Light Wounds L1',
    'Cure Light Wounds, Mass L5',
    'Cure Moderate Wounds L2',
    'Cure Serious Wounds L3',
    'Dancing Lights L0',
    'Daylight L3',
    'Death Ward L4 other',
    'Detect Evil L1 other',
    'Detect Magic L0',
    "Eagle's Splendor L2",
    'Elemental Body I L4 other',
    'Elemental Body II L5 other',
    'Elemental Body III L6 other',
    'Elemental Body IV L7 other',
    'Elemental Swarm L9 other',
    'Fire Seeds L6 other',
    'Fire Shield L3 other',
    'Fireball L3 other',
    'Freedom of Movement L4',
    'Glitterdust L2',
    'Grace L1 other',
    'Grease L1',
    'Guardian Armor L1 other',
    'Guidance L0 other',
    'Harm L6 other',
    'Heal L5 other',
    'Heal, Mass L9 other',
    'Hideous Laughter L1',
    'Incendiary Cloud L6 other',
    'Keen Edge L3 other',
    'Mage Hand L0',
    'Mending L0',
    'Mirror Image L2',
    'Open/Close L0',
    'Prayer L3 other',
    'Produce Flame L1 other',
    'Purify Food and Drink L0 other',
    'Read Magic L0',
    'Regenerate L7 other',
    'Resist Energy L1 other',
    'Resistance L0',
    'Restoration L4 other',
    'Restoration, Lesser L1 other',
    'Saving Finale L1',
    'Shield of Faith L1 other',
    'Silence L2',
    'Suggestion L2',
    'Suggestion, Mass L5',
    'Summon Instrument L0',
    'Wall of Fire L3 other',
    'Breeze L0 other',
    'Haste L3',
  ]);
  expect(
    withLists(
      await browseAll(caster, { includeOtherLists: true, spellLevel: 3 }, 4),
    ),
  ).toEqual([
    'Cure Serious Wounds L3',
    'Daylight L3',
    'Fire Shield L3 other',
    'Fireball L3 other',
    'Keen Edge L3 other',
    'Prayer L3 other',
    'Wall of Fire L3 other',
    'Haste L3',
  ]);
  expect(
    withLists(
      await browseAll(caster, { includeOtherLists: true, school: 'abj' }, 4),
    ),
  ).toEqual([
    'Freedom of Movement L4',
    'Grace L1 other',
    'Resist Energy L1 other',
    'Resistance L0',
    'Shield of Faith L1 other',
  ]);
  expect(
    withLists(
      await browseAll(caster, { includeOtherLists: true, search: 'wall' }, 4),
    ),
  ).toEqual(['Wall of Fire L3 other']);
}

test.each([
  ['without index rows', 'none'],
  ['with an index row for each release Spell', 'all'],
  ['with index rows for the release Spells before H only', 'some'],
] as const)(
  'every filter shows a Bard %s the literal rows of the release',
  async (_kind, indexed) => {
    const caster = await newCaster(
      fixture.campaignId,
      `filter bard ${indexed}`,
      bard,
    );
    if (indexed === 'all') await writeIndexRows(caster);
    if (indexed === 'some') await writeIndexRows(caster, (name) => name < 'H');
    expect(named(await browseAll(caster, {}, 4))).toEqual([
      ...bardList,
      'Haste L3',
    ]);
    expect(await levels(caster)).toEqual(bardLevels);
    await expectFilters(caster);
  },
  slow,
);

const levelOne = { spellLevel: 1 };

async function spellEntries(caster: Caster) {
  const sheet = await fixture.owner.query(
    api.characterSheet.read,
    caster.scope,
  );
  return (sheet?.entries ?? []).filter((entry) => entry.kind === 'spell');
}

async function record(
  caster: Caster,
  catalogEntryId: Id<'catalogEntry'>,
  operationId: string,
) {
  await fixture.owner.mutation(api.characterSheetSpells.record, {
    ...caster.scope,
    castingClassId: caster.castingClassId,
    catalogEntryId,
    operationId,
  });
}

test('Add from the browser records the Spell once, and the browser then shows it once, as recorded', async () => {
  const caster = await newCaster(fixture.campaignId, 'adding bard', bard);
  const [row] = (await browseAll(caster, { search: 'grease' })).filter(
    (found) => found.ruleIdentity === grease,
  );
  if (!row) throw new Error('No Grease row');
  // The row names the Spell's global definition: Add records it by that ID.
  expect(row.catalogEntryId).toBe(await globalId(grease));
  await record(caster, row.catalogEntryId, 'add-grease');
  expect(
    (await spellEntries(caster)).map((entry) => ({
      catalogEntryId: entry.catalogEntryId,
      state: entry.state,
    })),
  ).toEqual([
    {
      catalogEntryId: row.catalogEntryId,
      state: { kind: 'spell', castingClassId: caster.castingClassId, level: 1 },
    },
  ]);
  expect(
    (await browseAll(caster, levelOne, 2)).map(
      (found) => `${found.name} L${found.spellLevel} ${found.recorded}`,
    ),
  ).toEqual([
    'Grease L1 true',
    'Chord of Shards L1 false',
    'Cure Light Wounds L1 false',
    'Hideous Laughter L1 false',
    'Saving Finale L1 false',
  ]);
  expect(named(await browseAll(caster, {}, 4))).toEqual([
    'Grease L1',
    ...bardList.filter((name) => name !== 'Grease L1'),
    'Haste L3',
  ]);
});

test('a Character in an ordinary campaign, without fixture seeds, browses the same Bard list', async () => {
  await setMigrationAuthority(fixture.t, 'sheet');
  const campaignId = await ordinaryCampaign('Ordinary campaign');
  const caster = await newCaster(campaignId, 'ordinary bard', bard);
  expect(await indexRowCount(caster.scope.characterId)).toBe(0);
  expect(named(await browseAll(caster))).toEqual(bardList);
  expect(named(await browseAll(caster, { spellLevel: 0 }))).toEqual([
    'Dancing Lights L0',
    'Detect Magic L0',
    'Mage Hand L0',
    'Mending L0',
    'Open/Close L0',
    'Read Magic L0',
    'Resistance L0',
    'Summon Instrument L0',
  ]);
  expect(await indexRowCount(caster.scope.characterId)).toBe(0);
});

/** A new campaign of the owner's organization, without fixture seeds. */
async function ordinaryCampaign(name: string) {
  return await fixture.t.run((ctx) =>
    ctx.db.insert('campaign', {
      name,
      description: '',
      organizationId: 'org',
      ownerId: 'test|owner',
    }),
  );
}

/** The browser's level-1 Grease rows for a Character. */
async function greaseRows(caster: Caster) {
  return (await browseAll(caster, levelOne)).filter(
    (row) => row.name === 'Grease',
  );
}

test('a Bard without index rows does not see a Spell its campaign customized, until spell-copy-index-rows gives the copy an index row', async () => {
  const campaignId = await ordinaryCampaign('Customizing campaign');
  const first = await newCaster(campaignId, 'customizing bard', bard);
  const original = await globalId(grease);
  await record(first, original, 'customizing-grease');
  await fixture.owner.mutation(api.catalogCopies.customizeForCampaign, {
    ...first.scope,
    catalogEntryId: original,
    operationId: 'customize-grease',
  });
  const joiner = await newCaster(campaignId, 'joining bard', bard);
  expect(await indexRowCount(joiner.scope.characterId)).toBe(0);
  expect(await greaseRows(joiner)).toEqual([]);
  const rows = named(await browseAll(joiner));
  expect(rows).toHaveLength(24);
  expect(rows).toEqual(bardList.filter((name) => name !== 'Grease L1'));
});

test('a copy saved to the campaign catalog, not preferred, leaves a joining Bard the original Grease once', async () => {
  const campaignId = await ordinaryCampaign('Saving campaign');
  const first = await newCaster(campaignId, 'saving bard', bard);
  const original = await globalId(grease);
  await record(first, original, 'saving-grease');
  const [entry] = await spellEntries(first);
  if (!entry) throw new Error('No recorded Grease');
  const personal = await fixture.owner.mutation(api.catalogCopies.detach, {
    ...first.scope,
    target: { kind: 'entry', entryId: entry._id },
    operationId: 'detach-grease',
  });
  await fixture.owner.mutation(api.catalogCopies.saveToCatalog, {
    ...first.scope,
    catalogEntryId: personal,
    operationId: 'save-grease',
  });
  expect(
    await fixture.t.run(async (ctx) => {
      const saved = await ctx.db.get('catalogEntry', personal);
      return {
        scope: saved?.scope,
        copiedFrom: saved?.copiedFrom,
        campaignPreference: saved?.campaignPreference ?? false,
      };
    }),
  ).toEqual({
    scope: 'campaign',
    copiedFrom: original,
    campaignPreference: false,
  });
  const joiner = await newCaster(campaignId, 'saved joining bard', bard);
  expect((await greaseRows(joiner)).map((row) => row.catalogEntryId)).toEqual([
    original,
  ]);
  expect(named(await browseAll(joiner))).toEqual(bardList);
});
