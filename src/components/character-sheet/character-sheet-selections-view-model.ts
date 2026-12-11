import { describeRetiredChoice } from './retired-catalog-choices';
import { entryLabel } from './entry-label';
import {
  indexEntryRuleValues,
  type EntryRuleValueLookup,
} from './entry-rule-values';
import {
  selectionMetadata,
  orderedSelectionIdsAtLevel,
  buildSelectionEntry,
  replaceRecordedSelection,
} from '~/lib/character-sheet-selection';
import type { SheetEntry, SheetWarning } from '~/lib/character-sheet';
import {
  prerequisiteLabel,
  type Prerequisite,
  type PrerequisiteCheck,
} from '~/lib/character-sheet-prerequisites';
import type {
  CharacterSheetSnapshot,
  SheetWarningView,
} from './use-character-sheet';
import type { FillSelectionSlotInput } from './use-character-sheet-selections';
import { describeSlotNoun } from './selection-view-types';
import type {
  CatalogChoicesReady,
  CatalogChoicesState,
} from './use-catalog-choices';
import {
  ignoresPrerequisites,
  recordedPosition,
  buildRecordedPrerequisiteSources,
} from '~/lib/character-sheet-proficiency-prerequisites';
import { calculateCharacterSheetPreview } from './calculate-character-sheet-preview';
import {
  canonicalSkillKey,
  skillDefinitions,
  traitClassSkillChoice,
} from '~/lib/character-sheet-skills';

type StoredSelection = Extract<
  Exclude<CharacterSheetSnapshot['entries'][number], { kind: 'base' }>,
  { catalogEntryId: string }
>;
function isStoredSelection(
  entry: CharacterSheetSnapshot['entries'][number],
): entry is StoredSelection {
  return 'catalogEntryId' in entry && entry.kind !== 'base';
}

type CatalogSelection = Extract<SheetEntry, { catalogEntryId: string }> &
  Exclude<SheetEntry, { kind: 'base' }>;

function isCatalogSelection(entry: SheetEntry): entry is CatalogSelection {
  return 'catalogEntryId' in entry && entry.kind !== 'base';
}

type RequirementStatus = 'met' | 'unmet' | 'none' | 'exempt' | null;

function acceptedWarning(
  snapshot: Pick<CharacterSheetSnapshot, 'acceptedWarnings'>,
  warning: SheetWarning,
): SheetWarningView {
  return {
    ...warning,
    accepted:
      warning.kind === 'rules' &&
      snapshot.acceptedWarnings.some(
        (accepted) =>
          accepted.check === warning.check &&
          accepted.subject === warning.subject &&
          accepted.fingerprint === warning.fingerprint,
      ),
  };
}

function requirementStatus(
  checks: readonly PrerequisiteCheck[],
  exempt = false,
): RequirementStatus {
  if (exempt) return 'exempt';
  if (checks.some((check) => check.met === false)) return 'unmet';
  if (checks.some((check) => check.met === null)) return null;
  return checks.length ? 'met' : 'none';
}

function readableProse(clauses: readonly Prerequisite[]): string[] {
  return clauses.flatMap((clause) =>
    'unchecked' in clause
      ? [clause.unchecked]
      : 'anyOf' in clause
        ? readableProse(clause.anyOf)
        : [],
  );
}

function selectionGuidance(
  catalog: CharacterSheetSnapshot['catalogEntries'][number],
) {
  return catalog.guidanceText ?? '';
}

function selectionPrerequisiteText(
  catalog: CharacterSheetSnapshot['catalogEntries'][number],
) {
  return (
    catalog.prerequisiteText ??
    readableProse(catalog.prerequisites ?? []).join('; ')
  );
}

function entryChecks(
  calculated: Pick<CharacterSheetSnapshot['calculated'], 'prerequisites'>,
  entryId: string,
): PrerequisiteCheck[] {
  return calculated.prerequisites.filter((check) => check.entryId === entryId);
}

