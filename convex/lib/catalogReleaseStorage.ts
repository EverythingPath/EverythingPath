import { ConvexError, type Infer } from 'convex/values';
import type { Doc } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import type { catalogReleaseRowValidator } from '../../src/lib/catalog/release-validators';
import {
  canonicalReleaseJson,
  isArchiveOnlyEvidence,
  isObject,
  lastEvidenceKeyForBatch,
  parseReleaseJson,
} from '../../src/lib/catalog/release-schema';

export type StagedReleaseRow = Infer<typeof catalogReleaseRowValidator>;

/** Match readScopeQualification, including its refusal of an incomplete report. */
function scopeDecision(value: unknown) {
  if (
    !isObject(value) ||
    !isObject(value.binding) ||
    !isObject(value.qualification)
  )
    return {};
  const { version } = value.binding;
  const { status } = value.qualification;
  return typeof version === 'string' && typeof status === 'string'
    ? { binding: { version }, qualification: { status } }
    : {};
}

/** Full evidence stays in the immutable artifact. Retired entries still serve existing sheets. */
function preparedRow(row: StagedReleaseRow): StagedReleaseRow | null {
  if (isArchiveOnlyEvidence(row)) return null;
  if (row.kind !== 'report') return row;
  if (row.key === 'holds') return null;
  if (row.key === 'content:scope')
    return { ...row, payload: scopeDecision(row.payload) };
  return row;
}

function noticeCertificate(payload: unknown) {
  if (!isObject(payload))
    throw new ConvexError('Invalid Catalog Release holds report');
  return Object.fromEntries(
    ['outstandingNotices', 'retainedRequiredNotices', 'retainedExceptions']
      .filter((key) => key in payload)
      .map((key) => [key, payload[key]]),
  );
}

/**
 * The builder sorts by kind and key. Within a batch validateCatalogReleaseRows
 * checks uniqueness. Across batches one high-water mark protects even the keys
 * that never reach the database. Older uploads finish with their original layout.
 */
export function rowsForPreparation(
  rows: StagedReleaseRow[],
  previous: string | undefined,
) {
  if (previous === undefined)
    return { stored: rows, lastEvidenceKey: undefined };
  const lastEvidenceKey = lastEvidenceKeyForBatch(rows, previous);
  const stored: StagedReleaseRow[] = [];
  for (const row of rows) {
    const next = preparedRow(row);
    if (next) stored.push(next);
    else if (row.kind === 'report' && row.key === 'holds')
      stored.push({ ...row, payload: noticeCertificate(row.payload) });
  }
  return { stored, lastEvidenceKey };
}

/** Only an exact match to the operator's verified archive may be discarded. */
export async function compactStoredEvidence(
  ctx: MutationCtx,
  release: Doc<'catalogRelease'>,
  batch: { batchIndex: number; rows: StagedReleaseRow[] },
) {
  let removed = 0;
  let reduced = 0;
  for (const row of batch.rows) {
    const next = preparedRow(row);
    if (next === row) continue;
    const existing = await ctx.db
      .query('catalogReleaseRow')
      .withIndex('by_releaseId_and_kind_and_key', (q) =>
        q.eq('releaseId', release._id).eq('kind', row.kind).eq('key', row.key),
      )
      .unique();
    if (!existing) continue;
    const payload = canonicalReleaseJson(existing.payload);
    if (next && payload === canonicalReleaseJson(next.payload)) continue;
    if (
      existing.batchIndex !== batch.batchIndex ||
      payload !== canonicalReleaseJson(row.payload)
    )
      throw new ConvexError(
        'Stored evidence differs from the archived release',
      );
    if (next) {
      await ctx.db.patch('catalogReleaseRow', existing._id, {
        payload: parseReleaseJson(next.payload),
      });
      reduced++;
    } else {
      await ctx.db.delete('catalogReleaseRow', existing._id);
      removed++;
    }
  }
  return { removed, reduced };
}
