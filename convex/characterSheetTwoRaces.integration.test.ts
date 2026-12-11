// @vitest-environment edge-runtime
// A one-off race created through `catalogCopies.createOneOff` replaces the
// selected race as the race picker (`characterSheet.selectRace`) does: the
// one-off is the one active race Selection (a stored race row with a Grant
// Key keeps its flag), the earlier race's row is kept inactive, its recorded
// Grants become dormant while their rows are kept, unused statistics copies
// are deleted, and picking the earlier race again restores it. Its change is
// recorded as the race picker records it, against what was calculated before
// the write: a companion relationship whose source it restores records its
// operation, and the Spell browser is refiled when a spell list changes.
// A one-off of any other kind records its change in the same way, as its
// own kind's picker does (one-off-before-state). A sheet saved before
// two-active-races may hold two active races; the read gives each one's
// per-day maximum, so the Race panel shows every one
// (`rule-value-row-coverage.test.tsx`, "with two active races the Race
// panel shows each one’s maximum, …"), and picking a race leaves one.
// Test fixtures only.
import { convexTest } from 'convex-test';
import { expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { readCharacterSheetData } from './lib/characterSheetData';
import { readCompanionSourceStatus } from './lib/companionRelationshipGraph';
import { readCompanionProjectionSupport } from './lib/companionRelationships';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');

const createTest = () => convexTest(schema, modules);
type Owner = ReturnType<ReturnType<typeof createTest>['withIdentity']>;

async function fixture() {
  const t = createTest();
  const campaignId = await t.run(async (ctx) => {
    await ctx.db.insert('user', {
      tokenIdentifier: 'test|owner',
      orgIds: [{ orgId: 'org', role: 'member' }],
      characterSheetDemo: true,
    });
    return ctx.db.insert('campaign', {
      name: 'Two races',
      description: '',
      organizationId: 'org',
      ownerId: 'test|owner',
      e2eFixture: {
        namespace: 'two-races',
        version: 1,
        workerKey: '0',
        caseKey: 'two-races',
        campaignKey: 'two-races',
      },
    });
  });
  const owner = t.withIdentity({ tokenIdentifier: 'test|owner' });
  const scope = await createCharacter(owner, campaignId, 'Two races fixture');
  // Global definitions, so two Characters of one fixture refer to the same
  // ones and their stored rows compare by reference.
  const catalog = await t.run(async (ctx) => {
    const selected = await ctx.db.insert('catalogEntry', {
      ...race('Selected race', 'fixture_selected', 3),
      scope: 'global',
      ruleIdentity: 'fixture-selected-race',
    });
    const ability = await ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Fixture ability',
      ruleIdentity: 'fixture-ability',
      stacksWithItself: false,
      modifiers: [{ target: 'ability.$choice', bonusType: 'racial', value: 2 }],
      sources: [],
      detail: { kind: 'racialTrait', raceEntryIds: [selected], replaces: [] },
    });
    const alternate = await ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Fixture alternate',
      ruleIdentity: 'fixture-alternate',
      stacksWithItself: false,
      modifiers: [],
      sources: [],
      detail: { kind: 'racialTrait', raceEntryIds: [selected], replaces: [] },
    });
    await ctx.db.patch('catalogEntry', selected, {
      detail: { kind: 'race', racialTraits: [ability] },
    });
    const other = await ctx.db.insert('catalogEntry', {
      ...race('Other race', 'fixture_other', 5),
      scope: 'global',
      ruleIdentity: 'fixture-other-race',
    });
    return { selected, ability, alternate, other };
  });
  return { t, owner, scope, catalog };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function createCharacter(
  owner: Owner,
  campaignId: Id<'campaign'>,
  name: string,
) {
  const characterId = await owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name,
    kind: 'pc',
    operationId: `create-${name}`,
  });
  return { organizationId: 'org', campaignId, characterId };
}

/** Another Character in the same campaign, with the same definitions. */
async function addCharacter(sheet: Fixture, name: string): Promise<Fixture> {
  return {
    ...sheet,
    scope: await createCharacter(sheet.owner, sheet.scope.campaignId, name),
  };
}

const race = (name: string, key: string, amount: number) => ({
  name,
  modifiers: [],
  stacksWithItself: false,
  sources: [],
  detail: { kind: 'race' as const, racialTraits: [] },
  ruleValues: [
    { kind: 'dailyMaximum' as const, key, unit: 'uses' as const, amount },
  ],
});

async function selectRace(
  { owner, scope }: Fixture,
  catalogEntryId: Id<'catalogEntry'>,
  operationId: string,
) {
  await owner.mutation(api.characterSheet.selectRace, {
    ...scope,
    catalogEntryId,
    operationId,
  });
}

async function createOneOffRace(
  { owner, scope }: Fixture,
  definition: ReturnType<typeof race>,
) {
  return await owner.mutation(api.catalogCopies.createOneOff, {
    ...scope,
    operationId: `one-off-${definition.name}`,
    definition,
  });
}

