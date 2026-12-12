/**
 * Test support for option-power-grants (amendments 5 and 6): the reference
 * a sheet state is compared with, the one comparison both comparison tests
 * call, and a small seeded generator of sheet states. Tests import it;
 * nothing in the product does.
 */
import { isDeepStrictEqual } from 'node:util';
import { expect } from 'vitest';
import type {
  CharacterSheetCatalogEntry,
  CharacterSheetInput,
  SheetEntry,
} from './character-sheet';
import { normalizeCharacterSheetChoiceName } from './character-sheet-archetype-helpers';
import {
  parseGrantKeyId,
  type resolveCharacterSheetGrants,
} from './character-sheet-grants';

type Resolve = typeof resolveCharacterSheetGrants;
type GrantsResult = ReturnType<Resolve>;
type GrantKey = { source: string; classLevel?: number; entry: string };
type Reference =
  | { kind: 'grant'; grantKey: GrantKey }
  | { kind: 'entry'; entryId: string };
type GrantsRow = { catalogEntryId: string; classLevel?: number };
type Definitions = ReadonlyMap<string, CharacterSheetCatalogEntry>;

/** A Grant Key's row id, written out. */
export const grantKeyId = ({ source, classLevel, entry }: GrantKey) =>
  `grant:${source.length}:${source}:${classLevel ?? ''}:${entry.length}:${entry}`;

/** A stored row's id on the sheet: its Grant Key's, else its own. */
const sheetRowId = (entry: SheetEntry) =>
  'grantKey' in entry && entry.grantKey
    ? grantKeyId(entry.grantKey)
    : entry._id;

/** A row's Grant Key, if it has one. */
const grantKeyOf = (entry: SheetEntry | undefined) =>
  entry && 'grantKey' in entry ? entry.grantKey : undefined;

/** A row's definition id, if it has one. */
const definitionIdOf = (entry: SheetEntry | undefined) =>
  entry && 'catalogEntryId' in entry ? entry.catalogEntryId : undefined;

const definitionsOf = (state: CharacterSheetInput): Definitions =>
  new Map(
    state.catalogEntries.map((definition) => [definition._id, definition]),
  );

/** A definition with every levelled `grants` row at level 21. */
function withLevelsAt21(definition: CharacterSheetCatalogEntry) {
  if (!definition.grants) return definition;
  return {
    ...definition,
    grants: definition.grants.map((row) =>
      row.classLevel === undefined ? row : { ...row, classLevel: 21 },
    ),
  };
}

/** The state with L's stored rows removed and every levelled level 21. */
export function referenceInput(
  state: CharacterSheetInput,
  below: ReadonlySet<string>,
): CharacterSheetInput {
  return {
    ...state,
    entries: state.entries.filter((entry) => !below.has(sheetRowId(entry))),
    catalogEntries: state.catalogEntries.map(withLevelsAt21),
  };
}

/** A result's rows, listing, classes and L, independent of row order. */
const summary = (result: GrantsResult) => ({
  rows: Object.fromEntries(
    result.allEntries.map((row) => [row.entry._id, row]),
  ),
  listed: result.entries.map(({ entry }) => entry._id).sort(),
  classes: result.optionClasses,
  below: result.belowLevelledRows,
});
type Summary = ReturnType<typeof summary>;

/** The reference a Selection, or a feat's slot, names. */
function dependencyOf(entry: SheetEntry) {
  const source = 'selectionSource' in entry ? entry.selectionSource : undefined;
  if (source?.kind === 'prompt') return source.source;
  if (source?.kind === 'slot') return source.grantedBy;
  if (source || entry.kind !== 'feat') return undefined;
  const slot = entry.state.slot;
  return slot && slot !== 'general' ? slot.grantedBy : undefined;
}

/** The row a row's Selection, or a feat's slot, names, written out. */
function ownerOf(entry: SheetEntry): string | undefined {
  const reference = dependencyOf(entry);
  if (!reference) return undefined;
  return reference.kind === 'entry'
    ? reference.entryId
    : grantKeyId(reference.grantKey);
}

/** Whether `rows` name a definition of `identity` at `level`. */
const namesAt = (
  definitions: Definitions,
  rows: readonly GrantsRow[],
  { level, identity }: { level: number | undefined; identity: string },
) =>
  rows.some(
    (row) =>
      row.classLevel === level &&
      definitions.get(row.catalogEntryId)?.ruleIdentity === identity,
  );

/** A level a `grants` row can be given at: a whole number from 1 to 20. */
const isGrantLevel = (level: number) =>
  Number.isInteger(level) && level >= 1 && level <= 20;

/** How a row is read: by its id on the sheet. */
type RowAt = (id: string) => SheetEntry | undefined;
type Giving = { row: GrantsRow; levelled: boolean };

/**
 * Amendments 7 to 9, C5: the test's own reading of which `grants` row
 * gives a Grant. A row `rowAt` has is read from its entry (its definition,
 * its key's level), a Grant without `catalogOverride` that a row gives
 * under that row's definition (stale-grant-definition-order, S1); any
 * other row from its own key, its definition the one the row that gives it
 * names. A giving row names the Grant's rule identity
 * for its class level: a row without a level where the key takes the
 * giver's level (R1 lets it win), else a row with that level. A Grant whose
 * giver is no row goes to `givenFrom` (a class, a race or an Archetype).
 */
function readGivingRows(
  definitions: Definitions,
  rowAt: RowAt,
  givenFrom?: (key: GrantKey) => Giving | undefined,
) {
  type Row = { definition?: CharacterSheetCatalogEntry; level?: number };
  // stale-grant-definition-order, S1: a stored Grant without
  // `catalogOverride` that a row gives is read under that row's definition;
  // any other stored row under its own.
  const storedRowOf = (entry: SheetEntry): Row => {
    const key = grantKeyOf(entry);
    const override = 'catalogOverride' in entry && entry.catalogOverride;
    const giving = key && !override ? givingRow(key) : undefined;
    return {
      definition: definitions.get(
        giving?.row.catalogEntryId ?? definitionIdOf(entry) ?? '',
      ),
      level: key?.classLevel,
    };
  };
  const rowOf = (id: string): Row | undefined => {
    const entry = rowAt(id);
    if (entry) return storedRowOf(entry);
    const key = parseGrantKeyId(id, { requireComplete: true });
    const giving = key ? givingRow(key) : undefined;
    if (!key || !giving) return undefined;
    const definition = definitions.get(giving.row.catalogEntryId);
    return { definition, level: key.classLevel };
  };
  function givingRow(key: GrantKey): Giving | undefined {
    const giver = rowOf(key.source);
    if (!giver) return givenFrom?.(key);
    return findGivingRow(definitions, giver, key);
  }
  return { rowOf, givingRow };
}

/**
 * The `grants` row of a giver (its definition, its key's level) that gives
 * a Grant Key: a row without a level naming the Key's rule identity where
 * the Key takes the giver's level (R1 lets it win), else a row with the
 * Key's level, from 1 to 20, naming it; the first such row (D1).
 */
function findGivingRow(
  definitions: Definitions,
  giver: { definition?: CharacterSheetCatalogEntry; level?: number },
  key: GrantKey,
): Giving | undefined {
  const grantsRows = giver.definition?.grants ?? [];
  const names = (row: GrantsRow) =>
    definitions.get(row.catalogEntryId)?.ruleIdentity === key.entry;
  const unlevelled = grantsRows.find(
    (row) =>
      row.classLevel === undefined &&
      key.classLevel === giver.level &&
      names(row),
  );
  if (unlevelled) return { row: unlevelled, levelled: false };
  const levelled = grantsRows.find(
    (row) =>
      row.classLevel !== undefined &&
      row.classLevel === key.classLevel &&
      isGrantLevel(row.classLevel) &&
      names(row),
  );
  return levelled && { row: levelled, levelled: true };
}

/**
 * Amendment 10, A2: the giving of a Grant whose source is neither a stored
 * row nor a Grant Key, so a class, a race or an Archetype. Which definition
 * it gives is the base resolver's work: the one on the result's row with
 * the Grant's id (`definitionOn`). Never a levelled row; no such row, and
 * nothing gives it. A source that is a Grant Key whose chain breaks gives
 * nothing: it does not fall to the result.
 */
const givenByResult =
  (definitionOn: (id: string) => string | undefined) =>
  (key: GrantKey): Giving | undefined => {
    if (parseGrantKeyId(key.source, { requireComplete: true }))
      return undefined;
    const catalogEntryId = definitionOn(grantKeyId(key));
    return catalogEntryId === undefined
      ? undefined
      : { row: { catalogEntryId }, levelled: false };
  };

/** (i): each option's class against the reference's. */
function expectOptionClasses(
  state: CharacterSheetInput,
  sheet: GrantsResult,
  reference: GrantsResult,
) {
  const definitions = definitionsOf(state);
  const below = new Set(sheet.belowLevelledRows);
  const hasLevelledRow = (entry: SheetEntry) =>
    (definitions.get(definitionIdOf(entry) ?? '')?.grants ?? []).some(
      ({ classLevel }) => classLevel !== undefined,
    );
  const options = new Set([
    ...Object.keys(sheet.optionClasses),
    ...Object.keys(reference.optionClasses),
    ...sheet.allEntries.flatMap(({ entry }) =>
      hasLevelledRow(entry) ? [entry._id] : [],
    ),
  ]);
  for (const id of options)
    expect({ id, class: sheet.optionClasses[id] }).toEqual({
      id,
      class: below.has(id)
        ? { kind: 'belowLevelledRow' }
        : (reference.optionClasses[id] ?? 'missing'),
    });
}

/** (ii) and (iii): the reference's rows on the sheet; the rest in L. */
function expectReferenceRows(
  rows: Summary,
  referenceRows: Summary,
  below: ReadonlySet<string>,
) {
  for (const [id, row] of Object.entries(referenceRows.rows))
    expect({
      id,
      row: rows.rows[id],
      listed: rows.listed.includes(id),
    }).toEqual({ id, row, listed: referenceRows.listed.includes(id) });
  for (const id of Object.keys(rows.rows))
    if (!(id in referenceRows.rows))
      expect({ id, below: below.has(id) }).toEqual({ id, below: true });
  for (const id of below)
    expect({ id, inReference: id in referenceRows.rows }).toEqual({
      id,
      inReference: false,
    });
}