function isCurrentWarning(warning: SheetWarning, entryId: string) {
  return (
    warning.check === 'prerequisites.current' ||
    (warning.check === 'proficiencyPrerequisite' &&
      warning.subject.startsWith(`${entryId}:current:`))
  );
}

function isRecordedWarning(warning: SheetWarning, entryId: string) {
  return (
    warning.check === 'prerequisites.recordedLevel' ||
    (warning.check === 'proficiencyPrerequisite' &&
      warning.subject.startsWith(`${entryId}:recorded:`))
  );
}

/** The same prerequisite groups accompany every row, including prestige entry. */
export function buildEntryPrerequisiteView({
  snapshot,
  entryId,
  recordedLevelPosition = null,
  exempt = false,
  warnings: warningSource = snapshot.calculated.warnings,
}: {
  snapshot: Pick<
    CharacterSheetSnapshot,
    'acceptedWarnings' | 'catalogEntries'
  > & {
    calculated: Pick<
      CharacterSheetSnapshot['calculated'],
      'prerequisites' | 'warnings'
    >;
  };
  entryId: string;
  recordedLevelPosition?: number | null;
  exempt?: boolean;
  warnings?: readonly SheetWarning[];
}) {
  const checks = entryChecks(snapshot.calculated, entryId);
  const labeledChecks = checks
    .filter((check) => check.met !== null)
    .map((check) => ({
      ...check,
      label: prerequisiteLabel(check.clause, snapshot.catalogEntries),
    }));
  const warnings = warningSource
    .filter(
      (warning) =>
        warning.target.kind === 'entry' && warning.target.entryId === entryId,
    )
    .map((warning) => acceptedWarning(snapshot, warning));
  return {
    recordedLevelLabel:
      recordedLevelPosition === null
        ? null
        : `Prerequisites at recorded level ${recordedLevelPosition}`,
    currentStatus: requirementStatus(
      checks.filter((check) => check.view === 'current'),
      exempt,
    ),
    recordedStatus:
      recordedLevelPosition === null
        ? null
        : requirementStatus(
            checks.filter((check) => check.view === 'recorded'),
            exempt,
          ),
    checks: labeledChecks,
    currentChecks: labeledChecks.filter((check) => check.view === 'current'),
    recordedChecks: labeledChecks.filter((check) => check.view === 'recorded'),
    warnings,
    currentWarnings: warnings.filter((warning) =>
      isCurrentWarning(warning, entryId),
    ),
    recordedWarnings: warnings.filter((warning) =>
      isRecordedWarning(warning, entryId),
    ),
    otherWarnings: warnings.filter(
      (warning) =>
        !isCurrentWarning(warning, entryId) &&
        !isRecordedWarning(warning, entryId),
    ),
  };
}

type CatalogEntry = CharacterSheetSnapshot['catalogEntries'][number];

/**
 * What the feat and trait pickers can offer. With the read's catalog choices
 * (`readCatalogChoices`: the Character's, its campaign's and global
 * definitions, projected through the selected Catalog Release, admitted ones
 * only under an active release, held ones listed in `heldDefinitionIds`),
 * exactly those, in the sheet's version for the same ID. A definition the
 * sheet holds only by reference is not offered again, and no original is
 * offered beside its campaign's preferred copy
 * (docs/character-sheet/catalog-scopes.md). While the choices load, the
 * sheet's own definitions, as before.
 */
function selectionCatalog(
  snapshot: CharacterSheetSnapshot,
  catalogChoices: readonly CatalogEntry[] | undefined,
) {
  if (!catalogChoices) return snapshot.catalogEntries;
  const sheetVersions = new Map(
    snapshot.catalogEntries.map((entry) => [entry._id, entry]),
  );
  const offered = [
    ...new Map(
      catalogChoices.map((entry) => [
        entry._id,
        sheetVersions.get(entry._id) ?? entry,
      ]),
    ).values(),
  ];
  const replaced = new Set<string>(
    offered.flatMap((entry) =>
      entry.scope === 'campaign' && entry.campaignPreference && entry.copiedFrom
        ? [entry.copiedFrom]
        : [],
    ),
  );
  return offered.filter(
    (entry) => !(entry.scope === 'global' && replaced.has(entry._id)),
  );
}

