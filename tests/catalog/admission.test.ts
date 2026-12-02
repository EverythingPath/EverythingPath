// @vitest-environment node
import { expect, it, vi } from 'vitest';
import * as noticeResolver from '../../src/lib/catalog/resolve-notice';
import {
  assessCatalogAdmission,
  computeFingerprint,
} from '../../scripts/catalog/admission';
import type { Section15Registry } from '../../src/lib/catalog/admission-schema';
import type { PreviewEntry } from '../../scripts/catalog/map';
import type { CurationRecord } from '../../scripts/catalog/curation';
import { section15Registry } from '../../src/lib/catalog/section15-registry-data';
import { heldNotices } from '../../scripts/catalog/legal/held-notices';
import {
  committedNoticeClearances,
  knownNoticeHoldReason,
} from '../../scripts/catalog/legal/notice-clearances';

function entry(externalKey = 'pf1/feat'): PreviewEntry {
  return {
    externalKey,
    upstreamKey: externalKey,
    pack: 'feats',
    name: 'Reviewed feat',
    description: '<p>Fixture content.</p>',
    detail: { kind: 'feat', featTypes: [], repeatable: 'unreviewed' },
    // The book each fixture's synthetic assessment once required.
    sources: [{ book: 'BOOK' }],
    modifiers: [],
    unsupported: [],
  };
}

/** The candidate `externalKey` declares `books`. */
function declare(
  input: { artifact: { catalog: { entries: PreviewEntry[] } } },
  externalKey: string,
  books: string[],
) {
  const candidate = input.artifact.catalog.entries.find(
    (item) => item.externalKey === externalKey,
  );
  if (!candidate) throw new Error(`Missing candidate ${externalKey}`);
  candidate.sources = books.map((book) => ({ book }));
}

function fixture(entries = [entry()]) {
  const summary = {
    upstreamRecords: entries.length,
    admitted: entries.length,
    excluded: 0,
    unassigned: 0,
    byKind: {},
  };
  const artifact = {
    curation: {
      passed: true,
      missing: [],
      applied: [],
      stale: [],
      unused: [],
      unresolvedMechanics: [],
      unresolvedDescriptions: [],
      summary: {
        required: 0,
        drafted: 0,
        checked: 0,
        missing: 0,
        descriptions: { candidates: 0, drafted: 0, checked: 0 },
      },
    },
    catalog: {
      purpose: 'preview',
      releaseAdmission: 'not-evaluated',
      remaps: [],
      inputs: [],
      summary,
      entries,
      resources: [] as PreviewEntry[],
    },
    unsupported: {
      purpose: 'preview',
      summary: { entries: 0, issues: 0 },
      entries: [],
    },
    comparison: {
      coverageComplete: true,
      summary,
      packs: [],
      records: entries.map((item) => ({
        repo: 'pf1' as const,
        pack: item.pack,
        path: `${item.externalKey}.yaml`,
        externalKey: item.upstreamKey,
        name: item.name,
        status: 'admitted' as const,
        reason: 'In scope',
      })),
    },
  };
  const registry = {
    BOOK: {
      title: 'Fixture book',
      notice: 'Fixture copyright notice.',
      checkedAgainst: 'printed' as const,
      checkedOn: '2026-10-02',
      aliases: [] as string[],
      reviewStatus: 'reviewed' as const,
      provenance: ['Fixture printed book'],
    },
  };
  return { artifact, registry };
}

it('admits a definition with unresolved curation mechanics, labelled unverified, not failing the gate (#227 slice 4)', () => {
  const input = fixture();
  const record: CurationRecord = {
    externalKey: 'pf1/feat',
    kind: 'note',
    target: '',
    text: 'Needs review',
    textSha256: '0'.repeat(64),
    status: 'drafted',
    outputs: [],
    rationale: 'Fixture awaiting review.',
    diagnostics: [
      { kind: 'review', text: 'Review the remaining circumstance.' },
      { kind: 'unresolved', text: 'Unsupported target.' },
    ],
    seedBindings: [],
  };
  const artifact = {
    ...input.artifact,
    curation: {
      ...input.artifact.curation,
      passed: false,
      unresolvedMechanics: [record],
    },
  };
  const result = assessCatalogAdmission({ ...input, artifact });
  expect(result.failures).toEqual([]);
  expect(result.admitted).toContainEqual(
    expect.objectContaining({
      externalKey: 'pf1/feat',
      unverified: ['unresolved curation mechanics'],
    }),
  );
});

