import { preparedItemWeapon } from '../../src/lib/catalog/imported-item';
import { ConvexError } from 'convex/values';
import { validate } from 'convex-helpers/validators';
import type { Doc, Id } from '../_generated/dataModel';
import type { ReadCtx } from '../types';
import { catalogEntryValidator } from '../schema';
import {
  releaseByteCount,
  isObject,
  retirementKeyPrefix,
} from '../../src/lib/catalog/release-schema';
import {
  importedCatalogEntrySchema,
  type EntryVerification,
  type ImportedClassFeatureSpellcasting,
  type ImportedPickPrompt,
} from '../../src/lib/catalog/imported-entry-schema';
import {
  importedArchetypeKeys,
  preparedArchetypeDetail,
  type PreparedFeatureReference,
} from '../../src/lib/catalog/imported-archetype';
import type { z } from 'zod';
import { catalogReleaseLimits } from '../../src/lib/catalog/release-limits';
import type { ReleaseRanges } from './catalogReleaseRanges';
const maxDefinitionRows = catalogReleaseLimits.definitionRows;
const maxCandidateReadBytes = catalogReleaseLimits.candidateReadBytes;
export { retirementKeyPrefix };
export const retirementKeyEnd = 'retirement;';
export function readRetiredDefinition(
  ctx: ReadCtx,
  releaseId: Id<'catalogRelease'>,
  ruleIdentity: string,
) {
  return releaseRow(
    ctx,
    releaseId,
    'report',
    `${retirementKeyPrefix}${ruleIdentity}`,
  );
}
export async function releaseRow(
  ctx: ReadCtx,
  releaseId: Id<'catalogRelease'>,
  kind: 'definition' | 'resource' | 'report',
  key: string,
) {
  return ctx.db
    .query('catalogReleaseRow')
    .withIndex('by_releaseId_and_kind_and_key', (q) =>
      q.eq('releaseId', releaseId).eq('kind', kind).eq('key', key),
    )
    .unique();
}

/**
 * The largest operand one definition, Spell or list reached at a per-key
 * guard, and that key; `{ count: 0, key: null }` when the guard compared
 * nothing.
 */
export type LimitReach = { count: number; key: string | null };
/** The per-key limits a budget records what its guards compared for. */
export type PerKeyLimit =
  | 'definitionRows'
  | 'spellReferenceRows'
  | 'listedSpellReasons';

export type CandidateReadBudget = {
  bytes: number;
  accountRead?: (value: unknown) => void;
  /** The largest operand each per-key guard on this budget compared. */
  reached?: Partial<Record<PerKeyLimit, LimitReach>>;
};

/** What the guards of `limit` on this budget reached, or none. */
export function limitReachOf(
  budget: CandidateReadBudget,
  limit: PerKeyLimit,
): LimitReach {
  return budget.reached?.[limit] ?? { count: 0, key: null };
}

/**
 * Records the operand a guard of `limit` compared for `key`; the budget keeps
 * the largest, and the first key to reach it.
 */
export function recordLimitReach(
  budget: CandidateReadBudget,
  limit: PerKeyLimit,
  reach: { count: number; key: string },
) {
  const reached = (budget.reached ??= {});
  const known = reached[limit];
  if (!known || reach.count > known.count) reached[limit] = reach;
}

/**
 * The definitionRows guard: records `count` for the definition, then refuses
 * with `message` when it is over the limit.
 */
function checkDefinitionRows(
  budget: CandidateReadBudget,
  definition: Doc<'catalogEntry'>,
  { count, message }: { count: number; message: string },
) {
  recordLimitReach(budget, 'definitionRows', {
    count,
    key: definition.ruleIdentity,
  });
  if (count > maxDefinitionRows) throw new ConvexError(message);
}

/**
 * The width `candidateReadByteCount` gives every `_creationTime`: the longest
 * form a positive double below 10^13 prints in JavaScript (17 significant
 * digits and a point), so every creation time from 2001 to 2286.
 */
