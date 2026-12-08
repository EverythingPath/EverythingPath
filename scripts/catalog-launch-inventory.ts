import { launchManifestSchema } from './catalog/launch-inventory-schema.ts';
import { launchInventoryArguments } from './catalog/launch-inventory-arguments.ts';
import {
  committedAttribution227Matches,
  requirePinnedPcgenLists,
} from './catalog/attribution/attribution-227-matches.ts';
import { verifyLaunchCheckpointAuthority } from './catalog/launch-checkpoint-audit.ts';
import { checkLaunchLegalAuthority } from './catalog/launch-legal-authority.ts';
import { readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildLaunchInventory } from './catalog/launch-inventory-build.ts';
import {
  inspectLaunchInventory,
  serializeLaunchInventory,
  launchInventoryHash,
  renderLaunchInventoryReport,
  renderLaunchInventoryOverview,
} from './catalog/launch-inventory.ts';
import {
  launchInventoryPaths,
  verifyLaunchInventoryPins,
} from './catalog/launch-inventory-pins.ts';
import {
  committedLaunchInventoryEncoding,
  launchInventoryDocuments,
  launchInventoryDocument,
  serializeLaunchInventoryDocument,
  parseLaunchInventory,
  parseLaunchInventoryDocument,
} from './catalog/launch-inventory-document.ts';

const argv = process.argv.slice(2);
// `--omissions --write | --check`: the retained omissions' own mode
// (`retained-omissions.ts`), which takes no other flag.
const omissions = argv.includes('--omissions')
  ? (() => {
      const [mode, ...rest] = argv.filter((arg) => arg !== '--omissions');
      if (rest.length || (mode !== '--write' && mode !== '--check'))
        throw new Error('--omissions needs exactly one of --write or --check.');
      return mode;
    })()
  : undefined;
