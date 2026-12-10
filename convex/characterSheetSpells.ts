import { effectiveSpellListLevel } from '../src/lib/character-sheet-archetype-casting';
import { releaseByteCount } from '../src/lib/catalog/release-schema';
import { catalogReleaseLimits } from '../src/lib/catalog/release-limits';
import { ConvexError, v, type Infer } from 'convex/values';
import { sheetCharacterMutation } from './lib/campaignRuntime';
import {
  loadCharacterSheet,
  pruneWarningAcceptancesAndRecordChange,
} from './lib/characterSheet';
import { maxCharacterChildRows } from './lib/characterSheetData';
import {
  paginationOptsValidator,
  paginationResultValidator,
} from 'convex/server';
import { query, internalMutation } from './_generated/server';
import { internal } from './_generated/api';
import { zodOutputToConvex } from 'convex-helpers/server/zod4';
import {
  importedCatalogEntrySchema,
  importedSpellDetailSchema,
} from '../src/lib/catalog/imported-entry-schema';
import { sheetCharacterInternalMutation } from './lib/writeGate';
import { requireCampaignWrites } from './lib/campaignRuntime';
import {
  reconcileSpellDefinition,
  cleanupCharacterSpellIndex,
  deleteSpellCatalogIndex,
} from './lib/spellCatalog';
import { installPreparedSpells } from './lib/spellCatalogInstall';
import { maxSpellBrowserMetadataRows } from './lib/spellCatalogSummary';
import type { QueryCtx } from './_generated/server';
import type { ReadCtx } from './types';
import type { CharacterScope } from './lib/characterAccess';
import { findPreferredCampaignCopy } from './lib/catalogCopies';
import type { Doc, Id } from './_generated/dataModel';
import { isSelectedCatalogDefinitionSelectable } from './lib/catalogReleaseBoundary';
import {
  createSpellMetadataReadBudget,
  isReplacedByRelease,
  isShownReleaseChange,
  listedReleaseSpellOrder,
  readListedReleaseSpell,
  readListedReleaseSpells,
  readReleaseSpellOverlay,
  readReleaseSpellRange,
  readReleaseSpellSearch,
  releaseRangeRow,
  releaseSpellBrowseRow,
  releaseSpellRanges,
  type ReleaseRangePosition,
  type ReleaseSpellRange,
  type SpellBrowserRow,
} from './lib/releaseSpellBrowser';
import type { LoadedCharacterSheet } from './lib/characterSheet';
import type { ResolvedArchetypeSpellList } from '../src/lib/character-sheet-archetype-casting';

const scope = {
  organizationId: v.optional(v.string()),
  campaignId: v.optional(v.id('campaign')),
  characterId: v.id('character'),
};

async function requireSpellcasting({
  ctx,
  scope,
  castingClassId,
  isWritable = false,
}: {
  ctx: ReadCtx;
  scope: CharacterScope;
  castingClassId: Id<'catalogEntry'>;
  isWritable?: boolean;
}) {
  const sheet = await loadCharacterSheet(ctx, scope, { isWritable });
  if (!sheet) throw new ConvexError('Character has no sheet');
  const casting = sheet.calculated.spellcastings.find(
    (row) => row.classEntryId === castingClassId,
  );
  if (!casting)
    throw new ConvexError('Spellcasting does not belong to this Character');
  return { sheet, casting };
}

export const record = sheetCharacterMutation({
  args: {
    ...scope,
    castingClassId: v.id('catalogEntry'),
    catalogEntryId: v.id('catalogEntry'),
    level: v.optional(v.number()),
    operationId: v.string(),
  },
  returns: v.id('characterSheetEntry'),
  handler: async (ctx, args) => {
    const { sheet, casting } = await requireSpellcasting({
      ctx,
      scope: args,
      castingClassId: args.castingClassId,
      isWritable: true,
    });
    if (casting.record === 'none')
      throw new ConvexError(
        'This Spellcasting browses its whole list without recording Spells',
      );
    let definition = sheet.catalogEntries.find(
      (row) => row._id === args.catalogEntryId,
    );
    if (definition?.scope === 'global')
      definition =
        (await findPreferredCampaignCopy(ctx, {
          campaignId: sheet.character.campaignId,
          originalId: definition._id,
        })) ?? definition;
    const existing = sheet.entries.find(
      (row) =>
        row.kind === 'spell' &&
        !row.grantKey &&
        row.state.castingClassId === args.castingClassId &&
        sheet.catalogEntries.some(
          (catalog) =>
            catalog._id === row.catalogEntryId &&
            catalog.ruleIdentity === definition?.ruleIdentity,
        ),
    );
    if (existing?.kind === 'spell')
      definition =
        sheet.catalogEntries.find(
          (catalog) => catalog._id === existing.catalogEntryId,
        ) ?? definition;
    if (definition?.detail.kind !== 'spell')
      throw new ConvexError('Spell does not belong to this Character');
    if (
      !existing &&
      !(await isSelectedCatalogDefinitionSelectable(ctx, definition))
    )
      throw new ConvexError('Spell is not available for selection');
    // #422: the effective list; a level a pending choice decides is not listed.
    const listedLevel =
      effectiveSpellListLevel(casting.spellList, {
        ruleIdentity: definition.ruleIdentity,
        levels: definition.detail.levels,
      }) ?? undefined;
    const level =
      listedLevel ??
      args.level ??
      (existing?.kind === 'spell'
        ? (existing.state.level ?? undefined)
        : undefined);
    if (level === undefined)
      throw new ConvexError('Enter an explicit level for an off-list Spell');
    if (!Number.isSafeInteger(level) || level < 0)
      throw new ConvexError('Enter a whole nonnegative spell level');
    if (existing?.kind === 'spell') {
      if (listedLevel === undefined && existing.state.level !== level) {
        await ctx.db.patch('characterSheetEntry', existing._id, {
          state: { ...existing.state, level },
        });
        const updated = await ctx.db.get('characterSheetEntry', existing._id);
        if (!updated) throw new ConvexError('Spell is unavailable');
        sheet.entries = sheet.entries.map((row) =>
          row._id === existing._id ? updated : row,
        );
        await reconcileSpellDefinition({
          ctx,
          sheet,
          catalogEntryId: definition._id,
        });
        await pruneWarningAcceptancesAndRecordChange(ctx, {
          sheet,
          operationId: args.operationId,
        });
      }
      return existing._id;
    }
    if (sheet.entries.length >= maxCharacterChildRows)
      throw new ConvexError('Character sheet is too large');
    const entryId = await ctx.db.insert('characterSheetEntry', {
      characterId: args.characterId,
      kind: 'spell',
      active: true,
      catalogEntryId: definition._id,
      state: { kind: 'spell', castingClassId: args.castingClassId, level },
    });
    const entry = await ctx.db.get('characterSheetEntry', entryId);
    if (!entry) throw new ConvexError('Spell is unavailable');
    sheet.entries.push(entry);
    await reconcileSpellDefinition({
      ctx,
      sheet,
      catalogEntryId: definition._id,
    });
    await pruneWarningAcceptancesAndRecordChange(ctx, {
      sheet,
      operationId: args.operationId,
    });
    return entryId;
  },
});

