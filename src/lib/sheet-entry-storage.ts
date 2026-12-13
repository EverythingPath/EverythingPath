import { playStateSchema } from "./sheet-play";
import { alignmentSchema } from "./character-sheet-prerequisite-schema";
import { proficiencyCategories } from "./character-sheet-proficiencies";
import { zodOutputToConvex } from "convex-helpers/server/zod4";
import { v } from "convex/values";
import { UNARMED_STRIKE_ID } from "./character-sheet-attack-types";
import { abilityKeys } from "./character-sheet";
import { spellSchoolKeys } from "./character-sheet-casting-tables";
import { companionProgressionStateSchema } from "./character-sheet-companion-progression";
import {
  companionComponentRuleKinds,
  companionGroupPurchaseKeys,
} from "./character-sheet-companion-components";

export const companionProgressionStateValidator = zodOutputToConvex(
  companionProgressionStateSchema,
);
import { cohortEquivalenceStateSchema } from "./character-sheet-cohort";

// A cohort's recorded monster equivalence on its base entry (#417).
export const cohortEquivalenceStateValidator = zodOutputToConvex(
  cohortEquivalenceStateSchema,
);
export const spellSchoolValidator = v.union(
  ...spellSchoolKeys.map((school) => v.literal(school)),
);
// null marks an advance still unrecorded beside a recorded one; a recorded
// `classEntryId: null` is an explicit empty choice.
export const castingAdvanceAssignmentValidator = v.union(
  v.object({ classEntryId: v.union(v.id("catalogEntry"), v.null()) }),
  v.null(),
);
export const archetypeReplacementValidator = v.object({
  classLevel: v.number(),
  catalogEntryId: v.id("catalogEntry"),
  scope: v.optional(v.union(v.literal("whole"), v.literal("part"))),
});
export const abilityValidator = v.union(
  ...abilityKeys.map((ability) => v.literal(ability)),
);
export const grantKeyValidator = v.object({
  source: v.string(),
  classLevel: v.optional(v.number()),
  entry: v.string(),
});
export const companionGroupPurchasesValidator = v.array(
  v.union(...companionGroupPurchaseKeys.map((key) => v.literal(key))),
);
export const companionComponentRuleKindValidator = v.union(
  ...companionComponentRuleKinds.map((kind) => v.literal(kind)),
);
export const selectionReferenceValidator = v.union(
  v.object({ kind: v.literal("grant"), grantKey: grantKeyValidator }),
  v.object({ kind: v.literal("entry"), entryId: v.id("characterSheetEntry") }),
);
export const selectionSourceValidator = v.union(
  v.object({
    kind: v.literal("classPrompt"),
    source: v.string(),
    classLevel: v.number(),
    list: v.string(),
  }),
  v.object({
    kind: v.literal("slot"),
    grantedBy: selectionReferenceValidator,
    slotIndex: v.optional(v.number()),
  }),
  v.object({
    kind: v.literal("prompt"),
    source: selectionReferenceValidator,
    list: v.string(),
    classLevel: v.optional(v.number()),
  }),
);
export const recordedCatalogEntryFields = {
  grantKey: v.optional(grantKeyValidator),
  kept: v.optional(v.literal(true)),
  catalogOverride: v.optional(v.literal(true)),
  notes: v.optional(v.string()),
  gainedAtClassLevel: v.optional(v.id("characterSheetEntry")),
  choiceOrder: v.optional(v.number()),
  selectionSource: v.optional(selectionSourceValidator),
  selectionSlot: v.optional(v.object({ id: v.string(), position: v.number() })),
};
export const manualProficiencyValidator = v.union(
  v.object({
    category: v.union(
      ...proficiencyCategories.map((category) => v.literal(category)),
    ),
  }),
  v.object({ baseType: v.string(), asMartial: v.optional(v.literal(true)) }),
  v.object({ group: v.string() }),
);
export const alignmentValidator = zodOutputToConvex(alignmentSchema);
export const itemAbilityRefValidator = v.object({
  catalogEntryId: v.id("catalogEntry"),
  // Bane's designated foe; null or absent until chosen.
  choice: v.optional(v.union(v.string(), v.null())),
});
export const itemPartStateFields = {
  masterwork: v.optional(v.boolean()),
  enhancement: v.optional(v.number()),
  material: v.optional(v.union(v.string(), v.null())),
  abilities: v.optional(v.array(itemAbilityRefValidator)),
};
export const itemPartStateValidator = v.object(itemPartStateFields);
export const creationSettingsValidator = v.object({
  abilityMethod: v.union(
    v.object({ kind: v.literal("pointBuy"), budget: v.number() }),
    v.object({ kind: v.literal("rolled"), budget: v.optional(v.number()) }),
  ),
  traitCount: v.number(),
  campaignTraitRequired: v.boolean(),
});
export const favoredClassBonusValidator = v.union(
  v.null(),
  v.object({ choice: v.literal("hp") }),
  v.object({ choice: v.literal("skill") }),
  v.object({ choice: v.literal("alt"), note: v.string() }),
  // rotation-7: a reward from the reviewed list, by its id; reward-target: a
  // targeted reward's selection also names the per-day maximum it adds to,
  // by its output key (optional, so a saved sheet needs no migration).
  v.object({
    choice: v.literal("reward"),
    reward: v.string(),
    target: v.optional(v.string()),
  }),
);
export const attackRoutineHandsValidator = v.union(
  v.literal("one"),
  v.literal("two"),
);
export const attackRoutineModeValidator = v.union(
  v.literal("melee"),
  v.literal("ranged"),
  v.literal("thrown"),
);
// An item sheet entry or the unarmed strike: what an Attack Routine attacks
// with and what a Spell Effect targets.
export const itemEntryReferenceValidator = v.union(
  v.id("characterSheetEntry"),
  v.literal(UNARMED_STRIKE_ID),
);
export const attackRoutineWeaponValidator = itemEntryReferenceValidator;
export const attackRoutineOffHandValidator = v.union(
  v.object({
    kind: v.literal("weapon"),
    weaponEntryId: attackRoutineWeaponValidator,
    mode: attackRoutineModeValidator,
  }),
  v.object({
    kind: v.literal("otherEnd"),
    mode: attackRoutineModeValidator,
  }),
);
// A Spell Effect's target: an item and optionally its other end or bash.
export const spellEffectTargetValidator = v.object({
  entry: itemEntryReferenceValidator,
  end: v.optional(v.union(v.literal("otherEnd"), v.literal("bash"))),
});
export const characterSheetEntryValidator = v.union(
  v.object({
    characterId: v.id("character"),
    kind: v.literal("attackRoutine"),
    active: v.boolean(),
    state: v.object({
      kind: v.literal("attackRoutine"),
      name: v.string(),
      weaponEntryId: attackRoutineWeaponValidator,
      hands: attackRoutineHandsValidator,
      mode: attackRoutineModeValidator,
      offHand: v.optional(attackRoutineOffHandValidator),
      ammunitionEntryId: v.optional(v.id("characterSheetEntry")),
      rangeIncrements: v.optional(v.number()),
      naturalAttackEntryIds: v.optional(v.array(v.id("characterSheetEntry"))),
      availableLimbs: v.optional(v.number()),
      // Switched-on Routine Options: feat Catalog Entries, kept when the feat leaves.
      options: v.optional(v.array(v.id("catalogEntry"))),
      revision: v.optional(v.number()),
    }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("race"),
    active: v.boolean(),
    catalogEntryId: v.id("catalogEntry"),
    ...recordedCatalogEntryFields,
    state: v.object({
      kind: v.literal("race"),
      choice: v.optional(v.union(v.string(), v.null())),
      racialHpGained: v.optional(v.union(v.number(), v.null())),
      racialSkillRanks: v.optional(v.record(v.string(), v.number())),
    }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("racialTrait"),
    active: v.boolean(),
    catalogEntryId: v.id("catalogEntry"),
    ...recordedCatalogEntryFields,
    state: v.object({
      kind: v.literal("racialTrait"),
      choice: v.optional(v.union(v.string(), v.null())),
      secondChoice: v.optional(
        v.union(...abilityKeys.map((ability) => v.literal(ability)), v.null()),
      ),
      replaces: v.optional(v.array(v.id("catalogEntry"))),
    }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("archetype"),
    active: v.boolean(),
    catalogEntryId: v.id("catalogEntry"),
    ...recordedCatalogEntryFields,
    state: v.object({
      kind: v.literal("archetype"),
      classEntryId: v.optional(v.id("catalogEntry")),
      replaces: v.optional(v.array(archetypeReplacementValidator)),
      choice: v.optional(v.union(v.string(), v.null())),
      // #422: the casting properties for which the player chose this archetype's change.
      castingChoices: v.optional(v.array(v.string())),
    }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("classFeature"),
    active: v.boolean(),
    catalogEntryId: v.id("catalogEntry"),
    ...recordedCatalogEntryFields,
    state: v.object({
      kind: v.literal("classFeature"),
      choice: v.optional(v.union(v.string(), v.null())),
      oppositionSchools: v.optional(v.array(spellSchoolValidator)),
    }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("feat"),
    active: v.boolean(),
    catalogEntryId: v.id("catalogEntry"),
    ...recordedCatalogEntryFields,
    state: v.object({
      kind: v.literal("feat"),
      choice: v.optional(v.union(v.string(), v.null())),
      slot: v.optional(
        v.union(
          v.literal("general"),
          v.object({
            grantedBy: selectionReferenceValidator,
            slotIndex: v.optional(v.number()),
          }),
        ),
      ),
    }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("trait"),
    active: v.boolean(),
    catalogEntryId: v.id("catalogEntry"),
    ...recordedCatalogEntryFields,
    state: v.object({
      kind: v.literal("trait"),
      choice: v.optional(v.union(v.string(), v.null())),
    }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("abilityDamage"),
    active: v.boolean(),
    state: v.object({
      kind: v.literal("abilityDamage"),
      ability: abilityValidator,
      points: v.number(),
    }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("abilityDrain"),
    active: v.boolean(),
    state: v.object({
      kind: v.literal("abilityDrain"),
      ability: abilityValidator,
      points: v.number(),
    }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("spellEffect"),
    active: v.boolean(),
    catalogEntryId: v.id("catalogEntry"),
    ...recordedCatalogEntryFields,
    state: v.object({
      kind: v.literal("spellEffect"),
      casterLevel: v.number(),
      // The weapon, armor, shield, ammunition or unarmed strike it enhances.
      onItem: v.optional(spellEffectTargetValidator),
    }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("condition"),
    active: v.boolean(),
    catalogEntryId: v.id("catalogEntry"),
    ...recordedCatalogEntryFields,
    state: v.object({ kind: v.literal("condition") }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("item"),
    active: v.boolean(),
    catalogEntryId: v.id("catalogEntry"),
    ...recordedCatalogEntryFields,
    state: v.object({
      kind: v.literal("item"),
      ...itemPartStateFields,
      otherEnd: v.optional(itemPartStateValidator),
      // A shield's bash, with its own enhancement apart from its AC bonus.
      bash: v.optional(itemPartStateValidator),
    }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("spell"),
    active: v.boolean(),
    catalogEntryId: v.id("catalogEntry"),
    ...recordedCatalogEntryFields,
    state: v.object({
      kind: v.literal("spell"),
      castingClassId: v.optional(v.id("catalogEntry")),
      level: v.optional(v.union(v.number(), v.null())),
    }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("manual"),
    active: v.boolean(),
    catalogEntryId: v.id("catalogEntry"),
    ...recordedCatalogEntryFields,
    state: v.object({
      kind: v.literal("manual"),
      choice: v.optional(v.union(v.string(), v.null())),
    }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("base"),
    play: v.optional(v.object({
      revision: v.number(),
      data: zodOutputToConvex(playStateSchema),
    })),
    active: v.literal(true),
    catalogEntryId: v.id("catalogEntry"),
    state: v.object({
      kind: v.literal("base"),
      companionProgression: v.optional(companionProgressionStateValidator),
      cohortEquivalence: v.optional(cohortEquivalenceStateValidator),
      // Purchases made once for a whole divided budget, such as a
      // Broodmaster's Larger Brood (#419), owned by the budget's Character.
      companionGroupPurchases: v.optional(
        v.array(
          v.object({
            ruleKind: companionComponentRuleKindValidator,
            purchases: companionGroupPurchasesValidator,
          }),
        ),
      ),
      ...creationSettingsValidator.partial().fields,
      alignment: v.optional(alignmentValidator),
      deity: v.optional(v.string()),
      favoredClassIds: v.optional(v.array(v.id("catalogEntry"))),
      proficiencies: v.optional(
        v.object({
          added: v.array(manualProficiencyValidator),
          removed: v.array(manualProficiencyValidator),
        }),
      ),
    }),
  }),
  v.object({
    characterId: v.id("character"),
    kind: v.literal("classLevel"),
    active: v.literal(true),
    state: v.object({
      kind: v.literal("classLevel"),
      classEntryId: v.union(v.id("catalogEntry"), v.null()),
      favoredClassBonus: v.optional(favoredClassBonusValidator),
      skillRanks: v.optional(v.record(v.string(), v.number())),
      proficiencyChoice: v.optional(v.union(v.string(), v.null())),
      abilityIncrease: v.optional(
        v.union(v.null(), ...abilityKeys.map((ability) => v.literal(ability))),
      ),
      position: v.number(),
      hpGained: v.union(v.number(), v.null()),
      castingAdvances: v.optional(v.array(castingAdvanceAssignmentValidator)),
    }),
  }),
);
