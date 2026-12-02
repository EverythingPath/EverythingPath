import { z } from 'zod';
import { computeFingerprint } from '../../scripts/catalog/admission';
import { heldNotices } from '../../scripts/catalog/legal/held-notices';
import { readLegalRecord } from '../../scripts/catalog/legal-records';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import type {
  AttributionAssessment,
  reviewedAdmissionSchema,
} from '../../src/lib/catalog/admission-schema';
import { section15Registry } from '../../src/lib/catalog/section15-registry-data';
import { createNoticeIndex } from '../../src/lib/catalog/resolve-notice';
import recordedEvidenceBaselines from './recorded-evidence-baselines.json';

/**
 * The #749 batch inventory reader and the checks of an inventory that read no
 * committed Attribution Assessment or evidence: its recorded binding
 * snapshots and its cited Registry notices. Since pbl-delete-attribution no
 * assessment or evidence is committed, so what a batch owned of them is no
 * longer checked; the inventories (`scripts/catalog/legal/<batch>.json`) go
 * with pbl-delete-legal-records. Notice fingerprints must match the current
 * Registry; content, mapping and evidence fingerprints stay as recorded.
 */

export type SharedCatalogData = Pick<
  ReturnType<typeof reviewedAdmissionSchema.parse>,
  'assessments' | 'evidence' | 'registry'
> & {
  records: typeof reviewedCuration.records;
  heldNotices: typeof heldNotices;
};
/** An Attribution Assessment's bindings, as the batch recorded them. */
type AssessmentBinding = Pick<
  AttributionAssessment,
  | 'contentFingerprint'
  | 'mappingFingerprint'
  | 'evidenceFingerprints'
  | 'noticeFingerprints'
>;
type Registry = SharedCatalogData['registry'];

const fingerprintSchema = z.string().regex(/^[a-f0-9]{64}$/);
const noticeFingerprintsSchema = z.record(z.string(), fingerprintSchema);
const singleEvidenceSnapshotSchema = z.object({
  contentFingerprint: fingerprintSchema,
  mappingFingerprint: fingerprintSchema,
  evidenceFingerprint: fingerprintSchema,
  noticeFingerprints: noticeFingerprintsSchema,
});
const evidenceMapSnapshotSchema = z.object({
  contentFingerprint: fingerprintSchema,
  mappingFingerprint: fingerprintSchema,
  evidenceFingerprints: noticeFingerprintsSchema,
  noticeFingerprints: noticeFingerprintsSchema,
});
/** A binding snapshot as a batch inventory records it: #528-#536 or #348+. */
export type RecordedBindingSnapshot =
  | z.infer<typeof singleEvidenceSnapshotSchema>
  | z.infer<typeof evidenceMapSnapshotSchema>;

const assessedFields = {
  externalKey: z.string(),
  name: z.string(),
  // #547: a supported entry whose closure dependency isn't available yet is
  // dependently omitted (PRD Decision 17); its rows are checked like any other.
  disposition: z.enum(['held', 'admitted', 'dependently-omitted']),
  assessmentStatus: z.enum([
    'confirmed',
    'reviewed-coverage',
    'unresolved',
  ]) satisfies z.ZodType<AttributionAssessment['status']>,
  descriptionSha256: fingerprintSchema,
  source: z.object({ sha256: fingerprintSchema }),
  requiredNotices: z.array(z.string()),
  evidenceId: z.string(),
  holdIds: z.array(z.string()),
  noticeHoldIds: z.array(z.string()),
};
const assessedCandidateSchema = z.object(assessedFields);
const excludedCandidateSchema = z.object({
  externalKey: z.string(),
  name: z.string(),
  disposition: z.literal('excluded'),
});
const rawCandidateSchema = z.union([
  excludedCandidateSchema,
  assessedCandidateSchema.extend({
    currentBinding: evidenceMapSnapshotSchema,
  }),
  // A present current snapshot is authoritative, including validation errors.
  // Never discard a malformed supplemental hash by parsing a legacy shape.
  assessedCandidateSchema.extend({
    currentBinding: z.undefined(),
    binding: singleEvidenceSnapshotSchema,
  }),
  assessedCandidateSchema.extend({
    currentBinding: z.undefined(),
    binding: z.undefined(),
  }),
]);
const rawInventorySchema = z.object({
  candidates: z.array(rawCandidateSchema),
  noticeRequirements: z.array(
    z.object({
      book: z.string(),
      registryKeys: z.array(z.string()),
      holdId: z.string().nullable(),
    }),
  ),
});
const baselinesSchema = z.record(
  z.string(),
  z.object({
    derivedFrom: z.string(),
    evidence: z.record(z.string(), fingerprintSchema),
  }),
);

