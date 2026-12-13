import { expect, test } from 'vitest';
import type { CharacterSheetCatalogEntry, SheetEntry } from './character-sheet';
import { resolveCharacterSheetGrants } from './character-sheet-grants';
import {
  readPoolPrompts as readPoolPromptsUnchecked,
  type PoolPromptSheet,
} from './character-sheet-pool-prompts';
import { promptPickKind } from './character-sheet-prompt-picks';

// pool-pick-data: the pool prompts a pick screen reads, from sheets whose
// Grants the resolver works out as the sheet does. The fixture is a
// Barbarian whose Rage Powers (2nd) has pools at 2nd and 4th and an open
// prompt, and an Exploiter Wizard whose added Exploit (1st) has pools at
// 1st, 5th and 9th, as the released Exploiter Exploit has at 1, 5, 9, 13
// and 17.

const member = (id: string) => ({
  catalogEntryId: id,
  ruleIdentity: `option/${id}`,
});
const option = (id: string, name: string): CharacterSheetCatalogEntry => ({
  _id: id,
  name,
  ruleIdentity: `option/${id}`,
  modifiers: [],
  detail: { kind: 'classFeature' },
});
const classOf = (
  id: string,
  name: string,
  featuresByLevel: { classLevel: number; catalogEntryId: string }[] = [],
): CharacterSheetCatalogEntry => ({
  _id: id,
  name,
  ruleIdentity: `class/${id}`,
  modifiers: [],
  detail: {
    kind: 'class',
    classKind: 'base',
    hitDie: 6,
    bab: 'half',
    saves: { fort: 'poor', ref: 'poor', will: 'good' },
    skillRanksPerLevel: 2,
    featuresByLevel,
  },
});
const pool = (classLevel: number, list: string, members: string[]) => ({
  kind: 'pool' as const,
  classLevel,
  list,
  count: 1,
  members: members.map(member),
});
const ragePowers = {
  _id: 'rage-powers',
  name: 'Rage Powers',
  ruleIdentity: 'feature/rage-powers',
  modifiers: [],
  detail: {
    kind: 'classFeature' as const,
    picksByLevel: [
      pool(4, 'Rage Power', ['fury', 'dodge']),
      pool(2, 'Rage Power', ['fury', 'dodge']),
      { kind: 'open' as const, classLevel: 2, list: 'Open Power', count: 1 },
    ],
  },
};
const exploit = {
  _id: 'exploit',
  name: 'Exploiter Exploit',
  ruleIdentity: 'feature/exploit',
  modifiers: [],
  detail: {
    kind: 'classFeature' as const,
    picksByLevel: [1, 5, 9].map((level) =>
      pool(level, 'Arcanist Exploit', ['acid', 'potent', 'slide']),
    ),
  },
};
const exploiter: CharacterSheetCatalogEntry = {
  _id: 'exploiter',
  name: 'Exploiter Wizard',
  ruleIdentity: 'archetype/exploiter',
  modifiers: [],
  detail: {
    kind: 'archetype',
    classEntryIds: ['wizard'],
    replaces: [],
    adds: [{ classLevel: 1, catalogEntryId: 'exploit' }],
  },
};
const catalogEntries: CharacterSheetCatalogEntry[] = [
  classOf('barbarian', 'Barbarian', [
    { classLevel: 2, catalogEntryId: 'rage-powers' },
  ]),
  classOf('wizard', 'Wizard'),
  ragePowers,
  exploit,
  exploiter,
  option('fury', 'Animal Fury'),
  option('dodge', 'Rolling Dodge'),
  option('acid', 'Acid Jet'),
  option('potent', 'Potent Magic'),
  option('slide', 'Dimensional Slide'),
];

const levels = (classEntryId: string, count: number, from = 1) =>
  Array.from(
    { length: count },
    (_, index): SheetEntry => ({
      _id: `${classEntryId}-${index + 1}`,
      kind: 'classLevel',
      active: true,
      state: {
        kind: 'classLevel',
        classEntryId,
        position: from + index,
        hpGained: null,
      },
    }),
  );
