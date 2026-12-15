import { createHash } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { HarnessFailure } from '../../e2e/support/diagnostics';
import { command } from '../../e2e/support/process';
import { catalogRuntimeCompatibility } from '../../src/lib/catalog/runtime-compatibility.ts';
import { isLocalConvexUrl } from '../../src/lib/local-convex-url';
import {
  checkSavedCatalog,
  installDiagnostic,
  stageCatalog,
} from '../catalog-install/cache.ts';
import { runCatalogReleaseOperator } from '../catalog/release-operator.ts';
import {
  runLocalTrialCutover,
  type LocalTrialRelease,
  type LocalTrialTarget,
} from '../initial-migration/local-trial.ts';
import { localBackendOwnerLabel } from './backend';
import {
  createCleanupDeadline,
  localBackendFailure,
  runCleanupDocker,
} from './docker';
import {
  describeDevelopmentExit,
  describeDevelopmentFailure,
  developmentDependencies,
  developmentInstance,
  DevelopmentStopFailure,
  runLocalDevelopment,
  type DeployedStage,
  type LocalInstance,
} from './development';

/**
 * `pnpm dev:trial`: the owner tries the builder locally with the party's
 * content, on a trial-only instance beside `pnpm dev`'s. Fixture-only
 * activation refuses a deployment with ordinary data, and sheet authority
 * has no way back, so the trial never touches the owner's development data:
 * it has its own backend, volume and directory, removed by `--discard`.
 */
export const trialInstance = (root: string): LocalInstance => ({
  name: `ep-dev-${createHash('sha256').update(`${root}#owner-trial`).digest('hex').slice(0, 12)}`,
  directory: join(root, '.local-convex', 'owner-trial'),
  description: 'local owner-trial Convex',
});

/**
 * A refusal or failed step of the trial itself, whose text names no
 * credential: printed as it is, unlike a Clerk or Docker failure.
 */
export class TrialRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TrialRefusal';
  }
}

export const trialUsage =
  'Usage: pnpm dev:trial [--discard]\nThe trial always runs on its own local instance; it takes no deployment flags.';

/** `pnpm dev:trial`'s one flag; any other, a deployment flag included, is refused. */
export function parseTrialArguments(args: string[]) {
  try {
    const { values } = parseArgs({
      args,
      options: { discard: { type: 'boolean' } },
      strict: true,
      allowPositionals: false,
    });
    return { discard: values.discard === true };
  } catch {
    throw new TrialRefusal(trialUsage);
  }
}

/** What `pnpm dev:trial` prints and exits with when it fails. */
export function describeTrialExit({
  error,
  isStopped,
}: {
  error: unknown;
  isStopped: boolean;
}) {
  const isStopFailure = error instanceof DevelopmentStopFailure;
  const primary = isStopFailure ? error.primary : error;
  if (isStopped || !(primary instanceof TrialRefusal))
    return describeDevelopmentExit({ error, isStopped });
  return {
    lines: [
      primary.message,
      ...(isStopFailure ? describeDevelopmentFailure(error.stopFailure) : []),
    ],
    exitCode: 1,
  };
}

/** Refuses a trial instance that would be `pnpm dev`'s, or no local one. */
export function assertTrialInstance(root: string, trial: LocalInstance) {
  const development = developmentInstance(root);
  if (!/^ep-dev-[a-f0-9]{12}$/.test(trial.name))
    throw new TrialRefusal('Invalid local Convex instance name');
  if (
    trial.name === development.name ||
    trial.directory === development.directory
  )
    throw new TrialRefusal(
      `The trial instance must not be pnpm dev's instance (${development.name}).`,
    );
}

/** Every operation with a failure mode, so tests can drive each stage. */
export const trialDependencies = {
  development: developmentDependencies,
  /** The calculation identity `pnpm catalog:pin` prints and verifies. */
  readCalculation: async ({
    root,
    environment,
  }: {
    root: string;
    environment: NodeJS.ProcessEnv;
  }) =>
    command('catalog pin', ['-s', 'catalog:pin'], {
      cwd: root,
      env: environment,
    }),
  stageCatalog,
  checkSavedCatalog,
  releaseOperator: (args: string[]) => runCatalogReleaseOperator({ args }),
  cutover: runLocalTrialCutover,
  docker: (args: string[]) =>
    runCleanupDocker({ args, cleanupDeadline: createCleanupDeadline() }),
};
export type TrialDependencies = typeof trialDependencies;

/** The trial's files, all inside its own ignored directory. */
const trialFiles = (directory: string) => ({
  release: join(directory, 'trial-release.json'),
  characters: join(directory, 'characters.txt'),
});

