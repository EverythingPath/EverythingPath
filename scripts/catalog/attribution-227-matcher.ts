import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { pcgenPin, pins } from './inventory.ts';
import { readObject, readStrings } from './values.ts';
import type { PreviewEntry } from './map.ts';
import { pcgenBookFolders, pcgenBookOfFile } from './pcgen-books.ts';
import { declaredBookCode, isNonEmpty } from './attribution/attribution-227.ts';
import type { Attribution227BookOverride } from './attribution-227-book-overrides.ts';
import {
  attribution227MatchSchema,
  attribution227MatchesSchema,
  compactAttribution227Matches,
  matchesSha256,
  readAttribution227Matches,
  readCommittedMatchesOrRestore,
  type Attribution227Match,
  type Attribution227Matches,
  type BookLineEvidence,
  type ReviewedRecordLine,
} from './attribution/attribution-227-matches.ts';
import {
  classGrantsOf,
  grantingClassOf,
  pcgenListObject,
  pcgenRecordLocator,
  refuseRepeatedClaims,
  reviewedPcgenRecordIdentity,
  type ClassGrants,
  type ReviewedPcgenRecord,
} from './reviewed-pcgen-records.ts';
import {
  bookLineHeader,
  bookLineRecordIdentity,
  bookLineSourceProblem,
  refuseRepeatedBookLines,
  type ReviewedBookLine,
} from './reviewed-book-lines.ts';

/**
 * The #227 scripted match's generator (design `admission-227-design.md` §B,
 * §F slice 3; `attribution/attribution-227-matches.ts` describes the file). Pure
 * functions over the records and pinned lists, so tests run them on published
 * records; `readMatcherInputs` reads the checkouts for the command.
 */

/** The repository files the matcher reads or runs; their hashes bind the file. */
export const matcherInputPaths = [
  // The reviewed book overrides (`attribution-227-book-overrides.ts`).
  'scripts/catalog/attribution-227-book-overrides.json',
  'scripts/catalog/attribution-227-book-overrides.ts',
  'scripts/catalog/attribution-227-matcher.ts',
  'scripts/catalog/pcgen-books.json',
  // A file's book (`pcgenBookOfFile`), which the gate reads too.
  'scripts/catalog/pcgen-books.ts',
  'scripts/catalog/pcgen-notice-books.json',
  'scripts/catalog/reviewed-pcgen-records.json',
  // A list line's object and a PCGen record's locator, which the gate reads too.
  'scripts/catalog/reviewed-pcgen-records.ts',
  // The reviewed book lines, and their source check, which the gate reads too.
  'scripts/catalog/reviewed-book-lines.json',
  'scripts/catalog/reviewed-book-lines.ts',
  // Foundry's book names, which a book-line header's SOURCELONG is read against.
  'tests/fixtures/pinned/pf1/module/registry/sources.mjs',
] as const;
export const matchesPath =
  'scripts/catalog/attribution/attribution-227-matches.json';
/**
 * The frozen stored-assessment evidence a generation reads back from the
 * committed matches file (`frozenStoredBooksOf`), bound by its hash
 * (`frozenStoredSha256`) under this name beside the input files.
 */
export const frozenStoredInput = `${matchesPath}#stored-assessment`;

/** A PCGen object family: the lists a Foundry kind is compared against. */
type PcgenFamily = 'feat' | 'class-ability' | 'equipment' | 'spell' | 'race';

/**
 * The family a Foundry kind matches in. A kind without one (eidolon
 * evolutions and forms, creature types, companion features, traits, buffs)
 * has no PCGen list of the same objects, so it takes no PCGen match.
 */
const familyOfKind: Readonly<Record<string, PcgenFamily>> = {
  feat: 'feat',
  classFeature: 'class-ability',
  item: 'equipment',
  spell: 'spell',
  race: 'race',
  // PCGen lists familiars and animal companions as races.
  familiar: 'race',
  companion: 'race',
};

/** ABILITY categories that hold no class ability. */
const nonClassCategories = new Set([
  'FEAT',
  'Mythic Feat',
  'Internal',
  'Background',
  'Racial Traits',
  'Archetype',
]);
/**
 * Ability lists that hold race and monster abilities, companions' abilities
 * or the Advanced Race Guide's race builder, by PCGen's file naming
 * (`b2_abilities_race.lst`, `apg_abilities_companion.lst`,
 * `arg_abilities_builder.lst`).
 */
const nonClassAbilityFile =
  /_abilities_(?:race|races|companion|builder)(?:_|\.)/;

/** A PCGen list line's family, from its `.pcc` list type, category and file. */
function lineFamily(
  type: string,
  category: string | undefined,
  file: string,
): PcgenFamily | undefined {
  switch (type) {
    case 'ABILITY':
      if (category === 'FEAT') return 'feat';
      if (
        category === undefined ||
        nonClassCategories.has(category) ||
        nonClassAbilityFile.test(posix.basename(file))
      )
        return undefined;
      return 'class-ability';
    case 'EQUIPMENT':
      return 'equipment';
    case 'SPELL':
      return 'spell';
    case 'RACE':
      return 'race';
    default:
      return undefined;
  }
}

/** A name as the match compares it: case, accents, spacing and punctuation dropped. */
export const matchName = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/**
 * A name's words in sorted order, compared as `matchName` compares them: the
 * same words in another order ("Abyssal Bloodrager Bloodline", `KEY:Bloodrager
 * Bloodline ~ Abyssal`) give the same text.
 */
export const wordOrderName = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .sort()
    .join(' ');

/** A PCGen name's trailing parenthetical: "Hubris Subdomain (Glory)". */
const trailingParenthetical = /\s*\([^()]*\)\s*$/;

/**
 * Foundry's trailing tags: an upper-case abbreviation of two to four letters
 * naming a book or class ("(UC)", "(BLO)") or an ability type ("(Su)").
 */
const trailingTag = /\s*\((?:[A-Z]{2,4}|Ex|Su|Sp)\)\s*$/;
/** A record's name, then without its trailing tags. */
export function nameVariants(name: string) {
  const variants = [name];
  let current = name;
  while (trailingTag.test(current)) {
    current = current.replace(trailingTag, '');
    if (current) variants.push(current);
  }
  return [...new Set(variants)];
}

/** A file under the PCGen pin's data directory, by its path there. */
export type PcgenFile = { path: string; text: string };
type PcgenHit = {
  family: PcgenFamily;
  book: string;
  file: string;
  line: number;
  /** The line's column-1 name as `matchName` gives it: the object it names. */
  object: string;
};
type PcgenHits = ReadonlyMap<string, readonly PcgenHit[]>;
/** A class-ability line whose `KEY:` has two or more parts divided by `~`. */
type ClassKeyHit = PcgenHit & {
  /** The KEY's first part, as PCGen states it ("Witch Major Hex"). */
  keyHead: string;
};
/** A line of a list a `.pcc` loads as `DOMAIN`: it has no family. */
type DomainHit = Omit<PcgenHit, 'family'>;
/**
 * A list line that names an object, by its file and KEY
 * (`pcgenRecordLocator`), with the families its list types give it (none when
 * its category is excluded): every such line, so a KEY that names two records
 * is seen before any family.
 */
