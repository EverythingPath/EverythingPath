import {
  maxCatalogBrowserRows,
  requireCatalogChoicesWithinLimit,
} from '../src/lib/catalog-choice-limit';
import { characterNotFound } from '../src/lib/character-not-found';
import {
  projectSelectedCatalogChoices,
  projectSelectedCatalogDefinition,
  isSelectedCatalogDefinitionSelectable,
  isReleaseDefinition,
  mapInChunks,
  readSelectedCatalogBoundary,
} from './lib/catalogReleaseBoundary';
import type { ReadCtx } from './types';
import {
  createReleaseRanges,
  readReleaseRangeRows,
  readRetirementRangeRows,
  type ReleaseRanges,
} from './lib/catalogReleaseRanges';
import { ConvexError, v, type Infer } from 'convex/values';
import { query } from './_generated/server';
import { internal } from './_generated/api';
import {
  buildRecordedCatalogState,
  deleteUnusedRaceStatisticsCopies,
  setActiveRaceEntry,
  validatePersonalAdjustment,
  validateSheetEntryDetail,
  validateItemCatalogDetail,
  requireEntryChoice,
} from './characterSheet';
import {
  resolveCharacterSheetGrants,
  formatGrantKeyId,
} from '../src/lib/character-sheet-grants';
import {
  modifierConditionSchema,
  personalAdjustmentConditionSchema,
} from '../src/lib/character-sheet';
import {
  listCatalogReferences,
  remapCatalogReferences,
} from '../src/lib/catalog-copy-references';
import {
  calculateDefinitionFingerprint,
  copyCatalogDefinition,
  findPreferredCampaignCopy,
  keepStoredReferences,
  preserveCuratedModifierFields,
  writeCatalogDefinition,
} from './lib/catalogCopies';
import {
  reconcileSpellDefinition,
  reconcileCopiedSpellcasting,
} from './lib/spellCatalog';
import { bringSheetToCampaign } from './lib/catalogCopySheets';
import {
  bringAndRecordIfChanged,
  readCallerTarget,
  scheduleCampaignCatalogTurns,
} from './catalogCopyTurns';
import { sheetCharacterMutation } from './lib/campaignRuntime';
import { readNewSpellEffectCasterLevel } from './lib/spellEffectCasterLevel';
import type { Doc } from './_generated/dataModel';
import { hasAccessToOrg } from './user';
import { requireCharacterAccess } from './lib/characterAccess';
import schema, {
  catalogEntryValidator,
  situationalNoteValidator,
  catalogModifierValidator,
  grantKeyValidator,
} from './schema';
import {
  loadCharacterSheet,
  pruneWarningAcceptancesAndRecordChange,
  type LoadedCharacterSheet,
} from './lib/characterSheet';
import {
  maxCharacterChildRows,
  listCatalogDependencies,
} from './lib/characterSheetData';
import {
  createCatalogSheetEntryState,
  isSelectableCatalogSheetEntryKind,
} from '../src/lib/character-sheet-entries';

const scope = {
  organizationId: v.optional(v.string()),
  campaignId: v.optional(v.id('campaign')),
  characterId: v.id('character'),
};
const writeScope = { ...scope, operationId: v.string() };
/**
 * The scan bound, the most stored rows one source read takes (twice the
 * return bound), keeps every take bounded: compact rows past it refuse,
 * counted; wide rows meet Convex's 16 MiB read limit first; none is cut.
 */
export const maxCatalogScanRows = 2 * maxCatalogBrowserRows;

/**
 * The grant bound: the most references browse-only definitions name that the
 * read looks up, one `db.get` each, checked before any. Beside the rest of the
 * read (84 index ranges in the limits check, 312 to 456 for the MVP release)
 * it keeps the read under Convex's 4,096 index ranges.
 */
const maxCatalogGrantLookups = 2_048;

/** A source read that fills its take cannot establish the list. */
export function requireCatalogScanWithinLimit(scanned: number) {
  if (scanned > maxCatalogScanRows)
    throw new ConvexError(
      `Stored catalog rows exceed the ${maxCatalogScanRows}-row scan limit (${scanned} scanned)`,
    );
}

/** The granted references the read would look up, before any lookup. */
export function requireCatalogGrantLookupsWithinLimit(references: number) {
  if (references > maxCatalogGrantLookups)
    throw new ConvexError(
      `Granted catalog references exceed the ${maxCatalogGrantLookups}-reference lookup limit (${references} referenced)`,
    );
}

/**
 * The lookup bound of the per-kind and by-ID reads (convex/catalogChoices.ts):
 * the most lookups one read counts from the rows it has read and then starts,
 * each one index range, never fewer counted than started. It leaves 48 of
 * 2,048 index ranges (half of Convex's 4,096) for the ranges a read takes
 * beside them: measured 14 by kind and 9 by ID in an ordinary release, 18
 * and 13 in the test fixture, and three Spell scans more for a by-ID read
 * asking a browse-only Spell.
 */
const maxCatalogChoiceLookups = 2_000;

