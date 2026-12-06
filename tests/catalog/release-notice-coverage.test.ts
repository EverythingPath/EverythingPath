// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type * as AdmissionModule from '../../scripts/catalog/admission';
import type { AttributionPath } from '../../scripts/catalog/admission';
import {
  committedAttribution227Matches,
  matchesSha256,
  type Attribution227Match,
} from '../../scripts/catalog/attribution/attribution-227-matches';
import {
  noticeCoverage,
  uncoveredAdmissions,
} from '../../scripts/catalog/notice-coverage';
import { section15Registry } from '../../src/lib/catalog/section15-registry-data';
import { cleaveReleases } from './cleave-release-fixture';

// Per-book licensing (owner, 2026-11-25; pbl-register-only): a release admits
// an entry only when every book it comes from, and every notice its stored
// assessment required, has a reviewed notice in the register, as the gate
// decides it on the register and stored notices alone.

/** Cleave with no declared book, its scripted match giving `books`. */
async function cleaveOnMatch(books: readonly [string, ...string[]] | null) {
  const cleave = await cleaveReleases();
  const entry = { ...cleave.entry, sources: [] };
  const artifact = {
    ...cleave.artifact,
    catalog: { ...cleave.artifact.catalog, entries: [entry] },
  };
  // Its stored notice CRB, as a stored assessment's notices are given.
  const attribution = {
    registry: cleave.registry,
    storedNotices: { [entry.externalKey]: ['CRB'] },
  };
  const matches: Attribution227Match[] = books
    ? [
        {
          externalKey: entry.externalKey,
          name: entry.name,
          kind: entry.detail.kind,
          status: 'matched',
          evidence: [
            {
              kind: 'reviewed-override',
              books,
              assessment: {
                externalKey: entry.externalKey,
                status: 'confirmed',
                reviewedOn: '2026-10-07',
              },
            },
          ],
          classes: [],
        },
      ]
    : [];
  const attributionPath: AttributionPath = {
    kind: 'declared-book',
    rule: { exceptions: [] },
    matches: {
      binding: {
        ...committedAttribution227Matches.binding,
        matchesSha256: matchesSha256(matches),
      },
      matches,
    },
  };
  return {
    ...cleave,
    release: () =>
      cleave.createCatalogRelease({
        ...cleave.options,
        artifact,
        attribution,
        attributionPath,
        releaseNumber: 1,
      }),
  };
}

describe('a release on the register', () => {
  it('admits Cleave on its declared book with no assessment or evidence', async () => {
    const { createCatalogRelease, options, registry, entry, row } =
      await cleaveReleases();
    const release = await createCatalogRelease({
      ...options,
      attribution: { registry },
      releaseNumber: 1,
    });
    expect(row(release, entry.externalKey)).toMatchObject({ name: 'Cleave' });
    expect(row(release, 'requiredNotices')).toEqual(['CRB']);
  });

  it('admits a row on a scripted match whose book has a reviewed notice', async () => {
    const covered = await cleaveOnMatch(['CRB']);
    const release = await covered.release();
    expect(covered.row(release, 'pf1/Cleave')).toMatchObject({
      name: 'Cleave',
    });
  });

  it('holds a row whose scripted match’s book has no reviewed notice, and builds the release without it', async () => {
    // The scripted match gives Cleave PZO9493, which the register lacks.
    const uncovered = await cleaveOnMatch(['PZO9493']);
    const release = await uncovered.release();
    expect(uncovered.row(release, 'pf1/Cleave')).toBeUndefined();
    expect(uncovered.row(release, 'holds:pf1/Cleave')).toMatchObject({
      reason:
        'Held under #227: scripted match PZO9493 via reviewed book override (confirmed assessment pf1/Cleave of 2026-10-07) lacks reviewed notices: PZO9493.',
      requiredNotices: ['CRB', 'PZO9493'],
      missingNotices: ['PZO9493'],
    });
    expect(uncovered.row(release, 'requiredNotices')).toEqual([]);
  });

  it('holds a row whose stored notice has no reviewed notice, and builds the release without it', async () => {
    const { createCatalogRelease, options, original, row } =
      await cleaveReleases();
    const release = await createCatalogRelease({
      ...options,
      attribution: {
        ...original,
        storedNotices: { 'pf1/Cleave': ['CRB', 'PZO9999'] },
      },
      releaseNumber: 1,
    });
    expect(row(release, 'pf1/Cleave')).toBeUndefined();
    expect(row(release, 'holds:pf1/Cleave')).toMatchObject({
      reason:
        'Held under #227: declared book CRB lacks reviewed notices: PZO9999.',
      requiredNotices: ['CRB', 'PZO9999'],
      missingNotices: ['PZO9999'],
    });
    expect(row(release, 'requiredNotices')).toEqual([]);
  });

  it('requires and credits a stored notice, and holds its row while the register lacks it', async () => {
    const { createCatalogRelease, options, registry, entry, row } =
      await cleaveReleases();
    const { PZO1116: bestiary2 } = section15Registry;
    if (!bestiary2) throw new Error('The Registry has no PZO1116 record.');
    const credited = await createCatalogRelease({
      ...options,
      attribution: {
        registry: { ...registry, PZO1116: bestiary2 },
        storedNotices: { [entry.externalKey]: ['PZO1116'] },
      },
      releaseNumber: 1,
    });
    expect(row(credited, entry.externalKey)).toMatchObject({ name: 'Cleave' });
    expect(row(credited, 'requiredNotices')).toEqual(['CRB', 'PZO1116']);
    expect(row(credited, 'permanentNoticeSuperset')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'registry:PZO1116',
          text: bestiary2.notice,
        }),
      ]),
    );
    // Without its record, the row is held and nothing requires PZO1116.
    const held = await createCatalogRelease({
      ...options,
      attribution: {
        registry,
        storedNotices: { [entry.externalKey]: ['PZO1116'] },
      },
      releaseNumber: 1,
    });
    expect(row(held, entry.externalKey)).toBeUndefined();
    expect(row(held, 'requiredNotices')).toEqual([]);
  });
});

