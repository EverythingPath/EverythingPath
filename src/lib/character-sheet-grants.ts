import {
  characterSheetClassFamily,
  normalizeCharacterSheetChoiceName,
} from './character-sheet-archetype-helpers';
export {
  characterSheetClassFamily,
  characterSheetClassTags,
  isUnchainedClass,
  normalizeCharacterSheetChoiceName,
} from './character-sheet-archetype-helpers';
import {
  resolveCharacterSheetArchetypes,
  type ResolvedCharacterSheetArchetypes,
} from './character-sheet-archetypes';
import { isTemporaryEffect } from './character-sheet';
import { racialReplacementDuplicateWarning } from './character-sheet-racial';
import { spellEffectDefaultCasterLevel } from './character-sheet-spell-effects';
import {
  createCatalogSheetEntryState,
  isSelectableCatalogSheetEntryKind,
} from './character-sheet-entries';
import type {
  CharacterSheetCatalogEntry,
  CharacterSheetInput,
  SheetEntry,
  SheetWarning,
} from './character-sheet';

export type GrantKey = { source: string; classLevel?: number; entry: string };
export type SelectionReference =
  | { kind: 'entry'; entryId: string }
  | { kind: 'grant'; grantKey: GrantKey };
export type DormantReason =
  | { kind: 'sourceMissing' }
  | { kind: 'replaced'; byEntryIds: string[] }
  | { kind: 'retired' };
export type ResolvedSheetEntry = {
  entry: SheetEntry;
  origin: 'grant' | 'selection';
  recorded: boolean;
  storedEntryId?: string;
  dormant: boolean;
  counting: boolean;
  reason?: DormantReason;
};

/**
 * #411: a Grant row whose target a Catalog Release retired. The resolver and
 * the server's record of existing Grants share this one test.
 */
export function isRetiredTargetGrant(
  row: Pick<ResolvedSheetEntry, 'origin' | 'entry'>,
  ruleIdentityOf: (catalogEntryId: string) => string | undefined,
  retiredIdentities: ReadonlySet<string>,
) {
  return (
    row.origin === 'grant' &&
    'catalogEntryId' in row.entry &&
    retiredIdentities.has(ruleIdentityOf(row.entry.catalogEntryId) ?? '')
  );
}

export function formatGrantKeyId(key: GrantKey) {
  return `grant:${key.source.length}:${key.source}:${key.classLevel ?? ''}:${key.entry.length}:${key.entry}`;
}

/** Warning subjects may append a field after the canonical Grant id. */
export function parseGrantKeyId(
  id: string,
  { requireComplete = false }: { requireComplete?: boolean } = {},
): GrantKey | null {
  const prefix = /^grant:(\d+):/.exec(id);
  if (!prefix) return null;
  const sourceLength = Number(prefix[1]);
  if (!Number.isSafeInteger(sourceLength)) return null;
  const sourceEnd = prefix[0].length + sourceLength;
  const suffix = /^:(\d*):(\d+):/.exec(id.slice(sourceEnd));
  if (!suffix) return null;
  const entryLength = Number(suffix[2]);
  if (!Number.isSafeInteger(entryLength)) return null;
  const entryStart = sourceEnd + suffix[0].length;
  const end = entryStart + entryLength;
  if (end > id.length || (end < id.length && id[end] !== ':')) return null;
  if (
    requireComplete &&
    (end !== id.length ||
      sourceLength <= 0 ||
      entryLength <= 0 ||
      (suffix[1] && !Number.isSafeInteger(Number(suffix[1]))))
  )
    return null;
  return {
    source: id.slice(prefix[0].length, sourceEnd),
    ...(suffix[1] ? { classLevel: Number(suffix[1]) } : {}),
    entry: id.slice(entryStart, end),
  };
}

export function hasGrantAncestor(id: string, ancestorId: string): boolean {
  let source = id;
  while (source !== ancestorId) {
    const key = parseGrantKeyId(source);
    if (!key) return false;
    source = key.source;
  }
  return true;
}

/** The prompt or Grant source a Selection names, if any. */
function selectionOwner(entry: SheetEntry): string | undefined {
  const selection =
    'selectionSource' in entry ? entry.selectionSource : undefined;
  if (!selection) return undefined;
  if (selection.kind === 'classPrompt') return selection.source;
  const reference =
    selection.kind === 'prompt' ? selection.source : selection.grantedBy;
  return reference.kind === 'grant'
    ? reference.grantKey.source
    : reference.entryId;
}

/** The family of the class whose Class Level an entry was gained at. */
function gainedAtFamily(input: CharacterSheetInput, entry: SheetEntry) {
  const level =
    'gainedAtClassLevel' in entry && entry.gainedAtClassLevel
      ? input.entries.find((row) => row._id === entry.gainedAtClassLevel)
      : undefined;
  const definition =
    level?.kind === 'classLevel' && level.state.classEntryId
      ? input.catalogEntries.find((row) => row._id === level.state.classEntryId)
      : undefined;
  return definition?.detail?.kind === 'class' && 'bab' in definition.detail
    ? characterSheetClassFamily(definition, input.catalogEntries)
    : undefined;
}

/**
 * A Class Level a row names that gives no class: `holderId` is the row
 * naming it, `classLevelId` the level it names, `levelPresent` whether that
 * level is still on the sheet.
 */
type UnreadClassLevel = {
  kind: 'classLevelUnread';
  holderId: string;
  classLevelId: string;
  levelPresent: boolean;
};

/** What an entry records of its class: a class, an unread Class Level, or nothing. */
type RecordedClass =
  | { kind: 'class'; family: string }
  | UnreadClassLevel
  | { kind: 'none' };

/**
 * The walk of `recordedClassFamily`. Where it finds no class, a Class Level
 * that is gone, named by any row the walk passed (read or not), is the
 * answer, before any other (amendment 4, P2).
 */
function readRecordedClass(
  input: CharacterSheetInput,
  entry: SheetEntry,
  families: ReadonlySet<string>,
): RecordedClass {
  const seen = new Set<string>();
  const none = { kind: 'none' } as const;
  let gone: UnreadClassLevel | undefined;
  const unreadLevel = (row: SheetEntry): UnreadClassLevel | undefined => {
    const levelId =
      'gainedAtClassLevel' in row ? row.gainedAtClassLevel : undefined;
    return levelId
      ? {
          kind: 'classLevelUnread',
          holderId: row._id,
          classLevelId: levelId,
          levelPresent: input.entries.some(({ _id }) => _id === levelId),
        }
      : undefined;
  };
  const fromSource = (source: string): RecordedClass => {
    if (families.has(source)) return { kind: 'class', family: source };
    const parsed = parseGrantKeyId(source);
    if (parsed) return fromSource(parsed.source);
    const parent = input.entries.find((row) => row._id === source);
    return parent ? visit(parent) : none;
  };
  const visit = (row: SheetEntry): RecordedClass => {
    if (seen.has(row._id)) return none;
    seen.add(row._id);
    const level = unreadLevel(row);
    if (level && !level.levelPresent) gone ??= level;
    if ('grantKey' in row && row.grantKey)
      return fromSource(row.grantKey.source);
    const owner = selectionOwner(row);
    if (owner) return fromSource(owner);
    const family = gainedAtFamily(input, row);
    return family ? { kind: 'class', family } : (level ?? none);
  };
  const recorded = visit(entry);
  return recorded.kind === 'class' ? recorded : (gone ?? recorded);
}

/**
 * The class an entry belongs to by what it records (data model, "Recorded
 * Spells"): the class granting it, else the class of the prompt or Grant its
 * Selection names, else of the Class Level it was gained at. A Grant or
 * prompt chain counts only when it reaches one of `families`. Granted Spells
 * and an option's levelled Grants share this rule.
 */
export function recordedClassFamily(
  input: CharacterSheetInput,
  entry: SheetEntry,
  families: ReadonlySet<string>,
): string | undefined {
  const recorded = readRecordedClass(input, entry, families);
  return recorded.kind === 'class' ? recorded.family : undefined;
}

function buildGrantedEntry(
  definition: CharacterSheetCatalogEntry,
  grantKey: GrantKey,
  input: CharacterSheetInput,
): SheetEntry | undefined {
  const kind = definition.detail?.kind;
  if (
    !kind ||
    !isSelectableCatalogSheetEntryKind(kind) ||
    kind === 'race' ||
    kind === 'archetype'
  )
    return undefined;
  const casterLevel =
    definition.detail?.kind === 'spellEffect'
      ? spellEffectDefaultCasterLevel(
          definition.detail,
          input.catalogEntries,
          input.resources?.castingTables,
        )
      : undefined;
  return {
    _id: formatGrantKeyId(grantKey),
    active: true,
    catalogEntryId: definition._id,
    grantKey,
    ...createCatalogSheetEntryState({
      kind,
      casterLevel,
      itemMagic:
        definition.detail?.kind === 'item'
          ? definition.detail.magic
          : undefined,
    }),
  };
}

type GrantNode = {
  row: ResolvedSheetEntry;
  sourcePresent: boolean;
  parents: string[];
  replacedBy: string[];
  ancestry: Set<string>;
  projectionExcluded: boolean;
  /** A retired target's Grant the Character didn't have before (#411). */
  retired?: boolean;
  /**
   * The rows that give this Grant, by whether a levelled `grants` row or
   * another link (a row with no level, a race, an Archetype) gives it.
   */
  givenBy?: { levelled: Set<string>; unlevelled: Set<string> };
  /**
   * The classes this Grant belongs to (option-power-grants amendments 1 and
   * 2): the class that gives it, or each class an Archetype adds it to. Set
   * only when that source gives it on this sheet.
   */
  classesOf?: Set<string>;
  /**
   * An option's class while levelled rows are given, fixed from the sheet
   * without them; set only on an option with levelled Grants.
   */
  optionClass?: OptionClass;
};

