// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  priorCalculationIdentity,
  supersededCalculationIdentities,
} from '../../src/lib/catalog/calculation-identities';
import { catalogRuntimeCompatibility } from '../../src/lib/catalog/runtime-compatibility';
import {
  featReleaseFixtureCalculation,
  findReleaseCompatibilityProblems,
} from './release-compatibility';

// Moved from batch-ownership.test.ts, which went with the per-entry legal
// records (pbl-delete-legal-records): the check stays.
describe('a release fixture compatibility check', () => {
  const recordedCalculation = featReleaseFixtureCalculation;
  const schema = catalogRuntimeCompatibility.schema;

  it('accepts the identity the release recorded, whatever the current one', () => {
    expect(
      findReleaseCompatibilityProblems({
        compatibility: { schema, calculation: recordedCalculation },
        recordedCalculation,
      }),
    ).toEqual([]);
    expect([
      catalogRuntimeCompatibility.calculation,
      priorCalculationIdentity,
      ...supersededCalculationIdentities,
    ]).toContain(recordedCalculation);
  });

  it('rejects another identity, an unknown one or another schema', () => {
    const oldest = supersededCalculationIdentities.at(-1) ?? '';
    expect(
      findReleaseCompatibilityProblems({
        compatibility: { schema, calculation: oldest },
        recordedCalculation,
      }),
    ).toEqual([
      `calculation ${oldest} is not the recorded ${recordedCalculation}`,
    ]);
    expect(
      findReleaseCompatibilityProblems({
        compatibility: { schema, calculation: 'sha256:unknown' },
        recordedCalculation: 'sha256:unknown',
      }),
    ).toEqual(['calculation sha256:unknown is not a known identity']);
    expect(
      findReleaseCompatibilityProblems({
        compatibility: {
          schema: 'character-sheet-v0',
          calculation: recordedCalculation,
        },
        recordedCalculation,
      }),
    ).toEqual(['schema character-sheet-v0 is not character-sheet-v1']);
  });
});
