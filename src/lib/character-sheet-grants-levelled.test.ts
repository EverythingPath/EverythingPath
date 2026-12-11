import { expect, test, vi } from 'vitest';
import {
  recordedClassFamily,
  resolveCharacterSheetGrants,
} from './character-sheet-grants';
import type * as Grants from './character-sheet-grants';
import {
  countUndefinedLinks,
  expectSheetIsReferencePlusL,
  generateSheetStates,
  grantKeyId,
  hasR1Pair,
} from './character-sheet-grants-test-helpers';
import type {
  CharacterSheetCatalogEntry,
  CharacterSheetInput,
  SheetEntry,
} from './character-sheet';

// fix r4 (9): every sheet state a case resolves, for the comparison at the
// end; the wrapper records the input and returns the product's result.
const unitStates = vi.hoisted((): CharacterSheetInput[] => []);
vi.mock('./character-sheet-grants', async (importOriginal) => {
  const actual = await importOriginal<typeof Grants>();
  return {
    ...actual,
    resolveCharacterSheetGrants: (
      ...args: Parameters<typeof actual.resolveCharacterSheetGrants>
    ) => {
      unitStates.push(args[0]);
      return actual.resolveCharacterSheetGrants(...args);
    },
  };
});

// option-power-grants: an option's `grants` rows with a `classLevel` are
// given at that level of the option's class. Fixture: class C and class D
// grant parent feature P at level 1, class E does not; option O names P and
// grants A at 1, B at 6 and X with no level.

const classDetail = (
  features: { classLevel: number; catalogEntryId: string }[],
) =>
  ({
    kind: 'class',
    classKind: 'base',
    hitDie: 8,
    bab: 'threeQuarters',
    saves: { fort: 'good', ref: 'poor', will: 'good' },
    skillRanksPerLevel: 2,
    featuresByLevel: features,
  }) as const;

const feature = (
  id: string,
  extra: Partial<CharacterSheetCatalogEntry> = {},
): CharacterSheetCatalogEntry => ({
  _id: id,
  ruleIdentity: `identity/${id}`,
  name: id.toUpperCase(),
  modifiers: [],
  detail: { kind: 'classFeature' },
  ...extra,
});

function catalog(
  grants: CharacterSheetCatalogEntry['grants'] = [
    { catalogEntryId: 'a', classLevel: 1 },
    { catalogEntryId: 'b', classLevel: 6 },
    { catalogEntryId: 'x' },
  ],
): CharacterSheetCatalogEntry[] {
  return [
    {
      _id: 'c',
      ruleIdentity: 'class/c',
      name: 'Class C',
      modifiers: [],
      detail: classDetail([{ classLevel: 1, catalogEntryId: 'p' }]),
    },
    {
      _id: 'd',
      ruleIdentity: 'class/d',
      name: 'Class D',
      modifiers: [],
      detail: classDetail([{ classLevel: 1, catalogEntryId: 'p' }]),
    },
    {
      _id: 'e',
      ruleIdentity: 'class/e',
      name: 'Class E',
      modifiers: [],
      detail: classDetail([]),
    },
    feature('p', {
      name: 'Domains',
      detail: {
        kind: 'classFeature',
        picksByLevel: [{ classLevel: 1, list: 'Domains', count: 2 }],
      },
    }),
    feature('o', {
      name: 'Fire Domain',
      grants,
      detail: { kind: 'classFeature', optionOf: ['identity/p'] },
    }),
    feature('a'),
    feature('b'),
    feature('x'),
  ];
}

function levels(...classes: [string, number][]): SheetEntry[] {
  let position = 0;
  return classes.flatMap(([classEntryId, count]) =>
    Array.from({ length: count }, () => {
      position += 1;
      return {
        _id: `level-${position}`,
        kind: 'classLevel' as const,
        active: true,
        state: {
          kind: 'classLevel' as const,
          classEntryId,
          position,
          hpGained: 5,
        },
      };
    }),
  );
}

const option = (extra: Partial<SheetEntry> = {}): SheetEntry =>
  ({
    _id: 'option-row',
    kind: 'classFeature',
    active: true,
    catalogEntryId: 'o',
    state: { kind: 'classFeature' },
    ...extra,
  }) as SheetEntry;

function input(
  entries: SheetEntry[],
  catalogEntries = catalog(),
): CharacterSheetInput {
  return { characterKind: 'pc', entries, catalogEntries };
}

/** The option's Grants on the resolved sheet, by Grant Key, with dormancy. */
function optionGrants(sheet: CharacterSheetInput) {
  return resolveCharacterSheetGrants(sheet)
    .entries.filter(
      ({ entry }) =>
        'grantKey' in entry && entry.grantKey?.source === 'option-row',
    )
    .map(({ entry, dormant, counting }) => ({
      grantKey: 'grantKey' in entry ? entry.grantKey : undefined,
      dormant,
      counting,
    }))
    .sort((left, right) =>
      (left.grantKey?.entry ?? '').localeCompare(right.grantKey?.entry ?? ''),
    );
}

const given = (entry: string, classLevel?: number) => ({
  grantKey: {
    source: 'option-row',
    ...(classLevel === undefined ? {} : { classLevel }),
    entry: `identity/${entry}`,
  },
  dormant: false,
  counting: true,
});

const unresolved = (sheet: CharacterSheetInput) =>
  resolveCharacterSheetGrants(sheet).warnings.filter(
    (warning) => warning.check === 'optionClassUnresolved',
  );

test('a free option of a class with enough levels gives every row, the levelled ones keyed by their level', () => {
  // Asserts: C 8 gives A (1), B (6) and X under the option's row.
  expect(optionGrants(input([...levels(['c', 8]), option()]))).toEqual([
    given('a', 1),
    given('b', 6),
    given('x'),
  ]);
});