const exploiterRow: SheetEntry = {
  _id: 'exploiter-row',
  kind: 'archetype',
  active: true,
  catalogEntryId: 'exploiter',
  state: { kind: 'archetype', classEntryId: 'wizard' },
};
const rageKey = {
  source: 'class/barbarian',
  classLevel: 2,
  entry: 'feature/rage-powers',
};
const exploitKey = {
  source: 'archetype/exploiter',
  classLevel: 1,
  entry: 'feature/exploit',
};
const pick = (
  id: string,
  catalogEntryId: string,
  {
    grantKey,
    list,
    classLevel,
  }: { grantKey: typeof rageKey; list: string; classLevel: number },
): SheetEntry => ({
  _id: id,
  kind: 'classFeature',
  active: true,
  catalogEntryId,
  state: { kind: 'classFeature' },
  selectionSource: {
    kind: 'prompt',
    source: { kind: 'grant', grantKey },
    list,
    classLevel,
  },
});

/**
 * The reader, over every fixture here: each level it offers is a pool tier
 * by `promptPickKind`, the rule the write and the removal follow, and its
 * key is the only one on the sheet.
 */
function readPoolPrompts(sheet: PoolPromptSheet) {
  const features = readPoolPromptsUnchecked(sheet);
  const keys = features.flatMap(({ levels }) => levels.map(({ key }) => key));
  expect(new Set(keys).size, keys.join(' | ')).toBe(keys.length);
  for (const feature of features) {
    const detail = sheet.catalogEntries.find(
      ({ _id }) => _id === feature.catalogEntryId,
    )?.detail;
    const prompts =
      detail && 'picksByLevel' in detail ? (detail.picksByLevel ?? []) : [];
    for (const { list, classLevel } of feature.levels)
      expect(
        promptPickKind(prompts, { list, classLevel }),
        `${feature.name}: ${list} at ${classLevel}`,
      ).toBe('pool');
  }
  return features;
}

/** The sheet as the read returns it: stored rows, definitions, resolved rows. */
function sheetOf(entries: SheetEntry[]): PoolPromptSheet {
  const input = { characterKind: 'pc' as const, entries, catalogEntries };
  return {
    entries,
    catalogEntries,
    calculated: {
      resolvedEntries: resolveCharacterSheetGrants(input).entries.filter(
        ({ entry }) => entry.kind !== 'classLevel',
      ),
    },
  };
}
const names = new Map(catalogEntries.map((row) => [row._id, row.name]));
/** Each level as a line: what a screen shows, without the members' ids. */
function lines(sheet: PoolPromptSheet) {
  return readPoolPrompts(sheet).map((feature) => ({
    name: feature.name,
    grantKey: feature.grantKey,
    className: feature.className,
    classLevels: feature.classLevels,
    levels: feature.levels.map((level) => ({
      label: `${level.list} at ${level.className} level ${level.classLevel}`,
      count: level.count,
      reached: level.reached,
      picks: level.picks.map(
        (picked) =>
          `${names.get(picked.catalogEntryId)}${picked.counting ? '' : ' (not counting)'}`,
      ),
      pickedElsewhere: level.members.flatMap((row) =>
        row.pickedAtLevel === null
          ? []
          : [`${names.get(row.catalogEntryId)} at ${row.pickedAtLevel}`],
      ),
    })),
  }));
}

test("a class Grant's pool prompts: each level by class level, reached or not, its picks, and an option picked at another level; an open prompt is not listed", () => {
  const sheet = sheetOf([
    ...levels('barbarian', 3),
    pick('fury-2', 'fury', {
      grantKey: rageKey,
      list: 'Rage Power',
      classLevel: 2,
    }),
  ]);
  expect(lines(sheet)).toEqual([
    {
      name: 'Rage Powers',
      grantKey: rageKey,
      className: 'Barbarian',
      classLevels: 3,
      levels: [
        {
          label: 'Rage Power at Barbarian level 2',
          count: 1,
          reached: true,
          picks: ['Animal Fury'],
          pickedElsewhere: [],
        },
        {
          label: 'Rage Power at Barbarian level 4',
          count: 1,
          reached: false,
          picks: [],
          pickedElsewhere: ['Animal Fury at 2'],
        },
      ],
    },
  ]);
  const [feature] = readPoolPrompts(sheet);
  expect(feature?.levels[0]?.members).toEqual([
    {
      ...member('fury'),
      pickedAtLevel: null,
      pickedWithoutLevel: false,
      pickedAtThisLevelBy: ['fury-2'],
    },
    {
      ...member('dodge'),
      pickedAtLevel: null,
      pickedWithoutLevel: false,
      pickedAtThisLevelBy: [],
    },
  ]);
  expect(feature?.levels[0]?.picks).toEqual([
    {
      entryId: 'fury-2',
      catalogEntryId: 'fury',
      counting: true,
      dormant: false,
    },
  ]);
  // Each level's key is its own.
  expect(new Set(feature?.levels.map(({ key }) => key)).size).toBe(2);
});

