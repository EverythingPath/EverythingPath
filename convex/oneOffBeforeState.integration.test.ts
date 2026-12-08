// @vitest-environment edge-runtime
// A one-off of any kind, created through `catalogCopies.createOneOff`,
// records its change against what was calculated before the mutation's
// first write, as that kind's picker does. The Spell browser and companion
// relationships follow the entries it writes. A one-off Archetype applies
// to every Class it names on the sheet. The Archetype picker binds one Class.
// Test fixtures only.
import { convexTest } from 'convex-test';
import type { FunctionArgs } from 'convex/server';
import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { readCharacterSheetData } from './lib/characterSheetData';
import { readCompanionSourceStatus } from './lib/companionRelationshipGraph';
import { readCompanionProjectionSupport } from './lib/companionRelationships';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');

const createTest = () => convexTest(schema, modules);

/**
 * A campaign with global definitions every Character of the fixture shares:
 * a race whose standard racial trait (an ability score choice) grants a
 * class feature with an open prompt for Archetypes, and a class feature the
 * Wizard gains at level 1 (a familiar's source).
 */
async function fixture() {
  const t = createTest();
  const campaignId = await t.run(async (ctx) => {
    await ctx.db.insert('user', {
      tokenIdentifier: 'test|owner',
      orgIds: [{ orgId: 'org', role: 'member' }],
      characterSheetDemo: true,
    });
    return ctx.db.insert('campaign', {
      name: 'One-off before state',
      description: '',
      organizationId: 'org',
      ownerId: 'test|owner',
      e2eFixture: {
        namespace: 'one-off-before-state',
        version: 1,
        workerKey: '0',
        caseKey: 'one-off-before-state',
        campaignKey: 'one-off-before-state',
      },
    });
  });
  const owner = t.withIdentity({ tokenIdentifier: 'test|owner' });
  const catalog = await t.run(async (ctx) => {
    const race = await ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Fixture race',
      ruleIdentity: 'fixture-race',
      stacksWithItself: false,
      modifiers: [],
      sources: [],
      detail: { kind: 'race', racialTraits: [] },
    });
    const promptFeature = await ctx.db.insert('catalogEntry', {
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
    const ability = await ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Fixture ability',
      ruleIdentity: 'fixture-ability',
      stacksWithItself: false,
      modifiers: [{ target: 'ability.$choice', bonusType: 'racial', value: 2 }],
      sources: [],
      grants: [{ catalogEntryId: promptFeature }],
      detail: { kind: 'racialTrait', raceEntryIds: [race], replaces: [] },
    });
    await ctx.db.patch('catalogEntry', race, {
      detail: { kind: 'race', racialTraits: [ability] },
    });
    const bond = await ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Fixture bond',
      ruleIdentity: 'fixture-bond',
      stacksWithItself: false,
      modifiers: [],
      sources: [],
      detail: { kind: 'classFeature' },
    });
    return { race, ability, promptFeature, bond };
  });
  return { t, owner, campaignId, catalog };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

/**
 * A Character of the fixture: a level 1 Wizard gaining the fixture's bond at
 * level 1, with a one-off Druid spell that is on the Wizard's list only
 * while an Archetype gives it the Druid list.
 */
async function addSheet(base: Fixture, name: string) {
  const { t, owner, campaignId, catalog } = base;
  const characterId = await owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name,
    kind: 'pc',
    operationId: `create-${name}`,
  });
  const scope = { organizationId: 'org', campaignId, characterId };
  const { wizard, level } = await t.run(async (ctx) => {
    const wizard = (await ctx.db.query('catalogEntry').collect()).find(
      (row) => row.characterId === characterId && row.ruleIdentity === 'wizard',
    );
    const level = (
      await ctx.db
        .query('characterSheetEntry')
        .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
        .collect()
    ).find((row) => row.kind === 'classLevel');
    if (wizard?.detail.kind !== 'class' || !('bab' in wizard.detail) || !level)
      throw new Error('Missing Wizard or Class Level');
    await ctx.db.patch('catalogEntry', wizard._id, {
      detail: {
        ...wizard.detail,
        featuresByLevel: [{ classLevel: 1, catalogEntryId: catalog.bond }],
      },
    });
    return { wizard: wizard._id, level: level._id };
  });
  await owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: level,
    classEntryId: wizard,
    operationId: 'wizard',
  });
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
  const spell = await t.run(async (ctx) => {
    const row = await ctx.db.get('characterSheetEntry', spellEntryId);
    if (row?.kind !== 'spell') throw new Error('Missing spell row');
    return row.catalogEntryId;
  });
  const sheet = { ...base, scope, wizard, spell };
  return { ...sheet, browser: () => browser(sheet) };
}

type Sheet = Awaited<ReturnType<typeof addSheet>>;

/** The Wizard's list and what the Spell browser lists for the fixture's spells. */
async function browser({
  owner,
  scope,
  wizard,
  spell,
}: {
  owner: Fixture['owner'];
  scope: {
    organizationId: string;
    campaignId: Id<'campaign'>;
    characterId: Id<'character'>;
  };
  wizard: Id<'catalogEntry'>;
  spell: Id<'catalogEntry'>;
}) {
  const read = await owner.query(api.characterSheet.read, scope);
  const { page } = await owner.query(api.characterSheetSpells.browse, {
    ...scope,
    castingClassId: wizard,
    search: 'Fixture',
    paginationOpts: { cursor: null, numItems: 10 },
  });
  return {
    list: read?.calculated.spellcastings.find(
      (row) => row.classEntryId === wizard,
    )?.spellList.classTag,
    page: page.map((row) => ({
      spell: row.catalogEntryId === spell ? 'Druid spell' : row.name,
      spellLevel: row.spellLevel,
      onList: row.onList,
      recorded: row.recorded,
    })),
  };
}

/**
 * Links a familiar to the Character, supported by an independent source and
 * by `source`, and returns readers of its stored row, of each source's
 * availability as the relationship list gives it (the current calculation),
 * and of whether each source counts in the permanent calculation.
 */
