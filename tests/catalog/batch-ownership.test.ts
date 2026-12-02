import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { readLegalRecord } from '../../scripts/catalog/legal-records';
import type { Section15Registry } from '../../src/lib/catalog/admission-schema';
import {
  priorCalculationIdentity,
  supersededCalculationIdentities,
} from '../../src/lib/catalog/calculation-identities';
import { catalogRuntimeCompatibility } from '../../src/lib/catalog/runtime-compatibility';
import {
  bindNoticeFingerprints,
  findCitedNoticeProblems,
  findRecordedBindingProblems,
  readBatchInventory,
  sharedCatalogData,
} from './batch-ownership';
import {
  featReleaseFixtureCalculation,
  findReleaseCompatibilityProblems,
} from './release-compatibility';

// Tests of the #749 checks that read no committed Attribution Assessment or
// evidence: an inventory's recorded bindings, a recorded binding snapshot, a
// cited Registry notice and a release fixture's compatibility. #529's
// inventory gives the real rows.
const spells = readBatchInventory('spells-529.json');

// #296's reviewed Ultimate Combat notice (Paizo PRD licence page, line 387).
const ultimateCombatNotice =
  'Pathfinder Roleplaying Game Ultimate Combat. © 2011, Paizo Publishing, LLC; Authors: Dennis Baker, Jesse Benner, Benjamin Bruck, Jason Bulmahn, Brian J. Cortijo, Jim Groves, Tim Hitchcock, Richard A. Hunt, Colin McComb, Jason Nelson, Tom Phillips, Patrick Renie, Sean K Reynolds, and Russ Taylor.';
const ultimateCombat: Section15Registry[string] = {
  title: 'Pathfinder Roleplaying Game Ultimate Combat',
  notice: ultimateCombatNotice,
  checkedAgainst: 'prd',
  checkedOn: '2026-10-13',
  aliases: [],
  reviewStatus: 'reviewed',
  provenance: ['https://paizo.com/pathfinderRPG/prd/openGameLicense.html'],
};

/** What the scratch copy of #393 changes; every other field kept as recorded. */
const recordedBindingsSchema = z.looseObject({
  candidates: z.array(
    z.looseObject({
      externalKey: z.string(),
      evidenceId: z.string().optional(),
      binding: z.unknown().optional(),
      currentBinding: z
        .looseObject({
          contentFingerprint: z.string(),
          mappingFingerprint: z.string(),
          evidenceFingerprints: z.record(z.string(), z.string()),
          noticeFingerprints: z.record(z.string(), z.string()),
        })
        .optional(),
    }),
  ),
});

