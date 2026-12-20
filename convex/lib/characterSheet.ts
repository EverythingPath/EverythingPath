import { characterNotFound } from '../../src/lib/character-not-found';
import { characterSheetSubject } from '../../src/lib/character-sheet-availability';
import {
  projectCampaignCopies,
  type CatalogLoadReference,
} from './catalogCopies';
import { readSelectedCatalogBoundary } from './catalogReleaseBoundary';
import { markCatalogImpactDirty } from './catalogReleaseImpact';
import {
  listSheetReferences,
  requireAcceptedNewReferences,
} from './sheetReleaseReferences';
import { listCatalogReferences } from '../../src/lib/catalog-copy-references';
import { resolveCharacterSheetGrants } from '../../src/lib/character-sheet-grants';
import { ConvexError } from 'convex/values';
import { representativeRaceCatalog } from './representativeRaceCatalog';
import { representativeClassCatalog } from './representativeClassCatalog';
import { representativeSpellCatalog } from './representativeSpellCatalog';
import { installPreparedSpells } from './spellCatalogInstall';
import {
  indexSpellcastingClasses,
  reconcileSheetSpellcastings,
  reconcileSpellcastingDefinition,
} from './spellCatalog';
import type { ResolvedArchetypeSpellList } from '../../src/lib/character-sheet-archetype-casting';
import { representativeArchetypeCatalog } from './representativeArchetypeCatalog';
import { representativeWeaponCatalog } from './representativeWeaponCatalog';
import {
  representativeEquipmentCatalog,
  representativeWondrousItemCatalog,
  representativeItemAbilityCatalog,
  representativeMagicItemCatalog,
} from './representativeItemCatalog';
import { representativeGrantedSpellCatalog } from './representativeSpellcastingCatalog';
import { representativeSelectionCatalog } from './representativeSelectionCatalog';
import { seedRepresentativeCatalog } from './representativeSeeds';
import {
  readCompanionProjectionSupport,
  reconcileCompanionRelationships,
} from './companionRelationships';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import type { ReadCtx } from '../types';
import {
  abilityKeys,
  abilityTargets,
  defaultAbilityScores,
  defaultCreationSettings,
  type AbilityScores,
  type SheetWarning,
} from '../../src/lib/character-sheet';
import { requireCharacterAccess, type CharacterScope } from './characterAccess';
import {
  campaignSheetsUnavailable,
  isCharacterSheetAvailable,
} from './characterSheetAvailability';
import {
  updateCanonicalCharacter,
  updateCanonicalCharacterFacts,
  tryEditCharacterText,
} from './canonicalCharacters';
import {
  cleanupCharacterSpellIndex,
  deleteSpellCatalogIndex,
} from './spellCatalog';
import { internal } from '../_generated/api';
import {
  calculateActiveCharacterSheet,
  readCompatibleActiveRelease,
} from './catalogReleaseCompatibility';
import { warningsForAcceptanceThroughDormancy } from '../../src/lib/character-sheet-dormant-acceptance';
import { applyCompanionToSheet } from './characterSheetCompanion';
import {
  buildCharacterSheetInput,
  readCharacterSheetData,
  readCharacterSheetDataWithBudget,
  type CharacterSheetReadOptions,
  createReadBudget,
  maxCharacterChildRows,
  maxAcceptedWarnings,
  requireAbilityScore,
  requireWholeCalculatedAbilities,
} from './characterSheetData';

export function isManualCatalogEntry(
  entry: Doc<'catalogEntry'>,
): entry is Extract<Doc<'catalogEntry'>, { detail: { kind: 'manual' } }> {
  return entry.detail.kind === 'manual';
}

const seededRuleIdentities = new Set<string>(
  [
    ...representativeSelectionCatalog,
    ...representativeClassCatalog,
    ...representativeArchetypeCatalog,
    ...representativeWeaponCatalog,
    ...representativeEquipmentCatalog,
    ...representativeWondrousItemCatalog,
    ...representativeItemAbilityCatalog,
    ...representativeMagicItemCatalog,
    ...representativeRaceCatalog,
    ...representativeGrantedSpellCatalog,
  ].map((definition) => definition.ruleIdentity),
);

/** Rows every new sheet seeds; they outlive any entry that references them. */
export function isSeededCatalogEntry(entry: Doc<'catalogEntry'>) {
  return (
    entry.scope === 'character' &&
    entry.copiedFrom === undefined &&
    seededRuleIdentities.has(entry.ruleIdentity)
  );
}

