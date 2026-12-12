/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { TransactionMetricsTracker } from 'convex-test/dist/transactionMetrics.js';
import type { FunctionReturnType } from 'convex/server';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import {
  releaseFixture,
  setMigrationAuthority,
} from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { api, internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { WithoutSystemFields } from 'convex/server';
import {
  maxCampaignCopiesIndexed,
  maxCampaignCopyBytesIndexed,
  maxCampaignHomebrewBytesIndexed,
  maxCampaignHomebrewIndexed,
  reconcileSpellDefinition,
} from './lib/spellCatalog';
import { readCharacterSheetData } from './lib/characterSheetData';
import { addSpellCatalogSummaryRows } from './lib/spellCatalogSummary';
import { savedSpellTurnPage } from './spellCatalogBackfill';
import schema from './schema';
import {
  holdScheduledFunctions,
  holdTimers,
} from '../tests/catalog-copy-turns';

holdScheduledFunctions();

// spell-copy-index-rows (PRD #251, LA2): a casting class that appears after
// the Character's Spells were indexed gets an index row for each Spell of the
// Character's own, each Spell copy its campaign prefers and each homebrew
// Spell of its campaign, so the Spell browser shows that copy, once, in place
// of the release's original, and the campaign's homebrew Spells. A homebrew
// Spell saved to the campaign catalog is indexed on the saver's sheet at the
// save and on each other sheet of the campaign in a scheduled turn of its
// own, which a paged scheduler the save schedules finds. A move leaves the
// destination's Spells to its paged publication. The release is the committed party scope narrowed to the rows of characters 3,
// 11 and 13, built from the pinned store and installed by the operator, in
// ordinary campaigns under sheet authority. Every write and browser read
// below is a public function a signed-in player's client calls; the index
// rows are read directly. Every transaction runs under Convex's limits,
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

type Scope =
  | {
      organizationId: string;
      campaignId: Id<'campaign'>;
      characterId: Id<'character'>;
    }
  | { characterId: Id<'character'> };
type Caster = { scope: Scope; castingClassId: Id<'catalogEntry'> };

/** A new Character of `campaignId`, or a private one, with no class yet. */
async function newCharacter(campaignId: Id<'campaign'> | null, name: string) {
  const characterId = await fixture.owner.mutation(api.characterSheet.create, {
    ...(campaignId ? { organizationId: 'org', campaignId } : {}),
    name,
    kind: 'pc',
    operationId: `create-${name}`,
  });
  const scope: Scope = campaignId
    ? { organizationId: 'org', campaignId, characterId }
    : { characterId };
  return scope;
}

/** The Character's class levels, in order. */
async function classLevels(scope: Scope) {
  const sheet = await fixture.owner.query(api.characterSheet.read, scope);
  return (sheet?.entries ?? []).filter((row) => row.kind === 'classLevel');
}

/** Gives the Character's class level at `index` the class `classKey`, or none. */
async function setClass(
  scope: Scope,
  classKey: string | null,
  { operationId, index = 0 }: { operationId: string; index?: number },
) {
  const level = (await classLevels(scope))[index];
  if (!level) throw new Error('No class level');
  const classEntryId = classKey ? await globalId(classKey) : null;
  await fixture.owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: level._id,
    classEntryId,
    operationId,
  });
  return classEntryId;
}

/** A new Character that takes one level of `classKey`. */
async function newCaster(
  campaignId: Id<'campaign'> | null,
  name: string,
  classKey: string,
): Promise<Caster> {
  const scope = await newCharacter(campaignId, name);
  const castingClassId = await setClass(scope, classKey, {
    operationId: `level-${name}`,
  });
  if (!castingClassId) throw new Error('No class');
  return { scope, castingClassId };
}

type BrowseResult = FunctionReturnType<typeof api.characterSheetSpells.browse>;
type BrowseRow = BrowseResult['page'][number];
type Filters = {
  spellLevel?: number;
  search?: string;
  includeOtherLists?: boolean;
};

/** Every browser row with these filters, page by page to the end. */
async function browseAll(
  { scope, castingClassId }: Caster,
  filters: Filters = {},
) {
  const rows: BrowseRow[] = [];
  let cursor: string | null = null;
  for (let call = 0; call < 200; call++) {
    const page: BrowseResult = await fixture.owner.query(
      api.characterSheetSpells.browse,
      {
        ...scope,
        castingClassId,
        catalogReleaseNumber: 1,
        ...filters,
        paginationOpts: { cursor, numItems: 25 },
      },
    );
    rows.push(...page.page);
    if (page.isDone) return rows;
    cursor = page.continueCursor;
  }
  throw new Error('Spell browser did not finish');
}
const named = (rows: readonly BrowseRow[]) =>
  rows.map((row) => `${row.name} L${row.spellLevel}`);

/** What the browser shows of one Spell, with these filters. */
async function shown(
  caster: Caster,
  ruleIdentity: string,
  filters: Filters = {},
) {
  return (await browseAll(caster, filters))
    .filter((row) => row.ruleIdentity === ruleIdentity)
    .map((row) => ({
      id: row.catalogEntryId,
      level: row.spellLevel,
      onList: row.onList,
      recorded: row.recorded,
    }));
}

