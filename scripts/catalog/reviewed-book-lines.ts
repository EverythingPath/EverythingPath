import { createHash } from 'node:crypto';
import { z } from 'zod';
import { catalogKeySchema } from '../../src/lib/catalog/catalog-key.ts';
import {
  hashReviewPayload,
  readReviewState,
  reviewStateShapes,
  type CheckedReview,
  type ReviewedRecord,
} from './review-receipts.ts';
import { normalizePcgenBookTitle } from './pcgen-books.ts';
import { pcgenListObject } from './reviewed-pcgen-records.ts';
import { foundryBooksOf } from './section15/registry-aliases.ts';
import reviewedBookLinesData from './reviewed-book-lines.json' with { type: 'json' };

/**
 * The reviewed book lines the #227 scripted match reads last
 * (`reviewed-book-lines.json`; root decision of 2026-12-07,
 * book-line-records): a Foundry record that declares no book, that no rule
 * matches and that no reviewed PCGen record can carry, but that has one real
 * PCGen line in a book. A record names the Foundry record by its key, exact
 * upstream name and description hash; the PCGen line by its list file, line
 * number, KEY (its column-1 name if it has none) and the SHA-256 of its text,
 * so a KEY a list repeats (Ultimate Combat's two `Weapon Training 1
 * Firearms` lines) names one line; and the line's book as a PZO code. Where
 * the list's folder has a crosswalk book (`pcgen-books*.json`), the record's
 * book is that one and the record names no header. Where it has none
 * (`pathfinder_unchained`, `core_essentials`, `bestiary*`), the record also
 * binds the list's SOURCE line that governs the line (`header`), whose
 * SOURCELONG must name the book (`headerNamesBook`). Its evidence says why
 * the line is the record's and why each same-name line is not.
 *
 * A record is written `drafted` and applies nothing; only the orchestrator's
 * record step marks it `checked` under a review receipt (#757).
 */
const text = z.string().min(1);
const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);
/** A line of a list, by its number and the SHA-256 of its text. */
const boundLine = {
  /** Its 1-based line number in the list. */
  line: z.number().int().positive(),
  /** The SHA-256 of the line's text at the PCGen pin. */
  lineSha256: sha256Schema,
};
const recordShape = {
  /** The Foundry record, `<repo>/<_id>`. */
  externalKey: catalogKeySchema,
  /** The record's exact Foundry name: the record applies only while it is this. */
  upstreamName: text,
  /** The SHA-256 of the record's imported description, as the review read it. */
  descriptionSha256: sha256Schema,
  /** The one PCGen line it stands for. */
  pcgen: z.strictObject({
    /** Its list, from the PCGen pin's data directory. */
    file: text.regex(/^(?:[a-z0-9_]+\/)+[A-Za-z0-9_.-]+\.lst$/),
    ...boundLine,
    /** The line's KEY exactly as PCGen states it (its column-1 name if it has none). */
    key: text,
  }),
  /** The line's book, as a PZO code. */
  book: z.string().regex(/^PZO[0-9A-Z-]+$/),
  /**
   * Why the line is the record's: the line, its SOURCEPAGE, the header's
   * SOURCE or the crosswalk's book, and every same-name line with why it is
   * not the one.
   */
  evidence: text,
};
/** The list's SOURCE line that governs the record's line, for a folder with no crosswalk book. */
const headerShape = { header: z.strictObject(boundLine) };
const recordSchema = z.union([
  z.strictObject({ ...recordShape, ...reviewStateShapes.drafted }),
  z.strictObject({
    ...recordShape,
    ...headerShape,
    ...reviewStateShapes.drafted,
  }),
  z.strictObject({ ...recordShape, ...reviewStateShapes.checked }),
  z.strictObject({
    ...recordShape,
    ...headerShape,
    ...reviewStateShapes.checked,
  }),
]);
export type ReviewedBookLine = z.infer<typeof recordSchema>;

/** The list file's schema (`reviewed-book-lines.json`). */
export const reviewedBookLinesSchema = z.strictObject({
  version: z.literal(1),
  records: z.array(recordSchema),
});
/** The list's path, from the repository root. */
export const reviewedBookLinesPath = 'scripts/catalog/reviewed-book-lines.json';

/** A record's header, when it names one. */
export const bookLineHeader = (record: ReviewedBookLine) =>
  'header' in record ? record.header : undefined;

/** The list, refused whole when a record is malformed, repeated or claims another's line. */
export function parseReviewedBookLines(value: unknown) {
  const list = reviewedBookLinesSchema.parse(value);
  refuseRepeatedBookLines(list.records);
  return list;
}