/** A feat or trait picker's card for one definition; nothing for another kind. */
function selectionCandidate(
  snapshot: Parameters<typeof describeRetiredChoice>[0],
  entry: CatalogEntry,
) {
  if (entry.detail.kind !== 'feat' && entry.detail.kind !== 'trait') return [];
  return [
    {
      catalogEntryId: entry._id,
      name: entry.name,
      unavailableReason: describeRetiredChoice(snapshot, entry),
      kind: entry.detail.kind,
      description: entry.description ?? '',
      guidanceText: selectionGuidance(entry),
      prerequisiteText: selectionPrerequisiteText(entry),
      label: entryLabel(entry),
    },
  ];
}

export function buildCharacterSheetSelectionsView(
  snapshot: CharacterSheetSnapshot,
  catalogChoices?: readonly CatalogEntry[],
  /** The sheet view's one lookup of the read's numbers (rotation-6 fix r3). */
  ruleValuesOf: EntryRuleValueLookup = indexEntryRuleValues(
    snapshot.calculated,
  ),
) {
  const warnings = snapshot.calculated.warnings.map((warning) =>
    acceptedWarning(snapshot, warning),
  );
  const slots = snapshot.calculated.selectionRules.slots;
  const levels = snapshot.entries
    .filter((entry) => entry.kind === 'classLevel' && entry.active)
    .map((entry) => ({
      entryId: entry._id,
      position: entry.state.position,
      label: `${entry.state.position} · ${snapshot.catalogEntries.find((catalog) => catalog._id === entry.state.classEntryId)?.name ?? 'Unspecified'}`,
    }));
  const base = snapshot.entries.find((entry) => entry.kind === 'base');
  const prerequisiteInput = {
    ...snapshot,
    characterKind: snapshot.character.kind,
    entries: [
      ...snapshot.entries.filter(
        (entry) =>
          entry.active &&
          (entry.kind === 'base' || entry.kind === 'classLevel'),
      ),
      ...snapshot.calculated.resolvedEntries
        .filter((resolved) => resolved.counting)
        .map(({ entry }) => entry),
    ],
  };
  const recordedInput = { ...snapshot, characterKind: snapshot.character.kind };
  const sources = buildRecordedPrerequisiteSources({
    input: recordedInput,
    effectiveInput: prerequisiteInput,
  });
  const levelOrders = new Map(
    levels.map((level) => [
      level.entryId,
      orderedSelectionIdsAtLevel(snapshot.entries, level.entryId),
    ]),
  );
  const storedSelections = new Map<string, StoredSelection>(
    snapshot.entries
      .filter(isStoredSelection)
      .map((entry) => [entry._id, entry]),
  );
  const allRows = snapshot.calculated.resolvedEntries.flatMap((resolved) => {
    const entry = resolved.entry;
    if (!isCatalogSelection(entry)) return [];
    const stored =
      resolved.storedEntryId === undefined
        ? undefined
        : storedSelections.get(resolved.storedEntryId);
    const catalog = snapshot.catalogEntries.find(
      (definition) => definition._id === entry.catalogEntryId,
    );
    const isMagicalLineage =
      entry.kind === 'trait' &&
      catalog?.ruleIdentity === 'pf1-content/kDx6ZGhbIteoi7lG';
    const choice =
      'choice' in entry.state ? (entry.state.choice ?? null) : null;
    // trait-cs: a choice trait's two reviewed class skills.
    const classSkillChoice =
      entry.kind === 'trait' && catalog?.detail?.kind === 'trait'
        ? catalog.detail.classSkillChoice
        : undefined;
    const skillName = (skill: string | undefined) =>
      skillDefinitions.find(({ key }) => key === canonicalSkillKey(skill ?? ''))
        ?.name;
    const choiceOptions: string[] = (classSkillChoice ?? []).flatMap(
      (option) => skillName(option) ?? [],
    );
    // The option the saved choice names, by key, abbreviation or name.
    const choiceOption = classSkillChoice
      ? (skillName(traitClassSkillChoice({ classSkillChoice }, choice)) ?? null)
      : null;
    const exempt = ignoresPrerequisites(entry, prerequisiteInput);
    const recordedLevel = levels.find(
      (level) => level.entryId === stored?.gainedAtClassLevel,
    );
    const position = recordedPosition({
      entry,
      input: recordedInput,
      effectiveInput: prerequisiteInput,
      sources,
      levelOrders,
    });
    const order = recordedLevel
      ? levelOrders.get(recordedLevel.entryId)
      : undefined;
    const orderIndex = stored ? (order?.indexOf(stored._id) ?? -1) : -1;
    const canMove =
      resolved.origin === 'selection' &&
      stored !== undefined &&
      orderIndex >= 0;
    return [
      {
        rowId: entry._id,
        entryId: stored?._id ?? null,
        kind: entry.kind,
        name: catalog?.name ?? 'Unavailable entry',
        description: catalog?.description ?? '',
        guidanceText: catalog ? selectionGuidance(catalog) : '',
        origin: resolved.origin,
        active: entry.active,
        dormant: resolved.dormant,
        counting: resolved.counting,
        kept: 'kept' in entry && entry.kept === true,
        canRemove: resolved.origin === 'selection' && stored !== undefined,
        canEdit: resolved.origin === 'selection' && stored !== undefined,
        slot: stored?.selectionSlot ?? null,
        choice,
        choiceLabel: isMagicalLineage
          ? 'Chosen spell'
          : classSkillChoice
            ? 'Class skill'
            : 'Choice',
        choiceOptions,
        choiceOption,
        choiceIncomplete: classSkillChoice
          ? choiceOption === null
          : isMagicalLineage && !choice?.trim(),
        choicePrompt: classSkillChoice
          ? 'Incomplete: choose a class skill.'
          : 'Incomplete: choose a spell.',
        choiceGuidance: isMagicalLineage
          ? 'Apply the metamagic adjustment manually.'
          : '',
        notes: stored?.notes ?? '',
        gainedAtClassLevel: stored?.gainedAtClassLevel ?? null,
        choiceOrder: stored?.choiceOrder ?? null,
        orderPosition: canMove ? orderIndex + 1 : null,
        orderCount: canMove ? (order?.length ?? 0) : 0,
        canMoveEarlier: canMove && orderIndex > 0,
        canMoveLater: canMove && orderIndex < (order?.length ?? 0) - 1,
        ...buildEntryPrerequisiteView({
          snapshot,
          entryId: entry._id,
          recordedLevelPosition: position?.classLevel ?? null,
          exempt,
        }),
        prerequisiteText: catalog ? selectionPrerequisiteText(catalog) : '',
        ...ruleValuesOf(entry._id),
      },
    ];
  });
  const rows = allRows.filter(
    (row): row is typeof row & { kind: 'feat' | 'trait' } =>
      row.kind === 'feat' || row.kind === 'trait',
  );
  return {
    allRows,
    budgets: snapshot.calculated.selectionRules.budgets,
    slots: slots.map((slot) => ({
      ...slot,
      rows: rows.filter((row) => row.slot?.id === slot.id),
    })),
    rows,
    candidates: selectionCatalog(snapshot, catalogChoices).flatMap((entry) =>
      selectionCandidate(snapshot, entry),
    ),
    levels,
    facts: {
      alignment: base?.state.alignment ?? null,
      deity: base?.state.deity ?? null,
    },
    warnings: warnings.filter((warning) =>
      snapshot.calculated.selectionRules.warnings.some(
        (candidate) =>
          candidate.check === warning.check &&
          candidate.subject === warning.subject &&
          candidate.fingerprint === warning.fingerprint,
      ),
    ),
  };
}

