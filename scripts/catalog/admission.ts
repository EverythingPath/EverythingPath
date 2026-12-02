import { createHash } from 'node:crypto';
import type { importCatalog } from './import.ts';
import type { PreviewEntry } from './map.ts';
import {
  type RetainedUse,
  type RetainedException,
  type Section15Registry,
} from '../../src/lib/catalog/admission-schema.ts';
import {
  createNoticeIndex,
  resolveNotice,
} from '../../src/lib/catalog/resolve-notice.ts';
import type { UnverifiedReason } from '../../src/lib/catalog/imported-entry-schema.ts';
import heldNotices from './legal/held-notices.json';
import {
  attribution227Exceptions,
  attribution227ResolvedReferences,
  committedAttribution227,
  declaredBookCode,
  describeAttribution227Decision,
  isNonEmpty,
  resolvedReferenceRefusal,
  type Attribution227Basis,
  type Attribution227Decision,
  type Attribution227Hold,
  type Attribution227Rule,
} from './attribution/attribution-227.ts';
import {
  attribution227MatchLookup,
  committedAttribution227Matches,
  matchedBooks,
  type Attribution227Lookup,
  type Attribution227Matches,
} from './attribution/attribution-227-matches.ts';
import {
  classGrantsOf,
  type ReviewedPcgenRecord,
} from './reviewed-pcgen-records.ts';
import {
  committedNoticeClearances,
  heldNoticeInForce,
  knownNoticeHoldReason,
  knownNoticeHoldsInForce,
} from './legal/notice-clearances.ts';
import {
  createSection15Lookup,
  is716Candidate,
  type Section15Confirmation,
  type Section15Lookup,
} from './section15/section15-confirmations.ts';
import type { StoredNotices } from './stored-required-notices.ts';

type ImportedArtifact = Awaited<ReturnType<typeof importCatalog>>;
export type AdmissionArtifact = Omit<
  ImportedArtifact,
  'comparison' | 'catalog'
> & {
  catalog: ImportedArtifact['catalog'] & {
    localResources?: { path: string; sha256: string }[];
  };
  comparison: Omit<ImportedArtifact['comparison'], 'records' | 'packs'> & {
    records: (Omit<
      ImportedArtifact['comparison']['records'][number],
      'repo'
    > & { repo: string })[];
    packs: (Omit<ImportedArtifact['comparison']['packs'][number], 'repo'> & {
      repo: string;
    })[];
  };
};
export type AdmissionSource = {
  catalog: Pick<AdmissionArtifact['catalog'], 'entries'> &
    Partial<
      Pick<
        AdmissionArtifact['catalog'],
        'resources' | 'remaps' | 'localResources'
      >
    >;
  comparison: Pick<AdmissionArtifact['comparison'], 'records' | 'packs'>;
  curation?: Pick<
    AdmissionArtifact['curation'],
    'missing' | 'unresolvedMechanics' | 'reviewHolds' | 'ruleValues'
  > &
    Partial<Pick<AdmissionArtifact['curation'], 'unreviewed'>>;
};
/**
 * A curation gap that labels an admitted row unverified (#227 slice 4; the
 * unreviewed record, pbl-unreviewed-reason).
 */
export type CurationGap = Extract<
  UnverifiedReason,
  | 'no curation record'
  | 'unresolved curation mechanics'
  | 'curation record not reviewed'
>;
export type AdmissionRow = {
  externalKey: string;
  name: string;
  reason: string;
  requiredNotices: string[];
  missingNotices: string[];
  evidence: string[];
  /**
   * An admitted row's curation gaps, its own or its attribution owner's: the
   * release labels the definition unverified with them. Absent when none.
   */
  unverified?: readonly [CurationGap, ...CurationGap[]];
};

export function computeFingerprint(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(canonicalize(value)))
    .digest('hex');
}
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonicalize(item)]),
    );
  return value;
}

function buildCatalogIndexes({
  artifact,
  registry,
}: Pick<AdmissionInput, 'artifact' | 'registry'>) {
  const entries = [
    ...artifact.catalog.entries,
    ...(artifact.catalog.resources ?? []),
  ];
  const entriesByKey = new Map(
    entries.map((entry) => [entry.externalKey, entry]),
  );
  const dependencies = new Map(
    entries.map((entry) => [entry.externalKey, collectReferences(entry)]),
  );
  const notices = createNoticeIndex({ registry });
  return { entries, entriesByKey, dependencies, notices };
}