test('a levelled row waits for its level of the option class, and levels of another class never count', () => {
  // Asserts: C 5 gives A and X, not B; C 5 with E 3 still not B; C 6 gives B.
  expect(optionGrants(input([...levels(['c', 5]), option()]))).toEqual([
    given('a', 1),
    given('x'),
  ]);
  expect(
    optionGrants(input([...levels(['c', 5], ['e', 3]), option()])),
  ).toEqual([given('a', 1), given('x')]);
  expect(optionGrants(input([...levels(['c', 6]), option()]))).toEqual([
    given('a', 1),
    given('b', 6),
    given('x'),
  ]);
});

test('a recorded levelled Grant whose level is lost goes dormant, as an Archetype addition does', () => {
  // Asserts: B recorded with notes at C 6, then C 5: B listed dormant
  // (sourceMissing) with its notes; an unrecorded B is not listed at all.
  const recordedB = {
    _id: 'stored-b',
    kind: 'classFeature',
    active: true,
    catalogEntryId: 'b',
    grantKey: { source: 'option-row', classLevel: 6, entry: 'identity/b' },
    notes: 'Fire resistance 10',
    state: { kind: 'classFeature' },
  } as SheetEntry;
  const resolved = resolveCharacterSheetGrants(
    input([...levels(['c', 5]), option(), recordedB]),
  ).entries.find(
    ({ entry }) => entry._id === 'grant:10:option-row:6:10:identity/b',
  );
  expect(resolved).toMatchObject({
    origin: 'grant',
    recorded: true,
    dormant: true,
    counting: false,
    reason: { kind: 'sourceMissing' },
    entry: { notes: 'Fire resistance 10' },
  });
});

test('with two classes offering the option and nothing recorded, no levelled row is given and one warning names the option', () => {
  // Asserts: C 3 and D 6 give only X, and exactly one optionClassUnresolved
  // warning on the option's row.
  const sheet = input([...levels(['c', 3], ['d', 6]), option()]);
  expect(optionGrants(sheet)).toEqual([given('x')]);
  expect(unresolved(sheet)).toEqual([
    {
      kind: 'rules',
      check: 'optionClassUnresolved',
      target: { kind: 'entry', entryId: 'option-row' },
      subject: 'option-row',
      fingerprint: JSON.stringify(['identity/o', ['class/c', 'class/d']]),
      message:
        'Fire Domain: its powers that depend on class level are not given, because Class C and Class D both offer it and the sheet does not record which class it was chosen for. Add those powers by hand if the Character has them.',
    },
  ]);
});

test('the Class Level an option was gained at names its class', () => {
  // Asserts: gained at a C level, C 3 and D 6 give A and X, no warning;
  // gained at a D level, A and B.
  const atC = input([
    ...levels(['c', 3], ['d', 6]),
    option({ gainedAtClassLevel: 'level-1' } as Partial<SheetEntry>),
  ]);
  expect(optionGrants(atC)).toEqual([given('a', 1), given('x')]);
  expect(unresolved(atC)).toEqual([]);
  const atD = input([
    ...levels(['c', 3], ['d', 6]),
    option({ gainedAtClassLevel: 'level-4' } as Partial<SheetEntry>),
  ]);
  expect(optionGrants(atD)).toEqual([given('a', 1), given('b', 6), given('x')]);
});

test('with no class offering the option, no levelled row is given and the warning says so', () => {
  // Asserts: E 8 gives only X, with the warning naming no class.
  const sheet = input([...levels(['e', 8]), option()]);
  expect(optionGrants(sheet)).toEqual([given('x')]);
  expect(
    unresolved(sheet).map(({ message, fingerprint }) => [message, fingerprint]),
  ).toEqual([
    [
      "Fire Domain: its powers that depend on class level are not given, because none of the Character's classes offers it. Add those powers by hand if the Character has them.",
      JSON.stringify(['identity/o', []]),
    ],
  ]);
});

test('an inactive option raises no warning and its Grants do not count', () => {
  // Asserts: the option off, E 8: no warning, X dormant.
  const sheet = input([...levels(['e', 8]), option({ active: false })]);
  expect(unresolved(sheet)).toEqual([]);
  expect(optionGrants(sheet)).toEqual([]);
});

test('an option chosen through the prompt of a Grant names that Grant class', () => {
  // Asserts: picked through C's Domains on a sheet with C 3 and D 6, the
  // option's class is C (A and X given, no warning).
  const pick = option({
    selectionSource: {
      kind: 'prompt',
      source: {
        kind: 'grant',
        grantKey: { source: 'class/c', classLevel: 1, entry: 'identity/p' },
      },
      list: 'Domains',
      classLevel: 1,
    },
  } as Partial<SheetEntry>);
  const sheet = input([...levels(['c', 3], ['d', 6]), pick]);
  expect(
    recordedClassFamily(sheet, pick, new Set(['class/c', 'class/d'])),
  ).toBe('class/c');
  expect(optionGrants(sheet)).toEqual([given('a', 1), given('x')]);
  expect(unresolved(sheet)).toEqual([]);
});

test('an Archetype that replaces the parent feature leaves its class named', () => {
  // Asserts: C's P replaced by an Archetype of C, C 6: A, B and X given.
  const catalogEntries = [
    ...catalog(),
    {
      _id: 'arch',
      ruleIdentity: 'archetype/arch',
      name: 'Arch',
      modifiers: [],
      detail: {
        kind: 'archetype',
        classEntryIds: ['c'],
        replaces: [{ classLevel: 1, catalogEntryId: 'p' }],
        adds: [],
      },
    } satisfies CharacterSheetCatalogEntry,
  ];
  const sheet = input(
    [
      ...levels(['c', 6]),
      option(),
      {
        _id: 'arch-row',
        kind: 'archetype',
        active: true,
        catalogEntryId: 'arch',
        state: { kind: 'archetype', classEntryId: 'c' },
      } as SheetEntry,
    ],
    catalogEntries,
  );
  const parent = resolveCharacterSheetGrants(sheet).entries.find(
    ({ entry }) => 'catalogEntryId' in entry && entry.catalogEntryId === 'p',
  );
  expect(parent?.reason).toEqual({
    kind: 'replaced',
    byEntryIds: ['arch-row'],
  });
  expect(optionGrants(sheet)).toEqual([
    given('a', 1),
    given('b', 6),
    given('x'),
  ]);
});

