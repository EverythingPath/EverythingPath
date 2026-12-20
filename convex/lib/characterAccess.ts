import { readMilitiaCharacter } from './militiaCharacterStorage';
import { catalogDefinitionBelongsToCharacter } from './catalogCopies';
import { characterNotFound } from '../../src/lib/character-not-found';
import { readStoredCampaignMilitiaState } from './selectedCanonicalMilitiaState';
import {
  projectSelectedCatalogDefinition,
  readSelectedCatalogBoundary,
  readSelectedCharacterFacts,
} from './catalogReleaseBoundary';
import { ConvexError } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { ReadCtx } from '../types';
import { getUserByTokenIdentifier, hasAccessToOrg } from '../user';
import { isCharacterSheetAvailable } from './characterSheetAvailability';
import type { CampaignScope } from '../../src/lib/campaign-scope';
import {
  maxPreparedCharacters,
  maxCharacterChildRows,
} from './characterSheetData';

export async function requireCharacterCampaignAccess(
  ctx: ReadCtx,
  {
    campaignId,
    organizationId,
  }: Pick<CampaignScope, 'campaignId'> &
    Partial<Pick<CampaignScope, 'organizationId'>>,
) {
  const campaign = await ctx.db.get('campaign', campaignId);
  const resolvedOrganizationId = organizationId ?? campaign?.organizationId;
  if (!resolvedOrganizationId)
    throw new ConvexError('No campaign exists for this organization');
  const access = await hasAccessToOrg(ctx, resolvedOrganizationId);
  if (!access) throw new ConvexError('You do not have access to this org');
  if (campaign?.organizationId !== resolvedOrganizationId)
    throw new ConvexError('No campaign exists for this organization');
  return { campaign, access };
}

// A list needs each stored class name, not a full sheet calculation per
// character. Share release projections only within this one campaign read.
// Even on a cache hit the reference must belong to this particular sheet.
function listedClasses(
  ctx: ReadCtx,
  boundary: Awaited<ReturnType<typeof readSelectedCatalogBoundary>>,
) {
  const classes = new Map<
    Id<'catalogEntry'>,
    Promise<Doc<'catalogEntry'> | null>
  >();
  async function load(id: Id<'catalogEntry'>) {
    const row = await ctx.db.get('catalogEntry', id);
    return row?.scope === 'global' && !row.copiedFrom
      ? projectSelectedCatalogDefinition(ctx, row, boundary)
      : row;
  }
  return async (character: Doc<'character'>, id: Id<'catalogEntry'>) => {
    let pending = classes.get(id);
    if (!pending) {
      pending = load(id);
      classes.set(id, pending);
    }
    const row = await pending;
    if (!row) return undefined;
    if (
      !catalogDefinitionBelongsToCharacter(row, character) ||
      row.detail.kind !== 'class'
    )
      throw new ConvexError('Class does not belong to this Character');
    return row.name;
  };
}

type LevelDetails = 'none' | 'militiaOnly';

async function readListedClassLevels(
  ctx: ReadCtx,
  character: Doc<'character'>,
  {
    className,
    levelDetails,
  }: {
    className: ReturnType<typeof listedClasses>;
    levelDetails?: LevelDetails;
  },
) {
  // The record editor needs the ids only when it can remove levels.
  if (levelDetails && levelDetails !== character.sheetMode) return undefined;
  const rows = await ctx.db
    .query('characterSheetEntry')
    .withIndex('by_characterId_and_kind_and_active', (q) =>
      q.eq('characterId', character._id).eq('kind', 'classLevel'),
    )
    .take(maxCharacterChildRows + 1);
  if (rows.length > maxCharacterChildRows)
    throw new ConvexError('Character sheet is too large to load');
  const levels = rows.filter((entry) => entry.kind === 'classLevel');
  const result = [];
  for (const { _id, state } of levels.sort(
    (a, b) => a.state.position - b.state.position,
  )) {
    const name =
      state.classEntryId === null
        ? undefined
        : await className(character, state.classEntryId);
    result.push({
      entryId: _id,
      position: state.position,
      classEntryId: state.classEntryId,
      name: name ?? 'Unspecified Class Level',
    });
  }
  return result;
}

