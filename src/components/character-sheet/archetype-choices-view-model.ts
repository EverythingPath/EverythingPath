import type { Id } from '@convex/_generated/dataModel';
import {
  archetypeClassApplicability,
  archetypeSelectionBelongsToClass,
  findArchetypeSelection,
} from '~/lib/character-sheet-archetype-helpers';
import { describeRetiredChoice } from './retired-catalog-choices';
import type { CatalogChoicesState } from './use-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';

// The Archetype block's cards from its own Archetype answer and the class
// block's class answer (docs/catalog-kind-pickers-ui-contract.md,
// "Classes and archetypes").

type CatalogEntry = CharacterSheetSnapshot['catalogEntries'][number];
type Snapshot = CharacterSheetSnapshot | null | undefined;

/** The given definitions and the sheet's own, the sheet's version for an ID. */
export function archetypeCatalog(
  snapshot: Snapshot,
  catalogChoices: readonly CatalogEntry[],
) {
  return [
    ...new Map<Id<'catalogEntry'>, CatalogEntry>(
      [...catalogChoices, ...(snapshot?.catalogEntries ?? [])].map((entry) => [
        entry._id,
        entry,
      ]),
    ).values(),
  ];
}

type ClassDefinition = Extract<CatalogEntry, { detail: { kind: 'class' } }>;

function isClassDefinition(entry: CatalogEntry): entry is ClassDefinition {
  return entry.detail.kind === 'class';
}

/** The sheet's Selection of an Archetype's rule identity, when it is this class's. */
function classSelection(
  snapshot: Snapshot,
  {
    archetype,
    baseClass,
    catalog,
  }: {
    archetype: CatalogEntry;
    baseClass: ClassDefinition;
    catalog: CatalogEntry[];
  },
) {
  const recorded = findArchetypeSelection({
    entries: snapshot?.entries ?? [],
    catalogEntries: catalog,
    ruleIdentity: archetype.ruleIdentity,
  });
  return recorded &&
    archetypeSelectionBelongsToClass({
      selection: recorded,
      baseClass,
      catalogEntries: catalog,
    })
    ? recorded
    : undefined;
}

/** One Archetype offered for a class, with its Selection where it has one. */
function archetypeOption(
  snapshot: Snapshot,
  {
    archetype,
    baseClass,
    catalog,
    heldDefinitionIds,
  }: {
    archetype: CatalogEntry;
    baseClass: ClassDefinition;
    catalog: CatalogEntry[];
    heldDefinitionIds: readonly string[] | undefined;
  },
) {
  const selection = classSelection(snapshot, { archetype, baseClass, catalog });
  const calculated = snapshot?.calculated.archetypes.classes.find(
    (row) => row.classEntryId === baseClass._id,
  );
  return {
    definition: archetype,
    unavailableReason: describeRetiredChoice(
      snapshot,
      archetype,
      heldDefinitionIds,
    ),
    selected: Boolean(
      selection?.active &&
      'catalogEntryId' in selection &&
      selection.catalogEntryId === archetype._id,
    ),
    selection: selection?.kind === 'archetype' ? selection : undefined,
    application: calculated?.archetypes.find(
      (row) => row.ruleIdentity === archetype.ruleIdentity,
    ),
  };
}

/** The class's own features by level, as the catalog holds them. */
function classFeatureOptions(
  definition: ClassDefinition,
  catalog: CatalogEntry[],
) {
  if (!('featuresByLevel' in definition.detail)) return [];
  return definition.detail.featuresByLevel.flatMap((row) => {
    const feature = catalog.find((entry) => entry._id === row.catalogEntryId);
    return feature?.detail.kind === 'classFeature'
      ? [{ classLevel: row.classLevel, definition: feature }]
      : [];
  });
}

/**
 * Each class of the sheet's levels with the Archetypes on offer for it
 * (`options`), the class's own features, its calculated Archetypes and
 * casting changes. `heldDefinitionIds` are the retired IDs of the list
 * `catalogChoices` came from: loaded answers' own, else the sheet list's.
 */
export function buildArchetypeClasses(
  snapshot: Snapshot,
  catalogChoices: readonly CatalogEntry[],
  heldDefinitionIds?: readonly string[],
) {
  return archetypeClassesOf(
    snapshot,
    archetypeCatalog(snapshot, catalogChoices),
    heldDefinitionIds,
  );
}

/**
 * `buildArchetypeClasses` from a catalog already merged by
 * `archetypeCatalog`, for a caller that reads the merged catalog too.
 */
