import { isSelectableCatalogSheetEntryKind } from '~/lib/character-sheet-entries';
import type {
  CatalogChoicesByIdsState,
  CatalogChoicesRequest,
} from './use-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';

// A Definition panel's own answer (docs/catalog-kind-pickers-ui-contract.md,
// "Browse catalog"): one `byIds([id])` question while the panel, its editor
// or Customize for campaign is open. Edit definition and the editor read
// that answer's row, as they read the sheet read's catalog list today:
// permission never comes from a row the answer does not hold.

type CatalogDefinition = CharacterSheetSnapshot['catalogEntries'][number];
type PanelSnapshot = Pick<CharacterSheetSnapshot, 'character'>;

/** Every text the panel shows from this view model. */
export const definitionPanelCopy = {
  loading: 'Loading…',
  failed: 'This entry could not be loaded.',
  retry: 'Try again',
} as const;

/**
 * The panel's one question: `byIds` of its definition, while the panel is
 * open and the sheet is not under read-only maintenance. Maintenance
 * beginning closes the panel, so its question ends with it.
 */
export function definitionPanelQuestion(
  definitionId: string,
  { isOpen, isReadOnly }: { isOpen: boolean; isReadOnly: boolean },
): {
  request: Extract<CatalogChoicesRequest, { kind: 'byIds' }>;
  isOpen: boolean;
} {
  return {
    request: { kind: 'byIds', ids: [definitionId] },
    isOpen: isOpen && !isReadOnly,
  };
}

/** The answer's own row for the definition: ready, held and not missing. */
function answeredRow(
  definition: Pick<CatalogDefinition, '_id'>,
  answer: CatalogChoicesByIdsState,
) {
  if (answer.kind !== 'ready' || answer.missingIds.includes(definition._id))
    return null;
  return answer.definitions.find((row) => row._id === definition._id) ?? null;
}

/**
 * Add to sheet for a browsed entry: the row Browse catalog lists (the
 * section's answer, or the sheet's own for Class features and Spells), of
 * a kind a Selection can hold, on an available sheet.
 */
export function browsedSelectCapability(
  snapshot: PanelSnapshot | null | undefined,
  definition: Pick<CatalogDefinition, 'detail'>,
) {
  return Boolean(
    snapshot && isSelectableCatalogSheetEntryKind(definition.detail.kind),
  );
}

/**
 * What a Definition panel allows for `definition` (the row it shows: a
 * browsed entry or a sheet row's definition). Edit only from the panel's
 * answer: its row for the same ID, not global; nothing while it loads,
 * failed or names the ID missing. The others by the shown row's scope, as
 * today (`scope` is never projected).
 */
export function definitionCapabilities(
  snapshot: PanelSnapshot | null | undefined,
  {
    definition,
    answer,
  }: {
    definition: Pick<CatalogDefinition, '_id' | 'scope' | 'detail'>;
    answer: CatalogChoicesByIdsState;
  },
) {
  const available = Boolean(snapshot && definition.detail.kind !== 'base');
  const hasCampaign = available && Boolean(snapshot?.character.campaignId);
  return {
    canEdit: available && isEditableRow(answeredRow(definition, answer)),
    canSaveToCatalog: hasCampaign && definition.scope === 'character',
    canCustomizeForCampaign: hasCampaign && definition.scope === 'global',
    canDetach: available && definition.scope !== 'character',
  };
}

/** A row Edit definition can edit: neither global nor base scores. */
function isEditableRow(row: CatalogDefinition | null) {
  return row !== null && row.detail.kind !== 'base' && row.scope !== 'global';
}

/** Edit definition's place in the panel. */
export type DefinitionPanelEdit =
  | { kind: 'hidden' }
  | { kind: 'loading'; status: string }
  | { kind: 'failed'; alert: string; retryLabel: string; retry: () => void }
  | { kind: 'shown'; definition: CatalogDefinition };

/** Edit definition's place for a row that could be edited here. */
function editFromAnswer(
  answer: CatalogChoicesByIdsState,
  {
    row,
    isShownByForm,
  }: {
    /** The answer's row, when it grants editing. */
    row: CatalogDefinition | null;
    isShownByForm: (definition: CatalogDefinition) => boolean;
  },
): DefinitionPanelEdit {
  if (answer.kind === 'failed')
    return {
      kind: 'failed',
      alert: definitionPanelCopy.failed,
      retryLabel: definitionPanelCopy.retry,
      retry: answer.retry,
    };
  if (answer.kind !== 'ready')
    return { kind: 'loading', status: definitionPanelCopy.loading };
  return row && isShownByForm(row)
    ? { kind: 'shown', definition: row }
    : { kind: 'hidden' };
}

/**
 * What a Definition panel shows from its answer: Edit definition, and the
 * row its editor reads, once the answer holds the definition; `Loading…` or
 * the failure with Try again in its place while it could still be
 * editable. It is hidden at once for a row that can never be edited here
 * (global, base, Modifiers the form cannot show, or a Character definition
 * whose row has its own editor), under read-only maintenance, when nothing
 * is asked, and once the answer leaves it uneditable.
 */
export function buildDefinitionPanelView(
  snapshot: PanelSnapshot | null | undefined,
  {
    definition,
    answer,
    hasRowEditor,
    isShownByForm,
    isReadOnly,
  }: {
    definition: CatalogDefinition;
    answer: CatalogChoicesByIdsState;
    /** Read-only maintenance: the panel asks nothing and edits nothing. */
    isReadOnly: boolean;
    /** The row's own editor already edits its Character definition. */
    hasRowEditor: boolean;
    /**
     * Whether the name and Modifier form can show a row faithfully: the
     * editor's own rule, `hasEditableModifiers` (catalog-definition-editor.tsx).
     */
    isShownByForm: (definition: CatalogDefinition) => boolean;
  },
) {
  const capabilities = definitionCapabilities(snapshot, {
    definition,
    answer,
  });
  const isNeverHere =
    !snapshot ||
    isReadOnly ||
    !isEditableRow(definition) ||
    !isShownByForm(definition) ||
    (hasRowEditor && definition.scope === 'character');
  const edit: DefinitionPanelEdit = isNeverHere
    ? { kind: 'hidden' }
    : editFromAnswer(answer, {
        row: capabilities.canEdit ? answeredRow(definition, answer) : null,
        isShownByForm,
      });
  return {
    edit,
    capabilities,
    /** The panel's focus home: its status line, Try again, or none. */
    home:
      edit.kind === 'loading'
        ? ('status' as const)
        : edit.kind === 'failed'
          ? ('retry' as const)
          : null,
  };
}
