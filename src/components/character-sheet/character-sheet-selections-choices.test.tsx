import type { Id } from '@convex/_generated/dataModel';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { FunctionReference } from 'convex/server';
import { Component, type ReactNode } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import type { MigrationMaintenance } from '../use-initial-migration-maintenance';
import {
  answerCatalogChoices,
  catalogChoicesServer,
  resetCatalogChoicesServer,
} from './catalog-choices-test-fixture';
import { characterSheetNames } from './character-sheet-api-test-fixture';
import { CharacterSheetBlocks } from './character-sheet-blocks-test-fixture';
import { buildCharacterSheetSelectionsView } from './character-sheet-selections-view-model';
import {
  buildSheet,
  characterId,
  emptyOwnerCandidates,
} from './character-sheet-test-fixture';
import { retiredChoiceReason } from './retired-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';

// The feat and trait pickers load their own kind's catalog choices when
// opened (kind-choices-feats, PRD #251;
// docs/catalog-kind-pickers-ui-contract.md): the loading line, another
// release's answer, the failure with Try again, the empty line, maintenance,
// saving, a staged card the list holds back or drops, the same cards as the
// sheet's catalog list gave, and where focus goes. `catalogChoicesServer`
// plays the server and the client (`useFakeConvex`).

let snapshot: CharacterSheetSnapshot | null | undefined;
const maintenance = vi.fn<() => MigrationMaintenance>();
vi.mock('../use-initial-migration-maintenance', () => ({
  useInitialMigrationMaintenance: () => maintenance(),
}));
const nameOf = characterSheetNames();
vi.mock('convex/react', async () => ({
  // `useReleaseChoices`: a sheet that carries its whole list asks for no part.
  useQueries: () => ({}),
  useQuery: (query: FunctionReference<'query'>) => {
    const name = nameOf(query);
    return name === 'read' ? snapshot : name === 'companions' ? [] : undefined;
  },
  usePaginatedQuery: () => emptyOwnerCandidates(),
  useMutation: () => () => new Promise(() => undefined),
  useConvex: (await import('./catalog-choices-test-fixture')).useFakeConvex,
}));
vi.mock(
  '../ui/select',
  () => import('../weekly-draft-workspace/native-select-test-double'),
);

beforeEach(() => {
  resetCatalogChoicesServer();
  maintenance.mockReturnValue({ kind: 'ready', readOnly: false, message: '' });
});

type Definition = CharacterSheetSnapshot['catalogEntries'][number];
const sheet = buildSheet({
  levels: [{ id: 'level-1', hp: 10, classId: 'fighter' }],
  hasClasses: true,
});
const definition = (
  id: string,
  name: string,
  extra: Partial<Omit<Definition, 'detail'>> & { detail?: object } = {},
): Definition =>
  ({
    ...sheet.baseScoresEntry,
    _id: id as Id<'catalogEntry'>,
    name,
    ruleIdentity: `pf1-content/${id}`,
    scope: 'global',
    characterId: undefined,
    modifiers: [],
    detail: { kind: 'feat', featTypes: ['General'], repeatable: 'no' },
    ...extra,
  }) as Definition;
const trait = { kind: 'trait', traitType: 'combat' };
const dodge = definition('dodge', 'Dodge');
const toughness = definition('toughness', 'Toughness');
const alertness = definition('alertness', 'Alertness');
const reactionary = definition('reactionary', 'Reactionary', { detail: trait });
const anatomist = definition('anatomist', 'Anatomist', { detail: trait });

const releaseNumber = 3;
function sheetWith(extra: Partial<CharacterSheetSnapshot> = {}) {
  return {
    ...sheet,
    catalogView: { releaseNumber, heldDefinitionIds: [] },
    ...extra,
  } as CharacterSheetSnapshot;
}
const scope = { organizationId: 'org', characterId };
const featArgs = { ...scope, kind: 'feat' };
const traitArgs = { ...scope, kind: 'trait' };
/** The server's answer for `args`, or its refusal. */
function answer(
  args: object,
  definitions: Definition[] | Error,
  { release = releaseNumber, held = [] as string[] } = {},
) {
  answerCatalogChoices(
    'byKind',
    args,
    definitions instanceof Error
      ? definitions
      : { releaseNumber: release, definitions, heldDefinitionIds: held },
  );
}

