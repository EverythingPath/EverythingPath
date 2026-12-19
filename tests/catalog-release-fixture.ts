import { convexTest, type TestConvex } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { expect } from 'vitest';
import { api, internal } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';
import schema from '../convex/schema';
import { buildCatalogRelease } from '../scripts/catalog/release-batches';
import type { CatalogReleaseImpactCommandAdapter } from '../scripts/catalog/release-impact-command';
import resourcesData from '../src/lib/catalog/data/resources.json';
import { buildLegalPageData } from '../src/lib/catalog/legal-page-data';
import { legalResourcesSchema } from '../src/lib/catalog/legal-types';
import type { AllocationBatch } from '../src/lib/catalog/identity-allocation';
import type { ReleaseRow } from '../src/lib/catalog/release-schema';
import type { CatalogReleaseStatus } from '../src/lib/catalog/release-validators';
import { catalogRuntimeCompatibility } from '../src/lib/catalog/runtime-compatibility';

/**
 * Shared Catalog Release integration fixture: an isolated fixture campaign,
 * its owner, an outsider, and private preparation, discovery and activation
 * helpers over the internal operator functions.
 */
export type ReleaseTest = TestConvex<typeof schema>;
type TransactionLimit =
  | 'bytesRead'
  | 'bytesWritten'
  | 'documentsRead'
  | 'documentsWritten'
  | 'databaseQueries';

export const writeBatch = makeFunctionReference<
  'mutation',
  { releaseNumber: number; batchIndex: number; rows: unknown },
  CatalogReleaseStatus
>('catalogRelease:writeBatch');

export async function releaseFixture(
  modules: Record<string, () => Promise<unknown>>,
  {
    transactionLimits = false,
  }: {
    /** convex-test's: `true` enforces Convex's limits, an object tightens them. */
    transactionLimits?: boolean | Partial<Record<TransactionLimit, number>>;
  } = {},
) {
  const t = convexTest({ schema, modules, transactionLimits });
  const campaignId = await t.run(async (ctx) => {
    await ctx.db.insert('user', {
      tokenIdentifier: 'test|owner',
      orgIds: [{ orgId: 'org', role: 'member' }],
    });
    await ctx.db.insert('user', {
      tokenIdentifier: 'test|outsider',
      orgIds: [{ orgId: 'elsewhere', role: 'member' }],
    });
    return ctx.db.insert('campaign', {
      name: 'Activation fixture',
      description: '',
      organizationId: 'org',
      ownerId: 'test|owner',
      e2eFixture: {
        namespace: 'activation',
        version: 1,
        workerKey: '0',
        caseKey: 'activation',
        campaignKey: 'activation',
      },
    });
  });
  const owner = t.withIdentity({ tokenIdentifier: 'test|owner' });
  const outsider = t.withIdentity({ tokenIdentifier: 'test|outsider' });
  const create = (name: string) =>
    owner.mutation(api.characterSheet.create, {
      organizationId: 'org',
      campaignId,
      name,
      kind: 'pc',
      operationId: `create-${name}`,
    });
  const characterId = await create('Vessa');
  return {
    t,
    owner,
    outsider,
    campaignId,
    create,
    scope: { organizationId: 'org', characterId },
  };
}

/** A numbered release's artifact with passing reports and the committed legal data. */
export function buildRelease(
  rows: ReleaseRow[] = [],
  releaseNumber = 1,
  baseRelease: Parameters<typeof buildCatalogRelease>[0]['baseRelease'] = null,
  calculationIdentity: string = catalogRuntimeCompatibility.calculation,
) {
  const notices = buildLegalPageData({
    registry: {},
    resources: legalResourcesSchema.parse(resourcesData),
    requiredNotices: [],
    permanentNoticeSuperset: [],
  }).permanentNoticeSuperset;
  return buildCatalogRelease({
    releaseNumber,
    baseRelease,
    compatibility: {
      ...catalogRuntimeCompatibility,
      calculation: calculationIdentity,
    },
    inputs: {
      upstream: {},
      remaps: {},
      curation: {},
      localData: {},
      parsers: {},
      sanitizers: {},
      ruleResources: {},
      legal: {},
      attribution: {},
    },
    rows: [
      ...rows,
      ...['content', 'resources', 'holds', 'retirement', 'curation'].map(
        (key) => ({
          kind: 'report' as const,
          key,
          payload: { gatePassed: true, coverageComplete: true, passed: true },
        }),
      ),
      { kind: 'legal', key: 'requiredNotices', payload: [] },
      { kind: 'legal', key: 'permanentNoticeSuperset', payload: notices },
      { kind: 'legal', key: 'registry', payload: {} },
      { kind: 'legal', key: 'resources', payload: resourcesData },
    ],
  });
}

/** Prepares a numbered release with passing reports and the committed legal data. */
export async function prepare(
  t: ReleaseTest,
  ...release: Parameters<typeof buildRelease>
) {
  const [, releaseNumber = 1] = release;
  const artifact = await buildRelease(...release);
  await t.mutation(internal.catalogRelease.begin, {
    manifest: artifact.manifest,
  });
  for (const [batchIndex, batch] of artifact.batches.entries())
    await t.mutation(writeBatch, { releaseNumber, batchIndex, rows: batch });
  await t.mutation(internal.catalogRelease.finalize, { releaseNumber });
  return artifact;
}