type GrantGraph = {
  input: CharacterSheetInput;
  /**
   * Amendment 5: `withheld` builds a sheet without any levelled `grants`
   * row; `structure` gives every levelled row with a level from 1 to 20, for
   * reading L; otherwise each option outside L has the class read from the
   * sheet without L, and an option in L none (Q1, Q4(b)).
   */
  levelled: 'withheld' | 'structure' | FixedOptionClasses;
  catalog: Map<string, CharacterSheetCatalogEntry>;
  nodes: Map<string, GrantNode>;
  classCounts: Map<string, number>;
  selectedClasses: Map<string, CharacterSheetCatalogEntry>;
  /**
   * The stored Grants whose definition `decideStoredGrantDefinitions` has
   * decided: a giving row re-points none of them (stale-grant-definition-order).
   */
  decidedGrants?: Set<string>;
  /**
   * grants-any-order, W2: the Grants a giver has linked so far. A recorded
   * Grant follows the definition of the first link only, in the canonical
   * order of its givers.
   */
  linked: Set<string>;
};

function getCatalogRuleIdentity(graph: GrantGraph, id: string) {
  return graph.catalog.get(id)?.ruleIdentity ?? id;
}

function getClassFamily(
  graph: GrantGraph,
  definition: CharacterSheetCatalogEntry,
) {
  return characterSheetClassFamily(definition, graph.input.catalogEntries);
}

function getFeatureName(definition: CharacterSheetCatalogEntry | undefined) {
  return definition?.name
    ? normalizeCharacterSheetChoiceName(definition.name)
    : undefined;
}

function buildGrantGraph(
  input: CharacterSheetInput,
  levelled: GrantGraph['levelled'],
): GrantGraph {
  const catalog = new Map(
    input.catalogEntries.map((entry) => [entry._id, entry]),
  );
  const nodes = new Map<string, GrantNode>();
  for (const entry of input.entries) {
    const grantKey = 'grantKey' in entry ? entry.grantKey : undefined;
    const id = grantKey ? formatGrantKeyId(grantKey) : entry._id;
    nodes.set(id, {
      row: {
        entry: { ...entry, _id: id },
        origin: grantKey ? 'grant' : 'selection',
        recorded: true,
        storedEntryId: entry._id,
        dormant: false,
        counting: false,
      },
      sourcePresent: !grantKey,
      parents: [],
      replacedBy: [],
      ancestry: new Set(
        'catalogEntryId' in entry
          ? [
              catalog.get(entry.catalogEntryId)?.ruleIdentity ??
                entry.catalogEntryId,
            ]
          : [],
      ),
      projectionExcluded: false,
    });
  }
  return {
    input,
    levelled,
    catalog,
    nodes,
    classCounts: new Map(),
    selectedClasses: new Map(),
    linked: new Set(),
  };
}

function getClassFeatureRuleIdentity(
  graph: GrantGraph,
  source: CharacterSheetCatalogEntry,
  definition: CharacterSheetCatalogEntry,
  classLevel: number,
) {
  const { catalog } = graph;
  if (
    source.detail?.kind !== 'class' ||
    !('counterpartOf' in source.detail) ||
    !source.detail.counterpartOf
  )
    return definition.ruleIdentity;
  const original = catalog.get(source.detail.counterpartOf);
  const features =
    original?.detail?.kind === 'class' && 'featuresByLevel' in original.detail
      ? original.detail.featuresByLevel
      : [];
  const match = features?.find(
    (feature) =>
      feature.classLevel === classLevel &&
      getFeatureName(catalog.get(feature.catalogEntryId)) !== undefined &&
      getFeatureName(catalog.get(feature.catalogEntryId)) ===
        getFeatureName(definition),
  );
  return match
    ? getCatalogRuleIdentity(graph, match.catalogEntryId)
    : definition.ruleIdentity;
}

/**
 * Whether a node is a stored Grant (a stored row with a Grant Key) without
 * `catalogOverride`: the Grant whose definition S1 decides.
 */
function isStoredGrantWithoutOverride({ row }: GrantNode) {
  const entry = row.entry;
  return (
    row.recorded &&
    'grantKey' in entry &&
    entry.grantKey !== undefined &&
    'catalogEntryId' in entry &&
    !('catalogOverride' in entry && entry.catalogOverride)
  );
}

function addGrantNode(
  graph: GrantGraph,
  {
    source,
    catalogEntryId,
    classLevel,
    parentId,
    canonicalEntry,
    levelled = false,
  }: {
    source: CharacterSheetCatalogEntry;
    catalogEntryId: string;
    classLevel?: number;
    parentId?: string;
    canonicalEntry?: string;
    /** Whether a levelled `grants` row of the parent gives it. */
    levelled?: boolean;
  },
) {
  const { catalog, nodes } = graph;
  const definition = catalog.get(catalogEntryId);
  if (!definition) return;
  const parentNode = parentId ? nodes.get(parentId) : undefined;
  if (parentNode?.ancestry.has(definition.ruleIdentity)) return;
  const key = {
    source:
      source.detail?.kind === 'class'
        ? getClassFamily(graph, source)
        : source.ruleIdentity,
    ...(classLevel === undefined ? {} : { classLevel }),
    entry: canonicalEntry ?? definition.ruleIdentity,
  };
  const grantId = formatGrantKeyId(key);
  let node = nodes.get(grantId);
  if (!node) {
    const entry = buildGrantedEntry(definition, key, graph.input);
    if (!entry) return;
    node = {
      row: {
        entry,
        origin: 'grant',
        recorded: false,
        dormant: false,
        counting: false,
      },
      sourcePresent: false,
      parents: [],
      replacedBy: [],
      ancestry: new Set([
        ...(parentNode?.ancestry ?? []),
        definition.ruleIdentity,
      ]),
      projectionExcluded: false,
    };
    nodes.set(grantId, node);
  }
  if (parentNode)
    node.ancestry = new Set([...parentNode.ancestry, definition.ruleIdentity]);
  const firstLink = !graph.linked.has(grantId);
  graph.linked.add(grantId);
  if (
    firstLink &&
    !graph.decidedGrants?.has(grantId) &&
    node.row.recorded &&
    'catalogEntryId' in node.row.entry &&
    !('catalogOverride' in node.row.entry && node.row.entry.catalogOverride)
  )
    node.row.entry = { ...node.row.entry, catalogEntryId: definition._id };
  if (parentId) {
    if (!node.parents.includes(parentId)) node.parents.push(parentId);
    node.givenBy ??= { levelled: new Set(), unlevelled: new Set() };
    node.givenBy[levelled ? 'levelled' : 'unlevelled'].add(parentId);
  } else node.sourcePresent = true;
  return node;
}

function addClassGrants(graph: GrantGraph) {
  const { input, catalog, classCounts, selectedClasses } = graph;
  for (const row of input.entries
    .filter((entry) => entry.kind === 'classLevel')
    .sort((a, b) => a.state.position - b.state.position)) {
    const definition = catalog.get(row.state.classEntryId ?? '');
    if (definition?.detail?.kind !== 'class') continue;
    const count = (classCounts.get(getClassFamily(graph, definition)) ?? 0) + 1;
    classCounts.set(getClassFamily(graph, definition), count);
    selectedClasses.set(definition._id, definition);
    const features =
      'featuresByLevel' in definition.detail
        ? (definition.detail.featuresByLevel ?? [])
        : [];
    for (const feature of features) {
      if (feature.classLevel === count)
        addClassFeatureGrant(graph, {
          definition,
          catalogEntryId: feature.catalogEntryId,
          count,
        });
    }
  }
}

function addClassOf(node: GrantNode, family: string) {
  node.classesOf = new Set([...(node.classesOf ?? []), family]);
}

/** A class's Grant of one of its features, which belongs to that class. */
function addClassFeatureGrant(
  graph: GrantGraph,
  {
    definition,
    catalogEntryId,
    count,
  }: {
    definition: CharacterSheetCatalogEntry;
    catalogEntryId: string;
    count: number;
  },
) {
  const featureDefinition = graph.catalog.get(catalogEntryId);
  if (!featureDefinition) return;
  const node = addGrantNode(graph, {
    source: definition,
    catalogEntryId,
    classLevel: count,
    canonicalEntry: getClassFeatureRuleIdentity(
      graph,
      definition,
      featureDefinition,
      count,
    ),
  });
  if (node) addClassOf(node, getClassFamily(graph, definition));
}

/** Orders tuples of strings and numbers, element by element. */
function compareTuples(
  left: readonly (string | number)[],
  right: readonly (string | number)[],
) {
  for (const [index, value] of left.entries()) {
    const other = right[index];
    if (other === undefined) return 1;
    if (value !== other) return value < other ? -1 : 1;
  }
  return left.length < right.length ? -1 : 0;
}

/**
 * grants-any-order, W2 (ruling 3, B): the canonical order of the entries
 * supplying seeded Grants: an active one before an inactive one (an
 * inactive source counts as absent), then by durable rule identity, then
 * by definition id, then by row id; never by stored order.
 */
function supplierOrder(supplier: {
  active: boolean;
  ruleIdentity: string;
  catalogEntryId: string;
  entryId: string;
}) {
  return [
    supplier.active ? 0 : 1,
    supplier.ruleIdentity,
    supplier.catalogEntryId,
    supplier.entryId,
  ];
}