type AdmissionInput = {
  artifact: AdmissionSource;
  registry: Section15Registry;
  /**
   * pbl-register-only: the notices each stored assessment required, by
   * assessed key (the committed frozen `stored-required-notices.json`),
   * which the key and the rows that take its attribution also require.
   * None by default.
   */
  storedNotices?: StoredNotices;
  retainedUses?: RetainedUse[];
  retainedExceptions?: RetainedException[];
  /**
   * #716 P10a: the Section 15 confirmations (the committed ones by default)
   * and how to read a PCGen file's hash now (the pinned store by default).
   */
  section15?: {
    confirmations?: readonly Section15Confirmation[];
    currentSha256?: (path: string) => string | undefined;
  };
  /**
   * The `held-notices.json` holds that no longer hold: the owner's committed
   * clearance (`legal/notice-clearances.json`) by default.
   */
  clearedHoldIds?: Iterable<string>;
  /**
   * The importer's source groups (`legal/known-notice-holds.json`) that no
   * longer hold: the committed clearance by default.
   */
  clearedImporterHolds?: Iterable<string>;
  /**
   * The path that admits a row: the #227 rule (`declared-book`), with its
   * committed exceptions (`attribution/attribution-227.json`) by default.
   */
  attributionPath?: AttributionPath;
};

/** The attribution path the gate admits a row on (#227). */
export type AttributionPath = {
  kind: 'declared-book';
  rule: Pick<Attribution227Rule, 'exceptions'>;
  /**
   * The scripted match a record that declares no book is read on: the
   * committed `attribution/attribution-227-matches.json` by default. Its
   * binding comes with it: a reviewed-record match applies only while
   * the file was read at the PCGen pin and its matches are those it was
   * written with.
   */
  matches?: Pick<Attribution227Matches, 'matches' | 'binding'>;
  /**
   * The reviewed PCGen records a match's reviewed line is checked
   * against when it is read: the committed
   * `reviewed-pcgen-records.json` by default.
   */
  reviewedRecords?: readonly ReviewedPcgenRecord[];
};

/** The default path: the #227 rule with its committed exceptions and matches. */
export const declaredBookPath: AttributionPath = {
  kind: 'declared-book',
  rule: committedAttribution227,
  matches: committedAttribution227Matches,
};
/** A candidate as notice eligibility sees it (plan §7 "Candidate eligibility"). */
type NoticeCandidate = { externalKey: string; upstreamKey?: string };
/**
 * How a candidate's required notices are read. For a #716 candidate, a #716
 * book's code becomes the notices its records require (`requirementsOf`), and
 * each of those is held by every hold on the book, minus the book's waivers.
 * Every other candidate reads the code of a book whose PCGen block it may use
 * (#716 decision 5, extended to every candidate by the owner on 2026-10-30)
 * the same way, without waivers, and keeps its other codes.
 */
function createNoticeRequirements({
  section15,
  noticeHoldsFor,
}: {
  section15: Section15Lookup;
  noticeHoldsFor: (code: string) => string[];
}) {
  return (candidate: NoticeCandidate, codes: Iterable<string>) => {
    const unique = [...new Set(codes)].sort();
    const isFrom716 = is716Candidate(candidate);
    const readsAsBook = (code: string) =>
      isFrom716 || section15.isEligible(code);
    const bookOf = new Map<string, Set<string>>();
    for (const code of unique)
      for (const requirement of readsAsBook(code)
        ? section15.requirementsOf(code)
        : [code])
        bookOf.set(
          requirement,
          new Set([...(bookOf.get(requirement) ?? []), code]),
        );
    const requiredNotices = [...bookOf.keys()].sort();
    return {
      requiredNotices,
      holdsFor: (requirement: string) => {
        const holds = new Set(noticeHoldsFor(requirement));
        const waived = new Set<string>();
        for (const book of bookOf.get(requirement) ?? []) {
          if (!readsAsBook(book) || !section15.confirmationOf(book)) continue;
          for (const key of section15.holdKeysOf(book))
            for (const id of noticeHoldsFor(key)) holds.add(id);
          if (isFrom716)
            for (const id of section15.waivedHoldIdsOf(book)) waived.add(id);
        }
        return [...holds].filter((id) => !waived.has(id)).sort();
      },
    };
  };
}
type AdmissionFailure = { externalKey: string; reason: string };
type Classification =
  | { kind: 'admitted' | 'held'; row: AdmissionRow }
  | { kind: 'retained'; externalKey: string }
  | { kind: 'failed'; failure: AdmissionFailure };

