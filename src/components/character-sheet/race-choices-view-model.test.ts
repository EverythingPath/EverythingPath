import { expect, test, vi } from 'vitest';
import { listCatalogReferences } from '../../lib/catalog-copy-references';
import {
  buildCharacterSheetRacesView,
  listRaceEquivalenceOptions,
  listRaceNames,
} from './character-sheet-races-view-model';
import {
  buildSheet,
  calculateFixtureSheet,
} from './character-sheet-test-fixture';
import {
  alternateRacialTraitsCopy,
  buildRaceChoicesView,
  raceChangeSignature,
  raceChoicesCopy,
} from './race-choices-view-model';
import {
  retiredChoiceReason,
  unofferedChoiceReason,
} from './retired-catalog-choices';
import type { CatalogChoicesState } from './use-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';

// The Race block's cards, race equivalence choices and "Alternate racial
// traits" from its own race answer and racial trait answer
// (kind-choices-races, PRD #251): what each state gives, with every text;
// that ready answers give what the sheet's catalog list gives today, the
// reads in their real orders; that the sheet alone gives what is selected;
// and that no answer is a change by another player.

type CatalogEntry = CharacterSheetSnapshot['catalogEntries'][number];
type Entry = CharacterSheetSnapshot['entries'][number];

const id = (value: string) => value as CatalogEntry['_id'];

/**
 * The rows the sheet's load holds of `catalog` (convex/lib/catalogCopies.ts,
 * `readReferencedCatalogDefinitions`): every row of the Character's own and
 * what its entries reference, then what those reference, transitively.
 */
function loadedCatalog(
  entries: readonly Entry[],
  catalog: readonly CatalogEntry[],
) {
  const byId = new Map(catalog.map((row) => [row._id as string, row]));
  const held = new Map<string, CatalogEntry>();
  const pending = [
    ...catalog.filter((row) => row.scope === 'character').map((row) => row._id),
    ...entries.flatMap((entry) =>
      listCatalogReferences(entry).map((r) => r.id),
    ),
  ] as string[];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const row = byId.get(next);
    if (!row || held.has(next)) continue;
    held.set(next, row);
    pending.push(...listCatalogReferences(row).map((r) => r.id));
  }
  return catalog.filter((row) => held.has(row._id));
}

const ownRace = (key: string, name: string) => ({
  _id: key,
  name,
  ruleIdentity: key,
  modifiers: [],
  detail: { kind: 'race' as const, racialTraits: [] },
});

const ownTrait = (key: string, name: string) => ({
  _id: key,
  name,
  ruleIdentity: key,
  modifiers: [],
  detail: {
    kind: 'racialTrait' as const,
    raceEntryIds: ['human'],
    replaces: [],
  },
});

/**
 * The catalog as the release and the Character hold it: every race and
 * racial trait of `initial` a global, created in catalog order from 10; the
 * Character's own rows `own` (created from 100, in the order given) beside.
 */
function releasedCatalog(
  initial: CharacterSheetSnapshot,
  own: Readonly<Record<string, number>> = {},
) {
  let created = 10;
  return initial.catalogEntries.map((row) => {
    if (own[row._id] !== undefined)
      return { ...row, _creationTime: own[row._id] } as CatalogEntry;
    if (row.detail.kind !== 'race' && row.detail.kind !== 'racialTrait')
      return row;
    const { characterId: _characterId, ...global } = row;
    return {
      ...global,
      scope: 'global',
      _creationTime: created++,
    } as CatalogEntry;
  });
}

/** An own copy of `original` (`detach`, convex/catalogCopies.ts), renamed. */
const ownCopy = (
  original: CatalogEntry,
  {
    copyId,
    name,
    created,
    ...extra
  }: { copyId: string; name: string; created: number } & Partial<CatalogEntry>,
) =>
  ({
    ...original,
    ...extra,
    _id: id(copyId),
    name,
    scope: 'character',
    characterId: 'character-1',
    copiedFrom: original._id,
    _creationTime: created,
  }) as CatalogEntry;