const creationTimeWidth = 18;
/**
 * The candidate read budget's count of one read value: `releaseByteCount`'s
 * bytes, with every `_creationTime` it holds (at the top level, in an array
 * or nested) counted at `creationTimeWidth`, or as printed when longer. A
 * creation time prints shorter or longer with the documents inserted before
 * it (convex-test adds 0.001 to the last one on a stopped clock); ids are
 * fixed-length, so the count no longer moves when other documents are added,
 * and it is never below the bytes the value holds. It lives here, outside
 * the release builder's parser inputs (`catalogImplementationInputs`), so
 * release fingerprints do not depend on it.
 */
export function candidateReadByteCount(value: unknown): number {
  return releaseByteCount(value) + creationTimePadding(value);
}
/** The bytes that widen each `_creationTime` in `value` to `creationTimeWidth`. */
function creationTimePadding(value: unknown): number {
  if (Array.isArray(value))
    return value.reduce<number>(
      (sum, item) => sum + creationTimePadding(item),
      0,
    );
  if (!isObject(value)) return 0;
  let padding = 0;
  for (const [key, item] of Object.entries(value))
    padding +=
      key === '_creationTime' && typeof item === 'number'
        ? Math.max(0, creationTimeWidth - JSON.stringify(item).length)
        : creationTimePadding(item);
  return padding;
}

export function recordCandidateRead(
  budget: CandidateReadBudget,
  value: unknown,
  isNewRead = true,
) {
  if (isNewRead) budget.accountRead?.(value);
  budget.bytes += candidateReadByteCount(value);
  if (budget.bytes > maxCandidateReadBytes)
    throw new ConvexError('Candidate exceeds representative read byte limit');
}

type ImportedDefinition = z.infer<typeof importedCatalogEntrySchema>;

async function candidateClassDetail(
  context: CandidateContext,
  detail: Extract<ImportedDefinition['detail'], { kind: 'class' }>,
) {
  const { definition, budget } = context;
  checkDefinitionRows(budget, definition, {
    count: detail.featuresByLevel.length,
    message: `Candidate features exceed ${maxDefinitionRows} for ${definition.ruleIdentity}`,
  });
  const featuresByLevel: {
    classLevel: number;
    catalogEntryId: Id<'catalogEntry'>;
  }[] = [];
  for (const feature of detail.featuresByLevel) {
    const target = await referencedGlobal(context, feature.externalKey);
    recordCandidateRead(budget, target);
    if (!target)
      throw new ConvexError(
        `Candidate feature ${feature.externalKey} is unavailable for ${definition.ruleIdentity}`,
      );
    featuresByLevel.push({
      classLevel: feature.classLevel,
      catalogEntryId: target._id,
    });
  }
  // unchained-link: an Unchained class's original, from its key to the
  // stored class, as its features are resolved. A body that names none
  // leaves the stored detail's as it is.
  let counterpart: { counterpartOf: Id<'catalogEntry'> } | undefined;
  if (detail.counterpartOf !== undefined) {
    const target = await referencedGlobal(context, detail.counterpartOf);
    recordCandidateRead(budget, target);
    if (target?.detail.kind !== 'class')
      throw new ConvexError(
        `Candidate counterpart ${detail.counterpartOf} is unavailable for ${definition.ruleIdentity}`,
      );
    counterpart = { counterpartOf: target._id };
  }
  const previousCasting =
    definition.detail.kind === 'class' && 'casting' in definition.detail
      ? definition.detail.casting
      : undefined;
  if (
    detail.casting &&
    (!previousCasting ||
      detail.tag !== previousCasting?.classTag ||
      Object.entries(detail.casting).some(
        ([key, value]) =>
          value !== undefined && value !== Reflect.get(previousCasting, key),
      ))
  )
    throw new ConvexError(
      `Candidate casting metadata is unsupported for ${definition.ruleIdentity}`,
    );
  return {
    ...definition.detail,
    // #781: the class tag `@classLevel.<tag>` reads, caster or not.
    tag: detail.tag,
    hitDie: detail.hitDie,
    bab: detail.bab,
    saves: detail.saves,
    classSkills: detail.classSkills,
    skillRanksPerLevel: detail.skillRanksPerLevel,
    ...('classKind' in definition.detail
      ? { alignments: detail.alignments }
      : {}),
    casting: detail.casting ? previousCasting : undefined,
    // #716 P4: a prestige class's casting advances are release content.
    castingAdvances: detail.castingAdvances,
    featuresByLevel,
    ...counterpart,
    // #716 P5: a class's choices per level are release content.
    ...(detail.picksByLevel ? { picksByLevel: detail.picksByLevel } : {}),
  };
}