type KeyedLine = {
  book: string;
  file: string;
  line: number;
  families: readonly PcgenFamily[];
  /** Its `TYPE:`s, such as `CavalierClassFeatures`. */
  types: readonly string[];
  /** The SHA-256 of the line's text. */
  lineSha256: string;
};
/**
 * The lists' lines by each way the match looks a name up: `exact` by the
 * name and `KEY:` (`matchName`), `wordOrder` by the `KEY:`'s words in any
 * order (`wordOrderName`), `withoutParenthetical` by the name with its
 * trailing parenthetical dropped (`matchName`), and `keys` by list file and
 * KEY exactly as PCGen states it (`pcgenRecordLocator`; a line with no `KEY:`
 * by its column-1 name), every line of any category, for a reviewed PCGen
 * record. A name's own words in another order are not read: at the pin they often name another object ("Hex Scar",
 * the Scarred Witch Doctor's, is not Ultimate Magic's Scar hex; "Weapon
 * Focus" is not the warpriest's Focus Weapon), while a KEY's words carry its
 * category ("Bloodrager Bloodline ~ Abyssal"). `classKeys` holds the
 * class-ability lines whose `KEY:` has two or more parts divided by `~`, by
 * the last part (`matchName`), and `domains` the lines of the lists a `.pcc`
 * loads as `DOMAIN`, by the column-1 name (`matchName`), and `masterpieceKeys`
 * the class-ability lines whose `KEY:` is `Masterpiece ~ <last part>`, by
 * the last part as written (`masterpieceKeyName`).
 * `classNames` and
 * `archetypeNames` are the names (`matchName`) that may own a `class-key`
 * first part (`firstPartOwner`): the name on each `CLASS:` line of a list a
 * `.pcc` loads as `CLASS`, trimmed, then a `.MOD` or `.FORGET` suffix dropped
 * (`pcgenClassName`), in any folder; and the column-1 name and the `KEY:`'s
 * last part, the whole KEY where it has no `~`, of each `CATEGORY:Archetype`
 * line of a list with a book ("Psychic Searcher", `KEY:Oracle Archetype ~
 * Psychic Searcher`; `KEY:Hunter Archetype - Urban Hunter`), each part
 * trimmed and an empty one giving no name.
 */
export type PcgenNameIndex = {
  exact: PcgenHits;
  wordOrder: PcgenHits;
  withoutParenthetical: PcgenHits;
  keys: ReadonlyMap<string, readonly KeyedLine[]>;
  classKeys: ReadonlyMap<string, readonly ClassKeyHit[]>;
  domains: ReadonlyMap<string, readonly DomainHit[]>;
  masterpieceKeys: PcgenHits;
  classNames: ReadonlySet<string>;
  archetypeNames: ReadonlySet<string>;
  /**
   * Every list a `.pcc` loads, in any folder, book or none, by its path:
   * its list types and its lines (read on demand), for a reviewed book line.
   */
  lists: ReadonlyMap<string, PcgenList>;
};
/** A list a `.pcc` loads: its list types and its lines, split as the index splits them. */
type PcgenList = {
  /** Its folder's crosswalk book, if it has one. */
  book: string | undefined;
  types: ReadonlySet<string>;
  lines: () => readonly string[];
};

/**
 * The class a list line declares: the text of a `CLASS:` line up to its first
 * tab ("CLASS:Hellknight Signifer", "CLASS:Wizard.MOD"), trimmed, then a
 * `.MOD` or `.FORGET` suffix dropped, then trimmed again; none where nothing
 * is left. A class list's other lines (its level lines, `1`, `2`, …) declare
 * none.
 */
function pcgenClassName(line: string) {
  const [, name] = /^CLASS:([^\t]+)/.exec(line) ?? [];
  const declared = name
    ?.trim()
    .replace(/\.(?:MOD|FORGET)$/, '')
    .trim();
  return declared === '' ? undefined : declared;
}

/** A `.pcc` line's list path, relative to the data directory (`pcc.ts`). */
function listPath(pcc: string, value: string) {
  const path = value.split('|')[0]?.trim() ?? '';
  if (!path.endsWith('.lst')) return undefined;
  if (!path.startsWith('@'))
    return posix.normalize(posix.join(posix.dirname(pcc), path));
  const fromData = path.slice(1).replaceAll('\\', '/').replace(/^\/+/, '');
  const prefix = 'pathfinder/paizo/';
  return fromData.startsWith(prefix)
    ? fromData.slice(prefix.length)
    : undefined;
}

/**
 * Every column-1 name and `KEY:` of the lists the `.pcc` files load, with its
 * family, its book and its line. `.MOD`, `.COPY` and `.FORGET` lines and tag
 * lines (`SOURCELONG:…`) name no object; a list in no crosswalk folder has no
 * book and is skipped, a `DOMAIN` list's too.
 */
export function buildPcgenNameIndex({
  files,
  folders = pcgenBookFolders(),
}: {
  files: readonly PcgenFile[];
  folders?: ReadonlyMap<string, string>;
}): PcgenNameIndex {
  const types = listTypesOf(files);
  const exact = new Map<string, PcgenHit[]>();
  const wordOrder = new Map<string, PcgenHit[]>();
  const withoutParenthetical = new Map<string, PcgenHit[]>();
  const keys = new Map<string, KeyedLine[]>();
  const classKeys = new Map<string, ClassKeyHit[]>();
  const domains = new Map<string, DomainHit[]>();
  const masterpieceKeys = new Map<string, PcgenHit[]>();
  const classNames = new Set<string>();
  const archetypeNames = new Set<string>();
  const addArchetype = (
    object: PcgenListObject,
    listTypes: ReadonlySet<string>,
  ) => {
    if (!listTypes.has('ABILITY') || object.category !== 'Archetype') return;
    archetypeNames.add(matchName(object.name));
    // The KEY's last part, the whole KEY where it has no `~`.
    const last = object.key?.split('~').at(-1)?.trim();
    if (last) archetypeNames.add(matchName(last));
  };
  const add = <Hit extends DomainHit>(
    index: Map<string, Hit[]>,
    key: string,
    hit: Hit,
  ) => {
    if (!key) return;
    const hits = index.get(key) ?? [];
    if (!hits.some((other) => sameHit(other, hit))) hits.push(hit);
    index.set(key, hits);
  };
  const addNamed = (object: PcgenListObject, hit: PcgenHit) => {
    add(exact, matchName(object.name), hit);
    if (object.key) {
      add(exact, matchName(object.key), hit);
      add(wordOrder, wordOrderName(object.key), hit);
    }
    const bare = object.name.replace(trailingParenthetical, '');
    if (bare && bare !== object.name)
      add(withoutParenthetical, matchName(bare), hit);
    const parts =
      hit.family === 'class-ability' ? keyParts(object.key) : undefined;
    if (parts)
      add(classKeys, matchName(parts.last), { ...hit, keyHead: parts.head });
    const masterpiece =
      hit.family === 'class-ability'
        ? masterpieceKeyName(object.key)
        : undefined;
    if (masterpiece !== undefined) add(masterpieceKeys, masterpiece, hit);
  };
  const lists = files
    .filter(({ path }) => path.endsWith('.lst'))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const loaded = new Map<string, PcgenList>();
  for (const { path, text } of lists) {
    const book = pcgenBookOfFile(folders, path);
    const listTypes = types.get(path);
    if (listTypes)
      loaded.set(path, { book, types: listTypes, lines: linesOf(text) });
    if (listTypes?.has('CLASS'))
      for (const line of text.split(/\r\n|\r|\n/)) {
        const name = pcgenClassName(line);
        if (name) classNames.add(matchName(name));
      }
    if (!book || !listTypes) continue;
    text.split(/\r\n|\r|\n/).forEach((line, offset) => {
      const object = pcgenListObject(line);
      if (!object) return;
      const families = new Set<PcgenFamily>();
      for (const type of listTypes) {
        const family = lineFamily(type, object.category, path);
        if (!family) continue;
        families.add(family);
        addNamed(object, {
          family,
          book,
          file: path,
          line: offset + 1,
          object: matchName(object.name),
        });
      }
      addArchetype(object, listTypes);
      if (listTypes.has('DOMAIN'))
        add(domains, matchName(object.name), {
          book,
          file: path,
          line: offset + 1,
          object: matchName(object.name),
        });
      const locator = pcgenRecordLocator({
        file: path,
        key: object.key ?? object.name,
      });
      keys.set(locator, [
        ...(keys.get(locator) ?? []),
        {
          book,
          file: path,
          line: offset + 1,
          families: [...families],
          types: object.types,
          lineSha256: sha256(line),
        },
      ]);
    });
  }
  return {
    exact,
    wordOrder,
    withoutParenthetical,
    keys,
    classKeys,
    domains,
    masterpieceKeys,
    classNames,
    archetypeNames,
    lists: loaded,
  };
}

