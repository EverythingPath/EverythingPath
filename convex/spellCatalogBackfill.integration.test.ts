/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import {
  releaseFixture,
  setMigrationAuthority,
} from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { api, internal } from './_generated/api';
import type { FunctionReturnType } from 'convex/server';
import type { Doc, Id } from './_generated/dataModel';
import type { WithoutSystemFields } from 'convex/server';
import schema from './schema';
import { indexCopies } from './spellCatalogBackfill';
import {
  maxCampaignCopiesIndexed,
  maxCampaignHomebrewIndexed,
  maxCampaignRowsIndexed,
} from './lib/spellCatalog';
import { addSpellCatalogSummaryRows } from './lib/spellCatalogSummary';
import {
  holdScheduledFunctions,
  holdTimers,
} from '../tests/catalog-copy-turns';

holdScheduledFunctions();

// spell-copy-index-rows (PRD #251, LA2): `spellCatalogBackfill:indexCopies`
// gives Characters whose casting classes appeared before a new class was
// indexed for its Spell copies and homebrew Spells the rows such a class now gets. Old data is
// made by removing a new caster's index and summary rows, which leaves it as
// a caster that joined before this slice was. The release is the committed
// party scope narrowed to the rows of characters 3, 11 and 13, in ordinary
// campaigns under sheet authority, every transaction under Convex's limits,
// which convex-test enforces. Characters by number only.

const modules = import.meta.glob('./**/*.ts');
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const slow = 120_000;
const bard = 'pf1/6GjOjO6r3R06fLwE';
const wizard = 'pf1/0c4lYDywj6bQ0i8r';
const grease = 'pf1/ik9u3eel5vfwrtb5';
let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>>;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
beforeAll(async () => {
  builder = await createPartyReleaseBuilder(['3', '11', '13']);
  const first = await builder.build({ number: 1 });
  fixture = await releaseFixture(modules, { transactionLimits: true });
  await installPartyRelease(fixture.t, {
    artifactPath: first.artifactPath,
    number: 1,
    activate: true,
  });
  await setMigrationAuthority(fixture.t, 'sheet');
}, slow);
afterAll(async () => {
  await builder?.dispose();
});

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

type Scope = {
  organizationId: string;
  campaignId: Id<'campaign'>;
  characterId: Id<'character'>;
};

/** A new Character of `campaignId`, with one level of `classKey` or no class. */
async function newCharacter(
  campaignId: Id<'campaign'>,
  name: string,
  classKey: string | null,
) {
  const characterId = await fixture.owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name,
    kind: 'pc',
    operationId: `create-${name}`,
  });
  const scope: Scope = { organizationId: 'org', campaignId, characterId };
  if (!classKey) return { scope, castingClassId: null };
  const sheet = await fixture.owner.query(api.characterSheet.read, scope);
  const level = sheet?.entries.find((row) => row.kind === 'classLevel');
  if (!level) throw new Error('No class level');
  const castingClassId = await globalId(classKey);
  await fixture.owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: level._id,
    classEntryId: castingClassId,
    operationId: `level-${name}`,
  });
  return { scope, castingClassId };
}

/** The browser rows a Bard 1 sees on its whole list. */
async function browseAll(scope: Scope, castingClassId: Id<'catalogEntry'>) {
  const rows = [];
  let cursor: string | null = null;
  for (let call = 0; call < 50; call++) {
    const page: FunctionReturnType<typeof api.characterSheetSpells.browse> =
      await fixture.owner.query(api.characterSheetSpells.browse, {
        ...scope,
        castingClassId,
        catalogReleaseNumber: 1,
        paginationOpts: { cursor, numItems: 25 },
      });
    rows.push(...page.page);
    if (page.isDone) return rows;
    cursor = page.continueCursor;
  }
  throw new Error('Spell browser did not finish');
}

/** A campaign whose first Bard recorded Grease and customized it. */
async function customizingCampaign(name: string) {
  const campaignId = await ordinaryCampaign(name);
  const first = await newCharacter(campaignId, `${name} first`, bard);
  const original = await globalId(grease);
  await fixture.owner.mutation(api.characterSheetSpells.record, {
    ...first.scope,
    castingClassId: await globalId(bard),
    catalogEntryId: original,
    operationId: `${name}-record`,
  });
  const copyId = await fixture.owner.mutation(
    api.catalogCopies.customizeForCampaign,
    { ...first.scope, catalogEntryId: original, operationId: `${name}-copy` },
  );
  return { campaignId, first, original, copyId };
}

