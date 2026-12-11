import { api } from '@convex/_generated/api';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { FunctionReference } from 'convex/server';
import { ConvexError } from 'convex/values';
import { useId } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  MaintenanceReason,
  MaintenanceReasonScope,
} from '../campaign-shell/maintenance-reason';
import type { MigrationMaintenance } from '../use-initial-migration-maintenance';
import {
  promptPickRefusal,
  promptPickRemovalRefusal,
} from '../../lib/character-sheet-prompt-picks';
import { characterSheetNames } from './character-sheet-api-test-fixture';
import {
  buildSheet,
  calculateFixtureSheetProjections,
  characterId,
} from './character-sheet-test-fixture';
import { PoolPickChoices } from './pool-pick-choices';
import {
  buildPoolPicksSheet,
  exploitGrantKey,
  secondExploitGrantKey,
  secondExploiter,
  type FixturePick,
} from './pool-picks-test-fixture';
import type { CharacterSheetSnapshot } from './use-character-sheet';
import { useCharacterSheetPoolPicks } from './use-character-sheet-pool-picks';

// pool-pick-screen: a class feature's pool picks under its Class features
// row, over the pool pick view model and its hook with mocked writes: the
// Exploiter Wizard's arcanist exploits and a Bard's Versatile Performance.
// The selects are a native stand-in, except where a case says it drives the
// real Radix select by keyboard.

type Entry = CharacterSheetSnapshot['entries'][number];
type CatalogEntry = CharacterSheetSnapshot['catalogEntries'][number];

const maintenance = vi.fn<() => MigrationMaintenance>();
vi.mock('../use-initial-migration-maintenance', () => ({
  useInitialMigrationMaintenance: () => maintenance(),
}));
const selects = vi.hoisted(() => ({ isReal: false }));
vi.mock('../ui/select', async (importOriginal) => {
  const real = await importOriginal<Record<string, unknown>>();
  const standIn: Record<string, unknown> =
    await import('../weekly-draft-workspace/native-select-test-double');
  const chosen = {};
  for (const name of Object.keys(standIn))
    Object.defineProperty(chosen, name, {
      enumerable: true,
      get: () => (selects.isReal ? real : standIn)[name],
    });
  return chosen;
});
const writes = vi.hoisted(() => ({
  selectEntry: vi.fn(),
  editSelection: vi.fn(),
  removePromptPick: vi.fn(),
}));
const nameOf = characterSheetNames({
  removePromptPick: api.characterSheet.removePromptPick,
});
vi.mock('convex/react', () => ({
  useMutation: (reference: FunctionReference<'mutation'>) => {
    const name = nameOf(reference);
    if (!(name in writes)) throw new Error(`Unexpected write ${name}`);
    return writes[name as keyof typeof writes];
  },
}));
beforeEach(() => {
  selects.isReal = false;
  maintenance.mockReturnValue({ kind: 'ready', readOnly: false, message: '' });
  Object.values(writes).forEach((write) =>
    write.mockReset().mockResolvedValue(null),
  );
});

function Picks({
  sheet,
  catalogChoices,
}: {
  sheet: CharacterSheetSnapshot;
  catalogChoices?: CatalogEntry[];
}) {
  const picks = useCharacterSheetPoolPicks(
    { characterId: sheet.character._id },
    sheet,
    catalogChoices,
  );
  const reasonId = useId();
  return (
    <MaintenanceReasonScope id={reasonId}>
      {picks.features.map((feature) => (
        <section key={feature.entryId} aria-label={feature.name}>
          <PoolPickChoices feature={feature} writes={picks} />
        </section>
      ))}
      <MaintenanceReason notice={maintenance()} id={reasonId} />
    </MaintenanceReasonScope>
  );
}
const renderPicks = (
  sheet: CharacterSheetSnapshot,
  catalogChoices?: CatalogEntry[],
) => {
  const view = render(<Picks sheet={sheet} catalogChoices={catalogChoices} />);
  return {
    ...view,
    show: (next: CharacterSheetSnapshot) =>
      view.rerender(<Picks sheet={next} catalogChoices={catalogChoices} />),
  };
};
const exploiter = (levels: number, picks: FixturePick[] = []) =>
  buildPoolPicksSheet({ levels, picks });
const select = (name: string) => screen.getByRole('combobox', { name });
const exploitEmpty = 'Choose an arcanist exploit';
/** A select's options a player can choose, without the empty choices. */
const choicesOf = (combobox: HTMLElement, emptyLabel = exploitEmpty) =>
  within(combobox).getAllByRole('option', {
    name: (name) => name !== '' && name !== emptyLabel,
  });
const option = (combobox: HTMLElement, name: string) =>
  within(combobox).getByRole('option', { name });
/** Chooses the option of this accessible name in a stand-in select. */
const choose = (combobox: HTMLElement, name: string) =>
  fireEvent.change(combobox, {
    target: { value: option(combobox, name).getAttribute('value') },
  });
/** A write that settles when the test says. */
function pending(write: ReturnType<typeof vi.fn>) {
  let settle: (() => void) | undefined;
  write.mockReturnValue(
    new Promise<void>((done) => {
      settle = done;
    }),
  );
  return async () => {
    await act(async () => {
      settle?.();
      await Promise.resolve();
    });
  };
}
const first = 'Arcanist Exploit at Wizard level 1';
const fifth = 'Arcanist Exploit at Wizard level 5';
const ninth = 'Arcanist Exploit at Wizard level 9';
const exploitSource = (classLevel: number) => ({
  kind: 'prompt',
  source: { kind: 'grant', grantKey: exploitGrantKey },
  list: 'Arcanist Exploit',
  classLevel,
});
const operation = { characterId, operationId: expect.any(String) };