/** Each Spell's rows are shown once: no rule identity twice. */
function expectEachOnce(rows: readonly BrowseRow[]) {
  expect(new Set(rows.map((row) => row.ruleIdentity)).size).toBe(rows.length);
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

async function spellEntries(scope: Scope) {
  const sheet = await fixture.owner.query(api.characterSheet.read, scope);
  return (sheet?.entries ?? []).filter((entry) => entry.kind === 'spell');
}

/** The campaign's preferred copy of a global Spell the Character recorded. */
async function customize(
  caster: Caster,
  original: Id<'catalogEntry'>,
  operationId: string,
) {
  return await fixture.owner.mutation(api.catalogCopies.customizeForCampaign, {
    ...caster.scope,
    catalogEntryId: original,
    operationId,
  });
}

/** A Spell's index rows, without system fields, by class (a read). */
async function identityRows(scope: Scope, ruleIdentity: string) {
  return await fixture.t.run(async (ctx) =>
    (
      await ctx.db
        .query('spellCatalogIndex')
        .withIndex('by_characterId_and_ruleIdentity', (q) =>
          q
            .eq('characterId', scope.characterId)
            .eq('ruleIdentity', ruleIdentity),
        )
        .collect()
    )
      .map(({ _id, _creationTime, ...row }) => row)
      .sort((left, right) =>
        left.castingClassId.localeCompare(right.castingClassId),
      ),
  );
}

/** Every index and summary row of a Character, without system fields (a read). */
async function storedRows(scope: Scope) {
  return await fixture.t.run(async (ctx) => {
    const strip = <T extends { _id: unknown; _creationTime: number }>({
      _id,
      _creationTime,
      ...row
    }: T) => row;
    const index = await ctx.db
      .query('spellCatalogIndex')
      .withIndex('by_characterId_and_ruleIdentity', (q) =>
        q.eq('characterId', scope.characterId),
      )
      .collect();
    const summary = await ctx.db
      .query('spellCatalogSummary')
      .withIndex('by_characterId_and_castingClassId_and_kind_and_value', (q) =>
        q.eq('characterId', scope.characterId),
      )
      .collect();
    const key = (row: object) => JSON.stringify(row);
    return {
      index: index
        .map(strip)
        .sort((left, right) => key(left).localeCompare(key(right))),
      summary: summary
        .map(strip)
        .sort((left, right) => key(left).localeCompare(key(right))),
    };
  });
}

/** The global definition the browser lists by this name, for this caster. */
async function releaseSpell(caster: Caster, name: string) {
  const row = (
    await browseAll(caster, { search: name, includeOtherLists: true })
  ).find((found) => found.name === name);
  if (!row) throw new Error(`No ${name} row`);
  return { id: row.catalogEntryId, ruleIdentity: row.ruleIdentity };
}

/** A campaign whose first Bard recorded Grease and customized it. */
async function customizingCampaign(name: string) {
  const campaignId = await ordinaryCampaign(name);
  const first = await newCaster(campaignId, `${name} first bard`, bard);
  const original = await globalId(grease);
  await record(first, original, `${name}-record`);
  const copyId = await customize(first, original, `${name}-customize`);
  return { campaignId, first, original, copyId };
}

test('a Bard joining a campaign that customized Grease sees the copy once, at level 1, in a search and on the other lists, and all 32 Bard Spells', async () => {
  const plain = await newCaster(
    await ordinaryCampaign('Plain campaign'),
    'plain bard',
    bard,
  );
  const { campaignId, original, copyId } =
    await customizingCampaign('Joined campaign');
  const joiner = await newCaster(campaignId, 'joining bard', bard);
  const copy = [{ id: copyId, level: 1, onList: true, recorded: false }];
  expect(await shown(joiner, grease, { spellLevel: 1 })).toEqual(copy);
  expect(await shown(joiner, grease, { search: 'grease' })).toEqual(copy);
  expect(await shown(joiner, grease, { includeOtherLists: true })).toEqual(
    copy,
  );
  const rows = await browseAll(joiner);
  expect(rows).toHaveLength(32);
  expectEachOnce(rows);
  // The copy is an index row: it follows the release's rows.
  expect(named(rows)).toEqual([
    ...named(await browseAll(plain)).filter((name) => name !== 'Grease L1'),
    'Grease L1',
  ]);
  expect(rows.some((row) => row.catalogEntryId === original)).toBe(false);
  expect(await identityRows(joiner.scope, grease)).toEqual([
    {
      characterId: joiner.scope.characterId,
      castingClassId: joiner.castingClassId,
      catalogEntryId: copyId,
      ruleIdentity: grease,
      levels: expect.objectContaining({ bard: 1, wizard: 1 }),
      level: 1,
      school: 'con',
      name: 'Grease',
      available: true,
      recorded: false,
    },
  ]);
});

test('a Bard who detached Grease and became a Wizard sees the personal copy', async () => {
  const caster = await newCaster(
    await ordinaryCampaign('Switching campaign'),
    'switching bard',
    bard,
  );
  await record(caster, await globalId(grease), 'switch-record');
  const [entry] = await spellEntries(caster.scope);
  if (!entry) throw new Error('No recorded Grease');
  const personal = await fixture.owner.mutation(api.catalogCopies.detach, {
    ...caster.scope,
    target: { kind: 'entry', entryId: entry._id },
    operationId: 'switch-detach',
  });
  await fixture.owner.mutation(api.characterSheetSpells.remove, {
    ...caster.scope,
    entryId: entry._id,
    operationId: 'switch-remove',
  });
  await setClass(caster.scope, null, { operationId: 'switch-clear' });
  const wizardClass = await setClass(caster.scope, wizard, {
    operationId: 'switch-wizard',
  });
  if (!wizardClass) throw new Error('No Wizard');
  const asWizard = { scope: caster.scope, castingClassId: wizardClass };
  const copy = [{ id: personal, level: 1, onList: true, recorded: false }];
  expect(await shown(asWizard, grease, { spellLevel: 1 })).toEqual(copy);
  expect(await shown(asWizard, grease, { search: 'grease' })).toEqual(copy);
  expect(await shown(asWizard, grease, { includeOtherLists: true })).toEqual(
    copy,
  );
  expectEachOnce(await browseAll(asWizard));
});

/** A one-off Spell of the Character's own, on the Bard list at 2. */
type OneOffSpell = {
  name: string;
  modifiers: [];
  sources: [];
  stacksWithItself: boolean;
  detail: { kind: 'spell'; levels: Record<string, number>; school: string };
};
const oneOffSpell: OneOffSpell = {
  name: 'Campaign Chime',
  modifiers: [],
  sources: [],
  stacksWithItself: false,
  detail: { kind: 'spell', levels: { bard: 2 }, school: 'evo' },
};
async function createOneOffSpell(
  scope: Scope,
  operationId: string,
  definition: OneOffSpell = oneOffSpell,
) {
  const entryId = await fixture.owner.mutation(api.catalogCopies.createOneOff, {
    ...scope,
    operationId,
    definition,
  });
  return await fixture.t.run(async (ctx) => {
    const entry = await ctx.db.get('characterSheetEntry', entryId);
    if (entry?.kind !== 'spell') throw new Error('No one-off Spell');
    const definition = await ctx.db.get('catalogEntry', entry.catalogEntryId);
    if (!definition) throw new Error('No one-off definition');
    return definition;
  });
}

test('a one-off Spell made before the Character took a casting class is on its list once the class appears', async () => {
  const scope = await newCharacter(
    await ordinaryCampaign('One-off campaign'),
    'one-off maker',
  );
  const oneOff = await createOneOffSpell(scope, 'one-off');
  const castingClassId = await setClass(scope, bard, {
    operationId: 'one-off-bard',
  });
  if (!castingClassId) throw new Error('No Bard');
  const caster = { scope, castingClassId };
  expect(await shown(caster, oneOff.ruleIdentity, { spellLevel: 2 })).toEqual([
    { id: oneOff._id, level: 2, onList: true, recorded: false },
  ]);
  const rows = await browseAll(caster);
  expect(rows).toHaveLength(33);
  expectEachOnce(rows);
});

test('a Spell the Character has its own copy of and the campaign prefers a copy of has one row, the own copy', async () => {
  const { campaignId, copyId } = await customizingCampaign('Both campaign');
  const caster = await newCaster(campaignId, 'both bard', bard);
  // Recording the original records the campaign's copy, which detaches.
  await record(caster, await globalId(grease), 'both-record');
  const [entry] = await spellEntries(caster.scope);
  if (entry?.catalogEntryId !== copyId) throw new Error('No campaign Grease');
  const personal = await fixture.owner.mutation(api.catalogCopies.detach, {
    ...caster.scope,
    target: { kind: 'entry', entryId: entry._id },
    operationId: 'both-detach',
  });
  await fixture.owner.mutation(api.characterSheetSpells.remove, {
    ...caster.scope,
    entryId: entry._id,
    operationId: 'both-remove',
  });
  await setClass(caster.scope, null, { operationId: 'both-clear' });
  const wizardClass = await setClass(caster.scope, wizard, {
    operationId: 'both-wizard',
  });
  if (!wizardClass) throw new Error('No Wizard');
  const asWizard = { scope: caster.scope, castingClassId: wizardClass };
  expect(
    (await identityRows(caster.scope, grease))
      .filter((row) => row.castingClassId === wizardClass)
      .map((row) => row.catalogEntryId),
  ).toEqual([personal]);
  expect(await shown(asWizard, grease, { spellLevel: 1 })).toEqual([
    { id: personal, level: 1, onList: true, recorded: false },
  ]);
});

/** Moves a Character to `destinationCampaignId` through the public move commands. */
async function move(
  scope: Scope,
  destinationCampaignId: Id<'campaign'>,
  operationId: string,
) {
  const command = { characterId: scope.characterId, operationId };
  let progress = await fixture.owner.mutation(api.characterMoves.start, {
    ...command,
    destinationCampaignId,
  });
  for (let i = 0; i < 120 && progress.state !== 'ready'; i++)
    progress = await fixture.owner.mutation(api.characterMoves.resume, command);
  expect(progress.state).toBe('ready');
  expect(
    (await fixture.owner.mutation(api.characterMoves.resume, command)).state,
  ).toBe('completed');
  return {
    organizationId: 'org',
    campaignId: destinationCampaignId,
    characterId: scope.characterId,
  };
}

/** A Bard 1 / Wizard 1 of a new campaign without copies. */
async function bardWizard(name: string) {
  const caster = await newCaster(
    await ordinaryCampaign(`${name} campaign`),
    name,
    bard,
  );
  await fixture.owner.mutation(api.characterSheet.addClassLevel, {
    ...caster.scope,
    operationId: `${name}-second-level`,
  });
  const wizardClass = await setClass(caster.scope, wizard, {
    operationId: `${name}-wizard`,
    index: 1,
  });
  if (!wizardClass) throw new Error('No Wizard');
  return { caster, wizardClass };
}

// A move leaves the destination's Spells to its paged publication, which
// publishes on-list Spells only: a copy off the Character's lists waits for
// spell-index-move-off-list, and the moved Character sees the original.
test("a Bard 1 / Wizard 1 moving into a campaign keeps one row per class for its own one-off Spell, and gets none for the campaign's Shield of Faith copy on neither list", async () => {
  const { caster, wizardClass } = await bardWizard('two-class mover');
  const oneOff = await createOneOffSpell(caster.scope, 'two-class-one-off');
  const destination = await ordinaryCampaign('Shield campaign');
  // A Bard of the campaign records the Cleric Spell off its list.
  const recorder = await newCaster(destination, 'shield bard', bard);
  const shield = await releaseSpell(recorder, 'Shield of Faith');
  await fixture.owner.mutation(api.characterSheetSpells.record, {
    ...recorder.scope,
    castingClassId: recorder.castingClassId,
    catalogEntryId: shield.id,
    level: 1,
    operationId: 'shield-record',
  });
  await customize(recorder, shield.id, 'shield-customize');
  const scope = await move(caster.scope, destination, 'two-class-move');
  expect(
    (await identityRows(scope, oneOff.ruleIdentity)).map((row) => ({
      castingClassId: row.castingClassId,
      catalogEntryId: row.catalogEntryId,
      available: row.available,
      level: row.level,
    })),
  ).toEqual(
    [
      {
        castingClassId: caster.castingClassId,
        catalogEntryId: oneOff._id,
        available: true,
        level: 2,
      },
      {
        castingClassId: wizardClass,
        catalogEntryId: oneOff._id,
        available: false,
        level: 2,
      },
    ].sort((left, right) =>
      left.castingClassId.localeCompare(right.castingClassId),
    ),
  );
  expect(await identityRows(scope, shield.ruleIdentity)).toEqual([]);
});

test('a Bard who recorded Grease moving into a campaign that customized it keeps one row per class for Grease', async () => {
  const { caster, wizardClass } = await bardWizard('recording mover');
  const original = await globalId(grease);
  await record(caster, original, 'mover-record');
  const { campaignId, copyId } = await customizingCampaign('Arrival campaign');
  const scope = await move(caster.scope, campaignId, 'recording-move');
  const rows = await identityRows(scope, grease);
  expect(rows.map((row) => row.castingClassId).sort()).toEqual(
    [caster.castingClassId, wizardClass].sort(),
  );
  expect(
    rows.map((row) => ({
      castingClassId: row.castingClassId,
      catalogEntryId: row.catalogEntryId,
      recorded: row.recorded,
    })),
  ).toEqual(
    [
      {
        castingClassId: caster.castingClassId,
        catalogEntryId: original,
        recorded: true,
      },
      {
        castingClassId: wizardClass,
        catalogEntryId: original,
        recorded: false,
      },
    ].sort((left, right) =>
      left.castingClassId.localeCompare(right.castingClassId),
    ),
  );
  expect(copyId).not.toBe(original);
});

test('a private Character who detached Grease and became a Wizard sees the personal copy, with no campaign to read', async () => {
  const caster = await newCaster(null, 'private bard', bard);
  await record(caster, await globalId(grease), 'private-record');
  const [entry] = await spellEntries(caster.scope);
  if (!entry) throw new Error('No recorded Grease');
  const personal = await fixture.owner.mutation(api.catalogCopies.detach, {
    ...caster.scope,
    target: { kind: 'entry', entryId: entry._id },
    operationId: 'private-detach',
  });
  await fixture.owner.mutation(api.characterSheetSpells.remove, {
    ...caster.scope,
    entryId: entry._id,
    operationId: 'private-remove',
  });
  await setClass(caster.scope, null, { operationId: 'private-clear' });
  const wizardClass = await setClass(caster.scope, wizard, {
    operationId: 'private-wizard',
  });
  if (!wizardClass) throw new Error('No Wizard');
  expect(
    await shown({ scope: caster.scope, castingClassId: wizardClass }, grease, {
      spellLevel: 1,
    }),
  ).toEqual([{ id: personal, level: 1, onList: true, recorded: false }]);
});

test('the rows a new class gets equal the rows an edit of the same Spells writes through reconcileSpellDefinition', async () => {
  const { campaignId, first, copyId } =
    await customizingCampaign('Equal campaign');
  // Fireball is off the Bard list: its row is unavailable at its lowest level.
  const evoker = await newCaster(campaignId, 'equal wizard', wizard);
  const fireball = await releaseSpell(evoker, 'Fireball');
  await record(evoker, fireball.id, 'equal-fireball');
  const fireballCopy = await customize(evoker, fireball.id, 'equal-customize');
  // A homebrew Spell off the Bard list, saved before the joiner's class appears.
  const homebrew = await saveHomebrew(
    first.scope,
    offListSpell,
    'equal-homebrew',
  );
  const scope = await newCharacter(campaignId, 'equal joiner');
  const oneOff = await createOneOffSpell(scope, 'equal-one-off');
  await setClass(scope, bard, { operationId: 'equal-bard' });
  const written = await storedRows(scope);
  expect(
    written.index.map((row) => [
      row.name,
      row.catalogEntryId,
      row.available,
      row.level,
    ]),
  ).toEqual(
    expect.arrayContaining([
      ['Grease', copyId, true, 1],
      ['Fireball', fireballCopy, false, 3],
      ['Campaign Chime', oneOff._id, true, 2],
      ['Campaign Sigil', homebrew._id, false, 3],
    ]),
  );
  expect(written.index).toHaveLength(4);
  // Each edit reconciles its Spell on every sheet that holds it.
  const edit = async (
    by: Scope,
    definition: Pick<Doc<'catalogEntry'>, '_id' | 'detail'>,
    operationId: string,
  ) => {
    if (definition.detail.kind !== 'spell') throw new Error('Not a Spell');
    await fixture.owner.mutation(api.catalogCopies.editDefinition, {
      ...by,
      catalogEntryId: definition._id,
      detail: { ...definition.detail, description: `${operationId}.` },
      operationId,
    });
  };
  const stored = async (id: Id<'catalogEntry'>) =>
    await fixture.t.run(async (ctx) => {
      const row = await ctx.db.get('catalogEntry', id);
      if (!row) throw new Error('No definition');
      return row;
    });
  await edit(first.scope, await stored(copyId), 'equal-edit-grease');
  await edit(evoker.scope, await stored(fireballCopy), 'equal-edit-fireball');
  await edit(scope, await stored(oneOff._id), 'equal-edit-one-off');
  await edit(first.scope, await stored(homebrew._id), 'equal-edit-homebrew');
  expect(await storedRows(scope)).toEqual(written);
});

/** A one-off Spell off the Bard list, on the Wizard list at 3. */
const offListSpell: OneOffSpell = {
  ...oneOffSpell,
  name: 'Campaign Sigil',
  detail: { kind: 'spell', levels: { wizard: 3 }, school: 'abj' },
};

/**
 * Saves a Character's definition to its campaign's catalog, runs `between`,
 * then the turns the save scheduled, to the last.
 */
async function saveAndRunTurns(
  scope: Scope,
  catalogEntryId: Id<'catalogEntry'>,
  {
    operationId,
    between = async () => undefined,
  }: { operationId: string; between?: () => Promise<unknown> },
) {
  vi.useFakeTimers();
  try {
    await fixture.owner.mutation(api.catalogCopies.saveToCatalog, {
      ...scope,
      catalogEntryId,
      operationId,
    });
    await between();
    await fixture.t.finishAllScheduledFunctions(vi.runAllTimers);
  } finally {
    holdTimers();
  }
}

/** A one-off Spell of `scope`'s saved to its campaign's catalog, its turns run: a homebrew Spell. */
async function saveHomebrew(
  scope: Scope,
  definition: OneOffSpell,
  operationId: string,
) {
  const oneOff = await createOneOffSpell(scope, operationId, definition);
  await saveAndRunTurns(scope, oneOff._id, {
    operationId: `${operationId}-save`,
  });
  return oneOff;
}

test('a homebrew Spell saved to the campaign catalog is shown once to its creator, an existing Bard, a Bard that joined or took its class before its turn ran, a later Bard and a Bard moved in, and to no Character of another campaign or a private one', async () => {
  const campaignId = await ordinaryCampaign('Homebrew campaign');
  const creator = await newCaster(campaignId, 'homebrew creator', bard);
  const existing = await newCaster(campaignId, 'homebrew existing bard', bard);
  const classless = await newCharacter(campaignId, 'homebrew classless');
  const elsewhere = await newCaster(
    await ordinaryCampaign('Other homebrew campaign'),
    'homebrew elsewhere bard',
    bard,
  );
  const mover = await newCaster(
    await ordinaryCampaign('Homebrew origin campaign'),
    'homebrew mover',
    bard,
  );
  const homebrew = await createOneOffSpell(creator.scope, 'homebrew');
  // Between the save and the turns: a Bard joins, and a Character of the
  // campaign takes its first casting class. Each class that appears indexes
  // the campaign's homebrew Spells, so the turn finds the row.
  let joiner: Caster | undefined;
  let gainer: Caster | undefined;
  await saveAndRunTurns(creator.scope, homebrew._id, {
    operationId: 'homebrew-save',
    between: async () => {
      joiner = await newCaster(campaignId, 'homebrew joining bard', bard);
      const castingClassId = await setClass(classless, bard, {
        operationId: 'homebrew-classless-bard',
      });
      if (castingClassId) gainer = { scope: classless, castingClassId };
    },
  });
  if (!joiner || !gainer) throw new Error('No Bard');
  const later = await newCaster(campaignId, 'homebrew later bard', bard);
  const privateBard = await newCaster(null, 'homebrew private bard', bard);
  const moved = {
    scope: await move(mover.scope, campaignId, 'homebrew-move'),
    castingClassId: mover.castingClassId,
  };
  const { ruleIdentity } = homebrew;
  const once = [{ id: homebrew._id, level: 2, onList: true, recorded: false }];
  for (const caster of [creator, existing, joiner, gainer, later, moved]) {
    expect(await shown(caster, ruleIdentity, { spellLevel: 2 })).toEqual(once);
    expect(await shown(caster, ruleIdentity, { search: 'chime' })).toEqual(
      once,
    );
    expect(
      await shown(caster, ruleIdentity, { includeOtherLists: true }),
    ).toEqual(once);
    const rows = await browseAll(caster);
    expect(rows).toHaveLength(33);
    expectEachOnce(rows);
    expect(await identityRows(caster.scope, ruleIdentity)).toHaveLength(1);
  }
  for (const caster of [elsewhere, privateBard]) {
    expect(
      await shown(caster, ruleIdentity, { includeOtherLists: true }),
    ).toEqual([]);
    expect(await identityRows(caster.scope, ruleIdentity)).toEqual([]);
  }
});

test('an existing Bard gets the row reconcileSpellDefinition writes for a homebrew Spell off its list, once its turn has run', async () => {
  const campaignId = await ordinaryCampaign('Off-list homebrew campaign');
  const creator = await newCaster(campaignId, 'off-list creator', wizard);
  const existing = await newCaster(campaignId, 'off-list bard', bard);
  const homebrew = await saveHomebrew(
    creator.scope,
    offListSpell,
    'off-list-homebrew',
  );
  expect(
    await shown(existing, homebrew.ruleIdentity, { includeOtherLists: true }),
  ).toEqual([{ id: homebrew._id, level: 3, onList: false, recorded: false }]);
  const written = await identityRows(existing.scope, homebrew.ruleIdentity);
  expect(written).toMatchObject([{ available: false, level: 3 }]);
  if (homebrew.detail.kind !== 'spell') throw new Error('Not a Spell');
  await fixture.owner.mutation(api.catalogCopies.editDefinition, {
    ...creator.scope,
    catalogEntryId: homebrew._id,
    detail: { ...homebrew.detail, description: 'Reconciled.' },
    operationId: 'off-list-edit',
  });
  expect(await identityRows(existing.scope, homebrew.ruleIdentity)).toEqual(
    written,
  );
});

// Convex's limits on one function, as convex-test enforces them
// (convex-test dist/transactionMetrics.js, DEFAULT_TRANSACTION_LIMITS).
const limits = {
  databaseQueries: 4096,
  documentsRead: 32_000,
  bytesRead: 16 * 2 ** 20,
  documentsWritten: 16_000,
  bytesWritten: 16 * 2 ** 20,
};
type Metric = keyof typeof limits;
/** The writes below keep this share of each limit free. */
const margin = 0.25;

/** What the heaviest transaction `run` starts uses of each limit. */
async function heaviest(run: () => Promise<unknown>) {
  const tracker = TransactionMetricsTracker.prototype;
  const spies = [
    vi.spyOn(tracker, 'trackIndexRange'),
    vi.spyOn(tracker, 'trackRead'),
    vi.spyOn(tracker, 'trackWrite'),
  ];
  try {
    await run();
    const trackers = new Set(
      spies
        .flatMap((spy) => spy.mock.contexts)
        .filter((context) => context instanceof TransactionMetricsTracker),
    );
    const used = [...trackers].map((context) =>
      context.getTransactionMetrics(),
    );
    return Object.fromEntries(
      Object.keys(limits).map((metric) => [
        metric,
        Math.max(0, ...used.map((one) => one[metric as Metric].used)),
      ]),
    ) as Record<Metric, number>;
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
}

/** Each of `used` within the margin of its limit. */
function expectWithinMargin(used: Record<Metric, number>) {
  for (const metric of Object.keys(limits) as Metric[])
    expect(used[metric], metric).toBeLessThanOrEqual(
      (1 - margin) * limits[metric],
    );
}

/** Inserts `count` catalog definitions made by `make` (a write). */
async function fill(
  count: number,
  make: (index: number) => WithoutSystemFields<Doc<'catalogEntry'>>,
) {
  let batch = 512;
  for (let offset = 0; offset < count; offset += batch) {
    // Each batch writes well under the 16 MiB a transaction may write.
    const size = JSON.stringify(make(offset)).length;
    batch = Math.max(1, Math.min(512, Math.floor(8_000_000 / size)));
    const end = Math.min(count, offset + batch);
    await fixture.t.run(async (ctx) => {
      for (let index = offset; index < end; index++)
        await ctx.db.insert('catalogEntry', make(index));
    });
  }
}

/** A campaign Spell of this name, `description` long, on the Bard list at 1. */
function campaignSpell(
  campaignId: Id<'campaign'>,
  name: string,
  description = '',
): WithoutSystemFields<Doc<'catalogEntry'>> {
  return {
    scope: 'campaign',
    campaignId,
    name,
    ruleIdentity: name.toLowerCase().replaceAll(' ', '-'),
    sources: [],
    modifiers: [],
    stacksWithItself: false,
    detail: {
      kind: 'spell',
      levels: { bard: 1 },
      school: 'evo',
      ...(description ? { description } : {}),
    },
  };
}

/** A preferred copy, of Grease's original, standing for a Spell of its own. */
function preferredCopy(
  copiedFrom: Id<'catalogEntry'>,
  spell: WithoutSystemFields<Doc<'catalogEntry'>>,
): WithoutSystemFields<Doc<'catalogEntry'>> {
  return { ...spell, copiedFrom, campaignPreference: true };
}

/** A Character's rows for one casting class (a read). */
async function classRows(scope: Scope, castingClassId: Id<'catalogEntry'>) {
  return await fixture.t.run((ctx) =>
    ctx.db
      .query('spellCatalogIndex')
      .withIndex('by_characterId_and_castingClassId_and_name', (q) =>
        q
          .eq('characterId', scope.characterId)
          .eq('castingClassId', castingClassId),
      )
      .collect(),
  );
}

/** Gives a Bard 1 a second class level, without a class yet. */
async function addLevel(caster: Caster, operationId: string) {
  await fixture.owner.mutation(api.characterSheet.addClassLevel, {
    ...caster.scope,
    operationId,
  });
}

// A description that makes a campaign Spell about 2,000 bytes stored, so the
// row bound's Spells come to just under the byte bound.
const boundDescription = 'd'.repeat(1_650);

/** The bytes one read of a campaign part reads: its copies or its homebrew definitions (a read). */
async function partBytes(
  campaignId: Id<'campaign'>,
  part: 'copies' | 'homebrew',
) {
  return await fixture.t.run(async (ctx) => {
    const before = (await ctx.meta.getTransactionMetrics()).bytesRead.used;
    const index =
      'by_campaignId_and_scope_and_copiedFrom_and_campaignPreference' as const;
    if (part === 'copies')
      await ctx.db
        .query('catalogEntry')
        .withIndex(index, (q) =>
          q
            .eq('campaignId', campaignId)
            .eq('scope', 'campaign')
            .gt('copiedFrom', undefined),
        )
        .collect();
    else
      await ctx.db
        .query('catalogEntry')
        .withIndex(index, (q) =>
          q
            .eq('campaignId', campaignId)
            .eq('scope', 'campaign')
            .eq('copiedFrom', undefined),
        )
        .collect();
    return (await ctx.meta.getTransactionMetrics()).bytesRead.used - before;
  });
}

test('a Wizard level added to a Bard in a campaign at both bounds of both parts reads each casting class once, gets every Spell, and keeps a quarter of each limit free', async () => {
  const greaseId = await globalId(grease);
  const indexWizard = async (name: string, isFilled: boolean) => {
    const campaignId = await ordinaryCampaign(`${name} campaign`);
    if (isFilled) {
      await fill(maxCampaignCopiesIndexed, (index) =>
        preferredCopy(
          greaseId,
          campaignSpell(campaignId, `${name} Copy ${index}`, boundDescription),
        ),
      );
      await fill(maxCampaignHomebrewIndexed, (index) =>
        campaignSpell(
          campaignId,
          `${name} Homebrew ${index}`,
          boundDescription,
        ),
      );
    }
    const caster = await newCaster(campaignId, `${name} bard`, bard);
    await addLevel(caster, `${name}-level`);
    let wizardClass: Id<'catalogEntry'> | null = null;
    const used = await heaviest(async () => {
      wizardClass = await setClass(caster.scope, wizard, {
        operationId: `${name}-wizard`,
        index: 1,
      });
    });
    if (!wizardClass) throw new Error('No Wizard');
    return { campaignId, caster, wizardClass, used };
  };
  const plain = await indexWizard('Unfilled', false);
  const bounded = await indexWizard('Bounded', true);
  // Both parts at their row bound, each just under its byte bound.
  const copyBytes = await partBytes(bounded.campaignId, 'copies');
  expect(copyBytes).toBeLessThanOrEqual(maxCampaignCopyBytesIndexed);
  expect(copyBytes).toBeGreaterThan(0.95 * maxCampaignCopyBytesIndexed);
  const homebrewBytes = await partBytes(bounded.campaignId, 'homebrew');
  expect(homebrewBytes).toBeLessThanOrEqual(maxCampaignHomebrewBytesIndexed);
  expect(homebrewBytes).toBeGreaterThan(0.95 * maxCampaignHomebrewBytesIndexed);
  const filled = (rows: readonly Doc<'spellCatalogIndex'>[]) =>
    rows.filter((row) => row.name.startsWith('Bounded ')).length;
  const all = maxCampaignCopiesIndexed + maxCampaignHomebrewIndexed;
  expect(
    filled(
      await classRows(bounded.caster.scope, bounded.caster.castingClassId),
    ),
  ).toBe(all);
  expect(
    filled(await classRows(bounded.caster.scope, bounded.wizardClass)),
  ).toBe(all);
  // Each class's rows and each campaign part are one range, as without
  // Spells: only the summary groups the new rows join and the release
  // boundary add a handful, where a range per Spell would add 4,096.
  expect(
    bounded.used.databaseQueries - plain.used.databaseQueries,
  ).toBeLessThanOrEqual(8);
  expectWithinMargin(bounded.used);
});

test('a Bard joining a campaign with one more Catalog Copy than the bound gets none of its Spell copies, and its homebrew Spells', async () => {
  const { campaignId, first, original, copyId } = await customizingCampaign(
    'Copied-out campaign',
  );
  const homebrew = await saveHomebrew(
    first.scope,
    oneOffSpell,
    'copied-out-homebrew',
  );
  const feat = await fixture.t.run((ctx) =>
    ctx.db
      .query('catalogEntry')
      .withIndex('by_scope_and_detail_kind', (q) =>
        q.eq('scope', 'global').eq('detail.kind', 'feat'),
      )
      .first(),
  );
  if (!feat) throw new Error('No feat');
  const { _id, _creationTime, ...body } = feat;
  // With Grease's copy, one more than the bound.
  await fill(maxCampaignCopiesIndexed, () => ({
    ...body,
    scope: 'campaign',
    campaignId,
    copiedFrom: _id,
  }));
  const joiner = await newCaster(campaignId, 'copied-out bard', bard);
  // As before this slice: the original gives way to the campaign's copy,
  // which the Bard can record by id but does not see listed.
  expect(await shown(joiner, grease, { includeOtherLists: true })).toEqual([]);
  expect(await identityRows(joiner.scope, grease)).toEqual([]);
  expect(await browseAll(joiner)).toHaveLength(32);
  await record(joiner, copyId, 'copied-out-record');
  expect(await identityRows(joiner.scope, grease)).toMatchObject([
    { catalogEntryId: copyId, recorded: true },
  ]);
  expect(original).not.toBe(copyId);
  expect(await shown(joiner, homebrew.ruleIdentity, { spellLevel: 2 })).toEqual(
    [{ id: homebrew._id, level: 2, onList: true, recorded: false }],
  );
});

test('a Bard joining a campaign with one more homebrew definition than the bound gets none of its homebrew Spells, and its Spell copies', async () => {
  const { campaignId, copyId } = await customizingCampaign(
    'Spelled-out campaign',
  );
  await fill(maxCampaignHomebrewIndexed + 1, (index) =>
    campaignSpell(campaignId, `Filler ${index}`),
  );
  const joiner = await newCaster(campaignId, 'spelled-out bard', bard);
  expect(await shown(joiner, grease, { spellLevel: 1 })).toEqual([
    { id: copyId, level: 1, onList: true, recorded: false },
  ]);
  expect(await shown(joiner, 'filler-0', { includeOtherLists: true })).toEqual(
    [],
  );
  expect(await browseAll(joiner)).toHaveLength(32);
});

test.each([
  { spells: 1000, description: 17_000 },
  { spells: maxCampaignHomebrewIndexed + 1, description: 9_000 },
])(
  'a Bard joining a campaign with $spells homebrew Spells of $description-character descriptions, past the byte bound, gets none of them, and its Spell copies',
  async ({ spells, description }) => {
    const name = `Heavy homebrew ${spells}`;
    const { campaignId, copyId } = await customizingCampaign(name);
    await fill(spells, (index) =>
      campaignSpell(campaignId, `${name} ${index}`, 'h'.repeat(description)),
    );
    expect(spells * description).toBeGreaterThan(
      maxCampaignHomebrewBytesIndexed,
    );
    const joiner = await newCaster(campaignId, `${name} bard`, bard);
    expect(await shown(joiner, grease, { spellLevel: 1 })).toEqual([
      { id: copyId, level: 1, onList: true, recorded: false },
    ]);
    expect(
      (await classRows(joiner.scope, joiner.castingClassId)).filter((row) =>
        row.name.startsWith(name),
      ),
    ).toEqual([]);
  },
);

test.each([
  { copies: 1000, description: 17_000 },
  { copies: maxCampaignCopiesIndexed + 1, description: 9_000 },
])(
  'a Bard joining a campaign with $copies preferred Spell copies of $description-character descriptions, past the byte bound, gets none of them, and its homebrew Spells',
  async ({ copies, description }) => {
    const name = `Heavy copies ${copies}`;
    const campaignId = await ordinaryCampaign(name);
    const greaseId = await globalId(grease);
    const first = await newCaster(campaignId, `${name} first`, bard);
    const homebrew = await saveHomebrew(
      first.scope,
      oneOffSpell,
      `${name}-homebrew`,
    );
    await fill(copies, (index) =>
      preferredCopy(
        greaseId,
        campaignSpell(campaignId, `${name} ${index}`, 'c'.repeat(description)),
      ),
    );
    expect(copies * description).toBeGreaterThan(maxCampaignCopyBytesIndexed);
    const joiner = await newCaster(campaignId, `${name} bard`, bard);
    expect(
      await shown(joiner, homebrew.ruleIdentity, { spellLevel: 2 }),
    ).toEqual([{ id: homebrew._id, level: 2, onList: true, recorded: false }]);
    expect(
      (await classRows(joiner.scope, joiner.castingClassId)).filter((row) =>
        row.name.startsWith(name),
      ),
    ).toEqual([]);
  },
);

/**
 * Gives a Bard 1 / Wizard 1's campaign `count` more Characters with the same
 * two casting classes, copied from it without index rows (a write).
 */
async function twoClassSheets(caster: Caster, count: number) {
  const levels = await classLevels(caster.scope);
  return await fixture.t.run(async (ctx) => {
    const source = await ctx.db.get('character', caster.scope.characterId);
    if (!source) throw new Error('No Character');
    const { _id, _creationTime, ...character } = source;
    const entries = await ctx.db
      .query('characterSheetEntry')
      .withIndex('by_characterId', (q) => q.eq('characterId', source._id))
      .collect();
    const base = entries.find((row) => row.kind === 'base');
    if (!base) throw new Error('No base entry');
    const baseDefinition = await ctx.db.get(
      'catalogEntry',
      base.catalogEntryId,
    );
    if (!baseDefinition) throw new Error('No base definition');
    const characterIds = [];
    for (let index = 0; index < count; index++) {
      const characterId = await ctx.db.insert('character', {
        ...character,
        name: `Crowd ${index}`,
      });
      characterIds.push(characterId);
      const {
        _id: _baseId,
        _creationTime: _baseTime,
        ...definition
      } = baseDefinition;
      const catalogEntryId = await ctx.db.insert('catalogEntry', {
        ...definition,
        characterId,
      });
      const { _id: _entryId, _creationTime: _entryTime, ...baseEntry } = base;
      await ctx.db.insert('characterSheetEntry', {
        ...baseEntry,
        characterId,
        catalogEntryId,
      });
      for (const {
        _id: _levelId,
        _creationTime: _levelTime,
        ...level
      } of levels)
        await ctx.db.insert('characterSheetEntry', { ...level, characterId });
    }
    return characterIds;
  });
}

/** Each Character's index rows of one Spell, by class (a read). */
async function rowsOfSpell(
  characterIds: readonly Id<'character'>[],
  ruleIdentity: string,
) {
  return await fixture.t.run(async (ctx) => {
    const counts = [];
    for (const characterId of characterIds)
      counts.push(
        (
          await ctx.db
            .query('spellCatalogIndex')
            .withIndex('by_characterId_and_ruleIdentity', (q) =>
              q.eq('characterId', characterId).eq('ruleIdentity', ruleIdentity),
            )
            .collect()
        ).length,
      );
    return counts;
  });
}

/** The Characters whose turns a save of this definition scheduled (a read). */
async function scheduledTurns(catalogEntryId: Id<'catalogEntry'>) {
  return await fixture.t.run(async (ctx) =>
    (await ctx.db.system.query('_scheduled_functions').collect()).flatMap(
      (job) => {
        const [argument]: unknown[] = job.args;
        return job.name === 'spellCatalogBackfill:indexSavedSpell' &&
          Reflect.get(Object(argument), 'catalogEntryId') === catalogEntryId
          ? [String(Reflect.get(Object(argument), 'characterId'))]
          : [];
      },
    ),
  );
}

/** How many of the Bard's and the Wizard's lists show the Spell to each Character. */
async function listsShowing(
  {
    characterIds,
    campaignId,
    classes,
  }: {
    characterIds: readonly Id<'character'>[];
    campaignId: Id<'campaign'>;
    classes: readonly Id<'catalogEntry'>[];
  },
  ruleIdentity: string,
) {
  const counts = [];
  for (const characterId of characterIds) {
    let count = 0;
    for (const castingClassId of classes)
      if (
        (
          await shown(
            {
              scope: { organizationId: 'org', campaignId, characterId },
              castingClassId,
            },
            ruleIdentity,
            { search: 'chime', includeOtherLists: true },
          )
        ).length
      )
        count += 1;
    counts.push(count);
  }
  return counts;
}

/** A Bard 1 / Wizard 1 saving a one-off Spell, and `others` more sheets like it. */
async function savingCampaign(name: string, others: number) {
  const { caster, wizardClass } = await bardWizard(name);
  if (!('campaignId' in caster.scope)) throw new Error('No campaign');
  const { campaignId } = caster.scope;
  const crowd = await twoClassSheets(caster, others);
  const oneOff = await createOneOffSpell(caster.scope, `${name}-one-off`);
  return {
    caster,
    campaignId,
    classes: [caster.castingClassId, wizardClass],
    crowd,
    oneOff,
  };
}

/** Saves the one-off Spell, leaving the turns the save scheduled unrun; what the save used. */
async function saveLeavingTurns(
  { caster, oneOff }: Awaited<ReturnType<typeof savingCampaign>>,
  operationId: string,
) {
  vi.useFakeTimers();
  return await heaviest(() =>
    fixture.owner.mutation(api.catalogCopies.saveToCatalog, {
      ...caster.scope,
      catalogEntryId: oneOff._id,
      operationId,
    }),
  );
}

/** Runs the turns left unrun, to the last. */
async function runTurns() {
  try {
    await fixture.t.finishAllScheduledFunctions(vi.runAllTimers);
  } finally {
    holdTimers();
  }
}

/** What one turn for this Character uses, run on its own. */
async function turn(
  characterId: Id<'character'>,
  catalogEntryId: Id<'catalogEntry'>,
) {
  return await heaviest(() =>
    fixture.t.mutation(internal.spellCatalogBackfill.indexSavedSpell, {
      characterId,
      catalogEntryId,
    }),
  );
}

test("saving a homebrew Spell lists it at once on both lists of the saver, and on both lists of another sheet once that sheet's turn has run, a turn reading 255 index ranges; a turn run again writes nothing", async () => {
  const saving = await savingCampaign('one turn', 1);
  const { caster, campaignId, classes, crowd, oneOff } = saving;
  const [other] = crowd;
  if (!other) throw new Error('No other sheet');
  const sheets = [caster.scope.characterId, other];
  await saveLeavingTurns(saving, 'one-turn-save');
  try {
    expect(
      await listsShowing(
        { characterIds: sheets, campaignId, classes },
        oneOff.ruleIdentity,
      ),
    ).toEqual([2, 0]);
    // The save schedules the page that schedules the turns.
    expect(await scheduledTurns(oneOff._id)).toEqual([]);
  } finally {
    const turnUsed = await heaviest(runTurns);
    expect(turnUsed.databaseQueries).toBe(255);
  }
  expect(await scheduledTurns(oneOff._id)).toEqual([other]);
  expect(
    await listsShowing(
      { characterIds: sheets, campaignId, classes },
      oneOff.ruleIdentity,
    ),
  ).toEqual([2, 2]);
  const again = await turn(other, oneOff._id);
  expect({
    documentsWritten: again.documentsWritten,
    bytesWritten: again.bytesWritten,
  }).toEqual({ documentsWritten: 0, bytesWritten: 0 });
});

/** Gives each of `characterIds` a description of `length` characters (a write). */
async function giveDescriptions(
  characterIds: readonly Id<'character'>[],
  length: number,
) {
  for (let offset = 0; offset < characterIds.length; offset += 8)
    await fixture.t.run(async (ctx) => {
      for (const id of characterIds.slice(offset, offset + 8))
        await ctx.db.patch('character', id, {
          description: 'd'.repeat(length),
        });
    });
}

test(
  'saving a homebrew Spell reads and writes the same at 2, 14 and 33 Bard 1 / Wizard 1 sheets, the other 32 with 550,000-character descriptions; across the pages each sheet Character but the saver gets one turn, and every sheet has its row on both lists',
  async () => {
    // Names of one length, so each saver's documents are the same size.
    const used = [];
    for (const [name, others] of [
      ['saving at 02', 1],
      ['saving at 14', 13],
      ['saving at 33', 32],
    ] as const) {
      const saving = await savingCampaign(name, others);
      if (others === 32) await giveDescriptions(saving.crowd, 550_000);
      used.push(await saveLeavingTurns(saving, `${name}-save`));
      await runTurns();
      expect((await scheduledTurns(saving.oneOff._id)).sort()).toEqual(
        [...saving.crowd].sort(),
      );
      // The browser lists a sheet's rows (the case of one other sheet above).
      const sheets = [saving.caster.scope.characterId, ...saving.crowd];
      expect(await rowsOfSpell(sheets, saving.oneOff.ruleIdentity)).toEqual(
        sheets.map(() => 2),
      );
    }
    // To find the other sheets the save reads no Character document.
    const [atTwo, ...larger] = used;
    if (!atTwo) throw new Error('No save');
    for (const at of larger) expectUse(at, atTwo);
    expect(atTwo.databaseQueries).toBe(272);
    expect(savedSpellTurnPage).toBe(7);
  },
  slow,
);

/** The other campaign a Character or a definition is moved to below. */
async function elsewhere() {
  return await ordinaryCampaign('Turn elsewhere campaign');
}

test.each([
  {
    branch: 'the Character is gone',
    change: async (target: Id<'character'>) => {
      await fixture.t.run((ctx) => ctx.db.delete('character', target));
    },
    isOtherIndexed: true,
  },
  {
    branch: 'the Character is not a sheet Character',
    change: async (target: Id<'character'>) => {
      await fixture.t.run((ctx) =>
        ctx.db.patch('character', target, { sheetMode: undefined }),
      );
    },
    isOtherIndexed: true,
  },
  {
    branch: "the Character has left the definition's campaign",
    change: async (target: Id<'character'>) => {
      const campaignId = await elsewhere();
      await fixture.t.run((ctx) =>
        ctx.db.patch('character', target, { campaignId }),
      );
    },
    isOtherIndexed: true,
  },
  {
    branch: 'the Character has no casting class',
    change: async (target: Id<'character'>) => {
      await fixture.t.run(async (ctx) => {
        for (const row of await ctx.db
          .query('characterSheetEntry')
          .withIndex('by_characterId', (q) => q.eq('characterId', target))
          .collect())
          if (row.kind === 'classLevel')
            await ctx.db.patch('characterSheetEntry', row._id, {
              state: { ...row.state, classEntryId: null },
            });
      });
    },
    isOtherIndexed: true,
  },
  {
    branch: 'the definition is gone',
    change: async (_: Id<'character'>, definition: Id<'catalogEntry'>) => {
      await fixture.t.run((ctx) => ctx.db.delete('catalogEntry', definition));
    },
    isOtherIndexed: false,
  },
  {
    branch: "the definition is not the campaign's",
    change: async (_: Id<'character'>, definition: Id<'catalogEntry'>) => {
      const campaignId = await elsewhere();
      await fixture.t.run((ctx) =>
        ctx.db.patch('catalogEntry', definition, { campaignId }),
      );
    },
    isOtherIndexed: false,
  },
  {
    branch: 'the definition is not a Spell',
    change: async (_: Id<'character'>, definition: Id<'catalogEntry'>) => {
      await fixture.t.run((ctx) =>
        ctx.db.patch('catalogEntry', definition, { detail: { kind: 'feat' } }),
      );
    },
    isOtherIndexed: false,
  },
  {
    branch: 'the definition is a copy',
    change: async (_: Id<'character'>, definition: Id<'catalogEntry'>) => {
      const original = await globalId(grease);
      await fixture.t.run((ctx) =>
        ctx.db.patch('catalogEntry', definition, { copiedFrom: original }),
      );
    },
    isOtherIndexed: false,
  },
])(
  'a turn writes nothing when $branch before it runs, and a turn that still applies indexes its sheet',
  async ({ branch, change, isOtherIndexed }) => {
    const saving = await savingCampaign(`turn branch ${branch}`, 2);
    const { campaignId, classes, crowd, oneOff } = saving;
    const [target, other] = crowd;
    if (!target || !other) throw new Error('No other sheets');
    await saveLeavingTurns(saving, `turn-branch-save-${branch}`);
    try {
      await change(target, oneOff._id);
    } finally {
      await runTurns();
    }
    expect(await rowsOfSpell([target], oneOff.ruleIdentity)).toEqual([0]);
    expect(await rowsOfSpell([other], oneOff.ruleIdentity)).toEqual([
      isOtherIndexed ? 2 : 0,
    ]);
    if (isOtherIndexed)
      expect(
        await listsShowing(
          { characterIds: [other], campaignId, classes },
          oneOff.ruleIdentity,
        ),
      ).toEqual([2]);
    expect(await turn(target, oneOff._id)).toMatchObject({
      documentsWritten: 0,
      bytesWritten: 0,
    });
  },
);

/**
 * Gives a Character a casting class of its own, of `classTag`, at a new class
 * level (a write, then a public edit).
 */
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

/** Copies the first `count` of one Character's rows of a Spell, by class, to another (a write). */
async function copyRows({
  from,
  to,
  ruleIdentity,
  count,
}: {
  from: Id<'character'>;
  to: Id<'character'>;
  ruleIdentity: string;
  count: number;
}) {
  await fixture.t.run(async (ctx) => {
    const rows = (
      await ctx.db
        .query('spellCatalogIndex')
        .withIndex('by_characterId_and_ruleIdentity', (q) =>
          q.eq('characterId', from).eq('ruleIdentity', ruleIdentity),
        )
        .collect()
    )
      .sort((left, right) =>
        left.castingClassId.localeCompare(right.castingClassId),
      )
      .slice(0, count)
      .map(({ _id, _creationTime, ...row }) => ({ ...row, characterId: to }));
    for (const row of rows) await ctx.db.insert('spellCatalogIndex', row);
    await addSpellCatalogSummaryRows({ ctx, rows });
  });
}

/** What `reconcileSpellDefinition` for a definition writes on a sheet, run now. */
async function reconcileWrites(
  characterId: Id<'character'>,
  catalogEntryId: Id<'catalogEntry'>,
) {
  const used = await heaviest(() =>
    fixture.t.run(async (ctx) => {
      const character = await ctx.db.get('character', characterId);
      if (!character) throw new Error('No Character');
      const sheet = await readCharacterSheetData(ctx, character);
      await reconcileSpellDefinition({ ctx, sheet, catalogEntryId });
    }),
  );
  return used.documentsWritten;
}

test.each([
  { held: 'no row', classes: 2, rows: 0 },
  { held: 'the Bard row', classes: 2, rows: 1 },
  { held: 'one row', classes: 3, rows: 1 },
  { held: 'two rows', classes: 3, rows: 2 },
])(
  'a turn gives a sheet of $classes casting classes holding $held of a saved Spell a row on each list, and a second turn writes nothing',
  async ({ classes, rows }) => {
    const name = `partial ${classes} ${rows}`;
    const saving = await savingCampaign(name, 1);
    const { caster, campaignId, crowd, oneOff } = saving;
    const [other] = crowd;
    if (!other) throw new Error('No other sheet');
    if (classes === 3)
      await addOwnCastingClass(
        { organizationId: 'org', campaignId, characterId: other },
        `third-${rows}`,
      );
    await saveLeavingTurns(saving, `${name}-save`);
    try {
      await copyRows({
        from: caster.scope.characterId,
        to: other,
        ruleIdentity: oneOff.ruleIdentity,
        count: rows,
      });
      expect(await rowsOfSpell([other], oneOff.ruleIdentity)).toEqual([rows]);
    } finally {
      await runTurns();
    }
    expect(await rowsOfSpell([other], oneOff.ruleIdentity)).toEqual([classes]);
    expect((await turn(other, oneOff._id)).documentsWritten).toBe(0);
  },
);

test("a Bard 1 / Wizard 1 moved out and back before its turn holds its own copy of the saved Spell on both lists, the Wizard's off its list, as reconcileSpellDefinition writes them, and its turn leaves them", async () => {
  const saving = await savingCampaign('moved back', 1);
  const { campaignId, classes, crowd, oneOff } = saving;
  const [other] = crowd;
  if (!other) throw new Error('No other sheet');
  const scope = { organizationId: 'org', campaignId, characterId: other };
  const away = await ordinaryCampaign('moved back elsewhere');
  await saveLeavingTurns(saving, 'moved-back-save');
  let moved: readonly unknown[] = [];
  try {
    const departed = await move(scope, away, 'moved-back-away');
    await move(departed, campaignId, 'moved-back-return');
    // The move away left the Character a copy of its own of the Spell.
    const own = await fixture.t.run(async (ctx) =>
      ctx.db
        .query('catalogEntry')
        .withIndex('by_characterId_and_ruleIdentity', (q) =>
          q.eq('characterId', other).eq('ruleIdentity', oneOff.ruleIdentity),
        )
        .unique(),
    );
    expect(own).toMatchObject({ scope: 'character', copiedFrom: oneOff._id });
    if (!own) throw new Error('No own copy');
    moved = await identityRows(scope, oneOff.ruleIdentity);
    expect(moved).toMatchObject(
      [...classes]
        .sort((left, right) => left.localeCompare(right))
        .map((castingClassId) => ({
          castingClassId,
          catalogEntryId: own._id,
          available: castingClassId === classes[0],
          level: 2,
        })),
    );
    expect(await reconcileWrites(other, own._id)).toBe(0);
  } finally {
    await runTurns();
  }
  expect(await identityRows(scope, oneOff.ruleIdentity)).toEqual(moved);
});

test.each<{ list: string; levels: Record<string, number>; isOnList: boolean }>([
  { list: 'off the Wizard list', levels: { bard: 2 }, isOnList: false },
  {
    list: 'on the Wizard list',
    levels: { bard: 2, wizard: 2 },
    isOnList: true,
  },
])(
  'a Wizard level added to a Bard holding a saved Spell $list gets the row reconcileSpellDefinition writes',
  async ({ levels, isOnList }) => {
    const name = `Wizard after save ${isOnList ? 'on' : 'off'}`;
    const campaignId = await ordinaryCampaign(name);
    const saver = await newCaster(campaignId, `${name} saver`, bard);
    const other = await newCaster(campaignId, `${name} bard`, bard);
    const homebrew = await saveHomebrew(
      saver.scope,
      {
        ...oneOffSpell,
        name: `${name} Spell`,
        detail: { ...oneOffSpell.detail, levels },
      },
      `${name}-homebrew`,
    );
    await addLevel(other, `${name}-level`);
    const wizardClass = await setClass(other.scope, wizard, {
      operationId: `${name}-wizard`,
      index: 1,
    });
    const rows = await identityRows(other.scope, homebrew.ruleIdentity);
    expect(
      rows.find((row) => row.castingClassId === wizardClass),
    ).toMatchObject({ available: isOnList, level: 2 });
    expect(rows).toHaveLength(2);
    expect(await reconcileWrites(other.scope.characterId, homebrew._id)).toBe(
      0,
    );
  },
);

/**
 * What a write used, as measured: ranges and documents exactly, and the bytes
 * read to within 5 bytes a document, as a document's creation time is
 * stored in 13 to 18 characters.
 */
function expectUse(
  used: Record<Metric, number>,
  measured: Pick<
    Record<Metric, number>,
    'databaseQueries' | 'documentsRead' | 'bytesRead' | 'documentsWritten'
  >,
) {
  expect({
    databaseQueries: used.databaseQueries,
    documentsRead: used.documentsRead,
    documentsWritten: used.documentsWritten,
  }).toEqual({
    databaseQueries: measured.databaseQueries,
    documentsRead: measured.documentsRead,
    documentsWritten: measured.documentsWritten,
  });
  expect(Math.abs(used.bytesRead - measured.bytesRead)).toBeLessThanOrEqual(
    5 * measured.documentsRead,
  );
}

test.each([
  {
    past: 'neither part',
    copies: 0,
    homebrew: 0,
    used: {
      databaseQueries: 294,
      documentsRead: 8377,
      bytesRead: 2_933_448,
      documentsWritten: 4100,
    },
  },
  {
    past: 'the copies',
    copies: 1,
    homebrew: 0,
    used: {
      databaseQueries: 294,
      documentsRead: 8378,
      bytesRead: 2_933_791,
      documentsWritten: 2052,
    },
  },
  {
    past: 'the homebrew definitions',
    copies: 0,
    homebrew: 1,
    used: {
      databaseQueries: 294,
      documentsRead: 8378,
      bytesRead: 2_933_734,
      documentsWritten: 2052,
    },
  },
  {
    past: 'both parts',
    copies: 1,
    homebrew: 1,
    used: {
      databaseQueries: 287,
      documentsRead: 8376,
      bytesRead: 2_914_246,
      documentsWritten: 2,
    },
  },
])(
  'a Wizard level added to a Bard holding every Spell of both parts, with $past one row past the bound, gets each part within its bound and none of a part past it, reading no definition of a skipped part',
  async ({ copies, homebrew, used: expected }) => {
    const name = `Grown ${copies}${homebrew}`;
    const campaignId = await ordinaryCampaign(name);
    const greaseId = await globalId(grease);
    const copy = (index: number) =>
      preferredCopy(
        greaseId,
        campaignSpell(campaignId, `${name} Copy ${index}`),
      );
    const brew = (index: number) =>
      campaignSpell(campaignId, `${name} Homebrew ${index}`);
    await fill(maxCampaignCopiesIndexed, copy);
    await fill(maxCampaignHomebrewIndexed, brew);
    const caster = await newCaster(campaignId, `${name} bard`, bard);
    const bardRows = await classRows(caster.scope, caster.castingClassId);
    expect(bardRows).toHaveLength(
      maxCampaignCopiesIndexed + maxCampaignHomebrewIndexed,
    );
    await fill(copies, (index) => copy(maxCampaignCopiesIndexed + index));
    await fill(homebrew, (index) => brew(maxCampaignHomebrewIndexed + index));
    await addLevel(caster, `${name}-level`);
    let wizardClass: Id<'catalogEntry'> | null = null;
    const used = await heaviest(async () => {
      wizardClass = await setClass(caster.scope, wizard, {
        operationId: `${name}-wizard`,
        index: 1,
      });
    });
    if (!wizardClass) throw new Error('No Wizard');
    const wizardRows = await classRows(caster.scope, wizardClass);
    const named = (prefix: string) =>
      wizardRows.filter((row) => row.name.startsWith(prefix)).length;
    expect({
      copies: named(`${name} Copy`),
      homebrew: named(`${name} Homebrew`),
    }).toEqual({
      copies: copies ? 0 : maxCampaignCopiesIndexed,
      homebrew: homebrew ? 0 : maxCampaignHomebrewIndexed,
    });
    expect(await classRows(caster.scope, caster.castingClassId)).toEqual(
      bardRows,
    );
    expectUse(used, expected);
    expectWithinMargin(used);
  },
);

test('a Wizard level added to a Bard holding rows of 780 homebrew Spells of 17,000-character descriptions, past the byte bound, gets none of them, reading no definition of the part', async () => {
  const campaignId = await ordinaryCampaign('Heavy held homebrew');
  const caster = await newCaster(campaignId, 'heavy held bard', bard);
  for (let offset = 0; offset < 780; offset += 200)
    await fixture.t.run(async (ctx) => {
      for (let index = offset; index < Math.min(offset + 200, 780); index++) {
        const definition = campaignSpell(
          campaignId,
          `Heavy held ${index}`,
          'd'.repeat(17_000),
        );
        const catalogEntryId = await ctx.db.insert('catalogEntry', definition);
        await ctx.db.insert('spellCatalogIndex', {
          characterId: caster.scope.characterId,
          castingClassId: caster.castingClassId,
          catalogEntryId,
          name: definition.name,
          ruleIdentity: definition.ruleIdentity,
          levels: { bard: 1 },
          school: 'evo',
          level: 1,
          available: true,
          recorded: false,
        });
      }
    });
  expect(await partBytes(campaignId, 'homebrew')).toBeGreaterThan(
    maxCampaignHomebrewBytesIndexed,
  );
  const bardRows = await classRows(caster.scope, caster.castingClassId);
  await addLevel(caster, 'heavy-held-level');
  let wizardClass: Id<'catalogEntry'> | null = null;
  const used = await heaviest(async () => {
    wizardClass = await setClass(caster.scope, wizard, {
      operationId: 'heavy-held-wizard',
      index: 1,
    });
  });
  if (!wizardClass) throw new Error('No Wizard');
  expect(
    (await classRows(caster.scope, wizardClass)).filter((row) =>
      row.name.startsWith('Heavy held'),
    ),
  ).toEqual([]);
  expect(await classRows(caster.scope, caster.castingClassId)).toEqual(
    bardRows,
  );
  expectUse(used, {
    databaseQueries: 287,
    documentsRead: 1205,
    bytesRead: 4_697_111,
    documentsWritten: 2,
  });
  expectWithinMargin(used);
});

/**
 * The recorded Spell's write reads 5 more ranges and 2 more documents and
 * writes 3 more: the sheet's entry for it and its definition (one `db.get`),
 * read with the sheet, and its row with its level and school groups (two
 * lookups each); none for a row of the part.
 */
test.each([
  {
    held: 'no recorded Spell',
    isRecorded: false,
    used: {
      databaseQueries: 287,
      documentsRead: 4279,
      bytesRead: 1_905_810,
      documentsWritten: 2,
    },
  },
  {
    held: 'a recorded Spell',
    isRecorded: true,
    used: {
      databaseQueries: 292,
      documentsRead: 4281,
      bytesRead: 1_906_361,
      documentsWritten: 5,
    },
  },
])(
  'a Wizard level added to a Bard holding $held of a homebrew part one row past its bound gets a row only for a Spell whose definition the sheet holds, as reconcileSpellDefinition writes it, with no read per row',
  async ({ isRecorded, used: expected }) => {
    const name = `Recorded past ${isRecorded ? 'yes' : 'no'}`;
    const campaignId = await ordinaryCampaign(name);
    const heldSpell = campaignSpell(campaignId, `${name} Held`);
    const heldId = await fixture.t.run((ctx) =>
      ctx.db.insert('catalogEntry', heldSpell),
    );
    await fill(maxCampaignHomebrewIndexed - 1, (index) =>
      campaignSpell(campaignId, `${name} Homebrew ${index}`),
    );
    const caster = await newCaster(campaignId, `${name} bard`, bard);
    if (isRecorded) await record(caster, heldId, `${name}-record`);
    await fill(1, () => campaignSpell(campaignId, `${name} Overflow`));
    const bardRows = await classRows(caster.scope, caster.castingClassId);
    await addLevel(caster, `${name}-level`);
    let wizardClass: Id<'catalogEntry'> | null = null;
    const used = await heaviest(async () => {
      wizardClass = await setClass(caster.scope, wizard, {
        operationId: `${name}-wizard`,
        index: 1,
      });
    });
    if (!wizardClass) throw new Error('No Wizard');
    const partRows = (await classRows(caster.scope, wizardClass)).filter(
      (row) => row.name.startsWith(name),
    );
    expect(partRows.map((row) => row.catalogEntryId)).toEqual(
      isRecorded ? [heldId] : [],
    );
    if (isRecorded)
      expect(await reconcileWrites(caster.scope.characterId, heldId)).toBe(0);
    expect(await classRows(caster.scope, caster.castingClassId)).toEqual(
      bardRows,
    );
    expectUse(used, expected);
    expectWithinMargin(used);
  },
  slow,
);

test.each([
  { schools: 128, listed: 128 },
  { schools: 129, listed: 0 },
])(
  'a Bard joining a campaign whose homebrew Spells are in $schools schools gets $listed of them, its write succeeding',
  async ({ schools, listed }) => {
    const campaignId = await ordinaryCampaign(`${schools} schools`);
    await fill(
      schools,
      (index): WithoutSystemFields<Doc<'catalogEntry'>> => ({
        scope: 'campaign',
        campaignId,
        name: `School ${schools} Spell ${index}`,
        ruleIdentity: `school-${schools}-spell-${index}`,
        sources: [],
        modifiers: [],
        stacksWithItself: false,
        detail: {
          kind: 'spell',
          levels: { bard: 1 },
          school: `school-${index}`,
        },
      }),
    );
    const joiner = await newCaster(campaignId, `${schools} schools bard`, bard);
    expect(
      (await classRows(joiner.scope, joiner.castingClassId)).filter((row) =>
        row.name.startsWith(`School ${schools} Spell`),
      ),
    ).toHaveLength(listed);
  },
);
