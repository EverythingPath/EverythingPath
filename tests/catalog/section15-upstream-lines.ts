import type {
  LegalResources,
  Section15Registry,
} from '../../src/lib/catalog/legal-types';

/**
 * The upstream notices files the repository commits as legal resources
 * (`legalResources.upstreamNotices`), by the file URL a Registry record's
 * provenance names. Each file's text is the OGL text followed by the
 * resource's own text, as upstream ships it.
 */
export const upstreamFiles = {
  'pf1-content':
    'https://gitlab.com/foundryvtt_pathfinder1e/pf1-content/-/blob/02f4ab0d92e0d64f9eb2d127f42fd809cb23db7d/OGL.txt',
  'pf1-system':
    'https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/blob/418761d2e16a6037c0156bb4a241f7cea5a2986d/OGL.txt',
} as const;
export type UpstreamFile = keyof typeof upstreamFiles;

export function upstreamText(resources: LegalResources, file: UpstreamFile) {
  const notice = resources.upstreamNotices.find(({ id }) => id === file);
  return notice && resources.ogl.text + notice.text;
}

/**
 * A record's kind, from its `checkedAgainst`: `upstream-line` notices were
 * taken from a line of a committed upstream notices file; the other kinds
 * are checked elsewhere or not at all (`section15-registry-upstream.test.ts`).
 */
const kindOf = {
  'pf1-content': 'upstream-line',
  pcgen: 'pcgen',
  prd: 'prd',
  'owner-transcription': 'owner-transcription',
} as const;
export type RecordKind = (typeof kindOf)[keyof typeof kindOf];

export interface UpstreamLine {
  code: string;
  file: UpstreamFile;
  line: number;
}

/**
 * Upstream-line records whose provenance names no line by URL, with the line
 * the batch record that reviewed them located. CRB names only the file
 * (inherited-notices-265.json's comparison puts it at line 415); PZO9269
 * names its line in prose ("OGL.txt:290").
 */
export const linesNamedOtherwise: Record<string, UpstreamLine> = {
  CRB: { code: 'CRB', file: 'pf1-content', line: 415 },
  PZO9269: { code: 'PZO9269', file: 'pf1-content', line: 290 },
};

const nabasu = {
  revised:
    'pf1-content/notice/e048bab1df07422c36d88b2654b6a51c8f519045bcf621485b068cc528d86972',
  tomeOfHorrors:
    'pf1-content/notice/98e86dfc16e02e74ba30044b189c6255977fe13e9c0764dc350784a52c7b189d',
  revisedPeterson:
    'pf1-content/notice/2815e93bcd5ec731b1d83c173132bcdbe2ac14d32bb22af876970840b96ba023',
};

/**
 * Lines a record's provenance names beside its own: the three Nabasu notices
 * (lines 173 to 175) each name the other two, the batch-265 Core Rulebook
 * notice names CRB's line 415, and Tome of Horrors 4 names the editorial
 * heading above it (line 461).
 */
export const crossReferences: readonly UpstreamLine[] = [
  ...[
    [nabasu.revised, 174],
    [nabasu.revised, 175],
    [nabasu.tomeOfHorrors, 173],
    [nabasu.tomeOfHorrors, 175],
    [nabasu.revisedPeterson, 173],
    [nabasu.revisedPeterson, 174],
    [
      'pf1-content/notice/8dd5fab68911640215309a2982334c9a51203102bee87397d60992ea13717aed',
      415,
    ],
    [
      'pf1-content/notice/762321ebedf061dc040d27758fba3d8337a5ea676ce61618ec97473b16010966',
      461,
    ],
  ].map(([code, line]) => ({
    code: code as string,
    file: 'pf1-content' as const,
    line: line as number,
  })),
];

const lineUrl = /^(https:\/\/\S+\/OGL\.txt)#L(\d+)$/;
const fileOf = new Map(
  Object.entries(upstreamFiles).map(([file, url]) => [
    url as string,
    file as UpstreamFile,
  ]),
);
const same = (a: UpstreamLine, b: UpstreamLine) =>
  a.code === b.code && a.file === b.file && a.line === b.line;