function addRaceGrants(graph: GrantGraph) {
  const { catalog, nodes } = graph;
  const races = [...nodes.values()].flatMap((node) => {
    const entry = node.row.entry;
    if (entry.kind !== 'race') return [];
    const definition = catalog.get(entry.catalogEntryId);
    if (definition?.detail?.kind !== 'race') return [];
    const order = supplierOrder({
      active: entry.active,
      ruleIdentity: definition.ruleIdentity,
      catalogEntryId: definition._id,
      entryId: entry._id,
    });
    return [{ entry, definition, detail: definition.detail, order }];
  });
  races.sort((left, right) => compareTuples(left.order, right.order));
  for (const { entry, definition, detail } of races) {
    for (const id of detail.racialTraits)
      addGrantNode(graph, {
        source: definition,
        catalogEntryId: id,
        parentId: entry._id,
      });
  }
}

function applyArchetypeReplacements({
  graph,
  archetypes,
}: {
  graph: GrantGraph;
  archetypes: ResolvedCharacterSheetArchetypes;
}) {
  for (const node of graph.nodes.values())
    if (node.row.origin === 'selection' && node.row.entry.kind === 'archetype')
      node.sourcePresent = false;
  const processedSelections = new Set<string>();
  // Ruling 3, B across class groups: one canonical order over every class's
  // suppliers, the class's identity last, never the stored order of the
  // Class Levels.
  const suppliers = archetypes.classes
    .flatMap((classEffects) =>
      classEffects.archetypes.map((archetype) => ({
        classEffects,
        archetype,
        order: [...supplierOrder(archetype), classEffects.classIdentity],
      })),
    )
    .sort((left, right) => compareTuples(left.order, right.order));
  for (const { classEffects, archetype } of suppliers) {
    const count = graph.classCounts.get(classEffects.classIdentity) ?? 0;
    if (!archetype.applicable) continue;
    const node = graph.nodes.get(archetype.entryId);
    const definition = graph.catalog.get(archetype.catalogEntryId);
    if (!node || !definition) continue;
    node.sourcePresent = true;
    const selectionKey = JSON.stringify([
      classEffects.classIdentity,
      archetype.entryId,
    ]);
    if (!processedSelections.has(selectionKey))
      for (const added of archetype.additions) {
        const node =
          added.classLevel <= count &&
          addGrantNode(graph, {
            source: definition,
            catalogEntryId: added.catalogEntryId,
            classLevel: added.classLevel,
            parentId: archetype.entryId,
          });
        if (node) addClassOf(node, classEffects.classIdentity);
      }
    processedSelections.add(selectionKey);
    for (const replaced of graph.nodes.values()) {
      const entry = replaced.row.entry;
      const key = 'grantKey' in entry ? entry.grantKey : undefined;
      if (
        key?.source !== classEffects.classIdentity ||
        !('catalogEntryId' in entry)
      )
        continue;
      if (
        archetype.replacements.some(
          (replacement) =>
            replacement.classLevel === key.classLevel &&
            getCatalogRuleIdentity(graph, replacement.catalogEntryId) ===
              getCatalogRuleIdentity(graph, entry.catalogEntryId),
        )
      )
        if (!replaced.replacedBy.includes(archetype.entryId))
          replaced.replacedBy.push(archetype.entryId);
    }
  }
}

function getGrantAncestry(
  graph: GrantGraph,
  id: string,
  visited = new Set<string>(),
): Set<string> {
  const node = graph.nodes.get(id);
  if (!node || visited.has(id)) return new Set();
  visited.add(id);
  const parent =
    'grantKey' in node.row.entry ? node.row.entry.grantKey?.source : undefined;
  return new Set([
    ...node.ancestry,
    ...(parent ? getGrantAncestry(graph, parent, visited) : []),
  ]);
}

/** Whether a `grants` row's level is a whole number from 1 to 20. */
function isGrantClassLevel(classLevel: number) {
  return Number.isInteger(classLevel) && classLevel >= 1 && classLevel <= 20;
}

/**
 * #411: whether a Grant is of a retired target the Character didn't have
 * before. The test reads the sheet's retired facts once.
 */
function newRetiredGrantTest(graph: GrantGraph) {
  const retiredIdentities = new Set(graph.input.retired?.ruleIdentities);
  const retainedGrantIds = new Set(graph.input.retired?.retainedGrantIds);
  return ({ row }: GrantNode) =>
    isRetiredTargetGrant(
      row,
      (id) => graph.catalog.get(id)?.ruleIdentity,
      retiredIdentities,
    ) && !retainedGrantIds.has(row.entry._id);
}

/** The rule identities a Grant gives: its Grant Key's entry and its definition's. */
function grantedIdentities(graph: GrantGraph, entry: SheetEntry) {
  return 'catalogEntryId' in entry
    ? [
        ...('grantKey' in entry && entry.grantKey
          ? [entry.grantKey.entry]
          : []),
        getCatalogRuleIdentity(graph, entry.catalogEntryId),
      ]
    : [];
}

/**
 * Why an option's class is not found: none or several offer it, a Class
 * Level, or it is below a levelled row and has no class, whatever its row
 * records (amendment 5, Q4(b)).
 */
type UnresolvedOptionClass =
  | { kind: 'offeredBy'; families: string[] }
  | UnreadClassLevel
  | { kind: 'belowLevelledRow' };
type OptionClass = { kind: 'class'; family: string } | UnresolvedOptionClass;

/**
 * Whether a Grant counts on a resolved sheet, or would count there if no
 * Archetype replaced it (amendment 5, step 2 restated): a Grant also
 * retired, off, without its source or outside the projection does not.
 */
function countsUnlessReplaced({ row, projectionExcluded, retired }: GrantNode) {
  return (
    row.counting ||
    (row.reason?.kind === 'replaced' &&
      row.entry.active &&
      !projectionExcluded &&
      retired !== true)
  );
}

/**
 * Amendment 4, step 2: a class is a candidate when a Grant of a feature the
 * option names in `optionOf` belongs to it on the resolved sheet and counts
 * there, or would count there if no Archetype replaced it. Reads finished
 * rows only.
 */
function candidateFamilies(graph: GrantGraph, optionOf: readonly string[]) {
  const wanted = new Set(optionOf);
  const families = new Set<string>();
  for (const node of graph.nodes.values()) {
    const { row } = node;
    const names = countsUnlessReplaced(node);
    if (
      node.classesOf &&
      names &&
      grantedIdentities(graph, row.entry).some((identity) =>
        wanted.has(identity),
      )
    )
      for (const family of node.classesOf) families.add(family);
  }
  return [...families].sort();
}

const rageDomain = 'pf1/8aFTPx0YF8gKMOYN';
const cleric = 'pf1/SjFqQceVeVBzBwgn';
const inquisitor = 'pf1/Fv3FbmXptuDRiL5y';

function isRageDomainClass(option: OptionClass | undefined) {
  return (
    option?.kind === 'class' &&
    (option.family === cleric || option.family === inquisitor)
  );
}

// APG Inquisitor, Domain. The two classes must share one domain, which
// can be another choice. Both class levels count towards the active Rage power.
function rageDomainLevels(
  graph: GrantGraph,
  classes: ReadonlyMap<string, OptionClass>,
) {
  const levels = (family: string) => graph.classCounts.get(family) ?? 0;
  for (const [id, option] of classes) {
    const row = graph.nodes.get(id)?.row;
    if (
      isRageDomainClass(option) &&
      row?.counting &&
      'catalogEntryId' in row.entry &&
      graph.catalog.get(row.entry.catalogEntryId)?.ruleIdentity === rageDomain
    )
      return { cleric: levels(cleric), inquisitor: levels(inquisitor) };
  }
  return { cleric: 0, inquisitor: 0 };
}

/**
 * The class whose levels an option's levelled Grants follow (root decision
 * 2026-12-05, point 2, amendments 1, 2 and 4), read from a resolved sheet
 * without levelled rows: what its row records (`readRecordedClass`), else
 * the one candidate class (`candidateFamilies`).
 */
function readOptionClass(
  graph: GrantGraph,
  {
    entry,
    definition,
  }: { entry: SheetEntry; definition: CharacterSheetCatalogEntry },
): OptionClass {
  const classFamilies = new Set(graph.classCounts.keys());
  const recorded = readRecordedClass(graph.input, entry, classFamilies);
  if (recorded.kind !== 'none') return recorded;
  const families = candidateFamilies(
    graph,
    definition.detail?.kind === 'classFeature'
      ? [
          ...(definition.detail.optionOf ?? []),
          ...(definition.ruleIdentity === rageDomain
            ? ['pf1/dMtxCqoMLtD9nEjU']
            : []),
        ]
      : [],
  );
  const [family] = families;
  return families.length === 1 && family
    ? { kind: 'class', family }
    : { kind: 'offeredBy', families };
}

/** Whether a definition has a `grants` row with a class level. */
function hasLevelledGrants(definition: CharacterSheetCatalogEntry) {
  return (definition.grants ?? []).some(
    ({ classLevel }) => classLevel !== undefined,
  );
}

/** Each option's class on a sheet resolved without levelled rows, by row id. */
function readOptionClasses(graph: GrantGraph) {
  const classes = new Map<string, OptionClass>();
  for (const { row } of graph.nodes.values()) {
    const entry = row.entry;
    const definition =
      'catalogEntryId' in entry
        ? graph.catalog.get(entry.catalogEntryId)
        : undefined;
    if (definition && hasLevelledGrants(definition))
      classes.set(entry._id, readOptionClass(graph, { entry, definition }));
  }
  return classes;
}

