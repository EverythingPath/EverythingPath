// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import type { Section15Confirmation } from '../../scripts/catalog/section15/section15-confirmations';
import {
  mapEntry,
  upstreamRecord,
  type PreviewEntry,
} from '../../scripts/catalog/map';
import { committedStoredNotices } from '../../scripts/catalog/stored-required-notices';
import type { Section15Registry } from '../../src/lib/catalog/admission-schema';
import { buildLegalPageData } from '../../src/lib/catalog/legal-page-data';
import { legalResources } from '../../src/lib/catalog/legal-resources-data';
import { draftedSection15, settledSection15 } from './section15-drafted';

// #716 P10a, plan §7 "Candidate eligibility": the gate with #716 candidates
// from pinned PCGen records. The confirmations are the matcher's over the
// pinned files (`settledSection15`), as the implementer would write them
// (drafted), with six marked checked here in memory only, as the
// orchestrator's record step would after Sol's review.
const receipt = {
  status: 'checked' as const,
  reviewedBy: 'Sol (AI review) for the owner',
  reviewedOn: '2026-10-20',
  receipt: 'reviewer-20261020-000000-1',
};
const settled = await settledSection15();
const asWritten = draftedSection15({
  confirmations: settled.state.previous,
  registry: settled.state.registry,
});
const confirmationOf = (code: string) => {
  const confirmation = asWritten.confirmations.find((row) => row.code === code);
  if (!confirmation) throw new Error(`No confirmation ${code}.`);
  return confirmation;
};
const checkedCodes = [
  'PZO1140',
  'PZO9213',
  'PZO9450',
  'PZO9451',
  'PZO9452',
  'PZO9464',
];
const checked: Section15Confirmation[] = asWritten.confirmations.map((row) =>
  checkedCodes.includes(row.code) ? { ...row, review: receipt } : row,
);
/** The Registry once the record step has checked those books' confirmations. */
const registry: Section15Registry = Object.fromEntries(
  Object.entries(asWritten.registry).map(([key, notice]) => [
    key,
    checkedCodes.some((code) => key === `pcgen:${code}`)
      ? { ...notice, reviewStatus: 'reviewed', checkedOn: receipt.reviewedOn }
      : notice,
  ]),
);
const registryKeyOf = (code: string) => {
  const key = confirmationOf(code).registry.key;
  if (!key) throw new Error(`${code} has no Registry notice.`);
  return key;
};

/** A #716 archetype as the importer will emit it: an `everythingpath/` key with its PCGen locator and book code. */
function pcgenArchetype({
  slug,
  file,
  key,
  name,
  book,
}: {
  slug: string;
  file: string;
  key: string;
  name: string;
  book: string;
}): PreviewEntry {
  return {
    externalKey: `everythingpath/${slug}`,
    upstreamKey: `pcgen:${file}#${key}`,
    pack: file.slice(0, file.lastIndexOf('/')),
    name,
    detail: { kind: 'archetype', classKeys: [], replaces: [], adds: [] },
    description: `<p>${name}.</p>`,
    sources: [{ book }],
    modifiers: [],
    unsupported: [],
  };
}
// roleplaying_game/ultimate_wilderness/uw_abilities_class.lst:120
const herbalist = pcgenArchetype({
  slug: 'alchemist-herbalist',
  file: 'roleplaying_game/ultimate_wilderness/uw_abilities_class.lst',
  key: 'Alchemist Archetype ~ Herbalist',
  name: 'Herbalist',
  book: 'PZO1140',
});
// player_companion/champions_of_corruption/coc_abilities_class.lst:12
const dreadVanguard = pcgenArchetype({
  slug: 'paladin-dread-vanguard',
  file: 'player_companion/champions_of_corruption/coc_abilities_class.lst',
  key: 'Paladin Archetype ~ Dread Vanguard',
  name: 'Dread Vanguard',
  book: 'PZO9450',
});
// player_companion/ranged_tactics_toolbox/rtt_abilities_class.lst:39
const primalHunter = pcgenArchetype({
  slug: 'barbarian-primal-hunter',
  file: 'player_companion/ranged_tactics_toolbox/rtt_abilities_class.lst',
  key: 'Barbarian Archetype ~ Primal Hunter',
  name: 'Primal Hunter',
  book: 'PZO9452',
});
// player_companion/advanced_class_origins/aco_abilities_class.lst:10
const twilightSage = pcgenArchetype({
  slug: 'arcanist-twilight-sage',
  file: 'player_companion/advanced_class_origins/aco_abilities_class.lst',
  key: 'Arcanist Archetype ~ Twilight Sage',
  name: 'Twilight Sage',
  book: 'PZO9451',
});
/**
 * The #328 Ghoran (`pf1/2mWMyKiPWk6Y8cNx`, PZO1140 p. 15) with its committed
 * stored notices; a stand-in body, since the gate reads only its key,
 * sources and stored notices here.
 */
