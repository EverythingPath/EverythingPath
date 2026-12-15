import { ConvexError, v } from 'convex/values';
import { listCatalogReferences } from '../src/lib/catalog-copy-references';
import { importedArchetypeKeys } from '../src/lib/catalog/imported-archetype';
import { importedCatalogEntrySchema } from '../src/lib/catalog/imported-entry-schema';
import { isObject } from '../src/lib/catalog/release-schema';
import { characterNotFound } from '../src/lib/character-not-found';
import type { Doc, Id } from './_generated/dataModel';
import { query } from './_generated/server';
import {
  decideCatalogChoices,
  ownedByCharacter,
  readCatalogChoices,
  readCampaignChoices,
  listGrantedReferenceIds,
  maxCatalogScanRows,
  requireCatalogChoiceLookupsWithinLimit,
  requireCatalogGrantLookupsWithinLimit,
  requireCatalogScanWithinLimit,
  requireCharacterRowsWithinLimit,
} from './catalogCopies';
import {
  findPreferredCampaignCopy,
  projectCampaignCopies,
} from './lib/catalogCopies';
import {
  isReleaseDefinition,
  mapInChunks,
  readSelectedCatalogBoundary,
} from './lib/catalogReleaseBoundary';
import {
  candidateStableReferences,
  globalDefinition,
  readRetiredDefinition,
  releaseRow,
  retirementKeyEnd,
  retirementKeyPrefix,
  singleGlobalDefinition,
} from './lib/catalogCandidateDefinition';
import { requireCompatibleActiveRelease } from './lib/catalogReleaseCompatibility';
import type { ReleaseRanges } from './lib/catalogReleaseRanges';
import {
  requireCharacterAccess,
  requireCharacterCampaignAccess,
} from './lib/characterAccess';
import { maxCharacterChildRows } from './lib/characterSheetData';
import schema from './schema';
import type { ReadCtx } from './types';

// choices-by-kind (PRD #251, LA7): the catalog choices of one kind, and of
// a set of IDs, as their own reads. Each answers exactly what the sheet
// read's catalog list (`readCatalogChoices` as `characterSheet.read` calls
// it: Spells left out, held rows listed and marked) holds of that kind or
// among those IDs, through the same decision (`decideCatalogChoices`). A
// read takes that kind's stored rows (at most its cap and one row more of
// each source) or the rows asked; the rows those reference, other kinds' rows
// included (an Archetype's Class Features and their release bodies), by
// lookups it counts before it starts them; and, by kind, the release's
// retirement rows of every kind by one range of at most R + 1 rows, used
// only when there are at most R. It counts index ranges, not bytes: rows
// wide enough meet Convex's 16 MiB read limit, and the read fails with the
// platform's error, nothing cut.

/** The scope arguments, as `characterSheet.read` takes them. */
const scope = {
  organizationId: v.optional(v.string()),
  campaignId: v.optional(v.id('campaign')),
  characterId: v.string(),
};

/** Every kind the catalog list holds, the Spells aside (`byKind` refuses them). */
const listedKinds = [
  'archetype',
  'class',
  'classFeature',
  'condition',
  'feat',
  'item',
  'itemAbility',
  'manual',
  'race',
  'racialTrait',
  'spellEffect',
  'trait',
] as const;
type ListedKind = (typeof listedKinds)[number];

/**
 * The kind caps: the most stored rows of a kind `byKind` reads and decides,
 * the first bound; past its cap a kind refuses, naming its count, and is
 * never cut. The second is the lookup count (`readCountedRelease`): each
 * release row and each distinct key the rows name costs one counted lookup,
 * so what the rows' references cost is bounded by the count, not by a cap.
 * The caps keep each kind's measured shapes clear of that count: at each
 * cap a kind with release rows of the MVP's shape reads under 2,048 index
 * ranges and 8 MiB (convex/catalogChoices.integration.test.ts, "each kind
 * with release rows at its cap"). Items hold the MVP release's full
 * admission (about 1,107). Archetypes keep 64, the Class cap: no release
 * holds one yet, and the count refuses a shape that names more distinct
 * features than it allows. Class Features (2,776 on the MVP release)
 * refuse: a class's features come through `byIds`.
 */
