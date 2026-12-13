import { expect, test, vi } from 'vitest';
import { buildSheet } from './character-sheet-test-fixture';
import { hasEditableModifiers } from './catalog-definition-editor';
import {
  browsedSelectCapability,
  buildDefinitionPanelView,
  definitionCapabilities,
  definitionPanelCopy,
  definitionPanelQuestion,
} from './catalog-definition-panel-view-model';
import type { CatalogChoicesByIdsState } from './use-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';

// A Definition panel's own answer (kind-choices-browse, PRD #251): what
// each state of its `byIds([id])` question gives Edit definition and the
// panel's other actions, with every text. Permission comes only from the
// answer's own row for the entry.

type CatalogDefinition = CharacterSheetSnapshot['catalogEntries'][number];

function panelSheet() {
  const sheet = buildSheet({
    adjustments: [
      {
        id: 'blessing',
        name: 'Blessing',
        modifiers: [{ target: 'save.will', bonusType: 'morale', value: 1 }],
      },
    ],
  });
  const blessing = sheet.catalogEntries.find(
    (entry) => entry.name === 'Blessing',
  );
  if (!blessing) throw new Error('Missing Blessing');
  const global = {
    ...blessing,
    _id: 'global-blessing',
    scope: 'global',
    characterId: undefined,
  } as unknown as CatalogDefinition;
  const copy = {
    ...global,
    _id: 'campaign-blessing',
    scope: 'campaign',
    campaignId: sheet.character.campaignId,
    copiedFrom: global._id,
    campaignPreference: true,
  } as unknown as CatalogDefinition;
  return { sheet, blessing, global, copy };
}

const loading: CatalogChoicesByIdsState = { kind: 'loading' };
const closed: CatalogChoicesByIdsState = { kind: 'closed' };
function ready(
  definitions: CatalogDefinition[],
  missingIds: string[] = [],
): CatalogChoicesByIdsState {
  return {
    kind: 'ready',
    definitions,
    heldDefinitionIds: [],
    missingIds,
    retry: vi.fn(),
  };
}

test('a Definition panel asks byIds for its entry alone, only while it is open and not under maintenance', () => {
  expect(
    definitionPanelQuestion('entry-1', { isOpen: true, isReadOnly: false }),
  ).toEqual({ request: { kind: 'byIds', ids: ['entry-1'] }, isOpen: true });
  for (const [isOpen, isReadOnly] of [
    [false, false],
    [true, true],
    [false, true],
  ] as const)
    expect(
      definitionPanelQuestion('entry-1', { isOpen, isReadOnly }).isOpen,
    ).toBe(false);
});

test('while the panel’s answer loads, Edit definition reads Loading… and nothing grants editing', () => {
  const { sheet, blessing } = panelSheet();
  for (const answer of [loading, closed]) {
    const view = buildDefinitionPanelView(sheet, {
      definition: blessing,
      answer,
      hasRowEditor: false,
      isShownByForm: hasEditableModifiers,
      isReadOnly: false,
    });
    expect(view.edit).toEqual({ kind: 'loading', status: 'Loading…' });
    expect(view.capabilities.canEdit).toBe(false);
    expect(view.home).toBe('status');
  }
});

test('under maintenance Edit definition is not shown and nothing is asked, whatever the answer', () => {
  const { sheet, blessing } = panelSheet();
  for (const answer of [closed, loading, ready([blessing])]) {
    const view = buildDefinitionPanelView(sheet, {
      definition: blessing,
      answer,
      hasRowEditor: false,
      isShownByForm: hasEditableModifiers,
      isReadOnly: true,
    });
    expect(view.edit).toEqual({ kind: 'hidden' });
    expect(view.home).toBeNull();
  }
  expect(
    definitionPanelQuestion(blessing._id, { isOpen: true, isReadOnly: true })
      .isOpen,
  ).toBe(false);
});

test('a failed panel answer reads This entry could not be loaded. with Try again, and grants no editing', () => {
  const { sheet, blessing } = panelSheet();
  const retry = vi.fn();
  const view = buildDefinitionPanelView(sheet, {
    definition: blessing,
    answer: { kind: 'failed', retry },
    hasRowEditor: false,
    isShownByForm: hasEditableModifiers,
    isReadOnly: false,
  });
  expect(view.edit).toEqual({
    kind: 'failed',
    alert: 'This entry could not be loaded.',
    retryLabel: 'Try again',
    retry,
  });
  expect(view.capabilities.canEdit).toBe(false);
  expect(view.home).toBe('retry');
});

