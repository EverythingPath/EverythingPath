import type { z } from 'zod';
import {
  reviewedRaceEquivalenceChoices,
  selectionImportRule,
} from './selection-import-rules.ts';
import { mapPrerequisites } from './prerequisites.ts';
import type { Prerequisite } from '../../src/lib/character-sheet-prerequisites.ts';
import {
  importedCatalogEntrySchema,
  type fieldProvenanceSchema,
} from '../../src/lib/catalog/imported-entry-schema.ts';
import {
  isReviewedNonCatalogLink,
  isRulesJournalLink,
  sourceDescription,
  sourceBody,
  uuidKey,
  toExternalKey,
  type SourceRecord,
  type LoadedRecord,
  type Unsupported,
} from './records.ts';
export { upstreamRecord, toExternalKey, type LoadedRecord } from './records.ts';
import {
  detailMappers,
  mapItemArmorBonus,
  type PreviewDetail,
} from './details.ts';
import {
  readObject,
  readArray,
  readStrings,
  readText,
  runtimeSkillKey,
  sheetlessSkills,
} from './values.ts';
import {
  isReviewedRacialNaturalArmor,
  refuseStaleReviewedUnsupportedChanges,
  reviewedUnsupportedReason,
  staleReviewedUnsupportedChanges,
} from './racial-trait-rules.ts';
import {
  findReviewedReplacement,
  reviewedStacksWithItself,
  type ReviewedChangeReplacement,
} from './reviewed-change-replacements.ts';
import {
  applyReviewedDescriptionCorrections,
  reviewedDescriptionCorrections,
  type ReviewedDescriptionCorrection,
} from './reviewed-description-corrections.ts';
import type { TraitClassSkillChoiceRecord } from './trait-class-skill-choices.ts';
import { sanitizeDescription } from './sanitize.ts';
import { withOptionPowers } from './option-powers.ts';
import { mapFormula, unmappedChangeReason } from './formula.ts';
import { targetStage, type RuleValue } from '../../src/lib/character-sheet.ts';
import {
  conditionalHelperIds,
  naturalAttackIds,
  packPolicy,
  type ImportKind,
} from './inventory.ts';
import type { CurationOutput } from './curation.ts';
import {
  abilityTraitChanges,
  compare,
  mapRaceProficiencies,
  mapRacialTraitFacts,
  type RacialTraitFacts,
  type RacialTraitPlan,
} from './racial-traits.ts';
import type { ProficiencyGrant } from '../../src/lib/character-sheet-proficiencies.ts';
import { mapClassProficiencies, proficiencyCategory } from './proficiencies.ts';

export type PreviewEntry = {
  externalKey: string;
  upstreamKey: string;
  pack: string;
  name: string;
  detail: PreviewDetail;
  description: string;
  prerequisites?: Prerequisite[];
  prerequisiteText?: string;
  grantsSlots?: {
    kind: 'feat' | 'trait';
    count: number;
    feats?: string[];
    /** S3: the feat types a reviewed schedule's bonus feat slot accepts. */
    featTypes?: string[];
    /** The slot's feats need not meet their prerequisites (the monk's bonus feats). */
    ignoresPrerequisites?: boolean;
  }[];
  /** option-power-rows: the powers an option gives, by key, each at a class level (`withOptionPowers`). */
  grants?: { externalKey: string; classLevel: number }[];
  /** Race identities (stable keys); `oneOf`: the saved choice picks one. */
  countsAsRaces?: string[] | { oneOf: string[] };
  proficiencies?: Exclude<ProficiencyGrant, { choice: true }>[];
  sources: { book: string; pages?: string }[];
  modifiers: (Omit<
    Extract<CurationOutput, { kind: 'modifier' }>,
    'kind' | 'target' | 'bonusType'
  > & { target: string; bonusType: string })[];
  situationalNotes?: Omit<Extract<CurationOutput, { kind: 'note' }>, 'kind'>[];
  /** stats-d1: an applied rule-value record's values, drafted or checked (`applyRuleValueCuration`). */
  ruleValues?: RuleValue[];
  sourceKey?: string;
  /** stats-d2 fix r1: each copy's Modifiers count (a replacement row, drafted or checked, says so). */
  stacksWithItself?: true;
  /** #721: the entry whose attribution this entry takes. */
  attributionFrom?: string;
  unsupported: Unsupported[];
  /** #716: where each field of an `everythingpath/` entry comes from. */
  provenance?: Record<string, z.infer<typeof fieldProvenanceSchema>>;
};
const resourceKinds = new Set<PreviewEntry['detail']['kind']>([
  'creatureType',
  'companionFeature',
  'companion',
  'familiar',
  'eidolonForm',
  'eidolonEvolution',
]);
export function isResource(entry: PreviewEntry) {
  return resourceKinds.has(entry.detail.kind);
}