/** No inherited deployment selector or override reaches a child command. */
function localOnly(environment: NodeJS.ProcessEnv) {
  const blanked = { ...environment };
  delete blanked.EP_CATALOG_TOKEN;
  for (const key of Object.keys(blanked))
    if (key.startsWith('CONVEX_')) blanked[key] = '';
  return blanked;
}

const savedReleaseSchema = z.strictObject({
  releaseNumber: z.number(),
  impactRunId: z.string(),
  schema: z.string(),
  calculation: z.string(),
});

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return undefined;
    throw error;
  }
}

/** The flags every release step names its local target with. */
const releaseTarget = (target: LocalTrialTarget, writeEpoch: number) => [
  '--deployment-name',
  target.name,
  '--deployment-url',
  target.url,
  '--target-kind',
  'local',
  '--admin-key-file',
  target.adminKeyFile,
  '--write-epoch',
  String(writeEpoch),
];

/** Prepare, allocate and reconcile the artifact on the trial instance. */
async function prepareRelease({
  target,
  writeEpoch,
  artifact,
  releaseNumber,
  use,
}: {
  target: LocalTrialTarget;
  writeEpoch: number;
  artifact: string;
  releaseNumber: number;
  use: TrialDependencies;
}) {
  const flags = releaseTarget(target, writeEpoch);
  const number = ['--number', String(releaseNumber)];
  await use.releaseOperator(['prepare', '--artifact', artifact, ...flags]);
  const allocation = z
    .looseObject({ stopped: z.string() })
    .parse(await use.releaseOperator(['allocate', ...number, ...flags]));
  if (allocation.stopped !== 'complete')
    throw new Error(`Identity allocation stopped: ${allocation.stopped}.`);
  // A run past its step budget resumes on the next call.
  for (let attempt = 0; attempt < 5; attempt++) {
    const reconciled = z
      .looseObject({ runId: z.string(), stopped: z.string() })
      .parse(await use.releaseOperator(['reconcile', ...number, ...flags]));
    if (reconciled.stopped === 'ready') return reconciled.runId;
    if (reconciled.stopped !== 'limit')
      throw new Error(`Reconciliation stopped: ${reconciled.stopped}.`);
  }
  throw new Error('Reconciliation did not finish; rerun `pnpm dev:trial`.');
}

async function checkedTrialRelease(
  root: string,
  directory: string,
  use: TrialDependencies,
) {
  const saved = await readJson(trialFiles(directory).release);
  const previous =
    saved === undefined ? undefined : savedReleaseSchema.parse(saved);
  if (previous) {
    if (
      previous.schema !== catalogRuntimeCompatibility.schema ||
      previous.calculation !== catalogRuntimeCompatibility.calculation
    )
      throw new TrialRefusal(
        'The saved trial requires its original application version. Keep its checkout or start a fresh trial.',
      );
    try {
      await use.checkSavedCatalog(root, directory, previous.releaseNumber);
    } catch {
      throw new TrialRefusal(
        'The saved trial differs from catalog.lock.json. Keep its original checkout or start a fresh trial. Discarding a trial deletes its characters.',
      );
    }
  }
  return previous;
}

/**
 * The trial's step between deploying and the identity sync: install the locked
 * release once, then cut the instance over to sheet authority, resuming from
 * whatever stage `initialMigration:status` reports. The target is the
 * backend `startLocalBackend` returned, never a file or flag.
 */