/**
 * A definition's release body as the candidate release has it: its live
 * definition row, else the retained `lastUsableDefinition` of its retirement,
 * else undefined, when the stored definition stands.
 */
async function releasePayloadValue({
  ctx,
  release,
  ruleIdentity,
  budget,
  ranges,
}: {
  ctx: ReadCtx;
  release: Doc<'catalogRelease'>;
  ruleIdentity: string;
  budget: CandidateReadBudget;
  ranges?: ReleaseRanges;
}): Promise<unknown> {
  const row = ranges
    ? await ranges.definitionRow(ruleIdentity)
    : await releaseRow(ctx, release._id, 'definition', ruleIdentity);
  recordCandidateRead(budget, row);
  if (row) return row.payload;
  const retained = ranges
    ? await ranges.retirementRow(ruleIdentity)
    : await readRetiredDefinition(ctx, release._id, ruleIdentity);
  recordCandidateRead(budget, retained);
  const retainedPayload: unknown = retained?.payload;
  return isObject(retainedPayload)
    ? retainedPayload.lastUsableDefinition
    : undefined;
}

type CandidateContext = {
  ctx: ReadCtx;
  release: Doc<'catalogRelease'>;
  definition: Doc<'catalogEntry'>;
  budget: CandidateReadBudget;
  /** The whole-list read's ranged rows; absent, every lookup reads per key. */
  ranges?: ReleaseRanges;
};

/** A stable key's global definition, from the ranges when the read has them. */
function referencedGlobal(
  { ctx, ranges }: CandidateContext,
  ruleIdentity: string,
) {
  return ranges
    ? ranges.globalDefinition(ruleIdentity)
    : globalDefinition(ctx, ruleIdentity);
}

/** A stable key's global definition; a missing one refuses the candidate. */
async function requiredReference({
  context,
  externalKey,
}: {
  context: CandidateContext;
  externalKey: string;
}) {
  const { definition, budget } = context;
  const target = await referencedGlobal(context, externalKey);
  recordCandidateRead(budget, target);
  if (!target)
    throw new ConvexError(
      `Candidate reference ${externalKey} is unavailable for ${definition.ruleIdentity}`,
    );
  return target;
}

/**
 * A referenced class feature's parent and part as the candidate release has
 * them: its live release body, else its retained one, else its stored
 * definition. The archetype and its features are selected together, so a
 * part change follows the feature's current identity (GLOSSARY, "Catalog
 * Release").
 */
async function candidateFeatureMetadata({
  context: { ctx, release, budget, ranges },
  target,
}: {
  context: CandidateContext;
  target: Doc<'catalogEntry'>;
}) {
  const payloadValue = await releasePayloadValue({
    ctx,
    release,
    ruleIdentity: target.ruleIdentity,
    budget,
    ranges,
  });
  const parsed =
    payloadValue === undefined
      ? undefined
      : importedCatalogEntrySchema.safeParse(payloadValue);
  const detail = parsed?.success
    ? parsed.data.detail
    : target.detail.kind === 'classFeature'
      ? target.detail
      : undefined;
  return detail?.kind === 'classFeature'
    ? {
        ...(detail.parentFeature
          ? { parentFeature: detail.parentFeature }
          : {}),
        ...(detail.part ? { part: detail.part } : {}),
      }
    : {};
}

/** #716 P5: an archetype's stable keys become stored IDs (#305). */
async function candidateArchetypeDetail({
  context,
  detail,
}: {
  context: CandidateContext;
  detail: Extract<ImportedDefinition['detail'], { kind: 'archetype' }>;
}) {
  const { definition, budget } = context;
  const keys = importedArchetypeKeys(detail);
  checkDefinitionRows(budget, definition, {
    count: keys.length,
    message: `Candidate references exceed ${maxDefinitionRows} for ${definition.ruleIdentity}`,
  });
  const references = new Map<
    string,
    PreparedFeatureReference<Id<'catalogEntry'>>
  >();
  for (const externalKey of keys) {
    const target = await requiredReference({ context, externalKey });
    references.set(externalKey, {
      id: target._id,
      ruleIdentity: target.ruleIdentity,
      ...(await candidateFeatureMetadata({ context, target })),
    });
  }
  return preparedArchetypeDetail(detail, (key) => {
    const reference = references.get(key);
    if (!reference)
      throw new ConvexError(
        `Candidate reference ${key} is unavailable for ${definition.ruleIdentity}`,
      );
    return reference;
  });
}

