/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { beforeAll, describe, expect, test } from 'vitest';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import {
  activationArgs,
  allocateReleaseIdentities,
  discover,
  prepare,
  reconcile,
  releaseFixture,
  type ReleaseTest,
} from '../tests/catalog-release-fixture';
import { expectSourcesJoinWholeList } from '../tests/catalog-choice-sources';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import type {
  ReleaseJson,
  ReleaseRow,
} from '../src/lib/catalog/release-schema';
import type { WithoutSystemFields } from 'convex/server';
import type { Doc, Id } from './_generated/dataModel';
import { api, internal } from './_generated/api';
import schema from './schema';

// sheet-read-headroom (PRD #251, LA7): release reconciliation follows a
// class's per-level features, and an Archetype's added and replaced
// features, only up to the Character's levels in that class family. A
// change or retirement at a level the Character has is found as before; one
// above it leaves the sheet unaffected until the Character levels, and the
// level-up reads the release selected then.

const modules = import.meta.glob('./**/*.ts');
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

type Fixture = Awaited<ReturnType<typeof releaseFixture>>;
type Detail = Doc<'catalogEntry'>['detail'];

const classKey = 'pf1/ReachClass';
const unchainedKey = 'pf1/ReachUnchained';
const archetypeKey = 'pf1/ReachArchetype';
/** One feature at each class level, 1 to 20. */
const featureKey = (level: number) => `pf1/ReachFeature${level}`;
const levels = Array.from({ length: 20 }, (_, index) => index + 1);
const addedKey = (level: number) => `pf1/ReachAdded${level}`;

function payload(key: string, detail: Record<string, ReleaseJson>) {
  return {
    externalKey: key,
    upstreamKey: key,
    pack: 'class-abilities',
    name: `${key} as released`,
    detail,
    description: '',
    sources: [],
    modifiers: [],
    unsupported: [],
  };
}
/** A release body of a class feature: a changed definition of `key`. */
const changedFeature = (key: string): ReleaseRow => ({
  kind: 'definition',
  key,
  payload: payload(key, { kind: 'classFeature' }),
});
/** A retirement of `key`, held for the Characters that have it. */
const retiredFeature = (key: string): ReleaseRow => ({
  kind: 'report',
  key: `retirement:${key}`,
  payload: {
    status: 'held',
    lastUsableDefinition: payload(key, { kind: 'classFeature' }),
  },
});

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
function idOf(ids: ReadonlyMap<string, Id<'catalogEntry'>>, key: string) {
  const id = ids.get(key);
  if (!id) throw new Error(`Missing ${key}`);
  return id;
}

const classFeature = { kind: 'classFeature' as const };
const classBody = (
  features: { classLevel: number; catalogEntryId: Id<'catalogEntry'> }[],
  counterpartOf?: Id<'catalogEntry'>,
) => ({
  kind: 'class' as const,
  classKind: 'base' as const,
  ...(counterpartOf ? { counterpartOf } : {}),
  hitDie: 10,
  bab: 'full' as const,
  saves: { fort: 'good' as const, ref: 'poor' as const, will: 'poor' as const },
  skillRanksPerLevel: 2,
  classSkills: [],
  featuresByLevel: features,
  picksByLevel: [],
});

/**
 * The stored 20-level class (one feature at each level), an Unchained class
 * of it with the same schedule, and an Archetype of the class that adds one
 * feature at 1st and one at 3rd level and replaces the 2nd-level feature.
 */
async function insertClass(t: ReleaseTest) {
  const features = await insertGlobals(t, [
    ...levels.map((level) => stored(featureKey(level), classFeature)),
    ...[1, 3].map((level) => stored(addedKey(level), classFeature)),
  ]);
  const schedule = levels.map((classLevel) => ({
    classLevel,
    catalogEntryId: idOf(features, featureKey(classLevel)),
  }));
  const classes = await insertGlobals(t, [
    stored(classKey, classBody(schedule)),
  ]);
  const more = await insertGlobals(t, [
    stored(unchainedKey, classBody(schedule, idOf(classes, classKey))),
    stored(archetypeKey, {
      kind: 'archetype',
      classEntryIds: [idOf(classes, classKey)],
      replaces: [
        {
          classLevel: 2,
          catalogEntryId: idOf(features, featureKey(2)),
          scope: 'whole' as const,
        },
      ],
      adds: [1, 3].map((classLevel) => ({
        classLevel,
        catalogEntryId: idOf(features, addedKey(classLevel)),
      })),
    }),
  ]);
  return new Map([...features, ...classes, ...more]);
}