export const remove = sheetCharacterMutation({
  args: {
    ...scope,
    entryId: v.id('characterSheetEntry'),
    operationId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const sheet = await loadCharacterSheet(ctx, args, { isWritable: true });
    if (!sheet) throw new ConvexError('Character has no sheet');
    const entry = sheet.entries.find((row) => row._id === args.entryId);
    if (entry?.kind !== 'spell' || entry.grantKey)
      throw new ConvexError('Recorded Spell does not belong to this Character');
    await ctx.db.delete('characterSheetEntry', entry._id);
    sheet.entries = sheet.entries.filter((row) => row._id !== entry._id);
    await reconcileSpellDefinition({
      ctx,
      sheet,
      catalogEntryId: entry.catalogEntryId,
    });
    await pruneWarningAcceptancesAndRecordChange(ctx, {
      sheet,
      operationId: args.operationId,
    });
    return null;
  },
});

const browseArgs = {
  ...scope,
  castingClassId: v.id('catalogEntry'),
  spellLevel: v.optional(v.number()),
  search: v.optional(v.string()),
  school: v.optional(v.string()),
  includeOtherLists: v.optional(v.boolean()),
  catalogReleaseNumber: v.optional(v.union(v.number(), v.null())),
};
const browseRow = v.object({
  catalogEntryId: v.id('catalogEntry'),
  ruleIdentity: v.string(),
  name: v.string(),
  school: v.string(),
  description: v.string(),
  spellLevel: v.union(v.number(), v.null()),
  onList: v.boolean(),
  recorded: v.boolean(),
  catalogReleaseNumber: v.optional(v.union(v.number(), v.null())),
});
type BrowseFilters = {
  characterId: Id<'character'>;
  castingClassId: Id<'catalogEntry'>;
  spellLevel?: number;
  school?: string;
  includeOtherLists?: boolean;
};
function browseIndex(ctx: QueryCtx, args: BrowseFilters) {
  const { characterId, castingClassId, spellLevel, school, includeOtherLists } =
    args;
  const indexed = ctx.db.query('spellCatalogIndex');
  if (includeOtherLists) {
    if (spellLevel !== undefined && school)
      return indexed.withIndex(
        'by_characterId_and_castingClassId_and_level_and_school_and_name',
        (q) =>
          q
            .eq('characterId', characterId)
            .eq('castingClassId', castingClassId)
            .eq('level', spellLevel)
            .eq('school', school),
      );
    if (spellLevel !== undefined)
      return indexed.withIndex(
        'by_characterId_and_castingClassId_and_level_and_name',
        (q) =>
          q
            .eq('characterId', characterId)
            .eq('castingClassId', castingClassId)
            .eq('level', spellLevel),
      );
    if (school)
      return indexed.withIndex(
        'by_characterId_and_castingClassId_and_school_and_name',
        (q) =>
          q
            .eq('characterId', characterId)
            .eq('castingClassId', castingClassId)
            .eq('school', school),
      );
    return indexed.withIndex(
      'by_characterId_and_castingClassId_and_name',
      (q) =>
        q.eq('characterId', characterId).eq('castingClassId', castingClassId),
    );
  }
  if (spellLevel !== undefined && school)
    return indexed.withIndex(
      'by_characterId_castingClassId_available_level_school_name',
      (q) =>
        q
          .eq('characterId', characterId)
          .eq('castingClassId', castingClassId)
          .eq('available', true)
          .eq('level', spellLevel)
          .eq('school', school),
    );
  if (spellLevel !== undefined)
    return indexed.withIndex(
      'by_characterId_castingClassId_available_level_name',
      (q) =>
        q
          .eq('characterId', characterId)
          .eq('castingClassId', castingClassId)
          .eq('available', true)
          .eq('level', spellLevel),
    );
  if (school)
    return indexed.withIndex(
      'by_characterId_castingClassId_available_school_name',
      (q) =>
        q
          .eq('characterId', characterId)
          .eq('castingClassId', castingClassId)
          .eq('available', true)
          .eq('school', school),
    );
  return indexed.withIndex(
    'by_characterId_and_castingClassId_and_available_and_name',
    (q) =>
      q
        .eq('characterId', characterId)
        .eq('castingClassId', castingClassId)
        .eq('available', true),
  );
}