const maxCatalogKindRows: Record<ListedKind, number> = {
  archetype: 64,
  class: 64,
  classFeature: 1_280,
  condition: 1_280,
  feat: 1_280,
  item: 1_280,
  itemAbility: 1_280,
  manual: 1_280,
  race: 256,
  racialTrait: 960,
  spellEffect: 1_280,
  trait: 1_280,
};

/** The ID cap: the most IDs one `byIds` read takes. */
const maxCatalogChoiceIds = 256;

/**
 * R, the most retirement rows a per-kind read takes by its one range. The
 * range holds the release's retirements of every kind, each row the whole
 * last usable definition it keeps (about 2.6 kB measured). At the Item cap
 * (2,176,443 bytes) with R such rows a read takes 4,865,613 bytes, 58% of
 * 8 MiB, and R rows may average about 6 kB before 8 MiB. The range is read
 * to R + 1 rows; one past R tells a longer range, which the read then does
 * not use: each retirement it needs is read by its key, as a counted lookup.
 */
export const retirementRangeRows = 1_024;

const choicesValidator = {
  /** The selected release's number, as the Spell browser tags its rows. */
  releaseNumber: v.union(v.number(), v.null()),
  definitions: v.array(schema.doc('catalogEntry')),
  heldDefinitionIds: v.array(v.id('catalogEntry')),
};

/**
 * The kind cap's refusal, naming the rows the sources read: the stored
 * count, or at least it when a source came back full (`isComplete` false).
 */
function requireKindWithinLimit(
  kind: ListedKind,
  { stored, isComplete }: { stored: number; isComplete: boolean },
) {
  const limit = maxCatalogKindRows[kind];
  if (stored > limit)
    throw new ConvexError(
      `Catalog choices of kind ${kind} exceed the ${limit} definition limit (${isComplete ? '' : 'at least '}${stored} stored)`,
    );
}

/** The lookups one read has counted (`requireCatalogChoiceLookupsWithinLimit`). */
type LookupPlan = { counted: number };

/** Adds `lookups` to the plan and refuses past the bound, before they start. */
function countLookups(plan: LookupPlan, lookups: number) {
  plan.counted += lookups;
  requireCatalogChoiceLookupsWithinLimit(plan.counted);
}

/**
 * The Character of a sheet read, as `characterSheet.read` reaches it: the
 * same refusal for an ID that is not one and for a caller without access,
 * and null for a Character without a sheet.
 */
async function readSheetCharacter(
  ctx: ReadCtx,
  args: {
    organizationId?: string;
    campaignId?: Id<'campaign'>;
    characterId: string;
  },
) {
  const characterId = ctx.db.normalizeId('character', args.characterId);
  if (!characterId) throw new ConvexError(characterNotFound);
  const { character } = await requireCharacterAccess(ctx, {
    ...args,
    characterId,
  });
  return character.sheetMode ? character : null;
}

/**
 * The originals the Character's own definitions reference, each once: the
 * preferred-copy lookups `projectOwnDefinitions` starts. None without a
 * campaign.
 */
function listOwnReferenceIds(
  ctx: ReadCtx,
  character: Doc<'character'>,
  rows: readonly Doc<'catalogEntry'>[],
) {
  if (!character.campaignId) return [];
  return [
    ...new Set(
      rows.flatMap((row) => listCatalogReferences(row).map(({ id }) => id)),
    ),
  ].flatMap((id) => {
    const originalId = ctx.db.normalizeId('catalogEntry', id);
    return originalId ? [originalId] : [];
  });
}

/**
 * The campaign's preferred copies of `originalIds`, each read once by its
 * index; none without a campaign.
 */