export function assessCatalogAdmission({
  artifact,
  registry,
  retainedUses = [],
  retainedExceptions: declaredExceptions = [],
  section15: section15Input = {},
  clearedHoldIds = committedNoticeClearances.cleared.heldNotices,
  clearedImporterHolds = committedNoticeClearances.cleared.knownNoticeHolds,
  attributionPath = declaredBookPath,
  storedNotices = {},
}: AdmissionInput) {
  const { entries, entriesByKey, dependencies, notices } = buildCatalogIndexes(
    { artifact, registry },
  );
  const inventoriedKeys = new Set(
    artifact.comparison.records
      .filter((record) => record.status === 'admitted')
      .map((record) => record.externalKey),
  );
  const noticeHoldsFor = createNoticeHoldLookup({
    registry,
    index: notices,
    inForce: heldNoticeInForce(clearedHoldIds),
  });
  const section15 = createSection15Lookup({ ...section15Input, registry });
  // #716 P10a: a `pcgen:` or supplemental notice counts only for a matched,
  // checked and current book; every other notice keeps today's rule.
  const hasReviewedNotice = (code: string) => section15.countsAsReviewed(code);
  const noticeRequirements = createNoticeRequirements({
    section15,
    noticeHoldsFor,
  });
  const exceptionBodies = new Set(
    declaredExceptions.map((exception) =>
      JSON.stringify([
        exception.useId,
        exception.externalKey,
        exception.definitionFingerprint,
      ]),
    ),
  );
  const retainedBodies = new Set(
    retainedUses
      .filter((use) =>
        exceptionBodies.has(
          JSON.stringify([
            use.useId,
            use.externalKey,
            use.definitionFingerprint,
          ]),
        ),
      )
      .map((use) => `${use.externalKey}:${use.definitionFingerprint}`),
  );
  const admitted: AdmissionRow[] = [];
  const held: AdmissionRow[] = [];
  const candidateKeys = new Set(entries.map((entry) => entry.externalKey));
  const failures = collectInventoryFailures({ artifact, candidateKeys });
  const curationGapsOf = entryCurationGaps(artifact, entries);
  const reviewHolds = reviewHoldReasons(artifact, candidateKeys);
  const exceptionOf = attribution227Exceptions(attributionPath.rule);
  const resolvedReferenceOf = attribution227ResolvedReferences(
    attributionPath.rule,
  );
  const scriptedMatchOf = attribution227MatchLookup(
    attributionPath.matches ?? committedAttribution227Matches,
    {
      ...(attributionPath.reviewedRecords && {
        reviewedRecords: attributionPath.reviewedRecords,
      }),
      grants: classGrantsOf(entries),
    },
  );
  const retainedCandidateKeys = new Set<string>();
  const seen = new Set<string>();
  // The importer's mark doesn't name its source group, so it lifts only while
  // every group is cleared; a group still in force keeps every mark holding.
  const importerHoldsCleared =
    knownNoticeHoldsInForce(clearedImporterHolds).length === 0;
  for (const entry of entries) {
    const result = classifyCandidate({
      entry,
      dependencies,
      entriesByKey,
      inventoriedKeys,
      retainedBodies,
      seen,
      hasReviewedNotice,
      noticeRequirements,
      importerHoldsCleared,
      exceptionOf,
      resolvedReferenceOf,
      scriptedMatchOf,
      storedNotices,
    });
    switch (result.kind) {
      case 'admitted': {
        // A review hold holds the row, with its owner's for a schedule
        // increment or ability score trait (#716 E1).
        const holds =
          reviewHolds.get(entry.externalKey) ??
          (entry.attributionFrom
            ? reviewHolds.get(entry.attributionFrom)
            : undefined);
        if (holds) {
          held.push({ ...result.row, reason: holds.join(' ') });
          break;
        }
        // A curation gap labels the row, never holds it (#227 slice 4).
        const gaps = curationGapsOf.get(entry.externalKey);
        admitted.push(gaps ? { ...result.row, unverified: gaps } : result.row);
        break;
      }
      case 'held':
        held.push(result.row);
        break;
      case 'retained':
        retainedCandidateKeys.add(result.externalKey);
        break;
      case 'failed':
        failures.push(result.failure);
        break;
    }
  }
  for (let index = admitted.length - 1; index >= 0; index--) {
    const row = admitted[index];
    if (!row) continue;
    const missingNotices = row.requiredNotices.filter(
      (code) => !hasReviewedNotice(code),
    );
    if (!missingNotices.length) continue;
    failures.push({
      externalKey: row.externalKey,
      reason: `Admitted candidate is missing reviewed required notices: ${missingNotices.join(', ')}.`,
    });
    admitted.splice(index, 1);
  }
  inheritOwnerFailures({ entries, entriesByKey, admitted, held, failures });
  const dependentOmissions = omitUnavailableDependents({
    admitted,
    held,
    failures,
    retainedCandidateKeys,
    dependencies,
  });
  const { retainedExceptions, failures: retainedFailures } =
    reconcileRetainedUses({
      retainedUses,
      declaredExceptions,
      hasReviewedNotice,
    });
  failures.push(...retainedFailures);
  const requiredNotices = [
    ...new Set(
      [...admitted, ...retainedExceptions].flatMap(
        (row) => row.requiredNotices,
      ),
    ),
  ].sort();
  return {
    passed: failures.length === 0,
    admitted,
    held,
    dependentOmissions,
    retainedExceptions,
    requiredNotices,
    failures,
  };
}

/**
 * A required book code as the gate reads it for a candidate that isn't from
 * #716, apart from any candidate (notice-hold clearance, owner decisions of
 * 2026-10-30): the notices it reads as, whether every one counts as reviewed
 * (`reviewed`), each at least has a Registry record (`unreviewed`) or one has
 * none (`missing`), and the holds still in force on them.
 */
