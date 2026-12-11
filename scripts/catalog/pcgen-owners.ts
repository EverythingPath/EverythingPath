import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CurationData } from './curation.ts';
import ledgerData from './everythingpath-identities.json' with { type: 'json' };
import {
  locatorKeyOf,
  parseIdentityLedger,
} from './everythingpath-identities.ts';
import { pcgenPin } from './inventory.ts';
import type { PreviewEntry } from './map.ts';
import { pcgenBooks } from './pcgen-books.ts';
import {
  archetypeClassContext,
  mapArchetype,
  mapArchetypeFeature,
  type ArchetypeClassContext,
  type ArchetypeMapping,
} from './pcgen/archetypes.ts';
import {
  buildEffectiveView,
  type PcgenEffectiveView,
} from './pcgen/effective.ts';
import {
  assignPcgenIdentities,
  type PcgenFeatureOptions,
} from './pcgen/identities.ts';
import { inventoryPcgen, type PcgenInventory } from './pcgen/inventory.ts';
import {
  optionSelectionProblems,
  ownerSelectionProblems,
  reviewedOptionSelection,
  reviewedOwnerSelection,
  type PcgenOptionSelector,
  type PcgenOwnerSelector,
  type SelectedOwner,
} from './pcgen/owner-selection.ts';
import {
  readPcgenTree,
  recordsByKey,
  type PcgenRecord,
  type PcgenTree,
} from './pcgen/lst.ts';
import { mapPrestigeClass } from './pcgen/prestige.ts';
import {
  prestigeFeatureRows,
  reviewedPrestigeSchedule,
} from './pcgen/prestige-schedules.ts';
import type { PrestigeReferences } from './pcgen/requirements.ts';
import type { ScheduleClassName } from './pcgen/schedule-model.ts';
import { allIncrementKeys, reviewedSchedule } from './pcgen/schedules.ts';
import {
  applyStructureCuration,
  type OwnedFeature,
  type StructureReviewItem,
  type StructureSubject,
} from './structure-curation.ts';

export type {
  PcgenOptionSelector,
  PcgenOwnerSelector,
} from './pcgen/owner-selection.ts';
type NonEmpty<T> = readonly [T, ...T[]];

/**
 * #716 E1 (design archetype-emission §E): the importer's PCGen owners. Only
 * the owners the reviewed selection names are emitted (`owner-selection.ts`), never the whole corpus
 * (its 1,123 archetypes would pass the inventory budget, design §F): an
 * archetype mapped onto its base class's reviewed schedule (`mapArchetype`),
 * with the features it grants directly (`mapArchetypeFeature`); a prestige
 * class (#716 D1) mapped by `mapPrestigeClass`, with every feature it owns
 * and its features by level from its reviewed schedule
 * (`prestige-schedules.ts`).
 *
 * - The selection passes the rule (`ownerSelectionProblems`), or the import
 *   is refused with every problem it has.
 * - Keys come from the identity ledger only: an owner or feature without a
 *   frozen identity is refused, and one the ledger holds is held.
 * - `sources[].book` is the book's crosswalk code (`pcgen-books.json`), the
 *   code the #227 declared-book path reads; a book outside it is refused.
 * - Each emitted record has an admitted comparison record under its upstream
 *   key, as a Foundry record has, so admission accounts for it.
 * - The structure gate (`applyStructureCuration`) applies drafted and checked
 *   structure records alike (the entries a drafted one marks, the structure
 *   report's `unreviewed`, read unverified; pbl-drafted-applies); an entry
 *   with an item no current record settles is held as hand review, and an
 *   owned feature no current record settles is held, and listed under
 *   `unreviewedFeatures`; never guessed.
 */

/** The reviewed selection without reasons: the owners an import emits by default. */
export const pcgenOwnerSelection: NonEmpty<PcgenOwnerSelector> = [
  selectorOf(reviewedOwnerSelection[0]),
  ...reviewedOwnerSelection.slice(1).map(selectorOf),
];
function selectorOf({
  reason: _reason,
  ...selector
}: SelectedOwner): PcgenOwnerSelector {
  return selector;
}

