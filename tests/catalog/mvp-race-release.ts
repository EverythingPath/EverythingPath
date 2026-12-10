import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parse } from 'yaml';
import { pins } from '../../scripts/catalog/inventory';
import { importCatalog } from '../../scripts/catalog/import';
import { runCatalogReleaseOperator } from '../../scripts/catalog/release-operator';
import { readReleaseScope } from '../../scripts/catalog/release-scope';
import { reviewedAdmissionSchema } from '../../src/lib/catalog/admission-schema';
import {
  validateCatalogReleaseArtifact,
  type CatalogReleaseArtifact,
} from '../../src/lib/catalog/release-schema';
import { catalogRuntimeCompatibility } from '../../src/lib/catalog/runtime-compatibility';
import { materializePinnedTree, pinnedStore } from './pinned-sources';
import { releasedRecordFiles } from './released-entries';
import {
  readCommittedManifest,
  roundTripManifest,
} from './release-scope-round-trip';

/**
 * race-hold-740 (PRD #251): one scoped Catalog Release of a reduced
 * campaign-mvp-v1 holding `rows`, built by the operator's `build --scope
 * campaign-mvp-v1 --scope-manifest …` from the pinned store, as
 * `party-sheet-release.ts` builds a narrowed party scope. Its tree holds each
 * imported row's record and, for a racial trait, its folder records
 * (`releasedRecordFiles`), so the importer links each race's standard
 * Racial Traits as the full build does, and each weapon record a Weapon
 * Familiarity trait resolves (`familiarityWeaponFiles`). The reduced copy
 * drifts from the committed scope, so it never qualifies; the gates still
 * write the artifact.
 */

const strings = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];

/** A weapon name as the importer matches it: lower case, letters and digits. */
const compactName = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]/g, '');

const recordOf = (text: string) => {
  const record: unknown = parse(text);
  return typeof record === 'object' && record !== null
    ? (record as { type?: unknown; system?: Record<string, unknown> })
    : {};
};

/** The weapon names, compacted, the `weaponProf` of the records in `files` gives. */
async function familiarityNames(files: readonly string[]) {
  const names = new Set<string>();
  for (const file of files) {
    const { system } = recordOf(
      await readFile(join(pinnedStore, file), 'utf8'),
    );
    for (const name of strings(system?.weaponProf))
      names.add(compactName(name));
  }
  return names;
}

/** Whether a store record's text is a weapon with a base type in `names`. */
function weaponNaming(text: string, names: ReadonlySet<string>) {
  if (!/^type: weapon$/m.test(text)) return false;
  const record = recordOf(text);
  return (
    record.type === 'weapon' &&
    strings(record.system?.baseTypes).some((baseType) =>
      names.has(compactName(baseType)),
    )
  );
}

/**
 * The store files of every weapon record whose base type a racial trait in
 * `files` names in its `weaponProf`. The importer resolves each such name
 * against the base types of every weapon record it loads
 * (`scripts/catalog/racial-traits.ts`, `weaponProficiencies`), so the tree
 * holds each of them beside the imported records. The scope already imports
 * some of them through description links (the Elf's bows, longsword and
 * rapier, the Halfling's sling); `buildMvpRaceRelease`'s union keeps one copy
 * of each. The others, such as the Dwarf's Battle Axe, Heavy Pick and
 * Warhammer and the Half-Orc's Falchion and Greataxe, only this adds.
 */
async function familiarityWeaponFiles(files: readonly string[]) {
  const names = await familiarityNames(files);
  const weapons: string[] = [];
  if (names.size === 0) return weapons;
  for (const repo of ['pf1', 'pf1-content'] as const) {
    const directory = `${repo}/${pins[repo].directory}`;
    for (const path of await readdir(join(pinnedStore, directory), {
      recursive: true,
    }))
      if (
        path.endsWith('.yaml') &&
        weaponNaming(
          await readFile(join(pinnedStore, directory, path), 'utf8'),
          names,
        )
      )
        weapons.push(`${directory}/${path}`);
  }
  return weapons.sort();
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
 * A test-only `--attribution` file: the real Section 15 Registry and, for
 * every candidate the scope imports, a test-only assessment whose notices
 * are its declared books, so the gate decides each row on its books.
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
      rationale: 'Test-only confirmation (race-hold-740).',
      reviewedBy: 'Test fixture',
      reviewedOn: '2026-12-06',
    }));
  return { assessments, registry };
}

export type MvpRaceRelease = {
  artifactPath: string;
  /** The operator's refusal: a reduced scope always fails qualification. */
  message: string;
  artifact: CatalogReleaseArtifact;
  /** Removes the tree and the artifact. */
  dispose: () => Promise<void>;
};

/** Builds release 1 of a reduced campaign-mvp-v1 holding `rows`. */
export async function buildMvpRaceRelease(
  rows: string[],
): Promise<MvpRaceRelease> {
  const root = await mkdtemp(join(tmpdir(), 'mvp-race-release-'));
  const dispose = () => rm(root, { recursive: true, force: true });
  try {
    const manifestPath = join(root, 'campaign-mvp-v1.json');
    await writeFile(
      manifestPath,
      JSON.stringify(roundTripManifest(await readCommittedManifest(), rows)),
    );
    const scope = await readReleaseScope({
      version: 'campaign-mvp-v1',
      manifestPath,
    });
    const records = await releasedRecordFiles(scope.importKeys);
    const tree = await materializePinnedTree([
      ...new Set([...records, ...(await familiarityWeaponFiles(records))]),
    ]);
    try {
      const attribution = join(root, 'attribution.json');
      await writeFile(
        attribution,
        JSON.stringify(await testAttribution(tree, scope.importKeys)),
      );
      const artifactPath = join(root, 'release-1', 'release.json');
      await mkdir(dirname(artifactPath), { recursive: true });
      const message = await runCatalogReleaseOperator({
        args: [
          'build',
          '--number',
          '1',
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
          'campaign-mvp-v1',
          '--scope-manifest',
          manifestPath,
        ],
      }).then(
        () => '',
        (error: unknown) =>
          error instanceof Error ? error.message : String(error),
      );
      const text = await readFile(artifactPath, 'utf8').catch(() => undefined);
      if (text === undefined)
        throw new Error(`The race build wrote no artifact: ${message}`);
      return {
        artifactPath,
        message,
        artifact: await validateCatalogReleaseArtifact(JSON.parse(text)),
        dispose,
      };
    } finally {
      await tree.dispose();
    }
  } catch (error) {
    await dispose();
    throw error;
  }
}
