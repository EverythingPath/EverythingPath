import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { buildSheet } from './character-sheet-test-fixture';
import {
  buildCatalogBrowserView,
  catalogBrowserCopy,
  catalogBrowserQuestion,
  catalogBrowserSectionLabel,
  catalogBrowserSections,
  type CatalogBrowserSection,
} from './catalog-browser-view-model';
import { CatalogDefinitionBrowser } from './catalog-definition-browser';
import type { SheetCatalog } from './sheet-catalog-context';
import type { CatalogChoicesState } from './use-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';

// Browse catalog by section (kind-choices-browse, PRD #251): what each
// state of the section's answer gives the page, every text, and that a
// ready section lists what Browse catalog lists today from the sheet read's
// catalog list for the same sheet. Today's page is the oracle: it renders
// here with its cards reduced to their names.

vi.mock('./catalog-definition-row', () => ({
  CatalogDefinitionRow: ({
    definition,
  }: {
    definition: { _id: string; name: string };
  }) => createElement('li', { 'data-id': definition._id }, definition.name),
}));
afterEach(cleanup);

type CatalogDefinition = CharacterSheetSnapshot['catalogEntries'][number];

let created = 1_000;
/** A definition as the reads return one: only the fields the page reads matter. */
function definition(
  id: string,
  name: string,
  { kind, ...fields }: { kind: string } & Record<string, unknown>,
) {
  return {
    _id: id,
    _creationTime: created++,
    scope: 'global',
    name,
    ruleIdentity: id,
    stacksWithItself: false,
    sources: [],
    modifiers: [],
    detail: { kind },
    ...fields,
  } as unknown as CatalogDefinition;
}

const own = { scope: 'character', characterId: 'character-1' };
const campaign = { scope: 'campaign', campaignId: 'campaign-1' };

/**
 * One Character's catalog, by the sources the reads take
 * (convex/catalogChoices.ts, `readKindSources`; convex/catalogCopies.ts,
 * `readCatalogChoices`): its own rows (Aim created before Zeal), a
 * browse-only Feat, the campaign's homebrew Feat and its preferred copy of
 * Cleave (which takes the global Cleave's place), and the release's
 * globals: 26 Feats with two named Dodge, two Traits and two Items. The
 * sheet holds its own rows in its load's walk order (Zeal before Aim,
 * convex/lib/characterSheetData.ts), and a Class feature and a Spell with
 * the global original of the Class feature's preferred copy beside it.
 */
function catalog() {
  created = 1_000;
  const aim = definition('own-aim', 'Aim', { kind: 'feat', ...own });
  const zeal = definition('own-zeal', 'Zeal', { kind: 'feat', ...own });
  const ownTrait = definition('own-trait', 'Reactionary', {
    kind: 'trait',
    ...own,
  });
  const ownSpell = definition('own-spell', 'Glimmer', {
    kind: 'spell',
    ...own,
  });
  const browseOnly = definition('browse-feat', 'Mentor', {
    kind: 'feat',
    ...own,
    browseOnly: true,
  });
  const homebrew = definition('campaign-feat', 'Campaign Feat', {
    kind: 'feat',
    ...campaign,
  });
  const cleave = definition('global-cleave', 'Cleave', { kind: 'feat' });
  const cleaveCopy = definition('campaign-cleave', 'Cleave', {
    kind: 'feat',
    ...campaign,
    copiedFrom: cleave._id,
    campaignPreference: true,
  });
  const dodgeA = definition('global-dodge-a', 'Dodge', { kind: 'feat' });
  const dodgeB = definition('global-dodge-b', 'Dodge', { kind: 'feat' });
  const feats = Array.from({ length: 24 }, (_, index) =>
    definition(
      `global-feat-${index}`,
      `Feat ${String(index).padStart(2, '0')}`,
      { kind: 'feat' },
    ),
  );
  const traits = [
    definition('global-trait-a', 'Anatomist', { kind: 'trait' }),
    definition('global-trait-b', 'Bully', { kind: 'trait' }),
  ];
  const items = [
    definition('global-item-a', 'Rope', { kind: 'item' }),
    definition('global-item-b', 'Lantern', { kind: 'item' }),
  ];
  const evasion = definition('global-evasion', 'Evasion', {
    kind: 'classFeature',
  });
  const evasionCopy = definition('campaign-evasion', 'Evasion', {
    kind: 'classFeature',
    ...campaign,
    copiedFrom: evasion._id,
    campaignPreference: true,
  });
  const trapfinding = definition('global-trapfinding', 'Trapfinding', {
    kind: 'classFeature',
  });
  const globals = [dodgeA, ...feats, dodgeB, ...traits, ...items];
  // The sheet read's list today: its own rows in the sheet's order, the
  // browse-only, campaign and global rows; the copy in Cleave's place.
  const list = [
    zeal,
    aim,
    ownTrait,
    ownSpell,
    browseOnly,
    homebrew,
    cleaveCopy,
    ...globals,
  ];
  const sheet = buildSheet();
  // The read carries its list beside the sheet, as `characterSheet.read`
  // does; Browse catalog's entries must not come from it.
  const snapshot = {
    ...sheet,
    catalogView: {
      releaseNumber: 1,
      definitions: list,
      advisories: [],
    } as unknown as CharacterSheetSnapshot['catalogView'],
    catalogEntries: [
      ...sheet.catalogEntries,
      zeal,
      aim,
      ownTrait,
      ownSpell,
      browseOnly,
      trapfinding,
      evasion,
      evasionCopy,
    ],
  } as CharacterSheetSnapshot;
  // byKind('feat') as it answers: own rows by creation, then browse-only,
  // campaign and global rows.
  const featAnswer: CatalogChoicesState = {
    kind: 'ready',
    definitions: [
      aim,
      zeal,
      browseOnly,
      homebrew,
      cleaveCopy,
      dodgeA,
      ...feats,
      dodgeB,
    ],
    heldDefinitionIds: [],
  };
  const traitAnswer: CatalogChoicesState = {
    kind: 'ready',
    definitions: [ownTrait, ...traits],
    heldDefinitionIds: [],
  };
  return {
    snapshot,
    list,
    featAnswer,
    traitAnswer,
    aim,
    zeal,
    cleave,
    cleaveCopy,
    evasion,
    evasionCopy,
  };
}

