// @vitest-environment edge-runtime
// Refresh at most 16 companions whose facts depend on the character before
// or after a change. Merely attributing a change to an inactive link is free.
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { readCharacterSheetData } from './lib/characterSheetData';
import { loadLinkedInputContext } from './lib/characterSheetLinkedInputReader';
import { readCompanionProjectionSupport } from './lib/companionRelationships';

import { sheetCampaign } from '../tests/sheet-campaign';
import { calculateMilitiaCharacterFacts } from './lib/militiaCharacterFacts';
import { holdScheduledFunctions } from '../tests/catalog-copy-turns';

holdScheduledFunctions();

const modules = import.meta.glob('./**/*.ts');
const createTest = () => convexTest(schema, modules);

/** The Companions linked in the running case, for the fresh-facts check. */
let linkedInCase: {
  t: ReturnType<typeof createTest>;
  companionCharacterId: Id<'character'>;
}[] = [];
beforeEach(() => {
  linkedInCase = [];
});
// The stored side is the live facts row each
// refresh writes; the fresh side is the product's own fact calculation
// (`calculateMilitiaCharacterFacts`, which that refresh runs), read now.
afterEach(async () => {
  for (const { t, companionCharacterId } of linkedInCase) {
    const { stored, fresh } = await t.run(async (ctx) => {
      const character = await ctx.db.get('character', companionCharacterId);
      if (!character) throw new Error('Missing Companion');
      return {
        stored: (
          await ctx.db
            .query('catalogCharacterFacts')
            .withIndex('by_characterId', (q) =>
              q.eq('characterId', companionCharacterId),
            )
            .unique()
        )?.facts,
        fresh: await calculateMilitiaCharacterFacts(ctx, character),
      };
    });
    expect(stored).toEqual(fresh);
  }
});
const tooLarge =
  'This Companion group is too large to change at once. Switch off the supporting sources of a Companion you no longer use, then try again.';

/**
 * A Character with two Druid Class Levels, the fixture race and its
 * alternate Racial Trait selected, and another race to switch to.
 */