/** A one-off Spell on the Bard list at 2 of the Character's own. */
async function createOneOffSpell(scope: Scope, name: string) {
  const entryId = await fixture.owner.mutation(api.catalogCopies.createOneOff, {
    ...scope,
    operationId: `${name}-one-off`,
    definition: {
      name,
      modifiers: [],
      sources: [],
      stacksWithItself: false,
      detail: { kind: 'spell', levels: { bard: 2 }, school: 'evo' },
    },
  });
  return await fixture.t.run(async (ctx) => {
    const entry = await ctx.db.get('characterSheetEntry', entryId);
    if (entry?.kind !== 'spell') throw new Error('No one-off Spell');
    const row = await ctx.db.get('catalogEntry', entry.catalogEntryId);
    if (!row) throw new Error('No one-off definition');
    return row;
  });
}

/** A one-off Spell on the Bard list at 2, saved to the campaign, its turns run: a homebrew Spell. */
async function saveHomebrew(scope: Scope, name: string) {
  const definition = await createOneOffSpell(scope, name);
  vi.useFakeTimers();
  try {
    await fixture.owner.mutation(api.catalogCopies.saveToCatalog, {
      ...scope,
      catalogEntryId: definition._id,
      operationId: `${name}-save`,
    });
    await fixture.t.finishAllScheduledFunctions(vi.runAllTimers);
  } finally {
    holdTimers();
  }
  return definition;
}

/** Removes a Character's index and summary rows, as a caster before this slice. */
async function forgetIndexRows(characterId: Id<'character'>) {
  await fixture.t.run(async (ctx) => {
    for (const row of await ctx.db
      .query('spellCatalogIndex')
      .withIndex('by_characterId_and_ruleIdentity', (q) =>
        q.eq('characterId', characterId),
      )
      .collect())
      await ctx.db.delete('spellCatalogIndex', row._id);
    for (const row of await ctx.db
      .query('spellCatalogSummary')
      .withIndex('by_characterId_and_castingClassId_and_kind_and_value', (q) =>
        q.eq('characterId', characterId),
      )
      .collect())
      await ctx.db.delete('spellCatalogSummary', row._id);
  });
}

/** A Character's index rows of a Spell (Grease by default): the definition each names. */
async function greaseRows(
  characterId: Id<'character'>,
  ruleIdentity: string = grease,
) {
  return await fixture.t.run(async (ctx) =>
    (
      await ctx.db
        .query('spellCatalogIndex')
        .withIndex('by_characterId_and_ruleIdentity', (q) =>
          q.eq('characterId', characterId).eq('ruleIdentity', ruleIdentity),
        )
        .collect()
    ).map((row) => row.catalogEntryId),
  );
}

/** Every index and summary row, system fields included (a read). */
async function everyBrowserRow() {
  return await fixture.t.run(async (ctx) => ({
    index: await ctx.db.query('spellCatalogIndex').collect(),
    summary: await ctx.db.query('spellCatalogSummary').collect(),
  }));
}

/** Runs the backfill from the start to its last continuation. */
async function backfill() {
  vi.useFakeTimers();
  try {
    await fixture.t.mutation(internal.spellCatalogBackfill.indexCopies, {});
    await fixture.t.finishAllScheduledFunctions(vi.runAllTimers);
  } finally {
    holdTimers();
  }
}

const metrics = [
  'bytesRead',
  'documentsRead',
  'bytesWritten',
  'documentsWritten',
] as const;

/** The cursor a call indexing this Character starts from (a read). */
async function cursorBefore(characterId: Id<'character'>) {
  return await fixture.t.run(async (ctx) => {
    const characters = await ctx.db.query('character').collect();
    const before = characters.findIndex((row) => row._id === characterId);
    if (before < 0) throw new Error('No Character');
    if (!before) return null;
    return (
      await ctx.db
        .query('character')
        .paginate({ cursor: null, numItems: before })
    ).continueCursor;
  });
}

/** Runs the backfill's one call that indexes this Character, leaving the next call unrun. */
async function callFor(characterId: Id<'character'>) {
  const cursor = await cursorBefore(characterId);
  vi.useFakeTimers();
  try {
    await fixture.t.mutation(internal.spellCatalogBackfill.indexCopies, {
      cursor,
    });
  } finally {
    holdTimers();
  }
}

/** What the backfill's one call that indexes this Character reads and writes. */
async function measureCall(characterId: Id<'character'>) {
  const cursor = await cursorBefore(characterId);
  vi.useFakeTimers();
  try {
    return await fixture.t.run(async (ctx) => {
      const handler: unknown = Reflect.get(Object(indexCopies), '_handler');
      if (typeof handler !== 'function') throw new Error('Not a function');
      const before = await ctx.meta.getTransactionMetrics();
      await Reflect.apply(handler, undefined, [ctx, { cursor }]);
      const after = await ctx.meta.getTransactionMetrics();
      return Object.fromEntries(
        metrics.map((metric) => [
          metric,
          after[metric].used - before[metric].used,
        ]),
      ) as Record<(typeof metrics)[number], number>;
    });
  } finally {
    holdTimers();
  }
}