export function createNoticeReadiness({
  registry,
  clearedHoldIds = committedNoticeClearances.cleared.heldNotices,
  section15: section15Input = {},
}: Pick<AdmissionInput, 'registry' | 'clearedHoldIds' | 'section15'>) {
  const index = createNoticeIndex({ registry });
  const section15 = createSection15Lookup({ ...section15Input, registry });
  const noticeRequirements = createNoticeRequirements({
    section15,
    noticeHoldsFor: createNoticeHoldLookup({
      registry,
      index,
      inForce: heldNoticeInForce(clearedHoldIds),
    }),
  });
  return (code: string) => {
    const { requiredNotices, holdsFor } = noticeRequirements(
      { externalKey: `notice/${code}` },
      [code],
    );
    const identity = requiredNotices.every((notice) =>
      section15.countsAsReviewed(notice),
    )
      ? ('reviewed' as const)
      : requiredNotices.every((notice) => index.get(notice))
        ? ('unreviewed' as const)
        : ('missing' as const);
    return {
      notices: requiredNotices,
      identity,
      holds: [...new Set(requiredNotices.flatMap(holdsFor))].sort(),
    };
  };
}

/**
 * The holds in `legal/held-notices.json` that hold a required notice, matched
 * by its code or by any identifier of the Registry notice a held code names.
 * A cleared hold holds nothing; it stays in the file as evidence.
 */
function createNoticeHoldLookup({
  registry,
  index,
  inForce,
}: {
  registry: Section15Registry;
  index: ReturnType<typeof createNoticeIndex>;
  inForce: (id: string) => boolean;
}) {
  const heldBy = new Map<string, Set<string>>();
  const hold = (code: string, id: string) =>
    heldBy.set(code, new Set([...(heldBy.get(code) ?? []), id]));
  for (const { id, notices } of heldNotices) {
    if (!inForce(id)) continue;
    for (const code of notices) {
      hold(code, id);
      const notice = resolveNotice({ registry, code, index });
      if (!notice) continue;
      for (const [identifier, indexed] of index)
        if (indexed === notice) hold(identifier, id);
    }
  }
  return (code: string) => [...(heldBy.get(code) ?? [])].sort();
}

/** The fields of an entry its references come from. */
export type ReferenceFields = Pick<
  PreviewEntry,
  'description' | 'attributionFrom'
> & {
  detail: object;
  grantsSlots?: readonly { feats?: readonly string[] }[];
};

/** The keys an entry's content references: the edges of its content closure. */
export function collectReferences(entry: ReferenceFields): string[] {
  const result = new Set<string>();
  function visit(value: unknown) {
    if (typeof value === 'string') {
      for (const match of value.matchAll(/href="catalog:([^"<>]+)"/g))
        if (match[1]) result.add(match[1]);
    } else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        if (
          (key === 'externalKey' ||
            key === 'spellKey' ||
            key === 'baseItemKey') &&
          typeof item === 'string'
        )
          result.add(item);
        // #719: a race's standard Racial Traits and an alternate's replaced
        // traits are imported references.
        else if (
          (key === 'racialTraits' || key === 'replaces') &&
          Array.isArray(item)
        )
          for (const reference of item)
            if (typeof reference === 'string') result.add(reference);
            else visit(reference);
        else visit(item);
      }
    }
  }
  visit(entry.detail);
  visit(entry.description);
  // A slot restricted to named feats references them.
  // #721: an entry is available only with the entry it takes attribution from.
  if (entry.attributionFrom) result.add(entry.attributionFrom);
  for (const slot of entry.grantsSlots ?? [])
    for (const feat of slot.feats ?? []) result.add(feat);
  return [...result].sort();
}

/**
 * Every catalog link the importer wrote anywhere in an entry, an embedded
 * copy it keeps only as an unsupported value included (a companion's
 * Animal Companion Feats list).
 */
function importedLinks(entry: PreviewEntry) {
  const result = new Set<string>();
  const visit = (value: unknown) => {
    if (typeof value === 'string')
      for (const match of value.matchAll(/href="catalog:([^"<>]+)"/g))
        if (match[1]) result.add(match[1]);
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object')
      Object.values(value).forEach(visit);
  };
  visit(entry);
  return [...result];
}

const missingCurationReason = (
  input: NonNullable<AdmissionSource['curation']>['missing'][number],
) =>
  `Missing curation record: ${input.kind} ${input.target} (${input.textSha256}).`;

type CurationReport = AdmissionSource['curation'];
/**
 * The curation gaps, in the order a label gives them: each with the rows of
 * the import's curation report that give it, by entry key, and the gate
 * failure of a row that names no candidate, which has no row to label.
 */
