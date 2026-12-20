import { ConvexError, v } from 'convex/values';
import { supersedeCatalogImpactTracking } from './lib/catalogReleaseImpact';
import { internalQuery, query, type MutationCtx } from './_generated/server';
import {
  paginationOptsValidator,
  paginationResultValidator,
} from 'convex/server';
import type { Doc } from './_generated/dataModel';
import type { ReadCtx } from './types';
import {
  compactStoredEvidence,
  rowsForPreparation,
  type StagedReleaseRow,
} from './lib/catalogReleaseStorage';
import { generalInternalMutation } from './lib/writeGate';
import {
  releaseRow,
  retirementKeyPrefix,
} from './lib/catalogCandidateDefinition';
import {
  insertReleaseBatches,
  manifestHeader,
  readBatchCommitment,
  readReleaseManifest,
} from './lib/catalogReleaseManifest';
import {
  MAX_RELEASE_BATCH_BYTES,
  MAX_RELEASE_BATCH_ROWS,
  releaseFingerprint,
  releaseByteCount,
  validateCatalogReleaseManifest,
  validateCatalogReleaseRows,
  verifyCatalogReleaseManifest,
  type CatalogReleaseManifest,
  releaseReportCategories,
  releaseLegalKeys,
  isObject,
  parseReleaseJson,
  type ReleaseRow,
} from '../src/lib/catalog/release-schema';
import { catalogRuntimeCompatibility } from '../src/lib/catalog/runtime-compatibility';
import { reviewedCastingTablesSchema } from '../src/lib/character-sheet-casting-tables';
import {
  registryChunkKeys,
  reconstructReleaseRegistry,
  validateReleaseRegistryRow,
} from '../src/lib/catalog/release-registry';
import { legalResourcesSchema } from '../src/lib/catalog/legal-types';
import schema from './schema';
import { releaseLegalInputsSchema } from '../src/lib/catalog/release-legal-inputs';
import { buildLegalPageData } from '../src/lib/catalog/legal-page-data';
import {
  importedCatalogEntrySchema,
  appliedRemapSchema,
} from '../src/lib/catalog/imported-entry-schema';
import {
  catalogReleaseManifestValidator,
  catalogReleaseRowValidator,
  catalogReleaseStatusValidator as statusValidator,
  releaseRowKindValidator,
  type CatalogReleaseStatus,
} from '../src/lib/catalog/release-validators';

export async function readActiveCatalogRelease(ctx: ReadCtx) {
  return ctx.db
    .query('catalogReleaseControl')
    .withIndex('by_key', (q) => q.eq('key', 'global'))
    .unique();
}

async function getCatalogRelease(ctx: ReadCtx, releaseNumber: number) {
  const release = await ctx.db
    .query('catalogRelease')
    .withIndex('by_releaseNumber', (q) => q.eq('releaseNumber', releaseNumber))
    .unique();
  if (!release) throw new ConvexError('Catalog Release does not exist');
  return release;
}

function toReleaseStatus(release: CatalogReleaseStatus) {
  return {
    releaseNumber: release.releaseNumber,
    state: release.state,
    baseReleaseNumber: release.baseReleaseNumber,
    nextBatchIndex: release.nextBatchIndex,
    batchCount: release.batchCount,
    stagedRows: release.stagedRows,
    manifest: validateCatalogReleaseManifest(release.manifest),
  };
}

/**
 * The release's status as the operator's command reads it, with the manifest
 * whole (`readReleaseManifest`): the document holds it without its batches.
 */
async function readReleaseStatus(ctx: ReadCtx, release: Doc<'catalogRelease'>) {
  return toReleaseStatus({
    ...release,
    manifest: await readReleaseManifest(ctx, release),
  });
}

async function requireCurrentBase(
  ctx: ReadCtx,
  release: Doc<'catalogRelease'>,
) {
  await requireComparisonBase(ctx, release.manifest);
}