/** A text's lines, split once when first read. */
function linesOf(text: string) {
  let lines: readonly string[] | undefined;
  return () => (lines ??= text.split(/\r\n|\r|\n/));
}

type PcgenListObject = NonNullable<ReturnType<typeof pcgenListObject>>;

/** A `KEY:`'s first and last parts, when it has two or more divided by `~`. */
function keyParts(key: string | undefined) {
  const parts = key?.split('~').map((part) => part.trim()) ?? [];
  const [head] = parts;
  const last = parts.at(-1);
  return parts.length > 1 && head && last ? { head, last } : undefined;
}

/** The first part and separator of a masterpiece's `KEY:`, as every pinned one writes them. */
const masterpieceKeyHead = 'Masterpiece ~ ';
/**
 * The name a masterpiece's `KEY:` gives: the text after `Masterpiece ~ `,
 * compared as written, when it holds no other `~` and does not begin with
 * whitespace (the separator is one space, whatever the name begins with);
 * `undefined` for any other KEY ("Masterpiece~Stone Face", "Masterpiece  ~
 * Stone Face", "Masterpiece ~  Stone Face", "Bardic Masterpiece ~ Stone
 * Face", "Masterpiece ~ Bard ~ Stone Face").
 */
function masterpieceKeyName(key: string | undefined) {
  if (!key?.startsWith(masterpieceKeyHead)) return undefined;
  const last = key.slice(masterpieceKeyHead.length);
  return last.includes('~') || /^\s/.test(last) ? undefined : last;
}

/** Each list a `.pcc` loads, with the list types it is loaded as. */
function listTypesOf(files: readonly PcgenFile[]) {
  const types = new Map<string, Set<string>>();
  for (const { path, text } of files) {
    if (!path.endsWith('.pcc')) continue;
    for (const line of text.split(/\r\n|\r|\n/)) {
      const [, type, value] = /^([A-Z]+):(.+)$/.exec(line) ?? [];
      const list = type && value ? listPath(path, value) : undefined;
      if (type && list)
        types.set(list, new Set([...(types.get(list) ?? []), type]));
    }
  }
  return types;
}

const sameHit = (a: DomainHit, b: DomainHit) =>
  ('family' in a && 'family' in b ? a.family === b.family : true) &&
  a.file === b.file &&
  a.line === b.line;

/** A record as the matcher reads it: the import's entry, without its own books. */
export type MatcherRecord = Pick<
  PreviewEntry,
  'externalKey' | 'name' | 'detail' | 'unsupported'
>;
/** A class's declared books, by its Foundry name. */
export type ClassBooks = ReadonlyMap<
  string,
  readonly { externalKey: string; name: string; books: readonly string[] }[]
>;
/**
 * A record's frozen stored books: the notices its assessment named and the
 * PCGen line its legal record named, as the committed matches file holds them
 * (`frozenStoredBooksOf`).
 */
export type StoredBooks = ReadonlyMap<string, StoredItem>;
/** One frozen stored-assessment item, without its kind. */
type StoredItem = {
  notices: readonly [string, ...string[]];
  batch: string;
  comparison: { file: string; line: number };
};

/** The classes a Foundry class feature is associated with (`system.associations.classes`). */
function associatedClasses(record: MatcherRecord) {
  return record.unsupported.flatMap(({ field, value }) =>
    field === 'gameContent'
      ? readStrings(readObject(readObject(value).associations).classes)
      : [],
  );
}

/**
 * A record's match, or `undefined` when nothing names a book for it. A class
 * feature also takes its classes' declared books, so a match whose books all
 * differ from its class's lists the class book too and the gate requires
 * every one reviewed (root decision of 2026-11-12, item 3); one whose only
 * book is its class's is held. A checked reviewed book line is read last,
 * only when nothing else names a book (`book-line`).
 */
export function matchRecord(
  record: MatcherRecord,
  {
    index,
    classBooks,
    stored,
    reviewedLine,
    override,
    bookLine,
  }: {
    index: PcgenNameIndex;
    classBooks: ClassBooks;
    stored: StoredBooks;
    /** The line of the record's checked reviewed PCGen record (`reviewed-pcgen-records.json`) with its binding, if any. */
    reviewedLine?: ReviewedLine;
    /** The record's reviewed book override, checked by `checkedBookOverrides`, if any. */
    override?: Attribution227BookOverride;
    /** The line of the record's checked reviewed book line (`reviewed-book-lines.json`) with its binding, if any. */
    bookLine?: BookLine;
  },
): Attribution227Match | undefined {
  const storedBooks = stored.get(record.externalKey);
  const base = {
    externalKey: record.externalKey,
    name: record.name,
    kind: record.detail.kind,
  };
  // Read before the name match.
  if (override) return overriddenMatch(base, override, storedBooks);
  const ordinary = pcgenLookup(record, index);
  const pcgen =
    ordinary.kind === 'none' && !storedBooks
      ? reviewedLookup(ordinary, { reviewedLine, bookLine })
      : ordinary;
  const evidence = [
    ...(pcgen.kind === 'found' ? pcgen.evidence : []),
    ...(storedBooks
      ? [{ kind: 'stored-assessment' as const, ...storedBooks }]
      : []),
  ];
  const classes = classBooksFor(record, classBooks);
  if (isNonEmpty(evidence))
    return { ...base, status: 'matched', evidence, classes };
  if (pcgen.kind === 'ambiguous')
    return {
      ...base,
      status: 'held',
      hold: { kind: 'ambiguous-word-order', candidates: pcgen.candidates },
    };
  return isNonEmpty(classes)
    ? { ...base, status: 'held', hold: { kind: 'association-only', classes } }
    : undefined;
}

/**
 * The lookup of a record nothing else matches: its reviewed PCGen record's
 * line, else its reviewed book line, else none. A reviewed line applies only
 * to a record nothing else matches, a reviewed book line only to one that no
 * reviewed PCGen record matches either.
 */
function reviewedLookup(
  none: PcgenLookup,
  {
    reviewedLine,
    bookLine,
  }: { reviewedLine?: ReviewedLine; bookLine?: BookLine },
): PcgenLookup {
  if (reviewedLine)
    return {
      kind: 'found',
      evidence: [
        { kind: 'pcgen-fallback', rule: 'reviewed-record', ...reviewedLine },
      ],
    };
  if (bookLine)
    return {
      kind: 'found',
      evidence: [{ kind: 'pcgen-fallback', rule: 'book-line', ...bookLine }],
    };
  return none;
}

/**
 * An overridden record's match: the override's books and the frozen stored
 * assessment's (which they include) are its only books, with no PCGen line
 * and no class book.
 */
function overriddenMatch(
  base: { externalKey: string; name: string; kind: string },
  override: Attribution227BookOverride,
  storedBooks: StoredItem | undefined,
): Attribution227Match {
  return {
    ...base,
    status: 'matched',
    evidence: [
      {
        kind: 'reviewed-override',
        books: override.books,
        assessment: override.assessment,
      },
      ...(storedBooks
        ? [{ kind: 'stored-assessment' as const, ...storedBooks }]
        : []),
    ],
    classes: [],
  };
}

