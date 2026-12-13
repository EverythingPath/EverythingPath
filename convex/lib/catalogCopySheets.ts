import { ConvexError } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { buildRecordedCatalogState } from '../characterSheet';
import {
  resolveCharacterSheetGrants,
  type ResolvedSheetEntry,
} from '../../src/lib/character-sheet-grants';
import { remapCatalogReferences } from '../../src/lib/catalog-copy-references';
import {
  findPreferredCampaignCopy,
  projectCampaignCopies,
} from './catalogCopies';
import type { LoadedCharacterSheet } from './characterSheet';
import { maxCharacterChildRows } from './characterSheetData';
import {
  reconcileCopiedSpellcasting,
  reconcileSpellDefinition,
} from './spellCatalog';

/**
 * customize-fanout-limit: one step brings a sheet to what its campaign holds
 * now for one campaign definition (`bringSheetToCampaign`): the caller's
 * sheet in `catalogCopies:customizeForCampaign` and `:editDefinition`, every
 * other sheet of the campaign in a turn of its own
 * (convex/catalogCopyTurns.ts). It does not record the sheet's change; the
 * caller does (`pruneWarningAcceptancesAndRecordChange`).
 */

/**
 * What a campaign holds now for one of its definitions: the definition as
 * it is, and, while it is the campaign's preferred copy of a global
 * original, that original. Null when it is gone or not the campaign's.
 */
export type CampaignDefinition = {
  definition: Doc<'catalogEntry'>;
  originalId: Id<'catalogEntry'> | null;
};
export async function readCampaignDefinition(
  ctx: MutationCtx,
  {
    catalogEntryId,
    campaignId,
  }: { catalogEntryId: Id<'catalogEntry'>; campaignId: Id<'campaign'> },
): Promise<CampaignDefinition | null> {
  const definition = await ctx.db.get('catalogEntry', catalogEntryId);
  if (definition?.scope !== 'campaign' || definition.campaignId !== campaignId)
    return null;
  const originalId = definition.copiedFrom;
  if (!originalId || !definition.campaignPreference)
    return { definition, originalId: null };
  const preferred = await findPreferredCampaignCopy(ctx, {
    campaignId,
    originalId,
  });
  return {
    definition,
    originalId: preferred?._id === definition._id ? originalId : null,
  };
}

/** Character Moves of one Character `arrivedAfter` reads, newest first. */
const movesRead = 32;

/**
 * Whether a Character came to its campaign after `time`: it was created
 * after, or a completed Character Move into the campaign was requested
 * after. Read conservatively: when the newest `movesRead` of its moves were
 * all requested after `time`, it counts as arrived. A move requested
 * before `time` and completed after it is not told apart from one
 * completed before: no stored field records when a move completed.
 */
export async function arrivedAfter(
  ctx: MutationCtx,
  character: Doc<'character'>,
  time: number,
) {
  if (character._creationTime > time) return true;
  const moves = await ctx.db
    .query('characterMove')
    .withIndex('by_characterId', (q) => q.eq('characterId', character._id))
    .order('desc')
    .take(movesRead);
  const oldest = moves.at(-1);
  return (
    moves.some(
      (move) =>
        move._creationTime > time &&
        move.state === 'completed' &&
        move.destinationCampaignId === character.campaignId,
    ) ||
    (moves.length === movesRead &&
      oldest !== undefined &&
      oldest._creationTime > time)
  );
}

/** Points the sheet's rows that name the original at the copy. */
async function repointSheetRows(
  ctx: MutationCtx,
  {
    sheet,
    originalId,
    copyId,
  }: {
    sheet: LoadedCharacterSheet;
    originalId: Id<'catalogEntry'>;
    copyId: Id<'catalogEntry'>;
  },
) {
  sheet.entries = await Promise.all(
    sheet.entries.map(async (row) => {
      const mapped = remapCatalogReferences(row, originalId, copyId);
      if (JSON.stringify(mapped) !== JSON.stringify(row)) {
        const { _id, _creationTime, ...body } = mapped;
        await ctx.db.replace('characterSheetEntry', _id, body);
      }
      return mapped;
    }),
  );
}

type Repoint = {
  previousSheet: LoadedCharacterSheet;
  resultingSheet: LoadedCharacterSheet;
  originalId: Id<'catalogEntry'>;
  copyId: Id<'catalogEntry'>;
};

function resolveGrants(sheet: LoadedCharacterSheet) {
  return resolveCharacterSheetGrants({
    entries: sheet.entries,
    catalogEntries: sheet.catalogEntries,
    characterKind: sheet.character.kind,
  }).allEntries;
}

/** The definition a keyed Grant names, or null for any other row. */
function grantedDefinitionId({ origin, entry }: ResolvedSheetEntry) {
  return origin === 'grant' &&
    'grantKey' in entry &&
    entry.grantKey &&
    'catalogEntryId' in entry
    ? entry.catalogEntryId
    : null;
}

/**
 * The definition a Grant of the previous sheet keeps: the copy for the
 * original, else its campaign definition while the resulting sheet resolves
 * the Grant to another. Null when it needs no pin.
 */