// The flat level and ability columns of a Character whose statistics live on
// its sheet.
export const flatStatisticPlaceholders = {
  level: 1,
  ...defaultAbilityScores,
};

/**
 * Refuses outside E2E fixture campaigns whatever the authority: the gate
 * sheet authority does not open yet, in-app campaign deletion (#413 F7c).
 * The builder's gates and the lifecycle returns decide through
 * `characterSheetAvailability`.
 */
export function requireFixtureCampaign(
  campaign: Doc<'campaign'>,
  message = campaignSheetsUnavailable,
) {
  if (!campaign.e2eFixture) throw new ConvexError(message);
}

export function requireCharacterLevel(level: number) {
  if (!Number.isInteger(level) || level < 0 || level >= maxCharacterChildRows)
    throw new ConvexError(
      `Enter a whole level between 0 and ${maxCharacterChildRows - 1}`,
    );
}

export async function insertClassLevel(
  ctx: MutationCtx,
  characterId: Id<'character'>,
  position: number,
) {
  const entryId = await ctx.db.insert('characterSheetEntry', {
    characterId,
    kind: 'classLevel',
    active: true,
    state: { kind: 'classLevel', classEntryId: null, position, hpGained: null },
  });
  const entry = await ctx.db.get('characterSheetEntry', entryId);
  if (entry?.kind !== 'classLevel')
    throw new ConvexError('Class Level is unavailable');
  return entry;
}

export async function initializeCharacterSheet(
  ctx: MutationCtx,
  {
    characterId,
    operationId,
    updatedBy,
    sheetMode = 'full',
    level = 1,
    scores = defaultAbilityScores,
  }: {
    characterId: Id<'character'>;
    operationId: string;
    updatedBy: string;
    sheetMode?: 'militiaOnly' | 'full';
    level?: number;
    scores?: AbilityScores;
  },
) {
  requireCharacterLevel(level);
  for (const ability of abilityKeys) requireAbilityScore(scores[ability]);
  const existing = await ctx.db
    .query('characterSheetEntry')
    .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
    .first();
  if (existing) throw new ConvexError('Character already has a sheet');
  const character = await ctx.db.get('character', characterId);
  if (!character) throw new ConvexError(characterNotFound);
  const campaign = character.campaignId
    ? await ctx.db.get('campaign', character.campaignId)
    : null;
  // Representative seeds are fixture and demo data; production sheets get none.
  const isPrepared = character.campaignId
    ? Boolean(campaign?.e2eFixture)
    : Boolean(character.sheetDemo);
  const catalogEntryId = await ctx.db.insert('catalogEntry', {
    scope: 'character',
    characterId,
    name: 'Base scores',
    ruleIdentity: `base:${characterId}`,
    stacksWithItself: false,
    detail: { kind: 'base' },
    sources: [],
    modifiers: abilityKeys.map((ability) => ({
      target: abilityTargets[ability],
      bonusType: 'base',
      value: scores[ability],
    })),
  });
  await ctx.db.insert('characterSheetEntry', {
    characterId,
    kind: 'base',
    active: true,
    catalogEntryId,
    state: {
      kind: 'base',
      ...defaultCreationSettings,
    },
  });
  if (isPrepared) {
    // Isolated prepared sheets carry representative definitions, not a Catalog Release.
    await seedRepresentativeCatalog(
      {
        insert: (definition) => ctx.db.insert('catalogEntry', definition),
        replace: (id, definition) =>
          ctx.db.replace('catalogEntry', id, definition),
        patch: (id, fields) => ctx.db.patch('catalogEntry', id, fields),
      },
      characterId,
    );
  }
  for (let position = 1; position <= level; position++)
    await insertClassLevel(ctx, characterId, position);
  await ctx.db.patch('character', characterId, {
    sheetMode,
    sheetRevision: 1,
    sheetLastOperationId: operationId,
    sheetUpdatedBy: updatedBy,
  });
  if (isPrepared) {
    const character = await ctx.db.get('character', characterId);
    if (!character) throw new ConvexError(characterNotFound);
    const sheet = await readCharacterSheetData(ctx, character);
    for (
      let offset = 0;
      offset < representativeSpellCatalog.length;
      offset += 64
    )
      await installPreparedSpells({
        ctx,
        sheet,
        spells: representativeSpellCatalog.slice(offset, offset + 64),
      });
  }
  await updateCanonicalCharacter(ctx, characterId);
}