const browseArguments = v.object({
  ...browseArgs,
  paginationOpts: paginationOptsValidator,
});
type BrowseArguments = Infer<typeof browseArguments>;
type BrowsePagination = Infer<typeof paginationOptsValidator>;

function createBrowserPageReadBudget(options: BrowsePagination) {
  const limits = {
    bytes: options.maximumBytesRead ?? 256_000,
    rows: options.maximumRowsRead ?? catalogReleaseLimits.spellPageRows,
  };
  // Reads that find a page's rows, and the reads that hydrate them.
  const found = { bytes: 0, rows: 0 };
  const hydrated = { bytes: 0, rows: 0 };
  let counter = found;
  let isTrying = false;
  let hasUnindexedReads = false;
  const isOver = () =>
    found.bytes + hydrated.bytes > limits.bytes ||
    found.rows + hydrated.rows > limits.rows;
  const refuse = () => {
    throw new ConvexError('Spell browser page exceeds its read resource limit');
  };
  return {
    /** Release rows stop being read here, leaving the rest to hydrate a page. */
    isHalfSpent() {
      return found.bytes * 2 > limits.bytes || found.rows * 2 > limits.rows;
    },
    accountRead(value: unknown) {
      if (value === null || value === undefined) return;
      counter.bytes += releaseByteCount(value);
      counter.rows++;
      if (!isTrying && isOver()) refuse();
    },
    noteUnindexedRead() {
      hasUnindexedReads = true;
    },
    /**
     * Whether the page charged reads for a release Spell without an index
     * row: it then ends before the Character's stored rows, which the next
     * call reads on a fresh budget.
     */
    hasUnindexedReads() {
      return hasUnindexedReads;
    },
    /** Hydration from here on, which the half-spent stop does not count. */
    async hydrating<T>(read: () => Promise<T>) {
      counter = hydrated;
      try {
        return await read();
      } finally {
        counter = found;
      }
    },
    /**
     * A row's reads and its hydration, looked ahead on the whole budget:
     * null when they take the page past it, so the page ends before the row
     * and reads nothing more. The row's reads stay charged, so a page's
     * charged reads may pass its budget by the reads of the one row it
     * looked at and left out. A row past the budget on its own, or the
     * call's first, is refused, as without the look-ahead.
     */
    async tryRow<T>(read: () => Promise<T>, isFirst: boolean) {
      const before = {
        bytes: found.bytes + hydrated.bytes,
        rows: found.rows + hydrated.rows,
      };
      isTrying = true;
      let value: T;
      try {
        value = await read();
      } finally {
        isTrying = false;
      }
      if (!isOver()) return { value };
      const bytes = found.bytes + hydrated.bytes - before.bytes;
      const rows = found.rows + hydrated.rows - before.rows;
      if (isFirst || bytes > limits.bytes || rows > limits.rows) refuse();
      return null;
    },
  };
}
/** Browser rows in order, without those whose definition is gone. */
async function hydrateBrowserRows<T, Result>(
  rows: readonly T[],
  read: (row: T) => Promise<Result | null>,
) {
  const results: Result[] = [];
  for (const row of rows) {
    const result = await read(row);
    if (result) results.push(result);
  }
  return results;
}

function boundedBrowserPagination(options: BrowsePagination) {
  const { numItems, maximumRowsRead, maximumBytesRead } = options;
  const readLimits = [
    { value: numItems, maximum: 100 },
    {
      value: maximumRowsRead ?? catalogReleaseLimits.spellPageRows,
      maximum: catalogReleaseLimits.spellPageRows,
    },
    { value: maximumBytesRead ?? 256_000, maximum: 256_000 },
  ];
  if (
    readLimits.some(
      ({ value, maximum }) =>
        !Number.isSafeInteger(value) || value < 1 || value > maximum,
    )
  )
    throw new ConvexError(
      'Spell browsing requires bounded pages, rows and bytes',
    );
  // Preserve native cursor/id/endCursor while bounding the stock React hook,
  // which supplies no read limits itself.
  return {
    ...options,
    maximumRowsRead: maximumRowsRead ?? catalogReleaseLimits.spellPageRows,
    maximumBytesRead: maximumBytesRead ?? 256_000,
  };
}
async function readStoredBrowserRows(
  ctx: ReadCtx,
  args: BrowseArguments,
  paginationOpts: BrowsePagination,
) {
  const search = args.search?.trim();
  return search
    ? await ctx.db
        .query('spellCatalogIndex')
        .withSearchIndex('search_name', (q) => {
          let range = q
            .search('name', search)
            .eq('characterId', args.characterId)
            .eq('castingClassId', args.castingClassId);
          if (!args.includeOtherLists) range = range.eq('available', true);
          if (args.school) range = range.eq('school', args.school);
          return range;
        })
        .paginate(paginationOpts)
    : await browseIndex(ctx, args).paginate(paginationOpts);
}

/**
 * Under a selected release a browser lists in phases (#413 F2): the listed
 * Spells (`release-spells:`, an offset into the sheet's listed order), each
 * release index range (`release-range:<n>:`, the last row read) or the
 * release's search matches (`release-search:<skip>[/<size>]:`, the matches
 * already read of the native search page at a cursor and, once some are,
 * that page's size, then the cursor), then the indexed
 * rows the release does not replace (`release-base:`). The search
 * matches and the indexed rows are each read by a paginated query, so a call
 * that reads search matches ends there and the indexed rows start on the next
 * one (a deployment runs one paginated query per function). One call fills
 * its page across phases, reading at most the page's row budget of release
 * rows. Every call makes progress: a call starts with its budget unspent, so
 * it reads at least one row of its phase or moves to the next, and its page
 * holds a row, its cursor moves, or it is done.
 */
