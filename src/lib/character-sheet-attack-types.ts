export const weaponEnds = ['primary', 'otherEnd'] as const;
export const attackHands = ['main', 'off'] as const;

export type AttackWeaponEnd = (typeof weaponEnds)[number];
export type AttackHand = (typeof attackHands)[number];

export const UNARMED_STRIKE_ID = 'unarmed';

export function isUnarmedStrike(
  weaponEntryId: string,
): weaponEntryId is typeof UNARMED_STRIKE_ID {
  return weaponEntryId === UNARMED_STRIKE_ID;
}

/** Trimmed, case-folded, with whitespace, hyphen and underscore runs as one space. */
export function normalizeWeaponChoice(value: string | null | undefined) {
  return value
    ?.trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');
}

/**
 * The reviewed spellings a recorded weapon choice may use for a base type
 * (party-feat-rules ruling 3), normalized. No stemming and no fuzzy match:
 * a spelling not listed matches only its own base type.
 */
const weaponChoiceSpellings: ReadonlyMap<string, string> = new Map([
  // Foundry pf1 packs/weapons-and-ammo/composite-longbow.msTiRxZVnecbPCA8.yaml
  // :41-42 gives the composite longbow the base type Longbow, and
  // composite-shortbow.GGS4thGbUH5eKndT.yaml:41-42 the composite shortbow
  // Shortbow (both pinned under tests/fixtures/pinned/pf1).
  ['composite longbow', 'longbow'],
  ['composite shortbow', 'shortbow'],
  // The plural build 7's paper sheet writes for its Weapon Focus; Foundry
  // pf1 packs/monster-abilities/claw.MZnbCVzqpvPsMvfT.yaml:30-31 gives the
  // claw the base type Claw. The only plural the party's sheets hold.
  ['claws', 'claw'],
]);

function canonicalWeaponChoice(value: string | null | undefined) {
  const normalized = normalizeWeaponChoice(value);
  return normalized ? (weaponChoiceSpellings.get(normalized) ?? normalized) : '';
}

/**
 * Whether a recorded weapon choice (Weapon Focus, Improved Critical,
 * Crusader's Flurry) names a weapon's base type: equal once normalized, or
 * through the reviewed spellings. An empty choice or base type never matches.
 */
export function weaponChoiceMatches(
  choice: string | null | undefined,
  baseType: string | null | undefined,
) {
  const recorded = canonicalWeaponChoice(choice);
  return recorded !== '' && recorded === canonicalWeaponChoice(baseType);
}

export const naturalAttackTypes = [
  'bite',
  'claw',
  'gore',
  'hoof',
  'pincer',
  'slam',
  'sting',
  'tailSlap',
  'talons',
  'tentacle',
  'wing',
  'other',
] as const;
export type NaturalAttackType = (typeof naturalAttackTypes)[number];
export const naturalAttackRoles = ['primary', 'secondary'] as const;
export type NaturalAttackRole = (typeof naturalAttackRoles)[number];

/**
 * The parts of one item with state of their own: the item itself, a double
 * weapon's other end and a shield's bash, each with independent enhancement
 * and abilities.
 */
export const itemParts = ['primary', 'otherEnd', 'bash'] as const;
export type ItemPart = (typeof itemParts)[number];

/** What an Item Ability may be placed on (pf1-content `pf-special-qualities` tags). */
export const itemAbilityTargets = [
  'melee',
  'ranged',
  'weapon',
  'armor',
  'shield',
  'armorOrShield',
] as const;
export type ItemAbilityTarget = (typeof itemAbilityTargets)[number];

/**
 * An Item Ability's Situation placeholder for the foe chosen on the item
 * (bane's): the resolver replaces it with that foe's shared Situation.
 */
export const CHOSEN_FOE_SITUATION = '$choice';

/**
 * What a Spell Effect on one item may target (#236 "Spells on an item"):
 * manufactured weapons and a monk's unarmed strike (magic weapon), natural
 * weapons and the unarmed strike (magic fang), or armor and shields (magic
 * vestment).
 */
export const spellEffectItemTargets = [
  'weapon',
  'natural',
  'armorOrShield',
] as const;
export type SpellEffectItemTarget = (typeof spellEffectItemTargets)[number];
