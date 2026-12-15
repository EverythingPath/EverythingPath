import { boundReleaseRegistryRows } from '../../src/lib/catalog/release-registry.ts';
import {
  MAX_RELEASE_BATCH_ROWS,
  MAX_RELEASE_BATCH_BYTES,
  releaseByteCount,
  releaseFingerprint,
  validateCatalogReleaseArtifact,
  releaseInputCategories,
  type CatalogReleaseArtifact,
  type CatalogReleaseManifest,
  type ReleaseRow,
  type ReleaseInputCategory,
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
