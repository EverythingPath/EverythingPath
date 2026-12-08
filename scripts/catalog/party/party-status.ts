import {
  comparePartyIds,
  partyCharacterGaps,
  partyCharacterKeys,
  type PartyBuilds,
  type PartyGroup,
} from './party-builds.ts';
import {
  exceptionSubject,
  partyExceptionRule,
  type PartyException,
} from './party-exceptions.ts';
import {
  classifyGate,
  type GateClass,
  type LaunchGate,
} from '../launch-verification.ts';
import type { PartyScope } from './party-scope.ts';

/**
 * `catalog:party-scope --status`: the launch measure (owner, 2026-11-10).
 * Per character and in total, the scope's rows by the class `classifyGate`
 * gives the admission gate's result at each row's release key, held rows by
 * hold reason with what would clear them, the label of admitted rows, the
 * rows and names a recorded exception covers and the stale exceptions
 * (`partyExceptionRule`), and the classes and races dependent omission still
 * drops. Characters by number only. The gate is its result as
 * `classifyGate` reads it.
 */
export type PartyGate = LaunchGate;
export type PartyStatusInput = {
  builds: PartyBuilds;
  scope: PartyScope;
  gate: PartyGate;
  /** The label each admitted row would carry in a release, by release key. */
  labels: ReadonlyMap<string, 'verified' | 'unverified'>;
  /** The import's applied remaps: a scope key's release key. */
  remaps: readonly { from: string; to: string }[];
  /** The party's recorded exceptions (`party-exceptions.json`). */
  exceptions: readonly PartyException[];
};

/**
 * A scope row's release key: the key an applied remap gives it, or its own.
 * One remap is followed, never a chain. The gate's result and the label of a
 * scope row are read at this key.
 */
export const partyReleaseKey = (
  remapped: ReadonlyMap<string, string>,
  key: string,
) => remapped.get(key) ?? key;
type State = 'admitted' | 'held' | 'omitted' | 'failed' | 'retained' | 'absent';
/** The status's state for each class `classifyGate` gives. */
const stateOfClass: Record<GateClass, State> = {
  admitted: 'admitted',
  held: 'held',
  'dependent-omitted': 'omitted',
  failed: 'failed',
  retained: 'retained',
};
/**
 * One reason a row is held and what would clear it: the notice codes or hold
 * records it names, a record each such row needs, or (a reason this status
 * doesn't know) nothing.
 */
export type HoldReason =
  | { kind: 'named'; reason: string; clears: readonly [string, ...string[]] }
  | { kind: 'per-row'; reason: string; record: string }
  | { kind: 'unclassified'; reason: string };

const list = (text: string) =>
  text
    .split(/,\s*/)
    .map((item) => item.trim())
    .filter(Boolean);
const named = (
  reason: string,
  items: readonly string[],
): HoldReason | undefined => {
  const [first, ...rest] = items;
  return first === undefined
    ? undefined
    : { kind: 'named', reason, clears: [first, ...rest] };
};

