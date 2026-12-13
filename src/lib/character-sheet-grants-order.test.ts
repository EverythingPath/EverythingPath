import { expect, test } from 'vitest';
import { createCatalogSheetEntryState } from './character-sheet-entries';
import { calculateCharacterSheet } from './character-sheet';
import { resolveCharacterSheetGrants as resolve } from './character-sheet-grants';
import {
  grantKeyId,
  storedOrders,
} from './character-sheet-grants-test-helpers';
import type {
  CharacterSheetCatalogEntry,
  CharacterSheetInput,
  SheetEntry,
} from './character-sheet';

// grants-any-order (PRD #251): a sheet reads the same in every order of its
// stored rows. Root's rulings (2026-12-09): the walk visits by Grant Key
// depth (W1); suppliers in canonical order, a giver re-pointing a Grant on
// its first link only (W2); replacers sorted (R); the projection's
// exclusion first and a kept row counting without reading its source (E);
// and the right answer for each shape (ruling 3, A to F). Each case's
// literal is written from the ruling, and holds in every stored order
// (`storedOrders`: as stored, reversed and six seeded orders).

type GrantKey = { source: string; classLevel?: number; entry: string };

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

/** Class C, whose 1st level gives Domains P (a prompt, list Domains). */
const classC = (): CharacterSheetCatalogEntry[] => [
  {
    _id: 'c',
    ruleIdentity: 'class/c',
    name: 'Class C',
    modifiers: [],
    detail: {
      kind: 'class',
      classKind: 'base',
      hitDie: 8,
      bab: 'threeQuarters',
      saves: { fort: 'good', ref: 'poor', will: 'good' },
      skillRanksPerLevel: 2,
      featuresByLevel: [{ classLevel: 1, catalogEntryId: 'p' }],
    },
  },
];

const domains = (extra: Partial<CharacterSheetCatalogEntry> = {}) =>
  feature('p', {
    name: 'Domains',
    detail: {
      kind: 'classFeature',
      picksByLevel: [{ classLevel: 1, list: 'Domains', count: 2 }],
    },
    ...extra,
  });

const levelOfC: SheetEntry = {
  _id: 'level-1',
  kind: 'classLevel',
  active: true,
  state: { kind: 'classLevel', classEntryId: 'c', position: 1, hpGained: 5 },
};

const pKey = { source: 'class/c', classLevel: 1, entry: 'identity/p' };

/** A stored Grant: a classFeature row `id` under `catalogEntryId` at `grantKey`. */
const storedGrant = (
  grantKey: GrantKey,
  [id, catalogEntryId]: [string, string],
  extra: object = {},
): SheetEntry =>
  ({
    _id: id,
    kind: 'classFeature',
    active: true,
    catalogEntryId,
    grantKey,
    state: { kind: 'classFeature' },
    ...extra,
  }) as SheetEntry;

/** A Selection: a `kind` row `id` under `catalogEntryId`. */
const selection = (
  [id, kind, catalogEntryId]: [string, string, string],
  extra: object = {},
): SheetEntry =>
  ({
    _id: id,
    kind,
    active: true,
    catalogEntryId,
    state: { kind },
    ...extra,
  }) as SheetEntry;

const input = (
  entries: SheetEntry[],
  catalogEntries: CharacterSheetCatalogEntry[],
): CharacterSheetInput => ({ characterKind: 'pc', entries, catalogEntries });

/** The state resolved in each of its stored orders. */
const inEveryOrder = (
  state: CharacterSheetInput,
  options: { permanentOnly?: boolean } = {},
) => storedOrders(state).map((ordered) => resolve(ordered, options));

/** A row of a result: its definition, whether it counts, and its reason. */
const rowOf = (result: ReturnType<typeof resolve>, id: string) => {
  const row = result.allEntries.find(({ entry }) => entry._id === id);
  return row
    ? {
        catalogEntryId:
          'catalogEntryId' in row.entry ? row.entry.catalogEntryId : null,
        counting: row.counting,
        dormant: row.dormant,
        reason: row.reason ?? null,
      }
    : null;
};

/** The ids of a result's counting rows, sorted. */
const countingOf = (result: ReturnType<typeof resolve>) =>
  result.countingEntries.map(({ _id }) => _id).sort();

/** Each order's value of `read`, which every order must share. */
function readInEveryOrder<Value>(
  state: CharacterSheetInput,
  read: (result: ReturnType<typeof resolve>) => Value,
  options: { permanentOnly?: boolean } = {},
) {
  const values = inEveryOrder(state, options).map(read);
  for (const value of values) expect(value).toEqual(values[0]);
  return values[0];
}

// The chain of NEW-1 and ruling 3, A: class C gives P; P's row gives A, A's
// gives B, and B's names P-copy, of P's rule identity: an ancestor's.
const aKey = { source: grantKeyId(pKey), classLevel: 1, entry: 'identity/a' };
const bKey = { source: grantKeyId(aKey), classLevel: 1, entry: 'identity/b' };
const leafCopy = grantKeyId({
  source: grantKeyId(bKey),
  classLevel: 1,
  entry: 'identity/p',
});

