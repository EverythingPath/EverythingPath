import { ConvexError, getDocumentSize, v } from 'convex/values';
import { listCatalogReferences } from '../src/lib/catalog-copy-references';
import { importedArchetypeKeys } from '../src/lib/catalog/imported-archetype';
import { importedCatalogEntrySchema } from '../src/lib/catalog/imported-entry-schema';
import { isObject } from '../src/lib/catalog/release-schema';
import { characterNotFound } from '../src/lib/character-not-found';
import type { Doc, Id } from './_generated/dataModel';
import { internalQuery, query } from './_generated/server';
import { generalInternalMutation } from './lib/writeGate';
import { validate } from 'convex-helpers/validators';
import { zlibSync, unzlibSync } from 'fflate/browser';
import { sha256 } from '../src/lib/catalog/release-sha256';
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
import { getUserByTokenIdentifier } from './user';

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
export const listedKinds = [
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
  character: Pick<Doc<'character'>, 'campaignId'>,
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
function keyedLookups<Row>(
  lookup: (key: string) => Promise<Row>,
  onStart?: () => void,
) {
  const started = new Map<string, Promise<Row>>();
  const startOne = (key: string) => {
    onStart?.();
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
 * it, else null: each retirement is then a counted lookup by its key. A read
 * that plans nothing (`readReleasePart`) passes `onLookup`, called as each
 * lookup starts, and counts there.
 */
function createCountedRelease({
  ctx,
  release,
  globals,
  retirements,
  packed,
  onLookup,
}: {
  ctx: ReadCtx;
  release: Doc<'catalogRelease'>;
  globals: readonly Doc<'catalogEntry'>[];
  retirements: ReadonlyMap<string, Doc<'catalogReleaseRow'>> | null;
  packed?: ReadonlyMap<string, Doc<'catalogReleaseRow'>>;
  onLookup?: () => void;
}) {
  const globalsByIdentity = new Map<string, Doc<'catalogEntry'>[]>();
  for (const row of globals)
    globalsByIdentity.set(row.ruleIdentity, [
      ...(globalsByIdentity.get(row.ruleIdentity) ?? []),
      row,
    ]);
  const definitionRows = keyedLookups(
    async (identity) =>
      packed?.get(identity) ??
      releaseRow(ctx, release._id, 'definition', identity),
    onLookup,
  );
  const retirementRows = keyedLookups(
    (identity) => readRetiredDefinition(ctx, release._id, identity),
    onLookup,
  );
  const globalRows = keyedLookups(
    (identity) => globalDefinition(ctx, identity),
    onLookup,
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
    /** Leave the globals to the release's parts (`releaseParts`). */
    onlyCampaign: v.optional(v.boolean()),
  },
  returns: v.object({ ...choicesValidator, campaignId: v.id('campaign') }),
  async handler(ctx, { onlyCampaign, ...args }) {
    const { campaign } = await requireCharacterCampaignAccess(ctx, args);
    const boundary = await readSelectedCatalogBoundary(ctx);
    const choices = await readCampaignChoices(ctx, campaign, {
      boundary,
      onlyCampaign,
    });
    return {
      campaignId: campaign._id,
      releaseNumber: boundary.control?.releaseNumber ?? null,
      ...choices,
    };
  },
});

// release-choice-parts: the release's global choices, Spells aside, read in
// bounded parts. One query that projects every global runs past Convex's
// one-second limit as the release grows, and it read the whole release for
// each sheet edit. A part is one kind's globals created in a window; it
// reads those rows, the release rows they need by key and nothing of the
// Character, so it stays valid across sheet edits. `releaseParts` lists the
// windows; the parts' definitions in that order are the list's globals, as
// `forSheet` and `forCampaign` hold them, through the same decision
// (`decideCatalogChoices`). Every window ends at a stored row, so a global
// stored later (the next release's identities) is in none: it changes no
// part's answer, and the plan alone, which a sheet under a selected release
// stops reading once its parts answered (`useReleaseChoices`).

/** Whose sheets the release's choices are read for: a campaign's, or the caller's own. */
const releaseScope = {
  campaignId: v.optional(v.id('campaign')),
  organizationId: v.optional(v.string()),
};

const releasePartValidator = v.object({
  kind: v.union(...listedKinds.map((kind) => v.literal(kind))),
  /**
   * The window of creation times: later than `after` (null: from the
   * kind's first row) and up to `through`, included.
   */
  after: v.union(v.number(), v.null()),
  through: v.number(),
});
type ReleasePart = {
  kind: ListedKind;
  after: number | null;
  through: number;
};

/**
 * The most globals a part is planned to hold. On release 19 in production a
 * part of 192 Class Features ran in about 230 ms of the second a query may
 * run and counted about 440 of the 2,000 lookups a read may count. A class
 * or an archetype names far more rows than another definition, each a
 * counted lookup (a class of release 19 about 22; an archetype reads its
 * targets' release rows too), so a part holds eight: about 190 lookups and
 * 85 ms for eight classes. A part's rows do not bound its lookups: a
 * release whose definitions name more rows than a part may look up refuses
 * that part (`requireCatalogChoiceLookupsWithinLimit`).
 */
const releasePartRows = (kind: ListedKind) =>
  kind === 'class' || kind === 'archetype' ? 8 : 192;

/**
 * The most a part reads and decides: twice its planned rows, the room for
 * rows created together with a window's last. A part past this answers
 * incomplete, deciding nothing.
 */
const maxReleasePartRows = (kind: ListedKind) => 2 * releasePartRows(kind);

/**
 * The campaign whose members read its sheets' choices, or null for the
 * caller's own sheets, which hold no campaign content: any registered user.
 */
async function requireReleaseChoicesAccess(
  ctx: ReadCtx,
  args: { campaignId?: Id<'campaign'>; organizationId?: string },
) {
  if (args.campaignId) {
    const { campaign } = await requireCharacterCampaignAccess(ctx, {
      campaignId: args.campaignId,
      organizationId: args.organizationId,
    });
    return campaign;
  }
  if (args.organizationId !== undefined)
    throw new ConvexError('Campaign is required for an organization');
  const identity = await ctx.auth.getUserIdentity();
  if (
    !identity ||
    !(await getUserByTokenIdentifier(ctx, identity.tokenIdentifier))
  )
    throw new ConvexError('Authentication required');
  return null;
}

type PlannedRow = {
  detail: Pick<Doc<'catalogEntry'>['detail'], 'kind'>;
  _creationTime: number;
};

/**
 * The creation times of `rows` by kind, each in the rows' order. Base
 * definitions are never offered, and the Spells, which have their own
 * browser, refuse. A kind the schema gains is a compile error here until
 * the list holds it (`listedKinds`).
 */
function createdByKind(rows: readonly PlannedRow[]) {
  const created = new Map<ListedKind, number[]>();
  for (const row of rows) {
    const stored = row.detail.kind;
    if (stored === 'base') continue;
    if (stored === 'spell')
      throw new ConvexError(`Catalog choices of kind ${stored} are not listed`);
    const kind: ListedKind = stored;
    const times = created.get(kind);
    if (times) times.push(row._creationTime);
    else created.set(kind, [row._creationTime]);
  }
  return created;
}

/**
 * One kind's windows over its rows' creation times, in order. Each takes the
 * kind's planned rows from where the last ended, and any row created
 * together with its last. Rows stored later extend or follow the last
 * window and move no earlier one. More rows created together than a part
 * may read refuse.
 */
function planKindParts(kind: ListedKind, times: readonly number[]) {
  const parts: ReleasePart[] = [];
  let after: number | null = null;
  let start = 0;
  while (start < times.length) {
    const last = Math.min(start + releasePartRows(kind), times.length) - 1;
    const through = times[last];
    if (through === undefined) break;
    const end = times.lastIndexOf(through) + 1;
    // A part past its bound would answer incomplete for good.
    if (end - start > maxReleasePartRows(kind))
      throw new ConvexError(
        `Catalog choices of kind ${kind} cannot be read in bounded parts`,
      );
    parts.push({ kind, after, through });
    after = through;
    start = end;
  }
  return parts;
}

/**
 * The windows that hold `rows` (the stored globals in index order: by kind,
 * then creation time), each of at most its kind's planned rows. A kind's
 * first window has no lower bound, each next one starts after the one
 * before it and the last ends at the kind's last row, so every row of a
 * planned kind is in exactly one.
 */
export function planReleaseParts(rows: readonly PlannedRow[]) {
  return [...createdByKind(rows)].flatMap(([kind, times]) =>
    planKindParts(kind, times),
  );
}

/** The stored globals of one part, one row past its bound. */
function readPartRows(ctx: ReadCtx, { kind, after, through }: ReleasePart) {
  return ctx.db
    .query('catalogEntry')
    .withIndex('by_scope_and_detail_kind', (q) => {
      const ofKind = q.eq('scope', 'global').eq('detail.kind', kind);
      return after === null
        ? ofKind.lte('_creationTime', through)
        : ofKind.gt('_creationTime', after).lte('_creationTime', through);
    })
    .take(maxReleasePartRows(kind) + 1);
}

// A pack holds only the release's original definition rows. Global IDs,
// preferred copies, retirements, projection and access are still resolved
// live. A missing key (including one in a newly extended window) always
// goes through the normal point lookup.
const maxPackBytes = 1_048_576;
const packedRows = v.array(schema.doc('catalogReleaseRow'));

function findPack(
  ctx: ReadCtx,
  releaseId: Id<'catalogRelease'>,
  part: ReleasePart,
) {
  return ctx.db
    .query('catalogChoicePack')
    .withIndex('by_releaseId_and_kind_and_after_and_through', (q) =>
      q
        .eq('releaseId', releaseId)
        .eq('kind', part.kind)
        .eq('after', part.after)
        .eq('through', part.through),
    )
    .unique();
}

async function unpack(ctx: ReadCtx, pack: Doc<'catalogChoicePack'>) {
  if (
    !Number.isSafeInteger(pack.byteLength) ||
    pack.byteLength <= 0 ||
    pack.byteLength > maxPackBytes
  )
    return;
  try {
    const bytes = unzlibSync(new Uint8Array(pack.compressed), {
      out: new Uint8Array(pack.byteLength),
    });
    if (
      bytes.length !== pack.byteLength ||
      (await sha256(bytes)) !== pack.checksum
    )
      return;
    const rows: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (
      !validate(packedRows, rows, { db: ctx.db }) ||
      rows.some(
        (row) => row.releaseId !== pack.releaseId || row.kind !== 'definition',
      )
    )
      return;
    return new Map(rows.map((row) => [row.key, row]));
  } catch {
    // A damaged or obsolete pack must never prevent an ordinary read.
    return;
  }
}

async function readPackedDefinitions(
  ctx: ReadCtx,
  releaseId: Id<'catalogRelease'>,
  part: ReleasePart,
) {
  const pack = await findPack(ctx, releaseId, part);
  return pack ? unpack(ctx, pack) : undefined;
}

// Keep a batch small even if every definition is close to the release
// upload limit. Stop as soon as the window is too large to pack.
async function buildPack(
  ctx: ReadCtx,
  releaseId: Id<'catalogRelease'>,
  part: ReleasePart,
) {
  const stored = await readPartRows(ctx, part);
  if (stored.length > maxReleasePartRows(part.kind)) return;
  const globals = stored.filter((row) => !row.campaignId && !row.characterId);
  const rows = [];
  let size = 0;
  const batchSize = 8;
  for (let offset = 0; offset < globals.length; offset += batchSize) {
    const batch = await Promise.all(
      globals
        .slice(offset, offset + batchSize)
        .map((row) =>
          releaseRow(ctx, releaseId, 'definition', row.ruleIdentity),
        ),
    );
    for (const row of batch) {
      if (!row) continue;
      size += getDocumentSize(row);
      if (size > maxPackBytes) return;
      rows.push(row);
    }
  }
  if (!rows.length) return;
  const bytes = new TextEncoder().encode(JSON.stringify(rows));
  if (bytes.length > maxPackBytes) return;
  const pack = {
    releaseId,
    ...part,
    checksum: await sha256(bytes),
    byteLength: bytes.length,
    compressed: zlibSync(bytes, { level: 3 }).slice().buffer,
  };
  if (getDocumentSize(pack) < size) return pack;
}

/** One bounded, retryable optimization. Never edit the original release. */
export const packReleasePart = generalInternalMutation({
  args: { releaseNumber: v.number(), part: releasePartValidator },
  returns: v.union(
    v.literal('packed'),
    v.literal('existing'),
    v.literal('skipped'),
  ),
  async handler(ctx, { releaseNumber, part }) {
    const release = await ctx.db
      .query('catalogRelease')
      .withIndex('by_releaseNumber', (q) =>
        q.eq('releaseNumber', releaseNumber),
      )
      .unique();
    if (release?.state !== 'prepared')
      throw new ConvexError('Catalog Release is not prepared');
    const releaseId = release._id;
    const previous = await findPack(ctx, releaseId, part);
    if (previous && (await unpack(ctx, previous))) return 'existing' as const;
    const pack = await buildPack(ctx, releaseId, part);
    if (!pack) return 'skipped' as const;
    if (previous) await ctx.db.replace('catalogChoicePack', previous._id, pack);
    else await ctx.db.insert('catalogChoicePack', pack);
    return 'packed' as const;
  },
});

/**
 * One part of the release's global choices, for a campaign's sheets or
 * (`campaignId` undefined) a Character's outside one: its globals as the
 * list decides them, held ones marked, the originals the campaign prefers a
 * copy of left out. Each release row, retirement, referenced global and
 * preferred copy is read once by its key and counted as it starts
 * (`requireCatalogChoiceLookupsWithinLimit`). A release with no retirement
 * row answers every retirement from one read.
 */
async function readReleasePart(
  ctx: ReadCtx,
  part: ReleasePart,
  {
    campaignId,
    boundary,
  }: {
    campaignId?: Id<'campaign'>;
    boundary: Awaited<ReturnType<typeof readSelectedCatalogBoundary>>;
  },
) {
  const stored = await readPartRows(ctx, part);
  if (stored.length > maxReleasePartRows(part.kind))
    return { definitions: [], heldDefinitionIds: [], isComplete: false };
  const globals = stored.filter((row) => !row.characterId && !row.campaignId);
  const owner = { campaignId };
  const plan: LookupPlan = { counted: 0 };
  countLookups(plan, campaignId ? globals.length : 0);
  // The campaign's rows as its own choices hold them (`readSharedSources`).
  const copies = (
    await readPreferredCopies(
      ctx,
      owner,
      globals.map((row) => row._id),
    )
  ).filter((copy) => !copy.characterId);
  const release = boundary.release;
  const hasRetirements =
    release &&
    (await ctx.db
      .query('catalogReleaseRow')
      .withIndex('by_releaseId_and_kind_and_key', (q) =>
        q
          .eq('releaseId', release._id)
          .eq('kind', 'report')
          .gte('key', retirementKeyPrefix)
          .lt('key', retirementKeyEnd),
      )
      .first()) !== null;
  const counted = release
    ? createCountedRelease({
        ctx,
        release,
        globals,
        retirements: hasRetirements ? null : new Map(),
        packed: await readPackedDefinitions(ctx, release._id, part),
        onLookup: () => countLookups(plan, 1),
      })
    : null;
  // The decision asks for each retirement in turn; start them together.
  if (counted && hasRetirements)
    await mapInChunks(globals, (row) =>
      counted.ranges.retirementRow(row.ruleIdentity).catch(() => null),
    );
  const choices = await decideCatalogChoices(
    ctx,
    { local: [], browseOnly: [], campaign: [], globals },
    {
      character: owner,
      boundary,
      ranges: counted?.ranges,
      preferredCopies: copies,
      isHeldIncluded: true,
    },
  );
  return { ...choices, isComplete: true };
}

async function readPartPlan(ctx: ReadCtx) {
  const [beforeSpells, afterSpells] = await Promise.all([
    ctx.db
      .query('catalogEntry')
      .withIndex('by_scope_and_detail_kind', (q) =>
        q.eq('scope', 'global').lt('detail.kind', 'spell'),
      )
      .take(maxCatalogScanRows + 1),
    ctx.db
      .query('catalogEntry')
      .withIndex('by_scope_and_detail_kind', (q) =>
        q.eq('scope', 'global').gt('detail.kind', 'spell'),
      )
      .take(maxCatalogScanRows + 1),
  ]);
  for (const rows of [beforeSpells, afterSpells])
    requireCatalogScanWithinLimit(rows.length);
  return planReleaseParts([...beforeSpells, ...afterSpells]);
}

/** The operator uses the very same windows as the sheet. */
export const packPlan = internalQuery({
  args: {},
  returns: v.array(releasePartValidator),
  handler: readPartPlan,
});

/**
 * The parts of the release's global choices, in the list's order. It reads
 * the stored globals, Spells aside, and nothing of the release's bodies,
 * and plans over every row a part reads, whatever a part then leaves out.
 */
export const releaseParts = query({
  args: releaseScope,
  returns: v.object({
    releaseNumber: v.union(v.number(), v.null()),
    parts: v.array(releasePartValidator),
  }),
  async handler(ctx, args) {
    await requireReleaseChoicesAccess(ctx, args);
    const boundary = await readSelectedCatalogBoundary(ctx);
    return {
      releaseNumber: boundary.control?.releaseNumber ?? null,
      parts: await readPartPlan(ctx),
    };
  },
});

/** One part of `releaseParts`; `isComplete` false asks for the parts again. */
export const releasePart = query({
  args: { ...releaseScope, part: releasePartValidator },
  returns: v.object({ ...choicesValidator, isComplete: v.boolean() }),
  async handler(ctx, { part, ...args }) {
    const campaign = await requireReleaseChoicesAccess(ctx, args);
    const boundary = await readSelectedCatalogBoundary(ctx);
    return {
      releaseNumber: boundary.control?.releaseNumber ?? null,
      ...(await readReleasePart(ctx, part, {
        campaignId: campaign?._id,
        boundary,
      })),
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