const rules: readonly ((text: string) => HoldReason | undefined)[] = [
  (text) => {
    const match = /named holds kept: (.+?) \(([^)]+)\)\./.exec(text);
    return match ? named('named hold', list(match[1] ?? '')) : undefined;
  },
  (text) => {
    const match =
      /lacks reviewed notices: ([^.]+)\./.exec(text) ??
      /Missing or unreviewed required notices: ([^.]+)\./.exec(text);
    return match
      ? named(
          'notice not reviewed',
          list(match[1] ?? '').map((code) => `notice ${code}`),
        )
      : undefined;
  },
  (text) =>
    text.includes('scripted match held:')
      ? {
          kind: 'per-row',
          reason: '#227 scripted match held',
          record: 'a stored assessment or a reviewed #227 exception',
        }
      : undefined,
  (text) =>
    text.includes(
      'reviewed PCGen record (reviewed-pcgen-records.json) is stale',
    )
      ? {
          kind: 'per-row',
          reason: '#227 reviewed PCGen record stale',
          record:
            'its reviewed PCGen record checked again on its current Foundry record',
        }
      : undefined,
  (text) =>
    text.includes('scripted match is stale')
      ? named('#227 scripted match stale', [
          'pnpm catalog:attribution-227-matches --write',
        ])
      : undefined,
  (text) =>
    text.includes('gives no required notice')
      ? {
          kind: 'per-row',
          reason: 'no required notice',
          record: 'a stored assessment',
        }
      : undefined,
  (text) =>
    text.includes('Held under #227: reviewed exception:')
      ? {
          kind: 'per-row',
          reason: '#227 reviewed exception holds it',
          record:
            'a change to its exception in scripts/catalog/attribution/attribution-227.json',
        }
      : undefined,
  (text) =>
    text.startsWith('no declared book and no scripted match')
      ? {
          kind: 'per-row',
          reason: 'no source book known',
          record: 'a declared book or a scripted match',
        }
      : undefined,
  (text) =>
    text.includes('Structure hand review (#716')
      ? {
          kind: 'per-row',
          reason: 'structure hand review (#716)',
          record: 'a structure curation record',
        }
      : undefined,
  // party-gates: what reconciliation would refuse (`reconciliation-holds.ts`).
  (text) => {
    if (!text.includes('Reconciliation refuses it: ')) return undefined;
    if (text.includes('resource discovery accepts no unknown built-in'))
      return {
        kind: 'per-row',
        reason: 'unknown built-in resource key',
        record:
          'a built-in resource key, or an imported resource key outside builtin:',
      };
    if (text.includes('resource discovery accepts no imported'))
      return named('resource discovery refuses its kind', [
        'discovery accepting the kind (#784 accepts companion, familiar and companionFeature resources only)',
      ]);
    if (text.includes('legacy weapon shape'))
      return {
        kind: 'per-row',
        reason: 'legacy weapon profile refused by the candidate adapter',
        record: 'a canonical weapon profile (a shield: slice shield-bash)',
      };
    if (text.includes('not supported by the prepared sheet resolver'))
      return {
        kind: 'per-row',
        reason: 'stored shape refused by the candidate adapter',
        record:
          'a curated stored shape (an item ability: its curation record, #764)',
      };
    return {
      kind: 'per-row',
      reason: 'refused by the candidate adapter',
      record: 'a release body the candidate adapter converts',
    };
  },
  (text) =>
    text.includes('Product Identity: ')
      ? {
          kind: 'per-row',
          reason: 'Product Identity',
          record: 'a reviewed Product Identity decision',
        }
      : undefined,
];

/**
 * The gate's hold text, classified. A review hold may join several reasons
 * (`admission.ts`), so a row can have more than one.
 */
export function holdReasons(text: string): HoldReason[] {
  const reasons = rules.flatMap((rule) => rule(text) ?? []);
  return reasons.length ? reasons : [{ kind: 'unclassified', reason: text }];
}

/** A hold reason and what clears it, as the status prints it. */
export const describeHold = (hold: HoldReason) =>
  hold.kind === 'named'
    ? `${hold.reason}: ${hold.clears.join(', ')}`
    : hold.kind === 'per-row'
      ? `${hold.reason}: needs ${hold.record}`
      : hold.reason;

/** Held rows by reason, most rows first, with what would clear each group. */
function groupHolds(held: readonly { name: string; reason: string }[]) {
  const groups = new Map<
    string,
    {
      rows: number;
      clears: Map<string, number>;
      record?: string;
      names: string[];
    }
  >();
  for (const { name, reason } of held)
    for (const hold of holdReasons(reason)) {
      const group = groups.get(hold.reason) ?? {
        rows: 0,
        clears: new Map<string, number>(),
        names: [],
      };
      group.rows += 1;
      group.names.push(name);
      if (hold.kind === 'named')
        for (const clear of hold.clears)
          group.clears.set(clear, (group.clears.get(clear) ?? 0) + 1);
      if (hold.kind === 'per-row') group.record = hold.record;
      groups.set(hold.reason, group);
    }
  return [...groups]
    .sort(([a, x], [b, y]) => y.rows - x.rows || a.localeCompare(b))
    .map(([reason, { rows, clears, record, names }]) => ({
      reason,
      rows,
      clearedBy: clears.size
        ? [...clears]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([clear, n]) => (n > 1 ? `${clear} (${n} rows)` : clear))
            .join(', ')
        : `${record ?? 'nothing this status knows'} for each: ${names.sort().join(', ')}`,
    }));
}