class RouteErrorPage extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p>The route’s error page</p>
    ) : (
      this.props.children
    );
  }
}

type Blocks = Parameters<typeof CharacterSheetBlocks>[0]['blocks'];
function renderSelections(
  initial = sheetWith(),
  blocks: Blocks = ['selections'],
) {
  snapshot = initial;
  const page = () => (
    <RouteErrorPage>
      <CharacterSheetBlocks blocks={blocks} />
    </RouteErrorPage>
  );
  const view = render(page());
  return {
    rerender: (next = snapshot ?? initial) => {
      snapshot = next;
      view.rerender(page());
    },
  };
}
/** The sheet as a new Catalog Release selects it: the open list reloads. */
const nextRelease = () =>
  sheetWith({
    catalogView: {
      ...sheetWith().catalogView,
      releaseNumber: releaseNumber + 1,
    } as CharacterSheetSnapshot['catalogView'],
  });

const slot = (name: string) => within(screen.getByRole('group', { name }));
const picker = (name: RegExp) => within(screen.getByRole('group', { name }));
function openFeats() {
  fireEvent.click(
    slot('General feats').getByRole('button', { name: 'Add a feat' }),
  );
  return picker(/Choose a feat/);
}
function openTraits() {
  fireEvent.click(slot('Traits').getByRole('button', { name: 'Add a trait' }));
  return picker(/Choose a trait/);
}
/** The feat picker with Dodge staged and its Add button focused. */
function stageDodgeWithAddFocused() {
  const choose = openFeats();
  answer(featArgs, [dodge, toughness]);
  fireEvent.click(choose.getByRole('button', { name: 'Dodge' }));
  const add = choose.getByRole('button', { name: 'Add Dodge' });
  act(() => add.focus());
  expect(document.activeElement).toBe(add);
  return choose;
}
/** Each card's name, in order: the element that labels its button. */
const cardNames = (list: HTMLElement) =>
  within(list)
    .getAllByRole('button')
    .map(
      (card) =>
        document.getElementById(card.getAttribute('aria-labelledby') ?? '')
          ?.textContent,
    );

test('a feat picker shows Loading feats… until its list arrives, then the cards', () => {
  renderSelections();
  const choose = openFeats();
  expect(choose.getByText('Loading feats…')).toHaveAttribute('role', 'status');
  expect(choose.queryByRole('searchbox')).toBeNull();
  expect(choose.queryByRole('list', { name: 'Feats' })).toBeNull();
  expect(choose.queryByRole('button', { name: 'Dodge' })).toBeNull();
  answer(featArgs, [toughness, dodge]);
  expect(choose.queryByText('Loading feats…')).toBeNull();
  expect(choose.getByRole('searchbox', { name: 'Search feats' })).toBeVisible();
  expect(cardNames(choose.getByRole('list', { name: 'Feats' }))).toEqual([
    'Dodge',
    'Toughness',
  ]);
});

test('a trait picker shows Loading traits… until its list arrives, then the cards', () => {
  renderSelections();
  const choose = openTraits();
  expect(choose.getByText('Loading traits…')).toHaveAttribute('role', 'status');
  expect(choose.queryByRole('searchbox')).toBeNull();
  expect(choose.queryByRole('list', { name: 'Traits' })).toBeNull();
  expect(choose.queryByRole('button', { name: 'Reactionary' })).toBeNull();
  answer(traitArgs, [reactionary, anatomist]);
  expect(choose.queryByText('Loading traits…')).toBeNull();
  expect(
    choose.getByRole('searchbox', { name: 'Search traits' }),
  ).toBeVisible();
  expect(cardNames(choose.getByRole('list', { name: 'Traits' }))).toEqual([
    'Anatomist',
    'Reactionary',
  ]);
});

