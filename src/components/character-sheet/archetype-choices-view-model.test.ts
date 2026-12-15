import { renderHook } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import {
  archetypeChangeSignature,
  archetypeChoicesCopy,
  buildArchetypeChoicesView,
} from './archetype-choices-view-model';
import { buildSheet } from './character-sheet-test-fixture';
import { retiredChoiceReason } from './retired-catalog-choices';
import type { CatalogChoicesState } from './use-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';
import { useCharacterSheetArchetypes } from './use-character-sheet-archetypes';

// The Archetype block's cards from its own Archetype answer and the class
// answer (kind-choices-classes, PRD #251): what each state gives each class
// group, with every text; that ready answers give the cards the sheet's
// catalog list gives today; and that no answer is a change by another player.

vi.mock('convex/react', () => ({ useMutation: () => vi.fn() }));

type CatalogEntry = CharacterSheetSnapshot['catalogEntries'][number];

const fighterArchetype = (id: string, name: string, ruleIdentity = id) => ({
  _id: id,
  name,
  ruleIdentity,
  modifiers: [],
  detail: {
    kind: 'archetype' as const,
    classEntryIds: ['fighter'],
    replaces: [],
    adds: [],
  },
});

/**
 * A Fighter with the Archer Copy selected; the list offers the Archer, the
 * Archer Copy, a retired Two-Handed Fighter and the Rogue's Scout. The
 * sheet holds only what it references.
 */
function archerSheet() {
  const initial = buildSheet({
    levels: [{ id: 'level-1', hp: 10, classId: 'fighter' }],
    adjustments: [{ id: 'selection', name: 'Placeholder', modifiers: [] }],
    hasRaces: true,
    extraCatalog: [
      fighterArchetype('archer', 'Archer'),
      fighterArchetype('archer-copy', 'Archer Copy', 'archer'),
      fighterArchetype('two-handed', 'Two-Handed Fighter'),
      {
        ...fighterArchetype('scout', 'Scout'),
        detail: {
          ...fighterArchetype('scout', 'Scout').detail,
          classEntryIds: ['rogue'],
        },
      },
    ],
  });
  const entries = initial.entries.map((entry) =>
    entry.kind === 'manual'
      ? {
          ...entry,
          kind: 'archetype' as const,
          catalogEntryId: 'archer-copy' as CatalogEntry['_id'],
          state: { kind: 'archetype' as const },
        }
      : entry,
  ) as CharacterSheetSnapshot['entries'];
  const list = initial.catalogEntries;
  const held = ['two-handed' as CatalogEntry['_id']];
  const listed = {
    ...initial,
    entries,
    catalogView: {
      releaseNumber: 3,
      definitions: list,
      heldDefinitionIds: held,
    },
  } as CharacterSheetSnapshot;
  const unreferenced = new Set(['archer', 'two-handed', 'scout']);
  const snapshot = {
    ...initial,
    entries,
    catalogEntries: list.filter((entry) => !unreferenced.has(entry._id)),
    catalogView: { releaseNumber: 3, heldDefinitionIds: [] },
  } as unknown as CharacterSheetSnapshot;
  const archetypes: CatalogChoicesState = {
    kind: 'ready',
    definitions: list.filter((entry) => entry.detail.kind === 'archetype'),
    heldDefinitionIds: held,
  };
  const classes: CatalogChoicesState = {
    kind: 'ready',
    definitions: list.filter((entry) => entry.detail.kind === 'class'),
    heldDefinitionIds: [],
  };
  return { listed, list, snapshot, archetypes, classes };
}

const loading: CatalogChoicesState = { kind: 'loading' };
const names = (view: ReturnType<typeof buildArchetypeChoicesView>) =>
  view.groups.map((group) => [
    group.name,
    group.options.map((option) => option.definition.name),
  ]);

test('an Archetype group shows Loading Archetypes… until both answers arrive, and the selected Archetype’s card from the sheet stays', () => {
  const { snapshot, archetypes, classes } = archerSheet();
  for (const choices of [
    { archetypes: loading, classes },
    { archetypes, classes: loading },
    { archetypes: { kind: 'closed' } as const, classes: loading },
  ]) {
    const view = buildArchetypeChoicesView(snapshot, {
      ...choices,
      isReadOnly: false,
    });
    expect(names(view)).toEqual([['Fighter', ['Archer Copy']]]);
    expect(view.groups[0]?.list).toEqual({
      kind: 'loading',
      status: 'Loading Archetypes…',
    });
    expect(view.groups[0]?.options[0]?.selected).toBe(true);
    expect(view.groups[0]?.isChoosingEnabled).toBe(false);
  }
});

