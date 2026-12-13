import { ConvexError, v, type ObjectType } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import {
  arrivedAfter,
  bringSheetToCampaign,
  readCampaignDefinition,
  type CampaignDefinition,
} from './lib/catalogCopySheets';
import {
  loadCharacterSheetFromAccess,
  pruneWarningAcceptancesAndRecordChange,
  type LoadedCharacterSheet,
} from './lib/characterSheet';
import { sheetCharacterInternalMutation } from './lib/writeGate';

/**
 * customize-fanout-limit: `catalogCopies:customizeForCampaign` and
 * `catalogCopies:editDefinition` (of a campaign definition) bring the
 * caller's sheet to what the campaign holds for the definition in their own
 * transaction, and every other sheet Character of the campaign in a turn of
 * its own. A paged scheduler finds the other sheets (`scheduleTurns`); each
 * turn (`applyToSheet`) loads one sheet and takes the step the write took
 * for the caller's (`bringSheetToCampaign`). The write and each turn cost
 * what an ordinary write on that one sheet costs: neither grows with the
 * campaign's Characters that are not linked to that sheet by a Companion
 * Relationship or a militia.
 */

const turnArgs = {
  /** The campaign definition the write changed: a new copy or an edited definition. */
  catalogEntryId: v.id('catalogEntry'),
  /** The write's operation, recorded on each sheet the turn changes. */
  operationId: v.string(),
  /** The writer's token identifier, as the write committed it, recorded as who changed each sheet. */
  actor: v.string(),
};

/**
 * Characters one page of `scheduleTurns` reads. Every document is at most
 * 1 MiB, and a `.unique()` read takes at most two: the write gate's control
 * row (2 MiB), the definition (1 MiB), the campaign's preferred copy of its
 * original (`readCampaignDefinition`, 2 MiB) and 7 Characters (7 MiB) are
 * at most 12 MiB, under the 16 MiB one transaction may read. A page
 * schedules at most 8 functions.
 */
export const catalogTurnPage = 7;

/**
 * Schedules the first page of `scheduleTurns` for a write the caller's own
 * sheet has just taken, carrying the write's epoch.
 */
export async function scheduleCampaignCatalogTurns(
  ctx: MutationCtx & { writeEpoch: number },
  {
    sheet,
    catalogEntryId,
    operationId,
  }: {
    sheet: LoadedCharacterSheet;
    catalogEntryId: Id<'catalogEntry'>;
    operationId: string;
  },
) {
  const campaignId = sheet.character.campaignId;
  if (!campaignId) return;
  // Two Characters at most: a campaign whose only Character is the caller's
  // has no other sheet to bring along.
  const characters = await ctx.db
    .query('character')
    .withIndex('by_campaignId', (q) => q.eq('campaignId', campaignId))
    .take(2);
  if (characters.every((character) => character._id === sheet.character._id))
    return;
  await ctx.scheduler.runAfter(0, internal.catalogCopyTurns.scheduleTurns, {
    campaignId,
    catalogEntryId,
    callerId: sheet.character._id,
    operationId,
    actor: sheet.actor,
    cursor: null,
    writeEpoch: ctx.writeEpoch,
  });
}

/**
 * Schedules, for each sheet Character of a campaign but the caller, the turn
 * that brings its sheet to what the campaign holds for the definition
 * (`applyToSheet`), carrying the write's epoch; each page reads
 * `catalogTurnPage` of the campaign's Characters and schedules the next
 * until the range ends. It schedules nothing once the definition is gone or
 * no longer the campaign's. An operator runs it again for one campaign and
 * definition with `cursor: null`, the write's arguments and the current
 * write epoch; with no `callerId` the caller's sheet gets a turn too. A turn
 * on a sheet already there writes nothing (`applyToSheet`).
 */