const curationGaps: readonly {
  gap: CurationGap;
  rows: (curation: CurationReport) => readonly AdmissionFailure[];
}[] = [
  {
    gap: 'no curation record',
    rows: (curation) =>
      (curation?.missing ?? []).map((input) => ({
        externalKey: input.externalKey,
        reason: missingCurationReason(input),
      })),
  },
  {
    gap: 'unresolved curation mechanics',
    rows: (curation) =>
      (curation?.unresolvedMechanics ?? []).map((record) => ({
        externalKey: record.externalKey,
        reason: `Unresolved curation mechanics: ${record.diagnostics.map((diagnostic) => diagnostic.text).join(' ')}`,
      })),
  },
  {
    gap: 'curation record not reviewed',
    rows: (curation) =>
      (curation?.unreviewed ?? []).map((externalKey) => ({
        externalKey,
        reason: `Curation record not reviewed: applied to ${externalKey}, which is not a candidate.`,
      })),
  },
];

/**
 * Each candidate's curation gaps, by its key: a missing curation record,
 * unresolved curation mechanics or a curation record applied without a review
 * (the import's `curation.unreviewed`), its own or, for a schedule increment
 * or ability score trait, its attribution owner's. They label its definition
 * unverified and hold nothing; only attribution decides admission (#227
 * slice 4, design §E). The gate labels admitted rows with them, and a
 * release relabels its retained definitions with them.
 */
export function entryCurationGaps(
  artifact: Pick<AdmissionSource, 'curation'>,
  entries: readonly { externalKey: string; attributionFrom?: string }[],
): Map<string, readonly [CurationGap, ...CurationGap[]]> {
  const candidateKeys = new Set(entries.map((entry) => entry.externalKey));
  const gapsOf = new Map<string, Set<CurationGap>>();
  for (const { gap, rows } of curationGaps)
    for (const { externalKey } of rows(artifact.curation))
      if (candidateKeys.has(externalKey))
        gapsOf.set(
          externalKey,
          (gapsOf.get(externalKey) ?? new Set()).add(gap),
        );
  const labelled = new Map<string, readonly [CurationGap, ...CurationGap[]]>();
  const order = curationGaps.map(({ gap }) => gap);
  for (const entry of entries) {
    const gaps = order.filter((gap) =>
      [entry.externalKey, entry.attributionFrom].some(
        (key) => key !== undefined && gapsOf.get(key)?.has(gap),
      ),
    );
    if (isNonEmpty(gaps)) labelled.set(entry.externalKey, gaps);
  }
  return labelled;
}

/**
 * Each candidate's review hold reasons, by its key: #716 E1's unsettled
 * structure gate or held identity. Unlike a curation gap they hold the row
 * (and a schedule increment or ability score trait of a held owner): an entry
 * whose structure is unsettled is not a valid entry (#716 plan §6), so it is
 * held, never guessed or labelled.
 */
function reviewHoldReasons(
  artifact: AdmissionSource,
  candidateKeys: ReadonlySet<string>,
) {
  const reasons = new Map<string, string[]>();
  for (const { externalKey, reason } of artifact.curation?.reviewHolds ?? [])
    if (candidateKeys.has(externalKey))
      reasons.set(externalKey, [...(reasons.get(externalKey) ?? []), reason]);
  return reasons;
}

function collectInventoryFailures({
  artifact,
  candidateKeys,
}: {
  artifact: AdmissionSource;
  candidateKeys: ReadonlySet<string>;
}) {
  const failures: AdmissionFailure[] = [];
  // A curation gap that names no candidate has no row to label.
  for (const { rows } of curationGaps)
    failures.push(
      ...rows(artifact.curation).filter(
        ({ externalKey }) => !candidateKeys.has(externalKey),
      ),
    );
  // stats-d1 fix r1: a rule-value record that cannot apply refuses the build
  // whether or not its entry is a candidate, since its values would be lost.
  for (const status of artifact.curation?.ruleValues ?? [])
    if (status.status === 'refused')
      failures.push({
        externalKey: status.externalKey,
        reason: `Refused rule-value record: ${status.reason}`,
      });
  const upstreamKeys = new Set(
    [...artifact.catalog.entries, ...(artifact.catalog.resources ?? [])].map(
      (entry) => entry.upstreamKey,
    ),
  );
  for (const record of artifact.comparison.records) {
    if (
      record.status === 'unassigned' ||
      (record.status === 'admitted' && !upstreamKeys.has(record.externalKey))
    )
      failures.push({
        externalKey: record.externalKey,
        reason: 'Unaccounted import inventory record.',
      });
  }
  for (const pack of artifact.comparison.packs)
    if (!pack.present || !pack.declared)
      failures.push({
        externalKey: `${pack.repo}/${pack.pack}`,
        reason: 'Broken inventory: missing or undeclared pack.',
      });
  return failures;
}