/** The Character's stored race rows, by their definition's name. */
async function raceRows({ t, scope }: Fixture) {
  return await t.run(async (ctx) => {
    const entries = await ctx.db
      .query('characterSheetEntry')
      .withIndex('by_characterId', (q) =>
        q.eq('characterId', scope.characterId),
      )
      .collect();
    return await Promise.all(
      entries
        .filter((entry) => entry.kind === 'race')
        .map(async (entry) => ({
          name: (await ctx.db.get('catalogEntry', entry.catalogEntryId))?.name,
          active: entry.active,
          ...(entry.grantKey ? { grantKey: entry.grantKey } : {}),
        })),
    );
  });
}

async function readSheet({ owner, scope }: Fixture) {
  const sheet = await owner.query(api.characterSheet.read, scope);
  if (!sheet) throw new Error('Missing sheet');
  return {
    activeRaces: sheet.entries.filter(
      (entry) => entry.kind === 'race' && entry.active,
    ),
    dailyMaxima: sheet.calculated.dailyMaxima.map(({ key, value }) => ({
      key,
      value,
    })),
    strength: sheet.calculated.abilities.strength.score,
  };
}

/**
 * Every stored sheet row and Character-scoped definition of the Character,
 * as stored. Each list is in the order its query returns (index order, then
 * creation order), which is stable between two reads, so two snapshots of
 * the same rows compare equal.
 */
async function storedRows({ t, scope }: Fixture) {
  return await t.run(async (ctx) => ({
    entries: await ctx.db
      .query('characterSheetEntry')
      .withIndex('by_characterId', (q) =>
        q.eq('characterId', scope.characterId),
      )
      .collect(),
    definitions: (await ctx.db.query('catalogEntry').collect()).filter(
      (row) => row.characterId === scope.characterId,
    ),
  }));
}

type StoredRows = Awaited<ReturnType<typeof storedRows>>;

/**
 * Labels for comparing two Characters' rows: the Character, and each of its
 * own definitions (those `characterSheet.create` seeds, and the statistics
 * copies) by its rule identity, which no two of them share, the Character's
 * id in it labelled too. Global
 * definitions keep their ids, the same for every Character of a fixture.
 */
function labelsOf(characterId: Id<'character'>, rows: StoredRows) {
  const labels = new Map<string, string>([[characterId, 'character']]);
  for (const row of rows.definitions) {
    // The base scores' rule identity names the Character.
    const ruleIdentity = row.ruleIdentity.replace(characterId, 'character');
    if (ruleIdentity !== row.ruleIdentity)
      labels.set(row.ruleIdentity, ruleIdentity);
    const label = `own definition ${ruleIdentity}`;
    if ([...labels.values()].includes(label))
      throw new Error(`Two own definitions share ${ruleIdentity}`);
    labels.set(row._id, label);
  }
  return labels;
}

/**
 * Stored rows of one Character for comparison with another's: row ids and
 * creation times left out, every other id replaced by the label `labels`
 * gives it. An id without a label stays as it is, so a reference that is not
 * the same fixture reference on both Characters compares unequal.
 */
function labelled(rows: StoredRows, labels: ReadonlyMap<string, string>) {
  const label = (value: unknown): unknown =>
    typeof value === 'string'
      ? (labels.get(value) ?? value)
      : Array.isArray(value)
        ? value.map(label)
        : value && typeof value === 'object'
          ? Object.fromEntries(
              Object.entries(value).flatMap(([key, child]) =>
                key === '_id' || key === '_creationTime'
                  ? []
                  : [[key, label(child)]],
              ),
            )
          : value;
  return {
    entries: rows.entries.map(label).sort(byJson),
    definitions: rows.definitions.map(label).sort(byJson),
  };
}

const byJson = (left: unknown, right: unknown) =>
  JSON.stringify(left).localeCompare(JSON.stringify(right));

test('a one-off race created while a race is selected replaces it: the one-off is the one active race and the read gives only its maximum', async () => {
  const sheet = await fixture();
  await selectRace(sheet, sheet.catalog.selected, 'select-race');
  const entryId = await createOneOffRace(
    sheet,
    race('One-off race', 'fixture_one_off', 11),
  );
  expect(await raceRows(sheet)).toEqual([
    { name: 'Selected race', active: false },
    { name: 'One-off race', active: true },
  ]);
  const read = await readSheet(sheet);
  expect(read.activeRaces.map((entry) => entry._id)).toEqual([entryId]);
  expect(read.dailyMaxima).toEqual([{ key: 'fixture_one_off', value: 11 }]);
});

/**
 * Selects the fixture's race, selects its alternate trait, records a choice
 * on its granted trait, customizes its statistics (a statistics copy the race
 * row then uses) and adds a statistics copy nothing uses.
 */
