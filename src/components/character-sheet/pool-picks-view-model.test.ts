import { expect, test } from 'vitest';
import { characterId } from './character-sheet-test-fixture';
import {
  buildPoolPicksSheet,
  exploitGrantKey,
  secondExploitGrantKey,
  secondExploiter,
} from './pool-picks-test-fixture';
import { buildPoolPicksView, poolOption } from './pool-picks-view-model';
import type { CharacterSheetSnapshot } from './use-character-sheet';

type CatalogEntry = CharacterSheetSnapshot['catalogEntries'][number];

/**
 * The view of a sheet. Every fixture here goes through it: its slots'
 * labels, the selects' accessible names, all differ.
 */
function viewOf(snapshot: CharacterSheetSnapshot, choices?: CatalogEntry[]) {
  const view = buildPoolPicksView(snapshot, choices);
  const labels = view.flatMap(({ slots }) => slots.map(({ label }) => label));
  expect(new Set(labels).size, labels.join(' | ')).toBe(labels.length);
  return view;
}

/** Each slot as the screen shows it. */
function shown(snapshot: CharacterSheetSnapshot, choices?: CatalogEntry[]) {
  return viewOf(snapshot, choices).map((feature) => ({
    name: feature.name,
    next: feature.nextLevelText,
    slots: feature.slots.map((slot) => ({
      label: slot.label,
      empty: slot.emptyLabel,
      value: slot.value,
      missing: slot.missing,
      dimmed: slot.dimmed,
      notReached: slot.notReachedText,
      pick: slot.pick && `${slot.pick.name}: ${slot.pick.description}`,
      options: slot.options.map(
        ({ label, disabled }) => `${label}${disabled ? ' (disabled)' : ''}`,
      ),
    })),
  }));
}

test('a Wizard 4 with no exploit: the 1st-level select is missing, and the next level is one line', () => {
  expect(shown(buildPoolPicksSheet({ levels: 4 }))).toEqual([
    {
      name: 'Exploiter Exploit',
      next: 'Next at Wizard level 5',
      slots: [
        {
          label: 'Arcanist Exploit at Wizard level 1',
          empty: 'Choose an arcanist exploit',
          value: '',
          missing: true,
          dimmed: false,
          notReached: null,
          pick: null,
          options: ['Acid Jet', 'Potent Magic', 'Dimensional Slide'],
        },
      ],
    },
  ]);
});

test('a pick shows its name and description; an option picked at another level is disabled there; a pick at a level not reached is dimmed', () => {
  const sheet = buildPoolPicksSheet({
    levels: 5,
    picks: [
      { id: 'acid-1', option: 'acid', classLevel: 1 },
      { id: 'potent-9', option: 'potent', classLevel: 9 },
    ],
  });
  expect(shown(sheet)).toEqual([
    {
      name: 'Exploiter Exploit',
      next: 'Next at Wizard level 9',
      slots: [
        {
          label: 'Arcanist Exploit at Wizard level 1',
          empty: 'Choose an arcanist exploit',
          value: 'acid',
          missing: false,
          dimmed: false,
          notReached: null,
          pick: 'Acid Jet: A jet of acid.',
          options: [
            'Acid Jet',
            'Potent Magic · picked at level 9 (disabled)',
            'Dimensional Slide',
          ],
        },
        {
          label: 'Arcanist Exploit at Wizard level 5',
          empty: 'Choose an arcanist exploit',
          value: '',
          missing: true,
          dimmed: false,
          notReached: null,
          pick: null,
          options: [
            'Acid Jet · picked at level 1 (disabled)',
            'Potent Magic · picked at level 9 (disabled)',
            'Dimensional Slide',
          ],
        },
        {
          label: 'Arcanist Exploit at Wizard level 9',
          empty: 'Choose an arcanist exploit',
          value: 'potent',
          missing: false,
          dimmed: true,
          notReached: 'Wizard level 9 not reached',
          pick: 'Potent Magic: Spells are harder to resist.',
          // Removal only: the pick's own entry, and the empty option.
          options: ['Potent Magic'],
        },
      ],
    },
  ]);
});

test('at a level that takes two picks, an option one select holds is disabled in the other, as picked at this level, and enabled in its own', () => {
  const sheet = buildPoolPicksSheet({
    levels: 4,
    firstLevelCount: 2,
    picks: [{ id: 'acid-1', option: 'acid', classLevel: 1 }],
  });
  expect(
    shown(sheet)[0]?.slots.map(({ label, value, options }) => ({
      label,
      value,
      options,
    })),
  ).toEqual([
    {
      label: 'Arcanist Exploit at Wizard level 1 (1 of 2)',
      value: 'acid',
      options: ['Acid Jet', 'Potent Magic', 'Dimensional Slide'],
    },
    {
      label: 'Arcanist Exploit at Wizard level 1 (2 of 2)',
      value: '',
      options: [
        'Acid Jet · picked at this level (disabled)',
        'Potent Magic',
        'Dimensional Slide',
      ],
    },
  ]);
});

