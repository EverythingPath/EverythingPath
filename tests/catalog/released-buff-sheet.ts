// pbl-released-buffs (PRD #251): the buff resolver and sheet tests' seam over
// entries imported with importReleasedEntries. It builds what the buff batch
// adapters built from their preview (tests/fixtures/buffs-547/sheet.ts,
// pf-buffs-548/sheet.ts and pf-buffs-549/sheet.ts, the same code in each:
// `buffEntry`, `buffModifiers`, `buffSituations`, `total`) from imported
// entries instead, looking a buff up by the name a batch test used
// (released-buff-keys.ts) and checking the imported entry carries it; and
// it runs the admission gate on the released import as the release does.
import { expect } from 'vitest';
import { z } from 'zod';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import { readCommittedRegisterAdmission } from '../../scripts/catalog/register-admission';
import { importedCatalogEntrySchema } from '../../src/lib/catalog/imported-entry-schema';
import {
  catalogModifierTargets,
  modifierConditionSchema,
  personalBonusTypes,
  resolveSheet,
  type InputSourcedModifier,
  type LeafTarget,
  type ResolveOptions,
} from '../../src/lib/character-sheet';
import type { ReleasedEntry } from './released-entries';
import type { Artifact } from './rule-value-sheets';
import { buffBatches, type BuffBatch } from './released-buff-keys';

export type ReleasedEntries = ReadonlyMap<string, ReleasedEntry>;

/**
 * A buff Modifier as the batch adapters took it: a catalog target other than
 * a chosen ability, a personal bonus type, a number or a formula, an optional
 * condition and stacking flag, and nothing else.
 */
const modifierSchema = z.strictObject({
  target: z.enum(catalogModifierTargets).exclude(['ability.$choice']),
  bonusType: z.enum(personalBonusTypes),
  value: z.union([z.number(), z.strictObject({ formula: z.string() })]),
  condition: modifierConditionSchema.optional(),
  stacksWithinEntry: z.literal(true).optional(),
});

/**
 * An imported entry as the importer emitted it, once it has the shape the
 * batch previews held (`importedCatalogEntrySchema`, as the batch adapters
 * parsed their previews); it refuses a missing key. The entry returned is the
 * emitted one, not the parsed copy, so a field the schema does not know (and
 * would drop) stays for the cases that compare it.
 */
export function importedBuff(entries: ReleasedEntries, key: string) {
  const row = entries.get(key);
  if (!row) throw new Error(`${key} was not imported`);
  importedCatalogEntrySchema.parse(row);
  return row;
}

export type ImportedBuff = ReturnType<typeof importedBuff>;

/** A Situation a buff's Modifiers name: shared, or local to its sheet entry. */
export type BuffSituation = string | { local: string; sheetEntryId: string };

/** A statistic's total with these buffs switched on. */
export function total(
  modifiers: readonly InputSourcedModifier[],
  target: LeafTarget,
  options: ResolveOptions = {},
) {
  return resolveSheet(modifiers, options)[target].total;
}

/**
 * The lookups one buff batch's tests made over their preview, over the
 * imported entries:
 *
 * - `entry(name)`, the batch's buff of that name (its key from
 *   released-buff-keys.ts; the imported entry must carry the name);
 * - `modifiers(name, { casterLevel })`, its Modifiers as switched-on sheet
 *   input, each parsed as the batch adapters parsed it (a Modifier outside
 *   that shape throws), with the effect's caster level when one is given and
 *   its key as sheet entry, catalog entry and Source;
 * - `situations(name)`, the shared and local Situations its Modifiers name,
 *   in Modifier order, each once.
 */
export function buffBatch(entries: ReleasedEntries, batch: BuffBatch) {
  const keys: Readonly<Record<string, string>> = buffBatches[batch].named;
  function entry(name: string) {
    const key = keys[name];
    if (key === undefined) throw new Error(`${batch} names no buff ${name}`);
    const row = importedBuff(entries, key);
    if (row.name !== name)
      throw new Error(`${key} is ${row.name}, not ${name}`);
    return row;
  }
  function modifiers(
    name: string,
    { casterLevel }: { casterLevel?: number } = {},
  ): InputSourcedModifier[] {
    const row = entry(name);
    return row.modifiers.map((raw, modifierIndex) => ({
      ...modifierSchema.parse(raw),
      modifierIndex,
      ...(casterLevel === undefined ? {} : { effectCasterLevel: casterLevel }),
      sheetEntryId: row.externalKey,
      catalogEntryId: row.externalKey,
      source: row.externalKey,
      entryName: row.name,
      builtIn: false,
    }));
  }
  function situations(name: string) {
    const row = entry(name);
    const out: BuffSituation[] = [];
    for (const modifier of row.modifiers) {
      const scope = modifier.condition?.situation;
      if (!scope) continue;
      if (typeof scope === 'string') out.push(scope);
      else if ('local' in scope)
        out.push({ local: scope.local, sheetEntryId: row.externalKey });
    }
    return out.filter(
      (scope, index) =>
        out.findIndex(
          (other) => JSON.stringify(other) === JSON.stringify(scope),
        ) === index,
    );
  }
  return { entry, modifiers, situations };
}