function classifyCandidate({
  entry,
  dependencies,
  entriesByKey,
  inventoriedKeys,
  retainedBodies,
  seen,
  hasReviewedNotice,
  noticeRequirements,
  importerHoldsCleared,
  exceptionOf,
  resolvedReferenceOf,
  scriptedMatchOf,
  storedNotices,
}: {
  entry: PreviewEntry;
  dependencies: Map<string, string[]>;
  entriesByKey: Map<string, PreviewEntry>;
  inventoriedKeys: Set<string>;
  retainedBodies: Set<string>;
  seen: Set<string>;
  hasReviewedNotice: (code: string) => boolean;
  noticeRequirements: ReturnType<typeof createNoticeRequirements>;
  importerHoldsCleared: boolean;
  exceptionOf: ReturnType<typeof attribution227Exceptions>;
  resolvedReferenceOf: ReturnType<typeof attribution227ResolvedReferences>;
  scriptedMatchOf: ReturnType<typeof attribution227MatchLookup>;
  storedNotices: StoredNotices;
}): Classification {
  // #721: an entry with `attributionFrom` (a race's reviewed ability score
  // trait) takes that entry's books, stored notices and holds, so it is
  // admitted exactly when its race is.
  const owner = entry.attributionFrom
    ? entriesByKey.get(entry.attributionFrom)
    : undefined;
  const assessed = owner ?? entry;
  // pbl-register-only: the frozen notices its stored assessment required.
  const assessmentNotices =
    (Object.hasOwn(storedNotices, assessed.externalKey)
      ? storedNotices[assessed.externalKey]
      : undefined) ?? [];
  const fail = (reason: string): Classification => ({
    kind: 'failed',
    failure: { externalKey: entry.externalKey, reason },
  });
  if (seen.has(entry.externalKey)) {
    return fail('Duplicate candidate identity.');
  }
  seen.add(entry.externalKey);
  if (entry.attributionFrom && !isAttributionOwner(entry, owner))
    return fail(
      entry.detail.kind === 'classFeature'
        ? 'Invalid attribution owner: not the reviewed schedule feature this increment is a row of.'
        : 'Invalid attribution owner: not the race that grants this reviewed ability score trait.',
    );
  // S3: a casting ability code outside the importer's table never converts.
  const unknownCasting = entry.unsupported.find(
    ({ field }) => field === 'casting.ability',
  );
  if (unknownCasting)
    return fail(
      `Unknown casting ability code: ${String(unknownCasting.value)}.`,
    );
  const links = dependencies.get(entry.externalKey) ?? [];
  // #227: a retired broken-reference hold is checked against this build; a
  // reference that doesn't resolve fails the candidate, never holds or admits it.
  const resolvedReference = resolvedReferenceOf(entry.externalKey);
  const refusal =
    resolvedReference &&
    resolvedReferenceRefusal(resolvedReference, {
      links: [...links, ...importedLinks(entry)],
    });
  if (refusal) return fail(refusal);
  const brokenReferences = links.filter((key) => !entriesByKey.has(key));
  if (
    brokenReferences.length ||
    entry.unsupported.some((item) =>
      ['links.classAssociations', 'description.link', 'spellKey'].includes(
        item.field,
      ),
    )
  ) {
    return fail(
      `Broken structure or reference: ${brokenReferences.join(', ') || 'unresolved imported reference'}.`,
    );
  }
  if (!inventoriedKeys.has(entry.upstreamKey)) {
    return fail('Unaccounted candidate: absent from import inventory.');
  }
  if (
    retainedBodies.size &&
    retainedBodies.has(`${entry.externalKey}:${computeFingerprint(entry)}`)
  ) {
    return { kind: 'retained', externalKey: entry.externalKey };
  }
  const explicitHold = assessed.unsupported.find(
    (item) =>
      item.field === 'attribution' &&
      !(importerHoldsCleared && item.reason === knownNoticeHoldReason),
  );
  /** The row held for `reason`, on the notices its books and stored notices give. */
  const heldFor = (reason: string): Classification => {
    const { requiredNotices } = noticeRequirements(assessed, [
      ...assessed.sources.map((source) => source.book),
      ...assessmentNotices,
    ]);
    return {
      kind: 'held',
      row: {
        externalKey: entry.externalKey,
        name: entry.name,
        reason,
        requiredNotices,
        missingNotices: requiredNotices.filter(
          (code) => !hasReviewedNotice(code),
        ),
        evidence: [],
      },
    };
  };
  /**
   * #227 (design §A, §B): the row on its declared books, or on its scripted
   * match when it declares none; `undefined` when it has neither.
   */
  const onDeclaredBooks = (): Classification | undefined => {
    const decision = decideOnDeclaredBooks({
      entry,
      assessed,
      storedNotices: assessmentNotices,
      noticeRequirements,
      hasReviewedNotice,
      exceptionOf,
      scriptedMatchOf,
    });
    if (decision.kind === 'not-applicable') return undefined;
    const requiredNotices = [...decision.requiredNotices];
    return {
      kind: decision.kind,
      row: {
        externalKey: entry.externalKey,
        name: entry.name,
        reason: describeAttribution227Decision(decision),
        requiredNotices,
        missingNotices: requiredNotices.filter(
          (code) => !hasReviewedNotice(code),
        ),
        evidence: [],
      },
    };
  };
  if (!explicitHold) {
    const declared = onDeclaredBooks();
    if (declared) return declared;
  }
  return heldFor(
    explicitHold?.reason ?? 'no declared book and no scripted match',
  );
}