async function readPreferredCopies(
  ctx: ReadCtx,
  character: Doc<'character'>,
  originalIds: readonly Id<'catalogEntry'>[],
) {
  const campaignId = character.campaignId;
  if (!campaignId) return [];
  return (
    await mapInChunks(originalIds, (originalId) =>
      findPreferredCampaignCopy(ctx, { campaignId, originalId }),
    )
  ).flatMap((copy) => (copy ? [copy] : []));
}

/**
 * The Character's own definitions as the sheet read hands them to the list:
 * the sheet's load projects them with the campaign's preferred copies of what
 * they reference (`projectCampaignCopies`), so a grant of a customized
 * global names its copy. `copies` holds the preferred copies read for them
 * (`listOwnReferenceIds`). Browse-only definitions the list reads as stored,
 * and so do these reads.
 */
function projectOwnDefinitions(
  character: Doc<'character'>,
  {
    rows,
    copies,
  }: {
    rows: readonly Doc<'catalogEntry'>[];
    copies: readonly Doc<'catalogEntry'>[];
  },
) {
  if (!character.campaignId) return rows;
  return projectCampaignCopies([...rows, ...copies]).slice(0, rows.length);
}

/**
 * The selected release's retirement rows by one range, as picker-read-ranges'
 * list reads them, when it holds at most `retirementRangeRows`; else null,
 * and each retirement is read by its key.
 */
async function readRetirementRange(
  ctx: ReadCtx,
  releaseId: Id<'catalogRelease'>,
) {
  const rows = await ctx.db
    .query('catalogReleaseRow')
    .withIndex('by_releaseId_and_kind_and_key', (q) =>
      q
        .eq('releaseId', releaseId)
        .eq('kind', 'report')
        .gte('key', retirementKeyPrefix)
        .lt('key', retirementKeyEnd),
    )
    .take(retirementRangeRows + 1);
  return rows.length > retirementRangeRows
    ? null
    : new Map(rows.map((row) => [row.key, row]));
}

/**
 * One kind of lookup by key, each key read once however many rows name it.
 * `planned` lists the keys not yet started, `start` gives each one's read
 * (a failed read fails where its row is read, as an uncounted read would),
 * and `read` answers from the started read, or reads a key no plan listed,
 * so an answer never depends on the plan.
 */
function keyedLookups<Row>(lookup: (key: string) => Promise<Row>) {
  const started = new Map<string, Promise<Row>>();
  const startOne = (key: string) => {
    const row = lookup(key);
    started.set(key, row);
    return row;
  };
  return {
    planned: (keys: Iterable<string>) =>
      [...new Set(keys)].filter((key) => !started.has(key)),
    start: (keys: readonly string[]) =>
      keys.map(
        (key) => () =>
          startOne(key).then(
            () => undefined,
            () => undefined,
          ),
      ),
    read: (key: string) => started.get(key) ?? startOne(key),
  };
}

type ReleaseBody = ReturnType<typeof importedCatalogEntrySchema.parse>;

/**
 * The selected release as a per-kind or by-ID read reads it: every lookup
 * the projection makes (a definition's release row, its retirement, a key's
 * global definition) is counted before it starts and read once, however
 * many rows name its key; the projection then answers from what was read,
 * through `ranges`. `retirements` is the retirement range when the read took
 * it, else null: each retirement is then a counted lookup by its key.
 */