/**
 * Granted-levels S1: a class feature's Granted Spells name Spells by spell
 * key; each becomes its global Spell's ID. A missing or duplicated key, or
 * one that isn't a Spell, refuses the candidate. A powers-only chooser has
 * no Granted Spells and keeps its facts.
 */
async function candidateFeatureSpellcasting({
  context,
  spellcasting,
}: {
  context: CandidateContext;
  spellcasting: ImportedClassFeatureSpellcasting;
}) {
  if (!('grantedSpells' in spellcasting)) return spellcasting;
  const { grantedSpells } = spellcasting;
  checkDefinitionRows(context.budget, context.definition, {
    count: grantedSpells.spells.length,
    message: `Candidate Granted Spells exceed ${maxDefinitionRows} for ${context.definition.ruleIdentity}`,
  });
  const spells: { spellLevel: number; catalogEntryId: Id<'catalogEntry'> }[] =
    [];
  for (const { spellLevel, spellKey } of grantedSpells.spells) {
    const target = await requiredReference({ context, externalKey: spellKey });
    if (target.detail.kind !== 'spell')
      throw new ConvexError(
        `Candidate Granted Spell ${spellKey} is not a Spell`,
      );
    spells.push({ spellLevel, catalogEntryId: target._id });
  }
  return { ...spellcasting, grantedSpells: { ...grantedSpells, spells } };
}

/**
 * fg-1a: a pool prompt's members name Catalog Entries by stable key; each
 * becomes its global definition's ID and durable rule identity, which a pick
 * of the member or of a Catalog Copy of it matches. A missing key refuses the
 * candidate, so a renamed or removed member never matches by name. An open
 * prompt, tagged or not, is emitted tagged.
 */
async function candidatePickPrompts({
  context,
  prompts,
}: {
  context: CandidateContext;
  prompts: readonly ImportedPickPrompt[];
}) {
  const keys = new Set(
    prompts.flatMap((prompt) => (prompt.kind === 'pool' ? prompt.members : [])),
  );
  checkDefinitionRows(context.budget, context.definition, {
    count: keys.size,
    message: `Candidate prompt members exceed ${maxDefinitionRows} for ${context.definition.ruleIdentity}`,
  });
  // Each key is read once, however many prompts name it.
  const members = new Map<
    string,
    { catalogEntryId: Id<'catalogEntry'>; ruleIdentity: string }
  >();
  for (const externalKey of keys) {
    const target = await requiredReference({ context, externalKey });
    members.set(externalKey, {
      catalogEntryId: target._id,
      ruleIdentity: target.ruleIdentity,
    });
  }
  const memberOf = (key: string) => {
    const member = members.get(key);
    if (!member)
      throw new ConvexError(`Candidate reference ${key} is unresolved`);
    return member;
  };
  return prompts.map(({ classLevel, list, count, ...prompt }) =>
    prompt.kind === 'pool'
      ? {
          kind: prompt.kind,
          classLevel,
          list,
          count,
          members: prompt.members.map(memberOf),
        }
      : { kind: 'open' as const, classLevel, list, count },
  );
}

/** #716 P5: a class feature's parent, part, upgrade, choices and casting. */
async function candidateClassFeatureDetail({
  context,
  detail,
}: {
  context: CandidateContext;
  detail: Extract<ImportedDefinition['detail'], { kind: 'classFeature' }>;
}) {
  const upgrade = detail.duplicateUpgrade
    ? await requiredReference({ context, externalKey: detail.duplicateUpgrade })
    : undefined;
  return {
    kind: detail.kind,
    ...(detail.parentFeature ? { parentFeature: detail.parentFeature } : {}),
    // option-power-rows: the features that offer the option stay rule
    // identities, as the resolver reads them.
    ...(detail.optionOf ? { optionOf: detail.optionOf } : {}),
    ...(detail.part ? { part: detail.part } : {}),
    ...(upgrade ? { duplicateUpgrade: upgrade._id } : {}),
    ...(detail.picksByLevel
      ? {
          picksByLevel: await candidatePickPrompts({
            context,
            prompts: detail.picksByLevel,
          }),
        }
      : {}),
    ...(detail.spellcasting
      ? {
          spellcasting: await candidateFeatureSpellcasting({
            context,
            spellcasting: detail.spellcasting,
          }),
        }
      : {}),
  };
}