/** A race, a racial trait or an Archetype: never in B by rule 3. */
const isHeldKind = (entry: SheetEntry) =>
  entry.kind === 'race' ||
  entry.kind === 'racialTrait' ||
  entry.kind === 'archetype';

/** The state's stored rows by their id on the sheet (amendment 9). */
function storedRows(state: CharacterSheetInput): RowAt {
  const rows = new Map<string, SheetEntry>();
  for (const entry of state.entries)
    if (!rows.has(sheetRowId(entry))) rows.set(sheetRowId(entry), entry);
  return (id) => rows.get(id);
}

/** A row the state does not store, then its givers it does not store. */
function absentRows(id: string, rowAt: RowAt) {
  const ids: string[] = [];
  for (
    let next: string | undefined = id;
    next !== undefined && !rowAt(next);
    next = parseGrantKeyId(next, { requireComplete: true })?.source
  )
    ids.push(next);
  return ids;
}

/**
 * The rows B is built from (amendment 9): the stored rows, the rows their
 * Selections, slots and Grant Keys name, and `more`, each with its givers
 * as far as the keys lead. A candidate joins B only by the rules, so
 * adding one never adds another row to B.
 */
function candidatesOfB(
  state: CharacterSheetInput,
  rowAt: RowAt,
  more: Iterable<string>,
) {
  const ids = new Set(state.entries.map(sheetRowId));
  const named = state.entries.flatMap((entry) => [
    grantKeyOf(entry)?.source,
    ownerOf(entry),
  ]);
  for (const id of [...named, ...more])
    for (const absent of id ? absentRows(id, rowAt) : []) ids.add(absent);
  return ids;
}

/**
 * Amendments 8 and 9, C5: B, the rows below a levelled row by the input,
 * as the least set where (1) a Grant whose giving row has a level is in B,
 * (2) a Grant whose giving row has none is in B when its giver is, and (3)
 * a row that is not a Grant, a race, a racial trait or an Archetype is in B
 * when the owner its Selection names is. Built from nothing: it starts with
 * the Grants of rule 1, adds by rules 2 and 3 while anything is added. It
 * reads the state: a stored row from its entry, as stored (Selection or
 * feat slot, Grant Key, definition id), any other row from its key, and
 * the definitions; and, for a Grant a class, a race or an Archetype gives,
 * the definition on its row in the result (`definitionOn`; amendment 10).
 * `ids` (the reported L) are only more candidates.
 */
function buildRowsBelowLevelledRows(
  state: CharacterSheetInput,
  ids: Iterable<string>,
  definitionOn: (id: string) => string | undefined,
) {
  const rowAt = storedRows(state);
  const definitions = definitionsOf(state);
  const { givingRow } = readGivingRows(
    definitions,
    rowAt,
    givenByResult(definitionOn),
  );
  const inB = new Set<string>();
  const joins = (id: string) => {
    const entry = rowAt(id);
    const key = entry
      ? grantKeyOf(entry)
      : parseGrantKeyId(id, { requireComplete: true });
    if (key) {
      const giving = givingRow(key);
      return giving !== undefined && (giving.levelled || inB.has(key.source));
    }
    const owner = entry && !isHeldKind(entry) ? ownerOf(entry) : undefined;
    return owner !== undefined && inB.has(owner);
  };
  const candidates = candidatesOfB(state, rowAt, ids);
  for (let size = -1; size !== inB.size; ) {
    size = inB.size;
    for (const id of candidates) if (joins(id)) inB.add(id);
  }
  return inB;
}

/**
 * (v), as amendments 8 to 10 state it: every row of L is on the sheet and
 * in B (`buildRowsBelowLevelledRows`). Of the result it reads three things:
 * the ids reported in L, whether each is a row of it, and the definition on
 * the row of a Grant a class, a race or an Archetype gives. B is not
 * compared with L for equality: a held row of B is outside L.
 */
function expectRowsOfL(
  state: CharacterSheetInput,
  rows: Summary['rows'],
  below: ReadonlySet<string>,
) {
  const inB = buildRowsBelowLevelledRows(state, below, (id) =>
    definitionIdOf(rows[id]?.entry),
  );
  for (const id of below)
    expect({
      id,
      reached: id in rows ? inB.has(id) : 'not on the sheet',
    }).toEqual({
      id,
      reached: true,
    });
}

/** Whether a definition has a prompt of `list` at `level` (any, if none). */
function definesPrompt(
  definition: CharacterSheetCatalogEntry | undefined,
  { list, level }: { list: string; level: number | undefined },
) {
  const detail = definition?.detail;
  const prompts = detail && 'picksByLevel' in detail ? detail.picksByLevel : [];
  return (prompts ?? []).some(
    (prompt) =>
      normalizeCharacterSheetChoiceName(prompt.list) ===
        normalizeCharacterSheetChoiceName(list) &&
      (level === undefined || prompt.classLevel === level),
  );
}

/** Whether a definition has a feat slot at `index`. */
const definesFeatSlot = (
  definition: CharacterSheetCatalogEntry | undefined,
  index: number,
) => definition?.grantsSlots?.[index]?.kind === 'feat';

/** Whether a stored Selection's prompt or slot link names what its source defines. */
function linkIsDefined(
  entry: SheetEntry,
  sourceOf: (id: string) => CharacterSheetCatalogEntry | undefined,
) {
  const source = 'selectionSource' in entry ? entry.selectionSource : undefined;
  if (source?.kind === 'prompt')
    return definesPrompt(sourceOf(referenceId(source.source)), {
      list: source.list,
      level: source.classLevel,
    });
  const slot = entry.kind === 'feat' ? entry.state.slot : undefined;
  if (!slot || slot === 'general') return true;
  return definesFeatSlot(
    sourceOf(referenceId(slot.grantedBy)),
    slot.slotIndex ?? 0,
  );
}

/**
 * The twin N(S) of a state S, by the test's own reading of the stored rows
 * and the definitions: the same rows with each decided stored Grant without
 * `catalogOverride` that a `grants` row gives stored under the definition
 * decided for it (`readTwinDecisions`, amendments 3 and 4). A Grant a
 * class, a race or an Archetype seeds stays as stored, as the resolver's
 * decision leaves it to the seeding; every other row as stored.
 */
export function twinOf(
  state: CharacterSheetInput,
  resolve: Resolve,
): CharacterSheetInput {
  const decisionOf = readTwinDecisions(state, resolve);
  const storedIds = new Set(state.entries.map(sheetRowId));
  const isGivenByRow = (key: GrantKey) =>
    storedIds.has(key.source) ||
    parseGrantKeyId(key.source, { requireComplete: true }) !== null;
  return {
    ...state,
    entries: state.entries.map((entry) => {
      const key = grantKeyOf(entry);
      const override = 'catalogOverride' in entry && entry.catalogOverride;
      const decided =
        key && isGivenByRow(key) && !override && 'catalogEntryId' in entry
          ? decisionOf(sheetRowId(entry))
          : undefined;
      return decided
        ? ({ ...entry, catalogEntryId: decided.definitionId } as SheetEntry)
        : entry;
    }),
  };
}

/**
 * A decided giver, by the test's reading: the definition its rows are read
 * under, and its ancestry as the walk forms it, each definition's rule
 * identity (never a Grant Key's `entry`).
 */
type TwinDecision = { definitionId: string; ancestry: readonly string[] };

/**
 * Amendment 4, by the test's own reading: how each row or Grant Key id is
 * decided, if it is. A stored Selection under its definition. A Grant whose
 * source is a class, a race or an Archetype as one supplying entry seeds it
 * (`readSeededGrants`). A Grant whose giver is decided, as the giver's first
 * `grants` row giving its Key names it (D1, `findGivingRow`), unless that
 * row's rule identity is in the giver's ancestry; a stored one with
 * `catalogOverride` under its own (S2). Anything else, and anything below
 * it, undecided.
 */
function readTwinDecisions(state: CharacterSheetInput, resolve: Resolve) {
  const definitions = definitionsOf(state);
  const stored = new Map(
    state.entries.map((entry) => [sheetRowId(entry), entry]),
  );
  const seeded = readSeededGrants(state, resolve);
  const decide = (id: string): TwinDecision | undefined => {
    const key = parseGrantKeyId(id, { requireComplete: true });
    if (!key) return readTwinSelection(definitions, stored.get(id));
    const isRoot =
      !stored.has(key.source) &&
      !parseGrantKeyId(key.source, { requireComplete: true });
    if (isRoot) return seeded.get(id);
    const giver = decide(key.source);
    return (
      giver && readTwinGiven(definitions, { giver, key, entry: stored.get(id) })
    );
  };
  return decide;
}

/** A stored Selection is decided, under its own definition. */
function readTwinSelection(
  definitions: Definitions,
  entry: SheetEntry | undefined,
): TwinDecision | undefined {
  const definitionId = definitionIdOf(entry);
  if (!entry || grantKeyOf(entry) || definitionId === undefined)
    return undefined;
  const identity = definitions.get(definitionId)?.ruleIdentity ?? definitionId;
  return { definitionId, ancestry: [identity] };
}

/** A Grant its decided giver's first giving row gives, outside its ancestry. */
function readTwinGiven(
  definitions: Definitions,
  {
    giver,
    key,
    entry,
  }: { giver: TwinDecision; key: GrantKey; entry: SheetEntry | undefined },
): TwinDecision | undefined {
  const level = parseGrantKeyId(key.source, { requireComplete: true });
  const giving = findGivingRow(
    definitions,
    {
      definition: definitions.get(giver.definitionId),
      level: level?.classLevel,
    },
    key,
  );
  const definition = giving && definitions.get(giving.row.catalogEntryId);
  if (!definition || giver.ancestry.includes(definition.ruleIdentity))
    return undefined;
  return {
    definitionId: overrideOf(entry) ?? definition._id,
    ancestry: [...giver.ancestry, definition.ruleIdentity],
  };
}

/**
 * The Grants a class, a race or an Archetype seeds, decided where one entry
 * supplies their source, as the seeding builds them: read from the sheet
 * `resolve` makes of the state's Selections alone, by the Grant's own id
 * and only from a row it does not record (never a stored Grant's row). Where
 * two race or Archetype Selections share a rule identity, each is read with
 * the others left out; if two or more of them seed anything there, the
 * source is shared and no Grant of it is decided (amendment 3 decision 2,
 * counted per source). A seeded Grant stored with `catalogOverride` is
 * decided under its own definition (S2), as the resolver reads it.
 */
