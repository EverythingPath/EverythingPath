/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { beforeAll, describe, expect, test } from 'vitest';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import {
  discover,
  prepare,
  releaseFixture,
  type ReleaseTest,
} from '../tests/catalog-release-fixture';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import type {
  ReleaseJson,
  ReleaseRow,
} from '../src/lib/catalog/release-schema';
import type { FunctionReturnType, WithoutSystemFields } from 'convex/server';
import type { Doc, Id } from './_generated/dataModel';
import { api, internal } from './_generated/api';
import schema from './schema';

// sheet-limit-usage (PRD #251, LA7): the reconciliation's `usage` returns,
// for each per-definition and per-Spell limit, the operand its guard
// compared and the key that reached it, and a definition or Spell over the
// limit still fails the evaluation with the same message and no `usage`.

const modules = import.meta.glob('./**/*.ts');
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

type Fixture = Awaited<ReturnType<typeof releaseFixture>>;
type Detail = Doc<'catalogEntry'>['detail'];

const keys = {
  class: 'pf1/LimitClass',
  archetype: 'pf1/LimitArchetype',
  domain: 'pf1/LimitDomain',
  talents: 'pf1/LimitTalents',
  race: 'pf1/LimitRace',
  feat: 'pf1/LimitFeat',
  option: 'pf1/LimitOption',
};
const numbered = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => `pf1/${prefix}${index}`);

/** A release body of `detail` with `modifiers`, as the importer writes one. */
function payload<Body extends Record<string, ReleaseJson>>(
  key: string,
  detail: Body,
  modifiers: { target: string; bonusType: string; value: number }[] = [],
) {
  return {
    externalKey: key,
    upstreamKey: key,
    pack: 'feats',
    name: key,
    detail,
    description: '',
    sources: [],
    modifiers,
    unsupported: [],
  };
}
const definitionRow = (
  key: string,
  detail: Record<string, ReleaseJson>,
  modifiers?: { target: string; bonusType: string; value: number }[],
): ReleaseRow => ({
  kind: 'definition',
  key,
  payload: payload(key, detail, modifiers),
});

/** A stored global definition of `detail`, named by its rule identity. */
function stored<StoredDetail extends Detail>(
  key: string,
  detail: StoredDetail,
) {
  return {
    scope: 'global' as const,
    name: key,
    ruleIdentity: key,
    stacksWithItself: false,
    sources: [],
    modifiers: [],
    detail,
  };
}
/** Inserts the stored definitions; their ids by rule identity. */
async function insertGlobals<
  Entry extends WithoutSystemFields<Doc<'catalogEntry'>> & {
    ruleIdentity: string;
  },
>(t: ReleaseTest, entries: readonly Entry[]) {
  const inserted = await t.run(async (ctx) => {
    const pairs: [string, Id<'catalogEntry'>][] = [];
    for (const entry of entries)
      pairs.push([
        entry.ruleIdentity,
        await ctx.db.insert('catalogEntry', entry),
      ]);
    return pairs;
  });
  return new Map(inserted);
}
function idOf(ids: Map<string, Id<'catalogEntry'>>, key: string) {
  const id = ids.get(key);
  if (!id) throw new Error(`Missing ${key}`);
  return id;
}

const classFeature = { kind: 'classFeature' as const };
const classProgression = {
  hitDie: 10,
  bab: 'full' as const,
  saves: { fort: 'good' as const, ref: 'poor' as const, will: 'poor' as const },
  skillRanksPerLevel: 2,
  classSkills: [],
};
/** The stored base class, its 1st-level features given by stored id. */
const storedClass = (features: Id<'catalogEntry'>[]) => ({
  kind: 'class' as const,
  classKind: 'base' as const,
  ...classProgression,
  featuresByLevel: features.map((catalogEntryId) => ({
    classLevel: 1,
    catalogEntryId,
  })),
  picksByLevel: [],
});

