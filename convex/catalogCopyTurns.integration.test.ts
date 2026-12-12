/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import { releaseFixture } from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { selectCharacterAuthority } from '../tests/character-authority';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import { runCatalogCopyTurns } from '../tests/catalog-copy-turns';
import buildsJson from '../scripts/catalog/party/party-builds.json' with { type: 'json' };
import { parsePartyBuilds } from '../scripts/catalog/party/party-builds';
import { api, internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { customizeForCampaign, editDefinition } from './catalogCopies';
import { applyToSheet, catalogTurnPage } from './catalogCopyTurns';
import { link } from './companionRelationships';
import { seedAcceptedCampaign } from './lib/acceptedCampaignFixture';
import { copyCatalogDefinition } from './lib/catalogCopies';
import { loadCharacterSheet } from './lib/characterSheet';
import schema from './schema';

// customize-fanout-limit (PRD #251): customizeForCampaign and
// editDefinition of a campaign definition change the caller's sheet in
// their own transaction and every other sheet Character of the campaign in
// a turn of its own (convex/catalogCopyTurns.ts). One ordinary campaign of
// 33 Characters: 18 sheets built through the public functions from party
// builds 3, 13 and 10 (six of each, on the release of their rows that
// partySheets.integration.test.ts builds, without PCGen data) and 15 empty
// sheets, with convex-test enforcing Convex's transaction limits on every
// call. Characters by number only.

const modules = import.meta.glob('./**/*.ts');
// A stopped clock, and every scheduled function held until a test runs it.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date('2026-12-06T00:00:00Z'));
});
afterAll(() => vi.useRealTimers());
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const slow = 600_000;
const limits = {
  databaseQueries: 4096,
  documentsRead: 32_000,
  bytesRead: 16 * 2 ** 20,
  documentsWritten: 16_000,
  bytesWritten: 16 * 2 ** 20,
};
type Metric = keyof typeof limits;
type Used = Record<Metric, number>;
const metrics = Object.keys(limits) as Metric[];

const builds = parsePartyBuilds(buildsJson);
const ids = ['3', '13', '10'] as const;
type PartyId = (typeof ids)[number];
/** How many sheets of each of 3, 13 and 10 the campaign holds. */
const each = 6;
/** Empty sheets that bring the campaign to 33 Characters. */
const empty = 15;
/**
 * The index ranges loading the party's 14 sheets reads, measured locally on
 * the party campaign of customize-fanout-limit's phase 1 (every pinned PCGen
 * file, which CI does not hold): the built sheets must read at least as much.
 */
const partyLoadRanges = 3976;

const scores = {
  strength: 10,
  dexterity: 10,
  constitution: 14,
  intelligence: 16,
  wisdom: 12,
  charisma: 18,
};

function buildOf(id: PartyId) {
  const found = builds.characters.find((row) => row.id === id);
  if (found?.kind !== 'character') throw new Error(`No build ${id}`);
  return found;
}
type Build = ReturnType<typeof buildOf>;
function matchedKeys(build: Build, group: keyof Build['keys']) {
  return (build.keys[group] ?? []).flatMap((entry) =>
    entry.kind === 'matched' ? [entry.key] : [],
  );
}
const bardKey = matchedKeys(buildOf('13'), 'classes')[0] ?? '';

let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>>;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
let member: ReturnType<typeof fixture.t.withIdentity>;
let campaignId: Id<'campaign'>;
let elsewhereId: Id<'campaign'>;
const released = new Map<string, Id<'catalogEntry'>>();
/** Every built sheet, in the order built, with the build it follows. */
const sheets: { id: PartyId; characterId: Id<'character'> }[] = [];
/** Every Character of the campaign, in its index order. */
let characters: Id<'character'>[] = [];

function releasedId(key: string) {
  const id = released.get(key);
  if (!id) throw new Error(`Not released: ${key}`);
  return id;
}
const sheetsOf = (id: PartyId) =>
  sheets.filter((sheet) => sheet.id === id).map((sheet) => sheet.characterId);
const write = (characterId: Id<'character'>) => ({
  organizationId: 'org',
  campaignId,
  characterId,
});

async function readSheet(characterId: Id<'character'>, reader = fixture.owner) {
  const sheet = withSheetCatalog(
    await reader.query(api.characterSheet.read, { characterId }),
  );
  if (!sheet) throw new Error('No sheet');
  return sheet;
}

/** Runs a step of a build; a step the release cannot take is left out. */
async function tryStep(run: () => Promise<unknown>) {
  try {
    await run();
  } catch {
    // The sheets need only be heavy; the build's own fidelity is
    // partySheets.integration.test.ts's.
  }
}

type Actor = typeof fixture.owner;
type Scope = ReturnType<typeof write>;

/** A build's race and the scores every built sheet takes. */
async function buildBasics(build: Build, scope: Scope, actor: Actor) {
  if (build.race.kind === 'matched') {
    const raceId = releasedId(build.race.key);
    await tryStep(() =>
      actor.mutation(api.characterSheet.selectRace, {
        ...scope,
        catalogEntryId: raceId,
        operationId: 'race',
      }),
    );
  }
  await tryStep(() =>
    actor.mutation(api.characterSheet.editBaseScores, {
      ...scope,
      scores,
      operationId: 'scores',
    }),
  );
}

