// @vitest-environment node
import { describe, expect, expectTypeOf, it } from 'vitest';
import { parse } from 'yaml';
import {
  assessCatalogAdmission,
  type AttributionPath,
} from '../../scripts/catalog/admission';
import {
  attribution227Schema,
  committedAttribution227,
  declaredBookCode,
  declaredBookTitles,
  describeAttribution227Decision,
  findResolvedReferenceProblems,
  holdsUnderAttribution227,
  resolvedReferenceRefusal,
  type Attribution227Decision,
  type Attribution227Rule,
  type BatchHoldRecord,
  type ResolvedReference227,
} from '../../scripts/catalog/attribution/attribution-227';
import {
  mapEntry,
  upstreamRecord,
  type PreviewEntry,
} from '../../scripts/catalog/map';
import type { Section15Registry } from '../../src/lib/catalog/admission-schema';
import { buildLegalPageData } from '../../src/lib/catalog/legal-page-data';
import { legalResources } from '../../src/lib/catalog/legal-resources-data';
import { resolveNotice } from '../../src/lib/catalog/resolve-notice';
import { section15Registry } from '../../src/lib/catalog/section15-registry-data';
import { readPinned } from './pinned-sources';
import resolvedReferenceRecords from './resolved-reference-records.json';

// The #227 rule (owner decision 2026-11-10, item 1; design
// `research/admission-227-design.md` §A): the gate admits a definition on
// its declared book when every notice that book needs is a reviewed
// Registry record, no hold is in force and its key is no exception. Pinned
// Foundry records, the committed Registry.

async function pinnedRecord(pack: string, path: string) {
  return {
    repo: 'pf1' as const,
    pack,
    path,
    record: upstreamRecord.parse(parse(await readPinned('pf1', path))),
  };
}

/** A pinned record as the importer maps it, its links resolving to `linked`. */
async function pinnedEntry({
  pack,
  path,
  kind,
  linked = [],
}: {
  pack: string;
  path: string;
  kind: 'feat' | 'spell' | 'classFeature';
  linked?: Awaited<ReturnType<typeof pinnedRecord>>[];
}): Promise<PreviewEntry> {
  const lookup = new Map(
    linked.map((source) => [`pf1/${source.record._id}`, source]),
  );
  return mapEntry({
    source: await pinnedRecord(pack, path),
    kind,
    resolveKey: (key) => (lookup.has(key) ? key : undefined),
    lookup,
    spellClassTags: new Set(),
  });
}

// Core Rulebook p. 117 (PZO1110).
const alertness = await pinnedEntry({
  pack: 'feats',
  path: 'packs/feats/alertness.Q1cY8r0Pvb66pMG0.yaml',
  kind: 'feat',
});
// Core Rulebook p. 122 (PZO1110).
const dodge = await pinnedEntry({
  pack: 'feats',
  path: 'packs/feats/dodge.JreaiTHdyWFNj3Tb.yaml',
  kind: 'feat',
});
// Core Rulebook p. 130 (PZO1110): its prerequisite links Dodge.
const mobilityWithDodge = await pinnedEntry({
  pack: 'feats',
  path: 'packs/feats/mobility.R7L4SlGRlnThqFrP.yaml',
  kind: 'feat',
  linked: [
    await pinnedRecord('feats', 'packs/feats/dodge.JreaiTHdyWFNj3Tb.yaml'),
  ],
});
// The same record without Dodge: its link is unresolved.
const mobilityAlone = await pinnedEntry({
  pack: 'feats',
  path: 'packs/feats/mobility.R7L4SlGRlnThqFrP.yaml',
  kind: 'feat',
});
// Ranged Tactics Toolbox p. 30 (PZO9452): reviewed through its alias only.
const bloodyArrows = await pinnedEntry({
  pack: 'spells',
  path: 'packs/spells/bloody-arrows.z0xmgt8qucfgpn9c.yaml',
  kind: 'spell',
});
// Core Rulebook p. 34 and Advanced Class Guide p. 16.
const damageReduction = await pinnedEntry({
  pack: 'class-abilities',
  path: 'packs/class-abilities/damage-reduction.RENIeTVjWB7Mq6Mw.yaml',
  kind: 'classFeature',
});
/** The Barbarian table's 10th-level row, as the schedule overlay emits it. */
const damageReduction10: PreviewEntry = {
  externalKey: 'everythingpath/barbarian-damage-reduction-10',
  upstreamKey: damageReduction.upstreamKey,
  pack: 'everythingpath-schedules',
  name: 'Damage Reduction 2/—',
  detail: {
    kind: 'classFeature',
    parentFeature: damageReduction.externalKey,
    part: `10:${damageReduction.externalKey}`,
  },
  description:
    "<p>Damage Reduction 2/—: the Barbarian table's 10th-level row of Damage Reduction (Pathfinder RPG Core Rulebook pp. 31–34). The Damage Reduction entry's own rules give its value.</p>",
  sources: [{ book: 'Pathfinder RPG Core Rulebook', pages: '31–34' }],
  modifiers: [],
  unsupported: [],
  attributionFrom: damageReduction.externalKey,
};

const noRule: Attribution227Rule = {
  ...committedAttribution227,
  exceptions: [],
};

function artifactOf(entries: PreviewEntry[]) {
  const summary = {
    upstreamRecords: entries.length,
    admitted: entries.length,
    excluded: 0,
    unassigned: 0,
    byKind: {},
  };
  return {
    curation: { missing: [], unresolvedMechanics: [] },
    catalog: { entries, resources: [] as PreviewEntry[], remaps: [] },
    comparison: {
      coverageComplete: true,
      summary,
      packs: [],
      records: [...new Set(entries.map((entry) => entry.upstreamKey))].map(
        (upstreamKey) => ({
          repo: 'pf1',
          pack: 'feats',
          path: `${upstreamKey}.yaml`,
          externalKey: upstreamKey,
          name: upstreamKey,
          status: 'admitted' as const,
          reason: 'In scope',
        }),
      ),
    },
  };
}

function gate({
  entries,
  storedNotices,
  registry = section15Registry,
  attribution227 = noRule,
  missingCuration = [],
}: {
  entries: PreviewEntry[];
  storedNotices?: Record<string, string[]>;
  registry?: Section15Registry;
  attribution227?: Attribution227Rule;
  missingCuration?: string[];
}) {
  const artifact = artifactOf(entries);
  return assessCatalogAdmission({
    artifact: {
      ...artifact,
      curation: {
        missing: missingCuration.map((externalKey) => ({
          externalKey,
          kind: 'note' as const,
          target: 'skill.per',
          text: 'Fixture note.',
          textSha256: '0'.repeat(64),
        })),
        unresolvedMechanics: [],
      },
    },
    registry,
    ...(storedNotices ? { storedNotices } : {}),
    attributionPath: { kind: 'declared-book', rule: attribution227 },
  });
}

const keys = (rows: { externalKey: string }[]) =>
  rows.map(({ externalKey }) => externalKey).sort();
const rowOf = (rows: { externalKey: string; reason: string }[], key: string) =>
  rows.find((row) => row.externalKey === key);