/** The released catalog, with two renamed own copies of Elf when asked. */
function humanCatalog(initial: CharacterSheetSnapshot, hasElfCopies: boolean) {
  const released = releasedCatalog(initial, {
    'homebrew-older': 100,
    'homebrew-newer': 101,
    'one-off-older': 102,
    'one-off-newer': 103,
  });
  const elf = released.find((row) => row._id === 'elf');
  if (!elf) throw new Error('No Elf');
  return hasElfCopies
    ? [
        ...released,
        ownCopy(elf, { copyId: 'elf-wood', name: 'Wood Elf', created: 104 }),
        ownCopy(elf, { copyId: 'elf-moon', name: 'Moon Elf', created: 105 }),
      ]
    : released;
}

/** The Human's rows, an inactive race row on Elf and a Heritage feat. */
function humanEntries(initial: CharacterSheetSnapshot) {
  const [base, raceRow] = [
    initial.entries.find((entry) => entry.kind === 'base'),
    initial.entries.find((entry) => entry.kind === 'race'),
  ];
  if (!base || !raceRow) throw new Error('Missing fixture rows');
  return [
    ...initial.entries,
    {
      ...raceRow,
      _id: 'old-race-row',
      active: false,
      catalogEntryId: id('elf'),
    },
    {
      ...base,
      _id: 'heritage-row',
      kind: 'feat',
      catalogEntryId: id('heritage'),
      state: { kind: 'feat', choice: 'elf' },
    },
  ] as Entry[];
}

const ownOf = (catalog: readonly CatalogEntry[], kind: string) =>
  catalog
    .filter((row) => row._creationTime >= 100 && row.detail.kind === kind)
    .sort((a, b) => a._creationTime - b._creationTime);
const globalsOf = (catalog: readonly CatalogEntry[], kind: string) =>
  catalog.filter((row) => row.scope === 'global' && row.detail.kind === kind);

/**
 * The answers `byKind` gives over `catalog`: the Character's own rows first,
 * in creation order, then the globals in creation order
 * (convex/catalogChoices.ts, readKindSources). Elf is no longer offered;
 * `racesOfferingElf` is the answer of a release that offers it, and
 * `standardsOnly` that of a release whose racial traits are all some race's
 * standards. Half-Orc is retired.
 */
function humanAnswers(catalog: readonly CatalogEntry[]) {
  const held = [id('half-orc')];
  const races: CatalogChoicesState = {
    kind: 'ready',
    definitions: [
      ...ownOf(catalog, 'race'),
      ...globalsOf(catalog, 'race').filter((row) => row._id !== 'elf'),
    ],
    heldDefinitionIds: held,
  };
  const racesOfferingElf: CatalogChoicesState = {
    kind: 'ready',
    definitions: [...ownOf(catalog, 'race'), ...globalsOf(catalog, 'race')],
    heldDefinitionIds: held,
  };
  const racialTraits: CatalogChoicesState = {
    kind: 'ready',
    definitions: [
      ...ownOf(catalog, 'racialTrait'),
      ...globalsOf(catalog, 'racialTrait'),
    ],
    heldDefinitionIds: [],
  };
  const standards = new Set(
    globalsOf(catalog, 'race').flatMap((row) =>
      row.detail.kind === 'race' ? row.detail.racialTraits : [],
    ),
  );
  const standardsOnly: CatalogChoicesState = {
    kind: 'ready',
    definitions: globalsOf(catalog, 'racialTrait').filter((row) =>
      standards.has(row._id),
    ),
    heldDefinitionIds: [],
  };
  return { held, races, racesOfferingElf, racialTraits, standardsOnly };
}

/**
 * Today's catalog list: the Character's own rows in the load's walk order
 * (newest first, or oldest first), then the same globals as the answers.
 */
function sheetList(catalog: readonly CatalogEntry[], isNewestFirst: boolean) {
  const ownRows = [
    ...ownOf(catalog, 'race'),
    ...ownOf(catalog, 'racialTrait'),
  ].sort((a, b) => a._creationTime - b._creationTime);
  return [
    ...(isNewestFirst ? ownRows.reverse() : ownRows),
    ...catalog.filter(
      (row) =>
        row.scope !== 'character' &&
        row._id !== 'elf' &&
        row.detail.kind !== 'base',
    ),
  ];
}