/** A build's class levels, its first class first; its classes' IDs. */
async function buildLevels(build: Build, scope: Scope, actor: Actor) {
  const levels =
    build.levels.kind === 'open'
      ? build.levels.builds[0].now
      : build.levels.build.now;
  const classIds = matchedKeys(build, 'classes').map(releasedId);
  const plan = levels.flatMap(({ level }, index) =>
    Array.from({ length: level }, () => classIds[index] ?? []).flat(),
  );
  for (const [index, classEntryId] of plan.entries()) {
    if (index > 0) {
      await actor.mutation(api.characterSheet.addClassLevel, {
        ...scope,
        classEntryId,
        operationId: `level-${index + 1}`,
      });
      continue;
    }
    const levelOne = (await readSheet(scope.characterId, actor)).entries.find(
      (row) => row.kind === 'classLevel',
    );
    if (!levelOne) throw new Error('No first class level');
    await actor.mutation(api.characterSheet.editClassLevel, {
      ...scope,
      entryId: levelOne._id,
      classEntryId,
      operationId: 'level-1',
    });
  }
  return classIds;
}

/** One picked key of a build: an Archetype of its first class, else an entry. */
async function buildPick(
  key: string,
  {
    group,
    scope,
    actor,
    classId,
  }: {
    group: string;
    scope: Scope;
    actor: Actor;
    classId: Id<'catalogEntry'> | undefined;
  },
) {
  const catalogEntryId = released.get(key);
  if (!catalogEntryId) return;
  await tryStep(() =>
    group === 'archetypes'
      ? actor.mutation(api.characterSheet.setArchetypeSelected, {
          ...scope,
          classEntryId: classId ?? catalogEntryId,
          catalogEntryId,
          selected: true,
          operationId: `archetype-${key}`,
        })
      : actor.mutation(api.characterSheet.selectEntry, {
          ...scope,
          catalogEntryId,
          operationId: `${group}-${key}`,
        }),
  );
}

/** A build's Spells, recorded for its first class. */
async function buildSpells(
  build: Build,
  scope: Scope,
  {
    actor,
    castingClassId,
  }: {
    actor: Actor;
    castingClassId: Id<'catalogEntry'> | undefined;
  },
) {
  if (!castingClassId) return;
  for (const key of matchedKeys(build, 'spells')) {
    const catalogEntryId = released.get(key);
    if (!catalogEntryId) continue;
    await tryStep(() =>
      actor.mutation(api.characterSheetSpells.record, {
        ...scope,
        castingClassId,
        catalogEntryId,
        operationId: `spell-${key}`,
      }),
    );
  }
}

/** Builds party build `id` on a new sheet Character of the campaign, as `actor`. */
async function buildSheet(id: PartyId, actor: Actor) {
  const build = buildOf(id);
  const characterId = await actor.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name: `Character ${id}`,
    kind: 'pc',
    operationId: `create-${id}`,
  });
  const scope = write(characterId);
  await buildBasics(build, scope, actor);
  const classIds = await buildLevels(build, scope, actor);
  for (const group of [
    'archetypes',
    'racialTraits',
    'feats',
    'traits',
    'bloodlinesAndDomains',
    'classFeatures',
    'equipment',
  ] as const)
    for (const key of matchedKeys(build, group))
      await buildPick(key, { group, scope, actor, classId: classIds[0] });
  await buildSpells(build, scope, { actor, castingClassId: classIds[0] });
  sheets.push({ id, characterId });
  return characterId;
}

beforeAll(async () => {
  builder = await createPartyReleaseBuilder(ids);
  const first = await builder.build({ number: 1 });
  fixture = await releaseFixture(modules, { transactionLimits: true });
  await selectCharacterAuthority(fixture.t, 'sheet');
  await installPartyRelease(fixture.t, {
    artifactPath: first.artifactPath,
    number: 1,
    activate: true,
  });
  [campaignId, elsewhereId] = await fixture.t.run(async (ctx) => {
    await ctx.db.insert('user', {
      tokenIdentifier: 'test|member',
      orgIds: [{ orgId: 'org', role: 'member' }],
    });
    const campaign = (name: string) =>
      ctx.db.insert('campaign', {
        name,
        description: '',
        organizationId: 'org',
        ownerId: 'test|owner',
      });
    return [await campaign('Party'), await campaign('Elsewhere')];
  });
  member = fixture.t.withIdentity({ tokenIdentifier: 'test|member' });
  const keys = new Set(
    ids.flatMap((id) => {
      const build = buildOf(id);
      return [
        ...(build.race.kind === 'matched' ? [build.race.key] : []),
        ...Object.values(build.keys)
          .flat()
          .flatMap((entry) => (entry?.kind === 'matched' ? [entry.key] : [])),
      ];
    }),
  );
  for (const [key, id] of await fixture.t.run(async (ctx) => {
    const pairs: [string, Id<'catalogEntry'>][] = [];
    for (const key of keys) {
      const row = await ctx.db
        .query('catalogEntry')
        .withIndex('by_scope_and_ruleIdentity', (q) =>
          q.eq('scope', 'global').eq('ruleIdentity', key),
        )
        .first();
      if (row) pairs.push([key, row._id]);
    }
    return pairs;
  }))
    released.set(key, id);
  // The caller, a 13, first; the last 13 is a member's.
  for (let copy = 0; copy < each; copy++)
    for (const id of ['13', '3', '10'] as const)
      await buildSheet(
        id,
        id === '13' && copy === each - 1 ? member : fixture.owner,
      );
  for (let index = 0; index < empty; index++)
    await fixture.owner.mutation(api.characterSheet.create, {
      organizationId: 'org',
      campaignId,
      name: `Empty ${index}`,
      kind: 'pc',
      operationId: `create-empty-${index}`,
    });
  characters = await fixture.t.run(async (ctx) =>
    (
      await ctx.db
        .query('character')
        .withIndex('by_campaignId', (q) => q.eq('campaignId', campaignId))
        .take(64)
    ).map((row) => row._id),
  );
}, slow);
afterAll(async () => {
  await builder?.dispose();
});

