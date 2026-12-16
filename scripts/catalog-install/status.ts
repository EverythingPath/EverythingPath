import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import {
  currentCalculationIdentity as current,
  priorCalculationIdentity as prior,
} from '../../src/lib/catalog/calculation-identities.ts';
import { calculationServing } from '../../src/lib/catalog/calculation-window.ts';
import { productionActivatedCalculationIdentity as production } from '../../src/lib/catalog/production-calculation-identity.ts';
import { inspectCachedPair, localPair } from './cache.ts';
import { inspectUpgrade, readCatalogLock } from './lock.ts';

const { values } = parseArgs({
  options: {
    catalog: { type: 'string' },
    upgrade: { type: 'string' },
    base: { type: 'string' },
    contract: { type: 'boolean' },
  },
});
const root = process.cwd();
const catalog = values.catalog ?? process.env.EP_CATALOG_DIR;
const issues: string[] = [];
const unknown: string[] = [];
const commit = z.string().regex(/^[0-9a-f]{40}$/);
const revision = z.object({
  commit,
  tree: z.string().regex(/^[0-9a-f]{64}$/),
  files: z.number(),
});

function git(cwd: string, ...args: string[]) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function checkout(cwd: string) {
  const head = git(cwd, 'rev-parse', 'HEAD');
  const dirty = Boolean(
    git(cwd, 'status', '--porcelain', '--untracked-files=normal'),
  );
  if (dirty)
    issues.push(
      'Commit or isolate changes in ' +
        (cwd === root ? 'app' : 'catalog') +
        ' before using the reported HEAD.',
    );
  return { head, dirty };
}

function inputs(head: string) {
  if (!catalog) {
    unknown.push(
      'Supply --catalog with the trusted private checkout to compare exports.',
    );
    return;
  }
  const cwd = resolve(catalog);
  const state = checkout(cwd);
  const inspect = spawnSync(
    'python3',
    ['-B', 'scripts/inputs.py', 'inspect', '--app', root, '--revision', head],
    { cwd, encoding: 'utf8' },
  );
  if (inspect.status !== 0) {
    issues.push(
      'Check catalog inspect support and availability of both pinned Git histories.',
    );
    return state;
  }
  const { pinned, candidate } = z
    .object({ pinned: revision, candidate: revision })
    .parse(JSON.parse(inspect.stdout));
  if (candidate.commit !== head || candidate.tree !== pinned.tree)
    issues.push(
      'Different application export. Review changes and re-pin in an isolated catalog checkout.',
    );
  const installed =
    spawnSync('python3', ['-B', 'scripts/inputs.py', 'check'], { cwd })
      .status === 0;
  if (!installed)
    issues.push('Verify the installed catalog inputs in a clean checkout.');
  return { ...state, pinned, candidate, installed };
}

async function standalone() {
  let lock;
  try {
    lock = await readCatalogLock(root);
  } catch {
    issues.push(
      values.contract
        ? 'Contract A has no compatible lock. Build the standalone pair for B.'
        : 'Invalid or incompatible catalog.lock.json. Verify the standalone release.',
    );
    return;
  }
  try {
    const pair = await inspectCachedPair(process.env, lock);
    if (!pair)
      unknown.push(
        'Standalone pair unavailable locally. Supply the verified private cache.',
      );
    return { lock, verified: Boolean(pair) };
  } catch {
    issues.push(
      'Cached standalone pair failed verification. Check both files against the lock.',
    );
    return { lock, verified: false };
  }
}

async function upgrade() {
  if (!values.upgrade && !values.base) {
    unknown.push(
      'Upgrade not supplied. Use --upgrade and --base for an existing deployment.',
    );
    return;
  }
  try {
    if (values.upgrade && values.base)
      return await inspectUpgrade(await localPair(values.upgrade), values.base);
  } catch {
    // Invalid private input can include paths, raw content or URLs.
  }
  issues.push(
    'Verify --upgrade, its scope report and --base active artifact fingerprint.',
  );
}

async function status() {
  const app = checkout(root);
  const { engine } = z
    .object({
      engine: z.object({ commit, files: z.record(z.string(), z.string()) }),
    })
    .parse(JSON.parse(readFileSync('packages.lock.json', 'utf8')));
  const verified =
    spawnSync('python3', ['-B', 'scripts/source-packages.py', '--check'])
      .status === 0;
  if (!verified) issues.push('Restore the pinned engine in a fresh checkout.');
  const pin = spawnSync(
    process.execPath,
    ['--import', 'tsx', 'scripts/catalog-pin.ts'],
    { encoding: 'utf8' },
  );
  const measured = pin.stdout?.trim();
  if (pin.status !== 0 || measured !== current)
    issues.push(
      'Review the measured calculation and dependency list before rotation.',
    );
  const serving = production && calculationServing(production);
  if (serving === 'outside-window')
    issues.push(
      'The candidate drops the recorded production identity. Rebuild from a compatible base.',
    );
  if (!production) unknown.push('No production identity recorded.');
  const report = {
    app,
    engine: {
      commit: engine.commit,
      files: Object.keys(engine.files).length,
      verified,
    },
    calculation: { current, prior, measured, production, serving },
    catalog: inputs(app.head),
    standalone: await standalone(),
    upgrade: await upgrade(),
    issues,
    unknown,
  };
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  if (issues.length) process.exitCode = 1;
}
status().catch(() => {
  process.stderr.write(
    'Cannot inspect the local revisions. Check the Git checkouts, package lock and tool versions.\n',
  );
  process.exitCode = 1;
});