const buffKinds = new Map<string, ImportKind>([
  ['spell', 'spellEffect'],
  ['feat', 'classFeature'],
  ['item', 'item'],
]);

export function classify({
  source,
  raceBuilderFolders,
}: {
  source: LoadedRecord;
  raceBuilderFolders: Set<string>;
}):
  | { kind: 'admitted'; entryKind: ImportKind }
  | { kind: 'excluded' | 'unassigned'; reason: string } {
  const { repo, pack, record } = source;
  if (record._key.startsWith('!folders!'))
    return {
      kind: 'excluded',
      reason: 'Foundry folder metadata is not catalog content.',
    };
  const policy = packPolicy({ repo, pack });
  if (policy.kind !== 'map')
    return {
      kind: policy.kind === 'exclude' ? 'excluded' : 'unassigned',
      reason: policy.reason,
    };
  if (repo === 'pf1-content' && conditionalHelperIds.has(record._id))
    return {
      kind: 'excluded',
      reason: 'Named Foundry conditional-modifier helper/template (#228).',
    };
  if (
    repo === 'pf1-content' &&
    pack === 'pf-racial-traits' &&
    record.folder &&
    raceBuilderFolders.has(record.folder)
  )
    return {
      kind: 'excluded',
      reason:
        'Advanced Race Guide Race Builder subtree is explicitly excluded.',
    };
  if (policy.family === 'naturalAttacks')
    return naturalAttackIds.has(record._id)
      ? { kind: 'admitted', entryKind: 'item' }
      : {
          kind: 'excluded',
          reason:
            'Only the 12 generic natural attacks and unarmed strike are admitted from monster-abilities.',
        };
  if (policy.family === 'buff') {
    if (record.type !== 'buff')
      return {
        kind: 'unassigned',
        reason: 'Unexpected record type in a buff pack.',
      };
    const entryKind =
      buffKinds.get(readText({ value: record.system.subType })) ?? 'manual';
    return { kind: 'admitted', entryKind };
  }
  const expected: Record<string, string[]> = {
    race: ['race'],
    class: ['class'],
    classFeature: ['feat'],
    feat: ['feat'],
    trait: ['feat'],
    racialTrait: ['feat'],
    item: [
      'equipment',
      'weapon',
      'loot',
      'consumable',
      'container',
      'attack',
      'implant',
    ],
    itemAbility: ['feat'],
    spell: ['spell'],
    creatureType: ['class'],
    companionFeature: ['feat', 'class'],
    companion: ['npc', 'character'],
    familiar: ['npc', 'character'],
    eidolonForm: ['npc', 'character'],
    eidolonEvolution: ['feat', 'class', 'attack'],
  };
  if (!expected[policy.family]?.includes(record.type))
    return {
      kind: 'unassigned',
      reason: `Unexpected ${record.type} record in ${policy.family} inventory.`,
    };
  return { kind: 'admitted', entryKind: policy.family };
}