type BrowserPhase =
  | { kind: 'listed'; offset: number }
  | { kind: 'range'; range: number; after: ReleaseRangePosition | null }
  | {
      kind: 'search';
      cursor: string | null;
      /** Matches already read of the native page at `cursor`. */
      skip: number;
      /**
       * That page's size, so a resumed call reads the same page: null before
       * a match of it is read, and in a cursor written before the size was
       * recorded (followups-413 fix r2), which a resumed call reads at the
       * size that cursor's call would have, within the page's row budget.
       */
      size: number | null;
    }
  | { kind: 'base'; cursor: string | null };

function browserPhaseCursor(releaseNumber: number | null, phase: BrowserPhase) {
  if (phase.kind === 'listed')
    return `release-spells:${releaseNumber}:${phase.offset}`;
  if (phase.kind === 'search')
    return `release-search:${releaseNumber}:${phase.skip}${phase.size === null ? '' : `/${phase.size}`}:${phase.cursor ?? ''}`;
  if (phase.kind === 'range')
    return `release-range:${releaseNumber}:${phase.range}:${phase.after ? JSON.stringify([phase.after.name, phase.after.creationTime]) : ''}`;
  return `release-base:${releaseNumber}:${phase.cursor ?? ''}`;
}

function parseOffset(value: string) {
  const offset = Number(value);
  if (!value || !Number.isSafeInteger(offset) || offset < 0)
    throw new ConvexError('Invalid Spell browser cursor');
  return offset;
}

function parseRangePosition(value: string): ReleaseRangePosition | null {
  if (!value) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new ConvexError('Invalid Spell browser cursor');
  }
  if (
    !Array.isArray(parsed) ||
    parsed.length !== 2 ||
    typeof parsed[0] !== 'string' ||
    typeof parsed[1] !== 'number'
  )
    throw new ConvexError('Invalid Spell browser cursor');
  return { name: parsed[0], creationTime: parsed[1] };
}

function parseBrowserPhase(
  releaseNumber: number | null,
  cursor: string | null | undefined,
): BrowserPhase | null {
  if (!cursor) return null;
  const prefix = (name: string) => `${name}:${releaseNumber}:`;
  for (const [name, read] of [
    [
      'release-spells',
      (rest: string): BrowserPhase => ({
        kind: 'listed',
        offset: parseOffset(rest),
      }),
    ],
    [
      'release-search',
      (rest: string): BrowserPhase => {
        // `<skip>:<cursor>` with no size is the form written before the size
        // was recorded; it is still read, so a browser open across the change
        // resumes where it was.
        const split = rest.indexOf(':');
        if (split < 0) throw new ConvexError('Invalid Spell browser cursor');
        const [skip = '', size] = rest.slice(0, split).split('/');
        const phase = {
          kind: 'search' as const,
          skip: parseOffset(skip),
          size: size === undefined ? null : parseOffset(size),
          cursor: rest.slice(split + 1) || null,
        };
        if (phase.size !== null && phase.size <= phase.skip)
          throw new ConvexError('Invalid Spell browser cursor');
        return phase;
      },
    ],
    [
      'release-range',
      (rest: string): BrowserPhase => {
        const split = rest.indexOf(':');
        return {
          kind: 'range',
          range: parseOffset(rest.slice(0, split)),
          after: parseRangePosition(rest.slice(split + 1)),
        };
      },
    ],
    [
      'release-base',
      (rest: string): BrowserPhase => ({ kind: 'base', cursor: rest || null }),
    ],
  ] as const)
    if (cursor.startsWith(prefix(name)))
      return read(cursor.slice(prefix(name).length));
  throw new ConvexError('Invalid Spell browser cursor');
}

/** The phase after `phase`, skipping release phases with nothing in them. */
function nextBrowserPhase(
  phase: BrowserPhase | null,
  {
    listedCount,
    ranges,
  }: { listedCount: number; ranges: readonly ReleaseSpellRange[] },
): BrowserPhase {
  if (!phase)
    return listedCount ? { kind: 'listed', offset: 0 } : rangePhase(ranges, 0);
  if (phase.kind === 'listed') return rangePhase(ranges, 0);
  if (phase.kind === 'range') return rangePhase(ranges, phase.range + 1);
  return { kind: 'base', cursor: null };
}

/** The phase reading `ranges[range]`, or the indexed rows after the last. */
function rangePhase(
  ranges: readonly ReleaseSpellRange[],
  range: number,
): BrowserPhase {
  const next = ranges[range];
  if (!next) return { kind: 'base', cursor: null };
  return next.kind === 'search'
    ? { kind: 'search', cursor: null, skip: 0, size: null }
    : { kind: 'range', range, after: null };
}