async function linkFamiliar(
  { t, owner, scope }: Sheet,
  source: { sheetEntryId: Id<'characterSheetEntry'> } | { grantKey: GrantKey },
) {
  const companionCharacterId = await owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId: scope.campaignId,
    name: 'Familiar fixture',
    kind: 'pc',
    operationId: 'create-familiar',
  });
  const relationshipId = await owner.mutation(api.companionRelationships.link, {
    associatedCharacterId: scope.characterId,
    companionCharacterId,
    kind: 'familiar',
    sources: [
      { key: 'independent', label: 'Independent', enabled: true },
      { key: 'feature', label: 'Feature', enabled: true, ...source },
    ],
    operationId: 'link',
  });
  const stored = async () => {
    const row = await t.run((ctx) =>
      ctx.db.get('companionRelationship', relationshipId),
    );
    if (!row) throw new Error('Missing relationship');
    return row;
  };
  const listed = async () =>
    (
      await owner.query(api.companionRelationships.list, {
        characterId: scope.characterId,
      })
    ).map((row) => ({
      status: row.status,
      available: row.sources.map((item) => item.available),
    }));
  const permanentlyCounting = async () => {
    const { sources } = await stored();
    return await t.run(async (ctx) => {
      const character = await ctx.db.get('character', scope.characterId);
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
  return { companionCharacterId, stored, listed, permanentlyCounting };
}

type GrantKey = NonNullable<
  Extract<Doc<'characterSheetEntry'>, { kind: 'classFeature' }>['grantKey']
>;

async function findGrant(
  { owner, scope }: Sheet,
  catalogEntryId: Id<'catalogEntry'>,
) {
  const entry = (
    await owner.query(api.characterSheet.read, scope)
  )?.calculated.resolvedEntries.find(
    ({ entry }) =>
      entry.kind === 'classFeature' && entry.catalogEntryId === catalogEntryId,
  )?.entry;
  if (!entry || !('grantKey' in entry) || !entry.grantKey)
    throw new Error('Missing Grant');
  return entry.grantKey;
}

/** A Wizard whose familiar has the Wizard's bond as its second source. */
async function prepareArchetypeChange(sheet: Sheet) {
  const familiar = await linkFamiliar(sheet, {
    grantKey: await findGrant(sheet, sheet.catalog.bond),
  });
  expect(await familiar.listed()).toEqual([
    { status: 'active', available: [true, true] },
  ]);
  expect(await sheet.browser()).toEqual({ list: 'wizard', page: [] });
  return familiar;
}

/** An Archetype giving the Wizard the Druid list and replacing its bond. */
const changingArchetype = (sheet: Sheet) => ({
  name: 'Fixture changing Archetype',
  modifiers: [],
  sources: [],
  stacksWithItself: false,
  detail: {
    kind: 'archetype' as const,
    classEntryIds: [sheet.wizard],
    replaces: [{ classLevel: 1, catalogEntryId: sheet.catalog.bond }],
    adds: [],
    casting: { spellList: { classTag: 'druid' } },
  },
});

/**
 * The Character with the fixture race, its ability score chosen (a stored
 * Grant row, the familiar's second source) and an Archetype giving the
 * Wizard the Druid list, chosen from the prompt that row grants.
 */
async function prepareRacialTraitChange(sheet: Sheet) {
  const { t, owner, scope, catalog } = sheet;
  await owner.mutation(api.characterSheet.selectRace, {
    ...scope,
    catalogEntryId: catalog.race,
    operationId: 'race',
  });
  await owner.mutation(api.characterSheet.chooseRacialAbilityScore, {
    ...scope,
    target: { grantKey: { source: 'fixture-race', entry: 'fixture-ability' } },
    ability: 'strength',
    operationId: 'ability',
  });
  const archetype = await t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Fixture prompt Archetype',
      ruleIdentity: 'fixture-prompt-archetype',
      stacksWithItself: false,
      modifiers: [],
      sources: [],
      detail: {
        kind: 'archetype',
        classEntryIds: [sheet.wizard],
        replaces: [],
        adds: [],
        casting: { spellList: { classTag: 'druid' } },
      },
    }),
  );
  await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: archetype,
    operationId: 'prompt-archetype',
    selectionSource: {
      kind: 'prompt',
      source: {
        kind: 'grant',
        grantKey: await findGrant(sheet, catalog.promptFeature),
      },
      list: 'Fixture Archetypes',
      classLevel: 1,
    },
  });
  const abilityRow = (await storedRows(sheet)).entries.find(
    (entry) => entry.kind === 'racialTrait' && entry.grantKey,
  );
  if (!abilityRow) throw new Error('Missing recorded Grant');
  const familiar = await linkFamiliar(sheet, { sheetEntryId: abilityRow._id });
  expect(await familiar.listed()).toEqual([
    { status: 'active', available: [true, true] },
  ]);
  expect(await sheet.browser()).toEqual(onDruidList);
  return { familiar, archetype };
}

/** A racial trait replacing the fixture race's standard ability trait. */
const replacingTrait = (sheet: Sheet) => ({
  name: 'Fixture replacing trait',
  modifiers: [],
  sources: [],
  stacksWithItself: false,
  detail: {
    kind: 'racialTrait' as const,
    raceEntryIds: [sheet.catalog.race],
    replaces: [sheet.catalog.ability],
  },
});

/** The class tag of the Wizard's spell list in the permanent calculation. */
async function readPermanentWizardList({ owner, scope, wizard }: Sheet) {
  const read = await owner.query(api.characterSheet.read, scope);
  return read?.permanentCalculated.spellcastings.find(
    (row) => row.classEntryId === wizard,
  )?.spellList.classTag;
}

const onDruidList = {
  list: 'druid',
  page: [
    { spell: 'Druid spell', spellLevel: 1, onList: true, recorded: false },
  ],
};

/**
 * The fixture's definitions for a race the Character does not count as:
 * the race, an alternate racial trait of it replacing the standard ability
 * trait, and a racial trait that makes its Character count as that race.
 * Inserted once per fixture, so two Characters of one fixture share them.
 */
async function insertEquivalenceFixtures({ t, catalog }: Sheet) {
  return await t.run(async (ctx) => {
    const find = async (ruleIdentity: string) =>
      (
        await ctx.db
          .query('catalogEntry')
          .withIndex('by_ruleIdentity', (q) =>
            q.eq('ruleIdentity', ruleIdentity),
          )
          .unique()
      )?._id;
    const otherRace =
      (await find('fixture-other-race')) ??
      (await ctx.db.insert('catalogEntry', {
        scope: 'global',
        name: 'Fixture other race',
        ruleIdentity: 'fixture-other-race',
        stacksWithItself: false,
        modifiers: [],
        sources: [],
        detail: { kind: 'race', racialTraits: [] },
      }));
    const alternate =
      (await find('fixture-other-alternate')) ??
      (await ctx.db.insert('catalogEntry', {
        scope: 'global',
        name: 'Fixture other race’s alternate',
        ruleIdentity: 'fixture-other-alternate',
        stacksWithItself: false,
        modifiers: [],
        sources: [],
        detail: {
          kind: 'racialTrait',
          raceEntryIds: [otherRace],
          replaces: [catalog.ability],
        },
      }));
    const countsAsOther =
      (await find('fixture-counts-as-other')) ??
      (await ctx.db.insert('catalogEntry', {
        scope: 'global',
        name: 'Fixture counts as the other race',
        ruleIdentity: 'fixture-counts-as-other',
        countsAsRaces: ['fixture-other-race'],
        stacksWithItself: false,
        modifiers: [],
        sources: [],
        detail: { kind: 'racialTrait', raceEntryIds: [], replaces: [] },
      }));
    return { alternate, countsAsOther };
  });
}