function createCountedRelease({
  ctx,
  release,
  globals,
  retirements,
}: {
  ctx: ReadCtx;
  release: Doc<'catalogRelease'>;
  globals: readonly Doc<'catalogEntry'>[];
  retirements: ReadonlyMap<string, Doc<'catalogReleaseRow'>> | null;
}) {
  const globalsByIdentity = new Map<string, Doc<'catalogEntry'>[]>();
  for (const row of globals)
    globalsByIdentity.set(row.ruleIdentity, [
      ...(globalsByIdentity.get(row.ruleIdentity) ?? []),
      row,
    ]);
  const definitionRows = keyedLookups((identity) =>
    releaseRow(ctx, release._id, 'definition', identity),
  );
  const retirementRows = keyedLookups((identity) =>
    readRetiredDefinition(ctx, release._id, identity),
  );
  const globalRows = keyedLookups((identity) =>
    globalDefinition(ctx, identity),
  );
  const ranges: ReleaseRanges = {
    ctx,
    release,
    definitionRow: (identity) => definitionRows.read(identity),
    async retirementRow(identity) {
      return retirements
        ? (retirements.get(`${retirementKeyPrefix}${identity}`) ?? null)
        : retirementRows.read(identity);
    },
    async globalDefinition(identity) {
      const held = globalsByIdentity.get(identity);
      return held
        ? singleGlobalDefinition(held, identity)
        : globalRows.read(identity);
    },
  };
  /** The reads of these keys not yet started, with their count. */
  const planReads = (keys: {
    definitions?: Iterable<string>;
    retirements?: Iterable<string>;
    globals?: Iterable<string>;
  }) => {
    const reads = [
      ...definitionRows.start(definitionRows.planned(keys.definitions ?? [])),
      ...(retirements
        ? []
        : retirementRows.start(retirementRows.planned(keys.retirements ?? []))),
      ...globalRows.start(
        globalRows.planned(
          [...(keys.globals ?? [])].filter(
            (identity) => !globalsByIdentity.has(identity),
          ),
        ),
      ),
    ];
    return reads;
  };
  return { ranges, planReads };
}

/** Starts `reads`, at most `maxConcurrentLookups` together. */
async function runReads(reads: readonly (() => Promise<void>)[]) {
  await mapInChunks(reads, (read) => read());
}

/**
 * A definition's release body as the projection reads it (its definition
 * row, else its retirement's last usable definition), when it parses and
 * keeps the definition's kind; else null, and the projection refuses or
 * keeps the stored row as it would without a plan.
 */
async function readReleaseBody(
  ranges: ReleaseRanges,
  definition: Doc<'catalogEntry'>,
): Promise<ReleaseBody | null> {
  try {
    const row = await ranges.definitionRow(definition.ruleIdentity);
    const retained: unknown = row
      ? undefined
      : (await ranges.retirementRow(definition.ruleIdentity))?.payload;
    const payload: unknown = row
      ? row.payload
      : isObject(retained)
        ? retained.lastUsableDefinition
        : undefined;
    const parsed = importedCatalogEntrySchema.safeParse(payload);
    return parsed.success && parsed.data.detail.kind === definition.detail.kind
      ? parsed.data
      : null;
  } catch {
    return null;
  }
}

/** A key's global definition as the projection reads it, or null. */
async function readTarget(ranges: ReleaseRanges, identity: string) {
  try {
    return await ranges.globalDefinition(identity);
  } catch {
    return null;
  }
}

/**
 * The read's lookups of the selected release, counted and started stage by
 * stage, each stage counted from what the stages before it read and checked
 * before it starts: (1) each projected definition's release row and each
 * release definition's retirement, with `besides` (the read's other counted
 * lookups) and `beforeRelease`, run first; (2) each distinct key their
 * release bodies name; (3) each Archetype target's release row; (4) its
 * retirement, when that row is missing. The projection then reads nothing
 * more (`ranges`).
 */