function reviewedPair() {
  const original = fixture([entry(), entry('pf1/unrelated')]);
  const input = {
    ...original,
    registry: {
      ...original.registry,
      OTHER: { ...original.registry.BOOK },
    },
  };
  declare(input, 'pf1/unrelated', ['OTHER']);
  return input;
}

it('admits a definition on its declared book with its reviewed notice', () => {
  const result = assessCatalogAdmission(fixture());
  expect(result.passed).toBe(true);
  expect(result.admitted).toEqual([
    expect.objectContaining({
      externalKey: 'pf1/feat',
      name: 'Reviewed feat',
      requiredNotices: ['BOOK'],
    }),
  ]);
  expect(result.held).toEqual([]);
  expect(result.failures).toEqual([]);
});

it('holds a definition whose declared book has no reviewed notice without failing unrelated admission', () => {
  const input = fixture([entry(), entry('pf1/unresolved')]);
  declare(input, 'pf1/unresolved', ['MISSING']);
  const result = assessCatalogAdmission(input);
  expect(result.passed).toBe(true);
  expect(result.admitted.map((row) => row.externalKey)).toEqual(['pf1/feat']);
  expect(result.held).toEqual([
    expect.objectContaining({
      externalKey: 'pf1/unresolved',
      reason:
        'Held under #227: declared book MISSING lacks reviewed notices: MISSING.',
      missingNotices: ['MISSING'],
    }),
  ]);
});

// #227: a declared book is the basis; without a reviewed notice it holds.
it.each([
  { books: [], reason: 'no declared book and no scripted match' },
  {
    books: ['MISSING'],
    reason:
      'Held under #227: declared book MISSING lacks reviewed notices: MISSING.',
  },
])(
  'holds an inventoried definition whose sources $books give no reviewed notice',
  ({ books, reason }) => {
    const candidate = entry('pf1/new-unsourced-feat');
    candidate.sources = books.map((book) => ({ book }));
    const input = fixture([entry(), candidate]);
    const result = assessCatalogAdmission(input);
    expect(result.passed).toBe(true);
    expect(result.admitted.map((row) => row.externalKey)).toEqual(['pf1/feat']);
    expect(result.held).toEqual([
      {
        externalKey: 'pf1/new-unsourced-feat',
        name: 'Reviewed feat',
        reason,
        requiredNotices: books,
        missingNotices: books,
        evidence: [],
      },
    ]);
    expect(result.failures).toEqual([]);
  },
);

// The changes to the declared book's notice that hold its row.
const acceptedReviewGaps: {
  problem: string;
  change: (input: ReturnType<typeof reviewedPair>) => void;
  reason: string;
  requiredNotices: string[];
  missingNotices: string[];
}[] = [
  {
    problem: 'missing required notice',
    change: (input) => {
      declare(input, 'pf1/feat', ['ABSENT']);
    },
    reason:
      'Held under #227: declared book ABSENT lacks reviewed notices: ABSENT.',
    requiredNotices: ['ABSENT'],
    missingNotices: ['ABSENT'],
  },
  {
    problem: 'blank notice text',
    change: (input) => {
      input.registry.BOOK.notice = ' ';
    },
    reason: 'Held under #227: declared book BOOK lacks reviewed notices: BOOK.',
    requiredNotices: ['BOOK'],
    missingNotices: ['BOOK'],
  },
  {
    problem: 'unreviewed notice',
    change: (input) => {
      Object.assign(input.registry.BOOK, {
        reviewStatus: 'unreviewed',
        checkedAgainst: 'unreviewed',
      });
    },
    reason: 'Held under #227: declared book BOOK lacks reviewed notices: BOOK.',
    requiredNotices: ['BOOK'],
    missingNotices: ['BOOK'],
  },
  {
    problem: 'notice without review provenance',
    change: (input) => {
      input.registry.BOOK.provenance = [];
    },
    reason: 'Held under #227: declared book BOOK lacks reviewed notices: BOOK.',
    requiredNotices: ['BOOK'],
    missingNotices: ['BOOK'],
  },
];