/**
 * The racial trait change's Character with the other race's alternate also
 * selected: it would replace the standard ability trait (the familiar's
 * second source, whose prompt gave the Druid list), but it is dormant while
 * the Character does not count as the other race.
 */
async function prepareEquivalenceChange(sheet: Sheet) {
  const { familiar } = await prepareRacialTraitChange(sheet);
  await sheet.owner.mutation(api.characterSheet.setRacialTraitSelected, {
    ...sheet.scope,
    catalogEntryId: (await insertEquivalenceFixtures(sheet)).alternate,
    selected: true,
    operationId: 'dormant-alternate',
  });
  expect(await sheet.browser()).toEqual(onDruidList);
  expect(await familiar.listed()).toEqual([
    { status: 'active', available: [true, true] },
  ]);
  expect((await familiar.stored()).lastOperationId).toBe('link');
  expect(await readPermanentWizardList(sheet)).toBe('druid');
  expect(await familiar.permanentlyCounting()).toEqual([true, true]);
  return familiar;
}

/**
 * Each kind a class feature can grant (`buildGrantedEntry` builds no entry
 * for a race or an Archetype), by a definition of that kind carrying it,
 * and whether the permanent calculation leaves it out as a temporary effect
 * (`isTemporaryEffect`). The racial trait is `granted` below.
 */
const grantedKinds = {
  feat: {
    definition: grantedDefinition('feat', { kind: 'feat' }),
    temporary: false,
  },
  trait: {
    definition: grantedDefinition('trait', { kind: 'trait' }),
    temporary: false,
  },
  manual: {
    definition: grantedDefinition('manual', { kind: 'manual' }),
    temporary: false,
  },
  classFeature: {
    definition: grantedDefinition('classFeature', { kind: 'classFeature' }),
    temporary: false,
  },
  spell: {
    definition: grantedDefinition('spell', {
      kind: 'spell',
      levels: { sorcerer: 1 },
      school: 'evo',
    }),
    temporary: false,
  },
  item: {
    definition: grantedDefinition('item', { kind: 'item', consumable: false }),
    temporary: false,
  },
  lastingSpellEffect: {
    definition: grantedDefinition('lastingSpellEffect', {
      kind: 'spellEffect',
      defaultCasterLevel: 3,
      lastsOverOneDay: true,
    }),
    temporary: false,
  },
  condition: {
    definition: grantedDefinition('condition', { kind: 'condition' }),
    temporary: true,
  },
  consumableItem: {
    definition: grantedDefinition('consumableItem', {
      kind: 'item',
      consumable: true,
    }),
    temporary: true,
  },
  spellEffect: {
    definition: grantedDefinition('spellEffect', {
      kind: 'spellEffect',
      defaultCasterLevel: 3,
      lastsOverOneDay: false,
    }),
    temporary: true,
  },
};

/**
 * A global definition of a granted kind that makes its Character count as
 * the other race. Its name is not the Spell browser's search.
 */
function grantedDefinition<Detail extends OneOffDefinition['detail']>(
  kind: string,
  detail: Detail,
) {
  return {
    scope: 'global' as const,
    name: `Equivalence ${kind}`,
    ruleIdentity: `fixture-counts-as-other-${kind}`,
    countsAsRaces: ['fixture-other-race'],
    stacksWithItself: false,
    modifiers: [],
    sources: [],
    detail,
  };
}

type GrantedKind = keyof typeof grantedKinds;

/**
 * Inserts, once per fixture, the global definition of `kind` that makes its
 * Character count as the other race, and returns its id.
 */
async function insertGrantedEquivalence({ t }: Sheet, kind: GrantedKind) {
  const { definition } = grantedKinds[kind];
  return await t.run(
    async (ctx) =>
      (
        await ctx.db
          .query('catalogEntry')
          .withIndex('by_ruleIdentity', (q) =>
            q.eq('ruleIdentity', definition.ruleIdentity),
          )
          .unique()
      )?._id ?? (await ctx.db.insert('catalogEntry', definition)),
  );
}

/**
 * Inserts the fixtures a class feature needs to make its Character count as
 * the other race, and returns the feature's definition: `countsAsRaces` on
 * itself (`direct`), on a racial trait it grants (`granted`), or on a
 * definition of another kind it grants.
 */
async function insertFixturesForEquivalenceFeature(
  sheet: Sheet,
  path: 'direct' | 'granted' | GrantedKind,
): Promise<OneOffDefinition> {
  const feature = {
    name: 'Fixture equivalence feature',
    modifiers: [],
    sources: [],
    stacksWithItself: false,
    detail: { kind: 'classFeature' as const },
  };
  if (path === 'direct')
    return { ...feature, countsAsRaces: ['fixture-other-race'] };
  const granted =
    path === 'granted'
      ? (await insertEquivalenceFixtures(sheet)).countsAsOther
      : await insertGrantedEquivalence(sheet, path);
  return { ...feature, grants: [{ catalogEntryId: granted }] };
}

/** A class feature by its picker (`selectEntry`) and as a one-off. */
const classFeatureChange = (path: 'direct' | 'granted' | GrantedKind) => ({
  prepare: prepareEquivalenceChange,
  picker: async (sheet: Sheet) => {
    const feature = await insertFixturesForEquivalenceFeature(sheet, path);
    const id = await sheet.t.run((ctx) =>
      ctx.db.insert('catalogEntry', {
        ...feature,
        scope: 'global',
        ruleIdentity: `fixture-equivalence-feature-${path}`,
      }),
    );
    await sheet.owner.mutation(api.characterSheet.selectEntry, {
      ...sheet.scope,
      catalogEntryId: id,
      operationId: 'change',
    });
    return id;
  },
  oneOff: async (sheet: Sheet) =>
    sheet.owner.mutation(api.catalogCopies.createOneOff, {
      ...sheet.scope,
      operationId: 'change',
      definition: await insertFixturesForEquivalenceFeature(sheet, path),
    }),
});