function delta(
  before: Record<Metric, { used: number }>,
  after: Record<Metric, { used: number }>,
): Used {
  return Object.fromEntries(
    metrics.map((metric) => [metric, after[metric].used - before[metric].used]),
  ) as Used;
}

function handlerOf(registered: unknown) {
  const handler: unknown = Reflect.get(Object(registered), '_handler');
  if (typeof handler !== 'function') throw new Error('Not a Convex function');
  return handler as (ctx: unknown, args: unknown) => Promise<unknown>;
}

class Rollback extends Error {}
type RunCtx = Parameters<Parameters<typeof fixture.t.run>[0]>[0];

/** Runs `body` as the owner in one transaction and rolls it back. */
async function rolledBack<T>(body: (ctx: RunCtx) => Promise<T>): Promise<T> {
  let value: { result: T } | undefined;
  try {
    await fixture.owner.run(async (ctx) => {
      value = { result: await body(ctx) };
      throw new Rollback('rollback');
    });
  } catch (error) {
    if (!value) throw error;
  }
  if (!value) throw new Error('No result');
  return value.result;
}

/** What calling a registered function's handler in `ctx` used. */
async function measure(
  ctx: RunCtx,
  registered: unknown,
  args: Record<string, unknown>,
) {
  const before = await ctx.meta.getTransactionMetrics();
  const result = await handlerOf(registered)(ctx, args);
  return {
    used: delta(before, await ctx.meta.getTransactionMetrics()),
    result,
  };
}

type TurnArgs = {
  catalogEntryId: Id<'catalogEntry'>;
  operationId: string;
  actor: string;
  characterId: Id<'character'>;
  writeEpoch?: number;
};

/** The turns the scheduler has scheduled for `operationId`, by Character. */
async function scheduledTurns(operationId: string) {
  return await fixture.t.run(async (ctx) =>
    (await ctx.db.system.query('_scheduled_functions').collect()).flatMap(
      (job) => {
        const args = job.args[0] as TurnArgs | undefined;
        return job.name === 'catalogCopyTurns:applyToSheet' &&
          args?.operationId === operationId
          ? [{ args, state: job.state.kind }]
          : [];
      },
    ),
  );
}

/** Runs the scheduler's pages for the write `operationId` (not its turns). */
async function schedulePages(operationId: string) {
  let pages = 0;
  for (;;) {
    const page = await fixture.t.run(async (ctx) =>
      (await ctx.db.system.query('_scheduled_functions').collect()).find(
        (job) =>
          job.name === 'catalogCopyTurns:scheduleTurns' &&
          job.state.kind === 'pending' &&
          (job.args[0] as { operationId?: string }).operationId === operationId,
      ),
    );
    if (!page) return pages;
    await fixture.t.run((ctx) => ctx.scheduler.cancel(page._id));
    await fixture.t.mutation(
      internal.catalogCopyTurns.scheduleTurns,
      page.args[0] as never,
    );
    pages += 1;
  }
}

/** The turn of `operationId` for one Character, as scheduled. */
async function turnOf(operationId: string, characterId: Id<'character'>) {
  const found = (await scheduledTurns(operationId)).find(
    (turn) => turn.args.characterId === characterId,
  );
  if (!found) throw new Error(`No turn for ${characterId}`);
  return found.args;
}

/** Runs one turn for real; what it wrote. */
async function runTurn(args: TurnArgs) {
  return await fixture.t.run(async (ctx) => {
    const { used } = await measure(ctx, applyToSheet, args);
    return {
      documentsWritten: used.documentsWritten,
      bytesWritten: used.bytesWritten,
    };
  });
}

/** What one turn would use, rolled back. */
async function measureTurn(args: TurnArgs) {
  return await rolledBack(
    async (ctx) => (await measure(ctx, applyToSheet, args)).used,
  );
}

/** Each stored row of a Character's sheet that names `catalogEntryId`. */
async function rowsNaming(
  characterId: Id<'character'>,
  catalogEntryId: Id<'catalogEntry'>,
) {
  const sheet = await readSheet(characterId);
  return sheet.entries.filter((row) =>
    JSON.stringify(row).includes(catalogEntryId),
  ).length;
}