function readSeededGrants(
  state: CharacterSheetInput,
  resolve: Resolve,
): ReadonlyMap<string, TwinDecision> {
  const definitions = definitionsOf(state);
  const selections = state.entries.filter((entry) => !grantKeyOf(entry));
  const suppliers = selections.filter(
    (entry) => entry.kind === 'race' || entry.kind === 'archetype',
  );
  const identityOf = (entry: SheetEntry) =>
    definitions.get(definitionIdOf(entry) ?? '')?.ruleIdentity;
  const identities = suppliers.map(identityOf);
  const sharedIdentities = new Set(
    identities.filter(
      (identity, index) => identities.indexOf(identity) !== index,
    ),
  );
  const seededOn = (
    entries: SheetEntry[],
    sourceIn: (source: string) => boolean,
  ) =>
    resolve({ ...state, entries }).allEntries.flatMap(({ entry, recorded }) => {
      const key = grantKeyOf(entry);
      const definitionId = definitionIdOf(entry);
      return key && !recorded && definitionId && sourceIn(key.source)
        ? [{ key, definitionId }]
        : [];
    });
  const seedsOfOneSelection = seededOn(
    selections,
    (source) => !sharedIdentities.has(source),
  );
  const seedsOfSoleSuppliers = [...sharedIdentities].flatMap((identity) => {
    const seedsOfEachSupplier = suppliers
      .filter((supplier) => identityOf(supplier) === identity)
      .map((supplier) =>
        seededOn(
          selections.filter(
            (entry) => entry === supplier || identityOf(entry) !== identity,
          ),
          (source) => source === identity,
        ),
      )
      .filter((seeds) => seeds.length > 0);
    return seedsOfEachSupplier.length === 1 ? seedsOfEachSupplier.flat() : [];
  });
  const stored = new Map(
    state.entries.map((entry) => [sheetRowId(entry), entry]),
  );
  const isSupplierIdentity = new Set(identities);
  return new Map(
    [...seedsOfOneSelection, ...seedsOfSoleSuppliers].map(
      ({ key, definitionId }) => {
        const storedGrant = stored.get(grantKeyId(key));
        return [
          grantKeyId(key),
          {
            definitionId: overrideOf(storedGrant) ?? definitionId,
            ancestry: seededAncestry(definitions, {
              key,
              definitionId,
              stored: storedGrant,
              supplied: isSupplierIdentity.has(key.source),
            }),
          },
        ];
      },
    ),
  );
}

/** The definition a stored row holds under `catalogOverride`, if it has one. */
function overrideOf(entry: SheetEntry | undefined) {
  return entry && 'catalogOverride' in entry && entry.catalogOverride
    ? definitionIdOf(entry)
    : undefined;
}

/**
 * A seeded Grant's ancestry as the seeding forms it: a race's or an
 * Archetype's Selection's rule identity (its Key's source) and the seeded
 * definition's; a class's, its row's own definition's, the stored one where
 * the Grant is stored (the seeding adds no parent to it).
 */
function seededAncestry(
  definitions: Definitions,
  {
    key,
    definitionId,
    stored,
    supplied,
  }: {
    key: GrantKey;
    definitionId: string;
    stored: SheetEntry | undefined;
    supplied: boolean;
  },
) {
  const identityOf = (id: string) => definitions.get(id)?.ruleIdentity ?? id;
  if (supplied) return [key.source, identityOf(definitionId)];
  return [identityOf(definitionIdOf(stored) ?? definitionId)];
}

/**
 * Amendment 7, C6: the stored Selections (not Grants: a Selection on a
 * Grant is stored directly) whose prompt link names a list its source's
 * definition does not define at that level, or whose slot link names a
 * slot it does not have, by the test's own reading of the definitions.
 */
export function countUndefinedLinks(
  state: CharacterSheetInput,
  sheet: GrantsResult,
) {
  const { rows } = summary(sheet);
  const { rowOf } = readGivingRows(
    definitionsOf(state),
    (id) => rows[id]?.entry,
  );
  return state.entries.filter(
    (entry) =>
      !grantKeyOf(entry) &&
      !linkIsDefined(entry, (id) => rowOf(id)?.definition),
  ).length;
}

/** The summary of a state resolved with its stored rows reversed. */
const reversed = (resolve: Resolve, input: CharacterSheetInput) =>
  summary(resolve({ ...input, entries: [...input.entries].reverse() }));

/**
 * Amendments 5 and 6's comparison of one state with its reference, the
 * product's result for the state with L's stored rows removed and every
 * levelled level set to 21. (i) Over the option ids of both, and every row
 * whose definition has a levelled row: an option outside L has the same
 * class and reason in both, an option in L none. (ii) Every reference row
 * is on the sheet, equal and equally listed. (iii) Every other row of the
 * sheet is in L, and no row of L, option or not, is a row of the reference.
 * (iv) With the stored rows reversed, the sheet is the same wherever the
 * reference is. (v) Every row of L is on the sheet and in B, the rows
 * below a levelled row by the input (`expectRowsOfL`). Returns whether the
 * reference differs under reversal (the base's).
 */
export function expectSheetIsReferencePlusL(
  state: CharacterSheetInput,
  resolve: Resolve,
) {
  const sheet = resolve(state);
  const below = new Set(sheet.belowLevelledRows);
  const input = referenceInput(state, below);
  const reference = resolve(input);
  const rows = summary(sheet);
  const referenceRows = summary(reference);
  expectOptionClasses(state, sheet, reference);
  expectReferenceRows(rows, referenceRows, below);
  expectRowsOfL(state, rows.rows, below);
  const referenceDiffers = !isDeepStrictEqual(
    reversed(resolve, input),
    referenceRows,
  );
  if (!referenceDiffers) expect(reversed(resolve, state)).toEqual(rows);
  return referenceDiffers;
}

/** Whether a sheet row's definition names its own Grant Key twice (R1). */
function rowHasR1Pair(definitions: Definitions, entry: SheetEntry) {
  const level = grantKeyOf(entry)?.classLevel;
  const rows = definitions.get(definitionIdOf(entry) ?? '')?.grants ?? [];
  if (level === undefined) return false;
  return rows.some((row) => {
    const identity = definitions.get(row.catalogEntryId)?.ruleIdentity ?? '';
    return (
      row.classLevel === level &&
      namesAt(definitions, rows, { level: undefined, identity })
    );
  });
}

/**
 * Whether the sheet has an R1 pair: a row whose definition names one Grant
 * Key with and without a level.
 */
export const hasR1Pair = (state: CharacterSheetInput, sheet: GrantsResult) =>
  sheet.allEntries.some(({ entry }) =>
    rowHasR1Pair(definitionsOf(state), entry),
  );

/** mulberry32: a small seeded generator of numbers in [0, 1). */
function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** Draws from one seeded sequence. */
function createDraw(seed: number) {
  const random = seededRandom(seed);
  const int = (low: number, high: number) =>
    low + Math.floor(random() * (high - low + 1));
  return {
    chance: (probability: number) => random() < probability,
    int,
    pick: <Item>(items: readonly Item[]): Item => {
      const item = items[int(0, items.length - 1)];
      if (item === undefined) throw new Error('Nothing to draw from');
      return item;
    },
  };
}
type Draw = ReturnType<typeof createDraw>;

/**
 * grants-any-order: a state's stored rows in eight orders: as stored,
 * reversed, and six orders drawn from `seed`.
 */
export function storedOrders(
  state: CharacterSheetInput,
  seed = 1,
): CharacterSheetInput[] {
  const draw = createDraw(seed);
  const shuffled = () => {
    const entries = [...state.entries];
    for (let index = entries.length - 1; index > 0; index -= 1) {
      const other = draw.int(0, index);
      [entries[index], entries[other]] = [entries[other]!, entries[index]!];
    }
    return entries;
  };
  return [
    state.entries,
    [...state.entries].reverse(),
    ...Array.from({ length: 6 }, shuffled),
  ].map((entries) => ({ ...state, entries }));
}

/**
 * The sheet a state reads, in both projections, in no order: each row by
 * id, and the listed rows, the counting rows, L and the warnings sorted.
 */
export function sheetInNoOrder(resolve: Resolve, state: CharacterSheetInput) {
  const read = (permanentOnly: boolean) => {
    const result = resolve(state, { permanentOnly });
    return {
      ...summary(result),
      counting: result.countingEntries.map(({ _id }) => _id).sort(),
      warnings: result.warnings.map((warning) => JSON.stringify(warning)),
      forAcceptance: result.warningsForAcceptance.map((warning) =>
        JSON.stringify(warning),
      ),
    };
  };
  return [false, true].map((permanentOnly) => {
    const sheet = read(permanentOnly);
    return {
      ...sheet,
      warnings: sheet.warnings.sort(),
      forAcceptance: sheet.forAcceptance.sort(),
    };
  });
}

/**
 * grants-any-order: whether a state reads more than one sheet over its
 * `storedOrders`. A state reads one sheet in every order.
 */
export const readsOneSheet = (
  resolve: Resolve,
  state: CharacterSheetInput,
  seed = 1,
) => {
  const [first, ...rest] = storedOrders(state, seed).map((ordered) =>
    sheetInNoOrder(resolve, ordered),
  );
  return rest.every((sheet) => isDeepStrictEqual(sheet, first));
};

/**
 * grants-any-order (ruling 3, A): a stored row for each Grant of the sheet
 * that has none, holding only a note, or Keep where the Grant counts. A Note
 * records state on its Grant and nothing else, so the state with it reads
 * the same rows, each counting as before. Keep does the same, but for what
 * ruling 3, C (and F by the same reading) gives it: a kept row counts
 * whatever its source does, so a replacer that reached the row it replaces
 * only through the kept Grant now replaces it. Within each projection, the
 * rows `rowsMovedByKeep` names are not counted as moved. Returns the Grants
 * whose Note or Keep changed any other row's counting.
 */
export function readEditsThatMoveOtherRows(
  resolve: Resolve,
  state: CharacterSheetInput,
  edit: 'note' | 'keep',
) {
  const read = (input: CharacterSheetInput) =>
    [false, true].map((permanentOnly) => resolve(input, { permanentOnly }));
  const before = read(state);
  return before[0]!.allEntries.flatMap(({ entry, recorded, counting }) => {
    if (recorded || !grantKeyOf(entry) || (edit === 'keep' && !counting))
      return [];
    const stored = {
      ...entry,
      _id: `edited-${entry._id}`,
      ...(edit === 'note' ? { notes: 'Noted' } : { kept: true }),
    } as SheetEntry;
    const after = read({ ...state, entries: [...state.entries, stored] });
    const kept = new Set([entry._id, stored._id]);
    const moved = before.some((sheet, index) => {
      const now = after[index]!;
      const explained =
        edit === 'keep'
          ? rowsMovedByKeep({
              before: sheet,
              after: now,
              catalogEntries: state.catalogEntries,
              kept,
            })
          : () => false;
      return [...changedCountingIds(sheet, now)].some(
        (id) => !kept.has(id) && !explained(id),
      );
    });
    return moved ? [entry._id] : [];
  });
}