export const browse = query({
  args: browseArguments,
  returns: paginationResultValidator(browseRow),
  handler: async (ctx, args) => {
    const { sheet, casting } = await requireSpellcasting({
      ctx,
      scope: args,
      castingClassId: args.castingClassId,
    });
    const paginationOpts = boundedBrowserPagination(args.paginationOpts);
    const { numItems } = paginationOpts;
    const readBudget = createBrowserPageReadBudget(paginationOpts);
    const overlay = await readReleaseSpellOverlay(ctx);
    const releaseTag =
      args.catalogReleaseNumber !== undefined || overlay.release
        ? { catalogReleaseNumber: overlay.releaseNumber }
        : {};
    if (
      args.catalogReleaseNumber !== undefined &&
      args.catalogReleaseNumber !== overlay.releaseNumber
    )
      return { page: [], isDone: true, continueCursor: '' };
    const hydrate = async (row: SpellBrowserRow) => {
      const hydrated = await readBudget.hydrating(() =>
        releaseSpellBrowseRow({
          ctx,
          sheet,
          row,
          list: casting.spellList,
          release: overlay.release,
          readBudget,
        }),
      );
      return hydrated && { ...hydrated, ...releaseTag };
    };
    const release = overlay.release;
    if (!release) {
      const rows = await readStoredBrowserRows(ctx, args, paginationOpts);
      return { ...rows, page: await hydrateBrowserRows(rows.page, hydrate) };
    }
    const spellcasting = {
      sheet,
      castingClassId: args.castingClassId,
      list: casting.spellList,
    };
    const listed = listedReleaseSpellOrder(spellcasting);
    const plan = {
      listedCount: listed.order.length,
      ranges: releaseSpellRanges(casting.spellList, args),
    };
    const cursorOf = (next: BrowserPhase) =>
      browserPhaseCursor(overlay.releaseNumber, next);
    let phase =
      parseBrowserPhase(overlay.releaseNumber, paginationOpts.cursor) ??
      nextBrowserPhase(null, plan);
    const end = parseBrowserPhase(
      overlay.releaseNumber,
      paginationOpts.endCursor,
    );
    type Row = NonNullable<Awaited<ReturnType<typeof hydrate>>>;
    // Rows hydrated as they join the page.
    const shown: Row[] = [];
    let rowsLeft = paginationOpts.maximumRowsRead;
    let hasTried = false;
    let isOverBudget = false;
    /**
     * One candidate row: false, and the page ends before it, when its reads
     * and hydration would take the page past its whole budget.
     */
    const take = async (read: () => Promise<SpellBrowserRow | null>) => {
      const outcome = await readBudget.tryRow(async () => {
        const row = await read();
        return row && (await hydrate(row));
      }, !hasTried);
      hasTried = true;
      if (!outcome) {
        isOverBudget = true;
        return false;
      }
      if (outcome.value) shown.push(outcome.value);
      return true;
    };
    const readRow = (
      row: Doc<'catalogReleaseSpellIndex'>,
      range: ReleaseSpellRange,
    ) =>
      releaseRangeRow({
        ctx,
        row,
        range,
        listed: listed.keys,
        filters: args,
        readBudget,
        ...spellcasting,
      });
    const canRead = () =>
      shown.length < numItems &&
      rowsLeft > 0 &&
      !readBudget.isHalfSpent() &&
      !isOverBudget;
    while (phase.kind !== 'base' && canRead()) {
      if (phase.kind === 'listed') {
        // One listed Spell at a time, each a release row of the page's
        // budget: a call that enters this phase reads at least one.
        let offset = phase.offset;
        while (offset < listed.order.length && canRead()) {
          const key = listed.order[offset];
          const isTaken = await take(async () => {
            const change =
              key === undefined
                ? null
                : await readListedReleaseSpell({
                    ctx,
                    release,
                    key,
                    readBudget,
                    ...spellcasting,
                  });
            return change && isShownReleaseChange(change, args)
              ? change.next
              : null;
          });
          if (!isTaken) break;
          offset++;
          rowsLeft--;
        }
        phase =
          offset < listed.order.length
            ? { kind: 'listed', offset }
            : nextBrowserPhase(phase, plan);
        continue;
      }
      const range = plan.ranges[phase.kind === 'range' ? phase.range : 0];
      if (!range) throw new ConvexError('Invalid Spell browser cursor');
      if (phase.kind === 'search') {
        if (range.kind !== 'search')
          throw new ConvexError('Invalid Spell browser cursor');
        // A call resumes inside the native page it stopped in: it reads the
        // same page again from its cursor, at its size, and skips the
        // matches already read, so no call reads more matches than one page
        // of the page's items and row budget. An end inside the page (a
        // reactive rerun) stops at that match.
        const { skip } = phase;
        const endsInPage =
          end?.kind === 'search' && end.skip > 0 && end.cursor === phase.cursor;
        // A cursor without the page's size reads the page as the call that
        // wrote it would have, its skipped matches and a page more; as any
        // page at the native cursor begins with the same matches, skipping
        // them still shows each match once.
        const size = Math.min(
          phase.size ?? skip + numItems - shown.length,
          rowsLeft,
        );
        if (size <= skip) {
          // A cursor written before the size was recorded can name a match
          // past the row budget, which no bounded call reaches: the stock
          // hook restarts its pages on an `InvalidCursor` error.
          if (phase.size === null)
            throw new ConvexError(
              'InvalidCursor: this Spell browser cursor resumes past the page row budget; the search starts again',
            );
          // Only a request with a smaller row budget than the one that read
          // the page leaves no match of it to read.
          throw new ConvexError(
            'Spell browser page exceeds its read resource limit',
          );
        }
        const matches = await readReleaseSpellSearch(ctx, {
          releaseId: release._id,
          search: range.search,
          filters: args,
          paginationOpts: {
            cursor: phase.cursor,
            endCursor:
              end?.kind === 'search' && end.skip === 0
                ? (end.cursor ?? undefined)
                : undefined,
            numItems: size,
            maximumRowsRead: rowsLeft,
          },
        });
        // The matches read again count toward the page's rows.
        rowsLeft -= Math.min(skip, matches.page.length);
        const last = endsInPage
          ? Math.min(end.skip, matches.page.length)
          : matches.page.length;
        let read = skip;
        while (read < last && canRead()) {
          const match = matches.page[read];
          if (
            !match ||
            !(await take(
              async () => (await readRow(match, range))?.next ?? null,
            ))
          )
            break;
          read++;
          rowsLeft--;
        }
        // The search was this call's paginated query: the next call resumes
        // inside its page (a match left unread, or the end), from its next
        // cursor, or reads the indexed rows.
        const next: BrowserPhase =
          read < matches.page.length || endsInPage
            ? {
                kind: 'search',
                cursor: phase.cursor,
                skip: read,
                size: endsInPage ? end.size : matches.page.length,
              }
            : matches.isDone
              ? nextBrowserPhase(phase, plan)
              : {
                  kind: 'search',
                  cursor: matches.continueCursor,
                  skip: 0,
                  size: null,
                };
        return { page: shown, isDone: false, continueCursor: cursorOf(next) };
      }
      if (range.kind === 'search')
        throw new ConvexError('Invalid Spell browser cursor');
      let after = phase.after;
      let isRangeDone = true;
      for await (const row of readReleaseSpellRange(ctx, {
        releaseId: release._id,
        range,
        filters: args,
        after,
      })) {
        if (
          !canRead() ||
          !(await take(async () => (await readRow(row, range))?.next ?? null))
        ) {
          isRangeDone = false;
          break;
        }
        rowsLeft--;
        after = { name: row.name, creationTime: row._creationTime };
      }
      phase = isRangeDone ? nextBrowserPhase(phase, plan) : { ...phase, after };
    }
    // A page that charged reads for Spells without index rows ends before
    // the Character's stored rows; the next call starts them afresh.
    if (phase.kind !== 'base' || !canRead() || readBudget.hasUnindexedReads())
      return { page: shown, isDone: false, continueCursor: cursorOf(phase) };
    const rows = await readStoredBrowserRows(ctx, args, {
      ...paginationOpts,
      numItems: numItems - shown.length,
      cursor: phase.cursor,
      endCursor: end?.kind === 'base' ? (end.cursor ?? undefined) : undefined,
    });
    const indexed: SpellBrowserRow[] = [];
    for (const row of rows.page)
      if (
        !(await isReplacedByRelease({
          ctx,
          overlay,
          row,
          readBudget,
          ...spellcasting,
        }))
      )
        indexed.push(row);
    return {
      ...rows,
      continueCursor: cursorOf({ kind: 'base', cursor: rows.continueCursor }),
      ...(rows.splitCursor
        ? { splitCursor: cursorOf({ kind: 'base', cursor: rows.splitCursor }) }
        : {}),
      page: [...shown, ...(await hydrateBrowserRows(indexed, hydrate))],
    };
  },
});

