import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { importCatalog } from '../../scripts/catalog/import';
import {
  decodePartyScope,
  partyScopeBytes,
  partyScopePath,
  type PartyScope,
} from '../../scripts/catalog/party/party-scope';
import { runCatalogReleaseOperator } from '../../scripts/catalog/release-operator';
import { openReleaseScope } from '../../scripts/catalog/release-scopes';
import { reviewedAdmissionSchema } from '../../src/lib/catalog/admission-schema';
import {
  validateCatalogReleaseArtifact,
  type CatalogReleaseArtifact,
} from '../../src/lib/catalog/release-schema';
import { catalogRuntimeCompatibility } from '../../src/lib/catalog/runtime-compatibility';
import { materializePinnedTree } from './pinned-sources';
import { releasedRecordFiles } from './released-entries';

/**
 * party-sheets-saved (PRD #251, LA2 and LA7): a scoped Catalog Release of
 * the committed party scope (`campaign-party-v1`) narrowed to some
 * characters' rows, built by the operator's `build --scope
 * campaign-party-v1 --scope-manifest …` from the pinned store, as
 * `release-scope-round-trip.ts` builds a reduced `campaign-mvp-v1`. The
 * narrowed copy drifts from the committed scope, so it never qualifies;
 * the gates still write the artifact. Characters by number only.
 */

/** The committed party scope narrowed to the rows, roots and edges of `characters`. */
async function narrowedPartyScope(
  characters: readonly string[],
): Promise<PartyScope> {
  const committed = decodePartyScope(
    JSON.parse(await readFile(partyScopePath, 'utf8')),
  );
  const ours = (ids: readonly string[]) =>
    ids.some((id) => characters.includes(id));
  const rows = committed.rows.filter(({ characters }) => ours(characters));
  const kept = new Set(rows.map(({ key }) => key));
  const [first, ...rest] = characters;
  if (first === undefined) throw new Error('Name at least one character.');
  return {
    ...committed,
    characters: [first, ...rest],
    roots: committed.roots.filter(({ characters }) => ours(characters)),
    rows,
    edges: committed.edges.filter(
      ({ from, to }) => kept.has(from) && kept.has(to),
    ),
  };
}

async function readCatalogInput(name: string): Promise<unknown> {
  return JSON.parse(
    await readFile(
      new URL(`../../scripts/catalog/${name}`, import.meta.url),
      'utf8',
    ),
  );
}

/**
 * A test-only `--attribution` file, as `release-scope-round-trip.ts` writes
 * one: the real Section 15 Registry and, for every candidate the scope's
 * import set imports, a test-only assessment whose notices are its declared
 * books, so the gate decides each row on its books.
 */
async function testAttribution(
  tree: { systemPath: string; contentPath: string },
  importKeys: string[],
) {
  const artifact = await importCatalog({
    ...tree,
    remaps: await readCatalogInput('reviewed-remaps.json'),
    curation: await readCatalogInput('reviewed-curation.json'),
    scopeKeys: importKeys,
    wholeCorpus: false,
  });
  const registry = reviewedAdmissionSchema.shape.registry.parse(
    JSON.parse(
      await readFile(
        new URL(
          '../../src/lib/catalog/data/section15-registry.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ),
  );
  const assessments = [
    ...artifact.catalog.entries,
    ...artifact.catalog.resources,
  ]
    .filter((entry) => !entry.attributionFrom)
    .map((entry) => ({
      externalKey: entry.externalKey,
      status: 'confirmed' as const,
      contentFingerprint: '0'.repeat(64),
      mappingFingerprint: '0'.repeat(64),
      evidenceFingerprints: {},
      noticeFingerprints: {},
      requiredNotices: [
        ...new Set(entry.sources.map(({ book }) => book)),
      ].sort(),
      rationale: 'Test-only confirmation (party-sheets-saved).',
      reviewedBy: 'Test fixture',
      reviewedOn: '2026-12-04',
    }));
  return { assessments, registry };
}

export type PartyReleaseBuild = {
  artifactPath: string;
  /** The operator's refusal: a narrowed scope always fails qualification. */
  message: string;
  artifact: CatalogReleaseArtifact;
};

/**
 * A builder of releases of the party scope narrowed to `characters`, over a
 * pinned tree holding exactly its upstream rows' records (and a racial
 * trait's folders). Each build is release `number`, on `previous`'s
 * artifact when given. `dispose` removes the tree and the artifacts.
 */
export async function createPartyReleaseBuilder(characters: readonly string[]) {
  const root = await mkdtemp(join(tmpdir(), 'party-sheet-release-'));
  const manifestPath = join(root, 'campaign-party-v1.json');
  await writeFile(
    manifestPath,
    partyScopeBytes(await narrowedPartyScope(characters)),
  );
  const scope = await openReleaseScope({
    version: 'campaign-party-v1',
    manifestPath,
  });
  const tree = await materializePinnedTree(
    await releasedRecordFiles(scope.importKeys),
  );
  const dispose = async () => {
    await tree.dispose();
    await rm(root, { recursive: true, force: true });
  };
  const attribution = join(root, 'attribution.json');
  try {
    await writeFile(
      attribution,
      JSON.stringify(await testAttribution(tree, scope.importKeys)),
    );
  } catch (error) {
    await dispose();
    throw error;
  }
  async function build({
    number,
    previous,
  }: {
    number: number;
    previous?: string;
  }): Promise<PartyReleaseBuild> {
    const artifactPath = join(root, `release-${number}`, 'release.json');
    await mkdir(dirname(artifactPath), { recursive: true });
    const message = await runCatalogReleaseOperator({
      args: [
        'build',
        '--number',
        String(number),
        '--schema',
        catalogRuntimeCompatibility.schema,
        '--calculation',
        catalogRuntimeCompatibility.calculation,
        '--system',
        tree.systemPath,
        '--content',
        tree.contentPath,
        '--artifact',
        artifactPath,
        '--allow-unverified-checkouts',
        '--attribution',
        attribution,
        '--scope',
        'campaign-party-v1',
        '--scope-manifest',
        manifestPath,
        ...(previous ? ['--previous', previous] : []),
      ],
    }).then(
      () => '',
      (error: unknown) =>
        error instanceof Error ? error.message : String(error),
    );
    const text = await readFile(artifactPath, 'utf8').catch(() => undefined);
    if (text === undefined)
      throw new Error(`The party build wrote no artifact: ${message}`);
    return {
      artifactPath,
      message,
      artifact: await validateCatalogReleaseArtifact(JSON.parse(text)),
    };
  }
  return { build, dispose };
}
