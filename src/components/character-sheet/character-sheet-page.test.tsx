import {
  PendingEdits,
  type PendingEdit,
} from '../campaign-shell/pending-edits';
import {
  buildSheet,
  withClasses,
  calculateFixtureSheet as calculateCharacterSheet,
} from './character-sheet-test-fixture';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ConvexError } from 'convex/values';
import type { ComponentProps } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Id } from '@convex/_generated/dataModel';
import { representativeClassCatalog } from '../../../tests/fixtures/catalog/representative-class-progressions';
import IndependentCharacterSheetRoute from '~/app/characters/[characterId]/page';
import type { MigrationMaintenance } from '~/components/use-initial-migration-maintenance';
import {
  abilityKeys,
  abilityTargets,
  defaultAbilityScores,
  type AbilityScores,
  type DailyMaximum,
} from '~/lib/character-sheet';
import { resolveDailyMaxima } from '../../lib/character-sheet-feature-numbers';
import type { PlayState } from '../../lib/sheet-play';
import { playResources, playForm, saveValues } from './play-resources';
import { tracking } from './daily-tracking';
import { TrackingEditor } from './tracking-editor';
import { SkillRankCell } from './skill-rank-cell';
import { CharacterSheetPage } from './character-sheet-page';
import { CharacterSheetBlocks } from './character-sheet-blocks-test-fixture';
import { buildPoolPicksSheet } from './pool-picks-test-fixture';
import type { CharacterSheetSnapshot } from './use-character-sheet';
import { characterSheetNames } from './character-sheet-api-test-fixture';
import type { FunctionReference } from 'convex/server';

// The living sheet (#256): one Character's summary, Class Levels and base
// scores, edited by several players at once.

type Call = {
  name: string;
  args: Record<string, unknown>;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
};
let calls: Call[] = [];
let snapshot: CharacterSheetSnapshot | null | undefined;
let readScope: Record<string, unknown> | 'skip';
let readError: Error | null = null;
type Member = { userId: Id<'user'>; name: string; isMine: boolean };
let owner: Member | null | undefined;
let members: Member[];
const unexpectedQuery = vi.fn();
let candidatesScope: Record<string, unknown> | 'skip' | undefined;
let scrollIntoView = vi.fn();
const navigate = vi.fn();
const maintenance = vi.fn<() => MigrationMaintenance>();

vi.mock('~/components/use-initial-migration-maintenance', () => ({
  useInitialMigrationMaintenance: () => maintenance(),
}));

const nameOf = characterSheetNames();
vi.mock('convex/react', async () => ({
  useQueries: ({ sheet }: { sheet?: { args: Record<string, unknown> } }) => {
    if (!sheet) return {};
    readScope = sheet.args;
    return { sheet: readError ?? snapshot };
  },
  useQuery: (
    query: FunctionReference<'query'>,
    scope: Record<string, unknown> | 'skip',
  ) => {
    const name = nameOf(query);
    if (scope === 'skip') return undefined;
    // Not a Synthesist: no Combined Form (#421).
    if (name === 'combinedForm') return null;
    if (name === 'companions') return [];
    if (name === 'catalogList' || name === 'catalogAdvisories') return [];
    // The viewer's own account, read while nobody owns the Character (#708).
    if (name === 'me') return { _id: 'viewer' };
    if (name !== 'read') {
      unexpectedQuery(name, scope);
      throw new Error(
        'Unexpected subscription outside the sheet and relationship reads.',
      );
    }
    readScope = scope;
    if (readError) throw readError;
    return snapshot;
  },
  usePaginatedQuery: (
    _name: string,
    scope: Record<string, unknown> | 'skip',
  ) => {
    candidatesScope = scope;
    return {
      results: scope === 'skip' ? [] : members,
      status: 'Exhausted',
      loadMore: () => undefined,
    };
  },
  useMutation: (mutation: FunctionReference<'mutation'>) => {
    const name = nameOf(mutation);
    return (args: Record<string, unknown>) =>
      new Promise((resolve, reject) => {
        calls.push({ name, args, resolve, reject });
      });
  },
  // The Feats & traits pickers' catalog choices (kind-choices-feats).
  useConvex: (await import('./catalog-choices-test-fixture')).useFakeConvex,
}));
vi.mock('./use-character-sheet-navigation', () => ({
  useCharacterSheetNavigation: () => ({
    back: { href: '/characters', label: 'Characters' },
    campaign: null,
    organizationSwitch: { kind: 'idle', retry: vi.fn() },
  }),
}));
vi.mock(
  './use-character-move',
  () => import('./use-character-move-test-double'),
);
vi.mock('next/navigation', () => ({
  useParams: () => ({ characterId: 'character%2D1' }),
}));
vi.mock('~/components/campaign-shell/navigation-guard', () => ({
  GuardedLink: ({
    href,
    children,
    ...props
  }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useNavigationGuard: () => ({
    navigate,
    requestDeparture: vi.fn(),
    hasPendingWork: () => false,
  }),
}));

const characterId = 'character-1' as Id<'character'>;
type Level = { id: string; hp: number | null; className?: string };
type Entry = CharacterSheetSnapshot['entries'][number];
type CatalogEntry = CharacterSheetSnapshot['catalogEntries'][number];

function sheet({
  scores = defaultAbilityScores,
  levels = [{ id: 'level-1', hp: null }],
  lastOperationId = 'seed',
  name = 'Kesh',
  isActive = true,
  campaignId = 'campaign-1' as Id<'campaign'>,
  ownershipAvailable = true,
  sheetMode = 'full',
  kind = 'pc',
}: {
  scores?: AbilityScores;
  levels?: Level[];
  lastOperationId?: string;
  name?: string;
  isActive?: boolean;
  /** `null` for a private Character, which has none. */
  campaignId?: Id<'campaign'> | null;
  ownershipAvailable?: boolean;
  sheetMode?: 'militiaOnly' | 'full';
  kind?: 'pc' | 'npc';
} = {}): CharacterSheetSnapshot {
  const catalogEntry: CharacterSheetSnapshot['baseScoresEntry'] = {
    _id: 'base-catalogEntry' as Id<'catalogEntry'>,
    _creationTime: 1,
    scope: 'character',
    characterId,
    name: 'Base scores',
    ruleIdentity: 'base',
    stacksWithItself: false,
    detail: { kind: 'base' },
    sources: [],
    modifiers: abilityKeys.map((ability) => ({
      target: abilityTargets[ability],
      bonusType: 'base' as const,
      value: scores[ability],
    })),
  };
  const classEntries: CatalogEntry[] = levels.flatMap((level) => {
    if (!level.className) return [];
    const definition = representativeClassCatalog.find(
      (entry) => entry.name === level.className,
    );
    if (!definition) throw new Error(`No class fixture for ${level.className}`);
    return [
      {
        ...definition,
        _id: `class-${level.className}` as Id<'catalogEntry'>,
        _creationTime: 1,
        scope: 'character' as const,
        characterId,
        name: level.className,
        sources: [],
        stacksWithItself: false,
      },
    ];
  });
  const entries: Entry[] = [
    {
      _id: 'base-entry' as Id<'characterSheetEntry'>,
      _creationTime: 1,
      characterId,
      kind: 'base',
      active: true,
      catalogEntryId: catalogEntry._id,
      state: {
        kind: 'base',
      },
    } as Entry,
    ...levels.map(
      (level, index) =>
        ({
          _id: level.id as Id<'characterSheetEntry'>,
          _creationTime: 2 + index,
          characterId,
          kind: 'classLevel',
          active: true,
          state: {
            kind: 'classLevel',
            classEntryId: level.className ? `class-${level.className}` : null,
            position: index + 1,
            hpGained: level.hp,
          },
        }) as Entry,
    ),
  ];
  return {
    familiarRelationshipId: null,
    companionCalculationInputs: null,
    owner: owner ?? null,
    campaign: campaignId
      ? {
          campaignId,
          campaignName: 'Campaign',
          organizationId: 'org',
          ownershipAvailable,
        }
      : null,
    character: {
      _id: characterId,
      _creationTime: 1,
      ...(campaignId ? { campaignId } : {}),
      name,
      description: 'Rides with the militia.',
      ownerId: 'owner',
      kind,
      isActive,
      sheetMode,
      level: 1,
      ...defaultAbilityScores,
    },
    entries,
    catalogEntries: [catalogEntry, ...classEntries],
    baseScoresEntry: catalogEntry,
    calculated: calculateCharacterSheet({
      characterKind: kind,
      sheetMode,
      entries,
      catalogEntries: [catalogEntry, ...classEntries],
    }),
    permanentCalculated: calculateCharacterSheet(
      {
        characterKind: 'pc',
        entries,
        catalogEntries: [catalogEntry],
      },
      { permanentOnly: true },
    ),
    acceptedWarnings: [],
    revision: 1,
    lastOperationId,
    updatedBy: 'owner',
  };
}

// A fresh element each time: React skips re-rendering an identical one.
const page = () => (
  <CharacterSheetPage
    organizationId="org"
    characterId={characterId}
    back={{
      href: '/campaigns/campaign-1/characters',
      label: 'Characters & officers',
    }}
    campaignName="Ironfang"
  />
);
function renderSheet(initial: CharacterSheetSnapshot) {
  snapshot = initial;
  const view = render(page());
  return {
    ...view,
    show(next: CharacterSheetSnapshot) {
      snapshot = next;
      view.rerender(page());
    },
  };
}
function renderBlocks(initial: CharacterSheetSnapshot) {
  snapshot = initial;
  const blocks = () => (
    <CharacterSheetBlocks blocks={['scores', 'levels', 'summary']} />
  );
  const view = render(blocks());
  return {
    ...view,
    show(next: CharacterSheetSnapshot) {
      snapshot = next;
      view.rerender(blocks());
    },
  };
}

function row(name: string) {
  return screen.getByRole('listitem', { name });
}
function hpInput(name: string) {
  return within(row(name)).getByRole('textbox', { name: /^Hit points gained/ });
}
function scoresRegion() {
  return screen.getByRole('region', { name: 'Ability scores' });
}
function score(name: string) {
  return within(scoresRegion()).getByRole('textbox', { name });
}
function levelsRegion() {
  return screen.getByRole('region', { name: 'Class Levels' });
}
function fieldValue(label: string) {
  return screen.getByText(label, { selector: 'dt' }).nextElementSibling;
}
function deleteQuestion(level: number) {
  return within(row(`Level ${level}`)).getByRole('group', {
    name: `Delete Unspecified (level ${level})?`,
  });
}
const privateSheet = () => sheet({ name: 'Private hero', campaignId: null });
function area(name: string) {
  fireEvent.click(
    within(
      screen.getByRole('navigation', { name: 'Sheet sections' }),
    ).getByRole('button', { name }),
  );
}

async function menuItem(name: RegExp) {
  fireEvent.click(screen.getByRole('button', { name: 'Character menu' }));
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'Character menu' })).getByRole(
      'button',
      { name },
    ),
  );
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  await waitFor(() =>
    expect(
      screen.getByRole('region', { name: 'Character details' }),
    ).toBeVisible(),
  );
}

function campaignRow() {
  const row = document.querySelector<HTMLElement>('[data-sheet-campaign]');
  if (!row) throw new Error('Expected the campaign row');
  return within(row);
}
function deleteCharacterQuestion() {
  return within(screen.getByRole('group', { name: 'Delete Private hero?' }));
}
function askToDeleteCharacter() {
  fireEvent.click(screen.getByRole('button', { name: 'Delete character' }));
  return deleteCharacterQuestion();
}
function lastCall() {
  const call = calls.at(-1);
  if (!call) throw new Error('Expected a write');
  return call;
}
const operationOf = (call: Call) => String(call.args.operationId);

beforeEach(() => {
  calls = [];
  maintenance.mockReturnValue({ kind: 'ready', readOnly: false, message: '' });
  snapshot = undefined;
  readError = null;
  owner = { userId: 'ada' as Id<'user'>, name: 'Ada', isMine: false };
  members = [
    { userId: 'ada' as Id<'user'>, name: 'Ada', isMine: false },
    { userId: 'bryn' as Id<'user'>, name: 'Bryn', isMine: true },
  ];
  unexpectedQuery.mockClear();
  candidatesScope = undefined;
  scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
});

