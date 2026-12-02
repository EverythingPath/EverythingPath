// pbl-released-companions (PRD #251): released companion, companion-feature,
// Item Ability and natural-attack entries as the sheet resolver and the
// Convex sheet take them, for released-companions.test.ts and its integration
// file. Each adapter makes the refusals and shape checks the batch adapter it
// replaces made (tests/fixtures/<batch>/sheet.ts and the batch integration
// tests' own adapters); none reads a batch directory. The stable key is both
// a definition's ID and its rule identity; no assessment, release or database
// reference is constructed.
import { z } from 'zod';
import { importedCatalogEntrySchema } from '../../src/lib/catalog/imported-entry-schema';
import { outputSchema } from '../../src/lib/catalog/curation-output-schema';
import {
  abilityKeys,
  abilityTargets,
  catalogModifierTargets,
  modifierConditionSchema,
  modifierTargets,
  personalBonusTypes,
  situationalNoteSchema,
  type CharacterSheetCatalogEntry,
  type CharacterSheetInput,
  type SheetEntry,
} from '../../src/lib/character-sheet';
import {
  itemAbilityTargets,
  type NaturalAttackType,
} from '../../src/lib/character-sheet-attack-types';
import type { AnimalCompanionProgressionState } from '../../src/lib/character-sheet-companion-progression';
import { resolveCompanionLinkedInput } from '../../src/lib/character-sheet-linked-inputs';
import {
  companionBatches,
  type CompanionBatch,
} from './released-companion-keys';
import type { ReleasedEntry } from './released-entries';

/** An import's rows of one map, by key. */
export type ReleasedRows = ReadonlyMap<string, ReleasedEntry>;

/** An import's two maps: its entries and its resources. */
export type ReleasedImport = {
  entries: ReleasedRows;
  resources: ReleasedRows;
};

/** A batch entry's key by its name, refused when the batch has none. */
export function batchKey(batch: CompanionBatch, name: string) {
  const every: Readonly<Record<string, string>> = companionBatches[batch].every;
  const key = every[name];
  if (key === undefined) throw new Error(`${batch} has no entry named ${name}`);
  return key;
}

/**
 * The imported row of a batch entry, by name, from the map the batch's rows
 * belong to (`map`: entries or resources): refused when the import emits it
 * in the other map, emits none for its key, or emits it under another name;
 * and, for a batch whose adapter required exactly one row of a name
 * (`uniqueName`), when the map holds a second row of that name in the
 * batch's pack.
 */
export function batchEntry(
  imported: ReleasedImport,
  batch: CompanionBatch,
  name: string,
) {
  const { map, pack, uniqueName } = companionBatches[batch];
  const key = batchKey(batch, name);
  const other = map === 'entries' ? 'resources' : 'entries';
  if (imported[other].has(key))
    throw new Error(
      `${name} (${key}) is emitted among the ${other}, not the ${map}`,
    );
  const row = imported[map].get(key);
  if (!row)
    throw new Error(`The import emits no ${name} (${key}) among the ${map}`);
  if (row.name !== name)
    throw new Error(`${key} is emitted as ${row.name}, not ${name}`);
  if (uniqueName) {
    const named = [...imported[map].values()].filter(
      (candidate) => candidate.pack === pack && candidate.name === name,
    );
    if (named.length !== 1)
      throw new Error(`Expected one ${name} in ${pack}, found ${named.length}`);
  }
  return row;
}

/** The value the importer retained for an unmapped field, by field name. */
export function retained(row: ReleasedEntry, field: string) {
  return row.unsupported
    .filter((issue) => issue.field === field)
    .map((issue): unknown => issue.value);
}

/**
 * The numbers of a companion description's advancement stat block (the
 * importer keeps them nowhere else): its level, natural armor and Str, Dex
 * and Con adjustments.
 */