const ghoran: PreviewEntry = {
  externalKey: 'pf1/2mWMyKiPWk6Y8cNx',
  upstreamKey: 'pf1/2mWMyKiPWk6Y8cNx',
  pack: 'races',
  name: 'Ghoran',
  detail: { kind: 'feat', featTypes: [], repeatable: 'unreviewed' },
  description: '<p>Ghoran.</p>',
  sources: [{ book: 'PZO1140', pages: '15' }],
  modifiers: [],
  unsupported: [],
};
const ghoranNotices = committedStoredNotices[ghoran.externalKey];
if (!ghoranNotices) throw new Error('No #328 Ghoran stored notices.');
/** The #227 rule admits the Ghoran on its book. */
const ghoranOnItsBook = expect.objectContaining({
  externalKey: ghoran.externalKey,
  reason: 'Admitted under #227: declared book PZO1140.',
});

function artifactOf(entries: PreviewEntry[]) {
  return {
    catalog: { entries, resources: [] as PreviewEntry[] },
    comparison: {
      packs: [],
      records: entries.map((entry) => ({
        repo: entry.upstreamKey.startsWith('pcgen:') ? 'pcgen' : 'pf1',
        pack: entry.pack,
        path: entry.upstreamKey,
        externalKey: entry.upstreamKey,
        name: entry.name,
        status: 'admitted' as const,
        reason: 'In scope',
      })),
    },
  };
}
/** The gate over these candidates and the #328 Ghoran. */
function gate({
  candidates,
  confirmations = checked,
  currentSha256,
}: {
  candidates: { entry: PreviewEntry; requiredNotices: readonly string[] }[];
  confirmations?: Section15Confirmation[];
  currentSha256?: (path: string) => string | undefined;
}) {
  const artifact = artifactOf([
    ...candidates.map(({ entry }) => entry),
    ghoran,
  ]);
  return assessCatalogAdmission({
    artifact,
    registry,
    // Each candidate's notices, as its stored assessment's are given.
    storedNotices: Object.fromEntries([
      ...candidates.map(({ entry, requiredNotices }) => [
        entry.externalKey,
        requiredNotices,
      ]),
      [ghoran.externalKey, ghoranNotices],
    ]),
    section15: { confirmations, ...(currentSha256 ? { currentSha256 } : {}) },
  });
}

