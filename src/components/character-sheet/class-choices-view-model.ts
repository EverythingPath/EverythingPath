import type { Id } from '@convex/_generated/dataModel';
import { projectHeldCatalog } from '~/lib/catalog-copy-references';
import { buildCharacterSheetClassesView } from './character-sheet-classes-view-model';
import type {
  CatalogChoicesByIdsState,
  CatalogChoicesState,
} from './use-catalog-choices';

// The Class Levels block's class choices from its own class answer
// (docs/catalog-kind-pickers-ui-contract.md, "Classes and archetypes"):
// one `byKind('class')` question for the block, and a `byIds` question for
// a switch target's class features the sheet does not hold.

type ClassesSnapshot = Parameters<typeof buildCharacterSheetClassesView>[0];
type ClassesView = ReturnType<typeof buildCharacterSheetClassesView>;
type ClassChoice = ClassesView['choices'][number];
type EntryId = Id<'characterSheetEntry'>;
type ClassId = Id<'catalogEntry'>;

/** The texts the class block shows from its answers; the empty line exists. */
export const classChoicesCopy = {
  classes: {
    loading: 'Loading classes…',
    failed: 'Classes could not be loaded.',
    empty: 'No classes available.',
  },
  classFeatures: {
    loading: 'Loading class features…',
    failed: 'Class features could not be loaded.',
  },
  retry: 'Try again',
} as const;

/** An answer not yet ready: its status line, or its failure with Try again. */
export type ClassChoicesWaiting =
  | { kind: 'loading'; status: string }
  | { kind: 'failed'; alert: string; retryLabel: string; retry: () => void };

/** The class panel's place for its cards. */
export type ClassPanelList =
  | ClassChoicesWaiting
  | { kind: 'empty'; status: string }
  | { kind: 'ready'; choices: ClassChoice[] };

/** A class's "Rules used" control. */
export type RulesUsed =
  | { kind: 'hidden' }
  | {
      kind: 'shown';
      choices: ReturnType<ClassesView['rulesChoicesFor']>;
      /** Whether the control opens the Rules panel. */
      isOpenEnabled: boolean;
    };

/**
 * The class the player picked for the next level, kept by the block with
 * the name and hit die its card had: Unspecified, or a class.
 */
export type PickedNextLevelClass =
  | { kind: 'unspecified' }
  | { kind: 'class'; classEntryId: ClassId; name: string; hitDie: number };

/** The class a new level is added with. */
export type NextLevelClass = {
  classEntryId: ClassId;
  name: string;
  hitDie: number;
};

function waiting(
  choices: Exclude<CatalogChoicesState, { kind: 'ready' }>,
  copy: { loading: string; failed: string },
): ClassChoicesWaiting {
  return choices.kind === 'failed'
    ? {
        kind: 'failed',
        alert: copy.failed,
        retryLabel: classChoicesCopy.retry,
        retry: choices.retry,
      }
    : { kind: 'loading', status: copy.loading };
}

/** The sheet's own class definition for an ID, by its name and hit die. */
function sheetClass(snapshot: ClassesSnapshot, classEntryId: string | null) {
  const definition = snapshot.catalogEntries.find(
    (entry) => entry._id === classEntryId,
  );
  return definition?.detail.kind === 'class' && 'hitDie' in definition.detail
    ? {
        classEntryId: definition._id,
        name: definition.name,
        hitDie: definition.detail.hitDie,
      }
    : null;
}

/**
 * What the Class Levels block shows from its class answer
 * (`useCatalogChoices` with `byKind('class')`): the class panel's status
 * line, failure, empty line or cards; "Rules used" for a level; each row's
 * class by name and hit die; and the next level's class. A ready answer
 * gives what the sheet view built from the sheet read's list gives
 * (`buildCharacterSheetClassesView`). Under read-only maintenance the
 * answer still loads and Rules used still shows; the class field and Rules
 * used do not open, described by the block's reason.
 */