export function advancement(row: ReleasedEntry) {
  const block =
    /<h2>Advancement \((\d+)\w+ level\)<\/h2>([\s\S]*?)(?:<h2>|$)/.exec(
      row.description,
    );
  if (!block) throw new Error(`${row.name} has no advancement stat block`);
  const [, level, body = ''] = block;
  const field = (name: string) =>
    new RegExp(`<strong>${name}</strong>: ([^<]*)</p>`).exec(body)?.[1] ?? '';
  const adjustments = new Map(
    [...field('Ability').matchAll(/(Str|Dex|Con) ([+-]\d+)/g)].map(
      ([, ability = '', value = '']): [string, number] => [
        ability,
        Number(value),
      ],
    ),
  );
  return {
    level: Number(level),
    naturalArmor: Number(field('AC')),
    strength: adjustments.get('Str') ?? 0,
    dexterity: adjustments.get('Dex') ?? 0,
    constitution: adjustments.get('Con') ?? 0,
  };
}

// pf-special-qualities-501: a target or bonus type the resolver does not know
// fails the parse rather than silently contributing nothing.
const itemAbilityModifierSchema = z.strictObject({
  target: z.enum(catalogModifierTargets),
  bonusType: z.enum(personalBonusTypes),
  value: z.union([z.number(), z.strictObject({ formula: z.string() })]),
  condition: modifierConditionSchema.optional(),
  stacksWithinEntry: z.literal(true).optional(),
});

/**
 * An imported Item Ability as a resolver catalog entry (the 501 batch
 * adapter's `abilityDefinition`): refused when it is no Item Ability or
 * applies to nothing.
 */
export function itemAbilityDefinition(
  row: ReleasedEntry,
): CharacterSheetCatalogEntry {
  const entry = importedCatalogEntrySchema.parse(row);
  const detail = entry.detail;
  if (detail.kind !== 'itemAbility')
    throw new Error(`${entry.externalKey} is not an Item Ability`);
  if (!detail.appliesTo)
    throw new Error(`${entry.externalKey} applies to nothing`);
  return {
    _id: entry.externalKey,
    name: entry.name,
    ruleIdentity: entry.externalKey,
    ...(entry.sourceKey ? { sourceKey: entry.sourceKey } : {}),
    modifiers: entry.modifiers.map((modifier) =>
      itemAbilityModifierSchema.parse(modifier),
    ),
    ...(entry.situationalNotes
      ? {
          situationalNotes: entry.situationalNotes.map((note) =>
            situationalNoteSchema.parse(note),
          ),
        }
      : {}),
    detail: {
      kind: 'itemAbility',
      appliesTo: z.enum(itemAbilityTargets).parse(detail.appliesTo),
      bonusEquivalent: detail.bonusEquivalent ?? 0,
      ...(detail.damageDice
        ? {
            damageDice: detail.damageDice.map(
              ({ dice, on, damageType, situation }) => ({
                dice,
                on,
                damageType,
                ...(situation === undefined ? {} : { situation }),
              }),
            ),
          }
        : {}),
      ...(detail.doublesThreat ? { doublesThreat: true } : {}),
      ...(detail.weaponDamageTypes
        ? { weaponDamageTypes: detail.weaponDamageTypes }
        : {}),
      ...(detail.choice ? { choice: detail.choice } : {}),
    },
  };
}

/**
 * Whether a companion feature's Modifiers reach its definition: refused
 * (companion-features-505, whose resources carry none) or each parsed as a
 * reviewed Modifier the resolver knows (pf-companion-features-507).
 */
export type FeatureModifiers = 'refused' | 'reviewed';

const featureModifierSchema = z.strictObject({
  target: z.enum(catalogModifierTargets),
  bonusType: z.enum(personalBonusTypes),
  value: z.number(),
  condition: modifierConditionSchema.optional(),
});

/**
 * An imported companion feature as a manual sheet entry's definition, so its
 * reviewed Notes (and, for 507, Modifiers) reach the resolver (the 505 and 507
 * batch adapters' `resourceDefinition`).
 */