/** Takes `characterId` from `from` (default 0) to `count` levels of `classEntryId` through the public writes. */
async function takeLevels(
  { owner }: Fixture,
  scope: { organizationId: string; characterId: Id<'character'> },
  {
    classEntryId,
    count,
    from = 0,
  }: { classEntryId: Id<'catalogEntry'>; count: number; from?: number },
) {
  for (let level = from + 1; level <= count; level++) {
    if (level === 1) {
      const sheet = withSheetCatalog(
        await owner.query(api.characterSheet.read, scope),
      );
      const row = sheet?.entries.find((entry) => entry.kind === 'classLevel');
      if (!row) throw new Error('Missing class level');
      await owner.mutation(api.characterSheet.editClassLevel, {
        ...scope,
        entryId: row._id,
        classEntryId,
        hpGained: 10,
        operationId: `level-${level}`,
      });
    } else
      await owner.mutation(api.characterSheet.addClassLevel, {
        ...scope,
        classEntryId,
        operationId: `level-${level}`,
      });
  }
}

/** A Character with `count` levels of the class, evaluated under release 1 of `rows`. */
async function evaluateAt(
  count: number,
  rows: ReleaseRow[],
  {
    classOf = classKey,
    archetype = false,
  }: { classOf?: string; archetype?: boolean } = {},
) {
  const fixture = await releaseFixture(modules);
  const ids = await insertClass(fixture.t);
  await takeLevels(fixture, fixture.scope, {
    classEntryId: idOf(ids, classOf),
    count,
  });
  if (archetype)
    await fixture.owner.mutation(api.characterSheet.setArchetypeSelected, {
      ...fixture.scope,
      classEntryId: idOf(ids, classOf),
      catalogEntryId: idOf(ids, archetypeKey),
      selected: true,
      operationId: 'archetype',
    });
  await prepare(fixture.t, rows);
  const runId = await discover(fixture.t);
  const evaluation = await fixture.t.query(
    internal.catalogReleaseImpact.evaluate,
    { runId, characterId: fixture.scope.characterId },
  );
  return { fixture, ids, runId, evaluation };
}

/** The changed features a result names, by their rule identities. */
function changedKeys(evaluation: {
  result: { kind: string; reasons?: string[] };
}) {
  return evaluation.result.kind === 'ready'
    ? (evaluation.result.reasons ?? []).flatMap((reason) =>
        reason.startsWith('key:') ? [reason.slice('key:'.length)] : [],
      )
    : [];
}

/**
 * The class as released, with every scheduled feature but `retired`, which
 * the release retires: a Character created after activation can take it.
 */
function releasedClassRetiring(retired: string): ReleaseRow[] {
  return [
    {
      kind: 'definition',
      key: classKey,
      payload: payload(classKey, {
        kind: 'class',
        classKind: 'base',
        tag: 'reachClass',
        hitDie: 10,
        bab: 'full',
        saves: { fort: 'good', ref: 'poor', will: 'poor' },
        skillRanksPerLevel: 2,
        classSkills: [],
        featuresByLevel: levels.map((classLevel) => ({
          classLevel,
          externalKey: featureKey(classLevel),
        })),
      }),
    },
    ...levels
      .map(featureKey)
      .map((key) =>
        key === retired ? retiredFeature(key) : changedFeature(key),
      ),
  ];
}

const everyFeatureChanged = levels.map((level) =>
  changedFeature(featureKey(level)),
);