async function prepareSwitch(sheet: Fixture) {
  const { t, owner, scope, catalog } = sheet;
  await selectRace(sheet, catalog.selected, 'select-race');
  await owner.mutation(api.characterSheet.setRacialTraitSelected, {
    ...scope,
    catalogEntryId: catalog.alternate,
    selected: true,
    operationId: 'alternate',
  });
  await owner.mutation(api.characterSheet.chooseRacialAbilityScore, {
    ...scope,
    target: {
      grantKey: { source: 'fixture-selected-race', entry: 'fixture-ability' },
    },
    ability: 'strength',
    operationId: 'ability',
  });
  const raceEntry = (await storedRows(sheet)).entries.find(
    (entry) => entry.kind === 'race',
  );
  if (!raceEntry) throw new Error('Missing race row');
  await owner.mutation(api.characterSheet.editRaceStatistics, {
    ...scope,
    entryId: raceEntry._id,
    racialHitDice: 1,
    racialProgression: {
      creatureType: 'Humanoid',
      hitDie: 8,
      bab: 'threeQuarters',
      saves: { fort: 'good', ref: 'poor', will: 'poor' },
      skillRanksPerHitDie: 2,
      classSkills: [],
    },
    operationId: 'statistics',
  });
  const unusedCopy = await t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      ...race('Unused statistics copy', 'fixture_unused', 1),
      scope: 'character',
      characterId: scope.characterId,
      ruleIdentity: 'fixture-unused-statistics',
      racialStatisticsCopy: true,
    }),
  );
  const rows = await storedRows(sheet);
  const customized = rows.entries.find((entry) => entry._id === raceEntry._id);
  if (
    customized?.kind !== 'race' ||
    customized.catalogEntryId === catalog.selected
  )
    throw new Error('Missing statistics copy');
  const usedCopy = customized.catalogEntryId;
  return {
    raceEntryId: raceEntry._id,
    usedCopy,
    unusedCopy,
    rows,
    labels: labelsOf(scope.characterId, rows),
  };
}

test('creating a one-off race leaves the earlier race, its chosen racial traits, its recorded Grant and its statistics copies as a picker switch away does, and picking the earlier race again restores them', async () => {
  const picked = await fixture();
  const created = await addCharacter(picked, 'One-off fixture');
  const before = {
    picked: await prepareSwitch(picked),
    created: await prepareSwitch(created),
  };
  expect((await readSheet(created)).strength).toBe(12);
  await selectRace(picked, picked.catalog.other, 'other-race');
  const oneOffEntryId = await createOneOffRace(
    created,
    race('One-off race', 'fixture_one_off', 11),
  );
  const after = {
    picked: await storedRows(picked),
    created: await storedRows(created),
  };
  const incoming = {
    picked: after.picked.entries.find(
      (entry) =>
        entry.kind === 'race' && entry.catalogEntryId === picked.catalog.other,
    ),
    created: after.created.entries.find((entry) => entry._id === oneOffEntryId),
  };
  if (incoming.picked?.kind !== 'race' || incoming.created?.kind !== 'race')
    throw new Error('Missing incoming race row');
  const incomingDefinition = incoming.created.catalogEntryId;

  for (const path of ['picked', 'created'] as const) {
    const { raceEntryId, usedCopy, unusedCopy, rows } = before[path];
    // Every earlier row keeps its id and every field; only the earlier race
    // row is now inactive.
    expect(
      after[path].entries.filter((entry) => entry._id !== incoming[path]?._id),
    ).toEqual(
      rows.entries.map((entry) =>
        entry._id === raceEntryId ? { ...entry, active: false } : entry,
      ),
    );
    // The unused statistics copy is deleted, the one the earlier race row
    // uses stays, and the one-off adds only its own definition.
    expect(
      after[path].definitions.filter((row) => row._id !== incomingDefinition),
    ).toEqual(rows.definitions.filter((row) => row._id !== unusedCopy));
    expect(after[path].definitions.map((row) => row._id)).toContain(usedCopy);
    expect(
      await picked.t.run((ctx) => ctx.db.get('catalogEntry', unusedCopy)),
    ).toBeNull();
  }
  expect(
    labelled(
      {
        entries: after.created.entries.filter(
          (entry) => entry._id !== oneOffEntryId,
        ),
        definitions: after.created.definitions.filter(
          (row) => row._id !== incomingDefinition,
        ),
      },
      before.created.labels,
    ),
  ).toEqual(
    labelled(
      {
        entries: after.picked.entries.filter(
          (entry) => entry._id !== incoming.picked?._id,
        ),
        definitions: after.picked.definitions,
      },
      before.picked.labels,
    ),
  );
  expect((await readSheet(created)).strength).toBe(10);

  await selectRace(created, created.catalog.selected, 'selected-again');
  const restored = await storedRows(created);
  expect(
    restored.entries.filter((entry) => entry._id !== oneOffEntryId),
  ).toEqual(before.created.rows.entries);
  expect(restored.entries.find((entry) => entry._id === oneOffEntryId)).toEqual(
    { ...incoming.created, active: false },
  );
  const read = await readSheet(created);
  expect(read.strength).toBe(12);
  expect(read.dailyMaxima).toEqual([{ key: 'fixture_selected', value: 3 }]);
});

test('of two one-off races created in a row, the second is active and the first inactive', async () => {
  const sheet = await fixture();
  await createOneOffRace(sheet, race('First one-off', 'fixture_first', 2));
  await createOneOffRace(sheet, race('Second one-off', 'fixture_second', 4));
  expect(await raceRows(sheet)).toEqual([
    { name: 'First one-off', active: false },
    { name: 'Second one-off', active: true },
  ]);
  expect((await readSheet(sheet)).dailyMaxima).toEqual([
    { key: 'fixture_second', value: 4 },
  ]);
});

