import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import {
  type CatalogReleaseArtifact,
  canonicalReleaseJson,
  validateCatalogReleaseArtifact,
} from '../../src/lib/catalog/release-schema.ts';
import { catalogRuntimeCompatibility } from '../../src/lib/catalog/runtime-compatibility.ts';

const digest = z.string().regex(/^[0-9a-f]{64}$/);
const file = z.strictObject({ bytes: z.int().positive(), sha256: digest });
const lockSchema = z.strictObject({
  scope: z.enum([
    'campaign-party-v1',
    'campaign-party-v2',
    'campaign-party-v3',
    'campaign-party-v4',
  ]),
  releaseNumber: z.int().positive(),
  schema: z.literal(catalogRuntimeCompatibility.schema),
  calculation: z.literal(catalogRuntimeCompatibility.calculation),
  artifactFingerprint: digest,
  artifact: file,
  report: file,
});
const reportSchema = z.object({
  binding: z.looseObject({ version: lockSchema.shape.scope }),
  release: z.object({
    artifactFingerprint: digest,
    coverageComplete: z.literal(true),
  }),
  qualification: z.looseObject({
    status: z.literal('QUALIFIED'),
    findings: z.array(z.never()),
    counts: z.looseObject({ failed: z.literal(0) }),
    characters: z
      .array(
        z.looseObject({
          id: z.string().regex(/^([1-9]|1[0-3]|4c)$/),
          served: z.literal(true),
          failing: z.array(z.never()),
        }),
      )
      .length(14),
  }),
  rows: z.array(z.unknown()).nonempty(),
});
export type CatalogLock = z.infer<typeof lockSchema>;
export type ReleaseFiles = { artifact: Buffer; report: Buffer };

// Only fixed diagnostics reach the CLI. Provider errors can contain private URLs.
export class CatalogInstallError extends Error {}

export async function readCatalogLock(root: string) {
  try {
    return lockSchema.parse(
      JSON.parse(await readFile(join(root, 'catalog.lock.json'), 'utf8')),
    );
  } catch {
    throw new CatalogInstallError(
      'Missing, invalid or incompatible catalog.lock.json. Check the release and the application version.',
    );
  }
}

function describe(bytes: Buffer) {
  return {
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
}

export function checkFileHashes(files: ReleaseFiles, expected: CatalogLock) {
  for (const key of ['artifact', 'report'] as const) {
    if (
      files[key].length !== expected[key].bytes ||
      describe(files[key]).sha256 !== expected[key].sha256
    )
      throw new CatalogInstallError(
        'The release files differ from catalog.lock.json. Fetch the exact locked files again.',
      );
  }
}

function checkScope(
  { manifest, batches }: CatalogReleaseArtifact,
  files: ReleaseFiles,
) {
  const { binding, qualification, release, rows } = reportSchema.parse(
    JSON.parse(files.report.toString('utf8')),
  );
  const { artifactFingerprint } = manifest;
  const reports = new Map(
    batches
      .flat()
      .filter(
        (row) => row.kind === 'report' && row.key.startsWith('content:scope'),
      )
      .map((row) => [row.key, row.payload]),
  );
  const chunks = Array.from({ length: reports.size - 1 }, (_, index) =>
    reports.get(`content:scope:${index}`),
  );
  if (
    release.artifactFingerprint !== artifactFingerprint ||
    new Set(qualification.characters.map(({ id }) => id)).size !== 14 ||
    canonicalReleaseJson(reports.get('content:scope')) !==
      canonicalReleaseJson({ binding, qualification }) ||
    !chunks.every(Array.isArray) ||
    canonicalReleaseJson(chunks.flat()) !== canonicalReleaseJson(rows)
  )
    throw new CatalogInstallError(
      'The party scope report does not match the catalog release.',
    );
  return { binding, qualification };
}

/** A scope report is only evidence when the artifact itself commits to it. */
export async function inspectRelease(
  files: ReleaseFiles,
  expected?: CatalogLock,
) {
  if (expected) checkFileHashes(files, expected);
  try {
    const { manifest, batches } = await validateCatalogReleaseArtifact(
      JSON.parse(files.artifact.toString('utf8')),
    );
    if (manifest.baseRelease)
      throw new CatalogInstallError(
        'A fresh instance needs a standalone release built without --previous.',
      );
    const { binding, qualification } = checkScope({ manifest, batches }, files);
    const { artifactFingerprint, releaseNumber, compatibility } = manifest;
    const lock = lockSchema.parse({
      scope: binding.version,
      releaseNumber,
      ...compatibility,
      artifactFingerprint,
      artifact: describe(files.artifact),
      report: describe(files.report),
    });
    if (
      expected &&
      canonicalReleaseJson(lock) !== canonicalReleaseJson(expected)
    )
      throw new CatalogInstallError(
        'The release identity differs from catalog.lock.json.',
      );
    return { lock, characters: qualification.characters.map(({ id }) => id) };
  } catch (error) {
    if (error instanceof CatalogInstallError) throw error;
    throw new CatalogInstallError(
      'The release must be intact, compatible and QUALIFIED for a supported campaign party scope.',
    );
  }
}

/** A comparison artifact can be checked, but can never become an install lock. */
export async function inspectUpgrade(
  files: ReleaseFiles,
  expectedBase: string,
) {
  const artifact = await validateCatalogReleaseArtifact(
    JSON.parse(files.artifact.toString('utf8')),
  );
  const { baseRelease, compatibility, releaseNumber, artifactFingerprint } =
    artifact.manifest;
  if (
    baseRelease?.artifactFingerprint !== expectedBase ||
    releaseNumber <= baseRelease.releaseNumber
  )
    throw new CatalogInstallError(
      'Check the upgrade number and active base fingerprint.',
    );
  if (
    compatibility.schema !== catalogRuntimeCompatibility.schema ||
    compatibility.calculation !== catalogRuntimeCompatibility.calculation
  )
    throw new CatalogInstallError('Rebuild the upgrade for this runtime.');
  checkScope(artifact, files);
  return { releaseNumber, artifactFingerprint, baseRelease };
}