/** The lookups a read has counted, checked before it starts them. */
export function requireCatalogChoiceLookupsWithinLimit(counted: number) {
  if (counted > maxCatalogChoiceLookups)
    throw new ConvexError(
      `Catalog choice lookups exceed the ${maxCatalogChoiceLookups}-lookup limit (${counted} counted)`,
    );
}

/** A Character's own rows past the sheet's row limit refuse as its load does. */
export function requireCharacterRowsWithinLimit(count: number) {
  if (count > maxCharacterChildRows)
    throw new ConvexError('Character sheet is too large to load');
}
const definitionValidator = v.union(
  ...catalogEntryValidator.members.map((member) =>
    member
      .omit(
        'scope',
        'characterId',
        'campaignId',
        'copiedFrom',
        'copiedFromFingerprint',
        'campaignPreference',
        'racialStatisticsCopy',
        'ruleIdentity',
        'dependencyKeys',
        'requiredDependencyKeys',
        // #227 slice 4: only a release labels a definition.
        'verification',
      )
      .extend({
        modifiers: v.array(catalogModifierValidator.omit('stacksWithinEntry')),
      }),
  ),
);

function requireFiniteDefinitionNumbers(value: unknown): void {
  if (typeof value === 'number' && !Number.isFinite(value))
    throw new ConvexError('Catalog definition numbers must be finite');
  if (Array.isArray(value)) {
    for (const child of value) requireFiniteDefinitionNumbers(child);
  } else if (value && typeof value === 'object') {
    for (const child of Object.values(value))
      requireFiniteDefinitionNumbers(child);
  }
}

function requireRacialModifierChoices(
  kind: string,
  modifiers: readonly Infer<typeof catalogModifierValidator>[],
) {
  if (
    kind !== 'racialTrait' &&
    modifiers.some((modifier) => modifier.target === 'ability.$choice')
  )
    throw new ConvexError('Ability score choices belong to Racial Traits');
}

export const createOneOff = sheetCharacterMutation({
  args: {
    ...writeScope,
    definition: definitionValidator,
    choice: v.optional(v.union(v.string(), v.null())),
  },
  returns: v.id('characterSheetEntry'),
  async handler(ctx, args) {
    const sheet = await loadCharacterSheet(ctx, args, { isWritable: true });
    if (!sheet) throw new ConvexError('Character Sheet is unavailable');
    requireFiniteDefinitionNumbers(args.definition);
    requireRacialModifierChoices(
      args.definition.detail.kind,
      args.definition.modifiers,
    );
    const name = args.definition.name.trim();
    if (!name) throw new ConvexError('Catalog Entry name cannot be empty');
    validatePersonalAdjustment({
      sheet,
      name,
      modifiers: args.definition.modifiers,
      conditionSchema:
        args.definition.detail.kind === 'manual'
          ? personalAdjustmentConditionSchema
          : modifierConditionSchema,
      situationalNotes: args.definition.situationalNotes,
      ruleValues: args.definition.ruleValues,
    });
    requireEntryChoice(args.definition.detail.kind, args.choice);
    const detail = args.definition.detail;
    if (
      detail.kind === 'item' ||
      detail.kind === 'spell' ||
      detail.kind === 'spellEffect' ||
      detail.kind === 'condition'
    )
      validateSheetEntryDetail(detail);
    validateItemCatalogDetail({ detail, catalogEntries: sheet.catalogEntries });
    if (!isSelectableCatalogSheetEntryKind(args.definition.detail.kind))
      throw new ConvexError('This definition cannot be selected as a one-off');
    if (
      sheet.entries.length >= maxCharacterChildRows ||
      sheet.catalogEntries.filter(
        (row) =>
          row.scope === 'character' && row.characterId === args.characterId,
      ).length >= maxCharacterChildRows
    )
      throw new ConvexError('Character sheet is too large');
    const catalogEntryId = await writeCatalogDefinition(ctx, {
      ...args.definition,
      name,
      scope: 'character',
      characterId: args.characterId,
      ruleIdentity: `one-off:${args.characterId}`,
    });
    await ctx.db.patch('catalogEntry', catalogEntryId, {
      ruleIdentity: `one-off:${catalogEntryId}`,
    });
    const entryId = await ctx.db.insert('characterSheetEntry', {
      ...createCatalogSheetEntryState({
        kind: args.definition.detail.kind,
        choice: args.choice,
        casterLevel:
          args.definition.detail.kind === 'spellEffect'
            ? await readNewSpellEffectCasterLevel(
                ctx,
                args,
                sheet,
                args.definition.detail,
              )
            : undefined,
        itemMagic:
          args.definition.detail.kind === 'item'
            ? args.definition.detail.magic
            : undefined,
      }),
      characterId: args.characterId,
      active: true,
      catalogEntryId,
    });
    const resultingSheet = await loadCharacterSheet(ctx, args, {
      isWritable: true,
    });
    if (!resultingSheet)
      throw new ConvexError('Character Sheet is unavailable');
    const isRace = args.definition.detail.kind === 'race';
    // A one-off race replaces the selected race as the race picker does.
    if (isRace) {
      await setActiveRaceEntry(ctx, resultingSheet, entryId);
      await deleteUnusedRaceStatisticsCopies(ctx, resultingSheet);
    }
    await reconcileSpellDefinition({
      ctx,
      sheet: resultingSheet,
      catalogEntryId,
    });
    await pruneWarningAcceptancesAndRecordChange(ctx, {
      // A one-off of any kind records its change as that kind's picker
      // records it: the rows and definitions are the reloaded sheet's, and
      // the calculation is the one made when the sheet was loaded before
      // this mutation's first write, which the tail compares the new one
      // with (the spell lists it refiles the Spell browser from, the
      // companion support it reconciles relationships against).
      sheet: {
        ...resultingSheet,
        calculated: sheet.calculated,
        permanentCalculated: sheet.permanentCalculated,
        permanentResolvedEntries: sheet.permanentResolvedEntries,
        initialCompanionSupport: sheet.initialCompanionSupport,
      },
      operationId: args.operationId,
    });
    return entryId;
  },
});