/** The reviewed option selection without reasons (`reviewedOptionSelection`). */
export const pcgenOptionSelection: readonly PcgenOptionSelector[] =
  reviewedOptionSelection.map(({ reason: _reason, ...selector }) => selector);

/**
 * Each option selector's records, by its file and KEY, in its order, or the
 * keys the tree lacks: an option is one record, never a same-KEY variant of
 * another file.
 */
function optionRecordsOf(tree: PcgenTree, selector: PcgenOptionSelector) {
  const records: PcgenRecord[] = [];
  const missing: string[] = [];
  for (const key of selector.keys) {
    const record = recordsByKey(tree.features, key).find(
      ({ locator }) => locator.file === selector.file,
    );
    if (record) records.push(record);
    else missing.push(key);
  }
  return { records, missing };
}

/** The option selectors' records, as the identity assignment takes them. */
export function featureOptionsOf(
  tree: PcgenTree,
  selectors: readonly PcgenOptionSelector[],
): PcgenFeatureOptions[] {
  return selectors.map((selector) => ({
    className: selector.className,
    records: optionRecordsOf(tree, selector).records,
  }));
}

/**
 * No prestige requirement references a catalog key yet: each feat, class
 * feature, race, spell or class clause stays a readable `unchecked` clause,
 * held as an `uncheckedRequirement` item until a structure record binds the
 * class's `prerequisites` (#716 D1).
 */
const unresolvedReferences: PrestigeReferences = {
  feat: () => undefined,
  classFeature: () => undefined,
  race: () => undefined,
  spell: () => undefined,
  className: () => undefined,
};

/** What one owner emits: its subject, its features, its items and its owned features. */
type OwnerEmission = {
  subject: StructureSubject;
  features: StructureSubject[];
  items: StructureReviewItem[];
  ownedFeatures: OwnedFeature[];
};

/** The PCGen data folder's tree and its fingerprint, as the Foundry inputs have one. */
export async function readPcgenOwnerInputs(path: string) {
  const hash = createHash('sha256');
  const files = (await readdir(path, { recursive: true }))
    .filter((file) => /\.(?:pcc|lst)$/.test(file))
    .map((file) => file.replaceAll('\\', '/'))
    .sort();
  for (const file of files)
    hash
      .update(file)
      .update('\0')
      .update(await readFile(join(path, file), 'utf8'))
      .update('\0');
  return {
    tree: await readPcgenTree(path),
    fingerprint: {
      repo: 'pcgen' as const,
      tag: pcgenPin.commit,
      version: pcgenPin.directory,
      contentSha256: hash.digest('hex'),
    },
  };
}

/** The crosswalk code of a PCGen book title. */
function bookCodeOf(book: string) {
  const row = pcgenBooks.books.find((candidate) => candidate.book === book);
  if (!row) throw new Error(`PCGen book ${book} is not in pcgen-books.json.`);
  return row.code.id;
}

/** A mapped entry's sources with each book as its crosswalk code. */
function declareBookCodes(entry: PreviewEntry) {
  entry.sources = entry.sources.map((source) => ({
    ...source,
    book: bookCodeOf(source.book),
  }));
}

/** Each ledger identity's key, by folded locator, and why a held one is held. */
function frozenIdentities(
  tree: PcgenTree,
  options: readonly PcgenOptionSelector[],
) {
  const reservedKeys = allIncrementKeys();
  const ledger = parseIdentityLedger(ledgerData, { reservedKeys });
  const frozen = new Set(
    ledger.identities.flatMap(({ sources }) => sources.map(locatorKeyOf)),
  );
  const view = buildEffectiveView(tree);
  const inventory = inventoryPcgen(tree);
  const assigned = assignPcgenIdentities({
    inventory,
    view,
    ledger,
    // Book dates only order proposals, and an unfrozen key is refused.
    books: new Map(),
    reservedKeys,
    options: featureOptionsOf(tree, options),
  });
  /** A record's key; one the ledger has not frozen is a problem, its derived key kept to report the rest. */
  const lookup = (
    scope: 'owners' | 'features' | 'options',
    record: PcgenRecord,
  ) => {
    const locator = locatorKeyOf({ source: 'pcgen', locator: record.locator });
    const key = assigned[scope].keys.get(locator);
    const problem = `${record.locator.key} (${record.locator.file}) has no frozen identity in everythingpath-identities.json.`;
    if (!key) throw new Error(problem);
    return {
      key,
      hold: assigned[scope].holds.get(locator),
      problem: frozen.has(locator) ? undefined : problem,
    };
  };
  return { ledger, view, inventory, lookup };
}