export async function listAccessibleCharacters(
  ctx: ReadCtx,
  args: Partial<CampaignScope> & {
    includeInactive?: boolean;
    levelDetails?: LevelDetails;
  },
) {
  const { campaignId, organizationId } = args;
  const empty = { characters: [], source: null };
  if (!campaignId || !organizationId) return empty;
  const access = await hasAccessToOrg(ctx, organizationId);
  if (!access) return empty;
  const campaign = await ctx.db.get('campaign', campaignId);
  if (campaign?.organizationId !== organizationId) return empty;

  const characters = await ctx.db
    .query('character')
    .withIndex('by_campaignId', (q) => q.eq('campaignId', campaignId))
    .take(4097);
  if (characters.length > 4096)
    throw new ConvexError('Too many Characters to load');
  const visible = args.includeInactive
    ? characters
    : characters.filter((character) => character.isActive);
  const sheetsAvailable = await isCharacterSheetAvailable(ctx, {
    kind: 'campaign',
    campaign,
  });
  if (
    visible.filter((character) => character.sheetMode && sheetsAvailable)
      .length > maxPreparedCharacters
  )
    throw new ConvexError('This campaign exceeds the prepared Character limit');
  // The Character records are already in hand. Resolve each visible sheet
  // once and use the stored snapshot only for roster membership and fallback.
  const source = await readStoredCampaignMilitiaState(ctx, campaignId);
  const publishedFacts = new Map(
    source?.snapshot.characters.map((facts) => [facts.characterId, facts]) ??
      [],
  );
  // Prepared sheets read the selected release; facts outside the militia
  // projection follow that same boundary.
  const boundary =
    sheetsAvailable &&
    (source || visible.some((character) => character.sheetMode))
      ? await readSelectedCatalogBoundary(ctx)
      : undefined;
  const className = boundary && listedClasses(ctx, boundary);
  const listed = await Promise.all(
    visible.map(
      async (
        character,
      ): Promise<
        Doc<'character'> & {
          ownershipAvailable: boolean;
          racialHitDice?: number;
          classLevels?: {
            entryId: Id<'characterSheetEntry'>;
            position: number;
            name: string;
            classEntryId: Id<'catalogEntry'> | null;
          }[];
        }
      > => {
        if (!character.sheetMode || !className) {
          const { sheetMode: _sheetMode, ...legacy } = character;
          return {
            ...legacy,
            ownershipAvailable: sheetsAvailable,
          };
        }
        const selected =
          (await readSelectedCharacterFacts(ctx, character._id, boundary))
            ?.facts ??
          (source?.hasCharacterRows
            ? (await readMilitiaCharacter(ctx, source.militiaId, character._id))
                ?.facts
            : publishedFacts.get(character._id));
        const facts = selected
          ? Object.fromEntries(
              Object.entries(selected).filter(
                ([key]) => key !== 'characterId' && key !== 'isActive',
              ),
            )
          : (character.sheetPermanentFacts ?? {});
        return {
          ...character,
          ...facts,
          isActive: character.isActive,
          ownershipAvailable: sheetsAvailable,
          classLevels: await readListedClassLevels(ctx, character, {
            className,
            levelDetails: args.levelDetails,
          }),
        };
      },
    ),
  );
  return { characters: listed, source };
}

export type CharacterScope = Partial<CampaignScope> & {
  characterId: Id<'character'>;
};

export async function requireScopedCampaignCharacterAccess(
  ctx: ReadCtx,
  args: CharacterScope & Pick<CampaignScope, 'campaignId'>,
) {
  const character = await ctx.db.get('character', args.characterId);
  if (character?.campaignId !== args.campaignId)
    throw new ConvexError(characterNotFound);
  const { campaign, access } = await requireCharacterCampaignAccess(ctx, args);
  return { character, campaign, user: access.user };
}

export async function requireCharacterAccess(
  ctx: ReadCtx,
  args: CharacterScope,
) {
  const character = await ctx.db.get('character', args.characterId);
  if (!character) throw new ConvexError(characterNotFound);
  if (!character.campaignId) {
    const identity = await ctx.auth.getUserIdentity();
    if (
      !identity ||
      character.ownerId !== identity.tokenIdentifier ||
      args.campaignId !== undefined ||
      args.organizationId !== undefined
    )
      throw new ConvexError(characterNotFound);
    const user = await getUserByTokenIdentifier(ctx, identity.tokenIdentifier);
    if (!user) throw new ConvexError(characterNotFound);
    return { character, campaign: null, user };
  }
  if (args.campaignId && args.campaignId !== character.campaignId)
    throw new ConvexError(characterNotFound);
  const campaign = await ctx.db.get('campaign', character.campaignId);
  if (!campaign) throw new ConvexError(characterNotFound);
  const isScoped =
    args.organizationId !== undefined || args.campaignId !== undefined;
  const organizationId = args.organizationId ?? campaign.organizationId;
  const access = await hasAccessToOrg(ctx, organizationId);
  if (!access)
    throw new ConvexError(
      isScoped ? 'You do not have access to this org' : characterNotFound,
    );
  if (campaign.organizationId !== organizationId)
    throw new ConvexError('No campaign exists for this organization');
  return { character, campaign, user: access.user };
}

// Legacy ledger writers remain campaign-scoped until cutover.
export async function requireCampaignCharacterAccess(
  ctx: ReadCtx,
  args: CharacterScope,
) {
  const { character } = await requireCharacterAccess(ctx, args);
  if (!character.campaignId) throw new ConvexError(characterNotFound);
  return character;
}

// Movement must call this again in its publication transaction, after any
// preparation. A prior client check never supplies departure authority.
export async function requireCharacterDepartureAccess(
  ctx: ReadCtx,
  args: CharacterScope,
) {
  const access = await requireCharacterAccess(ctx, args);
  if (!access.campaign) throw new ConvexError('Character is not in a campaign');
  if (access.character.ownerId !== access.user.tokenIdentifier)
    throw new ConvexError(
      'Only the current owner can leave or move a Character',
    );
  return access;
}