test('a Wizard 4 Exploiter shows one missing select for its 1st-level exploit in the blue outline, and the next level as a line', () => {
  renderPicks(exploiter(4));
  expect(screen.getAllByRole('combobox')).toHaveLength(1);
  const exploit = select(first);
  expect(exploit).toHaveValue('none');
  expect(exploit).toHaveClass('ring-sky-400/80');
  expect(exploit).not.toHaveClass('text-muted-foreground');
  expect(option(exploit, exploitEmpty)).toBeInTheDocument();
  expect(screen.getByText('Next at Wizard level 5')).toBeVisible();
  expect(screen.queryByRole('combobox', { name: fifth })).toBeNull();
});

/**
 * The fixture's Exploit with a pool of 24 members, as the release has: the
 * three fixture options and 21 synthesized ones.
 */
function synthesizedPoolOf24(levels: number) {
  const names = Array.from(
    { length: 21 },
    (_, index) => `Exploit ${index + 4}`,
  );
  const extra = names.map(
    (name, index) =>
      ({
        _id: `exploit-${index + 4}`,
        _creationTime: 3,
        scope: 'character',
        characterId,
        name,
        description: `${name} described.`,
        ruleIdentity: `option/exploit-${index + 4}`,
        modifiers: [],
        detail: { kind: 'classFeature' },
      }) as unknown as CatalogEntry,
  );
  const sheet = buildPoolPicksSheet({ levels, catalog: extra });
  return {
    ...sheet,
    catalogEntries: sheet.catalogEntries.map((entry) =>
      entry._id === 'exploit' && entry.detail.kind === 'classFeature'
        ? ({
            ...entry,
            detail: {
              ...entry.detail,
              picksByLevel: entry.detail.picksByLevel?.map((pool) =>
                pool.kind === 'pool'
                  ? {
                      ...pool,
                      members: [
                        ...pool.members,
                        ...extra.map((definition) => ({
                          catalogEntryId: definition._id,
                          ruleIdentity: definition.ruleIdentity,
                        })),
                      ],
                    }
                  : pool,
              ),
            },
          } as CatalogEntry)
        : entry,
    ),
  };
}

test('the options list every member of the pool, 24 on a pool the size of the released one', () => {
  renderPicks(synthesizedPoolOf24(1));
  const exploit = select(first);
  expect(choicesOf(exploit)).toHaveLength(24);
  for (const name of ['Acid Jet', 'Potent Magic', 'Exploit 24'])
    expect(option(exploit, name)).toBeEnabled();
});

test('choosing picks through selectEntry with the whole prompt source, another option changes it through editSelection, the empty option removes it through removePromptPick, each saving then saved', async () => {
  const sheet = renderPicks(exploiter(4));
  let settle = pending(writes.selectEntry);
  choose(select(first), 'Acid Jet');
  expect(writes.selectEntry).toHaveBeenCalledWith({
    ...operation,
    catalogEntryId: 'acid',
    selectionSource: exploitSource(1),
  });
  expect(screen.getByText('Saving…')).toBeVisible();
  expect(select(first)).toBeDisabled();
  await settle();
  expect(screen.getByText('Saved.')).toBeVisible();
  expect(select(first)).toBeEnabled();

  // The pick's echo, then a change of the pick in place.
  sheet.show(exploiter(4, [{ id: 'acid-1', option: 'acid', classLevel: 1 }]));
  expect(select(first)).toHaveValue('acid');
  expect(screen.getByText('A jet of acid.')).toBeVisible();
  settle = pending(writes.editSelection);
  choose(select(first), 'Dimensional Slide');
  expect(writes.editSelection).toHaveBeenCalledWith({
    ...operation,
    entryId: 'acid-1',
    catalogEntryId: 'slide',
  });
  expect(screen.getByText('Saving…')).toBeVisible();
  await settle();
  expect(screen.getByText('Saved.')).toBeVisible();

  sheet.show(exploiter(4, [{ id: 'acid-1', option: 'slide', classLevel: 1 }]));
  expect(screen.getByText('A short teleport.')).toBeVisible();
  expect(screen.queryByText('A jet of acid.')).toBeNull();
  settle = pending(writes.removePromptPick);
  choose(select(first), exploitEmpty);
  expect(writes.removePromptPick).toHaveBeenCalledWith({
    ...operation,
    entryId: 'acid-1',
  });
  expect(screen.getByText('Saving…')).toBeVisible();
  await settle();
  expect(screen.getByText('Saved.')).toBeVisible();
  expect(writes.selectEntry).toHaveBeenCalledTimes(1);
  expect(writes.editSelection).toHaveBeenCalledTimes(1);
});

test('a pick at another level of the same Grant and list is written with its own level, never another Grant or list', () => {
  renderPicks(
    buildPoolPicksSheet({
      levels: 5,
      catalog: secondExploiter.catalog,
      extraEntries: secondExploiter.entries,
      picks: [{ id: 'acid-1', option: 'acid', classLevel: 1 }],
    }),
  );
  choose(
    select('Exploiter Exploit: Arcanist Exploit at Wizard level 5'),
    'Potent Magic',
  );
  choose(
    select('Second Exploit: Arcanist Exploit at Wizard level 5'),
    'Dimensional Slide',
  );
  expect(writes.selectEntry.mock.calls).toEqual([
    [
      {
        ...operation,
        catalogEntryId: 'potent',
        selectionSource: exploitSource(5),
      },
    ],
    [
      {
        ...operation,
        catalogEntryId: 'slide',
        selectionSource: {
          ...exploitSource(5),
          source: { kind: 'grant', grantKey: secondExploitGrantKey },
        },
      },
    ],
  ]);
});

