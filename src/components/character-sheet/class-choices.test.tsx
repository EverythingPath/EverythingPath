import type { Id } from '@convex/_generated/dataModel';
import { representativeArchetypeCatalog } from '@convex/lib/representativeArchetypeCatalog';
import { representativeClassFeatureSchedules } from '@convex/lib/representativeClassCatalog';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { FunctionReference } from 'convex/server';
import { Component, type ReactNode } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import type { MigrationMaintenance } from '../use-initial-migration-maintenance';
import * as archetypeViewModel from './archetype-choices-view-model';
import {
  answerCatalogChoices,
  catalogChoicesServer,
  resetCatalogChoicesServer,
} from './catalog-choices-test-fixture';
import { characterSheetNames } from './character-sheet-api-test-fixture';
import {
  CharacterSheetBlocks,
  sheetCatalogAnswer,
} from './character-sheet-blocks-test-fixture';
import * as classViewModel from './class-choices-view-model';
import {
  buildSheet,
  calculateFixtureSheetProjections,
  characterId,
  emptyOwnerCandidates,
  isClassCatalogEntry,
  seededClassDefinitions,
  type Level,
} from './character-sheet-test-fixture';
import {
  campaignFighter,
  fighterVersionSheet,
} from './class-version-test-fixture';
import { retiredChoiceReason } from './retired-catalog-choices';
import type * as CatalogChoices from './use-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';

// The Class Levels and Archetype blocks load their own catalog choices
// (kind-choices-classes-screen, PRD #251;
// docs/catalog-kind-pickers-ui-contract.md, "Classes and archetypes"): one
// class question for the sheet, one Archetype question for the block and a
// switch target's class features by ID, each with its loading line,
// another release's answer, failure with Try again, empty line and
// maintenance; the same cards as the sheet's catalog list gave; the two
// rules; and where focus goes. `catalogChoicesServer` plays the server and
// the client (`useFakeConvex`).

type Call = { name: string; args: Record<string, unknown> };
let calls: Call[] = [];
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
  useMutation: (mutation: FunctionReference<'mutation'>) => {
    const name = nameOf(mutation);
    return (args: Record<string, unknown>) => {
      calls.push({ name, args });
      return new Promise(() => undefined);
    };
  },
  useConvex: (await import('./catalog-choices-test-fixture')).useFakeConvex,
}));
vi.mock(
  '../ui/select',
  () => import('../weekly-draft-workspace/native-select-test-double'),
);
// A field the screen does not know, which the hook's state may carry; and
// the view models watched, to see the state they are given.
const unknownField = vi.hoisted(() => ({ value: undefined as unknown }));
// Every state object the hook returned, to tell the hook's own objects from
// copies.
const hookStates = vi.hoisted(() => ({ returned: new Set<unknown>() }));
vi.mock('./use-catalog-choices', async (importOriginal) => {
  const actual = await importOriginal<typeof CatalogChoices>();
  const useCatalogChoices = (
    input: Parameters<typeof actual.useCatalogChoices>[0],
  ) => {
    const state = actual.useCatalogChoices(input);
    const returned =
      unknownField.value === undefined
        ? state
        : { ...state, unknownField: unknownField.value };
    hookStates.returned.add(returned);
    return returned;
  };
  return {
    ...actual,
    useCatalogChoices: useCatalogChoices as typeof actual.useCatalogChoices,
  };
});
vi.mock('./class-choices-view-model', async (importOriginal) => {
  const actual = await importOriginal<typeof classViewModel>();
  return {
    ...actual,
    buildClassChoicesView: vi.fn(actual.buildClassChoicesView),
    buildClassSwitchPreview: vi.fn(actual.buildClassSwitchPreview),
  };
});
vi.mock('./archetype-choices-view-model', async (importOriginal) => {
  const actual = await importOriginal<typeof archetypeViewModel>();
  return {
    ...actual,
    buildArchetypeChoicesView: vi.fn(actual.buildArchetypeChoicesView),
  };
});

const message = 'Editing is paused for maintenance.';
beforeEach(() => {
  resetCatalogChoicesServer();
  unknownField.value = undefined;
  hookStates.returned.clear();
  calls = [];
  maintenance.mockReturnValue({ kind: 'ready', readOnly: false, message: '' });
});

type Definition = CharacterSheetSnapshot['catalogEntries'][number];
type Entry = CharacterSheetSnapshot['entries'][number];
const releaseNumber = 3;
const scope = { organizationId: 'org', characterId };
const classArgs = { ...scope, kind: 'class' };
const archetypeArgs = { ...scope, kind: 'archetype' };

/** The sheet as read once the list has left it: its rows and its release. */
function released(sheet: CharacterSheetSnapshot, release = releaseNumber) {
  return {
    ...sheet,
    catalogView: { releaseNumber: release, heldDefinitionIds: [] },
  } as unknown as CharacterSheetSnapshot;
}
const isClass = (definition: Definition) => definition.detail.kind === 'class';

/**
 * Fighter levels; the sheet holds the Fighter alone, and the class list
 * offers every representative class.
 */
function fighterSheet(
  levels: Level[] = [{ id: 'a', hp: 10, classId: 'fighter' }],
) {
  const base = buildSheet({ levels, hasClasses: true });
  const classes = base.catalogEntries.filter(isClass);
  const sheet = released({
    ...base,
    catalogEntries: base.catalogEntries.filter(
      (entry) => !isClass(entry) || entry._id === 'fighter',
    ),
  });
  return { sheet, classes };
}

