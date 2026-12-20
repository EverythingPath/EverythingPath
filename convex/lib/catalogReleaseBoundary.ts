import { ConvexError } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { ReadCtx } from '../types';
import { readCompatibleActiveRelease } from './catalogReleaseCompatibility';
import {
  candidateDefinition,
  releaseRow,
  readRetiredDefinition,
  retirementKeyPrefix,
  retirementKeyEnd,
  rangedCandidateDefinition,
} from './catalogCandidateDefinition';
import type { ReleaseRanges } from './catalogReleaseRanges';
import {
  defaultCastingTables,
  reviewedCastingTablesSchema,
} from '../../src/lib/character-sheet-casting-tables';
import {
  isObject,
  releaseFingerprint,
} from '../../src/lib/catalog/release-schema';
import {
  isRetiredTargetGrant,
  type ResolvedSheetEntry,
} from '../../src/lib/character-sheet-grants';

export async function readSelectedCatalogBoundary(
  ctx: ReadCtx,
  readBudget?: { accountRead(value: unknown): void },
) {
  const compatible = await readCompatibleActiveRelease(ctx, readBudget);
  const control = compatible.control;
  const release = control
    ? control.releaseId
      ? await ctx.db.get('catalogRelease', control.releaseId)
      : await ctx.db
          .query('catalogRelease')
          .withIndex('by_releaseNumber', (q) =>
            q.eq('releaseNumber', control.releaseNumber),
          )
          .unique()
    : null;
  readBudget?.accountRead(release);
  if (
    control &&
    (release?.state !== 'prepared' ||
      release.releaseNumber !== control.releaseNumber ||
      release.manifest.compatibility.schema !== control.schemaIdentity ||
      release.manifest.compatibility.calculation !==
        control.calculationIdentity)
  )
    throw new ConvexError('Selected Catalog Release is unavailable');
  return { ...compatible, release };
}

export async function projectSelectedCatalogDefinition(
  ctx: ReadCtx,
  definition: Doc<'catalogEntry'>,
  boundary?: Awaited<ReturnType<typeof readSelectedCatalogBoundary>>,
  readBudget?: { accountRead(value: unknown): void },
) {
  const { release } = boundary ?? (await readSelectedCatalogBoundary(ctx));
  return release
    ? candidateDefinition(ctx, release, definition, {
        bytes: 0,
        accountRead: (value) => readBudget?.accountRead(value),
      })
    : definition;
}

/**
 * A definition's state as a catalog choice, as `readSelectedChoiceStates`
 * decides it: `offered`, `held` or `outside`.
 */
export type SelectedChoiceState = 'offered' | 'held' | 'outside';
const offered: SelectedChoiceState = 'offered';

/**
 * #753, race-save-release-membership: the one decision behind the read's
 * catalog choices and their held IDs. A definition is `outside` when it is
 * global, not a Catalog Copy, and `candidateDefinition` returned the stored
 * object itself; what body `candidateDefinition` selects is its own
 * contract. `held` is #411's retirement among the definitions not outside,
 * one retirement lookup per distinct release-governed identity
 * (`isReleaseDefinition`). With no release selected, everything is offered
 * as stored. Takes stored definitions, and the selected boundary when the
 * caller has read it, and returns each one's selected body with its state,
 * in order. One lookup per key: a whole-list read uses
 * `readRangedChoiceStates`.
 */
export async function readSelectedChoiceStates(
  ctx: ReadCtx,
  definitions: readonly Doc<'catalogEntry'>[],
  boundary?: SelectedBoundary,
) {
  const { release } = boundary ?? (await readSelectedCatalogBoundary(ctx));
  if (!release)
    return definitions.map((definition) => ({
      definition,
      state: offered,
    }));
  return decideChoiceStates(definitions, {
    candidate: (stored) => candidateDefinition(ctx, release, stored),
    retired: (rows) => readRetiredIdentities(ctx, release._id, rows),
  });
}

/**
 * picker-read-ranges: `readSelectedChoiceStates` for a whole-list read
 * (`readCatalogChoices`) of the selected release, its per-definition and
 * per-identity lookups answered from `ranges`. A caller of a handful of
 * definitions calls `readSelectedChoiceStates` and reads each key.
 */
export function readRangedChoiceStates(
  ranges: ReleaseRanges,
  definitions: readonly Doc<'catalogEntry'>[],
) {
  return decideChoiceStates(definitions, {
    candidate: (stored) => rangedCandidateDefinition(ranges, stored),
    retired: (rows) =>
      collectRetiredIdentities(rows, (identity) =>
        ranges.retirementRow(identity),
      ),
  });
}