async function readCountedRelease({
  counted,
  rows,
  plan,
  besides,
  beforeRelease,
}: {
  counted: ReturnType<typeof createCountedRelease>;
  rows: readonly Doc<'catalogEntry'>[];
  plan: LookupPlan;
  besides: number;
  beforeRelease: () => Promise<void>;
}) {
  const { ranges, planReads } = counted;
  const projected = rows.filter(
    (row) => !row.copiedFrom && (row.scope === 'global' || row.importedSpell),
  );
  const own = planReads({
    definitions: projected.map((row) => row.ruleIdentity),
    retirements: rows
      .filter(isReleaseDefinition)
      .map((row) => row.ruleIdentity),
  });
  countLookups(plan, besides + own.length);
  await beforeRelease();
  await runReads(own);
  const bodies = (
    await Promise.all(projected.map((row) => readReleaseBody(ranges, row)))
  ).flatMap((body) => (body ? [body] : []));
  const referenced = planReads({
    globals: bodies.flatMap((body) =>
      candidateStableReferences(body).map(({ key }) => key),
    ),
  });
  countLookups(plan, referenced.length);
  await runReads(referenced);
  const targetKeys = bodies.flatMap((body) =>
    body.detail.kind === 'archetype' ? importedArchetypeKeys(body.detail) : [],
  );
  const targets = (
    await Promise.all(targetKeys.map((key) => readTarget(ranges, key)))
  ).flatMap((target) => (target ? [target.ruleIdentity] : []));
  const targetRows = planReads({ definitions: targets });
  countLookups(plan, targetRows.length);
  await runReads(targetRows);
  const unreleased = (
    await Promise.all(
      targets.map(async (identity) =>
        (await ranges.definitionRow(identity).catch(() => true))
          ? []
          : [identity],
      ),
    )
  ).flat();
  const targetRetirements = planReads({ retirements: unreleased });
  countLookups(plan, targetRetirements.length);
  await runReads(targetRetirements);
}

/**
 * The catalog list's sources read for one kind, one range each, each taking
 * at most the kind's cap and one row more: a kind past its cap is refused
 * after that (`requireKindWithinLimit`), never after a longer scan, and the
 * list's own bounds (the sheet's 4,096 own rows, the 16,384-row scan) lie
 * past it. `isComplete` is false when a source came back full.
 */
async function readKindSources(
  ctx: ReadCtx,
  character: Doc<'character'>,
  kind: ListedKind,
) {
  const rowsTaken = maxCatalogKindRows[kind] + 1;
  const [local, browseOnly, campaign, globals] = await Promise.all([
    ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId_and_browseOnly_and_detail_kind', (q) =>
        q
          .eq('characterId', character._id)
          .eq('browseOnly', undefined)
          .eq('detail.kind', kind),
      )
      .take(rowsTaken),
    ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId_and_browseOnly_and_detail_kind', (q) =>
        q
          .eq('characterId', character._id)
          .eq('browseOnly', true)
          .eq('detail.kind', kind),
      )
      .take(rowsTaken),
    character.campaignId
      ? ctx.db
          .query('catalogEntry')
          .withIndex('by_campaignId_and_scope_and_detail_kind', (q) =>
            q
              .eq('campaignId', character.campaignId)
              .eq('scope', 'campaign')
              .eq('detail.kind', kind),
          )
          .take(rowsTaken)
      : [],
    ctx.db
      .query('catalogEntry')
      .withIndex('by_scope_and_detail_kind', (q) =>
        q.eq('scope', 'global').eq('detail.kind', kind),
      )
      .take(rowsTaken),
  ]);
  const sources = [local, browseOnly, campaign, globals];
  requireKindWithinLimit(kind, {
    stored: sources.reduce((stored, rows) => stored + rows.length, 0),
    isComplete: sources.every((rows) => rows.length < rowsTaken),
  });
  const isOwn = ownedByCharacter(character);
  return {
    local: local.filter(isOwn),
    browseOnly: browseOnly.filter(isOwn),
    campaign,
    globals,
  };
}

type Sources = Awaited<ReturnType<typeof readKindSources>>;

/**
 * The list's decision over a read's sources (the Character's own rows as
 * stored), its lookups counted first: the preferred copies, and the
 * release's (`readCountedRelease`). The preferred copies are read by index
 * once over the distinct IDs of the own rows' references and, with
 * `byIndex` (`byIds`, which reads no campaign source), of the globals, and
 * both the own rows' projection and the decision answer from that one read;
 * with `byIndex` the answer holds each asked global as stored and, beside it,
 * its preferred copy, as the sheet's load holds both. `byKind` hands the
 * decision its campaign rows. `retirements` as
 * `createCountedRelease` takes it.
 */
