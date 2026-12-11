// @vitest-environment node
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildLegalPageData } from '../../src/lib/catalog/legal-page-data';
import type { Section15Registry } from '../../src/lib/catalog/legal-types';
import {
  legalResources,
  section15Registry,
} from '../../src/lib/catalog/section15-registry-data';
import {
  checkUpstreamLines,
  crossReferences,
  linesNamedOtherwise,
  provenanceFormNames,
  readProvenance,
  upstreamFileNames,
  upstreamFiles,
  upstreamText,
  type UpstreamFile,
} from './section15-upstream-lines';

// A Registry notice taken from an upstream notices file the repository
// commits as a legal resource equals, after the Registry's trimming
// (`section15-registry.test.ts`), the line of that file its provenance names.
// The expected text is always the committed resource's line.

const sha256 = (text: string) =>
  createHash('sha256').update(text).digest('hex');

/** Each committed upstream notices file (the OGL text, then the file's own text), pinned by its SHA-256. */
const pinnedSha256: Record<UpstreamFile, string> = {
  'pf1-content':
    '10bcdc68296b48cc250f38e49de09c9a73645163d7ac7f76e77346a755c35cdc',
  'pf1-system':
    '0464e2f13f24c742dc3c2a4c788aab9ab24ca9809873192551b77f784a50d7f9',
};

function resourceProblems(resources = legalResources) {
  return (Object.keys(upstreamFiles) as UpstreamFile[]).flatMap((file) => {
    const text = upstreamText(resources, file);
    if (text === undefined) return [`${file} is not a committed resource.`];
    return sha256(text) === pinnedSha256[file]
      ? []
      : [`${file}'s text does not have its pinned SHA-256.`];
  });
}

const committed = checkUpstreamLines(section15Registry, legalResources);

describe('the committed upstream notices files', () => {
  it('have their pinned SHA-256', () => {
    expect(resourceProblems()).toEqual([]);
  });
});

const provenanceInput = {
  pins: pinnedSha256,
  texts: new Map(
    (Object.keys(upstreamFiles) as UpstreamFile[]).map((file) => [
      file,
      upstreamText(legalResources, file)?.split('\n'),
    ]),
  ),
  sha256,
};
const read = (code: string, record = section15Registry[code]!) =>
  readProvenance(code, record, provenanceInput);
const guide =
  'pf1-content/notice/9b5e2dcad9278164bfd79f70db7002493afa8bc0180175f2826b9193f0179c2a';
/** A covered record's provenance with each entry changed by `change`. */
const changed = (code: string, change: (entry: string) => string) => {
  const record = structuredClone(section15Registry[code]!);
  record.provenance = record.provenance.map(change);
  return read(code, record).problems;
};

const escapeText = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The problem of an entry that holds a form's marker but matches no form. */
const markerProblem = (code: string, entry: string) =>
  expect.stringMatching(
    new RegExp(
      `^${escapeText(code)} has an entry that holds a marker \\(.+\\) but matches no form: ${escapeText(entry)}$`,
    ),
  );