// A character ID on a row does not establish ownership of a campaign copy.
export function ownedByCharacter(character: Doc<'character'>) {
  return (row: Doc<'catalogEntry'>) =>
    row.scope === 'character' && row.characterId === character._id;
}

/**
 * The definitions a Character's pickers offer. Held content (#411) is left
 * out unless `isHeldIncluded`, when it is listed with its IDs so pickers can
 * show it as unavailable.
 *
 * picker-read-ranges: the list is complete or the read refuses. Each source
 * read takes one row past `maxCatalogScanRows` and refuses when it is full;
 * more than `maxCatalogBrowserRows` definitions returned refuse, naming the
 * count. The selected release's definition
 * and retirement rows are each read by one range and answer the
 * per-definition lookups (`ReleaseRanges`), with the global definitions read
 * here; the range holds Spells' rows too, since their keys share the index
 * with every other kind's. With `onlyOwn` the read holds no global and no
 * campaign row, and of the release what `readOwnRangeRows` gives it.
 */
export async function readCatalogChoices(
  ctx: ReadCtx,
  character: Doc<'character'>,
  options: {
    knownLocalDefinitions?: readonly Doc<'catalogEntry'>[];
    isSpellIncluded?: boolean;
    onlyOwn?: boolean;
    isHeldIncluded?: boolean;
    boundary?: Awaited<ReturnType<typeof readSelectedCatalogBoundary>>;
  } = {},
) {
  const boundary = options.boundary ?? (await readSelectedCatalogBoundary(ctx));
  const { globals, campaignDefinitions, rangeRows } = options.onlyOwn
    ? { globals: [], campaignDefinitions: [], rangeRows: null }
    : await readSharedSources(ctx, character, {
        boundary,
        isSpellIncluded: options.isSpellIncluded,
      });
  const localRows =
    options.knownLocalDefinitions ??
    (await ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId_and_browseOnly', (q) =>
        q.eq('characterId', character._id).eq('browseOnly', undefined),
      )
      .take(maxCharacterChildRows + 1));
  requireCharacterRowsWithinLimit(localRows.length);
  const localDefinitions = localRows.filter(ownedByCharacter(character));
  // A sheet loads its browse-only definitions only when it needs them; the
  // pickers offer every one except Spells, which have their own browser.
  const [browseOnlyBeforeSpells, browseOnlyAfterSpells] = await Promise.all([
    ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId_and_browseOnly_and_detail_kind', (q) =>
        q
          .eq('characterId', character._id)
          .eq('browseOnly', true)
          .lt('detail.kind', 'spell'),
      )
      .take(maxCatalogScanRows + 1),
    ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId_and_browseOnly_and_detail_kind', (q) =>
        q
          .eq('characterId', character._id)
          .eq('browseOnly', true)
          .gt('detail.kind', 'spell'),
      )
      .take(maxCatalogScanRows + 1),
  ]);
  // They are catalog choices, not the sheet's own rows: the list's bounds.
  for (const rows of [browseOnlyBeforeSpells, browseOnlyAfterSpells])
    requireCatalogScanWithinLimit(rows.length);
  const localIds = new Set<string>(localDefinitions.map((row) => row._id));
  const browseOnlyDefinitions = [
    ...browseOnlyBeforeSpells,
    ...browseOnlyAfterSpells,
  ].filter(ownedByCharacter(character));
  // Casting features name the Spells they grant; offer those with them.
  const grantedIds = listGrantedReferenceIds(browseOnlyDefinitions, localIds);
  // One lookup per reference; the targets accepted count as returned.
  requireCatalogGrantLookupsWithinLimit(grantedIds.length);
  const granted = await Promise.all(
    grantedIds.map(async (id) => {
      const normalizedId = ctx.db.normalizeId('catalogEntry', id);
      return normalizedId
        ? await ctx.db.get('catalogEntry', normalizedId)
        : null;
    }),
  );
  for (const row of granted)
    if (
      row?.browseOnly &&
      row.scope === 'character' &&
      row.characterId === character._id
    )
      browseOnlyDefinitions.push(row);
  const ranges =
    rangeRows ??
    (boundary.release
      ? await readOwnRangeRows(ctx, boundary.release, [
          ...localDefinitions,
          ...browseOnlyDefinitions,
        ])
      : null);
  return finishChoices(
    ctx,
    {
      character,
      boundary,
      rangeRows: ranges,
      isHeldIncluded: options.isHeldIncluded === true,
    },
    {
      local: localDefinitions,
      browseOnly: browseOnlyDefinitions,
      globals,
      campaign: campaignDefinitions,
    },
  );
}

