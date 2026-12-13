import type { CharacterSheetCatalogEntry, SheetEntry } from './character-sheet';
import {
  characterSheetClassFamily,
  normalizeCharacterSheetChoiceName,
} from './character-sheet-archetype-helpers';
import {
  formatGrantKeyId,
  parseGrantKeyId,
  type GrantKey,
  type ResolvedSheetEntry,
} from './character-sheet-grants';
import { poolLevel, promptPickKind } from './character-sheet-prompt-picks';

/**
 * pool-pick-data (PRD #251): a sheet's pool prompts as a pick screen reads
 * them. For each counting Grant whose definition has pool prompts (a dormant
 * one shows nothing; one the player kept counts), each prompt level's list,
 * class, count, whether the Character has reached it, its members and its
 * picks. The class is the one that gives the feature, at the top of the
 * Grant's chain of sources: a class's own Grant its class; a feature an
 * Archetype adds, the class the Archetype's Selection is bound to (else the
 * first of the Archetype's classes with levels); a nested Grant, the class
 * of the Grant above it. With no Class Level of that class left, the Grant
 * is still listed, its class at 0 levels, so every level reads as not
 * reached; its class is named by the class's definition, else "Class". A
 * level is offered, and a pick listed, only when every prompt named there
 * is a pool (`promptPickKind`); a list declared twice at one level is one
 * level, with the count and members the write accepts (`poolLevel`). A pick
 * of the list through any prompt holds its option, so it reads as picked
 * at the other levels, and at its own level as held by that pick. A pick
 * at a level no longer reached is listed there, with `counting` as the
 * sheet calculates it (it keeps counting today). A pool pick stored
 * without a level is listed on its own (`unlevelledPicks`), and its member
 * reads as picked at every level of the list. Pure: it reads the sheet and
 * changes nothing.
 */

export type PoolPromptSheet = {
  /** The stored rows: the picks are among them. */
  entries: readonly SheetEntry[];
  catalogEntries: readonly CharacterSheetCatalogEntry[];
  calculated: { resolvedEntries: readonly ResolvedSheetEntry[] };
};

export type PoolPromptMember = {
  catalogEntryId: string;
  ruleIdentity: string;
  /** Another level of the list where an option of this rule identity is picked, through whatever prompt, else null. */
  pickedAtLevel: number | null;
  /** An option of this rule identity is picked in the list without a level, through whatever prompt. */
  pickedWithoutLevel: boolean;
  /** The picks of this level holding an option of this rule identity, by entry id. */
  pickedAtThisLevelBy: string[];
};

export type PoolPromptPick = {
  /** The stored Selection. */
  entryId: string;
  catalogEntryId: string;
  counting: boolean;
  dormant: boolean;
};

export type PoolPromptLevel = {
  /** Unique on the sheet: the Grant, the list and the level, one level however many prompts declare it. */
  key: string;
  list: string;
  className: string;
  classLevel: number;
  count: number;
  reached: boolean;
  members: PoolPromptMember[];
  picks: PoolPromptPick[];
};

export type PoolPromptFeature = {
  /** The Grant's row id. */
  entryId: string;
  grantKey: GrantKey;
  catalogEntryId: string;
  name: string;
  className: string;
  /** The Character's levels in that class: 0 when none is left. */
  classLevels: number;
  levels: PoolPromptLevel[];
  /** The pool picks stored without a level, each with its pool's list. */
  unlevelledPicks: { list: string; pick: PoolPromptPick }[];
};

type PoolMember = { catalogEntryId: string; ruleIdentity: string };
type Pool = {
  classLevel: number;
  list: string;
  count: number;
  members: readonly PoolMember[];
};

function isPoolMember(value: unknown): value is PoolMember {
  return (
    typeof value === 'object' &&
    value !== null &&
    'catalogEntryId' in value &&
    typeof value.catalogEntryId === 'string' &&
    'ruleIdentity' in value &&
    typeof value.ruleIdentity === 'string'
  );
}

