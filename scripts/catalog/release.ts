import { boundReleaseRegistryRows } from '../../src/lib/catalog/release-registry.ts';
import { isBuiltInResourceKey } from '../../src/lib/catalog/release-resources.ts';
import { z } from 'zod';
import type { importCatalog } from './import.ts';
import {
  assessCatalogAdmission,
  computeFingerprint,
  entryCurationGaps,
  type AttributionPath,
} from './admission.ts';
import {
  retainedExceptionSchema,
  retainedUseSchema,
  type reviewedAdmissionSchema,
} from '../../src/lib/catalog/admission-schema.ts';
import { buildLegalPageData } from '../../src/lib/catalog/legal-page-data.ts';
import { noticeCoverage, uncoveredAdmissions } from './notice-coverage.ts';
import type { StoredNotices } from './stored-required-notices.ts';
import {
  labelDefinitions,
  type ReleaseVerification,
} from './release-verification.ts';
import {
  legalResourcesSchema,
  type LegalResources,
} from '../../src/lib/catalog/legal-types.ts';

import {
  MAX_RELEASE_BATCH_ROWS,
  MAX_RELEASE_BATCH_BYTES,
  canonicalReleaseJson,
  parseReleaseJson,
  releaseByteCount,
  releaseFingerprint,
  validateCatalogReleaseArtifact,
  releaseInputCategories,
  type CatalogReleaseArtifact,
  type CatalogReleaseManifest,
  type ReleaseRow,
  type ReleaseInputCategory,
  isObject,
} from '../../src/lib/catalog/release-schema.ts';

export async function buildCatalogRelease({
  releaseNumber,
  compatibility,
  inputs,
  rows,
  baseRelease = null,
}: {
  releaseNumber: number;
  baseRelease?: CatalogReleaseManifest['baseRelease'];
  compatibility: CatalogReleaseManifest['compatibility'];
  inputs: Record<ReleaseInputCategory, unknown>;
  rows: ReleaseRow[];
}): Promise<CatalogReleaseArtifact> {
  const inputHashes = Object.fromEntries(
    await Promise.all(
      releaseInputCategories.map(async (category) => {
        if (!(category in inputs))
          throw new Error(`Missing release input: ${category}.`);
        return [category, await releaseFingerprint(inputs[category])] as const;
      }),
    ),
  );
  const ordered = (await boundReleaseRegistryRows(rows)).sort((a, b) =>
    `${a.kind}:${a.key}` < `${b.kind}:${b.key}`
      ? -1
      : `${a.kind}:${a.key}` > `${b.kind}:${b.key}`
        ? 1
        : 0,
  );
  const batches: ReleaseRow[][] = [];
  let batch: ReleaseRow[] = [];
  // A batch serializes as `[row,row,…]`, so its byte count grows by each row's
  // own count plus one comma; re-encoding the whole batch per row was quadratic.
  const emptyBatchBytes = releaseByteCount([]);
  let batchBytes = emptyBatchBytes;
  for (const row of ordered) {
    const rowBytes = releaseByteCount(row);
    if (
      batch.length &&
      (batch.length === MAX_RELEASE_BATCH_ROWS ||
        batchBytes + 1 + rowBytes > MAX_RELEASE_BATCH_BYTES)
    ) {
      batches.push(batch);
      batch = [];
      batchBytes = emptyBatchBytes;
    }
    batchBytes += (batch.length ? 1 : 0) + rowBytes;
    batch.push(row);
    if (batchBytes > MAX_RELEASE_BATCH_BYTES)
      throw new Error(`Release row ${row.key} exceeds byte limit.`);
  }
  if (batch.length) batches.push(batch);
  const descriptors = await Promise.all(
    batches.map(async (rows) => ({
      fingerprint: await releaseFingerprint(rows),
      rowCount: rows.length,
      byteCount: releaseByteCount(rows),
    })),
  );
  const body = {
    formatVersion: 1,
    releaseNumber,
    baseRelease,
    compatibility,
    inputs: inputHashes,
    inputFingerprint: await releaseFingerprint({
      inputs: inputHashes,
      compatibility,
      baseRelease,
    }),
    outputFingerprint: await releaseFingerprint(descriptors),
    batches: descriptors,
  };
  return validateCatalogReleaseArtifact({
    manifest: { ...body, artifactFingerprint: await releaseFingerprint(body) },
    batches,
  });
}

