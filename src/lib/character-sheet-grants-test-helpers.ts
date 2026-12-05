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
import {
  characterSheetClassFamily,
  normalizeCharacterSheetChoiceName,
} from './character-sheet-archetype-helpers';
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
 * its key's level); any other row from its own key, its definition the one
 * the row that gives it names. A giving row names the Grant's rule identity
 * for its class level: a row without a level where the key takes the
 * giver's level (R1 lets it win), else a row with that level. A Grant whose
 * giver no row is goes to `givenFrom` (a class, a race or an Archetype).
 */
function readGivingRows(
  definitions: Definitions,
  rowAt: RowAt,
  givenFrom?: (key: GrantKey) => Giving | undefined,
) {
  type Row = { definition?: CharacterSheetCatalogEntry; level?: number };
  const rowOf = (id: string): Row | undefined => {
    const entry = rowAt(id);
    if (entry)
      return {
        definition: definitions.get(definitionIdOf(entry) ?? ''),
        level: grantKeyOf(entry)?.classLevel,
      };
    const key = parseGrantKeyId(id, { requireComplete: true });
    const giving = key ? givingRow(key) : undefined;
    if (!key || !giving) return undefined;
    const definition = definitions.get(giving.row.catalogEntryId);
    return { definition, level: key.classLevel };
  };
  function givingRow(key: GrantKey): Giving | undefined {
    const giver = rowOf(key.source);
    if (!giver) return givenFrom?.(key);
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
  return { rowOf, givingRow };
}

/** The rows a class, a race or an Archetype gives at `level`. */
function rowsGivenBy(
  { detail }: CharacterSheetCatalogEntry,
  level: number | undefined,
): readonly GrantsRow[] {
  if (detail?.kind === 'class' && 'featuresByLevel' in detail)
    return (detail.featuresByLevel ?? []).filter(
      (row) => row.classLevel === level,
    );
  if (detail?.kind === 'race' && level === undefined)
    return detail.racialTraits.map((catalogEntryId) => ({ catalogEntryId }));
  if (detail?.kind === 'archetype')
    return detail.adds.filter((row) => row.classLevel === level);
  return [];
}

/**
 * The giving row of a Grant a class (by its family), a race or an Archetype
 * gives: a feature at the key's level, a racial trait, an added feature.
 * Never a levelled `grants` row.
 */
function givenByDefinition(state: CharacterSheetInput) {
  const definitions = definitionsOf(state);
  const familyOf = (definition: CharacterSheetCatalogEntry) =>
    definition.detail?.kind === 'class'
      ? characterSheetClassFamily(definition, state.catalogEntries)
      : definition.ruleIdentity;
  return (key: GrantKey): Giving | undefined => {
    for (const source of state.catalogEntries) {
      if (familyOf(source) !== key.source) continue;
      const row = rowsGivenBy(source, key.classLevel).find(
        ({ catalogEntryId }) =>
          definitions.get(catalogEntryId)?.ruleIdentity === key.entry,
      );
      if (row)
        return { row: { catalogEntryId: row.catalogEntryId }, levelled: false };
    }
    return undefined;
  };
}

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
 * reads the state alone: a stored row from its entry, as stored (Selection
 * or feat slot, Grant Key, definition id), any other row from its key, and
 * the definitions. `ids` (the reported L) are only more candidates.
 */
function buildRowsBelowLevelledRows(
  state: CharacterSheetInput,
  ids: Iterable<string>,
) {
  const rowAt = storedRows(state);
  const definitions = definitionsOf(state);
  const { givingRow } = readGivingRows(
    definitions,
    rowAt,
    givenByDefinition(state),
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
 * (v), as amendments 8 and 9 state it: every row of L is on the sheet and
 * in B, which the test builds from the state alone
 * (`buildRowsBelowLevelledRows`). Of the result it reads the ids reported
 * in L and whether each is a row of it, nothing else. B is not compared
 * with L for equality: a held row of B is outside L.
 */
function expectRowsOfL(
  state: CharacterSheetInput,
  onSheet: ReadonlySet<string>,
  below: ReadonlySet<string>,
) {
  const inB = buildRowsBelowLevelledRows(state, below);
  for (const id of below)
    expect({
      id,
      reached: onSheet.has(id) ? inB.has(id) : 'not on the sheet',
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
  expectRowsOfL(state, new Set(Object.keys(rows.rows)), below);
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

/** A generated state, and whether move (f) stored a Selection on its Grant. */
export type GeneratedState = {
  state: CharacterSheetInput;
  orphanSelection: boolean;
};

/** One state by the seven moves, or none when it drew no class level. */
function generateSheetState(
  draw: Draw,
  roles: Roles,
  resolve: Resolve,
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
  const stored = drawStoredGrants(draw, { drawable, definitions, levelIds });
  const orphan = drawOrphan(draw, { order, drawable, definitions });
  const entries = [...levels, ...linked, ...stored];
  if (orphan) entries.push(orphan.entry);
  return {
    state: {
      characterKind: 'pc',
      entries: shuffle(draw, entries),
      catalogEntries,
    },
    orphanSelection: orphan?.selection === true,
  };
}

/**
 * Sheet states drawn from `catalog` (the unit fixture: classes, a Domains
 * feature the first class gives at 1st level, options, a race and racial
 * traits) by the seven moves of fix r5 row (5):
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
 * (g) the stored order.
 */
export function generateSheetStates({
  seed,
  draws,
  catalog,
  resolve,
}: {
  seed: number;
  draws: number;
  catalog: readonly CharacterSheetCatalogEntry[];
  resolve: Resolve;
}): GeneratedState[] {
  const draw = createDraw(seed);
  const roles = readRoles(catalog);
  return Array.from({ length: draws }, () =>
    generateSheetState(draw, roles, resolve),
  ).flatMap((state) => (state ? [state] : []));
}