test('with no race selected, a one-off race is the one active race and nothing else changes', async () => {
  const sheet = await fixture();
  const before = await storedRows(sheet);
  const entryId = await createOneOffRace(
    sheet,
    race('One-off race', 'fixture_one_off', 11),
  );
  expect(await raceRows(sheet)).toEqual([
    { name: 'One-off race', active: true },
  ]);
  const after = await storedRows(sheet);
  const entry = after.entries.find((row) => row._id === entryId);
  expect(after.entries.filter((row) => row._id !== entryId)).toEqual(
    before.entries,
  );
  expect(
    after.definitions.filter(
      (row) => entry?.kind !== 'race' || row._id !== entry.catalogEntryId,
    ),
  ).toEqual(before.definitions);
});

test('a refused one-off race leaves the selected race active and writes no row', async () => {
  const sheet = await fixture();
  await selectRace(sheet, sheet.catalog.selected, 'select-race');
  const before = await storedRows(sheet);
  await expect(
    sheet.owner.mutation(api.catalogCopies.createOneOff, {
      ...sheet.scope,
      operationId: 'refused',
      definition: {
        ...race('Refused race', 'fixture_refused', 1),
        modifiers: [
          { target: 'ability.$choice', bonusType: 'racial', value: 2 },
        ],
      },
    }),
  ).rejects.toThrow('Ability score choices belong to Racial Traits');
  expect(await raceRows(sheet)).toEqual([
    { name: 'Selected race', active: true },
  ]);
  expect(await storedRows(sheet)).toEqual(before);
  expect(
    await sheet.t.run(async (ctx) =>
      (await ctx.db.query('catalogEntry').collect()).filter(
        (row) => row.name === 'Refused race',
      ),
    ),
  ).toEqual([]);
});

test('a one-off feat leaves the selected race active', async () => {
  const sheet = await fixture();
  await selectRace(sheet, sheet.catalog.selected, 'select-race');
  await sheet.owner.mutation(api.catalogCopies.createOneOff, {
    ...sheet.scope,
    operationId: 'one-off-feat',
    definition: {
      name: 'One-off feat',
      modifiers: [],
      stacksWithItself: false,
      sources: [],
      detail: { kind: 'feat' },
    },
  });
  expect(await raceRows(sheet)).toEqual([
    { name: 'Selected race', active: true },
  ]);
  expect((await readSheet(sheet)).dailyMaxima).toEqual([
    { key: 'fixture_selected', value: 3 },
  ]);
});

test('a race row carrying a Grant Key is left as the picker leaves it', async () => {
  const withGrantKeyRow = async () => {
    const sheet = await fixture();
    await selectRace(sheet, sheet.catalog.selected, 'select-race');
    await sheet.t.run((ctx) =>
      ctx.db.insert('characterSheetEntry', {
        characterId: sheet.scope.characterId,
        catalogEntryId: sheet.catalog.other,
        kind: 'race',
        active: true,
        state: { kind: 'race' },
        grantKey: { source: 'fixture-source', entry: 'fixture-other-race' },
      }),
    );
    return sheet;
  };
  const grantRow = {
    name: 'Other race',
    active: true,
    grantKey: { source: 'fixture-source', entry: 'fixture-other-race' },
  };
  const picked = await withGrantKeyRow();
  const third = await picked.t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      ...race('Picked race', 'fixture_picked', 7),
      scope: 'global',
      ruleIdentity: 'fixture-picked-race',
    }),
  );
  await selectRace(picked, third, 'picked-race');
  expect(await raceRows(picked)).toEqual([
    { name: 'Selected race', active: false },
    grantRow,
    { name: 'Picked race', active: true },
  ]);
  const created = await withGrantKeyRow();
  await createOneOffRace(created, race('One-off race', 'fixture_one_off', 11));
  expect(await raceRows(created)).toEqual([
    { name: 'Selected race', active: false },
    grantRow,
    { name: 'One-off race', active: true },
  ]);
});

test('a sheet saved earlier with two active races reads both races’ maxima, and picking a race leaves one active', async () => {
  const sheet = await fixture();
  await selectRace(sheet, sheet.catalog.selected, 'select-race');
  await sheet.t.run((ctx) =>
    ctx.db.insert('characterSheetEntry', {
      characterId: sheet.scope.characterId,
      catalogEntryId: sheet.catalog.other,
      kind: 'race',
      active: true,
      state: { kind: 'race' },
    }),
  );
  expect((await readSheet(sheet)).dailyMaxima).toEqual([
    { key: 'fixture_selected', value: 3 },
    { key: 'fixture_other', value: 5 },
  ]);
  await selectRace(sheet, sheet.catalog.other, 'other-race');
  expect(await raceRows(sheet)).toEqual([
    { name: 'Selected race', active: false },
    { name: 'Other race', active: true },
  ]);
  expect((await readSheet(sheet)).dailyMaxima).toEqual([
    { key: 'fixture_other', value: 5 },
  ]);
});

/**
 * Links a familiar to the Character, supported by an independent source and
 * by the given sheet row, and returns a reader of the relationship's stored
 * row.
 */