function candidateItemWeapon({
  weapon,
  identity,
}: {
  weapon: Parameters<typeof preparedItemWeapon>[0]['weapon'];
  identity: string;
}) {
  try {
    return preparedItemWeapon({ weapon });
  } catch (error) {
    throw new ConvexError(
      `Unsupported candidate weapon ${identity}: ${error instanceof Error ? error.message : 'invalid weapon profile'}`,
    );
  }
}

async function candidateDetail({
  context,
  payload,
}: {
  context: CandidateContext;
  payload: ImportedDefinition;
}) {
  const { definition, budget } = context;
  const detail = payload.detail;
  const resolveRacialReferences = async ({
    keys,
    kind,
  }: {
    keys: string[];
    kind: 'race' | 'racialTrait';
  }) => {
    checkDefinitionRows(budget, definition, {
      count: keys.length,
      message: 'Candidate racial references exceed the sheet limit',
    });
    const ids: Id<'catalogEntry'>[] = [];
    for (const externalKey of keys) {
      const target = await requiredReference({ context, externalKey });
      if (target.detail.kind !== kind)
        throw new ConvexError(
          `Candidate racial reference ${externalKey} is not a ${kind}`,
        );
      ids.push(target._id);
    }
    return ids;
  };
  switch (detail.kind) {
    case 'item': {
      const { baseItemKey, weapon, ...item } = detail;
      const base = baseItemKey
        ? await requiredReference({ context, externalKey: baseItemKey })
        : undefined;
      if (base?._id === definition._id)
        throw new ConvexError(
          `Candidate Base Item ${baseItemKey} cannot reference itself`,
        );
      if (base && base.detail.kind !== 'item')
        throw new ConvexError(
          `Candidate Base Item ${baseItemKey} is not an item`,
        );
      return {
        ...item,
        ...(weapon
          ? {
              weapon: candidateItemWeapon({
                weapon,
                identity: definition.ruleIdentity,
              }),
            }
          : {}),
        ...(base ? { baseItem: base._id } : {}),
      };
    }
    case 'feat':
      return {
        kind: detail.kind,
        featTypes: detail.featTypes,
        repeatable: detail.repeatable,
        additionalTraits: detail.additionalTraits,
      };
    case 'trait':
      return {
        kind: detail.kind,
        traitType: detail.traitType,
        // trait-cs: the trait's class skills and a choice trait's options.
        ...(detail.classSkills ? { classSkills: detail.classSkills } : {}),
        ...(detail.classSkillChoice
          ? { classSkillChoice: detail.classSkillChoice }
          : {}),
      };
    case 'classFeature':
      return candidateClassFeatureDetail({ context, detail });
    case 'archetype':
      return candidateArchetypeDetail({ context, detail });
    case 'spellEffect':
      return {
        kind: detail.kind,
        defaultCasterLevel: detail.defaultCasterLevel,
        lastsOverOneDay: detail.lastsOverOneDay,
        // The Spell's rule identity sets its default caster level.
        ...(detail.spellKey ? { spellKey: detail.spellKey } : {}),
      };
    case 'spell':
      return {
        kind: detail.kind,
        levels: detail.levels,
        school: detail.school,
        description: payload.description,
      };
    case 'racialTrait':
      return {
        ...definition.detail,
        abilityChoiceCount: detail.abilityChoiceCount,
        size: detail.size,
        ...(detail.raceKeys
          ? {
              raceEntryIds: await resolveRacialReferences({
                keys: detail.raceKeys,
                kind: 'race',
              }),
            }
          : {}),
        ...(detail.replaces
          ? {
              replaces: await resolveRacialReferences({
                keys: detail.replaces,
                kind: 'racialTrait',
              }),
            }
          : {}),
        ...(detail.unresolvedReplacements !== undefined ||
        detail.replaces !== undefined
          ? { unresolvedReplacements: detail.unresolvedReplacements }
          : {}),
        bonusSkillRanksPerLevel: detail.bonusSkillRanksPerLevel || undefined,
        favoredClassCount: detail.favoredClassCount,
      };
    case 'race':
      return {
        ...definition.detail,
        ...(detail.racialTraits
          ? {
              racialTraits: await resolveRacialReferences({
                keys: detail.racialTraits,
                kind: 'racialTrait',
              }),
            }
          : {}),
        racialHitDice: detail.racialHitDice,
        creatureTypes: detail.creatureTypes,
        creatureSubtypes: detail.creatureSubtypes,
        // #720: the release body's mapped size.
        ...(detail.size ? { size: detail.size } : {}),
      };
    case 'class':
      return candidateClassDetail(context, detail);
    default:
      return detail;
  }
}