test('without the Archetype the Exploit is not granted: nothing is shown', () => {
  expect(
    shown(
      buildPoolPicksSheet({
        levels: 4,
        isExploiter: false,
        picks: [{ id: 'acid-1', option: 'acid', classLevel: 1 }],
      }),
    ),
  ).toEqual([]);
});

test("a pick outside the pool stays the value as a disabled option; the campaign's preferred copy stands in for a member", () => {
  const copy = {
    ...buildPoolPicksSheet({ levels: 1 }).catalogEntries.find(
      ({ _id }) => _id === 'slide',
    )!,
    _id: 'slide-copy',
    name: 'Dimensional Slide (house)',
    scope: 'campaign',
    campaignPreference: true,
    copiedFrom: 'slide',
    characterId,
  } as unknown as CatalogEntry;
  const outsider = {
    ...copy,
    _id: 'outsider',
    name: 'Alter Enhancements',
    ruleIdentity: 'option/outsider',
    scope: 'character',
    campaignPreference: undefined,
    copiedFrom: undefined,
  } as unknown as CatalogEntry;
  const sheet = buildPoolPicksSheet({
    levels: 1,
    catalog: [outsider],
    picks: [{ id: 'outsider-1', option: 'outsider', classLevel: 1 }],
  });
  expect(shown(sheet, [copy])[0]?.slots[0]).toMatchObject({
    value: 'outsider',
    options: [
      'Acid Jet',
      'Potent Magic',
      'Dimensional Slide (house)',
      'Alter Enhancements · not offered here (disabled)',
    ],
  });
  // The one lookup: the copy's id, name and description for the member.
  expect(poolOption(sheet, [copy], 'slide')).toEqual({
    catalogEntryId: 'slide-copy',
    name: 'Dimensional Slide (house)',
    description: 'A short teleport.',
    ruleIdentity: 'option/slide',
  });
  expect(viewOf(sheet)[0]?.slots[0]?.grantKey).toEqual(exploitGrantKey);
});

/** A campaign copy of an option, which the campaign prefers. */
function preferredCopy(option: string, name: string): CatalogEntry {
  const original = buildPoolPicksSheet({ levels: 1 }).catalogEntries.find(
    ({ _id }) => _id === option,
  );
  return {
    ...original,
    _id: `${option}-copy`,
    name,
    scope: 'campaign',
    campaignPreference: true,
    copiedFrom: option,
    characterId,
  } as unknown as CatalogEntry;
}

test('a pick at a level not reached is removal only: its own entry and the empty option, nothing else enabled', () => {
  const sheet = buildPoolPicksSheet({
    levels: 4,
    picks: [{ id: 'potent-5', option: 'potent', classLevel: 5 }],
  });
  const slot = viewOf(sheet)[0]?.slots.find(
    ({ classLevel }) => classLevel === 5,
  );
  expect(slot).toMatchObject({
    reached: false,
    removalOnly: true,
    dimmed: true,
    value: 'potent',
    options: [
      {
        value: 'potent',
        label: 'Potent Magic',
        name: 'Potent Magic',
        disabled: false,
      },
    ],
  });
});

test('a pool pick stored without a level is a removal-only slot after the levels, and its option reads as picked at every level', () => {
  const sheet = buildPoolPicksSheet({
    levels: 5,
    picks: [{ id: 'slide-none', option: 'slide' }],
  });
  expect(shown(sheet)[0]?.slots).toEqual([
    {
      label: 'Arcanist Exploit at Wizard level 1',
      empty: 'Choose an arcanist exploit',
      value: '',
      missing: true,
      dimmed: false,
      notReached: null,
      pick: null,
      options: [
        'Acid Jet',
        'Potent Magic',
        'Dimensional Slide · picked without a level (disabled)',
      ],
    },
    {
      label: 'Arcanist Exploit at Wizard level 5',
      empty: 'Choose an arcanist exploit',
      value: '',
      missing: true,
      dimmed: false,
      notReached: null,
      pick: null,
      options: [
        'Acid Jet',
        'Potent Magic',
        'Dimensional Slide · picked without a level (disabled)',
      ],
    },
    {
      label: 'Arcanist Exploit without a level',
      empty: 'Choose an arcanist exploit',
      value: 'slide',
      missing: false,
      dimmed: false,
      notReached: 'Picked without a level',
      pick: 'Dimensional Slide: A short teleport.',
      options: ['Dimensional Slide'],
    },
  ]);
  expect(viewOf(sheet)[0]?.slots[2]).toMatchObject({
    classLevel: null,
    removalOnly: true,
  });
});

test("a saved pick shows its own entry's name and description after the campaign comes to prefer a copy; the empty levels offer the copy", () => {
  const sheet = buildPoolPicksSheet({
    levels: 5,
    picks: [{ id: 'slide-1', option: 'slide', classLevel: 1 }],
  });
  const [atFirst, atFifth] =
    shown(sheet, [preferredCopy('slide', 'Dimensional Slide (house)')])[0]
      ?.slots ?? [];
  expect(atFirst).toMatchObject({
    value: 'slide',
    pick: 'Dimensional Slide: A short teleport.',
    options: ['Acid Jet', 'Potent Magic', 'Dimensional Slide'],
  });
  expect(atFifth?.options).toEqual([
    'Acid Jet',
    'Potent Magic',
    'Dimensional Slide (house) · picked at level 1 (disabled)',
  ]);
});