describe('admission on the declared book (#227)', () => {
  it('admits a definition with no assessment on its declared, reviewed book', () => {
    const result = gate({ entries: [alertness] });
    expect(result.passed).toBe(true);
    expect(result.failures).toEqual([]);
    expect(result.held).toEqual([]);
    expect(keys(result.admitted)).toEqual([alertness.externalKey]);
    expect(rowOf(result.admitted, alertness.externalKey)?.reason).toBe(
      'Admitted under #227: declared book PZO1110.',
    );
    expect(result.admitted[0]).toMatchObject({
      reason: 'Admitted under #227: declared book PZO1110.',
      requiredNotices: ['PZO1110'],
      missingNotices: [],
    });
  });

  it('keeps a stored assessment’s notices as required ones', () => {
    const result = gate({
      entries: [alertness],
      storedNotices: { [alertness.externalKey]: ['PZO1115'] },
    });
    expect(result.admitted[0]?.requiredNotices).toEqual(['PZO1110', 'PZO1115']);
  });

  it('holds a declared book without a reviewed notice, naming it', () => {
    // Ranged Tactics Toolbox reads as its pf1-content line through the
    // reviewed alias PZO9452; without the alias it has no Registry record.
    const line =
      'pf1-content/notice/aafdbe0b21ceef57bb270d7b4670cae8fc188f2329df9fc1d8994ae7503f550b';
    const record = section15Registry[line];
    if (!record?.aliases.includes('PZO9452'))
      throw new Error('The Registry has no alias PZO9452.');
    expect(
      gate({ entries: [bloodyArrows] }).admitted.map(({ reason }) => reason),
    ).toEqual(['Admitted under #227: declared book PZO9452.']);
    const result = gate({
      entries: [bloodyArrows],
      registry: { ...section15Registry, [line]: { ...record, aliases: [] } },
    });
    expect(result.admitted).toEqual([]);
    expect(result.held).toEqual([
      expect.objectContaining({
        externalKey: bloodyArrows.externalKey,
        reason:
          'Held under #227: declared book PZO9452 lacks reviewed notices: PZO9452.',
        missingNotices: ['PZO9452'],
      }),
    ]);
    expect(result.passed).toBe(true);
  });

  it('counts only a reviewed Registry record as the notice', () => {
    // The Core Rulebook's record is keyed CRB, with PZO1110 as an alias.
    const { CRB: crb, ...rest } = section15Registry;
    if (!crb?.aliases.includes('PZO1110'))
      throw new Error('The Registry has no CRB record for PZO1110.');
    const unreviewed = {
      ...rest,
      CRB: { ...crb, reviewStatus: 'unreviewed' as const },
    };
    expect(gate({ entries: [alertness], registry: unreviewed }).held).toEqual([
      expect.objectContaining({
        reason:
          'Held under #227: declared book PZO1110 lacks reviewed notices: PZO1110.',
      }),
    ]);
    expect(gate({ entries: [alertness], registry: rest }).admitted).toEqual([]);
  });

  it('does not hold Damage Reduction, whose book’s notice is reviewed', () => {
    expect(gate({ entries: [damageReduction] }).held).toEqual([]);
  });

  it('holds an exception key with its reason', () => {
    const rule: Attribution227Rule = {
      ...committedAttribution227,
      exceptions: [
        {
          kind: 'retained-hold',
          externalKey: alertness.externalKey,
          batch: 'scripts/catalog/legal/feats-000.json',
          holdIds: ['feats-000-broken-reference-Q1cY8r0Pvb66pMG0'],
        },
        {
          kind: 'reviewed',
          externalKey: dodge.externalKey,
          reason: 'The declared book is a reprint of another book.',
        },
      ],
    };
    const result = gate({ entries: [alertness, dodge], attribution227: rule });
    expect(result.admitted).toEqual([]);
    expect(rowOf(result.held, alertness.externalKey)?.reason).toBe(
      'Held under #227: named holds kept: feats-000-broken-reference-Q1cY8r0Pvb66pMG0 (scripts/catalog/legal/feats-000.json).',
    );
    expect(rowOf(result.held, dodge.externalKey)?.reason).toBe(
      'Held under #227: reviewed exception: The declared book is a reprint of another book.',
    );
  });

  it('holds an exception key on either kind of exception, and admits it on its book without one', () => {
    const exceptions: Attribution227Rule['exceptions'] = [
      {
        kind: 'retained-hold',
        externalKey: alertness.externalKey,
        batch: 'scripts/catalog/legal/feats-000.json',
        holdIds: ['feats-000-broken-reference-Q1cY8r0Pvb66pMG0'],
      },
      {
        kind: 'reviewed',
        externalKey: alertness.externalKey,
        reason: 'The declared book is a reprint of another book.',
      },
    ];
    const reasons = [
      'Held under #227: named holds kept: feats-000-broken-reference-Q1cY8r0Pvb66pMG0 (scripts/catalog/legal/feats-000.json).',
      'Held under #227: reviewed exception: The declared book is a reprint of another book.',
    ];
    exceptions.forEach((exception, index) => {
      const result = gate({
        entries: [alertness],
        attribution227: { ...committedAttribution227, exceptions: [exception] },
      });
      expect(result.admitted).toEqual([]);
      expect(rowOf(result.held, alertness.externalKey)?.reason).toBe(
        reasons[index],
      );
    });
    // Without the exception its book admits the row.
    expect(keys(gate({ entries: [alertness] }).admitted)).toEqual([
      alertness.externalKey,
    ]);
  });

  it('holds a schedule row with its feature when either key is an exception', () => {
    const entries = [damageReduction, damageReduction10];
    expect(keys(gate({ entries }).admitted)).toEqual(keys(entries));
    const exception = (externalKey: string) => ({
      ...committedAttribution227,
      exceptions: [
        {
          kind: 'reviewed' as const,
          externalKey,
          reason: 'Fixture exception.',
        },
      ],
    });
    // The feature's exception holds the row it attributes.
    const owner = gate({
      entries,
      attribution227: exception(damageReduction.externalKey),
    });
    expect(owner.admitted).toEqual([]);
    expect(rowOf(owner.held, damageReduction10.externalKey)?.reason).toBe(
      'Held under #227: reviewed exception: Fixture exception.',
    );
    // The row's own exception holds it while its feature stays admitted.
    const row = gate({
      entries,
      attribution227: exception(damageReduction10.externalKey),
    });
    expect(keys(row.admitted)).toEqual([damageReduction.externalKey]);
    expect(rowOf(row.held, damageReduction10.externalKey)?.reason).toBe(
      'Held under #227: reviewed exception: Fixture exception.',
    );
  });

  it('fails a broken reference as before', () => {
    const result = gate({ entries: [mobilityAlone] });
    expect(result.admitted).toEqual([]);
    expect(result.failures).toEqual([
      {
        externalKey: mobilityAlone.externalKey,
        reason: 'Broken structure or reference: unresolved imported reference.',
      },
    ]);
  });

  it('keeps an importer hold in front of the rule', () => {
    const held = {
      ...alertness,
      unsupported: [
        ...alertness.unsupported,
        { field: 'attribution', reason: 'Importer attribution hold.' },
      ],
    };
    expect(gate({ entries: [held] }).held).toEqual([
      expect.objectContaining({ reason: 'Importer attribution hold.' }),
    ]);
  });

  it('omits a definition that references one the rule holds', () => {
    const rule: Attribution227Rule = {
      ...committedAttribution227,
      exceptions: [
        {
          kind: 'reviewed',
          externalKey: dodge.externalKey,
          reason: 'Fixture exception.',
        },
      ],
    };
    const result = gate({
      entries: [dodge, mobilityWithDodge],
      attribution227: rule,
    });
    expect(result.admitted).toEqual([]);
    expect(result.dependentOmissions).toEqual([
      expect.objectContaining({
        externalKey: mobilityWithDodge.externalKey,
        reason: `Dependent omission: ${dodge.externalKey}.`,
      }),
    ]);
  });

  it('admits a schedule row exactly with its feature, on the feature’s books', () => {
    const result = gate({ entries: [damageReduction, damageReduction10] });
    expect(keys(result.admitted)).toEqual(
      keys([damageReduction, damageReduction10]),
    );
    expect(rowOf(result.admitted, damageReduction10.externalKey)).toMatchObject(
      {
        reason: 'Admitted under #227: declared book PZO1110, PZO1129.',
        requiredNotices: ['PZO1110', 'PZO1129'],
      },
    );
    // The feature's missing curation record labels the row it attributes.
    const uncurated = gate({
      entries: [damageReduction, damageReduction10],
      missingCuration: [damageReduction.externalKey],
    });
    expect(uncurated.held).toEqual([]);
    expect(
      uncurated.admitted.map(({ externalKey, unverified }) => ({
        externalKey,
        unverified,
      })),
    ).toEqual([
      {
        externalKey: damageReduction.externalKey,
        unverified: ['no curation record'],
      },
      {
        externalKey: damageReduction10.externalKey,
        unverified: ['no curation record'],
      },
    ]);
  });

  it('reads an overlay row’s declared title as its book’s code', () => {
    // The row as the overlay writes it, standing alone.
    const { attributionFrom: _owner, ...row } = damageReduction10;
    const overlay: PreviewEntry = {
      ...row,
      upstreamKey: row.externalKey,
      detail: { kind: 'classFeature' },
    };
    expect(gate({ entries: [overlay] }).admitted).toEqual([
      expect.objectContaining({
        externalKey: overlay.externalKey,
        reason: 'Admitted under #227: declared book PZO1110.',
        requiredNotices: ['PZO1110'],
      }),
    ]);
  });

  it('admits a definition with a missing curation record when its attribution passes, labelled unverified', () => {
    const result = gate({
      entries: [alertness, dodge],
      missingCuration: [alertness.externalKey],
    });
    expect(result.passed).toBe(true);
    expect(result.failures).toEqual([]);
    expect(result.held).toEqual([]);
    expect(rowOf(result.admitted, alertness.externalKey)).toMatchObject({
      reason: 'Admitted under #227: declared book PZO1110.',
      unverified: ['no curation record'],
    });
    expect(rowOf(result.admitted, dodge.externalKey)).not.toHaveProperty(
      'unverified',
    );
  });

  it('holds a definition with a missing curation record for its attribution, as before', () => {
    const rule: Attribution227Rule = {
      ...committedAttribution227,
      exceptions: [
        {
          kind: 'reviewed',
          externalKey: alertness.externalKey,
          reason: 'Fixture exception.',
        },
      ],
    };
    const { CRB: crb, ...rest } = section15Registry;
    if (!crb) throw new Error('The Registry has no CRB record.');
    const unreviewed = {
      ...rest,
      CRB: { ...crb, reviewStatus: 'unreviewed' as const },
    };
    for (const [input, reason] of [
      [
        { attribution227: rule },
        'Held under #227: reviewed exception: Fixture exception.',
      ],
      [
        { registry: unreviewed },
        'Held under #227: declared book PZO1110 lacks reviewed notices: PZO1110.',
      ],
    ] as const) {
      const result = gate({
        entries: [alertness],
        missingCuration: [alertness.externalKey],
        ...input,
      });
      expect(result.admitted).toEqual([]);
      expect(result.held).toEqual([
        expect.objectContaining({ externalKey: alertness.externalKey, reason }),
      ]);
    }
  });

  it('admits a definition with unresolved curation mechanics, labelled unverified, instead of failing the gate', () => {
    const artifact = artifactOf([alertness]);
    const result = assessCatalogAdmission({
      artifact: {
        ...artifact,
        curation: {
          missing: [],
          unresolvedMechanics: [
            {
              externalKey: alertness.externalKey,
              kind: 'note',
              target: 'skill.per',
              text: 'Fixture note.',
              textSha256: '0'.repeat(64),
              status: 'drafted',
              outputs: [],
              rationale: 'Fixture awaiting review.',
              diagnostics: [
                { kind: 'unresolved', text: 'Unsupported target.' },
              ],
              seedBindings: [],
            },
          ],
        },
      },
      registry: section15Registry,
      attributionPath: { kind: 'declared-book', rule: noRule },
    });
    expect(result.passed).toBe(true);
    expect(result.failures).toEqual([]);
    expect(rowOf(result.admitted, alertness.externalKey)).toMatchObject({
      unverified: ['unresolved curation mechanics'],
    });
  });

  it('still fails a missing curation record that names no candidate', () => {
    const result = gate({
      entries: [alertness],
      missingCuration: ['pf1/not-a-candidate'],
    });
    expect(result.passed).toBe(false);
    expect(result.failures).toEqual([
      expect.objectContaining({ externalKey: 'pf1/not-a-candidate' }),
    ]);
  });

  it('never creates notice text: Section 15 publishes Registry records’ notice bytes and committed resources only', () => {
    const result = gate({ entries: [alertness, damageReduction] });
    const page = buildLegalPageData({
      registry: section15Registry,
      resources: legalResources,
      requiredNotices: result.requiredNotices,
      permanentNoticeSuperset: [],
    });
    expect(result.requiredNotices).toEqual(['PZO1110', 'PZO1129']);
    expect(page.outstandingNotices).toEqual([]);
    for (const code of result.requiredNotices)
      expect(
        resolveNotice({ registry: section15Registry, code })?.reviewStatus,
      ).toBe('reviewed');
    // Section 15's text: each required book's notice is the bytes of the
    // Registry record its code resolves to (PZO1110 is `CRB` by alias), and
    // every other notice is a committed legal resource.
    const section15 = page.sections.find(({ id }) => id === 'section15');
    const published = (section15?.notices ?? []).map(({ id, text }) => ({
      id,
      text,
    }));
    const registryRecord = (code: string) => {
      const notice = resolveNotice({ registry: section15Registry, code });
      const [canonical] =
        Object.entries(section15Registry).find(
          ([, record]) => record === notice,
        ) ?? [];
      return { id: `registry:${canonical}`, text: notice?.notice };
    };
    expect(published.filter(({ id }) => id.startsWith('registry:'))).toEqual(
      result.requiredNotices.map(registryRecord),
    );
    expect(published.filter(({ id }) => !id.startsWith('registry:'))).toEqual(
      [
        ...legalResources.upstreamNotices,
        ...(legalResources.projectNotice ? [legalResources.projectNotice] : []),
      ].map(({ id, text }) => ({ id, text })),
    );
  });
});