test('an independent private URL loads and edits the sheet without a campaign or organization', async () => {
  snapshot = privateSheet();
  render(<IndependentCharacterSheetRoute />);

  expect(screen.getByRole('heading', { name: 'Private hero' })).toBeVisible();
  await menuItem(/Campaign & ownership/);
  expect(screen.getByText('No campaign')).toBeVisible();
  area('Character');
  expect(screen.getByRole('link', { name: 'Characters' })).toHaveAttribute(
    'href',
    '/characters',
  );
  expect(readScope).toEqual({
    characterId,
    includeLegalInputs: false,
    separateChoices: true,
  });
  fireEvent.change(score('Strength'), { target: { value: '14' } });
  fireEvent.submit(screen.getByRole('form', { name: 'Ability scores' }));
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(lastCall().args).toMatchObject({
    characterId,
    scores: { strength: 14 },
  });
  expect(lastCall().args.organizationId).toBeUndefined();
  expect(lastCall().args.campaignId).toBeUndefined();
  await act(async () => lastCall().resolve(null));
  expect(screen.getByText('Scores saved.')).toBeVisible();
  fireEvent.change(score('Strength'), { target: { value: '18' } });
  expect(screen.queryByText('Scores saved.')).not.toBeInTheDocument();
  expect(screen.getByText('Unsaved scores')).toBeVisible();
});

test('maintenance keeps the sheet readable and navigation available while disabling every edit with a nearby reason', async () => {
  const message = 'Editing is paused for maintenance.';
  maintenance.mockReturnValue({ kind: 'maintenance', readOnly: true, message });
  renderSheet(
    sheet({
      levels: [
        { id: 'a', hp: 8 },
        { id: 'b', hp: 5 },
      ],
    }),
  );

  expect(screen.getByRole('heading', { name: 'Kesh' })).toBeVisible();
  for (const input of within(scoresRegion()).getAllByRole('textbox')) {
    expect(input).toBeDisabled();
    expect(input).toHaveValue('10');
  }
  expect(screen.getByRole('button', { name: 'Save scores' })).toBeDisabled();
  expect(within(scoresRegion()).getByText(message)).toBeVisible();
  for (const level of [1, 2]) {
    const levelRow = within(row(`Level ${level}`));
    expect(hpInput(`Level ${level}`)).toBeDisabled();
    for (const name of [
      'Save hit points',
      `Move level ${level} up`,
      `Move level ${level} down`,
      `Delete level ${level}`,
    ]) {
      expect(levelRow.getByRole('button', { name })).toBeDisabled();
    }
    expect(levelRow.queryByText(message)).not.toBeInTheDocument();
    expect(
      levelRow.getByRole('button', { name: 'Save hit points' }),
    ).toHaveAccessibleDescription(message);
  }
  expect(within(levelsRegion()).getAllByText(message)).toHaveLength(1);
  expect(hpInput('Level 1')).toHaveValue('8');
  expect(hpInput('Level 2')).toHaveValue('5');
  const levelUp = screen.getByRole('button', { name: 'Level up' });
  expect(levelUp).toBeDisabled();
  await menuItem(/Campaign & ownership/);
  const archive = campaignRow().getByRole('button', {
    name: 'Archive character',
  });
  expect(archive).toBeDisabled();
  expect(campaignRow().getByText(message)).toBeVisible();
  const back = screen.getByRole('link', { name: 'Characters & officers' });
  expect(back).toHaveAttribute('href', '/campaigns/campaign-1/characters');
  back.focus();
  expect(back).toHaveFocus();
  fireEvent.click(levelUp);
  fireEvent.click(archive);
  area('Character');
  await act(async () => {
    fireEvent.submit(screen.getByRole('form', { name: 'Ability scores' }));
    fireEvent.submit(screen.getByRole('form', { name: 'Level 1 hit points' }));
  });
  expect(calls).toEqual([]);
});

