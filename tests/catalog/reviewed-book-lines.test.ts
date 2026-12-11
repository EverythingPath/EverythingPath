// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { parse } from 'yaml';
import {
  buildAttribution227Matches,
  buildPcgenNameIndex,
  type BookLineInput,
} from '../../scripts/catalog/attribution-227-matcher';
import {
  attribution227MatchLookup,
  committedAttribution227Matches,
  type Attribution227Matches,
} from '../../scripts/catalog/attribution/attribution-227-matches';
import { describeAttribution227Decision } from '../../scripts/catalog/attribution/attribution-227';
import {
  mapEntry,
  upstreamRecord,
  type PreviewEntry,
} from '../../scripts/catalog/map';
import {
  classGrantsOf,
  type ReviewedPcgenRecord,
} from '../../scripts/catalog/reviewed-pcgen-records';
import {
  bookLineRecordIdentity,
  committedReviewedBookLines,
  foundryBookNamesOf,
  headerNamesBook,
  listReviewedBookLineReviews,
  parseReviewedBookLines,
  type ReviewedBookLine,
} from '../../scripts/catalog/reviewed-book-lines';
import { readPinned } from './pinned-sources';

// The reviewed book lines (root decision of 2026-12-07, book-line-records):
// a record no rule matches, with one real PCGen line, matched last by its
// reviewed line and book. Published Foundry records and PCGen lists from the
// pinned store; the records are fixtures, never the committed list.

const PU = 'roleplaying_game/pathfinder_unchained/pu_abilities_class.lst';
const CR = 'roleplaying_game/core_rulebook/cr_abilities_class.lst';
const CRC = 'roleplaying_game/core_rulebook/cr_races_companion.lst';
const UC = 'roleplaying_game/ultimate_combat/uc_abilities_class.lst';
const CE = 'roleplaying_game/core_essentials/ce_races_familiar_cr.lst';
const ACG = 'roleplaying_game/advanced_class_guide/acg_abilities_class.lst';
const pcgenPaths = [
  'roleplaying_game/pathfinder_unchained/_pathfinder_unchained.pcc',
  PU,
  'roleplaying_game/core_rulebook/core_rulebook.pcc',
  CR,
  CRC,
  'roleplaying_game/ultimate_combat/_ultimate_combat.pcc',
  UC,
  'roleplaying_game/core_essentials/_core_essentials.pcc',
  CE,
  'roleplaying_game/advanced_class_guide/_advanced_class_guide.pcc',
  ACG,
];
const pcgenFiles = await Promise.all(
  pcgenPaths.map(async (path) => ({
    path,
    text: await readPinned('pcgen', `data/pathfinder/paizo/${path}`),
  })),
);
const index = buildPcgenNameIndex({ files: pcgenFiles });
const listText = (path: string) =>
  pcgenFiles.find((file) => file.path === path)?.text;
const bookNames = foundryBookNamesOf(
  await readPinned('pf1', 'module/registry/sources.mjs'),
);

/** A pinned record as the importer maps it: pf1's under `packs/<pack>/`, pf1-content's under `src/<pack>/`. */
async function pinnedEntry({
  repo,
  pack,
  file,
  kind,
}: {
  repo: 'pf1' | 'pf1-content';
  pack: string;
  file: string;
  kind: 'classFeature' | 'class' | 'familiar' | 'companion';
}): Promise<PreviewEntry> {
  const path = `${repo === 'pf1' ? 'packs' : 'src'}/${pack}/${file}`;
  return mapEntry({
    source: {
      repo,
      pack,
      path,
      record: upstreamRecord.parse(parse(await readPinned(repo, path))),
    },
    kind,
    resolveKey: (key) => (kind === 'class' ? key : undefined),
    lookup: new Map(),
    spellClassTags: new Set(),
  });
}
const pf1Feature = (path: string) =>
  pinnedEntry({
    repo: 'pf1',
    pack: 'class-abilities',
    file: path,
    kind: 'classFeature',
  });
const contentFeature = (path: string) =>
  pinnedEntry({
    repo: 'pf1-content',
    pack: 'pf-class-abilities',
    file: path,
    kind: 'classFeature',
  });
// Pathfinder Unchained p. 16: an unchained monk's ki power.
const cobraBreath = await pf1Feature('cobra-breath-uc.6lxbConWWOonAsoD.yaml');
// Core Rulebook p. 56: the fighter's weapon training groups.
const axes = await contentFeature('Axes_63qOlmYDoE434kHc.yaml');
// Ultimate Combat: Firearms, a KEY its list gives two lines.
const firearms = await contentFeature('Firearms_jNKt5rOss3btFfPf.yaml');
// Bestiary, through PCGen's core_essentials familiar list.
const bat = await pinnedEntry({
  repo: 'pf1-content',
  pack: 'pf-familiars',
  file: 'Bat_nqxJbo8VPEIwKcGd.yaml',
  kind: 'familiar',
});
// Core Rulebook p. 52: an animal companion.
const camel = await pinnedEntry({
  repo: 'pf1-content',
  pack: 'pf-companions',
  file: 'Camel_VphZbZQe7hks2x1J.yaml',
  kind: 'companion',
});
// Advanced Class Guide pp. 18 and 20: two bloodline powers no class row grants.
const abyssalClaws = await pf1Feature(
  'abyssal-claws-blo.mqccrtNzx3ySqAMh.yaml',
);
const draconicClaws = await pf1Feature(
  'draconic-claws-blo.spv8qbvCfZ1QPyQf.yaml',
);
// A Core Rulebook paladin feature its own name matches.
const divineHealth = await pf1Feature('divine-health.C5tWPm12qyz5ND9u.yaml');
const classes = await Promise.all(
  [
    'monk-unchained.5mQIOIw4hDhlREPo.yaml',
    'fighter.WLqBCT5DqmGAx8Wd.yaml',
    'bloodrager.E27lMw9YNOAjS009.yaml',
  ].map((path) =>
    pinnedEntry({ repo: 'pf1', pack: 'classes', file: path, kind: 'class' }),
  ),
);
const entries = [
  cobraBreath,
  axes,
  firearms,
  bat,
  camel,
  abyssalClaws,
  draconicClaws,
  divineHealth,
  ...classes,
];