/** Why the structure gate holds an entry, by key. */
function structureHoldReasons(
  report: ReturnType<typeof applyStructureCuration>,
) {
  const reasons = new Map<string, string[]>();
  const add = (key: string, reason: string) =>
    reasons.set(key, [...(reasons.get(key) ?? []), reason]);
  for (const item of report.handReview)
    add(item.externalKey, `${item.kind} ${item.id}`);
  for (const feature of report.unreviewedFeatures)
    add(feature.externalKey, `owned feature ${feature.locator}`);
  for (const problem of report.invalid)
    add(problem.externalKey, `invalid ${problem.field}`);
  for (const conflict of report.conflicts)
    add(conflict.externalKey, `competing ${conflict.field}`);
  return reasons;
}

/**
 * What one selector gives: its emission, nothing when the release scope
 * doesn't name it, or why it is refused, kept so that the import names every
 * problem of the selection at once.
 */
type SelectorEmission<T> =
  | { kind: 'emitted'; emission: T }
  | { kind: 'outsideScope' }
  | { kind: 'refused'; problem: string };

const refused = (problem: string) => ({ kind: 'refused', problem }) as const;
const notInTree = (selector: PcgenOwnerSelector) =>
  refused(
    `Selected owner ${selector.key} (${selector.file}) is not in the PCGen tree.`,
  );

/** `Unchained Monk` is PCGen's base class of the `Monk (Unchained)` schedule. */
const scheduleNameOf = (baseClass: string | null) =>
  baseClass?.replace(/^Unchained (.+)$/, '$1 (Unchained)');

/** The archetype mapping context of each class, built once per class. */
function archetypeContexts(tree: PcgenTree, view: PcgenEffectiveView) {
  const contexts = new Map<ScheduleClassName, ArchetypeClassContext>();
  return (className: ScheduleClassName) => {
    const schedule = reviewedSchedule(className);
    if (!schedule) throw new Error(`No reviewed ${className} schedule.`);
    const context =
      contexts.get(className) ??
      archetypeClassContext({ tree, view, schedule });
    contexts.set(className, context);
    return context;
  };
}

/**
 * A selected archetype on its base class's reviewed schedule; refused when
 * the tree has no such record or its base class is another.
 */
function emitArchetype({
  tree,
  inventory,
  contextOf,
  selector,
  keyOf,
  inScope,
  importedRaceKeys,
}: {
  tree: PcgenTree;
  inventory: PcgenInventory;
  contextOf: (className: ScheduleClassName) => ArchetypeClassContext;
  selector: Extract<PcgenOwnerSelector, { kind: 'archetype' }>;
  keyOf: (scope: 'owners' | 'features', record: PcgenRecord) => string;
  inScope: ReadonlySet<string> | undefined;
  importedRaceKeys: ReadonlySet<string> | undefined;
}): SelectorEmission<ArchetypeMapping> {
  const record = tree.archetypes.find(
    ({ locator }) =>
      locator.file === selector.file && locator.key === selector.key,
  );
  if (!record) return notInTree(selector);
  const baseClass =
    inventory.owners.find((owner) => owner.record === record)?.className ??
    null;
  if (scheduleNameOf(baseClass) !== selector.className)
    return refused(
      `${selector.key} (${selector.file}) is a ${baseClass ?? 'classless'} archetype, not a ${selector.className} one.`,
    );
  const externalKey = keyOf('owners', record);
  if (inScope && !inScope.has(externalKey)) return { kind: 'outsideScope' };
  return {
    kind: 'emitted',
    emission: mapArchetype({
      context: contextOf(selector.className),
      record,
      externalKey,
      featureKeyOf: (feature) => keyOf('features', feature),
      ...(importedRaceKeys && { importedRaceKeys }),
    }),
  };
}

