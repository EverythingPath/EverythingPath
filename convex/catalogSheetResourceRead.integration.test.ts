// @vitest-environment edge-runtime
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import {
  activationArgs,
  allocateReleaseIdentities,
  discover,
  impactAdapter,
  prepare,
  releaseFixture,
  type ReleaseTest,
} from '../tests/catalog-release-fixture';
import {
  observePaginatedPages,
  refuseRepeatedPaginatedQueries,
} from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import { runCatalogReleaseImpactCommand } from '../scripts/catalog/release-impact-command';
import castingTables from '../scripts/catalog/reviewed-casting-tables.json';
import { defaultCastingTables } from '../src/lib/character-sheet-casting-tables';
import { catalogReleaseLimits } from '../src/lib/catalog/release-limits';
import { catalogRuntimeCompatibility } from '../src/lib/catalog/runtime-compatibility';
import type {
  ReleaseJson,
  ReleaseRow,
} from '../src/lib/catalog/release-schema';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { representativeClassCatalog } from './lib/representativeClassCatalog';

// sheet-resource-read-narrow (PRD #251, LA7): a sheet's reconciliation reads
// the casting tables alone, of the release and of its base, so its read does
// not grow with the release's resources; prepare discovery checks every
// resource row in pages of at most `resourceRows`.

const modules = import.meta.glob('./**/*.ts');
// A stopped clock: each document's creation time is in the bytes the
// reconciliation reads, so `candidateReadBytes` is the same on every run.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-07T00:00:00Z'));
});
afterAll(() => vi.useRealTimers());
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

type Fixture = Awaited<ReturnType<typeof releaseFixture>>;

/** The reviewed casting tables with a 1st-level wizard getting 7 slots. */
function changedCastingTables() {
  const tables = structuredClone(castingTables);
  const firstRow = tables.tables['prepared-full'].rows[0];
  if (!firstRow) throw new Error('Missing casting table row');
  firstRow.spellsPerDay[1] = 7;
  return tables;
}

function castingRow(definitions: unknown): ReleaseRow {
  return {
    kind: 'resource',
    key: 'builtin:casting-tables',
    payload: {
      definitions: definitions as ReleaseJson,
      sourceFingerprint: 'a'.repeat(64),
      compatibility: catalogRuntimeCompatibility,
    },
  };
}

/** A companion feature resource as `catalog:release build` writes an imported one. */
function companionFeature(
  key: string,
  extra: Record<string, ReleaseJson> = {},
): ReleaseRow {
  return {
    kind: 'resource',
    key,
    payload: {
      externalKey: key,
      upstreamKey: key,
      pack: 'class-abilities',
      name: key,
      detail: {
        kind: 'companionFeature',
        tag: 'shareSpells',
        associations: [],
      },
      description: '<p>Fixture.</p>',
      sources: [{ book: 'Fixture book', pages: '1' }],
      modifiers: [],
      unsupported: [],
      ...extra,
    },
  };
}

/** `count` accepted resource rows no sheet reads, keyed after the built-ins. */
function companionFeatures(count: number, extra?: Record<string, ReleaseJson>) {
  return Array.from({ length: count }, (_, index) =>
    companionFeature(
      `pf1/fixture-feature-${String(index).padStart(2, '0')}`,
      extra,
    ),
  );
}

/** Makes the fixture's Character a 1st-level wizard (CRB p. 77). */
async function makeWizard({ owner, scope }: Fixture) {
  const sheet = withSheetCatalog(
    await owner.query(api.characterSheet.read, scope),
  );
  const wizard = sheet?.catalogEntries.find(
    (row) => row.detail.kind === 'class' && row.ruleIdentity === 'wizard',
  );
  const level = sheet?.entries.find((row) => row.kind === 'classLevel');
  if (!wizard || !level) throw new Error('Missing fixture class');
  await owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: level._id,
    classEntryId: wizard._id,
    hpGained: 5,
    operationId: 'wizard',
  });
}

/**
 * A 2nd-level wizard (CRB p. 77) with a cat familiar (CRB p. 82) linked
 * through the first wizard level's arcane bond.
 */