/**
 * The most lookups a catalog read starts together. Convex stops a function
 * at 1,000 concurrent IO operations (docs.convex.dev/production/state/limits).
 */
export const maxConcurrentLookups = 256;

/**
 * `map` over `items` in order, at most `maxConcurrentLookups` started
 * together: each chunk settles before the next starts.
 */
export async function mapInChunks<Item, Result>(
  items: readonly Item[],
  map: (item: Item) => Promise<Result>,
) {
  const results: Result[] = [];
  for (let start = 0; start < items.length; start += maxConcurrentLookups)
    results.push(
      ...(await Promise.all(
        items.slice(start, start + maxConcurrentLookups).map(map),
      )),
    );
  return results;
}

/** The decision of `readSelectedChoiceStates`, over its two lookups. */
async function decideChoiceStates(
  definitions: readonly Doc<'catalogEntry'>[],
  lookups: {
    candidate(stored: Doc<'catalogEntry'>): Promise<Doc<'catalogEntry'>>;
    retired(definitions: readonly Doc<'catalogEntry'>[]): Promise<Set<string>>;
  },
) {
  const projected = await mapInChunks(definitions, async (stored) => {
    const definition = await lookups.candidate(stored);
    const isOutside =
      definition.scope === 'global' &&
      !definition.copiedFrom &&
      definition === stored;
    return { definition, isOutside };
  });
  const retired = await lookups.retired(
    projected.flatMap(({ definition, isOutside }) =>
      isOutside ? [] : [definition],
    ),
  );
  return projected.map(({ definition, isOutside }) => {
    let state = offered;
    if (isOutside) state = 'outside';
    else if (
      isReleaseDefinition(definition) &&
      retired.has(definition.ruleIdentity)
    )
      state = 'held';
    return { definition, state };
  });
}

/**
 * #753: the selected catalog choices, each with whether it is held: every
 * definition `readSelectedChoiceStates` does not put outside the release.
 */
export async function projectSelectedCatalogChoices(
  ctx: ReadCtx,
  definitions: readonly Doc<'catalogEntry'>[],
  source?: { boundary: SelectedBoundary; ranges?: ReleaseRanges },
) {
  const states = source?.ranges
    ? await readRangedChoiceStates(source.ranges, definitions)
    : await readSelectedChoiceStates(ctx, definitions, source?.boundary);
  return states.flatMap(({ definition, state }) =>
    state === 'outside' ? [] : [{ definition, isHeld: state === 'held' }],
  );
}

// The bundle is fixed for this module's lifetime, even across linked sheets.
let bundledFingerprint: Promise<string> | undefined;
export function bundledCastingTablesFingerprint() {
  return (bundledFingerprint ??= releaseFingerprint(defaultCastingTables));
}

export async function readSelectedCatalogResources(
  ctx: ReadCtx,
  readBudget?: { accountRead(value: unknown): void },
  boundary?: Awaited<ReturnType<typeof readSelectedCatalogBoundary>>,
) {
  const { release } =
    boundary ?? (await readSelectedCatalogBoundary(ctx, readBudget));
  // The release is immutable, but a deploy can change the bundled tables
  // while a previous calculation is still selected. Compare content, never
  // the release number or a flag set by the build that prepared it.
  if (
    release?.castingTablesFingerprint &&
    release.castingTablesFingerprint ===
      (await bundledCastingTablesFingerprint())
  )
    return { castingTables: defaultCastingTables };
  const row = release
    ? await releaseRow(ctx, release._id, 'resource', 'builtin:casting-tables')
    : null;
  readBudget?.accountRead(row);
  const payload: unknown = row?.payload;
  return {
    castingTables: isObject(payload)
      ? reviewedCastingTablesSchema.parse(payload.definitions)
      : undefined,
  };
}

/** Live writes replace only their Character's facts; candidate publication is a pointer switch. */
export async function readSelectedCharacterFacts(
  ctx: ReadCtx,
  characterId: Id<'character'>,
  boundary?: Awaited<ReturnType<typeof readSelectedCatalogBoundary>>,
) {
  const selection = await readCharacterFactSelection(
    ctx,
    characterId,
    boundary ?? (await readSelectedCatalogBoundary(ctx)),
  );
  return selection.selected;
}

