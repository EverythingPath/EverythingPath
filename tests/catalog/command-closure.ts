import type { readGraphInput } from '../../scripts/affected-tests';
import { globTargets } from '../../scripts/affected-tests/glob';
import {
  moduleResolver,
  scanModule,
  type ModuleScan,
} from '../../scripts/affected-tests/scan';

/**
 * The module closure of the launch inventory's command and `mvp:status`, over
 * the repository graph's own functions (`scripts/affected-tests.ts`), with no
 * analysis of import forms: restored from the base's legal-loader-reach.ts
 * without its loader rules when the loader was deleted
 * (pbl-delete-legal-records).
 */
export const launchInventoryEntries = [
  'scripts/catalog-launch-inventory.ts',
  'scripts/mvp-status.ts',
] as const;
/**
 * Reachable modules that load a module they cannot name or call a glob the
 * graph cannot read, each with its reason. None does today.
 */
export const unnamedLoads: ReadonlyMap<string, string> = new Map();

type GraphInput = ReturnType<typeof readGraphInput>;

/**
 * R: every module the entries reach over the graph's module edges and the
 * targets of its readable `import.meta.glob` calls, with each one's scan.
 */
function reachable({ files, compilerOptions }: GraphInput) {
  const resolve = moduleResolver(files, compilerOptions);
  const paths = [...files.keys()];
  const scans = new Map<string, ModuleScan | undefined>();
  const queue: string[] = [...launchInventoryEntries];
  for (let path = queue.pop(); path !== undefined; path = queue.pop()) {
    if (scans.has(path)) continue;
    const source = files.get(path);
    const scan =
      typeof source === 'string' ? scanModule(path, source) : undefined;
    scans.set(path, scan);
    queue.push(
      ...(scan?.modules ?? []).flatMap((specifier) => resolve(specifier, path)),
      ...(scan?.globs ?? []).flatMap((call) => globTargets(call, paths)),
    );
  }
  return { scans };
}

/**
 * What the entries' closure cannot show: a reachable module loads a module it
 * cannot name or calls an unreadable glob, unless `unnamedLoads` lists it.
 * Empty when none holds.
 */
export function commandClosureProblems(graph: GraphInput) {
  const { scans } = reachable(graph);
  const problems: string[] = [];
  for (const [path, scan] of [...scans].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const source = graph.files.get(path);
    if (!scan || typeof source !== 'string') continue;
    if (
      (scan.importsUnnamed ||
        scan.globs.some(({ patterns }) => patterns === null)) &&
      !unnamedLoads.has(path)
    )
      problems.push(`${path}: loads a module it cannot name`);
  }
  return { reached: new Set(scans.keys()), problems };
}