test("an Archetype's added feature is reached in the Archetype's class; a pick at a level not reached is listed there and counts, as the sheet calculates it", () => {
  const sheet = sheetOf([
    ...levels('wizard', 4),
    exploiterRow,
    pick('acid-1', 'acid', {
      grantKey: exploitKey,
      list: 'Arcanist Exploit',
      classLevel: 1,
    }),
    pick('potent-5', 'potent', {
      grantKey: exploitKey,
      list: 'Arcanist Exploit',
      classLevel: 5,
    }),
  ]);
  expect(lines(sheet)).toEqual([
    {
      name: 'Exploiter Exploit',
      grantKey: exploitKey,
      className: 'Wizard',
      classLevels: 4,
      levels: [
        {
          label: 'Arcanist Exploit at Wizard level 1',
          count: 1,
          reached: true,
          picks: ['Acid Jet'],
          pickedElsewhere: ['Potent Magic at 5'],
        },
        {
          label: 'Arcanist Exploit at Wizard level 5',
          count: 1,
          reached: false,
          picks: ['Potent Magic'],
          pickedElsewhere: ['Acid Jet at 1'],
        },
        {
          label: 'Arcanist Exploit at Wizard level 9',
          count: 1,
          reached: false,
          picks: [],
          pickedElsewhere: ['Acid Jet at 1', 'Potent Magic at 5'],
        },
      ],
    },
  ]);
});

test('a level no longer reached keeps its pick, listed there, and the pick counts as the sheet calculates it', () => {
  const picks = [
    pick('acid-1', 'acid', {
      grantKey: exploitKey,
      list: 'Arcanist Exploit',
      classLevel: 1,
    }),
    pick('potent-5', 'potent', {
      grantKey: exploitKey,
      list: 'Arcanist Exploit',
      classLevel: 5,
    }),
  ];
  const atFive = sheetOf([...levels('wizard', 5), exploiterRow, ...picks]);
  const atFour = sheetOf([...levels('wizard', 4), exploiterRow, ...picks]);
  const fifth = (sheet: PoolPromptSheet) =>
    readPoolPrompts(sheet)[0]?.levels.find(
      ({ classLevel }) => classLevel === 5,
    );
  expect(fifth(atFive)).toMatchObject({
    reached: true,
    picks: [{ entryId: 'potent-5', counting: true, dormant: false }],
  });
  expect(fifth(atFour)).toMatchObject({
    reached: false,
    picks: [{ entryId: 'potent-5', counting: true, dormant: false }],
  });
});

test('a dormant or inactive feature row lists no prompts; its picks are dormant', () => {
  const picks = [
    pick('acid-1', 'acid', {
      grantKey: exploitKey,
      list: 'Arcanist Exploit',
      classLevel: 1,
    }),
  ];
  // Without the Archetype the Exploit is no longer granted.
  const dormant = sheetOf([...levels('wizard', 4), ...picks]);
  expect(readPoolPrompts(dormant)).toEqual([]);
  expect(
    dormant.calculated.resolvedEntries.find(
      ({ storedEntryId }) => storedEntryId === 'acid-1',
    ),
  ).toMatchObject({ dormant: true, counting: false });
  // Turned off, the Grant does not count either.
  const off: SheetEntry = {
    _id: 'exploit-state',
    kind: 'classFeature',
    active: false,
    catalogEntryId: 'exploit',
    grantKey: exploitKey,
    state: { kind: 'classFeature' },
  };
  expect(
    readPoolPrompts(
      sheetOf([...levels('wizard', 4), exploiterRow, off, ...picks]),
    ),
  ).toEqual([]);
  // Below the Grant's level the Barbarian's Rage Powers is not granted.
  expect(readPoolPrompts(sheetOf(levels('barbarian', 1)))).toEqual([]);
});

