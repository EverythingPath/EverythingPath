// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { AttributionPath } from '../../scripts/catalog/admission';
import {
  committedAttribution227Matches,
  matchesSha256,
  type Attribution227Match,
} from '../../scripts/catalog/attribution/attribution-227-matches';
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