const checked = {
  status: 'checked',
  reviewedBy: 'Fixture reviewer',
  reviewedOn: '2026-12-07',
  receipt: `t3-review-${'a'.repeat(64)}`,
} as const;
const drafted = { status: 'drafted' } as const;
type Review = typeof checked | typeof drafted;
/** A record that names its header: its folder has no crosswalk book. */
type HeaderedBookLine = Extract<ReviewedBookLine, { header: unknown }>;
// Each field below is the pin's, read by hand (sha256 of the line's text).
const cobraBreathLine = (review: Review = checked): ReviewedBookLine => ({
  externalKey: 'pf1/6lxbConWWOonAsoD',
  upstreamName: 'Cobra Breath (UC)',
  descriptionSha256:
    '49ef71f43e96ee8f5b73f94a6b0c22947c8f5cc12016b3c25731af5564204030',
  pcgen: {
    file: PU,
    line: 529,
    lineSha256:
      'aecebd2f97ee84b621c4865383f0c43e6f7a1c3154714fa821e3a3f644d15f8d',
    key: 'Unchained Ki Power ~ Cobra Breath',
  },
  book: 'PZO1131',
  header: {
    line: 3,
    lineSha256:
      '290399e736ea655d203a0e0167d119548fa0fc7c5c59f66238a7c56aa378448b',
  },
  evidence: 'Fixture.',
  ...review,
});
const axesLine = (review: Review = checked): ReviewedBookLine => ({
  externalKey: 'pf1-content/63qOlmYDoE434kHc',
  upstreamName: 'Axes',
  descriptionSha256:
    'ac279e840eb477360a1f72b3a6e965f671b5868d0d53fdec626dc6976f5adc58',
  pcgen: {
    file: CR,
    line: 1020,
    lineSha256:
      '5a491f3ba87ad5b384ef80972627321bd53c78c34e0aae4d0576063273a7fe09',
    key: 'Weapon Training 1 Axes',
  },
  book: 'PZO1110',
  evidence: 'Fixture.',
  ...review,
});
const firearmsLine = (review: Review = checked): ReviewedBookLine => ({
  externalKey: 'pf1-content/jNKt5rOss3btFfPf',
  upstreamName: 'Firearms',
  descriptionSha256:
    '5d7ca5a938795021eebdb5208f562be73e55953b5116bc907c1aa998fa58f837',
  pcgen: {
    file: UC,
    line: 1994,
    lineSha256:
      'ce8666eb6597ea68d28c84a18d2d566515296745be90ea575a36edf39d98e817',
    key: 'Weapon Training 1 Firearms',
  },
  book: 'PZO1118',
  evidence: 'Fixture.',
  ...review,
});
const batLine = (review: Review = checked): HeaderedBookLine => ({
  externalKey: 'pf1-content/nqxJbo8VPEIwKcGd',
  upstreamName: 'Bat',
  descriptionSha256:
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  pcgen: {
    file: CE,
    line: 14,
    lineSha256:
      'a56a6ea1e0c479b593ed633cbf7953d02a929a8b9f35015fc26fe5b839e92e95',
    key: 'Bat',
  },
  book: 'PZO1112',
  header: {
    line: 2,
    lineSha256:
      '290116d00d9a3bf6549980187e94b9107f537477d72d2b9ad09590445b68537c',
  },
  evidence: 'Fixture.',
  ...review,
});
const clawsLine = (review: Review = checked): ReviewedBookLine => ({
  externalKey: 'pf1/mqccrtNzx3ySqAMh',
  upstreamName: 'Abyssal Claws (BLO)',
  descriptionSha256:
    'a279831ffc21e20800b75457089f74e0ebf53f0b52507e7d52806e0745437085',
  pcgen: {
    file: ACG,
    line: 607,
    lineSha256:
      'e59c8a501112f48384fa1483aa227e40b8bbed351f37d71c67d1e43b0d98611e',
    key: 'Abyssal Bloodrager Bloodline ~ Claws',
  },
  book: 'PZO1129',
  evidence: 'Fixture.',
  ...review,
});
// A record for Divine Health, whose own name matches PCGen exactly
// (cr_abilities_class.lst:1360): generation refuses it in any state.
const divineHealthLine = (review: Review = checked): ReviewedBookLine => ({
  ...axesLine(review),
  externalKey: 'pf1/C5tWPm12qyz5ND9u',
  upstreamName: 'Divine Health',
  descriptionSha256:
    'cf1417ba5419bd7f57360347a295b570567fa9e08eb50d988f7bc38f9f00c078',
});
const allLines = (review: Review = checked) => [
  cobraBreathLine(review),
  axesLine(review),
  firearmsLine(review),
  batLine(review),
  clawsLine(review),
];