test('an option already picked is disabled: at another level, without a level, and in the other select of a level that takes two', () => {
  const { unmount } = renderPicks(
    exploiter(5, [
      { id: 'acid-1', option: 'acid', classLevel: 1 },
      { id: 'slide-none', option: 'slide' },
    ]),
  );
  const atFifth = select(fifth);
  expect(option(atFifth, 'Acid Jet · picked at level 1')).toBeDisabled();
  expect(
    option(atFifth, 'Dimensional Slide · picked without a level'),
  ).toBeDisabled();
  expect(option(atFifth, 'Potent Magic')).toBeEnabled();
  // The level's own pick is its value, not "picked" elsewhere.
  expect(option(select(first), 'Acid Jet')).toBeEnabled();
  unmount();

  renderPicks(
    buildPoolPicksSheet({
      levels: 4,
      firstLevelCount: 2,
      picks: [{ id: 'acid-1', option: 'acid', classLevel: 1 }],
    }),
  );
  expect(option(select(`${first} (1 of 2)`), 'Acid Jet')).toBeEnabled();
  expect(
    option(select(`${first} (2 of 2)`), 'Acid Jet · picked at this level'),
  ).toBeDisabled();
});

test("a refusal shows the server's typed message beside the select, and the value goes back to the saved one", async () => {
  writes.selectEntry.mockRejectedValue(
    new ConvexError(promptPickRefusal('alreadyPicked')),
  );
  renderPicks(exploiter(5, [{ id: 'acid-1', option: 'acid', classLevel: 1 }]));
  await act(async () => {
    choose(select(fifth), 'Potent Magic');
    await Promise.resolve();
  });
  expect(screen.getByRole('alert')).toHaveTextContent(
    "Arcanist Exploit at Wizard level 5 wasn't saved: This option is already picked. Try again.",
  );
  expect(select(fifth)).toHaveValue('none');
  expect(select(fifth)).toBeEnabled();
});

test('under maintenance every select is disabled and described by the one reason', () => {
  maintenance.mockReturnValue({
    kind: 'maintenance',
    readOnly: true,
    message: 'The sheet is read-only while the catalog is migrated.',
  });
  renderPicks(exploiter(5, [{ id: 'acid-1', option: 'acid', classLevel: 1 }]));
  const all = screen.getAllByRole('combobox');
  expect(all).toHaveLength(2);
  for (const each of all) {
    expect(each).toBeDisabled();
    expect(each).toHaveAccessibleDescription(
      'The sheet is read-only while the catalog is migrated.',
    );
  }
});

/** The Exploit's own stored Grant row, kept or not. */
const exploitRow = (kept: boolean) => ({
  _id: 'exploit-kept',
  kind: 'classFeature',
  catalogEntryId: 'exploit',
  grantKey: exploitGrantKey,
  kept,
  state: { kind: 'classFeature', notes: '' },
});

test('a dormant feature shows nothing; a kept one with no Wizard level left shows every pick dimmed and removal only, and the first level as next', () => {
  const classless = (kept: boolean) =>
    buildPoolPicksSheet({
      levels: 0,
      extraEntries: [exploitRow(kept)],
      picks: [
        { id: 'acid-1', option: 'acid', classLevel: 1 },
        { id: 'slide-none', option: 'slide' },
      ],
    });
  const { unmount } = renderPicks(classless(false));
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.queryByText(/Next at/)).toBeNull();
  unmount();

  renderPicks(classless(true));
  expect(screen.getAllByRole('combobox')).toHaveLength(2);
  const atFirst = select(first);
  const unlevelled = select('Arcanist Exploit without a level');
  for (const [each, own] of [
    [atFirst, 'Acid Jet'],
    [unlevelled, 'Dimensional Slide'],
  ] as const) {
    expect(each).toHaveClass('text-muted-foreground');
    expect(choicesOf(each)).toEqual([option(each, own)]);
    expect(option(each, own)).toBeEnabled();
  }
  expect(atFirst).toHaveAccessibleDescription('Wizard level 1 not reached');
  expect(screen.getByText('Next at Wizard level 1')).toBeVisible();
});

test('a pick at a level no longer reached is dimmed with the level not reached, offers only its own entry and the empty option, and is removed by the empty option', () => {
  renderPicks(
    exploiter(5, [
      { id: 'acid-1', option: 'acid', classLevel: 1 },
      { id: 'slide-9', option: 'slide', classLevel: 9 },
    ]),
  );
  const atNinth = select(ninth);
  expect(atNinth).toHaveValue('slide');
  expect(atNinth).toHaveClass('text-muted-foreground');
  expect(atNinth).toHaveAccessibleDescription('Wizard level 9 not reached');
  expect(choicesOf(atNinth)).toEqual([option(atNinth, 'Dimensional Slide')]);
  // A reached level's filled select is not dimmed.
  expect(select(first)).not.toHaveClass('text-muted-foreground');
  choose(atNinth, exploitEmpty);
  expect(writes.removePromptPick).toHaveBeenCalledWith({
    ...operation,
    entryId: 'slide-9',
  });
});

test('a pick without a level is a removal-only select after the levels, with its line beneath', () => {
  renderPicks(exploiter(5, [{ id: 'slide-none', option: 'slide' }]));
  const all = screen.getAllByRole('combobox');
  const unlevelled = select('Arcanist Exploit without a level');
  expect(all.at(-1)).toBe(unlevelled);
  expect(unlevelled).toHaveValue('slide');
  expect(unlevelled).toHaveAccessibleDescription('Picked without a level');
  expect(choicesOf(unlevelled)).toEqual([
    option(unlevelled, 'Dimensional Slide'),
  ]);
  choose(unlevelled, exploitEmpty);
  expect(writes.removePromptPick).toHaveBeenCalledWith({
    ...operation,
    entryId: 'slide-none',
  });
});