/** What a manifest says of its comparison base; its batches are not read. */
type ComparisonBase = Pick<CatalogReleaseManifest, 'baseRelease'>;

async function requireComparisonBase(ctx: ReadCtx, manifest: ComparisonBase) {
  if (!(await isComparisonBaseCurrent(ctx, manifest)))
    throw new ConvexError(
      'Catalog Release comparison base artifact is no longer active',
    );
}

export async function isComparisonBaseCurrent(
  ctx: ReadCtx,
  manifest: ComparisonBase,
) {
  const active = await readActiveCatalogRelease(ctx);
  if (!active && manifest.baseRelease === null) return true;
  if (!active || manifest.baseRelease?.releaseNumber !== active.releaseNumber)
    return false;
  const base = await ctx.db
    .query('catalogRelease')
    .withIndex('by_releaseNumber', (q) =>
      q.eq('releaseNumber', active.releaseNumber),
    )
    .unique();
  if (!base) return false;
  if (
    base.state !== 'prepared' ||
    base.manifest.artifactFingerprint !==
      manifest.baseRelease.artifactFingerprint
  )
    return false;
  return true;
}

export async function readLegalInputs(
  ctx: ReadCtx,
  release: Doc<'catalogRelease'>,
) {
  const result: Record<string, unknown> = {};
  for (const key of releaseLegalKeys) {
    const row = await ctx.db
      .query('catalogReleaseRow')
      .withIndex('by_releaseId_and_kind_and_key', (q) =>
        q.eq('releaseId', release._id).eq('kind', 'legal').eq('key', key),
      )
      .unique();
    if (!row) throw new ConvexError('Catalog Release legal inputs are missing');
    result[key] = row.payload;
  }
  const keys = registryChunkKeys(result.registry);
  const recordedKeys = release.legalKeys.filter((key) =>
    key.startsWith('registry:chunk:'),
  );
  if (
    recordedKeys.length !== keys.length ||
    recordedKeys.some((key) => !keys.includes(key))
  )
    throw new ConvexError(
      'Catalog Release Registry chunks are incomplete or unexpected',
    );
  const registryRows: ReleaseRow[] = [
    {
      kind: 'legal',
      key: 'registry',
      payload: parseReleaseJson(result.registry),
    },
  ];
  for (const key of keys) {
    const row = await ctx.db
      .query('catalogReleaseRow')
      .withIndex('by_releaseId_and_kind_and_key', (q) =>
        q.eq('releaseId', release._id).eq('kind', 'legal').eq('key', key),
      )
      .unique();
    if (!row)
      throw new ConvexError('Catalog Release Registry chunk is missing');
    registryRows.push({
      kind: 'legal',
      key,
      payload: parseReleaseJson(row.payload),
    });
  }
  result.registry = await reconstructReleaseRegistry(registryRows);
  return releaseLegalInputsSchema.parse(result);
}

type LegalInputs = Awaited<ReturnType<typeof readLegalInputs>>;
type LegalPage = ReturnType<typeof buildLegalPageData>;

function noticeVersion(notice: { id: string; text: string }) {
  return JSON.stringify([notice.id, notice.text]);
}

function requirePublishedNotices(page: LegalPage, published: Set<string>) {
  if (
    page.permanentNoticeSuperset.some(
      (notice) => !published.has(noticeVersion(notice)),
    )
  )
    throw new ConvexError(
      'Catalog Release permanent notice superset omits required published notices',
    );
}

async function requirePermanentNoticeSuperset(
  ctx: ReadCtx,
  release: Doc<'catalogRelease'>,
  published: Set<string>,
) {
  if (release.baseReleaseNumber === null) return;
  const prior = await readLegalInputs(
    ctx,
    await getCatalogRelease(ctx, release.baseReleaseNumber),
  );
  if (
    prior.permanentNoticeSuperset.some(
      (notice) => !published.has(noticeVersion(notice)),
    )
  )
    throw new ConvexError(
      'Catalog Release permanent notice superset cannot shrink',
    );
}