/** The changes of rows (a) to (c), each by its picker or as a one-off. */
const changes = {
  classFeatureDirect: classFeatureChange('direct'),
  classFeatureGranted: classFeatureChange('granted'),
  classFeatureCondition: classFeatureChange('condition'),
  archetype: {
    prepare: prepareArchetypeChange,
    picker: async (sheet: Sheet) => {
      const id = await sheet.t.run((ctx) =>
        ctx.db.insert('catalogEntry', {
          ...changingArchetype(sheet),
          scope: 'global',
          ruleIdentity: 'fixture-changing-archetype',
        }),
      );
      await sheet.owner.mutation(api.characterSheet.setArchetypeSelected, {
        ...sheet.scope,
        classEntryId: sheet.wizard,
        catalogEntryId: id,
        selected: true,
        operationId: 'change',
      });
      return id;
    },
    oneOff: (sheet: Sheet) =>
      sheet.owner.mutation(api.catalogCopies.createOneOff, {
        ...sheet.scope,
        operationId: 'change',
        definition: changingArchetype(sheet),
      }),
  },
  racialTrait: {
    prepare: async (sheet: Sheet) =>
      (await prepareRacialTraitChange(sheet)).familiar,
    picker: async (sheet: Sheet) => {
      const id = await sheet.t.run((ctx) =>
        ctx.db.insert('catalogEntry', {
          ...replacingTrait(sheet),
          scope: 'global',
          ruleIdentity: 'fixture-replacing-trait',
        }),
      );
      await sheet.owner.mutation(api.characterSheet.setRacialTraitSelected, {
        ...sheet.scope,
        catalogEntryId: id,
        selected: true,
        operationId: 'change',
      });
      return id;
    },
    oneOff: (sheet: Sheet) =>
      sheet.owner.mutation(api.catalogCopies.createOneOff, {
        ...sheet.scope,
        operationId: 'change',
        definition: replacingTrait(sheet),
      }),
  },
} as const;