async function decideCountedChoices(
  ctx: ReadCtx,
  sources: Sources,
  {
    character,
    boundary,
    plan,
    retirements,
    preferredCopies,
  }: {
    character: Doc<'character'>;
    boundary: Awaited<ReturnType<typeof readSelectedCatalogBoundary>>;
    plan: LookupPlan;
    retirements: ReadonlyMap<string, Doc<'catalogReleaseRow'>> | null;
    preferredCopies: readonly Doc<'catalogEntry'>[] | 'byIndex';
  },
) {
  const copyIds = [
    ...new Set([
      ...listOwnReferenceIds(ctx, character, sources.local),
      ...(preferredCopies === 'byIndex' && character.campaignId
        ? sources.globals.map((row) => row._id)
        : []),
    ]),
  ];
  const besides = copyIds.length;
  let local: readonly Doc<'catalogEntry'>[] = sources.local;
  let copies: readonly Doc<'catalogEntry'>[] = [];
  const projectOwn = async () => {
    copies = await readPreferredCopies(ctx, character, copyIds);
    local = projectOwnDefinitions(character, { rows: sources.local, copies });
  };
  const release = boundary.release;
  const counted = release
    ? createCountedRelease({
        ctx,
        release,
        globals: sources.globals,
        retirements,
      })
    : null;
  if (counted)
    await readCountedRelease({
      counted,
      rows: [
        ...sources.local,
        ...sources.browseOnly,
        ...sources.campaign,
        ...sources.globals,
      ],
      plan,
      besides,
      beforeRelease: projectOwn,
    });
  else {
    countLookups(plan, besides);
    await projectOwn();
  }
  const globalIds = new Set<string>(sources.globals.map((row) => row._id));
  const campaignIds = new Set<string>(sources.campaign.map((row) => row._id));
  const standIns =
    preferredCopies === 'byIndex'
      ? copies.filter(
          (copy) =>
            copy.copiedFrom !== undefined &&
            globalIds.has(copy.copiedFrom) &&
            !campaignIds.has(copy._id),
        )
      : [];
  return decideCatalogChoices(
    ctx,
    { ...sources, local, campaign: [...sources.campaign, ...standIns] },
    {
      character,
      boundary,
      ranges: counted?.ranges,
      // `byIds` answers an asked global as stored with its preferred copy
      // beside it (`standIns`), as the sheet's load holds both.
      preferredCopies: preferredCopies === 'byIndex' ? [] : preferredCopies,
      isHeldIncluded: true,
    },
  );
}

/**
 * The Character's catalog choices of one kind, as `byKind` answers them;
 * the lookups the read counts are added to `plan`.
 */
export async function readKindChoices(
  ctx: ReadCtx,
  args: {
    organizationId?: string;
    campaignId?: Id<'campaign'>;
    characterId: string;
    kind: ListedKind | 'spell';
  },
  plan: LookupPlan = { counted: 0 },
) {
  const { kind, ...characterScope } = args;
  const character = await readSheetCharacter(ctx, characterScope);
  if (kind === 'spell')
    throw new ConvexError(
      'Spells are not listed by kind: the Spell browser lists them',
    );
  if (!character) return null;
  await requireCompatibleActiveRelease(ctx);
  const boundary = await readSelectedCatalogBoundary(ctx);
  const sources = await readKindSources(ctx, character, kind);
  const choices = await decideCountedChoices(ctx, sources, {
    character,
    boundary,
    plan,
    retirements: boundary.release
      ? await readRetirementRange(ctx, boundary.release._id)
      : null,
    preferredCopies: sources.campaign,
  });
  return {
    releaseNumber: boundary.control?.releaseNumber ?? null,
    ...choices,
  };
}