type PcgenLine = { book: string; file: string; line: number };
/** A reviewed PCGen record's line with what it is bound to (`ReviewedRecordLine`). */
type ReviewedLine = Omit<ReviewedRecordLine, 'kind' | 'rule'>;
/** A reviewed book line with what it is bound to (`BookLineEvidence`). */
type BookLine = Omit<BookLineEvidence, 'kind' | 'rule'>;
/** What a record's PCGen lookup found. */
type PcgenLookup =
  | { kind: 'none' }
  | {
      kind: 'found';
      evidence: readonly (
        | ({ kind: 'pcgen' } & PcgenLine)
        | ({
            kind: 'pcgen-fallback';
            rule: OrdinaryFallbackRule;
          } & PcgenLine)
        | ReviewedRecordLine
        | BookLineEvidence
      )[];
    }
  /** Its words in another order name two or more objects: none is chosen. */
  | {
      kind: 'ambiguous';
      candidates: readonly [PcgenLine, PcgenLine, ...PcgenLine[]];
    }
  /**
   * Its `class-key` or `masterpiece-key` lines name two or more objects: none
   * is chosen, no later rule or reviewed PCGen record is read, and it is held
   * as without the rule (or matched on its frozen stored assessment alone, as
   * after an ambiguous word order).
   */
  | {
      kind: 'ambiguous-key';
      rule: 'class-key' | 'masterpiece-key';
      candidates: readonly [PcgenLine, PcgenLine, ...PcgenLine[]];
    };
type PcgenFallbackRule =
  | 'reviewed-record'
  | 'word-order'
  | 'without-parenthetical'
  | 'class-key'
  | 'domain-list'
  | 'masterpiece-key'
  | 'book-line';
/** The fallbacks the name lookup itself reads: not a reviewed record's or a book line's. */
type OrdinaryFallbackRule = Exclude<
  PcgenFallbackRule,
  'reviewed-record' | 'book-line'
>;

/**
 * A record's PCGen lines of its family. The exact name or `KEY:` comes first,
 * from the first name variant that has any. Only for a class feature, and
 * only when no variant has one, does the match try a `KEY:` with the same
 * words in another order, and only when no variant has one a PCGen name with
 * its trailing parenthetical dropped (root decision of 2026-11-13, item 1).
 * Only when none of these finds a line, and the word order is not ambiguous,
 * does it try a `KEY:` whose first part the record's class owns, ending in
 * its name (`class-key`, `classKeyLines`), and only when that finds none, for a record named
 * "… Subdomain", a `DOMAIN` list line of the same name (`domain-list`; root
 * decision of 2026-12-05, item 1), and only when that finds none, for a record
 * whose name ends in one parenthetical of performance types, a `KEY:
 * Masterpiece ~ <its name without it>` (`masterpiece-key`,
 * `masterpieceKeyLines`; item 4).
 * The exact lookup gives one line per book (the first in path order), sorted
 * by book; a fallback gives every line it found, sorted by book, file and
 * line. KEYs with the same words can belong to lines naming different
 * objects, so lines naming two or more objects are ambiguous and none is
 * chosen; a dropped parenthetical joins one object's variants ("Hubris
 * Subdomain (Glory)", "(Nobility)").
 */
function pcgenLookup(
  record: MatcherRecord,
  index: PcgenNameIndex,
): PcgenLookup {
  const family = familyOfKind[record.detail.kind];
  if (!family) return { kind: 'none' };
  const variants = nameVariants(record.name);
  const lookup = (hits: PcgenHits, key: (name: string) => string) =>
    variants
      .map((name) =>
        (hits.get(key(name)) ?? []).filter((hit) => hit.family === family),
      )
      .find((found) => found.length) ?? [];
  const exact = lookup(index.exact, matchName);
  if (exact.length)
    return {
      kind: 'found',
      evidence: oneLinePerBook(exact).map((hit) => ({
        kind: 'pcgen',
        ...hit,
      })),
    };
  if (record.detail.kind !== 'classFeature') return { kind: 'none' };
  const reordered = lookup(index.wordOrder, wordOrderName);
  if (new Set(reordered.map(({ object }) => object)).size > 1) {
    const [first, second, ...rest] = sortedLines(reordered);
    if (first && second)
      return { kind: 'ambiguous', candidates: [first, second, ...rest] };
  }
  if (reordered.length) return fallbackFound('word-order', reordered);
  const bare = lookup(index.withoutParenthetical, matchName);
  if (bare.length) return fallbackFound('without-parenthetical', bare);
  return classKeyDomainListOrMasterpieceKey(record, index, variants);
}

/** Lines that name two or more objects, as an ambiguous lookup; else `undefined`. */
function ambiguousKey(
  rule: 'class-key' | 'masterpiece-key',
  hits: readonly PcgenHit[],
): PcgenLookup | undefined {
  if (new Set(hits.map(({ object }) => object)).size < 2) return undefined;
  const [first, second, ...rest] = sortedLines(hits);
  return first && second
    ? { kind: 'ambiguous-key', rule, candidates: [first, second, ...rest] }
    : undefined;
}

/** Every line a fallback found, recorded with its rule. */
const fallbackFound = (
  rule: OrdinaryFallbackRule,
  hits: readonly DomainHit[],
): PcgenLookup => ({
  kind: 'found',
  evidence: sortedLines(hits).map((hit) => ({
    kind: 'pcgen-fallback',
    rule,
    ...hit,
  })),
});

/**
 * A class feature's `class-key` lines (`classKeyLines`), or when it has none
 * and its name ends in the separate word "Subdomain", its `domain-list`
 * lines: the lines of the `DOMAIN` lists whose column-1 name is its name
 * (`matchName`), or when it has none of those, its `masterpiece-key` lines
 * (`masterpieceKeyLines`). When the `class-key` or `masterpiece-key` lines
 * name two or more objects, none is chosen and nothing later is read
 * (`ambiguous-key`).
 */
function classKeyDomainListOrMasterpieceKey(
  record: MatcherRecord,
  index: PcgenNameIndex,
  variants: readonly string[],
): PcgenLookup {
  const keyed = classKeyLines(record, index, variants);
  const ambiguous = ambiguousKey('class-key', keyed);
  if (ambiguous) return ambiguous;
  if (keyed.length) return fallbackFound('class-key', keyed);
  // Read before `matchName` drops the space: "CooperationSubdomain" is not read.
  const domain = /(?:^|\s)Subdomain$/.test(record.name.trim())
    ? (index.domains.get(matchName(record.name)) ?? [])
    : [];
  if (domain.length) return fallbackFound('domain-list', domain);
  const masterpieces = masterpieceKeyLines(record, index);
  return (
    ambiguousKey('masterpiece-key', masterpieces) ??
    (masterpieces.length
      ? fallbackFound('masterpiece-key', masterpieces)
      : { kind: 'none' })
  );
}

/**
 * The words a masterpiece's trailing parenthetical lists, exactly as the
 * pinned Foundry names of the held Bard masterpieces spell them: the nine
 * Perform types and Foundry's "Precussion", "Strings" and "Wing".
 */
const performanceTypes = [
  'Act',
  'Comedy',
  'Dance',
  'Keyboard',
  'Oratory',
  'Percussion',
  'Precussion',
  'Sing',
  'String',
  'Strings',
  'Wind',
  'Wing',
].join('|');
/**
 * A name that ends in one parenthetical of performance types, each written
 * as the table spells it and separated by a comma and one space, after one
 * space: "Stone Face (Comedy, Oratory)". The name before it has no
 * parenthesis and neither begins nor ends with whitespace.
 */
const masterpieceName = new RegExp(
  `^(?!\\s)([^()]*[^()\\s]) \\((?:${performanceTypes})(?:, (?:${performanceTypes}))*\\)$`,
);

