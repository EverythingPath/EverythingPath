import { act, renderHook } from '@testing-library/react';
import { getFunctionName } from 'convex/server';
import { ConvexError } from 'convex/values';
import { beforeEach, expect, test, vi } from 'vitest';
import { promptPickRefusal } from '../../lib/character-sheet-prompt-picks';
import {
  buildPoolPicksSheet,
  exploitGrantKey,
  secondExploitGrantKey,
  secondExploiter,
} from './pool-picks-test-fixture';
import type { CharacterSheetSnapshot } from './use-character-sheet';
import { useCharacterSheetPoolPicks } from './use-character-sheet-pool-picks';

const writes = vi.hoisted(() => ({
  select: vi.fn(),
  edit: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('convex/react', () => ({
  useMutation: (reference: Parameters<typeof getFunctionName>[0]) =>
    ({
      'characterSheet:selectEntry': writes.select,
      'characterSheet:editSelection': writes.edit,
      'characterSheet:removePromptPick': writes.remove,
    })[getFunctionName(reference)],
}));
beforeEach(() => {
  Object.values(writes).forEach((write) =>
    write.mockReset().mockResolvedValue(null),
  );
});

const picked = buildPoolPicksSheet({
  levels: 5,
  picks: [{ id: 'acid-1', option: 'acid', classLevel: 1 }],
});
const render = (snapshot: CharacterSheetSnapshot) =>
  renderHook(
    ({ sheet }) =>
      useCharacterSheetPoolPicks({ characterId: sheet.character._id }, sheet),
    { initialProps: { sheet: snapshot } },
  );
const slotKey = (view: ReturnType<typeof render>, label: string): string => {
  const slot = view.result.current.features
    .flatMap(({ slots }) => slots)
    .find((candidate) => candidate.label === label);
  if (!slot) throw new Error(`No slot ${label}`);
  return slot.key;
};
const first = 'Arcanist Exploit at Wizard level 1';
const fifth = 'Arcanist Exploit at Wizard level 5';
const scope = { characterId: picked.character._id };

test('choosing at an empty level picks through selectEntry with the prompt as its source', async () => {
  const view = render(picked);
  await act(() => view.result.current.choose(slotKey(view, fifth), 'potent'));
  expect(writes.select).toHaveBeenCalledWith({
    ...scope,
    operationId: expect.any(String),
    catalogEntryId: 'potent',
    selectionSource: {
      kind: 'prompt',
      source: { kind: 'grant', grantKey: exploitGrantKey },
      list: 'Arcanist Exploit',
      classLevel: 5,
    },
  });
  expect(writes.edit).not.toHaveBeenCalled();
  expect(view.result.current.statusFor(slotKey(view, fifth))).toEqual({
    kind: 'saved',
  });
});

test('another option changes the pick in place through editSelection; the empty option removes it through removePromptPick', async () => {
  const view = render(picked);
  await act(() => view.result.current.choose(slotKey(view, first), 'slide'));
  expect(writes.edit).toHaveBeenCalledWith({
    ...scope,
    operationId: expect.any(String),
    entryId: 'acid-1',
    catalogEntryId: 'slide',
  });
  await act(() => view.result.current.choose(slotKey(view, first), ''));
  expect(writes.remove).toHaveBeenCalledWith({
    ...scope,
    operationId: expect.any(String),
    entryId: 'acid-1',
  });
  // The current value changes nothing.
  await act(() => view.result.current.choose(slotKey(view, first), 'acid'));
  expect(writes.select).not.toHaveBeenCalled();
  expect(writes.edit).toHaveBeenCalledTimes(1);
  expect(writes.remove).toHaveBeenCalledTimes(1);
});

test('a write is saving until it settles, and no second write starts meanwhile', async () => {
  let finish: (() => void) | undefined;
  writes.select.mockReturnValue(
    new Promise<void>((done) => {
      finish = done;
    }),
  );
  const view = render(picked);
  const key = slotKey(view, fifth);
  let pending: Promise<boolean> | undefined;
  act(() => {
    pending = view.result.current.choose(key, 'potent');
  });
  expect(view.result.current.statusFor(key)).toEqual({ kind: 'saving' });
  await act(() => view.result.current.choose(key, 'slide'));
  expect(writes.select).toHaveBeenCalledTimes(1);
  await act(async () => {
    finish?.();
    await pending;
  });
  expect(view.result.current.statusFor(key)).toEqual({ kind: 'saved' });
});

test("a typed refusal shows the server's message beside the level; the value stays the saved one", async () => {
  writes.select.mockRejectedValue(
    new ConvexError(promptPickRefusal('alreadyPicked')),
  );
  const view = render(picked);
  const key = slotKey(view, fifth);
  await act(() => view.result.current.choose(key, 'acid'));
  expect(view.result.current.statusFor(key)).toEqual({
    kind: 'error',
    message:
      "Arcanist Exploit at Wizard level 5 wasn't saved: This option is already picked. Try again.",
  });
  expect(
    view.result.current.features[0]?.slots.find((slot) => slot.key === key)
      ?.value,
  ).toBe('');
  // A failure that may have been applied is not called a refusal.
  writes.remove.mockRejectedValue(new Error('Connection lost'));
  await act(() => view.result.current.remove(slotKey(view, first)));
  expect(view.result.current.statusFor(slotKey(view, first))).toEqual({
    kind: 'error',
    message:
      'Arcanist Exploit at Wizard level 1 may not have been saved. Check it before trying again.',
  });
});

test("another player's pick is a remote change of its feature; dismissing it clears it", () => {
  const view = render(picked);
  const feature = view.result.current.features[0]?.entryId ?? '';
  expect(view.result.current.hasRemoteChange(feature)).toBe(false);
  view.rerender({
    sheet: buildPoolPicksSheet({
      levels: 5,
      lastOperationId: 'elsewhere',
      picks: [
        { id: 'acid-1', option: 'acid', classLevel: 1 },
        { id: 'slide-5', option: 'slide', classLevel: 5 },
      ],
    }),
  });
  expect(view.result.current.hasRemoteChange(feature)).toBe(true);
  act(() => view.result.current.dismissRemoteChange(feature));
  expect(view.result.current.hasRemoteChange(feature)).toBe(false);
  expect(view.result.current.featureFor('missing')).toBeNull();
});

test("another player's level-up that only adds an empty slot raises no notice", () => {
  const view = render(
    buildPoolPicksSheet({
      levels: 4,
      picks: [{ id: 'acid-1', option: 'acid', classLevel: 1 }],
    }),
  );
  const feature = view.result.current.features[0]?.entryId ?? '';
  view.rerender({
    sheet: buildPoolPicksSheet({
      levels: 5,
      lastOperationId: 'elsewhere',
      picks: [{ id: 'acid-1', option: 'acid', classLevel: 1 }],
    }),
  });
  expect(view.result.current.features[0]?.slots).toHaveLength(2);
  expect(view.result.current.hasRemoteChange(feature)).toBe(false);
});

test("the notice is per feature: one feature's changed picks raise its notice alone, and dismissing one leaves the other", () => {
  const sheet = (picks: Parameters<typeof buildPoolPicksSheet>[0]['picks']) =>
    buildPoolPicksSheet({
      levels: 5,
      lastOperationId: 'elsewhere',
      catalog: secondExploiter.catalog,
      extraEntries: secondExploiter.entries,
      picks,
    });
  const second = {
    id: 'acid-second',
    option: 'acid',
    classLevel: 1,
    grantKey: secondExploitGrantKey,
  };
  const view = render(sheet([]));
  const [exploit, secondExploit] = view.result.current.features.map(
    ({ entryId }) => entryId,
  );
  if (!exploit || !secondExploit) throw new Error('Missing features');
  view.rerender({ sheet: sheet([second]) });
  expect(view.result.current.hasRemoteChange(exploit)).toBe(false);
  expect(view.result.current.hasRemoteChange(secondExploit)).toBe(true);
  view.rerender({
    sheet: sheet([second, { id: 'slide-1', option: 'slide', classLevel: 1 }]),
  });
  expect(view.result.current.hasRemoteChange(exploit)).toBe(true);
  act(() => view.result.current.dismissRemoteChange(secondExploit));
  expect(view.result.current.hasRemoteChange(secondExploit)).toBe(false);
  expect(view.result.current.hasRemoteChange(exploit)).toBe(true);
});

/** The Exploiter's Archetype Selection, made inactive. */
const deselected = {
  _id: 'exploiter-row',
  kind: 'archetype',
  active: false,
  catalogEntryId: 'exploiter',
  state: { kind: 'archetype', classEntryId: 'wizard' },
};

test("another player's Archetype deselection and reselection with the same stored pick raises no notice", () => {
  const picks = [{ id: 'acid-1', option: 'acid', classLevel: 1 }];
  const view = render(buildPoolPicksSheet({ levels: 5, picks }));
  const feature = view.result.current.features[0]?.entryId ?? '';
  view.rerender({
    sheet: buildPoolPicksSheet({
      levels: 5,
      picks,
      isExploiter: false,
      extraEntries: [deselected],
      lastOperationId: 'remote-deselect',
    }),
  });
  expect(view.result.current.featureFor(feature)).toBeNull();
  view.rerender({
    sheet: buildPoolPicksSheet({
      levels: 5,
      picks,
      lastOperationId: 'remote-reselect',
    }),
  });
  expect(view.result.current.featureFor(feature)?.slots[0]?.pick?.entryId).toBe(
    'acid-1',
  );
  expect(view.result.current.hasRemoteChange(feature)).toBe(false);
});

test("another player's replacement of a stored pick while its feature is hidden is a notice once the feature shows again", () => {
  const view = render(
    buildPoolPicksSheet({
      levels: 5,
      picks: [{ id: 'acid-1', option: 'acid', classLevel: 1 }],
    }),
  );
  const feature = view.result.current.features[0]?.entryId ?? '';
  view.rerender({
    sheet: buildPoolPicksSheet({
      levels: 5,
      picks: [{ id: 'acid-1', option: 'slide', classLevel: 1 }],
      isExploiter: false,
      extraEntries: [deselected],
      lastOperationId: 'remote-replace',
    }),
  });
  expect(view.result.current.featureFor(feature)).toBeNull();
  view.rerender({
    sheet: buildPoolPicksSheet({
      levels: 5,
      picks: [{ id: 'acid-1', option: 'slide', classLevel: 1 }],
      lastOperationId: 'remote-reselect',
    }),
  });
  expect(view.result.current.featureFor(feature)?.slots[0]?.value).toBe(
    'slide',
  );
  expect(view.result.current.hasRemoteChange(feature)).toBe(true);
});

test('at a level not reached, choosing another option sends nothing; the empty option removes the pick', async () => {
  const view = render(
    buildPoolPicksSheet({
      levels: 4,
      picks: [{ id: 'potent-5', option: 'potent', classLevel: 5 }],
    }),
  );
  const key = slotKey(view, fifth);
  await act(() => view.result.current.choose(key, 'slide'));
  expect(writes.select).not.toHaveBeenCalled();
  expect(writes.edit).not.toHaveBeenCalled();
  expect(writes.remove).not.toHaveBeenCalled();
  expect(() => view.result.current.change(key, 'slide')).toThrow(
    'This pick can only be removed.',
  );
  await act(() => view.result.current.choose(key, ''));
  expect(writes.remove).toHaveBeenCalledWith({
    ...scope,
    operationId: expect.any(String),
    entryId: 'potent-5',
  });
  expect(writes.edit).not.toHaveBeenCalled();
});

test('a pick stored without a level is removed through its slot, and takes no other option', async () => {
  const view = render(
    buildPoolPicksSheet({
      levels: 5,
      picks: [{ id: 'slide-none', option: 'slide' }],
    }),
  );
  const key = slotKey(view, 'Arcanist Exploit without a level');
  await act(() => view.result.current.choose(key, 'acid'));
  expect(writes.select).not.toHaveBeenCalled();
  expect(writes.edit).not.toHaveBeenCalled();
  await act(() => view.result.current.choose(key, ''));
  expect(writes.remove).toHaveBeenCalledWith({
    ...scope,
    operationId: expect.any(String),
    entryId: 'slide-none',
  });
});