async function requireRetainedNoticeExceptions(
  report: Record<string, unknown>,
  page: LegalPage,
) {
  const outstanding =
    'outstandingNotices' in report ? report.outstandingNotices : [];
  const retainedRequirements =
    'retainedRequiredNotices' in report ? report.retainedRequiredNotices : [];
  if (
    !Array.isArray(retainedRequirements) ||
    retainedRequirements.some(
      (code) => typeof code !== 'string' || !code.trim(),
    )
  )
    throw new ConvexError(
      'Catalog Release retained notice requirements are invalid',
    );
  if (
    (await releaseFingerprint(outstanding)) !==
      (await releaseFingerprint(page.outstandingNotices)) ||
    page.outstandingNotices.some(
      (notice) => !retainedRequirements.includes(notice.code),
    ) ||
    (page.outstandingNotices.length > 0 &&
      (typeof report.retainedExceptions !== 'number' ||
        report.retainedExceptions < 1))
  )
    throw new ConvexError(
      'Catalog Release outstanding notices are not reported retained exceptions',
    );
}

async function requireLegalGate(ctx: ReadCtx, release: Doc<'catalogRelease'>) {
  const inputs: LegalInputs = await readLegalInputs(ctx, release);
  const page = buildLegalPageData(inputs);
  const published = new Set(inputs.permanentNoticeSuperset.map(noticeVersion));
  requirePublishedNotices(page, published);
  await requirePermanentNoticeSuperset(ctx, release, published);
  const holds = await releaseRow(ctx, release._id, 'report', 'holds');
  const payload: unknown = holds?.payload;
  if (!holds || !isObject(payload))
    throw new ConvexError('Missing Catalog Release holds report');
  await requireRetainedNoticeExceptions(payload, page);
  return holds._id;
}

export async function requireCurrentPreparation(
  ctx: ReadCtx,
  release: Doc<'catalogRelease'>,
) {
  await requireCurrentBase(ctx, release);
  // Release numbers only increase (`begin`), so a later preparation has a
  // greater number. Asking for one reads no document while there is none;
  // reading the latest release read this one's manifest again on every
  // reconciliation step.
  const later = await ctx.db
    .query('catalogRelease')
    .withIndex('by_releaseNumber', (q) =>
      q.gt('releaseNumber', release.releaseNumber),
    )
    .first();
  if (later)
    throw new ConvexError('Catalog Release preparation was superseded');
}

function validateLegalRow(key: string, payload: unknown) {
  if (key.startsWith('registry:chunk:')) {
    validateReleaseRegistryRow(key, payload);
    return;
  }
  switch (key) {
    case 'requiredNotices':
      if (
        !Array.isArray(payload) ||
        payload.some((item) => typeof item !== 'string' || !item.trim())
      )
        throw new ConvexError('Invalid required Catalog Release notices');
      return;
    case 'permanentNoticeSuperset':
      legalResourcesSchema.shape.permanentNoticeSuperset.parse(payload);
      return;
    case 'registry':
      validateReleaseRegistryRow(key, payload);
      return;
    case 'resources':
      legalResourcesSchema.parse(payload);
      return;
    default:
      throw new ConvexError('Unknown Catalog Release legal input');
  }
}