async function wizardWithCat({ t, owner, create, scope }: Fixture) {
  const wizardId = scope.characterId;
  const definition = representativeClassCatalog.find(
    (row) => row.ruleIdentity === 'wizard',
  );
  if (!definition) throw new Error('Representative Wizard unavailable');
  const wizardClassId = await t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      ...definition,
      scope: 'character',
      characterId: wizardId,
    }),
  );
  const firstLevel = (
    await owner.query(api.characterSheet.read, { characterId: wizardId })
  )?.entries.find((row) => row.kind === 'classLevel');
  if (!firstLevel) throw new Error('Missing wizard level');
  await owner.mutation(api.characterSheet.editClassLevel, {
    characterId: wizardId,
    entryId: firstLevel._id,
    classEntryId: wizardClassId,
    hpGained: 6,
    operationId: 'wizard-one',
  });
  await owner.mutation(api.characterSheet.addClassLevel, {
    characterId: wizardId,
    classEntryId: wizardClassId,
    operationId: 'wizard-two',
  });
  const catId = await create('Cat');
  const creatureLevel = (
    await owner.query(api.characterSheet.read, { characterId: catId })
  )?.entries.find((row) => row.kind === 'classLevel');
  if (!creatureLevel) throw new Error('Missing companion level');
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    characterId: catId,
    entryId: creatureLevel._id,
    operationId: 'cat-creature-hd',
  });
  const relationshipId = await owner.mutation(api.companionRelationships.link, {
    associatedCharacterId: wizardId,
    companionCharacterId: catId,
    kind: 'familiar',
    sources: [
      {
        key: 'wizard',
        label: 'Arcane bond',
        enabled: true,
        sheetEntryId: firstLevel._id,
      },
    ],
    operationId: 'cat-familiar',
  });
  await owner.mutation(api.characterSheetFamiliars.selectBaseCreature, {
    characterId: catId,
    relationshipId,
    baseCreatureKey: 'cat',
    operationId: 'cat-creature',
  });
  return catId;
}

function evaluate(
  t: ReleaseTest,
  runId: Id<'catalogImpactRun'>,
  characterId: Id<'character'>,
) {
  return t.query(internal.catalogReleaseImpact.evaluate, {
    runId,
    characterId,
  });
}

/** Reconciles every Character of the release and activates it. */
async function activate(t: ReleaseTest, releaseNumber: number) {
  await allocateReleaseIdentities(t, releaseNumber);
  const run = await runCatalogReleaseImpactCommand({
    releaseNumber,
    adapter: impactAdapter(t),
  });
  expect(run).toMatchObject({ stopped: 'ready' });
  await t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(run.runId, releaseNumber),
  );
}