test(
  'a Bard that joined a customizing campaign before this slice gets the copy row, and a second run writes nothing',
  async () => {
    const { campaignId, original, copyId } =
      await customizingCampaign('Old joiners');
    const joiner = await newCharacter(campaignId, 'old joiner', bard);
    if (!joiner.castingClassId) throw new Error('No Bard');
    await forgetIndexRows(joiner.scope.characterId);
    expect(await greaseRows(joiner.scope.characterId)).toEqual([]);
    expect(await browseAll(joiner.scope, joiner.castingClassId)).toHaveLength(
      31,
    );
    await backfill();
    expect(await greaseRows(joiner.scope.characterId)).toEqual([copyId]);
    const rows = await browseAll(joiner.scope, joiner.castingClassId);
    expect(rows).toHaveLength(32);
    expect(
      rows
        .filter((row) => row.ruleIdentity === grease)
        .map((row) => row.catalogEntryId),
    ).toEqual([copyId]);
    expect(rows.some((row) => row.catalogEntryId === original)).toBe(false);
    const before = await everyBrowserRow();
    await backfill();
    expect(await everyBrowserRow()).toEqual(before);
  },
  slow,
);

test(
  'a Bard that joined a campaign with a homebrew Spell before this slice gets its row, and a second run writes nothing',
  async () => {
    const campaignId = await ordinaryCampaign('Old homebrew joiners');
    const first = await newCharacter(campaignId, 'homebrew first', bard);
    const homebrew = await saveHomebrew(first.scope, 'Backfilled Chime');
    const joiner = await newCharacter(campaignId, 'old homebrew joiner', bard);
    if (!joiner.castingClassId) throw new Error('No Bard');
    await forgetIndexRows(joiner.scope.characterId);
    const { ruleIdentity } = homebrew;
    expect(await greaseRows(joiner.scope.characterId, ruleIdentity)).toEqual(
      [],
    );
    expect(await browseAll(joiner.scope, joiner.castingClassId)).toHaveLength(
      32,
    );
    await backfill();
    expect(await greaseRows(joiner.scope.characterId, ruleIdentity)).toEqual([
      homebrew._id,
    ]);
    const rows = await browseAll(joiner.scope, joiner.castingClassId);
    expect(rows).toHaveLength(33);
    expect(
      rows.filter((row) => row.ruleIdentity === ruleIdentity),
    ).toMatchObject([
      { catalogEntryId: homebrew._id, spellLevel: 2, onList: true },
    ]);
    const before = await everyBrowserRow();
    await backfill();
    expect(await everyBrowserRow()).toEqual(before);
  },
  slow,
);

test(
  'each call indexes one Character and schedules the next, so every Character is indexed',
  async () => {
    const { campaignId, copyId } = await customizingCampaign('Many joiners');
    const joiners = [];
    for (let index = 0; index < 3; index++)
      joiners.push(
        await newCharacter(campaignId, `many joiner ${index}`, bard),
      );
    for (const joiner of joiners)
      await forgetIndexRows(joiner.scope.characterId);
    const [first] = joiners;
    if (!first) throw new Error('No joiner');
    vi.useFakeTimers();
    try {
      await fixture.t.mutation(internal.spellCatalogBackfill.indexCopies, {
        cursor: await cursorBefore(first.scope.characterId),
      });
      const indexed = [];
      for (const joiner of joiners)
        indexed.push((await greaseRows(joiner.scope.characterId)).length);
      expect(indexed).toEqual([1, 0, 0]);
      await fixture.t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      holdTimers();
    }
    for (const joiner of joiners)
      expect(await greaseRows(joiner.scope.characterId)).toEqual([copyId]);
  },
  slow,
);

test(
  'a Character with no casting class is skipped without a write',
  async () => {
    const { campaignId } = await customizingCampaign('Classless');
    const classless = await newCharacter(campaignId, 'classless', null);
    expect(await measureCall(classless.scope.characterId)).toMatchObject({
      bytesWritten: 0,
      documentsWritten: 0,
    });
  },
  slow,
);