test('an option a class grants directly takes that class', () => {
  // Asserts: C grants O at 1 (its Grant Key the class's), D 6 as well as C 3:
  // the option's levelled rows follow C only.
  const catalogEntries = catalog().map((entry) =>
    entry._id === 'c'
      ? {
          ...entry,
          detail: classDetail([{ classLevel: 1, catalogEntryId: 'o' }]),
        }
      : entry,
  );
  const grants = resolveCharacterSheetGrants(
    input(levels(['c', 3], ['d', 6]), catalogEntries),
  ).entries.flatMap(({ entry }) =>
    'grantKey' in entry && entry.grantKey ? [entry.grantKey] : [],
  );
  const optionId = 'grant:7:class/c:1:10:identity/o';
  expect(grants.filter((key) => key.source === optionId)).toEqual([
    { source: optionId, classLevel: 1, entry: 'identity/a' },
    { source: optionId, classLevel: 1, entry: 'identity/x' },
  ]);
});

test.each([0, 21, 1.5, Number.NaN])(
  'a row whose level is not a whole number from 1 to 20 (%s) is never given',
  (classLevel) => {
    // Asserts: C 20 gives X only when A's level is out of range.
    const sheet = input(
      [...levels(['c', 20]), option()],
      catalog([{ catalogEntryId: 'a', classLevel }, { catalogEntryId: 'x' }]),
    );
    expect(optionGrants(sheet)).toEqual([given('x')]);
  },
);

test('fix r2 (4) two gone Class Levels give the same words and different facts', () => {
  // Asserts: the option recorded at a Class Level no longer on the sheet,
  // first 'gone-1', then 'gone-2': the same message, two fingerprints.
  const warningAt = (level: string) =>
    unresolved(
      input([
        ...levels(['c', 3], ['d', 6]),
        option({ gainedAtClassLevel: level } as Partial<SheetEntry>),
      ]),
    ).map(({ message, fingerprint }) => [message, fingerprint]);
  const text =
    'Fire Domain: its powers that depend on class level are not given, because the Class Level it was gained at is no longer on the sheet. Record the Class Level it was gained at, or add those powers by hand if the Character has them.';
  expect(warningAt('gone-1')).toEqual([
    [
      text,
      '["identity/o",{"kind":"classLevelUnread","holderId":"option-row","classLevelId":"gone-1","levelPresent":false}]',
    ],
  ]);
  expect(warningAt('gone-2')).toEqual([
    [
      text,
      '["identity/o",{"kind":"classLevelUnread","holderId":"option-row","classLevelId":"gone-2","levelPresent":false}]',
    ],
  ]);
});

test('fix r2 (1) a parent Grant of a newly retired target names no class; one the Character had does', () => {
  // Asserts: C 6 with P retired and not retained: only X and the no-class
  // warning; P retained (its Grant Key listed): A, B and X.
  const retiredP = (retainedGrantIds: string[]) =>
    ({
      ...input([...levels(['c', 6]), option()]),
      retired: { ruleIdentities: ['identity/p'], retainedGrantIds },
    }) as CharacterSheetInput;
  const newlyRetired = retiredP([]);
  expect(optionGrants(newlyRetired)).toEqual([given('x')]);
  expect(
    unresolved(newlyRetired).map(({ fingerprint }) => fingerprint),
  ).toEqual(['["identity/o",[]]']);
  expect(optionGrants(retiredP(['grant:7:class/c:1:10:identity/p']))).toEqual([
    given('a', 1),
    given('b', 6),
    given('x'),
  ]);
});

test('fix r3 an option given only by a levelled row has no class, whatever its row records', () => {
  // Asserts: O gives a second option Q at 1 (Q names P and gives Y at 1).
  // C 6 with O free: Q's row records no class, so Y is not given and Q
  // warns that the sheet has it through a levelled power. O recorded at a C
  // level: still no class, no Y and the warning (amendment 5, Q4(b)).
  const nested = [
    ...catalog([
      { catalogEntryId: 'a', classLevel: 1 },
      { catalogEntryId: 'q', classLevel: 1 },
    ]),
    feature('q', {
      name: 'Storm Domain',
      grants: [{ catalogEntryId: 'y', classLevel: 1 }],
      detail: { kind: 'classFeature', optionOf: ['identity/p'] },
    }),
    feature('y'),
  ];
  const q = 'grant:10:option-row:1:10:identity/q';
  const qGrants = (sheet: CharacterSheetInput) =>
    resolveCharacterSheetGrants(sheet).entries.flatMap(({ entry }) =>
      'grantKey' in entry && entry.grantKey?.source === q
        ? [entry.grantKey.entry]
        : [],
    );
  const free = input([...levels(['c', 6]), option()], nested);
  expect(qGrants(free)).toEqual([]);
  expect(unresolved(free).map(({ message }) => message)).toEqual([
    'Storm Domain: its powers that depend on class level are not given, because the sheet has it through a power that itself depends on class level. Add those powers by hand if the Character has them.',
  ]);
  const recorded = input(
    [
      ...levels(['c', 6]),
      option({ gainedAtClassLevel: 'level-1' } as Partial<SheetEntry>),
    ],
    nested,
  );
  expect(qGrants(recorded)).toEqual([]);
  expect(unresolved(recorded).map(({ message }) => message)).toEqual([
    'Storm Domain: its powers that depend on class level are not given, because the sheet has it through a power that itself depends on class level. Add those powers by hand if the Character has them.',
  ]);
});