function validateReportRow(key: string, payload: unknown) {
  if (
    !releaseReportCategories.some((category) => category === key.split(':')[0])
  )
    throw new ConvexError('Unknown Catalog Release report category');
  if (key.includes(':')) {
    // fix r2: a retired definition's last usable body is read as release
    // content (discovery, candidates), so its rule values take the stored
    // limits here, as a definition row's do.
    if (
      key.startsWith(retirementKeyPrefix) &&
      isObject(payload) &&
      payload.kind !== 'resource' &&
      isObject(payload.lastUsableDefinition)
    )
      importedCatalogEntrySchema.shape.ruleValues.parse(
        payload.lastUsableDefinition.ruleValues,
      );
    return;
  }
  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload) ||
    !('gatePassed' in payload) ||
    payload.gatePassed !== true
  )
    throw new ConvexError('Catalog Release report gate did not pass');
  if (
    (key === 'content' || key === 'resources') &&
    (!('coverageComplete' in payload) || payload.coverageComplete !== true)
  )
    throw new ConvexError('Catalog Release coverage is incomplete');
  if (key === 'curation' && (!('passed' in payload) || payload.passed !== true))
    throw new ConvexError('Catalog Release curation did not pass');
}

export const begin = generalInternalMutation({
  args: { manifest: catalogReleaseManifestValidator },
  returns: statusValidator,
  handler: async (ctx, args) => {
    const manifest = validateCatalogReleaseManifest(args.manifest);
    await verifyCatalogReleaseManifest(manifest);
    await requireComparisonBase(ctx, manifest);
    const existing = await ctx.db
      .query('catalogRelease')
      .withIndex('by_releaseNumber', (q) =>
        q.eq('releaseNumber', manifest.releaseNumber),
      )
      .unique();
    if (existing) {
      const stored = await readReleaseManifest(ctx, existing);
      if (
        (await releaseFingerprint(stored)) !==
        (await releaseFingerprint(manifest))
      )
        throw new ConvexError(
          'Catalog Release number is already bound to different inputs or output',
        );
      await requireCurrentBase(ctx, existing);
      return toReleaseStatus({ ...existing, manifest: stored });
    }
    const highest = await ctx.db
      .query('catalogRelease')
      .withIndex('by_releaseNumber')
      .order('desc')
      .first();
    const active = await readActiveCatalogRelease(ctx);
    if (
      manifest.releaseNumber <=
      Math.max(highest?.releaseNumber ?? 0, active?.releaseNumber ?? 0)
    )
      throw new ConvexError('Catalog Release number must increase');
    const fields = {
      releaseNumber: manifest.releaseNumber,
      state: 'preparing' as const,
      baseReleaseNumber: active?.releaseNumber ?? null,
      nextBatchIndex: 0,
      batchCount: manifest.batches.length,
      stagedRows: 0,
      lastEvidenceKey: '',
      reportCategories: [],
      legalKeys: [],
    };
    // The document holds the manifest without its batches, which are rows.
    const releaseId = await ctx.db.insert('catalogRelease', {
      ...fields,
      manifest: manifestHeader(manifest),
    });
    await insertReleaseBatches(ctx, releaseId, manifest.batches);
    await supersedeCatalogImpactTracking(ctx);
    return toReleaseStatus({ ...fields, manifest });
  },
});

async function requireBatchCommitment(
  descriptor: CatalogReleaseManifest['batches'][number] | undefined,
  rows: StagedReleaseRow[],
) {
  if (!descriptor) throw new ConvexError('Invalid Catalog Release batch index');
  const bytes = releaseByteCount(rows);
  if (rows.length > MAX_RELEASE_BATCH_ROWS || bytes > MAX_RELEASE_BATCH_BYTES)
    throw new ConvexError('Catalog Release batch exceeds row or byte limit');
  const fingerprint = await releaseFingerprint(rows);
  if (
    descriptor.fingerprint !== fingerprint ||
    descriptor.rowCount !== rows.length ||
    descriptor.byteCount !== bytes
  )
    throw new ConvexError(
      'Catalog Release batch differs from immutable output',
    );
}

