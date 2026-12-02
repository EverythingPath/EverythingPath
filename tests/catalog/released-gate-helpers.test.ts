// @vitest-environment node
// pbl-released-feats-4 (fix r4): the two helpers that collect the admission
// gate's rows for a released import (`gateStatesOf` in released-buff-sheet.ts,
// `gateResultsOf` in released-admission.ts) give a key with several rows on
// one list that list's class, its reasons kept in the gate's order, and
// refuse a key on two lists, naming both. The gate gives one entry two
// failure rows (a refused rule-value record and a broken reference: Bloodrage
// on the feats-357 import, since pbl-drafted-applies).
import { describe, expect, it } from 'vitest';
import { gateResultsOf, type GateResult } from './released-admission';
import { gateStatesOf } from './released-buff-sheet';

const key = 'pf1/5op6M5xchCJNsYRt';
const refused =
  'Refused rule-value record: reviewed against another description.';
const broken = 'Broken structure or reference: unresolved imported reference.';
const empty = { admitted: [], held: [], dependentOmissions: [], failures: [] };
const heldRow = {
  externalKey: key,
  name: 'Bloodrage',
  reason: 'no declared book and no scripted match',
  requiredNotices: [],
  missingNotices: [],
  evidence: [],
};
// Fix r5: a failure-shaped row (a key and a reason) and the names map, short
// for the type-level checks below, each of which must stay on one line.
const failure = { externalKey: key, reason: broken };
const names = new Map([[key, 'Bloodrage']]);

describe('gateStatesOf (released-buff-sheet.ts)', () => {
  it('gives a key with two failure rows the failure class, both reasons in the gate order', () => {
    const states = gateStatesOf({
      ...empty,
      failures: [
        { externalKey: key, reason: refused },
        { externalKey: key, reason: broken },
      ],
    });
    expect(states.get(key)).toEqual({
      class: 'failure',
      reason: `${refused}\n${broken}`,
      missingNotices: undefined,
    });
  });

  it('refuses a key on two lists, naming both', () => {
    expect(() =>
      gateStatesOf({
        ...empty,
        held: [heldRow],
        failures: [{ externalKey: key, reason: broken }],
      }),
    ).toThrow(`The gate puts ${key} on two lists: held and failure`);
  });
});

describe("the helpers take the gate's own row types (fix r5)", () => {
  it('compile an admission row and a failure row on their own lists, and reject a failure-shaped row on each admission list', () => {
    const checks = [
      () => gateStatesOf({ ...empty, held: [heldRow], failures: [failure] }),
      () =>
        gateResultsOf(
          { ...empty, held: [heldRow], failures: [failure] },
          names,
        ),
      // @ts-expect-error A failure-shaped row on the admitted list.
      () => gateStatesOf({ ...empty, admitted: [failure] }),
      // @ts-expect-error A failure-shaped row on the held list.
      () => gateStatesOf({ ...empty, held: [failure] }),
      // @ts-expect-error A failure-shaped row on the dependent omissions.
      () => gateStatesOf({ ...empty, dependentOmissions: [failure] }),
      // @ts-expect-error A failure-shaped row on the admitted list.
      () => gateResultsOf({ ...empty, admitted: [failure] }, names),
      // @ts-expect-error A failure-shaped row on the held list.
      () => gateResultsOf({ ...empty, held: [failure] }, names),
      // @ts-expect-error A failure-shaped row on the dependent omissions.
      () => gateResultsOf({ ...empty, dependentOmissions: [failure] }, names),
    ];
    const failed: GateResult = {
      name: 'Bloodrage',
      class: 'failed',
      reason: broken,
      missingNotices: [],
    };
    // @ts-expect-error Fix r6: a failed result carries no missing notices.
    const noticed: GateResult = { ...failed, missingNotices: ['PZO1110'] };
    expect(checks).toHaveLength(8);
    expect([failed, noticed]).toHaveLength(2);
  });
});

describe('gateResultsOf (released-admission.ts)', () => {
  it('gives a key with two failure rows the failed class, both reasons in the gate order', () => {
    const results = gateResultsOf(
      {
        ...empty,
        failures: [
          { externalKey: key, reason: refused },
          { externalKey: key, reason: broken },
        ],
      },
      new Map([[key, 'Bloodrage']]),
    );
    expect(results.get(key)).toEqual({
      name: 'Bloodrage',
      class: 'failed',
      reason: `${refused}\n${broken}`,
      missingNotices: [],
    });
  });

  it('refuses a key on two lists, naming both', () => {
    expect(() =>
      gateResultsOf(
        {
          ...empty,
          held: [heldRow],
          failures: [{ externalKey: key, reason: broken }],
        },
        new Map([[key, 'Bloodrage']]),
      ),
    ).toThrow(`The gate classed ${key} on two lists: held and failed.`);
  });
});