/** Fire Bolt's prompt on the option's row. */
const boltPrompt = {
  kind: 'prompt',
  source: {
    kind: 'grant',
    grantKey: { source: 'option-row', classLevel: 1, entry: 'identity/a' },
  },
  list: 'Bolt Gifts',
  classLevel: 1,
} as const;
/** Race R with trait T1, and an alternate trait T2 that replaces T1. */
const raceCatalog = (): CharacterSheetCatalogEntry[] => [
  {
    _id: 'r',
    ruleIdentity: 'race/r',
    name: 'Race R',
    modifiers: [],
    detail: { kind: 'race', racialTraits: ['t1'] },
  },
  feature('t1', {
    detail: { kind: 'racialTrait', raceEntryIds: ['r'], replaces: [] },
  }),
  feature('t2', {
    detail: { kind: 'racialTrait', raceEntryIds: ['r'], replaces: ['t1'] },
  }),
];
const raceRow = {
  _id: 'race-row',
  kind: 'race',
  catalogEntryId: 'r',
  active: true,
  state: { kind: 'race' },
} as SheetEntry;
const alternateRow = (extra: object = {}) =>
  ({
    _id: 't2-row',
    kind: 'racialTrait',
    catalogEntryId: 't2',
    active: true,
    state: { kind: 'racialTrait' },
    ...extra,
  }) as SheetEntry;
/** A resolved row's counting, dormancy and reason, by id. */
const rowState = (sheet: CharacterSheetInput, id: string) => {
  const row = resolveCharacterSheetGrants(sheet).allEntries.find(
    ({ entry }) => entry._id === id,
  );
  return row && { counting: row.counting, reason: row.reason };
};

test("fix r4 (4) a racial trait chosen through Fire Bolt's prompt is not had: dormant, and the race's trait it would replace counts", () => {
  // Asserts: C 6, O free (Fire Bolt given), race R, alternate trait T2
  // (replaces T1) chosen through Fire Bolt's prompt: T2 is dormant with
  // sourceMissing and T1 counts. T2 chosen freely: it counts and T1 is
  // replaced.
  const t1 = 'grant:6:race/r::11:identity/t1';
  const through = input(
    [
      ...levels(['c', 6]),
      option(),
      raceRow,
      alternateRow({ selectionSource: boltPrompt }),
    ],
    [...catalog(), ...raceCatalog()],
  );
  expect(rowState(through, 't2-row')).toEqual({
    counting: false,
    reason: { kind: 'sourceMissing' },
  });
  expect(rowState(through, t1)).toEqual({ counting: true, reason: undefined });
  const free = input(
    [...levels(['c', 6]), option(), raceRow, alternateRow()],
    [...catalog(), ...raceCatalog()],
  );
  expect(rowState(free, 't2-row')).toEqual({
    counting: true,
    reason: undefined,
  });
  expect(rowState(free, t1)).toMatchObject({
    counting: false,
    reason: { kind: 'replaced' },
  });
});

test('fix r4 (6) a row in L that counts as a race makes no racial trait eligible; outside L it does', () => {
  // Asserts: Fire Bolt counts as Race R; trait T1 needs R and the sheet has
  // no race. Fire Bolt given at 1st level (in L): T1 is dormant with
  // sourceMissing. Fire Bolt given with no level (outside L): T1 counts.
  const asRace = (grants: CharacterSheetCatalogEntry['grants']) => [
    ...catalog(grants).map((definition) =>
      definition._id === 'a'
        ? { ...definition, countsAsRaces: ['race/r'] }
        : definition,
    ),
    ...raceCatalog(),
  ];
  const traitRow = {
    _id: 't1-row',
    kind: 'racialTrait',
    catalogEntryId: 't1',
    active: true,
    state: { kind: 'racialTrait' },
  } as SheetEntry;
  const entries = [...levels(['c', 6]), option(), traitRow];
  expect(
    rowState(
      input(entries, asRace([{ catalogEntryId: 'a', classLevel: 1 }])),
      't1-row',
    ),
  ).toEqual({ counting: false, reason: { kind: 'sourceMissing' } });
  expect(
    rowState(input(entries, asRace([{ catalogEntryId: 'a' }])), 't1-row'),
  ).toEqual({ counting: true, reason: undefined });
});

test('fix r4 (8) a Domains Grant newly retired and also replaced by an Archetype of its class names no class', () => {
  // Asserts: C 6, O free, an Archetype of C replacing P at 1st level: A, B
  // and X (P is replaced only). P also newly retired and not retained: only
  // X and the warning that none of the classes offers it.
  const definitions = [
    ...catalog(),
    feature('archetype', {
      detail: {
        kind: 'archetype',
        classEntryIds: ['c'],
        replaces: [{ classLevel: 1, catalogEntryId: 'p' }],
        adds: [],
      },
    }),
  ];
  const ordinary = input(
    [
      ...levels(['c', 6]),
      option(),
      {
        _id: 'archetype-row',
        kind: 'archetype',
        catalogEntryId: 'archetype',
        active: true,
        state: { kind: 'archetype' },
      } as SheetEntry,
    ],
    definitions,
  );
  expect(optionGrants(ordinary)).toEqual([
    given('a', 1),
    given('b', 6),
    given('x'),
  ]);
  const retired = {
    ...ordinary,
    retired: { ruleIdentities: ['identity/p'], retainedGrantIds: [] },
  };
  expect(optionGrants(retired)).toEqual([given('x')]);
  expect(unresolved(retired).map(({ message }) => message)).toEqual([
    "Fire Domain: its powers that depend on class level are not given, because none of the Character's classes offers it. Add those powers by hand if the Character has them.",
  ]);
});