test("two features' slots that would read the same lead with the feature's name; a label no other feature shares stays as it is", () => {
  const sheet = buildPoolPicksSheet({
    levels: 1,
    catalog: secondExploiter.catalog,
    extraEntries: secondExploiter.entries,
    picks: [
      {
        id: 'acid-second',
        option: 'acid',
        classLevel: 1,
        grantKey: secondExploitGrantKey,
      },
    ],
  });
  expect(
    viewOf(sheet).map(({ name, slots, nextLevelText }) => [
      name,
      slots.map(({ label }) => label),
      nextLevelText,
    ]),
  ).toEqual([
    [
      'Exploiter Exploit',
      ['Exploiter Exploit: Arcanist Exploit at Wizard level 1'],
      'Next at Wizard level 5',
    ],
    [
      'Second Exploit',
      ['Second Exploit: Arcanist Exploit at Wizard level 1'],
      'Next at Wizard level 5',
    ],
  ]);
  expect(viewOf(buildPoolPicksSheet({ levels: 1 }))[0]?.slots[0]?.label).toBe(
    'Arcanist Exploit at Wizard level 1',
  );
});

test('slots still reading the same after the feature names lead them are numbered in the sheet order: two Grants of one name, two picks without a level', () => {
  const sheet = buildPoolPicksSheet({
    levels: 1,
    catalog: secondExploiter.catalog.map((row) =>
      row._id === 'second-exploit'
        ? { ...row, name: 'Exploiter Exploit' }
        : row,
    ),
    extraEntries: secondExploiter.entries,
    picks: [
      { id: 'acid-none', option: 'acid' },
      { id: 'slide-none', option: 'slide' },
    ],
  });
  expect(
    viewOf(sheet).map(({ slots }) => slots.map(({ label }) => label)),
  ).toEqual([
    [
      'Exploiter Exploit: Arcanist Exploit at Wizard level 1 (1)',
      'Arcanist Exploit without a level (1)',
      'Arcanist Exploit without a level (2)',
    ],
    ['Exploiter Exploit: Arcanist Exploit at Wizard level 1 (2)'],
  ]);
});

test('a kept Exploit whose class has no level left shows its stored picks, removal only; the next level is the first; no empty select', () => {
  const sheet = buildPoolPicksSheet({
    levels: 0,
    extraEntries: [
      {
        _id: 'exploit-kept',
        kind: 'classFeature',
        catalogEntryId: 'exploit',
        grantKey: exploitGrantKey,
        kept: true,
        state: { kind: 'classFeature', notes: 'Kept' },
      },
    ],
    picks: [
      { id: 'acid-1', option: 'acid', classLevel: 1 },
      { id: 'potent-5', option: 'potent', classLevel: 5 },
    ],
  });
  const [feature] = viewOf(sheet);
  expect(shown(sheet)).toEqual([
    {
      name: 'Exploiter Exploit',
      next: 'Next at Wizard level 1',
      slots: [
        {
          label: 'Arcanist Exploit at Wizard level 1',
          empty: 'Choose an arcanist exploit',
          value: 'acid',
          missing: false,
          dimmed: true,
          notReached: 'Wizard level 1 not reached',
          pick: 'Acid Jet: A jet of acid.',
          options: ['Acid Jet'],
        },
        {
          label: 'Arcanist Exploit at Wizard level 5',
          empty: 'Choose an arcanist exploit',
          value: 'potent',
          missing: false,
          dimmed: true,
          notReached: 'Wizard level 5 not reached',
          pick: 'Potent Magic: Spells are harder to resist.',
          options: ['Potent Magic'],
        },
      ],
    },
  ]);
  expect(feature?.slots.map(({ removalOnly }) => removalOnly)).toEqual([
    true,
    true,
  ]);
});

test('a kept Exploit whose class has no level left: a pick without a level is dimmed and removal only too', () => {
  const sheet = buildPoolPicksSheet({
    levels: 0,
    extraEntries: [
      {
        _id: 'exploit-kept',
        kind: 'classFeature',
        catalogEntryId: 'exploit',
        grantKey: exploitGrantKey,
        kept: true,
        state: { kind: 'classFeature', notes: 'Kept' },
      },
    ],
    picks: [{ id: 'slide-none', option: 'slide' }],
  });
  expect(
    viewOf(sheet)[0]?.slots.map(
      ({
        label,
        classLevel,
        reached,
        dimmed,
        removalOnly,
        notReachedText,
      }) => ({
        label,
        classLevel,
        reached,
        dimmed,
        removalOnly,
        notReachedText,
      }),
    ),
  ).toEqual([
    {
      label: 'Arcanist Exploit without a level',
      classLevel: null,
      reached: false,
      dimmed: true,
      removalOnly: true,
      notReachedText: 'Picked without a level',
    },
  ]);
});