type Sheet = ReturnType<Resolve>;

/**
 * Property K (grants-any-order round 2, root's dispositions): in one
 * projection, the rows Keep on the Grant `kept` may move. A row is moved by
 * Keep if it is (a) a row R that `after` replaces and `before` did not, by
 * a replacer X that reads the kept Grant, (b) such an X, or (c) a row below
 * such an R or X by its Grant Key or the owner of its prompt or slot. A row
 * reads the kept Grant if its typed links reach it, to a fixed point: the
 * Grant above it by Grant Key, its owner (`ownerOf`) and, an alternate, the
 * rows whose definitions count as one of its races. No text (a Note, a
 * name, a choice) is a link, a replacer that does not read the kept Grant
 * is not excused with the one that does, and neither is a row of the other
 * projection.
 */
function rowsMovedByKeep({
  before,
  after,
  catalogEntries,
  kept,
}: {
  before: Sheet;
  after: Sheet;
  catalogEntries: CharacterSheetInput['catalogEntries'];
  kept: ReadonlySet<string>;
}) {
  const catalog = new Map(catalogEntries.map((entry) => [entry._id, entry]));
  const rows = new Map(
    [...before.allEntries, ...after.allEntries].map(({ entry }) => [
      entry._id,
      entry,
    ]),
  );
  const above = (id: string) => {
    const entry = rows.get(id);
    const parent = (grantKeyOf(entry) ?? parseGrantKeyId(id))?.source;
    const owner = entry && ownerOf(entry);
    return [parent, owner].filter((link) => link !== undefined);
  };
  const reads = (id: string) => [
    ...above(id),
    ...eligibilityRowsOf(rows.get(id), rows, catalog),
  ];
  const wasReplaced = new Set(
    before.allEntries.flatMap(({ entry, reason }) =>
      reason?.kind === 'replaced' ? [entry._id] : [],
    ),
  );
  const moved = new Set(
    after.allEntries.flatMap(({ entry, reason }) => {
      if (reason?.kind !== 'replaced' || wasReplaced.has(entry._id)) return [];
      const readers = reason.byEntryIds.filter((by) =>
        reaches(by, reads, (id) => kept.has(id)),
      );
      return readers.length ? [entry._id, ...readers] : [];
    }),
  );
  return (id: string) => reaches(id, above, (row) => moved.has(row));
}

/** Whether `links`, followed from `from` to a fixed point, reach a row that is `target`. */
function reaches(
  from: string,
  links: (id: string) => readonly string[],
  target: (id: string) => boolean,
) {
  const seen = new Set<string>();
  const pending = [from];
  for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
    if (target(id)) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    pending.push(...links(id));
  }
  return false;
}

/** The rows that make an alternate eligible: those whose definitions count as one of its races. */
function eligibilityRowsOf(
  entry: SheetEntry | undefined,
  rows: ReadonlyMap<string, SheetEntry>,
  catalog: ReadonlyMap<string, CharacterSheetInput['catalogEntries'][number]>,
) {
  const detail =
    entry && 'catalogEntryId' in entry
      ? catalog.get(entry.catalogEntryId)?.detail
      : undefined;
  if (detail?.kind !== 'racialTrait') return [];
  const races = new Set(
    detail.raceEntryIds.map((id) => catalog.get(id)?.ruleIdentity ?? id),
  );
  return [...rows].flatMap(([id, row]) => {
    const counts =
      'catalogEntryId' in row
        ? catalog.get(row.catalogEntryId)?.countsAsRaces
        : undefined;
    const identities =
      counts && 'oneOf' in counts ? counts.oneOf : (counts ?? []);
    return identities.some((identity) => races.has(identity)) ? [id] : [];
  });
}

/** The rows that count in `before` and not in `after`, or the reverse. */
function changedCountingIds(before: Sheet, after: Sheet) {
  const countingIds = (sheet: Sheet) =>
    new Set(sheet.countingEntries.map(({ _id }) => _id));
  const was = countingIds(before);
  const now = countingIds(after);
  return new Set([
    ...[...was].filter((id) => !now.has(id)),
    ...[...now].filter((id) => !was.has(id)),
  ]);
}

/** A level from 1 to 20, often the 1st, or none. */
const drawLevel = (draw: Draw) => {
  if (draw.chance(0.35)) return undefined;
  return draw.chance(0.5) ? 1 : draw.int(1, 20);
};
const grantsRow = (catalogEntryId: string, classLevel?: number) =>
  classLevel === undefined
    ? { catalogEntryId }
    : { catalogEntryId, classLevel };

/** The feature a class gives first: the fixture's Domains. */
function firstFeatureOf(definition: CharacterSheetCatalogEntry | undefined) {
  const detail = definition?.detail;
  if (detail?.kind !== 'class' || !('featuresByLevel' in detail))
    return undefined;
  return detail.featuresByLevel?.[0]?.catalogEntryId;
}

/** A racial trait that replaces another. */
const isAlternateTrait = ({ detail }: CharacterSheetCatalogEntry) =>
  detail?.kind === 'racialTrait' && (detail.replaces?.length ?? 0) > 0;

/** The unit fixture's parts the generator draws from. */
function readRoles(catalog: readonly CharacterSheetCatalogEntry[]) {
  const ofKind = (kind: string) =>
    catalog.filter(({ detail }) => detail?.kind === kind);
  const classes = ofKind('class');
  const [firstClass] = classes;
  const lastClass = classes.at(-1);
  const domains = firstFeatureOf(firstClass);
  const [race] = ofKind('race');
  const alternate = catalog.find(isAlternateTrait);
  if (!firstClass || !lastClass || !domains || !race || !alternate)
    throw new Error('The generator needs the unit fixture');
  return {
    catalog,
    classes,
    features: ofKind('classFeature'),
    firstClass,
    lastClass,
    domains,
    race,
    alternate,
  };
}
type Roles = ReturnType<typeof readRoles>;

type GeneratedDefinition = CharacterSheetCatalogEntry & {
  grants: GrantsRow[];
};

/** A feature with a "Gifts" prompt at 1st level and a feat slot. */
function withPromptAndSlot(
  definition: CharacterSheetCatalogEntry,
): GeneratedDefinition {
  const detail =
    definition.detail?.kind === 'classFeature' ? definition.detail : undefined;
  return {
    ...definition,
    grants: [...(definition.grants ?? [])],
    detail: {
      ...detail,
      kind: 'classFeature',
      picksByLevel: [
        ...(detail?.picksByLevel ?? []),
        { classLevel: 1, list: 'Gifts', count: 2 },
      ],
    },
    grantsSlots: [{ kind: 'feat', count: 1 }],
  };
}

/** Move (a): `grants` rows naming a later definition. */
function addGrantsRows(draw: Draw, order: GeneratedDefinition[]) {
  for (let row = draw.int(0, 3); row > 0; row -= 1) {
    const from = draw.int(0, order.length - 2);
    const target = draw.pick(order.slice(from + 1));
    order[from]?.grants.push(grantsRow(target._id, drawLevel(draw)));
  }
}

/**
 * Move (b): a copy of a drawn definition (its rule identity, its own rows
 * and `optionOf`), named by an earlier definition's row with a level beside
 * a row without one naming the original, in either row order.
 */
function addCopy(draw: Draw, order: GeneratedDefinition[], domains: string) {
  const copied = draw.int(1, order.length - 1);
  const original = order[copied];
  const giver = order[draw.int(0, copied - 1)];
  if (!original || !giver) return;
  const rows = order
    .slice(copied + 1)
    .flatMap((target) =>
      draw.chance(0.4) ? [grantsRow(target._id, drawLevel(draw))] : [],
    );
  const copy: GeneratedDefinition = {
    ...original,
    _id: `${original._id}-copy`,
    name: `${original.name} (copy)`,
    grants: rows,
    detail: {
      kind: 'classFeature',
      optionOf: draw.chance(0.5) ? [`identity/${domains}`] : [],
    },
  };
  order.splice(copied + 1, 0, copy);
  const level = draw.chance(0.6) ? 1 : draw.chance(0.5) ? 6 : draw.int(1, 20);
  const pair = [grantsRow(original._id), grantsRow(copy._id, level)];
  giver.grants.push(...(draw.chance(0.5) ? pair : pair.reverse()));
}

/** A feat, and Archetypes replacing and adding the Domains feature. */
function generatorExtras({ firstClass, lastClass, domains }: Roles) {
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
  return {
    feat: {
      _id: 'gen-feat',
      ruleIdentity: 'identity/gen-feat',
      name: 'Feat',
      modifiers: [],
      detail: { kind: 'feat' },
    } satisfies CharacterSheetCatalogEntry,
    archetypes: [
      archetype('gen-archetype-replaces', {
        classEntryIds: [firstClass._id],
        replaces: [{ classLevel: 1, catalogEntryId: domains }],
        adds: [],
      }),
      archetype('gen-archetype-adds', {
        classEntryIds: [lastClass._id],
        replaces: [],
        adds: [{ classLevel: 3, catalogEntryId: domains }],
      }),
    ],
  };
}

/** Move (c): class levels of the fixture's classes. */
function drawLevels(
  draw: Draw,
  classes: readonly CharacterSheetCatalogEntry[],
) {
  const choices = (index: number) => {
    if (index === 0) return [0, 1, 3, 6, 8];
    return index === classes.length - 1 ? [0, 0, 2, 3] : [0, 0, 1, 3];
  };
  let position = 0;
  return classes.flatMap((definition, index) =>
    Array.from({ length: draw.pick(choices(index)) }, (): SheetEntry => {
      position += 1;
      return {
        _id: `level-${position}`,
        kind: 'classLevel',
        active: true,
        state: {
          kind: 'classLevel',
          classEntryId: definition._id,
          position,
          hpGained: 5,
        },
      };
    }),
  );
}