async function fixture() {
  const t = createTest();
  const { owner, campaignId } = await sheetCampaign(t, {
    name: 'Refresh count',
    namespace: 'refresh-count',
    demo: true,
    players: [],
  });
  const scope = {
    organizationId: 'org',
    campaignId,
    characterId: await owner.mutation(api.characterSheet.create, {
      organizationId: 'org',
      campaignId,
      name: 'Associated fixture',
      kind: 'pc',
      operationId: 'create-associated',
    }),
  };
  const catalog = await t.run(async (ctx) => {
    const selected = await ctx.db.insert('catalogEntry', {
      ...race('Selected race'),
      scope: 'global',
      ruleIdentity: 'fixture-selected-race',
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
    const other = await ctx.db.insert('catalogEntry', {
      ...race('Other race'),
      scope: 'global',
      ruleIdentity: 'fixture-other-race',
    });
    const druid = await ctx.db.insert('catalogEntry', {
      characterId: scope.characterId,
      scope: 'character',
      name: 'druid',
      ruleIdentity: 'druid',
      sources: [{ book: 'Pathfinder RPG Core Rulebook', pages: '51–54' }],
      modifiers: [],
      stacksWithItself: false,
      detail: {
        kind: 'class',
        classKind: 'base',
        hitDie: 8,
        bab: 'threeQuarters',
        saves: { fort: 'good', ref: 'poor', will: 'good' },
        skillRanksPerLevel: 2,
        classSkills: [],
        featuresByLevel: [],
        picksByLevel: [],
      },
    });
    return { selected, alternate, other, druid };
  });
  const firstLevel = (await entries(t, scope.characterId)).find(
    (entry) => entry.kind === 'classLevel',
  );
  if (!firstLevel) throw new Error('Missing Class Level');
  await owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: firstLevel._id,
    classEntryId: catalog.druid,
    hpGained: 8,
    operationId: 'druid-1',
  });
  const druidLevel = await owner.mutation(api.characterSheet.addClassLevel, {
    ...scope,
    classEntryId: catalog.druid,
    operationId: 'druid-2',
  });
  await owner.mutation(api.characterSheet.selectRace, {
    ...scope,
    catalogEntryId: catalog.selected,
    operationId: 'select-race',
  });
  await owner.mutation(api.characterSheet.setRacialTraitSelected, {
    ...scope,
    catalogEntryId: catalog.alternate,
    selected: true,
    operationId: 'alternate',
  });
  const alternateRow = (await entries(t, scope.characterId)).find(
    (entry) =>
      entry.kind === 'racialTrait' &&
      entry.catalogEntryId === catalog.alternate,
  );
  if (!alternateRow) throw new Error('Missing alternate row');
  return {
    t,
    owner,
    scope,
    catalog,
    druidLevel,
    alternateRow: alternateRow._id,
  };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

const race = (name: string) => ({
  name,
  modifiers: [],
  stacksWithItself: false,
  sources: [],
  detail: { kind: 'race' as const, racialTraits: [] },
});

function entries(
  t: ReturnType<typeof createTest>,
  characterId: Id<'character'>,
) {
  return t.run((ctx) =>
    ctx.db
      .query('characterSheetEntry')
      .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
      .collect(),
  );
}

const wolfProgression = {
  species: 'wolf' as const,
  hpGained: 0,
  skillRanks: {},
  abilityIncreases: [],
  advancementChoice: 'species' as const,
  keep: false,
};

type Link = {
  companionCharacterId: Id<'character'>;
  relationshipId: Id<'companionRelationship'>;
};

/**
 * Links `count` familiars, each supported only by the alternate Racial
 * Trait, then switches that source off, so each is interrupted with no
 * counting source.
 */
async function linkDisabledFamiliars(sheet: Fixture, count: number) {
  const links: Link[] = [];
  for (let index = 0; index < count; index++) {
    const link = await linkCompanion(sheet, {
      name: `Familiar ${index}`,
      kind: 'familiar',
      source: { key: 'trait', label: 'Racial trait' },
      sheetEntryId: sheet.alternateRow,
    });
    await sheet.owner.mutation(api.companionRelationships.setSourceEnabled, {
      relationshipId: link.relationshipId,
      sourceKey: 'trait',
      enabled: false,
      operationId: `disable-${index}`,
    });
    links.push(link);
  }
  return links;
}

/**
 * Links `count` animal companions supported by the second Druid Class
 * Level, each a wolf the Druid's levels advance unless `progression` is
 * false: `active`; `manual`, interrupted by hand with its source still
 * counting, after saving a Druid level `fallback` when one is given;
 * `disabled`, its source switched off.
 */
async function linkWolves(
  sheet: Fixture,
  {
    count,
    state,
    progression = true,
    fallback,
  }: {
    count: number;
    state: 'active' | 'manual' | 'disabled';
    progression?: boolean;
    fallback?: number;
  },
) {
  const links: Link[] = [];
  for (let index = 0; index < count; index++) {
    const link = await linkCompanion(sheet, {
      name: `Wolf ${state} ${index}`,
      kind: 'animalCompanion',
      source: { key: 'bond', label: 'Nature bond' },
      sheetEntryId: sheet.druidLevel,
    });
    if (progression)
      await sheet.owner.mutation(api.characterSheet.setCompanionProgression, {
        characterId: link.companionCharacterId,
        operationId: `wolf-${state}-${index}`,
        progression: wolfProgression,
      });
    if (fallback !== undefined)
      await sheet.owner.mutation(api.characterSheetLinkedInputs.saveFallback, {
        characterId: link.companionCharacterId,
        relationshipId: link.relationshipId,
        input: { kind: 'classLevels', classRuleIdentity: 'druid' },
        value: fallback,
        operationId: `fallback-${state}-${index}`,
      });
    if (state === 'manual')
      await sheet.owner.mutation(api.companionRelationships.interrupt, {
        relationshipId: link.relationshipId,
        operationId: `interrupt-${index}`,
      });
    if (state === 'disabled')
      await sheet.owner.mutation(api.companionRelationships.setSourceEnabled, {
        relationshipId: link.relationshipId,
        sourceKey: 'bond',
        enabled: false,
        operationId: `disable-${state}-${index}`,
      });
    links.push(link);
  }
  return links;
}

async function linkCompanion(
  sheet: Fixture,
  {
    name,
    kind,
    source,
    sheetEntryId,
  }: {
    name: string;
    kind: 'familiar' | 'animalCompanion';
    source: { key: string; label: string };
    sheetEntryId: Id<'characterSheetEntry'>;
  },
): Promise<Link> {
  const companionCharacterId = await sheet.owner.mutation(
    api.characterSheet.create,
    {
      organizationId: 'org',
      campaignId: sheet.scope.campaignId,
      name,
      kind: kind === 'familiar' ? 'pc' : 'npc',
      operationId: `create-${name}`,
    },
  );
  const relationshipId = await sheet.owner.mutation(
    api.companionRelationships.link,
    {
      associatedCharacterId: sheet.scope.characterId,
      companionCharacterId,
      kind,
      sources: [{ ...source, enabled: true, sheetEntryId }],
      operationId: `link-${name}`,
    },
  );
  linkedInCase.push({ t: sheet.t, companionCharacterId });
  return { companionCharacterId, relationshipId };
}

// Seed the surrounding readers directly. Calling link for each one would
// refresh the whole group repeatedly and reject the seventeenth link.
async function seedCompanions(
  sheet: Fixture,
  count: number,
  state: 'active' | 'manual',
) {
  for (let index = 0; index < count; index++) {
    const companionCharacterId = await sheet.owner.mutation(
      api.characterSheet.create,
      {
        organizationId: 'org',
        campaignId: sheet.scope.campaignId,
        name: `Seeded ${index}`,
        kind: 'npc',
        operationId: `create-seeded-${index}`,
      },
    );
    await sheet.t.run((ctx) =>
      ctx.db.insert('companionRelationship', {
        associatedCharacterId: sheet.scope.characterId,
        companionCharacterId,
        kind: 'animalCompanion',
        sources: druidBond(sheet, true),
        status: state === 'active' ? 'active' : 'interrupted',
        manuallyInterrupted: state === 'manual',
        activatedAt: index,
        lastOperationId: `seed-${index}`,
      }),
    );
  }
}

const relationshipRows = (sheet: Fixture) =>
  sheet.t.run((ctx) => ctx.db.query('companionRelationship').collect());

/** Each Companion's stored Character, and its live facts row. */
const companionRecords = (sheet: Fixture, links: Link[]) =>
  sheet.t.run((ctx) =>
    Promise.all(
      links.map(async ({ companionCharacterId }) => ({
        character: await ctx.db.get('character', companionCharacterId),
        facts: await ctx.db
          .query('catalogCharacterFacts')
          .withIndex('by_characterId', (q) =>
            q.eq('characterId', companionCharacterId),
          )
          .unique(),
      })),
    ),
  );

const sheetFacts = async (sheet: Fixture, links: Link[]) =>
  (await companionRecords(sheet, links)).map(
    ({ character }) => character?.sheetPermanentFacts,
  );

/** Everything a refused change must leave as it was. */
const snapshot = async (sheet: Fixture) => ({
  entries: await entries(sheet.t, sheet.scope.characterId),
  relationships: await relationshipRows(sheet),
  character: await sheet.t.run((ctx) =>
    ctx.db.get('character', sheet.scope.characterId),
  ),
});

/** The relationship rows of `links`, by relationship id, in link order. */
async function rowsOf(sheet: Fixture, links: Link[]) {
  const rows = await relationshipRows(sheet);
  return links.map(({ relationshipId }) => {
    const row = rows.find((item) => item._id === relationshipId);
    if (!row) throw new Error('Missing relationship');
    return row;
  });
}

/** Familiar source as stored: the alternate Racial Trait, switched off. */
const disabledTrait = (sheet: Fixture) => [
  {
    key: 'trait',
    label: 'Racial trait',
    enabled: false,
    sheetEntryId: sheet.alternateRow,
    ruleKind: 'familiar',
  },
];
/** Wolf source as stored: the second Druid Class Level. */
const druidBond = (sheet: Fixture, enabled: boolean) => [
  {
    key: 'bond',
    label: 'Nature bond',
    enabled,
    sheetEntryId: sheet.druidLevel,
    ruleKind: 'druidCompanion' as const,
  },
];

/**
 * The rows after a change: each row before it, with the literal status,
 * sources, manual flag and operation given.
 */
function expectRows(
  after: Awaited<ReturnType<typeof rowsOf>>,
  before: Awaited<ReturnType<typeof rowsOf>>,
  expected: {
    status: 'active' | 'interrupted';
    sources: unknown[];
    manuallyInterrupted: boolean;
    lastOperationId: string;
  },
) {
  expect(after).toEqual(
    before.map((row) => ({
      _id: row._id,
      _creationTime: row._creationTime,
      associatedCharacterId: row.associatedCharacterId,
      companionCharacterId: row.companionCharacterId,
      kind: row.kind,
      activatedAt: row.activatedAt,
      ...expected,
    })),
  );
}

/** Permanent facts of a wolf the Druid's two levels advance. */
const wolfOfDruidTwo = {
  actualHitDice: 4,
  level: 1,
  racialHitDice: 0,
  strength: 10,
  dexterity: 10,
  constitution: 10,
  intelligence: 10,
  wisdom: 10,
  charisma: 10,
};
const wolfOfDruidThree = { ...wolfOfDruidTwo, strength: 11, dexterity: 11 };
const unsupportedWolf = {
  ...wolfOfDruidTwo,
  actualHitDice: null,
  unresolvedAbilities: ['strength', 'dexterity', 'constitution'],
};

const dropDruidLevel = (sheet: Fixture) =>
  sheet.owner.mutation(api.characterSheet.deleteClassLevel, {
    ...sheet.scope,
    entryId: sheet.druidLevel,
    operationId: 'drop-level',
  });

const addDruidLevel = (sheet: Fixture) =>
  sheet.owner.mutation(api.characterSheet.addClassLevel, {
    ...sheet.scope,
    classEntryId: sheet.catalog.druid,
    operationId: 'add-level',
  });

const switchRace = (sheet: Fixture) =>
  sheet.owner.mutation(api.characterSheet.selectRace, {
    ...sheet.scope,
    catalogEntryId: sheet.catalog.other,
    operationId: 'switch-away',
  });

const changes = {
  'racial-trait picker': {
    operationId: 'deselect',
    run: (sheet: Fixture) =>
      sheet.owner.mutation(api.characterSheet.setRacialTraitSelected, {
        ...sheet.scope,
        catalogEntryId: sheet.catalog.alternate,
        selected: false,
        operationId: 'deselect',
      }),
  },
  'race picker': {
    operationId: 'switch-away',
    run: switchRace,
  },
  'one-off race': {
    operationId: 'one-off-race',
    run: (sheet: Fixture) =>
      sheet.owner.mutation(api.catalogCopies.createOneOff, {
        ...sheet.scope,
        operationId: 'one-off-race',
        definition: race('One-off race'),
      }),
  },
} as const;

describe('(a) attribution alone does not count', () => {
  test.each(
    (['racial-trait picker', 'race picker', 'one-off race'] as const).flatMap(
      (path) => [16, 17].map((count) => [path, count] as const),
    ),
  )(
    'the %s, taking away the Racial Trait source of %i familiars that are interrupted with that source switched off, succeeds, attributes each link to it, leaves each interrupted and rewrites no facts',
    async (path, count) => {
      const sheet = await fixture();
      const links = await linkDisabledFamiliars(sheet, count);
      const before = await rowsOf(sheet, links);
      const records = await companionRecords(sheet, links);
      await changes[path].run(sheet);
      if (path === 'one-off race' && count === 17)
        await changes[path].run(sheet);
      expectRows(await rowsOf(sheet, links), before, {
        status: 'interrupted',
        sources: disabledTrait(sheet),
        manuallyInterrupted: false,
        lastOperationId: changes[path].operationId,
      });
      expect(await companionRecords(sheet, links)).toEqual(records);
    },
    60000,
  );
});

describe('readers after the change count', () => {
  test('a third Druid level with 16 active wolves succeeds and refreshes each', async () => {
    const sheet = await fixture();
    const links = await linkWolves(sheet, { count: 16, state: 'active' });
    expect(await sheetFacts(sheet, links)).toEqual(
      links.map(() => wolfOfDruidTwo),
    );
    await addDruidLevel(sheet);
    expect(
      (await rowsOf(sheet, links)).map(
        ({ status, sources, lastOperationId }) => ({
          status,
          sources,
          lastOperationId,
        }),
      ),
    ).toEqual(
      links.map((_, index) => ({
        status: 'active',
        sources: [
          {
            key: 'bond',
            label: 'Nature bond',
            enabled: true,
            sheetEntryId: sheet.druidLevel,
            ruleKind: 'druidCompanion',
          },
        ],
        lastOperationId: `link-Wolf active ${index}`,
      })),
    );
    expect(await sheetFacts(sheet, links)).toEqual(
      links.map(() => wolfOfDruidThree),
    );
  }, 60000);

  test('a third Druid level with 17 active companions is refused and writes nothing', async () => {
    const sheet = await fixture();
    await seedCompanions(sheet, 17, 'active');
    const before = await snapshot(sheet);
    await expect(addDruidLevel(sheet)).rejects.toThrow(tooLarge);
    expect(await snapshot(sheet)).toEqual(before);
  }, 60000);

  // `companionRelationships.interrupt` gives the reconciliation no
  // before-state, so only their status after it counts the other sixteen.
  test('interrupting one of 17 active companions by hand, the other sixteen staying active, is refused and writes nothing', async () => {
    const sheet = await fixture();
    await seedCompanions(sheet, 17, 'active');
    const [first] = await relationshipRows(sheet);
    if (!first) throw new Error('Missing relationship');
    const before = await snapshot(sheet);
    await expect(
      sheet.owner.mutation(api.companionRelationships.interrupt, {
        relationshipId: first._id,
        operationId: 'interrupt-one',
      }),
    ).rejects.toThrow(tooLarge);
    expect(await snapshot(sheet)).toEqual(before);
  }, 60000);
});

describe('readers before the change count', () => {
  test('dropping the last counting source of a wolf interrupted by hand refreshes it: its saved fallback no longer advances it', async () => {
    const sheet = await fixture();
    const links = await linkWolves(sheet, {
      count: 1,
      state: 'manual',
      fallback: 3,
    });
    const before = await rowsOf(sheet, links);
    // The fallback of three Druid levels advances the interrupted wolf
    // while its source counts.
    expect(await sheetFacts(sheet, links)).toEqual([wolfOfDruidThree]);
    await dropDruidLevel(sheet);
    expectRows(await rowsOf(sheet, links), before, {
      status: 'interrupted',
      sources: druidBond(sheet, true),
      manuallyInterrupted: true,
      lastOperationId: 'drop-level',
    });
    expect(await sheetFacts(sheet, links)).toEqual([unsupportedWolf]);
  }, 60000);

  test('dropping the last counting source of 16 companions interrupted by hand succeeds and attributes each', async () => {
    const sheet = await fixture();
    const links = await linkWolves(sheet, {
      count: 16,
      state: 'manual',
      progression: false,
    });
    const before = await rowsOf(sheet, links);
    await dropDruidLevel(sheet);
    expectRows(await rowsOf(sheet, links), before, {
      status: 'interrupted',
      sources: druidBond(sheet, true),
      manuallyInterrupted: true,
      lastOperationId: 'drop-level',
    });
  }, 60000);

  test('dropping the last counting source of 17 companions interrupted by hand is refused and writes nothing', async () => {
    const sheet = await fixture();
    await seedCompanions(sheet, 17, 'manual');
    const before = await snapshot(sheet);
    await expect(dropDruidLevel(sheet)).rejects.toThrow(tooLarge);
    expect(await snapshot(sheet)).toEqual(before);
  }, 60000);
});

describe('mixed links', () => {
  test('dropping the Druid level of 10 active wolves and 10 wolves with their source switched off succeeds: the active ones are refreshed, the others attributed only', async () => {
    const sheet = await fixture();
    const active = await linkWolves(sheet, { count: 10, state: 'active' });
    const disabled = await linkWolves(sheet, { count: 10, state: 'disabled' });
    const before = {
      active: await rowsOf(sheet, active),
      disabled: await rowsOf(sheet, disabled),
    };
    const disabledRecords = await companionRecords(sheet, disabled);
    expect(await sheetFacts(sheet, active)).toEqual(
      active.map(() => wolfOfDruidTwo),
    );
    expect(await sheetFacts(sheet, disabled)).toEqual(
      disabled.map(() => unsupportedWolf),
    );
    await dropDruidLevel(sheet);
    expectRows(await rowsOf(sheet, active), before.active, {
      status: 'interrupted',
      sources: druidBond(sheet, true),
      manuallyInterrupted: false,
      lastOperationId: 'drop-level',
    });
    expect(await sheetFacts(sheet, active)).toEqual(
      active.map(() => unsupportedWolf),
    );
    expectRows(await rowsOf(sheet, disabled), before.disabled, {
      status: 'interrupted',
      sources: druidBond(sheet, false),
      manuallyInterrupted: false,
      lastOperationId: 'drop-level',
    });
    expect(await companionRecords(sheet, disabled)).toEqual(disabledRecords);
  }, 60000);
});

describe('a caller’s write is what the caller wrote in this call', () => {
  test('a campaign Racial Trait edit reconciling each sheet under one operation succeeds beside one active link above the Character and 16 interrupted links whose source is off, attributes the 16 and rewrites none of their Companions', async () => {
    const sheet = await fixture();
    await sheet.t.run((ctx) =>
      ctx.db.patch('catalogEntry', sheet.catalog.alternate, {
        scope: 'campaign',
        campaignId: sheet.scope.campaignId,
      }),
    );
    const upstream = await sheet.owner.mutation(api.characterSheet.create, {
      organizationId: 'org',
      campaignId: sheet.scope.campaignId,
      name: 'Upstream fixture',
      kind: 'pc',
      operationId: 'create-upstream',
    });
    const upstreamLink = await sheet.owner.mutation(
      api.companionRelationships.link,
      {
        associatedCharacterId: upstream,
        companionCharacterId: sheet.scope.characterId,
        kind: 'cohort',
        sources: [{ key: 'main', label: 'Leadership', enabled: true }],
        operationId: 'link-upstream',
      },
    );
    linkedInCase.push({
      t: sheet.t,
      companionCharacterId: sheet.scope.characterId,
    });
    const links = await linkDisabledFamiliars(sheet, 16);
    const before = await rowsOf(sheet, links);
    // The edit records a change on every campaign sheet, the familiars' own
    // included, so their facts, not their sheet revisions, show no refresh.
    const facts = async () =>
      (await companionRecords(sheet, links)).map(({ character, facts }) => ({
        sheetPermanentFacts: character?.sheetPermanentFacts,
        live: facts,
      }));
    const factsBefore = await facts();
    await sheet.owner.mutation(api.catalogCopies.editDefinition, {
      ...sheet.scope,
      catalogEntryId: sheet.catalog.alternate,
      detail: {
        kind: 'racialTrait',
        raceEntryIds: [sheet.catalog.other],
        replaces: [],
      },
      operationId: 'campaign-edit',
    });
    expectRows(await rowsOf(sheet, links), before, {
      status: 'interrupted',
      sources: disabledTrait(sheet),
      manuallyInterrupted: false,
      lastOperationId: 'campaign-edit',
    });
    expect(
      (await relationshipRows(sheet)).find((row) => row._id === upstreamLink),
    ).toMatchObject({ status: 'active', lastOperationId: 'link-upstream' });
    expect(await facts()).toEqual(factsBefore);
  }, 60000);

  // Each direct writer of a relationship row has that row's Companion
  // refreshed without a before-state. `setSourceAllocation` is covered by
  // `characterSheetCompanionAllocation.integration.test.ts` ("allocation
  // edits persist across devices, attribute the latest change and refresh
  // militia facts").
  test('link refreshes the linked wolf', async () => {
    const sheet = await fixture();
    const companionCharacterId = await sheet.owner.mutation(
      api.characterSheet.create,
      {
        organizationId: 'org',
        campaignId: sheet.scope.campaignId,
        name: 'Wolf to link',
        kind: 'npc',
        operationId: 'create-wolf',
      },
    );
    await sheet.owner.mutation(api.characterSheet.setCompanionProgression, {
      characterId: companionCharacterId,
      operationId: 'wolf',
      progression: wolfProgression,
    });
    expect(
      (
        await sheet.t.run((ctx) =>
          ctx.db.get('character', companionCharacterId),
        )
      )?.sheetPermanentFacts,
    ).toEqual(unsupportedWolf);
    const relationshipId = await sheet.owner.mutation(
      api.companionRelationships.link,
      {
        associatedCharacterId: sheet.scope.characterId,
        companionCharacterId,
        kind: 'animalCompanion',
        sources: [
          {
            key: 'bond',
            label: 'Nature bond',
            enabled: true,
            sheetEntryId: sheet.druidLevel,
          },
        ],
        operationId: 'link-wolf',
      },
    );
    linkedInCase.push({ t: sheet.t, companionCharacterId });
    expect(
      await sheetFacts(sheet, [{ companionCharacterId, relationshipId }]),
    ).toEqual([wolfOfDruidTwo]);
  }, 60000);

  test('replace refreshes the replaced wolf: its saved fallback no longer advances it', async () => {
    const sheet = await fixture();
    const links = await linkWolves(sheet, {
      count: 1,
      state: 'manual',
      fallback: 3,
    });
    const [link] = links;
    if (!link) throw new Error('Missing link');
    expect(await sheetFacts(sheet, links)).toEqual([wolfOfDruidThree]);
    const replacement = await sheet.owner.mutation(api.characterSheet.create, {
      organizationId: 'org',
      campaignId: sheet.scope.campaignId,
      name: 'Replacement',
      kind: 'npc',
      operationId: 'create-replacement',
    });
    linkedInCase.push({ t: sheet.t, companionCharacterId: replacement });
    await sheet.owner.mutation(api.companionRelationships.replace, {
      relationshipId: link.relationshipId,
      companionCharacterId: replacement,
      operationId: 'replace-wolf',
    });
    expect(await rowsOf(sheet, links)).toMatchObject([
      { status: 'replaced', lastOperationId: 'replace-wolf' },
    ]);
    expect(await sheetFacts(sheet, links)).toEqual([unsupportedWolf]);
  }, 60000);

  test('interrupt refreshes the interrupted wolf', async () => {
    const sheet = await fixture();
    const links = await linkWolves(sheet, { count: 1, state: 'active' });
    const [link] = links;
    if (!link) throw new Error('Missing link');
    expect(await sheetFacts(sheet, links)).toEqual([wolfOfDruidTwo]);
    await sheet.owner.mutation(api.companionRelationships.interrupt, {
      relationshipId: link.relationshipId,
      operationId: 'interrupt-wolf',
    });
    expect(await sheetFacts(sheet, links)).toEqual([unsupportedWolf]);
  }, 60000);

  test('restore refreshes the restored wolf', async () => {
    const sheet = await fixture();
    const links = await linkWolves(sheet, { count: 1, state: 'manual' });
    const [link] = links;
    if (!link) throw new Error('Missing link');
    expect(await sheetFacts(sheet, links)).toEqual([unsupportedWolf]);
    await sheet.owner.mutation(api.companionRelationships.restore, {
      relationshipId: link.relationshipId,
      operationId: 'restore-wolf',
    });
    expect(await sheetFacts(sheet, links)).toEqual([wolfOfDruidTwo]);
  }, 60000);

  test('switching off the last source of a wolf interrupted by hand refreshes it: its saved fallback no longer advances it', async () => {
    const sheet = await fixture();
    const links = await linkWolves(sheet, {
      count: 1,
      state: 'manual',
      fallback: 3,
    });
    const [link] = links;
    if (!link) throw new Error('Missing link');
    expect(await sheetFacts(sheet, links)).toEqual([wolfOfDruidThree]);
    await sheet.owner.mutation(api.companionRelationships.setSourceEnabled, {
      relationshipId: link.relationshipId,
      sourceKey: 'bond',
      enabled: false,
      operationId: 'switch-off',
    });
    expect(await rowsOf(sheet, links)).toMatchObject([
      {
        status: 'interrupted',
        sources: druidBond(sheet, false),
        lastOperationId: 'switch-off',
      },
    ]);
    expect(await sheetFacts(sheet, links)).toEqual([unsupportedWolf]);
  }, 60000);

  test('adding a counting source to a wolf whose source is off refreshes it', async () => {
    const sheet = await fixture();
    const links = await linkWolves(sheet, { count: 1, state: 'disabled' });
    const [link] = links;
    if (!link) throw new Error('Missing link');
    expect(await sheetFacts(sheet, links)).toEqual([unsupportedWolf]);
    await sheet.owner.mutation(api.companionRelationships.addSource, {
      relationshipId: link.relationshipId,
      source: {
        key: 'second-bond',
        label: 'Second bond',
        enabled: true,
        sheetEntryId: sheet.druidLevel,
      },
      operationId: 'add-source',
    });
    expect(await sheetFacts(sheet, links)).toEqual([wolfOfDruidTwo]);
  }, 60000);
});

/**
 * A wolf interrupted by hand whose one source, the selected race's standard
 * Racial Trait, counts only in the permanent calculation: a short Spell
 * Effect lets the Character count as the other race, whose alternate trait
 * then replaces the standard one in the current calculation only.
 */
async function permanentOnlySource(sheet: Fixture) {
  const replacement = await sheet.t.run(async (ctx) => {
    const standard = await ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Standard trait',
      ruleIdentity: 'fixture-standard',
      stacksWithItself: false,
      modifiers: [],
      sources: [],
      detail: {
        kind: 'racialTrait',
        raceEntryIds: [sheet.catalog.selected],
        replaces: [],
      },
    });
    await ctx.db.patch('catalogEntry', sheet.catalog.selected, {
      detail: { kind: 'race', racialTraits: [standard] },
    });
    return ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Temporary replacement',
      ruleIdentity: 'fixture-replacement',
      stacksWithItself: false,
      modifiers: [],
      sources: [],
      detail: {
        kind: 'racialTrait',
        raceEntryIds: [sheet.catalog.other],
        replaces: [standard],
      },
    });
  });
  const read = await sheet.owner.query(api.characterSheet.read, sheet.scope);
  const grant = read?.calculated.resolvedEntries.find(
    ({ entry }) =>
      entry.kind === 'racialTrait' &&
      'grantKey' in entry &&
      entry.grantKey?.entry === 'fixture-standard',
  )?.entry;
  if (!grant || !('grantKey' in grant) || !grant.grantKey)
    throw new Error('Missing standard Grant');
  const grantKey = grant.grantKey;
  const companionCharacterId = await sheet.owner.mutation(
    api.characterSheet.create,
    {
      organizationId: 'org',
      campaignId: sheet.scope.campaignId,
      name: 'Standard wolf',
      kind: 'npc',
      operationId: 'create-standard-wolf',
    },
  );
  const relationshipId = await sheet.owner.mutation(
    api.companionRelationships.link,
    {
      associatedCharacterId: sheet.scope.characterId,
      companionCharacterId,
      kind: 'animalCompanion',
      sources: [
        { key: 'standard', label: 'Standard trait', enabled: true, grantKey },
      ],
      operationId: 'link-standard-wolf',
    },
  );
  linkedInCase.push({ t: sheet.t, companionCharacterId });
  await sheet.owner.mutation(api.characterSheet.setCompanionProgression, {
    characterId: companionCharacterId,
    operationId: 'standard-wolf',
    progression: wolfProgression,
  });
  await sheet.owner.mutation(api.characterSheetLinkedInputs.saveFallback, {
    characterId: companionCharacterId,
    relationshipId,
    input: { kind: 'classLevels', classRuleIdentity: 'druid' },
    value: 3,
    operationId: 'standard-fallback',
  });
  await sheet.owner.mutation(api.companionRelationships.interrupt, {
    relationshipId,
    operationId: 'standard-interrupt',
  });
  const effect = await sheet.owner.mutation(
    api.characterSheet.createSheetEntry,
    {
      ...sheet.scope,
      name: 'Temporary eligibility',
      modifiers: [],
      detail: {
        kind: 'spellEffect',
        lastsOverOneDay: false,
        defaultCasterLevel: 1,
      },
      operationId: 'temporary-effect',
    },
  );
  await sheet.t.run(async (ctx) => {
    const entry = await ctx.db.get('characterSheetEntry', effect);
    if (entry?.kind !== 'spellEffect') throw new Error('Missing Spell Effect');
    await ctx.db.patch('catalogEntry', entry.catalogEntryId, {
      countsAsRaces: ['fixture-other-race'],
    });
  });
  await sheet.owner.mutation(api.characterSheet.setRacialTraitSelected, {
    ...sheet.scope,
    catalogEntryId: replacement,
    selected: true,
    operationId: 'temporary-trait',
  });
  return { companionCharacterId, relationshipId };
}

