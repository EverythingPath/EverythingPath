import { representativeSelectionCatalog } from '@convex/lib/representativeSelectionCatalog';
import { expect, test, vi } from 'vitest';
import { buildSheet } from './character-sheet-test-fixture';
import { buildCharacterSheetView } from './character-sheet-view-model';
import {
  buildSelectionPickerView,
  createSelectionSlotPreview,
  previewSelectionFromChoices,
  previewSelectionSlot,
} from './character-sheet-selections-view-model';
import { retiredChoiceReason } from './retired-catalog-choices';
import type { CatalogChoicesState } from './use-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';

// A feat or trait picker that loads its own catalog choices
// (kind-choices-data, PRD #251): what each state of `useCatalogChoices`
// shows, with every text, and that a ready answer gives the same cards as the
// sheet view built from the sheet read's catalog list gives today.

type CatalogEntry = CharacterSheetSnapshot['catalogEntries'][number];
const sheet = buildSheet();
const characterId = sheet.character._id;
const own = (entry: (typeof representativeSelectionCatalog)[number]) =>
  ({
    ...entry,
    _id: entry.ruleIdentity,
    _creationTime: 7,
    scope: 'character',
    characterId,
  }) as CatalogEntry;
const global = (id: string, name: string, extra: Partial<CatalogEntry> = {}) =>
  ({
    ...sheet.baseScoresEntry,
    _id: id as CatalogEntry['_id'],
    scope: 'global',
    characterId: undefined,
    name,
    ruleIdentity: `pf1-content/${id}`,
    modifiers: [],
    detail: { kind: 'feat', featTypes: ['General'], repeatable: 'no' },
    ...extra,
  }) as CatalogEntry;
const seeds = representativeSelectionCatalog.map(own);
const retired = global('global-retired', 'Retired Feat');
const original = global('global-cleave', 'Cleave');
const copy = global('campaign-cleave', 'Cleave (Ironfang drill)', {
  scope: 'campaign',
  campaignId: 'campaign-1' as CatalogEntry['campaignId'],
  copiedFrom: original._id,
  campaignPreference: true,
});
const retiredTrait = global('global-retired-trait', 'Retired Trait', {
  detail: { kind: 'trait', traitType: 'combat' },
});
const dodge = seeds.find((entry) => entry.name === 'Dodge');
if (!dodge) throw new Error('The representative catalog has Dodge');
/** A sheet that holds the seeds, one of them in a newer version than the list's. */
const snapshot = {
  ...sheet,
  catalogEntries: [
    ...sheet.catalogEntries,
    ...seeds.map((entry) =>
      entry === dodge ? { ...entry, description: 'The sheet’s Dodge' } : entry,
    ),
  ],
  catalogView: {
    releaseNumber: 3,
    heldDefinitionIds: [retired._id, retiredTrait._id],
  },
} as CharacterSheetSnapshot;
/** The sheet read's catalog list: every kind, held rows marked. */
const list = [...seeds, retired, original, copy, retiredTrait];
/**
 * What `catalogChoices.byKind` answers of that list for one kind: held ones
 * are the sheet's unless the case gives others.
 */
function readyFor(
  kind: 'feat' | 'trait',
  held: readonly string[] = snapshot.catalogView!.heldDefinitionIds!,
): CatalogChoicesState {
  const definitions = list.filter((entry) => entry.detail.kind === kind);
  return {
    kind: 'ready',
    definitions,
    heldDefinitionIds: held.filter((id) =>
      definitions.some((entry) => entry._id === id),
    ) as CatalogEntry['_id'][],
  };
}
const featSlot = {
  id: 'feat:general',
  kind: 'feat' as const,
  label: 'Level 1 feat',
};
const traitSlot = {
  id: 'trait:general',
  kind: 'trait' as const,
  label: 'Trait 1',
};
const open = {
  isReadOnly: false,
  isSaving: false,
  stagedId: null,
  replacingName: null,
};

/**
 * The cards the list-built picker shows today, from the sheet view the app
 * builds from the read's catalog list and held IDs: its kind, by name.
 */
function todaysCards(kind: 'feat' | 'trait', held: readonly string[]) {
  const read = {
    ...snapshot,
    catalogView: { ...snapshot.catalogView, heldDefinitionIds: held },
  } as CharacterSheetSnapshot;
  return buildCharacterSheetView(read, list)
    .selections.candidates.filter((candidate) => candidate.kind === kind)
    .sort((left, right) => left.name.localeCompare(right.name));
}