/** Each emitted row's review holds: its identity's, then its structure gate's. */
function reviewHoldsOf({
  subjects,
  identityHolds,
  reasons,
}: {
  subjects: readonly StructureSubject[];
  identityHolds: ReadonlyMap<string, string>;
  reasons: ReadonlyMap<string, string[]>;
}) {
  return subjects.flatMap(({ entry: { externalKey } }) => {
    const identity = identityHolds.get(externalKey);
    const parts = reasons.get(externalKey) ?? [];
    return [
      ...(identity
        ? [
            {
              externalKey,
              reason: `Identity held (${identity}) in everythingpath-identities.json.`,
            },
          ]
        : []),
      ...(parts.length
        ? [
            {
              externalKey,
              reason: `Structure hand review (#716 plan §6): ${parts.join('; ')}.`,
            },
          ]
        : []),
    ];
  });
}

/**
 * A selected prestige class (#716 D1) with every feature it owns, the
 * inventory's depth-1 rows of the class, each through `mapArchetypeFeature`,
 * and its features by level from its reviewed schedule: the class's
 * `featuresByLevel` names every one, and the stored adapter refuses a missing
 * one. Refused when the tree has no such block, it has no reviewed schedule
 * or PCGen's gates no longer match its schedule.
 */
function emitPrestigeClass({
  tree,
  view,
  inventory,
  selector,
  keyOf,
  inScope,
}: {
  tree: PcgenTree;
  view: PcgenEffectiveView;
  inventory: PcgenInventory;
  selector: Extract<PcgenOwnerSelector, { kind: 'prestige' }>;
  keyOf: (scope: 'owners' | 'features', record: PcgenRecord) => string;
  inScope: ReadonlySet<string> | undefined;
}): SelectorEmission<OwnerEmission> {
  const record = tree.prestigeClasses.find(
    ({ locator }) =>
      locator.file === selector.file && locator.key === selector.key,
  );
  const effective = record && view.records.get(record);
  if (!record || !effective) return notInTree(selector);
  const externalKey = keyOf('owners', record);
  if (inScope && !inScope.has(externalKey)) return { kind: 'outsideScope' };
  const schedule = reviewedPrestigeSchedule(selector.key);
  if (!schedule)
    return refused(`No reviewed prestige schedule for ${selector.key}.`);
  const { rows, findings } = prestigeFeatureRows({
    tree,
    record,
    owned: inventory.rows.filter((row) => row.owner.record === record),
    schedule,
  });
  if (findings.length)
    return refused(
      `The reviewed ${selector.key} schedule no longer matches PCGen: ${findings.join(' ')}`,
    );
  const features = rows.map(({ classLevel, feature }) => {
    const owned = view.records.get(feature);
    if (!owned) throw new Error(`${feature.locator.key} is forgotten.`);
    return {
      classLevel,
      subject: mapArchetypeFeature({
        effective: owned,
        externalKey: keyOf('features', feature),
      }),
    };
  });
  const mapping = mapPrestigeClass({
    effective: { ...effective, record },
    externalKey,
    references: unresolvedReferences,
    featuresByLevel: features.map(({ classLevel, subject }) => ({
      classLevel,
      externalKey: subject.entry.externalKey,
    })),
  });
  return {
    kind: 'emitted',
    emission: {
      subject: mapping.subject,
      features: features.map(({ subject }) => subject),
      items: mapping.items,
      ownedFeatures: features.map(({ subject }) => ({
        externalKey: subject.entry.externalKey,
        sourceSha256: subject.sourceSha256,
        owner: externalKey,
        locator: subject.locator,
      })),
    },
  };
}

/**
 * A Foundry class feature's selected options (versatile-performance-choice),
 * each mapped as a feature is (`mapArchetypeFeature`) and owned by the
 * feature, so the structure gate holds each until a record settles it.
 * Refused when the tree lacks one of its keys or names one twice. With a
 * release scope, the selector is on only when the scope names the feature,
 * and then refused unless it names every option; a scope without the feature
 * emits none of them, though it may name one another owner grants on its own
 * (the Dragon Yapper's Sing), which that owner emits.
 */