describe('the attribution path', () => {
  it('is the #227 path, which names its rule', () => {
    const paths: AttributionPath[] = [{ kind: 'declared-book', rule: noRule }];
    // @ts-expect-error The #227 path needs its rule's exceptions.
    const noExceptions: AttributionPath = { kind: 'declared-book' };
    // @ts-expect-error There is no other path.
    const other: AttributionPath = { kind: 'scripted-match' };
    expect([...paths, noExceptions, other]).toHaveLength(3);
  });
});

describe('the #227 decision types', () => {
  it('refuses an admission without a basis and a basis without a book', () => {
    expectTypeOf<
      Extract<Attribution227Decision, { kind: 'admitted' }>['basis']['books']
    >().toEqualTypeOf<readonly [string, ...string[]]>();
    const admitted: Attribution227Decision = {
      kind: 'admitted',
      basis: { kind: 'declared-book', books: ['PZO1110'] },
      requiredNotices: ['PZO1110'],
    };
    expect(describeAttribution227Decision(admitted)).toBe(
      'Admitted under #227: declared book PZO1110.',
    );
    // @ts-expect-error An admission names its basis.
    const noBasis: Attribution227Decision = {
      kind: 'admitted',
      requiredNotices: ['PZO1110'],
    };
    const noBook: Attribution227Decision = {
      kind: 'admitted',
      // @ts-expect-error A declared-book basis names at least one book.
      basis: { kind: 'declared-book', books: [] },
      requiredNotices: ['PZO1110'],
    };
    const bareHold: Attribution227Decision = {
      kind: 'held',
      // @ts-expect-error A hold names its kind's details.
      hold: { kind: 'unreviewed-notices', books: ['PZO9452'] },
      requiredNotices: [],
    };
    const scripted: Attribution227Decision = {
      kind: 'admitted',
      // @ts-expect-error A scripted-match basis names its match.
      basis: { kind: 'scripted-match', books: ['PZO1110'] },
      requiredNotices: ['PZO1110'],
    };
    expect([noBasis, noBook, bareHold, scripted]).toHaveLength(4);
  });
});