const loading: CatalogChoicesState = { kind: 'loading' };
const closed: CatalogChoicesState = { kind: 'closed' };

/** What Browse catalog shows today for `list` and `search`: ids, then its lines. */
function today(list: CatalogDefinition[], search: string) {
  render(
    createElement(CatalogDefinitionBrowser, {
      catalog: { definitions: list } as unknown as SheetCatalog,
    }),
  );
  if (search)
    fireEvent.change(
      screen.getByRole('searchbox', { name: 'Search catalog' }),
      {
        target: { value: search },
      },
    );
  const ids = [...document.querySelectorAll('li[data-id]')].map((item) =>
    item.getAttribute('data-id'),
  );
  const overflow = screen.queryByText(/^Showing /)?.textContent ?? null;
  const noMatches = screen.queryByText('No matching entries.') ? true : false;
  cleanup();
  return { ids, overflow, noMatches };
}

function shown(view: ReturnType<typeof buildCatalogBrowserView>) {
  if (view.list.kind !== 'ready')
    throw new Error(`Expected entries: ${view.list.kind}`);
  return view.list;
}

test('before a section is chosen, Browse catalog shows the chooser and Choose what to browse., asks nothing, and its focus home is the chooser', () => {
  const { snapshot } = catalog();
  expect(catalogBrowserQuestion({ isOpen: true, section: null }).isOpen).toBe(
    false,
  );
  const view = buildCatalogBrowserView(snapshot, {
    section: null,
    choices: closed,
    search: '',
  });
  expect(view.list).toEqual({
    kind: 'unchosen',
    status: 'Choose what to browse.',
  });
  expect(view.chooser.legend).toBe('What to browse');
  expect(view.chooser.options.every((option) => !option.isChecked)).toBe(true);
  expect(view.search).toEqual({
    label: 'Search catalog',
    value: '',
    isEnabled: false,
  });
  expect(view.home).toBe('chooser');
});

test('a section asked by kind asks byKind for that section alone, only while Browse catalog is open', () => {
  for (const section of catalogBrowserSections) {
    const asked = section !== 'classFeature' && section !== 'spell';
    expect(catalogBrowserQuestion({ isOpen: true, section })).toEqual({
      request: {
        kind: 'byKind',
        definitionKind: asked ? section : 'feat',
      },
      isOpen: asked,
    });
    expect(catalogBrowserQuestion({ isOpen: false, section }).isOpen).toBe(
      false,
    );
  }
});