async function requireUniqueReleaseRows(
  ctx: ReadCtx,
  release: Doc<'catalogRelease'>,
  rows: StagedReleaseRow[],
) {
  for (const row of rows) {
    if (row.kind === 'definition')
      importedCatalogEntrySchema.parse(row.payload);
    if (row.kind === 'remap') appliedRemapSchema.parse(row.payload);
    if (row.kind === 'legal') validateLegalRow(row.key, row.payload);
    if (row.kind === 'report') validateReportRow(row.key, row.payload);
  }
  const plan = rowsForPreparation(rows, release.lastEvidenceKey);
  for (const row of plan.stored) {
    if (row.kind === 'definition' || row.kind === 'resource') {
      const otherKind = row.kind === 'definition' ? 'resource' : 'definition';
      const conflicting = await ctx.db
        .query('catalogReleaseRow')
        .withIndex('by_releaseId_and_kind_and_key', (q) =>
          q
            .eq('releaseId', release._id)
            .eq('kind', otherKind)
            .eq('key', row.key),
        )
        .unique();
      if (conflicting)
        throw new ConvexError(
          'Catalog Release identity cannot name both a definition and a resource',
        );
    }
    const existing = await ctx.db
      .query('catalogReleaseRow')
      .withIndex('by_releaseId_and_kind_and_key', (q) =>
        q.eq('releaseId', release._id).eq('kind', row.kind).eq('key', row.key),
      )
      .unique();
    if (existing) throw new ConvexError('Duplicate Catalog Release row');
  }
  return plan;
}

/**
 * stats-d1 fix r3: the record a staged rule-value status row names when its
 * target is not established (`curation:ruleValues:<index>`, as the release
 * build writes the import's statuses), so activation can refuse the release
 * by its own evidence, whatever the caller's fixture flag or scope report.
 */
function notEstablishedRuleValueKey(row: StagedReleaseRow) {
  if (row.kind !== 'report' || !row.key.startsWith('curation:ruleValues:'))
    return undefined;
  const payload: unknown = row.payload;
  return isObject(payload) &&
    payload.status === 'not-established' &&
    typeof payload.externalKey === 'string'
    ? payload.externalKey
    : undefined;
}

/** The release's not-established record, counted with a staged batch's. */
function countNotEstablishedRuleValues(
  staged: Doc<'catalogRelease'>['notEstablishedRuleValues'],
  rows: StagedReleaseRow[],
) {
  let counted = staged;
  for (const row of rows) {
    const externalKey = notEstablishedRuleValueKey(row);
    if (externalKey !== undefined)
      counted = {
        count: (counted?.count ?? 0) + 1,
        firstExternalKey: counted?.firstExternalKey ?? externalKey,
      };
  }
  return counted;
}

const castingTablesKey = 'builtin:casting-tables';

/** Only index the rules a sheet consumes. The stored row retains its source metadata. */
export async function castingTablesFingerprint(payload: unknown) {
  if (!isObject(payload)) return undefined;
  const tables = reviewedCastingTablesSchema.safeParse(payload.definitions);
  return tables.success ? releaseFingerprint(tables.data) : undefined;
}

async function stageReleaseBatch(
  ctx: MutationCtx,
  release: Doc<'catalogRelease'>,
  batchIndex: number,
  rows: StagedReleaseRow[],
) {
  const reportCategories = new Set(release.reportCategories);
  let fingerprint: string | undefined;
  const legalKeys = new Set(release.legalKeys);
  const notEstablished = countNotEstablishedRuleValues(
    release.notEstablishedRuleValues,
    rows,
  );
  const { stored, lastEvidenceKey } = await requireUniqueReleaseRows(
    ctx,
    release,
    rows,
  );
  for (const row of stored)
    await ctx.db.insert('catalogReleaseRow', {
      releaseId: release._id,
      batchIndex,
      ...row,
    });
  for (const row of rows) {
    if (row.kind === 'report' && !row.key.includes(':'))
      reportCategories.add(row.key);
    if (row.kind === 'legal') legalKeys.add(row.key);
    if (row.kind === 'resource' && row.key === castingTablesKey)
      fingerprint = await castingTablesFingerprint(row.payload);
  }
  const patch = {
    nextBatchIndex: release.nextBatchIndex + 1,
    stagedRows: release.stagedRows + rows.length,
    lastEvidenceKey,
    reportCategories: [...reportCategories],
    legalKeys: [...legalKeys],
    ...(notEstablished && { notEstablishedRuleValues: notEstablished }),
    ...(fingerprint && { castingTablesFingerprint: fingerprint }),
  };
  return patch;
}

