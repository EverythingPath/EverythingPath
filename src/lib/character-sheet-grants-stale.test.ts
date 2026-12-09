import { isDeepStrictEqual } from 'node:util';
import { expect, test } from 'vitest';
import { resolveCharacterSheetGrants as resolve } from './character-sheet-grants';
import {
  expectSheetIsReferencePlusL,
  generateSheetStates,
  grantKeyId,
  twinOf,
} from './character-sheet-grants-test-helpers';
import type {
  CharacterSheetCatalogEntry,
  CharacterSheetInput,
  SheetEntry,
} from './character-sheet';

// stale-grant-definition-order (PRD #251): a stored Grant that a `grants`
// row gives is read under the definition that row names, whatever the
// stored order (S1); where several rows of one giver give one Grant Key,
// the first in the giver's order wins (D1). One with `catalogOverride` (S2),
// and one that nothing gives (S3), keep their stored definition. Fixture:
// the option-power-grants unit fixture (class C and class D grant Domains P
// at 1st level, class E does not; option O names P), with the round-6 and
// round-10 reviewers' states.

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

const classes = (): CharacterSheetCatalogEntry[] => [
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
];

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

/** The unit fixture, O's `grants` rows as given, and `more` definitions. */
function catalog(
  grants: CharacterSheetCatalogEntry['grants'] = [
    { catalogEntryId: 'a', classLevel: 1 },
    { catalogEntryId: 'b', classLevel: 6 },
    { catalogEntryId: 'x' },
  ],
  ...more: CharacterSheetCatalogEntry[]
): CharacterSheetCatalogEntry[] {
  const replaced = new Set(more.map(({ _id }) => _id));
  return [
    ...classes(),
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
  ]
    .filter(({ _id }) => !replaced.has(_id))
    .concat(more);
}