describe('a batch own rows check', () => {
  it('keeps currentBinding authoritative and refuses malformed supplemental hashes rather than falling back to legacy binding', () => {
    const root = mkdtempSync(join(tmpdir(), 'ownership-current-binding-'));
    try {
      const path = join(root, 'inventory.json');
      const raw = recordedBindingsSchema.parse(
        readLegalRecord('racial-traits-393.json'),
      );
      const subject = raw.candidates.find(
        (row) => row.externalKey === 'pf1-content/Mb0hz0BAj51wOmUr',
      );
      const expected = subject?.currentBinding;
      if (!subject?.evidenceId || !expected)
        throw new Error('Missing #393 binding');
      subject.binding = {
        contentFingerprint: '0'.repeat(64),
        mappingFingerprint: expected.mappingFingerprint,
        evidenceFingerprint: expected.evidenceFingerprints[subject.evidenceId],
        noticeFingerprints: expected.noticeFingerprints,
      };
      writeFileSync(path, JSON.stringify(raw));
      const parsed = readBatchInventory(
        'racial-traits-393.json',
        JSON.parse(readFileSync(path, 'utf8')),
      ).candidates.find((row) => row.externalKey === subject.externalKey);
      expect(parsed?.kind === 'assessed' && parsed.recorded).toMatchObject({
        kind: 'snapshot',
        contentFingerprint: expected.contentFingerprint,
        evidenceFingerprints: expected.evidenceFingerprints,
      });
      expected.evidenceFingerprints['race-740-rule-Mb0hz0BAj51wOmUr'] =
        'not-a-fingerprint';
      writeFileSync(path, JSON.stringify(raw));
      expect(() =>
        readBatchInventory(
          'racial-traits-393.json',
          JSON.parse(readFileSync(path, 'utf8')),
        ),
      ).toThrow();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('a recorded binding snapshot', () => {
  const [row] = spells.candidates;
  if (row?.kind !== 'assessed' || row.recorded.kind !== 'snapshot')
    throw new Error('Missing #529 binding');
  const { evidenceId, recorded } = row;
  const evidenceFingerprint = recorded.evidenceFingerprints[evidenceId];
  if (!evidenceFingerprint)
    throw new Error('Missing #529 evidence fingerprint');
  const current = {
    contentFingerprint: recorded.contentFingerprint,
    mappingFingerprint: recorded.mappingFingerprint,
    evidenceFingerprints: {
      [evidenceId]: evidenceFingerprint,
    },
    noticeFingerprints: bindNoticeFingerprints({
      requiredNotices: row.requiredNotices,
    }),
  };
  const snapshot = {
    contentFingerprint: recorded.contentFingerprint,
    mappingFingerprint: recorded.mappingFingerprint,
    evidenceFingerprint,
    noticeFingerprints: current.noticeFingerprints,
  };

  it('accepts either snapshot shape with notice fingerprints from a corrected Registry', () => {
    const corrected = {
      ...current,
      noticeFingerprints: bindNoticeFingerprints({
        requiredNotices: row.requiredNotices,
        registry: { ...sharedCatalogData.registry, PZO1118: ultimateCombat },
      }),
    };
    expect(
      findRecordedBindingProblems({
        recorded: snapshot,
        current: corrected,
        evidenceId,
      }),
    ).toEqual([]);
    expect(
      findRecordedBindingProblems({
        recorded: current,
        current: corrected,
        evidenceId,
      }),
    ).toEqual([]);
  });

  it('rejects a changed content, mapping or evidence fingerprint or notice code', () => {
    for (const field of ['contentFingerprint', 'mappingFingerprint'] as const)
      expect(
        findRecordedBindingProblems({
          recorded: snapshot,
          current: { ...current, [field]: '0'.repeat(64) },
          evidenceId,
        }),
      ).toEqual(['content, mapping or evidence binding differs']);
    expect(
      findRecordedBindingProblems({
        recorded: snapshot,
        current: { ...current, evidenceFingerprints: { [evidenceId]: '0' } },
        evidenceId,
      }),
    ).toEqual(['content, mapping or evidence binding differs']);
    expect(
      findRecordedBindingProblems({
        recorded: snapshot,
        current: { ...current, noticeFingerprints: { PZO1110: '0' } },
        evidenceId,
      }),
    ).toEqual(['notice codes differ']);
  });
});

describe('a cited Registry notice check', () => {
  // #530 recorded the defective pf1-content Ultimate Combat line it observed.
  const citation = {
    key: 'pf1-content/notice/1f140446831e591d9fe1c75ca40740def94b6a1a5064f04ce94573a4205f1747',
    textSha256:
      '1f140446831e591d9fe1c75ca40740def94b6a1a5064f04ce94573a4205f1747',
  };
  const cited = sharedCatalogData.registry[citation.key];
  if (!cited) throw new Error(citation.key);

  it('accepts an in-place correction of the cited notice text', () => {
    expect(findCitedNoticeProblems(citation)).toEqual([]);
    expect(
      findCitedNoticeProblems({
        ...citation,
        registry: {
          ...sharedCatalogData.registry,
          [citation.key]: { ...cited, notice: ultimateCombatNotice },
        },
      }),
    ).toEqual([]);
  });

  it('rejects a removed notice and a recorded hash that is not its key', () => {
    const { [citation.key]: _removed, ...withoutCited } =
      sharedCatalogData.registry;
    expect(
      findCitedNoticeProblems({ ...citation, registry: withoutCited }),
    ).toEqual([`${citation.key}: no longer in the Registry`]);
    expect(
      findCitedNoticeProblems({ ...citation, textSha256: '0'.repeat(64) }),
    ).toEqual([
      `${citation.key}: recorded text hash ${'0'.repeat(64)} is not its key`,
    ]);
  });
});

describe('a release fixture compatibility check', () => {
  const recordedCalculation = featReleaseFixtureCalculation;
  const schema = catalogRuntimeCompatibility.schema;

  it('accepts the identity the release recorded, whatever the current one', () => {
    expect(
      findReleaseCompatibilityProblems({
        compatibility: { schema, calculation: recordedCalculation },
        recordedCalculation,
      }),
    ).toEqual([]);
    expect([
      catalogRuntimeCompatibility.calculation,
      priorCalculationIdentity,
      ...supersededCalculationIdentities,
    ]).toContain(recordedCalculation);
  });

  it('rejects another identity, an unknown one or another schema', () => {
    const oldest = supersededCalculationIdentities.at(-1) ?? '';
    expect(
      findReleaseCompatibilityProblems({
        compatibility: { schema, calculation: oldest },
        recordedCalculation,
      }),
    ).toEqual([
      `calculation ${oldest} is not the recorded ${recordedCalculation}`,
    ]);
    expect(
      findReleaseCompatibilityProblems({
        compatibility: { schema, calculation: 'sha256:unknown' },
        recordedCalculation: 'sha256:unknown',
      }),
    ).toEqual(['calculation sha256:unknown is not a known identity']);
    expect(
      findReleaseCompatibilityProblems({
        compatibility: {
          schema: 'character-sheet-v0',
          calculation: recordedCalculation,
        },
        recordedCalculation,
      }),
    ).toEqual(['schema character-sheet-v0 is not character-sheet-v1']);
  });
});