test('Class features and Spells are never asked: they list the sheet’s own rows at once, whatever the answer, without an original beside its preferred copy', () => {
  const { snapshot, evasion, evasionCopy } = catalog();
  for (const choices of [
    closed,
    loading,
    { kind: 'failed', retry: vi.fn() } as const,
  ]) {
    const features = shown(
      buildCatalogBrowserView(snapshot, {
        section: 'classFeature',
        choices,
        search: '',
      }),
    );
    expect(features.entries.map(({ definition }) => definition._id)).toEqual([
      evasionCopy._id,
      'global-trapfinding',
    ]);
    expect(features.entries.map(({ key }) => key)).toEqual([
      evasion._id,
      'global-trapfinding',
    ]);
    const spells = shown(
      buildCatalogBrowserView(snapshot, {
        section: 'spell',
        choices,
        search: '',
      }),
    );
    expect(spells.entries.map(({ definition }) => definition.name)).toEqual([
      'Glimmer',
    ]);
  }
});

test('a section shows Loading catalog… and no entries until its answer arrives', () => {
  const { snapshot } = catalog();
  for (const choices of [loading, closed]) {
    const view = buildCatalogBrowserView(snapshot, {
      section: 'feat',
      choices,
      search: 'Dod',
    });
    expect(view.list).toEqual({ kind: 'loading', status: 'Loading catalog…' });
    expect(view.search).toEqual({
      label: 'Search catalog',
      value: 'Dod',
      isEnabled: false,
    });
    expect(view.home).toBe('status');
    expect(
      view.chooser.options.find((option) => option.isChecked)?.section,
    ).toBe('feat');
  }
});

test('a failed section reads "<Noun> could not be loaded." with the noun its option reads, and Try again asks again', () => {
  const { snapshot } = catalog();
  for (const section of catalogBrowserSections) {
    if (section === 'classFeature' || section === 'spell') continue;
    const retry = vi.fn();
    const view = buildCatalogBrowserView(snapshot, {
      section,
      choices: { kind: 'failed', retry },
      search: '',
    });
    expect(view.list).toEqual({
      kind: 'failed',
      alert: `${catalogBrowserSectionLabel(section)} could not be loaded.`,
      retryLabel: 'Try again',
      retry,
    });
    expect(view.home).toBe('retry');
    expect(view.search.isEnabled).toBe(false);
  }
  expect(catalogBrowserCopy.failed('feat')).toBe('Feats could not be loaded.');
});

test('a section with nothing on offer reads No catalog entries available. and keeps the chooser and the search text', () => {
  const { snapshot } = catalog();
  const view = buildCatalogBrowserView(snapshot, {
    section: 'condition',
    choices: { kind: 'ready', definitions: [], heldDefinitionIds: [] },
    search: 'Dod',
  });
  expect(view.list).toEqual({
    kind: 'empty',
    status: 'No catalog entries available.',
  });
  expect(view.chooser.options).toHaveLength(catalogBrowserSections.length);
  expect(view.search).toEqual({
    label: 'Search catalog',
    value: 'Dod',
    isEnabled: false,
  });
  expect(view.home).toBe('status');
});

test('a ready section lists what Browse catalog lists today from the sheet’s catalog list for that section, card for card, the answer fed in the order byKind gives it', () => {
  const { snapshot, list, featAnswer, traitAnswer } = catalog();
  for (const [section, choices] of [
    ['feat', featAnswer],
    ['trait', traitAnswer],
  ] as const)
    for (const search of ['', 'o', 'dodge', 'nothing like it']) {
      const before = today(
        list.filter((row) => row.detail.kind === section),
        search,
      );
      const view = buildCatalogBrowserView(snapshot, {
        section,
        choices,
        search,
      });
      const ready = shown(view);
      expect(ready.entries.map(({ definition }) => definition._id)).toEqual(
        before.ids,
      );
      expect(ready.overflow).toBe(before.overflow);
      expect(ready.status !== null).toBe(before.noMatches);
    }
});

test('a section’s entries come by name, ties in the answer’s order: a Character’s own in creation order whatever order the sheet holds them in', () => {
  const { snapshot, aim } = catalog();
  const older = {
    ...aim,
    _id: 'own-older',
    _creationTime: 1,
    name: 'Homebrew',
  } as CatalogDefinition;
  const newer = {
    ...aim,
    _id: 'own-newer',
    _creationTime: 2,
    name: 'Homebrew',
  } as CatalogDefinition;
  const answer: CatalogChoicesState = {
    kind: 'ready',
    definitions: [older, newer],
    heldDefinitionIds: [],
  };
  for (const sheetOrder of [
    [newer, older],
    [older, newer],
  ]) {
    // The read's list holds the Character's own rows in the sheet's order.
    const read = {
      catalogEntries: [...sheetOrder, ...snapshot.catalogEntries],
      catalogView: {
        releaseNumber: 1,
        definitions: sheetOrder,
        advisories: [],
      },
    };
    const view = buildCatalogBrowserView(read, {
      section: 'feat',
      choices: answer,
      search: '',
    });
    expect(shown(view).entries.map(({ definition }) => definition._id)).toEqual(
      ['own-older', 'own-newer'],
    );
  }
});