/** The options' classes read from the sheet without L, and L itself. */
type FixedOptionClasses = {
  rageLevels: ReturnType<typeof rageDomainLevels>;
  classes: ReadonlyMap<string, OptionClass>;
  below: ReadonlySet<string>;
};

/**
 * An option's class while levelled rows are given: none for an option in L
 * (amendment 5, Q4(b)), else the one read from the sheet without L (Q1).
 */
function fixedOptionClass(
  { classes, below }: FixedOptionClasses,
  id: string,
): OptionClass {
  return (
    (below.has(id) ? undefined : classes.get(id)) ?? {
      kind: 'belowLevelledRow',
    }
  );
}

/**
 * Sets an option's fixed class on its node while the graph gives levelled
 * rows by class, and returns it.
 */
function assignOptionClass(
  graph: GrantGraph,
  {
    node,
    definition,
  }: { node: GrantNode; definition: CharacterSheetCatalogEntry },
) {
  const { levelled } = graph;
  if (typeof levelled === 'string' || !hasLevelledGrants(definition))
    return undefined;
  node.optionClass = fixedOptionClass(levelled, node.row.entry._id);
  return node.optionClass;
}

/**
 * The level a node's levelled rows are given up to: every valid level in
 * the structure, none while they are withheld, else its class's count.
 */
function levelledRowsReach(
  graph: GrantGraph,
  optionClass: OptionClass | undefined,
  definition: CharacterSheetCatalogEntry,
) {
  if (graph.levelled === 'structure') return 20;
  if (graph.levelled === 'withheld') return 0;
  if (definition.ruleIdentity === rageDomain) {
    const { rageLevels } = graph.levelled;
    return isRageDomainClass(optionClass)
      ? rageLevels.cleric + rageLevels.inquisitor
      : 0;
  }
  return optionClass?.kind === 'class'
    ? (graph.classCounts.get(optionClass.family) ?? 0)
    : 0;
}

/** Whether a `grants` row is given: with no level, or a level reached. */
const isGivenGrantsRow = (classLevel: number | undefined, reach: number) =>
  classLevel === undefined ||
  (isGrantClassLevel(classLevel) && classLevel <= reach);

/**
 * Amendment 6, R1: the `grants` rows of a definition that are read, in
 * every step. A row with a level that names the Grant Key of a row without
 * one (the level the rows without a level take, and one rule identity)
 * adds nothing: that Grant is the row without a level.
 */
function readGrantsRows(
  graph: GrantGraph,
  definition: CharacterSheetCatalogEntry,
  inheritedLevel: number | undefined,
) {
  const rows = definition.grants ?? [];
  const identityOf = ({ catalogEntryId }: { catalogEntryId: string }) =>
    graph.catalog.get(catalogEntryId)?.ruleIdentity;
  const unlevelled = new Set(
    rows.filter(({ classLevel }) => classLevel === undefined).map(identityOf),
  );
  const sharesKey = (row: (typeof rows)[number]) => {
    const identity = identityOf(row);
    return identity !== undefined && unlevelled.has(identity);
  };
  return rows.filter(
    (row) =>
      row.classLevel === undefined ||
      row.classLevel !== inheritedLevel ||
      !sharesKey(row),
  );
}

/** How many Grant Keys an id's chain of sources has: none for a Selection. */
function grantKeyDepth(id: string) {
  let depth = 0;
  for (let key = parseGrantKeyId(id); key; key = parseGrantKeyId(key.source))
    depth += 1;
  return depth;
}

/**
 * grants-any-order, W1: the graph's nodes by Grant Key depth, shallowest
 * first, in the graph's order within a depth. A node is visited after every
 * node its Grant Key's chain names, whatever the order of the stored rows,
 * so its ancestry covers the whole chain and its giver has linked it (and
 * re-pointed it, W2) before its visit. A node the walk adds is one deeper
 * than the node that adds it, so a later pass visits it.
 */
function* nodesByGrantKeyDepth(nodes: Map<string, GrantNode>) {
  const depths = new Map<string, number>();
  const depthOf = (id: string) => {
    const depth = depths.get(id) ?? grantKeyDepth(id);
    depths.set(id, depth);
    return depth;
  };
  for (let depth = 0, deeper = true; deeper; depth += 1) {
    deeper = false;
    for (const [id, node] of nodes) {
      const nodeDepth = depthOf(id);
      if (nodeDepth === depth) yield node;
      else if (nodeDepth > depth) deeper = true;
    }
  }
}

/**
 * Each `grants` row's Grant: a row without a level always; a levelled row,
 * when its level is a whole number from 1 to 20, in the structure always,
 * and otherwise only while the option's fixed class has reached that level.
 * Which rows are read, `readGrantsRows` decides. The walk visits by Grant
 * Key depth (`nodesByGrantKeyDepth`).
 */
function addNestedGrants(graph: GrantGraph) {
  const { catalog } = graph;
  for (const node of nodesByGrantKeyDepth(graph.nodes)) {
    const entry = node.row.entry;
    if (!('catalogEntryId' in entry)) continue;
    const definition = catalog.get(entry.catalogEntryId);
    if (!definition) continue;
    node.ancestry = getGrantAncestry(graph, entry._id);
    const optionClass = assignOptionClass(graph, { node, definition });
    const reach = levelledRowsReach(graph, optionClass, definition);
    const inheritedLevel =
      'grantKey' in entry ? entry.grantKey?.classLevel : undefined;
    for (const child of readGrantsRows(graph, definition, inheritedLevel))
      if (isGivenGrantsRow(child.classLevel, reach))
        addGrantNode(graph, {
          source: { ...definition, ruleIdentity: entry._id },
          catalogEntryId: child.catalogEntryId,
          classLevel: child.classLevel ?? inheritedLevel,
          parentId: entry._id,
          levelled: child.classLevel !== undefined,
        });
  }
}

/**
 * stale-grant-definition-order, S1 to S3 with D1, decided before the walk
 * (`addNestedGrants`) from the stored rows, the sheet's sources (its
 * Selections and the Grants of its classes, race and Archetypes, already in
 * the graph) and the definitions alone. Working down from each Grant Key's
 * source, a stored Grant without `catalogOverride` is read under the
 * definition its source's first `grants` row giving that Key names (S1,
 * D1). A levelled row with a level from 1 to 20 gives its Grant whatever
 * level the class has reached (amendment 2, as the structure reads it); below
 * that level the Grant is dormant under the row's definition. One with
 * `catalogOverride` keeps its own (S2).
 *
 * Amendments 3 and 4: a giver's rows are read only when the giver is
 * decided (`readSelectionDecision`, `readSeededDecision`,
 * `readGivenDecision`): a Selection; a Grant the seeding gives of a source
 * one entry supplies, counted per source across its seeded Grants by the
 * seeding's own record (`readSharedSources`: `sourcePresent` for a class's,
 * the `parents` `addRaceGrants` and `applyArchetypeReplacements` add for a
 * race's or an applying Archetype's); or a Grant decided here through its
 * decided giver. A row whose definition's rule identity is already in the
 * giver's ancestry gives nothing, the walk's own rule (`addGrantNode`:
 * `parentNode?.ancestry.has`), on the ancestry the walk forms from each
 * definition's rule identity. Every other Grant, one nothing gives (S3)
 * included, and every Grant below it, is undecided: it keeps its row and
 * walks as the base does.
 *
 * Precondition: a stored Grant's stored definition is in the catalog; the
 * sheet loader refuses a character whose required definition is missing
 * (`convex/lib/catalogCopies.ts`, `readReferencedCatalogDefinitions`).
 *
 * Why S1 adds no order dependence: neither the rows' order nor the walk is
 * read here, so a state S and its twin N(S) (each decided Grant stored under
 * the definition decided for it) reach the walk as the same graph, and the
 * walk, the base's, re-points no decided Grant after this (`decidedGrants`).
 * The sheet of S is the sheet of N(S) in every order, and the walk reads
 * one sheet in every order of the stored rows (grants-any-order: W1, W2, R
 * and E, with F in `removeSelfDefeatingReplacements`).
 */
function decideStoredGrantDefinitions(graph: GrantGraph) {
  const sharedSources = readSharedSources(graph);
  const decided = new Map<string, Decision | null>();
  /** How a node or Grant Key id is decided; null where it is undecided. */
  const decisionOf = (id: string): Decision | null => {
    if (!decided.has(id)) decided.set(id, decide(id));
    return decided.get(id) ?? null;
  };
  const decide = (id: string): Decision | null => {
    const node = graph.nodes.get(id);
    const key = parseGrantKeyId(id, { requireComplete: true });
    if (!key) return node ? readSelectionDecision(node) : null;
    if (node && isSeededGrant(node))
      return sharedSources.has(key.source) ? null : readSeededDecision(node);
    const giver = decisionOf(key.source);
    return giver && readGivenDecision(graph, { giver, key, id, node });
  };
  graph.decidedGrants = new Set();
  for (const [id, node] of graph.nodes) {
    const entry = node.row.entry;
    if (!isStoredGrantWithoutOverride(node) || isSeededGrant(node)) continue;
    const catalogEntryId = decisionOf(id)?.definition;
    if (!catalogEntryId || !('catalogEntryId' in entry)) continue;
    node.row.entry = { ...entry, catalogEntryId };
    graph.decidedGrants.add(id);
  }
}

/**
 * A decided giver: the definition its rows are read under, and its
 * ancestry as the walk forms it (each definition's rule identity).
 */
type Decision = { definition: string | null; ancestry: Set<string> };

/** A Selection is decided, under its own definition. */
function readSelectionDecision(node: GrantNode): Decision | null {
  return node.row.origin === 'selection'
    ? { definition: heldDefinition(node), ancestry: node.ancestry }
    : null;
}