type Selection = { entry: SheetEntry; through: boolean };
const selected = (
  id: string,
  kind: string,
  catalogEntryId: string,
): SheetEntry =>
  ({
    _id: id,
    kind,
    active: true,
    catalogEntryId,
    state: { kind },
  }) as SheetEntry;

/**
 * Move (d): options, Archetypes, a race with a racial trait, an ordinary
 * pick and a feat, each free or through a drawn row (`through`).
 */
function drawSelections(
  draw: Draw,
  {
    roles,
    order,
    extras,
  }: {
    roles: Roles;
    order: GeneratedDefinition[];
    extras: ReturnType<typeof generatorExtras>;
  },
) {
  const selections: Selection[] = [];
  const select = (entry: SheetEntry, through = draw.chance(0.5)) =>
    selections.push({ entry, through });
  const options = order.filter(({ grants }) =>
    grants.some(({ classLevel }) => classLevel !== undefined),
  );
  for (const [index, probability] of [0.8, 0.35].entries())
    if (draw.chance(probability))
      select(
        selected(
          `pick-option-${index + 1}`,
          'classFeature',
          draw.pick(options)._id,
        ),
      );
  for (const archetype of extras.archetypes)
    if (draw.chance(0.25))
      select(selected(`pick-${archetype._id}`, 'archetype', archetype._id));
  if (draw.chance(0.3)) {
    select(selected('pick-race', 'race', roles.race._id), false);
    select(selected('pick-racial-trait', 'racialTrait', roles.alternate._id));
  }
  if (draw.chance(0.4))
    select(selected('pick-feature', 'classFeature', draw.pick(order)._id));
  if (draw.chance(0.3))
    select(selected('pick-feat', 'feat', extras.feat._id), true);
  return selections;
}

type Drawn = { reference: Reference; catalogEntryId?: string };

/** A row's own reference, with its definition. */
function ownReference(entry: SheetEntry): Drawn {
  const grantKey = grantKeyOf(entry);
  const catalogEntryId = definitionIdOf(entry);
  return grantKey
    ? { reference: { kind: 'grant', grantKey }, catalogEntryId }
    : { reference: { kind: 'entry', entryId: entry._id }, catalogEntryId };
}

/** The levelled Grants a row's definition would give, R1 applied. */
function levelledReferences(definitions: Definitions, entry: SheetEntry) {
  const rows = definitions.get(definitionIdOf(entry) ?? '')?.grants ?? [];
  const inherited = grantKeyOf(entry)?.classLevel;
  return rows.flatMap(({ catalogEntryId, classLevel }): Drawn[] => {
    const identity = definitions.get(catalogEntryId)?.ruleIdentity;
    if (classLevel === undefined || !identity) return [];
    const shadowed =
      classLevel === inherited &&
      namesAt(definitions, rows, { level: undefined, identity });
    if (shadowed) return [];
    const grantKey = { source: entry._id, classLevel, entry: identity };
    return [{ reference: { kind: 'grant', grantKey }, catalogEntryId }];
  });
}

/**
 * The rows a Selection or stored state is drawn on: those of the sheet
 * without the drawn Selections, and the levelled Grants its rows would
 * give. Each Grant carries the definition that gives it, as the public
 * writer records it.
 */
function readDrawable(resolve: Resolve, state: CharacterSheetInput): Drawn[] {
  const definitions = definitionsOf(state);
  return resolve(state).allEntries.flatMap(({ entry }) =>
    entry.kind === 'classLevel'
      ? []
      : [ownReference(entry), ...levelledReferences(definitions, entry)],
  );
}

const referenceId = (reference: Reference) =>
  reference.kind === 'grant'
    ? grantKeyId(reference.grantKey)
    : reference.entryId;

/** Which drawn rows a link may name: their definition defines its target. */
type Linkable = (definition: CharacterSheetCatalogEntry | undefined) => boolean;
/** Amendment 7, C6: a prompt link names "Gifts" where it has a 1st-level prompt. */
const hasGiftsPrompt: Linkable = (definition) =>
  definesPrompt(definition, { list: 'Gifts', level: 1 });
/** A feat's slot link names a row whose definition has a feat slot first. */
const hasFeatSlot: Linkable = (definition) => definesFeatSlot(definition, 0);

/** A drawn row other than `self` that a link may name, if there is one. */
function drawThrough(
  draw: Draw,
  { drawable, definitions }: { drawable: Drawn[]; definitions: Definitions },
  { self, linkable }: { self: string; linkable: Linkable },
) {
  const choices = drawable.filter(
    ({ reference, catalogEntryId }) =>
      referenceId(reference) !== self &&
      linkable(definitions.get(catalogEntryId ?? '')),
  );
  return choices.length ? draw.pick(choices).reference : undefined;
}

const promptOf = (source: Reference) => ({
  selectionSource: { kind: 'prompt', source, list: 'Gifts', classLevel: 1 },
});

/** A Class Level recorded on a row, present or gone, sometimes. */
const drawRecordedLevel = (draw: Draw, levelIds: string[]) => {
  if (!draw.chance(0.3)) return {};
  return {
    gainedAtClassLevel: draw.chance(0.5) ? draw.pick(levelIds) : 'level-gone',
  };
};

/** Move (d)'s links, and a Class Level recorded on a Selection (e). */
function linkSelection(
  draw: Draw,
  { entry, through }: Selection,
  {
    drawable,
    definitions,
    levelIds,
  }: { drawable: Drawn[]; definitions: Definitions; levelIds: string[] },
): SheetEntry {
  const linkable = entry.kind === 'feat' ? hasFeatSlot : hasGiftsPrompt;
  const source = through
    ? drawThrough(
        draw,
        { drawable, definitions },
        { self: entry._id, linkable },
      )
    : undefined;
  const slot = {
    state: { kind: 'feat', slot: { grantedBy: source, slotIndex: 0 } },
  };
  const linked = !source ? {} : entry.kind === 'feat' ? slot : promptOf(source);
  const level = entry.kind === 'race' ? {} : drawRecordedLevel(draw, levelIds);
  return { ...entry, ...linked, ...level } as SheetEntry;
}

/** Move (e): a note, off or Keep, and a Class Level, on drawn Grants. */
function drawStoredGrants(
  draw: Draw,
  {
    drawable,
    definitions,
    levelIds,
  }: {
    drawable: Drawn[];
    definitions: Definitions;
    levelIds: string[];
  },
) {
  const grants = drawable.flatMap(({ reference, catalogEntryId }) =>
    reference.kind === 'grant' && catalogEntryId !== undefined
      ? [{ grantKey: reference.grantKey, catalogEntryId }]
      : [],
  );
  const stored = new Map<string, SheetEntry>();
  for (let count = draw.int(0, 3); count > 0 && grants.length; count -= 1) {
    const { grantKey, catalogEntryId } = draw.pick(grants);
    const kind = definitions.get(catalogEntryId)?.detail?.kind;
    if (!kind || stored.has(grantKeyId(grantKey))) continue;
    stored.set(grantKeyId(grantKey), {
      _id: `stored-${count}`,
      kind,
      active: !draw.chance(0.25),
      catalogEntryId,
      grantKey,
      ...(draw.chance(0.5) ? { notes: 'Recorded' } : {}),
      ...(draw.chance(0.3) ? { kept: true } : {}),
      ...drawRecordedLevel(draw, levelIds),
      state: { kind },
    } as SheetEntry);
  }
  return [...stored.values()];
}

/**
 * Move (f): a stored Grant that nothing gives, with or without a Selection
 * naming a drawn row's prompt. Returns the row and whether it has one.
 */
function drawOrphan(
  draw: Draw,
  {
    order,
    drawable,
    definitions,
  }: {
    order: GeneratedDefinition[];
    drawable: Drawn[];
    definitions: Definitions;
  },
) {
  if (!draw.chance(0.45)) return undefined;
  const definition = draw.pick(order);
  const classLevel = draw.chance(0.5) ? 1 : undefined;
  const grantKey = {
    source: 'gone-source',
    ...(classLevel === undefined ? {} : { classLevel }),
    entry: definition.ruleIdentity,
  };
  const source = draw.chance(0.7)
    ? drawThrough(
        draw,
        { drawable, definitions },
        { self: grantKeyId(grantKey), linkable: hasGiftsPrompt },
      )
    : undefined;
  const entry = {
    _id: 'stored-orphan',
    kind: 'classFeature',
    active: true,
    catalogEntryId: definition._id,
    grantKey,
    ...(draw.chance(0.6) ? { kept: true } : {}),
    ...(source ? promptOf(source) : {}),
    state: { kind: 'classFeature' },
  } as SheetEntry;
  return { entry, selection: source !== undefined };
}

/**
 * Move (h), stale-grant-definition-order: a stored Grant of move (e) whose
 * giver is a row is stored under a definition its giver does not name. A
 * second definition of its rule identity (`<id>-stale`, placed after the
 * first, with its own `grants` rows naming later definitions) is made; the
 * Grant is stored under it, or the giver's rows that name the first are
 * re-pointed to it and the Grant stays stored under the first.
 */
function drawStaleGrant(
  draw: Draw,
  {
    order,
    stored,
    drawable,
  }: {
    order: GeneratedDefinition[];
    stored: SheetEntry[];
    drawable: Drawn[];
  },
) {
  const definitionOf = new Map(
    drawable.map(({ reference, catalogEntryId }) => [
      referenceId(reference),
      catalogEntryId,
    ]),
  );
  const candidates = stored.filter((entry) => {
    const key = grantKeyOf(entry);
    return key !== undefined && definitionOf.get(key.source) !== undefined;
  });
  if (!candidates.length || !draw.chance(0.6)) return undefined;
  const grant = draw.pick(candidates);
  const firstId = definitionIdOf(grant);
  const giverId = definitionOf.get(grantKeyOf(grant)?.source ?? '');
  const index = order.findIndex(({ _id }) => _id === firstId);
  const first = order[index];
  const giver = order.find(({ _id }) => _id === giverId);
  if (!first || !giver) return undefined;
  const second: GeneratedDefinition = {
    ...first,
    _id: `${first._id}-stale`,
    name: `${first.name} (second)`,
    grants: order
      .slice(index + 1)
      .flatMap((target) =>
        draw.chance(0.5) ? [grantsRow(target._id, drawLevel(draw))] : [],
      ),
  };
  order.splice(index + 1, 0, second);
  if (draw.chance(0.5))
    return stored.map((entry) =>
      entry === grant
        ? ({ ...entry, catalogEntryId: second._id } as SheetEntry)
        : entry,
    );
  giver.grants = giver.grants.map((row) =>
    row.catalogEntryId === first._id
      ? { ...row, catalogEntryId: second._id }
      : row,
  );
  return stored;
}