/**
 * A Human with Heart of the Streets selected, a Heritage feat counting as
 * Elf, and an inactive race row on an Elf the race answer no longer offers.
 * The released races and racial traits are globals (created in catalog
 * order); two homebrew races are the Character's own (created 100 and 101).
 * Half-Orc is retired. Asked, two one-off alternates (created 102 and 103)
 * and two renamed own copies of Elf (Wood Elf at 104, Moon Elf at 105) are
 * the Character's own too. `listed` is today's sheet: its catalog list
 * holds the Character's own rows in the load's walk order, newest first
 * unless asked otherwise.
 */
function humanSheet({
  isNewestFirst = true,
  hasAlternate = true,
  hasOneOffAlternates = false,
  hasElfCopies = false,
}: {
  isNewestFirst?: boolean;
  hasAlternate?: boolean;
  hasOneOffAlternates?: boolean;
  hasElfCopies?: boolean;
} = {}) {
  const initial = buildSheet({
    race: { key: 'human', id: 'race-row' },
    racialTraits: hasAlternate
      ? [{ id: 'streets-row', key: 'human-heart-of-streets' }]
      : [],
    hasRaces: true,
    extraCatalog: [
      ownRace('homebrew-older', 'Older homebrew'),
      ownRace('homebrew-newer', 'Newer homebrew'),
      ...(hasOneOffAlternates
        ? [
            ownTrait('one-off-older', 'Older one-off'),
            ownTrait('one-off-newer', 'Newer one-off'),
          ]
        : []),
      {
        _id: 'heritage',
        name: 'Heritage',
        ruleIdentity: 'heritage',
        modifiers: [],
        countsAsRaces: { oneOf: ['elf', 'dwarf'] },
        detail: { kind: 'feat' },
      } as never,
    ],
  });
  const catalog = humanCatalog(initial, hasElfCopies);
  const entries = humanEntries(initial);
  const { held, ...answers } = humanAnswers(catalog);
  const list = sheetList(catalog, isNewestFirst);
  const catalogEntries = loadedCatalog(entries, catalog);
  const snapshot = {
    ...initial,
    entries,
    catalogEntries,
    calculated: calculateFixtureSheet({
      entries,
      catalogEntries,
      characterKind: 'pc',
    }),
    catalogView: { releaseNumber: 3, heldDefinitionIds: [] },
  } as unknown as CharacterSheetSnapshot;
  const listed = {
    ...snapshot,
    catalogView: {
      releaseNumber: 3,
      definitions: list,
      heldDefinitionIds: held,
    },
  } as unknown as CharacterSheetSnapshot;
  return { snapshot, listed, list, ...answers };
}

const loading: CatalogChoicesState = { kind: 'loading' };
const closed: CatalogChoicesState = { kind: 'closed' };
const view = (
  snapshot: CharacterSheetSnapshot,
  choices: {
    races: CatalogChoicesState;
    racialTraits: CatalogChoicesState;
    isReadOnly?: boolean;
  },
) => buildRaceChoicesView(snapshot, { isReadOnly: false, ...choices });
const cardNames = (built: ReturnType<typeof view>) =>
  built.cards.options.map((option) => option.name);
const heritageRow = (snapshot: CharacterSheetSnapshot) => {
  const row = buildCharacterSheetRacesView(snapshot).choiceRows.find(
    (choice) => choice.rowId === 'heritage-row',
  );
  if (!row) throw new Error('No Heritage choice');
  return row;
};

test('the Race cards read Loading races… until the race answer arrives, with only the recorded race beside No race', () => {
  const { snapshot, racialTraits } = humanSheet();
  for (const races of [loading, closed]) {
    const built = view(snapshot, { races, racialTraits: closed });
    expect(built.cards.list).toEqual({
      kind: 'loading',
      status: 'Loading races…',
    });
    expect(cardNames(built)).toEqual(['Human']);
    expect(built.cards.selectedRaceId).toBe('human');
    expect(built.cards.isChoosingEnabled).toBe(true);
  }
  // The racial trait answer alone changes nothing on the cards.
  expect(cardNames(view(snapshot, { races: loading, racialTraits }))).toEqual([
    'Human',
  ]);
});