describe('a sheet reads the casting tables alone, whatever the release’s resources', () => {
  /** The wizard's evaluation on a first release of the casting tables and `extra`. */
  async function evaluateWizard(extra: ReleaseRow[]) {
    const fixture = await releaseFixture(modules);
    await makeWizard(fixture);
    await prepare(fixture.t, [castingRow(changedCastingTables()), ...extra]);
    const runId = await discover(fixture.t);
    const { result, usage } = await evaluate(
      fixture.t,
      runId,
      fixture.scope.characterId,
    );
    return {
      result: result.kind === 'ready' ? result.reasons : result,
      usage,
    };
  }

  test('a wizard’s usage is the same on a release with 40 more accepted resource rows, literal by literal', async () => {
    // Measured (2026-12-07): the casting tables are the one resource read.
    const expected = {
      result: ['resource:builtin:casting-tables'],
      usage: {
        sheetRows: 2,
        definitions: 4,
        relationships: 7,
        keyedDependencies: 5,
        keyedRelationships: 0,
        spellReferenceScan: 0,
        definitionRows: { count: 0, key: null },
        candidateReadBytes: 34_504,
        listedSpellReasons: {
          liveSpells: 0,
          list: { count: 0, key: 'casting:Arcane schools' },
        },
        spellReferenceRows: { count: 0, key: null },
      },
    };
    expect(await evaluateWizard([])).toEqual(expected);
    expect(await evaluateWizard(companionFeatures(40))).toEqual(expected);
  });

  /**
   * A cat familiar's evaluation, with its wizard as its one master, on a
   * successor release whose base and itself each hold `extra`.
   */
  async function evaluateFamiliar(extra: ReleaseRow[]) {
    const fixture = await releaseFixture(modules);
    const { t } = fixture;
    const catId = await wizardWithCat(fixture);
    const base = await prepare(t, [castingRow(castingTables), ...extra]);
    await activate(t, 1);
    await prepare(t, [castingRow(changedCastingTables()), ...extra], 2, {
      releaseNumber: 1,
      artifactFingerprint: base.manifest.artifactFingerprint,
    });
    const runId = await discover(t, 2);
    const { result, usage } = await evaluate(t, runId, catId);
    return {
      result: result.kind === 'ready' ? result.reasons : result,
      usage,
    };
  }

  test('a familiar with one master on a successor release: the same usage with 40 more accepted resource rows in it and its base, under the byte limit', async () => {
    // Measured (2026-12-07): the cat's and its wizard's reads, each with the
    // casting tables of the release and of its base.
    const expected = {
      result: ['resource:builtin:casting-tables'],
      usage: {
        sheetRows: 1,
        definitions: 2,
        relationships: 1,
        keyedDependencies: 1,
        keyedRelationships: 0,
        spellReferenceScan: 0,
        definitionRows: { count: 0, key: null },
        candidateReadBytes: 118_340,
        listedSpellReasons: {
          liveSpells: 0,
          list: { count: 0, key: 'casting:wizard' },
        },
        spellReferenceRows: { count: 0, key: null },
      },
    };
    expect(await evaluateFamiliar([])).toEqual(expected);
    const withMore = await evaluateFamiliar(companionFeatures(40));
    expect(withMore).toEqual(expected);
    expect(withMore.usage?.candidateReadBytes).toBeLessThan(
      catalogReleaseLimits.candidateReadBytes,
    );
  });
});

describe('the casting tables still count', () => {
  test('a first release of the default casting tables changes no wizard', async () => {
    const fixture = await releaseFixture(modules);
    await makeWizard(fixture);
    await prepare(fixture.t, [castingRow(castingTables)]);
    const runId = await discover(fixture.t);
    expect(
      (await evaluate(fixture.t, runId, fixture.scope.characterId)).result,
    ).toEqual({ kind: 'unaffected' });
  });

  test('a successor that only adds casting table source metadata changes no wizard', async () => {
    const fixture = await releaseFixture(modules);
    const { t } = fixture;
    await makeWizard(fixture);
    const base = await prepare(t, [castingRow(defaultCastingTables)]);
    await activate(t, 1);
    await prepare(t, [castingRow(castingTables)], 2, {
      releaseNumber: 1,
      artifactFingerprint: base.manifest.artifactFingerprint,
    });
    const runId = await discover(t, 2);
    expect(
      (await evaluate(t, runId, fixture.scope.characterId)).result,
    ).toEqual({ kind: 'unaffected' });
  });

  test('invalid casting rules stay unindexed and fail discovery', async () => {
    const { t } = await releaseFixture(modules);
    await prepare(t, [castingRow({ version: 1, tables: {} })]);
    const release = await t.run((ctx) =>
      ctx.db.query('catalogRelease').unique(),
    );
    expect(release?.castingTablesFingerprint).toBeUndefined();
    expect(
      await t.mutation(internal.catalogRelease.indexCastingTables, {
        releaseNumber: 1,
      }),
    ).toBe(false);
    const runId = await discover(t);
    expect(
      await t.query(internal.catalogReleaseImpact.status, { runId }),
    ).toMatchObject({
      discoveryError: expect.stringContaining(
        'Prepared release resources failed',
      ),
    });
  });

  test('a successor release without its base’s casting tables fails discovery with the removal refusal', async () => {
    const { t } = await releaseFixture(modules);
    const base = await prepare(t, [castingRow(castingTables)]);
    await activate(t, 1);
    await prepare(t, [], 2, {
      releaseNumber: 1,
      artifactFingerprint: base.manifest.artifactFingerprint,
    });
    const runId = await discover(t, 2);
    expect(
      await t.query(internal.catalogReleaseImpact.status, { runId }),
    ).toMatchObject({
      isDiscoveryComplete: true,
      discoveryError:
        'Prepared release resources failed: Candidate casting resource removal is unsupported',
    });
  });

  test('a changed companion resource marks no wizard affected, as at the base', async () => {
    const fixture = await releaseFixture(modules);
    const { t } = fixture;
    await makeWizard(fixture);
    const tables = castingRow(castingTables);
    const base = await prepare(t, [
      tables,
      companionFeature('pf1/share-spells'),
    ]);
    await activate(t, 1);
    await prepare(
      t,
      [
        tables,
        companionFeature('pf1/share-spells', {
          description: '<p>Changed fixture.</p>',
        }),
      ],
      2,
      {
        releaseNumber: 1,
        artifactFingerprint: base.manifest.artifactFingerprint,
      },
    );
    const runId = await discover(t, 2);
    expect(
      (await evaluate(t, runId, fixture.scope.characterId)).result,
    ).toEqual({ kind: 'unaffected' });
  });
});