export async function loadCharacterSheet(
  ctx: ReadCtx,
  args: CharacterScope,
  {
    isWritable = false,
    isCompanionInputSkipped = false,
  }: {
    isWritable?: boolean;
    isCompanionInputSkipped?: boolean;
  } = {},
) {
  const access = await requireCharacterAccess(ctx, args);
  return await loadCharacterSheetFromAccess(ctx, access, {
    isWritable,
    isCompanionInputSkipped,
    additionalReferences: listCatalogReferences(args).map((reference) => ({
      ...reference,
      refusalMessage:
        reference.kind === 'condition'
          ? 'Modifier reference does not belong to this Character'
          : reference.kind === 'class'
            ? 'Class does not belong to this Character'
            : 'Catalog Entry does not belong to this Character',
    })),
  });
}

/**
 * sheet-write-release-check: what a function execution keeps on its own
 * `ctx` object, per Character: the before-set its first writable load
 * stamped, and the references of rows it removed before that load.
 */
const releaseReferenceStamps = Symbol('releaseReferenceStamps');
type ReleaseReferenceStamp = {
  before?: readonly string[];
  removed: string[];
};
function isStampMap(
  value: unknown,
): value is Map<string, ReleaseReferenceStamp> {
  return value instanceof Map;
}
function readStamp(ctx: ReadCtx, characterId: Id<'character'>) {
  const found: unknown = Reflect.get(ctx, releaseReferenceStamps);
  const stamps = isStampMap(found)
    ? found
    : new Map<string, ReleaseReferenceStamp>();
  if (!isStampMap(found)) Reflect.set(ctx, releaseReferenceStamps, stamps);
  const stamp = stamps.get(characterId) ?? { removed: [] };
  stamps.set(characterId, stamp);
  return stamp;
}

/**
 * Keeps the references of rows a mutation removes before its first writable
 * load of the Character, so that load's before-set still holds them.
 */
export function rememberRemovedRows(
  ctx: ReadCtx,
  characterId: Id<'character'>,
  rows: readonly Doc<'characterSheetEntry'>[],
) {
  const stamp = readStamp(ctx, characterId);
  if (stamp.before === undefined)
    stamp.removed.push(...listSheetReferences(rows));
}

/**
 * The before-set of the end-of-write check: at this execution's first
 * writable load of the Character, the references of the loaded rows, their
 * Grant targets and the rows removed before the load; any later writable
 * load in the same execution, which may follow a write, gets it unchanged.
 */
function stampReleaseReferences(
  ctx: ReadCtx,
  characterId: Id<'character'>,
  loaded: () => readonly string[],
) {
  const stamp = readStamp(ctx, characterId);
  stamp.before ??= [...new Set([...loaded(), ...stamp.removed])].sort();
  return stamp.before;
}

type CharacterAccess = Awaited<ReturnType<typeof requireCharacterAccess>>;
async function checkSheetAvailability(
  ctx: ReadCtx,
  { character, campaign }: Pick<CharacterAccess, 'character' | 'campaign'>,
  isWritable: boolean,
) {
  const isAvailable = await isCharacterSheetAvailable(
    ctx,
    characterSheetSubject(character, campaign),
  );
  if (isWritable && !isAvailable)
    throw new ConvexError(
      campaign
        ? campaignSheetsUnavailable
        : "Editing isn't available for this character sheet yet.",
    );
  return isAvailable;
}

async function requireWritableRecord(
  ctx: MutationCtx,
  access: CharacterAccess,
) {
  await checkSheetAvailability(ctx, access, true);
  const { character } = access;
  if (!character.sheetMode) throw new ConvexError('Character has no sheet');
}

/** Name and description are absent from both rules inputs and militia facts. */
export async function editSheetText(
  ctx: MutationCtx,
  access: CharacterAccess,
  {
    name,
    description,
    operationId,
  }: { name: string; description: string; operationId: string },
) {
  await requireWritableRecord(ctx, access);
  const { character, user } = access;
  return tryEditCharacterText(ctx, character, {
    name,
    description,
    revision: sheetRevisionFields(character, user.tokenIdentifier, operationId),
  });
}