describe('the provenance of every covered record', () => {
  it('names each committed file by its pinned revision or its recorded tag, whole', () => {
    expect(upstreamFileNames).toEqual({
      'pf1-content': {
        repository: 'pf1-content',
        tag: '11.4.0',
        commit: '02f4ab0d92e0d64f9eb2d127f42fd809cb23db7d',
        revisionUrl:
          'https://gitlab.com/foundryvtt_pathfinder1e/pf1-content/-/blob/02f4ab0d92e0d64f9eb2d127f42fd809cb23db7d/OGL.txt',
        tagUrl:
          'https://gitlab.com/foundryvtt_pathfinder1e/pf1-content/-/blob/11.4.0/OGL.txt',
      },
      'pf1-system': {
        repository: 'foundryvtt-pathfinder1',
        tag: 'v11.11',
        commit: '418761d2e16a6037c0156bb4a241f7cea5a2986d',
        revisionUrl:
          'https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/blob/418761d2e16a6037c0156bb4a241f7cea5a2986d/OGL.txt',
        tagUrl:
          'https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/blob/v11.11/OGL.txt',
      },
    });
    // The tag URL is the one each resource is recorded under.
    for (const file of Object.keys(upstreamFileNames) as UpstreamFile[])
      expect(
        legalResources.upstreamNotices.find(({ id }) => id === file)
          ?.provenance[0],
      ).toBe(upstreamFileNames[file].tagUrl);
  });

  it('has every entry in exactly one known form, and every digest it states is that of what it names', () => {
    const forms: Record<string, number> = {};
    const lineEntries = { named: 0, positional: 0 };
    const statements: Record<string, { digests: number; records: number }> = {};
    for (const code of committed.kinds['upstream-line']) {
      const result = read(code);
      expect(result.problems, code).toEqual([]);
      for (const [form, count] of Object.entries(result.forms))
        forms[form] = (forms[form] ?? 0) + count;
      lineEntries.named += result.lineEntries.named;
      lineEntries.positional += result.lineEntries.positional;
      for (const [kind, count] of Object.entries(result.statements)) {
        statements[kind] ??= { digests: 0, records: 0 };
        statements[kind].digests += count;
        if (count > 0) statements[kind].records++;
      }
    }
    expect(Object.keys(forms).sort()).toEqual([...provenanceFormNames].sort());
    expect(forms).toEqual({
      'file URL with its line': 469,
      'file URL': 2,
      'file and line digests': 323,
      'file, raw line and trimmed notice digests': 15,
      'repository, file, raw line and trimmed key digests': 1,
      'file, raw line and trimmed key digests': 74,
      'raw line digest': 45,
      'file digest': 1,
      'editorial heading digests': 1,
      'stored-trimmed raw line digest': 1,
      'stored-trimmed notice and raw line digests': 1,
      'full-chain hold': 15,
      reviewer: 445,
      'batch record': 445,
      'issue URL': 338,
      prose: 1068,
    });
    expect(Object.values(forms).reduce((a, b) => a + b, 0)).toBe(3244);
    // A record that states none is still checked line by line.
    expect(statements).toEqual({
      'file digest': { digests: 414, records: 401 },
      'raw line digest': { digests: 461, records: 446 },
      'trimmed line digest': { digests: 91, records: 80 },
      'notice digest': { digests: 31, records: 16 },
    });
    // A digest entry names its line (one the record names: by URL, or for
    // PZO9269 in the located-otherwise table), or takes the record's line URL
    // at its position.
    expect(lineEntries).toEqual({ named: 339, positional: 122 });
  });

  it('refuses a file digest of the other file, and one of a file the record names by no URL', () => {
    expect(
      changed('CRB', (entry) =>
        entry.replace(pinnedSha256['pf1-content'], pinnedSha256['pf1-system']),
      ),
    ).toEqual([
      `CRB has a digest of pf1-content that is not its pinned one: sha256:${pinnedSha256['pf1-system']}`,
    ]);
    // Advanced Class Guide names only pf1-content by URL; the system file's
    // digest entry copied from another record is refused.
    const systemEntry = section15Registry[
      'pf1-content/notice/0a956582f65e71fe2fe52f61c946a781aa11bb0b960476b451933295aa70bd3c'
    ]!.provenance.find((entry) =>
      entry.startsWith('foundryvtt-pathfinder1/OGL.txt:'),
    )!;
    const record = structuredClone(section15Registry[guide]!);
    record.provenance.push(systemEntry);
    expect(read(guide, record).problems).toEqual([
      `${guide} has a digest of pf1-system line 41, a line the record does not name: ${systemEntry}`,
    ]);
  });

  it('refuses a file URL at another tag or of another file name', () => {
    const tag = upstreamFileNames['pf1-content'].tagUrl;
    expect(
      changed('CRB', (entry) =>
        entry === tag ? entry.replace('11.4.0', '11.3.0') : entry,
      ),
    ).toEqual([
      markerProblem('CRB', tag.replace('11.4.0', '11.3.0')),
      `CRB has a digest of no one file, a file it names by no URL: sha256:${pinnedSha256['pf1-content']}`,
    ]);
    expect(
      changed('CRB', (entry) =>
        entry === tag ? entry.replace('OGL.txt', 'OGl.txt') : entry,
      ),
    ).toEqual([
      markerProblem('CRB', tag.replace('OGL.txt', 'OGl.txt')),
      `CRB has a digest of no one file, a file it names by no URL: sha256:${pinnedSha256['pf1-content']}`,
    ]);
  });

  it('refuses a digest changed by one character, and one with a character added or in upper case', () => {
    const entry = section15Registry[guide]!.provenance.find((item) =>
      item.startsWith('pf1-content/OGL.txt:44;'),
    )!;
    expect(
      changed(guide, (item) => item.replace(/line sha256:9/, 'line sha256:8')),
    ).toEqual([
      `${guide} has a raw line digest that is not that of pf1-content line 44: ${entry.replace(/line sha256:9/, 'line sha256:8')}`,
    ]);
    for (const mutated of [
      `${entry}0`,
      `${entry.slice(0, -4)}${entry.slice(-4).toUpperCase()}`,
    ])
      expect(
        changed(guide, (item) => (item === entry ? mutated : item)),
        mutated,
      ).toEqual([markerProblem(guide, mutated)]);
    // The trimmed notice digest of Dirty Tactics Toolbox (batch 286) and the
    // notice digest stated in Occult Mysteries' prose.
    const tactics =
      'pf1-content/notice/0a7449c88d6b1ef802737919c9c819107d44a0596d3bce0c1a170f8caa6fcd7d';
    const trimmedEntry = section15Registry[tactics]!.provenance.find((item) =>
      item.includes('trimmed notice sha256:0'),
    )!;
    expect(
      changed(tactics, (item) =>
        item.replace(/trimmed notice sha256:0/, 'trimmed notice sha256:1'),
      ),
    ).toEqual([
      `${tactics} has a trimmed line digest that is not that of pf1-content line 377; a notice digest that is not its notice's: ${trimmedEntry.replace(/trimmed notice sha256:0/, 'trimmed notice sha256:1')}`,
    ]);
    const occult =
      'pf1-content/notice/7da6fc0fb447cd40742ecedfe25750c86f062b7aa5c0cc457ed0d622d0bff22d';
    const occultEntry = section15Registry[occult]!.provenance.find((item) =>
      item.includes('immutable ticket key 7da6'),
    )!;
    expect(
      changed(occult, (item) =>
        item.replace('immutable ticket key 7da6', 'immutable ticket key 7da7'),
      ),
    ).toEqual([
      `${occult} has a notice digest that is not its notice's: ${occultEntry.replace('immutable ticket key 7da6', 'immutable ticket key 7da7')}`,
    ]);
  });
});