export function serializeCatalogRelease(
  artifact: CatalogReleaseArtifact,
): string {
  return canonicalReleaseJson(artifact) + '\n';
}

type ImportArtifact = Awaited<ReturnType<typeof importCatalog>>;
type ReviewedAdmission = ReturnType<typeof reviewedAdmissionSchema.parse>;

function jsonPayload(value: unknown): ReleaseRow['payload'] {
  const parsed: unknown = JSON.parse(canonicalReleaseJson(value));
  return parseReleaseJson(parsed);
}
type CreateCatalogReleaseOptions = {
  artifact: ImportArtifact;
  /**
   * The notice register, with any retained uses and exceptions. The release
   * stores it as its `attribution` input with the empty `assessments` and
   * `evidence` every release since per-book licensing has stored.
   */
  attribution: Pick<ReviewedAdmission, 'registry'> &
    Partial<Pick<ReviewedAdmission, 'retainedUses' | 'retainedExceptions'>> & {
      /** The frozen stored notices (`register-admission.ts`). */
      storedNotices?: StoredNotices;
    };
  legalResources: LegalResources;
  previous?: CatalogReleaseArtifact;
  releaseNumber: number;
  compatibility: CatalogReleaseManifest['compatibility'];
  inputValues: Record<
    | 'remaps'
    | 'curation'
    | 'localData'
    | 'parsers'
    | 'sanitizers'
    | 'ruleResources',
    unknown
  > & { upstreamVerification?: unknown };
  authoredResources?: { key: string; payload: unknown }[];
  /**
   * #770: a versioned release scope as plain data from `release-scope.ts`,
   * which this file never imports (`release-inputs.ts` fingerprints it). The
   * binding joins the `localData` input; the report becomes `content:scope`
   * rows. Unscoped releases are unchanged.
   */
  scope?: { binding: unknown; summary: unknown; chunks: unknown[] };
  /**
   * The gate's attribution path (`assessCatalogAdmission`): the #227 rule
   * with its committed exceptions and matches by default.
   */
  attributionPath?: AttributionPath;
  /**
   * #227 slice 4: what each definition's label is read from, the committed
   * verification projection as `readCommittedReleaseVerification` reads it.
   * Without one every definition is unverified.
   */
  verification?: ReleaseVerification;
};

/**
 * #770: the admission gate a release of these inputs applies, without
 * building it, so a scoped build can account for a refused release too.
 */
export async function assessCatalogReleaseGates({
  artifact,
  attribution,
  previous,
  attributionPath,
}: Pick<
  CreateCatalogReleaseOptions,
  'artifact' | 'attribution' | 'previous' | 'attributionPath'
>) {
  const prior = previous
    ? await validateCatalogReleaseArtifact(previous)
    : undefined;
  return assessReleaseAdmission({
    artifact,
    attribution,
    prior,
    attributionPath,
  }).gate;
}