type Boundary = Awaited<ReturnType<typeof readSelectedCatalogBoundary>>;
type ChoiceOwner = Pick<Doc<'character'>, 'campaignId'>;

/**
 * The most release-governed rows of a Character's own (recorded Spells and
 * Catalog Copies) whose retirements a read looks up one key at a time.
 */
const maxProbedOwnRows = 32;
/**
 * The most release-governed rows of a Character's own whose release bodies a
 * read takes by key: a quarter of Convex's 4,096 index ranges for one query,
 * and fewer than release 19's 1,544 definition rows, which two ranges read.
 */
const maxKeyedOwnRows = 1_024;

/**
 * The release rows a read of a Character's own choices alone answers from,
 * so that what it reads follows the Character's rows and not the release
 * (the sheet reads these choices again at every edit; release 19's
 * definition rows are 3 MB, a Spell's body about 2.4 kB). A few
 * release-governed rows hold none and look up each key. More take the
 * release's retirements by one range and each recorded Spell's body by its
 * key. Past `maxKeyedOwnRows` the read holds the whole release, as a read of
 * the whole list does.
 */
function readOwnRangeRows(
  ctx: ReadCtx,
  release: Doc<'catalogRelease'>,
  own: readonly Doc<'catalogEntry'>[],
) {
  const governed = own.filter(isReleaseDefinition).length;
  if (governed <= maxProbedOwnRows) return null;
  return governed <= maxKeyedOwnRows
    ? readRetirementRangeRows(ctx, release._id)
    : readReleaseRangeRows(ctx, release._id);
}

/** A campaign's own rows project no release body: its retirements suffice. */
function readSharedRangeRows(
  ctx: ReadCtx,
  release: Doc<'catalogRelease'>,
  onlyCampaign: boolean,
) {
  return onlyCampaign
    ? readRetirementRangeRows(ctx, release._id)
    : readReleaseRangeRows(ctx, release._id);
}

async function readSharedSources(
  ctx: ReadCtx,
  character: ChoiceOwner,
  {
    boundary,
    isSpellIncluded,
    onlyCampaign = false,
  }: { boundary: Boundary; isSpellIncluded?: boolean; onlyCampaign?: boolean },
) {
  const release = boundary.release;
  const [
    globalBeforeSpells,
    globalAfterSpells,
    campaignBeforeSpells,
    campaignAfterSpells,
    rangeRows,
  ] = await Promise.all([
    onlyCampaign
      ? []
      : ctx.db
          .query('catalogEntry')
          .withIndex('by_scope_and_detail_kind', (q) =>
            isSpellIncluded === false
              ? q.eq('scope', 'global').lt('detail.kind', 'spell')
              : q.eq('scope', 'global'),
          )
          .take(maxCatalogScanRows + 1),
    isSpellIncluded === false && !onlyCampaign
      ? ctx.db
          .query('catalogEntry')
          .withIndex('by_scope_and_detail_kind', (q) =>
            q.eq('scope', 'global').gt('detail.kind', 'spell'),
          )
          .take(maxCatalogScanRows + 1)
      : [],
    character.campaignId
      ? ctx.db
          .query('catalogEntry')
          .withIndex('by_campaignId_and_scope_and_detail_kind', (q) =>
            isSpellIncluded === false
              ? q
                  .eq('campaignId', character.campaignId)
                  .eq('scope', 'campaign')
                  .lt('detail.kind', 'spell')
              : q
                  .eq('campaignId', character.campaignId)
                  .eq('scope', 'campaign'),
          )
          .take(maxCatalogScanRows + 1)
      : [],
    character.campaignId && isSpellIncluded === false
      ? ctx.db
          .query('catalogEntry')
          .withIndex('by_campaignId_and_scope_and_detail_kind', (q) =>
            q
              .eq('campaignId', character.campaignId)
              .eq('scope', 'campaign')
              .gt('detail.kind', 'spell'),
          )
          .take(maxCatalogScanRows + 1)
      : [],
    release ? readSharedRangeRows(ctx, release, onlyCampaign) : null,
  ]);
  for (const rows of [
    globalBeforeSpells,
    globalAfterSpells,
    campaignBeforeSpells,
    campaignAfterSpells,
  ])
    requireCatalogScanWithinLimit(rows.length);
  const globals = [...globalBeforeSpells, ...globalAfterSpells].filter(
    (row) => !row.characterId && !row.campaignId,
  );
  const campaignDefinitions = [
    ...campaignBeforeSpells,
    ...campaignAfterSpells,
  ].filter((row) => !row.characterId);
  return { globals, campaignDefinitions, rangeRows };
}

/**
 * The same campaign and global rows for every sheet in a campaign; with
 * `onlyCampaign`, the campaign's rows alone, which read no release body:
 * of the release they need its retirements, read by one range.
 */