test(
  'the cost of a campaign copy and a homebrew Spell to a Bard the backfill indexes',
  async () => {
    const measure = async (
      name: string,
      spells: readonly string[],
      homebrew = 0,
    ) => {
      const campaignId = await ordinaryCampaign(name);
      const first = await newCharacter(campaignId, `${name} first`, bard);
      if (!first.castingClassId) throw new Error('No Bard');
      for (let index = 0; index < homebrew; index++)
        await saveHomebrew(first.scope, `${name} homebrew ${index}`);
      for (const spell of spells) {
        const row = (await browseAll(first.scope, first.castingClassId)).find(
          (found) => found.name === spell,
        );
        if (!row) throw new Error(`No ${spell}`);
        await fixture.owner.mutation(api.characterSheetSpells.record, {
          ...first.scope,
          castingClassId: first.castingClassId,
          catalogEntryId: row.catalogEntryId,
          operationId: `${name}-${spell}`,
        });
        await fixture.owner.mutation(api.catalogCopies.customizeForCampaign, {
          ...first.scope,
          catalogEntryId: row.catalogEntryId,
          operationId: `${name}-${spell}-copy`,
        });
      }
      const joiner = await newCharacter(campaignId, `${name} joiner`, bard);
      await forgetIndexRows(joiner.scope.characterId);
      return await measureCall(joiner.scope.characterId);
    };
    const one = await measure('One copy', ['Grease']);
    const five = await measure('Five copies', [
      'Grease',
      'Chord of Shards',
      'Cure Light Wounds',
      'Hideous Laughter',
      'Saving Finale',
    ]);
    const perCopy = Object.fromEntries(
      metrics.map((metric) => [
        metric,
        ((five[metric] ?? 0) - (one[metric] ?? 0)) / 4,
      ]),
    );
    const oneHomebrew = await measure('One homebrew', [], 1);
    const fiveHomebrew = await measure('Five homebrew', [], 5);
    const perHomebrew = Object.fromEntries(
      metrics.map((metric) => [
        metric,
        ((fiveHomebrew[metric] ?? 0) - (oneHomebrew[metric] ?? 0)) / 4,
      ]),
    );
    // Measured at this slice: per copy 1.75 documents (1,832.25 bytes) read,
    // the copy once, in the campaign's copies, and 1.5 documents (565 bytes)
    // written, its row and at most a school group; per homebrew Spell 1
    // document (306.75 bytes) read and 1 (364.25 bytes) written, its row.
    expect(perCopy).toEqual({
      bytesRead: expect.closeTo(1832, -2),
      documentsRead: 1.75,
      bytesWritten: expect.closeTo(565, -2),
      documentsWritten: 1.5,
    });
    expect(perHomebrew).toEqual({
      bytesRead: expect.closeTo(307, -2),
      documentsRead: 1,
      bytesWritten: expect.closeTo(364, -2),
      documentsWritten: 1,
    });
  },
  slow,
);

/** Breaks a Character's sheet: its class level names a Spell, which no sheet loads. */
async function breakSheet(characterId: Id<'character'>) {
  const spell = await globalId(grease);
  await fixture.t.run(async (ctx) => {
    const level = (
      await ctx.db
        .query('characterSheetEntry')
        .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
        .collect()
    ).find((row) => row.kind === 'classLevel');
    if (level?.kind !== 'classLevel') throw new Error('No class level');
    await ctx.db.patch('characterSheetEntry', level._id, {
      state: { ...level.state, classEntryId: spell },
    });
  });
}

/** The arguments the error of a stopped run gives for `step` ("retry" or "skip"). */
function argumentsTo(step: 'retry' | 'skip', message: string) {
  const found = new RegExp(
    `to ${step} it, run it with (\\{.*?\\})(?:;|$)`,
  ).exec(message);
  if (!found?.[1]) throw new Error(`No ${step} arguments in: ${message}`);
  return JSON.parse(found[1]) as { cursor: string | null; writeEpoch: number };
}