/**
 * Whether the seeding gave a Grant before the walk: a class's
 * (`addClassFeatureGrant`, with no parent, sets `sourcePresent`), or a
 * race's or an applying Archetype's (`addRaceGrants`,
 * `applyArchetypeReplacements`, which add the supplying Selection to
 * `parents`).
 */
function isSeededGrant(node: GrantNode) {
  return (
    node.row.origin === 'grant' &&
    (node.sourcePresent || node.parents.length > 0)
  );
}

/**
 * The Grant Key sources two or more entries supply (amendment 3 decision 2,
 * counted per source): across every seeded Grant of a source, the entries
 * the seeding records as supplying it, the class itself for a class's
 * (`sourcePresent`) and the Selections in `parents` for a race's or an
 * applying Archetype's. No Grant of such a source is decided, nor anything
 * below it.
 */
function readSharedSources(graph: GrantGraph) {
  const suppliers = new Map<string, Set<string>>();
  for (const [id, node] of graph.nodes) {
    const source = parseGrantKeyId(id, { requireComplete: true })?.source;
    if (!source || !isSeededGrant(node)) continue;
    const entries = suppliers.get(source) ?? new Set<string>();
    if (node.sourcePresent) entries.add(source);
    for (const parentId of node.parents) entries.add(parentId);
    suppliers.set(source, entries);
  }
  return new Set(
    [...suppliers].flatMap(([source, entries]) =>
      entries.size > 1 ? [source] : [],
    ),
  );
}

/**
 * A seeded Grant of a source one entry supplies is decided, under the
 * definition it holds after the seeding (its `catalogOverride`'s, if any).
 */
function readSeededDecision(node: GrantNode): Decision {
  return { definition: heldDefinition(node), ancestry: node.ancestry };
}

/**
 * A Grant its decided giver's first `grants` row gives (D1), unless the
 * row's rule identity is already in the giver's ancestry, is decided: under
 * that row's definition, or its own `catalogOverride` (S2). None gives it
 * (S3): undecided.
 */
function readGivenDecision(
  graph: GrantGraph,
  {
    giver,
    key,
    id,
    node,
  }: { giver: Decision; key: GrantKey; id: string; node?: GrantNode },
): Decision | null {
  const giverDefinition = graph.catalog.get(giver.definition ?? '');
  const definition =
    giverDefinition &&
    readFirstGivingRow(graph, {
      giver: giverDefinition,
      source: key.source,
      id,
    });
  if (!definition || giver.ancestry.has(definition.ruleIdentity)) return null;
  if (!node && !buildGrantedEntry(definition, key, graph.input)) return null;
  const override = node && !isStoredGrantWithoutOverride(node);
  return {
    definition: override ? heldDefinition(node) : definition._id,
    ancestry: new Set([...giver.ancestry, definition.ruleIdentity]),
  };
}

/**
 * The definition the first `grants` row of `giver` (the definition of the
 * row `source`) that gives the Grant Key `id` names (D1), if any.
 */
function readFirstGivingRow(
  graph: GrantGraph,
  {
    giver,
    source,
    id,
  }: { giver: CharacterSheetCatalogEntry; source: string; id: string },
) {
  const inheritedLevel = parseGrantKeyId(source)?.classLevel;
  const row = readGrantsRows(graph, giver, inheritedLevel).find(
    (row) =>
      readGivenKeyId(graph, { giver, source, row, inheritedLevel }) === id,
  );
  return row && graph.catalog.get(row.catalogEntryId);
}

/** The definition a node's row is held under, if it has one. */
function heldDefinition({ row }: GrantNode) {
  return 'catalogEntryId' in row.entry ? row.entry.catalogEntryId : null;
}

/**
 * The Grant Key id a `grants` row of `giver` (the definition of the row
 * `source`) gives, as the walk forms it, a levelled row with a level from 1
 * to 20 whatever the class has reached; none for a row that gives nothing.
 */
function readGivenKeyId(
  graph: GrantGraph,
  {
    giver,
    source,
    row,
    inheritedLevel,
  }: {
    giver: CharacterSheetCatalogEntry;
    source: string;
    row: { catalogEntryId: string; classLevel?: number };
    inheritedLevel: number | undefined;
  },
) {
  const definition = graph.catalog.get(row.catalogEntryId);
  if (!definition || !isGivenGrantsRow(row.classLevel, 20)) return undefined;
  const classLevel = row.classLevel ?? inheritedLevel;
  return formatGrantKeyId({
    source:
      giver.detail?.kind === 'class'
        ? getClassFamily(graph, { ...giver, ruleIdentity: source })
        : source,
    ...(classLevel === undefined ? {} : { classLevel }),
    entry: definition.ruleIdentity,
  });
}

function collectEquivalenceParents(
  graph: GrantGraph,
  candidateId: string,
  eligibleIdentities: readonly string[],
) {
  return [...graph.nodes.values()].flatMap(({ row }): string[] => {
    const entry = row.entry;
    if (entry._id === candidateId) return [];
    const catalogId =
      'catalogEntryId' in entry
        ? entry.catalogEntryId
        : entry.kind === 'classLevel'
          ? entry.state.classEntryId
          : undefined;
    const equivalent = catalogId
      ? graph.catalog.get(catalogId)?.countsAsRaces
      : undefined;
    const choice = 'choice' in entry.state ? entry.state.choice : undefined;
    const identities =
      equivalent && 'oneOf' in equivalent
        ? choice && equivalent.oneOf.includes(choice)
          ? [choice]
          : []
        : (equivalent ?? []);
    return identities.some((identity) => eligibleIdentities.includes(identity))
      ? [entry._id]
      : [];
  });
}

function collectAllowedRaceParents(
  graph: GrantGraph,
  eligibleIdentities: readonly string[],
) {
  return [...graph.nodes.values()].flatMap(({ row }): string[] => {
    const entry = row.entry;
    if (entry.kind !== 'race') return [];
    const race = graph.catalog.get(entry.catalogEntryId);
    return eligibleIdentities.includes(
      race?.ruleIdentity ?? entry.catalogEntryId,
    ) ||
      (race?.detail?.kind === 'race' &&
        race.detail.allowedAlternateRaces?.some((identity) =>
          eligibleIdentities.includes(identity),
        ))
      ? [entry._id]
      : [];
  });
}

function matchesReplacement(
  graph: GrantGraph,
  replaced: GrantNode,
  replacementIds: readonly string[],
) {
  const entry = replaced.row.entry;
  if (
    replaced.row.origin !== 'grant' ||
    !('catalogEntryId' in entry) ||
    !('grantKey' in entry) ||
    !entry.grantKey
  )
    return false;
  const source = entry.grantKey.source;
  const raceSource = [...graph.nodes.values()].some(
    ({ row }) =>
      row.entry.kind === 'race' &&
      getCatalogRuleIdentity(graph, row.entry.catalogEntryId) === source,
  );
  // The importer/curation resolves replacement names. Runtime uses identities,
  // including a Catalog Copy's preserved identity, without guessing across races.
  return (
    raceSource &&
    replacementIds.some(
      (id) =>
        getCatalogRuleIdentity(graph, id) ===
        getCatalogRuleIdentity(graph, entry.catalogEntryId),
    )
  );
}

function applyRacialTraitReplacements(graph: GrantGraph) {
  const { catalog, nodes } = graph;
  for (const node of nodes.values()) {
    const entry = node.row.entry;
    if (node.row.origin !== 'selection' || entry.kind !== 'racialTrait')
      continue;
    const detail = catalog.get(entry.catalogEntryId)?.detail;
    if (detail?.kind !== 'racialTrait') continue;
    node.sourcePresent = false;
    const eligibleIdentities = detail.raceEntryIds.map((id) =>
      getCatalogRuleIdentity(graph, id),
    );
    node.parents = [
      ...collectAllowedRaceParents(graph, eligibleIdentities),
      ...collectEquivalenceParents(graph, entry._id, eligibleIdentities),
    ];
    for (const replaced of nodes.values()) {
      if (
        matchesReplacement(
          graph,
          replaced,
          entry.state.replaces ?? detail.replaces,
        )
      )
        replaced.replacedBy.push(entry._id);
    }
  }
  function dependsOn(
    sourceId: string,
    candidateId: string,
    visited = new Set<string>(),
  ): boolean {
    if (sourceId === candidateId) return true;
    if (visited.has(sourceId)) return false;
    visited.add(sourceId);
    const source = nodes.get(sourceId);
    if (
      source?.row.entry.active &&
      'kept' in source.row.entry &&
      source.row.entry.kept
    )
      return false;
    return [...(source?.parents ?? []), ...(source?.replacedBy ?? [])].some(
      (id) => dependsOn(id, candidateId, visited),
    );
  }
  // An alternate cannot grant, preserve, or replace the equivalence it needs
  // to make itself eligible. Removing those edges keeps evaluation acyclic.
  const eligibleParents = new Map(
    [...nodes.values()]
      .filter(
        (node) =>
          node.row.origin === 'selection' &&
          node.row.entry.kind === 'racialTrait',
      )
      .map((node) => [
        node.row.entry._id,
        node.parents.filter((id) => !dependsOn(id, node.row.entry._id)),
      ]),
  );
  for (const [id, parents] of eligibleParents) {
    const node = nodes.get(id);
    if (node) node.parents = parents;
  }
}