export function mapEntry({
  source,
  kind,
  resolveKey,
  lookup,
  spellClassTags,
  racial,
  descriptionCorrections = reviewedDescriptionCorrections,
  traitClassSkillChoices,
  changeReplacements,
  unreviewed,
}: {
  source: LoadedRecord;
  kind: ImportKind;
  resolveKey: (key: string) => string | undefined;
  lookup: Map<string, LoadedRecord>;
  spellClassTags: ReadonlySet<string>;
  racial?: RacialTraitPlan;
  descriptionCorrections?: readonly ReviewedDescriptionCorrection[];
  /** trait-cs: the class-skill choice records (default: the committed list). */
  traitClassSkillChoices?: readonly TraitClassSkillChoiceRecord[];
  /** #726: the reviewed change replacements (default: the committed rows). */
  changeReplacements?: readonly ReviewedChangeReplacement[];
  /**
   * pbl-drafted-applies: receives the entry's key when a drafted change
   * replacement applied to it, since a replacement leaves no trace on the
   * entry; the import reports it, which labels the entry unverified.
   */
  unreviewed?: Set<string>;
}): PreviewEntry {
  const { record, pack } = source;
  const upstreamKey = toExternalKey(source);
  const externalKey = resolveKey(upstreamKey) ?? upstreamKey;
  // stats-d2 fix r2: a reviewed unsupported change this record no longer
  // carries would withhold nothing, and its moved change would map.
  const rawChanges = readArray(record.system.changes).map(readObject);
  refuseStaleReviewedUnsupportedChanges(
    staleReviewedUnsupportedChanges({
      changesOf: (key) => (key === upstreamKey ? rawChanges : undefined),
      wholeCorpus: false,
    }),
  );
  const unsupported: Unsupported[] = [];
  const sanitize = createSanitizer({ resolveKey, lookup, unsupported });
  // Reviewed description corrections change only this entry's description
  // (and so the hash an option-power row binds); every derived text keeps
  // reading the raw record.
  const corrected = applyReviewedDescriptionCorrections({
    upstreamKey,
    body: sourceBody({ source }),
    rows: descriptionCorrections,
  });
  unsupported.push(...corrected.issues);
  const description = sanitize(corrected.body);
  const sources = mapSources({ record, unsupported });
  const traitFacts =
    kind === 'racialTrait'
      ? mapRacialTraitFacts({ source, plan: racial, resolveKey })
      : undefined;
  const detail = detailMappers[kind]({
    record,
    upstreamKey,
    resolveKey,
    lookup,
    spellClassTags,
    unsupported,
    racial,
    traitFacts,
    traitClassSkillChoices,
  });
  const context = { record, kind, unsupported, sanitize };
  recordUncuratedContent(context);
  // #719: a race change a standard trait also carries belongs to that trait;
  // a change a trait fact consumes is not also an unmapped Modifier.
  const skipped =
    kind === 'race'
      ? racial?.relocationOf(upstreamKey)?.ownedChanges
      : traitFacts?.consumed;
  const replaced: ReviewedChangeReplacement[] = [];
  const modifiers = [
    ...(traitFacts?.modifiers ?? []),
    ...mapModifiers({
      ...context,
      skipped,
      upstreamKey,
      changeReplacements,
      replaced,
    }),
    ...(kind === 'race' ? raceLandSpeed(record) : []),
    ...(kind === 'item' ? mapItemArmorBonus(record.system) : []),
    ...(kind === 'racialTrait'
      ? relocatedRaceModifiers({ upstreamKey, racial, replaced })
      : []),
  ];
  unsupported.push(...(traitFacts?.unsupported ?? []));
  const proficiencies = proficienciesFor({
    source,
    kind,
    racial,
    traitFacts,
    unsupported,
  });
  if (kind === 'race') {
    reportRaceSpeeds({ record, unsupported });
    reportStaleAbilityTrait({ upstreamKey, racial, unsupported });
  }
  const selectionRule = selectionImportRule({ kind, record });
  const grantsSlots = selectionRule?.grantsSlots ?? traitFacts?.grantsSlots;
  const raceChoice: RaceEquivalenceChoice =
    kind === 'feat'
      ? raceEquivalenceChoice({ upstreamKey, description, racial })
      : { kind: 'noRule' };
  if (raceChoice.kind === 'issue') unsupported.push(raceChoice.issue);
  const countsAsRaces =
    traitFacts?.countsAsRaces ??
    (raceChoice.kind === 'fact' ? raceChoice.countsAsRaces : undefined);
  const stacksWithItself = reviewedStacksWithItself(
    upstreamKey,
    rawChanges,
    changeReplacements,
  );
  // A replacement applies through its Modifier or its stacking.
  const stacking = rawChanges.flatMap((change) => {
    const row = findReviewedReplacement(
      upstreamKey,
      change,
      changeReplacements,
    );
    return row?.stacksWithItself ? [row] : [];
  });
  if ([...replaced, ...stacking].some(({ status }) => status === 'drafted'))
    unreviewed?.add(externalKey);
  // option-power-rows: a mapped option gains its reviewed powers, bound to
  // its description after the reviewed corrections.
  const entry = withOptionPowers({
    body: corrected.body,
    resolveKey,
    unreviewed,
    entry: {
      externalKey,
      upstreamKey,
      pack,
      name: record.name,
      detail,
      description,
      ...(kind === 'feat' || kind === 'trait' || kind === 'class'
        ? mapPrerequisites({ source, lookup, resolveKey })
        : {}),
      ...(grantsSlots ? { grantsSlots } : {}),
      ...(countsAsRaces ? { countsAsRaces } : {}),
      ...(proficiencies?.length ? { proficiencies } : {}),
      sources,
      modifiers,
      ...(stacksWithItself ? { stacksWithItself: true as const } : {}),
      unsupported,
    },
  });
  importedCatalogEntrySchema.parse(entry);
  return entry;
}

/**
 * What a reviewed race-equivalence choice gives an entry: no rule names it;
 * the fact; or, instead of the fact, the issue the import reports.
 */
export type RaceEquivalenceChoice =
  | { kind: 'noRule' }
  | { kind: 'fact'; countsAsRaces: { oneOf: [string, ...string[]] } }
  | { kind: 'issue'; issue: Unsupported };

/**
 * A reviewed race-equivalence choice (`reviewedRaceEquivalenceChoices`): one
 * of the imported races of the rule's creature type, other than its excepted
 * race, by stable key in code-point order. Two conditions give the issue
 * instead, each with its own reason: a description that lacks either of the
 * rule's sentences (the reason names the rule and the missing sentence); and,
 * with both sentences present, an import with no race of that type but the
 * excepted one (the reason says it has no such race other than the
 * excepted one in these inputs).
 */