test('until the race answer is ready the cards show no unselected race the sheet holds', () => {
  const { snapshot } = humanSheet();
  // The sheet holds both homebrew races (its own) and the Elf an inactive
  // row names; no active race row records them.
  const holds = snapshot.catalogEntries.map((row) => row.name);
  expect(holds).toEqual(
    expect.arrayContaining(['Older homebrew', 'Newer homebrew', 'Elf']),
  );
  for (const races of [loading, { kind: 'failed', retry: vi.fn() } as const])
    expect(cardNames(view(snapshot, { races, racialTraits: closed }))).toEqual([
      'Human',
    ]);
});

/**
 * A sheet whose active race row names `copy`, an own copy of a released race
 * (`raceKey`, from `extraCatalog` or the representative races), as the
 * sheet's load holds it.
 */
function copiedRaceSheet({
  raceKey,
  extraCatalog = [],
  copyOf,
  rowOverride = {},
}: {
  raceKey: string;
  extraCatalog?: readonly CatalogEntry[];
  copyOf: (original: CatalogEntry) => CatalogEntry;
  rowOverride?: Partial<Entry>;
}) {
  const initial = buildSheet({
    race: { key: raceKey, id: 'race-row' },
    hasRaces: true,
    extraCatalog: extraCatalog as never,
  });
  const released = releasedCatalog(initial);
  const original = released.find((row) => row._id === raceKey);
  if (!original) throw new Error(`No ${raceKey}`);
  const copy = copyOf(original);
  const catalog = [...released, copy];
  const entries = initial.entries.map((entry) =>
    entry.kind === 'race'
      ? { ...entry, catalogEntryId: copy._id, ...rowOverride }
      : entry,
  ) as Entry[];
  const catalogEntries = loadedCatalog(entries, catalog);
  const snapshot = {
    ...initial,
    entries,
    catalogEntries,
    calculated: calculateFixtureSheet({
      entries,
      catalogEntries,
      characterKind: 'pc',
    }),
    catalogView: { releaseNumber: 3, heldDefinitionIds: [] },
  } as unknown as CharacterSheetSnapshot;
  // byKind: the Character's own races, then the globals in creation order.
  const races: CatalogChoicesState = {
    kind: 'ready',
    definitions: [
      copy,
      ...released.filter(
        (row) => row.scope === 'global' && row.detail.kind === 'race',
      ),
    ],
    heldDefinitionIds: [],
  };
  const heldRaces = catalogEntries
    .filter((row) => row.detail.kind === 'race')
    .map((row) => row._id);
  return { snapshot, races, heldRaces };
}

test('after Detach, while the race answer loads, the cards are No race and the detached copy alone, checked, though the sheet holds its original', () => {
  // Detach (convex/catalogCopies.ts, `detach`) points the race row at an
  // own copy of Human; the copy's standards name Human as their race
  // (`raceEntryIds`), so the load holds the copy and the original.
  const { snapshot, races, heldRaces } = copiedRaceSheet({
    raceKey: 'human',
    copyOf: (human) =>
      ownCopy(human, { copyId: 'human-detached', name: 'Human', created: 100 }),
  });
  expect(heldRaces).toEqual(['human', 'human-detached']);
  for (const loadingRaces of [
    loading,
    { kind: 'failed', retry: vi.fn() } as const,
  ]) {
    const built = view(snapshot, { races: loadingRaces, racialTraits: closed });
    expect(built.cards.options.map((option) => option.catalogEntryId)).toEqual([
      'human-detached',
    ]);
    expect(built.cards.selectedRaceId).toBe('human-detached');
  }
  // Ready, the answer offers both (the Character's own first), and the copy
  // stays the checked card.
  const ready = view(snapshot, { races, racialTraits: closed });
  expect(ready.cards.options.slice(0, 2).map((o) => o.catalogEntryId)).toEqual([
    'human-detached',
    'human',
  ]);
  expect(ready.cards.selectedRaceId).toBe('human-detached');
});

