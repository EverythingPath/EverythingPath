import { withoutReplacedOriginals } from '~/lib/catalog-preferred-copies';
import type { SelectableCatalogSheetEntryKind } from '~/lib/character-sheet-entries';
import { sectionTitles } from './character-sheet-grants-view-model';
import type {
  CatalogChoiceKind,
  CatalogChoicesRequest,
  CatalogChoicesState,
} from './use-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';

// Browse catalog by section (docs/catalog-kind-pickers-ui-contract.md,
// "Browse catalog"): the player chooses a section first, and the search
// runs within it. A section asked by kind loads its own answer
// (`useCatalogChoices` with `byKind`); Class features and Spells list what
// the sheet itself holds and are never asked.

type CatalogDefinition = CharacterSheetSnapshot['catalogEntries'][number];

/** Browse catalog's sections, in the order of the Sheet entries sections. */
export const catalogBrowserSections = [
  'race',
  'racialTrait',
  'archetype',
  'classFeature',
  'feat',
  'trait',
  'manual',
  'item',
  'spell',
  'spellEffect',
  'condition',
] as const satisfies readonly SelectableCatalogSheetEntryKind[];
export type CatalogBrowserSection = (typeof catalogBrowserSections)[number];

/** The sections that list the sheet's own rows, never asked by kind. */
const sheetSections = ['classFeature', 'spell'] as const;
type SheetSection = (typeof sheetSections)[number];
/** A section asked by kind: any but Class features and Spells. */
export type CatalogBrowserAskedSection = Exclude<
  CatalogBrowserSection,
  SheetSection
>;

function isSheetSection(
  section: CatalogBrowserSection,
): section is SheetSection {
  return sheetSections.some((sheetSection) => sheetSection === section);
}

/**
 * Each section's option in the chooser and the noun of its failure line:
 * the Sheet entries section title (`sectionTitles`), but Races, which the
 * Sheet entries list names in the singular.
 */
export function catalogBrowserSectionLabel(section: CatalogBrowserSection) {
  return section === 'race' ? 'Races' : sectionTitles[section];
}

/** The most entries a section shows at once; a search narrows the rest. */
export const catalogBrowserShownLimit = 25;

/** Every text Browse catalog shows from this view model. */
export const catalogBrowserCopy = {
  legend: 'What to browse',
  unchosen: 'Choose what to browse.',
  loading: 'Loading catalog…',
  empty: 'No catalog entries available.',
  /** By the section asked; Class features and Spells are never asked. */
  failed: (section: CatalogBrowserAskedSection) =>
    `${catalogBrowserSectionLabel(section)} could not be loaded.`,
  retry: 'Try again',
  search: 'Search catalog',
  list: 'Catalog entries',
  noMatches: 'No matching entries.',
  overflow: (shown: number, total: number) =>
    `Showing ${shown} of ${total}. Search to narrow the list.`,
} as const;

/**
 * The one question Browse catalog asks: `byKind` of the chosen section,
 * only while Browse catalog is open with a section that is asked by kind.
 * With none chosen, or Class features or Spells, nothing is asked.
 */
export function catalogBrowserQuestion({
  isOpen,
  section,
}: {
  /** Browse catalog's disclosure is open. */
  isOpen: boolean;
  section: CatalogBrowserSection | null;
}): {
  request: Extract<CatalogChoicesRequest, { kind: 'byKind' }>;
  isOpen: boolean;
} {
  const asked: CatalogChoiceKind =
    section !== null && !isSheetSection(section) ? section : 'feat';
  return {
    request: { kind: 'byKind', definitionKind: asked },
    isOpen: isOpen && section !== null && !isSheetSection(section),
  };
}

/** One entry: its definition and the key its card keeps. */
export type CatalogBrowserEntry = {
  /**
   * A campaign's preferred copy keeps its original's key while the
   * original is not listed, so the card's open controls stay with it.
   */
  key: string;
  definition: CatalogDefinition;
};