/** The server's class answer, or its refusal. */
function answerClasses(
  definitions: readonly Definition[] | Error,
  { release = releaseNumber, held = [] as string[] } = {},
) {
  answerCatalogChoices(
    'byKind',
    classArgs,
    definitions instanceof Error
      ? definitions
      : { releaseNumber: release, definitions, heldDefinitionIds: held },
  );
}
function answerArchetypes(
  definitions: readonly Definition[] | Error,
  { held = [] as string[] } = {},
) {
  answerCatalogChoices(
    'byKind',
    archetypeArgs,
    definitions instanceof Error
      ? definitions
      : { releaseNumber, definitions, heldDefinitionIds: held },
  );
}

type Blocks = Parameters<typeof CharacterSheetBlocks>[0]['blocks'];
function renderBlocks(
  initial: CharacterSheetSnapshot,
  blocks: Blocks = ['levels', 'archetypes'],
) {
  snapshot = initial;
  const page = () => (
    <RouteErrorPage>
      <CharacterSheetBlocks blocks={blocks} />
    </RouteErrorPage>
  );
  const view = render(page());
  return {
    show(next: CharacterSheetSnapshot) {
      snapshot = next;
      view.rerender(page());
    },
  };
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

const levelsRegion = () =>
  within(screen.getByRole('region', { name: 'Class Levels' }));
const row = (level: number) =>
  within(screen.getByRole('listitem', { name: `Level ${level}` }));
const classField = (level: number) =>
  row(level).getByRole('combobox', { name: `Class at level ${level}` });
const nextField = () =>
  screen.getByRole('combobox', { name: 'Class for the next level' });
const panel = () => within(screen.getByRole('dialog'));
const rulesUsed = () =>
  levelsRegion().queryByRole('button', { name: /^Rules used: / });
const classAsks = () =>
  catalogChoicesServer.asks.filter(
    (ask) => 'kind' in ask.args && ask.args.kind === 'class',
  );
const idAsks = () =>
  catalogChoicesServer.asks.filter((ask) => ask.name === 'byIds');
/** Each card's name in the open class panel, in order, Unspecified first. */
const cardNames = () =>
  panel()
    .getAllByRole('radio')
    .map(
      (card) =>
        document.getElementById(card.getAttribute('aria-labelledby') ?? '')
          ?.textContent,
    );

test('the class panel shows Loading classes… until the class list arrives, then the cards, and Unspecified stays choosable', () => {
  const { sheet, classes } = fighterSheet();
  renderBlocks(sheet, ['levels']);
  fireEvent.click(nextField());
  expect(panel().getByText('Loading classes…')).toHaveAttribute(
    'role',
    'status',
  );
  expect(cardNames()).toEqual(['Unspecified']);
  expect(panel().getByRole('radio', { name: 'Unspecified' })).toBeEnabled();
  answerClasses(classes);
  expect(panel().queryByText('Loading classes…')).toBeNull();
  expect(cardNames()).toEqual(
    expect.arrayContaining(['Unspecified', 'Fighter', 'Rogue', 'Wizard']),
  );
  fireEvent.click(panel().getByRole('radio', { name: 'Unspecified' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(nextField()).toHaveTextContent('Unspecified');
});

test('Rules used shows once the class list arrives, never before', () => {
  const sheet = released(fighterVersionSheet());
  renderBlocks(sheet, ['levels']);
  expect(rulesUsed()).toBeNull();
  answerClasses(sheet.catalogEntries.filter(isClass));
  expect(rulesUsed()).toHaveTextContent('Rules used: Fighter');
});

test("one class question serves the rows, the panels, Rules used and the Archetypes; none while no level is shown, unless the next level's class panel is open", () => {
  // No level: nothing is asked for classes until the next level's panel
  // opens, which asks; closing it drops the question.
  const { sheet: empty, classes } = fighterSheet([]);
  const view = renderBlocks(empty);
  expect(classAsks()).toEqual([]);
  fireEvent.click(nextField());
  expect(classAsks()).toEqual([{ name: 'byKind', args: classArgs }]);
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(
    [...catalogChoicesServer.subscribers.keys()].some((token) =>
      token.includes('"class"'),
    ),
  ).toBe(false);
  // Two Fighter levels with a campaign copy: one question for everything.
  resetCatalogChoicesServer();
  const sheet = released(fighterVersionSheet());
  view.show(sheet);
  answerClasses(sheet.catalogEntries.filter(isClass));
  answerArchetypes([]);
  fireEvent.click(classField(1));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  fireEvent.click(classField(2));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  fireEvent.click(nextField());
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  const rules = rulesUsed();
  if (!rules) throw new Error('Expected Rules used');
  fireEvent.click(rules);
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(screen.getByRole('group', { name: 'Fighter' })).toBeVisible();
  expect(classAsks()).toEqual([{ name: 'byKind', args: classArgs }]);
  expect(classes.length).toBeGreaterThan(1);
});

test('a class panel drops a list from another release and keeps Loading classes…', () => {
  const { sheet, classes } = fighterSheet();
  renderBlocks(sheet, ['levels']);
  fireEvent.click(classField(1));
  answerClasses(classes, { release: releaseNumber - 1 });
  expect(panel().getByText('Loading classes…')).toBeVisible();
  expect(cardNames()).toEqual(['Unspecified']);
});

test('a failed class list reads "Classes could not be loaded." in the panel and Try again asks again', () => {
  const { sheet, classes } = fighterSheet();
  renderBlocks(sheet, ['levels']);
  fireEvent.click(classField(1));
  answerClasses(new Error('Too many rows'));
  const alert = panel().getByRole('alert');
  expect(alert).toHaveTextContent('Classes could not be loaded.');
  expect(alert).not.toHaveTextContent('Too many rows');
  expect(panel().getByRole('radio', { name: 'Unspecified' })).toBeEnabled();
  expect(screen.queryByText('The route’s error page')).toBeNull();
  fireEvent.click(panel().getByRole('button', { name: 'Try again' }));
  expect(classAsks()).toHaveLength(2);
  expect(panel().getByText('Loading classes…')).toBeVisible();
  answerClasses(classes);
  expect(cardNames()).toContain('Wizard');
});

test('a class panel with no classes on offer reads No classes available.', () => {
  // A level with no class on a sheet that holds no class.
  renderBlocks(released(buildSheet({ levels: [{ id: 'a', hp: null }] })), [
    'levels',
  ]);
  fireEvent.click(classField(1));
  answerClasses([]);
  expect(panel().getByText('No classes available.')).toHaveAttribute(
    'role',
    'status',
  );
  expect(cardNames()).toEqual(['Unspecified']);
});

test('under maintenance the class fields and Rules used show, do not open, and are described by the reason; nothing is asked for class features', () => {
  maintenance.mockReturnValue({ kind: 'maintenance', readOnly: true, message });
  const sheet = released(fighterVersionSheet());
  renderBlocks(sheet, ['levels']);
  answerClasses(sheet.catalogEntries.filter(isClass));
  for (const field of [classField(1), classField(2), nextField()]) {
    expect(field).toBeDisabled();
    expect(field).toHaveAccessibleDescription(message);
    fireEvent.click(field);
    expect(screen.queryByRole('dialog')).toBeNull();
  }
  const rules = rulesUsed();
  expect(rules).toHaveTextContent('Rules used: Fighter');
  expect(rules).toBeDisabled();
  expect(rules).toHaveAccessibleDescription(
    `Change all Fighter levels ${message}`,
  );
  if (rules) fireEvent.click(rules);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(idAsks()).toEqual([]);
});

test("the class panel's cards and the retired mark are those the sheet's catalog list gave, in the answer's order as byKind gives it, a Character's own classes in creation order within each range", () => {
  const { sheet, classes } = fighterSheet();
  const fighter = classes.find((entry) => entry._id === 'fighter');
  if (!fighter || !isClassCatalogEntry(fighter))
    throw new Error('Missing the Fighter');
  // A retired Prestige Class the shared catalog still holds, created
  // before every row of the Character's.
  const retired = {
    ...fighter,
    _id: 'retired-prestige' as Id<'catalogEntry'>,
    _creationTime: 1,
    scope: 'global',
    characterId: undefined,
    name: 'Retired example',
    ruleIdentity: 'retired-example',
    detail: { ...fighter.detail, classKind: 'prestige' as const },
  } as Definition;
  // Two more of the Character's own classes, created after the fixture's
  // (created at 3), which the sheet holds newest first.
  const own = (id: string, name: string, created: number) =>
    ({
      ...fighter,
      _id: id as Id<'catalogEntry'>,
      _creationTime: created,
      name,
      ruleIdentity: id,
    }) as Definition;
  const older = own('homebrew-older', 'Older homebrew', 100);
  const newer = own('homebrew-newer', 'Newer homebrew', 101);
  const held = [retired._id];
  const holding = {
    ...sheet,
    catalogEntries: [newer, older, ...sheet.catalogEntries],
  };
  renderBlocks(holding, ['levels']);
  fireEvent.click(nextField());
  // byKind: all of the Character's own rows first, in creation order, then
  // the shared catalog's.
  answerClasses([...classes, older, newer, retired], { held });
  expect(cardNames()).toEqual([
    'Unspecified',
    'Fighter',
    'Wizard',
    'Rogue',
    'Cleric',
    'Sorcerer',
    'Alchemist',
    'Witch',
    'Older homebrew',
    'Newer homebrew',
    'Retired example',
  ]);
  const card = panel().getByRole('radio', { name: 'Retired example' });
  expect(card).toBeDisabled();
  expect(card).toHaveAccessibleDescription(
    expect.stringContaining(retiredChoiceReason),
  );
});

/**
 * Two Monk levels with a note on Evasion; the sheet holds the Monk and its
 * features, and the class list offers the Unchained Monk, whose features
 * the sheet does not hold.
 */
function monkSheet() {
  const base = buildSheet({
    levels: [
      { id: 'a', hp: 8, classId: 'fighter' },
      { id: 'b', hp: 6, classId: 'fighter' },
    ],
  });
  const global = (definitions: ReturnType<typeof seededClassDefinitions>) =>
    definitions.map(
      (definition) => ({ ...definition, scope: 'global' }) as Definition,
    );
  const monk = global(seededClassDefinitions(['monk']));
  // Pathfinder Unchained p. 14: the Unchained Monk and its features.
  const [target, ...targetFeatures] = global(
    seededClassDefinitions(['unchained-monk']),
  );
  if (!target) throw new Error('Missing the Unchained Monk');
  const evasion = {
    _id: 'evasion-note',
    _creationTime: 60,
    characterId,
    kind: 'classFeature',
    active: true,
    catalogEntryId: 'monk-evasion',
    grantKey: { source: 'monk', classLevel: 2, entry: 'monk-evasion' },
    notes: 'Light armor only',
    state: { kind: 'classFeature' },
  } as unknown as Entry;
  const entries = [
    ...base.entries.map((entry) =>
      entry.kind === 'classLevel'
        ? ({
            ...entry,
            state: { ...entry.state, classEntryId: 'monk' },
          } as Entry)
        : entry,
    ),
    evasion,
  ];
  const catalogEntries = [...base.catalogEntries, ...monk];
  const calculated = calculateFixtureSheetProjections({
    characterKind: 'pc',
    entries,
    catalogEntries,
  });
  const sheet = released({
    ...base,
    entries,
    catalogEntries,
    calculated: calculated.current,
    permanentCalculated: calculated.permanent,
  });
  return {
    sheet,
    classes: [...catalogEntries.filter(isClass), target],
    targetFeatures,
  };
}
/** The Unchained Monk's features by ID, as `byIds` answers them. */
function answerFeatures(definitions: readonly Definition[] | Error) {
  const ask = idAsks().at(-1);
  if (!ask) throw new Error('Expected a class features question');
  answerCatalogChoices(
    'byIds',
    ask.args,
    definitions instanceof Error
      ? definitions
      : {
          releaseNumber,
          definitions,
          heldDefinitionIds: [],
          missingIds: [],
        },
  );
}
function openMonkRules() {
  const { sheet, classes, targetFeatures } = monkSheet();
  renderBlocks(sheet, ['levels']);
  answerClasses(classes);
  const rules = rulesUsed();
  if (!rules) throw new Error('Expected Rules used');
  fireEvent.click(rules);
  fireEvent.click(panel().getByRole('radio', { name: /Unchained/ }));
  return { targetFeatures };
}
const switchAll = () => panel().queryByRole('button', { name: /^Switch all / });

test("a switch preview reads Loading class features… until the target's features arrive, then what the switch changes", () => {
  const { targetFeatures } = openMonkRules();
  expect(idAsks()).toHaveLength(1);
  expect(panel().getByText('Loading class features…')).toHaveAttribute(
    'role',
    'status',
  );
  expect(switchAll()).toBeNull();
  answerFeatures(targetFeatures);
  expect(panel().queryByText('Loading class features…')).toBeNull();
  // With the Unchained Monk's features Evasion carries on, so nothing stops
  // counting.
  expect(panel().queryByText('Stops counting')).toBeNull();
  expect(panel().getByText('Changes')).toBeVisible();
  expect(switchAll()).toBeEnabled();
});

test('a failed switch preview reads "Class features could not be loaded." and Try again asks again', () => {
  const { targetFeatures } = openMonkRules();
  answerFeatures(new Error('Refused'));
  expect(panel().getByRole('alert')).toHaveTextContent(
    'Class features could not be loaded.',
  );
  expect(switchAll()).toBeNull();
  fireEvent.click(panel().getByRole('button', { name: 'Try again' }));
  expect(idAsks()).toHaveLength(2);
  expect(panel().getByText('Loading class features…')).toBeVisible();
  answerFeatures(targetFeatures);
  expect(switchAll()).toBeEnabled();
});

test('a switch to a copy whose class features the sheet holds asks for no class features', () => {
  const sheet = released(fighterVersionSheet());
  renderBlocks(sheet, ['levels']);
  answerClasses(sheet.catalogEntries.filter(isClass));
  const rules = rulesUsed();
  if (!rules) throw new Error('Expected Rules used');
  fireEvent.click(rules);
  fireEvent.click(panel().getByRole('radio', { name: 'Fighter (campaign)' }));
  expect(panel().queryByText('Loading class features…')).toBeNull();
  expect(switchAll()).toBeEnabled();
  expect(idAsks()).toEqual([]);
  expect(campaignFighter.id).toBe('fighter-campaign');
});

/**
 * Five Fighter levels; the sheet holds the Archer with its Selection when
 * `isArcherSelected`, and the Archetype list offers the Archer and a second
 * Fighter Archetype.
 */
function archerSheet({ isArcherSelected = true } = {}) {
  const base = buildSheet({
    levels: Array.from({ length: 5 }, (_, index) => ({
      id: `level-${index + 1}`,
      hp: 10,
      classId: 'fighter' as const,
    })),
  });
  const withSchedule = base.catalogEntries.map((entry) =>
    entry._id === 'fighter' && entry.detail.kind === 'class'
      ? ({
          ...entry,
          detail: {
            ...entry.detail,
            featuresByLevel: representativeClassFeatureSchedules.fighter,
          },
        } as Definition)
      : entry,
  );
  const seeds = representativeArchetypeCatalog.map(
    (seed) =>
      ({
        ...seed,
        _creationTime: 7,
        scope: 'global',
        stacksWithItself: false,
      }) as unknown as Definition,
  );
  const archer = seeds.find((seed) => seed._id === 'fighter-archer');
  if (!archer) throw new Error('Missing the Archer');
  const second = {
    ...archer,
    _id: 'fighter-second' as Id<'catalogEntry'>,
    name: 'Second example',
    ruleIdentity: 'second-example',
  };
  const features = seeds.filter((seed) => seed.detail.kind !== 'archetype');
  const selection = {
    _id: 'archer-row',
    _creationTime: 60,
    characterId,
    kind: 'archetype',
    active: true,
    catalogEntryId: 'fighter-archer',
    state: { kind: 'archetype', classEntryId: 'fighter' },
  } as unknown as Entry;
  const entries = isArcherSelected
    ? [...base.entries, selection]
    : base.entries;
  const catalogEntries = [
    ...withSchedule,
    ...features,
    ...(isArcherSelected ? [archer] : []),
  ];
  const calculated = calculateFixtureSheetProjections({
    characterKind: 'pc',
    entries,
    catalogEntries,
  });
  const sheet = released({
    ...base,
    entries,
    catalogEntries,
    calculated: calculated.current,
    permanentCalculated: calculated.permanent,
  });
  return {
    sheet,
    classes: catalogEntries.filter(isClass),
    archetypes: [archer, second],
  };
}
const fighterGroup = () =>
  within(screen.getByRole('group', { name: 'Fighter' }));
const archetypeBox = (name: string) =>
  fighterGroup().getByRole('checkbox', { name: `${name} for Fighter` });

test("an Archetype group shows Loading Archetypes… until its list arrives, keeping the selected Archetype's card", () => {
  const { sheet, classes, archetypes } = archerSheet();
  renderBlocks(sheet);
  answerClasses(classes);
  expect(fighterGroup().getByText('Loading Archetypes…')).toHaveAttribute(
    'role',
    'status',
  );
  expect(archetypeBox('Archer')).toBeChecked();
  expect(archetypeBox('Archer')).toBeDisabled();
  expect(
    fighterGroup().queryByRole('checkbox', {
      name: 'Second example for Fighter',
    }),
  ).toBeNull();
  answerArchetypes(archetypes);
  expect(fighterGroup().queryByText('Loading Archetypes…')).toBeNull();
  expect(archetypeBox('Archer')).toBeEnabled();
  expect(archetypeBox('Second example')).toBeEnabled();
});

test('a failed Archetype list reads "Archetypes could not be loaded." and Try again asks again', () => {
  const { sheet, classes, archetypes } = archerSheet();
  renderBlocks(sheet);
  answerClasses(classes);
  answerArchetypes(new Error('Refused'));
  expect(fighterGroup().getByRole('alert')).toHaveTextContent(
    'Archetypes could not be loaded.',
  );
  expect(screen.queryByText('The route’s error page')).toBeNull();
  fireEvent.click(
    fighterGroup().getByRole('button', { name: 'Try again Fighter' }),
  );
  expect(
    catalogChoicesServer.asks.filter(
      (ask) => 'kind' in ask.args && ask.args.kind === 'archetype',
    ),
  ).toHaveLength(2);
  expect(fighterGroup().getByText('Loading Archetypes…')).toBeVisible();
  answerArchetypes(archetypes);
  expect(archetypeBox('Second example')).toBeEnabled();
});

test('an Archetype group with none on offer reads No Archetypes available for this class.', () => {
  const { sheet, classes } = archerSheet({ isArcherSelected: false });
  renderBlocks(sheet);
  answerClasses(classes);
  answerArchetypes([]);
  expect(
    fighterGroup().getByText('No Archetypes available for this class.'),
  ).toHaveAttribute('role', 'status');
  expect(fighterGroup().queryByRole('checkbox')).toBeNull();
});

test('under maintenance the Archetype cards show with choosing disabled, described by the reason', () => {
  maintenance.mockReturnValue({ kind: 'maintenance', readOnly: true, message });
  const { sheet, classes, archetypes } = archerSheet();
  renderBlocks(sheet);
  answerClasses(classes);
  answerArchetypes(archetypes);
  for (const name of ['Archer', 'Second example']) {
    expect(archetypeBox(name)).toBeDisabled();
    expect(archetypeBox(name)).toHaveAccessibleDescription(message);
  }
  fireEvent.click(archetypeBox('Second example'));
  expect(calls).toEqual([]);
});

test("an Archetype group's cards and the retired mark are those the sheet's catalog list gave, in the answer's order as byKind gives it, a Character's own Archetypes in creation order within each range", () => {
  const { sheet, classes, archetypes } = archerSheet();
  const [archer] = archetypes;
  if (!archer) throw new Error('Missing the Archer');
  // Two of the Character's own Archetypes, which the sheet holds newest
  // first; the shared ones were created before them.
  const own = (id: string, name: string, created: number) =>
    ({
      ...archer,
      _id: id as Id<'catalogEntry'>,
      _creationTime: created,
      name,
      ruleIdentity: id,
      scope: 'character',
      characterId,
    }) as Definition;
  const older = own('homebrew-older', 'Older homebrew', 100);
  const newer = own('homebrew-newer', 'Newer homebrew', 101);
  const held = ['fighter-second'];
  const holding = {
    ...sheet,
    catalogEntries: [newer, older, ...sheet.catalogEntries],
  };
  renderBlocks(holding);
  answerClasses(classes);
  // byKind: the Character's own rows first, in creation order, then the
  // shared catalog's.
  answerArchetypes([older, newer, ...archetypes], { held });
  expect(
    within(fighterGroup().getByRole('list', { name: 'Fighter Archetypes' }))
      .getAllByRole('checkbox')
      .map((card) => card.getAttribute('aria-label')),
  ).toEqual([
    'Older homebrew for Fighter',
    'Newer homebrew for Fighter',
    'Archer for Fighter',
    'Second example for Fighter',
  ]);
  expect(archetypeBox('Second example')).toBeDisabled();
  expect(
    screen.getByRole('listitem', { name: 'Second example' }),
  ).toHaveTextContent(retiredChoiceReason);
});

test('an Archetype list arriving, or arriving again unchanged, shows no Archetypes or replaced features changed. notice', () => {
  const { sheet, classes, archetypes } = archerSheet();
  const view = renderBlocks(sheet);
  answerClasses(classes);
  answerArchetypes(archetypes);
  answerArchetypes([...archetypes]);
  answerClasses([...classes]);
  // Another sheet write, and the Archetype answer arriving again with it.
  view.show({ ...sheet, lastOperationId: 'another' });
  answerArchetypes([...archetypes]);
  expect(archetypeBox('Second example')).toBeEnabled();
  expect(
    screen.queryByText('Archetypes or replaced features changed.'),
  ).toBeNull();
});

test("the sheet's catalog list answers the classes and Archetypes while the sheet holds it, asking nothing, and the list growing or arriving again unchanged shows no Archetypes or replaced features changed. notice", () => {
  const { sheet, classes, archetypes } = archerSheet();
  const [archer] = archetypes;
  if (!archer) throw new Error('Missing the Archer');
  const listing = (definitions: Definition[]) =>
    ({
      ...sheet,
      catalogView: { ...sheet.catalogView, definitions },
    }) as CharacterSheetSnapshot;
  const view = renderBlocks(listing([...classes, archer]));
  expect(archetypeBox('Archer')).toBeChecked();
  expect(
    fighterGroup().queryByRole('checkbox', {
      name: 'Second example for Fighter',
    }),
  ).toBeNull();
  // Another sheet write in which the list gained an Archetype, then one in
  // which only its array is new.
  view.show({
    ...listing([...classes, ...archetypes]),
    lastOperationId: 'another',
  });
  expect(archetypeBox('Second example')).toBeEnabled();
  view.show({
    ...listing([...classes, ...archetypes]),
    lastOperationId: 'a third',
  });
  expect(archetypeBox('Second example')).toBeEnabled();
  expect(
    screen.queryByText('Archetypes or replaced features changed.'),
  ).toBeNull();
  expect(
    catalogChoicesServer.asks.filter((ask) => ask.name === 'byKind'),
  ).toEqual([]);
});

test('a class picked for the next level stays picked when the class list drops or reloads, and Level up adds it', () => {
  const { sheet, classes } = fighterSheet();
  const view = renderBlocks(sheet, ['levels']);
  answerClasses(classes);
  fireEvent.click(nextField());
  fireEvent.click(panel().getByRole('radio', { name: 'Wizard' }));
  expect(nextField()).toHaveTextContent('Wizard');
  // Another release: the answer drops and loads again.
  const next = released(sheet, releaseNumber + 1);
  view.show(next);
  expect(nextField()).toHaveTextContent('Wizard');
  answerClasses(classes, { release: releaseNumber + 1 });
  expect(nextField()).toHaveTextContent('Wizard');
  answerClasses(new Error('Refused'), { release: releaseNumber + 1 });
  expect(nextField()).toHaveTextContent('Wizard');
  fireEvent.click(levelsRegion().getByRole('button', { name: 'Level up' }));
  expect(calls.at(-1)).toMatchObject({
    name: 'add',
    args: { classEntryId: 'wizard' },
  });
});

test('opening the class panel focuses Loading classes…, and the checked card once the cards arrive', () => {
  const { sheet, classes } = fighterSheet();
  renderBlocks(sheet, ['levels']);
  fireEvent.click(classField(1));
  expect(panel().getByText('Loading classes…')).toHaveFocus();
  answerClasses(classes);
  expect(panel().getByRole('radio', { name: 'Fighter' })).toHaveFocus();
});

test('Try again in the class panel moves focus to Loading classes…', () => {
  const { sheet } = fighterSheet();
  renderBlocks(sheet, ['levels']);
  fireEvent.click(classField(1));
  answerClasses(new Error('Refused'));
  const retry = panel().getByRole('button', { name: 'Try again' });
  expect(retry).toHaveFocus();
  fireEvent.click(retry);
  expect(panel().getByText('Loading classes…')).toHaveFocus();
});

test('Try again in the switch preview moves focus to Loading class features…, and the checked card takes it when the preview arrives', () => {
  const { targetFeatures } = openMonkRules();
  answerFeatures(new Error('Refused'));
  fireEvent.click(panel().getByRole('button', { name: 'Try again' }));
  expect(panel().getByText('Loading class features…')).toHaveFocus();
  answerFeatures(targetFeatures);
  expect(panel().getByRole('radio', { name: /Unchained/ })).toHaveFocus();
});

test('a class list from another release closes an open Rules panel and returns focus to Rules used or the class field', () => {
  const sheet = released(fighterVersionSheet());
  const view = renderBlocks(sheet, ['levels']);
  answerClasses(sheet.catalogEntries.filter(isClass));
  const rules = rulesUsed();
  if (!rules) throw new Error('Expected Rules used');
  fireEvent.click(rules);
  expect(screen.getByRole('dialog')).toBeVisible();
  act(() => view.show(released(sheet, releaseNumber + 1)));
  expect(screen.queryByRole('dialog')).toBeNull();
  // Rules used hides with the list, so the row's class field takes focus.
  expect(rulesUsed()).toBeNull();
  expect(classField(1)).toHaveFocus();
});

test('Try again in an Archetype group moves focus to Loading Archetypes…', () => {
  const { sheet, classes } = archerSheet();
  renderBlocks(sheet);
  answerClasses(classes);
  answerArchetypes(new Error('Refused'));
  const retry = fighterGroup().getByRole('button', {
    name: 'Try again Fighter',
  });
  act(() => retry.focus());
  fireEvent.click(retry);
  expect(fighterGroup().getByText('Loading Archetypes…')).toHaveFocus();
});

test('an Archetype list failing while Loading Archetypes… has focus moves focus to Try again', () => {
  const { sheet, classes } = archerSheet();
  renderBlocks(sheet);
  answerClasses(classes);
  const status = fighterGroup().getByText('Loading Archetypes…');
  act(() => status.focus());
  answerArchetypes(new Error('Refused'));
  expect(
    fighterGroup().getByRole('button', { name: 'Try again Fighter' }),
  ).toHaveFocus();
});

// Fix round 1 (kind-choices-classes-screen review r1).

const byIdsSubscribed = () =>
  [...catalogChoicesServer.subscribers.keys()].some((token) =>
    token.startsWith('["byIds"'),
  );
const classSubscribed = () =>
  [...catalogChoicesServer.subscribers.keys()].some((token) =>
    token.includes('"kind":"class"'),
  );

/** The options a view model was last built with. */
function lastOptions<Build extends (...args: never[]) => unknown>(
  build: Build,
): Parameters<Build>[1] {
  const call = vi.mocked(build).mock.lastCall;
  if (!call) throw new Error('Expected the view model to be built');
  return call[1] as Parameters<Build>[1];
}
/** A state a view got IS an object the hook returned, with the field. */
function expectHookState(state: unknown, field: unknown) {
  expect(state).toMatchObject({ kind: 'ready', unknownField: field });
  expect([...hookStates.returned].find((returned) => returned === state)).toBe(
    state,
  );
}

test("the views get the hook's own choice state, a field the screen does not know included", () => {
  const field = { unknown: true };
  unknownField.value = field;
  const { sheet, classes, targetFeatures } = monkSheet();
  renderBlocks(sheet);
  answerClasses(classes);
  answerArchetypes([]);
  const rules = rulesUsed();
  if (!rules) throw new Error('Expected Rules used');
  fireEvent.click(rules);
  fireEvent.click(panel().getByRole('radio', { name: /Unchained/ }));
  answerFeatures(targetFeatures);
  expect(switchAll()).toBeEnabled();
  expectHookState(
    lastOptions(classViewModel.buildClassChoicesView).choices,
    field,
  );
  const preview = lastOptions(classViewModel.buildClassSwitchPreview);
  expectHookState(preview.features, field);
  expectHookState(preview.classes, field);
  const archetypeView = lastOptions(
    archetypeViewModel.buildArchetypeChoicesView,
  );
  expectHookState(archetypeView.archetypes, field);
  expectHookState(archetypeView.classes, field);
});

test('maintenance beginning closes an open next-level class panel as if dismissed: the staged class stays, its class question ends and focus goes to the next level', () => {
  const { sheet, classes } = fighterSheet([]);
  const view = renderBlocks(sheet, ['levels']);
  fireEvent.click(nextField());
  answerClasses(classes);
  fireEvent.click(panel().getByRole('radio', { name: 'Wizard' }));
  fireEvent.click(nextField());
  expect(classSubscribed()).toBe(true);
  maintenance.mockReturnValue({ kind: 'maintenance', readOnly: true, message });
  view.show(sheet);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(classSubscribed()).toBe(false);
  expect(nextField()).toHaveTextContent('Wizard');
  expect(nextField()).toBeDisabled();
  // The field is disabled, so its line takes focus.
  expect(nextField().parentElement).toHaveFocus();
  expect(calls).toEqual([]);
});

test('maintenance beginning closes an open Rules panel as Cancel does: its class features question ends and focus goes to the level', () => {
  const { sheet, classes } = monkSheet();
  const view = renderBlocks(sheet, ['levels']);
  answerClasses(classes);
  const rules = rulesUsed();
  if (!rules) throw new Error('Expected Rules used');
  fireEvent.click(rules);
  fireEvent.click(panel().getByRole('radio', { name: /Unchained/ }));
  expect(byIdsSubscribed()).toBe(true);
  maintenance.mockReturnValue({ kind: 'maintenance', readOnly: true, message });
  view.show(sheet);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(byIdsSubscribed()).toBe(false);
  // Rules used and the class field are disabled, so the level's heading
  // takes focus.
  expect(rulesUsed()).toBeDisabled();
  expect(classField(1)).toBeDisabled();
  expect(row(1).getByRole('heading', { name: 'Level 1' })).toHaveFocus();
  expect(calls).toEqual([]);
});

test('a class list that no longer offers the chosen version returns the Rules panel to the class in use, checked and focused, asking nothing', () => {
  const { sheet, classes } = monkSheet();
  renderBlocks(sheet, ['levels']);
  answerClasses(classes);
  const rules = rulesUsed();
  if (!rules) throw new Error('Expected Rules used');
  fireEvent.click(rules);
  const target = panel().getByRole('radio', { name: /Unchained/ });
  act(() => target.focus());
  fireEvent.click(target);
  expect(target).toBeChecked();
  expect(byIdsSubscribed()).toBe(true);
  // Another player customizes the Unchained Monk: the campaign's copy
  // answers in its place.
  const original = classes.find((entry) => entry._id === 'unchained-monk');
  if (!original) throw new Error('Expected the Unchained Monk');
  const preferred = {
    ...original,
    _id: 'unchained-monk-campaign' as Id<'catalogEntry'>,
    scope: 'campaign' as const,
    campaignId: sheet.character.campaignId,
    campaignPreference: true,
    copiedFrom: original._id,
  } as Definition;
  answerClasses([
    ...classes.filter((entry) => entry._id !== original._id),
    preferred,
  ]);
  const inUse = panel().getByRole('radio', { name: 'Monk' });
  expect(inUse).toBeChecked();
  expect(inUse).toHaveFocus();
  expect(
    panel()
      .getAllByRole('radio')
      .filter((card) => card.getAttribute('aria-checked') === 'true'),
  ).toEqual([inUse]);
  expect(panel().queryByText('Loading class features…')).toBeNull();
  expect(switchAll()).toBeNull();
  expect(byIdsSubscribed()).toBe(false);
});

test('a staged class with the class list then empty leaves Unspecified unchecked, home and in the tab order', () => {
  const { classes } = fighterSheet([]);
  // A sheet that holds no class, so an empty list offers none.
  const sheet = released(buildSheet({ levels: [], hasClasses: false }));
  renderBlocks(sheet, ['levels']);
  fireEvent.click(nextField());
  answerClasses(classes);
  fireEvent.click(panel().getByRole('radio', { name: 'Wizard' }));
  expect(nextField()).toHaveTextContent('Wizard');
  fireEvent.click(nextField());
  answerClasses([]);
  expect(panel().getByText('No classes available.')).toBeVisible();
  // The Wizard stays staged (rule 2), so Unspecified is not checked.
  const unspecified = panel().getByRole('radio', { name: 'Unspecified' });
  expect(unspecified).not.toBeChecked();
  expect(unspecified).toHaveFocus();
  expect(unspecified).toHaveAttribute('tabindex', '0');
});

/** The representative classes as the shared catalog's. */
function globalClasses() {
  const { sheet, classes } = fighterSheet();
  return {
    sheet,
    classes: classes.map(
      (definition) =>
        ({
          ...definition,
          scope: 'global',
          characterId: undefined,
        }) as Definition,
    ),
  };
}
/** A copy of a class the sheet lists, with its scope. */
function copyOf(
  definition: Definition,
  id: string,
  copy: Partial<Definition>,
): Definition {
  return {
    ...definition,
    _id: id as Id<'catalogEntry'>,
    ...copy,
  } as Definition;
}

test("the blocks fixture offers no global original beside the campaign's preferred copy of it", () => {
  const { sheet, classes } = globalClasses();
  const fighter = classes.find((entry) => entry._id === 'fighter');
  if (!fighter) throw new Error('Expected the Fighter');
  const preferred = copyOf(fighter, 'fighter-campaign', {
    scope: 'campaign',
    campaignPreference: true,
    copiedFrom: fighter._id,
  } as Partial<Definition>);
  const answer = sheetCatalogAnswer(
    { ...sheet, catalogEntries: [...classes, preferred] },
    { kind: 'class' },
  );
  const ids = answer.definitions.map((definition) => definition._id);
  expect(ids).toContain('fighter-campaign');
  expect(ids).not.toContain('fighter');
});

test("the blocks fixture answers a Character's own rows first, in creation order", () => {
  const { sheet, classes } = globalClasses();
  const [first] = classes;
  if (!first) throw new Error('Expected a class');
  const later = copyOf(first, 'own-later', {
    scope: 'character',
    _creationTime: 20,
  } as Partial<Definition>);
  const earlier = copyOf(first, 'own-earlier', {
    scope: 'character',
    _creationTime: 10,
  } as Partial<Definition>);
  const answer = sheetCatalogAnswer(
    { ...sheet, catalogEntries: [...classes, later, earlier] },
    { kind: 'class' },
  );
  expect(answer.definitions.map((definition) => definition._id)).toEqual([
    'own-earlier',
    'own-later',
    ...classes.map((definition) => definition._id),
  ]);
});

test("the blocks fixture's held IDs name only rows of its answer", () => {
  const { sheet, archetypes } = archerSheet();
  const listed = {
    ...sheet,
    catalogEntries: [...sheet.catalogEntries, ...archetypes],
    catalogView: {
      ...sheet.catalogView,
      heldDefinitionIds: ['fighter', 'fighter-archer'],
    },
  } as CharacterSheetSnapshot;
  expect(
    sheetCatalogAnswer(listed, { kind: 'class' }).heldDefinitionIds,
  ).toEqual(['fighter']);
  expect(
    sheetCatalogAnswer(listed, { kind: 'archetype' }).heldDefinitionIds,
  ).toEqual(['fighter-archer']);
});