test('a statistics copy held alone, while the race answer loads, is one card built from its own definition, checked', () => {
  // Editing a shared race's racial Hit Dice stores a statistics copy and
  // points the race row at it (`catalogOverride`); a race with no standards
  // leaves nothing naming the original, so the load holds the copy alone.
  const gnoll = {
    _id: 'gnoll',
    name: 'Gnoll',
    ruleIdentity: 'gnoll',
    modifiers: [],
    detail: {
      kind: 'race',
      racialTraits: [],
      size: 'medium',
      creatureTypes: ['humanoid'],
      racialHitDice: 2,
    },
  } as unknown as CatalogEntry;
  const { snapshot, races, heldRaces } = copiedRaceSheet({
    raceKey: 'gnoll',
    extraCatalog: [gnoll],
    copyOf: (original) =>
      ownCopy(original, {
        copyId: 'gnoll-statistics',
        name: 'Gnoll',
        created: 100,
        racialStatisticsCopy: true,
        detail: { ...original.detail, racialHitDice: 3 } as never,
      }),
    rowOverride: { catalogOverride: true } as Partial<Entry>,
  });
  expect(heldRaces).toEqual(['gnoll-statistics']);
  for (const loadingRaces of [
    loading,
    { kind: 'failed', retry: vi.fn() } as const,
  ]) {
    const built = view(snapshot, { races: loadingRaces, racialTraits: closed });
    expect(built.cards.options).toEqual([
      {
        catalogEntryId: 'gnoll-statistics',
        name: 'Gnoll',
        unavailableReason: null,
        size: 'medium',
        creatureTypes: ['humanoid'],
      },
    ]);
    expect(built.cards.selectedRaceId).toBe('gnoll-statistics');
  }
  // Ready, the answer offers the shared race, whose card is checked.
  const ready = view(snapshot, { races, racialTraits: closed });
  expect(ready.cards.options.map((option) => option.catalogEntryId)).toContain(
    'gnoll',
  );
  expect(ready.cards.selectedRaceId).toBe('gnoll');
});

test('a failed race answer reads Races could not be loaded. and Try again asks again; the recorded race and No race stay', () => {
  const { snapshot } = humanSheet();
  const retry = vi.fn();
  const built = view(snapshot, {
    races: { kind: 'failed', retry },
    racialTraits: closed,
  });
  expect(built.cards.list).toMatchObject({
    kind: 'failed',
    alert: 'Races could not be loaded.',
    retryLabel: 'Try again',
  });
  if (built.cards.list.kind !== 'failed') throw new Error('Expected failure');
  built.cards.list.retry();
  expect(retry).toHaveBeenCalledTimes(1);
  expect(cardNames(built)).toEqual(['Human']);
  expect(built.cards.selectedRaceId).toBe('human');
  expect(built.cards.isChoosingEnabled).toBe(true);
});

test('a ready race answer with no race on offer reads No races available. and No race stays choosable', () => {
  const initial = buildSheet();
  const built = view(initial, {
    races: { kind: 'ready', definitions: [], heldDefinitionIds: [] },
    racialTraits: closed,
  });
  expect(built.cards.list).toEqual({
    kind: 'empty',
    status: 'No races available.',
  });
  expect(built.cards.options).toEqual([]);
  expect(built.cards.selectedRaceId).toBeNull();
  expect(built.cards.isChoosingEnabled).toBe(true);
});