async function linkFamiliar(
  sheet: Fixture,
  sheetEntryId: Id<'characterSheetEntry'>,
) {
  const companionCharacterId = await sheet.owner.mutation(
    api.characterSheet.create,
    {
      organizationId: 'org',
      campaignId: sheet.scope.campaignId,
      name: 'Familiar fixture',
      kind: 'pc',
      operationId: 'create-familiar',
    },
  );
  const relationshipId = await sheet.owner.mutation(
    api.companionRelationships.link,
    {
      associatedCharacterId: sheet.scope.characterId,
      companionCharacterId,
      kind: 'familiar',
      sources: [
        { key: 'independent', label: 'Independent', enabled: true },
        { key: 'trait', label: 'Racial trait', enabled: true, sheetEntryId },
      ],
      operationId: 'link',
    },
  );
  const stored = async () => {
    const row = await sheet.t.run((ctx) =>
      ctx.db.get('companionRelationship', relationshipId),
    );
    if (!row) throw new Error('Missing relationship');
    const { _id, _creationTime, ...fields } = row;
    return fields;
  };
  const sources = (traitAvailable: boolean) =>
    sheet.owner
      .query(api.companionRelationships.list, {
        characterId: sheet.scope.characterId,
      })
      .then((rows) => {
        expect(rows).toMatchObject([
          {
            status: 'active',
            sources: [{ available: true }, { available: traitAvailable }],
          },
        ]);
      });
  /** Whether each source counts in the permanent calculation. */
  const permanentlyCounting = async () => {
    const { sources } = await stored();
    return await sheet.t.run(async (ctx) => {
      const character = await ctx.db.get('character', sheet.scope.characterId);
      if (!character) throw new Error('Missing Character');
      const { permanent } = readCompanionProjectionSupport(
        await readCharacterSheetData(ctx, character),
      );
      return sources.map(
        (item) =>
          readCompanionSourceStatus('familiar', item, permanent).kind ===
          'counting',
      );
    });
  };
  return { companionCharacterId, stored, sources, permanentlyCounting };
}

/** The class tag of the Wizard's spell list in the permanent calculation. */
async function readPermanentWizardList(sheet: Fixture) {
  const wizard = (await storedRows(sheet)).definitions.find(
    (row) => row.ruleIdentity === 'wizard',
  );
  if (!wizard) throw new Error('Missing Wizard');
  return (
    await sheet.owner.query(api.characterSheet.read, sheet.scope)
  )?.permanentCalculated.spellcastings.find(
    (row) => row.classEntryId === wizard._id,
  )?.spellList.classTag;
}

test.each(['picker', 'one-off'] as const)(
  'a race switch by the %s that restores a familiar’s racial-trait source records its operation on the relationship',
  async (path) => {
    const sheet = await fixture();
    await selectRace(sheet, sheet.catalog.selected, 'select-race');
    await sheet.owner.mutation(api.characterSheet.setRacialTraitSelected, {
      ...sheet.scope,
      catalogEntryId: sheet.catalog.alternate,
      selected: true,
      operationId: 'alternate',
    });
    const alternateRow = (await storedRows(sheet)).entries.find(
      (entry) =>
        entry.kind === 'racialTrait' &&
        entry.catalogEntryId === sheet.catalog.alternate,
    );
    if (!alternateRow) throw new Error('Missing alternate row');
    const familiar = await linkFamiliar(sheet, alternateRow._id);
    await familiar.sources(true);
    expect(await familiar.permanentlyCounting()).toEqual([true, true]);
    await selectRace(sheet, sheet.catalog.other, 'switch-away');
    await familiar.sources(false);
    expect(await familiar.permanentlyCounting()).toEqual([true, false]);
    const away = await familiar.stored();
    expect(away.lastOperationId).toBe('switch-away');
    // A race that allows the earlier race's alternate traits makes the
    // selected alternate count again.
    const reentry = {
      ...race('Re-entry race', 'fixture_reentry', 13),
      detail: {
        kind: 'race' as const,
        racialTraits: [],
        allowedAlternateRaces: ['fixture-selected-race'],
      },
    };
    if (path === 'picker') {
      const reentryId = await sheet.t.run((ctx) =>
        ctx.db.insert('catalogEntry', {
          ...reentry,
          scope: 'global',
          ruleIdentity: 'fixture-reentry-race',
        }),
      );
      await selectRace(sheet, reentryId, 'one-off-Re-entry race');
    } else await createOneOffRace(sheet, reentry);
    await familiar.sources(true);
    expect(await familiar.permanentlyCounting()).toEqual([true, true]);
    expect(await familiar.stored()).toEqual({
      associatedCharacterId: sheet.scope.characterId,
      companionCharacterId: familiar.companionCharacterId,
      kind: 'familiar',
      sources: [
        {
          key: 'independent',
          label: 'Independent',
          enabled: true,
          ruleKind: 'familiar',
        },
        {
          key: 'trait',
          label: 'Racial trait',
          enabled: true,
          sheetEntryId: alternateRow._id,
          ruleKind: 'familiar',
        },
      ],
      status: 'active',
      manuallyInterrupted: false,
      activatedAt: away.activatedAt,
      lastOperationId: 'one-off-Re-entry race',
    });
  },
);