/** Daily counters are independent of calculations and live on the base entry. */
export async function loadWritablePlayBase(
  ctx: MutationCtx,
  args: CharacterScope,
) {
  const access = await requireCharacterAccess(ctx, args);
  await requireWritableRecord(ctx, access);
  await readSelectedCatalogBoundary(ctx);
  const { character } = access;
  const base = await ctx.db
    .query('characterSheetEntry')
    .withIndex('by_characterId_and_kind_and_active', (q) =>
      q.eq('characterId', character._id).eq('kind', 'base'),
    )
    .unique();
  if (base?.kind !== 'base')
    throw new ConvexError('Base scores are unavailable');
  const scores = await ctx.db.get('catalogEntry', base.catalogEntryId);
  if (
    scores?.characterId !== character._id ||
    scores.scope !== 'character' ||
    scores.detail.kind !== 'base'
  )
    throw new ConvexError('Base scores do not belong to this Character');
  return base;
}

export async function loadCharacterSheetFromAccess(
  ctx: ReadCtx,
  {
    character,
    campaign,
    user,
  }: Omit<CharacterAccess, 'user'> & {
    // A campaign catalog turn loads as the writer the write committed,
    // whose account may be gone since.
    user: Pick<CharacterAccess['user'], 'tokenIdentifier'>;
  },
  {
    isWritable = false,
    isCompanionInputSkipped = false,
    additionalReferences = [],
    resourceLimits,
    readBudget,
  }: {
    isWritable?: boolean;
    isCompanionInputSkipped?: boolean;
    additionalReferences?: CatalogLoadReference[];
    resourceLimits?: CharacterSheetReadOptions['resourceLimits'];
    readBudget?: ReturnType<typeof createReadBudget>;
  } = {},
) {
  const isAvailable = await checkSheetAvailability(
    ctx,
    { character, campaign },
    isWritable,
  );
  if (!character.sheetMode) return null;
  // An index probe can read an unrelated document. Only use it to skip
  // empty ranges on ordinary reads. Writes, backfills and callers supplying
  // their own budget keep the existing per-key accounting.
  const companionReadBudget = readBudget ?? {
    ...createReadBudget(resourceLimits),
    canProbeEmptyRanges: !isWritable && !resourceLimits,
  };
  const data = await readCharacterSheetDataWithBudget(
    ctx,
    character,
    additionalReferences,
    { resourceLimits },
    companionReadBudget,
  );
  const releaseReferences = isWritable
    ? stampReleaseReferences(ctx, character._id, () =>
        listSheetReferences(data.entries, data.calculated.resolvedEntries),
      )
    : undefined;
  const sheet = {
    ...data,
    initialCompanionSupport: readCompanionProjectionSupport(data),
    companionReadBudget,
    campaign: campaign
      ? {
          campaignId: campaign._id,
          campaignName: campaign.name,
          organizationId: campaign.organizationId,
          ownershipAvailable: isAvailable,
        }
      : null,
    actor: user.tokenIdentifier,
    // sheet-write-release-check: the end-of-write check's before-set.
    ...(isWritable ? { releaseReferences } : {}),
  };
  if (!isCompanionInputSkipped && !isWritable)
    return await applyCompanionToSheet(ctx, sheet, {
      readBudget: companionReadBudget,
      readSheet: (endpoint) =>
        readCharacterSheetDataWithBudget(
          ctx,
          endpoint,
          [],
          { resourceLimits },
          companionReadBudget,
        ),
    });

  return sheet;
}

export type LoadedCharacterSheet = NonNullable<
  Awaited<ReturnType<typeof loadCharacterSheet>>
>;

type SpellListFacts = Pick<
  LoadedCharacterSheet['calculated'],
  'spellcastings' | 'archetypeCastings'
>;

function listKey(list: ResolvedArchetypeSpellList) {
  const { classTag, added, removed, unresolved } = list;
  return JSON.stringify({ classTag, added, removed, unresolved });
}

/**
 * #422: a Spellcasting whose effective list changed refiles its browser rows.
 * A class appearing first gets the Spells the Character already indexes
 * (#728); with its own list it needs nothing more unless an Archetype changed
 * its casting before, as a removed casting may have left rows filed under
 * another list.
 */