/**
 * The independent record of a batch's own evidence: its binding snapshot, or
 * for batches that recorded none (#343, #345-#347), the evidence hash the next
 * batch's historical manifest committed (`recorded-evidence-baselines.json`,
 * SHA-256 of the entry's JSON).
 */
type RecordedEvidence =
  | {
      kind: 'snapshot';
      contentFingerprint: string;
      mappingFingerprint: string;
      evidenceFingerprints: Record<string, string>;
    }
  | { kind: 'manifest'; derivedFrom: string; evidenceSha256: string };
type AssessedCandidate = z.infer<typeof assessedCandidateSchema> & {
  kind: 'assessed';
  recorded: RecordedEvidence;
};
type ExcludedCandidate = z.infer<typeof excludedCandidateSchema> & {
  kind: 'excluded';
};
type OwnedCandidate = AssessedCandidate | ExcludedCandidate;
export type BatchInventory = {
  /** Its legal record's file name (`spells-530.json`). */
  name: string;
  candidates: OwnedCandidate[];
  noticeRequirements: z.infer<typeof rawInventorySchema>['noticeRequirements'];
};

/**
 * A batch inventory, by its legal record's file name (`spells-530.json`): by
 * default the committed record, read through the loader; a test's scratch
 * copy passes its parsed `data`.
 */
export function readBatchInventory(
  name: string,
  data: unknown = readLegalRecord(name),
): BatchInventory {
  const raw = rawInventorySchema.parse(data);
  const baseline = baselinesSchema.parse(recordedEvidenceBaselines)[
    name.replace(/\.json$/, '')
  ];
  const candidates = raw.candidates.map((row): OwnedCandidate => {
    if (row.disposition === 'excluded') return { ...row, kind: 'excluded' };
    const recorded = readRecordedEvidence({ row, baseline });
    return { ...row, kind: 'assessed', recorded };
  });
  return { name, candidates, noticeRequirements: raw.noticeRequirements };
}

function readRecordedEvidence({
  row,
  baseline,
}: {
  row: Exclude<z.infer<typeof rawCandidateSchema>, { disposition: 'excluded' }>;
  baseline: z.infer<typeof baselinesSchema>[string] | undefined;
}): RecordedEvidence {
  if (row.currentBinding !== undefined) {
    const evidenceFingerprint =
      row.currentBinding.evidenceFingerprints[row.evidenceId];
    if (!evidenceFingerprint)
      throw new Error(`${row.name}: snapshot lacks ${row.evidenceId}`);
    return {
      ...row.currentBinding,
      evidenceFingerprints: row.currentBinding.evidenceFingerprints,
      kind: 'snapshot',
    };
  }
  if ('binding' in row && row.binding !== undefined)
    return {
      ...row.binding,
      evidenceFingerprints: {
        [row.evidenceId]: row.binding.evidenceFingerprint,
      },
      kind: 'snapshot',
    };
  const evidenceSha256 = baseline?.evidence[row.evidenceId];
  if (!baseline || !evidenceSha256)
    throw new Error(`${row.name}: no recorded evidence for ${row.evidenceId}`);
  return {
    kind: 'manifest',
    derivedFrom: baseline.derivedFrom,
    evidenceSha256,
  };
}