/** Puts the Character's first class level in `classEntryId`. */
async function takeClass(
  { owner, scope }: Fixture,
  classEntryId: Id<'catalogEntry'>,
) {
  const sheet = withSheetCatalog(
    await owner.query(api.characterSheet.read, scope),
  );
  const level = sheet?.entries.find((row) => row.kind === 'classLevel');
  if (!level) throw new Error('Missing class level');
  await owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: level._id,
    classEntryId,
    hpGained: 10,
    operationId: 'class',
  });
}

/**
 * Prepares release 1 from `rows`, starts its reconciliation, lets `build`
 * write the sheet through the public functions (each write marks the
 * Character for the run), and evaluates it.
 */
async function evaluateAfter(
  fixture: Fixture,
  rows: ReleaseRow[],
  build: () => Promise<void>,
) {
  const { t, scope } = fixture;
  await prepare(t, rows);
  const runId = await t.mutation(internal.catalogReleaseImpact.start, {
    releaseNumber: 1,
  });
  await build();
  return t.query(internal.catalogReleaseImpact.evaluate, {
    runId,
    characterId: scope.characterId,
  });
}

/** The evaluation's `usage`; a failed one has none. */
function usageOf<Usage>(evaluation: { usage?: Usage; result: unknown }) {
  if (!evaluation.usage)
    throw new Error(`No usage: ${JSON.stringify(evaluation.result)}`);
  return evaluation.usage;
}

/** A Feat whose release body has `count` Modifiers, on the sheet. */
async function evaluateFeatModifiers(fixture: Fixture, count: number) {
  const ids = await insertGlobals(fixture.t, [
    stored(keys.feat, { kind: 'feat', featTypes: [], repeatable: 'no' }),
  ]);
  return evaluateAfter(
    fixture,
    [
      definitionRow(
        keys.feat,
        { kind: 'feat', featTypes: [], repeatable: 'no' },
        Array.from({ length: count }, () => ({
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 1,
        })),
      ),
    ],
    async () => {
      await fixture.owner.mutation(api.characterSheet.selectEntry, {
        ...fixture.scope,
        catalogEntryId: idOf(ids, keys.feat),
        operationId: 'feat',
      });
    },
  );
}

/** A class whose release body has `count` 1st-level features, on the sheet. */
async function evaluateClassFeatures(count: number) {
  const fixture = await releaseFixture(modules);
  const features = numbered('LimitFeature', count);
  const ids = await insertGlobals(fixture.t, [
    ...features.map((key) => stored(key, classFeature)),
    stored(keys.class, storedClass([])),
  ]);
  return evaluateAfter(
    fixture,
    [
      definitionRow(keys.class, {
        kind: 'class',
        classKind: 'base',
        tag: 'limitClass',
        ...classProgression,
        featuresByLevel: features.map((externalKey) => ({
          classLevel: 1,
          externalKey,
        })),
      }),
    ],
    () => takeClass(fixture, idOf(ids, keys.class)),
  );
}

/**
 * option-power-rows: an option (a class feature the stored class gives at
 * 1st level) whose release body gives `count` powers as Grant rows, each at
 * class level 1, on the sheet.
 */
async function evaluateOptionGrants(count: number) {
  const fixture = await releaseFixture(modules);
  const powers = numbered('LimitPower', count);
  const globals = await insertGlobals(fixture.t, [
    ...powers.map((key) => stored(key, classFeature)),
    stored(keys.option, classFeature),
  ]);
  const ids = await insertGlobals(fixture.t, [
    stored(keys.class, storedClass([idOf(globals, keys.option)])),
  ]);
  return evaluateAfter(
    fixture,
    [
      {
        kind: 'definition',
        key: keys.option,
        payload: {
          ...payload(keys.option, { kind: 'classFeature' }),
          grants: powers.map((externalKey) => ({ externalKey, classLevel: 1 })),
        },
      },
    ],
    () => takeClass(fixture, idOf(ids, keys.class)),
  );
}