/**
 * #227 (owner decision 2026-11-10, item 1; design §A, §B): a candidate on the
 * books its record declares (its attribution owner's, so it is admitted
 * exactly with its owner; an overlay title read as its code,
 * `declaredBookCode`), or, when it declares none, on its scripted match's
 * books (`attribution/attribution-227-matches.json`; a held or stale match holds
 * it, as does a match whose reviewed PCGen record no longer applies, and no
 * match leaves it held), with its stored
 * assessment's notices as further required ones. It is admitted when they
 * give at least one notice, every notice counts as reviewed
 * (`countsAsReviewed`: only a reviewed Registry record does), no notice hold
 * is in force and neither key is a #227 exception
 * (`attribution/attribution-227.json`).
 */
function decideOnDeclaredBooks({
  entry,
  assessed,
  storedNotices,
  noticeRequirements,
  hasReviewedNotice,
  exceptionOf,
  scriptedMatchOf,
}: {
  entry: PreviewEntry;
  assessed: PreviewEntry;
  storedNotices: readonly string[];
  noticeRequirements: ReturnType<typeof createNoticeRequirements>;
  hasReviewedNotice: (code: string) => boolean;
  exceptionOf: ReturnType<typeof attribution227Exceptions>;
  scriptedMatchOf: ReturnType<typeof attribution227MatchLookup>;
}): Attribution227Decision {
  const declared = [
    ...new Set(assessed.sources.map(({ book }) => declaredBookCode(book))),
  ].sort();
  const exception = exceptionOf(entry.externalKey, assessed.externalKey);
  let basis: Attribution227Basis;
  if (isNonEmpty(declared)) basis = { kind: 'declared-book', books: declared };
  else {
    const found = scriptedMatchOf(assessed);
    if (!found) return { kind: 'not-applicable' };
    if (found.status !== 'matched')
      return {
        kind: 'held',
        hold: exception
          ? { kind: 'exception', exception }
          : scriptedMatchHold(found),
        requiredNotices: noticeRequirements(assessed, storedNotices)
          .requiredNotices,
      };
    basis = {
      kind: 'scripted-match',
      books: matchedBooks(found),
      match: found,
    };
  }
  const { requiredNotices, holdsFor } = noticeRequirements(assessed, [
    ...basis.books,
    ...storedNotices,
  ]);
  if (exception)
    return {
      kind: 'held',
      hold: { kind: 'exception', exception },
      requiredNotices,
    };
  if (!isNonEmpty(requiredNotices))
    return {
      kind: 'held',
      hold: { kind: 'no-notice', basis },
      requiredNotices,
    };
  const unreviewed = requiredNotices.filter((code) => !hasReviewedNotice(code));
  if (isNonEmpty(unreviewed))
    return {
      kind: 'held',
      hold: { kind: 'unreviewed-notices', basis, notices: unreviewed },
      requiredNotices,
    };
  const holds = requiredNotices.flatMap((code) => {
    const ids = holdsFor(code);
    return ids.length ? [`${code} (${ids.join(', ')})`] : [];
  });
  if (isNonEmpty(holds))
    return {
      kind: 'held',
      hold: { kind: 'notice-holds', holds },
      requiredNotices,
    };
  return { kind: 'admitted', basis, requiredNotices };
}

/** Why a scripted match that admits nothing holds its record. */
function scriptedMatchHold(
  found: Exclude<Attribution227Lookup, { status: 'matched' }>,
): Attribution227Hold {
  switch (found.status) {
    case 'stale':
      return { kind: 'stale-match', match: found.match };
    case 'stale-reviewed-record':
      return {
        kind: 'stale-reviewed-record',
        problem: found.problem,
        ...(found.held ? { held: found.held } : {}),
      };
    case 'held':
      return { kind: 'scripted-match-held', match: found };
  }
}

/**
 * #721: only a race's own reviewed ability score trait takes the race's
 * attribution, and (S3) only a reviewed schedule's increment takes its
 * parent feature's.
 */
function isAttributionOwner(entry: PreviewEntry, owner?: PreviewEntry) {
  if (entry.detail.kind === 'classFeature')
    return (
      owner?.detail.kind === 'classFeature' &&
      entry.pack === 'everythingpath-schedules' &&
      entry.detail.parentFeature === owner.externalKey &&
      entry.upstreamKey === owner.upstreamKey
    );
  return (
    owner?.detail.kind === 'race' &&
    entry.externalKey === `local/race-ability-scores/${owner.externalKey}` &&
    (owner.detail.racialTraits ?? []).includes(entry.externalKey)
  );
}

/**
 * S3: a reviewed schedule's increment takes its parent's failures too, as it
 * takes its attribution, holds and notices: it fails exactly when its parent
 * does, for each of the parent's reasons, and leaves the admitted or held
 * list when the parent did. Its own integrity failures stay.
 */