test('a one-off racial trait that replaces a familiar’s racial-trait source records its operation on the relationship', async () => {
  const sheet = await fixture();
  await selectRace(sheet, sheet.catalog.selected, 'select-race');
  await sheet.owner.mutation(api.characterSheet.chooseRacialAbilityScore, {
    ...sheet.scope,
    target: {
      grantKey: { source: 'fixture-selected-race', entry: 'fixture-ability' },
    },
    ability: 'strength',
    operationId: 'ability',
  });
  const abilityRow = (await storedRows(sheet)).entries.find(
    (entry) => entry.kind === 'racialTrait' && entry.grantKey,
  );
  if (!abilityRow) throw new Error('Missing recorded Grant');
  const familiar = await linkFamiliar(sheet, abilityRow._id);
  await familiar.sources(true);
  const linked = await familiar.stored();
  expect(linked.lastOperationId).toBe('link');
  await sheet.owner.mutation(api.catalogCopies.createOneOff, {
    ...sheet.scope,
    operationId: 'one-off-trait',
    definition: {
      name: 'Replacing trait',
      modifiers: [],
      stacksWithItself: false,
      sources: [],
      detail: {
        kind: 'racialTrait',
        raceEntryIds: [sheet.catalog.selected],
        replaces: [sheet.catalog.ability],
      },
    },
  });
  await familiar.sources(false);
  // The source is now unavailable, and the relationship records the
  // one-off's operation, as the racial-trait picker records its own.
  expect(await familiar.stored()).toEqual({
    ...linked,
    lastOperationId: 'one-off-trait',
  });
});

/**
 * Links `count` familiars to the Character, each supported only by the given
 * sheet row, then switches that source off, so each relationship is
 * interrupted. Returns their ids.
 */
async function linkInterruptedFamiliars(
  sheet: Fixture,
  sheetEntryId: Id<'characterSheetEntry'>,
  count: number,
) {
  const ids: Id<'companionRelationship'>[] = [];
  for (let index = 0; index < count; index++) {
    const companionCharacterId = await sheet.owner.mutation(
      api.characterSheet.create,
      {
        organizationId: 'org',
        campaignId: sheet.scope.campaignId,
        name: `Former familiar ${index}`,
        kind: 'pc',
        operationId: `create-familiar-${index}`,
      },
    );
    const relationshipId = await sheet.owner.mutation(
      api.companionRelationships.link,
      {
        associatedCharacterId: sheet.scope.characterId,
        companionCharacterId,
        kind: 'familiar',
        sources: [
          { key: 'trait', label: 'Racial trait', enabled: true, sheetEntryId },
        ],
        operationId: `link-${index}`,
      },
    );
    await sheet.owner.mutation(api.companionRelationships.setSourceEnabled, {
      relationshipId,
      sourceKey: 'trait',
      enabled: false,
      operationId: `disable-${index}`,
    });
    ids.push(relationshipId);
  }
  const rows = await sheet.t.run((ctx) =>
    Promise.all(ids.map((id) => ctx.db.get('companionRelationship', id))),
  );
  expect(rows).toMatchObject(
    ids.map(() => ({ status: 'interrupted', sources: [{ enabled: false }] })),
  );
  return ids;
}

const companionRows = (sheet: Fixture) =>
  sheet.t.run((ctx) => ctx.db.query('companionRelationship').collect());

test('a one-off racial trait replacing the disabled source of seventeen interrupted familiars succeeds, and each stays interrupted and records its operation', async () => {
  const sheet = await fixture();
  await selectRace(sheet, sheet.catalog.selected, 'select-race');
  await sheet.owner.mutation(api.characterSheet.chooseRacialAbilityScore, {
    ...sheet.scope,
    target: {
      grantKey: { source: 'fixture-selected-race', entry: 'fixture-ability' },
    },
    ability: 'strength',
    operationId: 'ability',
  });
  const abilityRow = (await storedRows(sheet)).entries.find(
    (entry) => entry.kind === 'racialTrait' && entry.grantKey,
  );
  if (!abilityRow) throw new Error('Missing recorded Grant');
  await linkInterruptedFamiliars(sheet, abilityRow._id, 17);
  const before = await companionRows(sheet);
  const entryId = await sheet.owner.mutation(api.catalogCopies.createOneOff, {
    ...sheet.scope,
    operationId: 'one-off-trait',
    definition: {
      name: 'Replacing trait',
      modifiers: [],
      stacksWithItself: false,
      sources: [],
      detail: {
        kind: 'racialTrait',
        raceEntryIds: [sheet.catalog.selected],
        replaces: [sheet.catalog.ability],
      },
    },
  });
  expect((await storedRows(sheet)).entries.map((entry) => entry._id)).toContain(
    entryId,
  );
  expect(await companionRows(sheet)).toEqual(
    before.map((row) => ({
      ...row,
      status: 'interrupted',
      lastOperationId: 'one-off-trait',
    })),
  );
});