/** A class feature with no rows, of its own rule identity unless given. */
const plainFeature = (
  id: string,
  extra: Partial<CharacterSheetCatalogEntry> = {},
): CharacterSheetCatalogEntry => ({
  _id: id,
  ruleIdentity: `identity/${id}`,
  name: id,
  modifiers: [],
  detail: { kind: 'classFeature' },
  ...extra,
});

/** The kept stored Grant of move (i), at `grantKey` under `catalogEntryId`. */
const keptGrant = (grantKey: GrantKey, catalogEntryId: string): SheetEntry =>
  ({
    _id: 'stored-kept',
    kind: 'classFeature',
    active: true,
    kept: true,
    catalogEntryId,
    grantKey,
    state: { kind: 'classFeature' },
  }) as SheetEntry;

type KeptShape = {
  entries: SheetEntry[];
  catalogEntries: CharacterSheetCatalogEntry[];
};

/**
 * Move (i1): the kept Grant's giver is a Grant of a drawn row (its former
 * giver), which with even odds that row no longer names, and the kept
 * Grant's definition gives a leaf of the former giver's rule identity.
 */
function keptUnderFormerGiver(
  draw: Draw,
  { drawable, state }: { drawable: Drawn[]; state: CharacterSheetInput },
): KeptShape | undefined {
  const definitionOf = new Map(
    drawable.map(({ reference, catalogEntryId }) => [
      referenceId(reference),
      catalogEntryId,
    ]),
  );
  const givers = drawable.flatMap(({ reference, catalogEntryId }) =>
    reference.kind === 'grant' &&
    catalogEntryId !== undefined &&
    definitionOf.get(reference.grantKey.source) !== undefined
      ? [{ grantKey: reference.grantKey, catalogEntryId }]
      : [],
  );
  if (!givers.length) return undefined;
  const giver = draw.pick(givers);
  const former = state.catalogEntries.find(
    ({ _id }) => _id === giver.catalogEntryId,
  );
  const giverOfGiver = definitionOf.get(giver.grantKey.source);
  if (!former) return undefined;
  const leaf = plainFeature(`${former._id}-leaf`, {
    ruleIdentity: former.ruleIdentity,
  });
  const kept = plainFeature('kept', { grants: [grantsRow(leaf._id)] });
  const absent = draw.chance(0.5);
  return {
    entries: [
      keptGrant(
        { source: grantKeyId(giver.grantKey), entry: kept.ruleIdentity },
        kept._id,
      ),
    ],
    catalogEntries: [
      ...state.catalogEntries.map((definition) =>
        absent && definition._id === giverOfGiver
          ? {
              ...definition,
              grants: definition.grants?.filter(
                ({ catalogEntryId }) => catalogEntryId !== former._id,
              ),
            }
          : definition,
      ),
      leaf,
      kept,
    ],
  };
}

/**
 * Move (i2): the race's first trait gives the kept Grant, whose definition,
 * or a second one of its rule identity with no rows that it is stored
 * under (even odds), gives a feature that counts as another race; that
 * race's alternate replaces the trait. The race and the alternate are
 * selected.
 */
function keptInReplacementCycle(
  draw: Draw,
  { roles, state }: { roles: Roles; state: CharacterSheetInput },
): KeptShape | undefined {
  const { race } = roles;
  const traitId =
    race.detail?.kind === 'race' ? race.detail.racialTraits[0] : undefined;
  const trait = state.catalogEntries.find(({ _id }) => _id === traitId);
  if (!trait) return undefined;
  const otherRace: CharacterSheetCatalogEntry = {
    _id: 'other-race',
    ruleIdentity: 'race/other',
    name: 'Other Race',
    modifiers: [],
    detail: { kind: 'race', racialTraits: [] },
  };
  const counter = plainFeature('counts-as-other', {
    countsAsRaces: [otherRace.ruleIdentity],
  });
  const kept = plainFeature('kept', { grants: [grantsRow(counter._id)] });
  const before = plainFeature('kept-before', {
    ruleIdentity: kept.ruleIdentity,
  });
  const alternate = plainFeature('other-alternate', {
    detail: {
      kind: 'racialTrait',
      raceEntryIds: [otherRace._id],
      replaces: [trait._id],
    },
  });
  const raceKey = { source: race.ruleIdentity, entry: trait.ruleIdentity };
  const hasRace = state.entries.some(({ kind }) => kind === 'race');
  return {
    entries: [
      ...(hasRace ? [] : [selected('pick-race', 'race', race._id)]),
      selected('pick-other-alternate', 'racialTrait', alternate._id),
      keptGrant(
        { source: grantKeyId(raceKey), entry: kept.ruleIdentity },
        draw.chance(0.5) ? before._id : kept._id,
      ),
    ],
    catalogEntries: [
      ...state.catalogEntries.map((definition) =>
        definition === trait
          ? {
              ...trait,
              grants: [...(trait.grants ?? []), grantsRow(kept._id)],
            }
          : definition,
      ),
      otherRace,
      counter,
      kept,
      before,
      alternate,
    ],
  };
}

/**
 * Move (i), stale-grant-definition-order fix r2, only with `keptGrants` and
 * on draws of its own: a kept stored Grant in shape (i1) or (i2), its rows
 * each at a drawn place in the stored order. The state is unchanged when
 * the shape has nothing to draw from.
 */
function drawKeptGrant(
  draw: Draw,
  {
    roles,
    drawable,
    state,
  }: { roles: Roles; drawable: Drawn[]; state: CharacterSheetInput },
): CharacterSheetInput | undefined {
  const shape = draw.chance(0.5)
    ? keptUnderFormerGiver(draw, { drawable, state })
    : keptInReplacementCycle(draw, { roles, state });
  if (!shape) return undefined;
  const entries = [...state.entries];
  for (const entry of shape.entries)
    entries.splice(draw.int(0, entries.length), 0, entry);
  return { ...state, entries, catalogEntries: shape.catalogEntries };
}

/** A kept stored Grant of move (j), `id` at `grantKey` under `catalogEntryId`. */
const keptShapeGrant = (
  id: string,
  grantKey: GrantKey,
  catalogEntryId: string,
): SheetEntry =>
  ({
    _id: id,
    kind: 'classFeature',
    active: true,
    kept: true,
    catalogEntryId,
    grantKey,
    state: { kind: 'classFeature' },
  }) as SheetEntry;

/**
 * Move (j)'s or (k)'s X, stored under X while its giver names X-copy; each
 * gives a leaf.
 */
function shapeLeaves(move: 'j' | 'k' = 'j') {
  const x = plainFeature(`${move}-x`, {
    grants: [grantsRow(`${move}-old-leaf`)],
  });
  const xCopy = plainFeature(`${move}-x-copy`, {
    ruleIdentity: x.ruleIdentity,
    grants: [grantsRow(`${move}-new-leaf`)],
  });
  return {
    x,
    xCopy,
    definitions: [
      x,
      xCopy,
      plainFeature(`${move}-old-leaf`),
      plainFeature(`${move}-new-leaf`),
    ],
  };
}

/**
 * Move (j1, j2): O's Selection, under a definition of A's rule identity,
 * gives B; B gives A, which the ancestry guard suppresses; A names X-copy
 * below it (j1), or the kept Y, which names X-copy (j2, with even odds).
 */
function suppressedGiverShape(
  draw: Draw,
  { state }: { state: CharacterSheetInput },
): KeptShape {
  const throughY = draw.chance(0.5);
  const { x, xCopy, definitions } = shapeLeaves();
  const y = plainFeature('j-y', { grants: [grantsRow(xCopy._id)] });
  const a = plainFeature('j-a', {
    grants: [grantsRow(throughY ? y._id : xCopy._id)],
  });
  const b = plainFeature('j-b', { grants: [grantsRow(a._id)] });
  const option = plainFeature('j-option', {
    ruleIdentity: a.ruleIdentity,
    grants: [grantsRow(b._id)],
  });
  const bKey = { source: 'pick-j-option', entry: b.ruleIdentity };
  const aKey = { source: grantKeyId(bKey), entry: a.ruleIdentity };
  const yKey = { source: grantKeyId(aKey), entry: y.ruleIdentity };
  const xSource = grantKeyId(throughY ? yKey : aKey);
  return {
    entries: [
      selected('pick-j-option', 'classFeature', option._id),
      ...(throughY ? [keptShapeGrant('stored-j-y', yKey, y._id)] : []),
      keptShapeGrant(
        'stored-j-x',
        { source: xSource, entry: x.ruleIdentity },
        x._id,
      ),
    ],
    catalogEntries: [...state.catalogEntries, option, b, a, y, ...definitions],
  };
}

/**
 * Move (j3): a Catalog Copy of the race, selected active or not, seeds the
 * race's first trait under a copy that names X-copy, where the trait names
 * X; X is stored below the trait (a source two entries share).
 */
function sharedRaceShape(
  draw: Draw,
  { roles, state }: { roles: Roles; state: CharacterSheetInput },
): KeptShape | undefined {
  const { race } = roles;
  const traitId =
    race.detail?.kind === 'race' ? race.detail.racialTraits[0] : undefined;
  const trait = state.catalogEntries.find(({ _id }) => _id === traitId);
  if (!trait) return undefined;
  const { x, xCopy, definitions } = shapeLeaves();
  const traitCopy = {
    ...trait,
    _id: 'j-trait-copy',
    grants: [grantsRow(xCopy._id)],
  };
  const raceCopy: CharacterSheetCatalogEntry = {
    ...race,
    _id: 'j-race-copy',
    detail: { kind: 'race', racialTraits: [traitCopy._id] },
  };
  const traitKey = { source: race.ruleIdentity, entry: trait.ruleIdentity };
  const hasRace = state.entries.some(({ kind }) => kind === 'race');
  return {
    entries: [
      ...(hasRace ? [] : [selected('pick-race', 'race', race._id)]),
      {
        ...selected('pick-j-race-copy', 'race', raceCopy._id),
        active: draw.chance(0.5),
      } as SheetEntry,
      keptShapeGrant(
        'stored-j-x',
        { source: grantKeyId(traitKey), entry: x.ruleIdentity },
        x._id,
      ),
    ],
    catalogEntries: [
      ...state.catalogEntries.map((definition) =>
        definition === trait
          ? { ...trait, grants: [...(trait.grants ?? []), grantsRow(x._id)] }
          : definition,
      ),
      raceCopy,
      traitCopy,
      ...definitions,
    ],
  };
}