test("a pick under another Grant or another list is not the prompt's; a pool pick with no level is listed on its own and its member reads as picked", () => {
  const otherKey = { ...rageKey, classLevel: 4 };
  const sheet = sheetOf([
    ...levels('barbarian', 2),
    pick('elsewhere', 'fury', {
      grantKey: otherKey,
      list: 'Rage Power',
      classLevel: 2,
    }),
    pick('open', 'dodge', {
      grantKey: rageKey,
      list: 'Open Power',
      classLevel: 2,
    }),
    {
      _id: 'no-level',
      kind: 'classFeature',
      active: true,
      catalogEntryId: 'dodge',
      state: { kind: 'classFeature' },
      selectionSource: {
        kind: 'prompt',
        source: { kind: 'grant', grantKey: rageKey },
        list: 'Rage Power',
      },
    },
  ]);
  const [feature] = readPoolPrompts(sheet);
  expect(feature?.levels.map(({ picks }) => picks)).toEqual([[], []]);
  expect(feature?.unlevelledPicks).toEqual([
    {
      list: 'Rage Power',
      pick: {
        entryId: 'no-level',
        catalogEntryId: 'dodge',
        counting: true,
        dormant: false,
      },
    },
  ]);
  expect(
    feature?.levels.map(({ members }) =>
      members.map(({ catalogEntryId, pickedAtLevel, pickedWithoutLevel }) => [
        catalogEntryId,
        pickedAtLevel,
        pickedWithoutLevel,
      ]),
    ),
  ).toEqual([
    [
      ['fury', null, false],
      ['dodge', null, true],
    ],
    [
      ['fury', null, false],
      ['dodge', null, true],
    ],
  ]);
});

/** The Exploiter, open to Barbarians and Wizards. */
const twoClassExploiter: CharacterSheetCatalogEntry = {
  ...exploiter,
  detail: {
    kind: 'archetype',
    classEntryIds: ['barbarian', 'wizard'],
    replaces: [],
    adds: [{ classLevel: 1, catalogEntryId: 'exploit' }],
  },
};
/** A sheet over `definitions` in place of the fixture's catalog. */
function sheetWith(
  definitions: CharacterSheetCatalogEntry[],
  entries: SheetEntry[],
): PoolPromptSheet {
  const input = {
    characterKind: 'pc' as const,
    entries,
    catalogEntries: definitions,
  };
  return {
    entries,
    catalogEntries: definitions,
    calculated: {
      resolvedEntries: resolveCharacterSheetGrants(input).entries,
    },
  };
}

test("an Archetype's added feature takes the class its Selection is bound to, for each class in turn", () => {
  const definitions = catalogEntries.map((row) =>
    row._id === 'exploiter' ? twoClassExploiter : row,
  );
  const boundTo = (classEntryId: string) =>
    readPoolPrompts(
      sheetWith(definitions, [
        ...levels('barbarian', 5),
        ...levels('wizard', 1, 6),
        {
          ...exploiterRow,
          state: { kind: 'archetype', classEntryId },
        },
      ]),
    )
      .filter(({ name }) => name === 'Exploiter Exploit')
      .map(({ className, classLevels, levels: prompts }) => ({
        className,
        classLevels,
        reached: prompts.map(
          ({ classLevel, reached }) =>
            `${prompts[0]?.className} ${classLevel}: ${reached}`,
        ),
      }));
  expect(boundTo('wizard')).toEqual([
    {
      className: 'Wizard',
      classLevels: 1,
      reached: ['Wizard 1: true', 'Wizard 5: false', 'Wizard 9: false'],
    },
  ]);
  expect(boundTo('barbarian')).toEqual([
    {
      className: 'Barbarian',
      classLevels: 5,
      reached: ['Barbarian 1: true', 'Barbarian 5: true', 'Barbarian 9: false'],
    },
  ]);
});