test(
  'a Character whose sheet does not load stops the run at itself: the one before keeps its rows, a retry stops there again, and skipping it indexes every later Character',
  async () => {
    const { campaignId, copyId } = await customizingCampaign('Broken run');
    const healthy = await newCharacter(campaignId, 'healthy joiner', bard);
    const broken = await newCharacter(campaignId, 'broken joiner', bard);
    const later = await newCharacter(campaignId, 'later joiner', bard);
    const last = await newCharacter(campaignId, 'last joiner', bard);
    for (const { scope } of [healthy, broken, later, last])
      await forgetIndexRows(scope.characterId);
    await breakSheet(broken.scope.characterId);
    const errors = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    vi.useFakeTimers();
    let message = '';
    try {
      await fixture.t.mutation(internal.spellCatalogBackfill.indexCopies, {
        cursor: await cursorBefore(healthy.scope.characterId),
      });
      await fixture.t.finishAllScheduledFunctions(vi.runAllTimers);
      const stopped = errors.mock.calls
        .flat()
        .map((error) => (error instanceof Error ? error.message : ''))
        .find((text) => text.includes('Spell copy index backfill stopped'));
      message = stopped ?? '';
    } finally {
      holdTimers();
      errors.mockRestore();
    }
    expect(message).toContain(
      `stopped at Character ${broken.scope.characterId}`,
    );
    // The call that indexed the healthy Character committed before it.
    expect(await greaseRows(healthy.scope.characterId)).toEqual([copyId]);
    expect(await greaseRows(later.scope.characterId)).toEqual([]);
    // Retrying starts at the broken Character again.
    const retry = argumentsTo('retry', message);
    expect(retry.cursor).toBe(await cursorBefore(broken.scope.characterId));
    await expect(
      fixture.t.mutation(internal.spellCatalogBackfill.indexCopies, retry),
    ).rejects.toThrow(`stopped at Character ${broken.scope.characterId}`);
    // Skipping it goes on with the next Character and every one after.
    const skip = argumentsTo('skip', message);
    expect(skip.cursor).toBe(await cursorBefore(later.scope.characterId));
    vi.useFakeTimers();
    try {
      await fixture.t.mutation(internal.spellCatalogBackfill.indexCopies, skip);
      await fixture.t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      holdTimers();
    }
    for (const { scope } of [healthy, later, last])
      expect(await greaseRows(scope.characterId)).toEqual([copyId]);
    expect(await greaseRows(broken.scope.characterId)).toEqual([]);
  },
  slow,
);

/** A Bard 1 / Wizard 1 of `campaignId`. */
async function bardWizard(campaignId: Id<'campaign'>, name: string) {
  const caster = await newCharacter(campaignId, name, bard);
  const wizardClass = await globalId(wizard);
  await fixture.owner.mutation(api.characterSheet.addClassLevel, {
    ...caster.scope,
    classEntryId: wizardClass,
    operationId: `${name}-wizard`,
  });
  if (!caster.castingClassId) throw new Error('No Bard');
  return { scope: caster.scope, bardClass: caster.castingClassId, wizardClass };
}

/** Inserts `count` catalog definitions made by `make` (a write). */
async function fill(
  count: number,
  make: (index: number) => WithoutSystemFields<Doc<'catalogEntry'>>,
) {
  for (let offset = 0; offset < count; offset += 512)
    await fixture.t.run(async (ctx) => {
      for (let index = offset; index < Math.min(count, offset + 512); index++)
        await ctx.db.insert('catalogEntry', make(index));
    });
}

/** A campaign Spell named `prefix` `index`, about 2,000 bytes stored, on the Bard list at 1. */
function campaignSpell(
  campaignId: Id<'campaign'>,
  prefix: string,
  index: number,
): WithoutSystemFields<Doc<'catalogEntry'>> {
  return {
    scope: 'campaign',
    campaignId,
    name: `${prefix} ${index}`,
    ruleIdentity: `${prefix.toLowerCase().replaceAll(' ', '-')}-${index}`,
    sources: [],
    modifiers: [],
    stacksWithItself: false,
    detail: {
      kind: 'spell',
      levels: { bard: 1 },
      school: 'evo',
      description: 'd'.repeat(1_650),
    },
  };
}

/** How many of a Character's rows, for one class, name a Spell starting with `prefix` (a read). */
async function countRows(
  characterId: Id<'character'>,
  castingClassId: Id<'catalogEntry'>,
  prefix: string,
) {
  return await fixture.t.run(
    async (ctx) =>
      (
        await ctx.db
          .query('spellCatalogIndex')
          .withIndex('by_characterId_and_castingClassId_and_name', (q) =>
            q
              .eq('characterId', characterId)
              .eq('castingClassId', castingClassId),
          )
          .collect()
      ).filter((row) => row.name.startsWith(prefix)).length,
  );
}

test(
  'a Bard 1 / Wizard 1 in a campaign at both bounds of both parts is indexed in one call, keeping a quarter of each limit free',
  async () => {
    const campaignId = await ordinaryCampaign('Bounded backfill');
    const greaseId = await globalId(grease);
    await fill(maxCampaignCopiesIndexed, (index) => ({
      ...campaignSpell(campaignId, 'Bounded copy', index),
      copiedFrom: greaseId,
      campaignPreference: true,
    }));
    await fill(maxCampaignHomebrewIndexed, (index) =>
      campaignSpell(campaignId, 'Bounded homebrew', index),
    );
    const caster = await bardWizard(campaignId, 'bounded multiclass');
    await forgetIndexRows(caster.scope.characterId);
    const used = await measureCall(caster.scope.characterId);
    const limit = { bytesRead: 16 * 2 ** 20, documentsRead: 32_000 };
    expect(used.bytesRead).toBeLessThanOrEqual(0.75 * limit.bytesRead);
    expect(used.documentsRead).toBeLessThanOrEqual(0.75 * limit.documentsRead);
    expect(used.bytesWritten).toBeLessThanOrEqual(0.75 * 16 * 2 ** 20);
    expect(used.documentsWritten).toBeLessThanOrEqual(0.75 * 16_000);
    for (const castingClass of [caster.bardClass, caster.wizardClass])
      expect(
        await countRows(caster.scope.characterId, castingClass, 'Bounded '),
      ).toBe(maxCampaignCopiesIndexed + maxCampaignHomebrewIndexed);
  },
  slow,
);

