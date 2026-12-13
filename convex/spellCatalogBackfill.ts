import { ConvexError, v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { readCharacterSheetData } from './lib/characterSheetData';
import {
  indexSpellcastingClasses,
  reconcileSpellDefinition,
} from './lib/spellCatalog';
import { sheetCharacterInternalMutation } from './lib/writeGate';

/**
 * Indexes a sheet Character's casting classes as a class that appears does
 * (`indexSpellcastingClasses`). A Character without a casting class is left
 * without a write.
 */
async function indexCharacter(ctx: MutationCtx, character: Doc<'character'>) {
  if (!character.sheetMode) return;
  const sheet = await readCharacterSheetData(ctx, character);
  const castingClassIds = new Set(
    sheet.calculated.spellcastings.map((casting) => casting.classEntryId),
  );
  const targets = sheet.catalogEntries
    .filter((row) => castingClassIds.has(row._id))
    .map((row) => row._id);
  if (!targets.length) return;
  await indexSpellcastingClasses({ ctx, sheet, castingClassIds: targets });
}

/**
 * spell-copy-index-rows: gives Characters whose casting classes appeared
 * before index rows were written for their own Spells, their campaign's
 * preferred Spell copies and its homebrew Spells those rows. Each call
 * indexes one Character, in creation order, in its own transaction, and
 * schedules the next from the cursor after it, so a Character that fails
 * rolls back only itself and every earlier one stays indexed. The failure
 * names the Character and the arguments that retry it and that skip it.
 * Nothing calls it: the owner starts it with the current write epoch
 * (docs/catalog-import/releases.md, "Spell browser metadata"). Running it
 * again writes nothing.
 */
export const indexCopies = sheetCharacterInternalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  returns: v.null(),
  handler: async (ctx, { cursor = null }) => {
    const { page, isDone, continueCursor } = await ctx.db
      .query('character')
      .paginate({ cursor, numItems: 1 });
    const [character] = page;
    if (character)
      try {
        await indexCharacter(ctx, character);
      } catch (error) {
        const retry = JSON.stringify({ cursor, writeEpoch: ctx.writeEpoch });
        const skip = JSON.stringify({
          cursor: continueCursor,
          writeEpoch: ctx.writeEpoch,
        });
        throw new ConvexError(
          `Spell copy index backfill stopped at Character ${character._id}: ${error instanceof Error ? error.message : String(error)}; to retry it, run it with ${retry}; to skip it, run it with ${skip}`,
        );
      }
    if (!isDone)
      await ctx.scheduler.runAfter(
        0,
        internal.spellCatalogBackfill.indexCopies,
        { cursor: continueCursor, writeEpoch: ctx.writeEpoch },
      );
    return null;
  },
});

/**
 * Whether a homebrew Spell saved to a campaign's catalog is still one for
 * this Character's sheet: the Character is a sheet Character of the
 * campaign, and the definition a Spell of that campaign that is not a copy.
 */
function isSavedSpellFor(
  character: Doc<'character'> | null,
  definition: Doc<'catalogEntry'> | null,
): character is Doc<'character'> {
  return Boolean(
    character?.sheetMode &&
    definition?.scope === 'campaign' &&
    definition.detail.kind === 'spell' &&
    !definition.copiedFrom &&
    definition.campaignId === character.campaignId,
  );
}

/**
 * Indexes a homebrew Spell saved to a campaign's catalog on one other sheet
 * of the campaign, in its own transaction, as the save indexes the saver's
 * sheet: `reconcileSpellDefinition` leaves one row per casting class and
 * writes only the rows that differ, so a sheet already holding some of them
 * gets the rest and a second run writes nothing. Without a signed-in user,
 * it checks for itself and writes nothing when the Character is gone, not a
 * sheet Character or not in the definition's campaign, or when the
 * definition is gone, a copy, or not a Spell of that campaign, or when the
 * Character has a definition of its own of the Spell, whose rows win (as a
 * move away leaves one); a sheet without a casting class gets no row.
 *
 * A sheet read takes from the index, for each `castsSpell` lookup whose
 * Spell the sheet holds no definition of, the definitions its rows name
 * (`readCharacterSheetData`). A row added here can change such a read, and
 * the read recalculates from the rows when it runs; no sheet change is
 * recorded, so what a recorded change stores (the sheet revision and the
 * canonical Character) is brought up to date by the sheet's next change. A
 * turn that fails names the Character and leaves its sheet to
 * `indexCopies`.
 */