export async function createCatalogRelease({
  artifact,
  attribution,
  legalResources,
  previous,
  releaseNumber,
  compatibility,
  inputValues,
  authoredResources = [],
  scope,
  attributionPath,
  verification = { kind: 'absent' },
}: CreateCatalogReleaseOptions): Promise<CatalogReleaseArtifact> {
  const prior = previous
    ? await validateCatalogReleaseArtifact(previous)
    : undefined;
  if (prior && releaseNumber <= prior.manifest.releaseNumber)
    throw new Error('Release number must increase beyond the comparison base.');
  const { gate, admission } = assessReleaseAdmission({
    artifact,
    attribution,
    prior,
    attributionPath,
  });
  // The gate decides curation: a missing record or unresolved mechanics label
  // the candidate's definition unverified and fail only when they name no
  // candidate. So `artifact.curation.passed` alone doesn't refuse the release.
  if (!gate.passed || !artifact.comparison.coverageComplete)
    throw new Error(
      `Catalog Release gates failed: ${canonicalReleaseJson({ failures: gate.failures, curation: artifact.curation, coverageComplete: artifact.comparison.coverageComplete })}`,
    );
  const priorBodies = new Map(
    collectPreviousBodies(prior).map((row) => [row.key, row]),
  );
  const {
    legalPage,
    priorNotices,
    rows: legalRows,
  } = buildLegalRows({
    attribution: admission,
    legalResources,
    gate,
    prior,
  });
  const { rows, admitted, definitions, resources } = collectCatalogRows({
    artifact,
    gate,
    authoredResources,
    priorBodies,
    verification,
  });
  rows.push(
    ...(await buildContentReports({
      artifact,
      definitions,
      resources,
      authoredResources,
      priorBodies,
      inputVerification: inputValues.upstreamVerification ?? null,
    })),
  );
  if (scope) {
    appendReleaseRow(rows, 'report', 'content:scope', scope.summary);
    for (const [index, chunk] of scope.chunks.entries())
      appendReleaseRow(rows, 'report', `content:scope:${index}`, chunk);
  }
  rows.push(...buildHoldsReport(gate, legalPage));
  rows.push(
    ...buildRetirementReport({
      gate,
      attribution: admission,
      admitted,
      authoredResources,
      priorBodies,
      relabel: (retired) =>
        relabelRetainedDefinitionsAndResources({
          artifact,
          verification,
          retired,
        }),
    }),
  );
  rows.push(...buildCurationReport(artifact.curation, gate), ...legalRows);
  return buildCatalogRelease({
    releaseNumber,
    compatibility,
    rows,
    baseRelease: prior
      ? {
          releaseNumber: prior.manifest.releaseNumber,
          artifactFingerprint: prior.manifest.artifactFingerprint,
        }
      : null,
    inputs: {
      ...inputValues,
      upstream: {
        content: artifact.catalog.inputs,
        verification: inputValues.upstreamVerification ?? null,
      },
      attribution: { ...attribution, assessments: [], evidence: {} },
      legal: {
        resources: legalResources,
        priorNotices: priorNotices ?? [],
        requiredNotices: gate.requiredNotices,
      },
      ruleResources: { input: inputValues.ruleResources, authoredResources },
      localData: {
        content: inputValues.localData,
        priorArtifact: prior?.manifest.artifactFingerprint ?? null,
        scope: scope?.binding,
      },
    },
  });
}

type ReleaseAdmission = ReturnType<typeof assessCatalogAdmission>;
type ReleaseAttribution = CreateCatalogReleaseOptions['attribution'];

/**
 * A retained exception stays reported while its content is still not
 * admitted, even when the inputs are an older release's (#411).
 */
function assessReleaseAdmission({
  artifact,
  attribution,
  prior,
  attributionPath,
}: {
  artifact: ImportArtifact;
  attribution: ReleaseAttribution;
  prior: CatalogReleaseArtifact | undefined;
  attributionPath: AttributionPath | undefined;
}) {
  const priorRows = prior?.batches.flat() ?? [];
  refuseRevocationLedger(priorRows);
  const assess = (input: ReleaseAttribution) =>
    assessCatalogAdmission({
      artifact,
      ...input,
      attributionPath,
    });
  const firstGate = assess(attribution);
  const carried = carriedRetainedExceptions(attribution, priorRows, firstGate);
  const carriedAdmission = carried.length
    ? {
        ...attribution,
        retainedUses: [
          ...(attribution.retainedUses ?? []),
          ...carried.map(({ use }) => use),
        ],
        retainedExceptions: [
          ...(attribution.retainedExceptions ?? []),
          ...carried.map(({ exception }) => exception),
        ],
      }
    : attribution;
  const gate = carried.length ? assess(carriedAdmission) : firstGate;
  return { gate, admission: carriedAdmission };
}

/** The base's retained exceptions the inputs don't redeclare and the gate didn't admit. */
function carriedRetainedExceptions(
  attribution: ReleaseAttribution,
  priorRows: ReleaseRow[],
  gate: ReleaseAdmission,
) {
  const admitted = new Set(gate.admitted.map((row) => row.externalKey));
  const declared = new Set(
    (attribution.retainedUses ?? []).map((use) => use.useId),
  );
  return readPriorRetainedExceptions(priorRows).filter(
    ({ use }) => !declared.has(use.useId) && !admitted.has(use.externalKey),
  );
}

// The #411 ledger a base's `holds` report may carry: its revoked evidence
// and, from releases after the ledger, each key with the evidence revoked
// for it; before the ledger, a held row's own evidence names it.
const revocationLedgerSchema = z.object({
  revokedEvidence: z.array(z.string()).default([]),
  revocations: z
    .array(
      z.object({
        externalKey: z.string().min(1),
        evidence: z.array(z.string().min(1)).nonempty(),
      }),
    )
    .default([]),
});
const heldRowEvidenceSchema = z.object({
  externalKey: z.string(),
  evidence: z.array(z.string()).default([]),
});