describe('definitionRows: each guard reports the operand it compared, with its definition', () => {
  test('a class’s 3 features: { count: 3, key: the class }', async () => {
    const evaluation = await evaluateClassFeatures(3);
    expect(usageOf(evaluation).definitionRows).toEqual({
      count: 3,
      key: keys.class,
    });
  });

  test('an archetype’s class and 4 added features: { count: 5, key: the archetype }', async () => {
    const fixture = await releaseFixture(modules);
    const features = numbered('LimitAdded', 4);
    const globals = await insertGlobals(fixture.t, [
      ...features.map((key) => stored(key, classFeature)),
      stored(keys.class, storedClass([])),
    ]);
    const classId = idOf(globals, keys.class);
    const ids = await insertGlobals(fixture.t, [
      stored(keys.archetype, {
        kind: 'archetype',
        classEntryIds: [classId],
        replaces: [],
        adds: [],
      }),
    ]);
    const evaluation = await evaluateAfter(
      fixture,
      [
        definitionRow(keys.archetype, {
          kind: 'archetype',
          classKeys: [keys.class],
          replaces: [],
          adds: features.map((externalKey) => ({
            classLevel: 1,
            externalKey,
          })),
        }),
      ],
      async () => {
        await takeClass(fixture, classId);
        await fixture.owner.mutation(api.characterSheet.setArchetypeSelected, {
          ...fixture.scope,
          classEntryId: classId,
          catalogEntryId: idOf(ids, keys.archetype),
          selected: true,
          operationId: 'archetype',
        });
      },
    );
    expect(usageOf(evaluation).definitionRows).toEqual({
      count: 5,
      key: keys.archetype,
    });
  });

  test('a domain’s 6 Granted Spells: { count: 6, key: the domain }', async () => {
    const fixture = await releaseFixture(modules);
    const spells = numbered('LimitGranted', 6);
    const globals = await insertGlobals(fixture.t, [
      ...spells.map((key) =>
        stored(key, {
          kind: 'spell',
          levels: { cleric: 1 },
          school: 'evocation',
        }),
      ),
      stored(keys.domain, classFeature),
    ]);
    const ids = await insertGlobals(fixture.t, [
      stored(keys.class, storedClass([idOf(globals, keys.domain)])),
    ]);
    const evaluation = await evaluateAfter(
      fixture,
      [
        definitionRow(keys.domain, {
          kind: 'classFeature',
          spellcasting: {
            optionKind: 'domain',
            extraSlot: 'domain',
            grantedSpells: {
              style: 'slot',
              spells: spells.map((spellKey, index) => ({
                spellLevel: index + 1,
                spellKey,
              })),
            },
          },
        }),
      ],
      () => takeClass(fixture, idOf(ids, keys.class)),
    );
    expect(usageOf(evaluation).definitionRows).toEqual({
      count: 6,
      key: keys.domain,
    });
  });

  test('a talent prompt’s 7 pool members: { count: 7, key: the feature }', async () => {
    const fixture = await releaseFixture(modules);
    const members = numbered('LimitMember', 7);
    const globals = await insertGlobals(fixture.t, [
      ...members.map((key) =>
        stored(key, { kind: 'feat', featTypes: [], repeatable: 'no' }),
      ),
      stored(keys.talents, classFeature),
    ]);
    const ids = await insertGlobals(fixture.t, [
      stored(keys.class, storedClass([idOf(globals, keys.talents)])),
    ]);
    const evaluation = await evaluateAfter(
      fixture,
      [
        definitionRow(keys.talents, {
          kind: 'classFeature',
          picksByLevel: [
            {
              kind: 'pool',
              classLevel: 1,
              list: 'limit-talent',
              count: 1,
              members,
            },
          ],
        }),
      ],
      () => takeClass(fixture, idOf(ids, keys.class)),
    );
    expect(usageOf(evaluation).definitionRows).toEqual({
      count: 7,
      key: keys.talents,
    });
  });

  test('a race’s 8 Racial Traits: { count: 8, key: the race }', async () => {
    const fixture = await releaseFixture(modules);
    const traits = numbered('LimitTrait', 8);
    const ids = await insertGlobals(fixture.t, [
      ...traits.map((key) =>
        stored(key, { kind: 'racialTrait', raceEntryIds: [], replaces: [] }),
      ),
      stored(keys.race, { kind: 'race', racialTraits: [], racialHitDice: 0 }),
    ]);
    const evaluation = await evaluateAfter(
      fixture,
      [
        definitionRow(keys.race, {
          kind: 'race',
          racialHitDice: 0,
          creatureTypes: ['humanoid'],
          creatureSubtypes: [],
          racialTraits: traits,
        }),
      ],
      async () => {
        await fixture.owner.mutation(api.characterSheet.selectRace, {
          ...fixture.scope,
          catalogEntryId: idOf(ids, keys.race),
          operationId: 'race',
        });
      },
    );
    expect(usageOf(evaluation).definitionRows).toEqual({
      count: 8,
      key: keys.race,
    });
  });

  test('a Feat’s 9 Modifiers: { count: 9, key: the Feat }', async () => {
    const evaluation = await evaluateFeatModifiers(
      await releaseFixture(modules),
      9,
    );
    expect(usageOf(evaluation).definitionRows).toEqual({
      count: 9,
      key: keys.feat,
    });
  });

  test('an option’s 10 Grant rows: { count: 10, key: the option }', async () => {
    const evaluation = await evaluateOptionGrants(10);
    expect(usageOf(evaluation).definitionRows).toEqual({
      count: 10,
      key: 'pf1/LimitOption',
    });
  });
});