const seededChain = (bRow: SheetEntry[]) =>
  input(
    [levelOfC, ...bRow],
    [
      ...classC(),
      domains({ grants: [{ catalogEntryId: 'a' }] }),
      feature('a', { grants: [{ catalogEntryId: 'b' }] }),
      feature('b', { grants: [{ catalogEntryId: 'p-copy' }] }),
      feature('p-copy', { ruleIdentity: 'identity/p' }),
    ],
  );

test.each([
  { edit: 'nothing stored', rows: [] },
  {
    edit: 'a Note',
    rows: [storedGrant(bKey, ['stored-b', 'b'], { notes: 'Noted' })],
  },
  {
    edit: 'Keep',
    rows: [storedGrant(bKey, ['stored-b', 'b'], { kept: true })],
  },
])(
  'Ruling 3, A: below a root a class seeds, B gives no copy of its ancestor P, with $edit on B, in every stored order',
  ({ rows }) => {
    // Asserts: the leaf copy of the ancestor P below B is suppressed, so
    // the sheet has no row for it; P, A and B count, whatever is stored on
    // B (editing a Grant only records state on it).
    const state = seededChain(rows);
    expect(readInEveryOrder(state, (result) => rowOf(result, leafCopy))).toBe(
      null,
    );
    expect(readInEveryOrder(state, countingOf)).toEqual([
      grantKeyId(aKey),
      grantKeyId(bKey),
      grantKeyId(pKey),
      'level-1',
    ]);
  },
);

// W1: G is stored below a source nothing gives, so nothing decides it before
// the walk (S3); G's row names X′, of X's rule identity. X is stored under X
// below G, and X gives the old leaf, X′ the new one.
const gKey = { source: 'gone', entry: 'identity/g' };
const xKey = { source: grantKeyId(gKey), entry: 'identity/x' };
const undecidedGiverState = () =>
  input(
    [
      storedGrant(xKey, ['stored-x', 'x'], { notes: 'Noted' }),
      storedGrant(gKey, ['stored-g', 'g'], { notes: 'Noted' }),
    ],
    [
      feature('g', { grants: [{ catalogEntryId: 'x-copy' }] }),
      feature('x', { grants: [{ catalogEntryId: 'old-leaf' }] }),
      feature('x-copy', {
        ruleIdentity: 'identity/x',
        grants: [{ catalogEntryId: 'new-leaf' }],
      }),
      feature('old-leaf'),
      feature('new-leaf'),
    ],
  );

test('W1: X is visited after G, its giver, re-points it, so X reads X′ and gives X′’s leaf only, in every stored order', () => {
  // Asserts: G links X and re-points it to X′ before X is visited, so X
  // gives the new leaf and never the old one, however the stored rows are
  // ordered.
  const x = grantKeyId(xKey);
  const leaf = (entry: string) =>
    grantKeyId({ source: x, entry: `identity/${entry}` });
  expect(
    readInEveryOrder(undecidedGiverState(), (result) => ({
      x: rowOf(result, x)?.catalogEntryId,
      leaves: ['old-leaf', 'new-leaf'].filter((entry) =>
        rowOf(result, leaf(entry)),
      ),
    })),
  ).toEqual({ x: 'x-copy', leaves: ['new-leaf'] });
});

// W2 and ruling 3, B: two entries supply one source. Race R and its
// Catalog Copy R′ (one rule identity, race/r) each seed T1, under T1 and
// T1′, whose rows give X and X′; X gives the old leaf, X′ the new one.
const race = (id: string, trait: string): CharacterSheetCatalogEntry => ({
  _id: id,
  ruleIdentity: 'race/r',
  name: 'Race R',
  modifiers: [],
  detail: { kind: 'race', racialTraits: [trait] },
});
const trait = (id: string, gives: string[]) =>
  feature(id, {
    ruleIdentity: 'identity/t1',
    name: 'T1',
    grants: gives.map((catalogEntryId) => ({ catalogEntryId })),
    detail: { kind: 'racialTrait', raceEntryIds: ['r'], replaces: [] },
  });
const t1 = grantKeyId({ source: 'race/r', entry: 'identity/t1' });
const t1X = grantKeyId({ source: t1, entry: 'identity/x' });
const leafOfX = (entry: string) =>
  grantKeyId({ source: t1X, entry: `identity/${entry}` });
const twoRaces = (
  rows: { id: string; race: string; active: boolean }[],
  stored: SheetEntry[] = [],
  t1Gives = ['x'],
) =>
  input(
    [
      ...rows.map(({ id, race, active }) =>
        selection([id, 'race', race], { active }),
      ),
      ...stored,
    ],
    [
      race('r', 't1'),
      race('r-copy', 't1-copy'),
      trait('t1', t1Gives),
      trait('t1-copy', ['x-copy']),
      feature('x', { grants: [{ catalogEntryId: 'old-leaf' }] }),
      feature('x-copy', {
        ruleIdentity: 'identity/x',
        grants: [{ catalogEntryId: 'new-leaf' }],
      }),
      feature('old-leaf'),
      feature('new-leaf'),
    ],
  );