it.each(
  (['confirmed', 'reviewed-coverage'] as const).flatMap((status) =>
    acceptedReviewGaps.map((gap) => ({ ...gap, status })),
  ),
)(
  'holds a definition with $problem without failing unrelated admission (the $status row of the base)',
  ({ change, reason, requiredNotices, missingNotices }) => {
    const input = reviewedPair();
    change(input);
    const result = assessCatalogAdmission(input);
    expect(result).toMatchObject({
      passed: true,
      admitted: [{ externalKey: 'pf1/unrelated' }],
      held: [
        {
          externalKey: 'pf1/feat',
          reason,
          requiredNotices,
          missingNotices,
          evidence: [],
        },
      ],
      requiredNotices: ['OTHER'],
      failures: [],
    });
  },
);

it('fails a candidate absent from the import inventory', () => {
  const input = fixture();
  input.artifact.comparison.records = [];
  expect(assessCatalogAdmission(input)).toMatchObject({
    passed: false,
    admitted: [],
    failures: [
      {
        externalKey: 'pf1/feat',
        reason: expect.stringMatching(/unaccounted/i),
      },
    ],
  });
});

it('omits parents and resources transitively when their referenced definition is held', () => {
  const feature = entry('pf1/feature');
  const parent = {
    ...entry('pf1/parent'),
    description: '<a href="catalog:pf1/feature">Feature</a>',
  };
  const resource = {
    ...entry('pf1/resource'),
    description: '<a href="catalog:pf1/parent">Parent</a>',
  };
  const input = fixture([feature, parent, resource]);
  input.artifact.catalog.resources.push(input.artifact.catalog.entries.pop()!);
  // Held: it declares no book.
  declare(input, 'pf1/feature', []);
  const result = assessCatalogAdmission(input);
  expect(result.passed).toBe(true);
  expect(result.admitted).toEqual([]);
  expect(result.held.map((row) => row.externalKey)).toEqual(['pf1/feature']);
  expect(
    result.dependentOmissions.map((row) => row.externalKey).sort(),
  ).toEqual(['pf1/parent', 'pf1/resource']);
});

it('fails an admitted definition whose required notice becomes unavailable and omits its dependents', () => {
  const feature = entry('pf1/feature');
  const parent = {
    ...entry('pf1/parent'),
    description: '<a href="catalog:pf1/feature">Feature</a>',
  };
  const resource = {
    ...entry('pf1/resource'),
    description: '<a href="catalog:pf1/parent">Parent</a>',
  };
  const input = {
    ...fixture([feature, parent, resource, entry('pf1/unrelated')]),
    registry: {
      ...fixture([]).registry,
      OTHER: { ...fixture([]).registry.BOOK },
    },
  };
  for (const key of ['pf1/parent', 'pf1/resource', 'pf1/unrelated'])
    declare(input, key, ['OTHER']);
  input.artifact.catalog.resources.push(
    input.artifact.catalog.entries.splice(2, 1)[0]!,
  );
  // BOOK becomes unavailable at its last read: the gate's check of the rows
  // it admitted, after it admitted the feature on BOOK.
  const resolveNotice = noticeResolver.resolveNotice;
  let bookReads = 0;
  const counter = vi
    .spyOn(noticeResolver, 'resolveNotice')
    .mockImplementation((args) => {
      if (args.code === 'BOOK') bookReads += 1;
      return resolveNotice(args);
    });
  assessCatalogAdmission(input);
  counter.mockRestore();
  const lastRead = bookReads;
  bookReads = 0;
  const resolver = vi
    .spyOn(noticeResolver, 'resolveNotice')
    .mockImplementation((args) => {
      if (args.code !== 'BOOK') return resolveNotice(args);
      bookReads += 1;
      return bookReads === lastRead ? undefined : resolveNotice(args);
    });
  try {
    const result = assessCatalogAdmission(input);
    expect(result).toMatchObject({
      passed: false,
      admitted: [{ externalKey: 'pf1/unrelated' }],
      held: [],
      requiredNotices: ['OTHER'],
      failures: [
        {
          externalKey: 'pf1/feature',
          reason:
            'Admitted candidate is missing reviewed required notices: BOOK.',
        },
      ],
    });
    expect(
      result.dependentOmissions.map((row) => ({
        externalKey: row.externalKey,
        reason: row.reason,
      })),
    ).toEqual([
      { externalKey: 'pf1/parent', reason: 'Dependent omission: pf1/feature.' },
      {
        externalKey: 'pf1/resource',
        reason: 'Dependent omission: pf1/parent.',
      },
    ]);
  } finally {
    resolver.mockRestore();
  }
});