/**
 * The committed shared catalog data, as the application and gate load it:
 * since pbl-delete-attribution no Attribution Assessment or evidence is
 * committed.
 */
export const sharedCatalogData: SharedCatalogData = {
  records: reviewedCuration.records,
  assessments: [],
  evidence: {},
  registry: section15Registry,
  heldNotices,
};

/**
 * The notice fingerprints an assessment requiring these notices binds to the
 * given Registry, by the admission gate's rule: each code's resolved notice,
 * or null when the code resolves to none.
 */
export function bindNoticeFingerprints({
  requiredNotices,
  registry = section15Registry,
}: {
  requiredNotices: readonly string[];
  registry?: Registry;
}): Record<string, string> {
  return fingerprintNotices({
    requiredNotices,
    index: createNoticeIndex({ registry }),
  });
}

function fingerprintNotices({
  requiredNotices,
  index,
}: {
  requiredNotices: readonly string[];
  index: ReturnType<typeof createNoticeIndex>;
}): Record<string, string> {
  return Object.fromEntries(
    requiredNotices.map((code) => [
      code,
      computeFingerprint(index.get(code) ?? null),
    ]),
  );
}

const hasSameItems = ({
  actual,
  expected,
}: {
  actual: readonly string[];
  expected: readonly string[];
}) =>
  actual.length === expected.length &&
  actual.every((item, index) => item === expected[index]);

function normaliseSnapshot({
  snapshot,
  evidenceId,
}: {
  snapshot: RecordedBindingSnapshot;
  evidenceId: string;
}) {
  const evidenceFingerprints =
    'evidenceFingerprints' in snapshot
      ? snapshot.evidenceFingerprints
      : { [evidenceId]: snapshot.evidenceFingerprint };
  return {
    contentFingerprint: snapshot.contentFingerprint,
    mappingFingerprint: snapshot.mappingFingerprint,
    evidenceFingerprints,
    noticeCodes: Object.keys(snapshot.noticeFingerprints).sort(),
  };
}

/**
 * A recorded binding snapshot against the binding computed from current data.
 * Content, mapping and evidence fingerprints must match the snapshot; notice
 * fingerprints follow the current Registry, so only their codes must match.
 */
export function findRecordedBindingProblems({
  recorded,
  current,
  evidenceId,
}: {
  recorded: RecordedBindingSnapshot;
  current: AssessmentBinding;
  evidenceId: string;
}): string[] {
  const snapshot = normaliseSnapshot({ snapshot: recorded, evidenceId });
  const problems: string[] = [];
  if (
    snapshot.contentFingerprint !== current.contentFingerprint ||
    snapshot.mappingFingerprint !== current.mappingFingerprint ||
    computeFingerprint(snapshot.evidenceFingerprints) !==
      computeFingerprint(current.evidenceFingerprints)
  )
    problems.push('content, mapping or evidence binding differs');
  if (
    !hasSameItems({
      actual: Object.keys(current.noticeFingerprints).sort(),
      expected: snapshot.noticeCodes,
    })
  )
    problems.push('notice codes differ');
  return problems;
}

/**
 * A Registry notice a batch's review cited. The review's text hash is
 * historical evidence: the cited key must still be in the Registry, and a
 * hash-keyed notice's key must still name the text the review hashed. The
 * notice's current text and review state are checked through the batch's
 * current assessment bindings and the admission gate, so a reviewed in-place
 * correction passes once those are re-bound.
 */
export function findCitedNoticeProblems({
  key,
  textSha256,
  registry = section15Registry,
}: {
  key: string;
  textSha256: string;
  registry?: Registry;
}): string[] {
  const keyHash = /^pf1-content\/notice\/([a-f0-9]{64})$/.exec(key)?.[1];
  return [
    ...(keyHash !== undefined && keyHash !== textSha256
      ? [`${key}: recorded text hash ${textSha256} is not its key`]
      : []),
    ...(Object.hasOwn(registry, key)
      ? []
      : [`${key}: no longer in the Registry`]),
  ];
}