type BrowserProbe = {
  ctx: QueryCtx;
  overlay: Awaited<ReturnType<typeof readReleaseSpellOverlay>>;
  listed: Awaited<ReturnType<typeof readListedReleaseSpells>>;
  readBudget: { accountRead(value: unknown): void };
  /** Release and indexed rows the probes may still read. */
  probe: { remaining: number };
  sheet: LoadedCharacterSheet;
  castingClassId: Id<'catalogEntry'>;
  list: ResolvedArchetypeSpellList;
};
type ProbeFilters = BrowseFilters & { isUnrecordedOnly?: boolean };

function isProbeShown(row: SpellBrowserRow, filters: ProbeFilters) {
  return !filters.isUnrecordedOnly || !row.recorded;
}

/**
 * Whether a browser page with these filters would show any row, reading at
 * most `probe.remaining` listed Spells, release and indexed rows together;
 * past that it answers yes (#413 F2: browser info no longer reads the whole
 * release, nor every recorded Spell).
 */
async function hasReleaseBrowserRow(
  probe: BrowserProbe,
  filters: ProbeFilters,
) {
  return (
    !probe.listed.isComplete ||
    probe.listed.changes.some(
      (change) =>
        isShownReleaseChange(change, filters) &&
        isProbeShown(change.next, filters),
    ) ||
    (await hasReleaseRangeRow(probe, filters)) ||
    (await hasIndexedBrowserRow(probe, filters))
  );
}

async function hasReleaseRangeRow(probe: BrowserProbe, filters: ProbeFilters) {
  const { ctx, overlay, listed, readBudget, sheet, castingClassId, list } =
    probe;
  if (!overlay.release) return false;
  for (const range of releaseSpellRanges(list, filters)) {
    if (range.kind === 'search') continue;
    for await (const row of readReleaseSpellRange(ctx, {
      releaseId: overlay.release._id,
      range,
      filters,
      after: null,
    })) {
      if (probe.probe.remaining-- <= 0) return true;
      const change = await releaseRangeRow({
        ctx,
        row,
        range,
        listed: listed.keys,
        filters,
        readBudget,
        sheet,
        castingClassId,
        list,
      });
      if (change && isProbeShown(change.next, filters)) return true;
    }
  }
  return false;
}

async function hasIndexedBrowserRow(
  probe: BrowserProbe,
  filters: ProbeFilters,
) {
  const { ctx, overlay, readBudget, sheet, castingClassId, list } = probe;
  for await (const row of browseIndex(ctx, filters)) {
    if (probe.probe.remaining-- <= 0) return true;
    if (!isProbeShown(row, filters)) continue;
    const isReplaced = await isReplacedByRelease({
      ctx,
      overlay,
      row,
      readBudget,
      sheet,
      castingClassId,
      list,
    });
    if (!isReplaced) return true;
  }
  return false;
}