describe('a #716 candidate of a matched book', () => {
  const uwNotice = registryKeyOf('PZO1140');
  const herbalistNotices = ['pcgen:PZO1140', uwNotice];

  it('requires the Ultimate Wilderness notice and pcgen:PZO1140', () => {
    const result = gate({
      candidates: [{ entry: herbalist, requiredNotices: herbalistNotices }],
    });
    expect(result.admitted).toEqual([
      expect.objectContaining({
        externalKey: herbalist.externalKey,
        requiredNotices: herbalistNotices,
        missingNotices: [],
      }),
      ghoranOnItsBook,
    ]);
    expect(result.requiredNotices).toEqual(herbalistNotices);
  });

  it('counts PCGen’s block for the #328 Ghoran too (owner, 2026-10-30)', () => {
    const ghoranWithBlock = {
      ...ghoran,
      externalKey: 'pf1/ghoran-requiring-pcgen-block',
      upstreamKey: 'pf1/ghoran-requiring-pcgen-block',
    };
    const result = gate({
      candidates: [
        { entry: herbalist, requiredNotices: herbalistNotices },
        {
          entry: ghoranWithBlock,
          requiredNotices: ['PZO1140', 'pcgen:PZO1140'],
        },
      ],
    });
    // #716 decision 5, extended to every candidate: the book's code reads
    // as its notices. The Ghoran is decided on its declared book (#227).
    expect(result.admitted).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          externalKey: ghoran.externalKey,
          requiredNotices: herbalistNotices,
          missingNotices: [],
        }),
        expect.objectContaining({
          externalKey: ghoranWithBlock.externalKey,
          requiredNotices: herbalistNotices,
          missingNotices: [],
        }),
      ]),
    );
    expect(result.admitted.map(({ externalKey }) => externalKey)).toEqual([
      herbalist.externalKey,
      ghoranWithBlock.externalKey,
      ghoran.externalKey,
    ]);
  });

  it('admits a Champions of Corruption archetype requiring both readings of its own line', () => {
    const notices = [registryKeyOf('PZO9450'), 'pcgen:PZO9450'].sort();
    const result = gate({
      candidates: [{ entry: dreadVanguard, requiredNotices: notices }],
    });
    expect(result.admitted).toEqual([
      expect.objectContaining({
        externalKey: dreadVanguard.externalKey,
        requiredNotices: notices,
      }),
      ghoranOnItsBook,
    ]);
  });

  it('admits an Advanced Class Origins archetype on PCGen’s block alone, as its book has no Registry notice', () => {
    const result = gate({
      candidates: [{ entry: twilightSage, requiredNotices: ['pcgen:PZO9451'] }],
    });
    expect(result.admitted).toEqual([
      expect.objectContaining({ requiredNotices: ['pcgen:PZO9451'] }),
      ghoranOnItsBook,
    ]);
  });

  it('publishes pcgen:PZO9451 on the legal page for a release with that archetype, and not without', () => {
    const page = (requiredNotices: string[]) =>
      buildLegalPageData({
        registry,
        resources: legalResources,
        permanentNoticeSuperset: [],
        requiredNotices,
      }).sections[1]?.notices.find(({ id }) => id === 'registry:pcgen:PZO9451');
    const withArchetype = gate({
      candidates: [{ entry: twilightSage, requiredNotices: ['pcgen:PZO9451'] }],
    });
    expect(page(withArchetype.requiredNotices)?.text).toBe(
      registry['pcgen:PZO9451']?.notice,
    );
    const without = gate({ candidates: [] });
    expect(page(without.requiredNotices)).toBeUndefined();
  });

  it('stays held when a changed OGL.txt hash makes the confirmation stale', () => {
    const result = gate({
      candidates: [{ entry: herbalist, requiredNotices: herbalistNotices }],
      currentSha256: () => '0'.repeat(64),
    });
    expect(result.admitted).toEqual([]);
    expect(result.held).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          externalKey: herbalist.externalKey,
          missingNotices: ['pcgen:PZO1140'],
        }),
      ]),
    );
  });

  it('stays held while its confirmation is drafted', () => {
    const result = gate({
      candidates: [{ entry: herbalist, requiredNotices: herbalistNotices }],
      confirmations: asWritten.confirmations,
    });
    expect(result.admitted).toEqual([]);
  });
});

describe('a #716 candidate of a mismatched book', () => {
  it('admits a Ranged Tactics Toolbox archetype on its book’s Registry notice', () => {
    const notice = registryKeyOf('PZO9452');
    const result = gate({
      candidates: [{ entry: primalHunter, requiredNotices: [notice] }],
    });
    expect(result.admitted).toEqual([
      expect.objectContaining({
        externalKey: primalHunter.externalKey,
        requiredNotices: [notice],
        missingNotices: [],
      }),
      ghoranOnItsBook,
    ]);
  });
});

// The Shifter's Kit (Ultimate Wilderness p. 244) as the importer maps its
// pinned record, with the notices its committed assessment requires.
const kitPath = 'packs/items/kit-shifter-s.InAHKpiWiATsMJNe.yaml';
const shiftersKit = mapEntry({
  source: {
    repo: 'pf1',
    pack: 'items',
    path: kitPath,
    record: upstreamRecord.parse(
      parse(await readFile(`tests/fixtures/pinned/pf1/${kitPath}`, 'utf8')),
    ),
  },
  kind: 'item',
  resolveKey: () => undefined,
  lookup: new Map(),
  spellClassTags: new Set(),
});
const kitNotices = committedStoredNotices[shiftersKit.externalKey];
if (!kitNotices) throw new Error("No Shifter's Kit stored notices.");