export function buildClassChoicesView(
  snapshot: ClassesSnapshot,
  {
    choices,
    isReadOnly,
  }: {
    choices: CatalogChoicesState;
    /** Read-only maintenance. */
    isReadOnly: boolean;
  },
) {
  const answer =
    choices.kind === 'ready'
      ? buildCharacterSheetClassesView(
          snapshot,
          choices.definitions,
          choices.heldDefinitionIds,
        )
      : null;
  // A ready answer's view, else the sheet's own classes: what the rows read.
  const sheet = answer ?? buildCharacterSheetClassesView(snapshot, [], []);
  let panel: ClassPanelList;
  if (choices.kind !== 'ready')
    panel = waiting(choices, classChoicesCopy.classes);
  else if (answer && answer.choices.length > 0)
    panel = { kind: 'ready', choices: answer.choices };
  else panel = { kind: 'empty', status: classChoicesCopy.classes.empty };
  function nextLevelClass(
    picked: PickedNextLevelClass | null,
  ): NextLevelClass | null {
    if (picked?.kind === 'unspecified') return null;
    if (picked === null) {
      const levels = snapshot.entries
        .flatMap((entry) => (entry.kind === 'classLevel' ? [entry] : []))
        .sort((left, right) => left.state.position - right.state.position);
      return sheetClass(snapshot, levels.at(-1)?.state.classEntryId ?? null);
    }
    const card = answer?.choices.find(
      (choice) => choice.classEntryId === picked.classEntryId,
    );
    const { classEntryId, name, hitDie } = card ?? picked;
    return { classEntryId, name, hitDie };
  }
  return {
    panel,
    /** Unspecified is a choice in every state of the panel. */
    isUnspecifiedEnabled: true,
    /** Whether the class fields and Rules used open their panels. */
    isChoosingEnabled: !isReadOnly,
    isChoosingDescribedByReason: isReadOnly,
    /** A Prestige card's entry at a level, from a ready answer; else null. */
    preview(classEntryId: ClassId, entryId?: EntryId) {
      return answer?.preview(classEntryId, entryId) ?? null;
    },
    /** "Rules used" for a level: shown from a ready answer with two or more. */
    rulesUsedFor(entryId: EntryId): RulesUsed {
      const rules = answer?.rulesChoicesFor(entryId) ?? [];
      return rules.length > 1
        ? { kind: 'shown', choices: rules, isOpenEnabled: !isReadOnly }
        : { kind: 'hidden' };
    },
    /**
     * The classes a row's class field accepts: a ready answer's cards, else
     * the sheet's own classes, so a row keeps its class while loading.
     */
    rowChoices: sheet.choices.map((choice) => choice.definition),
    /** Whether a row's class change is a version change of one class. */
    isVersionChange: (previousClassId: string, nextClassId: string) =>
      sheet.isVersionChange(previousClassId, nextClassId),
    /** A row's class by name and hit die, from the sheet. */
    classOf(classEntryId: string | null) {
      const found = sheetClass(snapshot, classEntryId);
      return found ? { name: found.name, hitDie: found.hitDie } : null;
    },
    /** The first level, by position, of this level's class. */
    firstLevelOfClass: (entryId: EntryId) => sheet.firstLevelOfClass(entryId),
    /** What a card chosen for the next level keeps of itself. */
    pickNextLevelClass(choice: ClassChoice): PickedNextLevelClass {
      return {
        kind: 'class',
        classEntryId: choice.classEntryId,
        name: choice.name,
        hitDie: choice.hitDie,
      };
    },
    /**
     * The next level's class: the picked one, with a ready answer's name and
     * hit die where it still offers it, else as picked; until the player
     * picks, the last level's class from the sheet; null for Unspecified.
     */
    nextLevelClass,
  };
}

/**
 * The class features of a switch target that the sheet does not hold: the
 * IDs the Rules panel asks `byIds` for. None while the class answer is not
 * ready or the target is no class.
 */
export function classSwitchFeatureIds(
  snapshot: ClassesSnapshot,
  classes: CatalogChoicesState,
  classEntryId: string,
): string[] {
  if (classes.kind !== 'ready') return [];
  const target = classes.definitions.find(
    (definition) => definition._id === classEntryId,
  );
  if (target?.detail.kind !== 'class' || !('featuresByLevel' in target.detail))
    return [];
  const held = new Set(snapshot.catalogEntries.map((entry) => entry._id));
  return [
    ...new Set(
      target.detail.featuresByLevel
        .map((row) => row.catalogEntryId)
        .filter((id) => !held.has(id)),
    ),
  ];
}

/**
 * The class features' status line or failure while the IDs asked for are
 * not all answered: loading, failed, or a feature the answer names missing,
 * which leaves no preview of what the switch grants (Switch all not shown).
 */
function featuresWaiting(
  ids: readonly string[],
  features: CatalogChoicesByIdsState,
): ClassChoicesWaiting | null {
  if (ids.length === 0) return null;
  if (features.kind !== 'ready')
    return waiting(features, classChoicesCopy.classFeatures);
  return ids.some((id) => features.missingIds.includes(id))
    ? waiting(
        { kind: 'failed', retry: features.retry },
        classChoicesCopy.classFeatures,
      )
    : null;
}

/**
 * A switch target as the switch write's sheet load holds it: the load's own
 * last step (`projectHeldCatalog`) over the target, the sheet's rows and the
 * answer's.
 */
function asLoaded<Definition extends ClassesSnapshot['catalogEntries'][number]>(
  snapshot: ClassesSnapshot,
  target: Definition,
  answered: readonly ClassesSnapshot['catalogEntries'][number][],
) {
  return (
    projectHeldCatalog(
      [target, ...snapshot.catalogEntries, ...answered],
      snapshot.character.carriedCatalogReferences,
    )[0] ?? target
  );
}

/**
 * What the Rules panel shows for a chosen version or copy: the class
 * features' status line or failure while the target's features the sheet
 * does not hold load, the failure too when the answer names one of them
 * missing (`retry` asks again), else the description of what the switch
 * does (`describeClassDefinitionSwitch`, null when nothing would switch) with
 * Switch all enabled. The target is projected as the switch write's sheet
 * load projects it (`asLoaded`). With no features to ask for, `features` is
 * `closed`.
 */
export function buildClassSwitchPreview(
  snapshot: ClassesSnapshot,
  {
    classes,
    features,
    entryId,
    classEntryId,
  }: {
    classes: CatalogChoicesState;
    features: CatalogChoicesByIdsState;
    entryId: EntryId;
    classEntryId: ClassId;
  },
):
  | ClassChoicesWaiting
  | {
      kind: 'ready';
      description: ReturnType<ClassesView['previewDefinitionSwitch']>;
      isSwitchEnabled: boolean;
    } {
  if (classes.kind !== 'ready')
    return waiting(classes, classChoicesCopy.classes);
  const ids = classSwitchFeatureIds(snapshot, classes, classEntryId);
  const unanswered = featuresWaiting(ids, features);
  if (unanswered) return unanswered;
  const answered =
    ids.length > 0 && features.kind === 'ready' ? features.definitions : [];
  const description = buildCharacterSheetClassesView(snapshot, [
    ...classes.definitions.map((definition) =>
      definition._id === classEntryId
        ? asLoaded(snapshot, definition, answered)
        : definition,
    ),
    ...answered,
  ]).previewDefinitionSwitch(entryId, classEntryId);
  return { kind: 'ready', description, isSwitchEnabled: description !== null };
}
