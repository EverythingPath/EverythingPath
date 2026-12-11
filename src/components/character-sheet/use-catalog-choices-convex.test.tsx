import { act, renderHook, waitFor } from '@testing-library/react';
import { ConvexProvider } from 'convex/react';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';
import { convexWebSocketFixture } from '../../../tests/convex-websocket';
import { buildSheet } from './character-sheet-test-fixture';
import { useCatalogChoices } from './use-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';

// `useCatalogChoices` with Convex's own client over the repository's local
// WebSocket transport (tests/convex-websocket.ts), so the client's cache and
// subscription lifetimes are Convex's. The transport answers a query by its
// first argument's `id`; the catalog reads take none, so every read gets the
// answer stored under `undefined`.

type Definition = CharacterSheetSnapshot['catalogEntries'][number];
const sheet = buildSheet();
const scope = { characterId: sheet.character._id };
const snapshot = { ...sheet, catalogView: { releaseNumber: 7 } };
const request = { kind: 'byKind', definitionKind: 'feat' } as const;
const feat = {
  ...sheet.baseScoresEntry,
  _id: 'dodge',
  name: 'Dodge',
  ruleIdentity: 'dodge',
  modifiers: [],
  detail: { kind: 'feat', featTypes: ['combat'], repeatable: 'no' },
} as unknown as Definition;
const empty = { releaseNumber: 7, definitions: [], heldDefinitionIds: [] };
const withDodge = { ...empty, definitions: [feat] };

function mount(server: ReturnType<typeof convexWebSocketFixture>) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ConvexProvider client={server.convex}>{children}</ConvexProvider>
  );
  return renderHook(
    ({ isOpen }) => useCatalogChoices({ scope, snapshot, request, isOpen }),
    { initialProps: { isOpen: true }, wrapper },
  );
}
function answerEvery(
  server: ReturnType<typeof convexWebSocketFixture>,
  value: Error | object,
) {
  server.values.set(undefined as never, value as never);
}

test('with Convex’s client a retry after a failure reads loading until the new subscription answers, never the earlier failure', async () => {
  const server = convexWebSocketFixture();
  answerEvery(server, new Error('refused'));
  const view = mount(server);
  try {
    await waitFor(() => expect(view.result.current.kind).toBe('failed'));
    answerEvery(server, withDodge);
    server.pause();
    const failed = view.result.current;
    if (failed.kind !== 'failed') throw new Error('The read failed');
    act(() => failed.retry());
    expect(view.result.current).toEqual({ kind: 'loading' });
    await act(async () => undefined);
    expect(view.result.current).toEqual({ kind: 'loading' });
    act(() => server.resume());
    await waitFor(() =>
      expect(view.result.current).toMatchObject({
        kind: 'ready',
        definitions: [expect.objectContaining({ name: 'Dodge' })],
      }),
    );
  } finally {
    view.unmount();
    server.resume();
    await server.convex.close();
  }
});

test('with Convex’s client a quick reopen after a ready list reads loading until the new subscription answers, never the earlier rows', async () => {
  const server = convexWebSocketFixture();
  answerEvery(server, empty);
  const view = mount(server);
  try {
    await waitFor(() =>
      expect(view.result.current).toMatchObject({
        kind: 'ready',
        definitions: [],
      }),
    );
    answerEvery(server, withDodge);
    server.pause();
    view.rerender({ isOpen: false });
    expect(view.result.current).toEqual({ kind: 'closed' });
    view.rerender({ isOpen: true });
    expect(view.result.current).toEqual({ kind: 'loading' });
    await act(async () => undefined);
    expect(view.result.current).toEqual({ kind: 'loading' });
    act(() => server.resume());
    await waitFor(() =>
      expect(view.result.current).toMatchObject({
        kind: 'ready',
        definitions: [expect.objectContaining({ name: 'Dodge' })],
      }),
    );
  } finally {
    view.unmount();
    server.resume();
    await server.convex.close();
  }
});