test(
  'with two casting classes that began with different Spells, one run gives each the Spells of both, and a second run writes no document',
  async () => {
    const { campaignId, original, copyId } =
      await customizingCampaign('Asymmetric');
    const caster = await bardWizard(campaignId, 'asymmetric multiclass');
    await forgetIndexRows(caster.scope.characterId);
    const other = await fixture.t.run(async (ctx) => {
      const spell = (
        await ctx.db
          .query('catalogEntry')
          .withIndex('by_scope_and_detail_kind', (q) =>
            q.eq('scope', 'global').eq('detail.kind', 'spell'),
          )
          .take(16)
      ).find((row) => row._id !== original);
      const copy = await ctx.db.get('catalogEntry', copyId);
      if (spell?.detail.kind !== 'spell' || copy?.detail.kind !== 'spell')
        throw new Error('Missing Spell');
      const row = (
        definition: typeof spell,
        castingClassId: Id<'catalogEntry'>,
      ) => ({
        characterId: caster.scope.characterId,
        castingClassId,
        ruleIdentity: definition.ruleIdentity,
        catalogEntryId: definition._id,
        name: definition.name,
        school:
          definition.detail.kind === 'spell'
            ? (definition.detail.school ?? '')
            : '',
        levels:
          definition.detail.kind === 'spell'
            ? (definition.detail.levels ?? {})
            : {},
        level: 1,
        available: true,
        recorded: false,
      });
      // The Bard began with another Spell, the Wizard with Grease's copy.
      const rows = [
        row(spell, caster.bardClass),
        row(copy, caster.wizardClass),
      ];
      for (const inserted of rows)
        await ctx.db.insert('spellCatalogIndex', inserted);
      await addSpellCatalogSummaryRows({ ctx, rows });
      return spell;
    });
    await callFor(caster.scope.characterId);
    for (const ruleIdentity of [other.ruleIdentity, grease])
      expect(
        (await greaseRows(caster.scope.characterId, ruleIdentity)).length,
      ).toBe(2);
    const before = await everyBrowserRow();
    expect(await measureCall(caster.scope.characterId)).toMatchObject({
      documentsWritten: 0,
      bytesWritten: 0,
    });
    await callFor(caster.scope.characterId);
    expect(await everyBrowserRow()).toEqual(before);
  },
  slow,
);

test(
  "a sheet that does not load fails its saved Spell's turn alone: the other sheets are indexed, and once it loads again the backfill indexes it",
  async () => {
    const campaignId = await ordinaryCampaign('Failing turn');
    const saver = await newCharacter(campaignId, 'failing turn saver', bard);
    const broken = await newCharacter(campaignId, 'failing turn broken', bard);
    const healthy = await newCharacter(
      campaignId,
      'failing turn healthy',
      bard,
    );
    const level = await fixture.t.run(async (ctx) =>
      (
        await ctx.db
          .query('characterSheetEntry')
          .withIndex('by_characterId', (q) =>
            q.eq('characterId', broken.scope.characterId),
          )
          .collect()
      ).find((row) => row.kind === 'classLevel'),
    );
    if (level?.kind !== 'classLevel') throw new Error('No class level');
    await breakSheet(broken.scope.characterId);
    const errors = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    let homebrew;
    let failures: string[];
    try {
      homebrew = await saveHomebrew(saver.scope, 'Failing Chime');
      failures = errors.mock.calls
        .flat()
        .map((error) => (error instanceof Error ? error.message : ''))
        .filter((text) => text.includes('was not indexed for Character'));
    } finally {
      errors.mockRestore();
    }
    expect(failures).toEqual([
      expect.stringContaining(
        `was not indexed for Character ${broken.scope.characterId}`,
      ),
    ]);
    const { ruleIdentity } = homebrew;
    for (const { scope } of [saver, healthy])
      expect(await greaseRows(scope.characterId, ruleIdentity)).toEqual([
        homebrew._id,
      ]);
    expect(await greaseRows(broken.scope.characterId, ruleIdentity)).toEqual(
      [],
    );
    // Its sheet loads again; the backfill's call for it gives it the row.
    await fixture.t.run((ctx) =>
      ctx.db.patch('characterSheetEntry', level._id, { state: level.state }),
    );
    await callFor(broken.scope.characterId);
    expect(await greaseRows(broken.scope.characterId, ruleIdentity)).toEqual([
      homebrew._id,
    ]);
  },
  slow,
);

