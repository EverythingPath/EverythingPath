import { isLocalConvexUrl } from '../../src/lib/local-convex-url';
import { assertLocalInstance } from '../local-convex/instance';
import { readFile, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { positiveNumber, readJson, required } from './release-arguments.ts';
import {
  runCatalogReleaseCommand,
  type CatalogReleaseCommandAdapter,
  type CatalogReleaseStatus,
} from './release-command.ts';
import {
  runCatalogReleaseImpactCommand,
  DEFAULT_IMPACT_MAX_STEPS,
  type CatalogReleaseImpactCommandAdapter,
} from './release-impact-command.ts';
import {
  runCatalogReleaseActivationCommand,
  type CatalogReleaseActivationCommandAdapter,
} from './release-activation-command.ts';
import { createCatalogReleaseImpactRemoteAdapter } from './release-impact-remote.ts';
import {
  calculationServing,
  productionRecord,
  productionRecordReminder,
} from '../../src/lib/catalog/calculation-window.ts';
import { productionActivatedCalculationIdentity } from '../../src/lib/catalog/production-calculation-identity.ts';
import {
  runCatalogIdentityAllocationCommand,
  type CatalogIdentityAllocationCommandAdapter,
} from './release-allocation-command.ts';
import { ConvexHttpClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';
import { isNamedDeploymentUrl } from './deployment-url.ts';
import { assertKeyForTarget } from './deployment-key.ts';
import {
  parseReleaseJson,
  isObject,
  isReleaseRowKind,
  type ReleaseJson,
  type ReleaseRow,
  MAX_RELEASE_BATCH_ROWS,
  MAX_RELEASE_BATCH_BYTES,
  validateCatalogReleaseArtifact,
  validateCatalogReleaseManifest,
  validateCatalogReleasePreparation,
} from '../../src/lib/catalog/release-schema.ts';

export const catalogReleaseUsage =
  'Usage: pnpm catalog:release prepare --artifact PATH --deployment-name NAME --deployment-url URL --target-kind KIND --admin-key-file PATH [--write-epoch N]\n       pnpm catalog:release inspect --number N --deployment-name NAME --deployment-url URL --target-kind KIND --admin-key-file PATH [--kind KIND --cursor CURSOR --limit N]\n       pnpm catalog:release allocate --number N --deployment-name NAME --deployment-url URL --target-kind KIND --admin-key-file PATH [--write-epoch N] [--production]\n       pnpm catalog:release compact-evidence --number N --artifact PATH --deployment-name NAME --deployment-url URL --target-kind KIND --admin-key-file PATH [--write-epoch N] [--production]\n       pnpm catalog:release optimize --number N --deployment-name NAME --deployment-url URL --target-kind KIND --admin-key-file PATH [--write-epoch N] [--production]\n       pnpm catalog:release reconcile --number N --deployment-name NAME --deployment-url URL --target-kind KIND --admin-key-file PATH [--write-epoch N] [--max-steps N] [--retry-failed]\n       pnpm catalog:release activate --number N --run-id ID --operation-id ID --schema ID --calculation ID (--fixture-only | --production) --deployment-name NAME --deployment-url URL --target-kind KIND --admin-key-file PATH [--write-epoch N]\n       pnpm catalog:release active --deployment-name NAME --deployment-url URL --target-kind KIND --admin-key-file PATH\nPreparation and reconciliation are private. Activation selects only prepared evidence. Remote commands never push code.\n';

function parseStatus(value: unknown): CatalogReleaseStatus {
  if (
    !isObject(value) ||
    !('manifest' in value) ||
    !('state' in value) ||
    !('releaseNumber' in value) ||
    !('baseReleaseNumber' in value) ||
    !('nextBatchIndex' in value) ||
    !('batchCount' in value) ||
    !('stagedRows' in value)
  )
    throw new Error('Invalid remote release status.');
  const {
    state,
    releaseNumber,
    baseReleaseNumber,
    nextBatchIndex,
    batchCount,
    stagedRows,
  } = value;
  if (
    (state !== 'preparing' && state !== 'prepared') ||
    typeof releaseNumber !== 'number' ||
    (baseReleaseNumber !== null && typeof baseReleaseNumber !== 'number') ||
    typeof nextBatchIndex !== 'number' ||
    typeof batchCount !== 'number' ||
    typeof stagedRows !== 'number' ||
    ![releaseNumber, nextBatchIndex, batchCount, stagedRows].every(
      Number.isSafeInteger,
    )
  )
    throw new Error('Invalid remote release status fields.');
  return {
    releaseNumber,
    state,
    baseReleaseNumber,
    nextBatchIndex,
    batchCount,
    stagedRows,
    manifest: validateCatalogReleaseManifest(value.manifest),
  };
}
type AdministrativeHttpClient = {
  setAdminAuth(key: string): void;
  function(
    reference: ReturnType<typeof makeFunctionReference>,
    componentPath: undefined,
    args: Record<string, ReleaseJson>,
  ): Promise<unknown>;
};
function isAdministrativeHttpClient(
  client: unknown,
): client is AdministrativeHttpClient {
  // Convex strips these internal CLI methods from the public declaration file.
  // Validate the installed runtime before crossing the same admin seam as its CLI.
  return (
    isObject(client) &&
    'setAdminAuth' in client &&
    typeof client.setAdminAuth === 'function' &&
    'function' in client &&
    typeof client.function === 'function'
  );
}
export async function createRemoteAdapter(values: {
  deploymentName: string;
  deploymentUrl: string;
  adminKeyFile: string;
  targetKind: string;
}): Promise<
  CatalogReleaseCommandAdapter & {
    impact: CatalogReleaseImpactCommandAdapter;
    activation: CatalogReleaseActivationCommandAdapter;
    allocation: CatalogIdentityAllocationCommandAdapter;
    invoke: (
      module: string,
      endpoint: string,
      args: unknown,
    ) => Promise<unknown>;
  }
> {
  if (
    !['preview', 'development', 'production', 'local'].includes(
      values.targetKind,
    )
  )
    throw new Error(
      '--target-kind must be preview, development, production or local.',
    );
  if (
    !(values.targetKind === 'local'
      ? /^ep-(?:dev-[a-f0-9]{12}|e2e-[a-f0-9-]{36})$/.test(
          values.deploymentName,
        ) && isLocalConvexUrl(values.deploymentUrl)
      : isNamedDeploymentUrl({
          name: values.deploymentName,
          url: values.deploymentUrl,
        }))
  )
    throw new Error(
      'Deployment URL must match the explicitly named deployment.',
    );
  if (values.targetKind === 'local') {
    await assertLocalInstance({
      url: values.deploymentUrl,
      name: values.deploymentName,
    });
  }
  const keyPath = await realpath(resolve(values.adminKeyFile));
  if (keyPath.split(/[\\/]/).some((part) => part.startsWith('.env')))
    throw new Error('Admin key file must not be an environment file.');
  const key = (await readFile(keyPath, 'utf8')).trim();
  if (!key) throw new Error('Admin key file is empty.');
  assertKeyForTarget(key, {
    kind: values.targetKind,
    name: values.deploymentName,
  });
  const client = new ConvexHttpClient(values.deploymentUrl, { logger: false });
  if (!isAdministrativeHttpClient(client))
    throw new Error(
      'Installed Convex client does not support administrative commands.',
    );
  const adminClient: AdministrativeHttpClient = client;
  adminClient.setAdminAuth(key);
  async function invokeEndpoint(
    module: string,
    endpoint: string,
    args: unknown,
  ) {
    const parsed = parseReleaseJson(args);
    if (!isObject(parsed))
      throw new Error('Invalid release command arguments.');
    return await adminClient.function(
      makeFunctionReference(`${module}:${endpoint}`),
      undefined,
      parsed,
    );
  }
  const invokeReleaseEndpoint = (endpoint: string, args: unknown) =>
    invokeEndpoint('catalogRelease', endpoint, args);
  return {
    invoke: invokeEndpoint,
    allocation: {
      allocate: (args) =>
        invokeEndpoint('catalogIdentityAllocation', 'allocate', args),
    },
    activation: {
      activate: (args) =>
        invokeEndpoint('catalogReleaseActivation', 'activate', args),
      status: (args) =>
        invokeEndpoint('catalogReleaseActivation', 'status', args),
    },
    impact: createCatalogReleaseImpactRemoteAdapter((endpoint, args) =>
      invokeEndpoint('catalogReleaseImpact', endpoint, args),
    ),
    begin: async (args) =>
      parseStatus(await invokeReleaseEndpoint('begin', args)),
    writeBatch: async (args) => {
      const result = await invokeReleaseEndpoint('writeBatch', {
        ...args,
        progressOnly: true,
      });
      if (!isObject(result) || typeof result.nextBatchIndex !== 'number')
        throw new Error('Invalid remote release batch progress.');
      return { nextBatchIndex: result.nextBatchIndex };
    },
    finalize: async (args) =>
      parseStatus(await invokeReleaseEndpoint('finalize', args)),
    inspect: async (args) =>
      parseStatus(await invokeReleaseEndpoint('inspect', args)),
    inspectRows: (args) => invokeReleaseEndpoint('inspectRows', args),
  };
}

function parseOperatorArguments(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    strict: true,
    allowPositionals: true,
    options: {
      number: { type: 'string' },
      schema: { type: 'string' },
      calculation: { type: 'string' },
      artifact: { type: 'string' },
      'deployment-name': { type: 'string' },
      'deployment-url': { type: 'string' },
      'admin-key-file': { type: 'string' },
      'target-kind': { type: 'string' },
      'write-epoch': { type: 'string' },
      kind: { type: 'string' },
      cursor: { type: 'string' },
      limit: { type: 'string' },
      'max-steps': { type: 'string' },
      'retry-failed': { type: 'boolean' },
      'run-id': { type: 'string' },
      'operation-id': { type: 'string' },
      'fixture-only': { type: 'boolean' },
      production: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  return { values, positionals };
}
type OperatorValues = ReturnType<typeof parseOperatorArguments>['values'];

function parseWriteEpoch(value: string | undefined) {
  const writeEpoch = value === undefined ? 0 : Number(value);
  if (
    value !== undefined &&
    (!/^\d+$/.test(value) || !Number.isSafeInteger(writeEpoch))
  )
    throw new Error('--write-epoch must be a nonnegative integer.');
  return writeEpoch;
}

function parseImpactMaxSteps(value: string | undefined) {
  if (value === undefined) return DEFAULT_IMPACT_MAX_STEPS;
  const maxSteps = Number(value);
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(maxSteps))
    throw new Error('--max-steps must be a positive integer.');
  return maxSteps;
}

async function reconcileRelease(
  values: OperatorValues,
  impactAdapter: CatalogReleaseImpactCommandAdapter | undefined,
  writeEpoch: number,
) {
  const releaseNumber = positiveNumber(values.number);
  const maxSteps = parseImpactMaxSteps(values['max-steps']);
  const selectedAdapter =
    impactAdapter ??
    (
      await createRemoteAdapter({
        deploymentName: required(values['deployment-name'], 'deployment-name'),
        deploymentUrl: required(values['deployment-url'], 'deployment-url'),
        adminKeyFile: required(values['admin-key-file'], 'admin-key-file'),
        targetKind: required(values['target-kind'], 'target-kind'),
      })
    ).impact;
  return runCatalogReleaseImpactCommand({
    releaseNumber,
    adapter: selectedAdapter,
    writeEpoch,
    maxSteps,
    retryFailed: values['retry-failed'],
  });
}

/**
 * #413 F1: allocates the prepared release's missing stable identities before
 * reconciliation, while the gate is open (design A step 4). It refuses
 * production before any credential or remote I/O unless `--production` is
 * passed with `--target-kind production` (#413 F6c).
 */
async function allocateIdentities(
  values: OperatorValues,
  adapter: CatalogIdentityAllocationCommandAdapter | undefined,
  writeEpoch: number,
) {
  if (values['target-kind'] === 'production' && values.production !== true)
    throw new Error(
      'Catalog identity allocation is limited to fixture deployments unless --production is passed.',
    );
  const releaseNumber = positiveNumber(values.number);
  const selectedAdapter = adapter ?? (await remoteAdapter(values)).allocation;
  return runCatalogIdentityAllocationCommand({
    releaseNumber,
    writeEpoch,
    adapter: selectedAdapter,
  });
}

const choiceWindows = z.array(
  z.object({
    kind: z.string(),
    after: z.number().nullable(),
    through: z.number(),
  }),
);

// Optional work on a prepared release. A retry reuses completed windows.
async function optimizeRelease(values: OperatorValues, writeEpoch: number) {
  if (values['target-kind'] === 'production' && values.production !== true)
    throw new Error(
      'Catalog optimization on production requires --production.',
    );
  const releaseNumber = positiveNumber(values.number);
  const { invoke } = await remoteAdapter(values);
  const args = { releaseNumber, writeEpoch };
  const indexed = await invoke('catalogRelease', 'indexCastingTables', args);
  if (typeof indexed !== 'boolean')
    throw new Error('Invalid casting table index result.');
  const parts = choiceWindows.parse(
    await invoke('catalogChoices', 'packPlan', {}),
  );
  const counts = { packed: 0, existing: 0, skipped: 0 };
  for (const part of parts) {
    const result = await invoke('catalogChoices', 'packReleasePart', {
      ...args,
      part,
    });
    if (result !== 'packed' && result !== 'existing' && result !== 'skipped')
      throw new Error('Invalid choice window result.');
    counts[result]++;
  }
  return { releaseNumber, indexed, ...counts };
}

const compactedBatch = z.object({
  removed: z.number().int().nonnegative(),
  reduced: z.number().int().nonnegative(),
});

/** Validate the whole private copy before requesting any deletion. Never part of optimize. */
async function compactEvidence(values: OperatorValues, writeEpoch: number) {
  if (values['target-kind'] === 'production' && values.production !== true)
    throw new Error('Evidence compaction on production requires --production.');
  const releaseNumber = positiveNumber(values.number);
  const artifact = await validateCatalogReleaseArtifact(
    await readJson(
      await realpath(resolve(required(values.artifact, 'artifact'))),
    ),
  );
  if (artifact.manifest.releaseNumber !== releaseNumber)
    throw new Error('Archive does not match the requested release number.');
  const { artifactFingerprint } = artifact.manifest;
  const { invoke } = await remoteAdapter(values);
  const result = { releaseNumber, removed: 0, reduced: 0 };
  for (const [batchIndex, rows] of artifact.batches.entries()) {
    if (!rows.some((row) => row.kind === 'report' || row.kind === 'remap'))
      continue;
    const batch = compactedBatch.parse(
      await invoke('catalogRelease', 'compactEvidence', {
        releaseNumber,
        artifactFingerprint,
        batchIndex,
        rows,
        writeEpoch,
      }),
    );
    result.removed += batch.removed;
    result.reduced += batch.reduced;
  }
  return result;
}

function refuseMisplacedProduction(
  values: OperatorValues,
  command: string | undefined,
) {
  if (values.production !== true) return;
  if (
    (command !== 'allocate' &&
      command !== 'activate' &&
      command !== 'compact-evidence' &&
      command !== 'optimize') ||
    values['target-kind'] !== 'production'
  )
    throw new Error(
      '--production applies only to allocate, compact-evidence, optimize or activate with --target-kind production.',
    );
  if (values['fixture-only'] === true)
    throw new Error('--production cannot be combined with --fixture-only.');
}

async function resolveRemoteAdapter(
  values: OperatorValues,
  adapter: CatalogReleaseCommandAdapter | undefined,
) {
  return adapter ?? remoteAdapter(values);
}

function remoteAdapter(values: OperatorValues) {
  return createRemoteAdapter({
    deploymentName: required(values['deployment-name'], 'deployment-name'),
    deploymentUrl: required(values['deployment-url'], 'deployment-url'),
    adminKeyFile: required(values['admin-key-file'], 'admin-key-file'),
    targetKind: required(values['target-kind'], 'target-kind'),
  });
}

export async function runCatalogReleaseOperator({
  args,
  adapter,
  impactAdapter,
  activationAdapter,
  allocationAdapter,
  productionCalculationRecord,
}: {
  args: string[];
  adapter?: CatalogReleaseCommandAdapter;
  impactAdapter?: CatalogReleaseImpactCommandAdapter;
  activationAdapter?: CatalogReleaseActivationCommandAdapter;
  allocationAdapter?: CatalogIdentityAllocationCommandAdapter;
  /** The recorded production identity; tests inject it. */
  productionCalculationRecord?: string | null;
}): Promise<unknown> {
  if (args[0] === 'build')
    throw new Error(
      'Build releases in everythingpath-catalog with pnpm catalog:release build.',
    );
  const { values, positionals } = parseOperatorArguments(args);
  if (values.help) return { usage: catalogReleaseUsage };
  if (
    positionals.length !== 1 ||
    ![
      'prepare',
      'inspect',
      'allocate',
      'optimize',
      'compact-evidence',
      'reconcile',
      'activate',
      'active',
    ].includes(positionals[0] ?? '')
  )
    throw new Error(catalogReleaseUsage);
  const writeEpoch = parseWriteEpoch(values['write-epoch']);
  const command = positionals[0];
  refuseMisplacedProduction(values, command);
  if (command === 'activate' || command === 'active')
    return activateRelease({
      values,
      command,
      adapter: activationAdapter,
      writeEpoch,
      productionCalculationRecord: recordedProductionIdentity(
        productionCalculationRecord,
      ),
    });
  const remoteSteps: Partial<Record<string, () => Promise<unknown>>> = {
    'compact-evidence': () => compactEvidence(values, writeEpoch),
    optimize: () => optimizeRelease(values, writeEpoch),
    allocate: () => allocateIdentities(values, allocationAdapter, writeEpoch),
    reconcile: () => reconcileRelease(values, impactAdapter, writeEpoch),
    inspect: () => inspectRelease(values, adapter),
  };
  const remoteStep = remoteSteps[command ?? ''];
  if (remoteStep) return remoteStep();
  const artifactPath = await realpath(
    resolve(required(values.artifact, 'artifact')),
  );
  return prepareRelease(values, artifactPath, adapter, writeEpoch);
}

async function activateRelease({
  values,
  command,
  adapter,
  writeEpoch,
  productionCalculationRecord,
}: {
  values: OperatorValues;
  command: 'activate' | 'active';
  adapter: CatalogReleaseActivationCommandAdapter | undefined;
  writeEpoch: number;
  productionCalculationRecord: string | null;
}) {
  // #413 F8a: production takes --production (refuseMisplacedProduction
  // already refused it with --fixture-only or another target); every other
  // target still requires --fixture-only.
  const target = values.production === true ? 'production' : 'fixture';
  if (command === 'activate') {
    if (values['target-kind'] === 'production' && target !== 'production')
      throw new Error(
        'Catalog activation is limited to fixture deployments unless --production is passed.',
      );
    if (target === 'fixture' && values['fixture-only'] !== true)
      throw new Error(
        'Catalog activation requires --fixture-only on an isolated fixture deployment.',
      );
  }
  const selectedAdapter =
    adapter ??
    (
      await createRemoteAdapter({
        deploymentName: required(values['deployment-name'], 'deployment-name'),
        deploymentUrl: required(values['deployment-url'], 'deployment-url'),
        adminKeyFile: required(values['admin-key-file'], 'admin-key-file'),
        targetKind: required(values['target-kind'], 'target-kind'),
      })
    ).activation;
  const selection = await runCatalogReleaseActivationCommand({
    command:
      command === 'active'
        ? { kind: 'status' }
        : {
            kind: 'activate',
            target,
            releaseNumber: positiveNumber(values.number),
            runId: required(values['run-id'], 'run-id'),
            activationId: required(values['operation-id'], 'operation-id'),
            schemaIdentity: required(values.schema, 'schema'),
            calculationIdentity: required(values.calculation, 'calculation'),
            writeEpoch,
          },
    adapter: selectedAdapter,
  });
  return (
    selection &&
    reportServing(
      selection,
      productionReport({
        target,
        command,
        targetKind: values['target-kind'],
        productionCalculationRecord,
      }),
    )
  );
}

/** The recorded production identity, unless a test injects one. */
function recordedProductionIdentity(injected: string | null | undefined) {
  return injected === undefined
    ? productionActivatedCalculationIdentity
    : injected;
}

/** Which production report a selection carries (#413 F8 fix r1). */
function productionReport({
  target,
  command,
  targetKind,
  productionCalculationRecord,
}: {
  target: 'fixture' | 'production';
  command: 'activate' | 'active';
  targetKind: string | undefined;
  productionCalculationRecord: string | null;
}): ProductionReport {
  if (target === 'production') return { kind: 'reminder' };
  if (command === 'active' && targetKind === 'production')
    return { kind: 'record', productionCalculationRecord };
  return { kind: 'none' };
}

type ProductionReport =
  | { kind: 'none' }
  | { kind: 'reminder' }
  | { kind: 'record'; productionCalculationRecord: string | null };

/**
 * #413 F8b: the status line, how this checkout serves the selection's
 * calculation identity (current, prior or outside its window). #413 F8 fix r1:
 * the rotation guard follows only the recorded production identity, so a
 * production activation says what to record, and `active` on production says
 * when the record differs. Both only report.
 */
function reportServing<Selection extends { calculationIdentity: string }>(
  selection: Selection,
  report: ProductionReport,
) {
  const serving = {
    ...selection,
    calculationServing: calculationServing(selection.calculationIdentity),
  };
  if (report.kind === 'none') return serving;
  if (report.kind === 'reminder')
    return {
      ...serving,
      operatorReminder: productionRecordReminder(selection.calculationIdentity),
    };
  return {
    ...serving,
    productionRecord: productionRecord(
      selection.calculationIdentity,
      report.productionCalculationRecord,
    ),
  };
}

async function inspectRelease(
  values: OperatorValues,
  adapter: CatalogReleaseCommandAdapter | undefined,
) {
  const selectedAdapter = await resolveRemoteAdapter(values, adapter);
  const releaseNumber = positiveNumber(values.number);
  if (values.kind === undefined)
    return runCatalogReleaseCommand({
      command: { kind: 'inspect', releaseNumber },
      adapter: selectedAdapter,
    });
  const kind = parseRowKind(values.kind);
  const numItems =
    values.limit === undefined
      ? MAX_RELEASE_BATCH_ROWS
      : positiveNumber(values.limit);
  if (numItems > MAX_RELEASE_BATCH_ROWS)
    throw new Error('--limit exceeds the inspection row limit.');
  if (!selectedAdapter.inspectRows)
    throw new Error('Adapter does not support release row inspection.');
  return selectedAdapter.inspectRows({
    releaseNumber,
    kind,
    paginationOpts: {
      cursor: values.cursor ?? null,
      numItems,
      maximumRowsRead: MAX_RELEASE_BATCH_ROWS,
      maximumBytesRead: MAX_RELEASE_BATCH_BYTES,
    },
  });
}

async function prepareRelease(
  values: OperatorValues,
  artifactPath: string,
  adapter: CatalogReleaseCommandAdapter | undefined,
  writeEpoch: number,
) {
  const artifact = await validateCatalogReleasePreparation(
    await readJson(artifactPath),
  );
  return runCatalogReleaseCommand({
    command: { kind: 'prepare', artifact },
    writeEpoch,
    adapter: await resolveRemoteAdapter(values, adapter),
  });
}

function parseRowKind(value: string): ReleaseRow['kind'] {
  if (!isReleaseRowKind(value))
    throw new Error(
      '--kind must be definition, resource, report, remap or legal.',
    );
  return value;
}