export function featureDefinition(
  row: ReleasedEntry,
  modifiers: FeatureModifiers,
): CharacterSheetCatalogEntry {
  const entry = importedCatalogEntrySchema.parse(row);
  if (modifiers === 'refused' && entry.modifiers.length)
    throw new Error(`${entry.name} has Modifiers`);
  return {
    _id: entry.externalKey,
    name: entry.name,
    ruleIdentity: entry.externalKey,
    stacksWithItself: false,
    modifiers: entry.modifiers.map((modifier) =>
      featureModifierSchema.parse(modifier),
    ),
    situationalNotes: (entry.situationalNotes ?? []).map((note) =>
      situationalNoteSchema.parse(note),
    ),
    detail: { kind: 'manual' },
  };
}

function manualRow(catalogEntryId: string): SheetEntry {
  return {
    _id: `manual:${catalogEntryId}`,
    kind: 'manual',
    active: true,
    catalogEntryId,
    state: { kind: 'manual' },
  };
}

/** A base catalog entry with the given ability scores. */
function baseScores(scores: Record<(typeof abilityKeys)[number], number>) {
  return {
    _id: 'base',
    ruleIdentity: 'fixture-base',
    modifiers: abilityKeys.map((ability) => ({
      target: abilityTargets[ability],
      bonusType: 'base' as const,
      value: scores[ability],
    })),
  };
}

const baseRow: SheetEntry = {
  _id: 'base-row',
  kind: 'base',
  active: true,
  catalogEntryId: 'base',
  state: { kind: 'base' },
};

/**
 * The Bestiary cat's scores (the familiar calculation's representative cat),
 * with the given feature definitions recorded as manual entries.
 */
export function familiarSheet(
  definitions: readonly CharacterSheetCatalogEntry[] = [],
): CharacterSheetInput {
  return {
    characterKind: 'npc',
    entries: [baseRow, ...definitions.map((row) => manualRow(row._id))],
    catalogEntries: [
      baseScores({
        strength: 3,
        dexterity: 15,
        constitution: 8,
        intelligence: 2,
        wisdom: 12,
        charisma: 7,
      }),
      ...definitions,
    ],
  };
}

/** The familiar options for a master of the given familiar-granting level. */
export function familiarAtMasterLevel(level: number) {
  return {
    familiar: {
      baseCreatureKey: 'cat' as const,
      linkedInputs: [
        resolveCompanionLinkedInput({
          input: { kind: 'familiarProgressionLevels' },
          candidates: [
            { sourceKey: 'arcane-bond', kind: 'available', value: level },
          ],
        }),
      ],
    },
  };
}

/** The CRB wolf companion's recorded choices (no ability increase chosen). */
export const wolf: AnimalCompanionProgressionState = {
  species: 'wolf',
  hpGained: null,
  skillRanks: {},
  abilityIncreases: [],
  advancementChoice: 'species',
  keep: false,
};

/**
 * A classless CRB wolf animal companion (its starting scores), with the given
 * feature definitions recorded as manual entries.
 */
export function companionSheet(
  definitions: readonly CharacterSheetCatalogEntry[] = [],
): CharacterSheetInput & {
  companionProgression: AnimalCompanionProgressionState;
} {
  return {
    characterKind: 'npc',
    entries: [baseRow, ...definitions.map((row) => manualRow(row._id))],
    catalogEntries: [
      baseScores({
        strength: 13,
        dexterity: 15,
        constitution: 15,
        intelligence: 2,
        wisdom: 12,
        charisma: 6,
      }),
      ...definitions,
    ],
    companionProgression: wolf,
  };
}

/** The progression options for a druid of the given level (nature bond). */
export function druidCompanion(level: number) {
  return {
    companionProgressionSources: [
      {
        sourceKey: 'nature-bond',
        ruleKind: 'druidCompanion' as const,
        counting: true,
      },
    ],
    companionLinkedInputs: [
      resolveCompanionLinkedInput({
        input: { kind: 'classLevels', classRuleIdentity: 'druid' },
        candidates: [
          { sourceKey: 'nature-bond', kind: 'available', value: level },
        ],
      }),
    ],
  };
}