/**
 * #411 kept a key held while its base release recorded evidence revoked for
 * it. Attribution evidence is no longer read (per-book licensing, owner
 * decision of 2026-11-25), so a base whose `holds` report records revoked
 * evidence or a ledger entry stops the build: building on it would free a
 * key that base held. The keys are named, each with its revoked evidence.
 */
function refuseRevocationLedger(rows: ReleaseRow[]) {
  const { revokedEvidence, revocations } = revocationLedgerSchema.parse(
    rows.find((row) => row.kind === 'report' && row.key === 'holds')?.payload ??
      {},
  );
  if (!revokedEvidence.length && !revocations.length) return;
  const keys = new Map<string, readonly string[]>(
    heldRowsRevoked(rows, new Set(revokedEvidence)),
  );
  for (const { externalKey, evidence } of revocations)
    keys.set(externalKey, evidence);
  const named = [...keys]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, ids]) => `${key} (${ids.join(', ')})`);
  throw new Error(
    `The base release holds keys for revoked attribution evidence (#411): ${named.join('; ') || 'none named'}; revoked evidence: ${revokedEvidence.join(', ') || 'none'}. Attribution evidence is no longer read, so this build cannot keep them held.`,
  );
}

/** Each `holds:<key>` row (retained exceptions aside) with its revoked evidence. */
function heldRowsRevoked(rows: ReleaseRow[], revoked: ReadonlySet<string>) {
  return rows.flatMap((row): [string, string[]][] => {
    if (
      row.kind !== 'report' ||
      !row.key.startsWith('holds:') ||
      row.key.startsWith('holds:retained:')
    )
      return [];
    const { externalKey, evidence } = heldRowEvidenceSchema.parse(row.payload);
    const ids = evidence.filter((id) => revoked.has(id));
    return ids.length ? [[externalKey, ids]] : [];
  });
}

const retainedUseListSchema = retainedUseSchema.array();

function readPriorRetainedExceptions(rows: ReleaseRow[]) {
  const retirement = rows.find(
    (row) => row.kind === 'report' && row.key === 'retirement',
  )?.payload;
  const uses = retainedUseListSchema.parse(
    isObject(retirement) ? (retirement.retainedUses ?? []) : [],
  );
  return uses.flatMap((use) => {
    const reported = rows.find(
      (row) =>
        row.kind === 'report' && row.key === `holds:retained:${use.useId}`,
    )?.payload;
    const exception = retainedExceptionSchema.safeParse(reported);
    return exception.success ? [{ use, exception: exception.data }] : [];
  });
}
type PreviousBodies = Map<string, ReleaseRow>;
type AuthoredResources = NonNullable<
  CreateCatalogReleaseOptions['authoredResources']
>;

function appendReleaseRow(
  rows: ReleaseRow[],
  kind: ReleaseRow['kind'],
  key: string,
  payload: unknown,
) {
  rows.push({ kind, key, payload: jsonPayload(payload) });
}

/**
 * A released definition's fingerprint as retained uses bind it: its body
 * without its label (#227 slice 4), so it equals the imported entry's
 * (`computeFingerprint`, which the gate compares) and a relabelled body is
 * still the same retained definition.
 */
function definitionFingerprint(payload: ReleaseRow['payload']) {
  if (!isObject(payload)) return computeFingerprint(payload);
  const { verification: _label, ...body } = payload;
  return computeFingerprint(body);
}

/**
 * Each retained definition's and imported resource's last usable body with
 * the label this release gives it (#227 slice 4; release-resource-labels). A
 * built-in resource (the reserved `builtin:` namespace) is authored, not
 * imported, and keeps its body unlabelled. A label is recomputed for every
 * definition and imported resource of the release being built, retained or
 * admitted, from the verification current at this build, so a stale or
 * absent projection never leaves a previous `verified` standing. The body stays the one retained: only its label
 * changes, and `definitionFingerprint` ignores the label, so a relabelled
 * body is still the same retained definition. The projection hashes the
 * imported entry as written, so a body equal to this import's entry is
 * labelled as that entry, a different one is labelled as itself (and so
 * differs from the verified one), and one this import no longer carries is
 * `retained without its imported entry`: the build cannot compare it.
 */
