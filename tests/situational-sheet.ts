import {
  calculateCharacterSheet,
  type CharacterSheetInput,
  type ResolvedStatistic,
} from '../src/lib/character-sheet';
import type { RequestedSituation } from '../src/lib/character-sheet-situations';

/**
 * Reading Situational Modifiers off a saved sheet, shared by the
 * class-feature level-grant family's Situational proof
 * (`convex/characterSheetFeatureGrantsSituational.integration.test.ts`) and
 * the party's (`convex/classSituationalParty.integration.test.ts`): a
 * feature's conditional lines on a statistic, the requested Situations its
 * local Situation is, and the sheet as if they held.
 */
type Statistic = Pick<ResolvedStatistic, 'conditional'>;
type SavedSheet = Omit<CharacterSheetInput, 'characterKind'> & {
  character: { kind: CharacterSheetInput['characterKind'] };
};

/** The sheet as if these Situations held, from one read's own data. */
export function resolved(
  sheet: SavedSheet,
  situations: readonly RequestedSituation[],
) {
  return calculateCharacterSheet(
    { ...sheet, characterKind: sheet.character.kind },
    { situations: [...situations] },
  );
}

/** A feature's conditional lines on a statistic, one per Grant. */
export function conditionalOf(statistic: Statistic, key: string) {
  return statistic.conditional
    .filter((row) => row.source === key)
    .map(({ value, bonusType, condition }) => ({
      value,
      bonusType,
      situation: condition?.situation,
    }));
}

/** The requested Situations a feature's local Situation is, one per Grant. */
export function localSituations(
  statistic: Statistic,
  key: string,
  name: string,
): RequestedSituation[] {
  return statistic.conditional
    .filter(
      ({ source, condition }) =>
        source === key &&
        typeof condition?.situation === 'object' &&
        'local' in condition.situation &&
        condition.situation.local === name,
    )
    .map(({ sheetEntryId }) => ({ local: name, sheetEntryId }));
}