/**
 * Refuses a list that lists a Foundry record twice or in which two records
 * claim one PCGen line (its file and line number): a copied record is a
 * mistake, never a second reading. The parser, the matcher and the gate each
 * read a list through this.
 */
export function refuseRepeatedBookLines(
  records: readonly Pick<ReviewedBookLine, 'externalKey' | 'pcgen'>[],
) {
  const foundry = new Set<string>();
  const lines = new Map<string, string>();
  for (const { externalKey, pcgen } of records) {
    if (foundry.has(externalKey))
      throw new Error(
        `${externalKey} is listed twice in the book-line records.`,
      );
    foundry.add(externalKey);
    const at = `${pcgen.file}:${pcgen.line}`;
    const claimed = lines.get(at);
    if (claimed !== undefined)
      throw new Error(
        `Two book-line records claim ${at}: ${claimed}, ${externalKey}.`,
      );
    lines.set(at, externalKey);
  }
}

/** A record's ID as the record step lists it: its key and description hash. */
export const bookLineRecordId = ({
  externalKey,
  descriptionSha256,
}: Pick<ReviewedBookLine, 'externalKey' | 'descriptionSha256'>) =>
  `book-line ${externalKey} sha256:${descriptionSha256}`;

/**
 * What a generated match binds of the record that produced it, as a
 * reviewed PCGen record's match does: its ID, and the SHA-256 of the whole
 * record as it stands (every field, its header, review state and receipt
 * included; canonical JSON), so the gate applies the match only while the
 * record is that record.
 */
export const bookLineRecordIdentity = (record: ReviewedBookLine) => ({
  id: bookLineRecordId(record),
  sha256: hashReviewPayload(record),
});

/**
 * Lists the records as a review receipt covers them (#757): by key and the
 * description hash, with their payload (the upstream name, the PCGen line,
 * the book, the header and the evidence). `check` marks the record itself
 * checked, so the record step writes the list it read.
 */
export function listReviewedBookLineReviews(list: {
  records: ReviewedBookLine[];
}): ReviewedRecord[] {
  return list.records.map((record) => ({
    id: bookLineRecordId(record),
    sources: [
      { subject: record.externalKey, sourceSha256: record.descriptionSha256 },
    ],
    payloadSha256: hashReviewPayload({
      upstreamName: record.upstreamName,
      pcgen: record.pcgen,
      book: record.book,
      header: bookLineHeader(record) ?? null,
      evidence: record.evidence,
    }),
    review: readReviewState(record),
    check: (review: CheckedReview) => Object.assign(record, review),
  }));
}

/** The committed list (`reviewed-book-lines.json`). */
export const committedReviewedBookLines = parseReviewedBookLines(
  reviewedBookLinesData,
).records;

/**
 * Foundry's book list in the pinned store (`tests/fixtures/pinned/README.md`),
 * from a checkout's root: the names a header's SOURCELONG is read against.
 */
export const pinnedFoundrySourcesPath =
  'tests/fixtures/pinned/pf1/module/registry/sources.mjs';

/** Foundry's name of each book, by code, from its `sources.mjs` text. */
export const foundryBookNamesOf = (sourcesText: string) =>
  new Map(
    [...foundryBooksOf(sourcesText)].map(([code, { name }]) => [code, name]),
  );

/**
 * A book's titles as a PCGen SOURCELONG may give it: Foundry's name for its
 * code, and that name without a trailing volume mark (Foundry names the
 * Bestiary "Bestiary [1]"). None for a code Foundry does not list.
 */
function bookTitles(book: string, names: ReadonlyMap<string, string>) {
  const name = names.get(book);
  return name === undefined
    ? []
    : [...new Set([name, name.replace(/\s*\[\d+\]$/, '')])];
}

/** A SOURCE line's SOURCELONG: the line must begin with `SOURCELONG:`. */
export function sourceLongOf(line: string) {
  const [first] = line.split('\t');
  const value = /^SOURCELONG:(.*)$/.exec(first ?? '')?.[1]?.trim();
  return value === '' ? undefined : value;
}

/**
 * Whether a SOURCE line names a book: its SOURCELONG, without the Companion
 * line prefix (`normalizePcgenBookTitle`), is one of the book's titles
 * (`bookTitles`), compared exactly.
 */
export function headerNamesBook(
  line: string,
  book: string,
  names: ReadonlyMap<string, string>,
) {
  const sourceLong = sourceLongOf(line);
  return (
    sourceLong !== undefined &&
    bookTitles(book, names).includes(normalizePcgenBookTitle(sourceLong))
  );
}

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