describe('definitionRows at its limit, 128', () => {
  test('a class with 128 features evaluates with { count: 128, key: the class }', async () => {
    const evaluation = await evaluateClassFeatures(128);
    expect(evaluation.result.kind).not.toBe('failed');
    expect(usageOf(evaluation).definitionRows).toEqual({
      count: 128,
      key: 'pf1/LimitClass',
    });
  });

  test('a class with 129 features fails the evaluation as at the base, with no usage', async () => {
    const evaluation = await evaluateClassFeatures(129);
    expect(evaluation.result).toEqual({
      kind: 'failed',
      error: 'Candidate features exceed 128 for pf1/LimitClass',
    });
    expect(evaluation.usage).toBeUndefined();
  });

  test('an option with 129 Grant rows fails the evaluation with the Grant guard’s message, with no usage', async () => {
    const evaluation = await evaluateOptionGrants(129);
    expect(evaluation.result).toEqual({
      kind: 'failed',
      error: 'Candidate grants exceed definition row limit for pf1/LimitOption',
    });
    expect(evaluation.usage).toBeUndefined();
  });
});

const listSpells = numbered('LimitListed', 3);
const spellDetail = (levels: Record<string, number>) => ({
  kind: 'spell' as const,
  levels,
  grantedLevels: {},
  school: 'evocation',
  subschools: [],
  descriptors: [],
});

/**
 * A Wizard whose browser holds private copies of `browsedCount` changed
 * Spells (one index row per casting class of the fixture's catalog, 12, for
 * each), on a release whose Wizard list has 3 changed Spells; the first
 * Spell's index rows are grown to `indexRows` when given. Then evaluated.
 */
async function evaluateBrowsedSpells({
  browsedCount = 1,
  indexRows,
}: { browsedCount?: number; indexRows?: number } = {}) {
  const browsed = numbered('LimitBrowsed', browsedCount);
  const [firstBrowsed] = browsed;
  if (!firstBrowsed) throw new Error('Missing browsed Spell');
  const fixture = await releaseFixture(modules);
  const { t, owner, scope } = fixture;
  const sheet = withSheetCatalog(
    await owner.query(api.characterSheet.read, scope),
  );
  const wizard = sheet?.catalogEntries.find(
    (row) => row.detail.kind === 'class' && row.ruleIdentity === 'wizard',
  );
  if (!wizard) throw new Error('Missing wizard');
  await takeClass(fixture, wizard._id);
  await prepare(t, [
    ...listSpells.map((key) => ({
      kind: 'definition' as const,
      key,
      payload: { ...payload(key, spellDetail({ wizard: 1 })), pack: 'spells' },
    })),
    ...browsed.map((key) => ({
      kind: 'definition' as const,
      key,
      payload: { ...payload(key, spellDetail({ cleric: 2 })), pack: 'spells' },
    })),
  ]);
  const runId = await discover(t);
  await owner.mutation(internal.characterSheetSpells.installPreparedCatalog, {
    ...scope,
    spells: browsed.map((key) => ({
      ...payload(key, spellDetail({ cleric: 1 })),
      pack: 'spells',
    })),
    operationId: 'browsed-import',
  });
  if (indexRows !== undefined)
    await t.run(async (ctx) => {
      const rows = await ctx.db
        .query('spellCatalogIndex')
        .withIndex('by_characterId_and_ruleIdentity', (q) =>
          q
            .eq('characterId', scope.characterId)
            .eq('ruleIdentity', firstBrowsed),
        )
        .collect();
      const [first] = rows;
      if (!first) throw new Error('Missing index row');
      const { _id, _creationTime, ...row } = first;
      for (let count = rows.length; count < indexRows; count++)
        await ctx.db.insert('spellCatalogIndex', row);
    });
  await owner.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    scores: { strength: 12 },
    operationId: 'mark',
  });
  const evaluation = await t.query(internal.catalogReleaseImpact.evaluate, {
    runId,
    characterId: scope.characterId,
  });
  return { evaluation, characterKey: `character:${scope.characterId}` };
}