/** Preview crosses the same calculation seam as the saved sheet. Failed checks remain advisory. */
export function previewSelectionSlot(
  sheet: CharacterSheetSnapshot,
  input: FillSelectionSlotInput,
  catalogChoices?: readonly CatalogEntry[],
) {
  const slot = sheet.calculated.selectionRules.slots.find(
    (slot) => slot.id === input.slotId,
  );
  const catalog = selectionCatalog(sheet, catalogChoices).find(
    (entry) => entry._id === input.catalogEntryId,
  );
  if (!slot || catalog?.detail.kind !== slot.kind) return null;
  // A catalog choice the sheet doesn't hold yet calculates with it, as the
  // server does once the Selection loads it.
  const snapshot = sheet.catalogEntries.includes(catalog)
    ? sheet
    : { ...sheet, catalogEntries: [...sheet.catalogEntries, catalog] };
  const previous = snapshot.entries.find(
    (entry): entry is StoredSelection =>
      (entry.kind === 'feat' || entry.kind === 'trait') &&
      !entry.grantKey &&
      entry.selectionSlot?.id === input.slotId &&
      entry.selectionSlot.position === input.position,
  );
  const entryId = previous?._id ?? 'preview:selection';
  const metadata = selectionMetadata({
    entries: snapshot.entries,
    previous,
    input,
  });
  const { gainedAtClassLevel } = metadata;
  const source = slot.grantedBy
    ? {
        kind: 'slot' as const,
        grantedBy: slot.grantedBy,
        slotIndex: slot.slotIndex,
      }
    : undefined;
  const candidate: SheetEntry = {
    _id: entryId,
    ...buildSelectionEntry({
      kind: slot.kind,
      catalogEntryId: catalog._id,
      slotId: slot.id,
      position: input.position,
      choice: input.choice,
      source,
    }),
    ...metadata,
  };
  const calculated = calculateCharacterSheetPreview(snapshot, {
    entries: replaceRecordedSelection<SheetEntry>(snapshot.entries, candidate),
  });
  const baselineWarningKeys = new Set(
    snapshot.calculated.selectionRules.warnings.map((warning) =>
      JSON.stringify([warning.check, warning.subject, warning.fingerprint]),
    ),
  );
  const warnings = calculated.warnings.filter(
    (warning) =>
      (warning.target.kind === 'entry' && warning.target.entryId === entryId) ||
      calculated.selectionRules.warnings.some(
        (candidate) =>
          candidate === warning &&
          !baselineWarningKeys.has(
            JSON.stringify([
              warning.check,
              warning.subject,
              warning.fingerprint,
            ]),
          ),
      ),
  );
  const recordedLevel = snapshot.entries.find(
    (entry) =>
      entry.kind === 'classLevel' &&
      entry.active &&
      entry._id === gainedAtClassLevel,
  );
  const groups = buildEntryPrerequisiteView({
    snapshot: { ...snapshot, calculated },
    entryId,
    recordedLevelPosition:
      recordedLevel?.kind === 'classLevel'
        ? recordedLevel.state.position
        : null,
    exempt: slot.ignoresPrerequisites,
    warnings,
  });
  return {
    catalogEntryId: catalog._id,
    name: catalog.name,
    ...groups,
    prerequisiteText: selectionPrerequisiteText(catalog),
    guidanceText: selectionGuidance(catalog),
    description: catalog.description ?? '',
    warnings,
    otherWarnings: warnings.filter(
      (warning) =>
        !isCurrentWarning(warning, entryId) &&
        !isRecordedWarning(warning, entryId),
    ),
    isSelectable: true,
  };
}