test('a pick outside the pool stays the value, shown as an option that is not offered', () => {
  const outsider = {
    ...buildPoolPicksSheet({ levels: 1 }).catalogEntries.find(
      ({ _id }) => _id === 'slide',
    ),
    _id: 'outsider',
    name: 'Alter Enhancements',
    ruleIdentity: 'option/outsider',
  } as unknown as CatalogEntry;
  renderPicks(
    buildPoolPicksSheet({
      levels: 1,
      catalog: [outsider],
      picks: [{ id: 'outsider-1', option: 'outsider', classLevel: 1 }],
    }),
  );
  const exploit = select(first);
  expect(exploit).toHaveValue('outsider');
  expect(
    option(exploit, 'Alter Enhancements · not offered here'),
  ).toBeDisabled();
  expect(option(exploit, 'Acid Jet')).toBeEnabled();
});

test("two features' slots that would read the same lead with their feature's name; two features of one name are numbered", () => {
  const { unmount } = renderPicks(
    buildPoolPicksSheet({
      levels: 1,
      catalog: secondExploiter.catalog,
      extraEntries: secondExploiter.entries,
    }),
  );
  expect(
    within(screen.getByRole('region', { name: 'Exploiter Exploit' })).getByRole(
      'combobox',
      { name: 'Exploiter Exploit: Arcanist Exploit at Wizard level 1' },
    ),
  ).toBeVisible();
  expect(
    within(screen.getByRole('region', { name: 'Second Exploit' })).getByRole(
      'combobox',
      { name: 'Second Exploit: Arcanist Exploit at Wizard level 1' },
    ),
  ).toBeVisible();
  unmount();

  renderPicks(
    buildPoolPicksSheet({
      levels: 1,
      catalog: secondExploiter.catalog.map((row) =>
        row._id === 'second-exploit'
          ? { ...row, name: 'Exploiter Exploit' }
          : row,
      ),
      extraEntries: secondExploiter.entries,
    }),
  );
  expect(screen.getAllByRole('combobox')).toEqual([
    select('Exploiter Exploit: Arcanist Exploit at Wizard level 1 (1)'),
    select('Exploiter Exploit: Arcanist Exploit at Wizard level 1 (2)'),
  ]);
});

test("another player's change to one feature's stored picks shows the update under that feature alone until dismissed; a level-up or the feature hidden and shown again shows nothing", () => {
  const sheet = (
    picks: FixturePick[],
    { levels = 5, lastOperationId = 'elsewhere', isExploiter = true } = {},
  ) =>
    buildPoolPicksSheet({
      levels,
      lastOperationId,
      isExploiter,
      catalog: secondExploiter.catalog,
      extraEntries: secondExploiter.entries,
      picks,
    });
  const view = renderPicks(sheet([], { lastOperationId: 'seed' }));
  const exploit = () =>
    screen.getByRole('region', { name: 'Exploiter Exploit' });
  const second = () => screen.getByRole('region', { name: 'Second Exploit' });
  // A level-up that only adds a slot.
  view.show(sheet([], { levels: 9, lastOperationId: 'level-up' }));
  expect(screen.queryByText('Updated by another player.')).toBeNull();
  // The feature hidden and shown again with the same picks.
  view.show(
    sheet([], { levels: 9, lastOperationId: 'hide', isExploiter: false }),
  );
  view.show(sheet([], { levels: 9, lastOperationId: 'show' }));
  expect(screen.queryByText('Updated by another player.')).toBeNull();

  const acid = {
    id: 'acid-second',
    option: 'acid',
    classLevel: 1,
    grantKey: secondExploitGrantKey,
  };
  view.show(sheet([acid], { levels: 9, lastOperationId: 'pick' }));
  expect(
    within(second()).getByText('Updated by another player.'),
  ).toBeVisible();
  expect(
    within(exploit()).queryByText('Updated by another player.'),
  ).toBeNull();

  view.show(
    sheet([acid, { id: 'slide-1', option: 'slide', classLevel: 1 }], {
      levels: 9,
      lastOperationId: 'pick-again',
    }),
  );
  fireEvent.click(
    within(second()).getByRole('button', {
      name: 'Dismiss Second Exploit update',
    }),
  );
  expect(within(second()).queryByText('Updated by another player.')).toBeNull();
  expect(
    within(exploit()).getByText('Updated by another player.'),
  ).toBeVisible();
});

test('feedback has its space before it appears: the status line beneath each select and the notice row beneath the selects are there, sized, while idle', () => {
  renderPicks(exploiter(5, [{ id: 'acid-1', option: 'acid', classLevel: 1 }]));
  const statuses = screen.getAllByRole('status');
  // One status line per select, and the feature's own, for a select the
  // sheet dropped, inside the notice row, which shows nothing while idle.
  expect(statuses).toHaveLength(3);
  const featureStatus = statuses.at(-1);
  for (const status of statuses) expect(status).toBeEmptyDOMElement();
  for (const status of statuses.slice(0, -1)) {
    expect(status.parentElement).toHaveClass('min-h-4');
  }
  const noticeRow = screen.getByTestId('pool-pick-notice-row');
  expect(featureStatus?.parentElement).toBe(noticeRow);
  expect(featureStatus).toHaveClass('sr-only');
  expect(noticeRow).toHaveTextContent('');
  expect(noticeRow).toHaveClass('min-h-16', 'md:min-h-8');
  expect(
    screen.getByRole('group', { name: 'Exploiter Exploit' }).lastElementChild,
  ).toBe(noticeRow);
});