/** A writer needs both the effective facts and the live row it will replace. */
export async function readCharacterFactSelection(
  ctx: ReadCtx,
  characterId: Id<'character'>,
  { control }: Pick<SelectedBoundary, 'control'>,
) {
  const live = await ctx.db
    .query('catalogCharacterFacts')
    .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
    .unique();
  if (live?.releaseNumber === (control?.releaseNumber ?? null))
    return {
      live,
      selected: { facts: live.facts, generation: live.generation },
    };
  const impactRunId = control?.impactRunId;
  const work = impactRunId
    ? await ctx.db
        .query('catalogImpactWork')
        .withIndex('by_runId_and_characterId', (q) =>
          q.eq('runId', impactRunId).eq('characterId', characterId),
        )
        .unique()
    : null;
  if ((work?.state === 'ready' || work?.state === 'unaffected') && work.facts)
    return {
      live,
      selected: { facts: work.facts, generation: work.factGeneration ?? 0 },
    };
  if (live && (!work || work.state === 'unaffected'))
    return {
      live,
      selected: {
        facts: live.facts,
        generation: work?.factGeneration ?? live.generation,
      },
    };
  return { live, selected: null };
}

type ReadBudget = {
  accountRead(value: unknown): void;
  canProbeEmptyRanges?: boolean;
};
type SelectedBoundary = Awaited<ReturnType<typeof readSelectedCatalogBoundary>>;

/** Definitions a Catalog Release selects: globals, imported Spells and their copies. */
export function isReleaseDefinition(definition: Doc<'catalogEntry'>) {
  return (
    definition.scope === 'global' ||
    Boolean(definition.importedSpell) ||
    Boolean(definition.copiedFrom)
  );
}

/** Every definition another one grants automatically, by Catalog Entry ID. */
function listAutomaticGrantTargetIds(definition: Doc<'catalogEntry'>) {
  const detail = definition.detail;
  return [
    ...(definition.grants ?? []).map((grant) => grant.catalogEntryId),
    ...(detail.kind === 'class' && 'featuresByLevel' in detail
      ? detail.featuresByLevel.map((feature) => feature.catalogEntryId)
      : []),
    ...(detail.kind === 'race' ? detail.racialTraits : []),
    ...(detail.kind === 'archetype'
      ? detail.adds.map((added) => added.catalogEntryId)
      : []),
  ];
}

/**
 * The retired identities among these definitions: one `retirementRow`
 * lookup per distinct release-governed identity, in order. The per-key
 * read (`readRetiredIdentities`) and a whole-list read's ranges
 * (`readRangedChoiceStates`) pass their own lookup.
 */
async function collectRetiredIdentities(
  definitions: readonly Doc<'catalogEntry'>[],
  retirementRow: (identity: string) => Promise<unknown>,
) {
  const identities = new Set(
    definitions.filter(isReleaseDefinition).map((row) => row.ruleIdentity),
  );
  const retired = new Set<string>();
  for (const identity of identities)
    if (await retirementRow(identity)) retired.add(identity);
  return retired;
}

/**
 * #411: the rule identities a release retires among these definitions. One
 * indexed release-row read per distinct identity; a sheet's definitions are
 * bounded by its 4,096-row read limit.
 */
async function readRetiredIdentities(
  ctx: ReadCtx,
  releaseId: Id<'catalogRelease'>,
  definitions: readonly Doc<'catalogEntry'>[],
  readBudget?: ReadBudget,
) {
  return collectRetiredIdentities(definitions, async (identity) => {
    const row = await readRetiredDefinition(ctx, releaseId, identity);
    readBudget?.accountRead(row);
    return row;
  });
}

/**
 * #411: the identities a release retires among a sheet's automatic Grant
 * targets and classes. Grants of them count only as existing uses, and a
 * retired class in use carries an advisory.
 */
export async function readRetiredSheetIdentities(
  ctx: ReadCtx,
  releaseId: Id<'catalogRelease'>,
  definitions: readonly Doc<'catalogEntry'>[],
  readBudget?: ReadBudget,
) {
  // A release with no retirements needs no per-Grant retirement checks.
  // Any row in the range restores the original per-identity lookup.
  if (readBudget?.canProbeEmptyRanges) {
    const retirement = await ctx.db
      .query('catalogReleaseRow')
      .withIndex('by_releaseId_and_kind_and_key', (q) =>
        q
          .eq('releaseId', releaseId)
          .eq('kind', 'report')
          .gte('key', retirementKeyPrefix)
          .lt('key', retirementKeyEnd),
      )
      .first();
    if (!retirement) return [];
  }
  const targetIds = new Set<string>(
    definitions.flatMap(listAutomaticGrantTargetIds),
  );
  const retired = await readRetiredIdentities(
    ctx,
    releaseId,
    definitions.filter(
      (row) => targetIds.has(row._id) || row.detail.kind === 'class',
    ),
    readBudget,
  );
  return [...retired].sort();
}

