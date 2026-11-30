// pbl-released-spells-2 (PRD #251): the admission gate's result for named
// entries imported from the pinned store, as a release decides it under
// per-book licensing (owner decision of 2026-11-25): the gate a build runs
// (`assessCatalogAdmission`) with the committed notice register
// (`readCommittedRegisterAdmission`), as `pnpm -s catalog:party-scope
// --status` runs it, never an Attribution Assessment's status. It gives each
// key's reason whole and its gate row's missing notices; a test pins the
// class and, for a row not admitted, what it is held on: the missing notices
// compared whole, or the one identifier its reason names (a hold's id, with
// `toContain`), not the reason's text, which cites records the plan deletes
// and changes by design (decision file, addendum 3).
import { readFile } from 'node:fs/promises';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import { importCatalog } from '../../scripts/catalog/import';
import { readCommittedRegisterAdmission } from '../../scripts/catalog/register-admission';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import { materializePinnedTree } from './pinned-sources';
import { releasedRecordFiles } from './released-entries';

/**
 * The gate's class of one key, with the name it gave the row, its reason and
 * its gate row's `missingNotices` (the required notices without a reviewed
 * notice, as the gate gives them; a failure has no gate row, so none: fix
 * r6, a union by class, the failure's list typed empty).
 */
export type GateResult =
  | {
      name: string;
      class: 'admitted' | 'held' | 'omitted';
      reason: string;
      missingNotices: readonly string[];
    }
  | {
      name: string;
      class: 'failed';
      reason: string;
      missingNotices: readonly [];
    };

/**
 * The gate's four lists, each with the row type `assessCatalogAdmission`
 * gives it (fix r5): the admission lists' rows carry a name and missing
 * notices, a failure row a key and a reason only.
 */
type GateRun = Pick<
  ReturnType<typeof assessCatalogAdmission>,
  'admitted' | 'held' | 'dependentOmissions' | 'failures'
>;

/**
 * Each key's result from the gate's four lists, a failure named by the
 * entry's name in `names`. pbl-released-feats-4 (fix r4): a key with several
 * rows on the same list has that list's class, its reasons joined by
 * newlines in the gate's order; their missing notices must be equal. A key
 * on two different lists is refused, naming both.
 */
export function gateResultsOf(
  gate: GateRun,
  names: ReadonlyMap<string, string>,
) {
  const results = new Map<string, GateResult>();
  const add = (externalKey: string, result: GateResult) => {
    const earlier = results.get(externalKey);
    if (!earlier) {
      results.set(externalKey, result);
      return;
    }
    if (earlier.class !== result.class)
      throw new Error(
        `The gate classed ${externalKey} on two lists: ${earlier.class} and ${result.class}.`,
      );
    if (
      JSON.stringify(earlier.missingNotices) !==
      JSON.stringify(result.missingNotices)
    )
      throw new Error(
        `The gate's ${result.class} rows for ${externalKey} give different missing notices.`,
      );
    results.set(externalKey, {
      ...earlier,
      reason: `${earlier.reason}\n${result.reason}`,
    });
  };
  for (const [state, rows] of [
    ['admitted', gate.admitted],
    ['held', gate.held],
    ['omitted', gate.dependentOmissions],
  ] as const)
    for (const { externalKey, name, reason, missingNotices } of rows)
      add(externalKey, { name, class: state, reason, missingNotices });
  for (const { externalKey, reason } of gate.failures)
    add(externalKey, {
      name: names.get(externalKey) ?? '',
      class: 'failed',
      reason,
      missingNotices: [],
    });
  return results;
}

/**
 * Imports the named Foundry keys' store records as a release scope
 * (`scopeKeys`: every key is selected, and a reference resolves only to a
 * named key) with the committed remaps and the reviewed curation, runs the
 * gate on the artifact with the committed register, and gives each named
 * key's result. Name every key a result depends on: a reference to a record
 * not named fails its entry as a broken reference. It refuses an empty list
 * and a key the gate gives no result for, naming it. The tree it imports is
 * removed however the import ends.
 */
export async function releasedAdmission(
  keys: readonly string[],
): Promise<ReadonlyMap<string, GateResult>> {
  if (keys.length === 0) throw new Error('Name at least one entry key.');
  const named = [...new Set(keys)];
  const remaps: unknown = JSON.parse(
    await readFile('scripts/catalog/reviewed-remaps.json', 'utf8'),
  );
  const tree = await materializePinnedTree(await releasedRecordFiles(named));
  let artifact: Awaited<ReturnType<typeof importCatalog>>;
  try {
    artifact = await importCatalog({
      systemPath: tree.systemPath,
      contentPath: tree.contentPath,
      remaps,
      curation: reviewedCuration,
      scopeKeys: named,
      wholeCorpus: false,
    });
  } finally {
    await tree.dispose();
  }
  const gate = assessCatalogAdmission({
    artifact,
    ...(await readCommittedRegisterAdmission()),
  });
  const results = gateResultsOf(
    gate,
    new Map(
      artifact.catalog.entries.map((entry) => [entry.externalKey, entry.name]),
    ),
  );
  const missing = named.filter((key) => !results.has(key));
  if (missing.length > 0)
    throw new Error(`The gate gives no result for ${missing.join(', ')}.`);
  return new Map(
    named.map((key) => {
      const result = results.get(key);
      if (!result) throw new Error(`The gate gives no result for ${key}.`);
      return [key, result];
    }),
  );
}