/** Everything a Character's sheet stores, in its tables. */
async function stored(characterId: Id<'character'>) {
  return await fixture.t.run(async (ctx) => ({
    character: await ctx.db.get('character', characterId),
    entries: await ctx.db
      .query('characterSheetEntry')
      .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
      .collect(),
    spells: await ctx.db
      .query('spellCatalogIndex')
      .withIndex('by_characterId_and_catalogEntryId', (q) =>
        q.eq('characterId', characterId),
      )
      .collect(),
    summaries: await ctx.db
      .query('spellCatalogSummary')
      .withIndex('by_characterId_and_castingClassId_and_kind_and_value', (q) =>
        q.eq('characterId', characterId),
      )
      .collect(),
    warnings: await ctx.db
      .query('acceptedWarning')
      .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
      .collect(),
    facts: await ctx.db
      .query('catalogCharacterFacts')
      .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
      .collect(),
  }));
}

/**
 * A sheet's read and its stored rows with the sheet's own ids (its rows and
 * its Character-scoped definitions) replaced by their position and without
 * creation times, so two sheets built alike compare equal.
 */
async function comparable(characterId: Id<'character'>) {
  const sheet = await readSheet(characterId);
  const rows = (await stored(characterId)).entries;
  let text = JSON.stringify({
    calculated: sheet.calculated,
    rows,
  });
  text = text.replaceAll(characterId, 'character');
  rows.forEach((row, index) => {
    text = text.replaceAll(row._id, `row-${index}`);
  });
  sheet.catalogEntries
    .filter((row) => row.scope === 'character')
    .forEach((row, index) => {
      text = text.replaceAll(row._id, `own-${index}`);
    });
  return JSON.parse(text, (key, value: unknown) =>
    key === '_creationTime' ? undefined : value,
  ) as unknown;
}

/** Customizes `key` from the caller's sheet; the copy's id. */
async function customize(key: string, operationId: string) {
  const caller = sheetsOf('13')[0];
  if (!caller) throw new Error('No caller');
  return await fixture.owner.mutation(api.catalogCopies.customizeForCampaign, {
    ...write(caller),
    catalogEntryId: releasedId(key),
    operationId,
  });
}

/** The sheet of build `id` at `index` (negative from the end). */
function sheetAt(id: PartyId, index: number) {
  const found = sheetsOf(id).at(index);
  if (!found) throw new Error(`No sheet ${index} of ${id}`);
  return found;
}

/** The class a sheet's class level row names. */
async function classOfLevel(
  characterId: Id<'character'>,
  find: (row: Doc<'characterSheetEntry'>) => boolean,
) {
  const level = (await stored(characterId)).entries.find(
    (row) => row.kind === 'classLevel' && find(row),
  );
  return level?.kind === 'classLevel' ? level.state.classEntryId : undefined;
}

/** Adds a level of `classEntryId` and raises Charisma, as a player would. */
async function addLevelAndScores(
  characterId: Id<'character'>,
  classEntryId: Id<'catalogEntry'>,
) {
  await fixture.owner.mutation(api.characterSheet.addClassLevel, {
    ...write(characterId),
    classEntryId,
    operationId: 'stale-level',
  });
  await fixture.owner.mutation(api.characterSheet.editBaseScores, {
    ...write(characterId),
    scores: { ...scores, charisma: 19 },
    operationId: 'stale-scores',
  });
}

/** One turn of the second sheet of each of 3, 13 and 10 uses at most 75% of every limit. */
async function expectTurnsFit(operationId: string) {
  for (const id of ids) {
    const characterId = sheetAt(id, 1);
    const used = await measureTurn(await turnOf(operationId, characterId));
    for (const metric of metrics)
      expect(used[metric], `${id} ${metric}`).toBeLessThanOrEqual(
        0.75 * limits[metric],
      );
  }
}

/** Each of these Characters' turns of `operationId`, run now, writes no document. */
async function expectNothingWritten(
  operationId: string,
  characterIds: readonly Id<'character'>[],
) {
  for (const characterId of characterIds)
    expect(
      (await runTurn(await turnOf(operationId, characterId))).documentsWritten,
      `${characterId}`,
    ).toBe(0);
}

/** Runs the write's turns; each of them succeeded. */
async function runTurnsOf(operationId: string) {
  await runCatalogCopyTurns(fixture.t);
  expect(
    (await scheduledTurns(operationId)).filter(
      ({ state }) => state !== 'success',
    ),
  ).toEqual([]);
}

/** The name a sheet's catalog gives `catalogEntryId`. */
async function nameOf(
  characterId: Id<'character'>,
  catalogEntryId: Id<'catalogEntry'>,
) {
  return (await readSheet(characterId)).catalogEntries.find(
    (row) => row._id === catalogEntryId,
  )?.name;
}

/**
 * In between: a sheet without Bard that takes it takes the copy; the stale
 * sheet reads the copy, a new level of Bard continues its own Bard (the
 * original until the turn), and its writes pass the release check.
 */