/** A definition's prompts, as its `picksByLevel` holds them. */
function promptsOf(definition: CharacterSheetCatalogEntry | undefined) {
  const detail = definition?.detail;
  return detail && 'picksByLevel' in detail ? (detail.picksByLevel ?? []) : [];
}

/**
 * A definition's prompts with each pool's members as the read's rows carry
 * them: the calculation's definition type leaves a pool's `kind` and
 * `members` out (convex/schema.ts, `picksByLevel`).
 */
function definedPromptsOf(definition: CharacterSheetCatalogEntry | undefined) {
  return promptsOf(definition).map((prompt) => ({
    ...prompt,
    members:
      'members' in prompt && Array.isArray(prompt.members)
        ? prompt.members.filter(isPoolMember)
        : undefined,
  }));
}

/**
 * A definition's pool levels: one per list and level that `promptPickKind`
 * makes a pool, so a pick there is saved, listed and removed as a pool
 * pick, with the count and members `poolLevel` gives the write. A level
 * where the list is named open as well offers no pool.
 */
function poolPromptsOf(definition: CharacterSheetCatalogEntry | undefined) {
  const prompts = definedPromptsOf(definition);
  const seen = new Set<string>();
  return prompts.flatMap((prompt): Pool[] => {
    const id = JSON.stringify([
      normalizeCharacterSheetChoiceName(prompt.list),
      prompt.classLevel,
    ]);
    if (seen.has(id)) return [];
    seen.add(id);
    const level = poolLevel(prompts, prompt);
    return level
      ? [
          {
            classLevel: prompt.classLevel,
            list: prompt.list,
            count: level.count,
            members: level.members.map(({ catalogEntryId, ruleIdentity }) => ({
              catalogEntryId,
              ruleIdentity,
            })),
          },
        ]
      : [];
  });
}

function sameGrantKey(a: GrantKey, b: GrantKey) {
  return (
    a.source === b.source &&
    (a.classLevel ?? null) === (b.classLevel ?? null) &&
    a.entry === b.entry
  );
}

/**
 * The class a Grant's prompt levels are reached in, and its levels. With
 * none of its levels left, the first class the Grant reaches, at 0 levels:
 * named by its definition when the sheet holds one, else "Class".
 */
function promptClass(sheet: PoolPromptSheet, grantKey: GrantKey) {
  const byId = new Map(sheet.catalogEntries.map((row) => [row._id, row]));
  const familyOf = (definition: CharacterSheetCatalogEntry) =>
    characterSheetClassFamily(definition, sheet.catalogEntries);
  const levelClasses = sheet.entries.flatMap((entry) => {
    if (entry.kind !== 'classLevel' || !entry.state.classEntryId) return [];
    const definition = byId.get(entry.state.classEntryId);
    return definition?.detail?.kind === 'class' ? [definition] : [];
  });
  const withLevels = (family: string) =>
    levelClasses.filter((definition) => familyOf(definition) === family);
  const families = sourceFamilies(sheet, {
    source: grantKey.source,
    byId,
    familyOf,
  });
  for (const family of families) {
    const levels = withLevels(family);
    const [first] = levels;
    if (first) return { name: first.name ?? 'Class', levels: levels.length };
  }
  const [named] = families.flatMap((family) =>
    sheet.catalogEntries.filter(
      (definition) =>
        definition.detail?.kind === 'class' && familyOf(definition) === family,
    ),
  );
  return { name: named?.name ?? 'Class', levels: 0 };
}

/**
 * The classes a Grant's source may reach, in order, at the top of its chain:
 * a class family; an Archetype's bound class, else its classes; a nested
 * Grant's or a stored row's own source.
 */