/** T1's and X's definitions and the leaves the sheet has, in every order. */
const readSuppliedChain = (state: CharacterSheetInput) =>
  readInEveryOrder(state, (result) => ({
    t1: rowOf(result, t1)?.catalogEntryId,
    x: rowOf(result, t1X)?.catalogEntryId,
    leaves: ['old-leaf', 'new-leaf'].filter((leaf) =>
      rowOf(result, leafOfX(leaf)),
    ),
  }));

test.each([
  {
    name: 'nothing stored',
    stored: [],
  },
  {
    name: 'T1 stored with a Note',
    stored: [
      selection(['stored-t1', 'racialTrait', 't1-copy'], {
        grantKey: { source: 'race/r', entry: 'identity/t1' },
        notes: 'Noted',
      }),
    ],
  },
  {
    name: 'X stored under X′',
    stored: [
      storedGrant({ source: t1, entry: 'identity/x' }, ['stored-x', 'x-copy']),
    ],
  },
])(
  'Ruling 3, B: an inactive supplier counts as absent: under the active race and its inactive copy, with $name, the Grants read the active race’s definitions in every stored order',
  ({ stored }) => {
    // Asserts: T1 is read under the active race's T1, X under T1's X, and X
    // gives the old leaf only, whichever race row is stored first.
    const state = twoRaces(
      [
        { id: 'r-copy-row', race: 'r-copy', active: false },
        { id: 'r-row', race: 'r', active: true },
      ],
      stored,
    );
    expect(readSuppliedChain(state)).toEqual({
      t1: 't1',
      x: 'x',
      leaves: ['old-leaf'],
    });
  },
);

test('Ruling 3, B: two active suppliers of one rule identity tie, broken by definition id, never by stored order', () => {
  // Asserts: R and R′ both active: R's definition id ("r") comes before
  // R′'s ("r-copy"), so T1 is read under T1 and X under X; the copy's
  // definitions win only once the original is gone.
  const both = twoRaces([
    { id: 'z-row', race: 'r', active: true },
    { id: 'a-row', race: 'r-copy', active: true },
  ]);
  expect(readSuppliedChain(both)).toEqual({
    t1: 't1',
    x: 'x',
    leaves: ['old-leaf'],
  });
  const copyOnly = twoRaces([{ id: 'a-row', race: 'r-copy', active: true }]);
  expect(readSuppliedChain(copyOnly)).toEqual({
    t1: 't1-copy',
    x: 'x-copy',
    leaves: ['new-leaf'],
  });
});

test('Ruling 3, B and W2: two active Archetype Selections of one rule identity add a Grant read under the first by definition id, in every stored order', () => {
  // Asserts: Archetype Z and its Catalog Copy Z′, both selected for class
  // C, add A at 1st level (A gives the old leaf, A′ the new one): A is read
  // under Z's A, Z's definition id coming first, whichever Selection is
  // stored first.
  const archetype = (id: string, adds: string) =>
    feature(id, {
      ruleIdentity: 'identity/z',
      detail: {
        kind: 'archetype',
        classEntryIds: ['c'],
        adds: [{ classLevel: 1, catalogEntryId: adds }],
        replaces: [],
      },
    });
  const state = input(
    [
      levelOfC,
      selection(['pick-z-copy', 'archetype', 'z-copy'], {
        state: { kind: 'archetype', classEntryId: 'c' },
      }),
      selection(['pick-z', 'archetype', 'z'], {
        state: { kind: 'archetype', classEntryId: 'c' },
      }),
    ],
    [
      ...classC(),
      domains(),
      archetype('z', 'a'),
      archetype('z-copy', 'a-copy'),
      feature('a', { grants: [{ catalogEntryId: 'old-leaf' }] }),
      feature('a-copy', {
        ruleIdentity: 'identity/a',
        grants: [{ catalogEntryId: 'new-leaf' }],
      }),
      feature('old-leaf'),
      feature('new-leaf'),
    ],
  );
  const added = grantKeyId({
    source: 'identity/z',
    classLevel: 1,
    entry: 'identity/a',
  });
  expect(
    readInEveryOrder(state, (result) => ({
      a: rowOf(result, added)?.catalogEntryId,
      leaves: ['old-leaf', 'new-leaf'].filter((leaf) =>
        rowOf(
          result,
          grantKeyId({
            source: added,
            classLevel: 1,
            entry: `identity/${leaf}`,
          }),
        ),
      ),
    })),
  ).toEqual({ a: 'a', leaves: ['old-leaf'] });
});