function relabelRetainedDefinitionsAndResources({
  artifact,
  verification,
  retired,
}: {
  artifact: ImportArtifact;
  verification: ReleaseVerification;
  retired: readonly ReleaseRow[];
}) {
  const entries = [...artifact.catalog.entries, ...artifact.catalog.resources];
  const imported = new Map(entries.map((entry) => [entry.externalKey, entry]));
  const bodies = new Map<string, Record<string, unknown>>();
  const subjects: { externalKey: string }[] = [];
  const unimported = new Set<string>();
  for (const row of retired) {
    if (!isObject(row.payload)) continue;
    if (
      row.kind !== 'definition' &&
      !(row.kind === 'resource' && !isBuiltInResourceKey(row.key))
    )
      continue;
    const { verification: _label, ...body } = row.payload;
    const entry = imported.get(row.key);
    bodies.set(row.key, body);
    if (!entry) unimported.add(row.key);
    subjects.push(
      entry && computeFingerprint(entry) === computeFingerprint(body)
        ? entry
        : { ...body, externalKey: row.key },
    );
  }
  const labels = labelDefinitions({
    entries: subjects,
    remaps: artifact.catalog.remaps.filter(({ applied }) => applied),
    verification,
    curationGaps: entryCurationGaps(artifact, entries),
    unimported,
  });
  return new Map(
    [...bodies].map(([key, body]) => [
      key,
      { ...body, verification: labels.get(key) },
    ]),
  );
}

function describeChange(previous: unknown, current: unknown) {
  if (previous === undefined) return 'added';
  return computeFingerprint(previous) === computeFingerprint(current)
    ? 'unchanged'
    : 'changed';
}

function collectCatalogRows({
  artifact,
  gate,
  authoredResources,
  priorBodies,
  verification,
}: {
  artifact: ImportArtifact;
  gate: ReleaseAdmission;
  authoredResources: AuthoredResources;
  priorBodies: PreviousBodies;
  verification: ReleaseVerification;
}) {
  const rows: ReleaseRow[] = [];
  const admitted = new Set(gate.admitted.map((row) => row.externalKey));
  const imported = artifact.catalog.entries.filter((entry) =>
    admitted.has(entry.externalKey),
  );
  const importedResources = artifact.catalog.resources.filter((entry) =>
    admitted.has(entry.externalKey),
  );
  const labels = labelDefinitions({
    entries: [...imported, ...importedResources],
    remaps: artifact.catalog.remaps.filter(({ applied }) => applied),
    verification,
    curationGaps: new Map(
      gate.admitted.map((row) => [row.externalKey, row.unverified ?? []]),
    ),
  });
  // #227 slice 4 and release-resource-labels: each definition and each
  // imported resource carries its label; the authored built-in resources
  // below carry none.
  const labelled = <Entry extends { externalKey: string }>(entry: Entry) => ({
    ...entry,
    verification: labels.get(entry.externalKey),
  });
  const definitions = imported.map(labelled);
  const resources = importedResources.map(labelled);
  for (const entry of definitions)
    appendReleaseRow(rows, 'definition', entry.externalKey, entry);
  for (const resource of resources)
    appendReleaseRow(rows, 'resource', resource.externalKey, resource);
  for (const resource of authoredResources)
    appendReleaseRow(rows, 'resource', resource.key, resource.payload);
  for (const remap of artifact.catalog.remaps)
    if (remap.applied) appendReleaseRow(rows, 'remap', remap.from, remap);
  for (const current of rows.filter(
    (row) => row.kind === 'definition' || row.kind === 'resource',
  )) {
    const previousBody = priorBodies.get(current.key);
    if (
      previousBody &&
      canonicalReleaseJson(catalogKind(previousBody)) !==
        canonicalReleaseJson(catalogKind(current))
    )
      throw new Error(
        `Catalog identity ${current.key} changed kind; use a new stable identity.`,
      );
  }
  return { rows, admitted, definitions, resources };
}