test.each(
  [
    {
      kind: 'feat',
      kinds: 'feats',
      open: () => openFeats(),
      args: featArgs,
      first: dodge,
    },
    {
      kind: 'trait',
      kinds: 'traits',
      open: () => openTraits(),
      args: traitArgs,
      first: anatomist,
    },
  ].map((picker) => [picker.kind, picker.kinds, picker] as const),
)(
  'a %s picker asks for %s only while it is open; closing it drops the question',
  (_, __, { open, args, first }) => {
    renderSelections();
    expect(catalogChoicesServer.asks).toEqual([]);
    const choose = open();
    expect(catalogChoicesServer.asks).toEqual([{ name: 'byKind', args }]);
    expect(catalogChoicesServer.subscribers.size).toBe(1);
    answer(args, [first]);
    fireEvent.click(choose.getByRole('button', { name: 'Close picker' }));
    expect(catalogChoicesServer.subscribers.size).toBe(0);
    expect(catalogChoicesServer.asks).toHaveLength(1);
  },
);

test('opening a trait picker after a feat picker shows Loading traits…, never the feats', () => {
  renderSelections();
  openFeats();
  answer(featArgs, [dodge, toughness]);
  const choose = openTraits();
  expect(screen.queryByRole('group', { name: /Choose a feat/ })).toBeNull();
  expect(choose.getByText('Loading traits…')).toHaveAttribute('role', 'status');
  expect(screen.queryByRole('button', { name: 'Dodge' })).toBeNull();
  expect(catalogChoicesServer.asks.at(-1)).toEqual({
    name: 'byKind',
    args: traitArgs,
  });
  expect(catalogChoicesServer.subscribers.size).toBe(1);
});

test('a feat picker drops a list from another release and keeps Loading feats…', () => {
  renderSelections();
  const choose = openFeats();
  answer(featArgs, [dodge], { release: releaseNumber - 1 });
  expect(choose.getByText('Loading feats…')).toHaveAttribute('role', 'status');
  expect(choose.queryByRole('button', { name: 'Dodge' })).toBeNull();
});

test('a trait picker drops a list from another release and keeps Loading traits…', () => {
  renderSelections();
  const choose = openTraits();
  answer(traitArgs, [reactionary], { release: releaseNumber + 1 });
  expect(choose.getByText('Loading traits…')).toHaveAttribute('role', 'status');
  expect(choose.queryByRole('button', { name: 'Reactionary' })).toBeNull();
});

test('a failed feat list reads "Feats could not be loaded." and Try again asks again', () => {
  renderSelections();
  const choose = openFeats();
  answer(featArgs, new Error('Too many feats'));
  const alert = choose.getByRole('alert');
  expect(alert).toHaveTextContent('Feats could not be loaded.');
  expect(alert).not.toHaveTextContent('Too many feats');
  const retry = within(alert).getByRole('button', { name: 'Try again' });
  expect(retry).toHaveClass('min-h-11');
  fireEvent.click(retry);
  expect(catalogChoicesServer.asks).toEqual([
    { name: 'byKind', args: featArgs },
    { name: 'byKind', args: featArgs },
  ]);
  expect(choose.getByText('Loading feats…')).toHaveAttribute('role', 'status');
  answer(featArgs, [dodge]);
  expect(choose.getByRole('button', { name: 'Dodge' })).toBeVisible();
});

