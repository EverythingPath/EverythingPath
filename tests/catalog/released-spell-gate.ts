// pbl-released-spells-3 (PRD #251): the one matcher the released spell
// tests (released-spells-527 and released-spells-537, unit and integration)
// check a gate result with, and the expectation it takes. Of a result of
// released-admission.ts it carries what the decision file's third addendum
// says: the class; for a row held on books without a reviewed notice, the
// gate row's `missingNotices` compared whole; for a named hold (or the key
// an omission depends on), the one identifier its reason names. The reason's
// text is not pinned.
import { expect } from 'vitest';
import type { GateResult } from './released-admission';

/** What a test expects of one key's gate result. */
export type GateExpectation =
  | { class: 'admitted'; on?: never; names?: never; missingNotices?: never }
  | {
      class: 'held';
      /** Held on books without a reviewed notice. */
      on: 'notices';
      /** The gate row's `missingNotices`, whole. */
      missingNotices: readonly [string, ...string[]];
      names?: never;
    }
  | {
      class: 'held' | 'omitted' | 'failed';
      /** Held on a named hold, or omitted on the entry it depends on. */
      on: 'hold';
      /** The hold's id or the key its reason names; never empty. */
      names: string;
      missingNotices?: never;
    };

/**
 * Asserts a key's gate result against its expectation, `message` naming the
 * key in each assertion. It refuses a missing result and an empty hold
 * identifier (which every reason would contain).
 */
export function expectGateResult(
  result: GateResult | undefined,
  expected: GateExpectation,
  message: string,
) {
  if (!result) throw new Error(`No gate result for ${message}`);
  if (expected.on === 'hold' && expected.names.trim() === '')
    throw new Error(`${message}: an empty hold identifier`);
  expect(result.class, message).toBe(expected.class);
  if (expected.on === 'notices')
    expect(result.missingNotices, message).toEqual(expected.missingNotices);
  else if (expected.on === 'hold')
    expect(result.reason, message).toContain(expected.names);
}
