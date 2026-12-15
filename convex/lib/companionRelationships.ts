import { ConvexError } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import {
  readCharacterSheetDataWithBudget,
  type readCharacterSheetData,
} from './characterSheetData';
import { loadPreparedCharacterSheet } from './preparedCharacterSheet';
import {
  createCharacterMoveReadBudget,
  mapCharacterMoveReadError,
  readCharacterMoveResourceLimits,
} from './characterMoveGroup';
import {
  updateCanonicalCharacter,
  updateCanonicalCharacterFacts,
} from './canonicalCharacters';
import {
  hasAvailableSupportingSource,
  readCompanionGraph,
  readCompanionSourceStatus,
  readCompanionSupport,
  type CompanionSupport,
} from './companionRelationshipGraph';
type CompanionSheet = Awaited<ReturnType<typeof readCharacterSheetData>>;
type CompanionGraph = Awaited<ReturnType<typeof readCompanionGraph>>;

/**
 * An associated sheet's companion support in each projection a Companion
 * reads it through: the current calculation, and the permanent one its
 * Militia Character Facts read. The fact reader builds the permanent support
 * the same way (`loadLinkedInputContext`); `companionRefreshCount.integration.test.ts`
 * pins the two equal.
 */
export type CompanionProjectionSupport = {
  current: CompanionSupport;
  permanent: CompanionSupport;
};

export function readCompanionProjectionSupport(
  sheet: CompanionSheet | null,
): CompanionProjectionSupport {
  return {
    current: readCompanionSupport(sheet),
    permanent: readCompanionSupport(
      sheet && {
        ...sheet,
        calculated: {
          ...sheet.permanentCalculated,
          resolvedEntries: sheet.permanentResolvedEntries,
        },
      },
    ),
  };
}

/** Whether one of a link's sources counts in either projection. */
function hasCountingSourceInEitherProjection(
  row: Doc<'companionRelationship'>,
  support: CompanionProjectionSupport | undefined,
) {
  return (
    hasAvailableSupportingSource(row.kind, row.sources, support?.current) ||
    hasAvailableSupportingSource(row.kind, row.sources, support?.permanent)
  );
}

// Sheet edits publish support loss/restoration together with their existing state.
// Reads also derive eligibility, covering ownership/campaign changes and deletion.
export async function reconcileCompanionRelationships(
  ctx: MutationCtx,
  {
    characterId,
    operationId,
    loadedSheets = [],
    previousSupport,
    writtenRelationshipIds = [],
    boundedMove = false,
    defersCatalogImpact = false,
  }: {
    characterId: Id<'character'>;
    operationId?: string;
    loadedSheets?: CompanionSheet[];
    /** The changed Character's support as loaded before the change. */
    previousSupport?: CompanionProjectionSupport;
    /** The relationship rows the caller wrote in this call. */
    writtenRelationshipIds?: readonly Id<'companionRelationship'>[];
    boundedMove?: boolean;
    /**
     * customize-fanout-limit: the Companions downstream get only the facts
     * that differ written, and are returned to be marked for the Catalog
     * Impact Run by the caller, which marks them only if the change wrote a
     * document.
     */
    defersCatalogImpact?: boolean;
  },
): Promise<Id<'character'>[]> {
  const resourceLimits = boundedMove
    ? await readCharacterMoveResourceLimits(ctx)
    : undefined;
  const readBudget = resourceLimits
    ? createCharacterMoveReadBudget(resourceLimits)
    : undefined;
  const graph = await readCompanionGraph(
    ctx,
    characterId,
    loadedSheets,
    readBudget
      ? {
          readBudget,
          readSheet: (endpoint) =>
            readCharacterSheetDataWithBudget(
              ctx,
              endpoint,
              [],
              { resourceLimits, includeAcceptedWarnings: false },
              readBudget,
            ).catch(mapCharacterMoveReadError),
        }
      : {},
  );
  // Relationships whose companion reads the change, whatever their status
  // after it: the rows the caller wrote in this call, every status this
  // reconciliation changes, and every link one of whose sources counted, in
  // either projection, before the change by the caller's before-state.
  const readers = new Set(writtenRelationshipIds);
  for (const row of graph.relationships.values()) {
    const state = graph.states.get(row._id);
    const supportBefore =
      row.associatedCharacterId === characterId ? previousSupport : undefined;
    const hasChangedAvailability =
      supportBefore &&
      row.sources.some(
        (source) =>
          JSON.stringify(
            readCompanionSourceStatus(row.kind, source, supportBefore.current),
          ) !==
          JSON.stringify(
            readCompanionSourceStatus(
              row.kind,
              source,
              graph.support.get(characterId),
            ),
          ),
      );
    const hasChangedStatus = state !== undefined && state.status !== row.status;
    // Status and attribution follow the current calculation. A link whose
    // source standing changed is attributed to the operation even when it
    // reads nothing before or after the change.
    if (state && (hasChangedStatus || (operationId && hasChangedAvailability)))
      await ctx.db.patch('companionRelationship', row._id, {
        status: state.status,
        ...(operationId ? { lastOperationId: operationId } : {}),
      });
    if (
      hasChangedStatus ||
      (supportBefore &&
        row.status !== 'replaced' &&
        hasCountingSourceInEitherProjection(row, supportBefore))
    )
      readers.add(row._id);
  }
  // Every Character downstream of the change reads it through a linked input:
  // its companions, theirs and so on, whatever the relationship kind.
  const downstream = listDownstreamCompanions(graph, characterId, readers);
  if (downstream.length > maxCompanionFactRefreshes)
    throw new ConvexError(
      'This Companion group is too large to change at once. Switch off the supporting sources of a Companion you no longer use, then try again.',
    );
  // Their Militia Character Facts refresh with the change. The canonical
  // writer increments revisions only when those facts change.
  const deferred: Id<'character'>[] = [];
  for (const companionId of downstream) {
    const character = graph.characters.get(companionId);
    if (!character) continue;
    if (defersCatalogImpact) {
      const current = await ctx.db.get('character', companionId);
      if (!current) continue;
      if (current.sheetMode) deferred.push(companionId);
      await updateCanonicalCharacterFacts(ctx, current);
      continue;
    }
    if (!boundedMove) {
      await updateCanonicalCharacter(ctx, companionId);
      continue;
    }
    const limits = await readCharacterMoveResourceLimits(ctx);
    const sheet = await loadPreparedCharacterSheet(
      ctx,
      character,
      undefined,
      {
        resourceLimits: limits,
        trustedLinkedInputs: true,
        includeAcceptedWarnings: false,
      },
      createCharacterMoveReadBudget(limits),
    ).catch(mapCharacterMoveReadError);
    await updateCanonicalCharacter(ctx, companionId, sheet);
  }
  return deferred;
}