describe('reading is by what a Companion’s facts read', () => {
  test('the race picker taking away the source a wolf interrupted by hand counts only permanently refreshes it: its saved fallback no longer advances it', async () => {
    const sheet = await fixture();
    const link = await permanentOnlySource(sheet);
    const links = [link];
    const read = () =>
      sheet.owner.query(api.characterSheet.read, {
        characterId: link.companionCharacterId,
      });
    expect((await read())?.calculated.hitDice).toBeNull();
    expect((await read())?.permanentCalculated.hitDice).toBe(4);
    expect(await sheetFacts(sheet, links)).toEqual([wolfOfDruidThree]);
    await switchRace(sheet);
    expect(await sheetFacts(sheet, links)).toEqual([unsupportedWolf]);
  }, 60000);

  test('the race picker taking away the source 17 wolves interrupted by hand count only permanently is refused and writes nothing', async () => {
    const sheet = await fixture();
    const link = await permanentOnlySource(sheet);
    const links = [link];
    const [linked] = await rowsOf(sheet, links);
    if (!linked) throw new Error('Missing relationship');
    // Sixteen more such links, stored as the first is; linking them would
    // refuse the seventeenth while the trait still counts currently.
    for (let index = 0; index < 16; index++) {
      const companionCharacterId = await sheet.owner.mutation(
        api.characterSheet.create,
        {
          organizationId: 'org',
          campaignId: sheet.scope.campaignId,
          name: `Seeded standard wolf ${index}`,
          kind: 'npc',
          operationId: `create-seeded-standard-${index}`,
        },
      );
      await sheet.t.run((ctx) =>
        ctx.db.insert('companionRelationship', {
          associatedCharacterId: sheet.scope.characterId,
          companionCharacterId,
          kind: 'animalCompanion',
          sources: linked.sources,
          status: 'interrupted',
          manuallyInterrupted: true,
          activatedAt: index,
          lastOperationId: `seed-standard-${index}`,
        }),
      );
    }
    const before = await snapshot(sheet);
    await expect(switchRace(sheet)).rejects.toThrow(tooLarge);
    expect(await snapshot(sheet)).toEqual(before);
  }, 60000);
  test('the permanent support the before-state and the reconciliation read equals the support the fact reader builds for the permanent projection', async () => {
    const sheet = await fixture();
    const [wolf] = await linkWolves(sheet, { count: 1, state: 'active' });
    if (!wolf) throw new Error('Missing link');
    const compare = (relationshipId: Id<'companionRelationship'>) =>
      sheet.t.run(async (ctx) => {
        const character = await ctx.db.get(
          'character',
          sheet.scope.characterId,
        );
        const relationship = await ctx.db.get(
          'companionRelationship',
          relationshipId,
        );
        if (!character || !relationship) throw new Error('Missing rows');
        const associated = await readCharacterSheetData(ctx, character);
        if (!associated) throw new Error('Missing sheet');
        const context = await loadLinkedInputContext(ctx, {
          scope: { sheet: associated, relationship, saved: [] },
          projection: 'permanent',
          readEndpoint: async (id) => {
            const endpoint = await ctx.db.get('character', id);
            return {
              accessible: true,
              sheet: endpoint
                ? await readCharacterSheetData(ctx, endpoint)
                : null,
            };
          },
        });
        const supports = readCompanionProjectionSupport(associated);
        expect(supports.permanent).toEqual(context.support);
        return supports.current.countingEntries.size ===
          supports.permanent.countingEntries.size &&
          [...supports.current.countingEntries].every((entry) =>
            supports.permanent.countingEntries.has(entry),
          )
          ? 'same'
          : 'differ';
      });
    // Without a short effect the two projections count the same entries.
    expect(await compare(wolf.relationshipId)).toBe('same');
    const standard = await permanentOnlySource(sheet);
    // With it, the standard trait counts only permanently.
    expect(await compare(standard.relationshipId)).toBe('differ');
  }, 60000);
});

