import { makeFunctionReference } from 'convex/server';
import { z } from 'zod';
import { internal } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { runCatalogReleaseOperator } from '../../scripts/catalog/release-operator';
import type { ReleaseRow } from '../../src/lib/catalog/release-schema';
import type { CatalogReleaseStatus } from '../../src/lib/catalog/release-validators';
import { catalogRuntimeCompatibility } from '../../src/lib/catalog/runtime-compatibility';
import { impactAdapter, type ReleaseTest } from '../catalog-release-fixture';

const beginBoundary = makeFunctionReference<
  'mutation',
  { manifest: unknown; writeEpoch?: number },
  CatalogReleaseStatus
>('catalogRelease:begin');
const writeBatchBoundary = makeFunctionReference<
  'mutation',
  { releaseNumber: number; batchIndex: number; rows: ReleaseRow[] },
  CatalogReleaseStatus
>('catalogRelease:writeBatch');

/**
 * party-sheets-saved (PRD #251): installs a party Catalog Release
 * (`party-sheet-release.ts`) in a release fixture as the operator does, for
 * the integration tests that build sheets on it (partySheets,
 * optionPowerRows): the operator's prepare and allocate, then reconcile and a
 * fixture-only activation.
 */
export async function installPartyRelease(
  t: ReleaseTest,
  {
    artifactPath,
    number,
    activate,
  }: { artifactPath: string; number: number; activate: boolean },
) {
  await runCatalogReleaseOperator({
    args: ['prepare', '--artifact', artifactPath],
    adapter: {
      begin: (args) => t.mutation(beginBoundary, args),
      writeBatch: (args) => t.mutation(writeBatchBoundary, args),
      finalize: (args) => t.mutation(internal.catalogRelease.finalize, args),
      inspect: (args) => t.query(internal.catalogRelease.inspect, args),
      inspectRows: (args) => t.query(internal.catalogRelease.inspectRows, args),
    },
  });
  await runCatalogReleaseOperator({
    args: ['allocate', '--number', String(number)],
    allocationAdapter: {
      allocate: (args) =>
        t.mutation(internal.catalogIdentityAllocation.allocate, args),
    },
  });
  if (!activate) return;
  const { runId } = z.object({ runId: z.string() }).parse(
    await runCatalogReleaseOperator({
      args: ['reconcile', '--number', String(number)],
      impactAdapter: impactAdapter(t),
    }),
  );
  await runCatalogReleaseOperator({
    args: [
      'activate',
      '--number',
      String(number),
      '--run-id',
      runId,
      '--operation-id',
      `party-${number}`,
      '--schema',
      catalogRuntimeCompatibility.schema,
      '--calculation',
      catalogRuntimeCompatibility.calculation,
      '--fixture-only',
      '--target-kind',
      'preview',
    ],
    activationAdapter: {
      activate: (args) =>
        t.mutation(internal.catalogReleaseActivation.activate, {
          ...args,
          runId: args.runId as Id<'catalogImpactRun'>,
        }),
      status: () => t.query(internal.catalogReleaseActivation.status, {}),
    },
  });
}