function raceEquivalenceChoice({
  upstreamKey,
  description,
  racial,
}: {
  upstreamKey: string;
  description: string;
  racial: RacialTraitPlan | undefined;
}): RaceEquivalenceChoice {
  const rule = reviewedRaceEquivalenceChoices.find(
    (row) => row.upstreamKey === upstreamKey,
  );
  if (!rule) return { kind: 'noRule' };
  const races = [...(racial?.races ?? new Map<string, LoadedRecord>())];
  const oneOf = races
    .filter(([, race]) =>
      readStrings(race.record.system.creatureTypes).includes(rule.creatureType),
    )
    .map(([key]) => racial?.stableKeyOf(key) ?? key)
    .filter((key) => key !== rule.except)
    .sort(compare);
  const missing = rule.sentences.filter(
    (sentence) => !description.includes(sentence),
  );
  const excepted =
    races.find(
      ([key]) => (racial?.stableKeyOf(key) ?? key) === rule.except,
    )?.[1].record.name ?? rule.except;
  const issue = (reason: string): RaceEquivalenceChoice => ({
    kind: 'issue',
    issue: { field: 'countsAsRaces', reason },
  });
  if (missing.length)
    return issue(
      `The reviewed race equivalence of ${rule.name} no longer matches its description, which lacks: ${missing.join(' ')}`,
    );
  const [first, ...rest] = oneOf;
  if (first === undefined)
    return issue(
      `The reviewed race equivalence of ${rule.name} has no ${rule.creatureType} race other than ${excepted} in these inputs.`,
    );
  return { kind: 'fact', countsAsRaces: { oneOf: [first, ...rest] } };
}

/**
 * #721: a race's reviewed ability score trait. It carries the race record's own
 * fixed ability changes, mapped as the race's, and takes the race's citation;
 * its upstream key is the race's.
 */
export function mapRaceAbilityTrait({
  source,
  racial,
  resolveKey,
  lookup,
  unreviewed,
}: {
  source: LoadedRecord;
  racial?: RacialTraitPlan;
  resolveKey: (key: string) => string | undefined;
  lookup: ReadonlyMap<string, LoadedRecord>;
  /** As `mapEntry`'s: the trait's key when a drafted replacement applied. */
  unreviewed?: Set<string>;
}): PreviewEntry | undefined {
  const upstreamKey = toExternalKey(source);
  const trait = racial?.abilityTraitOf(upstreamKey);
  if (!trait) return undefined;
  const { record, pack } = source;
  const unsupported: Unsupported[] = [];
  const sources = mapSources({ record, unsupported });
  const line = abilityLineHtml({
    description: sourceDescription(record),
    heading: trait.heading,
  });
  const sanitize = createSanitizer({ resolveKey, lookup, unsupported });
  const replaced: ReviewedChangeReplacement[] = [];
  const modifiers = mapChangesDiscardingUnsupported({
    record,
    kind: 'race',
    changes: abilityTraitChanges(trait),
    upstreamKey,
    replaced,
  });
  if (replaced.some(({ status }) => status === 'drafted'))
    unreviewed?.add(trait.key);
  const entry = {
    externalKey: trait.key,
    upstreamKey,
    // Its attribution is the race's (admission.ts).
    attributionFrom: trait.raceKey,
    pack,
    name: trait.name,
    detail: {
      kind: 'racialTrait' as const,
      bonusSkillRanksPerLevel: 0,
      raceKeys: [trait.raceKey],
      standard: true,
      replaces: [],
    },
    // The race description's own ability line, or else the trait's name.
    description: line ? sanitize(line) : `<p>${escapeHtml(trait.name)}</p>`,
    sources,
    modifiers,
    unsupported,
  };
  importedCatalogEntrySchema.parse(entry);
  return entry;
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * #721: the list item or paragraph of a race description whose leading bold
 * text is the ability line's heading, such as "Ability Score Modifiers", as a
 * paragraph.
 */
function abilityLineHtml({
  description,
  heading,
}: {
  description: string;
  heading: string;
}) {
  const plain = (html: string) =>
    html
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/:\s*$/, '')
      .trim();
  const body = [...description.matchAll(/<(li|p)>([\s\S]*?)<\/\1>/g)]
    .map(([, , item = '']) => item)
    .find((item) => {
      const strong = /^\s*<strong>([\s\S]*?)<\/strong>/.exec(item);
      return strong ? plain(strong[1] ?? '') === heading : false;
    });
  return body === undefined ? undefined : `<p>${body}</p>`;
}