test("a nested Grant's pool is listed, with the class at the top of its chain of sources", () => {
  const definitions = catalogEntries.map((row) =>
    row._id === 'rage-powers'
      ? { ...ragePowers, grants: [{ catalogEntryId: 'exploit' }] }
      : row,
  );
  const sheet = sheetWith(definitions, levels('barbarian', 2));
  expect(
    readPoolPrompts(sheet).map(
      ({ name, className, classLevels, levels: prompts }) => ({
        name,
        className,
        classLevels,
        reached: prompts.map(({ classLevel, reached }) => [
          classLevel,
          reached,
        ]),
      }),
    ),
  ).toEqual([
    {
      name: 'Rage Powers',
      className: 'Barbarian',
      classLevels: 2,
      reached: [
        [2, true],
        [4, false],
      ],
    },
    {
      name: 'Exploiter Exploit',
      className: 'Barbarian',
      classLevels: 2,
      reached: [
        [1, true],
        [5, false],
        [9, false],
      ],
    },
  ]);
});

test('a dormant Grant the player kept counts, so its pool is listed, its levels reached or not by the class', () => {
  const kept: SheetEntry = {
    _id: 'rage-powers-state',
    kind: 'classFeature',
    active: true,
    kept: true,
    catalogEntryId: 'rage-powers',
    grantKey: rageKey,
    state: { kind: 'classFeature' },
  };
  const sheet = sheetOf([...levels('barbarian', 1), kept]);
  expect(
    sheet.calculated.resolvedEntries.find(
      ({ storedEntryId }) => storedEntryId === kept._id,
    ),
  ).toMatchObject({ dormant: true, counting: true });
  expect(
    readPoolPrompts(sheet).map(({ name, levels: prompts }) => [
      name,
      prompts.map(({ classLevel, reached }) => [classLevel, reached]),
    ]),
  ).toEqual([
    [
      'Rage Powers',
      [
        [2, false],
        [4, false],
      ],
    ],
  ]);
});

test('a list open at one level and a pool at another: a pick without a level or at the open level is no pool pick; one at the pool level is', () => {
  const mixed = {
    ...ragePowers,
    detail: {
      kind: 'classFeature' as const,
      picksByLevel: [
        pool(4, 'Rage Power', ['fury', 'dodge']),
        { kind: 'open' as const, classLevel: 2, list: 'Rage Power', count: 1 },
      ],
    },
  };
  const sheet = sheetWith(
    catalogEntries.map((row) => (row._id === 'rage-powers' ? mixed : row)),
    [
      ...levels('barbarian', 4),
      pick('open-2', 'fury', {
        grantKey: rageKey,
        list: 'Rage Power',
        classLevel: 2,
      }),
      pick('pool-4', 'dodge', {
        grantKey: rageKey,
        list: 'Rage Power',
        classLevel: 4,
      }),
      {
        _id: 'no-level',
        kind: 'classFeature',
        active: true,
        catalogEntryId: 'fury',
        state: { kind: 'classFeature' },
        selectionSource: {
          kind: 'prompt',
          source: { kind: 'grant', grantKey: rageKey },
          list: 'Rage Power',
        },
      },
    ],
  );
  const [feature] = readPoolPrompts(sheet);
  expect(feature?.unlevelledPicks).toEqual([]);
  expect(
    feature?.levels.map(({ classLevel, picks, members }) => [
      classLevel,
      picks.map(({ entryId }) => entryId),
      members.map(({ catalogEntryId, pickedAtLevel, pickedWithoutLevel }) => [
        catalogEntryId,
        pickedAtLevel,
        pickedWithoutLevel,
      ]),
    ]),
  ).toEqual([
    [
      4,
      ['pool-4'],
      [
        // Held through the open prompt, with a level and without.
        ['fury', 2, true],
        ['dodge', null, false],
      ],
    ],
  ]);
});