test('a failed trait list reads "Traits could not be loaded." and Try again asks again', () => {
  renderSelections();
  const choose = openTraits();
  answer(traitArgs, new Error('Too many traits'));
  const alert = choose.getByRole('alert');
  expect(alert).toHaveTextContent('Traits could not be loaded.');
  expect(alert).not.toHaveTextContent('Too many traits');
  fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
  expect(catalogChoicesServer.asks).toEqual([
    { name: 'byKind', args: traitArgs },
    { name: 'byKind', args: traitArgs },
  ]);
  expect(choose.getByText('Loading traits…')).toHaveAttribute('role', 'status');
  answer(traitArgs, [reactionary]);
  expect(choose.getByRole('button', { name: 'Reactionary' })).toBeVisible();
});

test('a failed feat list leaves the rest of the sheet in place', () => {
  renderSelections(sheetWith(), ['selections', 'adjustments']);
  openFeats();
  answer(featArgs, new Error('Too many feats'));
  expect(screen.queryByText('The route’s error page')).toBeNull();
  expect(screen.getByRole('region', { name: 'Feats & traits' })).toBeVisible();
  // A neighbouring block's control still works.
  const adjustments = within(
    screen.getByRole('region', { name: 'Personal adjustments' }),
  );
  fireEvent.click(
    adjustments.getByRole('button', { name: 'Add personal adjustment' }),
  );
  expect(adjustments.getByRole('textbox', { name: 'Name' })).toBeVisible();
  const choose = openTraits();
  expect(choose.getByText('Loading traits…')).toHaveAttribute('role', 'status');
});

test('a feat picker with no feats on offer reads No feats available', () => {
  renderSelections();
  const choose = openFeats();
  answer(featArgs, []);
  expect(choose.getByText('No feats available')).toBeVisible();
  expect(choose.queryByRole('searchbox')).toBeNull();
});

test('a trait picker with no traits on offer reads No traits available', () => {
  renderSelections();
  const choose = openTraits();
  answer(traitArgs, []);
  expect(choose.getByText('No traits available')).toBeVisible();
  expect(choose.queryByRole('searchbox')).toBeNull();
});

/** Each picker's rows, its kind first for the title. */
function eachPicker<Picker extends { kind: string }>(pickers: Picker[]) {
  return pickers.map((picker) => [picker.kind, picker] as const);
}
const message = 'Editing is paused for maintenance.';
const featPicker = {
  kind: 'feat',
  open: () => openFeats(),
  args: featArgs,
  first: dodge,
  second: toughness,
  searchLabel: 'Search feats',
  search: 'tough',
};
const traitPicker = {
  kind: 'trait',
  open: () => openTraits(),
  args: traitArgs,
  first: reactionary,
  second: anatomist,
  searchLabel: 'Search traits',
  search: 'anat',
};
test.each(eachPicker([featPicker, traitPicker]))(
  'under maintenance the %s picker lists and disables choosing, described by the reason',
  (_, { open, args, first, second, searchLabel, search }) => {
    const { rerender } = renderSelections();
    const choose = open();
    answer(args, [first, second]);
    fireEvent.click(choose.getByRole('button', { name: first.name }));
    maintenance.mockReturnValue({
      kind: 'maintenance',
      readOnly: true,
      message,
    });
    rerender();
    const add = choose.getByRole('button', { name: `Add ${first.name}` });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription(message);
    const other = choose.getByRole('button', { name: second.name });
    fireEvent.click(other, { detail: 0 });
    expect(other).toHaveAttribute('aria-pressed', 'false');
    fireEvent.change(choose.getByRole('searchbox', { name: searchLabel }), {
      target: { value: search },
    });
    expect(choose.getByRole('button', { name: second.name })).toBeVisible();
    expect(choose.queryByRole('button', { name: first.name })).toBeNull();
  },
);