// Radix Select needs these where jsdom has no layout or pointer capture.
function installRadixLayout() {
  const proto = Element.prototype as unknown as Record<string, unknown>;
  const saved = {
    scrollIntoView: proto.scrollIntoView,
    hasPointerCapture: proto.hasPointerCapture,
    releasePointerCapture: proto.releasePointerCapture,
  };
  proto.scrollIntoView = () => undefined;
  proto.hasPointerCapture = () => false;
  proto.releasePointerCapture = () => undefined;
  return () => Object.assign(proto, saved);
}
let restoreLayout: (() => void) | null = null;
/** Opens a real select from the keyboard and chooses the option of this name. */
async function pickByKeyboard(name: string, choice: string) {
  const trigger = select(name);
  act(() => trigger.focus());
  fireEvent.keyDown(trigger, { key: 'Enter' });
  const listbox = await screen.findByRole('listbox');
  const item = within(listbox).getByRole('option', { name: choice });
  act(() => item.focus());
  fireEvent.keyDown(item, { key: 'Enter' });
}
/** The operation id a write was sent with, for its own echo. */
const operationOf = (write: ReturnType<typeof vi.fn>) =>
  String((write.mock.calls.at(-1)?.[0] as { operationId: string }).operationId);
afterEach(() => {
  restoreLayout?.();
  restoreLayout = null;
});

test('with the real select, a keyboard pick whose save ends later leaves focus on the select it was made in, saved or refused', async () => {
  selects.isReal = true;
  restoreLayout = installRadixLayout();
  renderPicks(exploiter(5, [{ id: 'acid-1', option: 'acid', classLevel: 1 }]));
  const settle = pending(writes.selectEntry);
  await pickByKeyboard(fifth, 'Potent Magic');
  expect(writes.selectEntry).toHaveBeenCalledWith({
    ...operation,
    catalogEntryId: 'potent',
    selectionSource: exploitSource(5),
  });
  expect(screen.queryByRole('listbox')).toBeNull();
  await settle();
  expect(screen.getByText('Saved.')).toBeVisible();
  expect(select(fifth)).toHaveFocus();

  let refuse: ((error: unknown) => void) | undefined;
  writes.editSelection.mockReturnValue(
    new Promise((_, reject) => {
      refuse = reject;
    }),
  );
  await pickByKeyboard(first, 'Dimensional Slide');
  expect(writes.editSelection).toHaveBeenCalledWith({
    ...operation,
    entryId: 'acid-1',
    catalogEntryId: 'slide',
  });
  await act(async () => {
    refuse?.(new ConvexError(promptPickRefusal('alreadyPicked')));
    await Promise.resolve();
  });
  expect(screen.getByRole('alert')).toHaveTextContent(
    "Arcanist Exploit at Wizard level 1 wasn't saved: This option is already picked. Try again.",
  );
  expect(select(first)).toHaveFocus();
  expect(document.body).not.toHaveFocus();
});

/** A kept Exploit whose class has no Class Level left, with these picks. */
const classless = (picks: FixturePick[], lastOperationId?: string) =>
  buildPoolPicksSheet({
    levels: 0,
    extraEntries: [exploitRow(true)],
    picks,
    lastOperationId,
  });

test('with the real select, removing by keyboard the last pick of a kept feature with no Wizard level left leaves focus on the feature, named, when its save ends', async () => {
  selects.isReal = true;
  restoreLayout = installRadixLayout();
  const view = renderPicks(classless([{ id: 'slide-none', option: 'slide' }]));
  const settle = pending(writes.removePromptPick);
  await pickByKeyboard('Arcanist Exploit without a level', exploitEmpty);
  expect(writes.removePromptPick).toHaveBeenCalledWith({
    ...operation,
    entryId: 'slide-none',
  });
  // The sheet drops the select before the write settles.
  view.show(classless([], operationOf(writes.removePromptPick)));
  await settle();
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.getByText('Next at Wizard level 1')).toBeVisible();
  expect(
    screen.getByRole('group', { name: 'Exploiter Exploit' }),
  ).toHaveFocus();
  expect(document.body).not.toHaveFocus();
});

test('with the real select, removing by keyboard one of two removal-only picks leaves focus on the one that remains when its save ends', async () => {
  selects.isReal = true;
  restoreLayout = installRadixLayout();
  const acid = { id: 'acid-1', option: 'acid', classLevel: 1 };
  const view = renderPicks(
    classless([acid, { id: 'slide-none', option: 'slide' }]),
  );
  const settle = pending(writes.removePromptPick);
  await pickByKeyboard('Arcanist Exploit without a level', exploitEmpty);
  view.show(classless([acid], operationOf(writes.removePromptPick)));
  await settle();
  expect(screen.getAllByRole('combobox')).toEqual([select(first)]);
  expect(select(first)).toHaveFocus();
});

test('with the real select, focus the player moved to another control before the save ended stays there', async () => {
  selects.isReal = true;
  restoreLayout = installRadixLayout();
  renderPicks(exploiter(5, [{ id: 'acid-1', option: 'acid', classLevel: 1 }]));
  const settle = pending(writes.selectEntry);
  await pickByKeyboard(fifth, 'Potent Magic');
  act(() => select(first).focus());
  await settle();
  expect(select(first)).toHaveFocus();
});