it('resolves cyclic dependencies and preserves transitive omission order when a dependency becomes held', () => {
  const first = entry('pf1/first');
  const second = entry('pf1/second');
  const dependency = entry('pf1/dependency');
  first.description =
    '<a href="catalog:pf1/second">Second</a><a href="catalog:pf1/dependency">Dependency</a>';
  second.description = '<a href="catalog:pf1/first">First</a>';
  const input = fixture([first, second, dependency]);
  expect(
    assessCatalogAdmission(input).admitted.map((row) => row.externalKey),
  ).toEqual(['pf1/first', 'pf1/second', 'pf1/dependency']);
  // Held: it declares no book.
  declare(input, 'pf1/dependency', []);
  const result = assessCatalogAdmission(input);
  expect(result.passed).toBe(true);
  expect(result.admitted).toEqual([]);
  expect(
    result.dependentOmissions.map((row) => ({
      key: row.externalKey,
      reason: row.reason,
    })),
  ).toEqual([
    { key: 'pf1/first', reason: 'Dependent omission: pf1/dependency.' },
    { key: 'pf1/second', reason: 'Dependent omission: pf1/first.' },
  ]);
});

it.each(['no declared book', 'a declared book without a reviewed notice'])(
  'omits dependent parents and resources transitively when their child is held for %s',
  (problem) => {
    const feature = entry('pf1/feature');
    const parent = {
      ...entry('pf1/parent'),
      description: '<a href="catalog:pf1/feature">Feature</a>',
    };
    const resource = {
      ...entry('pf1/resource'),
      description: '<a href="catalog:pf1/parent">Parent</a>',
    };
    const input = fixture([feature, parent, resource]);
    declare(
      input,
      'pf1/feature',
      problem === 'no declared book' ? [] : ['ABSENT'],
    );
    input.artifact.catalog.resources.push(
      input.artifact.catalog.entries.pop()!,
    );
    const result = assessCatalogAdmission(input);
    expect(result).toMatchObject({
      passed: true,
      admitted: [],
      held: [{ externalKey: 'pf1/feature' }],
      failures: [],
    });
    expect(
      result.dependentOmissions.map((row) => row.externalKey).sort(),
    ).toEqual(['pf1/parent', 'pf1/resource']);
  },
);

it.each([
  [
    'duplicate identity',
    (input: ReturnType<typeof fixture>) => {
      input.artifact.catalog.resources.push(input.artifact.catalog.entries[0]!);
    },
  ],
  [
    'broken link',
    (input: ReturnType<typeof fixture>) => {
      input.artifact.catalog.entries[0]!.description =
        '<a href="catalog:pf1/absent">Absent</a>';
    },
  ],
  [
    'lost feature reference',
    (input: ReturnType<typeof fixture>) => {
      input.artifact.catalog.entries[0]!.unsupported.push({
        field: 'links.classAssociations',
        reason: 'Missing or out-of-scope feature reference.',
      });
    },
  ],
  [
    'omitted inventory record',
    (input: ReturnType<typeof fixture>) => {
      input.artifact.catalog.entries = [];
    },
  ],
])('fails %s even when its row is held', (_, change) => {
  const input = fixture();
  // Held: it declares no book.
  declare(input, 'pf1/feat', []);
  change(input);
  const result = assessCatalogAdmission(input);
  expect(result.passed).toBe(false);
  expect(
    result.failures.some((failure) =>
      /broken|duplicate|unaccounted/i.test(failure.reason),
    ),
  ).toBe(true);
});