// The answer's held IDs differ from the sheet's: the picker marks the
// answer's, as the sheet view marks the held IDs that came with its list.
const heldSets = [
  [retired._id, retiredTrait._id],
  [],
  [copy._id, dodge._id, retiredTrait._id],
];
test.each(
  [featSlot, traitSlot].flatMap((slot) =>
    heldSets.map((held) => [slot.kind, held, slot] as const),
  ),
)(
  'a ready %s picker whose answer holds %o shows the same cards, in the same order, with the same held marks, as the sheet view built from the list today',
  (_kind, held, slot) => {
    const view = buildSelectionPickerView(
      {
        ...snapshot,
        catalogView: { ...snapshot.catalogView!, heldDefinitionIds: [] },
      },
      { ...open, slot, choices: readyFor(slot.kind, held) },
    );
    expect(view.list).toEqual({
      kind: 'ready',
      candidates: todaysCards(slot.kind, held),
      searchLabel: slot.kind === 'feat' ? 'Search feats' : 'Search traits',
      listLabel: slot.kind === 'feat' ? 'Feats' : 'Traits',
    });
    expect(view.isSearchEnabled).toBe(true);
    expect(view.isChoosingEnabled).toBe(true);
  },
);

test('the sheet’s own held IDs mark nothing: only the answer’s do', () => {
  const view = buildSelectionPickerView(snapshot, {
    ...open,
    slot: featSlot,
    choices: readyFor('feat', []),
  });
  if (view.list.kind !== 'ready') throw new Error('The answer is ready');
  expect(
    view.list.candidates.find(
      (candidate) => candidate.catalogEntryId === retired._id,
    )?.unavailableReason,
  ).toBeNull();
});

test('a ready feat picker offers the sheet’s version, marks the held feat retired, and never the original beside its campaign copy', () => {
  const view = buildSelectionPickerView(snapshot, {
    ...open,
    slot: featSlot,
    choices: readyFor('feat'),
  });
  if (view.list.kind !== 'ready') throw new Error('The answer is ready');
  const card = (id: string) =>
    view.list.kind === 'ready'
      ? view.list.candidates.find(
          (candidate) => candidate.catalogEntryId === id,
        )
      : undefined;
  expect(card(dodge._id)?.description).toBe('The sheet’s Dodge');
  expect(card(retired._id)?.unavailableReason).toBe(retiredChoiceReason);
  expect(card(copy._id)?.name).toBe('Cleave (Ironfang drill)');
  expect(card(original._id)).toBeUndefined();
  expect(
    view.list.candidates.every((candidate) => candidate.kind === 'feat'),
  ).toBe(true);
});

test.each([
  [featSlot, 'Loading feats…'],
  [traitSlot, 'Loading traits…'],
] as const)(
  'a %o picker still loading shows %s in place of the cards, with search and choosing off',
  (slot, status) => {
    for (const kind of ['loading', 'closed'] as const) {
      const { texts: _texts, ...view } = buildSelectionPickerView(snapshot, {
        ...open,
        slot,
        choices: { kind },
      });
      expect(view).toEqual({
        list: { kind: 'loading', status },
        isSearchEnabled: false,
        isChoosingEnabled: false,
        isChoosingDescribedByReason: false,
        staged: { kind: 'none' },
      });
    }
  },
);

test.each([
  [featSlot, 'Feats could not be loaded.'],
  [traitSlot, 'Traits could not be loaded.'],
] as const)(
  'a %o picker whose list failed reads %s with Try again, which asks again',
  (slot, alert) => {
    const retry = vi.fn<() => void>();
    const { texts: _texts, ...view } = buildSelectionPickerView(snapshot, {
      ...open,
      slot,
      choices: { kind: 'failed', retry },
    });
    expect(view).toEqual({
      list: { kind: 'failed', alert, retryLabel: 'Try again', retry },
      isSearchEnabled: false,
      isChoosingEnabled: false,
      isChoosingDescribedByReason: false,
      staged: { kind: 'none' },
    });
    if (view.list.kind === 'failed') view.list.retry();
    expect(retry).toHaveBeenCalledTimes(1);
  },
);

test.each([
  [featSlot, 'No feats available'],
  [traitSlot, 'No traits available'],
] as const)(
  'a %o picker with nothing to offer reads %s, with search off',
  (slot, status) => {
    const view = buildSelectionPickerView(snapshot, {
      ...open,
      slot,
      choices: { kind: 'ready', definitions: [], heldDefinitionIds: [] },
    });
    expect(view.list).toEqual({ kind: 'empty', status });
    expect(view.isSearchEnabled).toBe(false);
  },
);

test('only the slot’s kind is offered: a trait answer gives a feat picker no cards', () => {
  const view = buildSelectionPickerView(snapshot, {
    ...open,
    slot: featSlot,
    choices: readyFor('trait'),
  });
  expect(view.list).toEqual({ kind: 'empty', status: 'No feats available' });
});

test('under maintenance the list loads and searches, and choosing is off, described by the block’s reason', () => {
  const ready = buildSelectionPickerView(snapshot, {
    ...open,
    isReadOnly: true,
    slot: featSlot,
    choices: readyFor('feat'),
  });
  expect(ready.list.kind).toBe('ready');
  expect(ready.isSearchEnabled).toBe(true);
  expect(ready.isChoosingEnabled).toBe(false);
  expect(ready.isChoosingDescribedByReason).toBe(true);
  const loading = buildSelectionPickerView(snapshot, {
    ...open,
    isReadOnly: true,
    slot: featSlot,
    choices: { kind: 'loading' },
  });
  expect(loading.list).toEqual({ kind: 'loading', status: 'Loading feats…' });
  expect(loading.isChoosingDescribedByReason).toBe(true);
});