function documentOf(
  records: readonly ReviewedBookLine[],
  {
    reviewedRecords = [],
    bookOverrides,
  }: {
    reviewedRecords?: readonly ReviewedPcgenRecord[];
    bookOverrides?: Parameters<
      typeof buildAttribution227Matches
    >[0]['bookOverrides'];
  } = {},
): Attribution227Matches {
  const bookLines: BookLineInput = { records, bookNames };
  return buildAttribution227Matches({
    entries,
    index,
    stored: new Map(),
    reviewedRecords,
    ...(bookOverrides ? { bookOverrides } : {}),
    bookLines,
    inputs: {},
  });
}
const matchOf = (document: Attribution227Matches, key: string) =>
  document.matches.find((item) => item.externalKey === key);
/** The refusal a list of book lines gets, naming each problem. */
const refusal = (...problems: string[]) =>
  `Reviewed book lines (reviewed-book-lines.json) refused:\n${problems.map((problem) => `- ${problem}`).join('\n')}`;
const withoutBookLines = documentOf([]);

const monkUnchained = {
  externalKey: 'pf1/5mQIOIw4hDhlREPo',
  name: 'Monk (Unchained)',
  books: ['PZO1131'],
};
const fighter = {
  externalKey: 'pf1/WLqBCT5DqmGAx8Wd',
  name: 'Fighter',
  books: ['PZO1110'],
};
const bloodrager = {
  externalKey: 'pf1/E27lMw9YNOAjS009',
  name: 'Bloodrager',
  books: ['PZO1129'],
};

describe('the book-line list’s form', () => {
  it('parses a record with its line, book and header, drafted or checked', () => {
    const list = parseReviewedBookLines({
      version: 1,
      records: [batLine(drafted), axesLine()],
    });
    expect(list.records).toEqual([batLine(drafted), axesLine()]);
  });

  it('refuses a malformed record: a book that is no PZO code, a line number that is no positive integer, a header without its hash, a checked record without its receipt, an unknown field', () => {
    const parseWith = (record: unknown) => () =>
      parseReviewedBookLines({ version: 1, records: [record] });
    expect(parseWith({ ...axesLine(), book: 'Core Rulebook' })).toThrow(/book/);
    expect(
      parseWith({ ...axesLine(), pcgen: { ...axesLine().pcgen, line: 0 } }),
    ).toThrow(/line/);
    expect(parseWith({ ...batLine(), header: { line: 2 } })).toThrow(
      /lineSha256/,
    );
    const { receipt: _receipt, ...unreceipted } = axesLine() as Extract<
      ReviewedBookLine,
      { status: 'checked' }
    >;
    expect(parseWith(unreceipted)).toThrow(/receipt/);
    expect(parseWith({ ...axesLine(), tier: 'T2' })).toThrow(/tier/);
  });

  it('refuses a key listed twice and two records that claim one line, naming them', () => {
    expect(() =>
      parseReviewedBookLines({
        version: 1,
        records: [axesLine(), axesLine(drafted)],
      }),
    ).toThrow(
      'pf1-content/63qOlmYDoE434kHc is listed twice in the book-line records.',
    );
    expect(() => documentOf([axesLine(), axesLine(drafted)])).toThrow(
      'pf1-content/63qOlmYDoE434kHc is listed twice in the book-line records.',
    );
    expect(() =>
      parseReviewedBookLines({
        version: 1,
        records: [
          axesLine(),
          { ...firearmsLine(), pcgen: axesLine().pcgen, book: 'PZO1110' },
        ],
      }),
    ).toThrow(
      `Two book-line records claim ${CR}:1020: pf1-content/63qOlmYDoE434kHc, pf1-content/jNKt5rOss3btFfPf.`,
    );
  });

  it('lists each record for the record step as book-line <key> sha256:<description>, with its line, book, header and evidence as payload', () => {
    const [record] = listReviewedBookLineReviews({
      records: [batLine(drafted)],
    });
    expect(record).toMatchObject({
      id: 'book-line pf1-content/nqxJbo8VPEIwKcGd sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      sources: [
        {
          subject: 'pf1-content/nqxJbo8VPEIwKcGd',
          sourceSha256:
            'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        },
      ],
      review: { status: 'drafted' },
    });
    const [moved] = listReviewedBookLineReviews({
      records: [
        { ...batLine(drafted), header: { ...batLine().header, line: 1 } },
      ],
    });
    expect(moved?.payloadSha256).not.toBe(record?.payloadSha256);
  });

  it('reads a header’s SOURCELONG against Foundry’s book name, without a trailing volume mark', () => {
    const header = (sourceLong: string) =>
      `SOURCELONG:${sourceLong}\tSOURCESHORT:X`;
    expect(bookNames.get('PZO1112')).toBe('Bestiary [1]');
    expect(headerNamesBook(header('Bestiary'), 'PZO1112', bookNames)).toBe(
      true,
    );
    expect(headerNamesBook(header('Bestiary [1]'), 'PZO1112', bookNames)).toBe(
      true,
    );
    expect(
      headerNamesBook(header('Pathfinder Unchained'), 'PZO1131', bookNames),
    ).toBe(true);
    expect(headerNamesBook(header('Bestiary 3'), 'PZO1112', bookNames)).toBe(
      false,
    );
    expect(headerNamesBook(header('Bestiary'), 'PZO1120', bookNames)).toBe(
      false,
    );
    // Not a SOURCE line: SOURCELONG must begin it.
    expect(
      headerNamesBook('Bat\tSOURCELONG:Bestiary', 'PZO1112', bookNames),
    ).toBe(false);
  });
});