const args = omissions ? new Set<string>() : launchInventoryArguments(argv);
// Then, before any mode runs: every mode reads the gate's matches, directly
// or through the committed inventory, so the pinned lists their
// reviewed-record lines read are read first, and a list the pinned store
// lacks stops the command here.
requirePinnedPcgenLists(committedAttribution227Matches);
const root = resolve('.');
const paths = launchInventoryPaths();
if (omissions) {
  // The scope's import set leaves the list out, so it is written before the
  // projection, which reads that import set (`--verify --write`).
  const { buildRetainedOmissions, runRetainedOmissions } =
    await import('./catalog/retained-omissions.ts');
  await runRetainedOmissions({
    write: omissions === '--write',
    build: () =>
      buildRetainedOmissions({
        repoRoot: root,
        systemPath: paths.pf1,
        contentPath: paths['pf1-content'],
      }),
  });
  process.exit(0);
}
const path = 'scripts/catalog/scopes/campaign-mvp-v1.json';
const markdown = 'docs/catalog-import/campaign-mvp-inventory.md';
const artifactNames = [
  'advanced',
  'authority',
  'checkpoints',
  'companions',
  'core',
  '',
].map((name) => `campaign-mvp-v1${name ? `.${name}` : ''}.json`);
const directory = 'scripts/catalog/scopes';
const verificationPath = join(directory, 'campaign-mvp-v1.verification.json');
let writtenManifest: unknown;
if (args.has('--verify')) {
  // The projection reads the committed inventory; `--check` keeps that current.
  const { buildLaunchVerification } =
    await import('./catalog/launch-verification-build.ts');
  const { runLaunchVerification } =
    await import('./catalog/launch-verification-command.ts');
  await runLaunchVerification({
    write: args.has('--write'),
    build: () =>
      buildLaunchVerification({
        repoRoot: root,
        systemPath: paths.pf1,
        contentPath: paths['pf1-content'],
      }),
    projection: verificationPath,
  });
  process.exit(0);
}
if (args.has('--write') || args.has('--check')) {
  await verifyLaunchInventoryPins(paths);
  await verifyLaunchCheckpointAuthority({ prdRoot: paths.prd });
  let manifest = await buildLaunchInventory({ paths, repoRoot: root });
  // The authority's Section 15 Registry binding is written by
  // catalog:launch-legal-authority --write, which runs first.
  await checkLaunchLegalAuthority({ inventory: manifest, repoRoot: root });
  if (args.has('--check')) {
    const stored = parseLaunchInventory(
      JSON.parse(await readFile(path, 'utf8')),
    );
    for (const field of launchManifestSchema.keyof().options) {
      if (
        launchInventoryHash(manifest[field]) !==
        launchInventoryHash(stored[field])
      )
        throw new Error(`Manifest differs from its pinned inputs: ${field}.`);
    }
  }
  // Retain the landed v2 representation's exact array ordering before sharing
  // across artifacts. Expanded set sorting alone changes historical row order.
  manifest = parseLaunchInventory(
    JSON.parse(serializeLaunchInventory(launchInventoryDocument(manifest))),
  );
  function* inputs(): Generator<readonly [string, unknown]> {
    for (const name of artifactNames)
      yield [
        name,
        name === 'campaign-mvp-v1.json'
          ? manifest
          : parseLaunchInventoryDocument(
              JSON.parse(readFileSync(join(directory, name), 'utf8')),
            ),
      ];
  }
  const compact = launchInventoryDocuments(
    inputs(),
    committedLaunchInventoryEncoding,
  );
  const artifacts = {
    ...compact.documents,
    'campaign-mvp-v1.records.json': compact.records,
  };
  for (const [name, document] of Object.entries(artifacts)) {
    const bytes = serializeLaunchInventoryDocument(document);
    const destination = join(directory, name);
    if (args.has('--write')) await writeFile(destination, bytes);
    else if (bytes !== (await readFile(destination, 'utf8')))
      throw new Error(`Noncanonical inventory storage: ${name}.`);
  }
  const overview = renderLaunchInventoryOverview(manifest);
  if (args.has('--write')) await writeFile(markdown, overview);
  else if ((await readFile(markdown, 'utf8')) !== overview)
    throw new Error('The inventory overview is stale.');
  if (args.has('--write')) writtenManifest = manifest;
}
const value: unknown =
  writtenManifest ?? JSON.parse(await readFile(path, 'utf8'));
const report = inspectLaunchInventory(value);
if (args.has('--report'))
  process.stdout.write(renderLaunchInventoryReport(value));
else if (args.has('--expanded')) writeJson(parseLaunchInventory(value));
else if (args.has('--diagnostics')) writeJson(report);
else
  process.stdout.write(
    `${JSON.stringify({ version: report.scopeVersion, identity: report.identity, roots: report.roots.length, checkpoints: report.checkpoints.length, rows: report.rowCount, pools: report.poolCount, inventoryErrors: report.inventoryErrors.length, outstandingRequirements: report.launchFailures.length, genericComplete: report.genericComplete, launchQualified: report.launchQualified, party: report.party.status }, null, 2)}\n`,
  );
// A successful inventory build/check does not hide failed completeness/qualification.
if (!args.has('--write') && !args.has('--check') && !report.genericComplete)
  process.exitCode = 1;

// Large diagnostic arrays are emitted incrementally, avoiding a second complete string in memory.
function writeJson(value: Record<string, unknown>) {
  process.stdout.write('{');
  let separator = '';
  for (const [key, item] of Object.entries(value)) {
    process.stdout.write(`${separator}${JSON.stringify(key)}:`);
    separator = ',';
    if (!Array.isArray(item)) {
      process.stdout.write(JSON.stringify(item));
      continue;
    }
    process.stdout.write('[');
    let itemSeparator = '';
    for (const entry of item) {
      process.stdout.write(`${itemSeparator}${JSON.stringify(entry)}`);
      itemSeparator = ',';
    }
    process.stdout.write(']');
  }
  process.stdout.write('}\n');
}
