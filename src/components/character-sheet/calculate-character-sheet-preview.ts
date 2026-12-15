import type {
  CharacterSheetInput,
  ResolveOptions,
} from '~/lib/character-sheet';
import { companionCalculationOptions } from '~/lib/character-sheet-companion-calculation-inputs';
import { calculateCharacterSheetForRelease } from '~/lib/catalog/calculation-dispatch';
import { catalogRuntimeCompatibility } from '~/lib/catalog/runtime-compatibility';
import { reviewedCastingTablesSchema } from '~/lib/character-sheet-casting-tables';
import type { CharacterSheetSnapshot } from './use-character-sheet';

function previewResources(snapshot: CharacterSheetSnapshot) {
  const resources = snapshot.catalogView?.resources;
  if (!resources) return undefined;
  return {
    castingTables: resources.castingTables
      ? reviewedCastingTablesSchema.parse(resources.castingTables)
      : undefined,
  };
}

/** Saved totals and local previews use the same selected calculation behavior. */
export function calculateCharacterSheetPreview(
  snapshot: CharacterSheetSnapshot,
  {
    entries = snapshot.entries,
    situations,
  }: {
    entries?: CharacterSheetInput['entries'];
    situations?: ResolveOptions['situations'];
  } = {},
) {
  const base = snapshot.entries.find((row) => row.kind === 'base')?.state;
  const { familiarBaseCreatureKey } = snapshot.character;
  return calculateCharacterSheetForRelease(
    snapshot.catalogView?.calculationIdentity ??
      catalogRuntimeCompatibility.calculation,
    {
      entries,
      catalogEntries: snapshot.catalogEntries,
      companionProgression: base?.companionProgression,
      cohortEquivalence: base?.cohortEquivalence,
      familiarBaseCreatureKey,
      characterKind: snapshot.character.kind,
      sheetMode: snapshot.character.sheetMode,
      resources: previewResources(snapshot),
      retired: snapshot.catalogView?.retired,
    },
    {
      situations,
      ...companionCalculationOptions(snapshot.companionCalculationInputs),
      familiar: snapshot.calculated.familiar
        ? {
            baseCreatureKey: familiarBaseCreatureKey,
            linkedInputs: snapshot.calculated.familiar.linkedInputs,
          }
        : undefined,
    },
  );
}
