// pbl-released-companions (PRD #251): the admission gate a release build runs,
// on a released import's artifact, for the released companion tests. The
// gate's rows are read by the shared helper (`gateResultsOf`,
// released-admission.ts), imported unchanged; this module only names the
// class as these tests name it.
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import { readCommittedRegisterAdmission } from '../../scripts/catalog/register-admission';
import {
  gateResultsOf,
  type GateResult as SharedGateResult,
} from './released-admission';
import type { Artifact } from './rule-value-sheets';

/** The list the gate puts a row on. */
export type GateClass = SharedGateResult['class'];

/**
 * The gate's result for one key, as `gateResultsOf` gives it, with its class
 * as `kind`: every class keeps its reason (several rows of one key on one
 * list joined by newlines, in the gate's order) and the missing notices the
 * gate gives it (a failure none).
 */
export type GateResult = SharedGateResult extends infer Result
  ? Result extends { class: infer Kind }
    ? Omit<Result, 'class' | 'name'> & { kind: Kind }
    : never
  : never;

/** The gate's four lists, with the row types the gate gives them. */
export type GateLists = Parameters<typeof gateResultsOf>[0];

/**
 * Each key's result from the gate's four lists, through `gateResultsOf`: a
 * key with several rows on one list has that list's class with their reasons
 * joined (their missing notices must be equal); a key on two lists is
 * refused, naming both.
 */
export function gateResults(
  gate: GateLists,
  names: ReadonlyMap<string, string>,
) {
  const results = new Map<string, GateResult>();
  for (const [key, result] of gateResultsOf(gate, names))
    results.set(key, kindOf(result));
  return results;
}

/** A shared result with its class as `kind`, its name left out. */
function kindOf(result: SharedGateResult): GateResult {
  const { reason, missingNotices } = result;
  return result.class === 'failed'
    ? { kind: 'failed', reason, missingNotices: [] }
    : { kind: result.class, reason, missingNotices };
}

/**
 * The class the gate gives each row of the artifact, by key, with its reason
 * and missing notices (`gateResults`): the gate as a release build runs it
 * (`assessCatalogAdmission` with the committed notice register,
 * `readCommittedRegisterAdmission`), over the artifact's entries and
 * resources.
 */
export async function releasedGate(artifact: Artifact) {
  const names = new Map(
    [...artifact.catalog.entries, ...artifact.catalog.resources].map(
      (row) => [row.externalKey, row.name] as const,
    ),
  );
  return gateResults(
    assessCatalogAdmission({
      artifact,
      ...(await readCommittedRegisterAdmission()),
    }),
    names,
  );
}