function retainedInput() {
  return {
    ...fixture([]),
    retainedUses: [
      {
        useId: 'saved-copy',
        externalKey: 'pf1/withdrawn',
        name: 'Existing edited copy',
        characterId: 'character-one',
        definitionFingerprint: 'last-usable-definition',
        admittedRelease: 1,
        requiredNotices: ['UNAVAILABLE'],
      },
    ],
    retainedExceptions: [
      {
        useId: 'saved-copy',
        externalKey: 'pf1/withdrawn',
        definitionFingerprint: 'last-usable-definition',
        reason: 'Attribution revoked; existing copy preserved.',
        requiredNotices: ['UNAVAILABLE'],
      },
    ],
  };
}

it('reports retained copies absent from the candidate without implying their missing notice is supplied', () => {
  const result = assessCatalogAdmission(retainedInput());
  expect(result.passed).toBe(true);
  expect(result.retainedExceptions).toEqual([
    expect.objectContaining({
      externalKey: 'pf1/withdrawn',
      useId: 'saved-copy',
      characterId: 'character-one',
      definitionFingerprint: 'last-usable-definition',
      missingNotices: ['UNAVAILABLE'],
    }),
  ]);
  expect(result.requiredNotices).toEqual(['UNAVAILABLE']);
  expect(result.admitted).toEqual([]);
});

it.each([
  [
    'unreported existing use',
    (input: ReturnType<typeof retainedInput>) => {
      input.retainedExceptions = [];
    },
  ],
  [
    'invented previous admission',
    (input: ReturnType<typeof retainedInput>) => {
      input.retainedUses = [];
    },
  ],
  [
    'held revision replacing last usable definition',
    (input: ReturnType<typeof retainedInput>) => {
      input.retainedExceptions[0]!.definitionFingerprint = 'held-revision';
    },
  ],
  [
    'lost retained notice obligation',
    (input: ReturnType<typeof retainedInput>) => {
      input.retainedExceptions[0]!.requiredNotices = [];
    },
  ],
])('fails a retained exception with %s', (_, change) => {
  const input = retainedInput();
  change(input);
  const result = assessCatalogAdmission(input);
  expect(result.passed).toBe(false);
  expect(result.failures).toContainEqual(
    expect.objectContaining({
      externalKey: 'pf1/withdrawn',
      reason: expect.stringMatching(/retained/i),
    }),
  );
});

it('admits definitions on a book read through its notice’s alias', () => {
  const input = fixture([entry(), entry('pf1/second')]);
  input.registry.BOOK.aliases = ['OLD_CODE'];
  declare(input, 'pf1/feat', ['OLD_CODE']);
  declare(input, 'pf1/second', ['OLD_CODE']);
  expect(assessCatalogAdmission(input).passed).toBe(true);
});

it('carries explicit importer attribution holds without fabricating a review', () => {
  const input = fixture();
  input.artifact.catalog.entries[0]!.unsupported.push({
    field: 'attribution',
    reason: 'Known notice/evidence hold (#227/#241).',
  });
  input.artifact.catalog.entries[0]!.sources = [{ book: 'MISSING' }];
  const result = assessCatalogAdmission(input);
  expect(result.passed).toBe(true);
  expect(result.held).toEqual([
    expect.objectContaining({
      externalKey: 'pf1/feat',
      reason: 'Known notice/evidence hold (#227/#241).',
      missingNotices: ['MISSING'],
    }),
  ]);
});

it('lifts the importer’s known-notice mark only while the clearance names every source group', () => {
  const input = fixture();
  input.artifact.catalog.entries[0]!.unsupported.push({
    field: 'attribution',
    reason: knownNoticeHoldReason,
  });
  // The committed clearance names every group: its declared book decides.
  expect(assessCatalogAdmission(input)).toMatchObject({
    admitted: [{ externalKey: 'pf1/feat' }],
    held: [],
  });
  // The mark doesn't name its group, so one group in force keeps it holding.
  const [, ...others] = committedNoticeClearances.cleared.knownNoticeHolds;
  expect(
    assessCatalogAdmission({ ...input, clearedImporterHolds: others }),
  ).toMatchObject({
    admitted: [],
    held: [{ externalKey: 'pf1/feat', reason: knownNoticeHoldReason }],
  });
});