function levels(classEntryId: string, count: number): SheetEntry[] {
  return Array.from({ length: count }, (_, index) => ({
    _id: `level-${index + 1}`,
    kind: 'classLevel' as const,
    active: true,
    state: {
      kind: 'classLevel' as const,
      classEntryId,
      position: index + 1,
      hpGained: 5,
    },
  }));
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

type GrantKey = { source: string; classLevel?: number; entry: string };

/** A stored Grant: a classFeature row `id` under `catalogEntryId` at `grantKey`. */
const storedGrant = (
  grantKey: GrantKey,
  [id, catalogEntryId]: [string, string],
  extra: Partial<SheetEntry> = {},
): SheetEntry =>
  ({
    _id: id,
    kind: 'classFeature',
    active: true,
    catalogEntryId,
    grantKey,
    notes: 'Recorded before the catalog changed',
    state: { kind: 'classFeature' },
    ...extra,
  }) as SheetEntry;

const input = (
  entries: SheetEntry[],
  catalogEntries: CharacterSheetCatalogEntry[],
): CharacterSheetInput => ({ characterKind: 'pc', entries, catalogEntries });

/** A result's rows by id, its option classes, L and warnings, in no order. */
const rowsOf = (result: ReturnType<typeof resolve>) => ({
  rows: Object.fromEntries(
    result.allEntries.map((row) => [row.entry._id, row]),
  ),
  listed: result.entries.map(({ entry }) => entry._id).sort(),
  classes: result.optionClasses,
  below: result.belowLevelledRows,
  warnings: result.warnings.map((warning) => JSON.stringify(warning)).sort(),
});

/**
 * S4: the state resolved in its stored order and reversed, equal row by
 * row. Returns the result in the stored order.
 */
function resolveInBothOrders(state: CharacterSheetInput) {
  const forward = resolve(state);
  const reversed = resolve({ ...state, entries: [...state.entries].reverse() });
  expect(rowsOf(reversed)).toEqual(rowsOf(forward));
  return forward;
}

/** The definition on a row of the result, and whether it counts. */
const rowOn = (result: ReturnType<typeof resolve>, id: string) => {
  const row = result.allEntries.find(({ entry }) => entry._id === id);
  return (
    row && {
      catalogEntryId:
        'catalogEntryId' in row.entry ? row.entry.catalogEntryId : undefined,
      counting: row.counting,
    }
  );
};

/** The ids of the Grants a row gives on the result, sorted. */
const givenBy = (result: ReturnType<typeof resolve>, source: string) =>
  result.allEntries
    .flatMap(({ entry }) =>
      'grantKey' in entry && entry.grantKey?.source === source
        ? [entry._id]
        : [],
    )
    .sort();

test('S4: Spec r6, Fire Bolt stored under A while O names new-A at 6th level, with C 1: B keeps its class and its 1st-level Grant in both stored orders', () => {
  // Asserts: O gives new-A at 6th level; Fire Bolt is stored under A, whose
  // rows give B and new-B (one Grant Key), and B is stored, kept, under
  // Fire Bolt. O's row at 6th gives Fire Bolt whatever C has reached
  // (amendment 2): it is read under new-A, dormant with C 1, and new-A gives
  // nothing. B, kept, is a Grant nothing gives (S3): under B, outside L, it
  // has class C and gives X at 1st level. Equal in both stored orders.
  const oldBolt = feature('a', {
    grants: [{ catalogEntryId: 'b' }, { catalogEntryId: 'new-b' }],
  });
  const newBolt = feature('new-a', { ruleIdentity: 'identity/a' });
  const resistance = feature('b', {
    detail: { kind: 'classFeature', optionOf: ['identity/p'] },
    grants: [{ catalogEntryId: 'x', classLevel: 1 }],
  });
  const resistanceCopy = feature('new-b', { ruleIdentity: 'identity/b' });
  const aKey = { source: 'option-row', classLevel: 6, entry: 'identity/a' };
  const bKey = { source: grantKeyId(aKey), classLevel: 6, entry: 'identity/b' };
  const state = input(
    [
      ...levels('c', 1),
      option(),
      storedGrant(aKey, ['stored-bolt', 'a']),
      storedGrant(bKey, ['stored-resistance', 'b'], { kept: true }),
    ],
    catalog(
      [{ classLevel: 6, catalogEntryId: 'new-a' }],
      oldBolt,
      newBolt,
      resistance,
      resistanceCopy,
    ),
  );
  const result = resolveInBothOrders(state);
  const x = grantKeyId({
    source: grantKeyId(bKey),
    classLevel: 1,
    entry: 'identity/x',
  });
  expect(rowOn(result, grantKeyId(aKey))).toEqual({
    catalogEntryId: 'new-a',
    counting: false,
  });
  expect(rowOn(result, grantKeyId(bKey))).toEqual({
    catalogEntryId: 'b',
    counting: true,
  });
  expect(rowOn(result, x)).toEqual({ catalogEntryId: 'x', counting: true });
  expect(result.belowLevelledRows).toEqual([grantKeyId(aKey), x].sort());
  expect(result.optionClasses[grantKeyId(bKey)]).toEqual({
    kind: 'class',
    family: 'class/c',
  });
  expect(expectSheetIsReferencePlusL(state, resolve)).toBe(false);
});

test('S1: Spec r6, Fire Bolt stored under A while O gives new-A at 1st level, is read under new-A in both stored orders', () => {
  // Asserts: O gives new-A at 1st level, whose row gives X at 2nd; Fire
  // Bolt is stored under A, whose row gives B, and B is stored under Fire
  // Bolt. With C 3, Fire Bolt is read under new-A, in L with no class, so
  // it gives neither X nor B; the stored B is a Grant nothing gives (S3),
  // under B and dormant. Equal in both stored orders.
  const oldBolt = feature('a', { grants: [{ catalogEntryId: 'b' }] });
  const newBolt = feature('new-a', {
    ruleIdentity: 'identity/a',
    grants: [{ catalogEntryId: 'x', classLevel: 2 }],
    detail: { kind: 'classFeature', optionOf: ['identity/p'] },
  });
  const boltKey = { source: 'option-row', classLevel: 1, entry: 'identity/a' };
  const bolt = grantKeyId(boltKey);
  const oldChildKey = { source: bolt, classLevel: 1, entry: 'identity/b' };
  const state = input(
    [
      ...levels('c', 3),
      option(),
      storedGrant(boltKey, ['stored-bolt', 'a']),
      storedGrant(oldChildKey, ['stored-old-child', 'b']),
    ],
    catalog([{ classLevel: 1, catalogEntryId: 'new-a' }], oldBolt, newBolt),
  );
  const result = resolveInBothOrders(state);
  expect(rowOn(result, bolt)).toEqual({
    catalogEntryId: 'new-a',
    counting: true,
  });
  expect(result.optionClasses[bolt]).toEqual({ kind: 'belowLevelledRow' });
  expect(givenBy(result, bolt)).toEqual([grantKeyId(oldChildKey)]);
  expect(rowOn(result, grantKeyId(oldChildKey))).toEqual({
    catalogEntryId: 'b',
    counting: false,
  });
  expect(expectSheetIsReferencePlusL(state, resolve)).toBe(false);
});

test.each([6, 5])(
  'S4: Standards r6, B stored under B while O gives B-copy at 6th level, with C %i, is the same in both stored orders',
  (classCount) => {
    // Asserts: O gives B-copy at 6th level, whose row gives X; B is stored
    // under B (whose row gives A) and A under it with a note. O's row at 6th
    // gives B whatever C has reached (amendment 2), so with C 6 and C 5 B is
    // read under B-copy (dormant with C 5) and gives X, in L, and A is a
    // Grant nothing gives (S3). Equal in both stored orders.
    const oldKey = { source: 'option-row', classLevel: 6, entry: 'identity/b' };
    const old = grantKeyId(oldKey);
    const oldChildKey = { source: old, classLevel: 6, entry: 'identity/a' };
    const newChild = grantKeyId({
      source: old,
      classLevel: 6,
      entry: 'identity/x',
    });
    const state = input(
      [
        ...levels('c', classCount),
        storedGrant(oldKey, ['recorded-b', 'b'], { notes: undefined }),
        option(),
        storedGrant(oldChildKey, ['recorded-a', 'a']),
      ] as SheetEntry[],
      catalog(
        [{ catalogEntryId: 'b-copy', classLevel: 6 }],
        feature('b', { grants: [{ catalogEntryId: 'a' }] }),
        feature('b-copy', {
          ruleIdentity: 'identity/b',
          grants: [{ catalogEntryId: 'x' }],
        }),
      ),
    );
    const result = resolveInBothOrders(state);
    expect(rowOn(result, old)?.catalogEntryId).toBe('b-copy');
    expect(result.belowLevelledRows).toEqual([old, newChild].sort());
    expect(rowOn(result, grantKeyId(oldChildKey))?.catalogEntryId).toBe('a');
    expect(expectSheetIsReferencePlusL(state, resolve)).toBe(false);
  },
);

test('S4: Standards r6, a stale parent with C 5 leaves the Grant below it the same in both stored orders', () => {
  // Asserts: O gives B-copy at 6th level (its row gives X); B is stored
  // under B, whose rows give A and A-copy (one Grant Key; A-copy has a
  // levelled row), and A is stored, kept, under it. O's row at 6th gives B
  // whatever C has reached (amendment 2): with C 5 B is read under B-copy,
  // dormant, and gives X, in L; A, kept, is a Grant nothing gives (S3),
  // under A, outside L, with no option class. Equal in both stored orders.
  const key = { source: 'option-row', classLevel: 6, entry: 'identity/b' };
  const giver = grantKeyId(key);
  const childKey = { source: giver, classLevel: 6, entry: 'identity/a' };
  const child = grantKeyId(childKey);
  const state = input(
    [
      ...levels('c', 5),
      option(),
      storedGrant(key, ['stored-b', 'b'], { notes: undefined }),
      storedGrant(childKey, ['stored-a', 'a'], {
        notes: undefined,
        kept: true,
      }),
    ] as SheetEntry[],
    catalog(
      [{ catalogEntryId: 'b-copy', classLevel: 6 }],
      feature('b', {
        grants: [{ catalogEntryId: 'a' }, { catalogEntryId: 'a-copy' }],
      }),
      feature('b-copy', {
        ruleIdentity: 'identity/b',
        grants: [{ catalogEntryId: 'x' }],
      }),
      feature('a-copy', {
        ruleIdentity: 'identity/a',
        grants: [{ catalogEntryId: 'x', classLevel: 1 }],
      }),
    ),
  );
  const result = resolveInBothOrders(state);
  expect(rowOn(result, giver)?.catalogEntryId).toBe('b-copy');
  expect(rowOn(result, child)).toEqual({ catalogEntryId: 'a', counting: true });
  expect(result.belowLevelledRows).toEqual(
    [
      giver,
      grantKeyId({ source: giver, classLevel: 6, entry: 'identity/x' }),
    ].sort(),
  );
  expect(result.optionClasses[child]).toBeUndefined();
  expect(expectSheetIsReferencePlusL(state, resolve)).toBe(false);
});

/** The generator's definitions: P, O, A, B and X with a prompt and a slot. */
function generatedCatalog(
  oGrants: NonNullable<CharacterSheetCatalogEntry['grants']>,
  copyOptionOf: string[],
): CharacterSheetCatalogEntry[] {
  const gifts = { classLevel: 1, list: 'Gifts', count: 2 };
  const withGifts = (id: string, extra: Partial<CharacterSheetCatalogEntry>) =>
    feature(id, {
      grants: [],
      grantsSlots: [{ kind: 'feat', count: 1 }],
      detail: { kind: 'classFeature', picksByLevel: [gifts] },
      ...extra,
    });
  const archetype = (
    id: string,
    detail: Omit<
      Extract<CharacterSheetCatalogEntry['detail'], { kind: 'archetype' }>,
      'kind'
    >,
  ): CharacterSheetCatalogEntry => ({
    _id: id,
    ruleIdentity: `identity/${id}`,
    name: id,
    modifiers: [],
    detail: { kind: 'archetype', ...detail },
  });
  return [
    ...classes(),
    ...raceCatalog(),
    withGifts('p', {
      name: 'Domains',
      detail: {
        kind: 'classFeature',
        picksByLevel: [{ classLevel: 1, list: 'Domains', count: 2 }, gifts],
      },
    }),
    withGifts('o', {
      name: 'Fire Domain',
      grants: oGrants,
      detail: {
        kind: 'classFeature',
        optionOf: ['identity/p'],
        picksByLevel: [gifts],
      },
    }),
    withGifts('a', {}),
    withGifts('a-copy', {
      ruleIdentity: 'identity/a',
      name: 'A (copy)',
      grants: [{ catalogEntryId: 'b' }],
      detail: { kind: 'classFeature', optionOf: copyOptionOf },
    }),
    withGifts('b', {}),
    withGifts('x', {}),
    {
      _id: 'gen-feat',
      ruleIdentity: 'identity/gen-feat',
      name: 'Feat',
      modifiers: [],
      detail: { kind: 'feat' },
    },
    archetype('gen-archetype-replaces', {
      classEntryIds: ['c'],
      replaces: [{ classLevel: 1, catalogEntryId: 'p' }],
      adds: [],
    }),
    archetype('gen-archetype-adds', {
      classEntryIds: ['e'],
      replaces: [],
      adds: [{ classLevel: 3, catalogEntryId: 'p' }],
    }),
  ];
}

const picked = (id: string, extra: object = {}) =>
  ({
    _id: id,
    kind: 'classFeature',
    active: true,
    catalogEntryId: 'o',
    state: { kind: 'classFeature' },
    ...extra,
  }) as SheetEntry;
const giftsOf = (
  source:
    | { kind: 'entry'; entryId: string }
    | { kind: 'grant'; grantKey: GrantKey },
) => ({
  selectionSource: {
    kind: 'prompt' as const,
    source,
    list: 'Gifts',
    classLevel: 1,
  },
});
const featThrough = (grantKey: GrantKey, extra: object = {}) =>
  ({
    _id: 'pick-feat',
    kind: 'feat',
    active: true,
    catalogEntryId: 'gen-feat',
    state: {
      kind: 'feat',
      slot: { grantedBy: { kind: 'grant', grantKey }, slotIndex: 0 },
    },
    ...extra,
  }) as SheetEntry;

test("D1: Standards r10 seed 1, Fire Bolt stored under A where O's rows give A, then A-copy at 1st level, is read under A, the first row's, in both stored orders", () => {
  // Asserts (a D1 regression): O's rows give A at 1st level, then A-copy at
  // 1st level (one Grant Key); Fire Bolt, stored under A already, under each
  // option is read under A, the first row's, so A-copy's B is not given.
  // Equal in both stored orders. It fails where a later row re-points a
  // stored Grant, and at the base; a single build passes it.
  const boltKey = {
    source: 'pick-option-1',
    classLevel: 1,
    entry: 'identity/a',
  };
  const otherBoltKey = {
    source: 'pick-option-2',
    classLevel: 1,
    entry: 'identity/a',
  };
  const state = input(
    [
      featThrough(boltKey),
      picked(
        'pick-option-2',
        giftsOf({ kind: 'entry', entryId: 'pick-option-1' }),
      ),
      ...levels('c', 1),
      picked('pick-option-1', {
        ...giftsOf({
          kind: 'grant',
          grantKey: { source: 'class/c', classLevel: 1, entry: 'identity/p' },
        }),
        gainedAtClassLevel: 'level-gone',
      }),
      storedGrant(
        { source: 'pick-option-1', entry: 'identity/x' },
        ['stored-2', 'x'],
        { notes: 'Recorded', kept: true },
      ),
      storedGrant(
        { source: 'gone-source', classLevel: 1, entry: 'identity/a' },
        ['stored-orphan', 'a-copy'],
        {
          notes: undefined,
          kept: true,
          ...giftsOf({
            kind: 'grant',
            grantKey: { source: 'pick-option-2', entry: 'identity/a' },
          }),
        },
      ),
      {
        _id: 'pick-gen-archetype-adds',
        kind: 'archetype',
        active: true,
        catalogEntryId: 'gen-archetype-adds',
        state: { kind: 'archetype' },
        gainedAtClassLevel: 'level-1',
      } as SheetEntry,
      {
        _id: 'pick-gen-archetype-replaces',
        kind: 'archetype',
        active: true,
        catalogEntryId: 'gen-archetype-replaces',
        state: { kind: 'archetype' },
        gainedAtClassLevel: 'level-gone',
      } as SheetEntry,
      storedGrant(boltKey, ['stored-1', 'a'], {
        notes: 'Recorded',
        gainedAtClassLevel: 'level-1',
      }),
      storedGrant(otherBoltKey, ['stored-3', 'a'], {
        notes: 'Recorded',
        kept: true,
      }),
    ] as SheetEntry[],
    generatedCatalog(
      [
        { catalogEntryId: 'a', classLevel: 1 },
        { catalogEntryId: 'b', classLevel: 6 },
        { catalogEntryId: 'x' },
        { catalogEntryId: 'a-copy', classLevel: 1 },
        { catalogEntryId: 'a' },
      ],
      [],
    ),
  );
  const result = resolveInBothOrders(state);
  for (const key of [boltKey, otherBoltKey]) {
    expect(rowOn(result, grantKeyId(key))?.catalogEntryId).toBe('a');
    expect(givenBy(result, grantKeyId(key))).toEqual([]);
  }
  expect(expectSheetIsReferencePlusL(state, resolve)).toBe(false);
});

test("D1: Standards r10 seed 42, Fire Bolt stored under A where O's rows give A, then A-copy at 1st level, is read under A, the first row's, in both stored orders", () => {
  // Asserts (a D1 regression, as seed 1, on class D): Fire Bolt, stored
  // under A already, is read under A, the first row's, and gives nothing.
  // Equal in both stored orders.
  const boltKey = {
    source: 'pick-option-1',
    classLevel: 1,
    entry: 'identity/a',
  };
  const state = input(
    [
      ...levels('d', 1),
      storedGrant(
        { source: 'pick-option-1', entry: 'identity/x' },
        ['stored-2', 'x'],
        { notes: 'Recorded', kept: true },
      ),
      picked('pick-option-1'),
      storedGrant(boltKey, ['stored-3', 'a'], { notes: 'Recorded' }),
      featThrough(boltKey, { gainedAtClassLevel: 'level-gone' }),
      storedGrant(
        { source: 'pick-option-1', classLevel: 6, entry: 'identity/b' },
        ['stored-1', 'b'],
        { notes: 'Recorded', gainedAtClassLevel: 'level-gone' },
      ),
    ] as SheetEntry[],
    generatedCatalog(
      [
        { catalogEntryId: 'a', classLevel: 1 },
        { catalogEntryId: 'b', classLevel: 6 },
        { catalogEntryId: 'x' },
        { catalogEntryId: 'a' },
        { catalogEntryId: 'a-copy', classLevel: 1 },
      ],
      ['identity/p'],
    ),
  );
  const result = resolveInBothOrders(state);
  expect(rowOn(result, grantKeyId(boltKey))?.catalogEntryId).toBe('a');
  expect(givenBy(result, grantKeyId(boltKey))).toEqual([]);
  expect(expectSheetIsReferencePlusL(state, resolve)).toBe(false);
});

test("S1: a stored Grant under a definition with a levelled row is read under its giver's, which has none, in both stored orders", () => {
  // Asserts: O (free, C 6) gives new-A with no level; Fire Bolt is stored
  // under A, an option whose row gives B at 1st level. Fire Bolt is read
  // under new-A: no option class, nothing in L, no B. Equal in both orders.
  const boltKey = { source: 'option-row', entry: 'identity/a' };
  const bolt = grantKeyId(boltKey);
  const state = input(
    [...levels('c', 6), option(), storedGrant(boltKey, ['stored-bolt', 'a'])],
    catalog(
      [{ catalogEntryId: 'new-a' }],
      feature('a', {
        grants: [{ catalogEntryId: 'b', classLevel: 1 }],
        detail: { kind: 'classFeature', optionOf: ['identity/p'] },
      }),
      feature('new-a', { ruleIdentity: 'identity/a' }),
    ),
  );
  const result = resolveInBothOrders(state);
  expect(rowOn(result, bolt)).toEqual({
    catalogEntryId: 'new-a',
    counting: true,
  });
  expect(givenBy(result, bolt)).toEqual([]);
  expect(result.belowLevelledRows).toEqual([]);
  expect(result.optionClasses[bolt]).toBeUndefined();
  expect(expectSheetIsReferencePlusL(state, resolve)).toBe(false);
});

test('S2: a stored Grant with catalogOverride keeps its stored definition and its rows in both stored orders', () => {
  // Asserts: O gives new-A with no level; Fire Bolt is stored under A with
  // `catalogOverride`, A's row giving B. Fire Bolt stays under A and gives B.
  const boltKey = { source: 'option-row', entry: 'identity/a' };
  const bolt = grantKeyId(boltKey);
  const state = input(
    [
      ...levels('c', 1),
      option(),
      storedGrant(boltKey, ['stored-bolt', 'a'], { catalogOverride: true }),
    ],
    catalog(
      [{ catalogEntryId: 'new-a' }],
      feature('a', { grants: [{ catalogEntryId: 'b' }] }),
      feature('new-a', {
        ruleIdentity: 'identity/a',
        grants: [{ catalogEntryId: 'x' }],
      }),
    ),
  );
  const result = resolveInBothOrders(state);
  expect(rowOn(result, bolt)).toEqual({ catalogEntryId: 'a', counting: true });
  expect(givenBy(result, bolt)).toEqual([
    grantKeyId({ source: bolt, entry: 'identity/b' }),
  ]);
});

test('S3: a stored Grant that nothing gives keeps its stored definition and its rows in both stored orders', () => {
  // Asserts: Fire Bolt is stored, kept, under A beneath a source that is
  // gone; new-A has its rule identity. Fire Bolt stays under A and gives B.
  const boltKey = { source: 'gone-source', entry: 'identity/a' };
  const bolt = grantKeyId(boltKey);
  const state = input(
    [
      ...levels('c', 1),
      option(),
      storedGrant(boltKey, ['stored-bolt', 'a'], { kept: true }),
    ],
    catalog(
      [{ catalogEntryId: 'new-a' }],
      feature('a', { grants: [{ catalogEntryId: 'b' }] }),
      feature('new-a', {
        ruleIdentity: 'identity/a',
        grants: [{ catalogEntryId: 'x' }],
      }),
    ),
  );
  const result = resolveInBothOrders(state);
  expect(rowOn(result, bolt)).toEqual({ catalogEntryId: 'a', counting: true });
  expect(givenBy(result, bolt)).toEqual([
    grantKeyId({ source: bolt, entry: 'identity/b' }),
  ]);
});

/** The ids of a result's counting rows, sorted. */
const countingOf = (result: ReturnType<typeof resolve>) =>
  result.countingEntries.map(({ _id }) => _id).sort();

test.each([
  { rows: ['a', 'a-detached'], first: 'a', child: 'b' },
  { rows: ['a-detached', 'a'], first: 'a-detached', child: 'x' },
])(
  'D1: rows naming $rows give one Grant Key under $first, new or stored, in both stored orders',
  ({ rows, first, child }) => {
    // Asserts: O's two rows with no level name A (its row gives B) and its
    // detached copy (its row gives X): the Grant, new and stored with a
    // note under the other, is read under the first row's definition and
    // gives that definition's Grant only.
    const boltKey = { source: 'option-row', entry: 'identity/a' };
    const bolt = grantKeyId(boltKey);
    const definitions = catalog(
      rows.map((catalogEntryId) => ({ catalogEntryId })),
      feature('a', { grants: [{ catalogEntryId: 'b' }] }),
      feature('a-detached', {
        ruleIdentity: 'identity/a',
        grants: [{ catalogEntryId: 'x' }],
      }),
    );
    const other = rows.find((id) => id !== first) ?? '';
    for (const entries of [
      [...levels('c', 1), option()],
      [
        ...levels('c', 1),
        option(),
        storedGrant(boltKey, ['stored-bolt', other]),
      ],
    ]) {
      const result = resolveInBothOrders(input(entries, definitions));
      expect(rowOn(result, bolt)).toEqual({
        catalogEntryId: first,
        counting: true,
      });
      expect(givenBy(result, bolt)).toEqual([
        grantKeyId({ source: bolt, entry: `identity/${child}` }),
      ]);
    }
  },
);

test('(4) on generated states with a Grant stored under a definition its giver does not name, the sheet is its reference plus L', () => {
  // Asserts: the shared comparison over states drawn from the unit fixture
  // by the eight moves of `generateSheetStates` from seed 251, move (h)
  // included; as literals, the number of distinct states, how many store a
  // Grant under a definition its giver does not name (move (h)), how many
  // have a row in L, and how many have a reference that differs under
  // reversal.
  const generated = [
    ...new Map(
      generateSheetStates({
        seed: 251,
        draws: 700,
        catalog: [...catalog(), ...raceCatalog()],
        resolve,
        staleGrants: true,
      }).map((drawn) => [JSON.stringify(drawn.state), drawn]),
    ).values(),
  ];
  const counts = { states: 0, staleGrant: 0, inL: 0, differing: 0 };
  for (const { state, staleGrant } of generated) {
    counts.states += 1;
    if (staleGrant) counts.staleGrant += 1;
    if (resolve(state).belowLevelledRows.length) counts.inL += 1;
    if (expectSheetIsReferencePlusL(state, resolve)) counts.differing += 1;
  }
  // A reference that differs under reversal is the base's (amendment 5 of
  // option-power-grants, "Known and not changed"), as in its fix r5 (5).
  expect(counts).toEqual({
    states: 664,
    staleGrant: 244,
    inL: 544,
    differing: 10,
  });
});

// stale-grant-definition-order fix r3 (root's reconciliation after review
// round 3, amendment 2): S1 is decided before the walk, from the stored rows
// and the definitions alone, and the walk is the base's. S4 reads "S1 adds
// no order dependence": in each stored order the sheet of a state S equals
// the sheet of its twin N, the same rows with each stored Grant a `grants`
// row gives stored under the definition that row names (D1; a levelled row
// with a level from 1 to 20 gives whatever the class has reached).

/** The state with the named stored rows under other definitions. */
const storedUnder = (
  state: CharacterSheetInput,
  definitions: Partial<Record<string, string>>,
): CharacterSheetInput => ({
  ...state,
  entries: state.entries.map((entry) => {
    const catalogEntryId = definitions[entry._id];
    return catalogEntryId === undefined
      ? entry
      : ({ ...entry, catalogEntryId } as SheetEntry);
  }),
});

/** The state with its stored rows reversed. */
const reversed = (state: CharacterSheetInput): CharacterSheetInput => ({
  ...state,
  entries: [...state.entries].reverse(),
});

/** `rowsOf` with the warnings for acceptance, in no order. */
const sheetOf = (result: ReturnType<typeof resolve>) => ({
  ...rowsOf(result),
  forAcceptance: result.warningsForAcceptance
    .map((warning) => JSON.stringify(warning))
    .sort(),
});

/**
 * S1 adds no order dependence: `twin` is the state's N (as the test's own
 * reading, `twinOf`, makes it), and in each stored order, as stored and
 * reversed, the sheet of the state equals the sheet of N row by row, its
 * warnings included. Returns the counting rows in each order.
 */
function expectSheetOfTwin(
  state: CharacterSheetInput,
  twin: CharacterSheetInput,
) {
  expect(twinOf(state, resolve)).toEqual(twin);
  return [false, true].map((reverse) => {
    const order = reverse
      ? reversed
      : (ordered: CharacterSheetInput) => ordered;
    const sheet = resolve(order(state));
    expect(sheetOf(sheet)).toEqual(sheetOf(resolve(order(twin))));
    return countingOf(sheet);
  });
}

/** Spec r6 (option-power-grants round 6): Fire Bolt stored under A, C 1. */
function specR6State() {
  const oldBolt = feature('a', {
    grants: [{ catalogEntryId: 'b' }, { catalogEntryId: 'new-b' }],
  });
  const newBolt = feature('new-a', { ruleIdentity: 'identity/a' });
  const resistance = feature('b', {
    detail: { kind: 'classFeature', optionOf: ['identity/p'] },
    grants: [{ catalogEntryId: 'x', classLevel: 1 }],
  });
  const resistanceCopy = feature('new-b', { ruleIdentity: 'identity/b' });
  const aKey = { source: 'option-row', classLevel: 6, entry: 'identity/a' };
  const bKey = { source: grantKeyId(aKey), classLevel: 6, entry: 'identity/b' };
  return input(
    [
      ...levels('c', 1),
      option(),
      storedGrant(aKey, ['stored-bolt', 'a']),
      storedGrant(bKey, ['stored-resistance', 'b'], { kept: true }),
    ],
    catalog(
      [{ classLevel: 6, catalogEntryId: 'new-a' }],
      oldBolt,
      newBolt,
      resistance,
      resistanceCopy,
    ),
  );
}

/** Standards r6: B stored under B while O gives B-copy at 6th level. */
function standardsR6State(classCount: number) {
  const oldKey = { source: 'option-row', classLevel: 6, entry: 'identity/b' };
  const old = grantKeyId(oldKey);
  const oldChildKey = { source: old, classLevel: 6, entry: 'identity/a' };
  return input(
    [
      ...levels('c', classCount),
      storedGrant(oldKey, ['recorded-b', 'b'], { notes: undefined }),
      option(),
      storedGrant(oldChildKey, ['recorded-a', 'a']),
    ] as SheetEntry[],
    catalog(
      [{ catalogEntryId: 'b-copy', classLevel: 6 }],
      feature('b', { grants: [{ catalogEntryId: 'a' }] }),
      feature('b-copy', {
        ruleIdentity: 'identity/b',
        grants: [{ catalogEntryId: 'x' }],
      }),
    ),
  );
}

/** Standards r6: a stale parent, C 5. */
function staleParentState() {
  const key = { source: 'option-row', classLevel: 6, entry: 'identity/b' };
  const giver = grantKeyId(key);
  const childKey = { source: giver, classLevel: 6, entry: 'identity/a' };
  return input(
    [
      ...levels('c', 5),
      option(),
      storedGrant(key, ['stored-b', 'b'], { notes: undefined }),
      storedGrant(childKey, ['stored-a', 'a'], {
        notes: undefined,
        kept: true,
      }),
    ] as SheetEntry[],
    catalog(
      [{ catalogEntryId: 'b-copy', classLevel: 6 }],
      feature('b', {
        grants: [{ catalogEntryId: 'a' }, { catalogEntryId: 'a-copy' }],
      }),
      feature('b-copy', {
        ruleIdentity: 'identity/b',
        grants: [{ catalogEntryId: 'x' }],
      }),
      feature('a-copy', {
        ruleIdentity: 'identity/a',
        grants: [{ catalogEntryId: 'x', classLevel: 1 }],
      }),
    ),
  );
}

/** Standards r10 seed 1. */
function seed1State() {
  const boltKey = {
    source: 'pick-option-1',
    classLevel: 1,
    entry: 'identity/a',
  };
  const otherBoltKey = {
    source: 'pick-option-2',
    classLevel: 1,
    entry: 'identity/a',
  };
  return input(
    [
      featThrough(boltKey),
      picked(
        'pick-option-2',
        giftsOf({ kind: 'entry', entryId: 'pick-option-1' }),
      ),
      ...levels('c', 1),
      picked('pick-option-1', {
        ...giftsOf({
          kind: 'grant',
          grantKey: { source: 'class/c', classLevel: 1, entry: 'identity/p' },
        }),
        gainedAtClassLevel: 'level-gone',
      }),
      storedGrant(
        { source: 'pick-option-1', entry: 'identity/x' },
        ['stored-2', 'x'],
        { notes: 'Recorded', kept: true },
      ),
      storedGrant(
        { source: 'gone-source', classLevel: 1, entry: 'identity/a' },
        ['stored-orphan', 'a-copy'],
        {
          notes: undefined,
          kept: true,
          ...giftsOf({
            kind: 'grant',
            grantKey: { source: 'pick-option-2', entry: 'identity/a' },
          }),
        },
      ),
      {
        _id: 'pick-gen-archetype-adds',
        kind: 'archetype',
        active: true,
        catalogEntryId: 'gen-archetype-adds',
        state: { kind: 'archetype' },
        gainedAtClassLevel: 'level-1',
      } as SheetEntry,
      {
        _id: 'pick-gen-archetype-replaces',
        kind: 'archetype',
        active: true,
        catalogEntryId: 'gen-archetype-replaces',
        state: { kind: 'archetype' },
        gainedAtClassLevel: 'level-gone',
      } as SheetEntry,
      storedGrant(boltKey, ['stored-1', 'a'], {
        notes: 'Recorded',
        gainedAtClassLevel: 'level-1',
      }),
      storedGrant(otherBoltKey, ['stored-3', 'a'], {
        notes: 'Recorded',
        kept: true,
      }),
    ] as SheetEntry[],
    generatedCatalog(
      [
        { catalogEntryId: 'a', classLevel: 1 },
        { catalogEntryId: 'b', classLevel: 6 },
        { catalogEntryId: 'x' },
        { catalogEntryId: 'a-copy', classLevel: 1 },
        { catalogEntryId: 'a' },
      ],
      [],
    ),
  );
}

/** Standards r10 seed 42. */
function seed42State() {
  const boltKey = {
    source: 'pick-option-1',
    classLevel: 1,
    entry: 'identity/a',
  };
  return input(
    [
      ...levels('d', 1),
      storedGrant(
        { source: 'pick-option-1', entry: 'identity/x' },
        ['stored-2', 'x'],
        { notes: 'Recorded', kept: true },
      ),
      picked('pick-option-1'),
      storedGrant(boltKey, ['stored-3', 'a'], { notes: 'Recorded' }),
      featThrough(boltKey, { gainedAtClassLevel: 'level-gone' }),
      storedGrant(
        { source: 'pick-option-1', classLevel: 6, entry: 'identity/b' },
        ['stored-1', 'b'],
        { notes: 'Recorded', gainedAtClassLevel: 'level-gone' },
      ),
    ] as SheetEntry[],
    generatedCatalog(
      [
        { catalogEntryId: 'a', classLevel: 1 },
        { catalogEntryId: 'b', classLevel: 6 },
        { catalogEntryId: 'x' },
        { catalogEntryId: 'a' },
        { catalogEntryId: 'a-copy', classLevel: 1 },
      ],
      ['identity/p'],
    ),
  );
}

/** The levelled one: Fire Bolt stored under A, whose row is levelled. */
function levelledState() {
  const boltKey = { source: 'option-row', entry: 'identity/a' };
  return input(
    [...levels('c', 6), option(), storedGrant(boltKey, ['stored-bolt', 'a'])],
    catalog(
      [{ catalogEntryId: 'new-a' }],
      feature('a', {
        grants: [{ catalogEntryId: 'b', classLevel: 1 }],
        detail: { kind: 'classFeature', optionOf: ['identity/p'] },
      }),
      feature('new-a', { ruleIdentity: 'identity/a' }),
    ),
  );
}

/** Round 1 (Standards fix r1): O gives B, whose row names X-copy, whose row names B-copy; X is stored at B's Grant under `stored`. */
function xBelowGivenB(stored: string) {
  const bKey = { source: 'option-row', entry: 'identity/b' };
  const xKey = { source: grantKeyId(bKey), entry: 'identity/x' };
  return input(
    [option(), storedGrant(xKey, ['stored-x', stored])],
    catalog(
      [{ catalogEntryId: 'b' }],
      feature('b', { grants: [{ catalogEntryId: 'x-copy' }] }),
      feature('x-copy', {
        ruleIdentity: 'identity/x',
        grants: [{ catalogEntryId: 'b-copy' }],
      }),
      feature('b-copy', { ruleIdentity: 'identity/b' }),
    ),
  );
}

/** Round 1 (Spec fix r1): O gives A, whose row names new-B, whose row names `backTarget`; B is stored at A's Grant under B. */
function bBelowGivenA(backTarget: string) {
  const aKey = { source: 'option-row', entry: 'identity/a' };
  const bKey = { source: grantKeyId(aKey), entry: 'identity/b' };
  return input(
    [option(), storedGrant(bKey, ['stored-b', 'b'])],
    catalog(
      [{ catalogEntryId: 'a' }],
      feature('a', { grants: [{ catalogEntryId: 'new-b' }] }),
      feature('new-b', {
        ruleIdentity: 'identity/b',
        grants: [{ catalogEntryId: backTarget }],
      }),
      feature('a-copy', { ruleIdentity: 'identity/a' }),
    ),
  );
}

/** Round 2 (Standards fix r2): O gives nothing; X is stored, kept, at B's Grant, its row naming B-copy; with `leaf`, B-copy's Grant is stored under B. */
function keptXBelowAbsentB({
  defined,
  leaf,
}: {
  defined: boolean;
  leaf: boolean;
}) {
  const bKey = { source: 'option-row', entry: 'identity/b' };
  const xKey = { source: grantKeyId(bKey), entry: 'identity/x' };
  const leafKey = { source: grantKeyId(xKey), entry: 'identity/b' };
  return input(
    [
      option(),
      storedGrant(xKey, ['stored-x', 'x'], { kept: true }),
      ...(leaf ? [storedGrant(leafKey, ['stored-leaf', 'b'])] : []),
    ],
    catalog(
      [],
      feature('x', { grants: [{ catalogEntryId: 'b-copy' }] }),
      feature('b-copy', { ruleIdentity: 'identity/b' }),
    ).filter(({ _id }) => defined || _id !== 'b'),
  );
}

/** Round 2 (Spec fix r2): O gives nothing; B is stored, kept, at A's Grant, its row naming A-copy. */
function keptBBelowAbsentA() {
  const aKey = { source: 'option-row', entry: 'identity/a' };
  const bKey = { source: grantKeyId(aKey), entry: 'identity/b' };
  return input(
    [option(), storedGrant(bKey, ['stored-b', 'b'], { kept: true })],
    catalog(
      [],
      feature('a', { grants: [{ catalogEntryId: 'b' }] }),
      feature('b', { grants: [{ catalogEntryId: 'a-copy' }] }),
      feature('a-copy', { ruleIdentity: 'identity/a' }),
    ),
  );
}

const raceRow = {
  _id: 'race-row',
  kind: 'race',
  active: true,
  catalogEntryId: 'r',
  state: { kind: 'race' },
} as SheetEntry;
const traitRow = (id: string, catalogEntryId: string, extra: object = {}) =>
  ({
    _id: id,
    kind: 'racialTrait',
    active: true,
    catalogEntryId,
    state: { kind: 'racialTrait' },
    ...extra,
  }) as SheetEntry;
const t1Key = { source: 'race/r', entry: 'identity/t1' };
const t1BKey = { source: grantKeyId(t1Key), entry: 'identity/b' };
const t1X = grantKeyId({ source: grantKeyId(t1BKey), entry: 'identity/x' });

/** Race R's trait T1 names B-copy, whose row gives X, which counts as race E; T2, E's alternate, replaces T1. */
const replacementCatalog = () =>
  catalog(
    [],
    ...raceCatalog().filter(({ _id }) => _id === 'r'),
    feature('e-race', {
      ruleIdentity: 'race/e',
      detail: { kind: 'race', racialTraits: [] },
    }),
    feature('t1', {
      detail: { kind: 'racialTrait', raceEntryIds: ['r'], replaces: [] },
      grants: [{ catalogEntryId: 'b-copy' }],
    }),
    feature('t2', {
      detail: {
        kind: 'racialTrait',
        raceEntryIds: ['e-race'],
        replaces: ['t1'],
      },
    }),
    feature('b-copy', {
      ruleIdentity: 'identity/b',
      grants: [{ catalogEntryId: 'x' }],
    }),
    feature('x', { countsAsRaces: ['race/e'] }),
  );

/** Round 2's replacement cycle (Spec fix r2; Spec r3 3): B stored, kept, at T1's Grant under `stored`, with T2 selected. */
const replacementCycle = (stored: string) =>
  input(
    [
      traitRow('alternate-row', 't2'),
      storedGrant(t1BKey, ['stored-b', stored], { kept: true }),
      raceRow,
    ],
    replacementCatalog(),
  );

/** Standards r3 3: as the cycle under B-copy, with T1 stored and R giving no trait, so T1 is dormant. */
const dormantT1Cycle = () =>
  input(
    [
      traitRow('alternate-row', 't2'),
      storedGrant(t1BKey, ['stored-b', 'b-copy'], { kept: true }),
      traitRow('stored-t1', 't1', { grantKey: t1Key }),
      raceRow,
    ],
    replacementCatalog().map((definition) =>
      definition._id === 'r'
        ? { ...definition, detail: { kind: 'race' as const, racialTraits: [] } }
        : definition,
    ),
  );

/** Spec r3 1: O gives A, whose row gives B, stored under B; B's row names X-copy, whose row names A-copy; X is stored at B's Grant under `stored`. */
function xBelowStoredB(stored: string) {
  const aKey = { source: 'option-row', entry: 'identity/a' };
  const bKey = { source: grantKeyId(aKey), entry: 'identity/b' };
  const xKey = { source: grantKeyId(bKey), entry: 'identity/x' };
  return input(
    [
      option(),
      storedGrant(bKey, ['stored-b', 'b']),
      storedGrant(xKey, ['stored-x', stored]),
    ],
    catalog(
      [{ catalogEntryId: 'a' }],
      feature('a', { grants: [{ catalogEntryId: 'b' }] }),
      feature('b', { grants: [{ catalogEntryId: 'x-copy' }] }),
      feature('x-copy', {
        ruleIdentity: 'identity/x',
        grants: [{ catalogEntryId: 'a-copy' }],
      }),
      feature('a-copy', { ruleIdentity: 'identity/a' }),
    ),
  );
}

/** Spec r3 2: O gives B, whose row gives X, stored under X; X's row names B-copy. */
function xBelowGivenBCurrent() {
  const bKey = { source: 'option-row', entry: 'identity/b' };
  const xKey = { source: grantKeyId(bKey), entry: 'identity/x' };
  return input(
    [option(), storedGrant(xKey, ['stored-x', 'x'])],
    catalog(
      [{ catalogEntryId: 'b' }],
      feature('b', { grants: [{ catalogEntryId: 'x' }] }),
      feature('x', { grants: [{ catalogEntryId: 'b-copy' }] }),
      feature('b-copy', { ruleIdentity: 'identity/b' }),
    ),
  );
}

/** Standards r3 1: O gives A, whose row gives B, stored under B; B's row names C-copy, whose row names A-copy; C is stored at B's Grant under `stored`. */
function cBelowStoredB(stored: string) {
  const aKey = { source: 'option-row', entry: 'identity/a' };
  const bKey = { source: grantKeyId(aKey), entry: 'identity/b' };
  const cKey = { source: grantKeyId(bKey), entry: 'identity/c' };
  return input(
    [
      option(),
      storedGrant(bKey, ['stored-b', 'b']),
      storedGrant(cKey, ['stored-c', stored]),
    ],
    catalog(
      [{ catalogEntryId: 'a' }],
      feature('a', { grants: [{ catalogEntryId: 'b' }] }),
      feature('b', { grants: [{ catalogEntryId: 'c-copy' }] }),
      feature('c'),
      feature('c-copy', {
        ruleIdentity: 'identity/c',
        grants: [{ catalogEntryId: 'a-copy' }],
      }),
      feature('a-copy', { ruleIdentity: 'identity/a' }),
    ),
  );
}

/** Standards r3 2: O gives A, whose row gives B, stored under B; B's row names A-copy. */
function bBelowGivenACurrent() {
  const aKey = { source: 'option-row', entry: 'identity/a' };
  const bKey = { source: grantKeyId(aKey), entry: 'identity/b' };
  return input(
    [option(), storedGrant(bKey, ['stored-b', 'b'])],
    catalog(
      [{ catalogEntryId: 'a' }],
      feature('a', { grants: [{ catalogEntryId: 'b' }] }),
      feature('b', { grants: [{ catalogEntryId: 'a-copy' }] }),
      feature('a-copy', { ruleIdentity: 'identity/a' }),
    ),
  );
}

/** Standards r3 4: kept T1 stored; T2 and T3, race E's alternates, replace it; O (off) gives A, whose row names B-copy, whose row gives X, which counts as E; B is stored, kept, at A's Grant under `stored`. */
function twoAlternates(stored: string) {
  const aKey = { source: 'option-row', entry: 'identity/a' };
  const bKey = { source: grantKeyId(aKey), entry: 'identity/b' };
  return input(
    [
      raceRow,
      traitRow('stored-t1', 't1', { grantKey: t1Key, kept: true }),
      traitRow('alternate-2', 't2'),
      traitRow('alternate-3', 't3'),
      option({ active: false }),
      storedGrant(bKey, ['stored-b', stored], { kept: true }),
    ],
    catalog(
      [{ catalogEntryId: 'a' }],
      ...raceCatalog().filter(({ _id }) => _id !== 't2'),
      feature('e-race', {
        ruleIdentity: 'race/e',
        detail: { kind: 'race', racialTraits: [] },
      }),
      ...['t2', 't3'].map((id) =>
        feature(id, {
          detail: {
            kind: 'racialTrait',
            raceEntryIds: ['e-race'],
            replaces: ['t1'],
          },
        }),
      ),
      feature('a', { grants: [{ catalogEntryId: 'b-copy' }] }),
      feature('b-copy', {
        ruleIdentity: 'identity/b',
        grants: [{ catalogEntryId: 'x' }],
      }),
      feature('x', { countsAsRaces: ['race/e'] }),
    ),
  );
}

/** The Grant three levels down: a source's Grant, its Grant, and that one's. */
const leafOf = (
  [source, first]: [string, string],
  second: string,
  leaf: string,
) => {
  const firstKey = { source, entry: first };
  const secondKey = { source: grantKeyId(firstKey), entry: second };
  return grantKeyId({ source: grantKeyId(secondKey), entry: leaf });
};

test.each([
  {
    name: 'Spec r6 (C 1)',
    state: specR6State,
    twin: { 'stored-bolt': 'new-a' },
    counting: [
      'grant:35:grant:10:option-row:6:10:identity/a:6:10:identity/b',
      'grant:60:grant:35:grant:10:option-row:6:10:identity/a:6:10:identity/b:1:10:identity/x',
      'grant:7:class/c:1:10:identity/p',
      'level-1',
      'option-row',
    ],
  },
  {
    name: 'Standards r6 (C 6)',
    state: () => standardsR6State(6),
    twin: { 'recorded-b': 'b-copy' },
    counting: [
      'grant:10:option-row:6:10:identity/b',
      'grant:35:grant:10:option-row:6:10:identity/b:6:10:identity/x',
      'grant:7:class/c:1:10:identity/p',
      'level-1',
      'level-2',
      'level-3',
      'level-4',
      'level-5',
      'level-6',
      'option-row',
    ],
  },
  {
    name: 'Standards r6 (C 5)',
    state: () => standardsR6State(5),
    twin: { 'recorded-b': 'b-copy' },
    counting: [
      'grant:7:class/c:1:10:identity/p',
      'level-1',
      'level-2',
      'level-3',
      'level-4',
      'level-5',
      'option-row',
    ],
  },
  {
    name: 'Standards r6, the stale parent (C 5)',
    state: staleParentState,
    twin: { 'stored-b': 'b-copy' },
    counting: [
      'grant:35:grant:10:option-row:6:10:identity/b:6:10:identity/a',
      'grant:7:class/c:1:10:identity/p',
      'level-1',
      'level-2',
      'level-3',
      'level-4',
      'level-5',
      'option-row',
    ],
  },
  {
    name: 'Standards r10 seed 1',
    state: seed1State,
    twin: {},
    counting: [
      'grant:11:gone-source:1:10:identity/a',
      'grant:13:pick-option-1::10:identity/x',
      'grant:13:pick-option-2:1:10:identity/a',
      'grant:36:grant:11:gone-source:1:10:identity/a:1:10:identity/b',
      'level-1',
      'pick-gen-archetype-replaces',
    ],
  },
  {
    name: 'Standards r10 seed 42',
    state: seed42State,
    twin: {},
    counting: [
      'grant:13:pick-option-1:1:10:identity/a',
      'grant:13:pick-option-1::10:identity/a',
      'grant:13:pick-option-1::10:identity/x',
      'grant:7:class/d:1:10:identity/p',
      'level-1',
      'pick-feat',
      'pick-option-1',
    ],
  },
  {
    name: 'the levelled one',
    state: levelledState,
    twin: { 'stored-bolt': 'new-a' },
    counting: [
      'grant:10:option-row::10:identity/a',
      'grant:7:class/c:1:10:identity/p',
      'level-1',
      'level-2',
      'level-3',
      'level-4',
      'level-5',
      'level-6',
      'option-row',
    ],
  },
])(
  'S1 adds no order dependence: $name, the sheet equals its twin N’s in each stored order and is the same in both',
  ({ state, twin, counting }) => {
    // Asserts: the states that started this slice (option-power-grants
    // round 6, Standards r10's seeds 1 and 42, the levelled one): in each
    // stored order the sheet equals its twin N's row by row (N as the case
    // names it, and as `twinOf` reads it), and the counting rows are the
    // literal, the same in both orders. Seeds 1 and 42 are their own twin:
    // D1, not S1, decides them (amendment 1).
    const sheets = expectSheetOfTwin(state(), storedUnder(state(), twin));
    expect(sheets).toEqual([counting, counting]);
  },
);

test.each([
  {
    name: 'round 1, Standards fix r1',
    state: () => xBelowGivenB('x'),
    twin: { 'stored-x': 'x-copy' },
    counting: [
      [
        'grant:10:option-row::10:identity/b',
        'grant:34:grant:10:option-row::10:identity/b::10:identity/x',
        'option-row',
      ],
      [
        'grant:10:option-row::10:identity/b',
        'grant:34:grant:10:option-row::10:identity/b::10:identity/x',
        'grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/x::10:identity/b',
        'option-row',
      ],
    ],
  },
  {
    name: 'round 1, Spec fix r1 (a)',
    state: () => bBelowGivenA('a'),
    twin: { 'stored-b': 'new-b' },
    counting: [
      [
        'grant:10:option-row::10:identity/a',
        'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
        'option-row',
      ],
      [
        'grant:10:option-row::10:identity/a',
        'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
        'grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/a',
        'option-row',
      ],
    ],
  },
  {
    name: 'round 1, Spec fix r1 (a-copy)',
    state: () => bBelowGivenA('a-copy'),
    twin: { 'stored-b': 'new-b' },
    counting: [
      [
        'grant:10:option-row::10:identity/a',
        'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
        'option-row',
      ],
      [
        'grant:10:option-row::10:identity/a',
        'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
        'grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/a',
        'option-row',
      ],
    ],
  },
  {
    name: 'round 2, Standards fix r2 (B defined)',
    state: () => keptXBelowAbsentB({ defined: true, leaf: false }),
    twin: {},
    counting: [
      [
        'grant:34:grant:10:option-row::10:identity/b::10:identity/x',
        'grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/x::10:identity/b',
        'option-row',
      ],
      [
        'grant:34:grant:10:option-row::10:identity/b::10:identity/x',
        'grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/x::10:identity/b',
        'option-row',
      ],
    ],
  },
  {
    name: 'round 2, Standards fix r2 (B not defined)',
    state: () => keptXBelowAbsentB({ defined: false, leaf: false }),
    twin: {},
    counting: [
      [
        'grant:34:grant:10:option-row::10:identity/b::10:identity/x',
        'grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/x::10:identity/b',
        'option-row',
      ],
      [
        'grant:34:grant:10:option-row::10:identity/b::10:identity/x',
        'grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/x::10:identity/b',
        'option-row',
      ],
    ],
  },
  {
    name: 'round 2, Standards fix r2 (B-copy stored under B)',
    state: () => keptXBelowAbsentB({ defined: true, leaf: true }),
    // Amendment 4 (fix round 5): X's giver B is off the sheet, so X and the
    // leaf below it are undecided and walk as the base; the twin was
    // { 'stored-leaf': 'b-copy' }.
    twin: {},
    counting: [
      [
        'grant:34:grant:10:option-row::10:identity/b::10:identity/x',
        'grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/x::10:identity/b',
        'option-row',
      ],
      [
        'grant:34:grant:10:option-row::10:identity/b::10:identity/x',
        'grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/x::10:identity/b',
        'option-row',
      ],
    ],
  },
  {
    name: 'round 2, Spec fix r2',
    state: keptBBelowAbsentA,
    twin: {},
    counting: [
      [
        'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
        'grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/a',
        'option-row',
      ],
      [
        'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
        'grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/a',
        'option-row',
      ],
    ],
  },
  {
    name: 'round 2, the replacement cycle',
    state: () => replacementCycle('b'),
    twin: { 'stored-b': 'b-copy' },
    counting: [
      [
        'alternate-row',
        'grant:30:grant:6:race/r::11:identity/t1::10:identity/b',
        'grant:54:grant:30:grant:6:race/r::11:identity/t1::10:identity/b::10:identity/x',
        'grant:6:race/r::11:identity/t1',
        'race-row',
      ],
      [
        'grant:30:grant:6:race/r::11:identity/t1::10:identity/b',
        'grant:6:race/r::11:identity/t1',
        'race-row',
      ],
    ],
  },
  {
    name: 'Spec r3 1',
    state: () => xBelowStoredB('x'),
    twin: { 'stored-x': 'x-copy' },
    counting: [
      [
        'grant:10:option-row::10:identity/a',
        'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
        'grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/x',
        'option-row',
      ],
      [
        'grant:10:option-row::10:identity/a',
        'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
        'grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/x',
        'grant:82:grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/x::10:identity/a',
        'option-row',
      ],
    ],
  },
  {
    name: 'Standards r3 1',
    state: () => cBelowStoredB('c'),
    twin: { 'stored-c': 'c-copy' },
    counting: [
      [
        'grant:10:option-row::10:identity/a',
        'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
        'grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/c',
        'option-row',
      ],
      [
        'grant:10:option-row::10:identity/a',
        'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
        'grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/c',
        'grant:82:grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/c::10:identity/a',
        'option-row',
      ],
    ],
  },
  {
    name: 'Standards r3 4',
    state: () => twoAlternates('b'),
    twin: { 'stored-b': 'b-copy' },
    counting: [
      [
        'alternate-2',
        'alternate-3',
        'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
        'grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/x',
        'grant:6:race/r::11:identity/t1',
        'race-row',
      ],
      [
        'alternate-2',
        'alternate-3',
        'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
        'grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/x',
        'grant:6:race/r::11:identity/t1',
        'race-row',
      ],
    ],
  },
])(
  'S1 adds no order dependence: $name, the sheet equals its twin N’s in each stored order',
  ({ state, twin, counting }) => {
    // Asserts: the reviewers' states of fix rounds 1 to 3: in each stored
    // order the sheet equals its twin N's row by row, and the counting rows
    // are the literal for that order, as stored and reversed. Where the two
    // orders differ, the base's walk differs on N (`grant-walk-order`).
    // Round 2's absent-giver states are their own twin (S3).
    expect(expectSheetOfTwin(state(), storedUnder(state(), twin))).toEqual(
      counting,
    );
  },
);

test('S1 adds no order dependence: Standards r3 4, T1’s replacement reason and warning are its twin’s, as the sheet gives them in each order', () => {
  // Asserts: with B stored under B (N: under B-copy), T1's replacement
  // reason lists the alternates and its warning names them in the stored
  // order, as the base gives them on N: T2 then T3 as stored, T3 then T2
  // reversed.
  const t1 = grantKeyId(t1Key);
  const outputs = [twoAlternates('b'), reversed(twoAlternates('b'))].map(
    (state) => {
      const sheet = resolve(state);
      return {
        reason: sheet.allEntries.find(({ entry }) => entry._id === t1)?.reason,
        warning: sheet.warnings.find(({ subject }) => subject === t1)?.message,
      };
    },
  );
  expect(outputs).toEqual([
    {
      reason: { kind: 'replaced', byEntryIds: ['alternate-2', 'alternate-3'] },
      warning: 'T1: kept, although T2 and T3 replace it.',
    },
    {
      reason: { kind: 'replaced', byEntryIds: ['alternate-3', 'alternate-2'] },
      warning: 'T1: kept, although T3 and T2 replace it.',
    },
  ]);
});

test.each([
  {
    name: 'Spec r3 2',
    state: xBelowGivenBCurrent,
    leaf: leafOf(['option-row', 'identity/b'], 'identity/x', 'identity/b'),
    sheets: [
      {
        counting: [
          'grant:10:option-row::10:identity/b',
          'grant:34:grant:10:option-row::10:identity/b::10:identity/x',
          'option-row',
        ],
        leaf: null,
      },
      {
        counting: [
          'grant:10:option-row::10:identity/b',
          'grant:34:grant:10:option-row::10:identity/b::10:identity/x',
          'grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/x::10:identity/b',
          'option-row',
        ],
        leaf: { catalogEntryId: 'b-copy', counting: true },
      },
    ],
  },
  {
    name: 'Standards r3 2',
    state: bBelowGivenACurrent,
    leaf: leafOf(['option-row', 'identity/a'], 'identity/b', 'identity/a'),
    sheets: [
      {
        counting: [
          'grant:10:option-row::10:identity/a',
          'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
          'option-row',
        ],
        leaf: null,
      },
      {
        counting: [
          'grant:10:option-row::10:identity/a',
          'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
          'grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/a',
          'option-row',
        ],
        leaf: { catalogEntryId: 'a-copy', counting: true },
      },
    ],
  },
  {
    name: 'round 1, Standards fix r1 read as its N',
    state: () => xBelowGivenB('x-copy'),
    leaf: leafOf(['option-row', 'identity/b'], 'identity/x', 'identity/b'),
    sheets: [
      {
        counting: [
          'grant:10:option-row::10:identity/b',
          'grant:34:grant:10:option-row::10:identity/b::10:identity/x',
          'option-row',
        ],
        leaf: null,
      },
      {
        counting: [
          'grant:10:option-row::10:identity/b',
          'grant:34:grant:10:option-row::10:identity/b::10:identity/x',
          'grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/x::10:identity/b',
          'option-row',
        ],
        leaf: { catalogEntryId: 'b-copy', counting: true },
      },
    ],
  },
  {
    name: 'Spec r3 3',
    state: () => replacementCycle('b-copy'),
    leaf: t1X,
    sheets: [
      {
        counting: [
          'alternate-row',
          'grant:30:grant:6:race/r::11:identity/t1::10:identity/b',
          'grant:54:grant:30:grant:6:race/r::11:identity/t1::10:identity/b::10:identity/x',
          'grant:6:race/r::11:identity/t1',
          'race-row',
        ],
        leaf: { catalogEntryId: 'x', counting: true },
      },
      {
        counting: [
          'grant:30:grant:6:race/r::11:identity/t1::10:identity/b',
          'grant:6:race/r::11:identity/t1',
          'race-row',
        ],
        leaf: { catalogEntryId: 'x', counting: false },
      },
    ],
  },
  {
    name: 'Standards r3 3',
    state: dormantT1Cycle,
    leaf: t1X,
    sheets: [
      {
        counting: [
          'alternate-row',
          'grant:30:grant:6:race/r::11:identity/t1::10:identity/b',
          'grant:54:grant:30:grant:6:race/r::11:identity/t1::10:identity/b::10:identity/x',
          'race-row',
        ],
        leaf: { catalogEntryId: 'x', counting: true },
      },
      {
        counting: [
          'alternate-row',
          'grant:30:grant:6:race/r::11:identity/t1::10:identity/b',
          'grant:54:grant:30:grant:6:race/r::11:identity/t1::10:identity/b::10:identity/x',
          'race-row',
        ],
        leaf: { catalogEntryId: 'x', counting: true },
      },
    ],
  },
])(
  'The base where S1 changes nothing: $name, in each stored order',
  ({ state, leaf, sheets }) => {
    // Asserts: a state that is its own twin (no stored Grant under another
    // definition than its giver's row names) gives, as stored and reversed,
    // the base's counting rows and the row at `leaf` (a run of bc6ca516).
    expect(twinOf(state(), resolve)).toEqual(state());
    const outputs = [state(), reversed(state())].map((ordered) => {
      const sheet = resolve(ordered);
      return { counting: countingOf(sheet), leaf: rowOn(sheet, leaf) ?? null };
    });
    expect(outputs).toEqual(sheets);
  },
);

test('(5) on generated states with moves (h) and (i), the sheet of each state equals its twin N’s in each stored order', () => {
  // Asserts: over the states of the (4) census from seed 251 (move (h)),
  // and the same with move (i), each state's sheet equals its twin N's
  // (`twinOf`) as stored and reversed. As literals: the states, how many
  // differ from their twin, and the states whose sheet differs under
  // reversal (by index without (i), as a count with it); each is a state
  // whose N the base's walk resolves by order.
  const options = {
    seed: 251,
    draws: 700,
    catalog: [...catalog(), ...raceCatalog()],
    resolve,
    staleGrants: true,
  };
  const census = [false, true].map((keptGrants) => {
    const generated = generateSheetStates({ ...options, keptGrants });
    const differing: number[] = [];
    let twins = 0;
    for (const [index, { state }] of generated.entries()) {
      const twin = twinOf(state, resolve);
      if (!isDeepStrictEqual(twin, state)) twins += 1;
      const [forward, back] = [state, reversed(state)].map((ordered) =>
        sheetOf(resolve(ordered)),
      );
      expect(sheetOf(resolve(twin))).toEqual(forward);
      expect(sheetOf(resolve(reversed(twin)))).toEqual(back);
      if (!isDeepStrictEqual(forward, back)) differing.push(index);
    }
    return {
      states: generated.length,
      twins,
      differing: keptGrants ? differing.length : differing,
    };
  });
  expect(census).toEqual([
    {
      states: 664,
      twins: 245,
      differing: [2, 16, 34, 46, 66, 69, 272, 443, 506, 648],
    },
    { states: 664, twins: 358, differing: 371 },
  ]);
});

// Amendment 3 (fix round 4): S1 decides only what the structure decides. A
// giver the walk's ancestry guard suppresses gives nothing to the decision,
// and no Grant is decided below a source two entries of the sheet supply;
// there the sheet is the base's. Literals: a run of bc6ca516's resolver on
// the same states.

/** Spec r4 1: O, edited to a Catalog Copy of A's rule identity, gives B; B gives A, which the guard suppresses; A gave the kept X. */
function suppressedGiverState() {
  const bKey = { source: 'option-row', entry: 'identity/b' };
  const aKey = { source: grantKeyId(bKey), entry: 'identity/a' };
  const xKey = { source: grantKeyId(aKey), entry: 'identity/x' };
  return input(
    [
      option({ catalogEntryId: 'new-option' }),
      storedGrant(xKey, ['stored-x', 'x'], { kept: true } as object),
    ],
    catalog(
      [{ catalogEntryId: 'b' }],
      feature('new-option', {
        ruleIdentity: 'identity/a',
        grants: [{ catalogEntryId: 'b' }],
      }),
      feature('b', { grants: [{ catalogEntryId: 'a' }] }),
      feature('a', { grants: [{ catalogEntryId: 'x-copy' }] }),
      feature('x', { grants: [{ catalogEntryId: 'old-leaf' }] }),
      feature('x-copy', {
        ruleIdentity: 'identity/x',
        grants: [{ catalogEntryId: 'new-leaf' }],
      }),
      feature('old-leaf'),
      feature('new-leaf'),
    ),
  );
}

/** Standards r4 1: O gives A, A gives B, B gives A-copy of A's rule identity, which the guard suppresses; the kept X is below A-copy. */
function suppressedCopyState() {
  const firstA = grantKeyId({ source: 'option-row', entry: 'identity/a' });
  const b = grantKeyId({ source: firstA, entry: 'identity/b' });
  const secondA = grantKeyId({ source: b, entry: 'identity/a' });
  return input(
    [
      option(),
      storedGrant({ source: secondA, entry: 'identity/x' }, ['x-row', 'x'], {
        kept: true,
      } as object),
    ],
    catalog(
      [{ catalogEntryId: 'a' }],
      feature('a', { grants: [{ catalogEntryId: 'b' }] }),
      feature('b', { grants: [{ catalogEntryId: 'a-copy' }] }),
      feature('a-copy', {
        ruleIdentity: 'identity/a',
        grants: [{ catalogEntryId: 'x-copy' }],
      }),
      feature('x-copy', {
        ruleIdentity: 'identity/x',
        grants: [{ catalogEntryId: 'y' }],
      }),
      feature('y'),
    ),
  );
}

/**
 * Spec r4 2: an active race R and an inactive Catalog Copy of it each seed
 * T1, under T1 and T1-copy, whose rows give X and X-copy; X is stored under
 * X below T1. X and X-copy each give a leaf, so the sheet shows which
 * definition the walk read X under.
 */
function twoRaceEntriesState() {
  const x = {
    source: grantKeyId({ source: 'race/r', entry: 'identity/t1' }),
    entry: 'identity/x',
  };
  const raceSelection = (catalogEntryId: string, active: boolean) =>
    ({
      _id: `${catalogEntryId}-row`,
      kind: 'race',
      catalogEntryId,
      active,
      state: { kind: 'race' },
    }) as SheetEntry;
  const race = (id: string, trait: string): CharacterSheetCatalogEntry => ({
    _id: id,
    ruleIdentity: 'race/r',
    name: 'Race R',
    modifiers: [],
    detail: { kind: 'race', racialTraits: [trait] },
  });
  const trait = (id: string, gives: string) =>
    feature(id, {
      ruleIdentity: 'identity/t1',
      name: 'T1',
      grants: [{ catalogEntryId: gives }],
      detail: { kind: 'racialTrait', raceEntryIds: ['r'], replaces: [] },
    });
  return input(
    [
      raceSelection('r', true),
      raceSelection('r-copy', false),
      storedGrant(x, ['stored-x', 'x']),
    ],
    catalog(
      [],
      race('r', 't1'),
      race('r-copy', 't1-copy'),
      trait('t1', 'x'),
      trait('t1-copy', 'x-copy'),
      feature('x', { grants: [{ catalogEntryId: 'old-leaf' }] }),
      feature('x-copy', {
        ruleIdentity: 'identity/x',
        grants: [{ catalogEntryId: 'new-leaf' }],
      }),
      feature('old-leaf'),
      feature('new-leaf'),
    ),
  );
}

test.each([
  {
    name: 'Spec r4 1, a giver the ancestry guard suppresses',
    state: suppressedGiverState,
    x: leafOf(['option-row', 'identity/b'], 'identity/a', 'identity/x'),
    sheets: [
      {
        x: { catalogEntryId: 'x', counting: true },
        given: [
          'grant:82:grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/a::10:identity/x::17:identity/old-leaf',
        ],
        counting: [
          'grant:10:option-row::10:identity/b',
          'grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/a::10:identity/x',
          'grant:82:grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/a::10:identity/x::17:identity/old-leaf',
          'option-row',
        ],
      },
      {
        x: { catalogEntryId: 'x', counting: true },
        given: [
          'grant:82:grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/a::10:identity/x::17:identity/old-leaf',
        ],
        counting: [
          'grant:10:option-row::10:identity/b',
          'grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/a::10:identity/x',
          'grant:82:grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/a::10:identity/x::17:identity/old-leaf',
          'option-row',
        ],
      },
    ],
  },
  {
    name: 'Standards r4 1, O → A → B → A′',
    state: suppressedCopyState,
    x: grantKeyId({
      source: leafOf(['option-row', 'identity/a'], 'identity/b', 'identity/a'),
      entry: 'identity/x',
    }),
    sheets: [
      {
        x: { catalogEntryId: 'x', counting: true },
        given: [],
        counting: [
          'grant:10:option-row::10:identity/a',
          'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
          'grant:82:grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/a::10:identity/x',
          'option-row',
        ],
      },
      {
        x: { catalogEntryId: 'x', counting: true },
        given: [],
        counting: [
          'grant:10:option-row::10:identity/a',
          'grant:34:grant:10:option-row::10:identity/a::10:identity/b',
          'grant:82:grant:58:grant:34:grant:10:option-row::10:identity/a::10:identity/b::10:identity/a::10:identity/x',
          'option-row',
        ],
      },
    ],
  },
  {
    name: 'Spec r4 2, a source two race entries supply',
    state: twoRaceEntriesState,
    x: grantKeyId({
      source: grantKeyId({ source: 'race/r', entry: 'identity/t1' }),
      entry: 'identity/x',
    }),
    sheets: [
      {
        x: { catalogEntryId: 'x', counting: true },
        given: [
          'grant:54:grant:30:grant:6:race/r::11:identity/t1::10:identity/x::17:identity/old-leaf',
        ],
        counting: [
          'grant:30:grant:6:race/r::11:identity/t1::10:identity/x',
          'grant:54:grant:30:grant:6:race/r::11:identity/t1::10:identity/x::17:identity/old-leaf',
          'grant:6:race/r::11:identity/t1',
          'r-row',
        ],
      },
      {
        x: { catalogEntryId: 'x-copy', counting: true },
        given: [
          'grant:54:grant:30:grant:6:race/r::11:identity/t1::10:identity/x::17:identity/old-leaf',
        ],
        counting: [
          'grant:30:grant:6:race/r::11:identity/t1::10:identity/x',
          'grant:54:grant:30:grant:6:race/r::11:identity/t1::10:identity/x::17:identity/old-leaf',
          'grant:6:race/r::11:identity/t1',
          'r-row',
        ],
      },
    ],
  },
])(
  'Amendment 3, S1 does not apply where the structure does not decide it: $name, the sheet is the base’s in each stored order',
  ({ state, x, sheets }) => {
    // Asserts: the state is its own twin, and as stored and reversed X's
    // row, the Grants X gives and the counting rows are bc6ca516's.
    expect(twinOf(state(), resolve)).toEqual(state());
    const outputs = [state(), reversed(state())].map((ordered) => {
      const sheet = resolve(ordered);
      return {
        x: rowOn(sheet, x) ?? null,
        given: givenBy(sheet, x),
        counting: countingOf(sheet),
      };
    });
    expect(outputs).toEqual(sheets);
  },
);

test('Amendment 3, the twin reads no stored Grant’s own row: a resolver that changes a stored Grant under a gone source leaves the twin unchanged', () => {
  // Asserts: X, stored under X with a source that is not on the sheet,
  // stays as stored in N(S), with the resolver as it is and with one whose
  // result puts X under X-copy (the round-4 reviewers' state).
  const key = { source: 'gone', entry: 'identity/x' };
  const state = input(
    [storedGrant(key, ['stored-x', 'x'])],
    catalog([], feature('x-copy', { ruleIdentity: 'identity/x' })),
  );
  const result = resolve(state);
  const changed = {
    ...result,
    allEntries: result.allEntries.map((row) =>
      row.entry._id === grantKeyId(key)
        ? {
            ...row,
            entry: { ...row.entry, catalogEntryId: 'x-copy' } as SheetEntry,
          }
        : row,
    ),
  };
  expect(twinOf(state, resolve)).toEqual(state);
  expect(twinOf(state, () => changed)).toEqual(state);
});

// Amendment 4 (fix round 5): a Grant is decided only through a chain of
// decided givers from a source on the sheet; anything else, and anything
// below it, is undecided and walks as the base. Literals of base sheets: a
// run of bc6ca516's resolver on the same states; literal twins: by hand
// from amendment 4's rule.

/** Standards r5 1: O → B → A → Y → X, the guard suppresses A; Y and X are stored and kept. */
function suppressedIntermediateState() {
  const b = grantKeyId({ source: 'option-row', entry: 'identity/b' });
  const a = grantKeyId({ source: b, entry: 'identity/a' });
  const y = { source: a, entry: 'identity/y' };
  const x = { source: grantKeyId(y), entry: 'identity/x' };
  return input(
    [
      option({ catalogEntryId: 'new-option' }),
      storedGrant(y, ['y-row', 'y'], { kept: true } as object),
      storedGrant(x, ['x-row', 'x'], { kept: true } as object),
    ],
    catalog(
      [],
      feature('new-option', {
        ruleIdentity: 'identity/a',
        grants: [{ catalogEntryId: 'b' }],
      }),
      feature('b', { grants: [{ catalogEntryId: 'a' }] }),
      feature('a', { grants: [{ catalogEntryId: 'y' }] }),
      feature('y', { grants: [{ catalogEntryId: 'x-copy' }] }),
      feature('x', { grants: [{ catalogEntryId: 'old-leaf' }] }),
      feature('x-copy', {
        ruleIdentity: 'identity/x',
        grants: [{ catalogEntryId: 'new-leaf' }],
      }),
      feature('old-leaf'),
      feature('new-leaf'),
    ),
  );
}

test.each([
  {
    name: 'Standards r5 1, a stored Y below a giver the guard suppresses',
    state: suppressedIntermediateState,
    x: grantKeyId({
      source: leafOf(['option-row', 'identity/b'], 'identity/a', 'identity/y'),
      entry: 'identity/x',
    }),
    sheets: [
      {
        x: { catalogEntryId: 'x-copy', counting: true },
        given: [
          'grant:106:grant:82:grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/a::10:identity/y::10:identity/x::17:identity/new-leaf',
        ],
        counting: [
          'grant:106:grant:82:grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/a::10:identity/y::10:identity/x::17:identity/new-leaf',
          'grant:10:option-row::10:identity/b',
          'grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/a::10:identity/y',
          'grant:82:grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/a::10:identity/y::10:identity/x',
          'option-row',
        ],
      },
      {
        x: { catalogEntryId: 'x-copy', counting: true },
        given: [
          'grant:106:grant:82:grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/a::10:identity/y::10:identity/x::17:identity/old-leaf',
        ],
        counting: [
          'grant:106:grant:82:grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/a::10:identity/y::10:identity/x::17:identity/old-leaf',
          'grant:10:option-row::10:identity/b',
          'grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/a::10:identity/y',
          'grant:82:grant:58:grant:34:grant:10:option-row::10:identity/b::10:identity/a::10:identity/y::10:identity/x',
          'option-row',
        ],
      },
    ],
  },
])(
  'Amendment 4, a Grant below an undecided giver is undecided: $name, the sheet is the base’s in each stored order',
  ({ state, x, sheets }) => {
    // Asserts: the state is its own twin (nothing in it is decided), and as
    // stored and reversed X's row, the Grants X gives and the counting rows
    // are bc6ca516's.
    expect(twinOf(state(), resolve)).toEqual(state());
    const outputs = [state(), reversed(state())].map((ordered) => {
      const sheet = resolve(ordered);
      return {
        x: rowOn(sheet, x) ?? null,
        given: givenBy(sheet, x),
        counting: countingOf(sheet),
      };
    });
    expect(outputs).toEqual(sheets);
  },
);

/** Spec r5 1: two Selections of one Archetype, bound to C and to D; the Character has levels only in C. */
function twoArchetypeSelectionsState() {
  const addedA = grantKeyId({
    source: 'identity/archetype',
    classLevel: 1,
    entry: 'identity/a',
  });
  const x = { source: addedA, classLevel: 1, entry: 'identity/x' };
  const archetype = (id: string, classEntryId: string) =>
    ({
      _id: id,
      kind: 'archetype',
      active: true,
      catalogEntryId: 'archetype',
      state: { kind: 'archetype', classEntryId },
    }) as SheetEntry;
  return input(
    [
      ...levels('c', 1),
      archetype('selection-c', 'c'),
      storedGrant(x, ['x-row', 'x']),
      archetype('selection-d', 'd'),
    ],
    catalog(
      [],
      feature('archetype', {
        detail: {
          kind: 'archetype',
          classEntryIds: ['c', 'd'],
          adds: [{ classLevel: 1, catalogEntryId: 'a' }],
          replaces: [],
        },
      }),
      feature('a', { grants: [{ catalogEntryId: 'x-copy' }] }),
      feature('x', { grants: [{ catalogEntryId: 'old-leaf' }] }),
      feature('x-copy', {
        ruleIdentity: 'identity/x',
        grants: [{ catalogEntryId: 'new-leaf' }],
      }),
      feature('old-leaf'),
      feature('new-leaf'),
    ),
  );
}

test('Amendment 4, an entry supplies a source only where the seeding builds the source from it: Spec r5 1, two Selections of one Archetype with levels only in C, the sheet is its literal twin’s in each stored order and the same in both', () => {
  // Asserts: only C's Selection seeds A, so A is decided and X under it is
  // read under X-copy (the twin, by hand); as stored and reversed the sheet
  // is the twin's, the same in both orders, and X gives X-copy's new leaf only.
  const state = twoArchetypeSelectionsState();
  const xId = grantKeyId({
    source: grantKeyId({
      source: 'identity/archetype',
      classLevel: 1,
      entry: 'identity/a',
    }),
    classLevel: 1,
    entry: 'identity/x',
  });
  expectSheetOfTwin(state, storedUnder(state, { 'x-row': 'x-copy' }));
  const forward = resolve(state);
  const back = resolve(reversed(state));
  expect(sheetOf(back)).toEqual(sheetOf(forward));
  expect([givenBy(forward, xId), givenBy(back, xId)]).toEqual([
    [grantKeyId({ source: xId, classLevel: 1, entry: 'identity/new-leaf' })],
    [grantKeyId({ source: xId, classLevel: 1, entry: 'identity/new-leaf' })],
  ]);
});

const domainsKey = grantKeyId({
  source: 'class/c',
  classLevel: 1,
  entry: 'identity/p',
});

/** Standards r5 2: Unchained class UC seeds Domains (UC), of identity U, under Domains' Key; U names P-copy, and P is stored at P-copy's Key below it. */
function unchainedGivesCopyState() {
  const x = { source: domainsKey, classLevel: 1, entry: 'identity/p' };
  return input(
    [...levels('uc', 1), storedGrant(x, ['x-row', 'p'])],
    catalog(
      [],
      feature('uc', {
        ruleIdentity: 'class/uc',
        detail: {
          ...classDetail([{ classLevel: 1, catalogEntryId: 'up' }]),
          counterpartOf: 'c',
        },
      }),
      feature('p', {
        name: 'Domains',
        grants: [{ catalogEntryId: 'old-leaf' }],
      }),
      feature('up', {
        name: 'Domains (UC)',
        grants: [{ catalogEntryId: 'p-copy' }],
      }),
      feature('p-copy', {
        name: 'Domains',
        ruleIdentity: 'identity/p',
        grants: [{ catalogEntryId: 'new-leaf' }],
      }),
      feature('old-leaf'),
      feature('new-leaf'),
    ),
  );
}

/** Spec r5 2: Domains (UC), of identity P-UC, seeded under Domains' Key, names a copy of its own identity, which the guard suppresses; X is stored and kept below that copy's Key. */
function unchainedSuppressedState() {
  const suppressed = grantKeyId({
    source: domainsKey,
    classLevel: 1,
    entry: 'identity/p-uc',
  });
  const x = { source: suppressed, classLevel: 1, entry: 'identity/x' };
  return input(
    [
      ...levels('c-uc', 1),
      storedGrant(x, ['x-row', 'x'], { kept: true } as object),
    ],
    catalog(
      [],
      feature('p', {
        name: 'Domains',
        grants: [{ catalogEntryId: 'p-uc-copy' }],
      }),
      feature('p-uc', {
        name: 'Domains (UC)',
        grants: [{ catalogEntryId: 'p-uc-copy' }],
      }),
      feature('p-uc-copy', {
        ruleIdentity: 'identity/p-uc',
        grants: [{ catalogEntryId: 'x-copy' }],
      }),
      feature('x-copy', {
        ruleIdentity: 'identity/x',
        grants: [{ catalogEntryId: 'y' }],
      }),
      feature('y'),
      feature('c-uc', {
        ruleIdentity: 'class/c-uc',
        detail: {
          ...classDetail([{ classLevel: 1, catalogEntryId: 'p-uc' }]),
          counterpartOf: 'c',
        },
      }),
    ),
  );
}

test.each([
  {
    name: 'Standards r5 2, U seeded under P’s Key gives P-copy',
    state: unchainedGivesCopyState,
    twin: { 'x-row': 'p-copy' },
    x: grantKeyId({ source: domainsKey, classLevel: 1, entry: 'identity/p' }),
    row: { catalogEntryId: 'p-copy', counting: true },
  },
  {
    name: 'Spec r5 2, P (UC)’s same-identity child is suppressed',
    state: unchainedSuppressedState,
    twin: {},
    x: grantKeyId({
      source: grantKeyId({
        source: domainsKey,
        classLevel: 1,
        entry: 'identity/p-uc',
      }),
      classLevel: 1,
      entry: 'identity/x',
    }),
    row: { catalogEntryId: 'x', counting: true },
  },
])(
  'Amendment 4, the ancestry is each definition’s rule identity: $name, the twin is its literal and the sheet its twin’s in each stored order',
  ({ state, twin, x, row }) => {
    // Asserts: the twin (by hand: an ancestor's identity is its
    // definition's, not its Grant Key's entry) is the literal, the sheet is
    // the twin's as stored and reversed, and X's row is the literal in both.
    expectSheetOfTwin(state(), storedUnder(state(), twin));
    expect(
      [state(), reversed(state())].map((ordered) => rowOn(resolve(ordered), x)),
    ).toEqual([row, row]);
  },
);

test('(6) on generated states with move (j), the shapes of review rounds 4 and 5, the sheet of each state equals its twin N’s in each stored order', () => {
  // Asserts: over the states of (5) with move (j) (a guard-suppressed giver
  // with or without a stored intermediate, a source two entries share, an
  // Archetype Selection that may apply to no class, an Unchained feature
  // under its original's Key), each state's sheet equals its twin N's as
  // stored and reversed. As literals: the states, how many move (j)
  // shaped, how many differ from their twin, and how many differ under
  // reversal; each is a state whose N the base's walk resolves by order.
  const options = {
    seed: 251,
    draws: 700,
    catalog: [...catalog(), ...raceCatalog()],
    resolve,
    staleGrants: true,
    structureShapes: true,
  };
  const census = [false, true].map((keptGrants) => {
    const generated = generateSheetStates({ ...options, keptGrants });
    let twins = 0;
    let differing = 0;
    for (const { state } of generated) {
      const twin = twinOf(state, resolve);
      if (!isDeepStrictEqual(twin, state)) twins += 1;
      const [forward, back] = [state, reversed(state)].map((ordered) =>
        sheetOf(resolve(ordered)),
      );
      expect(sheetOf(resolve(twin))).toEqual(forward);
      expect(sheetOf(resolve(reversed(twin)))).toEqual(back);
      if (!isDeepStrictEqual(forward, back)) differing += 1;
    }
    const shaped = generated.filter(({ structureShape }) => structureShape);
    return {
      states: generated.length,
      shaped: shaped.length,
      twins,
      differing,
    };
  });
  expect(census).toEqual([
    { states: 664, shaped: 664, twins: 324, differing: 260 },
    { states: 664, shaped: 664, twins: 399, differing: 469 },
  ]);
});

// Fix round 6: amendment 3 decision 2 counts supplying entries per Grant Key
// source, across all the Grants seeded of it, and a seeded Grant stored with
// `catalogOverride` gives from its own definition in the twin as in the
// resolver. Literals of base sheets: a run of bc6ca516's resolver on the
// same state; literal twins: by hand from amendment 4's rule.

/** Standards r6 1: the active race seeds T1 (naming X-copy) and its inactive Catalog Copy seeds T1-copy, of its own rule identity, both under race/r; X is stored below T1. */
function distinctSeedsRaceState() {
  const state = twoRaceEntriesState();
  return {
    ...state,
    catalogEntries: state.catalogEntries.map((definition) => {
      if (definition._id === 't1')
        return { ...definition, grants: [{ catalogEntryId: 'x-copy' }] };
      if (definition._id === 't1-copy')
        return {
          ...definition,
          ruleIdentity: 'identity/t1-copy',
          grants: [],
        };
      return definition;
    }),
  };
}

test('Fix r6, a source two entries supply is counted per source: Standards r6 1, an active race and its inactive Catalog Copy seed distinct Keys under race/r, the sheet is the base’s in each stored order', () => {
  // Asserts: race/r is supplied by two entries (the Selections of R and of
  // R-copy, each the parent of a different trait), so nothing under it is
  // decided and the state is its own twin; as stored and reversed X's row,
  // the Grants X gives and the counting rows are bc6ca516's.
  const state = distinctSeedsRaceState();
  const x = grantKeyId({
    source: grantKeyId({ source: 'race/r', entry: 'identity/t1' }),
    entry: 'identity/x',
  });
  expect(twinOf(state, resolve)).toEqual(state);
  const outputs = [state, reversed(state)].map((ordered) => {
    const sheet = resolve(ordered);
    return {
      x: rowOn(sheet, x) ?? null,
      given: givenBy(sheet, x),
      counting: countingOf(sheet),
    };
  });
  expect(outputs).toEqual([
    {
      x: { catalogEntryId: 'x-copy', counting: true },
      given: [
        'grant:54:grant:30:grant:6:race/r::11:identity/t1::10:identity/x::17:identity/old-leaf',
      ],
      counting: [
        'grant:30:grant:6:race/r::11:identity/t1::10:identity/x',
        'grant:54:grant:30:grant:6:race/r::11:identity/t1::10:identity/x::17:identity/old-leaf',
        'grant:6:race/r::11:identity/t1',
        'r-row',
      ],
    },
    {
      x: { catalogEntryId: 'x-copy', counting: true },
      given: [
        'grant:54:grant:30:grant:6:race/r::11:identity/t1::10:identity/x::17:identity/old-leaf',
      ],
      counting: [
        'grant:30:grant:6:race/r::11:identity/t1::10:identity/x',
        'grant:54:grant:30:grant:6:race/r::11:identity/t1::10:identity/x::17:identity/old-leaf',
        'grant:6:race/r::11:identity/t1',
        'r-row',
      ],
    },
  ]);
});

/** Spec r6 1 and Standards r6 2: a class, a race or an Archetype seeds P (naming X); P is stored with `catalogOverride` under P-copy (naming X-copy), and X is stored below P's Key. */
function seededOverrideState(supplier: 'class' | 'race' | 'archetype') {
  const isRace = supplier === 'race';
  const source = {
    class: 'class/c',
    race: 'race/r',
    archetype: 'identity/archetype',
  }[supplier];
  const p = isRace
    ? { source, entry: 'identity/p' }
    : { source, classLevel: 1, entry: 'identity/p' };
  const x = { ...p, source: grantKeyId(p), entry: 'identity/x' };
  const kind = isRace ? 'racialTrait' : 'classFeature';
  const supplying = {
    class: levels('c', 1),
    race: [
      {
        _id: 'race-row',
        kind: 'race',
        active: true,
        catalogEntryId: 'r',
        state: { kind: 'race' },
      } as SheetEntry,
    ],
    archetype: [
      ...levels('c', 1),
      {
        _id: 'selection-c',
        kind: 'archetype',
        active: true,
        catalogEntryId: 'archetype',
        state: { kind: 'archetype', classEntryId: 'c' },
      } as SheetEntry,
    ],
  }[supplier];
  const detail = isRace
    ? { kind: 'racialTrait' as const, raceEntryIds: ['r'], replaces: [] }
    : { kind: 'classFeature' as const };
  return {
    x,
    state: input(
      [
        ...supplying,
        storedGrant(p, ['p-row', 'p-copy'], {
          kind,
          catalogOverride: true,
          state: { kind },
        } as Partial<SheetEntry>),
        storedGrant(x, ['x-row', 'x']),
      ],
      catalog(
        [],
        feature('p', {
          name: 'Domains',
          detail,
          grants: [{ catalogEntryId: 'x' }],
        }),
        feature('p-copy', {
          name: 'Domains',
          ruleIdentity: 'identity/p',
          detail,
          grants: [{ catalogEntryId: 'x-copy' }],
        }),
        feature('x', { grants: [{ catalogEntryId: 'old-leaf' }] }),
        feature('x-copy', {
          ruleIdentity: 'identity/x',
          grants: [{ catalogEntryId: 'new-leaf' }],
        }),
        feature('r', {
          ruleIdentity: 'race/r',
          detail: { kind: 'race', racialTraits: ['p'] },
        }),
        feature('archetype', {
          detail: {
            kind: 'archetype',
            classEntryIds: ['c'],
            adds: [{ classLevel: 1, catalogEntryId: 'p' }],
            replaces: [],
          },
        }),
        feature('old-leaf'),
        feature('new-leaf'),
      ),
    ),
  };
}

test.each(['class', 'race', 'archetype'] as const)(
  'Fix r6, a seeded Grant gives from its catalogOverride: a %s seed, the twin is its literal and the sheet its twin’s in each stored order',
  (supplier) => {
    // Asserts: one entry supplies P's source, so P is decided under its
    // override P-copy and X below it under X-copy (the twin, by hand); as
    // stored and reversed the sheet is the twin's and X gives X-copy's new
    // leaf only.
    const { state, x } = seededOverrideState(supplier);
    expectSheetOfTwin(state, storedUnder(state, { 'x-row': 'x-copy' }));
    const leaf = grantKeyId({
      ...x,
      source: grantKeyId(x),
      entry: 'identity/new-leaf',
    });
    expect(
      [state, reversed(state)].map((ordered) =>
        givenBy(resolve(ordered), grantKeyId(x)),
      ),
    ).toEqual([[leaf], [leaf]]);
  },
);

test('(7) on generated states with move (k), the shapes of review round 6, the sheet of each state equals its twin N’s in each stored order', () => {
  // Asserts: over the states of (5) with move (k) (a source two entries
  // supply through distinct seeded Keys, or a seeded Grant with
  // `catalogOverride`), each state's sheet equals its twin N's as stored
  // and reversed. As literals: the states, how many move (k) shaped, how
  // many differ from their twin, and how many differ under reversal; each
  // is a state whose N the base's walk resolves by order.
  const options = {
    seed: 251,
    draws: 700,
    catalog: [...catalog(), ...raceCatalog()],
    resolve,
    staleGrants: true,
    seedShapes: true,
  };
  const census = [false, true].map((keptGrants) => {
    const generated = generateSheetStates({ ...options, keptGrants });
    let twins = 0;
    let differing = 0;
    for (const { state } of generated) {
      const twin = twinOf(state, resolve);
      if (!isDeepStrictEqual(twin, state)) twins += 1;
      const [forward, back] = [state, reversed(state)].map((ordered) =>
        sheetOf(resolve(ordered)),
      );
      expect(sheetOf(resolve(twin))).toEqual(forward);
      expect(sheetOf(resolve(reversed(twin)))).toEqual(back);
      if (!isDeepStrictEqual(forward, back)) differing += 1;
    }
    const shaped = generated.filter(({ seedShape }) => seedShape);
    return {
      states: generated.length,
      shaped: shaped.length,
      twins,
      differing,
    };
  });
  expect(census).toEqual([
    { states: 664, shaped: 664, twins: 406, differing: 77 },
    { states: 664, shaped: 664, twins: 424, differing: 255 },
  ]);
});