/**
 * The release's coverage refusal (`release.ts`, `buildLegalRows`) guards
 * against a gate defect: on books the gate itself holds every row its
 * register does not cover, so a release reaches the refusal only through a
 * gate result that admits such a row. Each case hands the coverage functions
 * one, and a release a gate that returns one.
 */
describe('the coverage refusal of an admitted row the register does not cover', () => {
  const cleave = (requiredNotices: string[], missingNotices: string[]) => ({
    externalKey: 'pf1/Cleave',
    name: 'Cleave',
    reason: 'Admitted under #227: declared book CRB.',
    requiredNotices,
    missingNotices,
    evidence: [],
  });
  const gate = (admitted: ReturnType<typeof cleave>[]) => ({
    admitted,
    held: [],
    dependentOmissions: [],
    failures: [],
  });
  /** A release whose gate admits Cleave with `missing` added to its notices. */
  async function releaseAdmitting(missing: string) {
    vi.resetModules();
    vi.doMock('../../scripts/catalog/admission', async (importOriginal) => {
      const actual = await importOriginal<typeof AdmissionModule>();
      return {
        ...actual,
        assessCatalogAdmission: (
          input: Parameters<typeof actual.assessCatalogAdmission>[0],
        ) => {
          const result = actual.assessCatalogAdmission(input);
          return {
            ...result,
            admitted: result.admitted.map((row) =>
              row.externalKey === 'pf1/Cleave'
                ? {
                    ...row,
                    requiredNotices: [...row.requiredNotices, missing].sort(),
                    missingNotices: [missing],
                  }
                : row,
            ),
          };
        },
      };
    });
    try {
      const { createCatalogRelease, options, original } =
        await cleaveReleases();
      return await createCatalogRelease({
        ...options,
        attribution: original,
        releaseNumber: 1,
      }).then(
        () => 'built',
        (error: unknown) => String(error),
      );
    } finally {
      vi.doUnmock('../../scripts/catalog/admission');
      vi.resetModules();
    }
  }

  it('names an admitted row whose book has no reviewed notice', async () => {
    const result = gate([
      cleave(['CRB'], []),
      { ...cleave(['PZO9493'], ['PZO9493']), externalKey: 'pf1/Dodge' },
    ]);
    expect(
      uncoveredAdmissions({
        admitted: result.admitted,
        coverage: noticeCoverage(result),
      }),
    ).toEqual(['pf1/Dodge (no reviewed notice: PZO9493)']);
    expect(await releaseAdmitting('PZO9493')).toBe(
      'Error: Catalog Release notice coverage failed: pf1/Cleave (no reviewed notice: PZO9493).',
    );
  });

  it('names an admitted row whose stored notice has no reviewed notice', async () => {
    const result = gate([cleave(['CRB', 'PZO9999'], ['PZO9999'])]);
    expect(
      uncoveredAdmissions({
        admitted: result.admitted,
        coverage: noticeCoverage(result),
      }),
    ).toEqual(['pf1/Cleave (no reviewed notice: PZO9999)']);
    expect(await releaseAdmitting('PZO9999')).toBe(
      'Error: Catalog Release notice coverage failed: pf1/Cleave (no reviewed notice: PZO9999).',
    );
  });
});