async function refileChangedSpellLists(
  ctx: MutationCtx,
  sheet: LoadedCharacterSheet,
  previous: SpellListFacts,
) {
  const previousLists = new Map(
    previous.spellcastings.map((casting) => [
      casting.classEntryId,
      listKey(casting.spellList),
    ]),
  );
  const previousArchetypeCastings = new Set(
    previous.archetypeCastings.map((row) => row.classEntryId),
  );
  const appeared = new Set(
    sheet.calculated.spellcastings
      .map((casting) => casting.classEntryId)
      .filter((id) => !previousLists.has(id)),
  );
  await indexSpellcastingClasses({
    ctx,
    sheet,
    castingClassIds: sheet.catalogEntries
      .filter((row) => appeared.has(row._id))
      .map((row) => row._id),
  });
  for (const casting of sheet.calculated.spellcastings) {
    const list = listKey(casting.spellList);
    const before = previousLists.get(casting.classEntryId);
    const ownList = listKey({
      classTag: casting.classTag,
      name: null,
      added: [],
      removed: [],
      unresolved: [],
    });
    if (
      before === list ||
      (before === undefined &&
        list === ownList &&
        !previousArchetypeCastings.has(casting.classEntryId))
    )
      continue;
    const castingClass = sheet.catalogEntries.find(
      (row) => row._id === casting.classEntryId,
    );
    if (castingClass)
      await reconcileSpellcastingDefinition({
        ctx,
        sheet,
        catalogEntryId: castingClass._id,
      });
  }
}

// The in-memory sheet must reflect the pending write before pruning acceptances.
export async function pruneWarningAcceptancesAndRecordChange(
  ctx: MutationCtx,
  {
    sheet,
    operationId,
    changedSince,
    comparesSpellBrowser,
  }: {
    sheet: LoadedCharacterSheet;
    operationId: string;
    /**
     * customize-fanout-limit: the transaction's documents written when the
     * change began. Given, the change is recorded (the sheet's revision, its
     * operation and writer, the catalog impact mark) only if a document was
     * written since: the sheet's rows or what is calculated from them and
     * stored (its facts, its warning acceptances, its Spell lists, its
     * Companion Relationships) differ from what was stored.
     */
    changedSince?: number;
    /**
     * customize-fanout-limit: the write brought the sheet to a campaign
     * definition (`bringSheetToCampaign`). Once the sheet is calculated
     * again, its stored Spell browser rows and summaries are compared with
     * what the calculation gives (`reconcileSheetSpellcastings`), after the
     * lists that changed since the sheet was loaded are refiled.
     */
    comparesSpellBrowser?: boolean;
  },
) {
  const { control, calculationIdentity } =
    await readCompatibleActiveRelease(ctx);
  // sheet-write-release-check: with a release selected (this step's own
  // compatibility read), checks the references the rows hold now against
  // those of the writable load's before-set.
  if (control && sheet.releaseReferences)
    await requireAcceptedNewReferences(ctx, sheet, sheet.releaseReferences);
  const catalogEntries = projectCampaignCopies(sheet.catalogEntries);
  const projected = await applyCompanionToSheet(
    ctx,
    { ...sheet, catalogEntries },
    {
      trustedLinkedInputs: true,
      recalculate: true,
      calculationIdentity,
      readBudget: sheet.companionReadBudget,
      readSheet: (endpoint) =>
        readCharacterSheetDataWithBudget(
          ctx,
          endpoint,
          [],
          {},
          sheet.companionReadBudget,
        ),
    },
  );
  const calculated = projected.calculated;
  const permanent = projected.permanentCalculated;
  requireWholeCalculatedAbilities(calculated);
  requireWholeCalculatedAbilities(permanent);
  const availableGrantIds = resolveCharacterSheetGrants({
    entries: sheet.entries,
    catalogEntries,
    characterKind: sheet.character.kind,
  })
    .allEntries.filter((row) => row.origin === 'grant')
    .map((row) => row.entry._id);
  const removedAcceptanceIds = new Set<Id<'acceptedWarning'>>();
  const applies = (
    warnings: readonly SheetWarning[],
    accepted: (typeof sheet.acceptedWarnings)[number],
  ) =>
    warnings.some(
      (warning) =>
        warning.kind === 'rules' &&
        warning.check === accepted.check &&
        warning.subject === accepted.subject &&
        warning.fingerprint === accepted.fingerprint,
    );
  const current = [
    ...calculated.warningsForAcceptance,
    ...permanent.warningsForAcceptance,
  ];
  // Owner (#583): warnings a dormant Selection would raise keep their
  // acceptance, so dormancy alone never reopens one. Calculated only when an
  // acceptance would otherwise go.
  let throughDormancy: readonly SheetWarning[] | null = null;
  const acceptableThroughDormancy = () =>
    (throughDormancy ??= warningsForAcceptanceThroughDormancy({
      entries: sheet.entries,
      calculated: {
        resolvedEntries: calculated.resolvedEntries,
        warningsForAcceptance: current,
      },
      calculate: (entries) => {
        const revived = calculateActiveCharacterSheet(
          buildCharacterSheetInput({ ...sheet, entries, catalogEntries }),
          calculationIdentity,
        );
        return [
          ...revived.current.warningsForAcceptance,
          ...revived.permanent.warningsForAcceptance,
        ];
      },
    }));
  for (const accepted of sheet.acceptedWarnings) {
    // No row is needed for an untouched Grant's warning acceptance. Its facts
    // are checked again when the absent source returns.
    const absentGrant =
      accepted.subject.startsWith('grant:') &&
      !availableGrantIds.some(
        (id) =>
          accepted.subject === id || accepted.subject.startsWith(`${id}:`),
      );
    if (
      absentGrant ||
      applies(current, accepted) ||
      applies(acceptableThroughDormancy(), accepted)
    )
      continue;
    await ctx.db.delete('acceptedWarning', accepted._id);
    removedAcceptanceIds.add(accepted._id);
  }
  sheet.acceptedWarnings = sheet.acceptedWarnings.filter(
    (accepted) => !removedAcceptanceIds.has(accepted._id),
  );
  const permanentCalculated = permanent;
  await recordChangeAndFacts(
    ctx,
    { sheet, operationId, changedSince },
    { permanentCalculated, control },
  );
  const previous = sheet.calculated;
  sheet.calculated = calculated;
  sheet.permanentCalculated = permanentCalculated;
  sheet.permanentResolvedEntries = projected.permanentResolvedEntries;
  await refileChangedSpellLists(ctx, sheet, previous);
  if (comparesSpellBrowser) await reconcileSheetSpellcastings({ ctx, sheet });
  const companionIds = await reconcileCompanionRelationships(ctx, {
    characterId: sheet.character._id,
    operationId: operationId,
    loadedSheets: [sheet],
    previousSupport: sheet.initialCompanionSupport,
    defersCatalogImpact: changedSince !== undefined,
  });
  if (changedSince !== undefined)
    await recordChangeIfWritten(ctx, {
      sheet,
      operationId,
      changedSince,
      companionIds,
    });
}