/** What a record's source is checked against: its list's lines, its folder's crosswalk book and Foundry's book names. */
export type BookLineSource = {
  /** The list's line by its 1-based number, or undefined past its end or when the list is absent. */
  lineAt: (line: number) => string | undefined;
  /** The crosswalk book of the list's folder (`pcgenBookOfFile`), if it has one. */
  crosswalkBook: string | undefined;
  /** Foundry's book names, by code (`foundryBookNamesOf`). */
  bookNames: ReadonlyMap<string, string>;
};

/**
 * Why a record's PCGen line, book or header is not what the list now holds,
 * if it isn't: the line is there, with the record's bytes and KEY (its
 * column-1 name if it has none); where the folder has a crosswalk book, the
 * record's book is that one and it names no header; where it has none, it
 * names its header, which is there with its bytes, is the last SOURCE line
 * before its line (the one that governs it) and names its book
 * (`headerNamesBook`). The matcher refuses a record on it and the gate holds
 * its match.
 */
export function bookLineSourceProblem(
  record: Pick<ReviewedBookLine, 'pcgen' | 'book'> & {
    header?: BookLineHeader | undefined;
  },
  source: BookLineSource,
) {
  return (
    lineProblem(record.pcgen, source.lineAt) ??
    (source.crosswalkBook === undefined
      ? headerProblem(record, source)
      : crosswalkProblem(record, source.crosswalkBook))
  );
}

type BookLineHeader = { line: number; lineSha256: string };

/** Why the record's line is not in its list with its bytes and KEY (its column-1 name if it has none), if it isn't. */
function lineProblem(
  { file, line, key, lineSha256 }: ReviewedBookLine['pcgen'],
  lineAt: BookLineSource['lineAt'],
) {
  const at = `${file}:${line}`;
  const content = lineAt(line);
  if (content === undefined) return `${file} has no line ${line}.`;
  const hash = sha256(content);
  if (hash !== lineSha256)
    return `${at} is sha256:${hash}, not the reviewed sha256:${lineSha256}.`;
  const object = pcgenListObject(content);
  const found = object?.key ?? object?.name;
  return found === key
    ? undefined
    : `${at} is keyed "${found ?? '(no object)'}", not "${key}".`;
}

/** Where the folder has a crosswalk book: why the record's book is not that one, or why it names a header. */
function crosswalkProblem(
  {
    pcgen: { file },
    book,
    header,
  }: Pick<ReviewedBookLine, 'pcgen' | 'book'> & { header?: unknown },
  crosswalkBook: string,
) {
  if (book !== crosswalkBook)
    return `${file}'s folder is ${crosswalkBook}'s in the crosswalk, not ${book}'s.`;
  return header
    ? `${file}'s folder has a crosswalk book (${crosswalkBook}), so the record names no header.`
    : undefined;
}

/**
 * Where the folder has no crosswalk book: why the record's header is not
 * there with its bytes, is not the SOURCE line that governs its line, or
 * does not name its book, if it isn't.
 */
function headerProblem(
  {
    pcgen: { file, line },
    book,
    header,
  }: Pick<ReviewedBookLine, 'pcgen' | 'book'> & {
    header?: BookLineHeader | undefined;
  },
  { lineAt, bookNames }: BookLineSource,
) {
  if (!header)
    return `${file}'s folder has no crosswalk book, so the record must name the header that gives its book.`;
  const headerAt = `${file}:${header.line}`;
  const headerText = lineAt(header.line);
  if (headerText === undefined)
    return `${file} has no header line ${header.line}.`;
  const headerHash = sha256(headerText);
  if (headerHash !== header.lineSha256)
    return `the header ${headerAt} is sha256:${headerHash}, not the reviewed sha256:${header.lineSha256}.`;
  const governing = governingSourceLine(lineAt, line);
  if (governing !== header.line)
    return `the header ${headerAt} is not the SOURCE line that governs ${file}:${line} (${governing === undefined ? 'none does' : `line ${governing} does`}).`;
  if (!bookNames.has(book))
    return `${book} is not a Foundry book (${pinnedFoundrySourcesPath}).`;
  return headerNamesBook(headerText, book, bookNames)
    ? undefined
    : `the header ${headerAt} names "${sourceLongOf(headerText) ?? ''}", not ${book} ("${bookNames.get(book) ?? ''}").`;
}

/** The last SOURCE line (`SOURCELONG:`) before a list's line, which governs it. */
function governingSourceLine(
  lineAt: (line: number) => string | undefined,
  line: number,
) {
  for (let number = line - 1; number > 0; number--)
    if (sourceLongOf(lineAt(number) ?? '') !== undefined) return number;
  return undefined;
}