describe('a digest entry, and a structured form, of a covered record', () => {
  const notice = (hash: string) => `pf1-content/notice/${hash}`;
  /** The record with one entry of another record's appended. */
  const withEntryOf = (code: string, from: string, prefix: string) => {
    const record = structuredClone(section15Registry[code]!);
    const entry = section15Registry[from]!.provenance.find((item) =>
      item.startsWith(prefix),
    )!;
    record.provenance.push(entry);
    return read(code, record).problems;
  };

  it('refuses a digest entry copied from another record, or one whose position has lost its line URL', () => {
    const fiends = notice(
      '39cd4f77255f2c1e0e216639327496172b87b9e83d5508e3a91c398a4c50dd29',
    );
    const shadows = notice(
      'b611a8811065cd03dde9c67021ac62588fe91e75d74d6c6c3b410ec9047804ed',
    );
    expect(withEntryOf(fiends, shadows, 'pf1-content/OGL.txt:369;')).toEqual([
      'pf1-content/notice/39cd4f77255f2c1e0e216639327496172b87b9e83d5508e3a91c398a4c50dd29 has a digest of pf1-content line 369, a line the record does not name: pf1-content/OGL.txt:369; tag 11.4.0; commit 02f4ab0d92e0d64f9eb2d127f42fd809cb23db7d; file sha256:10bcdc68296b48cc250f38e49de09c9a73645163d7ac7f76e77346a755c35cdc; raw line sha256:b611a8811065cd03dde9c67021ac62588fe91e75d74d6c6c3b410ec9047804ed; trimmed notice sha256:b611a8811065cd03dde9c67021ac62588fe91e75d74d6c6c3b410ec9047804ed',
    ]);
    const anthology = notice(
      '218463b20b59ff6214834061f17129d17cd43f5979d8381ecf9a9d7979b824da',
    );
    const primer = notice(
      'b8c8e89a2b3e258472990a8cfbda86602b9bb10fa4e96a7c4ba97e30b970aa3c',
    );
    expect(withEntryOf(anthology, primer, 'pf1-content/OGL.txt:379;')).toEqual([
      'pf1-content/notice/218463b20b59ff6214834061f17129d17cd43f5979d8381ecf9a9d7979b824da has a digest of pf1-content line 379, a line the record does not name: pf1-content/OGL.txt:379; tag 11.4.0; commit 02f4ab0d92e0d64f9eb2d127f42fd809cb23db7d; file sha256:10bcdc68296b48cc250f38e49de09c9a73645163d7ac7f76e77346a755c35cdc; raw line sha256:b8c8e89a2b3e258472990a8cfbda86602b9bb10fa4e96a7c4ba97e30b970aa3c; trimmed notice sha256:b8c8e89a2b3e258472990a8cfbda86602b9bb10fa4e96a7c4ba97e30b970aa3c',
    ]);
    // Zombie, Juju (batch 295): its one line URL without its line.
    const juju = notice(
      'ecc9a08e2a55463199ad43d9cd99139806312856221eb837cab376ec9bbd47d2',
    );
    expect(changed(juju, (entry) => entry.replace(/#L503$/, ''))).toEqual([
      'pf1-content/notice/ecc9a08e2a55463199ad43d9cd99139806312856221eb837cab376ec9bbd47d2 has a digest entry whose position has no line URL: pf1-content 11.4.0 commit 02f4ab0d92e0d64f9eb2d127f42fd809cb23db7d; OGL.txt sha256:10bcdc68296b48cc250f38e49de09c9a73645163d7ac7f76e77346a755c35cdc; raw line sha256:ecc9a08e2a55463199ad43d9cd99139806312856221eb837cab376ec9bbd47d2; trimmed key sha256:ecc9a08e2a55463199ad43d9cd99139806312856221eb837cab376ec9bbd47d2.',
    ]);
    // Its line URL removed whole: one message for its one digest entry.
    const withoutUrl = structuredClone(section15Registry[juju]!);
    withoutUrl.provenance = withoutUrl.provenance.filter(
      (entry) => !entry.startsWith('https://gitlab.com/'),
    );
    expect(read(juju, withoutUrl).problems).toEqual([
      'pf1-content/notice/ecc9a08e2a55463199ad43d9cd99139806312856221eb837cab376ec9bbd47d2 has a digest entry whose position has no line URL: pf1-content 11.4.0 commit 02f4ab0d92e0d64f9eb2d127f42fd809cb23db7d; OGL.txt sha256:10bcdc68296b48cc250f38e49de09c9a73645163d7ac7f76e77346a755c35cdc; raw line sha256:ecc9a08e2a55463199ad43d9cd99139806312856221eb837cab376ec9bbd47d2; trimmed key sha256:ecc9a08e2a55463199ad43d9cd99139806312856221eb837cab376ec9bbd47d2.',
    ]);
    // CRB without its sole file URL: its file digest names no file.
    const crb = structuredClone(section15Registry.CRB!);
    crb.provenance = crb.provenance.filter(
      (entry) => !entry.startsWith('https://gitlab.com/'),
    );
    expect(read('CRB', crb).problems).toEqual([
      'CRB has a digest of no one file, a file it names by no URL: sha256:10bcdc68296b48cc250f38e49de09c9a73645163d7ac7f76e77346a755c35cdc',
    ]);
  });

  it('refuses an entry that holds a form’s marker but does not match it', () => {
    const tactics = notice(
      '0a7449c88d6b1ef802737919c9c819107d44a0596d3bce0c1a170f8caa6fcd7d',
    );
    // The full-chain hold's hash cut to its first twelve characters.
    const cut = changed(tactics, (entry) =>
      entry.replace(/(complete-chain-[0-9a-f]{12})[0-9a-f]{52}/, '$1'),
    );
    const hold = section15Registry[tactics]!.provenance.find((entry) =>
      entry.includes('Full-chain hold'),
    )!;
    expect(cut).toEqual([
      `${tactics} has an entry that holds a marker (full-chain hold) but matches no form: ${hold.replace(/(complete-chain-[0-9a-f]{12})[0-9a-f]{52}/, '$1')}`,
    ]);
    // A `SHA-256` key with a short digest written into prose.
    const occurrence = notice(
      '5e006fac45b29d147e17156f37a54bbb4ec17a0bcb64dc2068ba93834affa6c1',
    );
    const written = changed(occurrence, (entry) =>
      entry.replace('a different, unlisted hash', 'SHA-256 5e006fac45b2'),
    );
    const prose = section15Registry[occurrence]!.provenance.find((entry) =>
      entry.includes('a different, unlisted hash'),
    )!;
    expect(written).toEqual([
      `${occurrence} has an entry that holds a marker (the sha256 key) but matches no form: ${prose.replace('a different, unlisted hash', 'SHA-256 5e006fac45b2')}`,
    ]);
    // A marker anywhere in an entry, after a word or leading space.
    for (const [start, marked] of [
      ['scripts/catalog/legal/', 'Batch record: scripts/catalog/legal/'],
      ['scripts/catalog/legal/', ' scripts/catalog/legal/'],
      ['Reviewed by ', ' Reviewed by '],
      ['https://github.com/', ' https://github.com/'],
    ] as const) {
      const entry = section15Registry[tactics]!.provenance.find((item) =>
        item.startsWith(start),
      )!;
      const altered = marked + entry.slice(start.length);
      expect(
        changed(tactics, (item) => (item === entry ? altered : item)),
        altered,
      ).toEqual([markerProblem(tactics, altered)]);
    }
  });
});

describe('the committed upstream notices files, changed', () => {
  it('refuses a resource whose text does not have its pinned hash', () => {
    const changed = structuredClone(legalResources);
    const file = changed.upstreamNotices.find(
      (notice) => notice.id === 'pf1-content',
    )!;
    file.text = file.text.replace('Paizo', 'Paizp');
    expect(resourceProblems(changed)).toEqual([
      "pf1-content's text does not have its pinned SHA-256.",
    ]);
    expect(
      resourceProblems({
        ...legalResources,
        upstreamNotices: legalResources.upstreamNotices.filter(
          (notice) => notice.id !== 'pf1-system',
        ),
      }),
    ).toEqual(['pf1-system is not a committed resource.']);
  });
});

describe('the Registry by kind', () => {
  it('has 598 records: 447 from upstream lines and 151 of three other kinds', () => {
    expect(Object.keys(section15Registry)).toHaveLength(598);
    const counts = Object.fromEntries(
      Object.entries(committed.kinds).map(([kind, codes]) => [
        kind,
        codes.length,
      ]),
    );
    expect(counts).toEqual({
      // Checked here, line by line.
      'upstream-line': 447,
      // PCGen's whole Section 15 block for a book: its confirmation against
      // the pinned PCGen file is checked by section15-registry.test.ts ("is
      // consistent with the committed confirmations").
      pcgen: 129,
      // A book's line on the pinned PRD licence page: 18 of 19 are checked
      // against tests/fixtures/pinned/prd/pages/openGameLicense.html by
      // section15-prd-notices.test.ts; PZO1118, read from another capture
      // the repository does not commit, by no test.
      prd: 19,
      // The owner's screenshot transcriptions: no test checks their text
      // against a source, and the repository commits none.
      'owner-transcription': 3,
    });
    expect(447 + 129 + 19 + 3).toBe(598);
  });

  it('fails a record of no known kind', () => {
    const registry: Section15Registry = {
      ...section15Registry,
      PZO0000: {
        ...section15Registry.CRB!,
        checkedAgainst: 'unreviewed',
      },
    };
    expect(checkUpstreamLines(registry, legalResources).problems).toEqual([
      'PZO0000 is of no known kind (checkedAgainst unreviewed).',
    ]);
  });
});

describe('every upstream-line notice', () => {
  it('equals, trimmed, each line of a committed file its provenance names', () => {
    expect(committed.problems).toEqual([]);
    expect(committed.lines).toHaveLength(460);
    const texts = {
      'pf1-content': upstreamText(legalResources, 'pf1-content')!.split('\n'),
      'pf1-system': upstreamText(legalResources, 'pf1-system')!.split('\n'),
    };
    let checked = 0;
    for (const { code, file, line } of committed.lines) {
      expect(section15Registry[code]!.notice, `${code} ${file}:${line}`).toBe(
        texts[file][line - 1]!.trim(),
      );
      checked++;
    }
    expect(checked).toBe(460);
    // Every covered record has at least one line.
    expect(new Set(committed.lines.map(({ code }) => code)).size).toBe(447);
  });

  it('names its lines by URL, apart from two records located otherwise', () => {
    expect(linesNamedOtherwise).toEqual({
      CRB: { code: 'CRB', file: 'pf1-content', line: 415 },
      PZO9269: { code: 'PZO9269', file: 'pf1-content', line: 290 },
    });
    // Both Core Rulebook variants: CRB (PZO1110) at line 415, the batch-265
    // record at line 56.
    expect(
      committed.lines.filter(({ code }) =>
        [
          'CRB',
          'pf1-content/notice/8dd5fab68911640215309a2982334c9a51203102bee87397d60992ea13717aed',
        ].includes(code),
      ),
    ).toEqual([
      {
        code: 'CRB',
        file: 'pf1-content',
        line: 415,
      },
      {
        code: 'pf1-content/notice/8dd5fab68911640215309a2982334c9a51203102bee87397d60992ea13717aed',
        file: 'pf1-content',
        line: 56,
      },
    ]);
    // Occult Mysteries: the raw line 290 ends in one space; the notice is
    // stored trimmed, under the hash-keyed record as under PZO9269.
    const occult = committed.lines.filter(({ line }) => line === 290);
    expect(occult.map(({ code }) => code)).toEqual([
      'PZO9269',
      'pf1-content/notice/7da6fc0fb447cd40742ecedfe25750c86f062b7aa5c0cc457ed0d622d0bff22d',
    ]);
    const raw = upstreamText(legalResources, 'pf1-content')!.split('\n')[289]!;
    expect(raw).toBe(`${raw.trim()} `);
    expect(section15Registry.PZO9269!.provenance.join('\n')).toContain(
      'OGL.txt:290',
    );
  });

  it('names 8 lines that are not its own, none of them its notice', () => {
    const notice = (hash: string) => `pf1-content/notice/${hash}`;
    const nabasu = {
      revised: notice(
        'e048bab1df07422c36d88b2654b6a51c8f519045bcf621485b068cc528d86972',
      ),
      tomeOfHorrors: notice(
        '98e86dfc16e02e74ba30044b189c6255977fe13e9c0764dc350784a52c7b189d',
      ),
      revisedPeterson: notice(
        '2815e93bcd5ec731b1d83c173132bcdbe2ac14d32bb22af876970840b96ba023',
      ),
    };
    const references: [code: string, line: number][] = [
      [nabasu.revised, 174],
      [nabasu.revised, 175],
      [nabasu.tomeOfHorrors, 173],
      [nabasu.tomeOfHorrors, 175],
      [nabasu.revisedPeterson, 173],
      [nabasu.revisedPeterson, 174],
      [
        notice(
          '8dd5fab68911640215309a2982334c9a51203102bee87397d60992ea13717aed',
        ),
        415,
      ],
      [
        notice(
          '762321ebedf061dc040d27758fba3d8337a5ea676ce61618ec97473b16010966',
        ),
        461,
      ],
    ];
    expect(crossReferences).toEqual(
      references.map(([code, line]) => ({ code, file: 'pf1-content', line })),
    );
    const lines = upstreamText(legalResources, 'pf1-content')!.split('\n');
    for (const [code, line] of references)
      expect(section15Registry[code]!.notice).not.toBe(lines[line - 1]!.trim());
  });
});

const upstream = committed.kinds['upstream-line'];
const reviewed = upstream.filter(
  (code) => section15Registry[code]!.reviewStatus === 'reviewed',
);

describe('every upstream-line record', () => {
  it('is reviewed, apart from PZO9269', () => {
    expect(reviewed).toHaveLength(446);
    expect(upstream.filter((code) => !reviewed.includes(code))).toEqual([
      'PZO9269',
    ]);
  });

  it('has a title that begins its notice', () => {
    let checked = 0;
    for (const code of upstream) {
      const { title, notice } = section15Registry[code]!;
      expect(notice.startsWith(title), code).toBe(true);
      checked++;
    }
    expect(checked).toBe(447);
  });

  it('names one reviewer, on its checkedOn date, apart from CRB and PZO9269', () => {
    const reviewer = /^Reviewed by .+ on (\d{4}-\d{2}-\d{2})\.$/;
    const none: string[] = [];
    let checked = 0;
    for (const code of upstream) {
      const { provenance, checkedOn } = section15Registry[code]!;
      const dates = provenance.flatMap((entry) => {
        const date = reviewer.exec(entry)?.[1];
        return date ? [date] : [];
      });
      if (dates.length === 0) none.push(code);
      else {
        expect(dates, code).toEqual([checkedOn]);
        checked++;
      }
    }
    expect(checked).toBe(445);
    expect(none).toEqual(['CRB', 'PZO9269']);
  });

  it('has no alias but its own hash under pf1/ or a product code', () => {
    const counts = { none: 0, ownHash: 0, productCode: 0 };
    for (const code of upstream) {
      const { aliases } = section15Registry[code]!;
      if (aliases.length === 0) counts.none++;
      for (const alias of aliases) {
        if (alias === code.replace(/^pf1-content\//, 'pf1/')) counts.ownHash++;
        else {
          // Each checked against Foundry's book list by registry-aliases.test.ts.
          expect(alias, code).toMatch(/^PZO[\w-]+$/);
          counts.productCode++;
        }
      }
    }
    expect(counts).toEqual({ none: 401, ownHash: 3, productCode: 43 });
  });

  it('is published on the legal page as the Registry holds it, when reviewed', () => {
    // The builder gets a copy; the expected side is the committed Registry,
    // which the builder never sees.
    const page = buildLegalPageData({
      registry: structuredClone(section15Registry),
      resources: legalResources,
      permanentNoticeSuperset: legalResources.permanentNoticeSuperset,
      requiredNotices: upstream,
    });
    let published = 0;
    for (const code of reviewed) {
      const { title, notice, provenance } = section15Registry[code]!;
      expect(page.permanentNoticeSuperset, code).toContainEqual({
        id: `registry:${code}`,
        title,
        text: notice,
        provenance,
      });
      published++;
    }
    expect(published).toBe(446);
    // Every section that lists a Registry notice lists it as the Registry
    // holds it, and the Section 15 section lists the permanent superset.
    expect(page.sections.find(({ id }) => id === 'section15')?.notices).toEqual(
      page.permanentNoticeSuperset,
    );
    let listed = 0;
    for (const notices of [
      page.permanentNoticeSuperset,
      ...page.sections.map((section) => section.notices),
    ])
      for (const notice of notices) {
        if (!notice.id.startsWith('registry:')) continue;
        const code = notice.id.slice('registry:'.length);
        const { title, notice: text, provenance } = section15Registry[code]!;
        expect(notice, code).toEqual({
          id: notice.id,
          title,
          text,
          provenance,
        });
        listed++;
      }
    expect(listed).toBe(2 * 446);
    expect(page.outstandingNotices).toEqual([
      {
        code: 'PZO9269',
        title: section15Registry.PZO9269!.title,
        reason: 'unreviewed',
      },
    ]);
    expect(
      page.permanentNoticeSuperset.some(({ id }) => id === 'registry:PZO9269'),
    ).toBe(false);
  });
});

describe('named cases', () => {
  it('keeps the 34 titles batch tests assert, exactly', () => {
    // A title is an identifier: these are the records whose title a batch
    // test asserted, exactly or by a fragment.
    const titles: [code: string, title: string][] = [
      [
        'pf1-content/notice/3ceb4b451b688536261309c47dc78c304e40878eaeacd745ec3a1ca8eabffa82',
        'Guide to Pathfinder Society Organized Play v2.2',
      ],
      [
        'pf1-content/notice/46998674f7e9abd34371ed3973632405e9073ad6812fcfddc5413a731b64f2c9',
        'Pathfinder Adventure Path #62: Curse of the Lady’s Light',
      ],
      [
        'pf1-content/notice/77d60d286f71771817a07038d755c1a66f130428e4e069af1cbe38429b2141d5',
        'Pathfinder Adventure Path #71: Rasputin Must Die!',
      ],
      [
        'pf1-content/notice/8fba1a989feedf43e7c0263ff1605a94b07bbbf2a57bec3b8bfb4e244aeea7a9',
        'Pathfinder Campaign Setting: Artifacts &amp; Legends</b>',
      ],
      [
        'pf1-content/notice/88fe2b79d3ca1a2beeefa8ac0d2b32d00a3006eabcfdd1af590d508d793ec97c',
        'Pathfinder Campaign Setting: Chronicle of the Righteous.',
      ],
      [
        'pf1-content/notice/90cc80a4b6b80608ba5af6e2ffa05e0f6cf911eaa5530fa85299c02c498f46be',
        'Pathfinder Campaign Setting: Dungeons of Golarion.',
      ],
      [
        'pf1-content/notice/08d8d70867ca8ca6fc68c45dca9c3d479aeefed5ceb3cb9d946190e4242165c8',
        'Pathfinder Campaign Setting: Inner Sea Magic.',
      ],
      [
        'pf1-content/notice/6f57ede4a9dfbb759482f9880e2c545851b43146ce1077c682062b8ba8077c7b',
        'Pathfinder Campaign Setting: Lords of Chaos: Book of the Damned, Vol. 2.',
      ],
      [
        'pf1-content/notice/e870a5e7f296392be9db00299d2e92539db046fc0cad02c6d9d8d36424f30c6f',
        'Pathfinder Campaign Setting: Lost Cities of Golarion.',
      ],
      [
        'pf1-content/notice/ef08a5d9ee07976fd585d6ff9ad7e3039f706ed58ec1a0adef0d2f94bff5c91b',
        'Pathfinder Campaign Setting: Rival Guide',
      ],
      [
        'pf1-content/notice/17ce5c7c7705713b6c40cec90dfde825f3ad2b8f3f1fbf6a80d4add5a0844571',
        'Pathfinder Campaign Setting: Rival Guide',
      ],
      [
        'pf1-content/notice/702eaf4af27e37ab3075ebdb62d22d52feda270c96570c6c7a708fb19ef44ec4',
        'Pathfinder Campaign Setting: Technology Guide Update 1.0',
      ],
      [
        'pf1-content/notice/965d59ee66b89100c605b625ea9fe53b3369fc6afa3d43a1000e4a59968c37de',
        'Pathfinder Chronicles: Princes of Darkness, Book of the Damned Vol. I',
      ],
      [
        'pf1-content/notice/3579a23d0c01e3bb6471034b126156186deb1b599268d8f219e8cb9ad1e4b001',
        'Pathfinder Chronicles: Princes of Darkness, Book of the Damned, Vol. I',
      ],
      [
        'pf1-content/notice/f47b35b25033ace64f5c3b93bc0f99800e01052331858d73f2204ec90b1d7cba',
        'Pathfinder Companion: Adventurer’s Armory',
      ],
      [
        'pf1-content/notice/cc61730b1819541562bbce0668dec6dc4640ef366411d3710759aa0f530c38a5',
        'Pathfinder Companion: Legacy of Fire Player’s Guide',
      ],
      [
        'pf1-content/notice/bc7e3c118a26b5270489778329f2161f8ba50bbbb35f813bdbc129b9c0f77665',
        'Pathfinder Companion: Second Darkness Player’s Guide',
      ],
      [
        'pf1-content/notice/1ef49cedabca897c0845df88c6f0f39144d158f9b86bc75fe64c54ea0a37581c',
        "Pathfinder Module: Murder's Mark",
      ],
      [
        'pf1-content/notice/1896d6dc2736e75486e050f07f04d540553e67fdb7b82bfe6b51f740a0988470',
        'Pathfinder Module: Murder’s Mark',
      ],
      [
        'pf1-content/notice/3f61d498de986d3fca03e8df628b9dbdbf14d808b06b84d7750d230568b0e65b',
        'Pathfinder Module: Emerald Spire',
      ],
      [
        'pf1-content/notice/a28cb619eac8f029f634d9e71c7bb3b5e43d3a8f6bd62d48ade36ef22911cf14',
        "Pathfinder Module: The Dragon's Demand",
      ],
      [
        'pf1-content/notice/c3ce39636b507994df8657814f5f624eb77f3b2b2b05929106d3a01174aa95e5',
        'Pathfinder Module: The Dragon’s Demand',
      ],
      [
        'pf1-content/notice/53de17062903b4f4838ae329d1af9947ac346bcc0bb84ae62271a1de23738ac7',
        'Pathfinder Adventure Path #37: Souls for Smuggler’s Shiv',
      ],
      [
        'pf1-content/notice/7f5164871a29b9aa0dd0284a53d2be806d28ff0cb87bead79c350d8f6ae662d5',
        "Pathfinder Adventure Path #72: The Witch Queen's Revenge",
      ],
      [
        'pf1-content/notice/4e699a12850098a66c269ee2d9863275d81c59c836063faf69974e788ec17513',
        'Pathfinder Adventure Path #75: Demon’s Heresy',
      ],
      [
        'pf1-content/notice/2e4cc79eff9e5900d4933eaffcc88c9d54fb88d17c761aed48f686e779bdeb35',
        'Pathfinder Adventure Path #131: The Reaper’s Right Hand',
      ],
      [
        'pf1-content/notice/3398c08c567fb863dc458b95293090f06500e3241f7d256b43dd553dfbba6538',
        'Pathfinder Adventure Path #133: Secrets of Roderic’s Cove',
      ],
      [
        'pf1-content/notice/7c4d5f8cc311c1c7cbb511df7c6566581fa825083464b7c7b8780f05d0fcb057',
        'Pathfinder Adventure Path #140: Eulogy for Roslar’s Coffer',
      ],
      [
        'pf1-content/notice/cccff64c0fd16d448c11423ff537fcf023361c45ca4117407330adba83cc3b62',
        'Pathfinder 10: A History of Ashes',
      ],
      [
        'pf1-content/notice/68606833adc7b794952fc595cc5686d2b57749256f4948a66f01716e0babcae2',
        'Pathfinder 11: Skeletons of Scarwall',
      ],
      [
        'pf1-content/notice/e7c6621f0120434da04af07133c50e3fb4941ec055f250d3e7d58f6bd87cb655',
        'Pathfinder 12: Crown of Fangs',
      ],
      [
        'pf1-content/notice/403dce2559fa4e4cb82c1475b14cf00fc8be3f79441985051762ab1d67b9b246',
        'Pathfinder 13: Shadow in the Sky',
      ],
      [
        'pf1-content/notice/44bdcdb8897cecda3ad945cafb6f7e049b470d045464b14181645c8f8a660665',
        'Pathfinder 14: Children of the Void',
      ],
      ['PZO1118', 'Pathfinder Roleplaying Game Ultimate Combat'],
    ];
    expect(titles).toHaveLength(34);
    for (const [code, title] of titles)
      expect(section15Registry[code]?.title, code).toBe(title);
  });

  it('has no record for the heading at pf1-content line 461, and the legal page lists it missing', () => {
    const heading = upstreamText(legalResources, 'pf1-content')!
      .split('\n')[460]!
      .trim();
    const code =
      'pf1-content/notice/3fec1b4b98a312c11d96c87f234932981820e7117dada5409c4c30516eb4cc23';
    expect(`pf1-content/notice/${sha256(heading)}`).toBe(code);
    expect(Object.hasOwn(section15Registry, code)).toBe(false);
    expect(
      Object.values(section15Registry).filter(
        ({ notice }) => notice === heading,
      ),
    ).toEqual([]);
    const page = buildLegalPageData({
      registry: section15Registry,
      resources: legalResources,
      permanentNoticeSuperset: legalResources.permanentNoticeSuperset,
      requiredNotices: [...upstream, code],
    });
    expect(page.outstandingNotices).toContainEqual({
      code,
      title: code,
      reason: 'missing',
    });
    expect(
      page.permanentNoticeSuperset.filter(
        ({ id, text }) => id === `registry:${code}` || text === heading,
      ),
    ).toEqual([]);
  });
});

describe('the check refuses', () => {
  const code =
    'pf1-content/notice/0a956582f65e71fe2fe52f61c946a781aa11bb0b960476b451933295aa70bd3c';
  const problems = (change: (registry: Section15Registry) => void) => {
    const registry = structuredClone(section15Registry);
    change(registry);
    return checkUpstreamLines(registry, legalResources).problems;
  };

  it('a notice changed by one character', () => {
    expect(
      problems((registry) => {
        registry[code]!.notice = registry[code]!.notice.replace('2000', '2001');
      }),
    ).toEqual([
      `${code} differs from pf1-system line 41.`,
      `${code} differs from pf1-content line 41.`,
    ]);
  });

  it('a notice replaced by another line of its file', () => {
    const lines = upstreamText(legalResources, 'pf1-content')!.split('\n');
    expect(
      problems((registry) => {
        registry[code]!.notice = lines[41]!;
      }),
    ).toEqual([
      `${code} differs from pf1-system line 41.`,
      `${code} differs from pf1-content line 41.`,
    ]);
  });

  it('a line number changed', () => {
    expect(
      problems((registry) => {
        registry[code]!.provenance = registry[code]!.provenance.map((line) =>
          line.replace(/OGL\.txt#L41$/, 'OGL.txt#L42'),
        );
      }),
    ).toEqual([
      `${code} differs from pf1-system line 42.`,
      `${code} differs from pf1-content line 42.`,
    ]);
  });

  it('a record of the kind whose provenance names no line', () => {
    expect(
      problems((registry) => {
        registry[code]!.provenance = registry[code]!.provenance.map((line) =>
          line.replace(/#L41$/, ''),
        );
      }),
    ).toEqual([`${code} names no line of a committed upstream notices file.`]);
  });

  it('a line beyond the end of its file, or of a file the repository does not commit', () => {
    expect(
      problems((registry) => {
        registry[code]!.provenance = registry[code]!.provenance.map((line) =>
          line
            .replace(/pf1-content\/(.*)#L41$/, 'pf1-content/$1#L9999')
            .replace(/418761d2[0-9a-f]+\/OGL\.txt#L41$/, 'main/OGL.txt#L41'),
        );
      }),
    ).toEqual([
      `${code} names https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/blob/main/OGL.txt#L41, a line of no committed upstream notices file.`,
      `${code} names line 9999 of pf1-content, which has 503 lines.`,
    ]);
  });

  it('a record moved to another kind', () => {
    const moved = structuredClone(section15Registry);
    moved[code]!.checkedAgainst = 'prd';
    expect(
      checkUpstreamLines(moved, legalResources).kinds['upstream-line'],
    ).toHaveLength(446);
  });
});