test.each(
  [featPicker, traitPicker].map(
    (picker) => [picker.kind, picker.kind, picker] as const,
  ),
)(
  'while a %s pick saves, no %s card can be staged and the button reads Saving…',
  async (_, __, { open, args, first, second }) => {
    renderSelections();
    const choose = open();
    answer(args, [first, second]);
    fireEvent.click(choose.getByRole('button', { name: first.name }));
    fireEvent.click(choose.getByRole('button', { name: `Add ${first.name}` }));
    await act(async () => undefined);
    const saving = choose.getByRole('button', { name: 'Saving…' });
    expect(saving).toBeDisabled();
    const other = choose.getByRole('button', { name: second.name });
    fireEvent.click(other, { detail: 0 });
    expect(other).toHaveAttribute('aria-pressed', 'false');
    expect(choose.getByRole('button', { name: first.name })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
);

test.each(
  eachPicker([
    { ...featPicker, loading: 'Loading feats…' },
    { ...traitPicker, loading: 'Loading traits…' },
  ]),
)(
  'a staged %s waits while its list loads: no card, no Add button and no gone notice',
  (_, { open, args, first, second, loading }) => {
    const { rerender } = renderSelections();
    const choose = open();
    answer(args, [first, second]);
    fireEvent.click(choose.getByRole('button', { name: first.name }));
    rerender(nextRelease());
    expect(choose.getByText(loading)).toHaveAttribute('role', 'status');
    const area = within(choose.getByRole('group', { name: /selection$/ }));
    expect(area.queryByText(first.name)).toBeNull();
    expect(
      choose.queryByRole('button', { name: `Add ${first.name}` }),
    ).toBeNull();
    expect(
      choose.queryByText('That card is no longer available. Nothing changed.'),
    ).toBeNull();
    // The new release's answer still offers the card: it is staged again.
    answer(args, [first, second], { release: releaseNumber + 1 });
    expect(area.getByText(first.name)).toBeVisible();
    expect(
      choose.getByRole('button', { name: `Add ${first.name}` }),
    ).toBeVisible();
  },
);

test.each(eachPicker([featPicker, traitPicker]))(
  'a staged %s that the new list no longer offers reads That card is no longer available. Nothing changed.',
  (_, { open, args, first, second }) => {
    renderSelections();
    const choose = open();
    answer(args, [first, second]);
    fireEvent.click(choose.getByRole('button', { name: first.name }));
    expect(
      choose.getByRole('button', { name: `Add ${first.name}` }),
    ).toBeVisible();
    answer(args, [second]);
    expect(
      choose.getByText('That card is no longer available. Nothing changed.'),
    ).toHaveAttribute('role', 'status');
    expect(
      choose.queryByRole('button', { name: `Add ${first.name}` }),
    ).toBeNull();
  },
);

test.each(
  [
    {
      kind: 'feat',
      open: () => openFeats(),
      args: featArgs,
      listLabel: 'Feats',
      detail: undefined,
      plain: [toughness, dodge, alertness],
      names: [
        'Alertness',
        'Cleave',
        'Dodge',
        'Lunge (Ironfang drill)',
        'Toughness',
      ],
      sheetVersion: dodge,
    },
    {
      kind: 'trait',
      open: () => openTraits(),
      args: traitArgs,
      listLabel: 'Traits',
      detail: trait,
      plain: [reactionary, anatomist],
      names: ['Anatomist', 'Cleave', 'Lunge (Ironfang drill)', 'Reactionary'],
      sheetVersion: reactionary,
    },
  ].map((picker) => [picker.kind, picker] as const),
)(
  "a %s picker's cards, their order and the retired mark are those the sheet's catalog list gave",
  (kind, { open, args, listLabel, detail, plain, names, sheetVersion }) => {
    const ofKind = detail ? { detail } : {};
    const retired = definition(`retired-${kind}`, 'Cleave', ofKind);
    const original = definition(`global-lunge-${kind}`, 'Lunge', ofKind);
    const copy = definition(
      `campaign-lunge-${kind}`,
      'Lunge (Ironfang drill)',
      {
        ...ofKind,
        scope: 'campaign',
        campaignId: 'campaign-1' as Definition['campaignId'],
        copiedFrom: original._id,
        campaignPreference: true,
      },
    );
    const list = [plain[0]!, retired, copy, ...plain.slice(1), original];
    const held = [retired._id];
    const initial = sheetWith({
      catalogEntries: [
        ...sheet.catalogEntries,
        { ...sheetVersion, description: 'The sheet’s version' },
      ],
      catalogView: {
        releaseNumber,
        heldDefinitionIds: held,
      } as CharacterSheetSnapshot['catalogView'],
    });
    // The cards the list-built picker showed: the read's list, its kind, by
    // name.
    const listed = buildCharacterSheetSelectionsView(initial, list)
      .candidates.filter((candidate) => candidate.kind === kind)
      .sort((left, right) => left.name.localeCompare(right.name));
    expect(listed.map((candidate) => candidate.name)).toEqual(names);
    renderSelections(initial);
    const choose = open();
    answer(args, list, { held });
    const cards = choose.getByRole('list', { name: listLabel });
    expect(cardNames(cards)).toEqual(listed.map((candidate) => candidate.name));
    const cleave = choose.getByRole('button', { name: 'Cleave' });
    expect(cleave).toBeDisabled();
    expect(cleave).toHaveAccessibleDescription(
      expect.stringContaining(retiredChoiceReason),
    );
    expect(
      choose.getByRole('button', { name: sheetVersion.name }),
    ).toHaveAccessibleDescription('The sheet’s version');
    expect(choose.queryByRole('button', { name: 'Lunge' })).toBeNull();
  },
);

test('opening a feat picker focuses Loading feats…, and the search field once the cards arrive', () => {
  renderSelections();
  const choose = openFeats();
  expect(document.activeElement).toBe(choose.getByText('Loading feats…'));
  expect(choose.getByText('Loading feats…')).toHaveAttribute('tabindex', '-1');
  answer(featArgs, [dodge]);
  expect(document.activeElement).toBe(
    choose.getByRole('searchbox', { name: 'Search feats' }),
  );
});

test('Try again moves focus to Loading feats…, and the search field takes it when the cards arrive', () => {
  renderSelections();
  const choose = openFeats();
  answer(featArgs, new Error('Too many feats'));
  fireEvent.click(choose.getByRole('button', { name: 'Try again' }));
  expect(document.activeElement).toBe(choose.getByText('Loading feats…'));
  answer(featArgs, [dodge]);
  expect(document.activeElement).toBe(
    choose.getByRole('searchbox', { name: 'Search feats' }),
  );
});

test('a failure after Try again moves focus from Loading feats… to the new Try again', () => {
  renderSelections();
  const choose = openFeats();
  answer(featArgs, new Error('Too many feats'));
  fireEvent.click(choose.getByRole('button', { name: 'Try again' }));
  expect(document.activeElement).toBe(choose.getByText('Loading feats…'));
  answer(featArgs, new Error('Too many feats'));
  expect(document.activeElement).toBe(
    choose.getByRole('button', { name: 'Try again' }),
  );
});

test('cards that arrive after focus has left Loading feats… leave focus where it is', () => {
  renderSelections();
  const choose = openFeats();
  const elsewhere = slot('Traits').getByRole('button', { name: 'Add a trait' });
  act(() => elsewhere.focus());
  answer(featArgs, [dodge]);
  expect(choose.getByRole('button', { name: 'Dodge' })).toBeVisible();
  expect(document.activeElement).toBe(elsewhere);
});

test('a list that goes back to loading moves focus from the search field to Loading feats…', () => {
  const { rerender } = renderSelections();
  const choose = openFeats();
  answer(featArgs, [dodge]);
  expect(document.activeElement).toBe(
    choose.getByRole('searchbox', { name: 'Search feats' }),
  );
  rerender(nextRelease());
  expect(document.activeElement).toBe(choose.getByText('Loading feats…'));
});

test('opening a drawback picker while the trait list has failed focuses Try again', () => {
  renderSelections();
  openTraits();
  answer(traitArgs, new Error('Too many traits'));
  fireEvent.click(
    slot('Drawback').getByRole('button', { name: 'Add a drawback' }),
  );
  const choose = picker(/Choose a drawback/);
  expect(choose.getByRole('alert')).toHaveTextContent(
    'Traits could not be loaded.',
  );
  expect(document.activeElement).toBe(
    choose.getByRole('button', { name: 'Try again' }),
  );
});

test('a list that goes back to loading while Add has focus moves focus to Loading feats…', () => {
  const { rerender } = renderSelections();
  const choose = stageDodgeWithAddFocused();
  rerender(nextRelease());
  expect(document.activeElement).toBe(choose.getByText('Loading feats…'));
});

test('a staged feat the new list no longer offers, with other feats left, moves focus from Add to the search field', () => {
  renderSelections();
  const choose = stageDodgeWithAddFocused();
  answer(featArgs, [toughness]);
  expect(choose.queryByRole('button', { name: 'Add Dodge' })).toBeNull();
  expect(document.activeElement).toBe(
    choose.getByRole('searchbox', { name: 'Search feats' }),
  );
});

test('a new list that still offers the staged feat leaves focus on Add', () => {
  renderSelections();
  const choose = stageDodgeWithAddFocused();
  answer(featArgs, [dodge, toughness, alertness]);
  expect(choose.getByRole('button', { name: 'Alertness' })).toBeVisible();
  expect(document.activeElement).toBe(
    choose.getByRole('button', { name: 'Add Dodge' }),
  );
});

test('a staged feat dropped by a list with no feats moves focus from Add to No feats available', () => {
  renderSelections();
  const choose = stageDodgeWithAddFocused();
  answer(featArgs, []);
  expect(document.activeElement).toBe(choose.getByText('No feats available'));
});

/** Escape, pressed where focus is, closes the feat picker. */
function expectEscapeClosesFeats() {
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: 'Escape',
  });
  expect(screen.queryByRole('group', { name: /Choose a feat/ })).toBeNull();
}