const groupOrder: readonly PartyGroup[] = [
  'race',
  'racialTraits',
  'classes',
  'archetypes',
  'bloodlinesAndDomains',
  'classFeatures',
  'feats',
  'traits',
  'spells',
  'equipment',
  'companion',
];

type Counts = {
  needed: number;
  admitted: number;
  verified: number;
  unverified: number;
  held: number;
  omitted: number;
  failed: number;
  /** Rows the gate keeps for a retained use of an earlier definition. */
  retained: number;
  /** Rows of the scope the gate reports nothing for. */
  absent: number;
  /** Unmatched names and open races no exception covers. */
  unmatched: number;
  /** Rows the gate does not admit and unmatched names that an exception covers. */
  excepted: number;
  /** Held rows by reason, with what clears them: named codes or records, or a record for each row. */
  heldBy: { reason: string; rows: number; clearedBy: string }[];
  failedBy: { reason: string; rows: string[] }[];
  retainedBy: { reason: string; rows: string[] }[];
};

/** Rows by the gate's reason, reasons and names in order. */
function byReason(rows: readonly { name: string; reason: string }[]) {
  const names = new Map<string, string[]>();
  for (const { name, reason } of rows)
    names.set(reason, [...(names.get(reason) ?? []), name]);
  return [...names]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([reason, rows]) => ({ reason, rows: rows.sort() }));
}

type Gap = { group: PartyGroup; name: string };

/** Each gap the builds leave once, with the characters that leave it, in number order. */
function distinctGaps(builds: PartyBuilds) {
  const gaps = new Map<string, Gap & { characters: string[] }>();
  for (const character of [...builds.characters].sort((a, b) =>
    comparePartyIds(a.id, b.id),
  ))
    for (const { group, name } of partyCharacterGaps(character)) {
      const id = `${group}\0${name}`;
      const gap = gaps.get(id) ?? { group, name, characters: [] };
      gap.characters.push(character.id);
      gaps.set(id, gap);
    }
  return [...gaps.values()];
}