/** A sheet revision reuses previews until its inputs change. */
export function createSelectionSlotPreview(
  snapshot: CharacterSheetSnapshot | null | undefined,
  catalogChoices?: readonly CatalogEntry[],
) {
  const previews = new Map<string, ReturnType<typeof previewSelectionSlot>>();
  return (input: FillSelectionSlotInput) => {
    if (!snapshot) return null;
    const key = JSON.stringify(input);
    if (previews.has(key)) return previews.get(key) ?? null;
    const preview = previewSelectionSlot(snapshot, input, catalogChoices);
    // Browsing and editing a long catalog keeps a bounded set of projections.
    if (previews.size >= 32) previews.clear();
    previews.set(key, preview);
    return preview;
  };
}

export type CharacterSheetSelectionRow = ReturnType<
  typeof buildCharacterSheetSelectionsView
>['allRows'][number];

type SelectionCandidate = ReturnType<typeof selectionCandidate>[number];
type PickerKind = 'feat' | 'trait';

/**
 * The texts of a feat or trait picker that loads its own catalog choices
 * (docs/catalog-kind-pickers-ui-contract.md). The empty and unavailable
 * lines are the list-built picker's own.
 */
export const selectionPickerCopy = {
  feat: {
    loading: 'Loading feats…',
    failed: 'Feats could not be loaded.',
    empty: 'No feats available',
    search: 'Search feats',
    list: 'Feats',
  },
  trait: {
    loading: 'Loading traits…',
    failed: 'Traits could not be loaded.',
    empty: 'No traits available',
    search: 'Search traits',
    list: 'Traits',
  },
  retry: 'Try again',
  gone: 'That card is no longer available. Nothing changed.',
  dragHint: 'Tap a card, or drag it into the selection area.',
  tapHint: 'Tap a card to choose it.',
  saving: 'Saving…',
} as const;