/** Allocates the release's missing identities, batch by batch, to the end. */
export async function allocateReleaseIdentities(
  t: ReleaseTest,
  releaseNumber = 1,
) {
  const batches: AllocationBatch[] = [];
  let cursor: string | null = null;
  for (;;) {
    const batch: AllocationBatch = await t.mutation(
      internal.catalogIdentityAllocation.allocate,
      { releaseNumber, cursor },
    );
    batches.push(batch);
    if (batch.isDone) return batches;
    cursor = batch.continueCursor;
  }
}

/** Starts an impact run and completes its discovery. */
export async function discover(t: ReleaseTest, releaseNumber = 1) {
  const runId = await t.mutation(internal.catalogReleaseImpact.start, {
    releaseNumber,
  });
  // The largest fixture compares two releases of 2,000 spells.
  for (let step = 0; step < 1_400; step++)
    if (await t.mutation(internal.catalogReleaseImpact.discover, { runId }))
      return runId;
  throw new Error(`Release ${releaseNumber} discovery did not finish`);
}

/** Reconciles one Character and seals the run. */
export async function reconcile(
  t: ReleaseTest,
  characterId: Id<'character'>,
  releaseNumber = 1,
) {
  const runId = await discover(t, releaseNumber);
  const evaluation = await t.query(internal.catalogReleaseImpact.evaluate, {
    runId,
    characterId,
  });
  expect(
    await t.mutation(internal.catalogReleaseImpact.complete, {
      runId,
      characterId,
      evaluation,
    }),
  ).toBe(true);
  expect(
    await t.mutation(internal.catalogReleaseImpact.finish, { runId }),
  ).toBe(true);
  return runId;
}

export function activationArgs(
  runId: Id<'catalogImpactRun'>,
  releaseNumber = 1,
) {
  return {
    releaseNumber,
    runId,
    activationId: `activate-${releaseNumber}`,
    schemaIdentity: catalogRuntimeCompatibility.schema,
    calculationIdentity: catalogRuntimeCompatibility.calculation,
    isFixtureOnly: true,
  };
}

/** The impact operator command's adapter over the registered private functions. */
export function impactAdapter(
  t: ReleaseTest,
): CatalogReleaseImpactCommandAdapter {
  return {
    start: (args) => t.mutation(internal.catalogReleaseImpact.start, args),
    discover: (args) =>
      t.mutation(internal.catalogReleaseImpact.discover, args),
    evaluate: (args) => t.query(internal.catalogReleaseImpact.evaluate, args),
    complete: (args) =>
      t.mutation(internal.catalogReleaseImpact.complete, args),
    status: (args) => t.query(internal.catalogReleaseImpact.status, args),
    inspectWork: (args) =>
      t.query(internal.catalogReleaseImpact.inspectWork, args),
    retry: (args) => t.mutation(internal.catalogReleaseImpact.retry, args),
    retryDiscovery: (args) =>
      t.mutation(internal.catalogReleaseImpact.retryDiscovery, args),
    finish: (args) => t.mutation(internal.catalogReleaseImpact.finish, args),
  };
}

/**
 * Sets the Write Gate's authority, open at epoch 0, so the general writers
 * these helpers call keep running: sheet authority is the only one a
 * production activation reaches readiness under.
 */
export async function setMigrationAuthority(
  t: ReleaseTest,
  authority: 'legacy' | 'sheet',
) {
  await t.run(async (ctx) => {
    const control = await ctx.db
      .query('initialMigrationControl')
      .withIndex('by_key', (q) => q.eq('key', 'character-sheet'))
      .unique();
    if (control) {
      await ctx.db.patch('initialMigrationControl', control._id, {
        authority,
      });
      return;
    }
    const runId = await ctx.db.insert('initialMigrationRun', {
      operationId: 'test-authority',
      epoch: 0,
      // An activated run carries its activation records; the open gate never
      // reads this run's stage, so a seeded authority needs none.
      state: 'maintenance',
      frontendBuild: 'test',
      catalogManifest: 'test',
      startedAt: 0,
      deadline: 0,
    });
    await ctx.db.insert('initialMigrationControl', {
      key: 'character-sheet',
      epoch: 0,
      closed: false,
      authority,
      runId,
    });
  });
}

/** The `content:scope` summary a scoped build stages (`releaseScopeContent`). */
export function scopeSummary(status: 'QUALIFIED' | 'FAILED'): ReleaseRow {
  const summary = {
    binding: {
      version: 'campaign-mvp-v1',
      launchScopeIdentity: 'launch-scope',
      documentSha256: 'document',
      recordsSha256: 'records',
      roots: [],
      closureFingerprint: 'closure',
    },
    qualification: {
      status,
      findings: [],
      counts: {
        rows: 0,
        required: 0,
        optional: 0,
        included: 0,
        held: 0,
        heldByCause: {
          held: 0,
          failed: 0,
          'no-candidate': 0,
          retained: 0,
          requirement: 0,
        },
        dependentOmitted: 0,
        outsideMvp: 0,
      },
    },
  };
  return { kind: 'report', key: 'content:scope', payload: summary };
}