test('fix r4 (9) on every unit sheet state, the sheet is its reference plus L', async () => {
  // Asserts, for each distinct state the cases above resolved, the shared
  // comparison of amendments 5 and 6 (`expectSheetIsReferencePlusL`: (i) to
  // (iv) of fix r4 row (9), (iii) over every row, and (v)).
  const { resolveCharacterSheetGrants: resolve } = await vi.importActual<
    typeof Grants
  >('./character-sheet-grants');
  const states = [
    ...new Map(unitStates.map((state) => [JSON.stringify(state), state])),
  ].map(([, state]) => state);
  expect(states.length).toBe(29);
  // A reference that differs under reversal is the base's (amendment 5,
  // "Known and not changed"); none of these states has one.
  expect(
    states.filter((state) => expectSheetIsReferencePlusL(state, resolve))
      .length,
  ).toBe(0);
});

test('fix r5 (5) on generated sheet states, the sheet is its reference plus L', async () => {
  // Asserts: the shared comparison over states drawn from the unit fixture
  // by the seven moves of `generateSheetStates` from seed 251; as literals,
  // the number of distinct states and how many have a row in L, an R1 pair,
  // and a stored Grant that nothing gives with a Selection (move (f)); and,
  // by the test's own reading of the definitions, no stored Selection whose
  // prompt or slot link names what its source does not define (C6).
  const { resolveCharacterSheetGrants: resolve } = await vi.importActual<
    typeof Grants
  >('./character-sheet-grants');
  const generated = [
    ...new Map(
      generateSheetStates({
        seed: 251,
        draws: 700,
        catalog: [...catalog(), ...raceCatalog()],
        resolve,
      }).map((drawn) => [JSON.stringify(drawn.state), drawn]),
    ).values(),
  ];
  const counts = {
    states: 0,
    inL: 0,
    r1Pair: 0,
    orphanSelection: 0,
    undefinedLinks: 0,
  };
  let differing = 0;
  for (const { state, orphanSelection } of generated) {
    const sheet = resolve(state);
    counts.states += 1;
    if (sheet.belowLevelledRows.length) counts.inL += 1;
    if (hasR1Pair(state, sheet)) counts.r1Pair += 1;
    if (orphanSelection) counts.orphanSelection += 1;
    counts.undefinedLinks += countUndefinedLinks(state, sheet);
    if (expectSheetIsReferencePlusL(state, resolve)) differing += 1;
  }
  expect(counts).toEqual({
    states: 668,
    inL: 567,
    r1Pair: 185,
    orphanSelection: 218,
    undefinedLinks: 0,
  });
  // No reference differs under reversal: a sheet reads the same in every
  // order of its stored rows, an option chosen through the prompt of its own
  // kept Domain Note (a circle with no level) among them (grants-any-order,
  // E).
  expect(differing).toBe(0);
});

/** Fire Bolt's Grant Key and row id on the option's row. */
const boltKey = { source: 'option-row', classLevel: 1, entry: 'identity/a' };
const bolt = grantKeyId(boltKey);
/** What the first failing check of `run` received, if one failed. */
function failureOf(run: () => void) {
  try {
    run();
    return 'no failure';
  } catch (error) {
    return (error as { actual?: unknown }).actual;
  }
}
/** A resolver that also reports `ids` in L on any state that stores `storedId`. */
const reportingInL =
  (storedId: string, ...ids: string[]): typeof resolveCharacterSheetGrants =>
  (state, options) => {
    const result = resolveCharacterSheetGrants(state, options);
    return state.entries.some(({ _id }) => _id === storedId)
      ? {
          ...result,
          belowLevelledRows: [...result.belowLevelledRows, ...ids].sort(),
        }
      : result;
  };

test("fix r6 (1) check (v) refuses a stored Grant under Fire Bolt that Fire Bolt's definition does not give", () => {
  // Asserts (Spec 2's probe): C 1, O free, a stored Fire Resistance keyed
  // under Fire Bolt at 1st level (Fire Bolt's definition gives nothing):
  // the product passes the shared assertion; a resolver that also reports
  // that Grant in L fails its check (v), though Fire Bolt is in L.
  const orphanKey = { source: bolt, classLevel: 1, entry: 'identity/b' };
  const state = input([
    ...levels(['c', 1]),
    option(),
    option({
      _id: 'stored-orphan',
      catalogEntryId: 'b',
      grantKey: orphanKey,
    } as Partial<SheetEntry>),
  ]);
  expect(resolveCharacterSheetGrants(state).belowLevelledRows).toEqual([bolt]);
  expect(() =>
    expectSheetIsReferencePlusL(state, resolveCharacterSheetGrants),
  ).not.toThrow();
  expect(
    failureOf(() =>
      expectSheetIsReferencePlusL(
        state,
        reportingInL('stored-orphan', grantKeyId(orphanKey)),
      ),
    ),
  ).toEqual({ id: grantKeyId(orphanKey), reached: false });
});

test('fix r6 (1) check (v) refuses a stored Grant whose absent giver no definition gives', () => {
  // Asserts (Standards 2's probe): C 6, a stored Fire Resistance at 6th
  // level under a Grant the sheet does not have and no definition gives:
  // the product passes the shared assertion; a resolver that reports it in
  // L fails its check (v), though the two keys carry different levels.
  const missing = grantKeyId({
    source: 'option-row',
    classLevel: 1,
    entry: 'identity/removed',
  });
  const key = { source: missing, classLevel: 6, entry: 'identity/b' };
  const state = input([
    ...levels(['c', 6]),
    option({
      _id: 'historical-b',
      catalogEntryId: 'b',
      grantKey: key,
    } as Partial<SheetEntry>),
  ]);
  expect(resolveCharacterSheetGrants(state).belowLevelledRows).toEqual([]);
  expect(() =>
    expectSheetIsReferencePlusL(state, resolveCharacterSheetGrants),
  ).not.toThrow();
  expect(
    failureOf(() =>
      expectSheetIsReferencePlusL(
        state,
        reportingInL('historical-b', grantKeyId(key)),
      ),
    ),
  ).toEqual({ id: grantKeyId(key), reached: false });
});