it('requires actual reviewed notice provenance, not a reviewed status alone', () => {
  const input = fixture();
  input.registry.BOOK.provenance = [];
  const result = assessCatalogAdmission(input);
  expect(result).toMatchObject({
    passed: true,
    admitted: [],
    held: [
      {
        reason:
          'Held under #227: declared book BOOK lacks reviewed notices: BOOK.',
        missingNotices: ['BOOK'],
      },
    ],
    failures: [],
  });
});

it('accounts for a last usable candidate body as a retained exception without new admission', () => {
  const input = {
    ...fixture(),
    retainedUses: retainedInput().retainedUses,
    retainedExceptions: retainedInput().retainedExceptions,
  };
  const body = input.artifact.catalog.entries[0]!;
  // Held once its body changes: it declares no book.
  body.sources = [];
  input.retainedUses[0] = {
    ...input.retainedUses[0]!,
    externalKey: body.externalKey,
    definitionFingerprint: computeFingerprint(body),
  };
  input.retainedExceptions[0] = {
    ...input.retainedExceptions[0]!,
    externalKey: body.externalKey,
    definitionFingerprint: computeFingerprint(body),
  };
  const result = assessCatalogAdmission(input);
  expect(result.passed).toBe(true);
  expect(result.admitted).toEqual([]);
  expect(result.retainedExceptions).toHaveLength(1);
  body.description = 'A held revision cannot replace the saved body.';
  expect(assessCatalogAdmission(input)).toMatchObject({
    passed: true,
    admitted: [],
    held: [
      {
        externalKey: body.externalKey,
        reason: 'no declared book and no scripted match',
      },
    ],
    retainedExceptions: [
      { definitionFingerprint: input.retainedUses[0]?.definitionFingerprint },
    ],
    failures: [],
  });
});

const advancedRaceGuideNotice =
  'pf1-content/notice/457075cca66db294b4beb065fd7edbe6c2b85823dca6d9b070d95688b536ac1e';
const advancedPlayersGuideNotice =
  'pf1-content/notice/7d75468ec859d3452bcef8458792e6ef19c7aafcf9cbaf2f759fdf4bc923b2a2';

function withReviewedNotices(
  input: ReturnType<typeof fixture>,
  notices: Record<string, string[]>,
) {
  const registry: Section15Registry = { ...input.registry };
  for (const [code, aliases] of Object.entries(notices)) {
    const notice = section15Registry[code];
    if (!notice) throw new Error(`Missing registry notice ${code}`);
    registry[code] = { ...notice, aliases };
  }
  return { ...input, registry };
}

function heldNoticeInputs() {
  const input = withReviewedNotices(
    fixture([entry(), entry('pf1/arg-feat'), entry('pf1/apg-feat')]),
    {
      [advancedRaceGuideNotice]: [],
      [advancedPlayersGuideNotice]: ['PZO1115'],
    },
  );
  declare(input, 'pf1/arg-feat', [advancedRaceGuideNotice]);
  declare(input, 'pf1/apg-feat', ['PZO1115']);
  return input;
}
const holdIdsOn = (notice: string) =>
  heldNotices
    .filter((hold) => hold.notices.includes(notice))
    .map((hold) => hold.id);

it('refuses a reviewed definition requiring a batch-held notice chain and names the hold', () => {
  // The committed clearance clears every hold (owner, 2026-10-30); with none
  // cleared, a recorded hold still holds.
  const result = assessCatalogAdmission({
    ...heldNoticeInputs(),
    clearedHoldIds: [],
  });
  expect(result).toMatchObject({
    passed: true,
    admitted: [{ externalKey: 'pf1/feat', requiredNotices: ['BOOK'] }],
    held: [
      {
        externalKey: 'pf1/arg-feat',
        reason: expect.stringContaining(
          `notice holds ${advancedRaceGuideNotice}`,
        ),
        missingNotices: [],
      },
      {
        externalKey: 'pf1/apg-feat',
        reason: expect.stringContaining('notice holds PZO1115'),
        missingNotices: [],
      },
    ],
    requiredNotices: ['BOOK'],
    failures: [],
  });
  const requiredHolds: [string, string][] = [
    ['pf1/arg-feat', advancedRaceGuideNotice],
    ['pf1/apg-feat', 'PZO1115'],
  ];
  for (const [externalKey, notice] of requiredHolds) {
    const held = result.held.find((row) => row.externalKey === externalKey);
    const recorded = heldNotices.filter((hold) =>
      hold.notices.includes(notice),
    );
    expect(recorded.length).toBeGreaterThan(0);
    for (const hold of recorded) expect(held?.reason).toContain(hold.id);
  }
});