describe('the Spell guards report the operands they compared, with their keys', () => {
  test('one changed Spell in the browser and a list of 3 changed Spells', async () => {
    const { evaluation } = await evaluateBrowsedSpells();
    const usage = usageOf(evaluation);
    expect({
      spellReferenceScan: usage.spellReferenceScan,
      listedSpellReasons: usage.listedSpellReasons,
      spellReferenceRows: usage.spellReferenceRows,
    }).toEqual({
      spellReferenceScan: 1,
      listedSpellReasons: {
        liveSpells: 1,
        list: { count: 3, key: 'casting:wizard' },
      },
      // One browser row per casting class of the fixture's catalog.
      spellReferenceRows: { count: 12, key: 'pf1/LimitBrowsed0' },
    });
  });

  /** Whether the result names the Character's own key, standing for the rest. */
  const namesCharacter = (
    result: FunctionReturnType<
      typeof internal.catalogReleaseImpact.evaluate
    >['result'],
    characterKey: string,
  ) => result.kind === 'ready' && result.reasons.includes(characterKey);

  test('32 live changed Spells: all are checked, liveSpells is 32 and the Character’s key is not named', async () => {
    const { evaluation, characterKey } = await evaluateBrowsedSpells({
      browsedCount: 32,
    });
    const usage = usageOf(evaluation);
    expect([
      usage.spellReferenceScan,
      usage.listedSpellReasons.liveSpells,
    ]).toEqual([32, 32]);
    expect(namesCharacter(evaluation.result, characterKey)).toBe(false);
  });

  test('33 live changed Spells: the 33rd is not checked, liveSpells is 32 and the Character’s key stands for the rest', async () => {
    const { evaluation, characterKey } = await evaluateBrowsedSpells({
      browsedCount: 33,
    });
    const usage = usageOf(evaluation);
    expect([
      usage.spellReferenceScan,
      usage.listedSpellReasons.liveSpells,
    ]).toEqual([33, 32]);
    expect(namesCharacter(evaluation.result, characterKey)).toBe(true);
  });
});

describe('spellReferenceRows at its limit, 128', () => {
  test('a Spell with 128 browser rows on the Character evaluates with { count: 128, key: the Spell }', async () => {
    const { evaluation } = await evaluateBrowsedSpells({ indexRows: 128 });
    expect(evaluation.result.kind).not.toBe('failed');
    expect(usageOf(evaluation).spellReferenceRows).toEqual({
      count: 128,
      key: 'pf1/LimitBrowsed0',
    });
  });

  test('a Spell with 129 browser rows fails the evaluation as at the base, with no usage', async () => {
    const { evaluation } = await evaluateBrowsedSpells({ indexRows: 129 });
    expect(evaluation.result).toEqual({
      kind: 'failed',
      error:
        'Spell pf1/LimitBrowsed0 exceeds the 128-row casting-reference limit',
    });
    expect(evaluation.usage).toBeUndefined();
  });
});