test("a ready race answer gives the cards and the retired mark the sheet's catalog list gave, the Character's own races in creation order, then the races only the sheet holds", () => {
  for (const isNewestFirst of [true, false]) {
    const { snapshot, listed, list, races, racialTraits } = humanSheet({
      isNewestFirst,
      hasOneOffAlternates: true,
    });
    const isOwn = (name: string) => /^(Older|Newer) /.test(name);
    expect(list.map((row) => row.name).slice(0, 4)).toEqual(
      isNewestFirst
        ? ['Newer one-off', 'Older one-off', 'Newer homebrew', 'Older homebrew']
        : [
            'Older homebrew',
            'Newer homebrew',
            'Older one-off',
            'Newer one-off',
          ],
    );
    const today = buildCharacterSheetRacesView(listed, list);
    // The sheet with no list and no held IDs, as after B6, and the sheet
    // as it is today, its list beside the answers: the cards come from
    // the answers in both.
    for (const sheet of [snapshot, listed]) {
      const built = view(sheet, { races, racialTraits: closed });
      expect(cardNames(built)).toEqual([
        'Older homebrew',
        'Newer homebrew',
        'Human',
        'Dwarf',
        'Half-Elf',
        'Half-Orc',
        'Elf',
      ]);
      // Every other card, and every field of each card, as the list gave
      // it: the same cards, the Character's own in the answer's order.
      expect(
        built.cards.options.filter((option) => !isOwn(option.name)),
      ).toEqual(today.raceOptions.filter((option) => !isOwn(option.name)));
      expect(
        [...built.cards.options].sort((a, b) => a.name.localeCompare(b.name)),
      ).toEqual(
        [...today.raceOptions].sort((a, b) => a.name.localeCompare(b.name)),
      );
      expect(built.cards.selectedRaceId).toBe(today.selectedRaceId);
      const reasons = Object.fromEntries(
        built.cards.options.map((option) => [
          option.name,
          option.unavailableReason,
        ]),
      );
      expect(reasons['Half-Orc']).toBe(retiredChoiceReason);
      expect(reasons.Elf).toBe(unofferedChoiceReason);
      expect(built.cards.list).toEqual({ kind: 'ready' });
      // The opened disclosure's cards: the Character's own one-off
      // alternates oldest first, as the answer gives them, then the
      // released alternates; each as the list gave it.
      const opened = view(sheet, { races, racialTraits });
      expect(opened.alternates.options.map((option) => option.name)).toEqual([
        'Older one-off',
        'Newer one-off',
        'Heart of the Streets',
        'Ancestral Arms',
        'Craftsman',
      ]);
      expect(
        opened.alternates.options.filter((option) => !isOwn(option.name)),
      ).toEqual(today.traitOptions.filter((option) => !isOwn(option.name)));
      expect(
        [...opened.alternates.options].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      ).toEqual(
        [...today.traitOptions].sort((a, b) => a.name.localeCompare(b.name)),
      );
      expect(opened.alternates.list).toEqual({ kind: 'ready' });
      expect(opened.alternates.isChoosingEnabled).toBe(true);
    }
  }
});

test('under maintenance the race cards and the opened alternates load and show, choosing disabled and described by the reason', () => {
  const { snapshot, races, racialTraits } = humanSheet();
  const built = view(snapshot, { races, racialTraits, isReadOnly: true });
  expect(built.cards.list).toEqual({ kind: 'ready' });
  expect(built.cards.options).toHaveLength(7);
  expect(built.cards.isChoosingEnabled).toBe(false);
  expect(built.alternates.list).toEqual({ kind: 'ready' });
  expect(built.alternates.options).toHaveLength(3);
  expect(built.alternates.isChoosingEnabled).toBe(false);
  expect(built.equivalenceFor(heritageRow(snapshot)).isEnabled).toBe(false);
  expect(built.isChoosingDescribedByReason).toBe(true);
});

test('a saved race equivalence reads Loading races… while the races load, disabled, and never Unavailable race', () => {
  const { snapshot, listed } = humanSheet();
  // The sheet as it is today holds every race in its list; the control
  // still waits for the answer.
  for (const [sheet, races] of [
    [snapshot, loading],
    [snapshot, closed],
    [listed, loading],
  ] as const) {
    const control = view(sheet, {
      races,
      racialTraits: closed,
    }).equivalenceFor(heritageRow(sheet));
    expect(control).toEqual({
      value: 'elf',
      options: [{ value: 'elf', label: 'Loading races…', disabled: true }],
      emptyLabel: 'Loading races…',
      isMissing: false,
      isEnabled: false,
      isDescribedByFailure: false,
    });
  }
  // With nothing saved the empty choice reads the status too.
  const unsaved = { ...heritageRow(snapshot), choice: null };
  expect(
    view(snapshot, { races: loading, racialTraits: closed }).equivalenceFor(
      unsaved,
    ),
  ).toMatchObject({ value: '', options: [], emptyLabel: 'Loading races…' });
});