export const writeBatch = generalInternalMutation({
  args: {
    releaseNumber: v.number(),
    batchIndex: v.number(),
    rows: v.array(catalogReleaseRowValidator),
    // Older operators expect a full status, including all batch commitments.
    progressOnly: v.optional(v.literal(true)),
  },
  returns: v.union(statusValidator, v.object({ nextBatchIndex: v.number() })),
  handler: async (ctx, args) => {
    const release = await getCatalogRelease(ctx, args.releaseNumber);
    await requireCurrentPreparation(ctx, release);
    const { rows, batchIndex } = args;
    validateCatalogReleaseRows(rows);
    if (
      !Number.isSafeInteger(batchIndex) ||
      batchIndex < 0 ||
      batchIndex >= release.batchCount
    )
      throw new ConvexError('Invalid Catalog Release batch index');
    const manifest = args.progressOnly
      ? null
      : await readReleaseManifest(ctx, release);
    const descriptor = manifest
      ? manifest.batches[batchIndex]
      : await readBatchCommitment(ctx, release, batchIndex);
    await requireBatchCommitment(descriptor, rows);
    const answer = (stored: Doc<'catalogRelease'>) =>
      manifest
        ? toReleaseStatus({ ...stored, manifest })
        : { nextBatchIndex: stored.nextBatchIndex };
    if (batchIndex < release.nextBatchIndex) return answer(release);
    if (
      release.state !== 'preparing' ||
      args.batchIndex !== release.nextBatchIndex
    )
      throw new ConvexError('Write the next Catalog Release batch in order');
    const patch = await stageReleaseBatch(ctx, release, args.batchIndex, rows);
    await ctx.db.patch('catalogRelease', release._id, patch);
    return answer({ ...release, ...patch });
  },
});

export const finalize = generalInternalMutation({
  args: { releaseNumber: v.number() },
  returns: statusValidator,
  handler: async (ctx, args) => {
    const release = await getCatalogRelease(ctx, args.releaseNumber);
    await requireCurrentPreparation(ctx, release);
    if (release.state === 'prepared') return readReleaseStatus(ctx, release);
    if (release.nextBatchIndex !== release.batchCount)
      throw new ConvexError('Catalog Release batches are incomplete');
    if (
      releaseReportCategories.some(
        (key) => !release.reportCategories.includes(key),
      ) ||
      releaseLegalKeys.some((key) => !release.legalKeys.includes(key))
    )
      throw new ConvexError(
        'Catalog Release reports or legal inputs are incomplete',
      );
    const manifest = await readReleaseManifest(ctx, release);
    await verifyCatalogReleaseManifest(manifest);
    const holdsId = await requireLegalGate(ctx, release);
    if (release.lastEvidenceKey !== undefined)
      await ctx.db.delete('catalogReleaseRow', holdsId);
    await ctx.db.patch('catalogRelease', release._id, {
      state: 'prepared',
      lastEvidenceKey: undefined,
    });
    return toReleaseStatus({ ...release, state: 'prepared', manifest });
  },
});

export const inspect = internalQuery({
  args: { releaseNumber: v.number() },
  returns: statusValidator,
  handler: async (ctx, args) =>
    readReleaseStatus(ctx, await getCatalogRelease(ctx, args.releaseNumber)),
});