test('a level where the list is named open as well as a pool offers no pool select; the other levels of the list do', () => {
  const mixed = {
    ...ragePowers,
    detail: {
      kind: 'classFeature' as const,
      picksByLevel: [
        pool(2, 'Rage Power', ['fury', 'dodge']),
        { kind: 'open' as const, classLevel: 2, list: 'Rage Power', count: 1 },
        pool(4, 'Rage Power', ['fury', 'dodge']),
      ],
    },
  };
  const sheet = sheetWith(
    catalogEntries.map((row) => (row._id === 'rage-powers' ? mixed : row)),
    [
      ...levels('barbarian', 4),
      pick('open-2', 'fury', {
        grantKey: rageKey,
        list: 'Rage Power',
        classLevel: 2,
      }),
    ],
  );
  expect(
    readPoolPrompts(sheet)[0]?.levels.map(({ classLevel, picks }) => [
      classLevel,
      picks,
    ]),
  ).toEqual([[4, []]]);
});

test("a kept Grant whose class has no Class Level left is listed with every level not reached and its picks; its class named by the class's definition, else 'Class'", () => {
  const kept: SheetEntry = {
    _id: 'rage-powers-state',
    kind: 'classFeature',
    active: true,
    kept: true,
    catalogEntryId: 'rage-powers',
    grantKey: rageKey,
    state: { kind: 'classFeature' },
  };
  const entries = [
    kept,
    pick('fury-2', 'fury', {
      grantKey: rageKey,
      list: 'Rage Power',
      classLevel: 2,
    }),
  ];
  const shownBy = (sheet: PoolPromptSheet) =>
    readPoolPrompts(sheet).map((feature) => ({
      className: feature.className,
      classLevels: feature.classLevels,
      levels: feature.levels.map(({ classLevel, reached, picks }) => [
        classLevel,
        reached,
        picks.map(({ entryId }) => entryId),
      ]),
    }));
  const expected = (className: string) => [
    {
      className,
      classLevels: 0,
      levels: [
        [2, false, ['fury-2']],
        [4, false, []],
      ],
    },
  ];
  expect(shownBy(sheetOf(entries))).toEqual(expected('Barbarian'));
  expect(
    shownBy(
      sheetWith(
        catalogEntries.filter(({ _id }) => _id !== 'barbarian'),
        entries,
      ),
    ),
  ).toEqual(expected('Class'));
});

/** Rage Powers as a campaign copy declares its prompts. */
function rageSheetWith(
  picksByLevel: ReturnType<typeof pool>[],
  entries: SheetEntry[],
): PoolPromptSheet {
  const copy = {
    ...ragePowers,
    detail: { ...ragePowers.detail, picksByLevel },
  };
  const entriesOf = catalogEntries.map((row) =>
    row._id === ragePowers._id ? copy : row,
  );
  const input = {
    characterKind: 'pc' as const,
    entries,
    catalogEntries: entriesOf,
  };
  return {
    entries,
    catalogEntries: entriesOf,
    calculated: {
      resolvedEntries: resolveCharacterSheetGrants(input).entries.filter(
        ({ entry }) => entry.kind !== 'classLevel',
      ),
    },
  };
}

test('at a level that takes two picks, each member names the picks of that level holding it', () => {
  const sheet = rageSheetWith(
    [{ ...pool(2, 'Rage Power', ['fury', 'dodge']), count: 2 }],
    [
      ...levels('barbarian', 2),
      pick('fury-2', 'fury', {
        grantKey: rageKey,
        list: 'Rage Power',
        classLevel: 2,
      }),
    ],
  );
  const [level] = readPoolPrompts(sheet)[0]?.levels ?? [];
  expect(level?.count).toBe(2);
  expect(
    level?.members.map(({ catalogEntryId, pickedAtThisLevelBy }) => [
      catalogEntryId,
      pickedAtThisLevelBy,
    ]),
  ).toEqual([
    ['fury', ['fury-2']],
    ['dodge', []],
  ]);
});

test('a list declared twice as a pool at one level is one level: one key, the members of both once, by the count the write checks', () => {
  const sheet = rageSheetWith(
    [pool(2, 'Rage Power', ['fury']), pool(2, 'Rage Power', ['dodge', 'fury'])],
    levels('barbarian', 2),
  );
  const levelsRead = readPoolPrompts(sheet)[0]?.levels ?? [];
  expect(
    levelsRead.map(({ classLevel, count, members }) => [
      classLevel,
      count,
      members.map(({ catalogEntryId }) => catalogEntryId),
    ]),
  ).toEqual([[2, 1, ['fury', 'dodge']]]);
});