/** Each distinct value of a release range's level or school, in order. */
async function readReleaseGroupValues(
  ctx: QueryCtx,
  releaseId: Id<'catalogRelease'>,
  classTag: string,
) {
  const levels: (number | null)[] = [];
  const schools: string[] = [];
  for (
    let level: number | null | undefined = undefined;
    levels.length <= maxSpellBrowserMetadataRows;
  ) {
    const after: number | null | undefined = level;
    const row = await ctx.db
      .query('catalogReleaseSpellIndex')
      .withIndex('by_releaseId_and_classTag_and_level_and_name', (q) => {
        const tagged = q.eq('releaseId', releaseId).eq('classTag', classTag);
        return after === undefined ? tagged : tagged.gt('level', after);
      })
      .first();
    if (!row) break;
    levels.push(row.level);
    level = row.level;
  }
  for (
    let school: string | undefined = undefined;
    schools.length <= maxSpellBrowserMetadataRows;
  ) {
    const after: string | undefined = school;
    const row = await ctx.db
      .query('catalogReleaseSpellIndex')
      .withIndex('by_releaseId_and_classTag_and_school_and_name', (q) => {
        const tagged = q.eq('releaseId', releaseId).eq('classTag', classTag);
        return after === undefined ? tagged : tagged.gt('school', after);
      })
      .first();
    if (!row) break;
    schools.push(row.school);
    school = row.school;
  }
  if (
    levels.length > maxSpellBrowserMetadataRows ||
    schools.length > maxSpellBrowserMetadataRows
  )
    throw new ConvexError('Spell catalog has too many levels or schools');
  return { levels, schools };
}

export const browserInfo = query({
  args: {
    ...scope,
    castingClassId: v.id('catalogEntry'),
    includeOtherLists: v.optional(v.boolean()),
    catalogReleaseNumber: v.optional(v.union(v.number(), v.null())),
  },
  returns: v.object({
    levels: v.array(v.number()),
    defaultLevel: v.number(),
    schools: v.array(v.string()),
    catalogReleaseNumber: v.optional(v.union(v.number(), v.null())),
  }),
  handler: async (ctx, args) => {
    const { sheet, casting } = await requireSpellcasting({
      ctx,
      scope: args,
      castingClassId: args.castingClassId,
    });
    const baseRows = await ctx.db
      .query('spellCatalogSummary')
      .withIndex('by_characterId_and_castingClassId_and_kind_and_value', (q) =>
        q
          .eq('characterId', args.characterId)
          .eq('castingClassId', args.castingClassId),
      )
      .take(maxSpellBrowserMetadataRows * 2 + 1);
    if (baseRows.length > maxSpellBrowserMetadataRows * 2)
      throw new ConvexError('Spell catalog has too many levels or schools');
    const overlay = await readReleaseSpellOverlay(ctx);
    const releaseTag =
      args.catalogReleaseNumber !== undefined || overlay.release
        ? { catalogReleaseNumber: overlay.releaseNumber }
        : {};
    if (
      args.catalogReleaseNumber !== undefined &&
      args.catalogReleaseNumber !== overlay.releaseNumber
    )
      return { levels: [], schools: [], defaultLevel: 0, ...releaseTag };
    const highestCastable = Math.max(0, ...casting.castableSpellLevels);
    const castable = [...casting.castableSpellLevels].sort((a, b) => a - b);
    const result = overlay.release
      ? await readReleaseBrowserInfo({
          ctx,
          overlay,
          baseRows,
          args,
          sheet,
          list: casting.spellList,
        })
      : readIndexedBrowserInfo(baseRows, args.includeOtherLists === true);
    const levels = [...new Set(result.levels)].sort((a, b) => a - b);
    const schools = [...new Set(result.schools)].sort();
    const fallback = levels.includes(1) ? 1 : (levels[0] ?? 0);
    if (casting.record === 'none')
      return {
        levels,
        schools,
        defaultLevel: levels.includes(highestCastable)
          ? highestCastable
          : fallback,
        ...releaseTag,
      };
    let defaultLevel = fallback;
    for (const level of castable)
      if (await result.hasUnrecorded(level)) {
        defaultLevel = level;
        break;
      }
    return { levels, defaultLevel, schools, ...releaseTag };
  },
});

/** Browser info from the indexed summary alone, without a selected release. */
function readIndexedBrowserInfo(
  baseRows: readonly Doc<'spellCatalogSummary'>[],
  includeOtherLists: boolean,
) {
  const visible = baseRows.filter(
    (row) => includeOtherLists || row.availableCount > 0,
  );
  return {
    levels: visible.flatMap((row) =>
      row.kind === 'level' && row.value !== null ? [row.value] : [],
    ),
    schools: visible.flatMap((row) =>
      row.kind === 'school' && row.value ? [row.value] : [],
    ),
    hasUnrecorded: (level: number) =>
      baseRows.some(
        (row) =>
          row.kind === 'level' &&
          row.value === level &&
          row.unrecordedCount > 0,
      ),
  };
}