function inheritOwnerFailures({
  entries,
  entriesByKey,
  admitted,
  held,
  failures,
}: {
  entries: PreviewEntry[];
  entriesByKey: Map<string, PreviewEntry>;
  admitted: AdmissionRow[];
  held: AdmissionRow[];
  failures: AdmissionFailure[];
}) {
  const reasonsOf = new Map<string, string[]>();
  for (const { externalKey, reason } of failures)
    reasonsOf.set(externalKey, [...(reasonsOf.get(externalKey) ?? []), reason]);
  const classified = new Set(
    [...admitted, ...held].map(({ externalKey }) => externalKey),
  );
  const unclassified = new Set<string>();
  for (const entry of entries) {
    if (!entry.attributionFrom || entry.detail.kind !== 'classFeature')
      continue;
    const owner = entriesByKey.get(entry.attributionFrom);
    if (!owner || !isAttributionOwner(entry, owner)) continue;
    const inherited = reasonsOf.get(owner.externalKey) ?? [];
    if (!inherited.length) continue;
    const own = reasonsOf.get(entry.externalKey) ?? [];
    for (const reason of inherited)
      if (!own.includes(reason))
        failures.push({ externalKey: entry.externalKey, reason });
    if (!classified.has(owner.externalKey)) unclassified.add(entry.externalKey);
  }
  for (const rows of [admitted, held])
    for (let index = rows.length - 1; index >= 0; index--)
      if (unclassified.has(rows[index]?.externalKey ?? ''))
        rows.splice(index, 1);
}

function omitUnavailableDependents({
  admitted,
  held,
  failures,
  retainedCandidateKeys,
  dependencies,
}: {
  admitted: AdmissionRow[];
  held: AdmissionRow[];
  failures: AdmissionFailure[];
  retainedCandidateKeys: Set<string>;
  dependencies: Map<string, string[]>;
}) {
  const dependentOmissions: AdmissionRow[] = [];
  const unavailable = new Set([
    ...retainedCandidateKeys,
    ...[...held, ...failures].map((row) => row.externalKey),
  ]);
  let changed = true;
  while (changed) {
    changed = false;
    for (let index = admitted.length - 1; index >= 0; index--) {
      const row = admitted[index];
      if (!row) continue;
      const unavailableDependencies = (
        dependencies.get(row.externalKey) ?? []
      ).filter((key) => unavailable.has(key));
      if (!unavailableDependencies.length) continue;
      admitted.splice(index, 1);
      dependentOmissions.push({
        ...row,
        reason: `Dependent omission: ${unavailableDependencies.sort().join(', ')}.`,
      });
      unavailable.add(row.externalKey);
      changed = true;
    }
  }
  return dependentOmissions;
}

function reconcileRetainedUses({
  retainedUses,
  declaredExceptions,
  hasReviewedNotice,
}: {
  retainedUses: RetainedUse[];
  declaredExceptions: RetainedException[];
  hasReviewedNotice: (code: string) => boolean;
}) {
  const failures: AdmissionFailure[] = [];
  const retainedExceptions: (AdmissionRow & {
    useId: string;
    characterId: string;
    definitionFingerprint: string;
  })[] = [];
  const exceptionsByUse = new Map<string, RetainedException[]>();
  for (const exception of declaredExceptions) {
    const existing = exceptionsByUse.get(exception.useId) ?? [];
    existing.push(exception);
    exceptionsByUse.set(exception.useId, existing);
  }
  const useIds = new Set(retainedUses.map((use) => use.useId));
  for (const use of retainedUses) {
    const matching = exceptionsByUse.get(use.useId) ?? [];
    const exception = matching[0];
    if (
      matching.length !== 1 ||
      exception?.externalKey !== use.externalKey ||
      exception.definitionFingerprint !== use.definitionFingerprint ||
      use.requiredNotices.some(
        (code) => !exception.requiredNotices.includes(code),
      ) ||
      use.admittedRelease < 1 ||
      !exception.reason.trim()
    ) {
      failures.push({
        externalKey: use.externalKey,
        reason:
          'Unreported, duplicate or invalid retained exception; preserve the last usable definition and its notice obligations.',
      });
      continue;
    }
    retainedExceptions.push({
      externalKey: use.externalKey,
      name: use.name,
      useId: use.useId,
      characterId: use.characterId,
      definitionFingerprint: use.definitionFingerprint,
      reason: exception.reason,
      requiredNotices: exception.requiredNotices,
      missingNotices: exception.requiredNotices.filter(
        (code) => !hasReviewedNotice(code),
      ),
      evidence: [],
    });
  }
  for (const exception of declaredExceptions)
    if (!useIds.has(exception.useId))
      failures.push({
        externalKey: exception.externalKey,
        reason: 'Retained exception has no previously admitted existing use.',
      });
  return { retainedExceptions, failures };
}