describe('the book-line fallback (rule book-line)', () => {
  const document = documentOf(allLines());

  // Each record's ID and whole hash are literals, derived outside the code
  // under test: SHA-256 over the fixture's canonical JSON (keys sorted, no
  // whitespace), by R/book-line-records/fix-r1/fixture-identities.py.
  it('matches each checked record on its one line and book, with its class books: a ki power, a CRB weapon group, Firearms, a core_essentials familiar and Abyssal Claws', () => {
    expect(matchOf(document, 'pf1/6lxbConWWOonAsoD')).toEqual({
      externalKey: 'pf1/6lxbConWWOonAsoD',
      name: 'Cobra Breath (UC)',
      kind: 'classFeature',
      status: 'matched',
      evidence: [
        {
          kind: 'pcgen-fallback',
          rule: 'book-line',
          book: 'PZO1131',
          file: PU,
          line: 529,
          key: 'Unchained Ki Power ~ Cobra Breath',
          lineSha256:
            'aecebd2f97ee84b621c4865383f0c43e6f7a1c3154714fa821e3a3f644d15f8d',
          record: {
            id: 'book-line pf1/6lxbConWWOonAsoD sha256:49ef71f43e96ee8f5b73f94a6b0c22947c8f5cc12016b3c25731af5564204030',
            sha256:
              '5a336878461311c8111fef91d358d3b5c88efe33cb9d69e18b0607836dba5290',
          },
        },
      ],
      classes: [monkUnchained],
    });
    expect(matchOf(document, 'pf1-content/63qOlmYDoE434kHc')).toEqual({
      externalKey: 'pf1-content/63qOlmYDoE434kHc',
      name: 'Axes',
      kind: 'classFeature',
      status: 'matched',
      evidence: [
        {
          kind: 'pcgen-fallback',
          rule: 'book-line',
          book: 'PZO1110',
          file: CR,
          line: 1020,
          key: 'Weapon Training 1 Axes',
          lineSha256:
            '5a491f3ba87ad5b384ef80972627321bd53c78c34e0aae4d0576063273a7fe09',
          record: {
            id: 'book-line pf1-content/63qOlmYDoE434kHc sha256:ac279e840eb477360a1f72b3a6e965f671b5868d0d53fdec626dc6976f5adc58',
            sha256:
              '4c9014afb7d753c72b94b7ad02cedb948cf51b277b802271c03e87fa381a560c',
          },
        },
      ],
      classes: [fighter],
    });
    expect(matchOf(document, 'pf1-content/jNKt5rOss3btFfPf')).toEqual({
      externalKey: 'pf1-content/jNKt5rOss3btFfPf',
      name: 'Firearms',
      kind: 'classFeature',
      status: 'matched',
      evidence: [
        {
          kind: 'pcgen-fallback',
          rule: 'book-line',
          book: 'PZO1118',
          file: UC,
          line: 1994,
          key: 'Weapon Training 1 Firearms',
          lineSha256:
            'ce8666eb6597ea68d28c84a18d2d566515296745be90ea575a36edf39d98e817',
          record: {
            id: 'book-line pf1-content/jNKt5rOss3btFfPf sha256:5d7ca5a938795021eebdb5208f562be73e55953b5116bc907c1aa998fa58f837',
            sha256:
              '93e3ffca168e9d23adb66da2cb6e3d63984faae907d8fbc89a320bd1dcc4fe31',
          },
        },
      ],
      classes: [fighter],
    });
    expect(matchOf(document, 'pf1-content/nqxJbo8VPEIwKcGd')).toEqual({
      externalKey: 'pf1-content/nqxJbo8VPEIwKcGd',
      name: 'Bat',
      kind: 'familiar',
      status: 'matched',
      evidence: [
        {
          kind: 'pcgen-fallback',
          rule: 'book-line',
          book: 'PZO1112',
          file: CE,
          line: 14,
          key: 'Bat',
          lineSha256:
            'a56a6ea1e0c479b593ed633cbf7953d02a929a8b9f35015fc26fe5b839e92e95',
          record: {
            id: 'book-line pf1-content/nqxJbo8VPEIwKcGd sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
            sha256:
              '1bc6be240d0bc4f3a597dec32510217841f2c8c4743be7617506b21b7f832218',
          },
        },
      ],
      classes: [],
    });
    expect(matchOf(document, 'pf1/mqccrtNzx3ySqAMh')).toEqual({
      externalKey: 'pf1/mqccrtNzx3ySqAMh',
      name: 'Abyssal Claws (BLO)',
      kind: 'classFeature',
      status: 'matched',
      evidence: [
        {
          kind: 'pcgen-fallback',
          rule: 'book-line',
          book: 'PZO1129',
          file: ACG,
          line: 607,
          key: 'Abyssal Bloodrager Bloodline ~ Claws',
          lineSha256:
            'e59c8a501112f48384fa1483aa227e40b8bbed351f37d71c67d1e43b0d98611e',
          record: {
            id: 'book-line pf1/mqccrtNzx3ySqAMh sha256:a279831ffc21e20800b75457089f74e0ebf53f0b52507e7d52806e0745437085',
            sha256:
              '37a765c1f945aa528e7866dbf367dbeba6d5cba20f67c250e05ccbbf436b1d94',
          },
        },
      ],
      classes: [bloodrager],
    });
  });

  it('matches nothing while drafted: each record is as it is without the list', () => {
    const draftedDocument = documentOf(allLines(drafted));
    expect(draftedDocument.matches).toEqual(withoutBookLines.matches);
    expect(matchOf(draftedDocument, 'pf1/6lxbConWWOonAsoD')).toEqual({
      externalKey: 'pf1/6lxbConWWOonAsoD',
      name: 'Cobra Breath (UC)',
      kind: 'classFeature',
      status: 'held',
      hold: { kind: 'association-only', classes: [monkUnchained] },
    });
    expect(matchOf(draftedDocument, 'pf1-content/nqxJbo8VPEIwKcGd')).toBe(
      undefined,
    );
  });

  it('leaves every other entry untouched: an entry its own name matches, and the same-named Draconic Claws', () => {
    for (const key of ['pf1/C5tWPm12qyz5ND9u', 'pf1/spv8qbvCfZ1QPyQf'])
      expect(matchOf(document, key)).toEqual(matchOf(withoutBookLines, key));
    expect(matchOf(document, 'pf1/C5tWPm12qyz5ND9u')).toMatchObject({
      status: 'matched',
      evidence: [{ kind: 'pcgen', book: 'PZO1110', file: CR, line: 1360 }],
    });
    expect(matchOf(document, 'pf1/spv8qbvCfZ1QPyQf')).toMatchObject({
      status: 'held',
      hold: { kind: 'association-only' },
    });
  });
});