describe('reach: a class’s scheduled features up to the Character’s levels in it', () => {
  test('a one-level dip reaches the 1st-level feature and not the 2nd’s', async () => {
    const { evaluation } = await evaluateAt(1, everyFeatureChanged);
    expect(changedKeys(evaluation)).toEqual([featureKey(1)]);
  });

  test('two levels reach the 1st- and 2nd-level features', async () => {
    const { evaluation } = await evaluateAt(2, everyFeatureChanged);
    expect(changedKeys(evaluation).sort()).toEqual(
      [featureKey(1), featureKey(2)].sort(),
    );
  });

  test('the full class at 20 reaches every scheduled feature, as before', async () => {
    const { evaluation } = await evaluateAt(20, everyFeatureChanged);
    expect(changedKeys(evaluation).sort()).toEqual(
      levels.map(featureKey).sort(),
    );
  }, 120_000);

  test('guard: a one-level dip into the 20-level class reads 4 definitions and 4 relationships, not the whole class’s 23 and 42', async () => {
    const { evaluation } = await evaluateAt(1, []);
    // The base scores, the class, its 1st-level feature and the
    // Character's own key; following the whole schedule reads 19 more.
    expect(evaluation.usage).toMatchObject({
      sheetRows: 2,
      definitions: 4,
      relationships: 4,
    });
  });

  test('an Unchained class counts its levels in its original’s family: one level reaches each 1st-level feature only', async () => {
    const { evaluation } = await evaluateAt(1, everyFeatureChanged, {
      classOf: unchainedKey,
    });
    expect(changedKeys(evaluation)).toEqual([featureKey(1)]);
  });

  test('an Archetype’s added and replaced features follow its class’s levels: at 1st level, the 1st-level addition only', async () => {
    const { evaluation } = await evaluateAt(
      1,
      [
        ...[1, 3].map((level) => changedFeature(addedKey(level))),
        changedFeature(featureKey(2)),
      ],
      { archetype: true },
    );
    expect(changedKeys(evaluation)).toEqual([addedKey(1)]);
  });

  test('an Archetype at 3rd level reaches its 3rd-level addition and the replaced 2nd-level feature', async () => {
    const { evaluation } = await evaluateAt(
      3,
      [
        ...[1, 3].map((level) => changedFeature(addedKey(level))),
        changedFeature(featureKey(2)),
      ],
      { archetype: true },
    );
    expect(changedKeys(evaluation).sort()).toEqual(
      [addedKey(1), addedKey(3), featureKey(2)].sort(),
    );
  });
});

describe('below the line counts, above it does not', () => {
  test('a change to the 2nd-level feature is found at 2nd level', async () => {
    const { evaluation, ids } = await evaluateAt(2, [
      changedFeature(featureKey(2)),
    ]);
    expect(evaluation.result).toMatchObject({
      kind: 'ready',
      hasFactsChanged: false,
      reasons: [idOf(ids, featureKey(2)), `key:${featureKey(2)}`].sort(),
    });
  });

  test('the same change at 1st level leaves the sheet unaffected and records nothing for it', async () => {
    const { evaluation, fixture, runId } = await evaluateAt(1, [
      changedFeature(featureKey(2)),
    ]);
    expect(evaluation.result).toEqual({ kind: 'unaffected' });
    await fixture.t.mutation(internal.catalogReleaseImpact.complete, {
      runId,
      characterId: fixture.scope.characterId,
      evaluation,
    });
    const work = await fixture.t.run((ctx) =>
      ctx.db
        .query('catalogImpactWork')
        .withIndex('by_runId_and_characterId', (q) =>
          q.eq('runId', runId).eq('characterId', fixture.scope.characterId),
        )
        .unique(),
    );
    expect(work).toMatchObject({ state: 'unaffected' });
    expect(work?.reasons).toBeUndefined();
    expect(work?.retainedGrantIds).toBeUndefined();
  });

  test('a retirement of the 2nd-level feature is found at 2nd level', async () => {
    const { evaluation } = await evaluateAt(2, [retiredFeature(featureKey(2))]);
    expect(evaluation.result).toMatchObject({ kind: 'ready' });
    expect(
      evaluation.result.kind === 'ready' ? evaluation.result.reasons : [],
    ).toContain(`retired:${featureKey(2)}`);
  });

  test('the same retirement at 1st level leaves the sheet unaffected', async () => {
    const { evaluation } = await evaluateAt(1, [retiredFeature(featureKey(2))]);
    expect(evaluation.result).toEqual({ kind: 'unaffected' });
  });
});