test('W2: a Grant two rows of one giver give is read under the first row’s definition (D1), recorded or not, in every stored order', () => {
  // Asserts: T1's rows give X, then X′ (one rule identity); under a source
  // two race rows supply (nothing there is decided before the walk), X is
  // read under X, the first row's, with nothing stored and with X stored
  // under X′.
  const rows = [
    { id: 'r-copy-row', race: 'r-copy', active: false },
    { id: 'r-row', race: 'r', active: true },
  ];
  for (const stored of [
    [],
    [storedGrant({ source: t1, entry: 'identity/x' }, ['stored-x', 'x-copy'])],
  ])
    expect(readSuppliedChain(twoRaces(rows, stored, ['x', 'x-copy']))).toEqual({
      t1: 't1',
      x: 'x',
      leaves: ['old-leaf'],
    });
});

// R and ruling 3, D: race R gives T1, kept; alternates of race E replace
// it, and a Grant counting as race E makes them eligible.
const alternatesState = (
  alternates: { id: string; trait: string }[],
): CharacterSheetInput => {
  const alternate = (id: string) =>
    feature(id, {
      detail: {
        kind: 'racialTrait',
        raceEntryIds: ['e-race'],
        replaces: ['t1'],
      },
    });
  return input(
    [
      selection(['race-row', 'race', 'r']),
      selection(['stored-t1', 'racialTrait', 't1'], {
        grantKey: { source: 'race/r', entry: 'identity/t1' },
        kept: true,
      }),
      ...alternates.map(({ id, trait }) =>
        selection([id, 'racialTrait', trait]),
      ),
      selection(['eligible', 'classFeature', 'e-member']),
    ],
    [
      {
        _id: 'r',
        ruleIdentity: 'race/r',
        name: 'Race R',
        modifiers: [],
        detail: { kind: 'race', racialTraits: ['t1'] },
      },
      feature('e-race', {
        ruleIdentity: 'race/e',
        detail: { kind: 'race', racialTraits: [] },
      }),
      feature('t1', {
        detail: { kind: 'racialTrait', raceEntryIds: ['r'], replaces: [] },
      }),
      alternate('t2'),
      alternate('t3'),
      feature('e-member', { countsAsRaces: ['race/e'] }),
    ],
  );
};

test.each([
  {
    name: 'by rule identity, not by row id',
    alternates: [
      { id: 'alternate-a', trait: 't3' },
      { id: 'alternate-b', trait: 't2' },
    ],
    replacers: ['alternate-b', 'alternate-a'],
    message: 'T1: kept, although T2 and T3 replace it.',
  },
  {
    name: 'then by row id',
    alternates: [
      { id: 'alternate-b', trait: 't2' },
      { id: 'alternate-a', trait: 't2' },
    ],
    replacers: ['alternate-a', 'alternate-b'],
    message: 'T1: kept, although T2 and T2 replace it.',
  },
])(
  'Ruling 3, D and R: a replaced row lists its replacers $name, in every stored order',
  ({ alternates, replacers, message }) => {
    // Asserts: kept T1's reason names its replacers by their definitions'
    // rule identity, then by row id, and its kept warning names them in
    // that order, whichever is stored first.
    expect(
      readInEveryOrder(alternatesState(alternates), (result) => ({
        reason: rowOf(result, t1)?.reason,
        message: result.warnings.find(({ subject }) => subject === t1)?.message,
      })),
    ).toEqual({ reason: { kind: 'replaced', byEntryIds: replacers }, message });
  },
);

// E and ruling 3, C: race R's T1 gives B, B gives X, and X counts as race E;
// T2, an alternate of race E, replaces T1. B is stored, kept.
const t1B = grantKeyId({ source: t1, entry: 'identity/b' });
const t1BX = grantKeyId({ source: t1B, entry: 'identity/x' });
const replacementCycleState = (kept: boolean) =>
  input(
    [
      selection(['alternate-row', 'racialTrait', 't2']),
      storedGrant({ source: t1, entry: 'identity/b' }, ['stored-b', 'b'], {
        ...(kept ? { kept: true } : {}),
      }),
      selection(['race-row', 'race', 'r']),
    ],
    [
      {
        _id: 'r',
        ruleIdentity: 'race/r',
        name: 'Race R',
        modifiers: [],
        detail: { kind: 'race', racialTraits: ['t1'] },
      },
      feature('e-race', {
        ruleIdentity: 'race/e',
        detail: { kind: 'race', racialTraits: [] },
      }),
      feature('t1', {
        grants: [{ catalogEntryId: 'b' }],
        detail: { kind: 'racialTrait', raceEntryIds: ['r'], replaces: [] },
      }),
      feature('t2', {
        detail: {
          kind: 'racialTrait',
          raceEntryIds: ['e-race'],
          replaces: ['t1'],
        },
      }),
      feature('b', { grants: [{ catalogEntryId: 'x' }] }),
      feature('x', { countsAsRaces: ['race/e'] }),
    ],
  );