function sourceFamilies(
  sheet: PoolPromptSheet,
  {
    source,
    byId,
    familyOf,
  }: {
    source: string;
    byId: ReadonlyMap<string, CharacterSheetCatalogEntry>;
    familyOf: (definition: CharacterSheetCatalogEntry) => string;
  },
): string[] {
  const seen = new Set<string>();
  let current: string | undefined = source;
  while (current !== undefined && !seen.has(current)) {
    seen.add(current);
    const parsed = parseGrantKeyId(current);
    if (parsed) {
      current = parsed.source;
      continue;
    }
    const stored = sheet.entries.find((entry) => entry._id === current);
    if (stored && 'grantKey' in stored && stored.grantKey) {
      current = stored.grantKey.source;
      continue;
    }
    return archetypeFamilies(sheet, { ruleIdentity: current, byId, familyOf });
  }
  return [];
}

/** An Archetype's classes: the one its Selection is bound to, else all of them; else the source as a class family. */
function archetypeFamilies(
  sheet: PoolPromptSheet,
  {
    ruleIdentity,
    byId,
    familyOf,
  }: {
    ruleIdentity: string;
    byId: ReadonlyMap<string, CharacterSheetCatalogEntry>;
    familyOf: (definition: CharacterSheetCatalogEntry) => string;
  },
): string[] {
  const archetype = sheet.catalogEntries.find(
    (row) =>
      row.ruleIdentity === ruleIdentity && row.detail?.kind === 'archetype',
  );
  if (archetype?.detail?.kind !== 'archetype') return [ruleIdentity];
  const families = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const definition = byId.get(id);
      return definition ? [familyOf(definition)] : [];
    });
  const bound = sheet.entries.flatMap((entry) =>
    entry.kind === 'archetype' &&
    entry.active &&
    byId.get(entry.catalogEntryId)?.ruleIdentity === ruleIdentity &&
    entry.state.classEntryId
      ? [entry.state.classEntryId]
      : [],
  );
  return bound.length
    ? families(bound)
    : families(archetype.detail.classEntryIds);
}

type PromptGrant = {
  row: ResolvedSheetEntry;
  entryId: string;
  grantKey: GrantKey;
  catalogEntryId: string;
  definition: CharacterSheetCatalogEntry | undefined;
  pools: Pool[];
};

/** A counting Grant with pool prompts, else null. */
function promptGrant(
  row: ResolvedSheetEntry,
  byId: ReadonlyMap<string, CharacterSheetCatalogEntry>,
): PromptGrant | null {
  const { entry } = row;
  if (row.origin !== 'grant' || !row.counting) return null;
  if (!('grantKey' in entry) || !entry.grantKey) return null;
  if (!('catalogEntryId' in entry)) return null;
  const definition = byId.get(entry.catalogEntryId);
  const pools = poolPromptsOf(definition);
  return pools.length
    ? {
        row,
        entryId: entry._id,
        grantKey: entry.grantKey,
        catalogEntryId: entry.catalogEntryId,
        definition,
        pools,
      }
    : null;
}

type ListedPick = {
  list: string;
  /** Null for a pick stored without a level. */
  classLevel: number | null;
  ruleIdentity: string | undefined;
  /** A pool pick by `promptPickKind`; else an open prompt's pick. */
  pool: boolean;
  pick: PoolPromptPick;
};

/** A stored row's prompt source and chosen entry, if it is a prompt pick. */
function storedPromptPick(stored: SheetEntry) {
  const source =
    'selectionSource' in stored ? stored.selectionSource : undefined;
  if (source?.kind !== 'prompt') return null;
  if (!('catalogEntryId' in stored)) return null;
  return {
    reference: source.source,
    list: normalizeCharacterSheetChoiceName(source.list),
    classLevel: source.classLevel ?? null,
    catalogEntryId: stored.catalogEntryId,
  };
}

/**
 * The sheet's stored picks of this Grant's prompts, with a level or
 * without, whatever prompt each came through: `pool` for each
 * `promptPickKind` makes a pool pick. Only pool picks are listed; every
 * pick holds its option.
 */
