/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, expect, test as vitestTest } from 'vitest';
import type { FunctionReturnType } from 'convex/server';
import {
  observePaginatedPages,
  refuseRepeatedPaginatedQueries,
} from '../tests/convex-paginated-queries';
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
import {
  inBothPagings,
  productionPaging,
} from './catalogReleaseSpellList.paging-test-helper';
import { holdScheduledFunctions } from '../tests/catalog-copy-turns';

holdScheduledFunctions();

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
// Each case runs twice: as convex-test pages, and as a deployment pages
// (`productionPaging`).
const test = inBothPagings(vitestTest);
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
    endCursor?: string;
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

test('a Bard joining a campaign that customized Grease sees the copy once among its 25 Spells: spell-copy-index-rows gives the copy an index row', async () => {
  const campaignId = await ordinaryCampaign('Customizing campaign');
  const first = await newCaster(campaignId, 'customizing bard', bard);
  const original = await globalId(grease);
  await record(first, original, 'customizing-grease');
  const copyId = await fixture.owner.mutation(
    api.catalogCopies.customizeForCampaign,
    {
      ...first.scope,
      catalogEntryId: original,
      operationId: 'customize-grease',
    },
  );
  const joiner = await newCaster(campaignId, 'joining bard', bard);
  expect(await indexRowCount(joiner.scope.characterId)).toBe(1);
  expect((await greaseRows(joiner)).map((row) => row.catalogEntryId)).toEqual([
    copyId,
  ]);
  const rows = named(await browseAll(joiner));
  expect(rows).toHaveLength(25);
  // The copy is an index row: it follows the release's rows.
  expect(rows).toEqual([
    ...bardList.filter((name) => name !== 'Grease L1'),
    'Grease L1',
  ]);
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

// spell-browser-add-paging (PRD #251, LA2): the client holds its browser
// pages as convex-helpers' `usePaginatedQuery` does, each loaded page pinned
// at its end and the last one open. An Add or a removal re-runs every page
// with its cursor and end: each pinned page returns its end, the last one is
// done, and every Spell of the list is on exactly one page. A Spell may move
// from one page to its neighbour; none shows twice and none is lost.

/** A loaded page as the client holds it: its cursor, and its end once pinned. */
type HeldPage = { cursor: string | null; endCursor?: string };

/** Pages of two to the end, as the client holds them once each is loaded. */
async function holdPages(caster: Caster, filters: Filters) {
  const pages: HeldPage[] = [];
  let cursor: string | null = null;
  for (let call = 0; call < 20; call++) {
    const page = await browsePage(caster, filters, { cursor, numItems: 2 });
    if (page.isDone) return [...pages, { cursor }];
    pages.push({ cursor, endCursor: page.continueCursor });
    cursor = page.continueCursor;
  }
  throw new Error('Spell browser did not finish');
}

/** Each held page read again, as its subscription re-runs: its names. */
async function reread(
  caster: Caster,
  filters: Filters,
  pages: readonly HeldPage[],
) {
  const names: string[][] = [];
  for (const [index, held] of pages.entries()) {
    const page = await browsePage(caster, filters, { ...held, numItems: 2 });
    expect(page.pageStatus ?? null).toBeNull();
    if (held.endCursor) expect(page.continueCursor).toBe(held.endCursor);
    expect(page.isDone).toBe(index === pages.length - 1);
    names.push(page.page.map((row) => row.name));
  }
  return names;
}

/** Records the Spell the browser shows by this name. */
async function add(caster: Caster, filters: Filters, name: string) {
  const row = (await browseAll(caster, filters)).find(
    (found) => found.name === name,
  );
  if (!row) throw new Error(`No ${name} row`);
  await record(caster, row.catalogEntryId, `add-${name}`);
}

/** Removes the Character's one recorded Spell. */
async function removeOnly(caster: Caster) {
  const [entry] = await spellEntries(caster);
  if (!entry) throw new Error('No recorded Spell');
  await fixture.owner.mutation(api.characterSheetSpells.remove, {
    ...caster.scope,
    entryId: entry._id,
    operationId: `remove-${entry._id}`,
  });
}

/** A new Bard of a new ordinary campaign. */
async function ordinaryBard(name: string) {
  await setMigrationAuthority(fixture.t, 'sheet');
  const campaignId = await ordinaryCampaign(`${name} campaign`);
  return await newCaster(campaignId, name, bard);
}

const levelOneNames = [
  'Chord of Shards',
  'Cure Light Wounds',
  'Grease',
  'Hideous Laughter',
  'Saving Finale',
];

test('open pages of a level stay whole after an Add on page 1 and after a removal', async () => {
  const caster = await ordinaryBard('paging bard');
  const pages = await holdPages(caster, levelOne);
  expect(await reread(caster, levelOne, pages)).toEqual([
    ['Chord of Shards', 'Cure Light Wounds'],
    ['Grease', 'Hideous Laughter'],
    ['Saving Finale'],
    [],
  ]);
  // Grease moves to the front: page 1 reads to its end and holds three,
  // page 2 loses it.
  await add(caster, levelOne, 'Grease');
  const afterAdd = await reread(caster, levelOne, pages);
  expect(afterAdd).toEqual([
    ['Grease', 'Chord of Shards', 'Cure Light Wounds'],
    ['Hideous Laughter'],
    ['Saving Finale'],
    [],
  ]);
  expect(afterAdd.flat().sort()).toEqual(levelOneNames);
  const loaded = await holdPages(caster, levelOne);
  expect(await reread(caster, levelOne, loaded)).toEqual([
    ['Grease', 'Chord of Shards'],
    ['Cure Light Wounds', 'Hideous Laughter'],
    ['Saving Finale'],
    [],
  ]);
  // Grease returns to its place on page 2.
  await removeOnly(caster);
  const afterRemoval = await reread(caster, levelOne, loaded);
  expect(afterRemoval).toEqual([
    ['Chord of Shards'],
    ['Cure Light Wounds', 'Grease', 'Hideous Laughter'],
    ['Saving Finale'],
    [],
  ]);
  expect(afterRemoval.flat().sort()).toEqual(levelOneNames);
});

test('open pages whose end lies among the recorded Spells stay whole after an Add that sorts first', async () => {
  const caster = await ordinaryBard('paging recorded bard');
  for (const name of ['Cure Light Wounds', 'Grease', 'Hideous Laughter'])
    await add(caster, levelOne, name);
  // Page 1 ends after the second recorded Spell; the three recorded Spells'
  // stored rows, each replaced by its release row, take two pages of two.
  const pages = await holdPages(caster, levelOne);
  expect(pages[1]?.cursor).toBe('release-spells:1:2');
  expect(await reread(caster, levelOne, pages)).toEqual([
    ['Cure Light Wounds', 'Grease'],
    ['Hideous Laughter', 'Chord of Shards'],
    ['Saving Finale'],
    [],
    [],
  ]);
  // Chord of Shards becomes the first recorded Spell: page 1 still ends
  // after the second, and Grease moves to page 2.
  await add(caster, levelOne, 'Chord of Shards');
  const afterAdd = await reread(caster, levelOne, pages);
  expect(afterAdd).toEqual([
    ['Chord of Shards', 'Cure Light Wounds'],
    ['Grease', 'Hideous Laughter'],
    ['Saving Finale'],
    [],
    [],
  ]);
  expect(afterAdd.flat().sort()).toEqual(levelOneNames);
});

test('open pages with a school filter stay whole after an Add and a removal', async () => {
  const caster = await ordinaryBard('paging school bard');
  const filters = { spellLevel: 1, school: 'con' };
  const pages = await holdPages(caster, filters);
  expect(await reread(caster, filters, pages)).toEqual([
    ['Cure Light Wounds', 'Grease'],
    [],
  ]);
  await add(caster, filters, 'Grease');
  expect(await reread(caster, filters, pages)).toEqual([
    ['Grease', 'Cure Light Wounds'],
    [],
  ]);
  const loaded = await holdPages(caster, filters);
  await removeOnly(caster);
  expect(await reread(caster, filters, loaded)).toEqual([
    ['Cure Light Wounds'],
    ['Grease'],
  ]);
});

test('open pages of a search stay whole after an Add and a removal', async () => {
  const caster = await ordinaryBard('paging search bard');
  const filters = { search: 'cure' };
  const cures = [
    'Cure Critical Wounds',
    'Cure Light Wounds',
    'Cure Light Wounds, Mass',
    'Cure Moderate Wounds',
    'Cure Serious Wounds',
  ];
  const pages = await holdPages(caster, filters);
  expect(await reread(caster, filters, pages)).toEqual([
    ['Cure Moderate Wounds'],
    ['Cure Light Wounds, Mass', 'Cure Serious Wounds'],
    ['Cure Critical Wounds', 'Cure Light Wounds'],
    [],
  ]);
  await add(caster, filters, 'Cure Moderate Wounds');
  expect(await reread(caster, filters, pages)).toEqual([
    ['Cure Moderate Wounds'],
    ['Cure Light Wounds, Mass', 'Cure Serious Wounds'],
    ['Cure Critical Wounds', 'Cure Light Wounds'],
    [],
  ]);
  const loaded = await holdPages(caster, filters);
  await removeOnly(caster);
  // Page 1 held the recorded Spell and the first search match, Cure
  // Critical Wounds, Mass, which is off the Bard list; the removed Spell
  // returns to its match, the second, inside page 2. Page 1 is empty and
  // every match is still shown once.
  const afterRemoval = await reread(caster, filters, loaded);
  expect(afterRemoval).toEqual([
    [],
    ['Cure Moderate Wounds', 'Cure Light Wounds, Mass'],
    ['Cure Serious Wounds', 'Cure Critical Wounds'],
    ['Cure Light Wounds'],
    [],
  ]);
  expect(afterRemoval.flat().sort()).toEqual(cures);
});

test('an Add gives a Spell shown from release metadata its index row, and the open pages stay whole', async () => {
  const caster = await ordinaryBard('paging indexed bard');
  await writeIndexRows(caster, (name) => name < 'H');
  const hideousLaughter = (await browseAll(caster, levelOne)).find(
    (row) => row.name === 'Hideous Laughter',
  )?.ruleIdentity;
  if (!hideousLaughter) throw new Error('No Hideous Laughter');
  const indexRows = () =>
    fixture.t.run(
      async (ctx) =>
        (
          await ctx.db
            .query('spellCatalogIndex')
            .withIndex('by_characterId_and_ruleIdentity', (q) =>
              q
                .eq('characterId', caster.scope.characterId)
                .eq('ruleIdentity', hideousLaughter),
            )
            .collect()
        ).length,
    );
  // The stored rows at level 1 (Chord of Shards, Cure Light Wounds and
  // Grease, each replaced by its release row) take two native pages of two.
  const pages = await holdPages(caster, levelOne);
  expect(await reread(caster, levelOne, pages)).toEqual([
    ['Chord of Shards', 'Cure Light Wounds'],
    ['Grease', 'Hideous Laughter'],
    ['Saving Finale'],
    [],
    [],
  ]);
  expect(await indexRows()).toBe(0);
  await add(caster, levelOne, 'Hideous Laughter');
  expect(await indexRows()).toBe(1);
  const afterAdd = await reread(caster, levelOne, pages);
  expect(afterAdd).toEqual([
    ['Hideous Laughter', 'Chord of Shards', 'Cure Light Wounds'],
    ['Grease'],
    ['Saving Finale'],
    [],
    [],
  ]);
  expect(afterAdd.flat().sort()).toEqual(levelOneNames);
  // Removed, it keeps its index row and returns to page 2.
  await removeOnly(caster);
  expect(await indexRows()).toBe(1);
  expect(await reread(caster, levelOne, pages)).toEqual([
    ['Chord of Shards', 'Cure Light Wounds'],
    ['Grease', 'Hideous Laughter'],
    ['Saving Finale'],
    [],
    [],
  ]);
});

test('the final page read again to its saved end is done', async () => {
  const caster = await ordinaryBard('paging final bard');
  const pages = await holdPages(caster, levelOne);
  const last = pages.at(-1);
  if (!last) throw new Error('No page');
  const final = await browsePage(caster, levelOne, { ...last, numItems: 2 });
  expect(final.isDone).toBe(true);
  const replayed = await browsePage(caster, levelOne, {
    ...last,
    endCursor: final.continueCursor,
    numItems: 2,
  });
  expect(replayed).toMatchObject({
    page: [],
    isDone: true,
    continueCursor: final.continueCursor,
  });
});

// spell-browser-add-paging: a split where a stored page's budget stops it
// names a place, the last row its first half passed, never a count of rows, so both halves keep the stored page's interval whatever is added to
// it or removed from it after the split. The stored rows are one-off Spells
// of an ordinary Bard's campaign, recorded at level 1 in a school the
// release's Bard list has none of at that level, so the level-1 `nec` pages
// hold only them; a few have long descriptions, which spend a page's default
// read budget (256,000 bytes).

const storedFilters = { spellLevel: 1, school: 'nec' };
const pageNames = (page: BrowseResult) => page.page.map((row) => row.name);

/** One-off Spells of the caster's campaign, each with a description of `bytes`. */
async function oneOffSpells(
  caster: Caster,
  tag: string,
  spells: ReadonlyArray<readonly [string, number]>,
) {
  const ids = new Map<string, Id<'catalogEntry'>>();
  for (const [name, bytes] of spells) {
    const entryId = await fixture.owner.mutation(
      api.catalogCopies.createOneOff,
      {
        ...caster.scope,
        operationId: `${tag}-definition-${name}`,
        definition: {
          name,
          modifiers: [],
          sources: [],
          stacksWithItself: false,
          description: 'x'.repeat(bytes),
          detail: { kind: 'spell', levels: {}, school: 'nec' },
        },
      },
    );
    const definition = await fixture.t.run((ctx) =>
      ctx.db.get('characterSheetEntry', entryId),
    );
    if (definition?.kind !== 'spell') throw new Error(`No one-off ${name}`);
    ids.set(name, definition.catalogEntryId);
  }
  return ids;
}

/** Records one of `ids` at level 1 (an Add): its Spell entry. */
async function recordStored(
  caster: Caster,
  ids: ReadonlyMap<string, Id<'catalogEntry'>>,
  name: string,
) {
  const catalogEntryId = ids.get(name);
  if (!catalogEntryId) throw new Error(`No one-off ${name}`);
  return await fixture.owner.mutation(api.characterSheetSpells.record, {
    ...caster.scope,
    castingClassId: caster.castingClassId,
    catalogEntryId,
    operationId: `record-${caster.scope.characterId}-${name}`,
    level: 1,
  });
}

async function removeEntry(caster: Caster, entryId: Id<'characterSheetEntry'>) {
  await fixture.owner.mutation(api.characterSheetSpells.remove, {
    ...caster.scope,
    entryId,
    operationId: `remove-${entryId}`,
  });
}

/** A stored page of the level-1 `nec` rows, with an end once pinned. */
function storedPage(caster: Caster, numItems: number) {
  return (cursor: string | null, endCursor?: string) =>
    browsePage(caster, storedFilters, {
      cursor,
      numItems,
      ...(endCursor ? { endCursor } : {}),
    });
}

test(
  'three open pages of 25 split by an Add hold each stored Spell once after two removals',
  async () => {
    const caster = await ordinaryBard('stored split defaults bard');
    const label = (index: number) => `Review ${String(index).padStart(2, '0')}`;
    // Review 00 and 25 have 100,000-byte descriptions and Review 01 60,000.
    const ids = await oneOffSpells(
      caster,
      'defaults',
      Array.from(
        { length: 53 },
        (_, index) =>
          [
            label(index),
            index === 0 || index === 25 ? 100_000 : index === 1 ? 60_000 : 0,
          ] as const,
      ),
    );
    const reviewZero = await recordStored(caster, ids, 'Review 00');
    for (let index = 2; index <= 52; index++)
      await recordStored(caster, ids, label(index));
    const read = storedPage(caster, 25);
    const first = await read(null);
    const second = await read(first.continueCursor);
    const third = await read(second.continueCursor);
    expect([first, second, third].map(pageNames)).toEqual([
      [
        'Review 00',
        'Review 02',
        'Review 03',
        'Review 04',
        'Review 05',
        'Review 06',
        'Review 07',
        'Review 08',
        'Review 09',
        'Review 10',
        'Review 11',
        'Review 12',
        'Review 13',
        'Review 14',
        'Review 15',
        'Review 16',
        'Review 17',
        'Review 18',
        'Review 19',
        'Review 20',
        'Review 21',
        'Review 22',
        'Review 23',
        'Review 24',
        'Review 25',
      ],
      [
        'Review 26',
        'Review 27',
        'Review 28',
        'Review 29',
        'Review 30',
        'Review 31',
        'Review 32',
        'Review 33',
        'Review 34',
        'Review 35',
        'Review 36',
        'Review 37',
        'Review 38',
        'Review 39',
        'Review 40',
        'Review 41',
        'Review 42',
        'Review 43',
        'Review 44',
        'Review 45',
        'Review 46',
        'Review 47',
        'Review 48',
        'Review 49',
        'Review 50',
      ],
      ['Review 51', 'Review 52'],
    ]);
    expect(third.isDone).toBe(true);
    // The Add re-runs page 1 pinned at its end: 26 rows, past its budget at
    // Review 25, so it splits after Review 24, the last row it showed.
    const reviewOne = await recordStored(caster, ids, 'Review 01');
    const whole = await read(null, first.continueCursor);
    expect(whole).toMatchObject({
      isDone: false,
      continueCursor: first.continueCursor,
      pageStatus: 'SplitRequired',
    });
    expect(pageNames(whole)).toEqual([
      'Review 00',
      'Review 01',
      'Review 02',
      'Review 03',
      'Review 04',
      'Review 05',
      'Review 06',
      'Review 07',
      'Review 08',
      'Review 09',
      'Review 10',
      'Review 11',
      'Review 12',
      'Review 13',
      'Review 14',
      'Review 15',
      'Review 16',
      'Review 17',
      'Review 18',
      'Review 19',
      'Review 20',
      'Review 21',
      'Review 22',
      'Review 23',
      'Review 24',
    ]);
    const split = whole.splitCursor;
    if (!split) throw new Error('No split cursor');
    expect(split).toMatch(/^release-base-after:1:/);
    // Both removals land before the halves' subscriptions first read.
    await removeEntry(caster, reviewZero);
    await removeEntry(caster, reviewOne);
    const pages = [
      await read(null, split),
      await read(split, first.continueCursor),
      await read(first.continueCursor, second.continueCursor),
      await read(second.continueCursor),
    ];
    expect(pages.map(pageNames)).toEqual([
      [
        'Review 02',
        'Review 03',
        'Review 04',
        'Review 05',
        'Review 06',
        'Review 07',
        'Review 08',
        'Review 09',
        'Review 10',
        'Review 11',
        'Review 12',
        'Review 13',
        'Review 14',
        'Review 15',
        'Review 16',
        'Review 17',
        'Review 18',
        'Review 19',
        'Review 20',
        'Review 21',
        'Review 22',
        'Review 23',
        'Review 24',
      ],
      ['Review 25'],
      [
        'Review 26',
        'Review 27',
        'Review 28',
        'Review 29',
        'Review 30',
        'Review 31',
        'Review 32',
        'Review 33',
        'Review 34',
        'Review 35',
        'Review 36',
        'Review 37',
        'Review 38',
        'Review 39',
        'Review 40',
        'Review 41',
        'Review 42',
        'Review 43',
        'Review 44',
        'Review 45',
        'Review 46',
        'Review 47',
        'Review 48',
        'Review 49',
        'Review 50',
      ],
      ['Review 51', 'Review 52'],
    ]);
    for (const page of pages) expect(page.pageStatus ?? null).toBeNull();
    expect(pages.map((page) => page.continueCursor)).toEqual([
      split,
      first.continueCursor,
      second.continueCursor,
      third.continueCursor,
    ]);
    expect(pages.map((page) => page.isDone)).toEqual([
      false,
      false,
      false,
      true,
    ]);
  },
  slow,
);

/**
 * Interval A to C on a stored page of three, and Interval D on the next:
 * Interval A and C have 100,000-byte descriptions, and Interval AB, which
 * sorts between A and B, 60,000. The Add of Interval AB re-runs page 1
 * pinned at its end, past its budget at Interval C, so it splits after
 * Interval B.
 */
async function splitInterval(name: string) {
  const caster = await ordinaryBard(name);
  const ids = await oneOffSpells(caster, name, [
    ['Interval A', 100_000],
    ['Interval AA', 0],
    ['Interval AB', 60_000],
    ['Interval B', 0],
    ['Interval C', 100_000],
    ['Interval D', 0],
  ]);
  const entries = new Map<string, Id<'characterSheetEntry'>>();
  for (const label of ['Interval A', 'Interval B', 'Interval C', 'Interval D'])
    entries.set(label, await recordStored(caster, ids, label));
  const read = storedPage(caster, 3);
  const first = await read(null);
  const second = await read(first.continueCursor);
  expect([first, second].map(pageNames)).toEqual([
    ['Interval A', 'Interval B', 'Interval C'],
    ['Interval D'],
  ]);
  await recordStored(caster, ids, 'Interval AB');
  const whole = await read(null, first.continueCursor);
  expect(whole).toMatchObject({
    continueCursor: first.continueCursor,
    pageStatus: 'SplitRequired',
  });
  expect(pageNames(whole)).toEqual(['Interval A', 'Interval AB', 'Interval B']);
  const split = whole.splitCursor;
  if (!split) throw new Error('No split cursor');
  expect(split).toMatch(/^release-base-after:1:/);
  return { caster, ids, entries, read, first, split };
}

test(
  'a stored page split after Interval B holds no Spell twice once the rows of Interval A and B are removed',
  async () => {
    const { caster, entries, read, first, split } = await splitInterval(
      'stored split removal bard',
    );
    for (const label of ['Interval A', 'Interval B']) {
      const entryId = entries.get(label);
      if (!entryId) throw new Error(`No ${label} entry`);
      await removeEntry(caster, entryId);
    }
    const pages = [
      await read(null, split),
      await read(split, first.continueCursor),
      await read(first.continueCursor),
    ];
    expect(pages.map(pageNames)).toEqual([
      ['Interval AB'],
      ['Interval C'],
      ['Interval D'],
    ]);
    expect(pages.map((page) => page.continueCursor).slice(0, 2)).toEqual([
      split,
      first.continueCursor,
    ]);
  },
  slow,
);

test(
  'a stored split half resumed without an end reads on from its place as an ordinary page',
  async () => {
    const { read, first, split } = await splitInterval(
      'stored split resumed bard',
    );
    const resumed = await read(split);
    expect(resumed).toMatchObject({
      isDone: false,
      continueCursor: first.continueCursor,
    });
    expect(resumed.pageStatus ?? null).toBeNull();
    expect(pageNames(resumed)).toEqual(['Interval C']);
    const next = await read(resumed.continueCursor);
    expect(pageNames(next)).toEqual(['Interval D']);
    expect(next.isDone).toBe(true);
  },
  slow,
);

test(
  'an Add into the first half of a stored split appears once, on that half',
  async () => {
    const { caster, ids, read, first, split } = await splitInterval(
      'stored split add bard',
    );
    await recordStored(caster, ids, 'Interval AA');
    const pages = [
      await read(null, split),
      await read(split, first.continueCursor),
      await read(first.continueCursor),
    ];
    expect(pages.map(pageNames)).toEqual([
      ['Interval A', 'Interval AA', 'Interval AB', 'Interval B'],
      ['Interval C'],
      ['Interval D'],
    ]);
  },
  slow,
);

test(
  'a stored split cursor of the counted form is answered as an invalid cursor',
  async () => {
    const caster = await ordinaryBard('stored split old form bard');
    await expect(
      browsePage(caster, storedFilters, {
        cursor: 'release-base-at:1:2/3:',
        numItems: 3,
      }),
    ).rejects.toThrow(/InvalidCursor/);
  },
  slow,
);

type Syscall = (op: string, arg: string) => Promise<string>;
type NativeDocument = Record<string, unknown>;
type PageRequest = {
  endCursor?: string | null;
  query: { source: { type: string; indexName: string } };
};

/** The fields a native cursor of `indexName` (`<table>.<index>`) holds. */
function nativeCursorFields(indexName: string, isSearch: boolean) {
  if (isSearch) return ['_id'];
  const [table = '', index] = indexName.split('.');
  const definition = (
    schema.tables as unknown as Record<
      string,
      { export(): { indexes: { indexDescriptor: string; fields: string[] }[] } }
    >
  )[table];
  const fields = definition
    ?.export()
    .indexes.find(({ indexDescriptor }) => indexDescriptor === index)?.fields;
  if (!fields) throw new Error(`No index ${indexName}`);
  return [...fields, '_creationTime', '_id'];
}

/**
 * Runs `read` with Convex's page answers for `table` changed as a deployment
 * would give them, through the `Convex.asyncSyscall` global that `paginate`
 * calls, for every read `read` makes: each answer's rows pass through
 * `rewrite`, and with a `limit` a read to an explicit end that returns more
 * rows than it is cut to its first `limit`, `SplitRequired`, the requested
 * end as its `continueCursor` and its first row's cursor as its
 * `splitCursor`. (convex-test answers a cut read with the last row read as
 * its `continueCursor`, so the deployment's answer is injected.)
 */
async function withNativeAnswers<T>(
  table: string,
  {
    limit,
    rewrite,
  }: {
    limit?: number;
    rewrite?: (row: NativeDocument) => NativeDocument;
  },
  read: () => Promise<T>,
) {
  const host = (globalThis as unknown as { Convex: object }).Convex;
  const descriptor = Object.getOwnPropertyDescriptor(host, 'asyncSyscall');
  const getSyscall = descriptor?.get?.bind(host);
  if (!descriptor || !getSyscall)
    throw new Error('No Convex.asyncSyscall getter');
  Object.defineProperty(host, 'asyncSyscall', {
    configurable: true,
    get() {
      const syscall = getSyscall() as Syscall;
      return async (op: string, arg: string) => {
        const answer = await syscall(op, arg);
        if (op !== '1.0/queryPage') return answer;
        const request = JSON.parse(arg) as PageRequest;
        const { indexName, type } = request.query.source;
        if (!indexName.startsWith(`${table}.`)) return answer;
        const result = JSON.parse(answer) as { page: NativeDocument[] };
        const page = rewrite ? result.page.map(rewrite) : result.page;
        if (limit === undefined || !request.endCursor || page.length <= limit)
          return JSON.stringify({ ...result, page });
        const [first] = page;
        const fields = nativeCursorFields(indexName, type === 'Search');
        return JSON.stringify({
          page: page.slice(0, limit),
          isDone: false,
          continueCursor: request.endCursor,
          splitCursor: JSON.stringify(
            fields.map((field) => JSON.stringify(first?.[field])),
          ),
          pageStatus: 'SplitRequired',
        });
      };
    },
  });
  try {
    return await read();
  } finally {
    Object.defineProperty(host, 'asyncSyscall', descriptor);
  }
}

/**
 * A page pinned at `endCursor` read as the browser's hook reads it: a page
 * answered with a split is read again as its two halves, each the same way.
 * Each page's names, in order.
 */
async function readSplitting(
  read: (cursor: string | null, endCursor: string) => Promise<BrowseResult>,
  { cursor, endCursor }: { cursor: string | null; endCursor: string },
  depth = 0,
): Promise<string[][]> {
  if (depth > 8) throw new Error('A page kept splitting');
  const page = await read(cursor, endCursor);
  expect(page.continueCursor).toBe(endCursor);
  if (page.pageStatus !== 'SplitRequired') return [pageNames(page)];
  const split = page.splitCursor;
  if (!split) throw new Error('No split cursor');
  return [
    ...(await readSplitting(read, { cursor, endCursor: split }, depth + 1)),
    ...(await readSplitting(read, { cursor: split, endCursor }, depth + 1)),
  ];
}

// Injected: production cuts a read with an end only at a transaction limit
// (the function's own, not the query's), so this case runs once.
vitestTest(
  'a stored page Convex cuts short answers with the split, not a short page (native SplitRequired injected)',
  async () => {
    const caster = await ordinaryBard('stored native split bard');
    const ids = await oneOffSpells(caster, 'native', [
      ['Native A', 0],
      ['Native B', 0],
      ['Native C', 0],
      ['Native D', 0],
      ['Native E', 0],
    ]);
    for (const label of [
      'Native A',
      'Native B',
      'Native C',
      'Native D',
      'Native E',
    ])
      await recordStored(caster, ids, label);
    const read = storedPage(caster, 4);
    const first = await read(null);
    expect(pageNames(first)).toEqual([
      'Native A',
      'Native B',
      'Native C',
      'Native D',
    ]);
    // The injected two-row limit stays in force while every half is read:
    // each is parted at Convex's split cursor, so each reads fewer rows.
    const pages = await withNativeAnswers(
      'spellCatalogIndex',
      { limit: 2 },
      () =>
        readSplitting(read, { cursor: null, endCursor: first.continueCursor }),
    );
    expect(pages).toEqual([
      ['Native A'],
      ['Native B'],
      ['Native C', 'Native D'],
    ]);
    expect(pageNames(await read(first.continueCursor))).toEqual(['Native E']);
  },
  slow,
);

// Injected: production cuts a read with an end only at a transaction limit
// (the function's own, not the query's), so this case runs once.
vitestTest(
  'a release search page Convex cuts short is parted at its split cursor, and its halves hold each match once (native limit injected)',
  async () => {
    const caster = await ordinaryBard('release search native limit bard');
    const read = (cursor: string | null, endCursor?: string) =>
      browsePage(
        caster,
        { search: 'cure' },
        { cursor, numItems: 3, ...(endCursor ? { endCursor } : {}) },
      );
    const first = await read(null);
    expect(first.continueCursor).toMatch(/^release-search:1:0:/);
    expect(pageNames(first)).toEqual([
      'Cure Moderate Wounds',
      'Cure Light Wounds, Mass',
    ]);
    // The injected two-row limit stays in force while every half is read.
    const pages = await withNativeAnswers(
      'catalogReleaseSpellIndex',
      { limit: 2 },
      () =>
        readSplitting(read, { cursor: null, endCursor: first.continueCursor }),
    );
    // The first native match is one the browser does not show (the first
    // page read three matches and showed two), so the first half is empty.
    expect(pages).toEqual([
      [],
      ['Cure Moderate Wounds', 'Cure Light Wounds, Mass'],
    ]);
    // A page that starts inside a native page, after its first match, read
    // again to its end with the limit in force: each match on one page.
    const inside = 'release-search:1:1/3:';
    const whole = await browsePage(
      caster,
      { search: 'cure' },
      { cursor: inside, numItems: 3 },
    );
    expect(pageNames(whole).length).toBeGreaterThan(1);
    const halves = await withNativeAnswers(
      'catalogReleaseSpellIndex',
      { limit: 2 },
      () =>
        readSplitting(
          (cursor, endCursor) =>
            browsePage(
              caster,
              { search: 'cure' },
              { cursor, numItems: 3, endCursor },
            ),
          { cursor: inside, endCursor: whole.continueCursor },
        ),
    );
    expect(halves.length).toBeGreaterThan(1);
    expect(halves.flat()).toEqual(pageNames(whole));
  },
  slow,
);

// Injected: production cuts a read with an end only at a transaction limit
// (the function's own, not the query's), so this case runs once.
vitestTest(
  'a stored half after a place that Convex cuts short keeps its place, and the halves hold each Spell once (native limit injected)',
  async () => {
    const { read, first, split } = await splitInterval(
      'stored place native limit bard',
    );
    // The budget split first, then a one-row limit injected while every half
    // of both halves is read: a half whose rows all lie before its place is
    // an empty page.
    const pages = await withNativeAnswers(
      'spellCatalogIndex',
      { limit: 1 },
      async () => [
        ...(await readSplitting(read, { cursor: null, endCursor: split })),
        ...(await readSplitting(read, {
          cursor: split,
          endCursor: first.continueCursor,
        })),
      ],
    );
    expect(pages).toEqual([
      ['Interval A'],
      ['Interval AB'],
      ['Interval B'],
      [],
      [],
      [],
      [],
      ['Interval C'],
    ]);
  },
  slow,
);

// Injected: one batch gets increasing creation times, so the browser's own
// Adds give no two rows one name and one creation time.
test(
  'two stored rows with one name and one creation time stay on one page when the budget ends between them (tie injected)',
  async () => {
    const caster = await ordinaryBard('stored tie bard');
    const ids = await oneOffSpells(caster, 'tie', [
      ['Tie A', 100_000],
      ['Tie One', 100_000],
      ['Tie Two', 60_000],
      ['Tie Z', 0],
    ]);
    for (const label of ['Tie A', 'Tie One', 'Tie Z'])
      await recordStored(caster, ids, label);
    const read = storedPage(caster, 3);
    const first = await read(null);
    expect(pageNames(first)).toEqual(['Tie A', 'Tie One', 'Tie Z']);
    await recordStored(caster, ids, 'Tie Two');
    const one = await fixture.t.run(async (ctx) =>
      (await ctx.db.query('spellCatalogIndex').collect()).find(
        (row) =>
          row.characterId === caster.scope.characterId &&
          row.name === 'Tie One',
      ),
    );
    if (!one) throw new Error('No Tie One row');
    // Convex's answers give Tie Two's index row Tie One's name and creation
    // time: the index then orders the two by document id alone.
    const tie = (row: NativeDocument) =>
      row.name === 'Tie Two'
        ? { ...row, name: one.name, _creationTime: one._creationTime }
        : row;
    const entries = (page: BrowseResult) =>
      page.page.map((row) => row.catalogEntryId);
    const [whole, halves] = await withNativeAnswers(
      'spellCatalogIndex',
      { rewrite: tie },
      async () => {
        // 260,000 bytes to Tie Two: Tie Two joins the page past its budget,
        // tied with Tie One, and the page splits before Tie Z.
        const pinned = await read(null, first.continueCursor);
        const split = pinned.splitCursor;
        if (!split) throw new Error('No split cursor');
        return [
          pinned,
          [await read(null, split), await read(split, first.continueCursor)],
        ] as const;
      },
    );
    expect(whole.pageStatus).toBe('SplitRequired');
    expect(halves.map(entries)).toEqual([
      [ids.get('Tie A'), ids.get('Tie One'), ids.get('Tie Two')],
      [ids.get('Tie Z')],
    ]);
  },
  slow,
);

test(
  'the Character’s own Spells named U+E000 and U+10400 Spell, split between them by the budget, are each on one page',
  async () => {
    const caster = await ordinaryBard('stored unicode bard');
    const ids = await oneOffSpells(caster, 'unicode', [
      ['Order A', 60_000],
      ['', 100_000],
      ['\u{10400} Spell', 100_000],
    ]);
    for (const label of ['', '\u{10400} Spell'])
      await recordStored(caster, ids, label);
    const read = storedPage(caster, 2);
    const first = await read(null);
    // The index orders names by their UTF-8 bytes: U+E000 first.
    expect(pageNames(first)).toEqual(['', '\u{10400} Spell']);
    // Order A sorts first; the page re-read to its end passes its budget at
    // the second name, so it splits after the first.
    await recordStored(caster, ids, 'Order A');
    const whole = await read(null, first.continueCursor);
    const split = whole.splitCursor;
    if (!split) throw new Error('No split cursor');
    const halves = [
      await read(null, split),
      await read(split, first.continueCursor),
    ];
    expect(halves.map(pageNames)).toEqual([
      ['Order A', ''],
      ['\u{10400} Spell'],
    ]);
  },
  slow,
);

// Under `productionPaging` only: a deployment reads a pinned page's whole
// interval, past the query's row limit, so the handler's own budget parts it.
vitestTest(
  'a pinned stored page whose interval Adds grew past its row budget is parted at a place by its own budget, each Spell on one page (production paging)',
  async () => {
    const caster = await ordinaryBard('stored growth bard');
    const grown = [
      'Growth B',
      'Growth C',
      'Growth D',
      'Growth E',
      'Growth F',
      'Growth G',
    ];
    const ids = await oneOffSpells(caster, 'growth', [
      ['Growth A', 0],
      ...grown.map((name) => [name, 0] as const),
      ['Growth M', 0],
      ['Growth Z', 0],
    ]);
    for (const label of ['Growth A', 'Growth M', 'Growth Z'])
      await recordStored(caster, ids, label);
    // The listed Spells, one row each, and the stored rows' definitions
    // share the row budget, so some halves reach the stored rows with an end.
    const rows = 6;
    const splits: string[] = [];
    const read = async (cursor: string | null, endCursor?: string) => {
      const page = await fixture.owner.query(api.characterSheetSpells.browse, {
        ...caster.scope,
        castingClassId: caster.castingClassId,
        catalogReleaseNumber: 1,
        ...storedFilters,
        paginationOpts: {
          cursor,
          numItems: 2,
          maximumRowsRead: rows,
          ...(endCursor ? { endCursor } : {}),
        },
      });
      if (page.splitCursor) splits.push(page.splitCursor);
      return page;
    };
    const restore = productionPaging();
    const native: number[] = [];
    const stopObserving = observePaginatedPages((count) => native.push(count));
    try {
      const first = await read(null);
      expect(pageNames(first)).toEqual(['Growth A', 'Growth M']);
      for (const label of grown) await recordStored(caster, ids, label);
      native.length = 0;
      const pages = await readSplitting(read, {
        cursor: null,
        endCursor: first.continueCursor,
      });
      expect(pages.flat()).toEqual(['Growth A', ...grown, 'Growth M']);
      // Convex read a pinned interval whole, past the query's row limit, and
      // the handler's budget parted it at a place.
      expect(Math.max(...native)).toBeGreaterThan(rows);
      expect(
        splits.some((split) => split.startsWith('release-base-after:1:')),
      ).toBe(true);
      expect(pageNames(await read(first.continueCursor))).toEqual(['Growth Z']);
    } finally {
      stopObserving();
      restore();
    }
  },
  slow,
);