/**
 * Move (j4): two Selections of one Archetype, each bound to a drawn class,
 * applying where the Character has that class's levels; the Archetype adds
 * A at 1st level, which names X-copy, and X is stored below A.
 */
function archetypeShape(
  draw: Draw,
  { roles, state }: { roles: Roles; state: CharacterSheetInput },
): KeptShape {
  const { x, xCopy, definitions } = shapeLeaves();
  const a = plainFeature('j-a', { grants: [grantsRow(xCopy._id)] });
  const archetype: CharacterSheetCatalogEntry = {
    _id: 'j-archetype',
    ruleIdentity: 'identity/j-archetype',
    name: 'j-archetype',
    modifiers: [],
    detail: {
      kind: 'archetype',
      classEntryIds: roles.classes.map(({ _id }) => _id),
      replaces: [],
      adds: [{ classLevel: 1, catalogEntryId: a._id }],
    },
  };
  const bound = (index: number) =>
    ({
      _id: `pick-j-archetype-${index}`,
      kind: 'archetype',
      active: true,
      catalogEntryId: archetype._id,
      state: { kind: 'archetype', classEntryId: draw.pick(roles.classes)._id },
    }) as SheetEntry;
  const aKey = {
    source: archetype.ruleIdentity,
    classLevel: 1,
    entry: a.ruleIdentity,
  };
  return {
    entries: [
      bound(1),
      bound(2),
      keptShapeGrant(
        'stored-j-x',
        { source: grantKeyId(aKey), classLevel: 1, entry: x.ruleIdentity },
        x._id,
      ),
    ],
    catalogEntries: [...state.catalogEntries, archetype, a, ...definitions],
  };
}

/**
 * Move (j5): an Unchained counterpart of the first class, its only level
 * first, seeds its Domains (UC) under the Domains Key. With even odds that
 * feature names a Domains copy and Domains is stored at the class-seeded
 * Domains Key itself (the Key Domains (UC) is seeded under), or it names a
 * copy of its own rule identity, which the guard suppresses, and X is
 * stored below that copy's Key.
 */
function unchainedShape(
  draw: Draw,
  { roles, state }: { roles: Roles; state: CharacterSheetInput },
): KeptShape | undefined {
  const { firstClass } = roles;
  const domains = state.catalogEntries.find(({ _id }) => _id === roles.domains);
  if (!domains || firstClass.detail?.kind !== 'class') return undefined;
  const ownCopy = draw.chance(0.5);
  const { x, xCopy, definitions } = shapeLeaves();
  const target = ownCopy ? 'j-up-copy' : 'j-domains-copy';
  const up = plainFeature('j-up', {
    name: `${domains.name} (UC)`,
    grants: [grantsRow(target)],
  });
  const upCopy = plainFeature('j-up-copy', {
    ruleIdentity: up.ruleIdentity,
    grants: [grantsRow(xCopy._id)],
  });
  const domainsCopy = plainFeature('j-domains-copy', {
    name: domains.name,
    ruleIdentity: domains.ruleIdentity,
    grants: [grantsRow('j-new-leaf')],
  });
  const unchained: CharacterSheetCatalogEntry = {
    ...firstClass,
    _id: 'j-uc',
    ruleIdentity: 'class/j-uc',
    detail: {
      ...firstClass.detail,
      featuresByLevel: [{ classLevel: 1, catalogEntryId: up._id }],
      counterpartOf: firstClass._id,
    } as CharacterSheetCatalogEntry['detail'],
  };
  const featureKey = grantKeyId({
    source: firstClass.ruleIdentity,
    classLevel: 1,
    entry: domains.ruleIdentity,
  });
  const stored = ownCopy
    ? keptShapeGrant(
        'stored-j-x',
        {
          source: grantKeyId({
            source: featureKey,
            classLevel: 1,
            entry: up.ruleIdentity,
          }),
          classLevel: 1,
          entry: x.ruleIdentity,
        },
        x._id,
      )
    : keptShapeGrant(
        'stored-j-domains',
        { source: featureKey, classLevel: 1, entry: domains.ruleIdentity },
        domains._id,
      );
  const level = {
    _id: 'level-j-uc',
    kind: 'classLevel',
    active: true,
    state: {
      kind: 'classLevel',
      classEntryId: unchained._id,
      position: 0,
      hpGained: 5,
    },
  } as SheetEntry;
  return {
    entries: [level, stored],
    catalogEntries: [
      ...state.catalogEntries,
      unchained,
      up,
      upCopy,
      domainsCopy,
      ...definitions,
    ],
  };
}

/**
 * Move (j), stale-grant-definition-order fix r5, only with
 * `structureShapes` and on draws of its own: one shape of review rounds 4
 * and 5 (a guard-suppressed giver with or without a stored intermediate, a
 * source two entries share, an Archetype Selection that may apply to no
 * class, an Unchained feature seeded under its original's Key), its rows
 * each at a drawn place in the stored order.
 */
function drawStructureShape(
  draw: Draw,
  { roles, state }: { roles: Roles; state: CharacterSheetInput },
): CharacterSheetInput | undefined {
  const shapes = [
    () => suppressedGiverShape(draw, { state }),
    () => sharedRaceShape(draw, { roles, state }),
    () => archetypeShape(draw, { roles, state }),
    () => unchainedShape(draw, { roles, state }),
  ];
  const shape = draw.pick(shapes)();
  if (!shape) return undefined;
  const entries = [...state.entries];
  for (const entry of shape.entries)
    entries.splice(draw.int(0, entries.length), 0, entry);
  return { ...state, entries, catalogEntries: shape.catalogEntries };
}

/** The race's first trait in `state`'s catalog, if any. */
function firstTraitOf({ race }: Roles, state: CharacterSheetInput) {
  const traitId =
    race.detail?.kind === 'race' ? race.detail.racialTraits[0] : undefined;
  return state.catalogEntries.find(({ _id }) => _id === traitId);
}

/** The race's Selection, unless `state` has one. */
const raceSelectionFor = ({ race }: Roles, state: CharacterSheetInput) =>
  state.entries.some(({ kind }) => kind === 'race')
    ? []
    : [selected('pick-race', 'race', race._id)];

/**
 * Move (k1): a Catalog Copy of the race, selected active or not, seeds a
 * copy of the race's first trait with a rule identity of its own (a
 * second Key under the race's source); the trait names X-copy and X is
 * stored below the trait (one source two entries supply through distinct
 * seeded Keys).
 */
function distinctSeedsRaceShape(
  draw: Draw,
  { roles, state }: { roles: Roles; state: CharacterSheetInput },
): KeptShape | undefined {
  const { race } = roles;
  const trait = firstTraitOf(roles, state);
  if (!trait) return undefined;
  const { x, xCopy, definitions } = shapeLeaves('k');
  const traitCopy = {
    ...trait,
    _id: 'k-trait-copy',
    ruleIdentity: 'identity/k-trait-copy',
    grants: [],
  };
  const raceCopy: CharacterSheetCatalogEntry = {
    ...race,
    _id: 'k-race-copy',
    detail: { kind: 'race', racialTraits: [traitCopy._id] },
  };
  const traitKey = { source: race.ruleIdentity, entry: trait.ruleIdentity };
  return {
    entries: [
      ...raceSelectionFor(roles, state),
      {
        ...selected('pick-k-race-copy', 'race', raceCopy._id),
        active: draw.chance(0.5),
      } as SheetEntry,
      keptShapeGrant(
        'stored-k-x',
        { source: grantKeyId(traitKey), entry: x.ruleIdentity },
        x._id,
      ),
    ],
    catalogEntries: [
      ...state.catalogEntries.map((definition) =>
        definition === trait
          ? {
              ...trait,
              grants: [...(trait.grants ?? []), grantsRow(xCopy._id)],
            }
          : definition,
      ),
      raceCopy,
      traitCopy,
      ...definitions,
    ],
  };
}

/** A seed of move (k2): what supplies it, its Key and its definition P. */
type OverrideSeed = {
  entries: SheetEntry[];
  key: GrantKey;
  original: CharacterSheetCatalogEntry;
  catalogEntries: CharacterSheetCatalogEntry[];
};

/** Move (k2)'s class seed: the first class's Domains, with a level of it. */
function classSeed(roles: Roles, state: CharacterSheetInput) {
  const { firstClass } = roles;
  const original = state.catalogEntries.find(
    ({ _id }) => _id === roles.domains,
  );
  if (!original) return undefined;
  const hasLevel = state.entries.some(
    (entry) =>
      entry.kind === 'classLevel' &&
      entry.state.classEntryId === firstClass._id,
  );
  const level = {
    _id: 'level-k',
    kind: 'classLevel',
    active: true,
    state: {
      kind: 'classLevel',
      classEntryId: firstClass._id,
      position: 0,
      hpGained: 5,
    },
  } as SheetEntry;
  return {
    entries: hasLevel ? [] : [level],
    key: {
      source: firstClass.ruleIdentity,
      classLevel: 1,
      entry: original.ruleIdentity,
    },
    original,
    catalogEntries: [],
  };
}

/** Move (k2)'s race seed: the race's first trait, with the race selected. */
function raceSeed(roles: Roles, state: CharacterSheetInput) {
  const original = firstTraitOf(roles, state);
  if (!original) return undefined;
  return {
    entries: raceSelectionFor(roles, state),
    key: { source: roles.race.ruleIdentity, entry: original.ruleIdentity },
    original,
    catalogEntries: [],
  };
}

/** Move (k2)'s Archetype seed: A, which an Archetype bound to a drawn class the Character has levels in adds at 1st level; none without such a class. */
function archetypeSeed(
  draw: Draw,
  roles: Roles,
  state: CharacterSheetInput,
): OverrideSeed | undefined {
  const levelled = roles.classes.filter(({ _id }) =>
    state.entries.some(
      (entry) =>
        entry.kind === 'classLevel' && entry.state.classEntryId === _id,
    ),
  );
  if (!levelled.length) return undefined;
  const original = plainFeature('k-a');
  const archetype: CharacterSheetCatalogEntry = {
    _id: 'k-archetype',
    ruleIdentity: 'identity/k-archetype',
    name: 'k-archetype',
    modifiers: [],
    detail: {
      kind: 'archetype',
      classEntryIds: roles.classes.map(({ _id }) => _id),
      replaces: [],
      adds: [{ classLevel: 1, catalogEntryId: original._id }],
    },
  };
  const selection = {
    _id: 'pick-k-archetype',
    kind: 'archetype',
    active: true,
    catalogEntryId: archetype._id,
    state: { kind: 'archetype', classEntryId: draw.pick(levelled)._id },
  } as SheetEntry;
  return {
    entries: [selection],
    key: {
      source: archetype.ruleIdentity,
      classLevel: 1,
      entry: original.ruleIdentity,
    },
    original,
    catalogEntries: [archetype],
  };
}