/**
 * The picker's title (`Choose a feat`, or `Replace Power Attack` when the
 * slot holds a pick), the slot it is for (read by screen readers after the
 * title), both card hints (a fine pointer may drag, a coarse one taps) and
 * the confirm button's label for the staged card, none while no card is
 * shown.
 */
function pickerTexts(
  slot: { id: string; kind: PickerKind; label: string },
  replacingName: string | null,
  confirm: { staged: SelectionPickerStaged; isSaving: boolean },
) {
  const { staged, isSaving } = confirm;
  const stagedName = staged.kind === 'staged' ? staged.candidate.name : null;
  return {
    title:
      replacingName === null
        ? `Choose a ${describeSlotNoun(slot)}`
        : `Replace ${replacingName}`,
    titleSlot: ` for ${slot.label}`,
    dragHint: selectionPickerCopy.dragHint,
    tapHint: selectionPickerCopy.tapHint,
    confirm: confirmLabel(stagedName, replacingName, isSaving),
  };
}

function confirmLabel(
  stagedName: string | null,
  replacingName: string | null,
  isSaving: boolean,
) {
  if (stagedName === null) return null;
  if (isSaving) return selectionPickerCopy.saving;
  return replacingName === null
    ? `Add ${stagedName}`
    : `Replace with ${stagedName}`;
}

/** The status line, the failure or the cards, in the picker's place for them. */
export type SelectionPickerList =
  | { kind: 'loading'; status: string }
  | { kind: 'failed'; alert: string; retryLabel: string; retry: () => void }
  | { kind: 'empty'; status: string }
  | {
      kind: 'ready';
      candidates: SelectionCandidate[];
      searchLabel: string;
      listLabel: string;
    };

/** The card staged in the selection area, once the list can say. */
export type SelectionPickerStaged =
  | { kind: 'none' }
  | { kind: 'staged'; candidate: SelectionCandidate }
  | { kind: 'waiting' }
  | { kind: 'gone'; notice: string };

