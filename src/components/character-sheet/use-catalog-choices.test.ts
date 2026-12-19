import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import {
  answerCatalogChoices,
  catalogChoicesServer,
  resetCatalogChoicesServer,
} from './catalog-choices-test-fixture';
import { buildSheet } from './character-sheet-test-fixture';
import {
  useCatalogChoices,
  type CatalogChoicesByIdsState,
  type CatalogChoicesRequest,
  type CatalogChoicesState,
  type SheetRelease,
} from './use-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';

// The one hook every picker loads its own catalog choices through
// (kind-choices-data, PRD #251), with `convex/react` mocked as the sheet's
// hook tests mock it and a fake client standing in for Convex's
// (catalog-choices-test-fixture.ts).

vi.mock('convex/react', async () => ({
  useConvex: (await import('./catalog-choices-test-fixture')).useFakeConvex,
}));
const answer = answerCatalogChoices;
const server = catalogChoicesServer;

type Definition = CharacterSheetSnapshot['catalogEntries'][number];
const sheet = buildSheet();
const scope = { characterId: sheet.character._id };
const snapshot: SheetRelease = { ...sheet, catalogView: { releaseNumber: 7 } };
const definition = (id: string, detail: Definition['detail']) =>
  ({
    ...sheet.baseScoresEntry,
    _id: id as Definition['_id'],
    name: id,
    ruleIdentity: id,
    modifiers: [],
    detail,
  }) as Definition;
const feat = definition('dodge', {
  kind: 'feat',
  featTypes: ['combat'],
  repeatable: 'no',
});
const trait = definition('reactionary', {
  kind: 'trait',
  traitType: 'combat',
});
const feats = { kind: 'byKind', definitionKind: 'feat' } as const;
const featArgs = { characterId: sheet.character._id, kind: 'feat' };
const featAnswer = {
  releaseNumber: 7,
  definitions: [feat],
  heldDefinitionIds: [feat._id],
};

type Props = {
  request: CatalogChoicesRequest;
  isOpen: boolean;
  snapshot?: SheetRelease | null;
};
function renderChoices(initial: Props) {
  return renderHook(
    ({ request, isOpen, snapshot: sheetSnapshot }: Props) =>
      useCatalogChoices({
        scope,
        snapshot: sheetSnapshot === undefined ? snapshot : sheetSnapshot,
        request,
        isOpen,
      }),
    { initialProps: initial },
  );
}

beforeEach(resetCatalogChoicesServer);

test('a closed picker asks nothing and reads closed', () => {
  const { result } = renderChoices({ request: feats, isOpen: false });
  expect(result.current).toEqual({ kind: 'closed' });
  expect(server.asks).toEqual([]);
});

test('without a sheet an open picker asks nothing and reads closed', () => {
  const { result } = renderChoices({
    request: feats,
    isOpen: true,
    snapshot: null,
  });
  expect(result.current).toEqual({ kind: 'closed' });
  expect(server.asks).toEqual([]);
});

test('opening asks byKind with the sheet’s scope and the kind, and reads loading until the answer, then ready with its definitions and held IDs', () => {
  const { result } = renderChoices({ request: feats, isOpen: true });
  expect(server.asks).toEqual([{ name: 'byKind', args: featArgs }]);
  expect(result.current).toEqual({ kind: 'loading' });
  answer('byKind', featArgs, featAnswer);
  expect(result.current).toEqual({
    kind: 'ready',
    definitions: [feat],
    heldDefinitionIds: [feat._id],
  });
});

test('the campaign scope is part of the question', () => {
  const campaignScope = {
    organizationId: 'org-1',
    campaignId: 'campaign-1' as NonNullable<
      CharacterSheetSnapshot['character']['campaignId']
    >,
    characterId: sheet.character._id,
  };
  renderHook(() =>
    useCatalogChoices({
      scope: campaignScope,
      snapshot,
      request: feats,
      isOpen: true,
    }),
  );
  expect(server.asks).toEqual([
    { name: 'byKind', args: { ...campaignScope, kind: 'feat' } },
  ]);
});