/** Explicit, resumable cleanup of releases prepared before evidence was kept offline. */
export const compactEvidence = generalInternalMutation({
  args: {
    releaseNumber: v.number(),
    artifactFingerprint: v.string(),
    batchIndex: v.number(),
    rows: v.array(catalogReleaseRowValidator),
  },
  returns: v.object({ removed: v.number(), reduced: v.number() }),
  async handler(ctx, args) {
    const release = await getCatalogRelease(ctx, args.releaseNumber);
    if (
      release.state !== 'prepared' ||
      release.manifest.artifactFingerprint !== args.artifactFingerprint
    )
      throw new ConvexError('Expected the archived, prepared Catalog Release');
    const { batchIndex, rows } = args;
    if (
      !Number.isSafeInteger(batchIndex) ||
      batchIndex < 0 ||
      batchIndex >= release.batchCount
    )
      throw new ConvexError('Invalid Catalog Release batch index');
    await requireBatchCommitment(
      await readBatchCommitment(ctx, release, batchIndex),
      rows,
    );
    return compactStoredEvidence(ctx, release, args);
  },
});

/** Optional for an already prepared release. Never changes the selection or resource. */
export const indexCastingTables = generalInternalMutation({
  args: { releaseNumber: v.number() },
  returns: v.boolean(),
  async handler(ctx, { releaseNumber }) {
    const release = await getCatalogRelease(ctx, releaseNumber);
    if (release.state !== 'prepared')
      throw new ConvexError('Catalog Release is not prepared');
    const row = await releaseRow(
      ctx,
      release._id,
      'resource',
      castingTablesKey,
    );
    const fingerprint = await castingTablesFingerprint(row?.payload);
    if (fingerprint === release.castingTablesFingerprint) return false;
    await ctx.db.patch('catalogRelease', release._id, {
      castingTablesFingerprint: fingerprint,
    });
    return true;
  },
});

/** The most batches one `compactManifests` transaction moves. */
const maxCompactedBatches = 4_096;
/** The most release documents the manifest storage reads scan. */
const maxScannedReleases = 1_024;

/** Every release document, lowest number first; more than a scan reads refuse. */
async function readEveryRelease(ctx: ReadCtx) {
  const releases = await ctx.db
    .query('catalogRelease')
    .withIndex('by_releaseNumber')
    .take(maxScannedReleases + 1);
  if (releases.length > maxScannedReleases)
    throw new ConvexError('Too many Catalog Releases to scan');
  return releases;
}

/**
 * release-header: moves the batches that release documents stored before
 * `catalogReleaseBatches` still hold into rows of their own, lowest release
 * number first, and takes each such document's batches out of it. A release
 * begun since is stored that way from the start. One call moves releases
 * while their batches fit `maxCompactedBatches` and says whether any is
 * left; a release that already has rows, or whose rows do not reproduce the
 * manifest its document commits to, refuses the whole call and is named in
 * the refusal. Running it again moves nothing more.
 */
export const compactManifests = generalInternalMutation({
  args: {},
  returns: v.object({
    releaseNumbers: v.array(v.number()),
    isDone: v.boolean(),
  }),
  handler: async (ctx) => {
    const releaseNumbers = [];
    let written = 0;
    for (const release of await readEveryRelease(ctx)) {
      const batches = release.manifest.batches;
      if (!batches) continue;
      if (written > 0 && written + batches.length > maxCompactedBatches)
        return { releaseNumbers, isDone: false };
      const existing = await ctx.db
        .query('catalogReleaseBatches')
        .withIndex('by_releaseId_and_firstBatchIndex', (q) =>
          q.eq('releaseId', release._id),
        )
        .first();
      if (existing || batches.length !== release.batchCount)
        throw new ConvexError(
          `Catalog Release ${release.releaseNumber} manifest batches are inconsistent`,
        );
      await insertReleaseBatches(ctx, release._id, batches);
      const header = manifestHeader(release.manifest);
      await ctx.db.patch('catalogRelease', release._id, { manifest: header });
      // The rows must reproduce the manifest the document commits to.
      await readReleaseManifest(ctx, { ...release, manifest: header })
        .then(verifyCatalogReleaseManifest)
        .catch((error: unknown) => {
          throw new ConvexError(
            `Catalog Release ${release.releaseNumber} manifest does not verify: ${error instanceof Error ? error.message : String(error)}`,
          );
        });
      written += batches.length;
      releaseNumbers.push(release.releaseNumber);
    }
    return { releaseNumbers, isDone: true };
  },
});

