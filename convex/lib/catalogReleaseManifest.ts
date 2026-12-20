import { ConvexError } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import type { ReadCtx } from '../types';
import {
  MAX_RELEASE_BATCHES,
  validateCatalogReleaseManifest,
  type CatalogReleaseManifest,
} from '../../src/lib/catalog/release-schema';

// release-header (PRD #251, LA7): a release's manifest names every batch
// (about 117 bytes each: 23 kB of release 19's 25 kB document, and up to
// 1,024 of them). Only preparation reads the batches, and every catalog read
// takes the release document: a sheet read, each part of the catalog list,
// each reconciliation step, which reads up to three of them. The batches are
// in rows of their own (`catalogReleaseBatches`) and the document holds the
// rest of the manifest. A document stored before the rows existed still
// holds its batches until `catalogRelease.compactManifests` moves them; every
// reader here takes either form.

type StoredManifest = Doc<'catalogRelease'>['manifest'];

/**
 * The most batches one row holds, about 4 kB of them: the whole manifest
 * reads as the bytes its batches are, in at most 32 rows, and a batch's
 * commitment is in the one row its index names.
 */
const batchesPerRow = 32;

/** The manifest fields a release document holds: all but its batches. */
export function manifestHeader({
  batches: _batches,
  ...header
}: CatalogReleaseManifest | StoredManifest) {
  return header;
}

/** Stores a manifest's batches as the release's rows, in manifest order. */
export async function insertReleaseBatches(
  ctx: MutationCtx,
  releaseId: Id<'catalogRelease'>,
  batches: CatalogReleaseManifest['batches'],
) {
  for (let first = 0; first < batches.length; first += batchesPerRow)
    await ctx.db.insert('catalogReleaseBatches', {
      releaseId,
      firstBatchIndex: first,
      batches: batches.slice(first, first + batchesPerRow),
    });
}

/** One indexed row suffices to check a batch while the operator uploads it. */
export async function readBatchCommitment(
  ctx: ReadCtx,
  release: Doc<'catalogRelease'>,
  index: number,
) {
  const held = release.manifest.batches;
  if (held) {
    if (held.length !== release.batchCount)
      throw new ConvexError('Catalog Release manifest batches are incomplete');
    return held[index];
  }
  const first = index - (index % batchesPerRow);
  const row = await ctx.db
    .query('catalogReleaseBatches')
    .withIndex('by_releaseId_and_firstBatchIndex', (q) =>
      q.eq('releaseId', release._id).eq('firstBatchIndex', first),
    )
    .unique();
  if (
    row?.batches.length !== Math.min(batchesPerRow, release.batchCount - first)
  )
    throw new ConvexError('Catalog Release manifest batches are incomplete');
  return row.batches[index - first];
}

/**
 * The release's manifest whole, as `begin` took it: the document's fields
 * with its batches, from the document when it still holds them, else from
 * the release's rows. Rows that do not follow one another from the first
 * batch to the number the document counts (`batchCount`) refuse: a manifest
 * is never answered in part.
 */
export async function readReleaseManifest(
  ctx: ReadCtx,
  release: Doc<'catalogRelease'>,
): Promise<CatalogReleaseManifest> {
  const { batches: held, ...header } = release.manifest;
  if (held) return validateCatalogReleaseManifest({ ...header, batches: held });
  const rows = await ctx.db
    .query('catalogReleaseBatches')
    .withIndex('by_releaseId_and_firstBatchIndex', (q) =>
      q.eq('releaseId', release._id),
    )
    .take(MAX_RELEASE_BATCHES + 1);
  const batches: CatalogReleaseManifest['batches'] = [];
  for (const row of rows) {
    if (row.firstBatchIndex !== batches.length || row.batches.length === 0)
      throw new ConvexError('Catalog Release manifest batches are incomplete');
    batches.push(...row.batches);
  }
  if (batches.length !== release.batchCount)
    throw new ConvexError('Catalog Release manifest batches are incomplete');
  return validateCatalogReleaseManifest({ ...header, batches });
}