/** The Grants of retired targets a calculated sheet already counts or records. */
export function listRetainedGrantIds(
  sheet: {
    catalogEntries: readonly { _id: string; ruleIdentity: string }[];
    calculated: { resolvedEntries: readonly ResolvedSheetEntry[] };
  },
  retiredIdentities: readonly string[],
) {
  const retired = new Set(retiredIdentities);
  const identities = new Map<string, string>(
    sheet.catalogEntries.map((row) => [row._id, row.ruleIdentity]),
  );
  return sheet.calculated.resolvedEntries
    .filter(
      (row) =>
        (row.counting || row.recorded) &&
        row.reason?.kind !== 'retired' &&
        isRetiredTargetGrant(row, (id) => identities.get(id), retired),
    )
    .map(({ entry }) => entry._id)
    .sort();
}

/**
 * #411: what the selected release retired among a sheet's Grant targets and
 * classes, and which of those Grants this Character already had when it was
 * activated.
 */
export async function readSelectedRetired(
  ctx: ReadCtx,
  characterId: Id<'character'>,
  definitions: readonly Doc<'catalogEntry'>[],
  readBudget?: ReadBudget,
  boundary?: SelectedBoundary,
) {
  const { release, control } =
    boundary ?? (await readSelectedCatalogBoundary(ctx, readBudget));
  if (!release) return undefined;
  const ruleIdentities = await readRetiredSheetIdentities(
    ctx,
    release._id,
    definitions,
    readBudget,
  );
  if (!ruleIdentities.length) return undefined;
  const runId = control?.impactRunId;
  const work = runId
    ? await ctx.db
        .query('catalogImpactWork')
        .withIndex('by_runId_and_characterId', (q) =>
          q.eq('runId', runId).eq('characterId', characterId),
        )
        .unique()
    : null;
  readBudget?.accountRead(work);
  return { ruleIdentities, retainedGrantIds: work?.retainedGrantIds ?? [] };
}

/** #411: the Catalog Copies among these definitions whose content is retired. */
export async function readSelectedHeldCopyIds(
  ctx: ReadCtx,
  definitions: readonly Doc<'catalogEntry'>[],
  readBudget?: ReadBudget,
  boundary?: SelectedBoundary,
) {
  const { release } =
    boundary ?? (await readSelectedCatalogBoundary(ctx, readBudget));
  if (!release) return new Set<Id<'catalogEntry'>>();
  const copies = definitions.filter(
    (row) => row.scope !== 'global' && row.copiedFrom,
  );
  const retired = await readRetiredIdentities(
    ctx,
    release._id,
    copies,
    readBudget,
  );
  return new Set(
    copies.flatMap((row) => (retired.has(row.ruleIdentity) ? [row._id] : [])),
  );
}

/** Retired bodies resolve existing uses but cannot become new choices. */
export async function isSelectedCatalogDefinitionSelectable(
  ctx: ReadCtx,
  definition: Doc<'catalogEntry'>,
  boundary?: Awaited<ReturnType<typeof readSelectedCatalogBoundary>>,
) {
  if (
    definition.scope !== 'global' &&
    !definition.importedSpell &&
    !definition.copiedFrom
  )
    return true;
  const { release } = boundary ?? (await readSelectedCatalogBoundary(ctx));
  if (!release) return true;
  const retained = await readRetiredDefinition(
    ctx,
    release._id,
    definition.ruleIdentity,
  );
  return !retained;
}

export async function readSelectedCampaignFactsGeneration(
  ctx: ReadCtx,
  campaignId: Id<'campaign'>,
  boundary?: Awaited<ReturnType<typeof readSelectedCatalogBoundary>>,
) {
  const { control } = boundary ?? (await readSelectedCatalogBoundary(ctx));
  const runId = control?.impactRunId;
  if (!runId) return 0;
  const facts = await ctx.db
    .query('catalogCampaignFacts')
    .withIndex('by_runId_and_campaignId', (q) =>
      q.eq('runId', runId).eq('campaignId', campaignId),
    )
    .unique();
  return facts?.generation ?? 0;
}