test('after a failed race answer a saved race equivalence shows an empty, disabled choice described by the failure', () => {
  const { snapshot } = humanSheet();
  const control = view(snapshot, {
    races: { kind: 'failed', retry: vi.fn() },
    racialTraits: closed,
  }).equivalenceFor(heritageRow(snapshot));
  expect(control).toEqual({
    value: '',
    options: [],
    emptyLabel: null,
    isMissing: false,
    isEnabled: false,
    isDescribedByFailure: true,
  });
});

test('a ready race answer names a saved race equivalence as the list did, and a saved race the answer does not offer as choosable reads Unavailable race', () => {
  const { snapshot, listed, list, races, racesOfferingElf } = humanSheet();
  const row = heritageRow(snapshot);
  const control = view(snapshot, {
    races,
    racialTraits: closed,
  }).equivalenceFor(row);
  // The answer no longer offers Elf, as the list did not: the saved race
  // stays the value, unnamed and not choosable.
  expect(control).toEqual({
    value: 'elf',
    options: [
      { value: 'elf', label: 'Unavailable race', disabled: true },
      { value: 'dwarf', label: 'Dwarf' },
    ],
    emptyLabel: null,
    isMissing: false,
    isEnabled: true,
    isDescribedByFailure: false,
  });
  // As the list-built names give it today (race-equivalence-choice.tsx).
  expect(control.options).toEqual(
    listRaceEquivalenceOptions(
      row.raceChoices,
      listRaceNames(listed, list),
      'elf',
    ),
  );
  // A release that offers Elf: its answer holds Elf in creation order.
  const offering = view(snapshot, {
    races: racesOfferingElf,
    racialTraits: closed,
  }).equivalenceFor(row);
  expect(offering.options).toEqual([
    { value: 'elf', label: 'Elf' },
    { value: 'dwarf', label: 'Dwarf' },
  ]);
});

test("a saved race equivalence is named after the first of the race's definitions in the answer's order, the Character's own oldest, where the sheet's list named it after the newest", () => {
  const { snapshot, listed, list, racesOfferingElf } = humanSheet({
    hasElfCopies: true,
  });
  const row = heritageRow(snapshot);
  expect(
    view(snapshot, {
      races: racesOfferingElf,
      racialTraits: closed,
    }).equivalenceFor(row).options,
  ).toEqual([
    { value: 'elf', label: 'Wood Elf' },
    { value: 'dwarf', label: 'Dwarf' },
  ]);
  expect(
    listRaceEquivalenceOptions(
      row.raceChoices,
      listRaceNames(listed, list),
      'elf',
    ),
  ).toEqual([
    { value: 'elf', label: 'Moon Elf' },
    { value: 'dwarf', label: 'Dwarf' },
  ]);
});

test('opened Alternate racial traits read Loading alternate racial traits… until both answers are ready, showing only the recorded alternates', () => {
  const { snapshot, races, racialTraits } = humanSheet();
  for (const choices of [
    { races, racialTraits: loading },
    { races: loading, racialTraits },
    { races: closed, racialTraits },
  ]) {
    const built = view(snapshot, choices);
    expect(built.alternates.list).toEqual({
      kind: 'loading',
      status: 'Loading alternate racial traits…',
    });
    expect(built.alternates.options.map((option) => option.name)).toEqual([
      'Heart of the Streets',
    ]);
    expect(built.alternates.options[0]?.selected).toBe(true);
    expect(built.alternates.isChoosingEnabled).toBe(false);
  }
});

test('a failed race or racial trait answer reads Alternate racial traits could not be loaded. and Try again asks again each that failed', () => {
  const { snapshot, races, racialTraits } = humanSheet();
  const retryRaces = vi.fn();
  const retryTraits = vi.fn();
  const failedRaces = { kind: 'failed', retry: retryRaces } as const;
  const failedTraits = { kind: 'failed', retry: retryTraits } as const;
  const list = (choices: {
    races: CatalogChoicesState;
    racialTraits: CatalogChoicesState;
  }) => {
    const built = view(snapshot, choices).alternates;
    if (built.list.kind !== 'failed') throw new Error('Expected failure');
    expect(built.list.alert).toBe(
      'Alternate racial traits could not be loaded.',
    );
    expect(built.list.retryLabel).toBe('Try again');
    expect(built.options.map((option) => option.name)).toEqual([
      'Heart of the Streets',
    ]);
    expect(built.isChoosingEnabled).toBe(false);
    return built.list;
  };
  list({ races, racialTraits: failedTraits }).retry();
  expect([retryRaces.mock.calls.length, retryTraits.mock.calls.length]).toEqual(
    [0, 1],
  );
  list({ races: failedRaces, racialTraits }).retry();
  expect([retryRaces.mock.calls.length, retryTraits.mock.calls.length]).toEqual(
    [1, 1],
  );
  list({ races: failedRaces, racialTraits: failedTraits }).retry();
  expect([retryRaces.mock.calls.length, retryTraits.mock.calls.length]).toEqual(
    [2, 2],
  );
});