/** A slot's named feats are stable keys in the body and stored IDs here. */
async function candidateSlots(
  context: CandidateContext,
  payload: ImportedDefinition,
) {
  const { definition, budget } = context;
  if (!payload.grantsSlots) return undefined;
  const slots = [];
  for (const { feats, ...slot } of payload.grantsSlots) {
    if (!feats) {
      slots.push(slot);
      continue;
    }
    const ids: Id<'catalogEntry'>[] = [];
    for (const key of feats) {
      const target = await referencedGlobal(context, key);
      recordCandidateRead(budget, target);
      if (!target)
        throw new ConvexError(
          `Candidate slot feat ${key} is unavailable for ${definition.ruleIdentity}`,
        );
      ids.push(target._id);
    }
    slots.push({ ...slot, feats: ids });
  }
  return slots;
}

/**
 * option-power-rows: each power an option's body gives, from its key to the
 * stored definition, with its class level. A key that resolves to nothing
 * refuses the candidate, naming it. Undefined when the body gives none.
 */
async function candidateGrants({
  context,
  payload,
}: {
  context: CandidateContext;
  payload: ImportedDefinition;
}) {
  if (!payload.grants) return undefined;
  checkDefinitionRows(context.budget, context.definition, {
    count: payload.grants.length,
    message: `Candidate grants exceed definition row limit for ${context.definition.ruleIdentity}`,
  });
  const grants: { catalogEntryId: Id<'catalogEntry'>; classLevel: number }[] =
    [];
  for (const { externalKey, classLevel } of payload.grants) {
    const target = await requiredReference({ context, externalKey });
    grants.push({ catalogEntryId: target._id, classLevel });
  }
  return grants;
}

/** The label as the read model keeps it: each unverified reason once. */
function storedLabel(label: EntryVerification) {
  return label.state === 'verified'
    ? { state: label.state }
    : { state: label.state, reasons: [...new Set(label.reasons)] };
}

export async function candidateDefinition(
  ctx: ReadCtx,
  release: Doc<'catalogRelease'>,
  definition: Doc<'catalogEntry'>,
  budget: CandidateReadBudget = { bytes: 0 },
): Promise<Doc<'catalogEntry'>> {
  return candidateOf({ ctx, release, definition, budget });
}

/**
 * picker-read-ranges: `candidateDefinition` for a whole-list read
 * (`readCatalogChoices`), with no read budget: the release and global
 * lookups are answered from the rows the read already holds (`ranges`).
 * Every other caller, a budgeted one included, reads each key.
 */
export function rangedCandidateDefinition(
  ranges: ReleaseRanges,
  definition: Doc<'catalogEntry'>,
) {
  return candidateOf({
    ctx: ranges.ctx,
    release: ranges.release,
    definition,
    budget: { bytes: 0 },
    ranges,
  });
}