describe('prepare discovery pages the resource rows', () => {
  /** Discovers release 1 of `rows`, with the rows of each paginated page it read. */
  async function discoverPages(rows: ReleaseRow[]) {
    const { t } = await releaseFixture(modules);
    await prepare(t, rows);
    const runId = await t.mutation(internal.catalogReleaseImpact.start, {
      releaseNumber: 1,
    });
    const readRun = () => t.run((ctx) => ctx.db.get('catalogImpactRun', runId));
    // Each discovery step's stage and the rows of its paginated page.
    const steps: { stage: string | undefined; pages: number[] }[] = [];
    for (let step = 0; step < 100; step++) {
      const stage = (await readRun())?.discoveryStage;
      const pages: number[] = [];
      const stop = observePaginatedPages((count) => pages.push(count));
      let isDone: boolean;
      try {
        isDone = await t.mutation(internal.catalogReleaseImpact.discover, {
          runId,
        });
      } finally {
        stop();
      }
      steps.push({ stage, pages });
      if (isDone) break;
    }
    const stages = steps
      .map(({ stage }) => stage)
      .filter((stage, index, all) => stage !== all[index - 1]);
    return {
      stages,
      resourcePages: steps
        .filter(({ stage }) => stage === 'resources')
        .flatMap(({ pages }) => pages),
      status: await t.query(internal.catalogReleaseImpact.status, { runId }),
      resourceCoverageComplete: (await readRun())?.resourceCoverageComplete,
    };
  }

  test(`a release with 40 resource rows prepares over two pages of at most ${catalogReleaseLimits.resourceRows}`, async () => {
    const discovered = await discoverPages(companionFeatures(40));
    expect(discovered.stages).toEqual([
      'next',
      'base',
      'retained',
      'resources',
      'reverse',
      'sheets',
      'campaigns',
    ]);
    expect(discovered.resourcePages).toEqual([32, 8]);
    expect(discovered.status.discoveryError).toBeUndefined();
    expect(discovered.status.isDiscoveryComplete).toBe(true);
    expect(discovered.resourceCoverageComplete).toBe(true);
  });

  test('an unsupported resource on the second page is refused', async () => {
    const discovered = await discoverPages([
      ...companionFeatures(40),
      { kind: 'resource', key: 'pf1/tables', payload: { tables: [] } },
    ]);
    expect(discovered.stages).toEqual([
      'next',
      'base',
      'retained',
      'resources',
    ]);
    expect(discovered.resourcePages).toEqual([32, 9]);
    expect(discovered.status).toMatchObject({
      isDiscoveryComplete: true,
      discoveryError:
        'Prepared release resources failed: Unsupported prepared release resources',
    });
    expect(discovered.resourceCoverageComplete).toBe(false);
  });

  test('a resource recording an unavailable compatibility on the second page is refused', async () => {
    const discovered = await discoverPages([
      ...companionFeatures(40),
      companionFeature('pf1/fixture-unavailable', {
        compatibility: {
          schema: catalogRuntimeCompatibility.schema,
          calculation: 'unavailable-calculation',
        },
      }),
    ]);
    expect(discovered.stages).toEqual([
      'next',
      'base',
      'retained',
      'resources',
    ]);
    expect(discovered.resourcePages).toEqual([32, 9]);
    expect(discovered.status).toMatchObject({
      isDiscoveryComplete: true,
      discoveryError:
        'Prepared release resources failed: Prepared release resources require unavailable compatibility',
    });
  });
});