describe('a book-line record refused at generation, drafted or checked, naming each problem', () => {
  const refuses = (
    records: readonly ReviewedBookLine[],
    ...problems: string[]
  ) => expect(() => documentOf(records)).toThrow(refusal(...problems));

  it('refuses a key that is no record the match reads', () => {
    for (const review of [checked, drafted])
      refuses(
        [{ ...axesLine(review), externalKey: 'pf1-content/zzzzzzzzzzzzzzzz' }],
        'pf1-content/zzzzzzzzzzzzzzzz: no record that declares no book has this key, so the match reads none.',
      );
  });

  it('refuses a changed name or description hash', () => {
    for (const review of [checked, drafted]) {
      refuses(
        [{ ...cobraBreathLine(review), upstreamName: 'Cobra Breath' }],
        'pf1/6lxbConWWOonAsoD: the record is named "Cobra Breath (UC)", not "Cobra Breath".',
      );
      refuses(
        [{ ...cobraBreathLine(review), descriptionSha256: 'f'.repeat(64) }],
        `pf1/6lxbConWWOonAsoD: its description is sha256:49ef71f43e96ee8f5b73f94a6b0c22947c8f5cc12016b3c25731af5564204030, not the reviewed sha256:${'f'.repeat(64)}; the record is stale until it is reviewed again.`,
      );
    }
  });

  it('refuses no such line, and a line whose bytes or KEY differ', () => {
    const at = (pcgen: Partial<ReviewedBookLine['pcgen']>) => ({
      ...cobraBreathLine(drafted),
      pcgen: { ...cobraBreathLine().pcgen, ...pcgen },
    });
    refuses(
      [at({ line: 99999 })],
      `pf1/6lxbConWWOonAsoD: ${PU} has no line 99999.`,
    );
    refuses(
      [at({ lineSha256: '0'.repeat(64) })],
      `pf1/6lxbConWWOonAsoD: ${PU}:529 is sha256:aecebd2f97ee84b621c4865383f0c43e6f7a1c3154714fa821e3a3f644d15f8d, not the reviewed sha256:${'0'.repeat(64)}.`,
    );
    refuses(
      [at({ key: 'Unchained Ki Power ~ Cobra Breaths' })],
      `pf1/6lxbConWWOonAsoD: ${PU}:529 is keyed "Unchained Ki Power ~ Cobra Breath", not "Unchained Ki Power ~ Cobra Breaths".`,
    );
    // Firearms' other line of the same KEY is another line, with other bytes.
    refuses(
      [
        {
          ...firearmsLine(),
          pcgen: { ...firearmsLine().pcgen, line: 239 },
        },
      ],
      `pf1-content/jNKt5rOss3btFfPf: ${UC}:239 is sha256:678c166cc29b70cf0feec2ca53d4b1077a8bf0ab9e36ab9fac6100d35b3fe80c, not the reviewed sha256:ce8666eb6597ea68d28c84a18d2d566515296745be90ea575a36edf39d98e817.`,
    );
  });

  it('refuses a book that is not the crosswalk’s for a folder that has one, and a header there', () => {
    refuses(
      [{ ...axesLine(), book: 'PZO1115' }],
      `pf1-content/63qOlmYDoE434kHc: ${CR}'s folder is PZO1110's in the crosswalk, not PZO1115's.`,
    );
    refuses(
      [{ ...axesLine(drafted), header: batLine().header }],
      `pf1-content/63qOlmYDoE434kHc: ${CR}'s folder has a crosswalk book (PZO1110), so the record names no header.`,
    );
  });

  it('refuses a missing or changed header for a folder that has none, and a header whose SOURCE does not name the book', () => {
    const { header: _header, ...headerless } = batLine();
    refuses(
      [headerless as ReviewedBookLine],
      `pf1-content/nqxJbo8VPEIwKcGd: ${CE}'s folder has no crosswalk book, so the record must name the header that gives its book.`,
    );
    refuses(
      [
        {
          ...batLine(drafted),
          header: { ...batLine().header, lineSha256: '1'.repeat(64) },
        },
      ],
      `pf1-content/nqxJbo8VPEIwKcGd: the header ${CE}:2 is sha256:290116d00d9a3bf6549980187e94b9107f537477d72d2b9ad09590445b68537c, not the reviewed sha256:${'1'.repeat(64)}.`,
    );
    const firstLine = createHash('sha256')
      .update(listText(CE)?.split(/\r\n|\r|\n/)[0] ?? '')
      .digest('hex');
    refuses(
      [{ ...batLine(), header: { line: 1, lineSha256: firstLine } }],
      `pf1-content/nqxJbo8VPEIwKcGd: the header ${CE}:1 is not the SOURCE line that governs ${CE}:14 (line 2 does).`,
    );
    refuses(
      [{ ...batLine(), book: 'PZO1120' }],
      `pf1-content/nqxJbo8VPEIwKcGd: the header ${CE}:2 names "Bestiary", not PZO1120 ("Bestiary 3").`,
    );
    refuses(
      [{ ...batLine(), book: 'PZO0000' }],
      'pf1-content/nqxJbo8VPEIwKcGd: PZO0000 is not a Foundry book (tests/fixtures/pinned/pf1/module/registry/sources.mjs).',
    );
  });

  it('refuses a record whose entry an ordinary rule, a reviewed PCGen record or a book override now matches', () => {
    refuses(
      [divineHealthLine(drafted)],
      `pf1/C5tWPm12qyz5ND9u: its own name matches PCGen (exact: ${CR}:1360); a book line applies only to a record with no match, so this one is stale.`,
    );
    const camelLine = {
      ...axesLine(drafted),
      externalKey: 'pf1-content/VphZbZQe7hks2x1J',
      upstreamName: 'Camel',
      descriptionSha256:
        '7eac35c97f8d7b7e698071ca8069aecbbdf5ea65b0ff2d563f66e331afdecf7b',
      pcgen: {
        file: CRC,
        line: 16,
        lineSha256:
          'd63f623ed3c1fb1dec1b3c84cf2d70d39c63c87440d649ee09bae060657414aa',
        key: 'Companion (Camel)',
      },
    };
    // The same record, read alone, fits: only the reviewed record refuses it.
    expect(matchOf(documentOf([camelLine]), camel.externalKey)).toBe(undefined);
    expect(() =>
      documentOf([camelLine], {
        reviewedRecords: [
          {
            externalKey: 'pf1-content/VphZbZQe7hks2x1J',
            upstreamName: 'Camel',
            descriptionSha256: camelLine.descriptionSha256,
            pcgen: { file: CRC, key: 'Companion (Camel)' },
            evidence: 'Fixture.',
            status: 'drafted',
          },
        ],
      }),
    ).toThrow(
      refusal(
        'pf1-content/VphZbZQe7hks2x1J: a reviewed PCGen record (reviewed-pcgen-records.json) names it; a book line applies only to a record with no match, so this one is stale.',
      ),
    );
    expect(() =>
      documentOf([cobraBreathLine()], {
        bookOverrides: [
          {
            externalKey: 'pf1/6lxbConWWOonAsoD',
            books: ['PZO1131'],
            assessment: {
              externalKey: 'pf1/6lxbConWWOonAsoD',
              status: 'confirmed',
              reviewedOn: '2026-12-07',
            },
            reason: 'Fixture.',
          },
        ],
      }),
    ).toThrow(
      refusal(
        'pf1/6lxbConWWOonAsoD: a reviewed book override names its books; a book line applies only to a record with no match, so this one is stale.',
      ),
    );
  });

  it('refuses a line of another family, and names every misfit at once', () => {
    refuses(
      [
        {
          ...batLine(drafted),
          externalKey: 'pf1/mqccrtNzx3ySqAMh',
          upstreamName: 'Abyssal Claws (BLO)',
          descriptionSha256: clawsLine().descriptionSha256,
        },
        { ...axesLine(), upstreamName: 'Axe' },
      ],
      `pf1/mqccrtNzx3ySqAMh: ${CE}:14 is not a class-ability line.`,
      'pf1-content/63qOlmYDoE434kHc: the record is named "Axes", not "Axe".',
    );
  });
});