/** The sheet's row of `key` as the read shows it: name, state and reason. */
async function featureRow(
  { owner }: Fixture,
  scope: { organizationId: string; characterId: Id<'character'> },
  key: string,
) {
  const sheet = withSheetCatalog(
    await owner.query(api.characterSheet.read, scope),
  );
  if (!sheet) throw new Error('No sheet');
  const definition = sheet.catalogEntries.find(
    (row) => row.ruleIdentity === key,
  );
  const row = sheet.calculated.resolvedEntries.find(
    ({ entry }) =>
      'catalogEntryId' in entry && entry.catalogEntryId === definition?._id,
  );
  return {
    name: definition?.name,
    active: row?.entry.active,
    counting: row?.counting,
    reason: row?.reason?.kind ?? null,
  };
}

/** Reconciles the Character at 1st level under release 1 of `rows` and activates it. */
async function activateAtFirstLevel(rows: ReleaseRow[]) {
  const fixture = await releaseFixture(modules);
  const ids = await insertClass(fixture.t);
  const classId = idOf(ids, classKey);
  await takeLevels(fixture, fixture.scope, { classEntryId: classId, count: 1 });
  const artifact = await prepare(fixture.t, rows);
  const runId = await reconcile(fixture.t, fixture.scope.characterId);
  await fixture.t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(runId),
  );
  return { fixture, ids, classId, artifact, runId };
}

describe('levelling in after activation', () => {
  test('a Character reconciled at 1st level that gains 2nd level gets the 2nd-level feature as the selected release holds it', async () => {
    const { fixture, classId } = await activateAtFirstLevel([
      changedFeature(featureKey(2)),
    ]);
    await takeLevels(fixture, fixture.scope, {
      classEntryId: classId,
      count: 2,
      from: 1,
    });
    expect(await featureRow(fixture, fixture.scope, featureKey(2))).toEqual({
      name: `${featureKey(2)} as released`,
      active: true,
      counting: true,
      reason: null,
    });
  });

  test('a retired 2nd-level feature is dormant for it, as for a Character created after activation', async () => {
    const { fixture, classId } = await activateAtFirstLevel(
      releasedClassRetiring(featureKey(2)),
    );
    await takeLevels(fixture, fixture.scope, {
      classEntryId: classId,
      count: 2,
      from: 1,
    });
    const later = {
      organizationId: 'org',
      characterId: await fixture.create('Later'),
    };
    await takeLevels(fixture, later, { classEntryId: classId, count: 2 });
    const levelled = await featureRow(fixture, fixture.scope, featureKey(2));
    expect(levelled).toEqual(await featureRow(fixture, later, featureKey(2)));
    // Retired, the feature gives it no counting row.
    expect(levelled.counting ?? false).toBe(false);
  });

  test('a second release that changes the new level’s feature finds the levelled sheet', async () => {
    const { fixture, classId, artifact } = await activateAtFirstLevel([]);
    await takeLevels(fixture, fixture.scope, {
      classEntryId: classId,
      count: 2,
      from: 1,
    });
    await prepare(fixture.t, [changedFeature(featureKey(2))], 2, {
      releaseNumber: 1,
      artifactFingerprint: artifact.manifest.artifactFingerprint,
    });
    const runId = await discover(fixture.t, 2);
    const evaluation = await fixture.t.query(
      internal.catalogReleaseImpact.evaluate,
      { runId, characterId: fixture.scope.characterId },
    );
    expect(changedKeys(evaluation)).toEqual([featureKey(2)]);
  });
});