function ownLines(
  code: string,
  record: Section15Registry[string],
  problems: string[],
): UpstreamLine[] {
  const named: UpstreamLine[] = [];
  const unknownFiles: string[] = [];
  for (const entry of record.provenance) {
    const match = lineUrl.exec(entry);
    if (!match) continue;
    const file = fileOf.get(match[1]!);
    if (file) named.push({ code, file, line: Number(match[2]) });
    else unknownFiles.push(entry);
  }
  for (const entry of unknownFiles)
    problems.push(
      `${code} names ${entry}, a line of no committed upstream notices file.`,
    );
  const otherwise = linesNamedOtherwise[code];
  if (otherwise && named.length > 0)
    problems.push(`${code} names its line by URL; remove it from the table.`);
  // A line named twice is checked once.
  const own = named.filter(
    (line, index) =>
      named.findIndex((other) => same(other, line)) === index &&
      !crossReferences.some((reference) => same(reference, line)),
  );
  if (otherwise) own.push(otherwise);
  if (own.length === 0 && unknownFiles.length === 0)
    problems.push(
      `${code} names no line of a committed upstream notices file.`,
    );
  return own;
}

/**
 * How a record names each committed upstream notices file: the URL of the
 * pinned revision (`upstreamFiles`) or of the tag the resource is recorded
 * under (`resources.json`), and the repository, tag and commit an entry
 * states. A URL is compared whole.
 */
export const upstreamFileNames = {
  'pf1-content': {
    repository: 'pf1-content',
    tag: '11.4.0',
    commit: '02f4ab0d92e0d64f9eb2d127f42fd809cb23db7d',
    revisionUrl: upstreamFiles['pf1-content'],
    tagUrl:
      'https://gitlab.com/foundryvtt_pathfinder1e/pf1-content/-/blob/11.4.0/OGL.txt',
  },
  'pf1-system': {
    repository: 'foundryvtt-pathfinder1',
    tag: 'v11.11',
    commit: '418761d2e16a6037c0156bb4a241f7cea5a2986d',
    revisionUrl: upstreamFiles['pf1-system'],
    tagUrl:
      'https://gitlab.com/foundryvtt_pathfinder1e/foundryvtt-pathfinder1/-/blob/v11.11/OGL.txt',
  },
} as const;

type FileLine = { file: UpstreamFile; line: number };
/** A digest's line: one the entry names, or the record's line URL at the entry's position. */
type At = FileLine | 'position';
type Statement =
  | { kind: 'url'; file: UpstreamFile; line?: number }
  | { kind: 'file digest'; file?: UpstreamFile; sha256: string }
  | { kind: 'raw line digest' | 'trimmed line digest'; at: At; sha256: string }
  | { kind: 'notice digest'; sha256: string };
type Groups = Record<string, string | undefined>;
type Form = {
  name: string;
  /** The literal text that introduces the form: an entry that holds it must match the form. */
  marker: RegExp;
  pattern: RegExp;
  read: (groups: Groups) => Statement[];
  /** Named groups that hold free text, which must itself be prose. */
  prose?: string[];
};

/** A digest: exactly 64 lowercase hexadecimal characters; each form says what may follow it. */
const digest = (name: string) => `(?<${name}>[0-9a-f]{64})`;
const DATE = '\\d{4}-\\d{2}-\\d{2}';
/** The key `sha256`, in any case, with or without a hyphen or space: reserved for the digest forms. */
const SHA_KEY = /sha[- ]?256/i;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const files = Object.keys(upstreamFileNames) as UpstreamFile[];
const named = (file: UpstreamFile) => upstreamFileNames[file];
const lineIn = (file: UpstreamFile, groups: Groups) => ({
  file,
  line: Number(groups.line),
});
const sha = (groups: Groups, name: string) => groups[name] ?? '';
/** `<repository>/OGL.txt:<line>; tag <tag>; commit <commit>; file sha256:<file>` */
const statedFile = (file: UpstreamFile) =>
  `${escape(named(file).repository)}/OGL\\.txt:(?<line>\\d+); tag ${escape(named(file).tag)}; commit ${named(file).commit}; file sha256:${digest('file')}`;
/** `<repository>/OGL.txt:<n>; tag`: a prose entry may cite `<repository>/OGL.txt:<n>` alone. */
const statedFileMarker = (file: UpstreamFile) =>
  new RegExp(`${escape(named(file).repository)}/OGL\\.txt:\\d+; tag`);