const foundrySources = await readPinned('pf1', 'module/registry/sources.mjs');
describe('the declared-book title map', () => {
  const sources = foundrySources;
  /** Foundry's name for a code: the `name` after its `_id`. */
  const foundryName = (code: string) =>
    new RegExp(`_id: "${code}",\\s*name: "([^"]+)"`).exec(sources)?.[1];

  it.each(Object.entries(declaredBookTitles))(
    'maps %j to %s, its exact Foundry title in its line',
    (title, code) => {
      const name = foundryName(code);
      expect(name).toBeDefined();
      // The overlay writes the product line before Foundry's name, and one
      // writes its apostrophe curly.
      expect([name, `Pathfinder RPG ${name}`]).toContain(
        title.replace('’', "'"),
      );
      expect(declaredBookCode(title)).toBe(code);
    },
  );

  it('leaves a code or an unknown title as declared', () => {
    expect(declaredBookCode('PZO1110')).toBe('PZO1110');
    expect(declaredBookCode('Paizo Blog - Ultimate Cantrips')).toBe(
      'Paizo Blog - Ultimate Cantrips',
    );
  });
});

describe('a broken-reference hold whose reference now resolves (resolved-reference)', () => {
  // Mobility (Core Rulebook p. 130) links Dodge; a fixture batch held it on
  // that link.
  const dodgeLink = 'Compendium.pf1.feats.Item.JreaiTHdyWFNj3Tb';
  const resolved = (
    overrides: Partial<ResolvedReference227> = {},
  ): ResolvedReference227 => ({
    kind: 'resolved-reference',
    externalKey: mobilityWithDodge.externalKey,
    batch: 'scripts/catalog/legal/feats-000.json',
    holdId: 'feats-000-broken-reference-R7L4SlGRlnThqFrP',
    references: [dodgeLink],
    reason: 'Its Dodge link resolves.',
    ...overrides,
  });
  const ruleWith = (
    ...exceptions: Attribution227Rule['exceptions']
  ): Attribution227Rule => ({
    ...committedAttribution227,
    sharedReasons: {},
    exceptions,
  });

  it('holds nothing once the reference resolves: the rule decides the row on its declared book', () => {
    const entries = [dodge, mobilityWithDodge];
    const result = gate({ entries, attribution227: ruleWith(resolved()) });
    expect(result.failures).toEqual([]);
    expect(keys(result.admitted)).toEqual(keys(entries));
    expect(rowOf(result.admitted, mobilityWithDodge.externalKey)?.reason).toBe(
      'Admitted under #227: declared book PZO1110.',
    );
    // The same hold kept as a retained hold holds the row.
    const retained = gate({
      entries,
      attribution227: ruleWith({
        kind: 'retained-hold',
        externalKey: mobilityWithDodge.externalKey,
        batch: 'scripts/catalog/legal/feats-000.json',
        holdIds: ['feats-000-broken-reference-R7L4SlGRlnThqFrP'],
      }),
    });
    expect(keys(retained.admitted)).toEqual([dodge.externalKey]);
  });

  it('admits nothing on the entry alone: an unreviewed notice or a held dependency still decides', () => {
    const entries = [dodge, mobilityWithDodge];
    const { CRB: crb, ...rest } = section15Registry;
    if (!crb) throw new Error('The Registry has no CRB record.');
    const noticeHeld = gate({
      entries,
      attribution227: ruleWith(resolved()),
      registry: { ...rest, CRB: { ...crb, reviewStatus: 'unreviewed' } },
    });
    expect(noticeHeld.admitted).toEqual([]);
    expect(rowOf(noticeHeld.held, mobilityWithDodge.externalKey)?.reason).toBe(
      'Held under #227: declared book PZO1110 lacks reviewed notices: PZO1110.',
    );
    const dodgeHeld = gate({
      entries,
      attribution227: ruleWith(
        {
          kind: 'reviewed',
          externalKey: dodge.externalKey,
          reason: 'Fixture exception.',
        },
        resolved(),
      ),
    });
    expect(dodgeHeld.admitted).toEqual([]);
    expect(dodgeHeld.dependentOmissions).toEqual([
      expect.objectContaining({
        externalKey: mobilityWithDodge.externalKey,
        reason: `Dependent omission: ${dodge.externalKey}.`,
      }),
    ]);
  });

  it('refuses an entry whose reference does not resolve: the candidate fails, neither held nor admitted', () => {
    const cases = [
      {
        // The importer found no record for Dodge: it stripped the link.
        entries: [mobilityAlone],
        exception: resolved({ externalKey: mobilityAlone.externalKey }),
        problem: `${dodgeLink} resolves to pf1/JreaiTHdyWFNj3Tb, which the imported candidate doesn't link`,
      },
      {
        // A rules journal link keeps its label as text: no record.
        entries: [dodge, mobilityWithDodge],
        exception: resolved({
          references: [
            'Compendium.pf1.pf1e-rules.NSqfXaj4MevUR2uJ.JournalEntryPage.TTp8q9Vb2PNAujWu',
          ],
        }),
        problem:
          'Compendium.pf1.pf1e-rules.NSqfXaj4MevUR2uJ.JournalEntryPage.TTp8q9Vb2PNAujWu names no catalog record',
      },
      {
        // Alertness links nothing: the entry names a link it doesn't have.
        entries: [alertness, dodge],
        exception: resolved({
          externalKey: alertness.externalKey,
          holdId: 'feats-000-broken-reference-Q1cY8r0Pvb66pMG0',
        }),
        problem: `${dodgeLink} resolves to pf1/JreaiTHdyWFNj3Tb, which the imported candidate doesn't link`,
      },
    ];
    for (const { entries, exception, problem } of cases) {
      const result = gate({ entries, attribution227: ruleWith(exception) });
      expect(result.passed).toBe(false);
      expect(result.failures).toEqual([
        {
          externalKey: exception.externalKey,
          reason: `Stale #227 resolved-reference exception ${exception.holdId}: ${problem}.`,
        },
      ]);
      expect(keys(result.admitted)).not.toContain(exception.externalKey);
      expect(keys(result.held)).not.toContain(exception.externalKey);
    }
  });

  it('reads a link the importer wrote in an embedded copy it keeps unsupported, in a scoped import too', () => {
    // A companion keeps its embedded Animal Companion Feats list as an
    // unsupported value; the importer still resolves the list's links.
    const embedding: PreviewEntry = {
      ...alertness,
      unsupported: [
        ...alertness.unsupported,
        {
          field: 'embeddedItems',
          reason: 'Embedded items are not imported.',
          value: [
            {
              description: `<p><a href="catalog:${dodge.externalKey}">Dodge</a></p>`,
            },
          ],
        },
      ],
    };
    const exception = resolved({
      externalKey: alertness.externalKey,
      holdId: 'feats-000-broken-reference-Q1cY8r0Pvb66pMG0',
    });
    const result = gate({
      entries: [dodge, embedding],
      attribution227: ruleWith(exception),
    });
    expect(result.failures).toEqual([]);
    expect(keys(result.admitted)).toEqual(keys([dodge, alertness]));
    // A scoped import whose set leaves Dodge out: the importer still found
    // it in the pinned sources and wrote the link.
    const scoped = gate({
      entries: [embedding],
      attribution227: ruleWith(exception),
    });
    expect(scoped.failures).toEqual([]);
    expect(keys(scoped.admitted)).toEqual([alertness.externalKey]);
  });

  it('resolves a reviewed wrong-pack link as the importer does', () => {
    // Animal Companion Feats links Improved Natural Armor under pf-content's
    // feats pack; the importer reads it as the system's record.
    const exception = resolved({
      references: ['Compendium.pf-content.pf-feats.Item.n1wLrcwaqOSDqrOo'],
    });
    expect(
      resolvedReferenceRefusal(exception, {
        links: ['pf1/n1wLrcwaqOSDqrOo'],
      }),
    ).toBeUndefined();
    // Read by its pack alone, the link would name a key no record has.
    expect(
      resolvedReferenceRefusal(exception, {
        links: ['pf1-content/n1wLrcwaqOSDqrOo'],
      }),
    ).toBe(
      "Stale #227 resolved-reference exception feats-000-broken-reference-R7L4SlGRlnThqFrP: Compendium.pf-content.pf-feats.Item.n1wLrcwaqOSDqrOo resolves to pf1/n1wLrcwaqOSDqrOo, which the imported candidate doesn't link.",
    );
  });

  it('refuses an entry for a hold that is not a broken-reference hold, and an empty reference list', () => {
    for (const exception of [
      { ...resolved(), holdId: 'feats-000-whole-content-R7L4SlGRlnThqFrP' },
      { ...resolved(), holdId: 'feats-000-uncited-R7L4SlGRlnThqFrP' },
      { ...resolved(), references: [] },
    ])
      expect(
        attribution227Schema.safeParse(ruleWith(exception as never)).success,
      ).toBe(false);
    expect(attribution227Schema.safeParse(ruleWith(resolved())).success).toBe(
      true,
    );
  });

  it('stores a reason its entries share once, under a name they cite', () => {
    const shared = 'Its Dodge link resolves through the importer.';
    const rule = (
      sharedReasons: Attribution227Rule['sharedReasons'],
      ...exceptions: Attribution227Rule['exceptions']
    ): Attribution227Rule => ({
      ...committedAttribution227,
      sharedReasons,
      exceptions,
    });
    const parses = (input: Attribution227Rule) =>
      attribution227Schema.safeParse(input).success;
    const alertnessEntry = (reason: ResolvedReference227['reason']) =>
      resolved({
        externalKey: alertness.externalKey,
        holdId: 'feats-000-broken-reference-Q1cY8r0Pvb66pMG0',
        reason,
      });
    const mobilityEntry = (reason: ResolvedReference227['reason']) =>
      resolved({ reason });
    // Two entries cite the one stored reason; a third keeps its own.
    expect(
      parses(
        rule(
          { 'dodge-resolves': shared },
          alertnessEntry({ shared: 'dodge-resolves' }),
          mobilityEntry({ shared: 'dodge-resolves' }),
        ),
      ),
    ).toBe(true);
    expect(
      parses(
        rule(
          { 'dodge-resolves': shared },
          alertnessEntry({ shared: 'dodge-resolves' }),
          mobilityEntry('Its own reason.'),
        ),
      ),
    ).toBe(true);
    // A name the file doesn't store.
    expect(parses(rule({}, mobilityEntry({ shared: 'dodge-resolves' })))).toBe(
      false,
    );
    // An entry with neither its own reason nor a shared one.
    const { reason: _, ...reasonless } = resolved();
    expect(
      parses(rule({}, reasonless as unknown as ResolvedReference227)),
    ).toBe(false);
    expect(parses(rule({}, mobilityEntry({ shared: '' })))).toBe(false);
    // A stored reason no entry cites.
    expect(
      parses(rule({ 'dodge-resolves': shared }, mobilityEntry('Its own.'))),
    ).toBe(false);
    // The same text stored twice: on two entries, or on an entry beside the
    // stored reason.
    expect(
      parses(rule({}, alertnessEntry(shared), mobilityEntry(shared))),
    ).toBe(false);
    expect(
      parses(
        rule(
          { 'dodge-resolves': shared },
          alertnessEntry({ shared: 'dodge-resolves' }),
          mobilityEntry(shared),
        ),
      ),
    ).toBe(false);
    // The citation admits nothing by itself: the gate still checks the link.
    const cited = rule(
      { 'dodge-resolves': shared },
      resolved({
        externalKey: mobilityAlone.externalKey,
        reason: { shared: 'dodge-resolves' },
      }),
    );
    expect(parses(cited)).toBe(true);
    const result = gate({ entries: [mobilityAlone], attribution227: cited });
    expect(result.passed).toBe(false);
    expect(keys(result.admitted)).toEqual([]);
  });

  it('refuses an entry its batch does not bear out', () => {
    const record: BatchHoldRecord = {
      holdIds: [
        'feats-000-broken-reference-R7L4SlGRlnThqFrP',
        'feats-000-whole-content-R7L4SlGRlnThqFrP',
      ],
      rationale: `feats-000-broken-reference-R7L4SlGRlnThqFrP: its Dodge link (${dodgeLink}) names no record.`,
    };
    const problems = (
      exception: ResolvedReference227,
      found: BatchHoldRecord | undefined = record,
    ) =>
      findResolvedReferenceProblems(
        ruleWith(exception),
        (batch, key) =>
          batch === 'scripts/catalog/legal/feats-000.json' &&
          key === mobilityWithDodge.externalKey
            ? found
            : undefined,
        () => true,
      );
    expect(problems(resolved())).toEqual([]);
    // A hold the batch doesn't record.
    expect(
      problems(
        resolved({ holdId: 'feats-000-broken-reference-JreaiTHdyWFNj3Tb' }),
      ),
    ).toEqual([
      `${mobilityWithDodge.externalKey}: scripts/catalog/legal/feats-000.json records no hold feats-000-broken-reference-JreaiTHdyWFNj3Tb.`,
    ]);
    // A batch with no record of the key.
    expect(
      problems(resolved({ batch: 'scripts/catalog/legal/feats-001.json' })),
    ).toEqual([
      `${mobilityWithDodge.externalKey}: scripts/catalog/legal/feats-001.json has no record of it.`,
    ]);
    // A reference the record doesn't cite.
    expect(
      problems(
        resolved({
          references: ['Compendium.pf1.feats.Item.Q1cY8r0Pvb66pMG0'],
        }),
      ),
    ).toEqual([
      `${mobilityWithDodge.externalKey}: scripts/catalog/legal/feats-000.json's record doesn't cite Compendium.pf1.feats.Item.Q1cY8r0Pvb66pMG0.`,
    ]);
    // A key that keeps another hold stays a retained-hold exception.
    expect(
      problems(resolved(), {
        ...record,
        holdIds: [...record.holdIds, 'feats-000-uncited-R7L4SlGRlnThqFrP'],
      }),
    ).toEqual([
      `${mobilityWithDodge.externalKey}: keeps feats-000-uncited-R7L4SlGRlnThqFrP, so it stays a retained-hold exception.`,
    ]);
  });
});