/**
 * A wolf link interrupted with its one source switched off, beside `active`
 * active companions on the second Druid Class Level. The interrupted link
 * is made first, so linking the active ones never counts it. Returns the
 * interrupted link.
 */
async function ownRowBeside(sheet: Fixture, active: number) {
  const [target] = await linkWolves(sheet, {
    count: 1,
    state: 'disabled',
    progression: false,
  });
  if (!target) throw new Error('Missing link');
  await seedCompanions(sheet, active, 'active');
  return target;
}

/** Each writer's write to a link with every source off before and after it. */
const ownRowWrites = {
  interrupt: (sheet: Fixture, relationshipId: Id<'companionRelationship'>) =>
    sheet.owner.mutation(api.companionRelationships.interrupt, {
      relationshipId,
      operationId: 'own-row',
    }),
  setSourceEnabled: (
    sheet: Fixture,
    relationshipId: Id<'companionRelationship'>,
  ) =>
    sheet.owner.mutation(api.companionRelationships.setSourceEnabled, {
      relationshipId,
      sourceKey: 'bond',
      enabled: false,
      operationId: 'own-row',
    }),
  addSource: (sheet: Fixture, relationshipId: Id<'companionRelationship'>) =>
    sheet.owner.mutation(api.companionRelationships.addSource, {
      relationshipId,
      source: {
        key: 'second-bond',
        label: 'Second bond',
        enabled: false,
        sheetEntryId: sheet.druidLevel,
      },
      operationId: 'own-row',
    }),
  setSourceAllocation: (
    sheet: Fixture,
    relationshipId: Id<'companionRelationship'>,
  ) =>
    sheet.owner.mutation(api.companionRelationships.setSourceAllocation, {
      relationshipId,
      sourceKey: 'bond',
      levels: null,
      operationId: 'own-row',
    }),
};
const ownRowWriters = Object.keys(
  ownRowWrites,
) as (keyof typeof ownRowWrites)[];