test.each(['picker', 'one-off'] as const)(
  'a race switch by the %s that would refresh seventeen active familiars, more than the companion limit, is refused and writes nothing',
  async (path) => {
    const sheet = await fixture();
    await selectRace(sheet, sheet.catalog.selected, 'select-race');
    await sheet.owner.mutation(api.characterSheet.setRacialTraitSelected, {
      ...sheet.scope,
      catalogEntryId: sheet.catalog.alternate,
      selected: true,
      operationId: 'alternate',
    });
    const alternateRow = (await storedRows(sheet)).entries.find(
      (entry) =>
        entry.kind === 'racialTrait' &&
        entry.catalogEntryId === sheet.catalog.alternate,
    );
    if (!alternateRow) throw new Error('Missing alternate row');
    // Seventeen familiars, each active on the alternate trait alone. Linking
    // them one by one would refuse the seventeenth, so their rows are
    // inserted as `companionRelationships.link` stores them.
    for (let index = 0; index < 17; index++) {
      const companionCharacterId = await sheet.owner.mutation(
        api.characterSheet.create,
        {
          organizationId: 'org',
          campaignId: sheet.scope.campaignId,
          name: `Active familiar ${index}`,
          kind: 'pc',
          operationId: `create-familiar-${index}`,
        },
      );
      await sheet.t.run((ctx) =>
        ctx.db.insert('companionRelationship', {
          associatedCharacterId: sheet.scope.characterId,
          companionCharacterId,
          kind: 'familiar',
          sources: [
            {
              key: 'trait',
              label: 'Racial trait',
              enabled: true,
              sheetEntryId: alternateRow._id,
              ruleKind: 'familiar',
            },
          ],
          status: 'active',
          manuallyInterrupted: false,
          activatedAt: index,
          lastOperationId: `link-${index}`,
        }),
      );
    }
    const before = {
      rows: await storedRows(sheet),
      companions: await companionRows(sheet),
    };
    await expect(
      path === 'picker'
        ? selectRace(sheet, sheet.catalog.other, 'switch-away')
        : createOneOffRace(sheet, race('One-off race', 'fixture_one_off', 11)),
    ).rejects.toThrow(
      'This Companion group is too large to change at once. Switch off the supporting sources of a Companion you no longer use, then try again.',
    );
    expect({
      rows: await storedRows(sheet),
      companions: await companionRows(sheet),
    }).toEqual(before);
  },
);

/**
 * A Wizard whose Druid spell is on its list only while an Archetype gives it
 * the Druid list, the Archetype chosen from a prompt the fixture race's
 * alternate Racial Trait grants. Returns a reader of the Wizard's list and
 * of what the Spell browser shows for that spell.
 */
async function prepareArchetypeSwitch(sheet: Fixture) {
  const { t, owner, scope, catalog } = sheet;
  const rows = await storedRows(sheet);
  const wizard = rows.definitions.find((row) => row.ruleIdentity === 'wizard');
  const level = rows.entries.find((row) => row.kind === 'classLevel');
  if (!wizard || !level) throw new Error('Missing Wizard or Class Level');
  await owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: level._id,
    classEntryId: wizard._id,
    operationId: 'wizard',
  });
  // A Druid spell the Character has: on the Wizard's list only while the
  // Archetype gives the Wizard the Druid list.
  const spellEntryId = await owner.mutation(api.catalogCopies.createOneOff, {
    ...scope,
    operationId: 'druid-spell',
    definition: {
      name: 'Fixture Druid spell',
      modifiers: [],
      sources: [],
      stacksWithItself: false,
      detail: { kind: 'spell', levels: { druid: 1 }, school: 'con' },
    },
  });
  const spellEntry = await t.run((ctx) =>
    ctx.db.get('characterSheetEntry', spellEntryId),
  );
  if (spellEntry?.kind !== 'spell') throw new Error('Missing spell row');
  const spell = spellEntry.catalogEntryId;
  // The alternate Racial Trait grants a feature whose prompt offers the
  // Archetype.
  const { feature, archetype } = await t.run(async (ctx) => {
    const feature = await ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Fixture prompt feature',
      ruleIdentity: 'fixture-prompt-feature',
      stacksWithItself: false,
      modifiers: [],
      sources: [],
      detail: {
        kind: 'classFeature',
        picksByLevel: [
          {
            kind: 'open',
            classLevel: 1,
            list: 'Fixture Archetypes',
            count: 1,
          },
        ],
      },
    });
    await ctx.db.patch('catalogEntry', catalog.alternate, {
      grants: [{ catalogEntryId: feature }],
    });
    const archetype = await ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Fixture Archetype',
      ruleIdentity: 'fixture-archetype',
      stacksWithItself: false,
      modifiers: [],
      sources: [],
      detail: {
        kind: 'archetype',
        classEntryIds: [wizard._id],
        replaces: [],
        adds: [],
        casting: { spellList: { classTag: 'druid' } },
      },
    });
    return { feature, archetype };
  });
  await selectRace(sheet, catalog.selected, 'select-race');
  await owner.mutation(api.characterSheet.setRacialTraitSelected, {
    ...scope,
    catalogEntryId: catalog.alternate,
    selected: true,
    operationId: 'alternate',
  });
  const prompt = (
    await owner.query(api.characterSheet.read, scope)
  )?.calculated.resolvedEntries.find(
    ({ entry }) =>
      entry.kind === 'classFeature' && entry.catalogEntryId === feature,
  )?.entry;
  if (!prompt || !('grantKey' in prompt) || !prompt.grantKey)
    throw new Error('Missing prompt Grant');
  await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: archetype,
    operationId: 'archetype',
    selectionSource: {
      kind: 'prompt',
      source: { kind: 'grant', grantKey: prompt.grantKey },
      list: 'Fixture Archetypes',
      classLevel: 1,
    },
  });
  const browser = async () => {
    const read = await owner.query(api.characterSheet.read, scope);
    const { page } = await owner.query(api.characterSheetSpells.browse, {
      ...scope,
      castingClassId: wizard._id,
      search: 'Fixture Druid spell',
      paginationOpts: { cursor: null, numItems: 10 },
    });
    return {
      list: read?.calculated.spellcastings.find(
        (row) => row.classEntryId === wizard._id,
      )?.spellList.classTag,
      page: page.map((row) => ({
        catalogEntryId:
          row.catalogEntryId === spell ? 'druid spell' : row.catalogEntryId,
        spellLevel: row.spellLevel,
        onList: row.onList,
        recorded: row.recorded,
      })),
    };
  };
  return browser;
}