export const byKind = query({
  args: {
    ...scope,
    kind: v.union(
      ...listedKinds.map((kind) => v.literal(kind)),
      v.literal('spell'),
    ),
  },
  returns: v.union(v.null(), v.object(choicesValidator)),
  handler: (ctx, args) => readKindChoices(ctx, args),
});

/** Shared choices depend on campaign access, content and the release.
 * This subscription stays valid across ordinary character edits. */
export const forCampaign = query({
  args: {
    campaignId: v.id('campaign'),
    organizationId: v.optional(v.string()),
  },
  returns: v.object({ ...choicesValidator, campaignId: v.id('campaign') }),
  async handler(ctx, args) {
    const { campaign } = await requireCharacterCampaignAccess(ctx, args);
    const boundary = await readSelectedCatalogBoundary(ctx);
    const choices = await readCampaignChoices(ctx, campaign, boundary);
    return {
      campaignId: campaign._id,
      releaseNumber: boundary.control?.releaseNumber ?? null,
      ...choices,
    };
  },
});

/** Project the picker list separately from the interactive sheet's
 * calculations. Both subscriptions must represent the same saved revision. */
export const forSheet = query({
  args: { ...scope, onlyOwn: v.optional(v.boolean()) },
  returns: v.union(
    v.null(),
    v.object({
      ...choicesValidator,
      characterId: v.id('character'),
      campaignId: v.union(v.id('campaign'), v.null()),
      revision: v.number(),
    }),
  ),
  async handler(ctx, { onlyOwn, ...args }) {
    const character = await readSheetCharacter(ctx, args);
    if (!character) return null;
    const boundary = await readSelectedCatalogBoundary(ctx);
    const stored = await ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId_and_browseOnly', (q) =>
        q.eq('characterId', character._id).eq('browseOnly', undefined),
      )
      .take(maxCharacterChildRows + 1);
    requireCharacterRowsWithinLimit(stored.length);
    const rows = stored.filter(ownedByCharacter(character));
    // Include preferred spell copies even though the picker omits the
    // campaign's spell list. One bounded range covers all local references.
    const ids = new Set(listOwnReferenceIds(ctx, character, rows));
    const campaignId = character.campaignId;
    const campaignCopies =
      campaignId && ids.size
        ? await ctx.db
            .query('catalogEntry')
            .withIndex(
              'by_campaignId_and_scope_and_copiedFrom_and_campaignPreference',
              (q) =>
                q
                  .eq('campaignId', campaignId)
                  .eq('scope', 'campaign')
                  .gt('copiedFrom', undefined),
            )
            .take(maxCatalogScanRows + 1)
        : [];
    requireCatalogScanWithinLimit(campaignCopies.length);
    const copies = campaignCopies.filter(
      (copy) =>
        copy.campaignPreference && copy.copiedFrom && ids.has(copy.copiedFrom),
    );
    const choices = await readCatalogChoices(ctx, character, {
      knownLocalDefinitions: projectOwnDefinitions(character, { rows, copies }),
      isSpellIncluded: false,
      isHeldIncluded: true,
      boundary,
      onlyOwn,
    });
    return {
      characterId: character._id,
      campaignId: character.campaignId ?? null,
      revision: character.sheetRevision ?? 0,
      releaseNumber: boundary.control?.releaseNumber ?? null,
      ...choices,
    };
  },
});

/**
 * The browse-only Spells the catalog list offers among `asked`: those the
 * Character's other browse-only definitions grant, as the list finds them.
 */