test('with the real select, a removal whose select the sheet drops before its save ends is still confirmed as saved', async () => {
  selects.isReal = true;
  restoreLayout = installRadixLayout();
  const acid = { id: 'acid-1', option: 'acid', classLevel: 1 };
  const view = renderPicks(
    exploiter(5, [acid, { id: 'slide-9', option: 'slide', classLevel: 9 }]),
  );
  const settle = pending(writes.removePromptPick);
  await pickByKeyboard(ninth, exploitEmpty);
  expect(writes.removePromptPick).toHaveBeenCalledWith({
    ...operation,
    entryId: 'slide-9',
  });
  expect(screen.getByText('Saving…')).toBeVisible();
  view.show(
    buildPoolPicksSheet({
      levels: 5,
      picks: [acid],
      lastOperationId: operationOf(writes.removePromptPick),
    }),
  );
  await settle();
  expect(screen.queryByRole('combobox', { name: ninth })).toBeNull();
  const confirmation = screen.getByText('Saved.');
  expect(confirmation).toBeVisible();
  expect(confirmation).toHaveAttribute('role', 'status');
  expect(select(first)).toHaveFocus();
});

test("with the real select, a dropped removal's Saved. shows inside the kept notice row, and the next pick takes it away without adding or removing anything after the last select", async () => {
  selects.isReal = true;
  restoreLayout = installRadixLayout();
  const acid = { id: 'acid-1', option: 'acid', classLevel: 1 };
  const view = renderPicks(
    exploiter(5, [acid, { id: 'slide-9', option: 'slide', classLevel: 9 }]),
  );
  const settleRemoval = pending(writes.removePromptPick);
  await pickByKeyboard(ninth, exploitEmpty);
  view.show(
    buildPoolPicksSheet({
      levels: 5,
      picks: [acid],
      lastOperationId: operationOf(writes.removePromptPick),
    }),
  );
  await settleRemoval();
  const feature = screen.getByRole('group', { name: 'Exploiter Exploit' });
  const noticeRow = screen.getByTestId('pool-pick-notice-row');
  const confirmation = within(noticeRow).getByRole('status');
  expect(confirmation).toHaveTextContent('Saved.');
  expect(confirmation).not.toHaveClass('sr-only');
  const children = Array.from(feature.children);
  const afterLastSelect = children.slice(children.indexOf(noticeRow) - 1);

  const settlePick = pending(writes.selectEntry);
  await pickByKeyboard(fifth, 'Potent Magic');
  expect(writes.selectEntry).toHaveBeenCalled();
  expect(Array.from(feature.children)).toEqual(children);
  expect(
    Array.from(feature.children).slice(children.indexOf(noticeRow) - 1),
  ).toEqual(afterLastSelect);
  expect(within(noticeRow).getByRole('status')).toBe(confirmation);
  expect(confirmation).toBeEmptyDOMElement();
  expect(noticeRow).toHaveClass('min-h-16', 'md:min-h-8');
  await settlePick();
});

test('with the real select, when a dropped removal ends while the first remaining select is saving, focus goes to the first select that can take focus', async () => {
  // A select is disabled only by its own save or by maintenance, which
  // disables them all, so one save in flight cannot leave the first select
  // disabled and another enabled: this is two saves, the edit first.
  selects.isReal = true;
  restoreLayout = installRadixLayout();
  const acid = { id: 'acid-1', option: 'acid', classLevel: 1 };
  const view = renderPicks(
    exploiter(5, [acid, { id: 'slide-9', option: 'slide', classLevel: 9 }]),
  );
  const settleEdit = pending(writes.editSelection);
  await pickByKeyboard(first, 'Potent Magic');
  const settleRemoval = pending(writes.removePromptPick);
  await pickByKeyboard(ninth, exploitEmpty);
  view.show(
    buildPoolPicksSheet({
      levels: 5,
      picks: [acid],
      lastOperationId: operationOf(writes.removePromptPick),
    }),
  );
  act(() => document.body.focus());
  await settleRemoval();
  expect(select(first)).toBeDisabled();
  expect(select(fifth)).toHaveFocus();
  await settleEdit();
});

test('with the real select, when a dropped removal ends under maintenance that began during its save, focus goes to the feature', async () => {
  selects.isReal = true;
  restoreLayout = installRadixLayout();
  const acid = { id: 'acid-1', option: 'acid', classLevel: 1 };
  const view = renderPicks(
    exploiter(5, [acid, { id: 'slide-9', option: 'slide', classLevel: 9 }]),
  );
  const settle = pending(writes.removePromptPick);
  await pickByKeyboard(ninth, exploitEmpty);
  maintenance.mockReturnValue({
    kind: 'maintenance',
    readOnly: true,
    message: 'The sheet is read-only while the catalog is migrated.',
  });
  view.show(
    buildPoolPicksSheet({
      levels: 5,
      picks: [acid],
      lastOperationId: operationOf(writes.removePromptPick),
    }),
  );
  act(() => document.body.focus());
  await settle();
  for (const each of screen.getAllByRole('combobox')) {
    expect(each).toBeDisabled();
  }
  expect(
    screen.getByRole('group', { name: 'Exploiter Exploit' }),
  ).toHaveFocus();
});

/** The Exploit with an open prompt of its list at `classLevel` as well. */
function withOpenPromptAt(sheet: CharacterSheetSnapshot, classLevel: number) {
  return {
    ...sheet,
    catalogEntries: sheet.catalogEntries.map((entry) =>
      entry._id === 'exploit' && entry.detail.kind === 'classFeature'
        ? ({
            ...entry,
            detail: {
              ...entry.detail,
              picksByLevel: [
                ...(entry.detail.picksByLevel ?? []),
                {
                  kind: 'open',
                  classLevel,
                  list: 'Arcanist Exploit',
                  count: 1,
                },
              ],
            },
          } as CatalogEntry)
        : entry,
    ),
  };
}