function grantPin(
  previous: ResolvedSheetEntry,
  resultingGrants: readonly ResolvedSheetEntry[],
  { previousSheet, originalId, copyId }: Repoint,
) {
  const previousId = grantedDefinitionId(previous);
  if (!previousId) return null;
  const definition = previousSheet.catalogEntries.find(
    (row) => row._id === previousId,
  );
  if (definition?._id === originalId) return copyId;
  if (definition?.scope !== 'campaign') return null;
  const resulting = resultingGrants.find(
    (row) => row.entry._id === previous.entry._id,
  )?.entry;
  return resulting &&
    'catalogEntryId' in resulting &&
    resulting.catalogEntryId === definition._id
    ? null
    : definition._id;
}

/** Pins one Grant to `desiredId`: its stored row, else a new one. */
async function pinGrant(
  ctx: MutationCtx,
  {
    previous,
    desiredId,
    previousSheet,
    resultingSheet,
  }: Repoint & { previous: ResolvedSheetEntry; desiredId: Id<'catalogEntry'> },
) {
  const stored = resultingSheet.entries.find(
    (row) => row._id === previous.storedEntryId,
  );
  if (stored && 'catalogEntryId' in stored && stored.kind !== 'base') {
    // A Grant already pinned to its definition is left as it is, so the
    // step run again writes nothing.
    if (stored.catalogEntryId === desiredId && stored.catalogOverride) return;
    await ctx.db.patch('characterSheetEntry', stored._id, {
      catalogEntryId: desiredId,
      catalogOverride: true,
    });
    resultingSheet.entries = resultingSheet.entries.map((row) =>
      row._id === stored._id
        ? { ...stored, catalogEntryId: desiredId, catalogOverride: true }
        : row,
    );
    return;
  }
  if (!('grantKey' in previous.entry)) return;
  if (resultingSheet.entries.length >= maxCharacterChildRows)
    throw new ConvexError('Character sheet is too large');
  const id = await ctx.db.insert('characterSheetEntry', {
    ...buildRecordedCatalogState(ctx, previous.entry),
    characterId: previousSheet.character._id,
    catalogEntryId: desiredId,
    active: previous.entry.active,
    grantKey: previous.entry.grantKey,
    catalogOverride: true,
  });
  const row = await ctx.db.get('characterSheetEntry', id);
  if (row) resultingSheet.entries.push(row);
}

/** Grants keep the definitions they resolved to, the copy for the original. */
async function repinCampaignGrants(ctx: MutationCtx, repoint: Repoint) {
  const resultingGrants = resolveGrants(repoint.resultingSheet);
  for (const previous of resolveGrants(repoint.previousSheet)) {
    const desiredId = grantPin(previous, resultingGrants, repoint);
    if (desiredId) await pinGrant(ctx, { ...repoint, previous, desiredId });
  }
}

/**
 * Brings one sheet to what its campaign holds now for one campaign
 * definition (`readCampaignDefinition`). With `repoints` and the
 * definition the campaign's preferred copy of an original, rows naming the
 * original name the copy, Grants keep the definitions they resolved to (the
 * copy for the original), and a copied class's Spell browser rows move to
 * the copy. Then the sheet's catalog takes the definition as it is and its
 * Spell rows follow it; the Spell browser rows and summaries are compared
 * with the sheet's calculation once the caller has calculated it again
 * (`pruneWarningAcceptancesAndRecordChange` with `comparesSpellBrowser`,
 * `reconcileSheetSpellcastings`). Each write is
 * of a stored document that differs from what the step calculates, so a
 * sheet already there gets nothing written, whatever order the campaign's
 * writes on that definition came in. Returns the resulting sheet.
 */
export async function bringSheetToCampaign(
  ctx: MutationCtx,
  {
    sheet: previousSheet,
    target: { definition, originalId },
    repoints,
  }: {
    sheet: LoadedCharacterSheet;
    target: CampaignDefinition;
    repoints: boolean;
  },
) {
  const resultingSheet = {
    ...previousSheet,
    entries: [...previousSheet.entries],
    catalogEntries: [...previousSheet.catalogEntries],
  };
  const copiedFrom = repoints ? originalId : null;
  if (copiedFrom) {
    await repointSheetRows(ctx, {
      sheet: resultingSheet,
      originalId: copiedFrom,
      copyId: definition._id,
    });
    // The persisted origin's rule facts do not change when a campaign
    // chooses a copy. Copied parents retain frozen references; uncopied
    // parents use campaign choices.
    resultingSheet.catalogEntries = projectCampaignCopies([
      ...resultingSheet.catalogEntries.filter(
        (row) => row._id !== definition._id,
      ),
      definition,
    ]);
    await repinCampaignGrants(ctx, {
      previousSheet,
      resultingSheet,
      originalId: copiedFrom,
      copyId: definition._id,
    });
  } else
    resultingSheet.catalogEntries = projectCampaignCopies(
      resultingSheet.catalogEntries.map((row) =>
        row._id === definition._id ? definition : row,
      ),
    );
  const spellSheet = { ctx, sheet: resultingSheet };
  await reconcileSpellDefinition({
    ...spellSheet,
    catalogEntryId: definition._id,
  });
  if (copiedFrom)
    await reconcileCopiedSpellcasting({
      ...spellSheet,
      originalId: copiedFrom,
      copyId: definition._id,
    });
  return resultingSheet;
}
