// @vitest-environment node
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { buildAssessmentBinding } from '../../scripts/catalog/admission';
import { importCatalog } from '../../scripts/catalog/import';
import { createCatalogRelease } from '../../scripts/catalog/release';
import { buildLegalPageData } from '../../src/lib/catalog/legal-page-data';
import { legalResources } from '../../src/lib/catalog/reviewed-data';
import { section15Registry } from '../../src/lib/catalog/section15-registry-data';

// pbl-notice-dir: a Registry notice whose provenance alone changes (its
// confirmation named by the file's name, without the directory) is published
// once on a release built on an earlier one, as that release published it.
const oldProvenance =
  'confirmation: scripts/catalog/legal/section15-confirmations-716.json#PZO9451';
const newProvenance = 'confirmation: section15-confirmations-716.json#PZO9451';

it('keeps one notice, the earlier release’s, when a release on top of it changes only the provenance', async () => {
  const root = await mkdtemp(join(tmpdir(), 'registry-provenance-release-'));
  try {
    const system = join(root, 'system');
    const content = join(root, 'content');
    await mkdir(join(system, 'public'), { recursive: true });
    await mkdir(join(system, 'packs/feats'), { recursive: true });
    await mkdir(join(content, 'src'), { recursive: true });
    await writeFile(
      join(system, 'public/system.json'),
      JSON.stringify({ version: '11.11', packs: [{ name: 'feats' }] }),
    );
    await writeFile(
      join(content, 'module.json'),
      JSON.stringify({ version: '11.4.0', packs: [] }),
    );
    await writeFile(
      join(system, 'packs/feats/fixture.yaml'),
      JSON.stringify({
        _id: 'FixtureFeat',
        _key: '!items!FixtureFeat',
        name: 'Fixture feat',
        type: 'feat',
        system: {},
      }),
    );
    const artifact = await importCatalog({
      systemPath: system,
      contentPath: content,
      remaps: [],
      wholeCorpus: false,
    });
    const entry = artifact.catalog.entries[0]!;
    const evidence = {
      review: { content: 'Synthetic whole-content comparison' },
    };
    const notice = (provenance: string) => ({
      BOOK: {
        title: 'Fixture book',
        notice: 'Printed notice',
        checkedAgainst: 'printed' as const,
        checkedOn: '2026-10-03',
        aliases: [],
        reviewStatus: 'reviewed' as const,
        provenance: [provenance],
      },
    });
    const attribution = (provenance: string) => {
      const registry = notice(provenance);
      return {
        evidence,
        registry,
        assessments: [
          {
            externalKey: entry.externalKey,
            status: 'confirmed' as const,
            ...buildAssessmentBinding({
              entry,
              artifact,
              evidence,
              registry,
              requiredNotices: ['BOOK'],
              evidenceIds: ['review'],
            }),
            requiredNotices: ['BOOK'],
            rationale: 'Synthetic review',
            reviewedBy: 'Fixture',
            reviewedOn: '2026-10-03',
          },
        ],
      };
    };
    const options = {
      artifact,
      legalResources,
      inputValues: {
        remaps: [],
        curation: [],
        localData: [],
        parsers: 'test-parser',
        sanitizers: 'test-sanitizer',
        ruleResources: [],
      },
      compatibility: { schema: 'sheet-v1', calculation: 'facts-v1' },
    };
    const superset = (
      release: Awaited<ReturnType<typeof createCatalogRelease>>,
    ) =>
      release.batches
        .flat()
        .find((row) => row.key === 'permanentNoticeSuperset')?.payload as {
        id: string;
        provenance: string[];
      }[];
    const prior = await createCatalogRelease({
      ...options,
      attribution: attribution(oldProvenance),
      releaseNumber: 1,
    });
    const next = await createCatalogRelease({
      ...options,
      attribution: attribution(newProvenance),
      previous: prior,
      releaseNumber: 2,
    });
    expect(superset(prior).filter((row) => row.id === 'registry:BOOK')).toEqual(
      [expect.objectContaining({ provenance: [oldProvenance] })],
    );
    expect(superset(next).filter((row) => row.id === 'registry:BOOK')).toEqual([
      expect.objectContaining({ provenance: [oldProvenance] }),
    ]);
    expect(superset(next)).toEqual(superset(prior));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);

it('publishes each of the 129 confirmed PCGen blocks once over an earlier superset that names them by the old path', () => {
  const codes = Object.keys(section15Registry).filter(
    (key) =>
      key.startsWith('pcgen:') &&
      section15Registry[key]!.provenance.some((line) =>
        line.startsWith('confirmation: '),
      ),
  );
  expect(codes).toHaveLength(129);
  const page = (
    permanentNoticeSuperset: Parameters<
      typeof buildLegalPageData
    >[0]['permanentNoticeSuperset'],
  ) =>
    buildLegalPageData({
      registry: section15Registry,
      resources: legalResources,
      requiredNotices: codes,
      permanentNoticeSuperset,
    }).permanentNoticeSuperset;
  const current = page(legalResources.permanentNoticeSuperset);
  const earlier = current.map((row) => ({
    ...row,
    provenance: row.provenance.map((line) =>
      line.replace(
        'confirmation: section15-confirmations-716.json#',
        'confirmation: scripts/catalog/legal/section15-confirmations-716.json#',
      ),
    ),
  }));
  const rebuilt = page([...earlier, ...legalResources.permanentNoticeSuperset]);
  expect(rebuilt).toEqual(earlier);
  expect(new Set(rebuilt.map((row) => row.id)).size).toBe(rebuilt.length);
  expect(
    rebuilt.filter((row) =>
      row.provenance.some((line) =>
        line.startsWith(
          'confirmation: scripts/catalog/legal/section15-confirmations-716.json#',
        ),
      ),
    ),
  ).toHaveLength(129);
});
