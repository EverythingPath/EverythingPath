import { characterNotFound } from '../../src/lib/character-not-found';
import { characterSheetSubject } from '../../src/lib/character-sheet-availability';
import { isCharacterSheetAvailable } from './characterSheetAvailability';
import {
  readSelectedCatalogBoundary,
  readCharacterFactSelection,
} from './catalogReleaseBoundary';
import { saveMilitiaCharacter } from './militiaCharacterStorage';
import { ConvexError, v } from 'convex/values';
import { markCatalogImpactDirty } from './catalogReleaseImpact';
import { calculateMilitiaCharacterFacts } from './militiaCharacterFacts';
import { zodOutputToConvex } from 'convex-helpers/server/zod4';
import type { MutationCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { militiaSetupSchema } from '../../src/lib/canonical-setup';
import {
  militiaSnapshotSchema,
  weeklySourceKey,
} from '../../src/lib/canonical-weekly-source';
import {
  mirrorRosterKinds,
  normalizeCharacterKind,
  type CharacterKind,
  type SubmittedKind,
} from '../../src/lib/character-kind';

export async function updateCanonicalCharacter(
  ctx: MutationCtx,
  characterId: Id<'character'>,
  preparedSheet?: Parameters<typeof calculateMilitiaCharacterFacts>[2],
) {
  const character = await ctx.db.get('character', characterId);
  if (!character) throw new ConvexError(characterNotFound);
  if (character.sheetMode) await markCatalogImpactDirty(ctx, characterId);
  await updateCanonicalCharacterFacts(ctx, character, {
    preparedSheet,
    isEdit: true,
  });
}

type SheetRevision = Required<
  Pick<
    Doc<'character'>,
    'sheetRevision' | 'sheetLastOperationId' | 'sheetUpdatedBy'
  >
>;
type FactSelection = Pick<
  Awaited<ReturnType<typeof readSelectedCatalogBoundary>>,
  'control'
>;

type FactUpdate = {
  preparedSheet?: Parameters<typeof calculateMilitiaCharacterFacts>[2];
  revision?: SheetRevision;
  selection?: FactSelection;
  isEdit?: boolean;
};

/**
 * The builder and campaign editor can both save text without a rules pass.
 * Keep the full refresh for a sheet that has not published current facts yet.
 * Only the builder advances the sheet revision on a text edit.
 */
export async function tryEditCharacterText(
  ctx: MutationCtx,
  character: Doc<'character'>,
  {
    name,
    description,
    revision,
  }: Pick<Doc<'character'>, 'name' | 'description'> & {
    revision?: SheetRevision;
  },
) {
  const boundary = await readSelectedCatalogBoundary(ctx);
  if (name === character.name && description === character.description)
    return true;
  const { live } = await readCharacterFactSelection(
    ctx,
    character._id,
    boundary,
  );
  if (
    live?.releaseNumber !== (boundary.control?.releaseNumber ?? null) ||
    live.facts.isActive !== character.isActive
  )
    return false;
  await ctx.db.patch('character', character._id, {
    name,
    description,
    ...revision,
  });
  await markCatalogImpactDirty(ctx, character._id, boundary);
  await updateMilitiaEntry(ctx, character, {
    facts: live.facts,
    previous: live.facts,
    isEdit: true,
  });
  return true;
}

/** Write the permanent facts and optional sheet revision in one Character patch. */
export async function updateCanonicalCharacterFacts(
  ctx: MutationCtx,
  character: Doc<'character'>,
  { preparedSheet, revision, selection, isEdit = false }: FactUpdate = {},
) {
  const characterId = character._id;
  const facts = await calculateMilitiaCharacterFacts(
    ctx,
    character,
    preparedSheet,
    { trustedLinkedInputs: true },
  );
  if (character.sheetMode) {
    const {
      characterId: _characterId,
      isActive: _isActive,
      ...permanentFacts
    } = facts;
    const sheetPermanentFacts = {
      ...permanentFacts,
      racialHitDice: facts.racialHitDice ?? 0,
    };
    if (
      revision ||
      weeklySourceKey(character.sheetPermanentFacts ?? null) !==
        weeklySourceKey(sheetPermanentFacts)
    )
      await ctx.db.patch('character', characterId, {
        ...revision,
        sheetPermanentFacts,
      });
  }
  const previous = await publishLiveCharacterFacts(ctx, character, {
    facts,
    selection,
  });
  await updateMilitiaEntry(ctx, character, {
    facts,
    previous,
    isEdit: isEdit || revision !== undefined,
  });
}

type MilitiaFacts = Awaited<ReturnType<typeof calculateMilitiaCharacterFacts>>;

async function updateMilitiaEntry(
  ctx: MutationCtx,
  character: Doc<'character'>,
  update: {
    facts: MilitiaFacts;
    previous: MilitiaFacts | null;
    isEdit: boolean;
  },
) {
  const { campaignId } = character;
  if (!campaignId) return;
  const militia = await ctx.db
    .query('militia')
    .withIndex('by_campaign', (q) => q.eq('campaignId', campaignId))
    .unique();
  if (!militia) return;
  // A record without a sheet skips publication. Keep the compatibility check
  // on writes to a militia whose other members can have selected facts.
  if (!character.sheetMode && (await canPublishSheetFacts(ctx, character)))
    await readSelectedCatalogBoundary(ctx);

  await saveMilitiaCharacter(ctx, militia, {
    ...update,
    kind: character.kind,
  });
}

// Before sheet authority only fixture and demo Characters use selected facts.
async function canPublishSheetFacts(
  ctx: MutationCtx,
  character: Doc<'character'>,
) {
  const campaign = character.campaignId
    ? await ctx.db.get('campaign', character.campaignId)
    : null;
  return isCharacterSheetAvailable(
    ctx,
    characterSheetSubject(character, campaign),
  );
}

async function publishLiveCharacterFacts(
  ctx: MutationCtx,
  character: Doc<'character'>,
  { facts, selection }: { facts: MilitiaFacts; selection?: FactSelection },
) {
  if (!character.sheetMode) return null;
  if (!(await canPublishSheetFacts(ctx, character))) return null;
  const boundary = selection ?? (await readSelectedCatalogBoundary(ctx));
  const { live: existingFacts, selected: previousFacts } =
    await readCharacterFactSelection(ctx, character._id, boundary);
  const record = {
    characterId: character._id,
    facts: { ...facts, characterId: character._id },
    generation: previousFacts?.generation ?? 0,
    releaseNumber: boundary.control?.releaseNumber ?? null,
  };
  if (existingFacts) {
    const { _id, _creationTime, ...stored } = existingFacts;
    // Equal facts leave the live projection, and every reader, untouched.
    if (weeklySourceKey(stored) !== weeklySourceKey(record))
      await ctx.db.replace('catalogCharacterFacts', _id, record);
  } else await ctx.db.insert('catalogCharacterFacts', record);
  return previousFacts?.facts ?? null;
}

// A live source about to be written, with every roster kind resolved against
// the campaign's current records, so a stale or old-client payload can never
// restore an earlier kind. People without a record in this campaign keep their
// own kind; reference checks decide whether they may stay.
export async function withCurrentRecordKinds<
  Snapshot extends {
    roster: { people: { characterId: string; kind: CharacterKind }[] };
  },
>(
  ctx: MutationCtx,
  campaignId: Id<'campaign'>,
  snapshot: Snapshot,
): Promise<Snapshot> {
  const records = [];
  for (const { characterId } of snapshot.roster.people) {
    const id = ctx.db.normalizeId('character', characterId);
    const record = id && (await ctx.db.get('character', id));
    if (record?.campaignId === campaignId)
      records.push({ characterId, kind: record.kind });
  }
  return {
    ...snapshot,
    roster: mirrorRosterKinds(snapshot.roster, records),
  };
}

// B3: a browser still on a bundle from before #180 may submit the legacy
// roster labels officer_npc and other_npc with a Setup or Militia correction.
// Storage takes only PC or NPC, so these argument validators accept the old
// labels and `withSubmittedKindsNormalized` maps them before parsing. Remove
// them with B3 and use the stored validators directly.
const submittedKindValidator = v.union(
  v.literal('pc'),
  v.literal('officer_npc'),
  v.literal('other_npc'),
  v.literal('npc'),
);
const snapshotValidator = zodOutputToConvex(militiaSnapshotSchema);
const { roster } = snapshotValidator.fields;
export const submittedSnapshotValidator = v.object({
  ...snapshotValidator.fields,
  roster: v.object({
    ...roster.fields,
    people: v.array(
      v.object({
        ...roster.fields.people.element.fields,
        kind: submittedKindValidator,
      }),
    ),
  }),
});
const setupValidator = zodOutputToConvex(militiaSetupSchema);
export const submittedSetupValidator = v.object({
  ...setupValidator.fields,
  state: v.object({
    ...setupValidator.fields.state.fields,
    militiaSnapshot: submittedSnapshotValidator,
  }),
});

export function withSubmittedKindsNormalized<
  Snapshot extends {
    roster: { people: { characterId: string; kind: SubmittedKind }[] };
  },
>(snapshot: Snapshot) {
  return {
    ...snapshot,
    roster: {
      ...snapshot.roster,
      people: snapshot.roster.people.map((person) => ({
        ...person,
        kind: normalizeCharacterKind(person.kind),
      })),
    },
  };
}