test('an answer from another release is dropped and reads loading; the sheet’s own release’s answer then reads ready', () => {
  const { result } = renderChoices({ request: feats, isOpen: true });
  answer('byKind', featArgs, { ...featAnswer, releaseNumber: 6 });
  expect(result.current).toEqual({ kind: 'loading' });
  answer('byKind', featArgs, featAnswer);
  expect(result.current).toMatchObject({
    kind: 'ready',
    definitions: [feat],
  });
});

test('an answer without a release is dropped while the sheet reads one, and kept while the sheet reads none', () => {
  const { result, rerender } = renderChoices({ request: feats, isOpen: true });
  answer('byKind', featArgs, { ...featAnswer, releaseNumber: null });
  expect(result.current).toEqual({ kind: 'loading' });
  rerender({
    request: feats,
    isOpen: true,
    snapshot: { ...snapshot, catalogView: { releaseNumber: null } },
  });
  expect(result.current).toMatchObject({ kind: 'ready' });
});

test('a ready list from the sheet’s old release reads loading once the sheet moves to another release', () => {
  const { result, rerender } = renderChoices({ request: feats, isOpen: true });
  answer('byKind', featArgs, featAnswer);
  expect(result.current).toMatchObject({ kind: 'ready' });
  rerender({
    request: feats,
    isOpen: true,
    snapshot: { ...snapshot, catalogView: { releaseNumber: 8 } },
  });
  expect(result.current).toEqual({ kind: 'loading' });
});

test('a refused query reads failed and throws nothing; retry asks again, reads loading, and the new answer reads ready', () => {
  const { result } = renderChoices({ request: feats, isOpen: true });
  answer(
    'byKind',
    featArgs,
    new Error('Catalog choices of kind feat exceed the 1280 definition limit'),
  );
  expect(result.current).toEqual({
    kind: 'failed',
    retry: expect.any(Function),
  });
  expect(server.asks).toHaveLength(1);
  act(() => {
    if (result.current.kind === 'failed') result.current.retry();
  });
  expect(server.asks).toEqual([
    { name: 'byKind', args: featArgs },
    { name: 'byKind', args: featArgs },
  ]);
  expect(result.current).toEqual({ kind: 'loading' });
  answer('byKind', featArgs, featAnswer);
  expect(result.current).toMatchObject({ kind: 'ready' });
});

test('a refusal that repeats after retry reads failed again', () => {
  const { result } = renderChoices({ request: feats, isOpen: true });
  answer('byKind', featArgs, new Error('first'));
  act(() => {
    if (result.current.kind === 'failed') result.current.retry();
  });
  answer('byKind', featArgs, new Error('again'));
  expect(result.current).toMatchObject({ kind: 'failed' });
});

test('retry is the same function on every render, so a view memoized on it stays put', () => {
  const { result, rerender } = renderChoices({ request: feats, isOpen: true });
  answer('byKind', featArgs, new Error('refused'));
  const first = result.current;
  rerender({ request: feats, isOpen: true });
  if (first.kind !== 'failed' || result.current.kind !== 'failed')
    throw new Error('The query failed');
  expect(result.current.retry).toBe(first.retry);
});

test('closing drops the subscription and keeps no rows; reopening asks again and reads loading', () => {
  const { result, rerender } = renderChoices({ request: feats, isOpen: true });
  answer('byKind', featArgs, featAnswer);
  rerender({ request: feats, isOpen: false });
  expect(result.current).toEqual({ kind: 'closed' });
  expect(server.subscribers.size).toBe(0);
  rerender({ request: feats, isOpen: true });
  expect(result.current).toEqual({ kind: 'loading' });
  expect(server.asks).toHaveLength(2);
});

test('unmounting drops the subscription', () => {
  const { unmount } = renderChoices({ request: feats, isOpen: true });
  expect(server.subscribers.size).toBe(1);
  unmount();
  expect(server.subscribers.size).toBe(0);
});

test('IDs in place of a kind ask byIds and report the missing IDs', () => {
  const ids = [feat._id, 'gone'];
  const { result } = renderChoices({
    request: { kind: 'byIds', ids },
    isOpen: true,
  });
  const idArgs = { characterId: sheet.character._id, ids };
  expect(server.asks).toEqual([{ name: 'byIds', args: idArgs }]);
  answer('byIds', idArgs, {
    releaseNumber: 7,
    definitions: [feat],
    heldDefinitionIds: [],
    missingIds: ['gone'],
  });
  expect(result.current).toEqual({
    kind: 'ready',
    definitions: [feat],
    heldDefinitionIds: [],
    missingIds: ['gone'],
    retry: expect.any(Function),
  });
});