function picksOf(sheet: PoolPromptSheet, grant: PromptGrant): ListedPick[] {
  const ruleIdentityOf = (id: string) =>
    sheet.catalogEntries.find((row) => row._id === id)?.ruleIdentity;
  const prompts = promptsOf(grant.definition);
  return sheet.entries.flatMap((stored) => {
    const picked = storedPromptPick(stored);
    if (!picked) return [];
    const { reference } = picked;
    const isOurs =
      reference.kind === 'grant'
        ? sameGrantKey(reference.grantKey, grant.grantKey)
        : reference.entryId === grant.row.storedEntryId;
    if (!isOurs) return [];
    const resolved = sheet.calculated.resolvedEntries.find(
      ({ storedEntryId }) => storedEntryId === stored._id,
    );
    return [
      {
        list: picked.list,
        classLevel: picked.classLevel,
        ruleIdentity: ruleIdentityOf(picked.catalogEntryId),
        pool: promptPickKind(prompts, picked) === 'pool',
        pick: {
          entryId: stored._id,
          catalogEntryId: picked.catalogEntryId,
          counting: resolved?.counting ?? false,
          dormant: resolved?.dormant ?? true,
        },
      },
    ];
  });
}

function levelOf(
  pool: Pool,
  {
    grantId,
    promptClassOf,
    picks,
  }: {
    grantId: string;
    promptClassOf: { name: string; levels: number };
    picks: readonly ListedPick[];
  },
): PoolPromptLevel {
  const list = normalizeCharacterSheetChoiceName(pool.list);
  const ofList = picks.filter((pick) => pick.list === list);
  const atThisLevel = ofList.filter(
    (pick) => pick.classLevel === pool.classLevel,
  );
  return {
    key: JSON.stringify([grantId, list, pool.classLevel]),
    list: pool.list,
    className: promptClassOf.name,
    classLevel: pool.classLevel,
    count: pool.count,
    reached: promptClassOf.levels >= pool.classLevel,
    members: pool.members.map(({ catalogEntryId, ruleIdentity }) => ({
      catalogEntryId,
      ruleIdentity,
      pickedAtLevel:
        ofList.find(
          (pick) =>
            pick.classLevel !== null &&
            pick.classLevel !== pool.classLevel &&
            pick.ruleIdentity === ruleIdentity,
        )?.classLevel ?? null,
      pickedWithoutLevel: ofList.some(
        (pick) =>
          pick.classLevel === null && pick.ruleIdentity === ruleIdentity,
      ),
      pickedAtThisLevelBy: atThisLevel.flatMap((pick) =>
        pick.ruleIdentity === ruleIdentity ? [pick.pick.entryId] : [],
      ),
    })),
    picks: atThisLevel.filter(({ pool }) => pool).map(({ pick }) => pick),
  };
}

export function readPoolPrompts(sheet: PoolPromptSheet): PoolPromptFeature[] {
  const byId = new Map(sheet.catalogEntries.map((row) => [row._id, row]));
  return sheet.calculated.resolvedEntries.flatMap((row) => {
    const grant = promptGrant(row, byId);
    if (!grant) return [];
    const promptClassOf = promptClass(sheet, grant.grantKey);
    const context = {
      grantId: formatGrantKeyId(grant.grantKey),
      promptClassOf,
      picks: picksOf(sheet, grant),
    };
    const poolLists = new Map(
      grant.pools.map(({ list }) => [
        normalizeCharacterSheetChoiceName(list),
        list,
      ]),
    );
    return [
      {
        entryId: grant.entryId,
        grantKey: grant.grantKey,
        catalogEntryId: grant.catalogEntryId,
        name: grant.definition?.name ?? 'Class feature',
        className: promptClassOf.name,
        classLevels: promptClassOf.levels,
        levels: [...grant.pools]
          .sort((a, b) => a.classLevel - b.classLevel)
          .map((pool) => levelOf(pool, context)),
        unlevelledPicks: context.picks.flatMap(
          ({ list, classLevel, pool, pick }) => {
            const poolList = poolLists.get(list);
            return pool && classLevel === null && poolList
              ? [{ list: poolList, pick }]
              : [];
          },
        ),
      },
    ];
  });
}