async function expectInBetween({
  stale,
  bard,
  copyId,
}: {
  stale: Id<'character'>;
  bard: Id<'catalogEntry'>;
  copyId: Id<'catalogEntry'>;
}) {
  const newcomer = characters.find(
    (id) => !sheets.some((sheet) => sheet.characterId === id),
  );
  if (!newcomer) throw new Error('No empty sheet');
  const firstLevel = (await stored(newcomer)).entries.find(
    (row) => row.kind === 'classLevel',
  );
  if (!firstLevel) throw new Error('No first class level');
  await fixture.owner.mutation(api.characterSheet.editClassLevel, {
    ...write(newcomer),
    entryId: firstLevel._id,
    classEntryId: bard,
    operationId: 'newcomer-level',
  });
  expect(
    await classOfLevel(newcomer, (row) => row._id === firstLevel._id),
  ).toBe(copyId);
  expect(
    (await readSheet(stale)).catalogEntries.some((row) => row._id === copyId),
  ).toBe(true);
  const rowsBefore = new Set(
    (await stored(stale)).entries.map((row) => row._id),
  );
  await addLevelAndScores(stale, bard);
  expect(await classOfLevel(stale, (row) => !rowsBefore.has(row._id))).toBe(
    bard,
  );
  // The sheet reads, in between, with the new level of its own Bard.
  const between = await readSheet(stale);
  expect(
    between.entries.filter(
      (row) => row.kind === 'classLevel' && !rowsBefore.has(row._id),
    ),
  ).toHaveLength(1);
  expect(between.catalogEntries.some((row) => row._id === bard)).toBe(true);
}

/**
 * Breaks a Character's sheet so it does not load: its class level names a
 * Spell. Returns what repairs it.
 */
async function breakSheet(characterId: Id<'character'>) {
  const spell = releasedId(matchedKeys(buildOf('13'), 'spells')[0] ?? '');
  const level = (await stored(characterId)).entries.find(
    (row) => row.kind === 'classLevel',
  );
  if (level?.kind !== 'classLevel') throw new Error('No class level');
  await fixture.t.run((ctx) =>
    ctx.db.patch('characterSheetEntry', level._id, {
      state: { ...level.state, classEntryId: spell },
    }),
  );
  return () =>
    fixture.t.run((ctx) =>
      ctx.db.patch('characterSheetEntry', level._id, { state: level.state }),
    );
}

/** Runs the scheduled turns; the message of the turn that stopped. */
async function runTurnsStopping() {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    await runCatalogCopyTurns(fixture.t);
    return (
      errors.mock.calls
        .flat()
        .map((error) => (error instanceof Error ? error.message : ''))
        .find((text) => text.includes('Campaign catalog turn stopped')) ?? ''
    );
  } finally {
    errors.mockRestore();
  }
}