/** The keys of the committed retained-hold exceptions at f7c98a1c, sorted. */
const retainedHoldKeys = [
  'pf1-content/2v2ifXv9SL5aOLv1',
  'pf1-content/30MZFYjOgu59ZoXj',
  'pf1-content/3KQEB9qnOqvOKupX',
  'pf1-content/3o48BZtE21Il0Z2p',
  'pf1-content/6k7GsF01oeTNRdHn',
  'pf1-content/7RZHBGxdecIbAqbz',
  'pf1-content/8XFHtmGIuSTSGsS1',
  'pf1-content/93oIrx2wLSx0jMkM',
  'pf1-content/FLDY1YB8IHw4G4gV',
  'pf1-content/GxJkSFnUVZFRaL60',
  'pf1-content/NCnfi1jXsvttOD12',
  'pf1-content/Pet3yM3SB2VfqgPy',
  'pf1-content/SQNQcS6VOXlF7vJx',
  'pf1-content/T56clPR7oeYVPT3s',
  'pf1-content/Yr2fjmHuiTy4J6nC',
  'pf1-content/Z3lZCD75rnzS883U',
  'pf1-content/aDfhYYfmFOdJxPJz',
  'pf1-content/cCD0u4e8iVPQiEEB',
  'pf1-content/f6205iAK11nSvJ4h',
  'pf1-content/fH2aOis8zndL85fw',
  'pf1-content/fZ8uC8TAnvzYp9YQ',
  'pf1-content/fyP8yuS4Wd8RxV5r',
  'pf1-content/gCKYnpTqxnbublRb',
  'pf1-content/gOf4s0CoELJVx1gj',
  'pf1-content/gTmSnfMnPmDVkdOj',
  'pf1-content/hUZ1tHuQJUL9RABs',
  'pf1-content/hsiyjCLu71WdM06g',
  'pf1-content/huggyEeQS4qJDHr5',
  'pf1-content/iM39jZGfK4LeFiVd',
  'pf1-content/kkDzmQdg0RjnwSLj',
  'pf1-content/lpBAgRhDew61Vmzo',
  'pf1-content/oczJR5oLDOOxV8mk',
  'pf1/3xwmfkQBA3R0Cozz',
  'pf1/5gG3V7rB4Q7LoBFT',
  'pf1/5xOwEtugqeDjUkAG',
  'pf1/6kZGQ2chmr3jpS1t',
  'pf1/6s2Mrf0bRBHKArPe',
  'pf1/7y0xvorQBvCtjoYn',
  'pf1/81QcPhgRcHxjpScn',
  'pf1/8MI2BpO4ewblrCvp',
  'pf1/91IJiOMgUZ3edBV0',
  'pf1/BEUIZyvOHWgTvbPl',
  'pf1/BQANb2OZFvudfj8n',
  'pf1/D2huasedfGMSetP7',
  'pf1/FSflNkwWnEY8pJuQ',
  'pf1/GFOu4GXWqb6MJQQJ',
  'pf1/GrbQIXcmp5VXxYA7',
  'pf1/IhpdSN24gmIvkHlC',
  'pf1/IwthEw2sCUq4GfxY',
  'pf1/KVnt2bU40TdySu6L',
  'pf1/L6gBfTUHFJMiY9Uj',
  'pf1/LZLwdGasEUnMplnc',
  'pf1/MZnbCVzqpvPsMvfT',
  'pf1/MqG2GmkVOn3OgJgf',
  'pf1/NZVOy3ioTWBr7FaU',
  'pf1/O8h91bExN8WP93WW',
  'pf1/PDVR2OAcIJTtYT21',
  'pf1/PfmCJRQ9qOgwcUxb',
  'pf1/QUXJYqzIFAzvXQ3e',
  'pf1/RzEzudurxQFirFoF',
  'pf1/TN5FLPMkVY59iHY2',
  'pf1/XPSOkPINqmsPFOk7',
  'pf1/YD6Y3Nxf9OwUAzPD',
  'pf1/Z2Jpbju6A5ASxiE2',
  'pf1/ZAi4VWhpaLp8LYNr',
  'pf1/a3P821aUxxJbSpVV',
  'pf1/a7hnzLkLPrqRti14',
  'pf1/av7YbbrWBVgNp2hP',
  'pf1/bleCnwZmMAOu4nE4',
  'pf1/cuOCNj2vlx0Q1X3J',
  'pf1/cvip9ij3ejw6rh7t',
  'pf1/ecfp8vGjgZevbTJi',
  'pf1/epvu8cJJt1Q3i5T3',
  'pf1/fKqcMkjlkUL70WJ0',
  'pf1/fsHGAXTXiuvWHE9w',
  'pf1/h9JemJZJl9jJWZX5',
  'pf1/h9ogVoyFP7qMBJhg',
  'pf1/hw79kc0v9smvb6mj',
  'pf1/hybpplypgfzjk71c',
  'pf1/iHgN3OH0lPEMM6on',
  'pf1/iMix2jm1eh8V6cCN',
  'pf1/itkmjn8rlkbs63dw',
  'pf1/jv1jhEk1gPk6iPLv',
  'pf1/kYrFvGcCjii7eVHt',
  'pf1/koSRGjgWYiGBpFMH',
  'pf1/ogIJ8XWiWFlJIF6S',
  'pf1/pX3qRL8U1wfBcH80',
  'pf1/qP52Vv8OelEql6Oq',
  'pf1/qdiec9pwx6jclgla',
  'pf1/szjeStouwI3F3WdP',
  'pf1/wI673u60R4CtW09q',
  'pf1/wzcFH0zkQohrDDGh',
  'pf1/xAxgFvkpvTgGRHZY',
  'pf1/xX5Xwkv4hrdbRZV3',
];