/** #721: a reviewed ability score trait rule that no longer matches the race. */
function reportStaleAbilityTrait({
  upstreamKey,
  racial,
  unsupported,
}: {
  upstreamKey: string;
  racial?: RacialTraitPlan;
  unsupported: Unsupported[];
}) {
  const row = racial?.relocationOf(upstreamKey)?.abilityTraitRow;
  if (row?.status !== 'stale') return;
  unsupported.push({
    field: 'raceAbilityTrait',
    reason: `The reviewed ability score trait rule no longer matches this race record, so its ability changes stay on the race: ${row.reason ?? 'stale'}`,
    value: { trait: row.trait, evidence: row.evidence },
  });
}

/**
 * The Modifiers a record's given raw changes map to. Changes that do not map
 * are discarded, not reported.
 */
export function mapChangesDiscardingUnsupported({
  record,
  kind,
  changes,
  upstreamKey,
  replaced,
}: {
  record: SourceRecord;
  kind: ImportKind;
  changes: unknown[];
  upstreamKey?: string;
  /** Receives each reviewed replacement a mapped Modifier took its formula from. */
  replaced?: ReviewedChangeReplacement[];
}) {
  return mapModifiers({
    record: { ...record, system: { ...record.system, changes } },
    kind,
    unsupported: [],
    upstreamKey,
    replaced,
  });
}

/**
 * #719: the race changes the plan moves onto this standard trait, because no
 * change of the trait on that target maps, mapped as the race's own.
 */
function relocatedRaceModifiers({
  upstreamKey,
  racial,
  replaced,
}: {
  upstreamKey: string;
  racial?: RacialTraitPlan;
  replaced?: ReviewedChangeReplacement[];
}) {
  const moved = racial?.movedChangesOf(upstreamKey);
  return moved
    ? mapChangesDiscardingUnsupported({
        record: moved.race.record,
        kind: 'race',
        changes: moved.changes,
        upstreamKey: toExternalKey(moved.race),
        replaced,
      })
    : [];
}

type MappingContext = {
  record: SourceRecord;
  kind: ImportKind;
  unsupported: Unsupported[];
  sanitize: (value: string) => string;
};

function createSanitizer({
  resolveKey,
  lookup,
  unsupported,
}: {
  resolveKey: (key: string) => string | undefined;
  lookup: ReadonlyMap<string, LoadedRecord>;
  unsupported: Unsupported[];
}) {
  const imported = (key: string) =>
    resolveKey(key) !== undefined && lookup.has(key);
  const sanitize = (value: string) =>
    sanitizeDescription({
      html: value,
      isTextReference: (uuid) =>
        isRulesJournalLink(uuid) ||
        isReviewedNonCatalogLink(uuid, { imported }),
      link: (uuid) => {
        const upstream = uuidKey(uuid);
        const key = upstream && resolveKey(upstream);
        const target = upstream && lookup.get(upstream);
        if (!key || !target) {
          unsupported.push({
            field: 'description.link',
            reason: 'Unresolved catalog link stripped.',
            value: uuid,
          });
          return undefined;
        }
        return { key, name: target.record.name };
      },
    });
  return sanitize;
}

function mapSources({
  record: { system },
  unsupported,
}: Pick<MappingContext, 'record' | 'unsupported'>) {
  return readArray(system.sources).flatMap((value) => {
    const source = readObject(value);
    const book =
      readText({ value: source.id }) || readText({ value: source.name });
    const pages =
      typeof source.pages === 'string' || typeof source.pages === 'number'
        ? String(source.pages)
        : undefined;
    if (!source.id)
      unsupported.push({
        field: 'sources',
        reason:
          'Upstream custom source requires attribution review; no product code has been inferred.',
        value: {
          name: readText({ value: source.name }),
          date: readText({ value: source.date }),
          publisher: readText({ value: source.publisher }),
          url: /^https?:\/\//.test(readText({ value: source.url }))
            ? readText({ value: source.url })
            : '',
          pages,
        },
      });
    return book ? [{ book, ...(pages === undefined ? {} : { pages }) }] : [];
  });
}