test('an answer that names the entry missing grants no editing and shows no Edit definition, as a list without it does today', () => {
  const { sheet, blessing } = panelSheet();
  // The sheet holds the row; the answer does not: the sheet's row is never
  // the editor's.
  const view = buildDefinitionPanelView(sheet, {
    definition: blessing,
    answer: ready([], [blessing._id]),
    hasRowEditor: false,
    isShownByForm: hasEditableModifiers,
    isReadOnly: false,
  });
  expect(view.edit).toEqual({ kind: 'hidden' });
  expect(view.capabilities.canEdit).toBe(false);
  expect(view.home).toBeNull();
});

test('a ready answer shows Edit definition with the answer’s row, not the row the panel was opened with', () => {
  const { sheet, blessing } = panelSheet();
  const answered = { ...blessing, name: 'Blessing as the list gives it' };
  const view = buildDefinitionPanelView(sheet, {
    definition: blessing,
    answer: ready([answered]),
    hasRowEditor: false,
    isShownByForm: hasEditableModifiers,
    isReadOnly: false,
  });
  expect(view.edit).toEqual({ kind: 'shown', definition: answered });
  expect(view.capabilities.canEdit).toBe(true);
  expect(view.home).toBeNull();
});

test('a global entry, base scores, Modifiers the form cannot show and a Character definition with its row’s own editor never show Edit definition, whatever the answer', () => {
  const { sheet, blessing, global } = panelSheet();
  const unshowable = {
    ...blessing,
    modifiers: [{ target: 'ability.strength', bonusType: 'base', value: 2 }],
  } as unknown as CatalogDefinition;
  for (const [definition, hasRowEditor] of [
    [global, false],
    [sheet.baseScoresEntry as unknown as CatalogDefinition, false],
    [unshowable, false],
    [blessing, true],
  ] as const)
    for (const answer of [loading, ready([definition])])
      expect(
        buildDefinitionPanelView(sheet, {
          definition,
          answer,
          hasRowEditor,
          isShownByForm: hasEditableModifiers,
          isReadOnly: false,
        }).edit,
      ).toEqual({ kind: 'hidden' });
});

test('an asked original answered as stored beside its preferred copy stays read-only; Customize for campaign follows the shown row’s scope', () => {
  const { sheet, global, copy } = panelSheet();
  const capabilities = definitionCapabilities(sheet, {
    definition: global,
    answer: ready([global, copy]),
  });
  expect(capabilities).toEqual({
    canEdit: false,
    canSaveToCatalog: false,
    canCustomizeForCampaign: true,
    canDetach: true,
  });
  expect(
    definitionCapabilities(sheet, {
      definition: copy,
      answer: ready([copy]),
    }).canEdit,
  ).toBe(true);
});

test('without a sheet nothing is granted, and Add to sheet takes only a kind a Selection can hold', () => {
  const { sheet, blessing } = panelSheet();
  expect(
    definitionCapabilities(null, {
      definition: blessing,
      answer: ready([blessing]),
    }),
  ).toEqual({
    canEdit: false,
    canSaveToCatalog: false,
    canCustomizeForCampaign: false,
    canDetach: false,
  });
  expect(browsedSelectCapability(sheet, blessing)).toBe(true);
  expect(browsedSelectCapability(null, blessing)).toBe(false);
  expect(
    browsedSelectCapability(sheet, sheet.baseScoresEntry as CatalogDefinition),
  ).toBe(false);
});

test('an answer arriving again unchanged gives the editor the same row', () => {
  const { sheet, blessing } = panelSheet();
  const first = buildDefinitionPanelView(sheet, {
    definition: blessing,
    answer: ready([blessing]),
    hasRowEditor: false,
    isShownByForm: hasEditableModifiers,
    isReadOnly: false,
  });
  const second = buildDefinitionPanelView(sheet, {
    definition: blessing,
    answer: ready([{ ...blessing }]),
    hasRowEditor: false,
    isShownByForm: hasEditableModifiers,
    isReadOnly: false,
  });
  expect(JSON.stringify(second.edit)).toBe(JSON.stringify(first.edit));
});

test('the panel’s texts name no kind, definition, limit or row count', () => {
  for (const text of Object.values(definitionPanelCopy))
    expect(text).not.toMatch(/\bkind\b|definition|limit|\brows?\b/i);
});