function emitOptions({
  tree,
  view,
  selector,
  keyOf,
  inScope,
}: {
  tree: PcgenTree;
  view: PcgenEffectiveView;
  selector: PcgenOptionSelector;
  keyOf: (scope: 'options', record: PcgenRecord) => string;
  inScope: ReadonlySet<string> | undefined;
}): SelectorEmission<OwnerEmission[]> {
  const name = `The options of ${selector.feature} (${selector.file})`;
  const repeated = selector.keys.filter(
    (key, index) =>
      selector.keys.findIndex(
        (other) => other.toLowerCase() === key.toLowerCase(),
      ) !== index,
  );
  if (repeated.length)
    return refused(`${name} name ${repeated.join(', ')} twice.`);
  const { records, missing } = optionRecordsOf(tree, selector);
  if (missing.length)
    return refused(
      `${name}: ${missing.join(', ')} is not in the PCGen tree.`,
    );
  const keys = records.map((record) => keyOf('options', record));
  if (inScope) {
    if (!inScope.has(selector.feature)) return { kind: 'outsideScope' };
    const unnamed = keys.filter((key) => !inScope.has(key));
    if (unnamed.length)
      return refused(
        `${name}: the release scope names the feature without ${unnamed.join(', ')}.`,
      );
  }
  return {
    kind: 'emitted',
    emission: records.map((record, index) => {
      const effective = view.records.get(record);
      if (!effective) throw new Error(`${record.locator.key} is forgotten.`);
      const subject = mapArchetypeFeature({
        effective,
        externalKey: keys[index] ?? '',
      });
      return {
        subject,
        features: [],
        items: [],
        ownedFeatures: [
          {
            externalKey: subject.entry.externalKey,
            sourceSha256: subject.sourceSha256,
            owner: selector.feature,
            locator: subject.locator,
          },
        ],
      };
    }),
  };
}

/**
 * Emits the selected owners and their features from a PCGen tree: entries,
 * their comparison records, the structure report and the rows the gate holds
 * (`reviewHolds`, which admission holds on, unlike a curation gap's label).
 */