function recordUncuratedContent({
  record,
  kind,
  unsupported,
  sanitize,
}: MappingContext) {
  const system = record.system;
  const contentFields = [
    'actions',
    'associations',
    'armorProf',
    'weaponProf',
    'links',
    'changes',
    'contextNotes',
    'classSkills',
    'hd',
    'bab',
    'savingThrows',
    'skillsPerLevel',
    'customHD',
    'customSkillFormula',
    'attributes',
    'traits',
    'skills',
    'speeds',
    'languages',
    'creatureTypes',
    'creatureSubtypes',
    'material',
    'uses',
    'weaponSubtype',
    'held',
    'properties',
  ];
  const forbidden = new Set([
    'script',
    'scripts',
    'scriptCalls',
    'command',
    'macro',
    'macros',
    'flags',
    '_stats',
    'img',
    'token',
    'prototypeToken',
    'spellbooks',
  ]);
  function retainContent({
    value,
    path = [],
    depth = 0,
  }: {
    value: unknown;
    path?: string[];
    depth?: number;
  }): unknown {
    if (depth > 20) return '[Nested content omitted]';
    if (typeof value === 'string') {
      const field = path.at(-1);
      const parent = path.at(-2);
      const isHtml =
        field === 'description' ||
        (parent === 'description' &&
          ['value', 'unidentified'].includes(field ?? '')) ||
        (parent === 'contextNotes' && field === 'text') ||
        (parent === 'conditionals' && field === 'name');
      return isHtml ? sanitize(value) : value;
    }
    if (
      value === null ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    )
      return value;
    if (Array.isArray(value))
      return value.map((item) =>
        retainContent({ value: item, path, depth: depth + 1 }),
      );
    return Object.fromEntries(
      Object.entries(readObject(value))
        .filter(([key]) => !forbidden.has(key))
        .map(([key, item]) => [
          key,
          retainContent({
            value: item,
            path: [...path, key],
            depth: depth + 1,
          }),
        ]),
    );
  }
  // trait-cs: a trait's class skills are mapped (`mapTrait`), not retained.
  const interpreted =
    kind === 'trait'
      ? ['changes', 'contextNotes', 'classSkills']
      : ['changes', 'contextNotes'];
  const uncuratedFields = contentFields.filter(
    (field) => system[field] !== undefined && !interpreted.includes(field),
  );
  if (uncuratedFields.length)
    unsupported.push({
      field: 'gameContent',
      reason:
        'Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.',
      value: Object.fromEntries(
        uncuratedFields.map((field) => [
          field,
          retainContent({ value: system[field], path: [field] }),
        ]),
      ),
    });
  if (resourceKinds.has(kind) && record.items?.length)
    unsupported.push({
      field: 'embeddedItems',
      reason:
        'Actor-owned embedded content retained for companion curation; these IDs are not global catalog identities.',
      value: record.items.map((item) => {
        const system = readObject(item.system);
        return {
          id: readText({ value: item._id }),
          name: readText({ value: item.name }),
          type: readText({ value: item.type }),
          description: sanitize(
            readText({ value: readObject(system.description).value }),
          ),
          content: Object.fromEntries(
            contentFields
              .filter((field) => system[field] !== undefined)
              .map((field) => [
                field,
                retainContent({ value: system[field], path: [field] }),
              ]),
          ),
        };
      }),
    });
}

const landOnly = 'The sheet computes land speed only';
// What each other movement mode would also give, per the PRD skill
// descriptions: Climb and Swim (CRB pp. 90, 108) and Fly (CRB p. 96). Land
// speed is the race's `base` Modifier (`raceLandSpeed`).
const speedReasons: Record<string, string> = {
  climb: `${landOnly}; the climb speed and its +8 racial bonus on Climb checks stay prose.`,
  swim: `${landOnly}; the swim speed and its +8 racial bonus on Swim checks to perform a special action or avoid a hazard stay prose.`,
  fly: `${landOnly}; the fly speed, its maneuverability modifier on Fly checks and Fly as a class skill stay prose.`,
  burrow: `${landOnly}; the burrow speed stays prose.`,
};

/**
 * #720: a creature type's structured proficiency categories (Outsider's
 * simple and martial weapons). Any other string stays prose and is reported.
 */
function mapCategoryProficiencies({
  record: { system },
  unsupported,
}: Pick<MappingContext, 'record' | 'unsupported'>) {
  return (['weaponProf', 'armorProf'] as const).flatMap((field) =>
    readArray(system[field]).flatMap((value) => {
      const category = proficiencyCategory(value);
      if (category) return [{ category }];
      unsupported.push({
        field,
        reason: 'Not a proficiency category key; it stays prose.',
        value,
      });
      return [];
    }),
  );
}

/**
 * class-proficiencies (#720): a class's categories and the named weapons the
 * plan's pinned weapon base types resolve; the rest is reported as prose.
 */
function classProficiencies({
  source,
  racial,
  unsupported,
}: {
  source: LoadedRecord;
  racial?: RacialTraitPlan;
  unsupported: Unsupported[];
}) {
  const mapped = mapClassProficiencies({
    record: source.record,
    weaponBaseTypes: racial?.weaponBaseTypes ?? new Map(),
  });
  unsupported.push(...mapped.unsupported);
  return mapped.proficiencies;
}

/**
 * A record's structured proficiencies: a Racial Trait's, a race's ownerless
 * weapon familiarity (#720), a creature type's categories (#720) or a
 * class's categories and named weapons (class-proficiencies, #720).
 */