/** Every stored sheet row and Character-scoped definition of the Character. */
async function storedRows({ t, scope }: Pick<Sheet, 't' | 'scope'>) {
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

/**
 * What the tail of a sheet change stores for the Character: its companion
 * relationships, its Spell browser rows (index and summaries), its warning
 * acceptances and the recorded change on the Character. Row ids, creation
 * and acceptance times are left out.
 */
async function storedChange({ t, scope }: Pick<Sheet, 't' | 'scope'>) {
  const { characterId } = scope;
  return await t.run(async (ctx) => {
    const character = await ctx.db.get('character', characterId);
    const omit = <Row extends { _id: unknown; _creationTime: number }>({
      _id,
      _creationTime,
      ...fields
    }: Row) => fields;
    return {
      relationships: (await ctx.db.query('companionRelationship').collect())
        .filter((row) => row.associatedCharacterId === characterId)
        .map(omit),
      spellIndex: (await ctx.db.query('spellCatalogIndex').collect())
        .filter((row) => row.characterId === characterId)
        .map(omit),
      spellSummaries: (await ctx.db.query('spellCatalogSummary').collect())
        .filter((row) => row.characterId === characterId)
        .map(omit),
      acceptedWarnings: (
        await ctx.db
          .query('acceptedWarning')
          .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
          .collect()
      ).map(({ acceptedAt: _acceptedAt, ...row }) => omit(row)),
      recordedChange: {
        sheetRevision: character?.sheetRevision,
        sheetLastOperationId: character?.sheetLastOperationId,
        sheetUpdatedBy: character?.sheetUpdatedBy,
      },
    };
  });
}

/** `change` with each relationship's activation time compared with `linkedAt`. */
function withActivation(
  change: Awaited<ReturnType<typeof storedChange>>,
  linkedAt: number,
) {
  return {
    ...change,
    relationships: change.relationships.map(({ activatedAt, ...row }) => ({
      ...row,
      activatedAt: activatedAt === linkedAt ? 'as linked' : activatedAt,
    })),
  };
}

/**
 * Accepts every rules warning the Character's sheet shows, and stores an
 * acceptance of a warning no sheet raises, which the next change prunes.
 */
async function acceptWarnings({ t, owner, scope }: Sheet) {
  const read = await owner.query(api.characterSheet.read, scope);
  for (const warning of [
    ...(read?.calculated.warnings ?? []),
    ...(read?.permanentCalculated.warnings ?? []),
  ])
    if (warning.kind === 'rules')
      await owner.mutation(api.characterSheet.acceptWarning, {
        ...scope,
        check: warning.check,
        subject: warning.subject,
        fingerprint: warning.fingerprint,
        operationId: `accept-${warning.check}`,
      });
  await t.run((ctx) =>
    ctx.db.insert('acceptedWarning', {
      characterId: scope.characterId,
      check: 'fixtureStale',
      subject: 'fixture-stale',
      fingerprint: 'fixture-stale',
      acceptedBy: 'test|owner',
      acceptedAt: 0,
    }),
  );
}

/**
 * `value` with every id and rule identity of `labels` replaced by its label,
 * wherever it occurs in a string, so two Characters' rows compare by what
 * they refer to.
 */
function labelled<Value>(value: Value, labels: ReadonlyMap<string, string>) {
  let json = JSON.stringify(value);
  for (const [raw, label] of [...labels].sort(
    ([left], [right]) => right.length - left.length,
  ))
    json = json.replaceAll(raw, label);
  return JSON.parse(json) as unknown;
}

/**
 * Labels for one Character's ids: the Character, its familiar, the changed
 * definition (the picker's global one or the one-off's own) and its rule
 * identity, the Character's other definitions by name (a one-off's rule
 * identity holds its id), and every sheet row by its kind, definition and
 * Grant Key.
 */
async function labelsOf(
  sheet: Sheet,
  {
    companionCharacterId,
    changed,
  }: {
    companionCharacterId: Id<'character'>;
    changed: Id<'catalogEntry'>;
  },
) {
  const rows = await storedRows(sheet);
  const changedDefinition = await sheet.t.run((ctx) =>
    ctx.db.get('catalogEntry', changed),
  );
  if (!changedDefinition) throw new Error('Missing changed definition');
  const labels = new Map<string, string>([
    [sheet.scope.characterId, 'character'],
    [companionCharacterId, 'familiar'],
    [changedDefinition.ruleIdentity, 'changed identity'],
    [changed, 'changed definition'],
  ]);
  for (const row of rows.definitions)
    if (!labels.has(row._id)) labels.set(row._id, `definition ${row.name}`);
  const label = (value: string) => labels.get(value) ?? value;
  for (const entry of rows.entries) {
    const grantKey = 'grantKey' in entry ? entry.grantKey : undefined;
    labels.set(
      entry._id,
      [
        'entry',
        entry.kind,
        'catalogEntryId' in entry ? label(entry.catalogEntryId) : '',
        grantKey
          ? `${grantKey.source}/${grantKey.classLevel ?? ''}/${grantKey.entry}`
          : '',
      ].join(' '),
    );
  }
  return labels;
}

describe('(a) and (b): a one-off records its change as its kind’s picker does', () => {
  test('a one-off Archetype giving the Wizard the Druid list and replacing a familiar’s bond source: the Spell browser lists the Druid spell, and the relationship records the one-off’s operation', async () => {
    const sheet = await addSheet(await fixture(), 'Archetype');
    const familiar = await changes.archetype.prepare(sheet);
    expect(await readPermanentWizardList(sheet)).toBe('wizard');
    expect(await familiar.permanentlyCounting()).toEqual([true, true]);
    await changes.archetype.oneOff(sheet);
    expect(await sheet.browser()).toEqual(onDruidList);
    expect(await familiar.listed()).toEqual([
      { status: 'active', available: [true, false] },
    ]);
    expect(await familiar.stored()).toMatchObject({
      status: 'active',
      lastOperationId: 'change',
    });
    expect(await readPermanentWizardList(sheet)).toBe('druid');
    expect(await familiar.permanentlyCounting()).toEqual([true, false]);
  });

  test('a one-off racial trait replacing the trait whose prompt gave the Druid list and that is a familiar’s source: the Spell browser lists nothing, and the relationship records the one-off’s operation', async () => {
    const sheet = await addSheet(await fixture(), 'Racial trait');
    const familiar = await changes.racialTrait.prepare(sheet);
    expect(await readPermanentWizardList(sheet)).toBe('druid');
    expect(await familiar.permanentlyCounting()).toEqual([true, true]);
    await changes.racialTrait.oneOff(sheet);
    expect(await sheet.browser()).toEqual({ list: 'wizard', page: [] });
    expect(await familiar.listed()).toEqual([
      { status: 'active', available: [true, false] },
    ]);
    expect(await familiar.stored()).toMatchObject({
      status: 'active',
      lastOperationId: 'change',
    });
    expect(await readPermanentWizardList(sheet)).toBe('wizard');
    expect(await familiar.permanentlyCounting()).toEqual([true, false]);
  });

  test.each([
    ['archetype', onDruidList],
    ['racialTrait', { list: 'wizard', page: [] }],
  ] as const)(
    'the %s picker leaves the same Spell browser and relationship',
    async (kind, expected) => {
      const sheet = await addSheet(await fixture(), kind);
      const familiar = await changes[kind].prepare(sheet);
      await changes[kind].picker(sheet);
      expect(await sheet.browser()).toEqual(expected);
      expect(await familiar.listed()).toEqual([
        { status: 'active', available: [true, false] },
      ]);
      expect(await familiar.stored()).toMatchObject({
        status: 'active',
        lastOperationId: 'change',
      });
    },
  );
});

/**
 * Row (c): two Characters of one fixture prepared alike, the change made on
 * one by its kind's picker and on the other as a one-off with the same
 * rules, both under the operation id `change`. What the tail stores for
 * each, ids labelled, must be equal, and each warning acceptance that stays
 * must be the same stored row as before the change (its id and acceptance
 * time unchanged), so an acceptance deleted and written again is seen.
 */
async function compareParity(kind: keyof typeof changes) {
  const base = await fixture();
  const picked = await addSheet(base, 'Picked');
  const created = await addSheet(base, 'Created');
  const familiars = {
    picked: await changes[kind].prepare(picked),
    created: await changes[kind].prepare(created),
  };
  await acceptWarnings(picked);
  await acceptWarnings(created);
  const linkedAt = {
    picked: (await familiars.picked.stored()).activatedAt,
    created: (await familiars.created.stored()).activatedAt,
  };
  const acceptancesBefore = {
    picked: await storedAcceptances(picked),
    created: await storedAcceptances(created),
  };
  const pickedDefinition = await changes[kind].picker(picked);
  const entryId = await changes[kind].oneOff(created);
  const createdDefinition = await created.t.run(async (ctx) => {
    const row = await ctx.db.get('characterSheetEntry', entryId);
    if (!row || !('catalogEntryId' in row)) throw new Error('Missing row');
    return row.catalogEntryId;
  });
  // The two familiars were linked at different times; each keeps its
  // own.
  const after = {
    picked: labelled(
      withActivation(await storedChange(picked), linkedAt.picked),
      await labelsOf(picked, {
        companionCharacterId: familiars.picked.companionCharacterId,
        changed: pickedDefinition,
      }),
    ),
    created: labelled(
      withActivation(await storedChange(created), linkedAt.created),
      await labelsOf(created, {
        companionCharacterId: familiars.created.companionCharacterId,
        changed: createdDefinition,
      }),
    ),
  };
  // Each side is pinned by the cases of rows (a) and (b); here the
  // stale acceptance is pruned and the sheet's own one kept on both.
  expect(after.picked).toMatchObject({
    relationships: [{ status: 'active', lastOperationId: 'change' }],
    acceptedWarnings: [{ check: 'spellOrphaned' }],
    recordedChange: { sheetLastOperationId: 'change' },
  });
  expect(after.created).toEqual(after.picked);
  for (const side of [picked, created]) {
    const kept = await storedAcceptances(side);
    expect(kept.map((row) => row.check)).toEqual(['spellOrphaned']);
    for (const row of kept)
      expect(
        acceptancesBefore[side === picked ? 'picked' : 'created'],
      ).toContainEqual(row);
  }
}

/** The Character's warning acceptances as stored, ids and times included. */
const storedAcceptances = ({ t, scope }: Pick<Sheet, 't' | 'scope'>) =>
  t.run((ctx) =>
    ctx.db
      .query('acceptedWarning')
      .withIndex('by_characterId', (q) =>
        q.eq('characterId', scope.characterId),
      )
      .collect(),
  );

describe('(c) parity: a one-off stores what the picker of its kind stores', () => {
  // The Archetype's definition names one of the Character's Classes, the
  // Wizard. A one-off Archetype is bound to no Class and applies to each
  // Class its definition names, where the picker binds one; the case of two
  // Classes is pinned in "a one-off Archetype naming the Wizard and the
  // Cleric …".
  test.each(['archetype', 'racialTrait'] as const)(
    'a %s by the picker and the same rules as a one-off, under one operation id, store equal relationship rows, Spell browser rows, warning acceptances and recorded change',
    compareParity,
  );

  test.each(['classFeatureDirect', 'classFeatureGranted'] as const)(
    'a class feature making its Character count as another race (%s) by its picker and the same rules as a one-off, under one operation id, store equal relationship rows, Spell browser rows, warning acceptances and recorded change',
    compareParity,
  );
});

test('a one-off class feature’s spellcasting facts and its Grants of an Archetype (another list, replacing the bond) and of a racial trait replacing the standard trait leave the spell lists, the Spell browser and both familiars’ relationship rows as they were', async () => {
  const sheet = await addSheet(await fixture(), 'Class feature');
  const { t, owner, scope, catalog } = sheet;
  const { familiar: traitFamiliar } = await prepareRacialTraitChange(sheet);
  const bondFamiliar = await linkFamiliar(sheet, {
    grantKey: await findGrant(sheet, catalog.bond),
  });
  const grants = await t.run(async (ctx) => [
    {
      catalogEntryId: await ctx.db.insert('catalogEntry', {
        ...changingArchetype(sheet),
        detail: {
          ...changingArchetype(sheet).detail,
          casting: { spellList: { classTag: 'cleric' } },
        },
        scope: 'global',
        ruleIdentity: 'fixture-granted-archetype',
      }),
    },
    {
      catalogEntryId: await ctx.db.insert('catalogEntry', {
        ...replacingTrait(sheet),
        scope: 'global',
        ruleIdentity: 'fixture-granted-trait',
      }),
    },
  ]);
  const lists = async () => {
    const read = await owner.query(api.characterSheet.read, scope);
    return {
      spellLists: read?.calculated.spellcastings.map((row) => ({
        classEntryId: row.classEntryId,
        spellList: row.spellList,
      })),
      archetypeCastings: read?.calculated.archetypeCastings,
    };
  };
  const before = {
    lists: await lists(),
    browser: await sheet.browser(),
    trait: await traitFamiliar.stored(),
    bond: await bondFamiliar.stored(),
  };
  expect(before.browser).toEqual(onDruidList);
  expect(before.trait.lastOperationId).toBe('link');
  expect(before.bond.lastOperationId).toBe('link');
  const entryId = await owner.mutation(api.catalogCopies.createOneOff, {
    ...scope,
    operationId: 'change',
    definition: {
      name: 'Fixture granting feature',
      modifiers: [],
      sources: [],
      stacksWithItself: false,
      grants,
      detail: {
        kind: 'classFeature',
        spellcasting: {
          school: 'evo',
          grantedSpells: {
            style: 'slot',
            spells: [{ spellLevel: 1, catalogEntryId: sheet.spell }],
          },
        },
      },
    },
  });
  expect({
    lists: await lists(),
    browser: await sheet.browser(),
    trait: await traitFamiliar.stored(),
    bond: await bondFamiliar.stored(),
  }).toEqual(before);
  const entry = await t.run(async (ctx) => {
    const row = await ctx.db.get('characterSheetEntry', entryId);
    if (row?.kind !== 'classFeature') throw new Error('Missing feature row');
    return row;
  });
  // The feature counts; its racial trait Grant is on the sheet and counts
  // without replacing anything, and its Archetype Grant builds no entry.
  const resolved = (await owner.query(api.characterSheet.read, scope))
    ?.calculated.resolvedEntries;
  const counting = (catalogEntryId: Id<'catalogEntry'>) =>
    resolved
      ?.filter(
        ({ entry }) =>
          'catalogEntryId' in entry && entry.catalogEntryId === catalogEntryId,
      )
      .map(({ origin, counting }) => ({ origin, counting }));
  expect(counting(entry.catalogEntryId)).toEqual([
    { origin: 'selection', counting: true },
  ]);
  expect(grants.map(({ catalogEntryId }) => counting(catalogEntryId))).toEqual([
    [],
    [{ origin: 'grant', counting: true }],
  ]);
});

type OneOffDefinition = FunctionArgs<
  typeof api.catalogCopies.createOneOff
>['definition'];

const definition = <Detail extends OneOffDefinition['detail']>(
  kind: string,
  detail: Detail,
) => ({
  name: `Fixture ${kind}`,
  modifiers: [],
  sources: [],
  stacksWithItself: false,
  detail,
});

/** One one-off of each kind with no path to the spell lists or companion support. */
const otherKinds = {
  feat: definition('feat', { kind: 'feat' }),
  trait: definition('trait', { kind: 'trait' }),
  manual: definition('manual', { kind: 'manual' }),
  item: definition('item', { kind: 'item', consumable: false }),
  spell: definition('spell', {
    kind: 'spell',
    levels: { druid: 1 },
    school: 'evo',
  }),
  spellEffect: definition('spellEffect', {
    kind: 'spellEffect',
    defaultCasterLevel: 3,
    lastsOverOneDay: false,
  }),
  condition: definition('condition', { kind: 'condition' }),
} satisfies Record<string, OneOffDefinition>;

describe('(d) the other kinds store what the base stores', () => {
  test.each(Object.keys(otherKinds) as (keyof typeof otherKinds)[])(
    'a one-off %s stores the relationship rows, Spell browser, warning acceptances and recorded change the base’s code stores: the familiar’s operation and the Spell browser as before (for the Spell, with the row its one-off adds), only the stale acceptance pruned',
    async (kind) => {
      const sheet = await addSheet(await fixture(), kind);
      const { familiar } = await prepareRacialTraitChange(sheet);
      await acceptWarnings(sheet);
      const before = await storedChange(sheet);
      expect(before.acceptedWarnings.map((row) => row.check)).toEqual([
        'spellOrphaned',
        'fixtureStale',
      ]);
      await sheet.owner.mutation(api.catalogCopies.createOneOff, {
        ...sheet.scope,
        operationId: 'one-off',
        definition: otherKinds[kind],
      });
      const after = await storedChange(sheet);
      expect(after.relationships).toEqual(before.relationships);
      expect(await familiar.stored()).toMatchObject({
        status: 'active',
        lastOperationId: 'link',
      });
      expect(await sheet.browser()).toEqual(
        kind === 'spell'
          ? {
              list: 'druid',
              page: [
                ...onDruidList.page,
                {
                  spell: 'Fixture spell',
                  spellLevel: 1,
                  onList: true,
                  recorded: false,
                },
              ],
            }
          : onDruidList,
      );
      expect(after.acceptedWarnings).toEqual(
        before.acceptedWarnings.slice(0, 1),
      );
      expect(after.recordedChange).toEqual({
        sheetRevision: (before.recordedChange.sheetRevision ?? 0) + 1,
        sheetLastOperationId: 'one-off',
        sheetUpdatedBy: 'test|owner',
      });
    },
  );
});

describe('(f) the companion refresh limit', () => {
  /**
   * The racial trait change's Character with `count` familiars active on the
   * standard ability trait: the prepared one (with an independent source
   * too) and `count - 1` more, each on the trait alone. Linking them one by
   * one would refuse the seventeenth, so the extra rows are inserted as
   * `companionRelationships.link` stores them.
   */
  async function withActiveFamiliars(count: number) {
    const sheet = await addSheet(await fixture(), 'Limit');
    const { t, owner, scope } = sheet;
    await prepareRacialTraitChange(sheet);
    const abilityRow = (await storedRows(sheet)).entries.find(
      (entry) => entry.kind === 'racialTrait' && entry.grantKey,
    );
    if (!abilityRow) throw new Error('Missing recorded Grant');
    for (let index = 0; index < count - 1; index++) {
      const companionCharacterId = await owner.mutation(
        api.characterSheet.create,
        {
          organizationId: 'org',
          campaignId: scope.campaignId,
          name: `Active familiar ${index}`,
          kind: 'pc',
          operationId: `create-familiar-${index}`,
        },
      );
      await t.run((ctx) =>
        ctx.db.insert('companionRelationship', {
          associatedCharacterId: scope.characterId,
          companionCharacterId,
          kind: 'familiar',
          sources: [
            {
              key: 'trait',
              label: 'Racial trait',
              enabled: true,
              sheetEntryId: abilityRow._id,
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
    const relationships = (await storedChange(sheet)).relationships;
    expect(relationships.map((row) => row.status)).toEqual(
      Array.from({ length: count }, () => 'active'),
    );
    return sheet;
  }

  test('a one-off racial trait replacing the source of exactly seventeen active familiars is refused and writes nothing', async () => {
    const sheet = await withActiveFamiliars(17);
    const before = {
      rows: await storedRows(sheet),
      change: await storedChange(sheet),
    };
    await expect(changes.racialTrait.oneOff(sheet)).rejects.toThrow(
      'This Companion group is too large to change at once. Switch off the supporting sources of a Companion you no longer use, then try again.',
    );
    expect({
      rows: await storedRows(sheet),
      change: await storedChange(sheet),
    }).toEqual(before);
  });

  test('a one-off racial trait replacing the source of sixteen active familiars succeeds: the prepared one stays active on its independent source, the fifteen others are interrupted, and each records the one-off’s operation', async () => {
    const sheet = await withActiveFamiliars(16);
    await changes.racialTrait.oneOff(sheet);
    const relationships = (await storedChange(sheet)).relationships;
    expect(
      relationships.map(({ status, lastOperationId }) => ({
        status,
        lastOperationId,
      })),
    ).toEqual([
      { status: 'active', lastOperationId: 'change' },
      ...Array.from({ length: 15 }, () => ({
        status: 'interrupted',
        lastOperationId: 'change',
      })),
    ]);
  });
});

describe('the class feature: `countsAsRaces` on itself or on a racial trait it grants', () => {
  test.each([
    ['direct', 'one-off'],
    ['granted', 'one-off'],
    ['direct', 'picker'],
    ['granted', 'picker'],
  ] as const)(
    'a class feature (%s) by the %s making the Character count as the other race wakes its alternate in the current and the permanent calculation: the Spell browser’s row of the Druid list is gone, the permanent list is the Wizard’s, the standard trait counts for the familiar in neither, and the familiar’s relationship records the operation',
    async (path, by) => {
      const sheet = await addSheet(await fixture(), 'Equivalence');
      const familiar = await prepareEquivalenceChange(sheet);
      const abilityRow = (await storedRows(sheet)).entries.find(
        (entry) => entry.kind === 'racialTrait' && entry.grantKey,
      );
      if (!abilityRow) throw new Error('Missing recorded Grant');
      const change = classFeatureChange(path);
      await (by === 'picker' ? change.picker(sheet) : change.oneOff(sheet));
      expect(await sheet.browser()).toEqual({ list: 'wizard', page: [] });
      expect(await familiar.listed()).toEqual([
        { status: 'active', available: [true, false] },
      ]);
      expect(await familiar.stored()).toMatchObject({
        status: 'active',
        manuallyInterrupted: false,
        lastOperationId: 'change',
        sources: [
          {
            key: 'independent',
            label: 'Independent',
            enabled: true,
            ruleKind: 'familiar',
          },
          {
            key: 'feature',
            label: 'Feature',
            enabled: true,
            sheetEntryId: abilityRow._id,
            ruleKind: 'familiar',
          },
        ],
      });
      expect(await readPermanentWizardList(sheet)).toBe('wizard');
      expect(await familiar.permanentlyCounting()).toEqual([true, false]);
    },
  );
});

test('a one-off Archetype naming the Wizard and the Cleric, on a Wizard/Cleric, puts the Druid spell in both Classes’ Spell browsers', async () => {
  const sheet = await addSheet(await fixture(), 'Two Classes');
  const { t, owner, scope, wizard } = sheet;
  const cleric = await t.run(async (ctx) => {
    const row = (await ctx.db.query('catalogEntry').collect()).find(
      (entry) =>
        entry.characterId === scope.characterId &&
        entry.ruleIdentity === 'cleric',
    );
    if (!row) throw new Error('Missing Cleric');
    return row._id;
  });
  await owner.mutation(api.characterSheet.addClassLevel, {
    ...scope,
    classEntryId: cleric,
    operationId: 'cleric',
  });
  const clericBrowser = async () =>
    (
      await owner.query(api.characterSheetSpells.browse, {
        ...scope,
        castingClassId: cleric,
        search: 'Fixture',
        paginationOpts: { cursor: null, numItems: 10 },
      })
    ).page.map(({ spellLevel, onList }) => ({ spellLevel, onList }));
  expect(await clericBrowser()).toEqual([]);
  // The one-off's entry is bound to no Class, so the Archetype applies to
  // each Class its definition names; the picker binds one Class (here it
  // would be the Wizard) and leaves the Cleric's browser as it was.
  const archetype = changingArchetype(sheet);
  await owner.mutation(api.catalogCopies.createOneOff, {
    ...scope,
    operationId: 'change',
    definition: {
      ...archetype,
      detail: { ...archetype.detail, classEntryIds: [wizard, cleric] },
    },
  });
  expect(await sheet.browser()).toEqual(onDruidList);
  expect(await clericBrowser()).toEqual([{ spellLevel: 1, onList: true }]);
  const permanentLists = (
    await owner.query(api.characterSheet.read, scope)
  )?.permanentCalculated.spellcastings.map(({ classEntryId, spellList }) => [
    classEntryId === wizard
      ? 'wizard'
      : classEntryId === cleric
        ? 'cleric'
        : classEntryId,
    spellList.classTag,
  ]);
  expect(permanentLists).toEqual([
    ['wizard', 'druid'],
    ['cleric', 'druid'],
  ]);
});

describe('the class feature: `countsAsRaces` on a definition of each kind it grants, read by the current and the permanent calculation', () => {
  test('a one-off class feature granting a Condition that makes the Character count as the other race, a temporary effect: the current calculation wakes the alternate, so the Spell browser’s Druid row is gone and the familiar records the one-off’s operation, while the permanent calculation keeps the Druid list and the standard trait still counts for the familiar there', async () => {
    const sheet = await addSheet(await fixture(), 'Temporary equivalence');
    const familiar = await prepareEquivalenceChange(sheet);
    const abilityRow = (await storedRows(sheet)).entries.find(
      (entry) => entry.kind === 'racialTrait' && entry.grantKey,
    );
    if (!abilityRow) throw new Error('Missing recorded Grant');
    await changes.classFeatureCondition.oneOff(sheet);
    expect(await sheet.browser()).toEqual({ list: 'wizard', page: [] });
    const read = await sheet.owner.query(api.characterSheet.read, sheet.scope);
    expect(
      read?.permanentCalculated.spellcastings.find(
        (row) => row.classEntryId === sheet.wizard,
      )?.spellList.classTag,
    ).toBe('druid');
    expect(await familiar.listed()).toEqual([
      { status: 'active', available: [true, false] },
    ]);
    expect(await familiar.stored()).toMatchObject({
      status: 'active',
      manuallyInterrupted: false,
      lastOperationId: 'change',
      sources: [
        {
          key: 'independent',
          label: 'Independent',
          enabled: true,
          ruleKind: 'familiar',
        },
        {
          key: 'feature',
          label: 'Feature',
          enabled: true,
          sheetEntryId: abilityRow._id,
          ruleKind: 'familiar',
        },
      ],
    });
    expect(await familiar.permanentlyCounting()).toEqual([true, true]);
  });

  test('a class feature granting that Condition, by its picker and the same rules as a one-off, under one operation id, store equal relationship rows, Spell browser rows, warning acceptances and recorded change', () =>
    compareParity('classFeatureCondition'));

  test.each(
    (Object.keys(grantedKinds) as GrantedKind[]).map(
      (kind) =>
        [
          kind,
          grantedKinds[kind].temporary ? 'druid' : 'wizard',
          [true, grantedKinds[kind].temporary],
        ] as const,
    ),
  )(
    'a one-off class feature granting a %s that makes the Character count as the other race: the Spell browser’s Druid row is gone, the familiar records the one-off’s operation, and the permanent calculation’s list is the %s list, its familiar sources counting as %j',
    async (kind, permanentList, permanentlyCounting) => {
      const sheet = await addSheet(await fixture(), kind);
      const familiar = await prepareEquivalenceChange(sheet);
      await classFeatureChange(kind).oneOff(sheet);
      expect(await sheet.browser()).toEqual({ list: 'wizard', page: [] });
      const read = await sheet.owner.query(
        api.characterSheet.read,
        sheet.scope,
      );
      expect(
        read?.permanentCalculated.spellcastings.find(
          (row) => row.classEntryId === sheet.wizard,
        )?.spellList.classTag,
      ).toBe(permanentList);
      expect(await familiar.listed()).toEqual([
        { status: 'active', available: [true, false] },
      ]);
      expect(await familiar.stored()).toMatchObject({
        status: 'active',
        lastOperationId: 'change',
      });
      expect(await familiar.permanentlyCounting()).toEqual(permanentlyCounting);
    },
  );
});

type DirectKind = 'racialTrait' | 'archetype' | GrantedKind;

/**
 * A one-off definition of `kind` carrying `countsAsRaces` for the other race
 * itself, chosen as its own Selection: a racial trait of the Character's
 * race, an Archetype of the Wizard, or the Grant cases' definition of the
 * other kinds.
 */
function directEquivalence(sheet: Sheet, kind: DirectKind): OneOffDefinition {
  const fields = {
    name: `Equivalence ${kind}`,
    countsAsRaces: ['fixture-other-race'],
    stacksWithItself: false,
    modifiers: [],
    sources: [],
  };
  if (kind === 'racialTrait')
    return {
      ...fields,
      detail: {
        kind: 'racialTrait',
        raceEntryIds: [sheet.catalog.race],
        replaces: [],
      },
    };
  if (kind === 'archetype')
    return {
      ...fields,
      detail: {
        kind: 'archetype',
        classEntryIds: [sheet.wizard],
        replaces: [],
        adds: [],
      },
    };
  const {
    scope: _scope,
    ruleIdentity: _ruleIdentity,
    ...definition
  } = grantedKinds[kind].definition;
  return definition;
}

describe('a one-off Selection of each kind carrying `countsAsRaces` itself, read by the current and the permanent calculation', () => {
  test.each(
    (
      [
        'racialTrait',
        'archetype',
        ...(Object.keys(grantedKinds) as GrantedKind[]),
      ] satisfies DirectKind[]
    ).map((kind: DirectKind) => {
      const temporary =
        kind !== 'racialTrait' &&
        kind !== 'archetype' &&
        grantedKinds[kind].temporary;
      return [kind, temporary ? 'druid' : 'wizard', [true, temporary]] as const;
    }),
  )(
    'a one-off %s carrying `countsAsRaces` for the other race wakes its alternate in the current calculation: the Spell browser’s Druid row is gone, the standard trait stops counting for the familiar, and the relationship records the one-off’s operation; the permanent calculation’s list is the %s list, its familiar sources counting as %j',
    async (kind, permanentList, permanentlyCounting) => {
      const sheet = await addSheet(await fixture(), kind);
      const familiar = await prepareEquivalenceChange(sheet);
      await sheet.owner.mutation(api.catalogCopies.createOneOff, {
        ...sheet.scope,
        operationId: 'change',
        definition: directEquivalence(sheet, kind),
      });
      expect(await sheet.browser()).toEqual({ list: 'wizard', page: [] });
      expect(await familiar.listed()).toEqual([
        { status: 'active', available: [true, false] },
      ]);
      expect(await familiar.stored()).toMatchObject({
        status: 'active',
        lastOperationId: 'change',
      });
      expect(await readPermanentWizardList(sheet)).toBe(permanentList);
      expect(await familiar.permanentlyCounting()).toEqual(permanentlyCounting);
    },
  );
});