export async function readCampaignChoices(
  ctx: ReadCtx,
  campaign: Doc<'campaign'>,
  {
    boundary,
    onlyCampaign = false,
  }: { boundary: Boundary; onlyCampaign?: boolean },
) {
  const owner = { campaignId: campaign._id };
  const { globals, campaignDefinitions, rangeRows } = await readSharedSources(
    ctx,
    owner,
    { boundary, isSpellIncluded: false, onlyCampaign },
  );
  return finishChoices(
    ctx,
    { character: owner, boundary, rangeRows, isHeldIncluded: true },
    {
      local: [],
      browseOnly: [],
      globals,
      campaign: campaignDefinitions,
    },
  );
}

async function finishChoices(
  ctx: ReadCtx,
  {
    character,
    boundary,
    rangeRows,
    isHeldIncluded,
  }: {
    character: ChoiceOwner;
    boundary: Boundary;
    rangeRows: Awaited<ReturnType<typeof readReleaseRangeRows>> | null;
    isHeldIncluded: boolean;
  },
  sources: Parameters<typeof decideCatalogChoices>[1],
) {
  const { release } = boundary;
  const choices = await decideCatalogChoices(ctx, sources, {
    character,
    boundary,
    ranges:
      release && rangeRows
        ? createReleaseRanges({
            ctx,
            release,
            rangeRows,
            globals: sources.globals,
          })
        : undefined,
    preferredCopies: sources.campaign,
    isHeldIncluded,
  });
  requireCatalogChoicesWithinLimit(choices.definitions.length);
  return choices;
}

/**
 * The references a Character's browse-only definitions name that the list
 * looks up as granted (the Spells casting features grant): each distinct ID
 * that is neither one of `localIds` nor a browse-only definition read.
 */
export function listGrantedReferenceIds(
  browseOnlyDefinitions: readonly Doc<'catalogEntry'>[],
  localIds: ReadonlySet<string>,
) {
  const browseOnlyIds = new Set<string>(
    browseOnlyDefinitions.map((row) => row._id),
  );
  return [
    ...new Set(
      browseOnlyDefinitions.flatMap((row) =>
        listCatalogReferences(row).flatMap(({ id }) =>
          localIds.has(id) || browseOnlyIds.has(id) ? [] : [id],
        ),
      ),
    ),
  ];
}

/**
 * choices-by-kind: the one decision behind every catalog choices read, over
 * the stored rows a read took from each source: the release projection and
 * #411 held state (`projectSelectedCatalogChoices`, by `ranges` when the read
 * has them, else per key), a campaign's preferred copy standing in for its
 * global original (`findPreferredCampaignCopy` among `preferredCopies`; none
 * stands in when they are empty), and what the list never
 * offers: base definitions and racial statistics copies, and held rows
 * unless `isHeldIncluded`. The definitions keep the sources' order (the
 * Character's own, its browse-only ones, the campaign's, the globals).
 */
export async function decideCatalogChoices(
  ctx: ReadCtx,
  sources: {
    local: readonly Doc<'catalogEntry'>[];
    browseOnly: readonly Doc<'catalogEntry'>[];
    campaign: readonly Doc<'catalogEntry'>[];
    globals: readonly Doc<'catalogEntry'>[];
  },
  {
    character,
    boundary,
    ranges,
    preferredCopies,
    isHeldIncluded,
  }: {
    character: ChoiceOwner;
    boundary: Awaited<ReturnType<typeof readSelectedCatalogBoundary>>;
    ranges?: ReleaseRanges;
    preferredCopies: readonly Doc<'catalogEntry'>[];
    isHeldIncluded: boolean;
  },
) {
  const localIds = new Set<string>(sources.local.map((row) => row._id));
  const choices = await projectSelectedCatalogChoices(
    ctx,
    [
      ...sources.local,
      ...sources.browseOnly.filter((row) => !localIds.has(row._id)),
      ...sources.campaign,
      ...sources.globals,
    ],
    { boundary, ranges },
  );
  const definitions = choices.map(({ definition }) => definition);
  const preferred = await mapInChunks(sources.globals, (row) =>
    findPreferredCampaignCopy(ctx, {
      campaignId: character.campaignId,
      originalId: row._id,
      candidates: preferredCopies,
    }),
  );
  const replacedIds = new Set(
    preferred.flatMap((row) => (row?.copiedFrom ? [row.copiedFrom] : [])),
  );
  // The held IDs come from the same decision as the list.
  const held = new Set<string>(
    choices.flatMap(({ definition, isHeld }) =>
      isHeld ? [definition._id] : [],
    ),
  );
  const offered = definitions.filter(
    (row) =>
      (isHeldIncluded || !held.has(row._id)) &&
      row.detail.kind !== 'base' &&
      !(row.scope === 'character' && row.racialStatisticsCopy) &&
      !(row.scope === 'global' && replacedIds.has(row._id)),
  );
  return {
    definitions: offered,
    heldDefinitionIds: offered.flatMap((row) =>
      held.has(row._id) ? [row._id] : [],
    ),
  };
}

export const list = query({
  args: scope,
  returns: v.array(schema.doc('catalogEntry')),
  async handler(ctx, args) {
    const { character } = await requireCharacterAccess(ctx, args);
    if (!character.sheetMode) return [];
    return (await readCatalogChoices(ctx, character)).definitions;
  },
});