/** Where Browse catalog's entries go, by state. */
export type CatalogBrowserList =
  | { kind: 'unchosen'; status: string }
  | { kind: 'loading'; status: string }
  | { kind: 'failed'; alert: string; retryLabel: string; retry: () => void }
  | { kind: 'empty'; status: string }
  | {
      kind: 'ready';
      label: string;
      entries: CatalogBrowserEntry[];
      /** "No matching entries." when the search matches none, else null. */
      status: string | null;
      /** "Showing 25 of 40. …" when the matches pass the limit, else null. */
      overflow: string | null;
    };

/**
 * The element that holds focus in each state: the chooser when nothing is
 * chosen, the status line while loading or empty, Try again when failed,
 * the search field when ready.
 */
export type CatalogBrowserFocusHome = 'chooser' | 'status' | 'retry' | 'search';

/** A section's rows before the search: the answer's, or the sheet's own. */
function sectionRows(
  snapshot: Pick<CharacterSheetSnapshot, 'catalogEntries'>,
  section: CatalogBrowserSection,
  choices: CatalogChoicesState,
): CatalogDefinition[] | Exclude<CatalogChoicesState, { kind: 'ready' }> {
  if (isSheetSection(section))
    return withoutReplacedOriginals(
      snapshot.catalogEntries.filter(
        (definition) => definition.detail.kind === section,
      ),
    );
  if (choices.kind !== 'ready') return choices;
  return choices.definitions.filter(
    (definition) => definition.detail.kind === section,
  );
}

function cardKey(definition: CatalogDefinition, listedIds: Set<string>) {
  const original = definition.campaignPreference
    ? definition.copiedFrom
    : undefined;
  return original && !listedIds.has(original) ? original : definition._id;
}

/**
 * What Browse catalog shows: the chooser, the search field and, by state,
 * the line or the entries. A section's entries match the search text by
 * name and come sorted by name, ties in the order the answer (or the sheet)
 * gives them, at most `catalogBrowserShownLimit`. The search text is kept
 * whatever the section; it searches only once the section has entries.
 */
export function buildCatalogBrowserView(
  snapshot: Pick<CharacterSheetSnapshot, 'catalogEntries'>,
  {
    section,
    choices,
    search,
  }: {
    section: CatalogBrowserSection | null;
    /** The state of `catalogBrowserQuestion`'s question. */
    choices: CatalogChoicesState;
    search: string;
  },
) {
  const chooser = {
    legend: catalogBrowserCopy.legend,
    options: catalogBrowserSections.map((option) => ({
      section: option,
      label: catalogBrowserSectionLabel(option),
      isChecked: option === section,
    })),
  };
  let list: CatalogBrowserList;
  let home: CatalogBrowserFocusHome;
  if (section === null) {
    list = { kind: 'unchosen', status: catalogBrowserCopy.unchosen };
    home = 'chooser';
  } else {
    const rows = sectionRows(snapshot, section, choices);
    if (!Array.isArray(rows)) {
      if (rows.kind === 'failed' && !isSheetSection(section)) {
        list = {
          kind: 'failed',
          alert: catalogBrowserCopy.failed(section),
          retryLabel: catalogBrowserCopy.retry,
          retry: rows.retry,
        };
        home = 'retry';
      } else {
        list = { kind: 'loading', status: catalogBrowserCopy.loading };
        home = 'status';
      }
    } else if (rows.length === 0) {
      list = { kind: 'empty', status: catalogBrowserCopy.empty };
      home = 'status';
    } else {
      const listedIds = new Set<string>(rows.map(({ _id }) => _id));
      const needle = search.trim().toLocaleLowerCase();
      const matches = rows
        .filter((definition) =>
          definition.name.toLocaleLowerCase().includes(needle),
        )
        .sort((left, right) => left.name.localeCompare(right.name));
      const shown = matches.slice(0, catalogBrowserShownLimit);
      list = {
        kind: 'ready',
        label: catalogBrowserCopy.list,
        entries: shown.map((definition) => ({
          key: cardKey(definition, listedIds),
          definition,
        })),
        status: shown.length === 0 ? catalogBrowserCopy.noMatches : null,
        overflow:
          matches.length > shown.length
            ? catalogBrowserCopy.overflow(shown.length, matches.length)
            : null,
      };
      home = 'search';
    }
  }
  return {
    chooser,
    search: {
      label: catalogBrowserCopy.search,
      value: search,
      isEnabled: list.kind === 'ready',
    },
    list,
    home,
  };
}