/**
 * Move (k2): a class, a race or an Archetype (drawn) seeds P, which names X;
 * P is stored at its seeded Key with `catalogOverride` under P-copy (P's
 * rule identity), which names X-copy, and X is stored below P's Key.
 */
function seededOverrideShape(
  draw: Draw,
  { roles, state }: { roles: Roles; state: CharacterSheetInput },
): KeptShape | undefined {
  const supplier = draw.pick(['class', 'race', 'archetype'] as const);
  const seed: OverrideSeed | undefined =
    supplier === 'archetype'
      ? archetypeSeed(draw, roles, state)
      : (supplier === 'class' ? classSeed : raceSeed)(roles, state);
  if (!seed) return undefined;
  const { x, xCopy, definitions } = shapeLeaves('k');
  const { original, key } = seed;
  const kind = supplier === 'race' ? 'racialTrait' : 'classFeature';
  const pCopy = {
    ...original,
    _id: 'k-p-copy',
    grants: [grantsRow(xCopy._id)],
  };
  const stored = {
    ...keptShapeGrant('stored-k-p', key, pCopy._id),
    kind,
    catalogOverride: true,
    state: { kind },
  } as SheetEntry;
  const xKey = { ...key, source: grantKeyId(key), entry: x.ruleIdentity };
  const namingX = {
    ...original,
    grants: [...(original.grants ?? []), grantsRow(x._id)],
  };
  const inCatalog = state.catalogEntries.includes(original);
  return {
    entries: [
      ...seed.entries,
      stored,
      keptShapeGrant('stored-k-x', xKey, x._id),
    ],
    catalogEntries: [
      ...state.catalogEntries.map((definition) =>
        definition === original ? namingX : definition,
      ),
      ...(inCatalog ? [] : [namingX]),
      pCopy,
      ...seed.catalogEntries,
      ...definitions,
    ],
  };
}

/**
 * Move (k), stale-grant-definition-order fix r6, only with `seedShapes` and
 * on draws of its own: one shape of review round 6 (a source two entries
 * supply through distinct seeded Keys, or a seeded Grant with
 * `catalogOverride`), its rows each at a drawn place in the stored order,
 * replacing a stored row at the same Key.
 */
function drawSeedShape(
  draw: Draw,
  { roles, state }: { roles: Roles; state: CharacterSheetInput },
): CharacterSheetInput | undefined {
  const shape = draw.chance(0.5)
    ? distinctSeedsRaceShape(draw, { roles, state })
    : seededOverrideShape(draw, { roles, state });
  if (!shape) return undefined;
  const added = new Set(shape.entries.map(sheetRowId));
  const entries = state.entries.filter(
    (entry) => !added.has(sheetRowId(entry)),
  );
  for (const entry of shape.entries)
    entries.splice(draw.int(0, entries.length), 0, entry);
  return { ...state, entries, catalogEntries: shape.catalogEntries };
}

/** Move (g): the stored order, drawn. */
function shuffle(draw: Draw, entries: SheetEntry[]) {
  for (let index = entries.length - 1; index > 0; index -= 1) {
    const other = draw.int(0, index);
    const [current, swapped] = [entries[index], entries[other]];
    if (!current || !swapped) continue;
    entries[index] = swapped;
    entries[other] = current;
  }
  return entries;
}

/**
 * A generated state, whether move (f) stored a Selection on its Grant,
 * whether move (h) stored a Grant under a definition its giver does not
 * name, and whether move (i) stored a kept Grant.
 */
export type GeneratedState = {
  state: CharacterSheetInput;
  orphanSelection: boolean;
  staleGrant: boolean;
  keptGrant: boolean;
  /** Whether move (j) added a shape. */
  structureShape?: boolean;
  /** Whether move (k) added a shape. */
  seedShape?: boolean;
};

/**
 * One state by the seven moves (a) to (g), move (h) when `staleGrants` is
 * set, and move (i) on `keptDraw` when given, or none when it drew no class
 * level.
 */
function generateSheetState(
  draw: Draw,
  {
    roles,
    resolve,
    staleGrants,
    keptDraw,
  }: {
    roles: Roles;
    resolve: Resolve;
    staleGrants: boolean;
    keptDraw?: Draw;
  },
): GeneratedState | undefined {
  const order = roles.features.map(withPromptAndSlot);
  addGrantsRows(draw, order);
  if (draw.chance(0.6)) addCopy(draw, order, roles.domains);
  const extras = generatorExtras(roles);
  const catalogEntries = [
    ...roles.catalog.filter(({ detail }) => detail?.kind !== 'classFeature'),
    ...order,
    extras.feat,
    ...extras.archetypes,
  ];
  const levels = drawLevels(draw, roles.classes);
  if (!levels.length) return undefined;
  const selections = drawSelections(draw, { roles, order, extras });
  const drawable = readDrawable(resolve, {
    characterKind: 'pc',
    entries: [...levels, ...selections.map(({ entry }) => entry)],
    catalogEntries,
  });
  const levelIds = levels.map(({ _id }) => _id);
  const definitions = new Map(catalogEntries.map((row) => [row._id, row]));
  const linked = selections.map((selection) =>
    linkSelection(draw, selection, { drawable, definitions, levelIds }),
  );
  const drawnStored = drawStoredGrants(draw, {
    drawable,
    definitions,
    levelIds,
  });
  const stale = staleGrants
    ? drawStaleGrant(draw, { order, stored: drawnStored, drawable })
    : undefined;
  const stored = stale ?? drawnStored;
  const orphan = drawOrphan(draw, { order, drawable, definitions });
  const entries = [...levels, ...linked, ...stored];
  if (orphan) entries.push(orphan.entry);
  const state: CharacterSheetInput = {
    characterKind: 'pc',
    entries: shuffle(draw, entries),
    catalogEntries: stale
      ? [
          ...roles.catalog.filter(
            ({ detail }) => detail?.kind !== 'classFeature',
          ),
          ...order,
          extras.feat,
          ...extras.archetypes,
        ]
      : catalogEntries,
  };
  const kept = keptDraw && drawKeptGrant(keptDraw, { roles, drawable, state });
  return {
    state: kept ?? state,
    orphanSelection: orphan?.selection === true,
    staleGrant: stale !== undefined,
    keptGrant: kept !== undefined,
  };
}

/**
 * Sheet states drawn from `catalog` (the unit fixture: classes, a Domains
 * feature the first class gives at 1st level, options, a race and racial
 * traits) by the seven moves of fix r5 row (5), (a) to (g), and the
 * opt-in moves (h) and (i):
 * (a) `grants` rows added to a drawn definition, naming a later one, with a
 *     drawn level from 1 to 20 or none;
 * (b) a copy of a drawn definition with its rule identity and its own
 *     `grants` rows and `optionOf`, named by a drawn definition's row with
 *     a level beside its row without one (R1's pair, in either row order);
 * (c) class levels;
 * (d) selected options, Archetypes, a racial trait and ordinary picks, each
 *     free or with a Selection naming a prompt or slot of a drawn row whose
 *     definition defines that list at that level, or that slot (C6);
 * (e) stored state on drawn Grants (a note, off, Keep) and a Class Level
 *     recorded on a Selection or a Grant, present or gone;
 * (f) a stored Grant that nothing gives, with or without a Selection naming
 *     a drawn row's prompt (stored directly, as a review did);
 * (g) the stored order;
 * (h) only with `staleGrants`: a stored Grant of (e) whose giver is a row,
 *     stored under a second definition of its rule identity with its own
 *     `grants` rows, or under the first while its giver names the second
 *     (stale-grant-definition-order). Without it, no draw is made for (h).
 * (i) only with `keptGrants`, on draws of its own (seed + 1), so the states
 *     of (a) to (h) are the same with and without it, in the same order: a
 *     kept stored Grant under an absent former giver (i1) or in a racial
 *     replacement cycle (i2) (stale-grant-definition-order fix r2).
 * (j) only with `structureShapes`, on draws of its own (seed + 2), so the
 *     states of (a) to (i) are the same with and without it: one shape of
 *     review rounds 4 and 5 (stale-grant-definition-order fix r5,
 *     `drawStructureShape`).
 * (k) only with `seedShapes`, on draws of its own (seed + 3), so the states
 *     of (a) to (j) are the same with and without it: one shape of review
 *     round 6 (stale-grant-definition-order fix r6, `drawSeedShape`).
 */
export function generateSheetStates({
  seed,
  draws,
  catalog,
  resolve,
  staleGrants = false,
  keptGrants = false,
  structureShapes = false,
  seedShapes = false,
}: {
  seed: number;
  draws: number;
  catalog: readonly CharacterSheetCatalogEntry[];
  resolve: Resolve;
  staleGrants?: boolean;
  keptGrants?: boolean;
  structureShapes?: boolean;
  seedShapes?: boolean;
}): GeneratedState[] {
  const draw = createDraw(seed);
  const keptDraw = keptGrants ? createDraw(seed + 1) : undefined;
  const shapeDraw = structureShapes ? createDraw(seed + 2) : undefined;
  const seedDraw = seedShapes ? createDraw(seed + 3) : undefined;
  const roles = readRoles(catalog);
  const shaped = (generated: GeneratedState): GeneratedState => {
    const state =
      shapeDraw &&
      drawStructureShape(shapeDraw, { roles, state: generated.state });
    return state ? { ...generated, state, structureShape: true } : generated;
  };
  const seeded = (generated: GeneratedState): GeneratedState => {
    const state =
      seedDraw && drawSeedShape(seedDraw, { roles, state: generated.state });
    return state ? { ...generated, state, seedShape: true } : generated;
  };
  return Array.from({ length: draws }, () =>
    generateSheetState(draw, { roles, resolve, staleGrants, keptDraw }),
  ).flatMap((state) => (state ? [seeded(shaped(state))] : []));
}