// `restore` makes no such write: it refuses a link with no available
// supporting source (`validateLink`).
describe('a writer’s own row counts where nothing else does', () => {
  test.each(ownRowWriters)(
    '%s on a link interrupted with every source off, beside 16 active companions, is refused and writes nothing',
    async (writer) => {
      const sheet = await fixture();
      const target = await ownRowBeside(sheet, 16);
      const before = await snapshot(sheet);
      await expect(
        ownRowWrites[writer](sheet, target.relationshipId),
      ).rejects.toThrow(tooLarge);
      expect(await snapshot(sheet)).toEqual(before);
    },
    60000,
  );

  test.each(ownRowWriters)(
    '%s on a disabled link beside 15 readers succeeds at the limit',
    async (writer) => {
      const sheet = await fixture();
      const target = await ownRowBeside(sheet, 15);
      const before = await rowsOf(sheet, [target]);
      await ownRowWrites[writer](sheet, target.relationshipId);
      expectRows(await rowsOf(sheet, [target]), before, {
        status: 'interrupted',
        sources:
          writer === 'addSource'
            ? [
                ...druidBond(sheet, false),
                {
                  key: 'second-bond',
                  label: 'Second bond',
                  enabled: false,
                  sheetEntryId: sheet.druidLevel,
                  ruleKind: 'druidCompanion',
                },
              ]
            : druidBond(sheet, false),
        manuallyInterrupted: writer === 'interrupt',
        lastOperationId: 'own-row',
      });
    },
    60000,
  );
});