test('Ruling 3, C: in the replacement cycle with B kept, T2 and X count and T1 is replaced, with the kept warning, in every stored order', () => {
  // Asserts: Keep makes B count whatever T1 does, so X counts as race E, T2
  // is eligible and replaces T1; B is dormant (its source does not count)
  // and raises the kept warning.
  expect(
    readInEveryOrder(replacementCycleState(true), (result) => ({
      t1: rowOf(result, t1),
      b: rowOf(result, t1B),
      counting: countingOf(result),
      warnings: result.warnings.map(({ message }) => message),
    })),
  ).toEqual({
    t1: {
      catalogEntryId: 't1',
      counting: false,
      dormant: true,
      reason: { kind: 'replaced', byEntryIds: ['alternate-row'] },
    },
    b: {
      catalogEntryId: 'b',
      counting: true,
      dormant: true,
      reason: { kind: 'sourceMissing' },
    },
    counting: ['alternate-row', t1B, t1BX, 'race-row'],
    warnings: ['B: kept, although its source is unavailable.'],
  });
});

test('E: without Keep the same cycle is broken by the alternate rule as before: T1 and B count and T2 does not, in every stored order', () => {
  // Asserts: B not kept depends on T1, so the alternate cannot use X (the
  // rule that keeps evaluation acyclic): T2 has no eligible race and T1,
  // B and X count.
  expect(readInEveryOrder(replacementCycleState(false), countingOf)).toEqual([
    t1B,
    t1BX,
    t1,
    'race-row',
  ]);
});

// E: S fills a prompt of G, which S itself gives; G is stored with a Note.
const promptCircleState = ({
  kept,
  consumable,
}: {
  kept: boolean;
  consumable: boolean;
}) => {
  const gKey = { source: 'feat-s', entry: 'identity/g' };
  return {
    g: grantKeyId(gKey),
    state: input(
      [
        selection(['feat-s', consumable ? 'item' : 'classFeature', 's'], {
          ...(consumable
            ? { state: createCatalogSheetEntryState({ kind: 'item' }) }
            : {}),
          ...(kept ? { kept: true } : {}),
          selectionSource: {
            kind: 'prompt',
            source: { kind: 'grant', grantKey: gKey },
            list: 'L',
          },
        }),
        storedGrant(gKey, ['stored-g', 'g'], { notes: 'Noted' }),
      ],
      [
        feature('s', {
          grants: [{ catalogEntryId: 'g' }],
          ...(consumable
            ? { detail: { kind: 'item' as const, consumable: true } }
            : {}),
        }),
        feature('g', {
          detail: {
            kind: 'classFeature',
            picksByLevel: [{ classLevel: 1, list: 'L', count: 1 }],
          },
        }),
      ],
    ),
  };
};

test.each([
  { kept: true, counting: ['feat-s', 'grant:6:feat-s::10:identity/g'] },
  { kept: false, counting: [] },
])(
  'E: in a prompt circle, kept $kept: S counts without reading its prompt, and G with it, in every stored order',
  ({ kept, counting }) => {
    // Asserts: kept S counts whatever its prompt does, so G (which S gives)
    // counts and fills S's prompt: S is not dormant. Without Keep the
    // circle reads as not counting, from either row.
    const { state } = promptCircleState({ kept, consumable: false });
    expect(
      readInEveryOrder(state, (result) => ({
        counting: countingOf(result),
        sDormant: rowOf(result, 'feat-s')?.dormant,
      })),
    ).toEqual({ counting, sDormant: !kept });
  },
);

test('E: the permanent projection leaves out an item used up when used, and the Grant it gives inside a prompt circle, in every stored order', () => {
  // Asserts: S, an item used up when used, is left out of the permanent
  // projection by its kind, and G, whose only parent is S, with it, read
  // from either row of the circle, before any row's counting.
  const { state, g } = promptCircleState({ kept: true, consumable: true });
  const read = (result: ReturnType<typeof resolve>) => ({
    s: rowOf(result, 'feat-s')?.counting,
    g: rowOf(result, g)?.counting,
  });
  expect(readInEveryOrder(state, read, { permanentOnly: true })).toEqual({
    s: false,
    g: false,
  });
  expect(readInEveryOrder(state, read)).toEqual({ s: true, g: true });
});

// Ruling 3, F: Archetype Z, picked through the Domains prompt of P (class
// C's 1st-level feature), replaces P.
const archetypeThroughPrompt = (pStored: boolean) =>
  input(
    [
      levelOfC,
      ...(pStored
        ? [storedGrant(pKey, ['stored-p', 'p'], { notes: 'Noted' })]
        : []),
      selection(['pick-z', 'archetype', 'z'], {
        selectionSource: {
          kind: 'prompt',
          source: { kind: 'grant', grantKey: pKey },
          list: 'Domains',
          classLevel: 1,
        },
      }),
    ],
    [
      ...classC(),
      domains(),
      feature('z', {
        detail: {
          kind: 'archetype',
          classEntryIds: ['c'],
          replaces: [{ classLevel: 1, catalogEntryId: 'p' }],
          adds: [],
        },
      }),
    ],
  );

