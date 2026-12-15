import { normalizeCharacterSheetChoiceName } from '~/lib/character-sheet-archetype-helpers';
import type {
  CharacterSheetSnapshot,
  useCharacterSheet,
} from './use-character-sheet';

// Core Rulebook, Bard, Versatile Performance. The player chooses which
// bonus to roll. Substitution does not grant ranks or change prerequisites.
const skills = new Map<string, readonly string[]>(
  (
    [
      ['act', ['blf', 'dis']],
      ['comedy', ['blf', 'int']],
      ['dance', ['acr', 'fly']],
      ['keyboard-instruments', ['dip', 'int']],
      ['oratory', ['dip', 'sen']],
      ['percussion-instruments', ['han', 'int']],
      ['sing', ['blf', 'sen']],
      ['string-instruments', ['blf', 'dip']],
      ['wind-instruments', ['dip', 'han']],
    ] as const
  ).map(
    ([slug, keys]) =>
      [`everythingpath/bard-versatile-performance-${slug}`, keys] as const,
  ),
);

function isPerformancePick(
  entry: CharacterSheetSnapshot['calculated']['resolvedEntries'][number]['entry'],
) {
  return (
    'selectionSource' in entry &&
    entry.selectionSource?.kind === 'prompt' &&
    normalizeCharacterSheetChoiceName(entry.selectionSource.list) ===
      normalizeCharacterSheetChoiceName('Versatile Performance')
  );
}

export function performanceOptions(
  snapshot: ReturnType<typeof useCharacterSheet>['catalogSnapshot'],
) {
  const options = new Map<string, Set<string>>();
  if (!snapshot) return options;
  for (const { entry, counting } of snapshot.calculated.resolvedEntries) {
    if (!counting || !isPerformancePick(entry) || !('catalogEntryId' in entry))
      continue;
    const option = snapshot.catalogEntries.find(
      (row) => row._id === entry.catalogEntryId,
    );
    if (!option) continue;
    for (const key of skills.get(option.ruleIdentity) ?? []) {
      const skill = 'skill.' + key;
      const types = options.get(skill) ?? new Set<string>();
      types.add(option.name.replace(/^Versatile Performance \((.*)\)$/, '$1'));
      options.set(skill, types);
    }
  }
  return options;
}