describe('the committed #227 rule', () => {
  it('is drafted, from the owner decision of 2026-11-10', () => {
    expect(attribution227Schema.parse(committedAttribution227)).toEqual(
      committedAttribution227,
    );
    expect(committedAttribution227).toMatchObject({
      decidedOn: '2026-11-10',
      review: { status: 'drafted' },
      ownerDecision: {
        path: 'ep-orch/mvp-20261023/owner-decision-20261110-rework-three-prd-decisions.md',
      },
    });
    expect(
      committedAttribution227.supersededHoldKinds.map(
        ({ kind, segment }) => `${kind}:${segment}`,
      ),
    ).toEqual([
      'superseded:whole-content',
      'superseded:owner-owed-content',
      'superseded:unbounded-origins',
      'superseded:unbounded-mapping',
      'cleared-notice:complete-chain',
    ]);
  });

  it('supersedes by hold-ID kind only', () => {
    const holds = holdsUnderAttribution227(committedAttribution227, () => true);
    expect(holds('spells-534-whole-content-lsboosfk26m0ycqv')).toBe(false);
    expect(holds('class-abilities-625-owner-owed-content')).toBe(false);
    expect(holds('class-abilities-625-owner-owed-PZO9491')).toBe(true);
    expect(holds('items-431-importer-gap-762-0cIAkfoDAK5Pq2XU')).toBe(true);
    expect(holds('pf-companions-508-broken-reference-0cIAkfoDAK5Pq2XU')).toBe(
      true,
    );
    expect(holds('716-notice-PZO1110-complete-chain')).toBe(true);
    // A broken-reference hold a resolved-reference exception names.
    expect(holds('pf-companions-508-broken-reference-TINRItIJpQteBvWH')).toBe(
      false,
    );
    // An id the caller's inForce leaves out holds nothing.
    expect(
      holdsUnderAttribution227(
        committedAttribution227,
        (id) => id !== '716-notice-PZO1110-complete-chain',
      )('716-notice-PZO1110-complete-chain'),
    ).toBe(false);
  });

  // Root's decision of 2026-12-01: the retained-hold exceptions stay as they
  // are until the owner says whether they still apply. Their keys, captured
  // from attribution-227.json at f7c98a1c (pbl-delete-holds).
  it('keeps its 94 retained-hold exceptions', () => {
    const keys = committedAttribution227.exceptions
      .filter(({ kind }) => kind === 'retained-hold')
      .map(({ externalKey }) => externalKey)
      .sort();
    expect(keys).toHaveLength(94);
    expect(keys).toEqual(retainedHoldKeys);
  });

  it('retires only broken-reference holds its batches bear out, the tyrannosaurus’s among them', async () => {
    const resolved = committedAttribution227.exceptions.filter(
      (exception): exception is ResolvedReference227 =>
        exception.kind === 'resolved-reference',
    );
    // The holdIds and rationale the two batch records gave each key these
    // exceptions name, captured at 82a36eb7 (pbl-delete-legal-records), when
    // the per-entry legal records were deleted.
    const batches: Partial<
      Record<string, Partial<Record<string, BatchHoldRecord>>>
    > = resolvedReferenceRecords;
    expect(
      findResolvedReferenceProblems(
        committedAttribution227,
        (batch, key) => batches[batch]?.[key],
        () => true,
      ),
    ).toEqual([]);
    expect(resolved).toHaveLength(101);
    // The 100 #508 companions share one stored reason; Animal Companion
    // Feats (#507) states its own.
    expect(Object.keys(committedAttribution227.sharedReasons)).toEqual([
      'improved-natural-armor-wrong-pack-embedded',
    ]);
    expect(
      resolved
        .filter(({ reason }) => typeof reason === 'string')
        .map(({ externalKey }) => externalKey),
    ).toEqual(['pf1-content/w8QhU9qZ4VXxO4Ij']);
    expect(
      new Set(
        resolved.flatMap(({ batch, reason }) =>
          typeof reason === 'string' ? [] : [`${batch} ${reason.shared}`],
        ),
      ),
    ).toEqual(
      new Set([
        'scripts/catalog/legal/pf-companions-508.json improved-natural-armor-wrong-pack-embedded',
      ]),
    );
    expect(
      resolved.find(
        ({ externalKey }) => externalKey === 'pf1-content/TINRItIJpQteBvWH',
      ),
    ).toMatchObject({
      batch: 'scripts/catalog/legal/pf-companions-508.json',
      holdId: 'pf-companions-508-broken-reference-TINRItIJpQteBvWH',
      references: ['Compendium.pf-content.pf-feats.Item.n1wLrcwaqOSDqrOo'],
    });
  }, 120_000);
});