export function archetypeClassesOf(
  snapshot: Snapshot,
  catalog: CatalogEntry[],
  heldDefinitionIds?: readonly string[],
) {
  const sourceIds = new Set(
    snapshot?.entries.flatMap((entry) =>
      entry.kind === 'classLevel' && entry.state.classEntryId
        ? [entry.state.classEntryId]
        : [],
    ),
  );
  return catalog.flatMap((baseClass) => {
    if (!isClassDefinition(baseClass) || !sourceIds.has(baseClass._id))
      return [];
    const options = catalog.flatMap((archetype) => {
      if (archetype.detail.kind !== 'archetype') return [];
      const applicability = archetypeClassApplicability({
        archetype,
        baseClass,
        catalogEntries: catalog,
      });
      if (!applicability.directlyApplicable && !applicability.familyApplicable)
        return [];
      return [
        archetypeOption(snapshot, {
          archetype,
          baseClass,
          catalog,
          heldDefinitionIds,
        }),
      ];
    });
    return [
      {
        classEntryId: baseClass._id,
        name: baseClass.name,
        definition: baseClass,
        calculated: snapshot?.calculated.archetypes.classes.find(
          (row) => row.classEntryId === baseClass._id,
        ),
        // #422: this class's Archetype casting changes and conflicts.
        casting: snapshot?.calculated.archetypeCastings.find(
          (row) => row.classEntryId === baseClass._id,
        ),
        options,
        featureOptions: classFeatureOptions(baseClass, catalog),
      },
    ];
  });
}

/** The texts an Archetype group shows from its answers; the empty line exists. */
export const archetypeChoicesCopy = {
  loading: 'Loading Archetypes…',
  failed: 'Archetypes could not be loaded.',
  empty: 'No Archetypes available for this class.',
  retry: 'Try again',
} as const;

/** A class group's place for its cards, beside the cards it shows. */
export type ArchetypeGroupList =
  | { kind: 'loading'; status: string }
  | { kind: 'failed'; alert: string; retryLabel: string; retry: () => void }
  | { kind: 'empty'; status: string }
  | { kind: 'ready' };

/**
 * What tells another player's change to the Archetype block: the sheet's
 * own rows alone (its Class Levels, Archetype Selections, class features and
 * the class, class feature and Archetype definitions it holds), never a
 * loaded answer, so an answer arriving or arriving again is no change.
 */
export function archetypeChangeSignature(snapshot: CharacterSheetSnapshot) {
  return JSON.stringify({
    levels: snapshot.entries.flatMap((entry) =>
      entry.kind === 'classLevel'
        ? [[entry._id, entry.active, entry.state.classEntryId]]
        : [],
    ),
    entries: snapshot.entries.filter((entry) => entry.kind === 'archetype'),
    features: snapshot.calculated.resolvedEntries.filter(
      (row) => row.entry.kind === 'classFeature',
    ),
    catalog: snapshot.catalogEntries.filter((entry) =>
      ['class', 'classFeature', 'archetype'].includes(entry.detail.kind),
    ),
  });
}

function groupList(
  archetypes: CatalogChoicesState,
  classes: CatalogChoicesState,
): Exclude<ArchetypeGroupList, { kind: 'empty' | 'ready' }> | null {
  const failed = [archetypes, classes].flatMap((state) =>
    state.kind === 'failed' ? [state.retry] : [],
  );
  if (failed.length > 0)
    return {
      kind: 'failed',
      alert: archetypeChoicesCopy.failed,
      retryLabel: archetypeChoicesCopy.retry,
      retry: () => failed.forEach((retry) => retry()),
    };
  if (archetypes.kind !== 'ready' || classes.kind !== 'ready')
    return { kind: 'loading', status: archetypeChoicesCopy.loading };
  return null;
}

/**
 * What the Archetype block shows from its Archetype answer
 * (`byKind('archetype')`) and the class block's class answer: each class
 * group of the sheet with its status line, failure or empty line, and its
 * cards. Until both answers are ready a group's cards are those a recorded
 * Selection names, and no others, with choosing off; ready, they are the
 * cards the sheet's catalog list gives today. Under read-only maintenance
 * the cards load and show, choosing off and described by the block's reason.
 * `changeSignature` reads the sheet alone (`archetypeChangeSignature`).
 */
export function buildArchetypeChoicesView(
  snapshot: CharacterSheetSnapshot,
  {
    archetypes,
    classes,
    isReadOnly,
  }: {
    archetypes: CatalogChoicesState;
    classes: CatalogChoicesState;
    /** Read-only maintenance. */
    isReadOnly: boolean;
  },
) {
  const waiting = groupList(archetypes, classes);
  const groups =
    archetypes.kind === 'ready' && classes.kind === 'ready'
      ? buildArchetypeClasses(
          snapshot,
          [...archetypes.definitions, ...classes.definitions],
          [...archetypes.heldDefinitionIds, ...classes.heldDefinitionIds],
        )
      : buildArchetypeClasses(snapshot, [], []).map((group) => ({
          ...group,
          options: group.options.filter(
            (option) =>
              option.selection?.catalogEntryId === option.definition._id,
          ),
        }));
  return {
    groups: groups.map((group) => {
      const list: ArchetypeGroupList =
        waiting ??
        (group.options.length === 0
          ? { kind: 'empty', status: archetypeChoicesCopy.empty }
          : { kind: 'ready' });
      return {
        ...group,
        list,
        /** Whether a card can be chosen or cleared. */
        isChoosingEnabled: list.kind === 'ready' && !isReadOnly,
      };
    }),
    isChoosingDescribedByReason: isReadOnly,
    changeSignature: archetypeChangeSignature(snapshot),
  };
}