test(
  'a Bard 1 / Wizard 1 holding only the Bard row of a Spell of its own gets the Wizard row reconcileSpellDefinition writes in one call, and a second call writes 0 documents',
  async () => {
    const campaignId = await ordinaryCampaign('Own copy lacking a row');
    const caster = await bardWizard(campaignId, 'own copy lacking a row');
    const characterId = caster.scope.characterId;
    const own = await createOneOffSpell(caster.scope, 'Own Lacking Chime');
    const rowsOf = async () =>
      await fixture.t.run(async (ctx) =>
        (
          await ctx.db
            .query('spellCatalogIndex')
            .withIndex('by_characterId_and_ruleIdentity', (q) =>
              q
                .eq('characterId', characterId)
                .eq('ruleIdentity', own.ruleIdentity),
            )
            .collect()
        )
          .map(({ _id, _creationTime, ...row }) => row)
          .sort((left, right) =>
            left.castingClassId.localeCompare(right.castingClassId),
          ),
      );
    // The rows an edit of the Spell writes: one on each list.
    const reconciled = await rowsOf();
    expect(reconciled.map((row) => row.castingClassId).sort()).toEqual(
      [caster.bardClass, caster.wizardClass].sort(),
    );
    const bardRow = reconciled.find(
      (row) => row.castingClassId === caster.bardClass,
    );
    if (!bardRow) throw new Error('No Bard row');
    // As before this slice: the Wizard level added no row for it.
    await forgetIndexRows(characterId);
    await fixture.t.run(async (ctx) => {
      await ctx.db.insert('spellCatalogIndex', bardRow);
      await addSpellCatalogSummaryRows({ ctx, rows: [bardRow] });
    });
    await callFor(characterId);
    expect(await rowsOf()).toEqual(reconciled);
    expect(await measureCall(characterId)).toMatchObject({
      documentsWritten: 0,
    });
  },
  slow,
);

/**
 * Gives a Character's Bard list a row for `ruleIdentity` naming a definition
 * that is gone, as old data may hold one (a write).
 */
async function insertStaleRow({
  characterId,
  castingClassId,
  ruleIdentity,
  campaignId,
}: {
  characterId: Id<'character'>;
  castingClassId: Id<'catalogEntry'>;
  ruleIdentity: string;
  campaignId: Id<'campaign'>;
}) {
  await fixture.t.run(async (ctx) => {
    const gone = await ctx.db.insert('catalogEntry', {
      ...campaignSpell(campaignId, 'Gone', 0),
      ruleIdentity,
    });
    await ctx.db.delete('catalogEntry', gone);
    const row = {
      characterId,
      castingClassId,
      ruleIdentity,
      catalogEntryId: gone,
      name: 'Gone 0',
      school: 'evo',
      levels: { bard: 1 },
      level: 1,
      available: true,
      recorded: false,
    };
    await ctx.db.insert('spellCatalogIndex', row);
    await addSpellCatalogSummaryRows({ ctx, rows: [row] });
  });
}

test.each([
  { names: 'nothing else names its Spell', source: 'none' },
  { names: 'the campaign prefers a live copy of its Spell', source: 'copy' },
  { names: 'the campaign has a homebrew Spell of it', source: 'homebrew' },
  { names: 'the Character has its own Spell of it', source: 'own' },
] as const)(
  'one run of the backfill repairs a row whose definition is gone when $names, and a second run writes 0 documents',
  async ({ source }) => {
    const name = `Stale ${source}`;
    const campaignId = await ordinaryCampaign(name);
    const first = await newCharacter(campaignId, `${name} first`, bard);
    const caster = await bardWizard(campaignId, `${name} multiclass`);
    const live = await (async () => {
      if (source === 'copy') {
        const original = await globalId(grease);
        await fixture.owner.mutation(api.characterSheetSpells.record, {
          ...first.scope,
          castingClassId: await globalId(bard),
          catalogEntryId: original,
          operationId: `${name}-record`,
        });
        const id = await fixture.owner.mutation(
          api.catalogCopies.customizeForCampaign,
          {
            ...first.scope,
            catalogEntryId: original,
            operationId: `${name}-copy`,
          },
        );
        return { id, ruleIdentity: grease };
      }
      if (source === 'homebrew') {
        const definition = await saveHomebrew(first.scope, `${name} Spell`);
        return { id: definition._id, ruleIdentity: definition.ruleIdentity };
      }
      if (source === 'own') {
        const definition = await createOneOffSpell(
          caster.scope,
          `${name} Spell`,
        );
        return { id: definition._id, ruleIdentity: definition.ruleIdentity };
      }
      return { id: null, ruleIdentity: 'stale-spell-alone' };
    })();
    await forgetIndexRows(caster.scope.characterId);
    await insertStaleRow({
      characterId: caster.scope.characterId,
      castingClassId: caster.bardClass,
      ruleIdentity: live.ruleIdentity,
      campaignId,
    });
    await callFor(caster.scope.characterId);
    expect(
      await greaseRows(caster.scope.characterId, live.ruleIdentity),
    ).toEqual(live.id ? [live.id, live.id] : []);
    expect((await measureCall(caster.scope.characterId)).documentsWritten).toBe(
      0,
    );
  },
  slow,
);