export async function prepareOwnerTrial({
  root,
  stage,
  catalogEnvironment = stage.environment,
  use = trialDependencies,
}: {
  root: string;
  stage: DeployedStage;
  catalogEnvironment?: NodeJS.ProcessEnv;
  use?: TrialDependencies;
}) {
  const { backend } = stage;
  if (
    backend.name !== trialInstance(root).name ||
    !isLocalConvexUrl(backend.url)
  )
    throw new TrialRefusal(
      'The trial runs only against its own local instance.',
    );
  const target = {
    name: backend.name,
    url: backend.url,
    adminKeyFile: backend.adminKeyFile,
  };
  const files = trialFiles(stage.directory);
  const environment = localOnly(stage.environment);
  const previous = await checkedTrialRelease(root, stage.directory, use);
  const outcome = await use.cutover({
    target,
    log: (line) => process.stdout.write(`${line}\n`),
    buildIdentity: async () => {
      // Without a commit the identity is the development build, `dev`.
      const withoutCommit = { ...environment };
      delete withoutCommit.COMMIT_REF;
      await stage.run({
        args: [
          'exec',
          'node',
          '--import',
          'tsx',
          'scripts/write-build-identity.ts',
        ],
        env: withoutCommit,
        cwd: root,
      });
      return join(root, 'public', 'build-identity.json');
    },
    release: {
      saved: async () => previous,
      prepare: async (writeEpoch): Promise<LocalTrialRelease> => {
        const calculation = (
          await use.readCalculation({ root, environment })
        ).trim();
        if (!/^sha256:[0-9a-f]{64}$/.test(calculation))
          throw new Error('pnpm catalog:pin printed no calculation identity.');
        const {
          artifact,
          releaseNumber,
          calculation: lockedCalculation,
          characters,
        } = await use
          .stageCatalog({
            root,
            directory: stage.directory,
            environment: {
              EP_CATALOG_CACHE: catalogEnvironment.EP_CATALOG_CACHE,
              EP_CATALOG_SOURCE: catalogEnvironment.EP_CATALOG_SOURCE,
              EP_CATALOG_TOKEN: catalogEnvironment.EP_CATALOG_TOKEN,
            },
          })
          .catch((error: unknown) => {
            throw new TrialRefusal(installDiagnostic(error));
          });
        if (lockedCalculation !== calculation)
          throw new TrialRefusal(
            'The locked release was built for another calculation.',
          );
        const summary =
          [
            `Party scope QUALIFIED for release ${releaseNumber}.`,
            ...characters.map((id) => `Character ${id}: complete`),
          ].join('\n') + '\n';
        await writeFile(files.characters, summary);
        process.stdout.write(summary);
        const impactRunId = await prepareRelease({
          target,
          writeEpoch,
          artifact,
          releaseNumber,
          use,
        });
        const release = {
          releaseNumber,
          impactRunId,
          schema: catalogRuntimeCompatibility.schema,
          calculation,
        };
        await writeFile(files.release, `${JSON.stringify(release)}\n`);
        return release;
      },
    },
  });
  if (outcome === 'already-open') {
    if (!previous)
      throw new TrialRefusal(
        'The open trial has no saved release identity. Restore the original trial files or use another checkout.',
      );

    const characters = await readFile(files.characters, 'utf8').catch(() => '');
    process.stdout.write(
      `The trial instance is already open under sheet authority.\n${characters}`,
    );
  }
}

/**
 * `pnpm dev:trial`: start the trial backend, deploy, cut it over with the
 * party release (once), sync development identities and serve the web app
 * against it until stopped.
 */
export async function runOwnerTrial({
  root,
  environment,
  secretKey,
  clerkHost,
  signal,
  use = trialDependencies,
}: {
  root: string;
  environment: NodeJS.ProcessEnv;
  secretKey: string;
  clerkHost: string;
  signal: AbortSignal;
  use?: TrialDependencies;
}) {
  const instance = trialInstance(root);
  assertTrialInstance(root, instance);
  await runLocalDevelopment({
    root,
    mode: 'serve',
    environment: localOnly(environment),
    secretKey,
    clerkHost,
    signal,
    use: use.development,
    instance,
    afterDeploy: (stage) =>
      prepareOwnerTrial({
        root,
        stage,
        use,
        catalogEnvironment: environment,
      }).catch((error: unknown) => {
        // A Docker, Clerk or command failure keeps its own fixed text.
        throw error instanceof HarnessFailure || error instanceof TrialRefusal
          ? error
          : new TrialRefusal(
              error instanceof Error ? error.message : String(error),
            );
      }),
  });
}

/**
 * `pnpm dev:trial --discard`: removes the trial container, its data volume
 * and its directory. Refused for any other instance than the trial's, and
 * for a container of that name without the trial's label.
 */
export async function discardOwnerTrial({
  root,
  name,
  use = trialDependencies,
}: {
  root: string;
  name: string;
  use?: Pick<TrialDependencies, 'docker'>;
}) {
  const trial = trialInstance(root);
  assertTrialInstance(root, trial);
  if (name !== trial.name)
    throw new TrialRefusal(
      `Only the trial instance (${trial.name}) is discarded.`,
    );
  const container = await use.docker([
    'ps',
    '-aq',
    '--filter',
    `name=^/${name}$`,
  ]);
  if (container) {
    const label = await use.docker([
      'inspect',
      '--format',
      `{{index .Config.Labels "${localBackendOwnerLabel}"}}`,
      container,
    ]);
    if (label !== name)
      throw localBackendFailure({ reason: 'ownership', name });
    await use.docker(['rm', '--force', container]);
  }
  await use.docker(['volume', 'rm', '--force', `${name}-data`]);
  await rm(trial.directory, { recursive: true, force: true });
  process.stdout.write(
    `Discarded the trial instance ${name}, its data and ${trial.directory}.\n`,
  );
}