test("fix r6 (3) a stored Grant given inside L whose Selection names Fire Bolt's prompt is in L and counts", () => {
  // Asserts (Standards 4's probe): Fire Bolt has a "Gifts" prompt and gives
  // the Domain Note without a level; C 1, O free; the Domain Note under Fire
  // Bolt stored with a Selection naming Fire Bolt's prompt: both are in L,
  // and the Note counts, not dormant (Q3; amendment 7, C7).
  const noteKey = { source: bolt, classLevel: 1, entry: 'identity/x' };
  const definitions = catalog().map((definition) =>
    definition._id === 'a'
      ? feature('a', {
          grants: [{ catalogEntryId: 'x' }],
          detail: {
            kind: 'classFeature',
            picksByLevel: [{ classLevel: 1, list: 'Gifts', count: 2 }],
          },
        })
      : definition,
  );
  const note = option({
    _id: 'stored-x',
    catalogEntryId: 'x',
    grantKey: noteKey,
    selectionSource: {
      kind: 'prompt',
      source: { kind: 'grant', grantKey: boltKey },
      list: 'Gifts',
      classLevel: 1,
    },
  } as Partial<SheetEntry>);
  const sheet = resolveCharacterSheetGrants(
    input([...levels(['c', 1]), option(), note], definitions),
  );
  expect(sheet.belowLevelledRows).toEqual([bolt, grantKeyId(noteKey)].sort());
  expect(
    sheet.allEntries.find(({ entry }) => entry._id === grantKeyId(noteKey)),
  ).toMatchObject({ counting: true, dormant: false });
});

test('fix r7 (1) check (v) refuses a circle that no levelled row leads into', () => {
  // Asserts (Standards 1's probe): O gives the Domain Note without a level
  // and nothing with one; O's Selection names the Note's "Gifts" prompt and
  // the Note is stored under O. No levelled row leads into either, so
  // neither is in B (amendment 8, C5): the product passes the shared
  // assertion; a resolver that reports both in L fails its check (v).
  const noteKey = { source: 'option-row', entry: 'identity/x' };
  const definitions = catalog([{ catalogEntryId: 'x' }]).map((definition) =>
    definition._id === 'x'
      ? feature('x', {
          detail: {
            kind: 'classFeature',
            picksByLevel: [{ classLevel: 1, list: 'Gifts', count: 2 }],
          },
        })
      : definition,
  );
  const state = input(
    [
      ...levels(['c', 1]),
      option({
        selectionSource: {
          kind: 'prompt',
          source: { kind: 'grant', grantKey: noteKey },
          list: 'Gifts',
          classLevel: 1,
        },
      } as Partial<SheetEntry>),
      option({
        _id: 'stored-note',
        catalogEntryId: 'x',
        grantKey: noteKey,
      } as Partial<SheetEntry>),
    ],
    definitions,
  );
  expect(resolveCharacterSheetGrants(state).belowLevelledRows).toEqual([]);
  expect(() =>
    expectSheetIsReferencePlusL(state, resolveCharacterSheetGrants),
  ).not.toThrow();
  expect(
    failureOf(() =>
      expectSheetIsReferencePlusL(
        state,
        reportingInL('stored-note', 'option-row', grantKeyId(noteKey)),
      ),
    ),
  ).toEqual({ id: grantKeyId(noteKey), reached: false });
});

test("fix r7 (2) a stored Grant given inside L whose Selection names a list Fire Bolt's definition lacks is dormant", () => {
  // Asserts (Standards 2's probe): as fix r6 (3), but the Note's Selection
  // names "Retired Gifts", a list Fire Bolt's definition does not have: both
  // are in L and Fire Bolt counts, and the Note is dormant with
  // `sourceMissing`. A Grant given inside L is not under the unmet-Selection
  // rule; its Selection is read by the sheet's ordinary rules (amendment 8,
  // C7).
  const noteKey = { source: bolt, classLevel: 1, entry: 'identity/x' };
  const definitions = catalog().map((definition) =>
    definition._id === 'a'
      ? feature('a', {
          grants: [{ catalogEntryId: 'x' }],
          detail: {
            kind: 'classFeature',
            picksByLevel: [{ classLevel: 1, list: 'Gifts', count: 2 }],
          },
        })
      : definition,
  );
  const note = option({
    _id: 'stored-x',
    catalogEntryId: 'x',
    grantKey: noteKey,
    selectionSource: {
      kind: 'prompt',
      source: { kind: 'grant', grantKey: boltKey },
      list: 'Retired Gifts',
      classLevel: 1,
    },
  } as Partial<SheetEntry>);
  const sheet = resolveCharacterSheetGrants(
    input([...levels(['c', 1]), option(), note], definitions),
  );
  expect(sheet.belowLevelledRows).toEqual([bolt, grantKeyId(noteKey)].sort());
  const rowOf = (id: string) =>
    sheet.allEntries.find(({ entry }) => entry._id === id);
  expect(rowOf(bolt)).toMatchObject({ counting: true });
  expect(rowOf(grantKeyId(noteKey))).toMatchObject({
    counting: false,
    dormant: true,
    reason: { kind: 'sourceMissing' },
  });
});