/** Every form a provenance entry of an upstream-line record may take, apart from prose. */
const provenanceForms: Form[] = [
  ...files.map(
    (file): Form => ({
      name: 'file URL with its line',
      marker: /https:\/\/gitlab\.com\//,
      pattern: new RegExp(
        `^${escape(named(file).revisionUrl)}#L(?<line>\\d+)$`,
      ),
      read: (g) => [{ kind: 'url', file, line: Number(g.line) }],
    }),
  ),
  ...files.map(
    (file): Form => ({
      name: 'file URL',
      marker: /https:\/\/gitlab\.com\//,
      pattern: new RegExp(
        `^(?:${escape(named(file).revisionUrl)}|${escape(named(file).tagUrl)})$`,
      ),
      read: () => [{ kind: 'url', file }],
    }),
  ),
  ...files.map(
    (file): Form => ({
      name: 'file and line digests',
      marker: statedFileMarker(file),
      pattern: new RegExp(
        `^${statedFile(file)}; line sha256:${digest('raw')}$`,
      ),
      read: (g) => [
        { kind: 'file digest', file, sha256: sha(g, 'file') },
        { kind: 'raw line digest', at: lineIn(file, g), sha256: sha(g, 'raw') },
      ],
    }),
  ),
  ...files.map(
    (file): Form => ({
      name: 'file, raw line and trimmed notice digests',
      marker: statedFileMarker(file),
      pattern: new RegExp(
        `^${statedFile(file)}; raw line sha256:${digest('raw')}; trimmed notice sha256:${digest('trimmed')}$`,
      ),
      read: (g) => [
        { kind: 'file digest', file, sha256: sha(g, 'file') },
        { kind: 'raw line digest', at: lineIn(file, g), sha256: sha(g, 'raw') },
        {
          kind: 'trimmed line digest',
          at: lineIn(file, g),
          sha256: sha(g, 'trimmed'),
        },
        // The trimmed notice is also the record's own.
        { kind: 'notice digest', sha256: sha(g, 'trimmed') },
      ],
    }),
  ),
  ...files.map(
    (file): Form => ({
      name: 'repository, file, raw line and trimmed key digests',
      marker: new RegExp(
        `${escape(named(file).repository)} ${escape(named(file).tag)} commit`,
      ),
      pattern: new RegExp(
        `^${escape(named(file).repository)} ${escape(named(file).tag)} commit ${named(file).commit}; OGL\\.txt sha256:${digest('file')}; raw line sha256:${digest('raw')}; trimmed key sha256:${digest('trimmed')}\\.$`,
      ),
      read: (g) => [
        { kind: 'file digest', file, sha256: sha(g, 'file') },
        { kind: 'raw line digest', at: 'position', sha256: sha(g, 'raw') },
        {
          kind: 'trimmed line digest',
          at: 'position',
          sha256: sha(g, 'trimmed'),
        },
      ],
    }),
  ),
  {
    name: 'file, raw line and trimmed key digests',
    marker: /OGL\.txt sha256:/,
    pattern: new RegExp(
      `^OGL\\.txt sha256:${digest('file')}; raw line sha256:${digest('raw')}; trimmed key sha256:${digest('trimmed')}\\.$`,
    ),
    read: (g) => [
      { kind: 'file digest', sha256: sha(g, 'file') },
      { kind: 'raw line digest', at: 'position', sha256: sha(g, 'raw') },
      {
        kind: 'trimmed line digest',
        at: 'position',
        sha256: sha(g, 'trimmed'),
      },
    ],
  },
  {
    name: 'raw line digest',
    marker: /raw line sha256:/,
    pattern: new RegExp(`^raw line sha256:${digest('raw')}$`),
    read: (g) => [
      { kind: 'raw line digest', at: 'position', sha256: sha(g, 'raw') },
    ],
  },
  {
    name: 'file digest',
    marker: /sha256:/,
    pattern: new RegExp(`^sha256:${digest('file')}$`),
    read: (g) => [{ kind: 'file digest', sha256: sha(g, 'file') }],
  },
  {
    name: 'editorial heading digests',
    marker: /Editorial heading/,
    pattern: new RegExp(
      `^Editorial heading \\(pf1-content/notice/${digest('trimmed')}; raw line sha256:${digest('raw')}\\): (?<text>.+)$`,
    ),
    read: (g) => [
      {
        kind: 'trimmed line digest',
        at: 'position',
        sha256: sha(g, 'trimmed'),
      },
      { kind: 'raw line digest', at: 'position', sha256: sha(g, 'raw') },
    ],
    prose: ['text'],
  },
  {
    name: 'stored-trimmed raw line digest',
    marker: /Stored trimmed under/,
    pattern: new RegExp(
      `^Stored trimmed under the owner's notice-normalization policy \\(${DATE}\\); the raw pf1-content OGL\\.txt:(?<line>\\d+) line, with its one trailing U\\+0020, has sha256:${digest('raw')}\\. (?<text>.+)$`,
    ),
    read: (g) => [
      {
        kind: 'raw line digest',
        at: lineIn('pf1-content', g),
        sha256: sha(g, 'raw'),
      },
    ],
    prose: ['text'],
  },
  {
    name: 'stored-trimmed notice and raw line digests',
    marker: /Stored trimmed under/,
    pattern: new RegExp(
      `^Stored trimmed under the owner's notice-normalization policy \\(${DATE}\\): sha256 of the stored notice equals the immutable ticket key ${digest('notice')}\\. The verbatim raw line, with its one trailing U\\+0020, has sha256:${digest('raw')}; (?<text>.+)$`,
    ),
    read: (g) => [
      { kind: 'notice digest', sha256: sha(g, 'notice') },
      { kind: 'raw line digest', at: 'position', sha256: sha(g, 'raw') },
    ],
    prose: ['text'],
  },
  {
    name: 'full-chain hold',
    marker: /Full-chain hold|complete-chain-/,
    pattern: new RegExp(
      `^(?<before>.+) Full-chain hold: notice-\\d{3}-complete-chain-${digest('notice')}\\. (?<after>.+)$`,
    ),
    read: (g) => [{ kind: 'notice digest', sha256: sha(g, 'notice') }],
    prose: ['before', 'after'],
  },
  {
    name: 'reviewer',
    marker: /Reviewed by /,
    pattern: new RegExp(`^Reviewed by (?<reviewer>.+) on ${DATE}\\.$`),
    read: () => [],
    prose: ['reviewer'],
  },
  {
    name: 'batch record',
    marker: /scripts\/catalog\/legal\/inherited-notices-/,
    pattern: /^scripts\/catalog\/legal\/inherited-notices-\d{3}\.json$/,
    read: () => [],
  },
  {
    name: 'issue URL',
    // At the start only: a prose entry may cite an issue URL.
    marker: /^https:\/\/github\.com\//,
    pattern: issueUrl(true),
    read: () => [],
  },
];