/**
 * The most Characters one change refreshes downstream. Each refresh loads the
 * Companion's prepared sheet and its associated Character's sheet within the
 * same transaction, so the traversal is bounded well below the relationship
 * graph's own 1,024-row limit; a larger linked group refuses the change
 * rather than leave stale facts. Representative groups stay far smaller; the
 * bound is revisited once the per-refresh read budget is measured.
 */
export const maxCompanionFactRefreshes = 16;

/**
 * Whether a relationship's companion reads its associated Character before
 * or after this change: one of `readers`, an active link, or an interrupted
 * one with a source that still counts in either projection. Other links,
 * replaced history and links with no counting source before or after the
 * change, read nothing from it: they never refresh or count toward the
 * bound, even when the change attributes them.
 */
function doesReadAssociated(
  row: Doc<'companionRelationship'>,
  {
    graph,
    readers,
    supportAfter,
  }: {
    graph: CompanionGraph;
    readers: Set<Id<'companionRelationship'>>;
    supportAfter: (
      characterId: Id<'character'>,
    ) => CompanionProjectionSupport | undefined;
  },
) {
  const status = graph.states.get(row._id)?.status ?? row.status;
  return (
    readers.has(row._id) ||
    status === 'active' ||
    (status === 'interrupted' &&
      hasCountingSourceInEitherProjection(
        row,
        supportAfter(row.associatedCharacterId),
      ))
  );
}

function listDownstreamCompanions(
  graph: CompanionGraph,
  characterId: Id<'character'>,
  readers: Set<Id<'companionRelationship'>>,
) {
  // The graph reads a sheet, and decides support, only for an associated
  // Character with a source on its sheet; any other source counts as named.
  const supports = new Map<Id<'character'>, CompanionProjectionSupport>();
  const supportAfter = (id: Id<'character'>) => {
    if (!graph.support.has(id)) return undefined;
    let support = supports.get(id);
    if (!support) {
      support = readCompanionProjectionSupport(graph.sheets.get(id) ?? null);
      supports.set(id, support);
    }
    return support;
  };
  const pending = [characterId];
  const visited = new Set<Id<'character'>>([characterId]);
  for (const id of pending)
    for (const row of graph.relationships.values())
      if (
        row.associatedCharacterId === id &&
        !visited.has(row.companionCharacterId) &&
        doesReadAssociated(row, { graph, readers, supportAfter })
      ) {
        visited.add(row.companionCharacterId);
        pending.push(row.companionCharacterId);
      }
  return pending.slice(1);
}