/**
 * grants-any-order, F (ruling 3, reading (a)): a replacer does not replace
 * a row it needs, the rule `applyRacialTraitReplacements` has for an
 * alternate's eligibility, extended: an Archetype picked through a prompt
 * of a feature does not replace that feature. A row needs what its counting
 * cannot do without: the owner of its prompt or slot, its replacers, and
 * its parents only when it has no source of its own and every parent needs
 * it (parents are alternatives: one counting parent is enough), up to a
 * kept row, which counts without reading them. So a replacer another
 * supplier qualifies does not need the row it replaces, and is not
 * qualified by a parent that reads that row (fix round 1, Spec 1). Each
 * target's needing rows are the least set these rules give, and every
 * edge is judged on the graph before any is removed, so no order of the
 * rows decides which goes.
 */
function removeSelfDefeatingReplacements(graph: GrantGraph) {
  const { nodes } = graph;
  function readsNeeded(node: GrantNode, needing: ReadonlySet<string>) {
    const owner = dependencyOwnerId(node.row.entry);
    return (
      (owner !== undefined && needing.has(owner)) ||
      node.replacedBy.some((id) => needing.has(id)) ||
      (!node.sourcePresent &&
        node.parents.length > 0 &&
        node.parents.every((id) => needing.has(id)))
    );
  }
  function rowsNeeding(targetId: string) {
    const needing = new Set([targetId]);
    for (let added = true; added; ) {
      added = false;
      for (const [id, node] of nodes) {
        const entry = node.row.entry;
        if (needing.has(id) || (entry.active && isKept(entry))) continue;
        if (!readsNeeded(node, needing)) continue;
        needing.add(id);
        added = true;
      }
    }
    return needing;
  }
  const judged = [...nodes].flatMap(([id, node]) => {
    if (!node.replacedBy.length) return [];
    const needing = rowsNeeding(id);
    const replacers = node.replacedBy.flatMap((replacerId) => {
      const replacer = nodes.get(replacerId);
      return replacer ? [{ replacerId, replacer }] : [];
    });
    return [
      {
        node,
        needed: replacers
          .filter(({ replacer }) => readsNeeded(replacer, needing))
          .map(({ replacerId }) => replacerId),
        // A replacer that keeps its replacement is not qualified by a
        // parent that reads the row it replaces, as an alternate is not
        // by the equivalence it would replace.
        unqualifying: replacers
          .filter(({ replacer }) => !readsNeeded(replacer, needing))
          .map(({ replacer }) => ({
            replacer,
            parents: replacer.parents.filter((parent) => needing.has(parent)),
          })),
      },
    ];
  });
  for (const { node, needed, unqualifying } of judged) {
    if (needed.length)
      node.replacedBy = node.replacedBy.filter((id) => !needed.includes(id));
    for (const { replacer, parents } of unqualifying)
      if (parents.length)
        replacer.parents = replacer.parents.filter(
          (id) => !parents.includes(id),
        );
  }
}

/**
 * grants-any-order, R (ruling 3, D): each row's replacers by the durable
 * rule identity of their definitions, then by row id, never by stored order:
 * a replaced row's reason and its kept warning name them in that order.
 */
function sortReplacers(graph: GrantGraph) {
  const order = (id: string) => {
    const entry = graph.nodes.get(id)?.row.entry;
    return [
      entry && 'catalogEntryId' in entry
        ? getCatalogRuleIdentity(graph, entry.catalogEntryId)
        : id,
      id,
    ];
  };
  for (const node of graph.nodes.values())
    node.replacedBy = [...node.replacedBy].sort((left, right) =>
      compareTuples(order(left), order(right)),
    );
}

/** The row id a Selection reference names. */
function selectionReferenceId(reference: SelectionReference) {
  return reference.kind === 'entry'
    ? reference.entryId
    : formatGrantKeyId(reference.grantKey);
}

/**
 * What a row's evaluation reads as its dependency: its Selection's prompt
 * or slot, or a feat's slot.
 */
function dependencyOf(entry: SheetEntry) {
  return (
    ('selectionSource' in entry ? entry.selectionSource : undefined) ??
    (entry.kind === 'feat' && entry.state.slot && entry.state.slot !== 'general'
      ? {
          kind: 'slot' as const,
          grantedBy: entry.state.slot.grantedBy,
          slotIndex: entry.state.slot.slotIndex,
        }
      : undefined)
  );
}

/** The row that owns a row's prompt or slot dependency, if a row does. */
function dependencyOwnerId(entry: SheetEntry) {
  const dependency = dependencyOf(entry);
  if (!dependency || dependency.kind === 'classPrompt') return undefined;
  return selectionReferenceId(
    dependency.kind === 'slot' ? dependency.grantedBy : dependency.source,
  );
}

/**
 * grants-any-order, E: which rows the permanent projection leaves out,
 * decided before any row's counting, from each row's own kind, its parents
 * and the owner of its prompt or slot alone: a temporary effect, a row all
 * of whose parents are left out, and a row whose owner is left out. Each
 * pass leaves out the rows these rules reach from those already left out,
 * until none is added: the fewest rows the rules leave out, the same in
 * every order, a circle of these links included. `finished` rows keep what
 * they hold (amendment 5, Q2).
 */
function markProjectionExclusions(
  graph: GrantGraph,
  { permanentOnly }: { permanentOnly?: boolean },
  finished: ReadonlySet<string>,
) {
  const { catalog, nodes } = graph;
  const open = [...nodes].flatMap(([id, node]) =>
    finished.has(id) ? [] : [node],
  );
  for (const node of open) node.projectionExcluded = false;
  const isExcluded = (id: string) => nodes.get(id)?.projectionExcluded === true;
  const isLeftOut = ({ row: { entry }, parents }: GrantNode) => {
    const owner = dependencyOwnerId(entry);
    return (
      (owner !== undefined && isExcluded(owner)) ||
      (permanentOnly === true &&
        (isTemporaryEffect(
          entry,
          'catalogEntryId' in entry
            ? catalog.get(entry.catalogEntryId)?.detail
            : undefined,
        ) ||
          (parents.length > 0 && parents.every(isExcluded))))
    );
  };
  for (let added = true; added; ) {
    added = false;
    for (const node of open)
      if (!node.projectionExcluded && isLeftOut(node)) {
        node.projectionExcluded = true;
        added = true;
      }
  }
}

/** Whether a row is kept: Keep makes it count while it would be dormant. */
const isKept = (entry: SheetEntry) => 'kept' in entry && entry.kept === true;

/**
 * Works out each row's dormancy and counting. `finished` rows keep the
 * state they hold: they are read, never written (amendment 5, Q2).
 *
 * grants-any-order, E: the projection's exclusions come first
 * (`markProjectionExclusions`). A kept row counts whatever its source does
 * (on, inside the projection and not a new retired Grant), so its counting
 * is decided without reading its source, its prompt or its replacers, and
 * a circle through it reads the same from any row; its dormancy and reason
 * are read once every row's counting is decided. A circle of rows none of
 * which is kept reads as not counting.
 */
function evaluateGrantGraph(
  graph: GrantGraph,
  options: { permanentOnly?: boolean },
  finished: ReadonlySet<string> = new Set(),
) {
  const { catalog, nodes, classCounts, selectedClasses } = graph;
  const referenceId = selectionReferenceId;
  const evaluated = new Set<string>(finished);
  const visiting = new Set<string>();
  const isNewRetiredGrant = newRetiredGrantTest(graph);
  markProjectionExclusions(graph, options, finished);
  function dormantReason(
    available: boolean,
    replacements: string[],
    isRetired: boolean,
  ): DormantReason | undefined {
    if (replacements.length)
      return { kind: 'replaced', byEntryIds: replacements };
    if (!available) return { kind: 'sourceMissing' };
    if (isRetired) return { kind: 'retired' };
    return undefined;
  }
  /** Whether a row's prompt, slot or class prompt is there. */
  function isDependencyPresent(entry: SheetEntry) {
    const dependency = dependencyOf(entry);
    if (dependency?.kind === 'classPrompt') {
      return (
        (classCounts.get(dependency.source) ?? 0) >= dependency.classLevel &&
        [...selectedClasses.values()].some((definition) => {
          const detail = definition.detail;
          return (
            getClassFamily(graph, definition) === dependency.source &&
            detail?.kind === 'class' &&
            'picksByLevel' in detail &&
            Boolean(
              detail.picksByLevel?.some(
                (prompt) =>
                  prompt.classLevel === dependency.classLevel &&
                  normalizeCharacterSheetChoiceName(prompt.list) ===
                    normalizeCharacterSheetChoiceName(dependency.list) &&
                  prompt.count > 0,
              ),
            )
          );
        })
      );
    }
    if (!dependency) return true;
    const parentId = referenceId(
      dependency.kind === 'slot' ? dependency.grantedBy : dependency.source,
    );
    const parent = nodes.get(parentId)?.row.entry;
    const parentCatalog =
      parent && 'catalogEntryId' in parent
        ? catalog.get(parent.catalogEntryId)
        : parent?.kind === 'classLevel' && parent.state.classEntryId
          ? catalog.get(parent.state.classEntryId)
          : undefined;
    const hasEntitlement =
      dependency.kind === 'slot'
        ? parentCatalog?.grantsSlots?.some(
            (slot, index) =>
              slot.kind === entry.kind &&
              slot.count > 0 &&
              index === (dependency.slotIndex ?? 0),
          )
        : parentCatalog?.detail &&
          'picksByLevel' in parentCatalog.detail &&
          parentCatalog.detail.picksByLevel?.some(
            (prompt) =>
              normalizeCharacterSheetChoiceName(prompt.list) ===
                normalizeCharacterSheetChoiceName(dependency.list) &&
              prompt.count > 0 &&
              (dependency.classLevel === undefined ||
                prompt.classLevel === dependency.classLevel),
          );
    const parentCounting = countsNow(parentId);
    return parentCounting && Boolean(hasEntitlement);
  }
  /** Sets a row's dormancy and reason and returns whether it counts. */
  function settle(node: GrantNode) {
    const entry = node.row.entry;
    const parentAvailability = node.parents.map(countsNow);
    const sourcePresent =
      node.sourcePresent || parentAvailability.some(Boolean);
    const available = sourcePresent && isDependencyPresent(entry);
    const replacements = available ? node.replacedBy.filter(countsNow) : [];
    // Keep cannot bring in a retired target the Character never had.
    node.retired = isNewRetiredGrant(node);
    node.row.dormant = !available || replacements.length > 0 || node.retired;
    node.row.reason = dormantReason(available, replacements, node.retired);
    return (
      entry.active &&
      !node.projectionExcluded &&
      (!node.row.dormant || (!node.retired && isKept(entry)))
    );
  }
  const keptRows: GrantNode[] = [];
  function countsNow(id: string): boolean {
    const node = nodes.get(id);
    if (!node) return false;
    if (evaluated.has(id)) return node.row.counting;
    if (visiting.has(id)) return false;
    const entry = node.row.entry;
    if (isKept(entry)) {
      node.retired = isNewRetiredGrant(node);
      node.row.counting =
        entry.active && !node.projectionExcluded && !node.retired;
      evaluated.add(id);
      keptRows.push(node);
      return node.row.counting;
    }
    visiting.add(id);
    node.row.counting = settle(node);
    visiting.delete(id);
    evaluated.add(id);
    return node.row.counting;
  }
  for (const id of nodes.keys()) countsNow(id);
  // A kept row's counting is settled; `settle` gives the same counting, and
  // records the dormancy and reason it reads from the decided rows.
  for (const node of keptRows) settle(node);
}