function issueUrl(whole: boolean) {
  const url =
    'https://github\\.com/AndreasUnunger/EverythingPath/issues/\\d+(?:#issuecomment-\\d+)?';
  return whole ? new RegExp(`^${url}$`) : new RegExp(url, 'g');
}

/** The markers an entry holds: forms' introducing texts, and the reserved `sha256` key of every digest form. */
function markersIn(entry: string) {
  // White space normalised, so a marker after added spaces still counts.
  const text = entry.replace(/\s+/g, ' ').trim();
  const forms = provenanceForms
    .filter((form) => form.marker.test(text))
    .map(({ name }) => name);
  return [...new Set(forms), ...(SHA_KEY.test(text) ? ['the sha256 key'] : [])];
}

/**
 * Prose is what holds no form's marker and no run of 16 or more hexadecimal
 * characters, and no URL but an issue URL.
 */
export function isProse(entry: string) {
  if (markersIn(entry).length > 0 || /[0-9a-fA-F]{16,}/.test(entry))
    return false;
  return !/https?:|gitlab/.test(entry.replace(issueUrl(false), ''));
}

export const provenanceFormNames = [
  ...new Set(provenanceForms.map(({ name }) => name)),
  'prose',
];

/** The one form an entry takes, or why it takes none. */
function classify(
  entry: string,
): { name: string; statements: Statement[] } | { problem: string } {
  const matches = provenanceForms.flatMap((form) => {
    const match = form.pattern.exec(entry);
    if (!match) return [];
    const groups: Groups = match.groups ?? {};
    if (form.prose?.some((group) => !isProse(groups[group] ?? ''))) return [];
    return [{ form, groups }];
  });
  if (matches.length > 1) return { problem: 'an entry of more than one form' };
  const [match] = matches;
  if (match)
    return { name: match.form.name, statements: match.form.read(match.groups) };
  const markers = markersIn(entry);
  if (markers.length > 0)
    return {
      problem: `an entry that holds a marker (${markers.join('; ')}) but matches no form`,
    };
  return isProse(entry)
    ? { name: 'prose', statements: [] }
    : { problem: 'an entry of no one known form' };
}