// The integration tests' character-scoped copies. These bodies have no
// Catalog Entry ID conditions: accept only shared or local Situations, never
// imported external keys as stored references.
const localSituationSchema = z.union([
  z.string().min(1),
  z.strictObject({ local: z.string().min(1).max(4096) }),
]);
const localConditionSchema = modifierConditionSchema
  .pick({ situation: true, weapon: true })
  .extend({ situation: localSituationSchema.optional() })
  .strict();
const localModifierSchema = outputSchema.options[0]
  .omit({ kind: true })
  .extend({
    target: z.enum(modifierTargets),
    condition: localConditionSchema.optional(),
  });
const localNoteSchema = situationalNoteSchema
  .safeExtend({
    situation: localSituationSchema.optional(),
    condition: localConditionSchema.optional(),
  })
  .strict();

/**
 * A character-scoped copy of an imported Item Ability: its imported detail,
 * Modifiers and Notes, unchanged (the 501 integration test's
 * `abilityDefinition`); refused when it is no Item Ability.
 */
export function itemAbilityCopy(row: ReleasedEntry) {
  const entry = importedCatalogEntrySchema.parse(row);
  if (entry.detail.kind !== 'itemAbility') throw new Error(entry.name);
  return {
    name: entry.name,
    ruleIdentity: entry.externalKey,
    stacksWithItself: false,
    sources: entry.sources,
    description: entry.description,
    modifiers: entry.modifiers.map((modifier) =>
      localModifierSchema.parse(modifier),
    ),
    ...(entry.situationalNotes
      ? {
          situationalNotes: entry.situationalNotes.map((note) =>
            localNoteSchema.parse(note),
          ),
        }
      : {}),
    detail: entry.detail as never,
  };
}

/**
 * A character-scoped copy of an imported natural attack: its reviewed Notes
 * and imported weapon detail (dice, damage types, critical) in the sheet's
 * natural weapon shape (the 506 integration test's `naturalDefinition`). The
 * importer maps no natural attack type or role, so the copy names the type;
 * the sheet's natural attack profiles then supply the role. Refused when it
 * is no mapped attack.
 */
export function naturalAttackCopy(row: ReleasedEntry, type: NaturalAttackType) {
  const entry = importedCatalogEntrySchema.parse(row);
  const weapon = entry.detail.kind === 'item' ? entry.detail.weapon : undefined;
  const dice = weapon?.dice;
  if (entry.detail.kind !== 'item' || !weapon || !dice)
    throw new Error(`${entry.externalKey} is not a mapped attack`);
  return {
    name: entry.name,
    ruleIdentity: entry.externalKey,
    stacksWithItself: false,
    sources: entry.sources,
    description: entry.description,
    modifiers: [],
    situationalNotes: (entry.situationalNotes ?? []).map((note) =>
      localNoteSchema.parse(note),
    ),
    detail: {
      kind: 'item' as const,
      consumable: entry.detail.consumable,
      weapon: {
        baseType: type,
        proficiency: 'always' as const,
        groups: [...weapon.groups],
        handedness: 'light' as const,
        attackType: 'melee' as const,
        dice,
        damageTypes: [...weapon.damageTypes],
        ...(weapon.threat ? { threat: weapon.threat } : {}),
        ...(weapon.mult ? { mult: weapon.mult } : {}),
        strengthDamage: 'melee' as const,
        naturalAttack: { type },
      },
    },
  };
}

/**
 * The reviewed Notes of an imported companion feature as the 505 and 507
 * integration tests copied them: text and an optional target only.
 */
export function featureNotesCopy(row: ReleasedEntry) {
  return (row.situationalNotes ?? []).map(({ text, target }) =>
    target ? { text, target } : { text },
  );
}