test.each([false, true])(
  'Ruling 3, F: an Archetype picked through a prompt of a feature does not replace that feature (P stored: %s), in every stored order',
  (pStored) => {
    // Asserts: Z needs P's prompt, so it does not replace P: P counts and is
    // not dormant, and Z counts.
    expect(
      readInEveryOrder(archetypeThroughPrompt(pStored), (result) => ({
        p: rowOf(result, grantKeyId(pKey)),
        z: rowOf(result, 'pick-z')?.counting,
      })),
    ).toEqual({
      p: { catalogEntryId: 'p', counting: true, dormant: false, reason: null },
      z: true,
    });
  },
);

test('Ruling 3, F: an Archetype picked another way still replaces the feature', () => {
  // Asserts: Z selected with no prompt replaces P as before.
  const state = archetypeThroughPrompt(true);
  const free = {
    ...state,
    entries: state.entries.map((entry) =>
      entry._id === 'pick-z' ? selection(['pick-z', 'archetype', 'z']) : entry,
    ),
  };
  expect(
    readInEveryOrder(free, (result) => rowOf(result, grantKeyId(pKey))),
  ).toEqual({
    catalogEntryId: 'p',
    counting: false,
    dormant: true,
    reason: { kind: 'replaced', byEntryIds: ['pick-z'] },
  });
});

// Fix round 1, Standards 1 (ruling 3, B across class groups): Archetype Z
// on class C and its Catalog Copy Z′ on class D add A at 1st level under
// one Grant Key (A gives the old leaf, A′ the new one).
const classD = (): CharacterSheetCatalogEntry => ({
  ...classC()[0]!,
  _id: 'd',
  ruleIdentity: 'class/d',
  name: 'Class D',
});
const levelOfD: SheetEntry = {
  _id: 'level-2',
  kind: 'classLevel',
  active: true,
  state: { kind: 'classLevel', classEntryId: 'd', position: 2, hpGained: 5 },
};
const crossClassState = (levels: SheetEntry[], copyActive: boolean) => {
  const archetype = (id: string, adds: string) =>
    feature(id, {
      ruleIdentity: 'identity/z',
      detail: {
        kind: 'archetype',
        classEntryIds: ['c', 'd'],
        adds: [{ classLevel: 1, catalogEntryId: adds }],
        replaces: [],
      },
    });
  return input(
    [
      ...levels,
      selection(['pick-z', 'archetype', 'z'], {
        state: { kind: 'archetype', classEntryId: 'c' },
      }),
      selection(['pick-z-copy', 'archetype', 'z-copy'], {
        state: { kind: 'archetype', classEntryId: 'd' },
        active: copyActive,
      }),
    ],
    [
      ...classC(),
      classD(),
      domains(),
      archetype('z', 'a'),
      archetype('z-copy', 'a-copy'),
      feature('a', { grants: [{ catalogEntryId: 'old-leaf' }] }),
      feature('a-copy', {
        ruleIdentity: 'identity/a',
        grants: [{ catalogEntryId: 'new-leaf' }],
      }),
      feature('old-leaf'),
      feature('new-leaf'),
    ],
  );
};

test.each([
  { levels: 'C, then D', copyActive: true },
  { levels: 'D, then C', copyActive: true },
  { levels: 'C, then D', copyActive: false },
  { levels: 'D, then C', copyActive: false },
])(
  'Ruling 3, B across class groups: Class Levels stored $levels, the copy active: $copyActive, the shared Grant is read under Z’s A, in every stored order',
  ({ levels, copyActive }) => {
    // Asserts: Z (definition id "z") comes before Z′ ("z-copy") whichever
    // class each is on and whichever Class Level is stored first; an
    // inactive Z′ comes after an active Z.
    const state = crossClassState(
      levels === 'C, then D' ? [levelOfC, levelOfD] : [levelOfD, levelOfC],
      copyActive,
    );
    const added = grantKeyId({
      source: 'identity/z',
      classLevel: 1,
      entry: 'identity/a',
    });
    expect(
      readInEveryOrder(state, (result) => ({
        a: rowOf(result, added)?.catalogEntryId,
        leaves: ['old-leaf', 'new-leaf'].filter((leaf) =>
          rowOf(
            result,
            grantKeyId({
              source: added,
              classLevel: 1,
              entry: `identity/${leaf}`,
            }),
          ),
        ),
      })),
    ).toEqual({ a: 'a', leaves: ['old-leaf'] });
  },
);