describe('one campaign of 33 Characters, 18 of them party sheets', () => {
  test(
    "the sheets are at least as heavy as the party's: loading the 18 reads at least as many index ranges as loading the party's 14",
    async () => {
      // Each load in a run of its own: together they pass the limit.
      let ranges = 0;
      for (const { characterId } of sheets)
        ranges += await rolledBack(async (ctx) => {
          const before = await ctx.meta.getTransactionMetrics();
          await loadCharacterSheet(ctx as never, write(characterId), {
            isWritable: true,
          });
          return delta(before, await ctx.meta.getTransactionMetrics())
            .databaseQueries;
        });
      expect(sheets).toHaveLength(3 * each);
      expect(characters).toHaveLength(3 * each + empty);
      expect(ranges).toBeGreaterThanOrEqual(partyLoadRanges);
    },
    slow,
  );

  test(
    'customizing Bard and editing its copy cost the caller the same with 2, 14 and 33 Characters in the campaign',
    async () => {
      const caller = sheetsOf('13')[0];
      if (!caller) throw new Error('No caller');
      const bard = releasedId(bardKey);
      const at = async (size: number) =>
        await rolledBack(async (ctx) => {
          for (const characterId of characters.slice(size))
            await ctx.db.patch('character', characterId, {
              campaignId: elsewhereId,
            });
          const customized = await measure(ctx, customizeForCampaign, {
            ...write(caller),
            catalogEntryId: bard,
            operationId: `size-${String(size).padStart(2, '0')}-customize`,
          });
          const edited = await measure(ctx, editDefinition, {
            ...write(caller),
            catalogEntryId: customized.result,
            name: 'Bard (campaign)',
            operationId: `size-${String(size).padStart(2, '0')}-edit`,
          });
          return { customize: customized.used, edit: edited.used };
        });
      expect(characters[0]).toBe(caller);
      const two = await at(2);
      expect(await at(14)).toEqual(two);
      expect(await at(33)).toEqual(two);
    },
    slow,
  );

  /**
   * Customizing Bard and one Bard's turn, each in a transaction of its own
   * rolled back, with a militia whose snapshot holds the campaign's first
   * `size` Characters and the caller linked to that Bard by a Companion
   * Relationship: what each used. The turn's transaction makes the
   * campaign's copy as the customize does, without the caller's write.
   */
  async function linkedAt(size: number) {
    const caller = sheetAt('13', 0);
    const linked = sheetAt('13', 1);
    const firstLevel = (await stored(caller)).entries.find(
      (row) => row.kind === 'classLevel',
    );
    if (!firstLevel) throw new Error('No class level');
    const operationId = `linked-${String(size).padStart(2, '0')}`;
    const bard = releasedId(bardKey);
    const prepare = async (ctx: RunCtx) => {
      const { key } = await seedAcceptedCampaign(ctx as never, campaignId);
      const state = await ctx.db
        .query('canonicalMilitiaState')
        .withIndex('by_militiaId', (q) => q.eq('militiaId', key.militiaId))
        .unique();
      if (!state) throw new Error('No militia');
      const members = [];
      for (const characterId of characters.slice(0, size)) {
        const facts = await ctx.db
          .query('catalogCharacterFacts')
          .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
          .unique();
        if (facts) members.push(facts.facts);
      }
      expect(members).toHaveLength(size);
      await ctx.db.patch('canonicalMilitiaState', state._id, {
        snapshot: { ...state.snapshot, characters: members },
      });
      await handlerOf(link)(ctx, {
        associatedCharacterId: caller,
        companionCharacterId: linked,
        kind: 'cohort',
        sources: [
          {
            key: 'leadership',
            label: 'Leadership',
            enabled: true,
            sheetEntryId: firstLevel._id,
          },
        ],
        operationId: `${operationId}-link`,
      });
    };
    const written = await rolledBack(async (ctx) => {
      await prepare(ctx);
      return (
        await measure(ctx, customizeForCampaign, {
          ...write(caller),
          catalogEntryId: bard,
          operationId,
        })
      ).used;
    });
    const turn = await rolledBack(async (ctx) => {
      await prepare(ctx);
      const original = await ctx.db.get('catalogEntry', bard);
      if (!original) throw new Error('No Bard');
      const copyId = await copyCatalogDefinition(ctx as never, original, {
        scope: 'campaign',
        campaignId,
      });
      return (
        await measure(ctx, applyToSheet, {
          catalogEntryId: copyId,
          operationId,
          actor: 'test|owner',
          characterId: linked,
          writeEpoch: 0,
        })
      ).used;
    });
    return { write: written, turn };
  }

  test(
    "with a militia holding 2, 14 and 33 of the campaign's Characters and the caller linked to another Bard by a Companion Relationship, both with two casting classes, customizing Bard and that Bard's turn each keep a quarter of every limit free",
    async () => {
      // Both Bards take a level of Character 10's class, a second casting
      // class, in writes of their own, removed with its browser rows after.
      const pair = [sheetAt('13', 0), sheetAt('13', 1)];
      const second = releasedId(matchedKeys(buildOf('10'), 'classes')[0] ?? '');
      for (const characterId of pair) {
        await fixture.owner.mutation(api.characterSheet.addClassLevel, {
          ...write(characterId),
          classEntryId: second,
          operationId: 'second-class',
        });
        expect(
          (await readSheet(characterId)).calculated.spellcastings,
        ).toHaveLength(2);
      }
      try {
        for (const size of [2, 14, 33]) {
          const used = await linkedAt(size);
          for (const [name, part] of Object.entries(used))
            for (const metric of metrics)
              expect(
                part[metric],
                `${size} ${name} ${metric}`,
              ).toBeLessThanOrEqual(0.75 * limits[metric]);
        }
      } finally {
        for (const characterId of pair) {
          const level = (await readSheet(characterId)).entries.find(
            (row) =>
              row.kind === 'classLevel' && row.state.classEntryId === second,
          );
          if (level)
            await fixture.owner.mutation(api.characterSheet.deleteClassLevel, {
              ...write(characterId),
              entryId: level._id,
              operationId: 'second-class-gone',
            });
          await fixture.t.run(async (ctx) => {
            const rows = await ctx.db
              .query('spellCatalogIndex')
              .withIndex('by_characterId_and_castingClassId_and_name', (q) =>
                q.eq('characterId', characterId).eq('castingClassId', second),
              )
              .collect();
            for (const row of rows)
              await ctx.db.delete('spellCatalogIndex', row._id);
            const summaries = await ctx.db
              .query('spellCatalogSummary')
              .withIndex(
                'by_characterId_and_castingClassId_and_kind_and_value',
                (q) =>
                  q.eq('characterId', characterId).eq('castingClassId', second),
              )
              .collect();
            for (const row of summaries)
              await ctx.db.delete('spellCatalogSummary', row._id);
          });
        }
      }
    },
    slow,
  );

  test(
    "with Convex's limits enforced, a Bard customizes Bard and edits the copy: the caller's sheet changes at once, every other sheet in a turn that keeps a quarter of each limit free, and sheets without Bard get nothing written",
    async () => {
      const caller = sheetAt('13', 0);
      const stale = sheetAt('13', 1);
      const control = sheetAt('13', 2);
      const memberBard = sheetAt('13', -1);
      const bard = releasedId(bardKey);
      const nonHolders = [...sheetsOf('3'), ...sheetsOf('10')];

      const copyId = await customize(bardKey, 'customize-bard');
      // The caller sees its own sheet at once; another Bard still names
      // the original until its turn.
      expect(await rowsNaming(caller, bard)).toBe(0);
      expect(await rowsNaming(caller, copyId)).toBeGreaterThan(0);
      expect(await rowsNaming(stale, bard)).toBeGreaterThan(0);
      // The scheduler pages the campaign 7 Characters at a time and gives
      // every Character but the caller a turn.
      expect(await schedulePages('customize-bard')).toBe(
        Math.ceil(characters.length / catalogTurnPage),
      );
      const turns = await scheduledTurns('customize-bard');
      expect(turns.map(({ args }) => args.characterId).sort()).toEqual(
        characters.filter((id) => id !== caller).sort(),
      );
      await expectTurnsFit('customize-bard');
      await expectInBetween({ stale, bard, copyId });

      // A sheet without Bard stores nothing that depends on it: its turn
      // writes no document of any table.
      await expectNothingWritten('customize-bard', nonHolders);
      await runTurnsOf('customize-bard');
      for (const characterId of sheetsOf('13')) {
        expect(await rowsNaming(characterId, bard)).toBe(0);
        expect(await rowsNaming(characterId, copyId)).toBeGreaterThan(0);
      }
      // Another player's sheet carries the change as a remote one: the
      // customizer's operation and the customizer.
      const remote = (await stored(memberBard)).character;
      expect(remote?.sheetLastOperationId).toBe('customize-bard');
      expect(remote?.sheetUpdatedBy).toBe('test|owner');
      // The level added before the turn ends where one added after it does.
      await addLevelAndScores(control, bard);
      expect(await comparable(stale)).toEqual(await comparable(control));

      // The edit: the caller at once, the others in their turns.
      expect(
        await fixture.owner.mutation(api.catalogCopies.editDefinition, {
          ...write(caller),
          catalogEntryId: copyId,
          name: 'Bard (campaign)',
          operationId: 'edit-bard',
        }),
      ).toBeNull();
      expect(await nameOf(caller, copyId)).toBe('Bard (campaign)');
      await schedulePages('edit-bard');
      await expectTurnsFit('edit-bard');
      await expectNothingWritten('edit-bard', nonHolders);
      await runTurnsOf('edit-bard');
      for (const characterId of sheetsOf('13'))
        expect(await nameOf(characterId, copyId)).toBe('Bard (campaign)');
    },
    slow,
  );

  test(
    'a turn run again writes no document, and the turns of two edits end on the later one in either order',
    async () => {
      const [caller, first, second] = sheetsOf('13');
      if (!caller || !first || !second) throw new Error('No Bards');
      const copyId = await fixture.t.run(async (ctx) =>
        (
          await ctx.db
            .query('catalogEntry')
            .withIndex('by_campaignId_and_scope', (q) =>
              q.eq('campaignId', campaignId).eq('scope', 'campaign'),
            )
            .collect()
        ).find((row) => row.copiedFrom === releasedId(bardKey)),
      );
      if (!copyId) throw new Error('No copy');
      for (const characterId of [first, sheetsOf('3')[1]]) {
        if (!characterId) continue;
        expect(
          await runTurn(await turnOf('customize-bard', characterId)),
        ).toEqual({ documentsWritten: 0, bytesWritten: 0 });
        expect(await runTurn(await turnOf('edit-bard', characterId))).toEqual({
          documentsWritten: 0,
          bytesWritten: 0,
        });
      }
      const edit = (name: string, operationId: string) =>
        fixture.owner.mutation(api.catalogCopies.editDefinition, {
          ...write(caller),
          catalogEntryId: copyId._id,
          name,
          operationId,
        });
      await edit('Bard (earlier)', 'edit-earlier');
      await edit('Bard (later)', 'edit-later');
      await schedulePages('edit-earlier');
      await schedulePages('edit-later');
      await runTurn(await turnOf('edit-earlier', first));
      await runTurn(await turnOf('edit-later', first));
      await runTurn(await turnOf('edit-later', second));
      await runTurn(await turnOf('edit-earlier', second));
      for (const characterId of [first, second])
        expect(
          (await readSheet(characterId)).catalogEntries.find(
            (row) => row._id === copyId._id,
          )?.name,
        ).toBe('Bard (later)');
      expect(await comparable(first)).toEqual(await comparable(second));
      await runCatalogCopyTurns(fixture.t);
    },
    slow,
  );

  /** A feat or trait of 13's build the caller's sheet holds, other than `not`. */
  async function heldPick(not: readonly string[]) {
    const caller = sheetsOf('13')[0];
    if (!caller) throw new Error('No caller');
    const held = new Set(
      (await readSheet(caller)).catalogEntries.map((row) => String(row._id)),
    );
    const key = [
      ...matchedKeys(buildOf('13'), 'feats'),
      ...matchedKeys(buildOf('13'), 'traits'),
    ].find(
      (one) =>
        !not.includes(one) &&
        released.has(one) &&
        held.has(String(releasedId(one))),
    );
    if (!key) throw new Error('No held feat or trait');
    return key;
  }

  test(
    'a turn writes nothing for a Character that left sheet mode or for a copy no longer preferred, and the gate refuses it at another epoch',
    async () => {
      const key = await heldPick([]);
      const copyId = await customize(key, 'customize-guards');
      await schedulePages('customize-guards');
      // A Character that moved out: catalogCopyTurnOrders.integration.test.ts.
      const [, , unsheeted, unpreferred, refused] = sheetsOf('13');
      if (!unsheeted || !unpreferred || !refused) throw new Error('No Bards');
      const nothing = { documentsWritten: 0, bytesWritten: 0 };
      // Left sheet mode.
      const mode = (await stored(unsheeted)).character?.sheetMode;
      await fixture.t.run((ctx) =>
        ctx.db.patch('character', unsheeted, { sheetMode: undefined }),
      );
      expect(
        await runTurn(await turnOf('customize-guards', unsheeted)),
      ).toEqual(nothing);
      await fixture.t.run((ctx) =>
        ctx.db.patch('character', unsheeted, { sheetMode: mode }),
      );
      // The copy is no longer the campaign's preferred copy.
      await fixture.t.run((ctx) =>
        ctx.db.patch('catalogEntry', copyId, { campaignPreference: undefined }),
      );
      expect(
        await runTurn(await turnOf('customize-guards', unpreferred)),
      ).toEqual(nothing);
      await fixture.t.run((ctx) =>
        ctx.db.patch('catalogEntry', copyId, { campaignPreference: true }),
      );
      // Another epoch: the gate refuses the turn, which then runs at the
      // current epoch.
      const turn = await turnOf('customize-guards', refused);
      const control = await fixture.t.run(async (ctx) =>
        ctx.db
          .query('initialMigrationControl')
          .withIndex('by_key', (q) => q.eq('key', 'character-sheet'))
          .unique(),
      );
      if (!control) throw new Error('No write gate');
      await fixture.t.run((ctx) =>
        ctx.db.patch('initialMigrationControl', control._id, {
          epoch: control.epoch + 1,
        }),
      );
      try {
        await expect(
          fixture.t.mutation(internal.catalogCopyTurns.applyToSheet, turn),
        ).rejects.toThrow('RELOAD_REQUIRED');
        expect(await rowsNaming(refused, copyId)).toBe(0);
        await fixture.t.mutation(internal.catalogCopyTurns.applyToSheet, {
          ...turn,
          writeEpoch: control.epoch + 1,
        });
        expect(await rowsNaming(refused, copyId)).toBeGreaterThan(0);
      } finally {
        await fixture.t.run((ctx) =>
          ctx.db.patch('initialMigrationControl', control._id, {
            epoch: control.epoch,
          }),
        );
      }
      await runCatalogCopyTurns(fixture.t);
      for (const characterId of sheetsOf('13'))
        expect(await rowsNaming(characterId, copyId)).toBeGreaterThan(0);
    },
    slow,
  );

  test(
    "a turn that fails names its Character and the arguments that run it again, leaves its sheet as it was and stops no other turn; an operator runs the campaign's turns again",
    async () => {
      const key = await heldPick([await heldPick([])]);
      const original = releasedId(key);
      const broken = sheetAt('13', 4);
      const repair = await breakSheet(broken);
      const before = await stored(broken);
      const copyId = await customize(key, 'customize-broken');
      const message = await runTurnsStopping();
      expect(message).toContain(
        `Campaign catalog turn stopped at Character ${broken}`,
      );
      const again = /run catalogCopyTurns:applyToSheet with (\{.*\})$/.exec(
        message,
      )?.[1];
      expect(JSON.parse(again ?? '{}')).toEqual({
        ...(await turnOf('customize-broken', broken)),
        writeEpoch: 0,
      });
      expect(await stored(broken)).toEqual(before);
      for (const characterId of sheetsOf('13').filter((id) => id !== broken)) {
        expect(await rowsNaming(characterId, original)).toBe(0);
        expect(await rowsNaming(characterId, copyId)).toBeGreaterThan(0);
      }
      // Repaired, the operator runs the campaign's turns again: the
      // broken sheet takes the copy, and every other writes nothing.
      await repair();
      const others = sheets
        .map(({ characterId }) => characterId)
        .filter((characterId) => characterId !== broken);
      const othersBefore = await Promise.all(others.map(stored));
      await fixture.t.mutation(internal.catalogCopyTurns.scheduleTurns, {
        campaignId,
        catalogEntryId: copyId,
        operationId: 'customize-broken',
        actor: 'test|owner',
        cursor: null,
        writeEpoch: 0,
      });
      await runCatalogCopyTurns(fixture.t);
      expect(await rowsNaming(broken, original)).toBe(0);
      expect(await rowsNaming(broken, copyId)).toBeGreaterThan(0);
      expect(await Promise.all(others.map(stored))).toEqual(othersBefore);
    },
    slow,
  );

  test(
    'a turn writes nothing once its definition is gone',
    async () => {
      const used = [await heldPick([])];
      used.push(await heldPick(used));
      const key = await heldPick(used);
      const copyId = await customize(key, 'customize-gone');
      await schedulePages('customize-gone');
      const holder = sheetsOf('13')[1];
      if (!holder) throw new Error('No Bard');
      const turn = await turnOf('customize-gone', holder);
      await fixture.t.run((ctx) => ctx.db.delete('catalogEntry', copyId));
      expect(await runTurn(turn)).toEqual({
        documentsWritten: 0,
        bytesWritten: 0,
      });
      expect(await rowsNaming(holder, releasedId(key))).toBeGreaterThan(0);
    },
    slow,
  );
});