test('until both answers are ready a group shows only the cards that carry a recorded Selection, never an unselected Archetype the sheet holds', () => {
  const { snapshot, list, archetypes, classes } = archerSheet();
  const twoHanded = list.find((entry) => entry._id === 'two-handed');
  if (!twoHanded) throw new Error('No Two-Handed Fighter');
  // The sheet holds the Two-Handed Fighter (another row references it), but
  // no Selection records it.
  const holding = {
    ...snapshot,
    catalogEntries: [...snapshot.catalogEntries, twoHanded],
  } as CharacterSheetSnapshot;
  for (const choices of [
    { archetypes: loading, classes },
    { archetypes, classes: loading },
    { archetypes: { kind: 'failed', retry: vi.fn() } as const, classes },
  ]) {
    const view = buildArchetypeChoicesView(holding, {
      ...choices,
      isReadOnly: false,
    });
    expect(names(view)).toEqual([['Fighter', ['Archer Copy']]]);
  }
});

test('a failed Archetype answer reads Archetypes could not be loaded. and Try again asks again', () => {
  const { snapshot, archetypes, classes } = archerSheet();
  const retryArchetypes = vi.fn();
  const retryClasses = vi.fn();
  const failedArchetypes = { kind: 'failed', retry: retryArchetypes } as const;
  const failedClasses = { kind: 'failed', retry: retryClasses } as const;
  const one = buildArchetypeChoicesView(snapshot, {
    archetypes: failedArchetypes,
    classes,
    isReadOnly: false,
  }).groups[0]?.list;
  expect(one).toMatchObject({
    kind: 'failed',
    alert: 'Archetypes could not be loaded.',
    retryLabel: 'Try again',
  });
  if (one?.kind !== 'failed') throw new Error('Expected the failure');
  one.retry();
  expect(retryArchetypes).toHaveBeenCalledTimes(1);
  const classOnly = buildArchetypeChoicesView(snapshot, {
    archetypes,
    classes: failedClasses,
    isReadOnly: false,
  }).groups[0]?.list;
  if (classOnly?.kind !== 'failed') throw new Error('Expected the failure');
  classOnly.retry();
  expect(retryClasses).toHaveBeenCalledTimes(1);
  const both = buildArchetypeChoicesView(snapshot, {
    archetypes: failedArchetypes,
    classes: failedClasses,
    isReadOnly: false,
  }).groups[0]?.list;
  if (both?.kind !== 'failed') throw new Error('Expected the failure');
  both.retry();
  expect(retryArchetypes).toHaveBeenCalledTimes(2);
  expect(retryClasses).toHaveBeenCalledTimes(2);
});

test('an Archetype group with none on offer for its class reads No Archetypes available for this class.', () => {
  const { snapshot, classes } = archerSheet();
  // No Archetype selected, so the sheet holds none.
  const sheet = {
    ...snapshot,
    entries: snapshot.entries.filter((entry) => entry.kind !== 'archetype'),
    catalogEntries: snapshot.catalogEntries.filter(
      (entry) => entry.detail.kind !== 'archetype',
    ),
  };
  const view = buildArchetypeChoicesView(sheet, {
    archetypes: { kind: 'ready', definitions: [], heldDefinitionIds: [] },
    classes,
    isReadOnly: false,
  });
  expect(view.groups[0]?.list).toEqual({
    kind: 'empty',
    status: 'No Archetypes available for this class.',
  });
  expect(view.groups[0]?.options).toEqual([]);
});