/**
 * The class-ability lines whose `KEY:` is `Masterpiece ~ <the record's name
 * without its parenthetical>` (`masterpieceKeys`), character for character:
 * none for a record whose name does not end in a parenthetical of
 * performance types (`masterpieceName`), and none for a KEY that spells the
 * name otherwise ("Pallavi of Nirvanas Blossoming").
 */
function masterpieceKeyLines(record: MatcherRecord, index: PcgenNameIndex) {
  const [, name] = masterpieceName.exec(record.name) ?? [];
  return name === undefined ? [] : (index.masterpieceKeys.get(name) ?? []);
}

/**
 * The owner of a `KEY:`'s first part: the longest name that is the whole first
 * part, or its leading words up to a space, compared as `matchName` compares
 * names ("Hellknight Signifer ~ …" is the Hellknight Signifer's, not the
 * Hellknight's; "Psychic Searcher Trick ~ …" the Archetype Psychic
 * Searcher's). `undefined` when no name begins it ("Fighter's Finesse ~ …").
 */
function firstPartOwner(firstPart: string, isName: (name: string) => boolean) {
  const words = firstPart.trim().split(/\s+/);
  return words
    .map((_, dropped) =>
      matchName(words.slice(0, words.length - dropped).join(' ')),
    )
    .find((name) => name !== '' && isName(name));
}

/**
 * The class-ability lines whose `KEY:` last part is one of the record's name
 * variants, compared whole as `matchName` compares names, and whose first
 * part's owner (`firstPartOwner`, among the index's class and Archetype names
 * and the record's classes) is a class the record is associated with and not
 * also an Archetype's name ("Oracle ~ Time Mystery", "Witch Major Hex ~ Cook
 * People"). Another class's name, an Archetype's, or a name that is both the
 * record's class and an Archetype's ("Evangelist ~ …"), alone or followed by
 * more words, is not read; nor is a first part no name begins.
 */
function classKeyLines(
  record: MatcherRecord,
  index: PcgenNameIndex,
  variants: readonly string[],
) {
  const classes = new Set(associatedClasses(record).map(matchName));
  classes.delete('');
  const isName = (name: string) =>
    classes.has(name) ||
    index.classNames.has(name) ||
    index.archetypeNames.has(name);
  const underClass = ({ keyHead }: ClassKeyHit) => {
    const owner = firstPartOwner(keyHead, isName);
    return (
      owner !== undefined &&
      classes.has(owner) &&
      !index.archetypeNames.has(owner)
    );
  };
  const hits = [...new Set(variants.map(matchName))].flatMap(
    (name) => index.classKeys.get(name) ?? [],
  );
  return hits.filter(
    (hit, position) =>
      underClass(hit) &&
      hits.findIndex((other) => sameHit(other, hit)) === position,
  );
}

