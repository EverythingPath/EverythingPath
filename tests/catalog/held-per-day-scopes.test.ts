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
//
// held-five-formulas: no committed record is held, so this file holds those
// two in memory (the mock below), and the same imports show the committed
// records of the other per-day maxima the boundary held until their formulas
// read their favored-class reward applied, drafted: their entries carry the
// formula with the reward's term and read unverified (`curation.unreviewed`).
import { describe, expect, it, vi } from 'vitest';
import { openReleaseScope } from '../../scripts/catalog/release-scopes';
import type * as CurationData from '../../scripts/catalog/reviewed-curation-data';
import { importReleasedScopeArtifact } from './released-entries';

vi.mock(
  '../../scripts/catalog/reviewed-curation-data',
  async (importOriginal) => {
    const { reviewedCuration } = await importOriginal<typeof CurationData>();
    /** The two records this file holds, each for the reward it names. */
    const heldInMemory: Readonly<Record<string, string>> = {
      'pf1/7BfYNNkYjjBevun8':
        'Held in memory (held-per-day-scopes.test.ts) for rule/core/favored-class/roleplaying_game/advanced_players_guide/apg_abilities_race.lst:199.',
      'everythingpath/barbarian-mad-dog-rage':
        'Held in memory (held-per-day-scopes.test.ts) for rule/core/favored-class/roleplaying_game/advanced_players_guide/apg_abilities_race.lst:213.',
    };
    return {
      reviewedCuration: {
        ...reviewedCuration,
        ruleValues: reviewedCuration.ruleValues?.map((record) => {
          const heldReason = heldInMemory[record.externalKey];
          if (heldReason === undefined) return record;
          const { externalKey, descriptionSha256, outputs, rationale } = record;
          return {
            externalKey,
            descriptionSha256,
            outputs,
            rationale,
            status: 'held' as const,
            heldReason,
          };
        }),
      },
    };
  },
);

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

/**
 * What the import gives a committed record that applies drafted: its report
 * row, its entry's rule values and whether the entry reads unverified.
 */
const appliedDrafted = (artifact: Artifact, externalKey: string) => {
  const { rows, entry } = reported(artifact, externalKey);
  return {
    rows,
    ruleValues: entry?.ruleValues,
    unreviewed: artifact.curation.unreviewed.includes(externalKey),
  };
};
/** `appliedDrafted` for a record of one per-day maximum, `formula` its amount. */
const applied = (
  externalKey: string,
  {
    key,
    unit,
    formula,
  }: { key: string; unit: 'uses' | 'rounds' | 'points'; formula: string },
) => ({
  rows: [{ externalKey, status: 'applied' }],
  ruleValues: [{ kind: 'dailyMaximum', key, unit, amount: { formula } }],
  unreviewed: true,
});
const stunningFist = applied('pf1/2ausI8g6SsmbOpgF', {
  key: 'classFeat_stunningFist',
  unit: 'uses',
  formula:
    'max(@classLevel.monk, @classLevel.monkUnchained) + floor((@hitDice - max(@classLevel.monk, @classLevel.monkUnchained)) / 4) + floor(@favoredClassReward.stunningFist / 2)',
});

describe('a held per-day record in each release scope’s import (pbl-drafted-applies fix r2)', () => {
  it('campaign-party-v1, PCGen loaded: Ki Pool (UC), held in memory, is reported held with its reason and gives no rule value; Stunning Fist, as committed, applies drafted with its reward’s term', async () => {
    const scope = await openReleaseScope({ version: 'campaign-party-v1' });
    // versatile-performance-choice: + the nine Versatile Performance options;
    // claws-blo-admit: + one (7's and 10's two bloodrager Claws replace the
    // Sorcerer's one); abyssal-blo-row: + the Abyssal Bloodrager Bloodline's
    // four powers from 8th level.
    expect(scope.pcgenKeys).toHaveLength(969);
    const artifact = await importReleasedScopeArtifact(scope, {
      wholeCorpus: true,
    });
    const { rows, entry } = reported(artifact, 'pf1/7BfYNNkYjjBevun8');
    expect(rows).toEqual([
      {
        externalKey: 'pf1/7BfYNNkYjjBevun8',
        status: 'held',
        reason:
          'Held in memory (held-per-day-scopes.test.ts) for rule/core/favored-class/roleplaying_game/advanced_players_guide/apg_abilities_race.lst:199.',
      },
    ]);
    expect(entry?.ruleValues).toBeUndefined();
    expect(appliedDrafted(artifact, 'pf1/2ausI8g6SsmbOpgF')).toEqual(
      stunningFist,
    );
  }, 240_000);

  it('campaign-mvp-v1, which has no PCGen rows: Mad Dog Rage, held in memory, is reported held with its reason and gives no rule value; Rage, Stunning Fist and Bomb, as committed, apply drafted with their rewards’ terms', async () => {
    const scope = await openReleaseScope({ version: 'campaign-mvp-v1' });
    expect(scope.pcgenKeys).toBeUndefined();
    const artifact = await importReleasedScopeArtifact(scope, {
      wholeCorpus: true,
    });
    const { rows, entry } = reported(
      artifact,
      'everythingpath/barbarian-mad-dog-rage',
    );
    expect(rows).toEqual([
      {
        externalKey: 'everythingpath/barbarian-mad-dog-rage',
        status: 'held',
        reason:
          'Held in memory (held-per-day-scopes.test.ts) for rule/core/favored-class/roleplaying_game/advanced_players_guide/apg_abilities_race.lst:213.',
      },
    ]);
    expect(entry?.ruleValues).toBeUndefined();
    expect(
      [
        'pf1/WSqWT9ZIshtC5vlV',
        'pf1/2ausI8g6SsmbOpgF',
        'pf1/7gHiZBNHjwefbBLI',
      ].map((key) => appliedDrafted(artifact, key)),
    ).toEqual([
      applied('pf1/WSqWT9ZIshtC5vlV', {
        key: 'classFeat_rage',
        unit: 'rounds',
        formula:
          '4 + @ability.con.mod + 2 * (@classLevel.barbarian - 1) + @favoredClassReward.rageRound',
      }),
      stunningFist,
      applied('pf1/7gHiZBNHjwefbBLI', {
        key: 'classFeat_bomb',
        unit: 'uses',
        formula:
          'max(0, @classLevel.alchemist + @ability.int.mod + floor(@favoredClassReward.bomb / 2))',
      }),
    ]);
  }, 240_000);
});