/** The releases whose documents still hold their batches, by number. */
export const manifestsHoldingBatches = internalQuery({
  args: {},
  returns: v.array(v.number()),
  handler: async (ctx) =>
    (await readEveryRelease(ctx)).flatMap((release) =>
      release.manifest.batches ? [release.releaseNumber] : [],
    ),
});

export const inspectRows = internalQuery({
  args: {
    releaseNumber: v.number(),
    kind: releaseRowKindValidator,
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(schema.doc('catalogReleaseRow')),
  handler: async (ctx, args) => {
    const { numItems, maximumRowsRead, maximumBytesRead } = args.paginationOpts;
    if (
      !Number.isSafeInteger(numItems) ||
      numItems < 1 ||
      numItems > MAX_RELEASE_BATCH_ROWS ||
      maximumRowsRead === undefined ||
      !Number.isSafeInteger(maximumRowsRead) ||
      maximumRowsRead < 1 ||
      maximumRowsRead > MAX_RELEASE_BATCH_ROWS ||
      maximumBytesRead === undefined ||
      !Number.isSafeInteger(maximumBytesRead) ||
      maximumBytesRead < 1 ||
      maximumBytesRead > MAX_RELEASE_BATCH_BYTES
    )
      throw new ConvexError(
        'Catalog Release inspection requires bounded rows and bytes',
      );
    const release = await getCatalogRelease(ctx, args.releaseNumber);
    return ctx.db
      .query('catalogReleaseRow')
      .withIndex('by_releaseId_and_kind_and_key', (q) =>
        q.eq('releaseId', release._id).eq('kind', args.kind),
      )
      .paginate(args.paginationOpts);
  },
});

export const readiness = internalQuery({
  args: {
    releaseNumber: v.number(),
    schemaIdentity: v.string(),
    calculationIdentity: v.string(),
  },
  returns: v.object({
    isPrepared: v.boolean(),
    isBaseCurrent: v.boolean(),
    isCandidateCurrent: v.boolean(),
    isCompatible: v.boolean(),
    isActivationImplemented: v.literal(true),
  }),
  handler: async (ctx, args) => {
    const release = await getCatalogRelease(ctx, args.releaseNumber);
    const manifest = release.manifest;
    const latest = await ctx.db
      .query('catalogRelease')
      .withIndex('by_releaseNumber')
      .order('desc')
      .first();
    return {
      isPrepared: release.state === 'prepared',
      isBaseCurrent: await isComparisonBaseCurrent(ctx, manifest),
      isCandidateCurrent: latest?._id === release._id,
      isCompatible:
        manifest.compatibility.schema === args.schemaIdentity &&
        manifest.compatibility.calculation === args.calculationIdentity &&
        args.schemaIdentity === catalogRuntimeCompatibility.schema &&
        args.calculationIdentity === catalogRuntimeCompatibility.calculation,
      isActivationImplemented: true as const,
    };
  },
});

// Only the active selection may feed the public page. Preparation exposes nothing.
export const legalInputs = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      registry: v.any(),
      resources: v.any(),
      requiredNotices: v.array(v.string()),
      permanentNoticeSuperset: v.any(),
    }),
  ),
  handler: async (ctx) => {
    const active = await readActiveCatalogRelease(ctx);
    if (!active) return null;
    const release = await ctx.db
      .query('catalogRelease')
      .withIndex('by_releaseNumber', (q) =>
        q.eq('releaseNumber', active.releaseNumber),
      )
      .unique();
    if (release?.state !== 'prepared') return null;
    return readLegalInputs(ctx, release);
  },
});