test('a ready answer by IDs asks again through its retry, reading loading until the new answer', () => {
  const ids = [feat._id, 'gone'];
  const { result } = renderChoices({
    request: { kind: 'byIds', ids },
    isOpen: true,
  });
  const idArgs = { characterId: sheet.character._id, ids };
  answer('byIds', idArgs, {
    releaseNumber: 7,
    definitions: [feat],
    heldDefinitionIds: [],
    missingIds: ['gone'],
  });
  const asked = server.asks.length;
  act(() => {
    if (result.current.kind === 'ready' && 'retry' in result.current)
      result.current.retry();
  });
  expect(result.current).toEqual({ kind: 'loading' });
  expect(server.asks.slice(asked)).toEqual([{ name: 'byIds', args: idArgs }]);
});

test('a changed kind while open reads loading, never the old kind’s rows, until its own answer', () => {
  const { result, rerender } = renderChoices({ request: feats, isOpen: true });
  answer('byKind', featArgs, featAnswer);
  const traitArgs = { ...featArgs, kind: 'trait' };
  rerender({
    request: { kind: 'byKind', definitionKind: 'trait' },
    isOpen: true,
  });
  expect(result.current).toEqual({ kind: 'loading' });
  expect(server.asks.at(-1)).toEqual({ name: 'byKind', args: traitArgs });
  answer('byKind', traitArgs, { ...featAnswer, definitions: [trait] });
  expect(result.current).toMatchObject({
    kind: 'ready',
    definitions: [trait],
  });
});

test('Spells are not a kind a picker asks for', () => {
  const request = { kind: 'byKind', definitionKind: 'spell' } as const;
  // @ts-expect-error The Spell browser lists Spells; byKind refuses them.
  const spells: CatalogChoicesRequest = request;
  expect(spells.kind).toBe('byKind');
});

test('only an answer by IDs names missing IDs', () => {
  const byKind = (state: CatalogChoicesState) =>
    state.kind === 'ready'
      ? // @ts-expect-error A kind's answer holds every row of it.
        state.missingIds
      : null;
  const byIds = (state: CatalogChoicesByIdsState) =>
    state.kind === 'ready' ? state.missingIds : null;
  expect(byKind({ kind: 'loading' })).toBeNull();
  expect(byIds({ kind: 'loading' })).toBeNull();
});

test('retry never reads closed while it asks again', () => {
  const seen: string[] = [];
  const { result } = renderHook(() => {
    const state = useCatalogChoices({
      scope,
      snapshot,
      request: feats,
      isOpen: true,
    });
    seen.push(state.kind);
    return state;
  });
  answer('byKind', featArgs, new Error('refused'));
  seen.length = 0;
  act(() => {
    if (result.current.kind === 'failed') result.current.retry();
  });
  expect(seen.length).toBeGreaterThan(0);
  expect(new Set(seen)).toEqual(new Set(['loading']));
});

test('other IDs while open read loading, never the earlier IDs’ rows, until their own answer', () => {
  const first = { kind: 'byIds' as const, ids: [feat._id] };
  const { result, rerender } = renderChoices({ request: first, isOpen: true });
  const firstArgs = { characterId: sheet.character._id, ids: [feat._id] };
  answer('byIds', firstArgs, {
    ...featAnswer,
    missingIds: [],
  });
  expect(result.current).toMatchObject({ kind: 'ready' });
  rerender({ request: { kind: 'byIds', ids: [trait._id] }, isOpen: true });
  expect(result.current).toEqual({ kind: 'loading' });
  const traitArgs = { characterId: sheet.character._id, ids: [trait._id] };
  answer('byIds', traitArgs, {
    ...featAnswer,
    definitions: [trait],
    missingIds: [],
  });
  expect(result.current).toMatchObject({
    kind: 'ready',
    definitions: [trait],
  });
});

test('a failure read twice is still one failure: the hook reads failed, not loading', () => {
  const { result, rerender } = renderChoices({ request: feats, isOpen: true });
  answer('byKind', featArgs, new Error('refused'));
  rerender({ request: feats, isOpen: true });
  expect(result.current).toMatchObject({ kind: 'failed' });
});