type RecordedChange = {
  sheet: LoadedCharacterSheet;
  operationId: string;
  changedSince?: number;
};

async function recordChangeAndFacts(
  ctx: MutationCtx,
  { sheet, operationId, changedSince }: RecordedChange,
  {
    permanentCalculated,
    control,
  }: {
    permanentCalculated: LoadedCharacterSheet['permanentCalculated'];
    control: Doc<'catalogReleaseControl'> | null;
  },
) {
  const preparedSheet = { permanentCalculated };
  const selection = { control };
  if (changedSince !== undefined) {
    // A deferred campaign edit may follow an earlier refresh in this transaction.
    const character = await ctx.db.get('character', sheet.character._id);
    if (!character) throw new ConvexError(characterNotFound);
    await updateCanonicalCharacterFacts(ctx, character, {
      preparedSheet,
      selection,
    });
    return;
  }
  await markCatalogImpactDirty(ctx, sheet.character._id, selection);
  await updateCanonicalCharacterFacts(ctx, sheet.character, {
    preparedSheet,
    selection,
    revision: sheetRevisionFields(sheet.character, sheet.actor, operationId),
  });
}

/**
 * The bookkeeping of a change that wrote a document since `changedSince`:
 * the sheet's revision, operation and writer, and the Catalog Impact Run's
 * mark of the Character and of the Companions it refreshed. Every write
 * before it is of a stored document that differs, so a change that finds
 * nothing different writes nothing, in a Catalog Impact Run too.
 */
async function recordChangeIfWritten(
  ctx: MutationCtx,
  {
    sheet,
    operationId,
    changedSince,
    companionIds,
  }: Required<RecordedChange> & { companionIds: readonly Id<'character'>[] },
) {
  if (
    (await ctx.meta.getTransactionMetrics()).documentsWritten.used <=
    changedSince
  )
    return;
  await ctx.db.patch(
    'character',
    sheet.character._id,
    sheetRevisionFields(sheet.character, sheet.actor, operationId),
  );
  for (const characterId of [sheet.character._id, ...companionIds])
    await markCatalogImpactDirty(ctx, characterId);
}