export const scheduleTurns = sheetCharacterInternalMutation({
  args: {
    ...turnArgs,
    campaignId: v.id('campaign'),
    callerId: v.optional(v.id('character')),
    cursor: v.union(v.string(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, { campaignId, callerId, cursor, ...turn }) => {
    if (
      !(await readCampaignDefinition(ctx, {
        catalogEntryId: turn.catalogEntryId,
        campaignId,
      }))
    )
      return null;
    const { page, isDone, continueCursor } = await ctx.db
      .query('character')
      .withIndex('by_campaignId', (q) => q.eq('campaignId', campaignId))
      .paginate({ cursor, numItems: catalogTurnPage });
    for (const character of page)
      if (character._id !== callerId && character.sheetMode)
        await ctx.scheduler.runAfter(
          0,
          internal.catalogCopyTurns.applyToSheet,
          { ...turn, characterId: character._id, writeEpoch: ctx.writeEpoch },
        );
    if (!isDone)
      await ctx.scheduler.runAfter(0, internal.catalogCopyTurns.scheduleTurns, {
        ...turn,
        campaignId,
        ...(callerId ? { callerId } : {}),
        cursor: continueCursor,
        writeEpoch: ctx.writeEpoch,
      });
    return null;
  },
});

/** Whether the Character is either end of a Companion Relationship. */
async function isInCompanionGroup(
  ctx: MutationCtx,
  characterId: Id<'character'>,
) {
  return Boolean(
    (await ctx.db
      .query('companionRelationship')
      .withIndex('by_associatedCharacterId', (q) =>
        q.eq('associatedCharacterId', characterId),
      )
      .first()) ??
    (await ctx.db
      .query('companionRelationship')
      .withIndex('by_companionCharacterId', (q) =>
        q.eq('companionCharacterId', characterId),
      )
      .first()),
  );
}

/**
 * Whether the sheet's own rows are to follow the campaign's preferred copy:
 * the Character was in the campaign when the copy was made. A Character
 * that came after keeps its definitions until it replaces them itself.
 */
export async function followsCampaignCopy(
  ctx: MutationCtx,
  character: Doc<'character'>,
  { definition, originalId }: CampaignDefinition,
) {
  return (
    originalId !== null &&
    !(await arrivedAfter(ctx, character, definition._creationTime))
  );
}

/**
 * What `editDefinition` brings the caller's sheet to: for a campaign
 * definition, what the campaign holds for it now, as a turn would; for any
 * other, the edited definition itself.
 */
export async function readCallerTarget(
  ctx: MutationCtx,
  sheet: LoadedCharacterSheet,
  definition: Doc<'catalogEntry'>,
) {
  const campaignId = sheet.character.campaignId;
  const campaignTarget =
    campaignId && definition.scope === 'campaign'
      ? await readCampaignDefinition(ctx, {
          catalogEntryId: definition._id,
          campaignId,
        })
      : null;
  const target = campaignTarget ?? { definition, originalId: null };
  return {
    sheet,
    target,
    repoints: await followsCampaignCopy(ctx, sheet.character, target),
  };
}

/**
 * Brings a loaded sheet to the campaign's definition and records the change
 * only when a stored document differs from what was stored: the step wrote
 * one of its rows, or, on a sheet that holds the definition (or its
 * original) or is an end of a Companion Relationship, what is calculated
 * from the sheet and stored differs. Any other sheet is not recalculated.
 */
export async function bringAndRecordIfChanged(
  ctx: MutationCtx,
  {
    sheet,
    target,
    repoints,
    operationId,
  }: {
    sheet: LoadedCharacterSheet;
    target: CampaignDefinition;
    repoints: boolean;
    operationId: string;
  },
) {
  const isHeld = sheet.catalogEntries.some(
    (row) => row._id === target.definition._id || row._id === target.originalId,
  );
  const changedSince = (await ctx.meta.getTransactionMetrics()).documentsWritten
    .used;
  const resulting = await bringSheetToCampaign(ctx, {
    sheet,
    target,
    repoints,
  });
  const hasWritten =
    (await ctx.meta.getTransactionMetrics()).documentsWritten.used >
    changedSince;
  if (
    hasWritten ||
    isHeld ||
    (await isInCompanionGroup(ctx, sheet.character._id))
  )
    await pruneWarningAcceptancesAndRecordChange(ctx, {
      sheet: resulting,
      operationId,
      changedSince,
      comparesSpellBrowser: true,
    });
}

const applyArgs = { ...turnArgs, characterId: v.id('character') };
type ApplyArgs = ObjectType<typeof applyArgs>;

/** Loads the turn's sheet as the writer, or null when the turn writes nothing. */
async function loadTurnSheet(ctx: MutationCtx, args: ApplyArgs) {
  const character = await ctx.db.get('character', args.characterId);
  if (!character?.sheetMode || !character.campaignId) return null;
  const target = await readCampaignDefinition(ctx, {
    catalogEntryId: args.catalogEntryId,
    campaignId: character.campaignId,
  });
  const campaign = await ctx.db.get('campaign', character.campaignId);
  if (!target || !campaign) return null;
  const sheet = await loadCharacterSheetFromAccess(
    ctx,
    { character, campaign, user: { tokenIdentifier: args.actor } },
    { isWritable: true },
  );
  return sheet && { sheet, target };
}

/**
 * Brings one sheet Character of the campaign to what the campaign holds for
 * the definition now (`bringSheetToCampaign`), in its own transaction, so
 * the turns of any writes on one definition end, in any order, at what the
 * campaign's definitions finally are. Rows follow a preferred copy only on
 * a sheet whose Character was in the campaign when the copy was made
 * (`followsCampaignCopy`). The change is recorded with the write's
 * operation and writer only when a stored document of the sheet differs
 * (`bringAndRecordIfChanged`), so a turn on a sheet already there, run again
 * at any later time, writes nothing; a sheet another write already brought
 * there carries no remote change.
 *
 * It writes nothing when the Character is gone or has left the campaign or
 * sheet mode, or when the definition is gone or no longer the campaign's.
 * It loads the sheet as the writer the write committed (`actor`), whose
 * account may be gone since. A turn that fails names the Character and the
 * arguments that run it again, and leaves the sheet as it was; other
 * sheets' turns are their own.
 */
export const applyToSheet = sheetCharacterInternalMutation({
  args: applyArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const turn = await loadTurnSheet(ctx, args);
      if (!turn) return null;
      await bringAndRecordIfChanged(ctx, {
        ...turn,
        repoints: await followsCampaignCopy(
          ctx,
          turn.sheet.character,
          turn.target,
        ),
        operationId: args.operationId,
      });
    } catch (error) {
      const again = JSON.stringify({ ...args, writeEpoch: ctx.writeEpoch });
      throw new ConvexError(
        `Campaign catalog turn stopped at Character ${args.characterId}: ${error instanceof Error ? error.message : String(error)}; to run it again, run catalogCopyTurns:applyToSheet with ${again}`,
      );
    }
    return null;
  },
});