export const indexSavedSpell = sheetCharacterInternalMutation({
  args: {
    characterId: v.id('character'),
    catalogEntryId: v.id('catalogEntry'),
  },
  returns: v.null(),
  handler: async (ctx, { characterId, catalogEntryId }) => {
    const character = await ctx.db.get('character', characterId);
    const definition = await ctx.db.get('catalogEntry', catalogEntryId);
    if (!definition || !isSavedSpellFor(character, definition)) return null;
    // A definition of the Character's own of the Spell wins its rows; a row
    // that own definition lacks on a class is the backfill's to give
    // (`indexCopies`), not this turn's.
    const own = await ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId_and_ruleIdentity', (q) =>
        q
          .eq('characterId', characterId)
          .eq('ruleIdentity', definition.ruleIdentity),
      )
      .first();
    if (own) return null;
    try {
      const sheet = await readCharacterSheetData(ctx, character);
      await reconcileSpellDefinition({ ctx, sheet, catalogEntryId });
    } catch (error) {
      throw new ConvexError(
        `Saved Spell ${catalogEntryId} was not indexed for Character ${characterId}, which the Spell copy index backfill indexes: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    return null;
  },
});

/**
 * Characters one page of `scheduleSavedSpellTurns` reads. A Character
 * document is at most 1 MiB, so a page reads at most 7 MiB of Characters
 * and, with the definition, 8 MiB: half of the 16 MiB one transaction may
 * read.
 */
export const savedSpellTurnPage = 7;

/**
 * Schedules, for each sheet Character of a campaign but the saver, the turn
 * that indexes a homebrew Spell saved to the campaign's catalog
 * (`indexSavedSpell`), carrying the save's write epoch. The save schedules
 * the first page; each page reads `savedSpellTurnPage` of the campaign's
 * Characters and schedules the next until the range ends, so to find the
 * other sheets the save reads no Character document, whatever the
 * campaign's size. It writes
 * nothing when the definition is no longer a homebrew Spell of the
 * campaign. A page that fails leaves the sheets from it on to `indexCopies`,
 * as a failed turn leaves its own.
 */
export const scheduleSavedSpellTurns = sheetCharacterInternalMutation({
  args: {
    campaignId: v.id('campaign'),
    catalogEntryId: v.id('catalogEntry'),
    saverId: v.id('character'),
    cursor: v.union(v.string(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const definition = await ctx.db.get('catalogEntry', args.catalogEntryId);
    if (
      definition?.scope !== 'campaign' ||
      definition.campaignId !== args.campaignId ||
      definition.detail.kind !== 'spell' ||
      definition.copiedFrom
    )
      return null;
    const { page, isDone, continueCursor } = await ctx.db
      .query('character')
      .withIndex('by_campaignId', (q) => q.eq('campaignId', args.campaignId))
      .paginate({ cursor: args.cursor, numItems: savedSpellTurnPage });
    for (const character of page)
      if (character._id !== args.saverId && character.sheetMode)
        await ctx.scheduler.runAfter(
          0,
          internal.spellCatalogBackfill.indexSavedSpell,
          {
            characterId: character._id,
            catalogEntryId: args.catalogEntryId,
            writeEpoch: ctx.writeEpoch,
          },
        );
    if (!isDone)
      await ctx.scheduler.runAfter(
        0,
        internal.spellCatalogBackfill.scheduleSavedSpellTurns,
        { ...args, cursor: continueCursor, writeEpoch: ctx.writeEpoch },
      );
    return null;
  },
});