export function partyStatus({
  builds,
  scope,
  gate,
  labels,
  remaps,
  exceptions,
}: PartyStatusInput) {
  const remapped = new Map(remaps.map(({ from, to }) => [from, to]));
  // Each key's class as `classifyGate` gives it, which qualification's gate
  // view reads too: a key in several of the gate's lists has one class.
  const classes = classifyGate(gate);
  const rows = new Map(scope.rows.map((row) => [row.key, row]));
  /** A scope row's gate result, at its release key. */
  const stateOf = (key: string): { state: State; reason: string } => {
    const assessed = classes.get(partyReleaseKey(remapped, key));
    return assessed
      ? { state: stateOfClass[assessed.gate], reason: assessed.reason }
      : { state: 'absent', reason: '' };
  };
  const outgoing = new Map<string, string[]>();
  for (const { from, to } of scope.edges)
    outgoing.set(from, [...(outgoing.get(from) ?? []), to]);
  // Each key's candidate's own class: `classifyGate` without the retained
  // uses, which keep a prior definition for existing uses and make no
  // dependent unavailable (`omitUnavailableDependents` in admission.ts).
  const candidates = classifyGate({ ...gate, retainedExceptions: [] });
  const candidateOf = (key: string) =>
    candidates.get(partyReleaseKey(remapped, key))?.gate;
  /**
   * The rows an omitted row is omitted on: each dependency whose candidate is
   * held or failed, through the dependencies whose candidate is omitted. A
   * retained use is never a cause; a retained candidate, in none of the
   * gate's lists, is not named (the fallback below).
   */
  const causes = (key: string) => {
    const found = new Set<string>();
    const seen = new Set([key]);
    const stack = [key];
    while (stack.length) {
      for (const next of outgoing.get(stack.pop() ?? '') ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        const candidate = candidateOf(next);
        if (candidate === 'held' || candidate === 'failed') found.add(next);
        else if (candidate === 'dependent-omitted') stack.push(next);
      }
    }
    return [...found].sort(
      (a, b) => nameOf(a).localeCompare(nameOf(b)) || (a < b ? -1 : 1),
    );
  };
  const nameOf = (key: string) => rows.get(key)?.name ?? key;
  const describe = (key: string) => {
    const { state, reason } = stateOf(key);
    if (state === 'held')
      return `${nameOf(key)} is held (${holdReasons(reason).map(describeHold).join('; ')})`;
    if (state === 'failed') return `${nameOf(key)} fails (${reason})`;
    if (state === 'omitted')
      return `${nameOf(key)} is omitted on ${causes(key).map(nameOf).join(', ') || 'no held row in the scope'}`;
    if (state === 'retained') return `${nameOf(key)} is retained (${reason})`;
    if (state === 'absent') return `${nameOf(key)} has no gate result`;
    return `${nameOf(key)} is admitted`;
  };
  const gaps = distinctGaps(builds);
  const rule = partyExceptionRule({
    exceptions,
    scope,
    gaps,
    admits: (key) => stateOf(key).state === 'admitted',
  });
  /** The exception that covers a scope row the gate does not admit. */
  const exceptionOf = (key: string) =>
    rule.row(key, stateOf(key).state !== 'admitted');
  /** Whether a row stops its character: neither admitted nor excepted. */
  const stops = (key: string) =>
    stateOf(key).state !== 'admitted' && !exceptionOf(key);
  const count = (keys: readonly string[], gaps: readonly Gap[]): Counts => {
    const counts: Counts = {
      needed: keys.length + gaps.length,
      admitted: 0,
      verified: 0,
      unverified: 0,
      held: 0,
      omitted: 0,
      failed: 0,
      retained: 0,
      absent: 0,
      unmatched: 0,
      excepted: 0,
      heldBy: [],
      failedBy: [],
      retainedBy: [],
    };
    for (const gap of gaps) counts[rule.gap(gap) ? 'excepted' : 'unmatched']++;
    const listed: Record<
      'held' | 'failed' | 'retained',
      { name: string; reason: string }[]
    > = {
      held: [],
      failed: [],
      retained: [],
    };
    for (const key of keys) {
      if (exceptionOf(key)) {
        counts.excepted += 1;
        continue;
      }
      const { state, reason } = stateOf(key);
      counts[state] += 1;
      if (state === 'admitted')
        counts[
          labels.get(partyReleaseKey(remapped, key)) === 'verified'
            ? 'verified'
            : 'unverified'
        ] += 1;
      if (state === 'held' || state === 'failed' || state === 'retained')
        listed[state].push({ name: nameOf(key), reason });
    }
    counts.heldBy = groupHolds(listed.held);
    counts.failedBy = byReason(listed.failed);
    counts.retainedBy = byReason(listed.retained);
    return counts;
  };
  const characters = [...builds.characters]
    .sort((a, b) => comparePartyIds(a.id, b.id))
    .map((character) => {
      const keys = scope.rows
        .filter(({ characters }) => characters.includes(character.id))
        .map(({ key }) => key);
      const gaps = partyCharacterGaps(character);
      const counts = count(keys, gaps);
      const open = [
        ...partyCharacterKeys(character).map(([group, key]) => ({
          group,
          text: stops(key) ? describe(key) : undefined,
        })),
        ...gaps.map((gap) => ({
          group: gap.group,
          text: rule.gap(gap)
            ? undefined
            : gap.group === 'race'
              ? `race not written (${gap.note})`
              : `${gap.name} has no catalog entry (${gap.note})`,
        })),
      ]
        .filter(
          (stop): stop is { group: PartyGroup; text: string } =>
            stop.text !== undefined,
        )
        .sort(
          (a, b) => groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group),
        );
      // A held or failed closure row always omits a root, so a root stops first.
      const closureStop = keys.find(stops);
      const first = open[0]?.text ?? (closureStop && describe(closureStop));
      return {
        id: character.id,
        ...counts,
        ready: first === undefined,
        firstStop: first ?? null,
      };
    });
  const total = count(
    scope.rows.map(({ key }) => key),
    gaps,
  );
  // Each excepted row (by key) and name (by group and name) once, with its
  // exception's reason.
  const excepted = [
    ...scope.rows.flatMap(({ key, name, characters }) => {
      const exception = exceptionOf(key);
      return exception
        ? [
            {
              kind: 'row' as const,
              key,
              subject: exceptionSubject(exception.subject),
              name,
              reason: exception.reason,
              characters: [...characters],
            },
          ]
        : [];
    }),
    ...gaps.flatMap(({ group, name, characters }) => {
      const exception = rule.gap({ group, name });
      return exception
        ? [
            {
              kind: 'gap' as const,
              group,
              subject: exceptionSubject(exception.subject),
              name,
              reason: exception.reason,
              characters,
            },
          ]
        : [];
    }),
  ].sort(
    (a, b) => a.name.localeCompare(b.name) || (a.subject < b.subject ? -1 : 1),
  );
  const omitted = scope.rows
    .filter(
      ({ key, kind }) =>
        (kind === 'class' || kind === 'race') &&
        stateOf(key).state !== 'admitted',
    )
    .map(({ key, kind, name, characters }) => ({
      key,
      kind,
      name,
      characters,
      state: stateOf(key).state,
      on:
        stateOf(key).state === 'omitted'
          ? causes(key).map((cause) => describe(cause))
          : [describe(key)],
    }));
  return {
    scopeVersion: scope.scopeVersion,
    total,
    characters,
    omitted,
    excepted,
    /** Exceptions that cover nothing, each with why (`exception-stale`). */
    stale: rule.stale,
  };
}
export type PartyStatus = ReturnType<typeof partyStatus>;