type ProvenanceInput = {
  pins: Record<UpstreamFile, string>;
  texts: Map<UpstreamFile, string[] | undefined>;
  sha256: (text: string) => string;
};

function urlsOf(statements: Statement[]) {
  const urlFiles = new Set<UpstreamFile>();
  const lineUrls: FileLine[] = [];
  for (const statement of statements) {
    if (statement.kind !== 'url') continue;
    urlFiles.add(statement.file);
    if (statement.line !== undefined)
      lineUrls.push({ file: statement.file, line: statement.line });
  }
  return { urlFiles, lineUrls };
}

type StatementContext = {
  record: Section15Registry[string];
  urlFiles: Set<UpstreamFile>;
  at: FileLine | undefined;
  input: ProvenanceInput;
};

/** The file a file digest belongs to, if the record names it by URL. */
function boundFile(
  statement: Extract<Statement, { kind: 'file digest' }>,
  urlFiles: Set<UpstreamFile>,
) {
  const file =
    statement.file ?? (urlFiles.size === 1 ? [...urlFiles][0] : undefined);
  return file && urlFiles.has(file) ? file : undefined;
}

/** Why an entry's file digest is bound to no file the record names by URL. */
function fileBindingProblem(
  statements: Statement[],
  urlFiles: Set<UpstreamFile>,
) {
  for (const statement of statements)
    if (statement.kind === 'file digest' && !boundFile(statement, urlFiles))
      return `a digest of ${statement.file ?? 'no one file'}, a file it names by no URL`;
  return undefined;
}

function lineDigestProblem(
  statement: Extract<
    Statement,
    { kind: 'raw line digest' | 'trimmed line digest' }
  >,
  { at, input }: StatementContext,
) {
  const raw = at && input.texts.get(at.file)?.[at.line - 1];
  if (raw === undefined || !at)
    return `a ${statement.kind} of no line it names`;
  const text = statement.kind === 'trimmed line digest' ? raw.trim() : raw;
  return statement.sha256 === input.sha256(text)
    ? undefined
    : `a ${statement.kind} that is not that of ${at.file} line ${at.line}`;
}

/** Why a bound statement's digest is not that of what it names. */
function valueProblem(statement: Statement, context: StatementContext) {
  switch (statement.kind) {
    case 'url':
      return undefined;
    case 'notice digest':
      return statement.sha256 === context.input.sha256(context.record.notice)
        ? undefined
        : "a notice digest that is not its notice's";
    case 'file digest': {
      const file = boundFile(statement, context.urlFiles)!;
      return statement.sha256 === context.input.pins[file]
        ? undefined
        : `a digest of ${file} that is not its pinned one`;
    }
    default:
      return lineDigestProblem(statement, context);
  }
}

/** The line a statement's digest belongs to. */
function lineOf(statement: Statement, positional: FileLine | undefined) {
  if (!('at' in statement)) return undefined;
  return statement.at === 'position' ? positional : statement.at;
}

const sameLine = (a: FileLine, b: FileLine) =>
  a.file === b.file && a.line === b.line;

/** How a digest entry names its line: itself, by position, or not at all. */
function howLineIsNamed(lines: Statement[]) {
  if (lines.length === 0) return undefined;
  return lines.some(
    (statement) => 'at' in statement && statement.at === 'position',
  )
    ? 'positional'
    : 'named';
}

/**
 * Every line digest of an entry belongs to one line, bound once: the line
 * must be one the record names.
 */
function bindingProblem(
  lines: Statement[],
  positional: FileLine | undefined,
  ownLines: FileLine[],
) {
  if (lines.length === 0) return undefined;
  const at = lineOf(lines[0]!, positional);
  if (!at) return 'a digest entry whose position has no line URL';
  return ownLines.some((own) => sameLine(own, at))
    ? undefined
    : `a digest of ${at.file} line ${at.line}, a line the record does not name`;
}

/**
 * Reads a record's provenance closed: every entry takes exactly one known
 * form, or the record fails at that entry; an entry that holds a form's
 * marker must match that form. Then checks every digest the entries state
 * against what it names. A file digest belongs to the file its entry names,
 * else to the one file the record names by URL; the record must name that
 * file by URL, and the digest is its pinned one. A line digest belongs to
 * the line its entry names, which must be a line the record names (by URL,
 * or in `linesNamedOtherwise`), else to the record's line URL at the entry's
 * position among such entries; it is the SHA-256 of that line, raw or
 * trimmed as its form says. A notice digest is the SHA-256 of the record's
 * notice as stored.
 */