// Owner decision 2026-10-30 (follow-up): a matched, checked PCGen block counts
// as notice evidence for every candidate of its book, not only #716's.
describe('a candidate of a matched book that isn’t from #716', () => {
  const readNotices = ['PZO1110', 'pcgen:PZO1140', registryKeyOf('PZO1140')];

  it('is the published kit, requiring Ultimate Wilderness and the Core Rulebook', () => {
    expect(shiftersKit).toMatchObject({
      externalKey: 'pf1/InAHKpiWiATsMJNe',
      name: "Kit, Shifter's",
      sources: [{ book: 'PZO1140', pages: '244' }],
      unsupported: [],
    });
    expect([...kitNotices].sort()).toEqual(['PZO1110', 'PZO1140']);
  });

  it('requires and publishes the book’s notices in its code’s place, bound to its own code', () => {
    const result = gate({
      candidates: [{ entry: shiftersKit, requiredNotices: kitNotices }],
    });
    expect(result.admitted).toEqual([
      expect.objectContaining({
        externalKey: shiftersKit.externalKey,
        requiredNotices: readNotices,
        missingNotices: [],
      }),
      ghoranOnItsBook,
    ]);
    expect(result.requiredNotices).toEqual(readNotices);
    const page = buildLegalPageData({
      registry,
      resources: legalResources,
      permanentNoticeSuperset: [],
      requiredNotices: result.requiredNotices,
    });
    expect(page.outstandingNotices).toEqual([]);
    expect(
      page.sections[1]?.notices.find(
        ({ id }) => id === 'registry:pcgen:PZO1140',
      )?.text,
    ).toBe(registry['pcgen:PZO1140']?.notice);
  });

  it.each([
    ['drafted', { confirmations: asWritten.confirmations }],
    ['stale', { currentSha256: () => '0'.repeat(64) }],
  ] as const)(
    'keeps the code missing while the confirmation is %s',
    (_state, options) => {
      const result = gate({
        candidates: [{ entry: shiftersKit, requiredNotices: kitNotices }],
        ...options,
      });
      expect(result.admitted).toEqual([]);
      expect(
        result.held.find(
          ({ externalKey }) => externalKey === shiftersKit.externalKey,
        ),
      ).toMatchObject({
        reason:
          'Held under #227: declared book PZO1140 lacks reviewed notices: PZO1140.',
        requiredNotices: ['PZO1110', 'PZO1140'],
        missingNotices: ['PZO1140'],
      });
    },
  );
});

describe('retained uses', () => {
  it('count an eligible book’s PCGen block for every definition (owner, 2026-10-30)', () => {
    // #716 decision 5 is extended to every candidate: the block counts
    // whether or not the artifact proves the definition comes from #716.
    const uses = [
      { useId: 'use-716', externalKey: twilightSage.externalKey },
      { useId: 'use-pf1', externalKey: 'pf1/retained-feat' },
      {
        useId: 'use-unproven',
        externalKey: 'everythingpath/retained-without-provenance',
      },
    ].map((use) => ({
      ...use,
      name: 'Retained',
      characterId: 'character-1',
      definitionFingerprint: 'fixture',
      admittedRelease: 1,
      requiredNotices: ['pcgen:PZO9451'],
    }));
    const result = assessCatalogAdmission({
      artifact: artifactOf([twilightSage]),
      registry,
      retainedUses: uses,
      retainedExceptions: uses.map(({ useId, externalKey }) => ({
        useId,
        externalKey,
        definitionFingerprint: 'fixture',
        reason: 'Fixture: kept for an existing character.',
        requiredNotices: ['pcgen:PZO9451'],
      })),
      section15: { confirmations: checked },
    });
    expect(
      result.retainedExceptions.map(({ useId, missingNotices }) => [
        useId,
        missingNotices,
      ]),
    ).toEqual([
      ['use-716', []],
      ['use-pf1', []],
      ['use-unproven', []],
    ]);
  });
});