async function buildContentReports({
  artifact,
  definitions,
  resources,
  authoredResources,
  priorBodies,
  inputVerification,
}: {
  artifact: ImportArtifact;
  definitions: ImportArtifact['catalog']['entries'];
  resources: ImportArtifact['catalog']['resources'];
  authoredResources: AuthoredResources;
  priorBodies: PreviousBodies;
  inputVerification: unknown;
}) {
  const rows: ReleaseRow[] = [];
  for (const [category, candidates] of [
    ['content', definitions],
    ['resources', resources],
  ] as const) {
    appendReleaseRow(rows, 'report', category, {
      gatePassed: true,
      admitted:
        candidates.length +
        (category === 'resources' ? authoredResources.length : 0),
      coverageComplete: true,
      inputVerification,
      comparison: artifact.comparison.summary,
      unsupported: artifact.unsupported.summary,
    });
    for (const entry of candidates) {
      const old = priorBodies.get(entry.externalKey);
      appendReleaseRow(rows, 'report', `${category}:${entry.externalKey}`, {
        externalKey: entry.externalKey,
        state: describeChange(old?.payload, entry),
        fingerprint: await releaseFingerprint(entry),
      });
    }
  }
  for (const resource of authoredResources)
    appendReleaseRow(rows, 'report', `resources:${resource.key}`, {
      externalKey: resource.key,
      state: describeChange(
        priorBodies.get(resource.key)?.payload,
        resource.payload,
      ),
      fingerprint: await releaseFingerprint(resource.payload),
    });
  for (const [index, record] of artifact.comparison.records.entries())
    appendReleaseRow(rows, 'report', `content:inventory:${index}`, record);
  for (const [index, pack] of artifact.comparison.packs.entries())
    appendReleaseRow(rows, 'report', `content:pack:${index}`, pack);
  for (const [index, entry] of artifact.unsupported.entries.entries())
    appendReleaseRow(rows, 'report', `content:unsupported:${index}`, entry);
  return rows;
}

function buildHoldsReport(
  gate: ReleaseAdmission,
  legalPage: ReturnType<typeof buildLegalPageData>,
) {
  const rows: ReleaseRow[] = [];
  appendReleaseRow(rows, 'report', 'holds', {
    gatePassed: true,
    // The #411 ledger, stored empty: no evidence is read or revoked
    // (`refuseRevocationLedger`).
    revokedEvidence: [],
    revocations: [],
    held: gate.held.length,
    dependentOmissions: gate.dependentOmissions.length,
    retainedExceptions: gate.retainedExceptions.length,
    retainedRequiredNotices: [
      ...new Set(
        gate.retainedExceptions.flatMap(
          (exception) => exception.requiredNotices,
        ),
      ),
    ].sort(),
    failures: gate.failures,
    outstandingNotices: legalPage.outstandingNotices,
  });
  for (const row of [...gate.held, ...gate.dependentOmissions])
    appendReleaseRow(rows, 'report', `holds:${row.externalKey}`, row);
  for (const row of gate.retainedExceptions)
    appendReleaseRow(rows, 'report', `holds:retained:${row.useId}`, row);
  return rows;
}

function buildRetirementReport({
  gate,
  attribution,
  admitted,
  authoredResources,
  priorBodies,
  relabel,
}: {
  gate: ReleaseAdmission;
  attribution: CreateCatalogReleaseOptions['attribution'];
  admitted: Set<string>;
  authoredResources: AuthoredResources;
  priorBodies: PreviousBodies;
  /** Each retained definition's and imported resource's body with this release's label. */
  relabel: (retired: readonly ReleaseRow[]) => Map<string, unknown>;
}) {
  const rows: ReleaseRow[] = [];
  const currentKeys = new Set([
    ...admitted,
    ...authoredResources.map((resource) => resource.key),
  ]);
  const retired = [...priorBodies.values()].filter(
    (row) => !currentKeys.has(row.key),
  );
  const relabelled = relabel(retired);
  appendReleaseRow(rows, 'report', 'retirement', {
    gatePassed: true,
    count: retired.length,
    retainedUses: attribution.retainedUses ?? [],
  });
  for (const row of retired)
    appendReleaseRow(rows, 'report', `retirement:${row.key}`, {
      externalKey: row.key,
      kind: row.kind,
      state: gate.held.some((held) => held.externalKey === row.key)
        ? 'held'
        : 'retired',
      lastUsableDefinition: relabelled.get(row.key) ?? row.payload,
      definitionFingerprint: definitionFingerprint(row.payload),
    });
  for (const use of attribution.retainedUses ?? []) {
    const body = priorBodies.get(use.externalKey);
    if (
      !body ||
      definitionFingerprint(body.payload) !== use.definitionFingerprint
    )
      throw new Error(
        `Missing last usable retained definition: ${use.externalKey}.`,
      );
  }
  return rows;
}

/**
 * The release's curation report. `passed` is the release's curation gate,
 * which the admission gate decides: a missing record or unresolved mechanics
 * label the candidate's definition unverified (listed under
 * `curation:missing` and `curation:unresolvedMechanics`), and one that names
 * no candidate fails the gate. The import's own `passed` is false while any
 * record is missing or unresolved.
 */