function buildGrantWarnings(graph: GrantGraph) {
  const { catalog, nodes } = graph;
  return [...nodes.values()]
    .filter((node) => !node.retired)
    .map(({ row }) => row)
    .filter((row) => row.dormant && 'kept' in row.entry && row.entry.kept)
    .map((row) => {
      const name =
        'catalogEntryId' in row.entry
          ? catalog.get(row.entry.catalogEntryId)?.name
          : undefined;
      const replacers =
        row.reason?.kind === 'replaced'
          ? row.reason.byEntryIds.flatMap((id) => {
              const entry = nodes.get(id)?.row.entry;
              const name =
                entry && 'catalogEntryId' in entry
                  ? catalog.get(entry.catalogEntryId)?.name
                  : undefined;
              return name ? [name] : [];
            })
          : [];
      return {
        kind: 'rules',
        check: 'keptDormant',
        target: { kind: 'entry', entryId: row.entry._id },
        subject: row.entry._id,
        fingerprint: JSON.stringify([
          ('grantKey' in row.entry ? row.entry.grantKey : undefined) ??
            row.entry._id,
          row.reason,
        ]),
        message: `${name ?? 'Entry'}: kept, although ${replacers.length ? `${replacers.join(' and ')} ${replacers.length === 1 ? 'replaces' : 'replace'} it` : 'its source is unavailable'}.`,
      } satisfies SheetWarning;
    });
}

function buildUpgradeWarnings(graph: GrantGraph): SheetWarning[] {
  const counting = [...graph.nodes.values()].filter(
    (node) => node.row.counting,
  );
  const groups = new Map<string, GrantNode[]>();
  for (const node of counting) {
    const entry = node.row.entry;
    if (!('catalogEntryId' in entry) || node.row.origin !== 'grant') continue;
    const definition = graph.catalog.get(entry.catalogEntryId);
    if (
      definition?.detail?.kind !== 'classFeature' ||
      !definition.detail.duplicateUpgrade
    )
      continue;
    const group = groups.get(definition.ruleIdentity) ?? [];
    group.push(node);
    groups.set(definition.ruleIdentity, group);
  }
  return [...groups.values()].flatMap((group) => {
    const first = [...group].sort((left, right) =>
      left.row.entry._id.localeCompare(right.row.entry._id),
    )[0];
    if (!first || !('catalogEntryId' in first.row.entry)) return [];
    const definition = graph.catalog.get(first.row.entry.catalogEntryId);
    if (
      definition?.detail?.kind !== 'classFeature' ||
      !definition.detail.duplicateUpgrade
    )
      return [];
    const upgrade = graph.catalog.get(definition.detail.duplicateUpgrade);
    const sources = [
      ...new Set(
        group.flatMap((node) =>
          'grantKey' in node.row.entry && node.row.entry.grantKey
            ? [node.row.entry.grantKey.source]
            : [],
        ),
      ),
    ].sort();
    if (
      sources.length < 2 ||
      !upgrade ||
      counting.some(
        (node) =>
          'catalogEntryId' in node.row.entry &&
          getCatalogRuleIdentity(graph, node.row.entry.catalogEntryId) ===
            upgrade.ruleIdentity,
      )
    )
      return [];
    return [
      {
        kind: 'rules',
        check: 'archetypeFeatureUpgrade',
        target: { kind: 'entry', entryId: first.row.entry._id },
        subject: first.row.entry._id,
        fingerprint: JSON.stringify([
          definition.ruleIdentity,
          upgrade.ruleIdentity,
          sources,
        ]),
        message: `${definition.name ?? 'Class feature'} is granted by more than one source. Add ${upgrade.name ?? 'the upgraded feature'} if appropriate; the original features remain recorded.`,
      } satisfies SheetWarning,
    ];
  });
}

/** "A", "A and B", "A, B and C". */
function listNames(names: readonly string[]) {
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
    : (names[0] ?? '');
}

/** The entry holding an unread Class Level: "it" (the option) or its name. */
function describeHolder(
  graph: GrantGraph,
  { node, unresolved }: { node: GrantNode; unresolved: UnreadClassLevel },
) {
  if (unresolved.holderId === node.row.entry._id) return 'it';
  const holder = graph.input.entries.find(
    ({ _id }) => _id === unresolved.holderId,
  );
  const name =
    holder && 'catalogEntryId' in holder
      ? graph.catalog.get(holder.catalogEntryId)?.name
      : undefined;
  return name ?? 'its source';
}

/** Why an option's class is not found, in words, and what the player can do. */
function describeUnresolvedOptionClass(
  graph: GrantGraph,
  { node, unresolved }: { node: GrantNode; unresolved: UnresolvedOptionClass },
) {
  const byHand = 'add those powers by hand if the Character has them';
  const ByHand = `${byHand.charAt(0).toUpperCase()}${byHand.slice(1)}.`;
  if (unresolved.kind === 'belowLevelledRow')
    return `the sheet has it through a power that itself depends on class level. ${ByHand}`;
  if (unresolved.kind === 'classLevelUnread') {
    const holder = describeHolder(graph, { node, unresolved });
    return `the Class Level ${holder} was gained at ${unresolved.levelPresent ? 'has no class' : 'is no longer on the sheet'}. Record the Class Level ${holder} was gained at, or ${byHand}.`;
  }
  const names = unresolved.families.map(
    (family) =>
      [...graph.selectedClasses.values()].find(
        (definition) => getClassFamily(graph, definition) === family,
      )?.name ?? family,
  );
  const offer =
    names.length === 0
      ? "none of the Character's classes offers it"
      : `${listNames(names)} ${names.length === 2 ? 'both' : 'each'} offer it and the sheet does not record which class it was chosen for`;
  return `${offer}. ${ByHand}`;
}

/**
 * One warning on each option whose levelled Grants are not given because its
 * class is not found, for the options `include` takes: those counting raise
 * it; a dormant one would raise it on its return, so its acceptance stays
 * (amendment 1, point 4).
 */
function buildOptionClassWarnings(
  graph: GrantGraph,
  include: (node: GrantNode) => boolean,
): SheetWarning[] {
  return [...graph.nodes.values()].flatMap((node): SheetWarning[] => {
    const unresolved = node.optionClass;
    const entry = node.row.entry;
    if (
      !unresolved ||
      unresolved.kind === 'class' ||
      !include(node) ||
      !('catalogEntryId' in entry)
    )
      return [];
    const definition = graph.catalog.get(entry.catalogEntryId);
    return [
      {
        kind: 'rules',
        check: 'optionClassUnresolved',
        target: { kind: 'entry', entryId: entry._id },
        subject: entry._id,
        fingerprint: JSON.stringify([
          definition?.ruleIdentity ?? entry.catalogEntryId,
          unresolved.kind === 'offeredBy' ? unresolved.families : unresolved,
        ]),
        message: `${definition?.name ?? 'This option'}: its powers that depend on class level are not given, because ${describeUnresolvedOptionClass(graph, { node, unresolved })}`,
      },
    ];
  });
}

/**
 * #411: a retired class the Character already has keeps its levels and can
 * gain more; one advisory per class, on its first Class Level.
 */
function buildRetiredClassWarnings(input: CharacterSheetInput): SheetWarning[] {
  const retired = new Set(input.retired?.ruleIdentities);
  if (!retired.size) return [];
  const first = new Map<string, { entryId: string; name: string }>();
  for (const row of [...input.entries].sort(
    (left, right) =>
      (left.kind === 'classLevel' ? left.state.position : 0) -
      (right.kind === 'classLevel' ? right.state.position : 0),
  )) {
    if (row.kind !== 'classLevel' || !row.active) continue;
    const definition = input.catalogEntries.find(
      (entry) => entry._id === row.state.classEntryId,
    );
    if (
      !definition ||
      !retired.has(definition.ruleIdentity) ||
      first.has(definition.ruleIdentity)
    )
      continue;
    first.set(definition.ruleIdentity, {
      entryId: row._id,
      name: definition.name ?? 'This class',
    });
  }
  return [...first].map(([identity, { entryId, name }]) => ({
    kind: 'rules',
    check: 'retiredClassInUse',
    subject: `class:${identity}`,
    target: { kind: 'classLevel', entryId, field: 'class' },
    message: `${name} is no longer offered for new Characters. This Character keeps its levels and can add more.`,
    fingerprint: JSON.stringify([identity, 'retired']),
  }));
}

