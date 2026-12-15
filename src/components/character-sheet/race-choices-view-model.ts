import {
  findSelectedRaceId,
  listRaceEquivalenceOptions,
  listRaceNames,
  listRaceOptions,
  listRacialTraitOptions,
  listSelectedAlternateOptions,
  mergeRaceCatalog,
  type RaceOptionView,
  type RacialChoiceRowView,
  type RacialTraitOptionView,
} from './character-sheet-races-view-model';
import type { ChoiceOption } from './choice-select';
import type { CatalogChoicesState } from './use-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';

// The Race block's cards, race equivalence choices and "Alternate racial
// traits" from the block's own race answer and, while the disclosure is
// open, its racial trait answer (docs/catalog-kind-pickers-ui-contract.md,
// "Races").

type CatalogEntry = CharacterSheetSnapshot['catalogEntries'][number];

/** The texts the Race cards and the equivalence choices show from the race answer. */
export const raceChoicesCopy = {
  loading: 'Loading races…',
  failed: 'Races could not be loaded.',
  empty: 'No races available.',
  retry: 'Try again',
} as const;

/** The texts of the "Alternate racial traits" disclosure. */
export const alternateRacialTraitsCopy = {
  trigger: 'Alternate racial traits',
  loading: 'Loading alternate racial traits…',
  failed: 'Alternate racial traits could not be loaded.',
  empty: 'No alternate racial traits available.',
  retry: 'Try again',
} as const;

type Failed = {
  kind: 'failed';
  alert: string;
  retryLabel: string;
  retry: () => void;
};

/** The Race cards' place beside the cards they show. */
export type RaceCardsList =
  | { kind: 'loading'; status: string }
  | Failed
  | { kind: 'empty'; status: string }
  | { kind: 'ready' };

/** What the opened disclosure shows beside its cards; `closed` while it is shut. */
export type AlternateRacialTraitsList =
  | { kind: 'closed' }
  | { kind: 'loading'; status: string }
  | Failed
  | { kind: 'empty'; status: string }
  | { kind: 'ready' };

/** One race equivalence choice, as its select shows it. */
export type RaceEquivalenceControl = {
  /** The value shown; never written back: only the player's choice saves. */
  value: string;
  options: ChoiceOption[];
  /** The empty choice's label, or null for the control's own. */
  emptyLabel: string | null;
  /** The sheet's blue outline for a missing choice. */
  isMissing: boolean;
  /** False while the races load or fail and under maintenance. */
  isEnabled: boolean;
  /** Described by the cards' failure line. */
  isDescribedByFailure: boolean;
};

/**
 * What tells another player's change to the Race block: the sheet's own
 * rows alone (its race, racial trait and race equivalence Selections and
 * rows, and the definitions of those kinds it holds), never a loaded
 * answer, so an answer arriving or arriving again is no change.
 */
export function raceChangeSignature(snapshot: CharacterSheetSnapshot) {
  const equivalenceIds = new Set<string>(
    snapshot.catalogEntries
      .filter((entry) => entry.countsAsRaces !== undefined)
      .map((entry) => entry._id),
  );
  return JSON.stringify({
    racial: snapshot.calculated.racial,
    entries: snapshot.entries.filter(
      (entry) =>
        entry.kind === 'race' ||
        entry.kind === 'racialTrait' ||
        ('catalogEntryId' in entry && equivalenceIds.has(entry.catalogEntryId)),
    ),
    resolved: snapshot.calculated.resolvedEntries.filter(
      ({ entry }) =>
        entry.kind === 'race' ||
        entry.kind === 'racialTrait' ||
        ('catalogEntryId' in entry && equivalenceIds.has(entry.catalogEntryId)),
    ),
    catalog: snapshot.catalogEntries.filter(
      (entry) =>
        entry.detail.kind === 'race' ||
        entry.detail.kind === 'racialTrait' ||
        entry.countsAsRaces !== undefined,
    ),
  });
}

/** The failure of the given answers, its `retry` asking again each that failed. */
function failureOf(
  states: readonly CatalogChoicesState[],
  copy: { failed: string; retry: string },
): Failed | null {
  const retries = states.flatMap((state) =>
    state.kind === 'failed' ? [state.retry] : [],
  );
  if (retries.length === 0) return null;
  return {
    kind: 'failed',
    alert: copy.failed,
    retryLabel: copy.retry,
    retry: () => retries.forEach((retry) => retry()),
  };
}