function buildCurationReport(
  curation: ImportArtifact['curation'],
  gate: ReleaseAdmission,
) {
  const rows: ReleaseRow[] = [];
  const { summary, passed: _importPassed, ...curationRows } = curation;
  const { passed } = gate;
  appendReleaseRow(rows, 'report', 'curation', {
    gatePassed: passed,
    summary,
    passed,
  });
  for (const [category, records] of Object.entries(curationRows))
    for (const [index, record] of records.entries())
      appendReleaseRow(rows, 'report', `curation:${category}:${index}`, record);
  return rows;
}

/**
 * The release's legal rows and its legal gate. Per-book licensing (owner,
 * 2026-11-25): every admitted row must be covered, every book it comes from
 * and every notice its stored assessment required having a reviewed notice in
 * the register, as the gate decided it on the register and stored notices
 * (`noticeCoverage`, `notice-coverage.ts`); then every required notice must
 * be published or a retained exception's.
 */
function buildLegalRows({
  attribution,
  legalResources,
  gate,
  prior,
}: {
  attribution: CreateCatalogReleaseOptions['attribution'];
  legalResources: LegalResources;
  gate: ReleaseAdmission;
  prior: CatalogReleaseArtifact | undefined;
}) {
  const uncovered = uncoveredAdmissions({
    admitted: gate.admitted,
    coverage: noticeCoverage(gate),
  });
  if (uncovered.length)
    throw new Error(
      `Catalog Release notice coverage failed: ${uncovered.join(', ')}.`,
    );
  const priorNotices = prior?.batches
    .flat()
    .find(
      (row) => row.kind === 'legal' && row.key === 'permanentNoticeSuperset',
    )?.payload;
  const legalPage = buildLegalPageData({
    registry: attribution.registry,
    resources: legalResources,
    requiredNotices: gate.requiredNotices,
    permanentNoticeSuperset: priorNotices
      ? [
          ...parsePriorNotices(priorNotices),
          ...legalResources.permanentNoticeSuperset,
        ]
      : legalResources.permanentNoticeSuperset,
  });
  if (
    legalPage.outstandingNotices.some(
      (notice) =>
        !gate.retainedExceptions.some((exception) =>
          exception.requiredNotices.includes(notice.code),
        ),
    ) ||
    legalPage.outstandingResources.length
  )
    throw new Error('Catalog Release legal gate failed.');
  const rows: ReleaseRow[] = [];
  appendReleaseRow(rows, 'legal', 'requiredNotices', gate.requiredNotices);
  appendReleaseRow(
    rows,
    'legal',
    'permanentNoticeSuperset',
    legalPage.permanentNoticeSuperset,
  );
  appendReleaseRow(rows, 'legal', 'registry', attribution.registry);
  appendReleaseRow(rows, 'legal', 'resources', legalResources);
  return { rows, legalPage, priorNotices };
}

function parsePriorNotices(value: ReleaseRow['payload']) {
  return legalResourcesSchema.shape.permanentNoticeSuperset.parse(value);
}

function collectPreviousBodies(
  prior: CatalogReleaseArtifact | undefined,
): ReleaseRow[] {
  const bodies = new Map<string, ReleaseRow>();
  for (const row of prior?.batches.flat() ?? []) {
    if (row.kind === 'definition' || row.kind === 'resource')
      bodies.set(row.key, row);
    if (row.kind !== 'report' || !row.key.startsWith('retirement:')) continue;
    const payload = row.payload;
    if (
      !isObject(payload) ||
      typeof payload.externalKey !== 'string' ||
      !('lastUsableDefinition' in payload)
    )
      continue;
    if (!bodies.has(payload.externalKey))
      bodies.set(payload.externalKey, {
        kind: payload.kind === 'resource' ? 'resource' : 'definition',
        key: payload.externalKey,
        payload: parseReleaseJson(payload.lastUsableDefinition),
      });
  }
  return [...bodies.values()];
}

function catalogKind(row: ReleaseRow) {
  const payload = row.payload;
  if (!isObject(payload))
    return { category: row.kind, kind: null, detailKind: null };
  const detail = payload.detail;
  return {
    category: row.kind,
    kind: typeof payload.kind === 'string' ? payload.kind : null,
    detailKind:
      isObject(detail) && typeof detail.kind === 'string' ? detail.kind : null,
  };
}