test('Enter on Add while its save is pending moves focus to the search field, and Escape closes the picker', async () => {
  renderSelections();
  const choose = stageDodgeWithAddFocused();
  const add = choose.getByRole('button', { name: 'Add Dodge' });
  // Nothing cancels Enter on the focused Add.
  expect(fireEvent.keyDown(add, { key: 'Enter' })).toBe(true);
  // A browser clicks a button on an uncancelled Enter; jsdom does not.
  fireEvent.click(add);
  await act(async () => undefined);
  expect(choose.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  expect(document.activeElement).toBe(
    choose.getByRole('searchbox', { name: 'Search feats' }),
  );
  expectEscapeClosesFeats();
});

test('maintenance beginning while Add has focus moves focus to the search field, and Escape closes the picker', () => {
  const { rerender } = renderSelections();
  const choose = stageDodgeWithAddFocused();
  maintenance.mockReturnValue({ kind: 'maintenance', readOnly: true, message });
  rerender();
  expect(choose.getByRole('button', { name: 'Add Dodge' })).toBeDisabled();
  expect(document.activeElement).toBe(
    choose.getByRole('searchbox', { name: 'Search feats' }),
  );
  expectEscapeClosesFeats();
});

test('a new answer that marks the focused card retired moves focus to the search field, and Escape closes the picker', () => {
  renderSelections();
  const choose = openFeats();
  answer(featArgs, [dodge, toughness]);
  const card = choose.getByRole('button', { name: 'Dodge' });
  act(() => card.focus());
  expect(document.activeElement).toBe(card);
  answer(featArgs, [dodge, toughness], { held: [dodge._id] });
  expect(choose.getByRole('button', { name: 'Dodge' })).toBeDisabled();
  expect(document.activeElement).toBe(
    choose.getByRole('searchbox', { name: 'Search feats' }),
  );
  expectEscapeClosesFeats();
});