describe('the gate on the committed scripted match’s fallbacks (root decision 2026-11-13, item 1)', () => {
  /** A pinned class feature whose links the fixture doesn't import. */
  async function linkFree(path: string) {
    const entry = await pinnedEntry({
      pack: 'class-abilities',
      path: `packs/class-abilities/${path}`,
      kind: 'classFeature',
    });
    return {
      ...entry,
      unsupported: entry.unsupported.filter(
        ({ field }) =>
          !['links.classAssociations', 'description.link'].includes(field),
      ),
    };
  }

  /**
   * An option without the powers its reviewed row gives (`grants` and
   * `detail.optionOf`, scripts/catalog/reviewed-option-powers.json): the
   * fixture imports none of them, and admission takes each power as a
   * reference, so with them the option would wait on records these cases do
   * not test.
   */
  function withoutOptionPowers(entry: PreviewEntry): PreviewEntry {
    const { grants: _grants, ...rest } = entry;
    if (rest.detail.kind !== 'classFeature') return rest;
    const { optionOf: _optionOf, ...detail } = rest.detail;
    return { ...rest, detail };
  }

  it('admits Hubris Subdomain on its PCGen line without the parenthetical and its classes’ books', async () => {
    // Divine Anthology p. 7 lists it as "Hubris Subdomain (Glory)" and
    // "(Nobility)"; the Cleric and the Inquisitor take it.
    const hubris = await linkFree('hubris-subdomain.S3e7NaopczIYCfO8.yaml');
    const row = rowOf(gate({ entries: [hubris] }).admitted, hubris.externalKey);
    expect(row?.reason).toMatch(
      /^Admitted under #227: scripted match PZO9472 via player_companion\/divine_anthology\/support\/da_abilities_class_ui\.lst:14 \(the PCGen name without its trailing parenthetical\); .+; PZO1110 via class Cleric \(pf1\/SjFqQceVeVBzBwgn\); PZO1115 via class Inquisitor \(pf1\/Fv3FbmXptuDRiL5y\)\.$/,
    );
  });

  it('admits the Abyssal Bloodrager Bloodline on its line whose KEY has the same words in another order', async () => {
    const abyssal = withoutOptionPowers(
      await linkFree('abyssal-bloodrager-bloodline.7D0gtn4Sf2kW3fQy.yaml'),
    );
    expect(
      rowOf(gate({ entries: [abyssal] }).admitted, abyssal.externalKey)?.reason,
    ).toBe(
      'Admitted under #227: scripted match PZO1129 via roleplaying_game/advanced_class_guide/acg_abilities_class.lst:591 (a KEY with the same words in another order); PZO1129 via class Bloodrager (pf1/E27lMw9YNOAjS009).',
    );
  });

  it('keeps Wind Mystery held on its class association alone', async () => {
    const wind = await linkFree('wind-mystery.tPnQOky1T8jX38WU.yaml');
    const result = gate({ entries: [wind] });
    expect(result.admitted).toEqual([]);
    expect(rowOf(result.held, wind.externalKey)?.reason).toBe(
      'Held under #227: scripted match held: no PCGen match or stored assessment; only its class association names a book: Oracle (PZO1115).',
    );
  });
});

/** A pinned class feature of either Foundry pin, its unimported links dropped. */
async function pinnedFeature(repo: 'pf1' | 'pf1-content', path: string) {
  const [pack, location] =
    repo === 'pf1'
      ? ['class-abilities', `packs/class-abilities/${path}`]
      : ['pf-class-abilities', `src/pf-class-abilities/${path}`];
  const entry = mapEntry({
    source: {
      repo,
      pack,
      path: location,
      record: upstreamRecord.parse(parse(await readPinned(repo, location))),
    },
    kind: 'classFeature',
    resolveKey: () => undefined,
    lookup: new Map(),
    spellClassTags: new Set(),
  });
  return {
    ...entry,
    unsupported: entry.unsupported.filter(
      ({ field }) =>
        !['links.classAssociations', 'description.link'].includes(field),
    ),
  };
}
const reasonOf = async (repo: 'pf1' | 'pf1-content', path: string) => {
  const entry = await pinnedFeature(repo, path);
  const result = gate({ entries: [entry] });
  const admitted = rowOf(result.admitted, entry.externalKey);
  const held = rowOf(result.held, entry.externalKey);
  return admitted ? `admitted: ${admitted.reason}` : `held: ${held?.reason}`;
};