async function candidateOf(
  context: CandidateContext,
): Promise<Doc<'catalogEntry'>> {
  const { ctx, release, definition, budget, ranges } = context;
  recordCandidateRead(budget, definition, false);
  if (
    definition.copiedFrom ||
    (definition.scope !== 'global' && !definition.importedSpell)
  )
    return definition;
  const payloadValue = await releasePayloadValue({
    ctx,
    release,
    ruleIdentity: definition.ruleIdentity,
    budget,
    ranges,
  });
  if (payloadValue === undefined) return definition;
  const parsed = importedCatalogEntrySchema.safeParse(payloadValue);
  const unsupported = `Unsupported candidate definition ${definition.ruleIdentity}`;
  if (!parsed.success) throw new ConvexError(unsupported);
  const payload = parsed.data;
  checkDefinitionRows(budget, definition, {
    count: payload.modifiers.length,
    message: unsupported,
  });
  if (payload.detail.kind !== definition.detail.kind)
    throw new ConvexError(
      `Candidate definition ${definition.ruleIdentity} changes its stable identity kind`,
    );
  const detail = await candidateDetail({ context, payload });
  const grantsSlots = await candidateSlots(context, payload);
  const grants = await candidateGrants({ context, payload });
  const { _id, _creationTime, ...body } = definition;
  const candidate: unknown = JSON.parse(
    JSON.stringify({
      ...body,
      name: payload.name,
      description:
        payload.description === '' && definition.description === undefined
          ? undefined
          : payload.description,
      guidanceText: payload.guidanceText,
      prerequisiteText: payload.prerequisiteText,
      grantsSlots,
      // option-power-rows: an option's powers are release content; a body
      // without them leaves the stored definition's.
      ...(grants ? { grants } : {}),
      // #719: race equivalence and named weapon familiarity are release content.
      countsAsRaces: payload.countsAsRaces,
      proficiencies: payload.proficiencies,
      sources: payload.sources,
      modifiers: payload.modifiers,
      // #770 B2a: Notes are release content for every kind, as Modifiers
      // are. A Note the stored validator rejects refuses the candidate below.
      situationalNotes: payload.situationalNotes,
      // rotation-2: rule values are release content, as Modifiers are.
      ruleValues: payload.ruleValues,
      // Rule-identity prerequisites are release content; held definitions carry them.
      prerequisites: payload.prerequisites,
      detail,
      sourceKey: payload.sourceKey,
      // stats-d2 fix r1: per-copy stacking is release content; a body
      // without it doesn't stack with itself.
      stacksWithItself: payload.stacksWithItself ?? false,
      // #227 slice 4: the label is release content; a release built before
      // it carries none. Its reasons are kept, each once (label-reasons).
      verification: payload.verification && storedLabel(payload.verification),
    }),
  );
  // An imported body's Grants are its `grants` rows, resolved above from
  // stable keys; a body with none keeps the stored definition's ID-based
  // Grants.
  if (!validate(catalogEntryValidator, candidate, { db: ctx.db }))
    throw new ConvexError(
      `Candidate definition ${definition.ruleIdentity} is not supported by the prepared sheet resolver`,
    );
  return { ...candidate, _id, _creationTime };
}

export async function globalDefinition(ctx: ReadCtx, ruleIdentity: string) {
  const rows = await ctx.db
    .query('catalogEntry')
    .withIndex('by_scope_and_ruleIdentity', (q) =>
      q.eq('scope', 'global').eq('ruleIdentity', ruleIdentity),
    )
    .take(2);
  return singleGlobalDefinition(rows, ruleIdentity);
}

/** The one global definition of a rule identity among `rows`; two refuse. */
export function singleGlobalDefinition(
  rows: readonly Doc<'catalogEntry'>[],
  ruleIdentity: string,
) {
  if (rows.length > 1)
    throw new ConvexError(`Duplicate global ruleIdentity ${ruleIdentity}`);
  return rows[0] ?? null;
}

/**
 * The stored definition a release key names: its global definition, else
 * (for a Spell) an imported Spell that is not a Catalog Copy, among the
 * first `identityLookupRows` rows of that identity. More rows than that
 * without one refuses, so a key is never counted missing from a partial
 * read.
 */
export async function findStableDefinition(
  ctx: ReadCtx,
  key: string,
  isImportedSpellAllowed = true,
) {
  const global = await globalDefinition(ctx, key);
  if (global || !isImportedSpellAllowed) return global;
  const { identityLookupRows } = catalogReleaseLimits;
  const rows = await ctx.db
    .query('catalogEntry')
    .withIndex('by_ruleIdentity', (q) => q.eq('ruleIdentity', key))
    .take(identityLookupRows + 1);
  const imported = rows
    .slice(0, identityLookupRows)
    .find((definition) => definition.importedSpell && !definition.copiedFrom);
  if (imported) return imported;
  if (rows.length > identityLookupRows)
    throw new ConvexError(
      `${key} has more than ${identityLookupRows} stored definitions before its imported Spell`,
    );
  return null;
}

