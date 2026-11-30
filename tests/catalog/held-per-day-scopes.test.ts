// @vitest-environment node
// pbl-drafted-applies fix r2, r3: a held per-day record through each release
// scope's import as the release operator runs it for a verified build
// (`importReleasedScopeArtifact` in released-entries.ts with `wholeCorpus`:
// the whole pinned store, the scope's import keys and, for
// campaign-party-v1, whose rows name PCGen archetypes, PCGen loaded with the
// scope's PCGen keys; `release-operator.ts`, `readBuildInputs`). The record is
// reported held with its reason in the import's curation report, and its
// entry carries no rule value. Verified, an entry the import lacks and the
// scope does not leave out is refused, so each test fails if its exclusion
// breaks (`ruleValueAbsence` in scripts/catalog/import.ts): Ki Pool (UC), a
// Foundry record outside the party scope's import keys, and Mad Dog Rage, a
// PCGen entry an import without PCGen does not emit (fix r3).
import { describe, expect, it } from 'vitest';
import { openReleaseScope } from '../../scripts/catalog/release-scopes';
import { importReleasedScopeArtifact } from './released-entries';

type Artifact = Awaited<ReturnType<typeof importReleasedScopeArtifact>>;

/** The import's report rows for one entry, and that entry if it emits one. */
const reported = (artifact: Artifact, externalKey: string) => ({
  rows: (artifact.curation.ruleValues ?? []).filter(
    (row) => row.externalKey === externalKey,
  ),
  entry: artifact.catalog.entries.find(
    (row) => row.externalKey === externalKey,
  ),
});

describe('a held per-day record in each release scope’s import (pbl-drafted-applies fix r2)', () => {
  it('campaign-party-v1, PCGen loaded: Ki Pool (UC) is reported held with its reason and gives no rule value', async () => {
    const scope = await openReleaseScope({ version: 'campaign-party-v1' });
    expect(scope.pcgenKeys).toHaveLength(955);
    const { rows, entry } = reported(
      await importReleasedScopeArtifact(scope, { wholeCorpus: true }),
      'pf1/7BfYNNkYjjBevun8',
    );
    expect(rows).toEqual([
      {
        externalKey: 'pf1/7BfYNNkYjjBevun8',
        status: 'held',
        reason:
          'Held by the per-day boundary (tests/catalog/rule-values-boundary.test.ts): rule/core/favored-class/roleplaying_game/advanced_players_guide/apg_abilities_race.lst:199 (Favored Class Bonus ~ Ki), a favored-class reward of a release scope, raises this maximum and the formula does not read it, so applied it would give a character who took the reward a wrong maximum. It applies nothing until the formula reads the reward and the record is drafted again.',
      },
    ]);
    expect(entry?.ruleValues).toBeUndefined();
  }, 240_000);

  it('campaign-mvp-v1, which has no PCGen rows: Mad Dog Rage is reported held with its reason and gives no rule value', async () => {
    const scope = await openReleaseScope({ version: 'campaign-mvp-v1' });
    expect(scope.pcgenKeys).toBeUndefined();
    const { rows, entry } = reported(
      await importReleasedScopeArtifact(scope, { wholeCorpus: true }),
      'everythingpath/barbarian-mad-dog-rage',
    );
    expect(rows).toEqual([
      {
        externalKey: 'everythingpath/barbarian-mad-dog-rage',
        status: 'held',
        reason:
          'Held by the per-day boundary (tests/catalog/rule-values-boundary.test.ts): rule/core/favored-class/roleplaying_game/advanced_players_guide/apg_abilities_race.lst:213 (Favored Class Bonus ~ Rage Round), a favored-class reward of a release scope, raises this maximum and the formula does not read it, so applied it would give a character who took the reward a wrong maximum. It applies nothing until the formula reads the reward and the record is drafted again.',
      },
    ]);
    expect(entry?.ruleValues).toBeUndefined();
  }, 240_000);
});