test('fix r8 (1) check (v) reads the stored Selection, not one the result adds', () => {
  // Asserts (Spec 1's and Standards 1's probe): Fire Bolt has a "Gifts"
  // prompt; C 1, O free, and a stored Domain Note with no Selection. The
  // product passes the shared assertion; reporting the Note in L is
  // refused; so is reporting it with a Selection naming Fire Bolt's prompt
  // added only in the result: (v) reads the stored row (amendment 9, C5).
  const pickId = 'free-pick';
  const definitions = catalog().map((definition) =>
    definition._id === 'a'
      ? feature('a', {
          detail: {
            kind: 'classFeature',
            picksByLevel: [{ classLevel: 1, list: 'Gifts', count: 2 }],
          },
        })
      : definition,
  );
  const state = input(
    [
      ...levels(['c', 1]),
      option(),
      option({ _id: pickId, catalogEntryId: 'x' }),
    ],
    definitions,
  );
  expect(resolveCharacterSheetGrants(state).belowLevelledRows).toEqual([bolt]);
  expect(() =>
    expectSheetIsReferencePlusL(state, resolveCharacterSheetGrants),
  ).not.toThrow();
  expect(
    failureOf(() =>
      expectSheetIsReferencePlusL(state, reportingInL(pickId, pickId)),
    ),
  ).toEqual({ id: pickId, reached: false });
  const withSelection: typeof resolveCharacterSheetGrants = (
    sheet,
    options,
  ) => {
    const result = reportingInL(pickId, pickId)(sheet, options);
    const addSelection = (row: (typeof result.allEntries)[number]) =>
      row.entry._id === pickId
        ? {
            ...row,
            entry: {
              ...row.entry,
              selectionSource: {
                kind: 'prompt' as const,
                source: { kind: 'grant' as const, grantKey: boltKey },
                list: 'Gifts',
                classLevel: 1,
              },
            },
          }
        : row;
    return {
      ...result,
      entries: result.entries.map(addSelection),
      allEntries: result.allEntries.map(addSelection),
    };
  };
  expect(
    failureOf(() => expectSheetIsReferencePlusL(state, withSelection)),
  ).toEqual({ id: pickId, reached: false });
});

/** Class C's Domains Grant and the Fire Bolt a levelled row of it gives. */
const domainsKey = grantKeyId({
  source: 'class/c',
  classLevel: 1,
  entry: 'identity/p',
});
const boltUnderDomains = grantKeyId({
  source: domainsKey,
  classLevel: 1,
  entry: 'identity/a',
});
/** An Unchained Class C whose Domains (UC) keep the original's Grant Key. */
const unchainedState = () =>
  input(levels(['c-unchained', 1]), [
    ...catalog(),
    {
      _id: 'c-unchained',
      ruleIdentity: 'class/c-unchained',
      name: 'Class C (UC)',
      modifiers: [],
      detail: {
        ...classDetail([{ classLevel: 1, catalogEntryId: 'p-unchained' }]),
        counterpartOf: 'c',
      },
    },
    feature('p-unchained', {
      name: 'Domains (UC)',
      grants: [{ catalogEntryId: 'a', classLevel: 1 }],
    }),
  ]);

test('fix r9 (2) an Unchained Class Level whose feature keeps the original Grant Key: Fire Bolt in L passes (v)', () => {
  // Asserts (Standards 1's first probe): the original Class C, whose Domains
  // give nothing, comes first in the catalog; the sheet's Domains Grant has
  // the Unchained definition, which gives Fire Bolt at 1st level.
  const state = unchainedState();
  const sheet = resolveCharacterSheetGrants(state);
  expect(
    sheet.allEntries.find(({ entry }) => entry._id === domainsKey)?.entry,
  ).toMatchObject({ catalogEntryId: 'p-unchained' });
  expect(sheet.belowLevelledRows).toEqual([boltUnderDomains]);
  expect(() =>
    expectSheetIsReferencePlusL(state, resolveCharacterSheetGrants),
  ).not.toThrow();
});

test("fix r9 (3) on the Unchained state, reporting the class's own Domains Grant in L is refused", () => {
  // Asserts: a report that adds to L only the Grant the class gives throws.
  // Such a Grant is never in B, but (i) refuses it first: a row of L has no
  // class, and this one keeps Class C's ((iii) would too: it is a row of the
  // reference).
  const state = unchainedState();
  expect(
    failureOf(() =>
      expectSheetIsReferencePlusL(state, reportingInL('level-1', domainsKey)),
    ),
  ).toEqual({ id: domainsKey, class: { kind: 'class', family: 'class/c' } });
});

test('fix r9 (2) a selected copy of a class whose Domains give Fire Bolt: Fire Bolt in L passes (v)', () => {
  // Asserts (Standards 1's second probe): Class C, whose Domains give
  // nothing, comes before its copy, whose Domains (same identities) give
  // Fire Bolt at 1st level; the Class Level names the copy.
  const state = input(levels(['c-copy', 1]), [
    ...catalog(),
    {
      _id: 'c-copy',
      ruleIdentity: 'class/c',
      name: 'Class C copy',
      modifiers: [],
      detail: classDetail([{ classLevel: 1, catalogEntryId: 'p-copy' }]),
    },
    feature('p-copy', {
      ruleIdentity: 'identity/p',
      name: 'Domains',
      grants: [{ catalogEntryId: 'a', classLevel: 1 }],
    }),
  ]);
  expect(resolveCharacterSheetGrants(state).belowLevelledRows).toEqual([
    boltUnderDomains,
  ]);
  expect(() =>
    expectSheetIsReferencePlusL(state, resolveCharacterSheetGrants),
  ).not.toThrow();
});