it('admits a reviewed definition whose notice holds are cleared, as the committed clearance clears them', () => {
  const cleared = new Set(committedNoticeClearances.cleared.heldNotices);
  for (const notice of [advancedRaceGuideNotice, 'PZO1115']) {
    expect(holdIdsOn(notice).length).toBeGreaterThan(0);
    for (const id of holdIdsOn(notice)) expect(cleared.has(id), id).toBe(true);
  }
  const result = assessCatalogAdmission(heldNoticeInputs());
  expect(result).toMatchObject({
    passed: true,
    admitted: [
      { externalKey: 'pf1/feat', requiredNotices: ['BOOK'] },
      {
        externalKey: 'pf1/arg-feat',
        requiredNotices: [advancedRaceGuideNotice],
      },
      { externalKey: 'pf1/apg-feat', requiredNotices: ['PZO1115'] },
    ],
    held: [],
    failures: [],
  });
  expect(result.requiredNotices).toEqual(
    ['BOOK', 'PZO1115', advancedRaceGuideNotice].sort(),
  );
});

it('keeps an uncleared hold holding beside cleared ones', () => {
  const [uncleared, ...others] = holdIdsOn('PZO1115');
  expect(uncleared).toBeDefined();
  const result = assessCatalogAdmission({
    ...heldNoticeInputs(),
    clearedHoldIds: committedNoticeClearances.cleared.heldNotices.filter(
      (id) => id !== uncleared,
    ),
  });
  expect(result.admitted.map(({ externalKey }) => externalKey)).toEqual([
    'pf1/feat',
    'pf1/arg-feat',
  ]);
  const [held] = result.held;
  expect(held).toMatchObject({
    externalKey: 'pf1/apg-feat',
    reason: `Held under #227: notice holds PZO1115 (${uncleared}).`,
    missingNotices: [],
  });
  for (const id of others) expect(held?.reason).not.toContain(id);
});

it('holds a cleared notice without a reviewed Registry identity as missing', () => {
  const advancedPlayersGuide = {
    title: "Pathfinder Roleplaying Game Advanced Player's Guide",
    notice:
      "Pathfinder Roleplaying Game Advanced Player's Guide. © 2010, Paizo Publishing, LLC; Author: Jason Bulmahn",
    checkedAgainst: 'prd' as const,
    checkedOn: '2026-10-30',
    aliases: [],
    provenance: ['http://paizo.com/pathfinderRPG/prd/openGameLicense.html'],
  };
  const registries: Section15Registry[] = [
    // No identity at all, or a drafted one: either way it is missing.
    {},
    { PZO1115: { ...advancedPlayersGuide, reviewStatus: 'unreviewed' } },
  ];
  for (const registry of registries) {
    const input = fixture([entry(), entry('pf1/apg-feat')]);
    const withRegistry = {
      ...input,
      registry: { ...input.registry, ...registry },
    };
    declare(withRegistry, 'pf1/apg-feat', ['PZO1115']);
    expect(holdIdsOn('PZO1115').length).toBeGreaterThan(0);
    expect(assessCatalogAdmission(withRegistry)).toMatchObject({
      passed: true,
      admitted: [{ externalKey: 'pf1/feat' }],
      held: [
        {
          externalKey: 'pf1/apg-feat',
          reason:
            'Held under #227: declared book PZO1115 lacks reviewed notices: PZO1115.',
          missingNotices: ['PZO1115'],
        },
      ],
    });
  }
});

it('keeps the reviewed, unheld Core Rulebook notice admissible beside its held compilation variant', () => {
  const input = withReviewedNotices(fixture(), { CRB: ['PZO1110'] });
  declare(input, 'pf1/feat', ['PZO1110']);
  expect(assessCatalogAdmission(input)).toMatchObject({
    passed: true,
    admitted: [{ externalKey: 'pf1/feat', requiredNotices: ['PZO1110'] }],
    held: [],
  });
});