test('two Character-owned Archetypes come in creation order, as the Archetype answer gives them, whatever order the sheet holds them in; every other card as the list-built view orders it', () => {
  const { listed, list, snapshot, archetypes, classes } = archerSheet();
  if (archetypes.kind !== 'ready') throw new Error('Expected the answer');
  const own = (id: string, name: string, created: number) =>
    ({
      ...fighterArchetype(id, name),
      _creationTime: created,
      scope: 'character',
      characterId: snapshot.character._id,
    }) as unknown as CatalogEntry;
  const older = own('homebrew-older', 'Older homebrew', 100);
  const newer = own('homebrew-newer', 'Newer homebrew', 101);
  // byKind: the Character's own rows first, in creation order
  // (convex/catalogChoices.ts:495).
  const answer = {
    ...archetypes,
    definitions: [older, newer, ...archetypes.definitions],
  };
  const isOwn = (name: string) => name.endsWith(' homebrew');
  // The sheet's load holds its own rows in its walk's order, which differs
  // from load to load (convex/lib/characterSheetData.ts:268-330).
  for (const ownOrder of [
    [newer, older],
    [older, newer],
  ]) {
    const catalogEntries = [...ownOrder, ...snapshot.catalogEntries];
    const today = renderHook(() =>
      useCharacterSheetArchetypes(
        { characterId: listed.character._id },
        { ...listed, catalogEntries } as CharacterSheetSnapshot,
        [...ownOrder, ...list],
      ),
    ).result.current.classes;
    const view = buildArchetypeChoicesView(
      { ...snapshot, catalogEntries } as CharacterSheetSnapshot,
      { archetypes: answer, classes, isReadOnly: false },
    );
    const cards = view.groups[0]?.options.map(
      (option) => option.definition.name,
    );
    expect(cards?.filter(isOwn)).toEqual(['Older homebrew', 'Newer homebrew']);
    expect(cards?.filter((name) => !isOwn(name))).toEqual(
      today[0]?.options
        .map((option) => option.definition.name)
        .filter((name) => !isOwn(name)),
    );
  }
});

test('ready Archetype and class answers give each group the cards, their order and the retired mark the sheet’s catalog list gave', () => {
  const { listed, list, snapshot, archetypes, classes } = archerSheet();
  const today = renderHook(() =>
    useCharacterSheetArchetypes(
      { characterId: listed.character._id },
      listed,
      list,
    ),
  ).result.current.classes;
  const view = buildArchetypeChoicesView(snapshot, {
    archetypes,
    classes,
    isReadOnly: false,
  });
  expect(
    view.groups.map(
      ({ list: _list, isChoosingEnabled: _enabled, ...group }) => group,
    ),
  ).toEqual(today);
  expect(names(view)).toEqual([
    ['Fighter', ['Archer', 'Archer Copy', 'Two-Handed Fighter']],
  ]);
  expect(view.groups[0]?.options[2]?.unavailableReason).toBe(
    retiredChoiceReason,
  );
  expect(view.groups[0]?.list).toEqual({ kind: 'ready' });
  expect(view.groups[0]?.isChoosingEnabled).toBe(true);
});

test('under maintenance the Archetype cards load and show, with choosing disabled and described by the reason', () => {
  const { snapshot, archetypes, classes } = archerSheet();
  const view = buildArchetypeChoicesView(snapshot, {
    archetypes,
    classes,
    isReadOnly: true,
  });
  expect(view.groups[0]?.list).toEqual({ kind: 'ready' });
  expect(view.groups[0]?.options).toHaveLength(3);
  expect(view.groups[0]?.isChoosingEnabled).toBe(false);
  expect(view.isChoosingDescribedByReason).toBe(true);
});

test('an Archetype answer arriving, or arriving again unchanged, is never a change by another player', () => {
  const { snapshot, archetypes, classes } = archerSheet();
  const signature = (choices: {
    archetypes: CatalogChoicesState;
    classes: CatalogChoicesState;
  }) =>
    buildArchetypeChoicesView(snapshot, { ...choices, isReadOnly: false })
      .changeSignature;
  const again = (state: CatalogChoicesState): CatalogChoicesState =>
    state.kind === 'ready'
      ? {
          ...state,
          definitions: state.definitions.map((entry) => ({ ...entry })),
        }
      : state;
  const first = signature({ archetypes: loading, classes: loading });
  expect(first).toBe(archetypeChangeSignature(snapshot));
  expect(signature({ archetypes, classes: loading })).toBe(first);
  expect(signature({ archetypes, classes })).toBe(first);
  expect(
    signature({ archetypes: again(archetypes), classes: again(classes) }),
  ).toBe(first);
  expect(
    signature({
      archetypes: { kind: 'failed', retry: () => undefined },
      classes,
    }),
  ).toBe(first);
  // Another player's change to the sheet's own rows is one.
  expect(
    archetypeChangeSignature({
      ...snapshot,
      entries: snapshot.entries.filter((entry) => entry.kind !== 'archetype'),
    }),
  ).not.toBe(first);
});

test('the Archetype texts name no kind, definition, limit or row count', () => {
  const texts = Object.values(archetypeChoicesCopy).join(' ');
  expect(texts).toBe(
    'Loading Archetypes… Archetypes could not be loaded. No Archetypes available for this class. Try again',
  );
  expect(texts).not.toMatch(/kind|definition|limit|row|\d/i);
});