function sheetRevisionFields(
  character: Doc<'character'>,
  actor: string,
  operationId: string,
) {
  return {
    sheetRevision: (character.sheetRevision ?? 0) + 1,
    sheetLastOperationId: operationId,
    sheetUpdatedBy: actor,
  };
}

export async function updateCharacterArchive(
  ctx: MutationCtx,
  {
    characterId,
    isActive,
  }: { characterId: Id<'character'>; isActive: boolean },
) {
  await ctx.db.patch('character', characterId, { isActive });
  await updateCanonicalCharacter(ctx, characterId);
  await reconcileCompanionRelationships(ctx, { characterId: characterId });
}

async function listRowsForDeletion<Row>(
  query: { take: (limit: number) => Promise<Row[]> },
  overflowMessage: string,
  limit = maxCharacterChildRows,
) {
  const rows = await query.take(limit + 1);
  if (rows.length > limit) throw new ConvexError(overflowMessage);
  return rows;
}

export async function deleteCharacterSheet(
  ctx: MutationCtx,
  characterId: Id<'character'>,
  operationId?: string,
) {
  const entries = await listRowsForDeletion(
    ctx.db
      .query('characterSheetEntry')
      .withIndex('by_characterId', (q) => q.eq('characterId', characterId)),
    'Character sheet is too large to delete',
  );
  for (const entry of entries)
    await ctx.db.delete('characterSheetEntry', entry._id);
  const definitions = await listRowsForDeletion(
    ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId_and_browseOnly', (q) =>
        q.eq('characterId', characterId).eq('browseOnly', undefined),
      ),
    'Character sheet is too large to delete',
  );
  for (const definition of definitions) {
    await deleteSpellCatalogIndex(ctx, definition._id);
    await ctx.db.delete('catalogEntry', definition._id);
  }
  const linkedInputs = await listRowsForDeletion(
    ctx.db
      .query('characterLinkedInput')
      .withIndex('by_characterId', (q) => q.eq('characterId', characterId)),
    'Character sheet is too large to delete',
  );
  for (const row of linkedInputs)
    await ctx.db.delete('characterLinkedInput', row._id);
  const acceptedWarnings = await listRowsForDeletion(
    ctx.db
      .query('acceptedWarning')
      .withIndex('by_characterId', (q) => q.eq('characterId', characterId)),
    'Character has too many accepted warnings',
    maxAcceptedWarnings,
  );
  for (const warning of acceptedWarnings)
    await ctx.db.delete('acceptedWarning', warning._id);
  const spells = await listRowsForDeletion(
    ctx.db
      .query('characterSpell')
      .withIndex('characterId', (q) => q.eq('characterId', characterId)),
    'Character spell list is too large to delete',
  );
  for (const spell of spells) await ctx.db.delete('characterSpell', spell._id);
  await markCatalogImpactDirty(ctx, characterId);
  await ctx.db.delete('character', characterId);
  const pendingMove = await ctx.db
    .query('characterMove')
    .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
    .first();
  if (pendingMove)
    await ctx.scheduler.runAfter(0, internal.characterMoves.cleanup, {
      characterId,
    });
  const hasMoreSpellIndex = await cleanupCharacterSpellIndex(ctx, characterId);
  // Prepared sheets carry hundreds of browse-only seeds; batches remove them.
  const browseCatalog = await ctx.db
    .query('catalogEntry')
    .withIndex('by_characterId_and_browseOnly', (q) =>
      q.eq('characterId', characterId).eq('browseOnly', true),
    )
    .take(33);
  if (browseCatalog.length <= 32)
    for (const definition of browseCatalog) {
      await deleteSpellCatalogIndex(ctx, definition._id);
      await ctx.db.delete('catalogEntry', definition._id);
    }
  if (hasMoreSpellIndex || browseCatalog.length > 32)
    await ctx.scheduler.runAfter(
      0,
      internal.characterSheetSpells.cleanupCatalog,
      { characterId },
    );
  await reconcileCompanionRelationships(ctx, {
    characterId: characterId,
    operationId: operationId,
  });
}