/**
 * The cards a ready answer offers a slot: its kind only, the sheet's
 * version for the same ID, the answer's held ones marked, no original beside
 * its campaign's preferred copy, by name, as the list-built picker shows them.
 */
function answerCandidates(
  snapshot: CharacterSheetSnapshot,
  kind: PickerKind,
  choices: Pick<CatalogChoicesReady, 'definitions' | 'heldDefinitionIds'>,
) {
  const held = {
    ...snapshot,
    catalogView: { heldDefinitionIds: choices.heldDefinitionIds },
  };
  return selectionCatalog(snapshot, choices.definitions)
    .flatMap((entry) => selectionCandidate(held, entry))
    .filter((candidate) => candidate.kind === kind)
    .sort((left, right) => left.name.localeCompare(right.name));
}

function pickerList(
  snapshot: CharacterSheetSnapshot,
  kind: PickerKind,
  choices: CatalogChoicesState,
): SelectionPickerList {
  const copy = selectionPickerCopy[kind];
  if (choices.kind === 'failed')
    return {
      kind: 'failed',
      alert: copy.failed,
      retryLabel: selectionPickerCopy.retry,
      retry: choices.retry,
    };
  if (choices.kind !== 'ready')
    return { kind: 'loading', status: copy.loading };
  const candidates = answerCandidates(snapshot, kind, choices);
  return candidates.length === 0
    ? { kind: 'empty', status: copy.empty }
    : {
        kind: 'ready',
        candidates,
        searchLabel: copy.search,
        listLabel: copy.list,
      };
}

function pickerStaged(
  choices: CatalogChoicesState,
  list: SelectionPickerList,
  stagedId: string | null,
): SelectionPickerStaged {
  if (stagedId === null) return { kind: 'none' };
  if (choices.kind !== 'ready') return { kind: 'waiting' };
  const candidate =
    list.kind === 'ready'
      ? list.candidates.find((card) => card.catalogEntryId === stagedId)
      : undefined;
  return candidate
    ? { kind: 'staged', candidate }
    : { kind: 'gone', notice: selectionPickerCopy.gone };
}

/**
 * What a feat or trait picker shows from its own catalog choices
 * (`useCatalogChoices`): the loading line, the failure with Try again, the
 * empty line or the cards; whether search and choosing are on; the staged
 * card; and the picker's title, hints and confirm label. Under maintenance the list still loads and searches, and choosing is
 * off, described by the block's reason, as the list-built picker does.
 */
export function buildSelectionPickerView(
  snapshot: CharacterSheetSnapshot,
  {
    slot,
    choices,
    isReadOnly,
    isSaving,
    stagedId,
    replacingName,
  }: {
    slot: { id: string; kind: PickerKind; label: string };
    choices: CatalogChoicesState;
    /** Read-only maintenance. */
    isReadOnly: boolean;
    /** A pick in this slot position is saving. */
    isSaving: boolean;
    stagedId: string | null;
    /** The name of the pick the slot holds, when choosing replaces it. */
    replacingName: string | null;
  },
) {
  const list = pickerList(snapshot, slot.kind, choices);
  const isReady = list.kind === 'ready';
  const staged = pickerStaged(choices, list, stagedId);
  return {
    list,
    isSearchEnabled: isReady,
    isChoosingEnabled: isReady && !isReadOnly && !isSaving,
    isChoosingDescribedByReason: isReadOnly,
    staged,
    texts: pickerTexts(slot, replacingName, { staged, isSaving }),
  };
}

/**
 * `previewSelectionSlot` from a picker's ready answer in place of the read's
 * catalog list: the same preview for the same definitions.
 */
export function previewSelectionFromChoices(
  sheet: CharacterSheetSnapshot,
  input: FillSelectionSlotInput,
  choices: Pick<CatalogChoicesReady, 'definitions'>,
) {
  return previewSelectionSlot(sheet, input, choices.definitions);
}