// Fix round 1, Spec 1 (ruling 3, F): race R gives T1, whose prompt L takes
// O; O also counts as race R. Alternate T2 of race R replaces T1.
const alternateQualifiedTwice = () => {
  const t1Key = { source: 'identity/race-r', entry: 'identity/t1' };
  return input(
    [
      selection(['race', 'race', 'race-r']),
      selection(['alt', 'racialTrait', 't2']),
      selection(['option', 'classFeature', 'equivalent'], {
        selectionSource: {
          kind: 'prompt',
          source: { kind: 'grant', grantKey: t1Key },
          list: 'L',
        },
      }),
    ],
    [
      feature('race-r', { detail: { kind: 'race', racialTraits: ['t1'] } }),
      feature('t1', {
        detail: {
          kind: 'classFeature',
          picksByLevel: [{ classLevel: 1, list: 'L', count: 1 }],
        },
      }),
      feature('equivalent', { countsAsRaces: ['identity/race-r'] }),
      feature('t2', {
        detail: {
          kind: 'racialTrait',
          raceEntryIds: ['race-r'],
          replaces: ['t1'],
        },
      }),
    ],
  );
};

test('Ruling 3, F: a replacer another supplier qualifies does not need the row it replaces: T2 replaces T1 and O is dormant, in every stored order', () => {
  // Asserts: R qualifies T2 by itself, so T2 does not need O, the pick on
  // T1's prompt: T2 replaces T1, and O, whose prompt is gone, is dormant.
  const t1Id = grantKeyId({ source: 'identity/race-r', entry: 'identity/t1' });
  expect(
    readInEveryOrder(alternateQualifiedTwice(), (result) => ({
      counting: countingOf(result),
      t1: rowOf(result, t1Id)?.reason,
      option: rowOf(result, 'option')?.reason,
    })),
  ).toEqual({
    counting: ['alt', 'race'],
    t1: { kind: 'replaced', byEntryIds: ['alt'] },
    option: { kind: 'sourceMissing' },
  });
});

// Fix round 2, point 5 (ruling 3, F): the companion of the case above. Race
// Q gives T1, whose prompt L takes O and O′; both count as race R, which no
// stored race is. Alternate T2 of race R replaces T1, so every parent that
// qualifies T2 reads T1.
const alternateQualifiedOnlyThroughT1 = () => {
  const t1Key = { source: 'identity/race-q', entry: 'identity/t1' };
  const onT1 = (id: string) =>
    selection([id, 'classFeature', 'equivalent'], {
      selectionSource: {
        kind: 'prompt',
        source: { kind: 'grant', grantKey: t1Key },
        list: 'L',
      },
    });
  return input(
    [
      selection(['race', 'race', 'race-q']),
      selection(['alt', 'racialTrait', 't2']),
      onT1('option'),
      onT1('option-2'),
    ],
    [
      feature('race-q', { detail: { kind: 'race', racialTraits: ['t1'] } }),
      feature('race-r', { detail: { kind: 'race', racialTraits: [] } }),
      feature('t1', {
        detail: {
          kind: 'classFeature',
          picksByLevel: [{ classLevel: 1, list: 'L', count: 2 }],
        },
      }),
      feature('equivalent', { countsAsRaces: ['identity/race-r'] }),
      feature('t2', {
        detail: {
          kind: 'racialTrait',
          raceEntryIds: ['race-r'],
          replaces: ['t1'],
        },
      }),
    ],
  );
};

test('Ruling 3, F: a replacer every parent of which reads the row it replaces needs it: T2 spares T1, and O and O′ count, in every stored order', () => {
  // Asserts: T2 has no source of its own and both its parents are picks on
  // T1's prompt, so T2 needs T1 through them and does not replace it.
  const t1Id = grantKeyId({ source: 'identity/race-q', entry: 'identity/t1' });
  expect(
    readInEveryOrder(alternateQualifiedOnlyThroughT1(), (result) => ({
      counting: countingOf(result),
      t1: rowOf(result, t1Id),
    })),
  ).toEqual({
    counting: ['alt', t1Id, 'option', 'option-2', 'race'],
    t1: { catalogEntryId: 't1', counting: true, dormant: false, reason: null },
  });
});

// Fix round 1, Standards 5 (ruling 3, F): Z, picked through P's prompt,
// replaces P and Q; Y is picked through Q's prompt.
const qKey = { source: 'class/c', classLevel: 1, entry: 'identity/q' };
const classCWithQ = (): CharacterSheetCatalogEntry => ({
  _id: 'c',
  ruleIdentity: 'class/c',
  name: 'Class C',
  modifiers: [],
  detail: {
    kind: 'class',
    classKind: 'base',
    hitDie: 8,
    bab: 'threeQuarters',
    saves: { fort: 'good', ref: 'poor', will: 'good' },
    skillRanksPerLevel: 2,
    featuresByLevel: [
      { classLevel: 1, catalogEntryId: 'p' },
      { classLevel: 1, catalogEntryId: 'q' },
    ],
  },
});
const combinedF = () =>
  input(
    [
      levelOfC,
      storedGrant(pKey, ['stored-p', 'p']),
      storedGrant(qKey, ['stored-q', 'q']),
      selection(['pick-z', 'archetype', 'z'], {
        selectionSource: {
          kind: 'prompt',
          source: { kind: 'grant', grantKey: pKey },
          list: 'Domains',
          classLevel: 1,
        },
      }),
      selection(['pick-y', 'archetype', 'y'], {
        selectionSource: {
          kind: 'prompt',
          source: { kind: 'grant', grantKey: qKey },
          list: 'Q',
          classLevel: 1,
        },
      }),
    ],
    [
      classCWithQ(),
      domains(),
      feature('q', {
        detail: {
          kind: 'classFeature',
          picksByLevel: [{ classLevel: 1, list: 'Q', count: 1 }],
        },
      }),
      feature('z', {
        detail: {
          kind: 'archetype',
          classEntryIds: ['c'],
          replaces: [
            { classLevel: 1, catalogEntryId: 'p' },
            { classLevel: 1, catalogEntryId: 'q' },
          ],
          adds: [],
        },
      }),
      feature('y', {
        detail: {
          kind: 'archetype',
          classEntryIds: ['c'],
          replaces: [],
          adds: [],
        },
      }),
    ],
  );