// While the sheet holds its catalog list, a kind is answered from it: a
// `byKind` subscription reads the Character, so it would read the kind again
// on every sheet write for rows the sheet already has.
const second = definition('toughness', {
  kind: 'feat',
  featTypes: ['general'],
  repeatable: 'no',
});
const listing = (
  definitions: Definition[],
  heldDefinitionIds?: Definition['_id'][],
): SheetRelease => ({
  ...sheet,
  catalogView: { releaseNumber: 7, definitions, heldDefinitionIds },
});

test('a sheet that holds its catalog list answers a kind from it, in the list’s order with the held IDs among its rows, and asks nothing', () => {
  const { result, rerender } = renderChoices({
    request: feats,
    isOpen: true,
    snapshot: listing([feat, trait, second], [trait._id, second._id]),
  });
  expect(result.current).toEqual({
    kind: 'ready',
    definitions: [feat, second],
    heldDefinitionIds: [second._id],
  });
  // Another kind reads at once, never loading; a kind the list has none of
  // reads ready and empty.
  rerender({
    request: { kind: 'byKind', definitionKind: 'trait' },
    isOpen: true,
    snapshot: listing([feat, trait, second], [trait._id, second._id]),
  });
  expect(result.current).toEqual({
    kind: 'ready',
    definitions: [trait],
    heldDefinitionIds: [trait._id],
  });
  rerender({
    request: { kind: 'byKind', definitionKind: 'class' },
    isOpen: true,
    snapshot: listing([feat, trait]),
  });
  expect(result.current).toEqual({
    kind: 'ready',
    definitions: [],
    heldDefinitionIds: [],
  });
  rerender({ request: feats, isOpen: false, snapshot: listing([feat]) });
  expect(result.current).toEqual({ kind: 'closed' });
  expect(server.asks).toEqual([]);
});

test('a kind’s rows from the list stay the same arrays while a later list holds the same rows, so a view memoized on them stays put', () => {
  const { result, rerender } = renderChoices({
    request: feats,
    isOpen: true,
    snapshot: listing([feat, trait], [feat._id]),
  });
  const first = result.current;
  if (first.kind !== 'ready') throw new Error('Expected a ready list');
  // A sheet write: a new list of the same feats, with another trait.
  rerender({
    request: feats,
    isOpen: true,
    snapshot: listing([feat, { ...trait }], [feat._id]),
  });
  expect(result.current).toMatchObject({
    definitions: expect.toSatisfy((rows) => rows === first.definitions),
    heldDefinitionIds: expect.toSatisfy(
      (ids) => ids === first.heldDefinitionIds,
    ),
  });
  // A changed feat is a new array.
  rerender({
    request: feats,
    isOpen: true,
    snapshot: listing([{ ...feat }, trait], [feat._id]),
  });
  expect(result.current).toMatchObject({ kind: 'ready' });
  expect(result.current).not.toMatchObject({
    definitions: expect.toSatisfy((rows) => rows === first.definitions),
  });
});

test('once the list leaves the sheet an open kind asks byKind, and reads loading until its answer', () => {
  const { result, rerender } = renderChoices({
    request: feats,
    isOpen: true,
    snapshot: listing([feat]),
  });
  expect(result.current).toMatchObject({ kind: 'ready' });
  rerender({ request: feats, isOpen: true, snapshot });
  expect(server.asks).toEqual([{ name: 'byKind', args: featArgs }]);
  expect(result.current).toEqual({ kind: 'loading' });
  answer('byKind', featArgs, featAnswer);
  expect(result.current).toMatchObject({
    kind: 'ready',
    definitions: [feat],
  });
});

test('IDs are asked of the server whether or not the sheet holds its list', () => {
  const { result } = renderChoices({
    request: { kind: 'byIds', ids: [feat._id] },
    isOpen: true,
    snapshot: listing([feat]),
  });
  expect(server.asks).toEqual([
    {
      name: 'byIds',
      args: { characterId: sheet.character._id, ids: [feat._id] },
    },
  ]);
  expect(result.current).toEqual({ kind: 'loading' });
});