function proficienciesFor({
  source,
  kind,
  racial,
  traitFacts,
  unsupported,
}: {
  source: LoadedRecord;
  kind: ImportKind;
  racial?: RacialTraitPlan;
  traitFacts?: Pick<RacialTraitFacts, 'proficiencies'>;
  unsupported: Unsupported[];
}) {
  if (kind === 'racialTrait') return traitFacts?.proficiencies;
  if (kind === 'creatureType')
    return mapCategoryProficiencies({ record: source.record, unsupported });
  if (kind === 'class')
    return classProficiencies({ source, racial, unsupported });
  if (kind !== 'race') return undefined;
  const race = mapRaceProficiencies({ source, plan: racial });
  unsupported.push(...(race?.unsupported ?? []));
  return race?.proficiencies;
}

/**
 * stats-d2 (owner 2026-11-17): a race's land speed is its base speed, a
 * `base` Modifier on `speed.land` (GLOSSARY: Land speed).
 */
function raceLandSpeed({ system }: SourceRecord): PreviewEntry['modifiers'] {
  const land = readObject(system.speeds).land;
  return typeof land === 'number' && Number.isSafeInteger(land) && land > 0
    ? [{ target: 'speed.land', bonusType: 'base', value: land }]
    : [];
}

/** #720: every race speed but land is reported; the sheet has none. */
function reportRaceSpeeds({
  record: { system },
  unsupported,
}: Pick<MappingContext, 'record' | 'unsupported'>) {
  const speeds = readObject(system.speeds);
  // Foundry reads an empty maneuverability as average.
  const maneuverability =
    readText({ value: speeds.flyManeuverability }) || 'average';
  for (const [mode, reason] of Object.entries(speedReasons)) {
    const speed = speeds[mode];
    if (typeof speed !== 'number') continue;
    unsupported.push({
      field: 'speeds',
      reason,
      value: {
        [mode]: speed,
        ...(mode === 'fly' ? { flyManeuverability: maneuverability } : {}),
      },
    });
  }
}

const speedTargets = new Set([
  'landSpeed',
  'climbSpeed',
  'swimSpeed',
  'flySpeed',
  'burrowSpeed',
]);

/**
 * #720: why a raw change has no runtime target, when the reason is known. The
 * sheet has no climb, swim, fly or burrow speed, spell resistance, Artistry
 * or Lore statistic, and a race's land speed is its own base (stats-d2).
 */
function unsupportedChangeReason({
  sourceTarget,
  isRacial,
  isSet,
  reviewed,
}: {
  sourceTarget: string;
  isRacial: boolean;
  isSet: boolean;
  reviewed?: string;
}) {
  if (reviewed) return reviewed;
  if (
    sourceTarget.startsWith('skill.') &&
    sheetlessSkills.has(sourceTarget.slice(6))
  )
    return 'The sheet has no Artistry or Lore skill; this change contributes nothing.';
  // Other kinds keep the general reason, so their reviewed content stays.
  if (!isRacial)
    return sourceTarget === 'landSpeed' && isSet
      ? "Foundry's `set` operator replaces the land speed; it is not an additive Modifier and contributes nothing."
      : undefined;
  const speed = racialSpeedReason(sourceTarget);
  if (speed) return speed;
  if (sourceTarget === 'spellResist')
    return 'The sheet has no spell resistance statistic; this spell resistance stays prose.';
  if (isSet)
    return "Foundry's `set` operator replaces a value; it is not an additive Modifier and contributes nothing.";
  return undefined;
}

/**
 * stats-d2: a race's or Racial Trait's speed change stays prose. The race's
 * own base speed is land speed's base, so a land speed change (a `set`, or a
 * `base` restating it) would count it twice; no other mode is computed.
 */
function racialSpeedReason(sourceTarget: string) {
  if (sourceTarget === 'landSpeed')
    return "The race's own base speed gives land speed; this racial trait's speed change stays prose.";
  return speedTargets.has(sourceTarget)
    ? `${landOnly}; this speed change stays prose.`
    : undefined;
}

const bonusTypeAliases: Record<string, string> = {
  enh: 'enhancement',
  nat: 'naturalArmor',
  def: 'deflection',
  luck: 'luck',
};

/**
 * A raw change's bonus type. #720: race and Racial Trait natural armor is a
 * natural armor bonus to AC, whatever Foundry's type (`base`, `racial` or
 * `untyped`), unless the source states a racial bonus to natural armor.
 */
function changeBonusType({
  raw,
  isRacial,
  upstreamKey,
}: {
  raw: Record<string, unknown>;
  isRacial: boolean;
  upstreamKey?: string;
}) {
  const type = readText({ value: raw.type });
  // stats-d2: a `base` land speed change outside a race is an untyped bonus
  // (Fast Movement "stacks with any other bonuses", CRB barbarian.html:381);
  // only a race's speed is the `base`.
  if (raw.target === 'landSpeed' && type === 'base') return 'untyped';
  if (
    isRacial &&
    raw.target === 'nac' &&
    !(upstreamKey && isReviewedRacialNaturalArmor(upstreamKey, raw))
  )
    return 'naturalArmor';
  return bonusTypeAliases[type] ?? type;
}

