import { ConvexError, v, type Infer } from 'convex/values';
import { supersedeCatalogImpactTracking } from './lib/catalogReleaseImpact';
import { internalQuery, query, type MutationCtx } from './_generated/server';
import {
  paginationOptsValidator,
  paginationResultValidator,
} from 'convex/server';
import type { Doc } from './_generated/dataModel';
import type { ReadCtx } from './types';
import { generalInternalMutation } from './lib/writeGate';
import { retirementKeyPrefix } from './lib/catalogCandidateDefinition';
import {
  insertReleaseBatches,
  manifestHeader,
  readReleaseManifest,
} from './lib/catalogReleaseManifest';
import {
  MAX_RELEASE_BATCH_BYTES,
  MAX_RELEASE_BATCH_ROWS,
  releaseFingerprint,
  releaseByteCount,
  releaseRowIdentity,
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

async function getHoldsReport(ctx: ReadCtx, release: Doc<'catalogRelease'>) {
  const holds = await ctx.db
    .query('catalogReleaseRow')
    .withIndex('by_releaseId_and_kind_and_key', (q) =>
      q.eq('releaseId', release._id).eq('kind', 'report').eq('key', 'holds'),
    )
    .unique();
  const payload: unknown = holds?.payload;
  return isObject(payload) ? payload : {};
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
  await requireRetainedNoticeExceptions(
    await getHoldsReport(ctx, release),
    page,
  );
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

type StagedReleaseRow = Infer<typeof catalogReleaseRowValidator>;

async function requireBatchCommitment(
  manifest: CatalogReleaseManifest,
  batchIndex: number,
  rows: StagedReleaseRow[],
) {
  if (
    !Number.isSafeInteger(batchIndex) ||
    batchIndex < 0 ||
    batchIndex >= manifest.batches.length
  )
    throw new ConvexError('Invalid Catalog Release batch index');
  const descriptor = manifest.batches[batchIndex];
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
  const keys = new Set<string>();
  for (const row of rows) {
    if (row.kind === 'definition')
      importedCatalogEntrySchema.parse(row.payload);
    if (row.kind === 'remap') appliedRemapSchema.parse(row.payload);
    if (row.kind === 'legal') validateLegalRow(row.key, row.payload);
    if (row.kind === 'report') validateReportRow(row.key, row.payload);
    const key = releaseRowIdentity(row);
    if (keys.has(key)) throw new ConvexError('Duplicate Catalog Release row');
    keys.add(key);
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

async function stageReleaseBatch(
  ctx: MutationCtx,
  release: Doc<'catalogRelease'>,
  batchIndex: number,
  rows: StagedReleaseRow[],
) {
  const reportCategories = new Set(release.reportCategories);
  const legalKeys = new Set(release.legalKeys);
  const notEstablished = countNotEstablishedRuleValues(
    release.notEstablishedRuleValues,
    rows,
  );
  for (const row of rows) {
    await ctx.db.insert('catalogReleaseRow', {
      releaseId: release._id,
      batchIndex,
      ...row,
    });
    if (row.kind === 'report' && !row.key.includes(':'))
      reportCategories.add(row.key);
    if (row.kind === 'legal') legalKeys.add(row.key);
  }
  const patch = {
    nextBatchIndex: release.nextBatchIndex + 1,
    stagedRows: release.stagedRows + rows.length,
    reportCategories: [...reportCategories],
    legalKeys: [...legalKeys],
    ...(notEstablished && { notEstablishedRuleValues: notEstablished }),
  };
  return patch;
}

export const writeBatch = generalInternalMutation({
  args: {
    releaseNumber: v.number(),
    batchIndex: v.number(),
    rows: v.array(catalogReleaseRowValidator),
  },
  returns: statusValidator,
  handler: async (ctx, args) => {
    const release = await getCatalogRelease(ctx, args.releaseNumber);
    await requireCurrentPreparation(ctx, release);
    const manifest = await readReleaseManifest(ctx, release);
    validateCatalogReleaseRows(args.rows);
    const rows = args.rows;
    await requireBatchCommitment(manifest, args.batchIndex, rows);
    if (args.batchIndex < release.nextBatchIndex)
      return toReleaseStatus({ ...release, manifest });
    if (
      release.state !== 'preparing' ||
      args.batchIndex !== release.nextBatchIndex
    )
      throw new ConvexError('Write the next Catalog Release batch in order');
    await requireUniqueReleaseRows(ctx, release, rows);
    const patch = await stageReleaseBatch(ctx, release, args.batchIndex, rows);
    await ctx.db.patch('catalogRelease', release._id, patch);
    return toReleaseStatus({ ...release, ...patch, manifest });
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
    await requireLegalGate(ctx, release);
    await ctx.db.patch('catalogRelease', release._id, { state: 'prepared' });
    return readReleaseStatus(ctx, { ...release, state: 'prepared' });
  },
});

export const inspect = internalQuery({
  args: { releaseNumber: v.number() },
  returns: statusValidator,
  handler: async (ctx, args) =>
    readReleaseStatus(ctx, await getCatalogRelease(ctx, args.releaseNumber)),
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