test('the search text survives a change of section and searches only the chosen section', () => {
  const { snapshot, featAnswer, traitAnswer } = catalog();
  const feats = buildCatalogBrowserView(snapshot, {
    section: 'feat',
    choices: featAnswer,
    search: 'a',
  });
  const traits = buildCatalogBrowserView(snapshot, {
    section: 'trait',
    choices: traitAnswer,
    search: 'a',
  });
  expect(traits.search.value).toBe('a');
  expect(
    shown(traits).entries.map(({ definition }) => definition.name),
  ).toEqual(['Anatomist', 'Reactionary']);
  expect(
    shown(feats).entries.every(
      ({ definition }) => definition.detail.kind === 'feat',
    ),
  ).toBe(true);
});

test('a section shows at most 25 entries, then Showing 25 of N. Search to narrow the list.; a search matching none reads No matching entries.', () => {
  const { snapshot, featAnswer } = catalog();
  const all = shown(
    buildCatalogBrowserView(snapshot, {
      section: 'feat',
      choices: featAnswer,
      search: '',
    }),
  );
  expect(all.entries).toHaveLength(25);
  expect(all.overflow).toBe('Showing 25 of 31. Search to narrow the list.');
  expect(all.status).toBeNull();
  expect(all.label).toBe('Catalog entries');
  const none = buildCatalogBrowserView(snapshot, {
    section: 'feat',
    choices: featAnswer,
    search: 'nothing like it',
  });
  expect(shown(none).entries).toEqual([]);
  expect(shown(none).status).toBe('No matching entries.');
  expect(shown(none).overflow).toBeNull();
  // A section with entries keeps the search field as its home, matches or not.
  expect(none.home).toBe('search');
  expect(none.search.isEnabled).toBe(true);
});

test('a campaign’s preferred copy keeps its original’s card key, so its open controls stay with it', () => {
  const { snapshot, featAnswer, cleave, cleaveCopy } = catalog();
  const view = buildCatalogBrowserView(snapshot, {
    section: 'feat',
    choices: featAnswer,
    search: 'cleave',
  });
  expect(shown(view).entries).toEqual([
    { key: cleave._id, definition: cleaveCopy },
  ]);
});

test('an answer arriving again unchanged gives the same view, so nothing reads as a change by another player', () => {
  const { snapshot, featAnswer } = catalog();
  if (featAnswer.kind !== 'ready') throw new Error('Expected the answer');
  const again: CatalogChoicesState = {
    kind: 'ready',
    definitions: featAnswer.definitions.map((row) => ({ ...row })),
    heldDefinitionIds: [...featAnswer.heldDefinitionIds],
  };
  const first = buildCatalogBrowserView(snapshot, {
    section: 'feat',
    choices: featAnswer,
    search: '',
  });
  const second = buildCatalogBrowserView(snapshot, {
    section: 'feat',
    choices: again,
    search: '',
  });
  expect(second).toEqual(first);
  expect(Object.keys(second)).toEqual(['chooser', 'search', 'list', 'home']);
});

test('the chooser’s options are the Sheet entries section names, Races for the race section, in the Sheet entries order', () => {
  const { snapshot } = catalog();
  const view = buildCatalogBrowserView(snapshot, {
    section: 'trait',
    choices: loading,
    search: '',
  });
  expect(view.chooser.options).toEqual(
    (
      [
        ['race', 'Races'],
        ['racialTrait', 'Racial traits'],
        ['archetype', 'Archetypes'],
        ['classFeature', 'Class features'],
        ['feat', 'Feats'],
        ['trait', 'Traits'],
        ['manual', 'Personal adjustments'],
        ['item', 'Items'],
        ['spell', 'Spells'],
        ['spellEffect', 'Spell Effects'],
        ['condition', 'Conditions'],
      ] as [CatalogBrowserSection, string][]
    ).map(([section, label]) => ({
      section,
      label,
      isChecked: section === 'trait',
    })),
  );
});

test('Browse catalog’s texts name no kind, definition, limit or row count', () => {
  const { failed, overflow, ...lines } = catalogBrowserCopy;
  const texts = [
    ...Object.values(lines),
    overflow(25, 40),
    ...catalogBrowserSections.flatMap((section) =>
      section === 'classFeature' || section === 'spell'
        ? [catalogBrowserSectionLabel(section)]
        : [catalogBrowserSectionLabel(section), failed(section)],
    ),
  ];
  for (const text of texts)
    expect(text).not.toMatch(/\bkind\b|definition|limit|\brows?\b|cap\b/i);
});