test('an option another pick of the list holds through an open prompt is disabled with the level it was picked at', () => {
  renderPicks(
    withOpenPromptAt(
      exploiter(5, [{ id: 'acid-3', option: 'acid', classLevel: 3 }]),
      3,
    ),
  );
  for (const name of [first, fifth]) {
    expect(option(select(name), 'Acid Jet · picked at level 3')).toBeDisabled();
    expect(option(select(name), 'Potent Magic')).toBeEnabled();
  }
  // The open prompt's level is no pool level: it has no select here.
  expect(screen.getAllByRole('combobox')).toEqual([
    select(first),
    select(fifth),
  ]);
});

test("the texts read Class when the sheet holds no definition of the feature's class", () => {
  const sheet = classless([{ id: 'acid-1', option: 'acid', classLevel: 1 }]);
  renderPicks({
    ...sheet,
    catalogEntries: sheet.catalogEntries.filter(({ _id }) => _id !== 'wizard'),
  });
  const atFirst = select('Arcanist Exploit at Class level 1');
  expect(atFirst).toHaveAccessibleDescription('Class level 1 not reached');
  expect(screen.getByText('Next at Class level 1')).toBeVisible();
});

test('on a removal-only select, choosing its own entry again sends no write, and the empty option sends the removal', () => {
  renderPicks(
    exploiter(5, [
      { id: 'acid-1', option: 'acid', classLevel: 1 },
      { id: 'slide-9', option: 'slide', classLevel: 9 },
    ]),
  );
  const atNinth = select(ninth);
  choose(atNinth, 'Dimensional Slide');
  expect(writes.selectEntry).not.toHaveBeenCalled();
  expect(writes.editSelection).not.toHaveBeenCalled();
  expect(writes.removePromptPick).not.toHaveBeenCalled();
  expect(screen.queryByText('Saving…')).toBeNull();
  choose(atNinth, exploitEmpty);
  expect(writes.removePromptPick).toHaveBeenCalledWith({
    ...operation,
    entryId: 'slide-9',
  });
  expect(writes.selectEntry).not.toHaveBeenCalled();
  expect(writes.editSelection).not.toHaveBeenCalled();
});

test("a removal refused because the pick's prompt is gone shows the typed message whole", async () => {
  writes.removePromptPick.mockRejectedValue(
    new ConvexError(promptPickRemovalRefusal('listGone')),
  );
  renderPicks(exploiter(5, [{ id: 'acid-1', option: 'acid', classLevel: 1 }]));
  await act(async () => {
    choose(select(first), exploitEmpty);
    await Promise.resolve();
  });
  expect(screen.getByRole('alert')).toHaveTextContent(
    "Arcanist Exploit at Wizard level 1 wasn't saved: Its source no longer defines this pick's prompt; use Discard on the pick's own row. Try again.",
  );
  expect(select(first)).toHaveValue('acid');
});

test('a pick refused for a level its source does not define shows the typed message whole', async () => {
  writes.selectEntry.mockRejectedValue(
    new ConvexError(promptPickRefusal('undefinedLevel')),
  );
  renderPicks(exploiter(5));
  await act(async () => {
    choose(select(fifth), 'Potent Magic');
    await Promise.resolve();
  });
  expect(screen.getByRole('alert')).toHaveTextContent(
    "Arcanist Exploit at Wizard level 5 wasn't saved: Choose a prompt level its source defines. Try again.",
  );
  expect(select(fifth)).toHaveValue('none');
});

/** A campaign copy of an option, which the campaign prefers. */
function preferredCopy(
  optionId: string,
  name: string,
  description: string,
): CatalogEntry {
  const original = buildPoolPicksSheet({ levels: 1 }).catalogEntries.find(
    ({ _id }) => _id === optionId,
  );
  return {
    ...original,
    _id: `${optionId}-copy`,
    name,
    description,
    scope: 'campaign',
    campaignPreference: true,
    copiedFrom: optionId,
    characterId,
  } as unknown as CatalogEntry;
}

test("the campaign's preferred copy stands in for a member in the options offered, while a saved pick shows its own entry", () => {
  const slideCopyDescription = 'A house teleport.';
  const slideCopy = preferredCopy(
    'slide',
    'Dimensional Slide (house)',
    slideCopyDescription,
  );
  renderPicks(
    exploiter(5, [{ id: 'slide-1', option: 'slide', classLevel: 1 }]),
    [
      slideCopy,
      preferredCopy('potent', 'Potent Magic (house)', 'House-hardened spells.'),
    ],
  );
  const atFirst = select(first);
  expect(atFirst).toHaveValue('slide');
  expect(option(atFirst, 'Dimensional Slide')).toBeEnabled();
  expect(screen.getByText('A short teleport.')).toBeVisible();
  // The copy's own description, so the case fails if the copy ever reads
  // the same as the saved entry.
  expect(screen.queryByText(slideCopyDescription)).toBeNull();
  const atFifth = select(fifth);
  expect(
    option(atFifth, 'Dimensional Slide (house) · picked at level 1'),
  ).toBeDisabled();
  choose(atFifth, 'Potent Magic (house)');
  expect(writes.selectEntry).toHaveBeenCalledWith({
    ...operation,
    catalogEntryId: 'potent-copy',
    selectionSource: exploitSource(5),
  });
});

