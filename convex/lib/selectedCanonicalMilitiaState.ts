import { compareValues } from 'convex/values';
import { materializeMilitiaState } from './militiaCharacterStorage';
import { isCharacterSheetAvailable } from './characterSheetAvailability';
import type { Doc, Id } from '../_generated/dataModel';
import type { ReadCtx } from '../types';
import {
  readSelectedCharacterFacts,
  readSelectedCatalogBoundary,
  readSelectedCampaignFactsGeneration,
} from './catalogReleaseBoundary';

type Records = Map<Id<'character'>, Doc<'character'> | null>;

// Workspace names must always come from a current, in-campaign Character.
// Reuse only records read earlier in this same transaction.
export async function readWeekCharacter(
  ctx: ReadCtx,
  id: Id<'character'>,
  records?: Records,
) {
  const cached = records?.get(id);
  if (cached !== undefined) return cached;
  const character = await ctx.db.get('character', id);
  records?.set(id, character);
  return character;
}

/** Only Character facts are versioned; all other militia fields remain live. */
export async function selectedCanonicalMilitiaState(
  ctx: ReadCtx,
  stored: Doc<'canonicalMilitiaState'>,
  records?: Records,
) {
  const state = await materializeMilitiaState(ctx, stored);
  const campaign = await ctx.db.get('campaign', state.campaignId);
  // Ordinary campaigns read the selected Catalog Release under sheet
  // authority; before it only fixture campaigns do.
  if (!(await isCharacterSheetAvailable(ctx, { kind: 'campaign', campaign })))
    return { ...state, storedRevision: state.revision };
  const boundary = await readSelectedCatalogBoundary(ctx);
  const generation = await readSelectedCampaignFactsGeneration(
    ctx,
    state.campaignId,
    boundary,
  );
  const characters = await Promise.all(
    state.snapshot.characters.map(async (facts) => {
      const id = ctx.db.normalizeId('character', facts.characterId);
      if (!id) return facts;
      const selected = await readSelectedCharacterFacts(ctx, id, boundary);
      // A matching projection adds nothing to the campaign's own snapshot.
      // Archive edits publish isActive atomically. Before using any different
      // value, recheck both membership and sheet authority against the record.
      if (!selected || compareValues(selected.facts, facts) === 0) return facts;
      const character = await readWeekCharacter(ctx, id, records);
      if (!character?.sheetMode || character.campaignId !== state.campaignId)
        return facts;
      return { ...selected.facts, isActive: character.isActive };
    }),
  );
  return {
    ...state,
    storedRevision: state.revision,
    revision: state.revision + generation,
    snapshot: { ...state.snapshot, characters },
  };
}

function readStoredMilitiaState(ctx: ReadCtx, militiaId: Id<'militia'>) {
  return ctx.db
    .query('canonicalMilitiaState')
    .withIndex('by_militiaId', (q) => q.eq('militiaId', militiaId))
    .unique();
}

/** A campaign list resolves only visible Characters and enrolled people. */
export async function readStoredCampaignMilitiaState(
  ctx: ReadCtx,
  campaignId: Id<'campaign'>,
) {
  const militia = await ctx.db
    .query('militia')
    .withIndex('by_campaign', (q) => q.eq('campaignId', campaignId))
    .unique();
  if (!militia) return null;
  const state = await readStoredMilitiaState(ctx, militia._id);
  return state?.campaignId === campaignId ? state : null;
}

export async function readSelectedCanonicalMilitiaState(
  ctx: ReadCtx,
  militiaId: Id<'militia'>,
  records?: Records,
) {
  const state = await readStoredMilitiaState(ctx, militiaId);
  return state ? selectedCanonicalMilitiaState(ctx, state, records) : null;
}