export function readProvenance(
  code: string,
  record: Section15Registry[string],
  input: ProvenanceInput,
) {
  const problems: string[] = [];
  const forms: Record<string, number> = {};
  const entries = record.provenance.map((entry) => ({
    entry,
    read: classify(entry),
  }));
  const read = entries.flatMap(({ entry, read: result }) => {
    if ('problem' in result) {
      problems.push(`${code} has ${result.problem}: ${entry}`);
      return [];
    }
    forms[result.name] = (forms[result.name] ?? 0) + 1;
    return [{ entry, statements: result.statements }];
  });
  const { urlFiles, lineUrls } = urlsOf(read.flatMap((r) => r.statements));
  const ownLines = [
    ...lineUrls,
    ...(linesNamedOtherwise[code] ? [linesNamedOtherwise[code]] : []),
  ];
  const counts: Record<Exclude<Statement['kind'], 'url'>, number> = {
    'file digest': 0,
    'raw line digest': 0,
    'trimmed line digest': 0,
    'notice digest': 0,
  };
  let position = 0;
  /** Digest entries by how they name their line. */
  const lineEntries = { named: 0, positional: 0 };
  for (const { entry, statements } of read) {
    const lines = statements.filter((statement) => 'at' in statement);
    const how = howLineIsNamed(lines);
    if (how) lineEntries[how]++;
    const positional = how === 'positional' ? lineUrls[position++] : undefined;
    const values = statements.filter(({ kind }) => kind !== 'url');
    for (const statement of values)
      counts[statement.kind as keyof typeof counts]++;
    // One message per entry: a binding failure alone, else every value that fails.
    const unbound =
      bindingProblem(lines, positional, ownLines) ??
      fileBindingProblem(values, urlFiles);
    const reasons = unbound
      ? [unbound]
      : values.flatMap(
          (statement) =>
            valueProblem(statement, {
              record,
              urlFiles,
              at: lineOf(statement, positional),
              input,
            }) ?? [],
        );
    if (reasons.length > 0)
      problems.push(`${code} has ${reasons.join('; ')}: ${entry}`);
  }
  return { forms, statements: counts, lineEntries, problems };
}

function lineProblem(
  notice: string,
  { code, file, line }: UpstreamLine,
  text: string[] | undefined,
) {
  const raw = text?.[line - 1];
  if (raw === undefined)
    return `${code} names line ${line} of ${file}, which has ${text?.length ?? 0} lines.`;
  return notice === raw.trim()
    ? undefined
    : `${code} differs from ${file} line ${line}.`;
}

/**
 * Sorts every Registry record into a kind and checks each upstream-line
 * notice against every line its provenance names (a provenance entry that is
 * exactly a committed file's URL with `#L<n>`, or `linesNamedOtherwise`),
 * apart from `crossReferences`: the notice equals the line, trimmed.
 */
export function checkUpstreamLines(
  registry: Section15Registry,
  resources: LegalResources,
) {
  const kinds: Record<RecordKind, string[]> = {
    'upstream-line': [],
    pcgen: [],
    prd: [],
    'owner-transcription': [],
  };
  const problems: string[] = [];
  const lines: UpstreamLine[] = [];
  const texts = new Map(
    (Object.keys(upstreamFiles) as UpstreamFile[]).map((file) => [
      file,
      upstreamText(resources, file)?.split('\n'),
    ]),
  );
  for (const [code, record] of Object.entries(registry)) {
    const kind = (kindOf as Record<string, RecordKind | undefined>)[
      record.checkedAgainst
    ];
    if (!kind) {
      problems.push(
        `${code} is of no known kind (checkedAgainst ${record.checkedAgainst}).`,
      );
      continue;
    }
    kinds[kind].push(code);
    if (kind !== 'upstream-line') continue;
    for (const line of ownLines(code, record, problems)) {
      const problem = lineProblem(record.notice, line, texts.get(line.file));
      if (problem) problems.push(problem);
      else lines.push(line);
    }
  }
  for (const { code, file, line } of crossReferences)
    if (!registry[code]?.provenance.includes(`${upstreamFiles[file]}#L${line}`))
      problems.push(`${code} no longer names ${file} line ${line}.`);
  return { kinds, lines, problems };
}
