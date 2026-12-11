// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { readGraphInput } from '../../scripts/affected-tests';
import {
  commandClosureProblems,
  launchInventoryEntries,
} from './command-closure';
import { launchManifestCopies } from './launch-manifest';

// Per-book licensing (owner, 2026-11-25; pbl-inventory-slim): a content
// row's holds and frozen observations come from the inventory's own sources.
// The per-entry legal records were deleted (pbl-delete-legal-records).

const root = process.cwd();
const graph = readGraphInput(root);

// The base's first case without its loader assertions
// (pbl-delete-legal-records): the closure reaches the builders, and no module
// in it loads a module the graph cannot name.
it('reaches the builders from the inventory command and mvp:status, and loads no module it cannot name', () => {
  const { reached, problems } = commandClosureProblems(graph);
  for (const entry of launchInventoryEntries) expect(reached).toContain(entry);
  // The closure reaches the build and the verification builder.
  expect(reached).toContain('scripts/catalog/launch-inventory-build.ts');
  expect(reached).toContain('scripts/catalog/launch-verification-build.ts');
  expect(problems).toEqual([]);
});

type ClosureProbe = {
  name: string;
  path: string;
  prefix: string;
  replace?: readonly [string, string];
  expected: readonly string[];
};

/** The closure's problems on a scratch copy of the graph with one probe applied. */
function probed({ path, prefix, replace }: ClosureProbe) {
  const files = new Map(graph.files);
  const source = graph.files.get(path);
  const text = typeof source === 'string' ? source : '';
  files.set(path, `${prefix}\n${replace ? text.replace(...replace) : text}`);
  return commandClosureProblems({ ...graph, files }).problems;
}

const build = 'scripts/catalog/launch-inventory-build.ts';
const cli = 'scripts/catalog-launch-inventory.ts';
const verificationImport =
  "await import('./catalog/launch-verification-build.ts')";
// The base's two probes of an unnamed load, with a module that stays, and the
// round 1 reviewers' case: the CLI's verification import through a variable.
const closureProbes: readonly ClosureProbe[] = [
  {
    name: 'nonliteral dynamic import',
    path: build,
    prefix:
      "const builderModule = './launch-verification-build.ts';\nconst builder = await import(builderModule);",
    expected: [`${build}: loads a module it cannot name`],
  },
  {
    name: 'nonliteral require',
    path: build,
    prefix:
      "const path = './launch-verification-build.ts';\nconst builder = require(path);",
    expected: [`${build}: loads a module it cannot name`],
  },
  {
    name: "the CLI's verification import through a variable",
    path: cli,
    prefix:
      "const verificationBuilder = './catalog/launch-verification-build.ts';",
    replace: [verificationImport, 'await import(verificationBuilder)'],
    expected: [`${cli}: loads a module it cannot name`],
  },
];

it('finds the import each probe edits', () => {
  const source = graph.files.get(cli);
  expect(
    typeof source === 'string' && source.includes(verificationImport),
  ).toBe(true);
});

it.each(closureProbes)('judges the probe $name', (probe) => {
  expect(probed(probe)).toEqual(probe.expected);
});

it('has no readLaunchLegalInventories anywhere', () => {
  const named = [...graph.files].filter(
    ([path, source]) =>
      path !== 'tests/catalog/launch-inventory-reads.test.ts' &&
      typeof source === 'string' &&
      source.includes('readLaunchLegalInventories'),
  );
  expect(named.map(([path]) => path)).toEqual([]);
});

it('keeps no contentEvidence field on any committed inventory row, and only unreviewed frozen admissions that cite no legal record', async () => {
  const document: unknown = JSON.parse(
    await readFile('scripts/catalog/scopes/campaign-mvp-v1.json', 'utf8'),
  );
  const { rows } = launchManifestCopies(document)();
  expect(rows.filter((row) => 'contentEvidence' in row)).toEqual([]);
  // A content row's frozen admission is unreviewed and cites no legal record,
  // evidence id, disposition or assessment.
  expect(
    rows.filter(
      ({ catalogKey, admission }) =>
        catalogKey && admission.state !== 'unreviewed',
    ),
  ).toEqual([]);
  expect(
    rows.filter(({ admission }) =>
      admission.evidence.some((item) =>
        /scripts\/catalog\/legal\/|disposition|assessment/i.test(item),
      ),
    ),
  ).toEqual([]);
}, 120_000);