test('Ruling 3, F combined: Z spares P, whose prompt it needs, replaces Q, and Y, picked on Q’s prompt, is dormant, in every stored order', () => {
  // Asserts: F removes only the replacement Z needs (P's); Q is replaced
  // by Z as before, so Y's prompt is gone.
  expect(
    readInEveryOrder(combinedF(), (result) => ({
      p: rowOf(result, grantKeyId(pKey)),
      q: rowOf(result, grantKeyId(qKey)),
      z: rowOf(result, 'pick-z')?.counting,
      y: rowOf(result, 'pick-y'),
    })),
  ).toEqual({
    p: { catalogEntryId: 'p', counting: true, dormant: false, reason: null },
    q: {
      catalogEntryId: 'q',
      counting: false,
      dormant: true,
      reason: { kind: 'replaced', byEntryIds: ['pick-z'] },
    },
    z: true,
    y: {
      catalogEntryId: 'y',
      counting: false,
      dormant: true,
      reason: { kind: 'sourceMissing' },
    },
  });
});

// Fix round 1, Spec 3 (ruling A; root's S3 ruling): S gives A, A gives B,
// B gives Y; T gives D. Y (+2 enhancement) and D (+2 morale) share one
// Source; an independent Entry gives +2 enhancement. The stacking keeps
// the first of two equally strong entries of one Source, so the number
// follows where the walk emits Y and D.
const sameSourceTie = ({
  noteB,
  noteY,
}: {
  noteB: boolean;
  noteY: boolean;
}) => {
  const aOfS = { source: 's-row', entry: 'identity/a' };
  const bOfS = { source: grantKeyId(aOfS), entry: 'identity/b' };
  const yOfS = { source: grantKeyId(bOfS), entry: 'identity/y' };
  const enhancement = {
    target: 'ability.str' as const,
    bonusType: 'enhancement' as const,
    value: 2,
  };
  return input(
    [
      selection(['base-row', 'base', 'base']),
      selection(['external-row', 'classFeature', 'external']),
      selection(['s-row', 'classFeature', 's']),
      ...(noteB ? [storedGrant(bOfS, ['note-b', 'b'], { notes: 'Note' })] : []),
      selection(['t-row', 'classFeature', 't']),
      ...(noteY ? [storedGrant(yOfS, ['note-y', 'y'], { notes: 'Note' })] : []),
    ],
    [
      feature('s', { grants: [{ catalogEntryId: 'a' }] }),
      feature('a', { grants: [{ catalogEntryId: 'b' }] }),
      feature('b', { grants: [{ catalogEntryId: 'y' }] }),
      feature('t', { grants: [{ catalogEntryId: 'd' }] }),
      feature('base', {
        detail: { kind: 'base' },
        modifiers: (['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).map(
          (ability) => ({
            target: `ability.${ability}` as const,
            bonusType: 'base' as const,
            value: 10,
          }),
        ),
      }),
      feature('external', { modifiers: [enhancement] }),
      feature('y', { sourceKey: 'same-source', modifiers: [enhancement] }),
      feature('d', {
        sourceKey: 'same-source',
        modifiers: [{ ...enhancement, bonusType: 'morale' }],
      }),
    ],
  );
};

test('The same-Source tie: Strength reads one number in every stored order, for each Note on B and Y (the order half; a Note can decide the tie, a documented limit)', () => {
  // Asserts: each Note variant reads one Strength in every stored order:
  // 14 with Y not stored (D, at depth 1, is emitted before Y, at depth 3,
  // so D's +2 morale is the Source's entry and stacks), 12 with Y stored
  // (a stored row is emitted before the walk's): root's S3 ruling, point 3.
  const strength = (state: CharacterSheetInput) =>
    storedOrders(state).map(
      (ordered) =>
        calculateCharacterSheet(ordered).breakdowns['ability.str'].total,
    );
  for (const noteB of [false, true])
    for (const noteY of [false, true])
      expect({
        noteB,
        noteY,
        totals: strength(sameSourceTie({ noteB, noteY })),
      }).toEqual({
        noteB,
        noteY,
        totals: Array.from({ length: 8 }, () => (noteY ? 12 : 14)),
      });
});