async function readGrantedSpellIds(ctx: ReadCtx, character: Doc<'character'>) {
  const [local, browseOnlyBeforeSpells, browseOnlyAfterSpells] =
    await Promise.all([
      ctx.db
        .query('catalogEntry')
        .withIndex('by_characterId_and_browseOnly', (q) =>
          q.eq('characterId', character._id).eq('browseOnly', undefined),
        )
        .take(maxCharacterChildRows + 1),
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
  requireCharacterRowsWithinLimit(local.length);
  for (const rows of [browseOnlyBeforeSpells, browseOnlyAfterSpells])
    requireCatalogScanWithinLimit(rows.length);
  const isOwn = ownedByCharacter(character);
  const granted = listGrantedReferenceIds(
    [...browseOnlyBeforeSpells, ...browseOnlyAfterSpells].filter(isOwn),
    new Set<string>(local.filter(isOwn).map((row) => row._id)),
  );
  requireCatalogGrantLookupsWithinLimit(granted.length);
  return new Set(granted);
}

/**
 * The asked rows the catalog list reads from its sources, by source: the
 * Character's own (as stored), its browse-only ones (a Spell only when
 * granted), its campaign's and the globals, Spells of the last two left
 * out. Any other row is outside the caller's list and is never decided or
 * returned.
 */
async function sortAskedRows(
  ctx: ReadCtx,
  character: Doc<'character'>,
  rows: readonly Doc<'catalogEntry'>[],
): Promise<Sources> {
  const isOwn = ownedByCharacter(character);
  const browseOnly = rows.filter((row) => isOwn(row) && row.browseOnly);
  const grantedSpellIds = browseOnly.some((row) => row.detail.kind === 'spell')
    ? await readGrantedSpellIds(ctx, character)
    : new Set<string>();
  return {
    local: rows.filter((row) => isOwn(row) && !row.browseOnly),
    browseOnly: browseOnly.filter(
      (row) => row.detail.kind !== 'spell' || grantedSpellIds.has(row._id),
    ),
    campaign: rows.filter(
      (row) =>
        row.scope === 'campaign' &&
        character.campaignId !== undefined &&
        row.campaignId === character.campaignId &&
        row.detail.kind !== 'spell',
    ),
    globals: rows.filter(
      (row) => row.scope === 'global' && row.detail.kind !== 'spell',
    ),
  };
}

/**
 * The Character's catalog choices among `ids`, as `byIds` answers them; the
 * lookups the read counts are added to `plan`.
 */
export async function readIdChoices(
  ctx: ReadCtx,
  args: {
    organizationId?: string;
    campaignId?: Id<'campaign'>;
    characterId: string;
    ids: string[];
  },
  plan: LookupPlan = { counted: 0 },
) {
  const { ids, ...characterScope } = args;
  const character = await readSheetCharacter(ctx, characterScope);
  if (ids.length > maxCatalogChoiceIds)
    throw new ConvexError(
      `Catalog choices by ID take at most ${maxCatalogChoiceIds} IDs (${ids.length} asked)`,
    );
  if (!character) return null;
  await requireCompatibleActiveRelease(ctx);
  const boundary = await readSelectedCatalogBoundary(ctx);
  const asked = [...new Set(ids)];
  // The asked rows' gets are the first counted lookups.
  countLookups(plan, asked.length);
  const stored = await mapInChunks(asked, async (id) => {
    const normalizedId = ctx.db.normalizeId('catalogEntry', id);
    return normalizedId ? await ctx.db.get('catalogEntry', normalizedId) : null;
  });
  const sources = await sortAskedRows(
    ctx,
    character,
    stored.flatMap((row) => (row ? [row] : [])),
  );
  const choices = await decideCountedChoices(ctx, sources, {
    character,
    boundary,
    plan,
    // A handful of rows: each retirement by its key, counted.
    retirements: null,
    preferredCopies: 'byIndex',
  });
  const returned = new Set<string>(choices.definitions.map((row) => row._id));
  return {
    releaseNumber: boundary.control?.releaseNumber ?? null,
    ...choices,
    missingIds: asked.filter((id) => !returned.has(id)),
  };
}

export const byIds = query({
  args: { ...scope, ids: v.array(v.string()) },
  returns: v.union(
    v.null(),
    v.object({
      ...choicesValidator,
      missingIds: v.array(v.string()),
    }),
  ),
  handler: (ctx, args) => readIdChoices(ctx, args),
});