/**
 * The cards until the race answer is ready: exactly one for each active race
 * row, from the sheet alone, never another race the sheet holds. The card is
 * the row's own definition's when the sheet's cards (`listRaceOptions` over
 * the sheet alone) have it; else the first of the sheet's cards with the
 * row's Rule Identity; else (a statistics copy held alone, which the sheet's
 * cards leave out) one built from the row's own definition: its name, size
 * and creature types. No second card of one Rule Identity.
 */
function recordedRaceOptions(snapshot: CharacterSheetSnapshot) {
  const sheetCards = listRaceOptions(snapshot, undefined, []);
  const definitionOf = (definitionId: string) =>
    snapshot.catalogEntries.find((row) => row._id === definitionId);
  const cards: RaceOptionView[] = [];
  const identities = new Set<string>();
  for (const entry of snapshot.entries) {
    if (entry.kind !== 'race' || !entry.active) continue;
    const definition = definitionOf(entry.catalogEntryId);
    if (
      definition?.detail.kind !== 'race' ||
      identities.has(definition.ruleIdentity)
    )
      continue;
    identities.add(definition.ruleIdentity);
    cards.push(
      sheetCards.find((card) => card.catalogEntryId === definition._id) ??
        sheetCards.find(
          (card) =>
            definitionOf(card.catalogEntryId)?.ruleIdentity ===
            definition.ruleIdentity,
        ) ??
        builtRaceCard(definition),
    );
  }
  return cards;
}

/** A card from a race definition alone: its name, size and creature types. */
function builtRaceCard(definition: CatalogEntry): RaceOptionView {
  const detail = definition.detail.kind === 'race' ? definition.detail : null;
  return {
    catalogEntryId: definition._id,
    name: definition.name,
    unavailableReason: null,
    size: detail?.size ?? null,
    creatureTypes: detail?.creatureTypes ?? [],
  };
}

/**
 * A race equivalence choice from the race answer. Ready, the races the
 * Character can choose by name (`listRaceEquivalenceOptions`), each race
 * named after the first of its definitions in the answer's order; a saved
 * race the answer does not offer as choosable (absent, or held as retired)
 * reads `Unavailable race`. While the races load, the saved
 * value shows with the status line's text in place of a name; after a
 * failure the choice shows empty, described by the cards' failure line. The
 * control is disabled in both, and the saved value is never changed by an
 * answer.
 */
function equivalenceControl(
  row: Pick<RacialChoiceRowView, 'choice' | 'raceChoices' | 'counting'>,
  {
    names,
    races,
    isReadOnly,
  }: {
    names: Readonly<Record<string, string>> | null;
    races: CatalogChoicesState;
    isReadOnly: boolean;
  },
): RaceEquivalenceControl {
  const choice =
    row.choice !== null && row.raceChoices.includes(row.choice)
      ? row.choice
      : '';
  if (names)
    return {
      value: choice,
      options: listRaceEquivalenceOptions(row.raceChoices, names, choice),
      emptyLabel: null,
      isMissing: row.counting && choice === '',
      isEnabled: !isReadOnly,
      isDescribedByFailure: false,
    };
  if (races.kind === 'failed')
    return {
      value: '',
      options: [],
      emptyLabel: null,
      isMissing: false,
      isEnabled: false,
      isDescribedByFailure: true,
    };
  return {
    value: choice,
    options:
      choice === ''
        ? []
        : [{ value: choice, label: raceChoicesCopy.loading, disabled: true }],
    emptyLabel: raceChoicesCopy.loading,
    isMissing: false,
    isEnabled: false,
    isDescribedByFailure: false,
  };
}

/**
 * What the Race block shows from its race answer (`byKind('race')`, asked
 * while the block is mounted) and its racial trait answer
 * (`byKind('racialTrait')`, asked while "Alternate racial traits" is open;
 * `closed` otherwise):
 *
 * - `cards`: the Race cards' status line, failure or empty line, and the
 *   cards. Ready, the cards of the answer's races in the answer's order (a
 *   Character's own in creation order), then the races only the sheet
 *   holds: the cards the sheet's catalog list gave, in that order. Until
 *   then exactly one card for each active race row (`recordedRaceOptions`),
 *   and the checked card is one of them. No race is a card in every state.
 * - `equivalenceFor(row)`: a race equivalence choice (`RaceEquivalenceControl`).
 * - `alternates`: the opened disclosure's line and cards, ready only when
 *   both answers are, in the answers' order (a Character's own in creation
 *   order); until then only the alternates the sheet records as
 *   Selections, with choosing off.
 * - `selectedAlternateOptions`: each recorded alternate's option, from the
 *   sheet alone, for its row's own controls.
 *
 * Under read-only maintenance the lists load and show; choosing is off and
 * described by the block's reason. `changeSignature` reads the sheet alone.
 */