/** One line per book, the first in path order, sorted by book. */
function oneLinePerBook(hits: readonly PcgenHit[]): PcgenLine[] {
  return [...new Set(hits.map(({ book }) => book))].sort().flatMap((book) => {
    const hit = hits.find((item) => item.book === book);
    return hit ? [{ book, file: hit.file, line: hit.line }] : [];
  });
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** Every line, sorted by book, file and line. */
function sortedLines(hits: readonly DomainHit[]): PcgenLine[] {
  return hits
    .map(({ book, file, line }) => ({ book, file, line }))
    .sort(
      (a, b) =>
        byText(a.book, b.book) || byText(a.file, b.file) || a.line - b.line,
    );
}

/** A class feature's classes that declare books; any other record has none. */
function classBooksFor(record: MatcherRecord, classBooks: ClassBooks) {
  if (record.detail.kind !== 'classFeature') return [];
  return [...new Set(associatedClasses(record))]
    .sort()
    .flatMap((name) => classBooks.get(name) ?? [])
    .flatMap(({ books, ...rest }) =>
      isNonEmpty(books) ? [{ ...rest, books }] : [],
    );
}

/** The class books the records declare: each class entry's books, by its name. */
export function classBooksOf(entries: readonly PreviewEntry[]): ClassBooks {
  const byName = new Map<
    string,
    { externalKey: string; name: string; books: string[] }[]
  >();
  for (const entry of entries) {
    if (entry.detail.kind !== 'class') continue;
    const books = [
      ...new Set(entry.sources.map(({ book }) => declaredBookCode(book))),
    ].sort();
    byName.set(entry.name, [
      ...(byName.get(entry.name) ?? []),
      { externalKey: entry.externalKey, name: entry.name, books },
    ]);
  }
  for (const classes of byName.values())
    classes.sort((a, b) => (a.externalKey < b.externalKey ? -1 : 1));
  return byName;
}

/**
 * The frozen stored-assessment evidence of a matches document, by key: what
 * a generation carries forward (pbl-match-freeze). The assessments and legal
 * records it was first derived from are not read.
 */
export function frozenStoredBooksOf(
  document: Pick<Attribution227Matches, 'matches'>,
): StoredBooks {
  const stored = new Map<string, StoredItem>();
  for (const match of document.matches)
    if (match.status === 'matched')
      for (const item of match.evidence)
        if (item.kind === 'stored-assessment') {
          if (stored.has(match.externalKey))
            throw new Error(
              `${match.externalKey} has two stored-assessment items; a match names one.`,
            );
          const { notices, batch, comparison } = item;
          stored.set(match.externalKey, { notices, batch, comparison });
        }
  return stored;
}

/** The hash a matches file binds its frozen stored-assessment evidence by (`frozenStoredInput`). */
export const frozenStoredSha256 = (stored: StoredBooks) =>
  sha256(
    JSON.stringify(
      [...stored].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    ),
  );

/**
 * The frozen stored books of a matches document, checked first against the
 * digest the document records for them (`binding.inputs[frozenStoredInput]`):
 * an item edited by hand or by a merge is refused, never carried forward,
 * since no generation can restore it (fix r2).
 */
export function verifiedFrozenStoredBooks(
  document: Pick<Attribution227Matches, 'matches' | 'binding'>,
): StoredBooks {
  const stored = frozenStoredBooksOf(document);
  const recorded = document.binding.inputs[frozenStoredInput];
  const actual = frozenStoredSha256(stored);
  if (recorded !== actual)
    throw new Error(
      `its frozen stored-assessment evidence hashes to sha256:${actual}, not the ${recorded ? `sha256:${recorded}` : 'digest'} its binding records (binding.inputs["${frozenStoredInput}"]): an item was edited by hand or by a merge.`,
    );
  return stored;
}

/**
 * The verified frozen stored books of the committed matches file at `root`
 * (`verifiedFrozenStoredBooks`): the command's one read of its frozen input,
 * so a failure of it (the file at `root` unreadable or not JSON, a row or
 * item that fails to decode, a dropped row, a duplicated or edited item) ends
 * with the restore guidance (`readCommittedMatchesOrRestore`). The executing
 * checkout's own file, when it is not valid JSON or is missing, fails earlier,
 * as the modules load.
 */
export async function readFrozenStoredBooks(root: string) {
  const text = await readFile(join(root, matchesPath), 'utf8').catch(
    (error: unknown) => error,
  );
  return readCommittedMatchesOrRestore(matchesPath, () => {
    if (typeof text !== 'string') throw text;
    return verifiedFrozenStoredBooks(
      readAttribution227Matches(JSON.parse(text)),
    );
  });
}

const sha256 = (text: string | Buffer) =>
  createHash('sha256').update(text).digest('hex');

/**
 * The lines of the checked reviewed PCGen records, by key. Every record,
 * drafted or checked, must still fit its Foundry record, or the generation is
 * refused naming each misfit: a record that declares no book has the key, its
 * name is exactly the record's upstream name, its imported description has
 * the reviewed hash, nothing else matches it (no
 * exact line, word-order or parenthetical fallback, ambiguous word order or
 * stored assessment: else the record is stale, and it can never replace or
 * join a matched entry's books), its file has exactly one line keyed
 * exactly as the record states the key, in any category (no name, tag or
 * word-order reading), that line is of the record's family, and for a class
 * feature that KEY names one of the record's classes (`<class> ~ …`).
 */
function reviewedPcgenLines({
  records,
  reviewedRecords,
  index,
  stored,
  grants,
  overridden,
}: {
  records: readonly (MatcherRecord & Pick<PreviewEntry, 'description'>)[];
  reviewedRecords: readonly ReviewedPcgenRecord[];
  index: PcgenNameIndex;
  stored: StoredBooks;
  grants: ClassGrants;
  /** The keys a reviewed book override names. */
  overridden: ReadonlySet<string>;
}): ReadonlyMap<string, ReviewedLine> {
  refuseRepeatedClaims(reviewedRecords);
  const byKey = new Map(records.map((record) => [record.externalKey, record]));
  const lines = new Map<string, ReviewedLine>();
  const problems = reviewedRecords.flatMap((reviewed) => {
    const record = byKey.get(reviewed.externalKey);
    const fit = !record
      ? refused('no record that declares no book has this key.')
      : overridden.has(record.externalKey)
        ? refused(
            'a reviewed book override names its books; a reviewed PCGen record applies only to a record with no match, so this one is stale.',
          )
        : reviewedRecordFit(reviewed, record, { index, stored, grants });
    if (fit.kind === 'refused')
      return [`${reviewed.externalKey}: ${fit.problem}`];
    if (reviewed.status === 'checked')
      lines.set(reviewed.externalKey, {
        ...fit.line,
        key: reviewed.pcgen.key,
        record: reviewedPcgenRecordIdentity(reviewed),
      });
    return [];
  });
  if (problems.length)
    throw new Error(
      `Reviewed PCGen records (reviewed-pcgen-records.json) refused:\n${problems.map((problem) => `- ${problem}`).join('\n')}`,
    );
  return lines;
}

/** A reviewed PCGen record's fit: its one line, or why it is refused. */
type ReviewedRecordFit =
  | { kind: 'fits'; line: PcgenLine & { lineSha256: string } }
  | { kind: 'refused'; problem: string };
const refused = (problem: string): ReviewedRecordFit => ({
  kind: 'refused',
  problem,
});

/**
 * Why a reviewed PCGen record no longer fits its Foundry record (its name,
 * its body, or a match it now has by the ordinary rules), or else its line.
 */
function reviewedRecordFit(
  { upstreamName, descriptionSha256, pcgen }: ReviewedPcgenRecord,
  record: MatcherRecord & Pick<PreviewEntry, 'description'>,
  {
    index,
    stored,
    grants,
  }: { index: PcgenNameIndex; stored: StoredBooks; grants: ClassGrants },
): ReviewedRecordFit {
  if (record.name !== upstreamName)
    return refused(
      `the record is named "${record.name}", not "${upstreamName}".`,
    );
  const body = sha256(record.description);
  if (body !== descriptionSha256)
    return refused(
      `its description is sha256:${body}, not the reviewed sha256:${descriptionSha256}; the record is stale until it is reviewed again.`,
    );
  const matched = ordinaryMatch(record, index, stored);
  if (matched)
    return refused(
      `${matched}; a reviewed PCGen record applies only to a record with no match, so this one is stale.`,
    );
  return reviewedPcgenLine(pcgen, record, {
    index,
    granting: grants.get(record.externalKey) ?? [],
  });
}

/**
 * The one line a reviewed PCGen record names: its file's only line keyed
 * exactly as stated, counted over every category before its family is read,
 * which is of the record's family. For a class feature, a row of a class
 * grants the Foundry record (its class associations are not a grant), and
 * the line is that class's feature: its KEY is `<class> ~ …` and its `TYPE:`
 * is `<class>ClassFeatures`, as PCGen gives a class's features.
 */
function reviewedPcgenLine(
  pcgen: ReviewedPcgenRecord['pcgen'],
  record: MatcherRecord,
  { index, granting }: { index: PcgenNameIndex; granting: readonly string[] },
): ReviewedRecordFit {
  const family = familyOfKind[record.detail.kind];
  const lines = index.keys.get(pcgenRecordLocator(pcgen)) ?? [];
  const [hit, ...more] = lines;
  if (!hit) return refused(`${pcgen.file} has no line keyed "${pcgen.key}".`);
  if (more.length)
    return refused(
      `${pcgen.file} has ${lines.length} lines keyed "${pcgen.key}" (${lines.map(({ line }) => line).join(', ')}); a reviewed PCGen record names one.`,
    );
  const at = `${pcgen.file}:${hit.line} keyed "${pcgen.key}"`;
  if (!family || !hit.families.includes(family))
    return refused(`${at} is not a ${family ?? 'PCGen'} line.`);
  const line = {
    book: hit.book,
    file: hit.file,
    line: hit.line,
    lineSha256: hit.lineSha256,
  };
  return record.detail.kind === 'classFeature'
    ? classFeatureFit({ pcgen, record, granting, hit: { ...hit, at }, line })
    : { kind: 'fits', line };
}

/**
 * A class feature's reviewed line fits only as the feature of a class whose
 * row grants it: its KEY `<class> ~ …`, its `TYPE:` `<class>ClassFeatures`.
 */
function classFeatureFit({
  pcgen,
  record,
  granting,
  hit,
  line,
}: {
  pcgen: ReviewedPcgenRecord['pcgen'];
  record: MatcherRecord;
  granting: readonly string[];
  hit: KeyedLine & { at: string };
  line: PcgenLine & { lineSha256: string };
}): ReviewedRecordFit {
  const { at } = hit;
  if (!granting.length)
    return refused(
      `no class row grants it (its class associations, ${list([...new Set(associatedClasses(record))].sort())}, are not grants).`,
    );
  const owner = grantingClassOf(granting, pcgen.key);
  if (owner === undefined)
    return refused(
      `its PCGen key "${pcgen.key}" is not a feature of a class whose row grants it (${list(granting)}).`,
    );
  const type = `${owner.replaceAll(' ', '')}ClassFeatures`;
  if (!hit.types.includes(type)) return refused(`${at} is not typed ${type}.`);
  return { kind: 'fits', line };
}
const list = (items: readonly string[]) => items.join(', ') || 'none';

/** What matches a record without a reviewed PCGen record, if anything. */
function ordinaryMatch(
  record: MatcherRecord,
  index: PcgenNameIndex,
  stored: StoredBooks,
) {
  const lines = (found: readonly PcgenLine[]) =>
    list(found.map(({ file, line }) => `${file}:${line}`));
  const pcgen = pcgenLookup(record, index);
  if (pcgen.kind === 'found') {
    const [first] = pcgen.evidence;
    const rule = first?.kind === 'pcgen-fallback' ? first.rule : 'exact';
    return `its own name matches PCGen (${rule}: ${lines(pcgen.evidence)})`;
  }
  if (pcgen.kind === 'ambiguous')
    return `its own name matches PCGen (ambiguous word order: ${lines(pcgen.candidates)})`;
  if (pcgen.kind === 'ambiguous-key')
    return `its own name matches PCGen (ambiguous ${pcgen.rule}: ${lines(pcgen.candidates)})`;
  const storedBooks = stored.get(record.externalKey);
  return storedBooks
    ? `its stored assessment names its books (${storedBooks.batch})`
    : undefined;
}

/** The reviewed book lines a generation reads, with Foundry's book names their headers are read against. */
export type BookLineInput = {
  /** The reviewed book lines (`reviewed-book-lines.json`). */
  records: readonly ReviewedBookLine[];
  /** Foundry's book names, by code (`foundryBookNamesOf`, the pinned store's `sources.mjs`). */
  bookNames: ReadonlyMap<string, string>;
};

/**
 * The lines of the checked reviewed book lines, by key. Every record,
 * drafted or checked, must still fit, or the generation is refused naming
 * each misfit: a record the match reads (one that declares no book and has
 * no attribution owner) has the key; no reviewed book override and no
 * reviewed PCGen record names it; its name is exactly the upstream name and
 * its description has the reviewed hash; nothing else matches it (no
 * ordinary line, ambiguous lookup or stored assessment); its list is one a
 * `.pcc` loads, its line is of the record's family, and the line, the book
 * and the header are what the list holds (`bookLineSourceProblem`). No class
 * row need grant a class feature: the record is reviewed for its one entry.
 */
function reviewedBookLines({
  records,
  bookLines: { records: bookLines, bookNames },
  index,
  stored,
  overridden,
  reviewedKeys,
}: {
  records: readonly (MatcherRecord & Pick<PreviewEntry, 'description'>)[];
  bookLines: BookLineInput;
  index: PcgenNameIndex;
  stored: StoredBooks;
  /** The keys a reviewed book override names. */
  overridden: ReadonlySet<string>;
  /** The keys a reviewed PCGen record names, drafted or checked. */
  reviewedKeys: ReadonlySet<string>;
}): ReadonlyMap<string, BookLine> {
  refuseRepeatedBookLines(bookLines);
  const byKey = new Map(records.map((record) => [record.externalKey, record]));
  const lines = new Map<string, BookLine>();
  const problems = bookLines.flatMap((bookLine) => {
    const record = byKey.get(bookLine.externalKey);
    const problem = !record
      ? 'no record that declares no book has this key, so the match reads none.'
      : bookLineMisfit(bookLine, record, {
          index,
          stored,
          bookNames,
          overridden: overridden.has(record.externalKey),
          reviewed: reviewedKeys.has(record.externalKey),
        });
    if (problem) return [`${bookLine.externalKey}: ${problem}`];
    if (bookLine.status === 'checked')
      lines.set(bookLine.externalKey, {
        book: bookLine.book,
        file: bookLine.pcgen.file,
        line: bookLine.pcgen.line,
        key: bookLine.pcgen.key,
        lineSha256: bookLine.pcgen.lineSha256,
        record: bookLineRecordIdentity(bookLine),
      });
    return [];
  });
  if (problems.length)
    throw new Error(
      `Reviewed book lines (reviewed-book-lines.json) refused:\n${problems.map((problem) => `- ${problem}`).join('\n')}`,
    );
  return lines;
}

type BookLineContext = {
  index: PcgenNameIndex;
  stored: StoredBooks;
  bookNames: ReadonlyMap<string, string>;
  overridden: boolean;
  reviewed: boolean;
};

/** Why a reviewed book line no longer fits its Foundry record or its PCGen list, if it doesn't. */
function bookLineMisfit(
  bookLine: ReviewedBookLine,
  record: MatcherRecord & Pick<PreviewEntry, 'description'>,
  context: BookLineContext,
) {
  return (
    bookLineRecordMisfit(bookLine, record, context) ??
    bookLineListMisfit(bookLine, record, context)
  );
}

/**
 * Why a reviewed book line no longer fits its Foundry record, if it doesn't:
 * an override or a reviewed PCGen record names the record, its name or
 * description changed, or an ordinary rule now matches it.
 */
function bookLineRecordMisfit(
  bookLine: ReviewedBookLine,
  record: MatcherRecord & Pick<PreviewEntry, 'description'>,
  { index, stored, overridden, reviewed }: BookLineContext,
) {
  const stale =
    'a book line applies only to a record with no match, so this one is stale.';
  if (overridden) return `a reviewed book override names its books; ${stale}`;
  if (reviewed)
    return `a reviewed PCGen record (reviewed-pcgen-records.json) names it; ${stale}`;
  if (record.name !== bookLine.upstreamName)
    return `the record is named "${record.name}", not "${bookLine.upstreamName}".`;
  const body = sha256(record.description);
  if (body !== bookLine.descriptionSha256)
    return `its description is sha256:${body}, not the reviewed sha256:${bookLine.descriptionSha256}; the record is stale until it is reviewed again.`;
  const matched = ordinaryMatch(record, index, stored);
  return matched ? `${matched}; ${stale}` : undefined;
}

/**
 * Why a reviewed book line no longer fits its PCGen list, if it doesn't: no
 * `.pcc` loads the list, its line is not of the record's family, or its line,
 * book or header is not the list's (`bookLineSourceProblem`).
 */
function bookLineListMisfit(
  bookLine: ReviewedBookLine,
  record: MatcherRecord,
  { index, bookNames }: BookLineContext,
) {
  const { file, line } = bookLine.pcgen;
  const list = index.lists.get(file);
  if (!list) return `${file} is no list a .pcc loads.`;
  const family = familyOfKind[record.detail.kind];
  const object = pcgenListObject(list.lines()[line - 1] ?? '');
  const families = [...list.types].map((type) =>
    lineFamily(type, object?.category, file),
  );
  if (object && (!family || !families.includes(family)))
    return `${file}:${line} is not a ${family ?? 'PCGen'} line.`;
  return bookLineSourceProblem(
    { ...bookLine, header: bookLineHeader(bookLine) },
    {
      lineAt: (number) => list.lines()[number - 1],
      crosswalkBook: list.book,
      bookNames,
    },
  );
}

/**
 * The reviewed book overrides by key, each checked against the records, or
 * a refusal naming every problem: an override's key must be a record the
 * match reads (one that declares no book and has no attribution owner), and
 * its books must include the record's frozen stored assessment's, so the
 * record keeps every book a stored assessment established and has exactly
 * the override's. The register is no input of this check, of the match or of
 * its binding, so a valid notice edit never stales the match: that each book
 * resolves to a Section 15 Registry record is a suite test over the committed
 * files (`attribution-227-book-overrides.test.ts`).
 */
export function checkedBookOverrides({
  overrides,
  entries,
  stored,
}: {
  overrides: readonly Attribution227BookOverride[];
  entries: readonly PreviewEntry[];
  stored: StoredBooks;
}): ReadonlyMap<string, Attribution227BookOverride> {
  const byKey = new Map(entries.map((entry) => [entry.externalKey, entry]));
  const checked = new Map<string, Attribution227BookOverride>();
  const problems = overrides.flatMap((override) => {
    const key = override.externalKey;
    if (checked.has(key)) return [`${key}: listed twice.`];
    checked.set(key, override);
    const entry = byKey.get(key);
    if (!entry)
      return [
        `${key}: no imported record has this key, so the match reads none.`,
      ];
    if (entry.sources.length)
      return [
        `${key}: it declares its own book (${[...new Set(entry.sources.map(({ book }) => declaredBookCode(book)))].sort().join(', ')}), so the match does not read it.`,
      ];
    if (entry.attributionFrom)
      return [
        `${key}: it takes its attribution owner ${entry.attributionFrom}'s books, so the match does not read it.`,
      ];
    const lost = (stored.get(key)?.notices ?? []).filter(
      (code) => !override.books.includes(code),
    );
    return lost.length
      ? [
          `${key}: its frozen stored assessment names ${lost.join(', ')}, which the override leaves out.`,
        ]
      : [];
  });
  if (problems.length)
    throw new Error(
      `Reviewed book overrides (attribution-227-book-overrides.json) refused:\n${problems.map((problem) => `- ${problem}`).join('\n')}`,
    );
  return checked;
}

/**
 * The frozen stored-assessment items a generation would drop or alter: each
 * must stay, exactly, in its record's match (pbl-match-freeze).
 */
export function frozenStoredLosses(
  stored: StoredBooks,
  matches: readonly Attribution227Match[],
) {
  const fresh = frozenStoredBooksOf({ matches });
  return [...stored].flatMap(([key, item]) => {
    const found = fresh.get(key);
    if (!found)
      return [
        `${key}: its frozen stored assessment (${item.batch}) would be dropped.`,
      ];
    return JSON.stringify(found) === JSON.stringify(item)
      ? []
      : [
          `${key}: its frozen stored assessment (${item.batch}) would be altered.`,
        ];
  });
}

/**
 * The matches of the records that declare no book (an entry with an
 * attribution owner is matched as its owner), sorted by key, with their
 * binding. A reviewed book override gives its record its books before the
 * name match; a checked reviewed PCGen record gives its one record its one
 * line, and a checked reviewed book line, read last, its one line and book.
 * Refused when a frozen stored-assessment item would be dropped or
 * altered.
 */
export function buildAttribution227Matches({
  entries,
  index,
  stored,
  reviewedRecords,
  bookOverrides,
  bookLines = { records: [], bookNames: new Map() },
  inputs,
}: {
  entries: readonly PreviewEntry[];
  index: PcgenNameIndex;
  /** The frozen stored-assessment evidence (`frozenStoredBooksOf`). */
  stored: StoredBooks;
  /** The reviewed PCGen records (`reviewed-pcgen-records.json`). */
  reviewedRecords: readonly ReviewedPcgenRecord[];
  /** The reviewed book overrides (`attribution-227-book-overrides.json`); none by default. */
  bookOverrides?: readonly Attribution227BookOverride[];
  /** The reviewed book lines (`reviewed-book-lines.json`); none by default. */
  bookLines?: BookLineInput;
  inputs: Readonly<Record<string, string>>;
}): Attribution227Matches {
  const classBooks = classBooksOf(entries);
  const records = entries.filter(
    ({ sources, attributionFrom }) => !sources.length && !attributionFrom,
  );
  const overrides = bookOverrides
    ? checkedBookOverrides({ overrides: bookOverrides, entries, stored })
    : new Map<string, Attribution227BookOverride>();
  const reviewedLines = reviewedPcgenLines({
    records,
    reviewedRecords,
    index,
    stored,
    grants: classGrantsOf(entries),
    overridden: new Set(overrides.keys()),
  });
  const checkedBookLines = reviewedBookLines({
    records,
    bookLines,
    index,
    stored,
    overridden: new Set(overrides.keys()),
    reviewedKeys: new Set(
      reviewedRecords.map(({ externalKey }) => externalKey),
    ),
  });
  const found = records
    .flatMap(
      (entry) =>
        matchRecord(entry, {
          index,
          classBooks,
          stored,
          reviewedLine: reviewedLines.get(entry.externalKey),
          override: overrides.get(entry.externalKey),
          bookLine: checkedBookLines.get(entry.externalKey),
        }) ?? [],
    )
    .sort((a, b) => (a.externalKey < b.externalKey ? -1 : 1));
  // Hashed as the gate reads them: parsed, each field in its schema's order.
  const matches = attribution227MatchSchema.array().parse(found);
  const losses = frozenStoredLosses(stored, matches);
  if (losses.length)
    throw new Error(
      `The generation would lose frozen stored-assessment evidence (pbl-match-freeze):\n${losses.map((problem) => `- ${problem}`).join('\n')}`,
    );
  return attribution227MatchesSchema.parse({
    version: 2,
    command: 'pnpm -s catalog:attribution-227-matches --write',
    binding: {
      upstream: Object.entries(pins).map(([repository, { commit }]) => ({
        repository,
        commit,
      })),
      pcgen: { commit: pcgenPin.commit, directory: pcgenPin.directory },
      inputs,
      matchesSha256: matchesSha256(matches),
    },
    matches,
  });
}

/**
 * The file's text: the stored form (`compactAttribution227Matches`), its
 * header and shared records indented, each match on one line.
 */
export function serializeAttribution227Matches(
  document: Attribution227Matches,
) {
  const { matches, ...header } = compactAttribution227Matches(document);
  const head = JSON.stringify({ ...header, matches: [] }, null, 2);
  if (!matches.length) return `${head}\n`;
  const lines = matches.map((match) => `    ${JSON.stringify(match)}`);
  return `${head.replace(/"matches": \[\]\n}$/, `"matches": [\n${lines.join(',\n')}\n  ]\n}`)}\n`;
}