test('a fresh sheet shows the name once, one blank Unspecified level and six tens, with Back to the origin', () => {
  renderSheet(sheet());
  expect(screen.getByRole('heading', { level: 1, name: 'Kesh' })).toBeVisible();
  expect(screen.getAllByText('Kesh')).toHaveLength(1);
  expect(fieldValue('Kind')).toHaveTextContent('PC');
  expect(fieldValue('Notes')).toHaveTextContent('Rides with the militia.');
  expect(
    screen.getByRole('link', { name: 'Characters & officers' }),
  ).toHaveAttribute('href', '/campaigns/campaign-1/characters');
  expect(within(levelsRegion()).getAllByRole('listitem')).toHaveLength(1);
  expect(within(row('Level 1')).getByText('Unspecified')).toBeVisible();
  expect(hpInput('Level 1')).toHaveValue('');
  expect(hpInput('Level 1')).toHaveAttribute('inputmode', 'decimal');
  for (const name of [
    'Strength',
    'Dexterity',
    'Constitution',
    'Intelligence',
    'Wisdom',
    'Charisma',
  ]) {
    expect(score(name)).toHaveValue('10');
    expect(score(name)).toBeEnabled();
  }
  // The summary: level and Hit Dice count the levels; HP waits for a choice.
  expect(fieldValue('Max HP')).toHaveTextContent('not complete');
  expect(fieldValue('Level')).toHaveTextContent('1');
  expect(screen.getByText('Level 2 as')).toBeVisible();
  // The kind is a Character field, not part of the pinned summary.
  expect(screen.getByRole('button', { name: 'Character menu' })).toBeEnabled();
  expect(document.querySelector('[data-sheet-summary]')).not.toHaveTextContent(
    'PC',
  );
  expect(screen.getByDisplayValue('Rides with the militia.')).not.toBeVisible();
  expect(
    within(screen.getByRole('region', { name: 'Archetypes' })).getByText(
      'Add a class to choose an Archetype.',
    ),
  ).toBeVisible();
  // No roll, average or maximum HP helpers; no mode or storage copy.
  expect(
    screen.queryByRole('button', { name: /roll|average|max/i }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText(/Full|Militia-only|revision|\/characters\//),
  ).not.toBeInTheDocument();
  // The base-scores entry cannot be removed or disabled.
  expect(
    within(scoresRegion()).queryByRole('button', {
      name: /delete|remove|disable/i,
    }),
  ).not.toBeInTheDocument();
  expect(
    within(scoresRegion()).queryByRole('checkbox'),
  ).not.toBeInTheDocument();
});

test('loading keeps the frame and a legacy character without a sheet is not initialized', () => {
  snapshot = undefined;
  const view = render(page());
  expect(
    screen.getByRole('status', { name: 'Loading character sheet…' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'Characters & officers' }),
  ).toBeVisible();
  snapshot = null;
  view.rerender(page());
  expect(
    screen.getByText("This character's sheet is not available here yet."),
  ).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Characters & officers' }),
  ).toBeVisible();
  expect(calls).toEqual([]);
});

test('score fields tell an empty value from a malformed one, and unusual scores still save', async () => {
  renderBlocks(sheet());
  fireEvent.change(score('Strength'), { target: { value: '' } });
  fireEvent.change(score('Dexterity'), { target: { value: 'twelve' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save scores' }));
  expect(
    await within(scoresRegion()).findByText('Strength is required'),
  ).toHaveAttribute('role', 'alert');
  expect(
    within(scoresRegion()).getByText('Dexterity must be a number'),
  ).toBeVisible();
  expect(score('Strength')).toHaveAttribute('aria-invalid', 'true');
  expect(score('Strength')).toHaveAccessibleDescription(/Strength is required/);
  expect(score('Constitution')).not.toHaveAttribute('aria-invalid', 'true');
  expect(calls).toEqual([]);
  fireEvent.change(score('Strength'), { target: { value: '-2' } });
  fireEvent.change(score('Dexterity'), { target: { value: '99.5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save scores' }));
  expect(
    await within(scoresRegion()).findByText('Dexterity must be a whole number'),
  ).toBeVisible();
  expect(calls).toEqual([]);
  fireEvent.change(score('Dexterity'), { target: { value: '99' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save scores' }));
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(lastCall().name).toBe('scores');
  expect(lastCall().args.scores).toEqual({ strength: -2, dexterity: 99 });
  expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  await act(async () => {
    lastCall().resolve(null);
  });
  expect(await within(scoresRegion()).findByRole('status')).toHaveTextContent(
    'Scores saved.',
  );
  expect(within(scoresRegion()).queryByRole('alert')).not.toBeInTheDocument();
});

test('hit points accept blank, zero and fractions, and refuse text in place', async () => {
  renderBlocks(sheet({ levels: [{ id: 'a', hp: 8 }] }));
  const input = hpInput('Level 1');
  expect(input).toHaveValue('8');
  fireEvent.change(input, { target: { value: 'oops' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save hit points' }));
  expect(await within(row('Level 1')).findByRole('alert')).toHaveTextContent(
    'Hit points must be a number',
  );
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(calls).toEqual([]);
  for (const [typed, saved] of [
    ['0', 0],
    ['', null],
    ['4.5', 4.5],
  ] as const) {
    fireEvent.change(input, { target: { value: typed } });
    fireEvent.click(screen.getByRole('button', { name: 'Save hit points' }));
    await waitFor(() => expect(lastCall().args.hpGained).toBe(saved));
    expect(lastCall().name).toBe('hp');
    expect(lastCall().args.entryId).toBe('a');
    await act(async () => {
      lastCall().resolve(null);
    });
    expect(
      await within(row('Level 1')).findByText('Hit points saved.'),
    ).toHaveAttribute('role', 'status');
  }
  expect(calls).toHaveLength(3);
  expect(within(row('Level 1')).queryByRole('alert')).not.toBeInTheDocument();
});

test('a refused score save is reported beside the scores while a hit points save still completes, and the refused edit stays editable', async () => {
  renderBlocks(sheet({ levels: [{ id: 'a', hp: null }] }));
  fireEvent.change(score('Strength'), { target: { value: '14' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save scores' }));
  await waitFor(() => expect(calls).toHaveLength(1));
  fireEvent.change(hpInput('Level 1'), { target: { value: '8' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save hit points' }));
  await waitFor(() => expect(calls).toHaveLength(2));
  await act(async () => {
    calls[0]!.reject(new ConvexError('Editing is paused'));
  });
  const refused = await within(scoresRegion()).findByRole('alert');
  expect(refused).toHaveTextContent(
    "Changes weren't saved: Editing is paused. Your edits are kept. Save to try again.",
  );
  expect(score('Strength')).toHaveValue('14');
  expect(score('Strength')).toBeEnabled();
  expect(within(levelsRegion()).queryByRole('alert')).not.toBeInTheDocument();
  await act(async () => {
    calls[1]!.resolve(null);
  });
  expect(
    await within(row('Level 1')).findByText('Hit points saved.'),
  ).toHaveAttribute('role', 'status');
  expect(within(scoresRegion()).getByRole('alert')).toBeVisible();
  expect(hpInput('Level 1')).toBeEnabled();
  // The scores can be corrected and saved again.
  fireEvent.change(score('Strength'), { target: { value: '15' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save scores' }));
  await waitFor(() => expect(calls).toHaveLength(3));
  expect(lastCall().args.scores).toEqual({ strength: 15 });
});

test("another player's scores update untouched fields and keep a dirty field with its error; an own echo is not another player", async () => {
  const view = renderBlocks(sheet());
  fireEvent.change(score('Strength'), { target: { value: 'bad' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save scores' }));
  await within(scoresRegion()).findByText('Strength must be a number');
  view.show(
    sheet({
      scores: { ...defaultAbilityScores, strength: 14, dexterity: 16 },
      lastOperationId: 'other-player',
    }),
  );
  expect(score('Strength')).toHaveValue('bad');
  expect(
    within(scoresRegion()).getByText('Strength must be a number'),
  ).toBeVisible();
  expect(score('Dexterity')).toHaveValue('16');
  expect(
    within(scoresRegion()).getByText(/^Strength total/).parentElement,
  ).toHaveTextContent('Strength total 14');
  expect(
    within(scoresRegion()).getByRole('button', {
      name: 'Dexterity modifier +3, breakdown',
    }),
  ).toBeVisible();
  const notice = within(scoresRegion()).getByText(
    'Updated by another player. Your edits are kept.',
  );
  expect(notice).toBeVisible();
  fireEvent.click(
    within(scoresRegion()).getByRole('button', {
      name: 'Dismiss ability scores update',
    }),
  );
  expect(
    within(scoresRegion()).queryByText(/Updated by another player/),
  ).not.toBeInTheDocument();
  fireEvent.change(score('Strength'), { target: { value: '18' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save scores' }));
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(lastCall().args.scores).toEqual({ strength: 18 });
  await act(async () => {
    lastCall().resolve(null);
  });
  view.show(
    sheet({
      scores: { ...defaultAbilityScores, strength: 18, dexterity: 16 },
      lastOperationId: operationOf(lastCall()),
    }),
  );
  expect(
    within(scoresRegion()).queryByText(/Updated by another player/),
  ).not.toBeInTheDocument();
  expect(within(scoresRegion()).getByRole('status')).toHaveTextContent(
    'Scores saved.',
  );
  expect(
    within(levelsRegion()).queryByText(/updated by another player/),
  ).not.toBeInTheDocument();
});

test('a draft, focus and error travel with their row through a reorder, and a save binds to the row, not its position', async () => {
  const view = renderBlocks(
    sheet({
      levels: [
        { id: 'a', hp: 8 },
        { id: 'b', hp: 5 },
      ],
    }),
  );
  const first = hpInput('Level 1');
  fireEvent.change(first, { target: { value: 'x' } });
  fireEvent.click(
    within(row('Level 1')).getByRole('button', { name: 'Save hit points' }),
  );
  await within(row('Level 1')).findByRole('alert');
  first.focus();
  const down = within(row('Level 1')).getByRole('button', {
    name: 'Move level 1 down',
  });
  expect(
    within(row('Level 1')).getByRole('button', { name: 'Move level 1 up' }),
  ).toBeDisabled();
  fireEvent.click(down);
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(lastCall().name).toBe('move');
  expect(lastCall().args).toMatchObject({ entryId: 'a', position: 2 });
  expect(
    screen.getByRole('button', { name: 'Move level 2 down' }),
  ).toBeDisabled();
  view.show(
    sheet({
      levels: [
        { id: 'b', hp: 5 },
        { id: 'a', hp: 8 },
      ],
      lastOperationId: operationOf(lastCall()),
    }),
  );
  await act(async () => {
    lastCall().resolve(null);
  });
  const moved = row('Level 2');
  expect(moved).toHaveAttribute('id', 'sheet-level-a');
  expect(hpInput('Level 2')).toBe(first);
  expect(first).toHaveValue('x');
  expect(first).toHaveFocus();
  expect(within(moved).getByRole('alert')).toHaveTextContent(
    'Hit points must be a number',
  );
  expect(hpInput('Level 1')).toHaveValue('5');
  expect(
    within(levelsRegion()).queryByText(/updated by another player/),
  ).not.toBeInTheDocument();
  expect(within(levelsRegion()).getByText('Class Levels saved.')).toBeVisible();
  fireEvent.change(first, { target: { value: '7' } });
  await waitFor(() =>
    expect(within(moved).queryByRole('alert')).not.toBeInTheDocument(),
  );
  fireEvent.click(
    within(moved).getByRole('button', { name: 'Save hit points' }),
  );
  await waitFor(() => expect(calls).toHaveLength(2));
  expect(lastCall().args).toMatchObject({ entryId: 'a', hpGained: 7 });
});

test('a deleted row takes its pending save with it, focus lands on its successor, and the last deletion leaves the advisory with Level up', async () => {
  const view = renderBlocks(
    sheet({
      levels: [
        { id: 'a', hp: 8 },
        { id: 'b', hp: 5 },
      ],
    }),
  );
  fireEvent.change(hpInput('Level 1'), { target: { value: '9' } });
  fireEvent.click(
    within(row('Level 1')).getByRole('button', { name: 'Save hit points' }),
  );
  await waitFor(() => expect(calls).toHaveLength(1));
  const lateReply = calls[0]!;
  const remove = within(row('Level 1')).getByRole('button', {
    name: 'Delete level 1',
  });
  remove.focus();
  fireEvent.click(remove);
  // The trash asks first: Keep has focus and writes nothing, then returns
  // focus to the trash. Only the confirming Delete removes the row.
  const keep = within(deleteQuestion(1)).getByRole('button', {
    name: 'Keep level 1',
  });
  expect(keep).toHaveFocus();
  fireEvent.click(keep);
  expect(calls).toHaveLength(1);
  expect(within(row('Level 1')).queryByRole('group')).not.toBeInTheDocument();
  expect(
    within(row('Level 1')).getByRole('button', { name: 'Delete level 1' }),
  ).toHaveFocus();
  fireEvent.click(
    within(row('Level 1')).getByRole('button', { name: 'Delete level 1' }),
  );
  fireEvent.click(
    within(deleteQuestion(1)).getByRole('button', { name: 'Delete level 1' }),
  );
  await waitFor(() => expect(calls).toHaveLength(2));
  expect(lastCall().args.entryId).toBe('a');
  view.show(
    sheet({
      levels: [{ id: 'b', hp: 5 }],
      lastOperationId: operationOf(lastCall()),
    }),
  );
  await act(async () => {
    lastCall().resolve(null);
    lateReply.resolve(null);
  });
  // The surviving row keeps its identity and HP; the late reply has no row.
  expect(row('Level 1')).toHaveAttribute('id', 'sheet-level-b');
  expect(hpInput('Level 1')).toHaveValue('5');
  expect(
    within(row('Level 1')).queryByText('Hit points saved.'),
  ).not.toBeInTheDocument();
  expect(
    within(row('Level 1')).getByRole('button', { name: 'Delete level 1' }),
  ).toHaveFocus();
  expect(
    within(row('Level 1')).getByRole('button', { name: 'Move level 1 up' }),
  ).toBeDisabled();
  expect(
    within(row('Level 1')).getByRole('button', { name: 'Move level 1 down' }),
  ).toBeDisabled();
  fireEvent.click(
    within(row('Level 1')).getByRole('button', { name: 'Delete level 1' }),
  );
  fireEvent.click(
    within(deleteQuestion(1)).getByRole('button', { name: 'Delete level 1' }),
  );
  await waitFor(() => expect(calls).toHaveLength(3));
  view.show(sheet({ levels: [], lastOperationId: operationOf(lastCall()) }));
  await act(async () => {
    lastCall().resolve(null);
  });
  expect(
    within(levelsRegion()).queryByRole('listitem'),
  ).not.toBeInTheDocument();
  expect(screen.getByText('No Class Levels yet.')).toBeVisible();
  expect(screen.getByText('A PC has no Class Levels.')).toBeVisible();
  expect(
    screen.queryByText('This PC has no Class Levels.'),
  ).not.toBeInTheDocument();
  expect(screen.getByText('Level 1 as')).toBeVisible();
  const levelUp = screen.getByRole('button', { name: 'Level up' });
  expect(levelUp).toBeEnabled();
  expect(levelUp).toHaveFocus();
  expect(fieldValue('Max HP')).toHaveTextContent('0');
  expect(fieldValue('Level')).toHaveTextContent('0');
});

test('Level up appends a new row that only the appending device focuses; a remote append is announced and dismissable', async () => {
  const view = renderBlocks(sheet({ levels: [{ id: 'a', hp: 8 }] }));
  const levelUp = screen.getByRole('button', { name: 'Level up' });
  levelUp.focus();
  fireEvent.click(levelUp);
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(lastCall().name).toBe('add');
  expect(levelUp).toBeDisabled();
  const own = operationOf(lastCall());
  await act(async () => {
    lastCall().resolve('new-row');
  });
  view.show(
    sheet({
      levels: [
        { id: 'a', hp: 8 },
        { id: 'new-row', hp: null },
      ],
      lastOperationId: own,
    }),
  );
  await waitFor(() => expect(hpInput('Level 2')).toHaveFocus());
  expect(row('Level 2')).toHaveAttribute('id', 'sheet-level-new-row');
  expect(hpInput('Level 2')).toHaveValue('');
  expect(scrollIntoView).toHaveBeenCalledTimes(1);
  expect(
    within(levelsRegion()).queryByText(/updated by another player/),
  ).not.toBeInTheDocument();
  expect(screen.getByText('Level 3 as')).toBeVisible();
  // Another player's append: announced beside the list, no focus or scroll.
  score('Wisdom').focus();
  view.show(
    sheet({
      levels: [
        { id: 'a', hp: 8 },
        { id: 'new-row', hp: null },
        { id: 'theirs', hp: 6 },
      ],
      lastOperationId: 'other-player',
    }),
  );
  expect(score('Wisdom')).toHaveFocus();
  expect(scrollIntoView).toHaveBeenCalledTimes(1);
  expect(
    within(levelsRegion()).getByText('Class Levels updated by another player.'),
  ).toBeVisible();
  fireEvent.click(
    screen.getByRole('button', { name: 'Dismiss Class Levels update' }),
  );
  expect(
    within(levelsRegion()).queryByText(/updated by another player/),
  ).not.toBeInTheDocument();
  expect(within(levelsRegion()).getAllByRole('listitem')).toHaveLength(3);
});

test('a refused structural change is reported beside the levels and the rows stay as they were', async () => {
  renderBlocks(
    sheet({
      levels: [
        { id: 'a', hp: 8 },
        { id: 'b', hp: 5 },
      ],
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Move level 2 up' }));
  await waitFor(() => expect(calls).toHaveLength(1));
  await act(async () => {
    lastCall().reject(new ConvexError('Move refused'));
  });
  expect(await within(levelsRegion()).findByRole('alert')).toHaveTextContent(
    "Class Levels weren't saved: Move refused. Try again.",
  );
  expect(row('Level 1')).toHaveAttribute('id', 'sheet-level-a');
  expect(screen.getByRole('button', { name: 'Move level 2 up' })).toBeEnabled();
  expect(within(scoresRegion()).queryByRole('alert')).not.toBeInTheDocument();
});

test('Escape dismisses a level deletion and returns focus to its trash button without deleting', () => {
  renderBlocks(sheet());
  fireEvent.click(screen.getByRole('button', { name: 'Delete level 1' }));
  const keep = within(deleteQuestion(1)).getByRole('button', {
    name: 'Keep level 1',
  });
  expect(keep).toHaveFocus();
  fireEvent.keyDown(keep, { key: 'Escape' });
  expect(within(row('Level 1')).queryByRole('group')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Delete level 1' })).toHaveFocus();
  expect(calls).toEqual([]);
});

test.each([
  { state: 'maintenance', dismiss: 'Keep' },
  { state: 'maintenance', dismiss: 'Escape' },
  { state: 'pending deletion', dismiss: 'Keep' },
  { state: 'pending deletion', dismiss: 'Escape' },
])(
  '$dismiss during $state dismisses confirmation and focuses the row heading when trash is disabled',
  async ({ state, dismiss }) => {
    const initial = sheet();
    const view = renderBlocks(initial);
    fireEvent.click(screen.getByRole('button', { name: 'Delete level 1' }));
    if (state === 'maintenance') {
      maintenance.mockReturnValue({
        kind: 'maintenance',
        readOnly: true,
        message: 'Editing is paused for maintenance.',
      });
      view.show(initial);
    } else {
      fireEvent.click(
        within(deleteQuestion(1)).getByRole('button', {
          name: 'Delete level 1',
        }),
      );
      await waitFor(() => expect(calls).toHaveLength(1));
    }
    const keep = within(deleteQuestion(1)).getByRole('button', {
      name: 'Keep level 1',
    });
    expect(keep).toHaveFocus();
    if (dismiss === 'Keep') fireEvent.click(keep);
    else fireEvent.keyDown(keep, { key: 'Escape' });

    expect(within(row('Level 1')).queryByRole('group')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Delete level 1' }),
    ).toBeDisabled();
    expect(
      within(row('Level 1')).getByRole('heading', { name: 'Level 1' }),
    ).toHaveFocus();
    expect(calls).toHaveLength(state === 'maintenance' ? 0 : 1);
  },
);

test('maintenance starting during a deletion confirmation disables Delete and retains unsaved drafts', async () => {
  const initial = sheet();
  const view = renderBlocks(initial);
  fireEvent.change(score('Strength'), { target: { value: '14' } });
  fireEvent.change(hpInput('Level 1'), { target: { value: '8' } });
  fireEvent.click(screen.getByRole('button', { name: 'Delete level 1' }));
  const message = 'Editing is paused for maintenance.';
  maintenance.mockReturnValue({ kind: 'maintenance', readOnly: true, message });
  view.show(initial);

  const question = deleteQuestion(1);
  const confirm = within(question).getByRole('button', {
    name: 'Delete level 1',
  });
  expect(confirm).toBeDisabled();
  expect(confirm).toHaveAccessibleDescription(message);
  expect(within(levelsRegion()).getAllByText(message)).toHaveLength(1);
  expect(score('Strength')).toBeDisabled();
  expect(score('Strength')).toHaveValue('14');
  expect(hpInput('Level 1')).toBeDisabled();
  expect(hpInput('Level 1')).toHaveValue('8');
  fireEvent.click(confirm);
  await act(async () => {
    fireEvent.submit(screen.getByRole('form', { name: 'Ability scores' }));
    fireEvent.submit(screen.getByRole('form', { name: 'Level 1 hit points' }));
  });
  expect(calls).toEqual([]);
  const keep = within(question).getByRole('button', { name: 'Keep level 1' });
  expect(keep).toBeEnabled();
  fireEvent.click(keep);
  expect(within(row('Level 1')).queryByRole('group')).not.toBeInTheDocument();

  maintenance.mockReturnValue({ kind: 'ready', readOnly: false, message: '' });
  view.show(initial);
  expect(score('Strength')).toBeEnabled();
  expect(score('Strength')).toHaveValue('14');
  expect(hpInput('Level 1')).toBeEnabled();
  expect(hpInput('Level 1')).toHaveValue('8');
  expect(within(scoresRegion()).queryByText(message)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Delete level 1' })).toBeEnabled();
});

test('a refused deletion keeps its confirmation open with focus on an enabled answer', async () => {
  renderBlocks(sheet());
  fireEvent.click(screen.getByRole('button', { name: 'Delete level 1' }));
  const confirm = within(deleteQuestion(1)).getByRole('button', {
    name: 'Delete level 1',
  });
  confirm.focus();
  fireEvent.click(confirm);
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(confirm).toBeDisabled();
  // The pending answer is disabled, so focus must move to an available answer.
  expect(
    within(deleteQuestion(1)).getByRole('button', { name: 'Keep level 1' }),
  ).toHaveFocus();
  await act(async () => {
    lastCall().reject(new ConvexError('Delete refused'));
  });
  expect(await within(levelsRegion()).findByRole('alert')).toHaveTextContent(
    "Class Levels weren't saved: Delete refused. Try again.",
  );
  const question = deleteQuestion(1);
  const focusedAnswer = within(question)
    .getAllByRole('button')
    .find((button) => button === document.activeElement);
  expect(focusedAnswer).toBeDefined();
  expect(focusedAnswer).toBeEnabled();
  expect(row('Level 1')).toBeVisible();
  expect(calls).toHaveLength(1);
});

test('Enter in one editor submits only that editor', async () => {
  renderBlocks(sheet({ levels: [{ id: 'a', hp: null }] }));
  fireEvent.change(score('Charisma'), { target: { value: '12' } });
  fireEvent.change(hpInput('Level 1'), { target: { value: '6' } });
  fireEvent.submit(hpInput('Level 1').closest('form')!);
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(lastCall().name).toBe('hp');
  expect(lastCall().args.hpGained).toBe(6);
  fireEvent.submit(score('Charisma').closest('form')!);
  await waitFor(() => expect(calls).toHaveLength(2));
  expect(lastCall().name).toBe('scores');
  expect(lastCall().args.scores).toEqual({ charisma: 12 });
});

test('a private sheet offers deletion behind a question that Keep or Escape dismiss without a write; it never offers archiving', async () => {
  snapshot = privateSheet();
  render(<IndependentCharacterSheetRoute />);
  await menuItem(/Campaign & ownership/);
  expect(campaignRow().getByText('No campaign')).toBeVisible();
  expect(
    campaignRow().getByText('Only you can see this character.'),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', {
      name: /Archive character|Restore character/,
    }),
  ).not.toBeInTheDocument();
  const trigger = screen.getByRole('button', { name: 'Delete character' });
  trigger.focus();
  fireEvent.click(trigger);
  const keep = deleteCharacterQuestion().getByRole('button', {
    name: 'Keep Private hero',
  });
  expect(keep).toHaveFocus();
  fireEvent.keyDown(keep, { key: 'Escape' });
  expect(
    screen.queryByRole('group', { name: 'Delete Private hero?' }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Delete character' }),
  ).toHaveFocus();
  fireEvent.click(
    askToDeleteCharacter().getByRole('button', { name: 'Keep Private hero' }),
  );
  expect(
    screen.queryByRole('group', { name: 'Delete Private hero?' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Private hero' })).toBeVisible();
  expect(calls).toEqual([]);
  expect(navigate).not.toHaveBeenCalled();
});

test('a confirmed private deletion sends no scope, stands in for the vanishing sheet and then opens the origin', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  snapshot = privateSheet();
  const view = render(<IndependentCharacterSheetRoute />);
  await menuItem(/Campaign & ownership/);
  const confirm = askToDeleteCharacter().getByRole('button', {
    name: 'Delete Private hero',
  });
  confirm.focus();
  fireEvent.click(confirm);
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(lastCall().name).toBe('deletePrivate');
  expect(lastCall().args).toMatchObject({ characterId });
  expect(lastCall().args.organizationId).toBeUndefined();
  expect(lastCall().args.campaignId).toBeUndefined();
  expect(typeof lastCall().args.operationId).toBe('string');
  expect(
    deleteCharacterQuestion().getByRole('button', {
      name: 'Delete Private hero',
    }),
  ).toBeDisabled();
  expect(
    deleteCharacterQuestion().getByRole('button', {
      name: 'Keep Private hero',
    }),
  ).toBeDisabled();
  // The subscription fails before the reply: a note stands in, not the
  // route's failure.
  readError = new ConvexError('Character not found');
  view.rerender(<IndependentCharacterSheetRoute />);
  expect(screen.getByRole('status')).toHaveTextContent(
    'Deleting Private hero…',
  );
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('heading', { name: 'Private hero' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Characters' })).toHaveAttribute(
    'href',
    '/characters',
  );
  expect(navigate).not.toHaveBeenCalled();
  await act(async () => lastCall().resolve(null));
  expect(screen.getByRole('status')).toHaveTextContent(
    'Private hero was deleted.',
  );
  expect(navigate).toHaveBeenCalledWith('/characters');
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

test('a refused private deletion is reported beside the question and the sheet keeps its drafts', async () => {
  snapshot = privateSheet();
  render(<IndependentCharacterSheetRoute />);
  fireEvent.change(score('Strength'), { target: { value: '14' } });
  await menuItem(/Campaign & ownership/);
  fireEvent.click(
    askToDeleteCharacter().getByRole('button', { name: 'Delete Private hero' }),
  );
  await waitFor(() => expect(calls).toHaveLength(1));
  await act(async () => lastCall().reject(new ConvexError('Deletion refused')));
  expect(await deleteCharacterQuestion().findByRole('alert')).toHaveTextContent(
    "Character wasn't deleted: Deletion refused. Try again.",
  );
  expect(
    deleteCharacterQuestion().getByRole('button', {
      name: 'Delete Private hero',
    }),
  ).toBeEnabled();
  expect(screen.getByRole('heading', { name: 'Private hero' })).toBeVisible();

  expect(navigate).not.toHaveBeenCalled();
  fireEvent.click(
    deleteCharacterQuestion().getByRole('button', {
      name: 'Keep Private hero',
    }),
  );
  expect(
    screen.getByRole('button', { name: 'Delete character' }),
  ).toHaveFocus();
  area('Character');
  expect(score('Strength')).toHaveValue('14');
  expect(score('Strength')).toBeEnabled();
  expect(within(scoresRegion()).queryByRole('alert')).not.toBeInTheDocument();
});

test('a campaign sheet archives and restores without a question and never offers deletion', async () => {
  const view = renderSheet(sheet());
  await menuItem(/Campaign & ownership/);
  expect(campaignRow().getByText('Ironfang')).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Delete character' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText('Only you can see this character.'),
  ).not.toBeInTheDocument();
  expect(screen.queryByText('Archived')).not.toBeInTheDocument();
  fireEvent.click(
    campaignRow().getByRole('button', { name: 'Archive character' }),
  );
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(lastCall().name).toBe('archive');
  expect(lastCall().args).toMatchObject({
    characterId,
    isActive: false,
    organizationId: 'org',
  });
  expect(
    campaignRow().getByRole('button', { name: 'Archive character' }),
  ).toBeDisabled();
  // No question opens; the sheet's own named groups (slots) stay.
  expect(screen.queryByRole('group', { name: /\?$/ })).not.toBeInTheDocument();
  view.show(
    sheet({ isActive: false, lastOperationId: operationOf(lastCall()) }),
  );
  await act(async () => lastCall().resolve(null));
  expect(campaignRow().getByText('Archived')).toBeVisible();
  expect(campaignRow().getByText('Character archived.')).toBeVisible();
  area('Character');
  expect(score('Strength')).toBeEnabled();
  await menuItem(/Campaign & ownership/);
  fireEvent.click(
    campaignRow().getByRole('button', { name: 'Restore character' }),
  );
  await waitFor(() => expect(calls).toHaveLength(2));
  expect(lastCall().args).toMatchObject({ characterId, isActive: true });
  view.show(sheet({ lastOperationId: operationOf(lastCall()) }));
  await act(async () => lastCall().resolve(null));
  expect(screen.queryByText('Archived')).not.toBeInTheDocument();
  expect(campaignRow().getByText('Character restored.')).toBeVisible();
  expect(
    campaignRow().getByRole('button', { name: 'Archive character' }),
  ).toBeEnabled();
  expect(navigate).not.toHaveBeenCalled();
});

test.each([
  'Archive refused',
  "Character sheets aren't available for this campaign yet.",
])(
  'a refused archive is reported beside its control and can be tried again: %s',
  async (reason) => {
    renderSheet(sheet());
    await menuItem(/Campaign & ownership/);
    fireEvent.click(
      campaignRow().getByRole('button', { name: 'Archive character' }),
    );
    await waitFor(() => expect(calls).toHaveLength(1));
    await act(async () => lastCall().reject(new ConvexError(reason)));
    const refusal = await campaignRow().findByRole('alert');
    expect(refusal).toHaveTextContent("Character wasn't archived:");
    expect(refusal).toHaveTextContent(reason);
    expect(refusal).toHaveTextContent('Try again.');
    expect(refusal).not.toHaveTextContent(/demo|fixture/i);
    expect(
      campaignRow().getByRole('button', { name: 'Archive character' }),
    ).toBeEnabled();
    area('Character');
    expect(within(levelsRegion()).queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('Archived')).not.toBeInTheDocument();
  },
);

test('a campaign sheet opened without its campaign name states the membership instead of a stand-in name', async () => {
  snapshot = sheet();
  render(
    <CharacterSheetPage
      organizationId="org"
      characterId={characterId}
      back={{ href: '/campaigns', label: 'Campaigns' }}
    />,
  );
  await menuItem(/Campaign & ownership/);
  expect(campaignRow().getByText('Campaign')).toBeVisible();
  expect(campaignRow().getByText('Shared with a campaign.')).toBeVisible();
  expect(campaignRow().queryByText('Ironfang')).not.toBeInTheDocument();
  expect(
    campaignRow().queryByText('Only you can see this character.'),
  ).not.toBeInTheDocument();
  expect(
    campaignRow().getByRole('button', { name: 'Archive character' }),
  ).toBeEnabled();
});

test('maintenance disables private deletion with the reason beside it, also when it begins during the question', async () => {
  const message = 'Editing is paused for maintenance.';
  snapshot = privateSheet();
  const view = render(<IndependentCharacterSheetRoute />);
  await menuItem(/Campaign & ownership/);
  const question = askToDeleteCharacter();
  maintenance.mockReturnValue({ kind: 'maintenance', readOnly: true, message });
  view.rerender(<IndependentCharacterSheetRoute />);
  const confirm = question.getByRole('button', { name: 'Delete Private hero' });
  expect(confirm).toBeDisabled();
  expect(question.getByText(message)).toBeVisible();
  fireEvent.click(confirm);
  expect(calls).toEqual([]);
  const keep = question.getByRole('button', { name: 'Keep Private hero' });
  expect(keep).toBeEnabled();
  fireEvent.click(keep);
  expect(
    screen.queryByRole('group', { name: 'Delete Private hero?' }),
  ).not.toBeInTheDocument();
  const trigger = screen.getByRole('button', { name: 'Delete character' });
  expect(trigger).toBeDisabled();
  expect(document.activeElement).not.toBe(document.body);
  expect(campaignRow().getByText(message)).toBeVisible();
  fireEvent.click(trigger);
  // No question opens; the sheet's own named groups (slots) stay.
  expect(screen.queryByRole('group', { name: /\?$/ })).not.toBeInTheDocument();
  expect(calls).toEqual([]);
  expect(navigate).not.toHaveBeenCalled();
});

// Campaign Character ownership (#300): the owner in the campaign row, with
// Assign owner for any current member, on campaign and independent sheets.

const ownerPicker = () =>
  within(screen.getByRole('dialog', { name: 'Choose owner' }));
async function assignOwner(name: string, member: RegExp) {
  fireEvent.click(
    screen.getByRole('button', { name: `Assign owner for ${name}` }),
  );
  fireEvent.click(ownerPicker().getByRole('radio', { name: member }));
  await act(async () => {
    fireEvent.click(
      ownerPicker().getByRole('button', { name: 'Assign owner' }),
    );
  });
  await waitFor(() => expect(calls).toHaveLength(1));
}

test('a campaign sheet names its owner beside its archive state and assigns another member at once', async () => {
  const view = renderSheet(sheet({ isActive: false }));
  await menuItem(/Campaign & ownership/);
  expect(unexpectedQuery).not.toHaveBeenCalled();
  const row = campaignRow();
  expect(row.getByText('Archived')).toBeVisible();
  expect(row.getByText('Owner')).toBeVisible();
  expect(row.getByText('Ada')).toBeVisible();
  await assignOwner('Kesh', /^Bryn/);
  expect(lastCall().name).toBe('reassignOwner');
  expect(lastCall().args).toMatchObject({
    characterId,
    campaignId: 'campaign-1',
    organizationId: 'org',
    ownerUserId: 'bryn',
  });
  expect(ownerPicker().queryByText(/approv/i)).not.toBeInTheDocument();
  owner = { userId: 'bryn' as Id<'user'>, name: 'Bryn', isMine: true };
  const changed = sheet({ isActive: false });
  changed.character.ownerLastOperationId = String(lastCall().args.operationId);
  view.show(changed);
  await act(async () => lastCall().resolve(null));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(campaignRow().getByText('Bryn')).toBeVisible();
  expect(campaignRow().getByText('Owner assigned.')).toBeVisible();
  expect(campaignRow().queryByRole('status', { name: /changed/ })).toBeNull();
  expect(
    campaignRow().getByRole('button', { name: 'Restore character' }),
  ).toBeEnabled();
});

test('a refused owner change keeps the picker open with its reason and the owner as it was', async () => {
  renderSheet(sheet());
  await menuItem(/Campaign & ownership/);
  await assignOwner('Kesh', /^Bryn/);
  await act(async () =>
    lastCall().reject(new ConvexError('Choose a current campaign member')),
  );
  expect(await ownerPicker().findByRole('alert')).toHaveTextContent(
    "Owner wasn't changed: Choose a current campaign member. Try again.",
  );
  expect(
    ownerPicker().getByRole('button', { name: 'Assign owner' }),
  ).toBeEnabled();
  fireEvent.keyDown(ownerPicker().getByRole('radio', { name: /^Bryn/ }), {
    key: 'Escape',
  });
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(campaignRow().getByText('Ada')).toBeVisible();
});

test('an independent campaign sheet offers the owner control with its persisted campaign and no organization', async () => {
  snapshot = sheet();
  render(<IndependentCharacterSheetRoute />);
  await menuItem(/Campaign & ownership/);
  expect(readScope).toEqual({
    characterId,
    includeLegalInputs: false,
    separateChoices: true,
  });
  expect(unexpectedQuery).not.toHaveBeenCalled();
  expect(campaignRow().getByText('Ada')).toBeVisible();
  await assignOwner('Kesh', /^Bryn/);
  expect(candidatesScope).toEqual({
    campaignId: 'campaign-1',
    organizationId: undefined,
  });
  expect(lastCall().name).toBe('reassignOwner');
  expect(lastCall().args).toMatchObject({
    characterId,
    campaignId: 'campaign-1',
    ownerUserId: 'bryn',
  });
  expect(lastCall().args.organizationId).toBeUndefined();
});

test('a production campaign sheet offers no owner assignment on the independent route', async () => {
  snapshot = sheet({ ownershipAvailable: false });
  render(<IndependentCharacterSheetRoute />);
  await menuItem(/Campaign & ownership/);
  expect(readScope).toEqual({
    characterId,
    includeLegalInputs: false,
    separateChoices: true,
  });
  expect(unexpectedQuery).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('button', { name: /Assign owner/ }),
  ).not.toBeInTheDocument();
  expect(candidatesScope).toBe('skip');
  expect(calls).toEqual([]);
});

test('a private sheet keeps its private row and never offers an owner', async () => {
  snapshot = privateSheet();
  render(<IndependentCharacterSheetRoute />);
  await menuItem(/Campaign & ownership/);
  // No owner control is mounted at all, so its reads never start.
  expect(unexpectedQuery).not.toHaveBeenCalled();
  expect(
    campaignRow().getByText('Only you can see this character.'),
  ).toBeVisible();
  expect(campaignRow().queryByText('Owner')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /Assign owner/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Delete character' }),
  ).toBeVisible();
});

// Build out and the minimal sheet (#261): the one-way action lives in the
// page body; a minimal sheet asks for no choices and warns once at most.
function characterRegion() {
  return within(screen.getByRole('region', { name: 'Character' }));
}
const minimal = (levels: Level[], kind: 'pc' | 'npc' = 'pc') =>
  sheet({ levels, sheetMode: 'militiaOnly', kind });

test('a minimal sheet offers Build out once; a visit never runs it, a click runs it once, and the full response takes it away', async () => {
  const view = renderSheet(minimal([{ id: 'a', hp: 6 }]));
  expect(calls).toEqual([]);
  expect(screen.getAllByRole('button', { name: 'Build out' })).toHaveLength(1);
  const buildOut = characterRegion().getByRole('button', { name: 'Build out' });
  fireEvent.click(buildOut);
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(lastCall().name).toBe('buildOut');
  expect(lastCall().args).toEqual({
    organizationId: 'org',
    characterId,
    operationId: expect.any(String),
  });
  const pending = characterRegion().getByRole('button', {
    name: 'Building out…',
  });
  expect(pending).toBeDisabled();
  fireEvent.click(pending);
  expect(calls).toHaveLength(1);
  await act(async () => lastCall().resolve(characterId));
  expect(characterRegion().getByText('Character built out.')).toHaveAttribute(
    'role',
    'status',
  );
  view.show(
    sheet({
      levels: [{ id: 'a', hp: 6 }],
      lastOperationId: operationOf(lastCall()),
    }),
  );
  expect(screen.queryByRole('button', { name: /Build out/ })).toBeNull();
  // Now a full sheet: its missing class is a choice again.
  expect(within(row('Level 1')).getByText('Choose a class.')).toBeVisible();
  expect(calls).toHaveLength(1);
  expect(screen.queryByText(/Full|Militia-only|revision/)).toBeNull();
});

test('a minimal sheet asks for no class, warns a PC once at level zero and an NPC never', () => {
  const view = renderSheet(minimal([{ id: 'a', hp: null }]));
  expect(within(row('Level 1')).getByText('Unspecified')).not.toHaveClass(
    'ring-sky-400/80',
  );
  expect(screen.queryByText('Choose a class.')).toBeNull();
  expect(screen.queryByText('Enter hit points gained.')).toBeNull();
  expect(screen.queryByText(/warnings?$/)).toBeNull();
  expect(screen.queryByText('A PC has no Class Levels.')).toBeNull();
  view.show(minimal([]));
  expect(screen.getAllByText('A PC has no Class Levels.')).toHaveLength(1);
  expect(screen.queryByText('This PC has no Class Levels.')).toBeNull();
  expect(screen.queryByRole('button', { name: /Accept|Reopen/ })).toBeNull();
  expect(screen.getByText('No Class Levels yet.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Level up' })).toBeEnabled();
  view.show(minimal([], 'npc'));
  expect(screen.queryByText(/no Class Levels\./)).toBeNull();
  expect(screen.getByRole('button', { name: 'Build out' })).toBeEnabled();
});

test('a refused Build out stays beside the action, and maintenance disables it with the reason', async () => {
  const view = renderSheet(minimal([{ id: 'a', hp: 6 }]));
  fireEvent.click(characterRegion().getByRole('button', { name: 'Build out' }));
  await waitFor(() => expect(calls).toHaveLength(1));
  await act(async () =>
    lastCall().reject(new ConvexError('This character is archived')),
  );
  expect(characterRegion().getByRole('alert')).toHaveTextContent(
    "Character wasn't built out: This character is archived. Try again.",
  );
  expect(
    characterRegion().getByRole('button', { name: 'Build out' }),
  ).toBeEnabled();
  expect(
    screen.getByRole('link', { name: 'Characters & officers' }),
  ).toBeVisible();
  const message = 'Editing is paused for maintenance.';
  maintenance.mockReturnValue({ kind: 'maintenance', readOnly: true, message });
  view.show(minimal([{ id: 'a', hp: 6 }], 'pc'));
  const buildOut = characterRegion().getByRole('button', { name: 'Build out' });
  expect(buildOut).toBeDisabled();
  expect(within(buildOut.parentElement!).getByText(message)).toBeVisible();
  fireEvent.click(buildOut);
  expect(calls).toHaveLength(1);
});

test('a named class shows in its row and in its delete question', () => {
  renderBlocks(
    sheet({
      levels: [
        { id: 'a', hp: 10, className: 'Fighter' },
        { id: 'b', hp: null },
      ],
    }),
  );
  expect(
    within(row('Level 1')).getByRole('combobox', { name: 'Class at level 1' }),
  ).toHaveTextContent('Fighter');
  expect(within(row('Level 1')).getByText('Fighter 1')).toBeVisible();
  expect(within(row('Level 1')).queryByText('Choose a class.')).toBeNull();
  expect(
    within(row('Level 2')).getByRole('combobox', { name: 'Class at level 2' }),
  ).toHaveClass('ring-sky-400/80');
  fireEvent.click(
    within(row('Level 1')).getByRole('button', { name: 'Delete level 1' }),
  );
  expect(
    within(row('Level 1')).getByRole('group', {
      name: 'Delete Fighter (level 1)?',
    }),
  ).toBeVisible();
  expect(screen.queryByRole('button', { name: /Build out/ })).toBeNull();
});

test('the prepared spell summary opens the exact spent slot without spending a second copy', () => {
  const levels = ['one', 'two', 'three'].map((id) => ({
    id,
    hp: 6,
    classId: 'wizard' as const,
  }));
  const wizard = withClasses(
    buildSheet({
      scores: { ...defaultAbilityScores, intelligence: 18 },
      levels,
    }),
    [
      {
        id: 'evoker',
        name: 'Wizard · Evoker',
        like: 'wizard',
        copy: { scope: 'character' },
      },
    ],
    { one: 'evoker', two: 'evoker', three: 'evoker' },
  );
  const slots = playResources(wizard).resources.filter(
    (r) => r.kind === 'prepared' && r.slot?.level === 1,
  );
  const rows = slots
    .slice(0, 2)
    .map(({ key }, value) => ({ key, value, label: 'Shield' }));
  renderSheet({
    ...wizard,
    entries: wizard.entries.map((entry) =>
      entry.kind === 'base'
        ? { ...entry, play: { revision: 1, data: { rows } } }
        : entry,
    ),
  });
  area('Spells');
  expect(screen.getByRole('region', { name: 'Spellcasting' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Resources' }));
  fireEvent.click(screen.getByRole('button', { name: 'Hide tracking' }));
  const tracking = within(
    screen.getByRole('region', { name: 'Daily tracking' }),
  );
  expect(
    tracking.getByText(
      'Wizard · Evoker level 1 2/3 left · Wizard · Evoker level 2 2/2 left',
    ),
  ).toBeVisible();
  fireEvent.click(tracking.getByText('Prepared spells · 2'));
  fireEvent.click(tracking.getByRole('button', { name: /Shield · Spent/ }));
  expect(tracking.getByLabelText(slots[1]!.name)).toHaveFocus();
  expect(
    tracking.getByRole('button', { name: slots[0]!.name + ' spent' }),
  ).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(tracking.getByRole('button', { name: 'Hide tracking' }));
  area('Combat');
  fireEvent.click(screen.getByRole('button', { name: 'Rest' }));
  expect(
    tracking.getByRole('button', { name: 'Restore daily uses' }),
  ).toHaveFocus();
  expect(calls).toEqual([]);
});

test('open choices reaches an unfinished level from another area without saving', async () => {
  renderSheet(sheet());
  area('Skills');
  fireEvent.click(screen.getByRole('button', { name: /\d+ open choices?/ }));
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: /Level 1 · Hit points/,
    }),
  );
  await waitFor(() =>
    expect(screen.getByLabelText('Level 1 hit points')).toHaveFocus(),
  );
  expect(calls).toEqual([]);
});

test('a saved character opens on the play summary and keeps a tracking draft through a race review', () => {
  renderSheet(
    buildSheet({
      race: { key: 'elf' },
      levels: [{ id: 'first', classId: 'fighter', hp: 10 }],
      favoredClassIds: ['fighter'],
    }),
  );
  expect(screen.getByRole('region', { name: 'Defenses' })).toBeVisible();
  expect(
    screen.getByRole('button', {
      name: 'Strength 10, modifier +0, edit scores',
    }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Resources' }));
  const tracking = within(
    screen.getByRole('region', { name: 'Daily tracking' }),
  );
  fireEvent.click(tracking.getByRole('button', { name: 'Add effect' }));
  fireEvent.change(tracking.getByLabelText('Effect 1'), {
    target: { value: 'Haste' },
  });
  area('Character');
  expect(fieldValue('Race')).toHaveTextContent('Elf');
  expect(fieldValue('Favored class')).toHaveTextContent('Fighter');
  const identity = characterRegion().getByText(
    'Race, racial traits & favored class',
  );
  expect(identity.closest('details')).not.toHaveAttribute('open');
  fireEvent.click(identity);
  expect(characterRegion().getByRole('region', { name: 'Race' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Resources' }));
  expect(tracking.getByLabelText('Effect 1')).toHaveValue('Haste');
  expect(calls).toEqual([]);
});

test('a noncaster has five areas, with companions and proficiencies in Features', () => {
  renderSheet(sheet());
  const nav = within(
    screen.getByRole('navigation', { name: 'Sheet sections' }),
  );
  expect(nav.queryByRole('button', { name: 'Spells' })).toBeNull();
  for (const [name, regions] of [
    ['Character', ['Character', 'Race', 'Class Levels', 'Ability scores']],
    ['Combat', ['Defenses', 'Offense', 'Ability damage and drain']],
    ['Skills', ['Skills']],
    ['Equipment (Gear)', ['Equipment']],
    ['Features', ['Feats & traits', 'Proficiencies']],
  ] as const) {
    area(name);
    for (const label of regions)
      expect(screen.getByRole('region', { name: label })).toBeVisible();
  }
  const companions = screen.getByRole('region', { name: 'Companions' });
  expect(
    within(companions).getByText('No Companion Relationships.'),
  ).toBeVisible();
  expect(
    within(companions).getByRole('button', { name: 'Link existing Character' }),
  ).toBeEnabled();
  expect(
    within(companions).getByRole('button', { name: 'Create Companion' }),
  ).toBeEnabled();
});

test('settings and custom content remain reachable from the character menu', async () => {
  renderSheet(sheet());
  for (const [name, regions] of [
    [/Creation settings/, ['Creation settings']],
    [/Custom content/, ['Catalog', 'Personal adjustments', 'Sheet entries']],
  ] as const) {
    fireEvent.click(screen.getByRole('button', { name: 'Character menu' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name }),
    );
    for (const label of regions)
      expect(await screen.findByRole('region', { name: label })).toBeVisible();
  }
});

test('a concurrent rename can be reviewed without discarding a notes draft', async () => {
  const view = renderSheet(sheet());
  await menuItem(/Edit character/);
  const details = within(
    screen.getByRole('region', { name: 'Character details' }),
  );
  fireEvent.change(details.getByLabelText('Notes'), {
    target: { value: 'My notes' },
  });
  view.show(sheet({ name: 'New name', lastOperationId: 'remote-edit' }));
  expect(details.getByRole('alert')).toHaveTextContent('New name');
  expect(details.getByRole('button', { name: 'Save details' })).toBeDisabled();
  fireEvent.click(details.getByRole('button', { name: 'Merge my edits' }));
  expect(details.getByLabelText('Name')).toHaveValue('New name');
  expect(details.getByLabelText('Notes')).toHaveValue('My notes');
  expect(details.getByRole('button', { name: 'Save details' })).toBeEnabled();
  expect(calls).toEqual([]);
});

test('a pinned ability jumps to the same draft from another area', () => {
  renderSheet(sheet());
  fireEvent.change(score('Dexterity'), { target: { value: '17' } });
  area('Skills');
  fireEvent.click(
    screen.getByRole('button', { name: /Dexterity 10, modifier/ }),
  );
  expect(score('Dexterity')).toHaveFocus();
  expect(score('Dexterity')).toHaveValue('17');
  expect(calls).toEqual([]);
});

test("a class feature's pool picks show under its Class features row, and nothing under a row without pool prompts", () => {
  const exploiter = buildPoolPicksSheet({
    levels: 4,
    picks: [{ id: 'acid-1', option: 'acid', classLevel: 1 }],
  });
  // The whole page also shows the Archetype's card, which names its sources.
  renderSheet({
    ...exploiter,
    catalogEntries: exploiter.catalogEntries.map((entry) =>
      // The fixture's definitions may carry none.
      Object.assign({ sources: [] }, entry),
    ),
  });
  area('Features');
  const features = screen.getByRole('region', { name: 'Class features' });
  const exploit = within(features).getByRole('listitem', {
    name: 'Exploiter Exploit',
  });
  expect(
    within(exploit).getByRole('combobox', {
      name: 'Arcanist Exploit at Wizard level 1',
    }),
  ).toBeVisible();
  expect(within(exploit).getByText('Next at Wizard level 5')).toBeVisible();
  const pick = within(features).getByRole('listitem', { name: 'Acid Jet' });
  expect(within(pick).queryByRole('combobox')).toBeNull();
  expect(
    screen.getAllByRole('combobox', { name: /Arcanist Exploit/ }),
  ).toHaveLength(1);
});

test('an invalid rank cannot steal the next edit from a different skill', async () => {
  const save = vi.fn(async () => undefined);
  render(
    <>
      <SkillRankCell skill="Stealth" level={1} ranks={0} save={save} />
      <SkillRankCell skill="Climb" level={1} ranks={0} save={save} />
    </>,
  );
  const [bad, good] = screen.getAllByRole('spinbutton');
  bad!.focus();
  fireEvent.change(bad!, { target: { value: '-1' } });
  good!.focus();
  await screen.findByText(/Ranks must be/);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(good).toHaveFocus();
  fireEvent.change(good!, { target: { value: '1' } });
  fireEvent.blur(good!);
  await screen.findByText('Ranks saved.');
  expect(save.mock.calls).toEqual([[1]]);
  expect(bad).toHaveValue(-1);
});

test('leaving a rank field a second time during a save commits the correction once', async () => {
  let accept!: () => void;
  const first = new Promise<void>((resolve) => {
    accept = resolve;
  });
  const save = vi
    .fn<(value: number) => Promise<void>>()
    .mockResolvedValue(undefined)
    .mockReturnValueOnce(first);
  render(<SkillRankCell skill="Stealth" level={1} ranks={0} save={save} />);
  const field = screen.getByRole('spinbutton');
  fireEvent.change(field, { target: { value: '2' } });
  fireEvent.blur(field);
  await waitFor(() => expect(save).toHaveBeenCalledWith(2));
  fireEvent.change(field, { target: { value: '3' } });
  fireEvent.keyDown(field, { key: 'Enter' });
  fireEvent.blur(field);
  expect(save).toHaveBeenCalledTimes(1);
  await act(async () => accept());
  await screen.findByText('Ranks saved.');
  expect(save.mock.calls).toEqual([[2], [3]]);
  fireEvent.change(field, { target: { value: '4' } });
  await waitFor(() => expect(screen.queryByText('Ranks saved.')).toBeNull());
});

test('rank retry explains the refusal first and keeps keyboard focus through failure and success', async () => {
  const save = vi
    .fn()
    .mockRejectedValueOnce(new Error())
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue(undefined);
  const cell = (ranks: number) => (
    <SkillRankCell skill="Climb" level={1} ranks={ranks} save={save} />
  );
  const view = render(cell(0));
  const field = screen.getByRole('spinbutton');
  field.focus();
  fireEvent.change(field, { target: { value: '3' } });
  fireEvent.keyDown(field, { key: 'Enter' });
  const retry = await screen.findByRole('button', { name: /Save Climb/ });
  expect(
    screen.getByRole('alert').compareDocumentPosition(retry) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  view.rerender(cell(1));
  await screen.findByText('Updated by another player. Your edits are kept.');
  expect(field).toHaveValue(3);
  await act(async () => retry.focus());
  expect(retry).toHaveFocus();
  expect(save.mock.calls).toEqual([[3]]);
  await act(async () => {
    fireEvent.click(retry);
    expect(field).toHaveFocus();
  });
  expect(field).toHaveFocus();
  expect(field).toHaveValue(3);
  const again = screen.getByRole('button', { name: /Save Climb/ });
  again.focus();
  fireEvent.click(again);
  await screen.findByText('Ranks saved.');
  expect(field).toHaveFocus();
  expect(save.mock.calls).toEqual([[3], [3], [3]]);
});

test('pointer retries after keyboard use leave the numeric field unfocused', async () => {
  const save = vi
    .fn()
    .mockRejectedValueOnce(new Error())
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue(undefined);
  render(<SkillRankCell skill="Climb" level={1} ranks={0} save={save} />);
  const field = screen.getByRole('spinbutton');
  field.focus();
  fireEvent.change(field, { target: { value: '3' } });
  fireEvent.keyDown(field, { key: 'Enter' });
  for (const attempt of [2, 3]) {
    const button = await screen.findByRole('button', { name: /Save Climb/ });
    button.focus();
    expect(save).toHaveBeenCalledTimes(attempt - 1);
    fireEvent.click(button, { detail: 1 });
    expect(field).not.toHaveFocus();
    await waitFor(() => expect(save).toHaveBeenCalledTimes(attempt));
  }
  await screen.findByText('Ranks saved.');
  expect(field).not.toHaveFocus();
  expect(save.mock.calls).toEqual([[3], [3], [3]]);
});

test('leaving the rank saves once and a pending retry lets focus move on', async () => {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const save = vi
    .fn()
    .mockRejectedValueOnce(new Error())
    .mockReturnValueOnce(pending);
  render(
    <>
      <SkillRankCell skill="Climb" level={1} ranks={0} save={save} />
      <button>Next</button>
    </>,
  );
  const field = screen.getByRole('spinbutton');
  const next = screen.getByText('Next');
  field.focus();
  fireEvent.change(field, { target: { value: '4' } });
  next.focus();
  const retry = await screen.findByRole('button', { name: /Save Climb/ });
  expect(next).toHaveFocus();
  retry.focus();
  fireEvent.click(retry);
  expect(field).toHaveFocus();
  await screen.findByText('Saving…');
  expect(field).toHaveFocus();
  next.focus();
  await act(async () => finish());
  await screen.findByText('Ranks saved.');
  expect(next).toHaveFocus();
  expect(save.mock.calls).toEqual([[4], [4]]);
});

test('inactive spending without a host stays visible until rest and invalid edits show no balance', async () => {
  const snapshot = buildSheet({});
  const saved = {
    rows: [{ key: 'daily:pool:extraRage:classFeat_bloodrage', value: 4 }],
  };
  const current = tracking({
    ...snapshot,
    entries: snapshot.entries.map((entry) =>
      entry.kind === 'base'
        ? { ...entry, play: { revision: 1, data: saved } }
        : entry,
    ),
    calculated: {
      ...snapshot.calculated,
      dailyMaxima: [
        {
          key: 'classFeat_rage',
          entryId: 'rage',
          ruleValueIndex: 0,
          sources: [{ entryId: 'rage', name: 'Rage' }],
          unit: 'rounds',
          value: 12,
        },
      ],
    },
  });
  const save = vi.fn(async () => undefined);
  const noop = () => undefined;
  render(
    <TrackingEditor
      current={current}
      reveal={noop}
      dirty
      changed={false}
      companion={false}
      begin={noop}
      discard={noop}
      save={save}
    />,
  );
  const inactive = /Extra Rage · 4 rounds spent. The extra counter is inactive/;
  expect(screen.getByText(inactive)).toBeVisible();
  const input = screen.getByRole('spinbutton', { name: 'Rage · rounds spent' });
  for (const value of ['', '-1']) {
    fireEvent.change(input, { target: { value } });
    fireEvent.click(screen.getByText('Save tracking'));
    await screen.findByText('Whole number, 0–9999.');
    expect(screen.queryByText(/of 12 left/)).toBeNull();
    expect(save).not.toHaveBeenCalled();
  }
  fireEvent.click(screen.getByText('Restore daily uses'));
  expect(screen.queryByText(inactive)).toBeNull();
  expect(screen.getByText(/12 of 12 left/)).toBeVisible();
  fireEvent.click(screen.getByText('Discard edits'));
  expect(screen.getByText(inactive)).toBeVisible();
});

const channelHost: DailyMaximum = {
  key: 'classFeat_channelEnergy',
  entryId: 'grant',
  ruleValueIndex: 1,
  unit: 'uses',
  sources: [{ entryId: 'grant', name: 'Channel Energy' }],
  value: 9,
};

function trackingSheet(maxima: DailyMaximum[], saved: PlayState, earlier = 0) {
  const snapshot = buildSheet({});
  return {
    ...snapshot,
    entries: snapshot.entries.map((entry) =>
      entry.kind === 'base'
        ? { ...entry, play: { revision: 1, data: saved } }
        : entry,
    ),
    calculated: {
      ...snapshot.calculated,
      dailyMaxima: [
        ...Array.from({ length: earlier }, (_, i) => ({
          ...channelHost,
          key: 'other',
          sources: [{ entryId: String(i), name: 'Other' }],
          entryId: String(i),
        })),
        ...maxima,
      ],
    },
  };
}

function openEditor(maxima: DailyMaximum[], saved: PlayState, earlier: number) {
  const current = tracking(trackingSheet(maxima, saved, earlier));
  expect(current.resources).toHaveLength(300);
  expect(saveValues(playForm(current.resources, saved), saved)).toEqual(saved);
  expect(saveValues(playForm(current.resources), saved, true).rows).toEqual([]);
  const noop = () => undefined;
  const save = vi.fn(async (_data: PlayState) => undefined);
  const view = render(
    <TrackingEditor
      current={current}
      reveal={noop}
      dirty={false}
      changed={false}
      companion={false}
      begin={noop}
      discard={noop}
      save={save}
    />,
  );
  expect(
    Boolean(
      view.queryByText(/Only the first 300 trackable resources are shown/),
    ),
  ).toBe(current.truncated);
  return { ...view, save };
}

const mixedChannel: DailyMaximum = {
  ...channelHost,
  key: 'extraChannel',
  entryId: 'feat',
  value: 2,
  pool: {
    key: 'extraChannel',
    amount: 2,
    targets: [
      { key: channelHost.key, name: 'Channel Energy' },
      { key: 'school', name: 'School' },
    ],
  },
};

test.each([0, 1, 2])(
  'with space for %i shared rows the pool stays active at the tracking limit',
  (room) => {
    const saved = {
      rows: [
        { key: 'daily:1:grant', value: 11 },
        { key: 'daily:pool:extraChannel:school', value: 1 },
      ],
    };
    const { container, queryAllByText } = openEditor(
      [channelHost, mixedChannel],
      saved,
      299 - room,
    );
    expect(queryAllByText(/Only the first 300/)).toHaveLength(
      room === 2 ? 0 : 1,
    );
    expect(container).not.toHaveTextContent('extra counter is inactive');
    expect(container).toHaveTextContent('2 over the daily allowance');
    expect(container).toHaveTextContent(
      'This balance covers only this ability’s own uses. Spending here leaves shared extras unchanged.',
    );
    expect(queryAllByText(/1 of 2 left across all abilities/)).toHaveLength(
      room,
    );
    expect(
      queryAllByText('Only spending recorded as extras reduces this pool.'),
    ).toHaveLength(room);
    expect(
      queryAllByText(
        /1 spent on abilities outside this list still counts against this pool/,
      ),
    ).toHaveLength(room === 1 ? 1 : 0);
    expect(
      queryAllByText(
        'Extra Channel · 1 use spent. Counters omitted at the 300-resource limit.',
      ),
    ).toHaveLength(room === 0 ? 1 : 0);
  },
);

test('a limited Paladin row still counts spending on the omitted channel', () => {
  const paladin = {
    key: 'pf1/tHObxrPeyhimmz9V',
    name: 'Channel Positive Energy',
    limit: 1,
  };
  const pool = {
    ...mixedChannel.pool!,
    targets: [paladin, { key: channelHost.key, name: 'Channel Energy' }],
  };
  const { container } = openEditor(
    [channelHost, { ...mixedChannel, pool }],
    { rows: [{ key: 'daily:pool:extraChannel:' + channelHost.key, value: 1 }] },
    298,
  );
  expect(container).toHaveTextContent(
    'Extra Paladin channels · up to 1 of 1 left · shared grant of 2',
  );
  expect(container).toHaveTextContent(
    '1 spent on abilities outside this list still counts against this pool.',
  );
  expect(container).toHaveTextContent('Check a split with your GM.');
  expect(container).not.toHaveTextContent('Counters omitted');
});

test('a lone host at row 300 already includes both saved extras', () => {
  const pool = {
    ...mixedChannel.pool!,
    targets: [{ key: channelHost.key, name: 'Channel Energy' }],
  };
  const { container } = openEditor(
    [{ ...channelHost, value: 11, pool }],
    {
      rows: [
        { key: 'daily:1:grant', value: 9 },
        { key: 'daily:pool:extraChannel:' + channelHost.key, value: 1 },
        { key: 'daily:pool:extraChannel:school', value: 1 },
      ],
    },
    299,
  );
  expect(container).toHaveTextContent('0 of 11 left');
  expect(container).toHaveTextContent(
    'Recorded spending · 9 base · 1 extra · 1 spent on abilities outside this list still counts against this allowance.',
  );
  expect(container).not.toHaveTextContent(
    /Counters omitted|extra counter is inactive/,
  );
});

test.each([
  [-2, '0 of 0'],
  [-1, 'up to 1 of 1'],
] as const)(
  'the last row respects a Cleric base of %i and the omitted destination',
  (sum, left) => {
    const { container } = openEditor(
      [{ ...channelHost, value: 0, floor: { sum } }, mixedChannel],
      { rows: [{ key: 'daily:pool:extraChannel:school', value: 1 }] },
      298,
    );
    expect(container).toHaveTextContent(
      'Extra Cleric channels · ' + left + ' left · shared grant of 2',
    );
    expect(container).toHaveTextContent(
      '1 spent on abilities outside this list still counts against this pool.',
    );
    expect(container).toHaveTextContent('Check a split with your GM.');
    expect(container).not.toHaveTextContent(
      /Counters omitted|extra counter is inactive/,
    );
  },
);

const rageTargets = [
  { key: 'classFeat_rage', name: 'Rage' },
  { key: 'classFeat_bloodrage', name: 'Bloodrage' },
];

test.each(rageTargets)(
  'a lone $name at row 300 includes its hidden spend',
  (target) => {
    const { container } = openEditor(
      [
        {
          ...channelHost,
          key: target.key,
          unit: 'rounds',
          value: 18,
          sources: [{ entryId: 'grant', name: target.name }],
          pool: { key: 'extraRage', amount: 6, targets: [target] },
        },
      ],
      {
        rows: [
          { key: 'daily:1:grant', value: 12 },
          { key: 'daily:pool:extraRage:' + target.key, value: 1 },
        ],
      },
      299,
    );
    expect(container).toHaveTextContent(target.name + ' · rounds');
    expect(container).toHaveTextContent('5 of 18 left');
    expect(container).toHaveTextContent(
      'Recorded spending · 12 base · 1 extra',
    );
    expect(container).not.toHaveTextContent(
      /Counters omitted|extra counter is inactive/,
    );
  },
);

test('two omitted pools keep separate sums through save, reload, discard and rest', async () => {
  const hosts: DailyMaximum[] = rageTargets.map(({ key, name }) => ({
    ...channelHost,
    entryId: key,
    key,
    unit: 'rounds',
    value: 12,
    sources: [{ entryId: key, name }],
  }));
  const maxima: DailyMaximum[] = [
    ...hosts,
    channelHost,
    mixedChannel,
    {
      ...mixedChannel,
      unit: 'rounds',
      key: 'extraRage',
      value: 6,
      pool: { key: 'extraRage', amount: 6, targets: rageTargets },
    },
  ];
  const saved = {
    rows: [
      ...rageTargets.map(({ key }, i) => ({
        key: 'daily:pool:extraRage:' + key,
        value: i + 1,
      })),
      ...mixedChannel.pool!.targets.map(({ key }) => ({
        key: 'daily:pool:extraChannel:' + key,
        value: 1,
      })),
    ],
  };
  const first = openEditor(maxima, saved, 300);
  function notices(view: ReturnType<typeof openEditor>, count: number) {
    for (const text of ['Extra Rage · 3 rounds', 'Extra Channel · 2 uses']) {
      expect(
        view.queryAllByText(
          text + ' spent. Counters omitted at the 300-resource limit.',
        ),
      ).toHaveLength(count);
    }
    expect(view.queryAllByText(/Counters omitted/)).toHaveLength(2 * count);
  }
  notices(first, 1);
  fireEvent.click(first.getByText('Save tracking'));
  await waitFor(() => expect(first.save).toHaveBeenCalledWith(saved));
  first.unmount();
  const next = openEditor(maxima, first.save.mock.calls[0]![0], 300);
  notices(next, 1);
  fireEvent.click(next.getByText('Restore daily uses'));
  notices(next, 0);
  fireEvent.click(next.getByText('Discard edits'));
  notices(next, 1);
  fireEvent.click(next.getByText('Restore daily uses'));
  fireEvent.click(next.getByText('Save tracking'));
  await waitFor(() => expect(next.save).toHaveBeenCalledWith({ rows: [] }));
  next.unmount();
  const empty = openEditor(maxima, next.save.mock.calls[0]![0], 300);
  notices(empty, 0);
  expect(empty.container).not.toHaveTextContent(/inactive|unresolved/);
  empty.unmount();
  const removed = openEditor(hosts, saved, 300);
  expect(
    removed.getByText(
      'Extra Rage · 3 rounds spent. The extra counter is inactive. Excluded from current allowances.',
    ),
  ).toBeVisible();
  notices(removed, 0);
}, 15000);

function unresolvedChannel(unresolved: 'grant' | 'feat') {
  const key = channelHost.key;
  const common = { choice: null, readsChoice: false };
  return resolveDailyMaxima({
    activeEntries: [
      {
        ...common,
        sheetEntryId: 'grant',
        source: 'grant',
        name: 'Channel Energy',
        ruleValues: [{ kind: 'dailyMaximum', amount: 9, key, unit: 'uses' }],
      },
      {
        ...common,
        sheetEntryId: 'feat',
        source: 'feat',
        name: 'Extra Channel',
        ruleValues: [
          {
            kind: 'dailyMaximumIncrease',
            amount: 2,
            oncePerSource: true,
            key,
            shared: 'extraChannel',
          },
        ],
      },
    ],
    rows: () => [],
    suppressed: () => false,
    warnChoice: () => undefined,
    evaluate: (entry) =>
      entry.sheetEntryId === unresolved
        ? { kind: 'unresolved' }
        : { kind: 'value', value: entry.sheetEntryId === 'feat' ? 2 : 9 },
  });
}

test('an unresolved increase leaves the destination allowance unknown', () => {
  const maxima = unresolvedChannel('feat');
  expect(maxima[0]?.pool).toBeUndefined();
  expect(maxima[0]?.sources.map((source) => source.name)).toContain(
    'Extra Channel',
  );
  const current = tracking(
    trackingSheet(maxima, {
      rows: [{ key: 'daily:pool:extraChannel:' + channelHost.key, value: 1 }],
    }),
  );
  expect(current.notices).toMatchObject([
    { name: 'Extra Channel', spent: 1, unit: 'uses', reason: 'unresolved' },
  ]);
});

test('Restore stages a notice-only rest and only Save clears the unresolved spend', async () => {
  const key = channelHost.key;
  const maxima = unresolvedChannel('grant');
  expect(maxima).toMatchObject([
    { key, value: null, pool: { key: 'extraChannel', amount: 2 } },
  ]);
  const saved = { rows: [{ key: 'daily:pool:extraChannel:' + key, value: 1 }] };
  const current = trackingSheet(maxima, saved);
  expect(tracking(current).resources).toEqual([]);
  const view = renderSheet(current);
  fireEvent.click(screen.getByRole('button', { name: 'Resources' }));
  const editor = screen.getByRole('form', { name: 'Track daily use' });
  const note =
    'Extra Channel · 1 use spent. The daily allowance is unresolved.';
  expect(within(editor).getByText(note)).toBeVisible();
  expect(editor).not.toHaveTextContent(
    /left|extra counter is inactive|Only the first/,
  );
  expect(within(editor).queryByRole('spinbutton')).toBeNull();
  const save = within(editor).getByText('Save tracking');
  fireEvent.click(save);
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(lastCall().name).toBe('characterSheet:savePlay');
  expect(lastCall().args).toMatchObject({ expectedRevision: 1, data: saved });
  await act(async () => lastCall().resolve(null));
  const restore = within(editor).getByRole('button', {
    name: 'Restore daily uses',
  });
  fireEvent.click(restore);
  expect(calls).toHaveLength(1);
  expect(screen.getByText('Unsaved tracking changes')).toBeVisible();
  expect(screen.queryByText(note)).toBeNull();
  fireEvent.click(within(editor).getByText('Discard edits'));
  expect(screen.getByText(note)).toBeVisible();
  expect(screen.queryByText('Unsaved tracking changes')).toBeNull();
  fireEvent.click(restore);
  fireEvent.click(save);
  await waitFor(() => expect(calls).toHaveLength(2));
  expect(lastCall().args).toMatchObject({
    expectedRevision: 1,
    data: { rows: [] },
  });
  await act(async () => lastCall().resolve(null));
  view.unmount();
  renderSheet(trackingSheet(maxima, { rows: [] }));
  fireEvent.click(screen.getByRole('button', { name: 'Resources' }));
  expect(screen.queryByText(note)).toBeNull();
  expect(
    screen.queryByRole('button', { name: /^Rest$|Restore daily uses/ }),
  ).toBeNull();
});

const unresolvedRage: DailyMaximum = {
  ...channelHost,
  key: 'classFeat_rage',
  unit: 'rounds',
  value: null,
  sources: [{ entryId: 'grant', name: 'Rage' }],
};

test.each([
  {
    label: 'an inactive counter',
    maxima: [],
    key: 'daily:pool:extraRage:classFeat_rage',
    notice: /Extra Rage · 2 rounds spent. The extra counter is inactive/,
  },
  {
    label: 'an unresolved base',
    maxima: [unresolvedRage],
    key: 'daily:1:grant',
    notice: /Rage · 2 rounds spent. The daily allowance is unresolved/,
  },
])(
  'Rest reaches $label and keeps maintenance and remote changes protected',
  ({ key, maxima, notice }) => {
    const sheetWithSpend = (value: number) =>
      trackingSheet(maxima, { rows: [{ key, value }] });
    const current = sheetWithSpend(1);
    maintenance.mockReturnValue({
      kind: 'maintenance',
      readOnly: true,
      message: 'Editing paused.',
    });
    const view = renderSheet(current);
    fireEvent.click(screen.getByRole('button', { name: 'Rest' }));
    const restore = screen.getByRole('button', { name: 'Restore daily uses' });
    expect(restore).toBeDisabled();
    maintenance.mockReturnValue({
      kind: 'ready',
      readOnly: false,
      message: '',
    });
    view.show(current);
    fireEvent.click(restore);
    view.show(sheetWithSpend(2));
    expect(screen.getByText(/Tracking changed elsewhere/)).toBeVisible();
    expect(screen.getByText('Save tracking')).toBeDisabled();
    fireEvent.click(screen.getByText('Load latest values'));
    expect(screen.getByText(notice)).toBeVisible();
    expect(calls).toEqual([]);
  },
);

test('only hidden spending on the exact unresolved entry and rule gets a notice', () => {
  const saved = {
    rows: [
      { key: 'daily:0:grant', value: 4 },
      { key: 'daily:1:other', value: 2 },
      { key: 'daily:1:grant', value: 0 },
    ],
  };
  const host = unresolvedRage;
  expect(tracking(trackingSheet([host], saved)).canRest).toBe(false);
  saved.rows[2]!.value = 3;
  const current = tracking(trackingSheet([host, host], saved));
  expect(current.notices).toMatchObject([
    { name: 'Rage', spent: 3, unit: 'rounds', reason: 'unresolved' },
  ]);
  const visible = tracking(
    trackingSheet([host, { ...host, value: 12 }], saved),
  );
  expect(visible.resources).toHaveLength(1);
  expect(visible.notices).toEqual([]);
  expect(tracking(trackingSheet([], saved)).canRest).toBe(false);
});

test.each(rageTargets)(
  'an unknown $name allowance explains only its own extra destination',
  ({ key }) => {
    const host = {
      ...unresolvedRage,
      key,
      sources: [{ entryId: 'grant', name: 'Custom ability' }],
    };
    const saved = { rows: [{ key: 'daily:pool:extraRage:' + key, value: 1 }] };
    const notices = (...maxima: DailyMaximum[]) =>
      tracking(trackingSheet(maxima, saved)).notices;
    expect(notices(host)).toMatchObject([
      { name: 'Extra Rage', spent: 1, reason: 'unresolved' },
    ]);
    expect(notices({ ...host, key: 'other' })).toMatchObject([
      { reason: 'inactive' },
    ]);
    expect(notices({ ...host, unit: 'uses' })).toMatchObject([
      { reason: 'inactive' },
    ]);
    expect(
      notices(host, { ...host, entryId: 'other', value: 12 }),
    ).toMatchObject([{ reason: 'inactive' }]);
    const known = tracking(trackingSheet([{ ...host, value: 12 }], saved));
    expect(known.notices).toEqual([]);
    expect(known.resources[0]?.inactiveExtra?.value).toBe(1);
  },
);

test('a missing destination cannot inherit another ability’s unknown allowance', () => {
  const saved = {
    rows: [
      { key: 'daily:pool:extraRage:classFeat_rage', value: 1 },
      { key: 'daily:pool:extraRage:classFeat_bloodrage', value: 2 },
    ],
  };
  const current = tracking(trackingSheet([unresolvedRage], saved));
  expect(current.notices).toMatchObject([
    { spent: 1, reason: 'unresolved' },
    { spent: 2, reason: 'inactive' },
  ]);
  expect(saveValues(playForm(current.resources, saved), saved)).toEqual(saved);
});

test('Rest focuses Restore and stages an unresolved base spend without changing other records', async () => {
  const effect = { key: 'effect:1', label: 'Haste', value: 3 };
  const stock = { key: 'stock:1', value: 4 };
  const spell = { key: 'spell:1:2', label: 'Shield', value: 1 };
  const saved = {
    paperHitDice: 7,
    rows: [effect, { key: 'daily:1:grant', value: 3 }, spell, stock],
  };
  const pending = new Set<PendingEdit>();
  snapshot = trackingSheet([unresolvedRage], saved);
  render(
    <PendingEdits.Provider value={pending}>{page()}</PendingEdits.Provider>,
  );
  const rest = screen.getByRole('button', { name: 'Rest' });
  rest.focus();
  fireEvent.click(rest);
  const restore = await screen.findByRole('button', {
    name: 'Restore daily uses',
  });
  await waitFor(() => expect(restore).toHaveFocus());
  const note = 'Rage · 3 rounds spent. The daily allowance is unresolved.';
  expect(screen.getByText(note)).toBeVisible();
  expect(pending.size).toBe(0);
  fireEvent.click(restore);
  expect([...pending]).toEqual([
    { label: 'daily tracking', save: expect.any(Function) },
  ]);
  expect(screen.queryByText(note)).toBeNull();
  fireEvent.click(screen.getByText('Discard edits'));
  expect(pending.size).toBe(0);
  expect(screen.getByText(note)).toBeVisible();
  expect(calls).toEqual([]);
  fireEvent.click(restore);
  fireEvent.click(screen.getByText('Save tracking'));
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(lastCall().args.data).toEqual({
    paperHitDice: 7,
    rows: [effect, { ...spell, value: 0 }, stock],
  });
  await act(async () => lastCall().resolve(null));
  expect(pending.size).toBe(0);
});

test('the editor discloses base and extra spending separately before restoring both', async () => {
  const maxima = unresolvedChannel('grant');
  const saved = {
    rows: [
      { key: 'daily:0:grant', value: 3 },
      { key: 'daily:pool:extraChannel:' + channelHost.key, value: 1 },
    ],
  };
  renderSheet(trackingSheet(maxima, saved));
  fireEvent.click(screen.getByRole('button', { name: 'Resources' }));
  const editor = screen.getByRole('form', { name: 'Track daily use' });
  const check = () => {
    for (const text of ['Channel Energy · 3 uses', 'Extra Channel · 1 use']) {
      expect(
        within(editor).getByText(
          text + ' spent. The daily allowance is unresolved.',
        ),
      ).toBeVisible();
    }
    expect(editor).not.toHaveTextContent(/left|inactive/);
  };
  check();
  fireEvent.click(screen.getByText('Save tracking'));
  await waitFor(() => expect(calls).toHaveLength(1));
  expect(lastCall().args.data).toEqual(saved);
  await act(async () => lastCall().resolve(null));
  fireEvent.click(screen.getByText('Restore daily uses'));
  expect(editor).not.toHaveTextContent(/allowance is unresolved/);
  fireEvent.click(screen.getByText('Discard edits'));
  check();
  fireEvent.click(screen.getByText('Restore daily uses'));
  fireEvent.click(screen.getByText('Save tracking'));
  await waitFor(() => expect(calls).toHaveLength(2));
  expect(lastCall().args.data).toEqual({ rows: [] });
  await act(async () => lastCall().resolve(null));
});