export function buildRaceChoicesView(
  snapshot: CharacterSheetSnapshot,
  {
    races,
    racialTraits,
    isReadOnly,
  }: {
    races: CatalogChoicesState;
    racialTraits: CatalogChoicesState;
    /** Read-only maintenance. */
    isReadOnly: boolean;
  },
) {
  const raceAnswer = races.kind === 'ready' ? races : null;
  const cards = buildRaceCards(snapshot, races);
  const names = raceAnswer
    ? listRaceNames(
        snapshot,
        raceAnswer.definitions,
        raceAnswer.heldDefinitionIds,
      )
    : null;
  const alternates = buildAlternates(snapshot, { races, racialTraits });
  return {
    cards: {
      ...cards,
      /** Whether No race and an offered card can be chosen. */
      isChoosingEnabled: !isReadOnly,
    },
    equivalenceFor: (
      row: Pick<RacialChoiceRowView, 'choice' | 'raceChoices' | 'counting'>,
    ) => equivalenceControl(row, { names, races, isReadOnly }),
    alternates: {
      ...alternates,
      /** Whether a card's checkbox can be changed. */
      isChoosingEnabled: alternates.list.kind === 'ready' && !isReadOnly,
    },
    selectedAlternateOptions: listSelectedAlternateOptions(snapshot),
    isChoosingDescribedByReason: isReadOnly,
    changeSignature: raceChangeSignature(snapshot),
  };
}

/**
 * The Race cards' line, cards and checked card from the race answer; until
 * it is ready, the recorded races' cards and a checked card among them, or
 * null (No race).
 */
function buildRaceCards(
  snapshot: CharacterSheetSnapshot,
  races: CatalogChoicesState,
) {
  const raceAnswer = races.kind === 'ready' ? races : null;
  const options: RaceOptionView[] = raceAnswer
    ? listRaceOptions(
        snapshot,
        raceAnswer.definitions,
        raceAnswer.heldDefinitionIds,
      )
    : recordedRaceOptions(snapshot);
  const cardsList: RaceCardsList = raceAnswer
    ? options.length === 0
      ? { kind: 'empty', status: raceChoicesCopy.empty }
      : { kind: 'ready' }
    : (failureOf([races], raceChoicesCopy) ?? {
        kind: 'loading',
        status: raceChoicesCopy.loading,
      });
  const selectedRaceId =
    findSelectedRaceId(
      snapshot,
      mergeRaceCatalog(snapshot, raceAnswer?.definitions),
      options,
    ) ?? null;
  return {
    list: cardsList,
    options,
    selectedRaceId:
      raceAnswer ||
      options.some((option) => option.catalogEntryId === selectedRaceId)
        ? selectedRaceId
        : null,
  };
}

function buildAlternates(
  snapshot: CharacterSheetSnapshot,
  {
    races,
    racialTraits,
  }: { races: CatalogChoicesState; racialTraits: CatalogChoicesState },
): { list: AlternateRacialTraitsList; options: RacialTraitOptionView[] } {
  if (racialTraits.kind === 'closed')
    return { list: racialTraits, options: [] };
  if (races.kind === 'ready' && racialTraits.kind === 'ready') {
    const catalog: CatalogEntry[] = mergeRaceCatalog(snapshot, [
      ...races.definitions,
      ...racialTraits.definitions,
    ]);
    const options = listRacialTraitOptions(snapshot, catalog);
    return {
      list:
        options.length === 0
          ? { kind: 'empty', status: alternateRacialTraitsCopy.empty }
          : { kind: 'ready' },
      options,
    };
  }
  return {
    list: failureOf([races, racialTraits], alternateRacialTraitsCopy) ?? {
      kind: 'loading',
      status: alternateRacialTraitsCopy.loading,
    },
    options: listSelectedAlternateOptions(snapshot),
  };
}