/** Where the admission gate puts an entry. */
export type GateState = 'admitted' | 'held' | 'dependentOmission' | 'failure';

/**
 * The admission gate's result for one entry of a released import: an entry
 * on one of the three admission lists carries its gate row's missing
 * notices; a failure carries none (`undefined`), as the gate gives it.
 */
export type GateResult =
  | {
      class: Exclude<GateState, 'failure'>;
      reason: string;
      missingNotices: readonly string[];
    }
  | { class: 'failure'; reason: string; missingNotices: undefined };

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
 * Each key's result from the gate's four lists. pbl-released-feats-4 (fix
 * r4): a key with several rows on the same list has that list's class, its
 * reasons joined by newlines in the gate's order; their missing notices must
 * be equal. A key on two different lists is refused, naming both.
 */
export function gateStatesOf(gate: GateRun) {
  const states = new Map<string, GateResult>();
  const add = (externalKey: string, result: GateResult) => {
    const earlier = states.get(externalKey);
    if (!earlier) {
      states.set(externalKey, result);
      return;
    }
    if (earlier.class !== result.class)
      throw new Error(
        `The gate puts ${externalKey} on two lists: ${earlier.class} and ${result.class}`,
      );
    if (
      JSON.stringify(earlier.missingNotices) !==
      JSON.stringify(result.missingNotices)
    )
      throw new Error(
        `The gate's ${result.class} rows for ${externalKey} give different missing notices`,
      );
    states.set(externalKey, {
      ...earlier,
      reason: `${earlier.reason}\n${result.reason}`,
    });
  };
  for (const [state, rows] of [
    ['admitted', gate.admitted],
    ['held', gate.held],
    ['dependentOmission', gate.dependentOmissions],
  ] as const)
    for (const { externalKey, reason, missingNotices } of rows)
      add(externalKey, { class: state, reason, missingNotices });
  for (const { externalKey, reason } of gate.failures)
    add(externalKey, { class: 'failure', reason, missingNotices: undefined });
  return states;
}

/**
 * The admission gate's result for each entry of a released import, by key:
 * `assessCatalogAdmission` on the artifact `importReleasedEntries` returns,
 * with the committed notice register and frozen stored notices
 * (`readCommittedRegisterAdmission`), as `pnpm -s catalog:party-scope
 * --status` runs it on the whole import: the list it puts the entry on, the
 * reason it gives and the row's missing notices (`gateStatesOf`: several
 * rows on one list are one class; two lists are refused).
 */
export async function releasedGateStates(artifact: Artifact) {
  return gateStatesOf(
    assessCatalogAdmission({
      artifact,
      ...(await readCommittedRegisterAdmission()),
    }),
  );
}

/**
 * What a test expects of the gate for one entry, in one of four forms: an
 * admitted entry, its class alone; one held for missing notices, the gate
 * row's missing notices whole; one held on a named hold or omitted for an
 * entry it depends on, the hold's id or that entry's key, which its reason
 * names; any other entry not admitted (held on a missing assessment, failed
 * on an unresolved reference), its class alone.
 */
export type GateExpectation =
  | { class: 'admitted'; names?: never; missingNotices?: never }
  | {
      class: 'held';
      names?: never;
      missingNotices: readonly [string, ...string[]];
    }
  | {
      class: 'held' | 'dependentOmission';
      names: string;
      missingNotices?: never;
    }
  | { class: 'held' | 'failure'; names?: never; missingNotices?: never };

/**
 * The gate puts the entry (`state`, its result from `releasedGateStates`)
 * on the expectation's list. For an entry it does not
 * admit, its row's missing notices equal the expectation's list (none where
 * the expectation names none: an empty list, or no list on a failure row),
 * and its reason names the expectation's hold id or key, if it has one.
 */
export function expectGateResult(
  state: GateResult | undefined,
  label: string,
  expected: GateExpectation,
) {
  expect(state?.class, label).toBe(expected.class);
  if (expected.class === 'admitted') return;
  expect(state?.missingNotices, label).toEqual(
    expected.missingNotices ?? (expected.class === 'failure' ? undefined : []),
  );
  if (expected.names !== undefined)
    expect(state?.reason, label).toContain(expected.names);
}