test('while a pick saves, choosing is off and not described by a maintenance reason', () => {
  const view = buildSelectionPickerView(snapshot, {
    ...open,
    isSaving: true,
    slot: featSlot,
    choices: readyFor('feat'),
  });
  expect(view.isChoosingEnabled).toBe(false);
  expect(view.isChoosingDescribedByReason).toBe(false);
});

test('a staged card is shown from a ready answer, waits while the list loads or failed, and one a ready answer dropped gets the unavailable line', () => {
  const staged = (choices: CatalogChoicesState) =>
    buildSelectionPickerView(snapshot, {
      ...open,
      stagedId: dodge._id,
      slot: featSlot,
      choices,
    }).staged;
  expect(staged(readyFor('feat'))).toEqual({
    kind: 'staged',
    candidate: expect.objectContaining({
      catalogEntryId: dodge._id,
      name: 'Dodge',
    }),
  });
  expect(staged({ kind: 'loading' })).toEqual({ kind: 'waiting' });
  expect(staged({ kind: 'failed', retry: () => undefined })).toEqual({
    kind: 'waiting',
  });
  expect(
    staged({
      kind: 'ready',
      definitions: list.filter((entry) => entry._id !== dodge._id),
      heldDefinitionIds: [],
    }),
  ).toEqual({
    kind: 'gone',
    notice: 'That card is no longer available. Nothing changed.',
  });
});

test('the preview from an answer equals today’s preview for the same definitions', () => {
  const definitions = readyFor('feat');
  if (definitions.kind !== 'ready') throw new Error('The answer is ready');
  for (const catalogEntryId of [dodge._id, copy._id, retired._id]) {
    const input = { slotId: 'feat:general', position: 0, catalogEntryId };
    expect(previewSelectionFromChoices(snapshot, input, definitions)).toEqual(
      previewSelectionSlot(snapshot, input, list),
    );
    expect(previewSelectionFromChoices(snapshot, input, definitions)).toEqual(
      createSelectionSlotPreview(snapshot, list)(input),
    );
  }
  const missing = {
    slotId: 'feat:general',
    position: 0,
    catalogEntryId: original._id,
  };
  expect(
    previewSelectionFromChoices(snapshot, missing, definitions),
  ).toBeNull();
});

test('with no sheet change, a picker that was loading reads the failure and Try again once its list fails', () => {
  const retry = vi.fn<() => void>();
  const steps: CatalogChoicesState[] = [
    { kind: 'loading' },
    { kind: 'failed', retry },
  ];
  const [loading, failed] = steps.map(
    (choices) =>
      buildSelectionPickerView(snapshot, { ...open, slot: featSlot, choices })
        .list,
  );
  expect(loading).toEqual({ kind: 'loading', status: 'Loading feats…' });
  expect(failed).toEqual({
    kind: 'failed',
    alert: 'Feats could not be loaded.',
    retryLabel: 'Try again',
    retry,
  });
});

test.each([
  [featSlot, 'Choose a feat', ' for Level 1 feat'],
  [traitSlot, 'Choose a trait', ' for Trait 1'],
  [
    { id: 'trait:drawback', kind: 'trait' as const, label: 'Drawback' },
    'Choose a drawback',
    ' for Drawback',
  ],
] as const)(
  'a %o picker is titled %s, with %s for screen readers, and gives both card hints',
  (slot, title, titleSlot) => {
    const { texts } = buildSelectionPickerView(snapshot, {
      ...open,
      slot,
      choices: { kind: 'loading' },
    });
    expect(texts).toEqual({
      title,
      titleSlot,
      dragHint: 'Tap a card, or drag it into the selection area.',
      tapHint: 'Tap a card to choose it.',
      confirm: null,
    });
  },
);

test('a staged card reads Add, Replace with when the slot holds a pick, and Saving… while it saves', () => {
  const texts = (input: { replacingName: string | null; isSaving: boolean }) =>
    buildSelectionPickerView(snapshot, {
      ...open,
      ...input,
      stagedId: dodge._id,
      slot: featSlot,
      choices: readyFor('feat'),
    }).texts;
  expect(texts({ replacingName: null, isSaving: false })).toMatchObject({
    title: 'Choose a feat',
    confirm: 'Add Dodge',
  });
  expect(
    texts({ replacingName: 'Power Attack', isSaving: false }),
  ).toMatchObject({
    title: 'Replace Power Attack',
    confirm: 'Replace with Dodge',
  });
  expect(texts({ replacingName: 'Power Attack', isSaving: true })).toMatchObject(
    { confirm: 'Saving…' },
  );
  const waiting = buildSelectionPickerView(snapshot, {
    ...open,
    stagedId: dodge._id,
    slot: featSlot,
    choices: { kind: 'loading' },
  });
  expect(waiting.texts.confirm).toBeNull();
});