/** A casting class of the Character's own, of `classTag`, at a new class level. */
async function addOwnCastingClass(scope: Scope, classTag: string) {
  const classEntryId = await fixture.t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'character',
      characterId: scope.characterId,
      name: `Own caster ${classTag}`,
      ruleIdentity: `own-caster-${classTag}`,
      sources: [],
      modifiers: [],
      stacksWithItself: false,
      detail: {
        kind: 'class',
        classKind: 'base',
        hitDie: 6,
        bab: 'half',
        saves: { fort: 'poor', ref: 'poor', will: 'good' },
        skillRanksPerLevel: 2,
        classSkills: [],
        featuresByLevel: [],
        picksByLevel: [],
        casting: {
          ability: 'intelligence',
          classTag,
          type: 'prepared',
          spellKind: 'arcane',
          cantrips: true,
          casterLevelOffset: 0,
          table: 'prepared-full',
          record: 'book',
          bookType: 'spellbook',
        },
      },
    }),
  );
  await fixture.owner.mutation(api.characterSheet.addClassLevel, {
    ...scope,
    classEntryId,
    operationId: `own-caster-${classTag}`,
  });
  return classEntryId;
}

// Past `maxCampaignRowsIndexed` planned rows (8,192) both parts are skipped
// for the call: at three and four classes the parts would give 12,288 and
// 16,384 rows.
test.each([
  { classes: 1, rows: 4096, written: 4098 },
  { classes: 2, rows: 4096, written: 8196 },
  { classes: 3, rows: 0, written: 0 },
  { classes: 4, rows: 0, written: 0 },
])(
  'with both campaign parts at their row bounds and every Spell on every list, the call for a Character of $classes casting classes gives each class $rows of their rows, writing $written documents',
  async ({ classes, rows, written }) => {
    const name = `Every list ${classes}`;
    const campaignId = await ordinaryCampaign(name);
    const caster =
      classes === 1
        ? await newCharacter(campaignId, `${name} bard`, bard)
        : await bardWizard(campaignId, `${name} caster`);
    const classIds =
      'bardClass' in caster
        ? [caster.bardClass, caster.wizardClass]
        : [caster.castingClassId ?? (await globalId(bard))];
    for (let own = 0; own < classes - 2; own++)
      classIds.push(
        await addOwnCastingClass(caster.scope, `every-${classes}-${own}`),
      );
    const levels = Object.fromEntries(
      ['bard', 'wizard', `every-${classes}-0`, `every-${classes}-1`].map(
        (tag) => [tag, 1],
      ),
    );
    const greaseId = await globalId(grease);
    // Without descriptions, so both parts stay within their byte bounds.
    const spell = (
      prefix: string,
      index: number,
    ): WithoutSystemFields<Doc<'catalogEntry'>> => ({
      scope: 'campaign',
      campaignId,
      name: `${prefix} ${index}`,
      ruleIdentity: `${prefix.toLowerCase().replaceAll(' ', '-')}-${index}`,
      sources: [],
      modifiers: [],
      stacksWithItself: false,
      detail: { kind: 'spell', levels, school: 'evo' },
    });
    await fill(maxCampaignCopiesIndexed, (index) => ({
      ...spell(`${name} copy`, index),
      copiedFrom: greaseId,
      campaignPreference: true,
    }));
    await fill(maxCampaignHomebrewIndexed, (index) =>
      spell(`${name} homebrew`, index),
    );
    expect(maxCampaignRowsIndexed).toBe(8192);
    await forgetIndexRows(caster.scope.characterId);
    const used = await measureCall(caster.scope.characterId);
    for (const classId of classIds)
      expect(await countRows(caster.scope.characterId, classId, name)).toBe(
        rows,
      );
    expect(used.documentsWritten).toBe(written);
    expect(used.documentsWritten).toBeLessThanOrEqual(0.75 * 16_000);
  },
  slow,
);