export function emitPcgenOwners({
  tree,
  data,
  selection: selected,
  options: optionSelection,
  reviewed,
  scopeKeys,
  importedRaceKeys,
}: {
  tree: PcgenTree;
  data: CurationData;
  selection?: readonly PcgenOwnerSelector[];
  /**
   * The Foundry class features' options to emit (`pcgenOptionSelection`);
   * none unless named, so the owners' emission is as it was without them.
   * The import names the committed ones (`import.ts`).
   */
  options?: readonly PcgenOptionSelector[];
  /** The reviewed selection the owners' reasons come from; the committed one by default. */
  reviewed?: readonly SelectedOwner[];
  /**
   * A release scope's keys: only the selected owners it names are emitted,
   * and every row they emit must be one of them.
   */
  scopeKeys?: readonly string[];
  /**
   * The race keys the import emits: an archetype's race requirement naming
   * another is held (`archetype-races.ts`). Omitted, the reviewed race map's
   * keys stand, as in a test without the Foundry import.
   */
  importedRaceKeys?: ReadonlySet<string>;
}) {
  const selection = selected ?? pcgenOwnerSelection;
  const options = optionSelection ?? [];
  const { ledger, view, inventory, lookup } = frozenIdentities(tree, options);
  const identityHolds = new Map<string, string>();
  const identityProblems = new Set<string>();
  const keyOf = (
    scope: 'owners' | 'features' | 'options',
    record: PcgenRecord,
  ) => {
    const { key, hold, problem } = lookup(scope, record);
    if (hold) identityHolds.set(key, hold);
    if (problem) identityProblems.add(problem);
    return key;
  };
  const contextOf = archetypeContexts(tree, view);
  const inScope = scopeKeys && new Set(scopeKeys);
  const archetypes = selection.flatMap((selector) =>
    selector.kind === 'archetype'
      ? [
          {
            selector,
            result: emitArchetype({
              tree,
              inventory,
              contextOf,
              selector,
              keyOf,
              inScope,
              importedRaceKeys,
            }),
          },
        ]
      : [],
  );
  const prestige = selection.flatMap((selector) =>
    selector.kind === 'prestige'
      ? [
          {
            selector,
            result: emitPrestigeClass({
              tree,
              view,
              inventory,
              selector,
              keyOf,
              inScope,
            }),
          },
        ]
      : [],
  );
  const optionResults = options.map((selector) =>
    emitOptions({ tree, view, selector, keyOf, inScope }),
  );
  const results = [...archetypes, ...prestige];
  const emitted = results.flatMap(({ selector, result }) =>
    result.kind === 'emitted' ? [{ selector, emission: result.emission }] : [],
  );
  const problems = [
    ...[...results.map(({ result }) => result), ...optionResults].flatMap(
      (result) => (result.kind === 'refused' ? [result.problem] : []),
    ),
    ...identityProblems,
    ...ownerSelectionProblems({
      owners: emitted.map(({ selector, emission }) => {
        const rows = [emission.subject, ...emission.features].map(
          ({ entry }) => entry,
        );
        return {
          selector,
          rows,
          books: rows.flatMap(({ sources }) =>
            sources.map(({ book }) => bookCodeOf(book)),
          ),
          reviewSubjects: emission.items.length + emission.ownedFeatures.length,
        };
      }),
      reviewed,
    }),
    ...optionSelectionProblems(
      optionResults.flatMap((result) =>
        result.kind === 'emitted'
          ? result.emission.map(({ subject: { entry } }) => ({
              entry,
              books: entry.sources.map(({ book }) => bookCodeOf(book)),
            }))
          : [],
      ),
    ),
  ];
  if (problems.length)
    throw new Error(
      `The PCGen owner selection is refused: ${problems.join(' ')}`,
    );
  const mappings: OwnerEmission[] = [
    ...emitted.map(({ emission }) => emission),
    ...optionResults.flatMap((result) =>
      result.kind === 'emitted' ? result.emission : [],
    ),
  ];
  if (inScope && !mappings.length)
    throw new Error(
      'The release scope names no selected PCGen owner; build it without --pcgen.',
    );
  const subjects = [
    ...new Map(
      mappings
        .flatMap(({ subject, features }) => [subject, ...features])
        .map((subject): [string, StructureSubject] => [
          subject.entry.externalKey,
          subject,
        ]),
    ).values(),
  ];
  const outside = subjects
    .map(({ entry }) => entry.externalKey)
    .filter((key) => inScope && !inScope.has(key));
  if (outside.length)
    throw new Error(
      `The selected PCGen owners emit rows the release scope does not name: ${outside.join(', ')}. Regenerate the scope.`,
    );
  for (const { entry } of subjects) declareBookCodes(entry);
  const structure = applyStructureCuration({
    subjects,
    items: mappings.flatMap(({ items }) => items),
    ownedFeatures: mappings.flatMap(({ ownedFeatures }) => ownedFeatures),
    data,
    variantDecisions: ledger.variantDecisions,
  });
  const reviewHolds = reviewHoldsOf({
    subjects,
    identityHolds,
    reasons: structureHoldReasons(structure),
  });
  return {
    entries: subjects.map(({ entry }) => entry),
    records: subjects.map(({ entry }) => ({
      repo: 'pcgen' as const,
      pack: entry.pack,
      path: entry.upstreamKey.slice('pcgen:'.length).split('#')[0] ?? '',
      externalKey: entry.upstreamKey,
      name: entry.name,
      status: 'admitted' as const,
      reason:
        'A chosen #716 owner or a feature it grants (pcgen-owners.ts); release admission remains pending.',
    })),
    structure,
    reviewHolds,
    /** The option selectors that emitted their options (versatile-performance-choice). */
    emittedOptions: options.filter(
      (_selector, index) => optionResults[index]?.kind === 'emitted',
    ),
  };
}