/** A release body of a base class with its schedule by external key. */
function releasedClass(
  key: string,
  {
    counterpartOf,
    schedule,
  }: { counterpartOf?: string; schedule: [number, string][] },
): ReleaseRow {
  return {
    kind: 'definition',
    key,
    payload: payload(key, {
      kind: 'class',
      classKind: 'base',
      tag: counterpartOf ? 'reachAllocatedUnchained' : 'reachAllocated',
      ...(counterpartOf ? { counterpartOf } : {}),
      hitDie: 10,
      bab: 'full',
      saves: { fort: 'good', ref: 'poor', will: 'poor' },
      skillRanksPerLevel: 2,
      classSkills: [],
      featuresByLevel: schedule.map(([classLevel, externalKey]) => ({
        classLevel,
        externalKey,
      })),
    }),
  };
}

/** The global row identity allocation stored for `key`. */
async function allocated(t: ReleaseTest, key: string) {
  const row = await t.run((ctx) =>
    ctx.db
      .query('catalogEntry')
      .withIndex('by_scope_and_ruleIdentity', (q) =>
        q.eq('scope', 'global').eq('ruleIdentity', key),
      )
      .unique(),
  );
  if (!row) throw new Error(`Missing allocated ${key}`);
  return row;
}

/** Prepares release 1 of `rows`, allocates its identities and activates it. */
async function activateAllocated(fixture: Fixture, rows: ReleaseRow[]) {
  const artifact = await prepare(fixture.t, rows);
  const allocations = await allocateReleaseIdentities(fixture.t);
  expect(allocations.flatMap((page) => page.conflicts)).toEqual([]);
  const runId = await reconcile(fixture.t, fixture.scope.characterId);
  await fixture.t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(runId),
  );
  return artifact;
}