describe('the gate on a book-line match', () => {
  const records = [cobraBreathLine(), batLine(), clawsLine()];
  const document = documentOf(records);
  const grants = classGrantsOf(entries);
  /** The pinned store's lists, with one line of one list replaced. */
  const storeWith =
    (file?: string, line?: number, text?: string) => (path: string) => {
      const listed = listText(path);
      if (listed === undefined || path !== file || line === undefined)
        return listed;
      const lines = listed.split(/\r\n|\r|\n/);
      lines[line - 1] = text ?? '';
      return lines.join('\n');
    };
  const lookupWith = (
    readPinnedList = storeWith(),
    bookLines: readonly ReviewedBookLine[] = records,
    matches: Attribution227Matches = document,
  ) =>
    attribution227MatchLookup(matches, {
      bookLines,
      grants,
      readPinnedList,
      readBookNames: () => bookNames,
    });
  const sha = (text: string) => createHash('sha256').update(text).digest('hex');

  it('passes an unchanged match, though no class row grants Abyssal Claws', () => {
    expect(grants.get('pf1/mqccrtNzx3ySqAMh')).toBe(undefined);
    const lookup = lookupWith();
    for (const entry of [cobraBreath, bat, abyssalClaws])
      expect(lookup(entry)).toEqual(matchOf(document, entry.externalKey));
    expect(lookup(abyssalClaws)).toMatchObject({ status: 'matched' });
  });

  it('holds a match whose pinned line differs, with its reason, on its class association', () => {
    const changed = 'Cobra Breath\tKEY:Unchained Ki Power ~ Cobra Breath';
    const found = lookupWith(storeWith(PU, 529, changed))(cobraBreath);
    const problem = `book-line pf1/6lxbConWWOonAsoD sha256:49ef71f43e96ee8f5b73f94a6b0c22947c8f5cc12016b3c25731af5564204030: ${PU}:529 is sha256:${sha(changed)}, not the reviewed sha256:aecebd2f97ee84b621c4865383f0c43e6f7a1c3154714fa821e3a3f644d15f8d.`;
    expect(found).toEqual({
      status: 'stale-reviewed-record',
      match: matchOf(document, cobraBreath.externalKey),
      problem,
      held: {
        externalKey: 'pf1/6lxbConWWOonAsoD',
        name: 'Cobra Breath (UC)',
        kind: 'classFeature',
        status: 'held',
        hold: { kind: 'association-only', classes: [monkUnchained] },
      },
    });
    if (found?.status !== 'stale-reviewed-record')
      throw new Error('Not stale.');
    expect(
      describeAttribution227Decision({
        kind: 'held',
        hold: {
          kind: 'stale-reviewed-record',
          problem: found.problem,
          ...(found.held ? { held: found.held } : {}),
        },
        requiredNotices: [],
      }),
    ).toBe(
      `Held under #227: its reviewed book line (reviewed-book-lines.json) is stale: ${problem}; without it, no PCGen match or stored assessment; only its class association names a book: Monk (Unchained) (PZO1131).`,
    );
  });

  it('holds a match whose pinned header differs or no longer governs its line, with its reason', () => {
    const changed = 'SOURCELONG:Bestiary 2\tSOURCESHORT:B2';
    expect(lookupWith(storeWith(CE, 2, changed))(bat)).toEqual({
      status: 'stale-reviewed-record',
      match: matchOf(document, bat.externalKey),
      problem: `book-line pf1-content/nqxJbo8VPEIwKcGd sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855: the header ${CE}:2 is sha256:${sha(changed)}, not the reviewed sha256:290116d00d9a3bf6549980187e94b9107f537477d72d2b9ad09590445b68537c.`,
    });
    expect(lookupWith(storeWith(CE, 10, changed))(bat)).toMatchObject({
      status: 'stale-reviewed-record',
      problem: `book-line pf1-content/nqxJbo8VPEIwKcGd sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855: the header ${CE}:2 is not the SOURCE line that governs ${CE}:14 (line 10 does).`,
    });
  });

  it('holds a match whose header no longer names the book in Foundry’s list', () => {
    const lookup = attribution227MatchLookup(document, {
      bookLines: records,
      grants,
      readPinnedList: storeWith(),
      readBookNames: () => new Map([['PZO1112', 'Bestiary 1']]),
    });
    expect(lookup(bat)).toMatchObject({
      status: 'stale-reviewed-record',
      problem: `book-line pf1-content/nqxJbo8VPEIwKcGd sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855: the header ${CE}:2 names "Bestiary", not PZO1112 ("Bestiary 1").`,
    });
  });

  it('holds a match whose record went back to drafted or changed, and a checked record whose row has no line', () => {
    const back = [cobraBreathLine(drafted), batLine(), clawsLine()];
    expect(lookupWith(storeWith(), back)(cobraBreath)).toMatchObject({
      status: 'stale-reviewed-record',
      problem:
        'book-line pf1/6lxbConWWOonAsoD sha256:49ef71f43e96ee8f5b73f94a6b0c22947c8f5cc12016b3c25731af5564204030: pf1/6lxbConWWOonAsoD is drafted',
    });
    const edited = [
      { ...cobraBreathLine(), evidence: 'Edited.' },
      batLine(),
      clawsLine(),
    ];
    expect(lookupWith(storeWith(), edited)(cobraBreath)).toMatchObject({
      status: 'stale-reviewed-record',
      problem: expect.stringMatching(
        /^book-line pf1\/6lxbConWWOonAsoD sha256:49ef[0-9a-f]+: pf1\/6lxbConWWOonAsoD's book line is sha256:[0-9a-f]{64}, not the sha256:[0-9a-f]{64} the match was generated from$/,
      ),
    });
    // The file generated with the records drafted: the checked record's row is held.
    expect(
      lookupWith(
        storeWith(),
        records,
        documentOf(allLines(drafted)),
      )(abyssalClaws),
    ).toEqual({
      status: 'stale-reviewed-record',
      problem:
        "book-line pf1/mqccrtNzx3ySqAMh sha256:a279831ffc21e20800b75457089f74e0ebf53f0b52507e7d52806e0745437085 is checked, but the matches file holds pf1/mqccrtNzx3ySqAMh association-only, without its book line; regenerate the matches (pnpm -s catalog:attribution-227-matches --write), the record step's next step",
      held: matchOf(documentOf(allLines(drafted)), abyssalClaws.externalKey),
    });
  });

  // A drafted record applies nothing, at the gate as at the match (root,
  // book-line-records r1): generation refuses the conflicting draft, and the
  // saved file is the one written without it.
  const divineHealthExact = matchOf(withoutBookLines, 'pf1/C5tWPm12qyz5ND9u');
  it('admits Divine Health’s exact match beside a drafted record naming it, which generation refuses', () => {
    expect(() => documentOf([divineHealthLine(drafted)])).toThrow(
      refusal(
        `pf1/C5tWPm12qyz5ND9u: its own name matches PCGen (exact: ${CR}:1360); a book line applies only to a record with no match, so this one is stale.`,
      ),
    );
    expect(divineHealthExact).toMatchObject({
      status: 'matched',
      evidence: [{ kind: 'pcgen', book: 'PZO1110', file: CR, line: 1360 }],
    });
    expect(
      lookupWith(
        storeWith(),
        [divineHealthLine(drafted)],
        withoutBookLines,
      )(divineHealth),
    ).toEqual(divineHealthExact);
  });

  it('holds Divine Health’s exact match beside a checked record naming it: the list and the matches disagree', () => {
    expect(
      lookupWith(
        storeWith(),
        [divineHealthLine()],
        withoutBookLines,
      )(divineHealth),
    ).toEqual({
      status: 'stale-reviewed-record',
      match: divineHealthExact,
      problem:
        "book-line pf1/C5tWPm12qyz5ND9u sha256:cf1417ba5419bd7f57360347a295b570567fa9e08eb50d988f7bc38f9f00c078 is checked, but its match reads no book line (pcgen); regenerate the matches (pnpm -s catalog:attribution-227-matches --write), the record step's next step",
    });
  });

  it('leaves an association-only hold’s kind and reason as they are without a drafted record naming it', () => {
    const held = lookupWith(
      storeWith(),
      [cobraBreathLine(drafted)],
      withoutBookLines,
    )(cobraBreath);
    expect(held).toEqual({
      externalKey: 'pf1/6lxbConWWOonAsoD',
      name: 'Cobra Breath (UC)',
      kind: 'classFeature',
      status: 'held',
      hold: { kind: 'association-only', classes: [monkUnchained] },
    });
    if (held?.status !== 'held') throw new Error('Not held.');
    expect(
      describeAttribution227Decision({
        kind: 'held',
        hold: { kind: 'scripted-match-held', match: held },
        requiredNotices: [],
      }),
    ).toBe(
      'Held under #227: scripted match held: no PCGen match or stored assessment; only its class association names a book: Monk (Unchained) (PZO1131).',
    );
  });

  it('changes nothing for drafted records and a file without book lines', () => {
    const lookup = lookupWith(storeWith(), allLines(drafted), withoutBookLines);
    for (const entry of [cobraBreath, bat, abyssalClaws, divineHealth])
      expect(lookup(entry)).toEqual(
        matchOf(withoutBookLines, entry.externalKey),
      );
  });
});