type StoredKind = Doc<'catalogEntry'>['detail']['kind'];
/**
 * #413 F1: the kinds whose release bodies `candidateDefinition` converts: a
 * release kind a stored definition shares, since it refuses a body whose
 * kind differs from its stored identity's. The identity allocator stores a
 * shape for each.
 */
export type CandidateKind = Extract<
  ImportedDefinition['detail']['kind'],
  StoredKind
>;
type StableReference = { key: string; kind?: StoredKind };
type ImportedDetail<Kind extends ImportedDefinition['detail']['kind']> =
  Extract<ImportedDefinition['detail'], { kind: Kind }>;

const anyKind = (keys: readonly string[]): StableReference[] =>
  keys.map((key) => ({ key }));
const ofKind = (
  keys: readonly string[] | undefined,
  kind: StoredKind,
): StableReference[] => (keys ?? []).map((key) => ({ key, kind }));

function classFeatureReferences(detail: ImportedDetail<'classFeature'>) {
  const references = anyKind([
    ...(detail.duplicateUpgrade ? [detail.duplicateUpgrade] : []),
    ...(detail.picksByLevel ?? []).flatMap((prompt) =>
      prompt.kind === 'pool' ? prompt.members : [],
    ),
  ]);
  const spellcasting = detail.spellcasting;
  if (spellcasting && 'grantedSpells' in spellcasting)
    references.push(
      ...ofKind(
        spellcasting.grantedSpells.spells.map(({ spellKey }) => spellKey),
        'spell',
      ),
    );
  return references;
}

type DetailKind = ImportedDefinition['detail']['kind'];
type DetailOfKind = { [Kind in DetailKind]: ImportedDetail<Kind> };
/** The adapter resolves no stable key of the kind's body. */
const noReferences = (): StableReference[] => [];

/**
 * Each detail kind's references. Typed over every kind, so a kind the schema
 * gains is a compile error until it says which stable keys it names.
 */
const detailReferenceReaders: {
  [Kind in DetailKind]: (detail: DetailOfKind[Kind]) => StableReference[];
} = {
  class: (detail) => [
    ...anyKind(detail.featuresByLevel.map(({ externalKey }) => externalKey)),
    // unchained-link: an Unchained class's original must be a class.
    ...ofKind(
      detail.counterpartOf === undefined ? [] : [detail.counterpartOf],
      'class',
    ),
  ],
  archetype: (detail) => anyKind(importedArchetypeKeys(detail)),
  classFeature: classFeatureReferences,
  item: (detail) =>
    ofKind(detail.baseItemKey ? [detail.baseItemKey] : [], 'item'),
  racialTrait: (detail) => [
    ...ofKind(detail.raceKeys, 'race'),
    ...ofKind(detail.replaces, 'racialTrait'),
  ],
  race: (detail) => ofKind(detail.racialTraits, 'racialTrait'),
  // A Spell Effect keeps its Spell's key; the rest keep their details as
  // they are.
  feat: noReferences,
  trait: noReferences,
  spell: noReferences,
  spellEffect: noReferences,
  itemAbility: noReferences,
  manual: noReferences,
  creatureType: noReferences,
  companionFeature: noReferences,
  companion: noReferences,
  familiar: noReferences,
  eidolonForm: noReferences,
  eidolonEvolution: noReferences,
};

function detailReferences<Kind extends DetailKind>(
  kind: Kind,
  detail: DetailOfKind[Kind],
): StableReference[] {
  return detailReferenceReaders[kind](detail);
}

/**
 * #413 F1: the stable keys a release body names that the adapter above
 * resolves to stored global IDs, each with the kind the adapter requires of
 * its target, if it requires one. Keys kept as keys (rule-identity
 * prerequisites, a feature's parent, a Spell Effect's Spell) are not listed.
 */
export function candidateStableReferences(
  payload: ImportedDefinition,
): StableReference[] {
  return [
    ...anyKind((payload.grantsSlots ?? []).flatMap(({ feats }) => feats ?? [])),
    // option-power-rows: the powers an option gives.
    ...anyKind((payload.grants ?? []).map(({ externalKey }) => externalKey)),
    ...detailReferences(payload.detail.kind, payload.detail),
  ];
}