test('a failure that may have been applied says so beside the select', async () => {
  writes.selectEntry.mockRejectedValue(new Error('Connection lost'));
  renderPicks(exploiter(5));
  await act(async () => {
    choose(select(fifth), 'Potent Magic');
    await Promise.resolve();
  });
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Arcanist Exploit at Wizard level 5 may not have been saved. Check it before trying again.',
  );
});

test("another player's removal and replacement of a stored pick each show the update under the feature whose pick it was", () => {
  const second = {
    id: 'slide-second',
    option: 'slide',
    classLevel: 1,
    grantKey: secondExploitGrantKey,
  };
  const sheet = (picks: FixturePick[], lastOperationId: string) =>
    buildPoolPicksSheet({
      levels: 5,
      lastOperationId,
      catalog: secondExploiter.catalog,
      extraEntries: secondExploiter.entries,
      picks,
    });
  const acid = { id: 'acid-1', option: 'acid', classLevel: 1 };
  const view = renderPicks(sheet([acid, second], 'seed'));
  const exploit = () =>
    screen.getByRole('region', { name: 'Exploiter Exploit' });
  const secondRegion = () =>
    screen.getByRole('region', { name: 'Second Exploit' });
  const notice = 'Updated by another player.';

  view.show(sheet([second], 'remote-removal'));
  expect(within(exploit()).getByText(notice)).toBeVisible();
  expect(within(secondRegion()).queryByText(notice)).toBeNull();
  fireEvent.click(
    within(exploit()).getByRole('button', {
      name: 'Dismiss Exploiter Exploit update',
    }),
  );

  view.show(sheet([{ ...second, option: 'potent' }], 'remote-replacement'));
  expect(within(secondRegion()).getByText(notice)).toBeVisible();
  expect(within(exploit()).queryByText(notice)).toBeNull();
});

// Versatile Performance, as fixture data until its slice lands: nine
// Perform skills at Bard levels 2 and 6.
const performances = [
  'Act',
  'Comedy',
  'Dance',
  'Keyboard',
  'Oratory',
  'Percussion',
  'Sing',
  'String',
  'Wind',
];
const versatileGrantKey = {
  source: 'class/bard',
  classLevel: 2,
  entry: 'feature/versatile-performance',
};
function bard(levels: number): CharacterSheetSnapshot {
  const seed = buildSheet({});
  const definition = (fields: Record<string, unknown>) =>
    ({
      modifiers: [],
      _creationTime: 3,
      scope: 'character',
      characterId,
      ...fields,
    }) as unknown as CatalogEntry;
  const members = performances.map((name) => ({
    catalogEntryId: `perform-${name.toLowerCase()}`,
    ruleIdentity: `option/perform-${name.toLowerCase()}`,
  }));
  const catalogEntries = [
    ...seed.catalogEntries.filter((entry) => entry.detail.kind === 'base'),
    definition({
      _id: 'bard',
      name: 'Bard',
      ruleIdentity: 'class/bard',
      detail: {
        kind: 'class',
        classKind: 'base',
        hitDie: 8,
        bab: 'threeQuarters',
        saves: { fort: 'poor', ref: 'good', will: 'good' },
        skillRanksPerLevel: 6,
        classSkills: [],
        featuresByLevel: [{ classLevel: 2, catalogEntryId: 'versatile' }],
        picksByLevel: [],
      },
    }),
    definition({
      _id: 'versatile',
      name: 'Versatile Performance',
      ruleIdentity: 'feature/versatile-performance',
      detail: {
        kind: 'classFeature',
        picksByLevel: [2, 6].map((classLevel) => ({
          kind: 'pool',
          classLevel,
          list: 'Versatile Performance',
          count: 1,
          members,
        })),
      },
    }),
    ...performances.map((name) =>
      definition({
        _id: `perform-${name.toLowerCase()}`,
        name: `Perform (${name.toLowerCase()})`,
        description: `Perform (${name.toLowerCase()}) stands in for two skills.`,
        ruleIdentity: `option/perform-${name.toLowerCase()}`,
        detail: { kind: 'classFeature' },
      }),
    ),
  ];
  const row = (fields: Record<string, unknown>) =>
    ({ _creationTime: 4, characterId, active: true, ...fields }) as Entry;
  const entries: Entry[] = [
    ...seed.entries.filter((entry) => entry.kind === 'base'),
    ...Array.from({ length: levels }, (_, index) =>
      row({
        _id: `bard-${index + 1}`,
        kind: 'classLevel',
        state: {
          kind: 'classLevel',
          classEntryId: 'bard',
          position: index + 1,
          hpGained: 6,
        },
      }),
    ),
  ];
  const calculated = calculateFixtureSheetProjections({
    characterKind: 'pc',
    entries,
    catalogEntries,
  });
  return {
    ...seed,
    entries,
    catalogEntries,
    calculated: calculated.current,
    permanentCalculated: calculated.permanent,
  };
}

test('a Bard 2 picks one of nine performances for Versatile Performance', () => {
  renderPicks(bard(2));
  const performance = select('Versatile Performance at Bard level 2');
  const empty = 'Choose a versatile performance';
  expect(performance).toHaveClass('ring-sky-400/80');
  expect(choicesOf(performance, empty)).toHaveLength(9);
  expect(option(performance, empty)).toBeInTheDocument();
  expect(screen.getByText('Next at Bard level 6')).toBeVisible();
  choose(performance, 'Perform (sing)');
  expect(writes.selectEntry).toHaveBeenCalledWith({
    ...operation,
    catalogEntryId: 'perform-sing',
    selectionSource: {
      kind: 'prompt',
      source: { kind: 'grant', grantKey: versatileGrantKey },
      list: 'Versatile Performance',
      classLevel: 2,
    },
  });
});