function mapModifiers({
  record: { system },
  kind,
  unsupported,
  skipped,
  upstreamKey,
  changeReplacements,
  replaced,
}: Omit<MappingContext, 'sanitize'> & {
  skipped?: ReadonlySet<number>;
  upstreamKey?: string;
  changeReplacements?: readonly ReviewedChangeReplacement[];
  /** Receives each reviewed replacement a mapped Modifier took its formula from. */
  replaced?: ReviewedChangeReplacement[];
}) {
  const modifiers: PreviewEntry['modifiers'] = [];
  const targets: Record<string, string> = {
    str: 'ability.str',
    dex: 'ability.dex',
    con: 'ability.con',
    int: 'ability.int',
    wis: 'ability.wis',
    cha: 'ability.cha',
    ac: 'ac',
    aac: 'ac.armor',
    sac: 'ac.shield',
    nac: 'ac.natural',
    fort: 'save.fort',
    ref: 'save.ref',
    will: 'save.will',
    allSavingThrows: 'saves',
    skills: 'skills',
    attack: 'attack',
    mattack: 'attack.melee',
    rattack: 'attack.ranged',
    damage: 'damage',
    wdamage: 'damage',
    mwdamage: 'damage.melee',
    rwdamage: 'damage.ranged',
    bab: 'bab',
    cmb: 'cmb',
    cmd: 'cmd',
    init: 'init',
    mhp: 'hp',
    landSpeed: 'speed.land',
    allChecks: '',
  };
  const bonusTypes = new Set([
    'alchemical',
    'armor',
    'circumstance',
    'competence',
    'deflection',
    'dodge',
    'enhancement',
    'inherent',
    'insight',
    'luck',
    'morale',
    'naturalArmor',
    'profane',
    'racial',
    'resistance',
    'sacred',
    'shield',
    'size',
    'trait',
    'untyped',
  ]);
  for (const [index, change] of readArray(system.changes).entries()) {
    if (skipped?.has(index)) continue;
    const raw = readObject(change);
    const sourceTarget = readText({ value: raw.target });
    const skill = sourceTarget.startsWith('skill.')
      ? runtimeSkillKey(sourceTarget.slice(6))
      : undefined;
    const target = skill ?? targets[sourceTarget];
    const isRacial = kind === 'race' || kind === 'racialTrait';
    const bonusType = changeBonusType({ raw, isRacial, upstreamKey });
    // #726: a reviewed replacement stands in for a contradicted raw formula.
    const replacement = upstreamKey
      ? findReviewedReplacement(upstreamKey, raw, changeReplacements)
      : undefined;
    const value = mapFormula({
      input: replacement?.formula ?? readText({ value: raw.formula }),
      classTag: readText({ value: system.class }) || undefined,
      allowCasterLevel: kind === 'spellEffect' || target === 'casterLevel',
    });
    const stage = targetStage(target ?? '');
    const sameStage =
      typeof value === 'string' &&
      ((stage <= 2 && value.includes('@ability.')) ||
        (stage <= 3 && /@(?:bab|hitDice)\b/.test(value)) ||
        (stage <= 4 && value.includes('@casterLevel.')) ||
        (kind !== 'spellEffect' && stage < 4 && /@casterLevel\b/.test(value)));
    const reason = unsupportedChangeReason({
      sourceTarget,
      isRacial,
      // #719/#720: a `set` change replaces a value; it is not an additive
      // Modifier (Normal Speed (Vanara) sets a climb speed as `skill.clm`).
      // Other kinds refuse it on land speed only (stats-d2).
      isSet: raw.operator === 'set',
      reviewed: upstreamKey
        ? reviewedUnsupportedReason(upstreamKey, raw)
        : undefined,
    });
    if (
      !reason &&
      target &&
      bonusTypes.has(bonusType) &&
      value !== undefined &&
      !sameStage &&
      kind !== 'spell'
    ) {
      if (replacement) replaced?.push(replacement);
      modifiers.push({
        target,
        bonusType,
        value: typeof value === 'number' ? value : { formula: value },
        ...(replacement?.condition
          ? { condition: { ...replacement.condition } }
          : {}),
      });
    } else
      unsupported.push({
        field: 'changes',
        reason: reason ?? unmappedChangeReason,
        value: {
          target: sourceTarget,
          formula: readText({ value: raw.formula }),
          type: readText({ value: raw.type }),
          // #720: a race's or trait's `set` change is told apart.
          ...(isRacial && typeof raw.operator === 'string' && raw.operator
            ? { operator: raw.operator }
            : {}),
        },
      });
  }
  return modifiers;
}