/**
 * The keys whose committed (expanded) match differs from a fresh one, or that
 * only one of them lists: `--check` compares them record for record.
 */
export function matchesDifferences(
  committed: readonly Attribution227Match[],
  fresh: readonly Attribution227Match[],
) {
  const byKey = (matches: readonly Attribution227Match[]) =>
    new Map(matches.map((match) => [match.externalKey, JSON.stringify(match)]));
  const before = byKey(committed);
  const after = byKey(fresh);
  return [...new Set([...before.keys(), ...after.keys()])]
    .sort()
    .flatMap((key) => {
      const [old, current] = [before.get(key), after.get(key)];
      if (old === current) return [];
      if (old === undefined)
        return [`${key}: only a fresh generation lists it.`];
      if (current === undefined)
        return [`${key}: only the committed file lists it.`];
      return [`${key}: its committed match differs from a fresh one.`];
    });
}

/**
 * sha256 of each matcher input under `root`, and of the frozen
 * stored-assessment evidence its committed matches file holds
 * (`frozenStoredInput`).
 */
export async function readMatcherInputHashes(
  root: string,
): Promise<Record<string, string>> {
  const hashes: Record<string, string> = {};
  for (const path of matcherInputPaths)
    hashes[path] = sha256(await readFile(join(root, path)));
  hashes[frozenStoredInput] = frozenStoredSha256(
    await readFrozenStoredBooks(root),
  );
  return hashes;
}