function countLine(counts: Counts) {
  const parts = [
    `${counts.needed} needed`,
    `${counts.admitted} admitted (${counts.verified} verified, ${counts.unverified} unverified)`,
    `${counts.held} held`,
    `${counts.omitted} omitted`,
    `${counts.failed} failed`,
    `${counts.unmatched} unmatched`,
    `${counts.excepted} excepted`,
    ...(counts.retained ? [`${counts.retained} retained`] : []),
    ...(counts.absent ? [`${counts.absent} without a gate result`] : []),
  ];
  return parts.join(', ');
}

function detailLines(counts: Counts, indent: string) {
  return [
    ...counts.heldBy.map(
      ({ reason, rows, clearedBy }) =>
        `${indent}held, ${reason}: ${rows}; cleared by ${clearedBy}`,
    ),
    ...counts.failedBy.map(
      ({ reason, rows }) => `${indent}failed, ${reason}: ${rows.join(', ')}`,
    ),
    ...counts.retainedBy.map(
      ({ reason, rows }) => `${indent}retained, ${reason}: ${rows.join(', ')}`,
    ),
  ];
}

export function partyStatusLines(status: PartyStatus) {
  return [
    `Total (each row once): ${countLine(status.total)}`,
    ...detailLines(status.total, '  '),
    ...status.excepted.map(
      (item) =>
        `  excepted, ${item.kind === 'row' ? `${item.name} (${item.key})` : item.name}: ${item.reason}`,
    ),
    status.stale.length
      ? 'Stale exceptions (they cover nothing):'
      : 'Stale exceptions (they cover nothing): none',
    ...status.stale.map(({ key, reason }) => `  ${key}: ${reason}`),
    status.omitted.length
      ? 'Classes and races not admitted:'
      : 'Classes and races not admitted: none',
    ...status.omitted.map(
      ({ kind, name, characters, state, on }) =>
        `  ${name} (${kind}; ${characters.join(', ')}): ${state}${state === 'omitted' ? ' on' : ''} ${on.join('; ')}`,
    ),
    'Characters:',
    ...status.characters.flatMap((character) => [
      `  ${character.id}: ${countLine(character)}`,
      ...detailLines(character, '    '),
    ]),
    'Ready (every row admitted or excepted):',
    ...status.characters.map(({ id, ready, firstStop }) =>
      ready ? `  ${id}: ready` : `  ${id}: not ready: ${firstStop}`,
    ),
  ];
}