/**
 * Builds a sheet's Grant graph, its levelled rows as `levelled` says. It
 * does not evaluate: no row's state is worked out here.
 */
function buildSheetGrants(
  input: CharacterSheetInput,
  {
    archetypes,
    levelled,
  }: {
    archetypes: ResolvedCharacterSheetArchetypes;
    levelled: GrantGraph['levelled'];
  },
) {
  const graph = buildGrantGraph(input, levelled);
  addClassGrants(graph);
  addRaceGrants(graph);
  applyArchetypeReplacements({ graph, archetypes });
  decideStoredGrantDefinitions(graph);
  addNestedGrants(graph);
  applyRacialTraitReplacements(graph);
  removeSelfDefeatingReplacements(graph);
  sortReplacers(graph);
  return graph;
}

/** The node id of a stored row: its Grant Key's id, else its own. */
function sheetRowId(entry: SheetEntry) {
  return 'grantKey' in entry && entry.grantKey
    ? formatGrantKeyId(entry.grantKey)
    : entry._id;
}

/**
 * The rows each row reaches in the structure: the Grants it gives and the
 * rows that are not Grants whose Selection names its prompt or slot. A
 * Grant is reached only through what gives it (amendment 6, C1).
 */
function readStructureLinks(structure: GrantGraph) {
  const links = new Map<string, string[]>();
  const link = (from: string, to: string) =>
    links.set(from, [...(links.get(from) ?? []), to]);
  for (const [id, node] of structure.nodes) {
    if (node.row.origin === 'grant') {
      for (const parent of node.parents) link(parent, id);
      continue;
    }
    const owner = dependencyOwnerId(node.row.entry);
    if (owner) link(owner, id);
  }
  return links;
}

/** The rows a levelled row reaches: its Grant, and on through the links. */
function readReachedRows(structure: GrantGraph) {
  const links = readStructureLinks(structure);
  const reached = new Set<string>();
  const pending = [...structure.nodes]
    .filter(([, node]) => node.givenBy?.levelled.size)
    .map(([id]) => id);
  for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
    if (reached.has(id)) continue;
    reached.add(id);
    pending.push(...(links.get(id) ?? []));
  }
  return reached;
}

/** A race, a racial trait or an Archetype the player selected (Q4(a)). */
const isAlwaysHeld = ({ row }: GrantNode) =>
  row.origin === 'selection' &&
  (row.entry.kind === 'race' ||
    row.entry.kind === 'racialTrait' ||
    row.entry.kind === 'archetype');

/**
 * Whether the sheet has a reached row without a levelled row, given the
 * rows held so far: a Grant by what gives it (a class, or a held row with
 * no level, a race and an Archetype among them), any other row by the owner
 * its Selection names.
 */
function isHeldBy(node: GrantNode, isHeld: (id: string) => boolean) {
  if (isAlwaysHeld(node)) return true;
  if (node.row.origin === 'grant')
    return (
      node.sourcePresent || [...(node.givenBy?.unlevelled ?? [])].some(isHeld)
    );
  const owner = dependencyOwnerId(node.row.entry);
  return owner !== undefined && isHeld(owner);
}

/**
 * Amendment 5: L, the rows below a levelled row, read from the structure
 * alone (every levelled row with a level from 1 to 20 given, no row's
 * state). L is every row a levelled row reaches that is not held.
 */
function readRowsBelowLevelledRows(structure: GrantGraph): Set<string> {
  const reached = readReachedRows(structure);
  const held = new Set<string>();
  const isHeld = (id: string) => !reached.has(id) || held.has(id);
  for (let grew = true; grew; ) {
    grew = false;
    for (const id of reached) {
      const node = structure.nodes.get(id);
      if (held.has(id) || !node || !isHeldBy(node, isHeld)) continue;
      held.add(id);
      grew = true;
    }
  }
  return new Set([...reached].filter((id) => !held.has(id)));
}

/** Sets the class read from the sheet without L on each of its options. */
function assignOptionClasses(
  graph: GrantGraph,
  classes: ReadonlyMap<string, OptionClass>,
) {
  for (const [id, node] of graph.nodes) node.optionClass = classes.get(id);
}

/**
 * Amendment 5, step 3: L's rows worked out on top of the finished sheet
 * without L. Every row outside L takes that sheet's row and is marked
 * finished, so the evaluation reads it and never writes it.
 */
function resolveRowsBelowLevelledRows(
  input: CharacterSheetInput,
  {
    options,
    archetypes,
    base,
    fixed,
  }: {
    options: { permanentOnly?: boolean };
    archetypes: ResolvedCharacterSheetArchetypes;
    base: GrantGraph;
    fixed: FixedOptionClasses;
  },
) {
  const graph = buildSheetGrants(input, { archetypes, levelled: fixed });
  for (const [id, node] of graph.nodes) {
    if (fixed.below.has(id)) continue;
    const finished = base.nodes.get(id);
    if (!finished) graph.nodes.delete(id);
    else
      Object.assign(node, {
        row: finished.row,
        projectionExcluded: finished.projectionExcluded,
        retired: finished.retired,
      });
  }
  for (const [id, node] of base.nodes)
    if (!graph.nodes.has(id))
      graph.nodes.set(id, { ...node, optionClass: fixed.classes.get(id) });
  evaluateGrantGraph(
    graph,
    options,
    new Set([...graph.nodes.keys()].filter((id) => !fixed.below.has(id))),
  );
  return graph;
}

/**
 * Amendment 5, root's mechanism, each step finished before the next: (1)
 * the structure and L from it; (2) the sheet without L (its stored rows
 * left out, no levelled row given) and the options' classes from it; (3)
 * L's rows on top. A sheet whose structure has no row in L is resolved once.
 */
function resolveLevelledSheet(
  input: CharacterSheetInput,
  {
    options,
    archetypes,
  }: {
    options: { permanentOnly?: boolean };
    archetypes: ResolvedCharacterSheetArchetypes;
  },
) {
  const below = readRowsBelowLevelledRows(
    buildSheetGrants(input, { archetypes, levelled: 'structure' }),
  );
  const base = buildSheetGrants(
    below.size
      ? {
          ...input,
          entries: input.entries.filter(
            (entry) => !below.has(sheetRowId(entry)),
          ),
        }
      : input,
    { archetypes, levelled: 'withheld' },
  );
  evaluateGrantGraph(base, options);
  const classes = readOptionClasses(base);
  if (!below.size) {
    assignOptionClasses(base, classes);
    return { graph: base, below };
  }
  const graph = resolveRowsBelowLevelledRows(input, {
    options,
    archetypes,
    base,
    fixed: { classes, below, rageLevels: rageDomainLevels(base, classes) },
  });
  return { graph, below };
}

/**
 * The sheet's Grants. An option's levelled Grants follow its class, read
 * from the sheet without the rows below a levelled row (amendment 5).
 */
export function resolveCharacterSheetGrants(
  input: CharacterSheetInput,
  options: {
    permanentOnly?: boolean;
    archetypes?: ResolvedCharacterSheetArchetypes;
  } = {},
) {
  const archetypes =
    options.archetypes ?? resolveCharacterSheetArchetypes(input);
  const { graph, below } = resolveLevelledSheet(input, {
    options,
    archetypes,
  });
  const allEntries = [...graph.nodes.values()].map(({ row }) => row);
  const entries = allEntries.filter(
    (row) => row.recorded || !row.dormant || row.reason?.kind === 'replaced',
  );
  return {
    entries,
    allEntries,
    rageLevels:
      typeof graph.levelled === 'string'
        ? undefined
        : graph.levelled.rageLevels,
    /** Each option's class and reason, as its levelled rows were given. */
    optionClasses: Object.fromEntries(
      [...graph.nodes].flatMap(
        ([id, { optionClass }]): [string, OptionClass][] =>
          optionClass ? [[id, optionClass]] : [],
      ),
    ),
    /** The rows of L the sheet has, given or stored, sorted (amendment 6, C4). */
    belowLevelledRows: [...graph.nodes.keys()]
      .filter((id) => below.has(id))
      .sort(),
    countingEntries: entries
      .filter((row) => row.counting)
      .map(({ entry }) => entry),
    warnings: [
      ...buildGrantWarnings(graph),
      ...buildUpgradeWarnings(graph),
      ...buildOptionClassWarnings(graph, ({ row }) => row.counting),
      ...buildRetiredClassWarnings(input),
    ],
    warningsForAcceptance: [
      ...buildOptionClassWarnings(
        graph,
        (node) => node.row.dormant && !node.retired,
      ),
      ...[...graph.nodes.values()].flatMap((node): SheetWarning[] => {
        const entry = node.row.entry;
        if (
          entry.kind !== 'racialTrait' ||
          !node.row.dormant ||
          node.row.reason?.kind !== 'sourceMissing'
        )
          return [];
        const definition = graph.catalog.get(entry.catalogEntryId);
        const replacements = node.replacedBy.filter(
          (id) => graph.nodes.get(id)?.row.entry.active,
        );
        return definition && replacements.length > 1
          ? [racialReplacementDuplicateWarning(entry, definition, replacements)]
          : [];
      }),
    ],
  };
}