test('opened Alternate racial traits with none on offer read No alternate racial traits available.', () => {
  // A release whose racial traits are all some race's standards.
  const { snapshot, races, standardsOnly } = humanSheet({
    hasAlternate: false,
  });
  if (standardsOnly.kind !== 'ready') throw new Error('Expected the answer');
  expect(standardsOnly.definitions.length).toBeGreaterThan(0);
  const built = view(snapshot, { races, racialTraits: standardsOnly });
  expect(built.alternates.list).toEqual({
    kind: 'empty',
    status: 'No alternate racial traits available.',
  });
  expect(built.alternates.options).toEqual([]);
});

test('closed Alternate racial traits show no line and no cards', () => {
  const { snapshot, races } = humanSheet();
  const built = view(snapshot, { races, racialTraits: closed });
  expect(built.alternates.list).toEqual({ kind: 'closed' });
  expect(built.alternates.options).toEqual([]);
});

test("a selected alternate's options, replacements and their names come from the sheet, with the disclosure closed and no answer, as the list gave them", () => {
  const { snapshot, listed, list } = humanSheet();
  const today = buildCharacterSheetRacesView(listed, list).traitOptions.filter(
    (option) => option.entryId !== null,
  );
  for (const races of [loading, { kind: 'failed', retry: vi.fn() } as const]) {
    const built = view(snapshot, { races, racialTraits: closed });
    expect(built.selectedAlternateOptions).toEqual(today);
  }
  expect(today).toMatchObject([
    {
      name: 'Heart of the Streets',
      entryId: 'streets-row',
      selected: true,
      applicable: true,
      replacementIds: ['human-skilled'],
      replacementNames: ['Skilled'],
    },
  ]);
  // The standards' names the replacement editor offers come from the sheet.
  expect(buildCharacterSheetRacesView(snapshot).standardOptions).toEqual(
    buildCharacterSheetRacesView(listed, list).standardOptions,
  );
});

test('a race answer arriving, or arriving again unchanged, is never a change by another player', () => {
  const { snapshot, races, racialTraits } = humanSheet();
  const again = (state: CatalogChoicesState): CatalogChoicesState =>
    state.kind === 'ready'
      ? {
          ...state,
          definitions: state.definitions.map((entry) => ({ ...entry })),
        }
      : state;
  const first = view(snapshot, {
    races: loading,
    racialTraits: closed,
  }).changeSignature;
  expect(first).toBe(raceChangeSignature(snapshot));
  for (const choices of [
    { races, racialTraits: closed },
    { races, racialTraits },
    { races: again(races), racialTraits: again(racialTraits) },
    { races: { kind: 'failed', retry: vi.fn() } as const, racialTraits },
  ])
    expect(view(snapshot, choices).changeSignature).toBe(first);
  // Another player's change to the sheet's own rows is one.
  expect(
    raceChangeSignature({
      ...snapshot,
      entries: snapshot.entries.filter((entry) => entry.kind !== 'racialTrait'),
    }),
  ).not.toBe(first);
});

test('the race texts name no kind, definition, limit or row count', () => {
  const texts = [
    ...Object.values(raceChoicesCopy),
    ...Object.values(alternateRacialTraitsCopy),
  ].join(' ');
  expect(texts).toBe(
    'Loading races… Races could not be loaded. No races available. Try again Alternate racial traits Loading alternate racial traits… Alternate racial traits could not be loaded. No alternate racial traits available. Try again',
  );
  expect(texts).not.toMatch(/kind|definition|limit|row|\d/i);
});