/** The levels and schools any source holds before probing them. */
async function collectReleaseBrowserGroups({
  ctx,
  releaseId,
  baseRows,
  listed,
  tags,
}: {
  ctx: QueryCtx;
  releaseId: Id<'catalogRelease'>;
  baseRows: readonly Doc<'spellCatalogSummary'>[];
  listed: Awaited<ReturnType<typeof readListedReleaseSpells>>;
  tags: readonly string[];
}) {
  const levels = new Set<number | null>(
    baseRows.flatMap((row) => (row.kind === 'level' ? [row.value] : [])),
  );
  const schools = new Set<string>(
    baseRows.flatMap((row) => (row.kind === 'school' ? [row.value] : [])),
  );
  for (const { next } of listed.changes) {
    levels.add(next.level);
    schools.add(next.school);
  }
  for (const tag of tags) {
    const values = await readReleaseGroupValues(ctx, releaseId, tag);
    for (const level of values.levels) levels.add(level);
    for (const school of values.schools) schools.add(school);
  }
  const shownLevels = [...levels].filter((level) => level !== null);
  const shownSchools = [...schools].filter(Boolean);
  if (
    shownLevels.length > maxSpellBrowserMetadataRows ||
    shownSchools.length > maxSpellBrowserMetadataRows
  )
    throw new ConvexError('Spell catalog has too many levels or schools');
  return {
    levels: shownLevels.sort((a, b) => a - b),
    schools: shownSchools.sort(),
  };
}

/**
 * Browser info under a selected release: each level and school any source
 * holds (the indexed summary, the release's list, the listed Spells) that a
 * browser page with it would show.
 */
async function readReleaseBrowserInfo({
  ctx,
  overlay,
  baseRows,
  args,
  sheet,
  list,
}: {
  ctx: QueryCtx;
  overlay: Awaited<ReturnType<typeof readReleaseSpellOverlay>>;
  baseRows: readonly Doc<'spellCatalogSummary'>[];
  args: {
    characterId: Id<'character'>;
    castingClassId: Id<'catalogEntry'>;
    includeOtherLists?: boolean;
  };
  sheet: LoadedCharacterSheet;
  list: ResolvedArchetypeSpellList;
}) {
  const release = overlay.release;
  if (!release) throw new ConvexError('Selected Catalog Release is missing');
  const readBudget = createSpellMetadataReadBudget();
  const spellcasting = { sheet, castingClassId: args.castingClassId, list };
  // Listed Spells, release rows and indexed rows share one probe budget.
  const remaining = { remaining: catalogReleaseLimits.spellPageRows };
  const listed = await readListedReleaseSpells({
    ctx,
    overlay,
    readBudget,
    probe: remaining,
    ...spellcasting,
  });
  const groups = await collectReleaseBrowserGroups({
    ctx,
    releaseId: release._id,
    baseRows,
    listed,
    tags: [
      ...(list.classTag ? [list.classTag] : []),
      ...(args.includeOtherLists ? ['*'] : []),
    ],
  });
  const probe: BrowserProbe = {
    ctx,
    overlay,
    listed,
    readBudget,
    probe: remaining,
    ...spellcasting,
  };
  const { characterId, castingClassId, includeOtherLists } = args;
  const scope = { characterId, castingClassId, includeOtherLists };
  const levels: number[] = [];
  for (const level of groups.levels)
    if (await hasReleaseBrowserRow(probe, { ...scope, spellLevel: level }))
      levels.push(level);
  const schools: string[] = [];
  for (const school of groups.schools)
    if (await hasReleaseBrowserRow(probe, { ...scope, school }))
      schools.push(school);
  return {
    levels,
    schools,
    hasUnrecorded: (level: number) =>
      hasReleaseBrowserRow(probe, {
        characterId,
        castingClassId,
        spellLevel: level,
        isUnrecordedOnly: true,
      }),
  };
}

const importedSpellValidator = zodOutputToConvex(
  importedCatalogEntrySchema.extend({
    detail: importedSpellDetailSchema,
  }),
);
export const installPreparedCatalog = sheetCharacterInternalMutation({
  args: {
    ...scope,
    spells: v.array(importedSpellValidator),
    operationId: v.string(),
  },
  returns: v.array(v.id('catalogEntry')),
  handler: async (ctx, args) => {
    await requireCampaignWrites(ctx);
    const sheet = await loadCharacterSheet(ctx, args, { isWritable: true });
    if (!sheet) throw new ConvexError('Character has no sheet');
    const ids = await installPreparedSpells({
      ctx,
      sheet,
      spells: args.spells,
    });
    await pruneWarningAcceptancesAndRecordChange(ctx, {
      sheet,
      operationId: args.operationId,
    });
    return ids;
  },
});

// The original deletion passed the Write Gate and removed access. Housekeeping
// must finish even if maintenance starts later; it never edits a live Character.
export const cleanupCatalog = internalMutation({
  args: { characterId: v.id('character') },
  returns: v.null(),
  handler: async (ctx, { characterId }) => {
    if (await ctx.db.get('character', characterId))
      throw new ConvexError('Remove the Character before cleaning its catalog');
    let removed = 0;
    for await (const definition of ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId', (q) => q.eq('characterId', characterId))) {
      await deleteSpellCatalogIndex(ctx, definition._id);
      await ctx.db.delete('catalogEntry', definition._id);
      removed += 1;
      const metrics = await ctx.meta.getTransactionMetrics();
      if (
        removed >= 64 ||
        metrics.bytesRead.remaining < 2_000_000 ||
        metrics.bytesWritten.remaining < 2_000_000 ||
        metrics.documentsWritten.remaining < 256
      ) {
        await ctx.scheduler.runAfter(
          0,
          internal.characterSheetSpells.cleanupCatalog,
          { characterId },
        );
        return null;
      }
    }
    if (await cleanupCharacterSpellIndex(ctx, characterId))
      await ctx.scheduler.runAfter(
        0,
        internal.characterSheetSpells.cleanupCatalog,
        { characterId },
      );
    return null;
  },
});