test('fix r9 (2) a selected copy of a race whose trait gives Fire Domain: Fire Bolt in L passes (v)', () => {
  // Asserts (Standards 1's third probe): the race, whose trait gives
  // nothing, comes before its copy, whose trait (same identity) gives Fire
  // Domain without a level; Fire Domain gives Fire Bolt at 1st level.
  const trait = grantKeyId({
    source: 'identity/race',
    entry: 'identity/trait',
  });
  const fireDomain = grantKeyId({ source: trait, entry: 'identity/o' });
  const fireBolt = grantKeyId({
    source: fireDomain,
    classLevel: 1,
    entry: 'identity/a',
  });
  const state = input(
    [
      ...levels(['c', 1]),
      {
        _id: 'selected-race',
        kind: 'race',
        active: true,
        catalogEntryId: 'race-copy',
        state: { kind: 'race' },
      } as SheetEntry,
    ],
    [
      ...catalog([{ catalogEntryId: 'a', classLevel: 1 }]),
      feature('race', { detail: { kind: 'race', racialTraits: ['trait'] } }),
      feature('race-copy', {
        ruleIdentity: 'identity/race',
        detail: { kind: 'race', racialTraits: ['trait-copy'] },
      }),
      feature('trait', {
        detail: { kind: 'racialTrait', raceEntryIds: ['race'], replaces: [] },
      }),
      feature('trait-copy', {
        ruleIdentity: 'identity/trait',
        detail: {
          kind: 'racialTrait',
          raceEntryIds: ['race-copy'],
          replaces: [],
        },
        grants: [{ catalogEntryId: 'o' }],
      }),
    ],
  );
  expect(resolveCharacterSheetGrants(state).belowLevelledRows).toEqual([
    fireBolt,
  ]);
  expect(() =>
    expectSheetIsReferencePlusL(state, resolveCharacterSheetGrants),
  ).not.toThrow();
});

test('fix r9 (2) a selected copy of an Archetype whose added feature gives Fire Bolt: Fire Bolt in L passes (v)', () => {
  // Asserts (Standards 1's fourth probe): the Archetype, whose added feature
  // gives nothing, comes before its copy, whose added feature (same
  // identity) gives Fire Bolt at 1st level.
  const added = grantKeyId({
    source: 'identity/archetype',
    classLevel: 1,
    entry: 'identity/added',
  });
  const fireBolt = grantKeyId({
    source: added,
    classLevel: 1,
    entry: 'identity/a',
  });
  const archetype = (id: string, adds: string) =>
    feature(id, {
      ruleIdentity: 'identity/archetype',
      detail: {
        kind: 'archetype',
        classEntryIds: ['c'],
        replaces: [],
        adds: [{ classLevel: 1, catalogEntryId: adds }],
      },
    });
  const state = input(
    [
      ...levels(['c', 1]),
      {
        _id: 'selected-archetype',
        kind: 'archetype',
        active: true,
        catalogEntryId: 'archetype-copy',
        state: { kind: 'archetype' },
      } as SheetEntry,
    ],
    [
      ...catalog(),
      archetype('archetype', 'added'),
      archetype('archetype-copy', 'added-copy'),
      feature('added'),
      feature('added-copy', {
        ruleIdentity: 'identity/added',
        detail: { kind: 'classFeature', optionOf: ['identity/p'] },
        grants: [{ catalogEntryId: 'a', classLevel: 1 }],
      }),
    ],
  );
  expect(resolveCharacterSheetGrants(state).belowLevelledRows).toEqual([
    fireBolt,
  ]);
  expect(() =>
    expectSheetIsReferencePlusL(state, resolveCharacterSheetGrants),
  ).not.toThrow();
});

test('fix r9 (2) an Unchained class whose feature has the original identity gives an option that gives Fire Bolt: Fire Bolt in L passes (v)', () => {
  // Asserts (Spec 1's probe): the original Rogue's Talents give nothing;
  // the Unchained Rogue's Talents (UC), keyed as the original's, give an
  // option without a level, and the option gives Fire Bolt at 1st level.
  const talent = (id: string, name: string, extra = {}) =>
    feature(id, { ruleIdentity: id, name, ...extra });
  const state = input(levels(['rogue-uc', 1]), [
    {
      _id: 'rogue',
      ruleIdentity: 'rogue',
      name: 'Rogue',
      modifiers: [],
      detail: classDetail([{ classLevel: 1, catalogEntryId: 'talents' }]),
    },
    {
      _id: 'rogue-uc',
      ruleIdentity: 'rogue-uc',
      name: 'Unchained Rogue',
      modifiers: [],
      detail: {
        ...classDetail([{ classLevel: 1, catalogEntryId: 'talents-uc' }]),
        counterpartOf: 'rogue',
      },
    },
    talent('talents', 'Talents'),
    talent('talents-uc', 'Talents (UC)', {
      grants: [{ catalogEntryId: 'option' }],
    }),
    talent('option', 'Option', {
      grants: [{ catalogEntryId: 'bolt', classLevel: 1 }],
    }),
    talent('bolt', 'Fire Bolt'),
  ]);
  const talents = grantKeyId({
    source: 'rogue',
    classLevel: 1,
    entry: 'talents',
  });
  const optionKey = grantKeyId({
    source: talents,
    classLevel: 1,
    entry: 'option',
  });
  const fireBolt = grantKeyId({
    source: optionKey,
    classLevel: 1,
    entry: 'bolt',
  });
  const sheet = resolveCharacterSheetGrants(state);
  expect(
    sheet.allEntries.find(({ entry }) => entry._id === talents)?.entry,
  ).toMatchObject({ catalogEntryId: 'talents-uc' });
  expect(sheet.belowLevelledRows).toEqual([fireBolt]);
  expect(() =>
    expectSheetIsReferencePlusL(state, resolveCharacterSheetGrants),
  ).not.toThrow();
});