export const saveToCatalog = sheetCharacterMutation({
  args: { ...writeScope, catalogEntryId: v.id('catalogEntry') },
  returns: v.id('catalogEntry'),
  async handler(ctx, args) {
    const sheet = await loadCharacterSheet(ctx, args, { isWritable: true });
    if (!sheet) throw new ConvexError('Character Sheet is unavailable');
    if (!sheet.campaign)
      throw new ConvexError('Save to catalog requires a campaign');
    const definition = await ctx.db.get('catalogEntry', args.catalogEntryId);
    if (
      !sheet.catalogEntries.some((row) => row._id === args.catalogEntryId) ||
      definition?.scope !== 'character' ||
      definition.characterId !== args.characterId ||
      definition.detail.kind === 'base'
    )
      throw new ConvexError('Choose a Character-specific definition');
    for (const { id } of listCatalogDependencies(definition)) {
      const dependency = sheet.catalogEntries.find((row) => row._id === id);
      if (dependency?.scope === 'character')
        throw new ConvexError(
          'Save dependent Character-specific definitions to the campaign first',
        );
    }
    const { _id, _creationTime, ...body } = definition;
    await writeCatalogDefinition(
      ctx,
      {
        ...body,
        scope: 'campaign',
        campaignId: sheet.campaign.campaignId,
        characterId: undefined,
        racialStatisticsCopy: undefined,
        // A campaign definition is shared content, never a Character's browse-only seed.
        browseOnly: undefined,
      },
      definition._id,
    );
    sheet.catalogEntries = sheet.catalogEntries.map((row) =>
      row._id === definition._id
        ? {
            ...row,
            scope: 'campaign',
            campaignId: sheet.campaign?.campaignId,
            characterId: undefined,
            racialStatisticsCopy: undefined,
            browseOnly: undefined,
          }
        : row,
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
    // A homebrew Spell joins every sheet's Spell browser in its campaign,
    // each other sheet in a turn of its own that a paged scheduler finds, so
    // to find the other sheets the save reads no Character document; a saved
    // copy is never preferred, so it stays the creator's.
    if (definition.detail.kind === 'spell' && !definition.copiedFrom)
      await ctx.scheduler.runAfter(
        0,
        internal.spellCatalogBackfill.scheduleSavedSpellTurns,
        {
          campaignId: sheet.campaign.campaignId,
          catalogEntryId: definition._id,
          saverId: sheet.character._id,
          cursor: null,
          writeEpoch: ctx.writeEpoch,
        },
      );
    return definition._id;
  },
});

export const customizeForCampaign = sheetCharacterMutation({
  args: { ...writeScope, catalogEntryId: v.id('catalogEntry') },
  returns: v.id('catalogEntry'),
  async handler(ctx, args) {
    const sheet = await loadCharacterSheet(ctx, args, { isWritable: true });
    if (!sheet) throw new ConvexError('Character Sheet is unavailable');
    if (!sheet.campaign)
      throw new ConvexError('Customize for campaign requires a campaign');
    const definition = sheet.catalogEntries.find(
      (row) => row._id === args.catalogEntryId,
    );
    if (definition?.scope !== 'global')
      throw new ConvexError('Choose a global definition to customize');
    if (!(await isSelectedCatalogDefinitionSelectable(ctx, definition)))
      throw new ConvexError(
        'This content is kept for existing Characters; choose another option for new additions.',
      );
    const existing = await findPreferredCampaignCopy(ctx, {
      campaignId: sheet.character.campaignId,
      originalId: definition._id,
    });
    // customize-fanout-limit: the caller's sheet is brought to the
    // campaign's copy here, as if every turn still pending for it had run;
    // every other sheet of the campaign in a turn of its own
    // (convex/catalogCopyTurns.ts). Customizing replaces the original on
    // the caller's sheet even if the Character came after the copy.
    if (existing) {
      await bringAndRecordIfChanged(ctx, {
        sheet,
        target: { definition: existing, originalId: definition._id },
        repoints: true,
        operationId: args.operationId,
      });
      return existing._id;
    }
    const copyId = await copyCatalogDefinition(ctx, definition, {
      scope: 'campaign',
      campaignId: sheet.campaign.campaignId,
    });
    const copy = await ctx.db.get('catalogEntry', copyId);
    if (!copy) throw new ConvexError('Catalog Entry is unavailable');
    await pruneWarningAcceptancesAndRecordChange(ctx, {
      sheet: await bringSheetToCampaign(ctx, {
        sheet,
        target: { definition: copy, originalId: definition._id },
        repoints: true,
      }),
      operationId: args.operationId,
      comparesSpellBrowser: true,
    });
    await scheduleCampaignCatalogTurns(ctx, {
      sheet,
      catalogEntryId: copyId,
      operationId: args.operationId,
    });
    return copyId;
  },
});

const detailValidator = v.union(
  ...catalogEntryValidator.members.map((member) => member.fields.detail),
);
export const editDefinition = sheetCharacterMutation({
  args: {
    ...writeScope,
    catalogEntryId: v.id('catalogEntry'),
    name: v.optional(v.string()),
    modifiers: v.optional(
      v.array(catalogModifierValidator.omit('stacksWithinEntry')),
    ),
    detail: v.optional(detailValidator),
    situationalNotes: v.optional(v.array(situationalNoteValidator)),
  },
  returns: v.null(),
  async handler(ctx, args) {
    const sheet = await loadCharacterSheet(ctx, args, { isWritable: true });
    if (!sheet) throw new ConvexError('Character Sheet is unavailable');
    const definition = await ctx.db.get('catalogEntry', args.catalogEntryId);
    const shown = sheet.catalogEntries.find(
      (row) => row._id === args.catalogEntryId,
    );
    if (!definition || !shown)
      throw new ConvexError('Catalog Entry is unavailable');
    if (definition.scope === 'global')
      throw new ConvexError('Global definitions are read-only');
    if (definition.detail.kind === 'base')
      throw new ConvexError('Use the base score editor');
    requireFiniteDefinitionNumbers(args);
    const name = args.name?.trim() ?? definition.name;
    if (!name) throw new ConvexError('Catalog Entry name cannot be empty');
    if (args.detail && args.detail.kind !== definition.detail.kind)
      throw new ConvexError('A Catalog Entry kind cannot be changed');
    // A reference sent back as displayed still follows future changes to
    // the campaign's preferred copy. Keep the original in storage.
    const modifiers = args.modifiers
      ? preserveCuratedModifierFields(
          args.modifiers,
          definition.modifiers,
          shown.modifiers,
        )
      : definition.modifiers;
    const situationalNotes =
      args.situationalNotes &&
      keepStoredReferences(
        args.situationalNotes,
        shown.situationalNotes,
        definition.situationalNotes,
      );
    requireRacialModifierChoices(definition.detail.kind, modifiers);
    validatePersonalAdjustment({
      sheet,
      name,
      modifiers,
      previousModifiers: definition.modifiers,
      conditionSchema:
        definition.detail.kind === 'manual'
          ? personalAdjustmentConditionSchema
          : modifierConditionSchema,
      situationalNotes: situationalNotes ?? definition.situationalNotes,
      previousSituationalNotes: definition.situationalNotes,
    });
    const detail = args.detail
      ? keepStoredReferences(args.detail, shown.detail, definition.detail)
      : definition.detail;
    if (
      detail.kind === 'item' ||
      detail.kind === 'spell' ||
      detail.kind === 'spellEffect' ||
      detail.kind === 'condition'
    )
      validateSheetEntryDetail(detail);
    if (args.detail)
      validateItemCatalogDetail({
        detail,
        catalogEntries: sheet.catalogEntries,
        definitionId: definition._id,
      });
    const { _id, _creationTime, ...body } = definition;
    await writeCatalogDefinition(
      ctx,
      {
        ...body,
        name,
        modifiers,
        detail,
        ...(situationalNotes !== undefined ? { situationalNotes } : {}),
      },
      definition._id,
    );
    const updated = await ctx.db.get('catalogEntry', definition._id);
    if (!updated) throw new ConvexError('Catalog Entry is unavailable');
    if (updated.scope === 'campaign')
      for (const { id } of listCatalogDependencies(updated))
        if (
          sheet.catalogEntries.find((row) => row._id === id)?.scope ===
          'character'
        )
          throw new ConvexError(
            'Campaign definitions cannot depend on Character-specific definitions',
          );
    // customize-fanout-limit: the caller's sheet is brought to what the
    // campaign holds for the definition here, as if every turn still
    // pending for it had run; for a campaign definition, every other sheet
    // of the campaign in a turn of its own (convex/catalogCopyTurns.ts).
    const callerTarget = await readCallerTarget(ctx, sheet, updated);
    await pruneWarningAcceptancesAndRecordChange(ctx, {
      sheet: await bringSheetToCampaign(ctx, callerTarget),
      operationId: args.operationId,
      comparesSpellBrowser: true,
    });
    if (updated.scope === 'campaign')
      await scheduleCampaignCatalogTurns(ctx, {
        sheet,
        catalogEntryId: updated._id,
        operationId: args.operationId,
      });
    return null;
  },
});
export async function readCatalogAdvisories(
  ctx: ReadCtx,
  sheet: Pick<LoadedCharacterSheet, 'catalogEntries'>,
  selected?: Boundary,
) {
  const boundary = selected ?? (await readSelectedCatalogBoundary(ctx));
  const result = [];
  for (const copy of sheet.catalogEntries) {
    if (!copy.copiedFrom || !copy.copiedFromFingerprint) continue;
    const storedOriginal = await ctx.db.get('catalogEntry', copy.copiedFrom);
    const original =
      storedOriginal &&
      (await projectSelectedCatalogDefinition(ctx, storedOriginal, boundary));
    if (!original) continue;
    let accessible = original.scope === 'global';
    if (original.scope === 'campaign' && original.campaignId) {
      const campaign = await ctx.db.get('campaign', original.campaignId);
      accessible = Boolean(
        campaign && (await hasAccessToOrg(ctx, campaign.organizationId)),
      );
    } else if (original.scope === 'character' && original.characterId) {
      try {
        await requireCharacterAccess(ctx, {
          characterId: original.characterId,
        });
        accessible = true;
      } catch (error) {
        if (!(error instanceof ConvexError) || error.data !== characterNotFound)
          throw error;
        accessible = false;
      }
    }
    if (
      accessible &&
      (await calculateDefinitionFingerprint(original)) !==
        copy.copiedFromFingerprint
    )
      result.push({
        catalogEntryId: copy._id,
        originalId: original._id,
        originalName: original.name,
      });
  }
  return result;
}

export const advisories = query({
  args: scope,
  returns: v.array(
    v.object({
      catalogEntryId: v.id('catalogEntry'),
      originalId: v.id('catalogEntry'),
      originalName: v.string(),
    }),
  ),
  async handler(ctx, args) {
    const sheet = await loadCharacterSheet(ctx, args);
    if (!sheet) return [];
    return readCatalogAdvisories(ctx, sheet);
  },
});
export const detach = sheetCharacterMutation({
  args: {
    ...writeScope,
    target: v.union(
      v.object({
        kind: v.literal('entry'),
        entryId: v.id('characterSheetEntry'),
      }),
      v.object({ kind: v.literal('grant'), grantKey: grantKeyValidator }),
    ),
  },
  returns: v.id('catalogEntry'),
  async handler(ctx, args) {
    const sheet = await loadCharacterSheet(ctx, args, { isWritable: true });
    if (!sheet) throw new ConvexError('Character Sheet is unavailable');
    const target = args.target;
    const stored =
      target.kind === 'entry'
        ? sheet.entries.find((row) => row._id === target.entryId)
        : sheet.entries.find(
            (row) =>
              'grantKey' in row &&
              row.grantKey &&
              formatGrantKeyId(row.grantKey) ===
                formatGrantKeyId(target.grantKey),
          );
    const grantKey =
      target.kind === 'grant'
        ? target.grantKey
        : stored && 'grantKey' in stored
          ? stored.grantKey
          : undefined;
    const grant = grantKey
      ? resolveCharacterSheetGrants({
          entries: sheet.entries,
          catalogEntries: sheet.catalogEntries,
          characterKind: sheet.character.kind,
        }).allEntries.find(
          (row) =>
            row.origin === 'grant' &&
            'grantKey' in row.entry &&
            row.entry.grantKey &&
            formatGrantKeyId(row.entry.grantKey) === formatGrantKeyId(grantKey),
        )
      : null;
    const catalogEntryId =
      grant && 'catalogEntryId' in grant.entry
        ? grant.entry.catalogEntryId
        : stored && 'catalogEntryId' in stored
          ? stored.catalogEntryId
          : stored?.kind === 'classLevel'
            ? stored.state.classEntryId
            : null;
    const definition = sheet.catalogEntries.find(
      (row) => row._id === catalogEntryId,
    );
    if (!definition || definition.detail.kind === 'base')
      throw new ConvexError('Catalog Entry does not belong to this Character');
    if (definition.scope === 'character')
      throw new ConvexError(
        'Character-specific definitions cannot be detached',
      );
    const copyId = await copyCatalogDefinition(ctx, definition, {
      scope: 'character',
      characterId: args.characterId,
    });
    if (stored?.kind === 'classLevel') {
      for (const row of sheet.entries) {
        const mapped = remapCatalogReferences(row, definition._id, copyId);
        const { _id, _creationTime, ...body } = mapped;
        if (JSON.stringify(mapped) !== JSON.stringify(row))
          await ctx.db.replace('characterSheetEntry', _id, body);
      }
    } else if (stored && 'catalogEntryId' in stored) {
      await ctx.db.patch('characterSheetEntry', stored._id, {
        catalogEntryId: copyId,
        ...('grantKey' in stored && stored.grantKey
          ? { catalogOverride: true as const }
          : {}),
      });
    } else if (grant && 'grantKey' in grant.entry && grant.entry.grantKey) {
      if (sheet.entries.length >= maxCharacterChildRows)
        throw new ConvexError('Character sheet is too large');
      await ctx.db.insert('characterSheetEntry', {
        ...buildRecordedCatalogState(ctx, grant.entry),
        characterId: args.characterId,
        catalogEntryId: copyId,
        active: grant.entry.active,
        grantKey: grant.entry.grantKey,
        catalogOverride: true,
        ...('notes' in grant.entry && grant.entry.notes !== undefined
          ? { notes: grant.entry.notes }
          : {}),
      });
    } else
      throw new ConvexError(
        'Character Sheet Entry does not belong to this Character',
      );
    const resultingSheet = await loadCharacterSheet(ctx, args, {
      isWritable: true,
    });
    if (!resultingSheet)
      throw new ConvexError('Character Sheet is unavailable');
    await reconcileSpellDefinition({
      ctx,
      sheet: resultingSheet,
      catalogEntryId: copyId,
    });
    await reconcileCopiedSpellcasting({
      ctx,
      sheet: resultingSheet,
      originalId: definition._id,
      copyId,
    });
    await pruneWarningAcceptancesAndRecordChange(ctx, {
      sheet: resultingSheet,
      operationId: args.operationId,
    });
    return copyId;
  },
});