describe('the gate on the committed scripted match’s class-key and domain-list lines (root decision 2026-12-05, item 1)', () => {
  it('admits Hatred Subdomain on its DOMAIN list line and its class’s book', async () => {
    expect(
      await reasonOf('pf1-content', 'Hatred_Subdomain_dXqEVDTniXvQCfRv.yaml'),
    ).toBe(
      'admitted: Admitted under #227: scripted match PZO9450 via player_companion/champions_of_corruption/coc_domains.lst:16 (a DOMAIN list line of the same name); PZO1110 via class Cleric (pf1/SjFqQceVeVBzBwgn).',
    );
  });

  it('admits Time Mystery on its KEY under the Oracle and the Oracle’s book', async () => {
    expect(await reasonOf('pf1', 'time-mystery.TZPWrQ8XAgyZUzdb.yaml')).toBe(
      'admitted: Admitted under #227: scripted match PZO1117 via roleplaying_game/ultimate_magic/um_abilities_class.lst:446 (a KEY under its class ending in its name); PZO1115 via class Oracle (pf1/5S0u8yFcP861wgd1).',
    );
  });

  it('matches Arson Subdomain on both its DOMAIN lines, then the Cleric and the Inquisitor', async () => {
    // Inner Sea Gods and Goblins of Golarion both have reviewed notices.
    expect(await reasonOf('pf1', 'arson-subdomain.QKE50owA3SkjjESt.yaml')).toBe(
      'admitted: Admitted under #227: scripted match PZO9267 via campaign_setting/inner_sea_gods/isg_domains.lst:6 (a DOMAIN list line of the same name); PZO9419 via player_companion/goblins_of_golarion/goog_domains.lst:9 (a DOMAIN list line of the same name); PZO1110 via class Cleric (pf1/SjFqQceVeVBzBwgn); PZO1115 via class Inquisitor (pf1/Fv3FbmXptuDRiL5y).',
    );
  });

  it('keeps Lunar Mystery, Rage (Cleric) and Shadow Subdomain held with the reasons they had, and admits Bows on its reviewed book line alone', async () => {
    const classOnly = (classes: string) =>
      `held: Held under #227: scripted match held: no PCGen match or stored assessment; only its class association names a book: ${classes}.`;
    // Its only line is in a folder with no book.
    expect(await reasonOf('pf1', 'lunar-mystery.1ddnC7domPF2vX2Z.yaml')).toBe(
      classOnly('Oracle (PZO1115)'),
    );
    // Its KEY ends in its name under "Fighter's Finesse", not its class, so
    // no class-key line matches it; a book line is tried only when nothing
    // else matches, and its checked one (book-line-records-check) admits it.
    expect(await reasonOf('pf1-content', 'Bows_0mRdWXnnRb2f36nZ.yaml')).toBe(
      'admitted: Admitted under #227: scripted match PZO1110 via roleplaying_game/core_rulebook/cr_abilities_class.lst:1023 (its reviewed book line); PZO1110 via class Fighter (pf1/WLqBCT5DqmGAx8Wd).',
    );
    expect(await reasonOf('pf1', 'rage-cleric.HJMvo9iDrDwjLAgM.yaml')).toBe(
      classOnly('Cleric (PZO1110)'),
    );
    // No DOMAIN list has a line of its name.
    expect(
      await reasonOf('pf1', 'shadow-subdomain.H5BScdULGUCOEt5L.yaml'),
    ).toBe(classOnly('Cleric (PZO1110), Inquisitor (PZO1115)'));
  });
});

describe('the gate on the committed scripted match’s masterpiece-key lines (root decision 2026-12-05, item 4)', () => {
  const bardOnly =
    'held: Held under #227: scripted match held: no PCGen match or stored assessment; only its class association names a book: Bard (PZO1110).';

  it('admits Stone Face on its Masterpiece KEY in Ultimate Magic, then the Bard’s book via its class key', async () => {
    expect(
      await reasonOf(
        'pf1-content',
        'Stone_Face__Comedy__Oratory__32VT16Zrc4TPDdD2.yaml',
      ),
    ).toBe(
      'admitted: Admitted under #227: scripted match PZO1117 via roleplaying_game/ultimate_magic/um_abilities_class.lst:181 (a Masterpiece KEY of its name without its parenthetical); PZO1110 via class Bard (pf1/6GjOjO6r3R06fLwE).',
    );
  });

  it('admits Ancients’ Flight and Anthem of Pageantry on their reviewed PCGen dataset notices', async () => {
    expect(
      await reasonOf(
        'pf1-content',
        'Ancients__Flight__Oratory__G3bhtpVqHA2mz2bO.yaml',
      ),
    ).toBe(
      'admitted: Admitted under #227: scripted match PZO9434 via player_companion/dragonslayers_handbook/dsh_abilities_class.lst:57 (a Masterpiece KEY of its name without its parenthetical); PZO1110 via class Bard (pf1/6GjOjO6r3R06fLwE).',
    );
    expect(
      await reasonOf(
        'pf1-content',
        'Anthem_of_Pageantry__String__Wind__9ZplJh0qBKFyXTWE.yaml',
      ),
    ).toBe(
      'admitted: Admitted under #227: scripted match PZO9476 via player_companion/heroes_of_the_high_court/hothc_abilities.lst:36 (a Masterpiece KEY of its name without its parenthetical); PZO1110 via class Bard (pf1/6GjOjO6r3R06fLwE).',
    );
  });

  it('keeps Rage (Cleric), Camouflage (Talent), The Canticle of Joy, Song of Extinction, Pallavi of Nirvana’s Blossoming and Fugue de Rue d’Auseil held with the reasons they had', async () => {
    // The parenthetical is dropped only onto a Masterpiece KEY.
    expect(await reasonOf('pf1', 'rage-cleric.HJMvo9iDrDwjLAgM.yaml')).toBe(
      'held: Held under #227: scripted match held: no PCGen match or stored assessment; only its class association names a book: Cleric (PZO1110).',
    );
    expect(
      await reasonOf('pf1', 'camouflage-talent.58JR74Tzt6zxEJmE.yaml'),
    ).toBe(
      'held: Held under #227: scripted match held: no PCGen match or stored assessment; only its class association names a book: Investigator (PZO1129), Ninja (PZO1118), Rogue (PZO1110), Slayer (PZO1129).',
    );
    // Its two Bastards of Golarion lines, bog_abilities.lst:57 and
    // bog_abilities_class.lst:37, are named "The Canticle of Joy" and
    // "Masterpiece (The Canticle of Joy)": two objects, so none is chosen.
    expect(
      await reasonOf(
        'pf1-content',
        'The_Canticle_of_Joy__Sing__eoWmf1kLtiPAWrus.yaml',
      ),
    ).toBe(bardOnly);
    // Its one line, aandl_abilities.lst:7, is in a folder with no book.
    expect(
      await reasonOf(
        'pf1-content',
        'Song_of_Extinction__Sing__String__Wind__znwVRImxtaPKJkX2.yaml',
      ),
    ).toBe(bardOnly);
    // Its one KEY, `Masterpiece ~ Pallavi of Nirvanas Blossoming`
    // (boa_abilities.lst:75), spells its name without the apostrophe.
    expect(
      await reasonOf(
        'pf1-content',
        'Pallavi_of_Nirvana_s_Blossoming__Dance__r7dF42aZVm6ds0kF.yaml',
      ),
    ).toBe(bardOnly);
    // No parenthetical: the rule is not tried.
    expect(
      await reasonOf(
        'pf1-content',
        'Fugue_de_Rue_d_Auseil_IZnhatszxIrQClm0.yaml',
      ),
    ).toBe(bardOnly);
  });
});