test.each(['picker', 'one-off'] as const)(
  'a race switch by the %s that restores an Archetype changing a spell list refiles the Spell browser',
  async (path) => {
    const sheet = await fixture();
    const { t, catalog } = sheet;
    const browser = await prepareArchetypeSwitch(sheet);
    const onDruidList = {
      list: 'druid',
      page: [
        {
          catalogEntryId: 'druid spell',
          spellLevel: 1,
          onList: true,
          recorded: false,
        },
      ],
    };
    expect(await browser()).toEqual(onDruidList);
    expect(await readPermanentWizardList(sheet)).toBe('druid');
    await selectRace(sheet, catalog.other, 'switch-away');
    expect(await browser()).toEqual({ list: 'wizard', page: [] });
    expect(await readPermanentWizardList(sheet)).toBe('wizard');
    // A race that allows the earlier race's alternate traits makes the
    // alternate, its prompt and the Archetype count again.
    const reentry = {
      ...race('Re-entry race', 'fixture_reentry', 13),
      detail: {
        kind: 'race' as const,
        racialTraits: [],
        allowedAlternateRaces: ['fixture-selected-race'],
      },
    };
    if (path === 'picker') {
      const reentryId = await t.run((ctx) =>
        ctx.db.insert('catalogEntry', {
          ...reentry,
          scope: 'global',
          ruleIdentity: 'fixture-reentry-race',
        }),
      );
      await selectRace(sheet, reentryId, 'reentry');
    } else await createOneOffRace(sheet, reentry);
    expect(await browser()).toEqual(onDruidList);
    expect(await readPermanentWizardList(sheet)).toBe('druid');
  },
);

test.each(['countsAsRaces', 'allowedAlternateRaces'] as const)(
  'a one-off race whose %s names the earlier race wakes the retained alternate in the current and the permanent calculation: the Wizard’s Druid list returns, the alternate counts again for the familiar, and the relationship records the one-off’s operation',
  async (rule) => {
    const definition = race('Re-entry race', 'fixture_reentry', 13);
    const reentry =
      rule === 'countsAsRaces'
        ? { ...definition, countsAsRaces: ['fixture-selected-race'] }
        : {
            ...definition,
            detail: {
              ...definition.detail,
              allowedAlternateRaces: ['fixture-selected-race'],
            },
          };
    const sheet = await fixture();
    const browser = await prepareArchetypeSwitch(sheet);
    const alternateRow = (await storedRows(sheet)).entries.find(
      (entry) =>
        entry.kind === 'racialTrait' &&
        entry.catalogEntryId === sheet.catalog.alternate,
    );
    if (!alternateRow) throw new Error('Missing alternate row');
    const familiar = await linkFamiliar(sheet, alternateRow._id);
    const onDruidList = {
      list: 'druid',
      page: [
        {
          catalogEntryId: 'druid spell',
          spellLevel: 1,
          onList: true,
          recorded: false,
        },
      ],
    };
    expect(await browser()).toEqual(onDruidList);
    expect(await readPermanentWizardList(sheet)).toBe('druid');
    await familiar.sources(true);
    expect(await familiar.permanentlyCounting()).toEqual([true, true]);
    await selectRace(sheet, sheet.catalog.other, 'switch-away');
    expect(await browser()).toEqual({ list: 'wizard', page: [] });
    expect(await readPermanentWizardList(sheet)).toBe('wizard');
    await familiar.sources(false);
    expect(await familiar.permanentlyCounting()).toEqual([true, false]);
    await createOneOffRace(sheet, reentry);
    expect(await browser()).toEqual(onDruidList);
    expect(await readPermanentWizardList(sheet)).toBe('druid');
    await familiar.sources(true);
    expect(await familiar.permanentlyCounting()).toEqual([true, true]);
    expect(await familiar.stored()).toMatchObject({
      status: 'active',
      lastOperationId: 'one-off-Re-entry race',
    });
  },
);