describe('the committed book-line list', () => {
  // book-line-records-check: the record step checked 61 of the 63 records on
  // one captured review; the reviewer declined two, whose evidence omits a
  // same-name line (Gorilla's Large Ape, King Crab's Giant King Crab), so
  // they stay drafted until a redraft is reviewed.
  const receipt =
    't3-review-7d950aad8d1883ddabcac999e6eecdc85343af00a1b770e827876a06a05a2ddd';
  const declined = [
    'pf1-content/cksC1kyymTUe6X0j',
    'pf1-content/nFn6Ie5Xlaj8gsGx',
  ];
  const checkedKeys = committedReviewedBookLines
    .filter(({ status }) => status === 'checked')
    .map(({ externalKey }) => externalKey);

  it('is checked under the book-line-records-check receipt but for the two records its review declined, which stay drafted', () => {
    expect(committedReviewedBookLines).toHaveLength(63);
    expect(
      committedReviewedBookLines
        .filter(({ status }) => status !== 'checked')
        .map(({ externalKey, status }) => ({ externalKey, status })),
    ).toEqual(
      declined.map((externalKey) => ({ externalKey, status: 'drafted' })),
    );
    expect(checkedKeys).toHaveLength(61);
    const checked = committedReviewedBookLines.filter(
      ({ status }) => status === 'checked',
    );
    for (const record of checked)
      expect(record).toMatchObject({ reviewedOn: '2026-12-10', receipt });
    // One label, the review's model and provider as the record step writes
    // them (t3-review-evidence.ts); agent-launch-guard.test.py pins the line.
    const labels = new Set(
      checked.map((record) =>
        record.status === 'checked' ? record.reviewedBy : undefined,
      ),
    );
    expect(labels.size).toBe(1);
    expect([...labels][0]).toMatch(
      /^gpt-6\.2-sol \([a-z]+; AI review\) for the owner$/,
    );
  });

  it('applies each checked record as its book-line match, bound to the record as it stands, and nothing of the two drafted ones', () => {
    const bookLineMatches = new Map(
      committedAttribution227Matches.matches.flatMap((match) =>
        match.status === 'matched'
          ? match.evidence
              .filter(
                (item) =>
                  item.kind === 'pcgen-fallback' && item.rule === 'book-line',
              )
              .map((item) => [match.externalKey, item] as const)
          : [],
      ),
    );
    expect([...bookLineMatches.keys()].sort()).toEqual([...checkedKeys].sort());
    for (const record of committedReviewedBookLines.filter(
      ({ status }) => status === 'checked',
    ))
      expect(bookLineMatches.get(record.externalKey)).toMatchObject({
        file: record.pcgen.file,
        line: record.pcgen.line,
        record: bookLineRecordIdentity(record),
      });
    for (const externalKey of declined)
      expect(
        committedAttribution227Matches.matches.find(
          (match) => match.externalKey === externalKey,
        ),
      ).toBeUndefined();
  });
});