/**
 * Why a committed matches file no longer describes its pinned inputs: a hand
 * edit (its `matchesSha256`), a changed pin, or a changed matcher input or
 * frozen stored-assessment evidence. `--check` adds the comparison with a
 * fresh generation.
 */
export function attribution227MatchesDrift({
  document,
  inputs,
}: {
  document: Attribution227Matches;
  inputs: Readonly<Record<string, string>>;
}) {
  return [
    ...(matchesSha256(document.matches) === document.binding.matchesSha256
      ? []
      : ['matches drifted from binding.matchesSha256 (edited by hand?).']),
    ...pinDrift(document),
    ...[
      ...new Set([
        ...Object.keys(document.binding.inputs),
        ...Object.keys(inputs),
      ]),
    ]
      .sort()
      .filter((path) => document.binding.inputs[path] !== inputs[path])
      .map((path) => `input ${path} changed.`),
  ];
}

/** The pins the file binds that moved (`inventory.ts`). */
function pinDrift(document: Attribution227Matches) {
  const problems = Object.entries(pins).flatMap(([repository, pin]) => {
    const bound = document.binding.upstream.find(
      (item) => item.repository === repository,
    );
    return bound?.commit === pin.commit
      ? []
      : [
          `upstream ${repository} pin changed: ${bound?.commit ?? 'none'} → ${pin.commit}.`,
        ];
  });
  if (
    document.binding.pcgen.commit !== pcgenPin.commit ||
    document.binding.pcgen.directory !== pcgenPin.directory
  )
    problems.push('PCGen pin changed.');
  return problems;
}

/** Every `.pcc` and `.lst` file under the PCGen pin's data directory. */
export async function readPcgenFiles(dataPath: string) {
  const files: PcgenFile[] = [];
  async function walk(directory: string) {
    for (const item of (
      await readdir(join(dataPath, directory), { withFileTypes: true })
    ).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = directory ? `${directory}/${item.name}` : item.name;
      if (item.isDirectory()) await walk(path);
      else if (/\.(?:pcc|lst)$/.test(item.name))
        files.push({
          path,
          text: await readFile(join(dataPath, path), 'utf8'),
        });
    }
  }
  await walk('');
  return files;
}