describe('levels counted as each release counts them', () => {
  test('a level of the original and one of its Unchained version, both allocated from the release, keep a retired 2nd-level Grant of the Unchained schedule', async () => {
    const fixture = await releaseFixture(modules);
    const { t, scope } = fixture;
    const core = [
      releasedClass(classKey, {
        schedule: levels.map((level) => [level, featureKey(level)]),
      }),
      releasedClass(unchainedKey, {
        counterpartOf: classKey,
        schedule: [[2, featureKey(2)]],
      }),
    ];
    const artifact = await activateAllocated(fixture, [
      ...core,
      ...everyFeatureChanged,
    ]);
    const original = await allocated(t, classKey);
    const unchained = await allocated(t, unchainedKey);
    // Allocation stores the class without its counterpart; the release has it.
    expect(unchained.detail).not.toHaveProperty('counterpartOf');
    await takeLevels(fixture, scope, {
      classEntryId: original._id,
      count: 1,
    });
    await fixture.owner.mutation(api.characterSheet.addClassLevel, {
      ...scope,
      classEntryId: unchained._id,
      operationId: 'unchained-level',
    });
    expect(await featureRow(fixture, scope, featureKey(2))).toMatchObject({
      active: true,
      counting: true,
    });
    await prepare(
      t,
      [
        ...core,
        ...everyFeatureChanged.filter(({ key }) => key !== featureKey(2)),
        retiredFeature(featureKey(2)),
      ],
      2,
      {
        releaseNumber: 1,
        artifactFingerprint: artifact.manifest.artifactFingerprint,
      },
    );
    const runId = await discover(t, 2);
    const evaluation = await t.query(internal.catalogReleaseImpact.evaluate, {
      runId,
      characterId: scope.characterId,
    });
    expect(evaluation.result).toMatchObject({
      kind: 'ready',
      reasons: expect.arrayContaining([`retired:${featureKey(2)}`]),
    });
    expect(
      await t.mutation(internal.catalogReleaseImpact.complete, {
        runId,
        characterId: scope.characterId,
        evaluation,
      }),
    ).toBe(true);
    expect(
      await t.mutation(internal.catalogReleaseImpact.finish, { runId }),
    ).toBe(true);
    await t.mutation(
      internal.catalogReleaseActivation.activate,
      activationArgs(runId, 2),
    );
    expect(await featureRow(fixture, scope, featureKey(2))).toMatchObject({
      active: true,
      counting: true,
      reason: null,
    });
    // release-choice-parts: both classes with their schedules and the
    // retired feature, read in parts, are the whole list's.
    const joined = await expectSourcesJoinWholeList(
      fixture.owner,
      scope,
      fixture.campaignId,
    );
    expect(joined.plan.parts.map(({ kind }) => kind)).toContain('class');
    expect(joined.heldDefinitionIds).toContain(
      (await allocated(t, featureKey(2)))._id,
    );
  });

  test('an Archetype of the original on its allocated Unchained version finds a change to its 1st-level addition', async () => {
    const fixture = await releaseFixture(modules);
    const { t, scope } = fixture;
    // An original whose Archetypes apply to its Unchained version.
    const original = 'pf1/24b0LaabeAlUx5gN';
    const unchainedVersion = 'pf1/ReachAllocatedUnchained';
    const archetype = 'pf1/ReachAllocatedArchetype';
    const power = 'pf1/ReachAllocatedPower';
    const core: ReleaseRow[] = [
      releasedClass(original, { schedule: [] }),
      releasedClass(unchainedVersion, {
        counterpartOf: original,
        schedule: [],
      }),
      {
        kind: 'definition',
        key: archetype,
        payload: payload(archetype, {
          kind: 'archetype',
          classKeys: [original],
          replaces: [],
          adds: [{ classLevel: 1, externalKey: power }],
        }),
      },
    ];
    const artifact = await activateAllocated(fixture, [
      ...core,
      changedFeature(power),
    ]);
    const classEntryId = (await allocated(t, unchainedVersion))._id;
    await takeLevels(fixture, scope, { classEntryId, count: 1 });
    await fixture.owner.mutation(api.characterSheet.setArchetypeSelected, {
      ...scope,
      classEntryId,
      catalogEntryId: (await allocated(t, archetype))._id,
      selected: true,
      operationId: 'original-archetype',
    });
    expect(await featureRow(fixture, scope, power)).toMatchObject({
      active: true,
      counting: true,
    });
    // release-choice-parts: the Archetype with the features it adds, read
    // in parts, is the whole list's.
    const joined = await expectSourcesJoinWholeList(
      fixture.owner,
      scope,
      fixture.campaignId,
    );
    expect(joined.plan.parts.map(({ kind }) => kind)).toContain('archetype');
    await prepare(
      t,
      [
        ...core,
        {
          kind: 'definition',
          key: power,
          payload: {
            ...payload(power, { kind: 'classFeature' }),
            name: 'Updated power',
          },
        },
      ],
      2,
      {
        releaseNumber: 1,
        artifactFingerprint: artifact.manifest.artifactFingerprint,
      },
    );
    const runId = await discover(t, 2);
    const evaluation = await t.query(internal.catalogReleaseImpact.evaluate, {
      runId,
      characterId: scope.characterId,
    });
    expect(evaluation.result).toMatchObject({ kind: 'ready' });
    expect(changedKeys(evaluation)).toEqual([power]);
  });
});

test('a schedule row above the level is skipped, not its target: an Archetype that also grants its 3rd-level addition at 1st level finds a change to it', async () => {
  const fixture = await releaseFixture(modules);
  const ids = await insertClass(fixture.t);
  const classEntryId = idOf(ids, classKey);
  const archetypeId = idOf(ids, archetypeKey);
  await fixture.t.run((ctx) =>
    ctx.db.patch('catalogEntry', archetypeId, {
      grants: [{ catalogEntryId: idOf(ids, addedKey(3)) }],
    }),
  );
  await takeLevels(fixture, fixture.scope, { classEntryId, count: 1 });
  await fixture.owner.mutation(api.characterSheet.setArchetypeSelected, {
    ...fixture.scope,
    classEntryId,
    catalogEntryId: archetypeId,
    selected: true,
    operationId: 'archetype',
  });
  expect(await featureRow(fixture, fixture.scope, addedKey(3))).toMatchObject({
    active: true,
    counting: true,
  });
  await prepare(fixture.t, [changedFeature(addedKey(3))]);
  const runId = await discover(fixture.t);
  const evaluation = await fixture.t.query(
    internal.catalogReleaseImpact.evaluate,
    { runId, characterId: fixture.scope.characterId },
  );
  expect(changedKeys(evaluation)).toEqual([addedKey(3)]);
});
