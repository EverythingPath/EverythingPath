/** Source-bound interpretations; these do not confer content or notice approval.
 * Locators refer to pinned PCGen CRB/APG/UE equipment and the native weapon YAML.
 */
type WeaponCriticalPolicy =
  | { kind: 'noCritical' }
  // The weapon's PCGen row gives the critical the native record switches off
  // (critRange: null); root's decision 2026-12-05, point 2.
  | { kind: 'book'; threat: number; mult: number }
  | { kind: 'keenInclusive' };

type DamageTypes = readonly [string, ...string[]];

/** A double weapon's two ends as its PCGen row gives them: the first end's
 * damage types (TYPE; its dice and critical are the native record's) and the
 * other end (ALTDAMAGE, ALTCRITRANGE, ALTCRITMULT, ALTTYPE). */
export type WeaponEnds = {
  damageTypes: DamageTypes;
  otherEnd: {
    dice: `${number}d${number}`;
    threat: number;
    mult: number;
    damageTypes: DamageTypes;
  };
};

export type WeaponImportRule = {
  key: string;
  evidence: string;
  handedness?: 'light' | 'oneHanded' | 'twoHanded';
  thrownRangeIncrement?: number;
  criticalPolicy?: WeaponCriticalPolicy;
  strengthDamageHold?: string;
  baseItemKey?: string;
  ends?: WeaponEnds;
};

const weaponImportRules: readonly WeaponImportRule[] = [
  {
    key: 'pf1/J0zfGICU57qryKxj',
    evidence:
      'Native reaver-s-scythe.J0zfGICU57qryKxj.yaml (APG p.325): +2 keen unholy scythe, critRange=19 includes keen. Refuse until property non-stacking is represented.',
    criticalPolicy: { kind: 'keenInclusive' },
  },
  {
    key: 'pf1/7zvBqNNlc5i5EtFd',
    evidence:
      'APG apg_equip_arms_armor.lst:64 (p.177): Ranged.Thrown, RANGE:10; native melee range.value=10.',
    thrownRangeIncrement: 10,
  },
  {
    key: 'pf1/mCwwHo32SU7kjGyu',
    evidence: 'CRB cr_equip_arms_armor.lst:303: WIELD:Light, SIZE:M.',
    handedness: 'light',
  },
  {
    key: 'pf1/42M7kFLkyccrj1uf',
    evidence: 'CRB cr_equip_arms_armor.lst:315: WIELD:Light, SIZE:M.',
    handedness: 'light',
  },
  {
    key: 'pf1/ZBnZt4RlEg7ckoKE',
    evidence:
      'CRB cr_equip_arms_armor.lst:316 (p.148) and native description: fire with one hand, load with two. PCGen SIZE:S explains 1d6 vs native Medium 1d8; hands=2 describes loading.',
    handedness: 'oneHanded',
  },
  {
    key: 'pf1/BgTqaNqyS3tnLGAg',
    evidence: 'CRB cr_equip_arms_armor.lst:311: WIELD:Light.',
    handedness: 'light',
  },
  {
    key: 'pf1/CUFJ4SDh7TKSrjx0',
    evidence: 'CRB cr_equip_arms_armor.lst:300: WIELD:TwoHandsOnly.',
    strengthDamageHold:
      'Native Blowgun adds Strength but the PCGen projectile profile does not; Strength behavior remains held for source review.',
    handedness: 'twoHanded',
  },
  {
    key: 'pf1/c2cwyWi0Jn5PMggb',
    evidence:
      'APG apg_equip_arms_armor.lst:78: CRITMULT:-; native critMult=1 represents the same absence of extra critical damage. Stored threat/mult cannot express no critical.',
    criticalPolicy: { kind: 'noCritical' },
  },
  {
    key: 'pf1/OPTlPwKg2NyQAjhe',
    evidence:
      'Whip: CRB cr_equip_arms_armor.lst:188 CRITRANGE:1 (threat 20), CRITMULT:x2; the native critRange:null is not taken.',
    criticalPolicy: { kind: 'book', threat: 20, mult: 2 },
  },
  {
    key: 'pf1/oAb9EXEzaLRGfYxL',
    evidence:
      'Sickle: CRB cr_equip_arms_armor.lst:146 CRITRANGE:1 (threat 20), CRITMULT:x2; the native critRange:null is not taken.',
    criticalPolicy: { kind: 'book', threat: 20, mult: 2 },
  },
  {
    key: 'pf1/6eAg4BT0RM8tfyUN',
    evidence:
      'Quarterstaff: CRB cr_equip_arms_armor.lst:152 TYPE ...Bludgeoning; ALTTYPE ...Bludgeoning, ALTDAMAGE:1d6, ALTCRITRANGE:1 (threat 20), ALTCRITMULT:x2.',
    ends: {
      damageTypes: ['bludgeoning'],
      otherEnd: {
        dice: '1d6',
        threat: 20,
        mult: 2,
        damageTypes: ['bludgeoning'],
      },
    },
  },
  {
    key: 'pf1/PmiF2bF8uhzghtuz',
    evidence:
      'Orc Double Axe: CRB cr_equip_arms_armor.lst:189 TYPE ...Slashing; ALTTYPE ...Slashing, ALTDAMAGE:1d8, ALTCRITRANGE:1 (threat 20), ALTCRITMULT:x3.',
    ends: {
      damageTypes: ['slashing'],
      otherEnd: { dice: '1d8', threat: 20, mult: 3, damageTypes: ['slashing'] },
    },
  },
  {
    key: 'pf1/RY3sfrMSDs0OGLAH',
    evidence:
      'Dire Flail: CRB cr_equip_arms_armor.lst:192 TYPE ...Bludgeoning; ALTTYPE ...Bludgeoning, ALTDAMAGE:1d8, ALTCRITRANGE:1 (threat 20), ALTCRITMULT:x2.',
    ends: {
      damageTypes: ['bludgeoning'],
      otherEnd: {
        dice: '1d8',
        threat: 20,
        mult: 2,
        damageTypes: ['bludgeoning'],
      },
    },
  },
  {
    key: 'pf1/VM6EF0t88wdSMQDd',
    evidence:
      'Gnome Hooked Hammer: CRB cr_equip_arms_armor.lst:193 TYPE ...Bludgeoning; ALTTYPE ...Piercing, ALTDAMAGE:1d6, ALTCRITRANGE:1 (threat 20), ALTCRITMULT:x4.',
    ends: {
      damageTypes: ['bludgeoning'],
      otherEnd: { dice: '1d6', threat: 20, mult: 4, damageTypes: ['piercing'] },
    },
  },
  {
    key: 'pf1/4nFjnETINUoBFWKX',
    evidence:
      'Two-Bladed Sword: CRB cr_equip_arms_armor.lst:194 TYPE ...Slashing; ALTTYPE ...Slashing, ALTDAMAGE:1d8, ALTCRITRANGE:2 (threat 19), ALTCRITMULT:x2.',
    ends: {
      damageTypes: ['slashing'],
      otherEnd: { dice: '1d8', threat: 19, mult: 2, damageTypes: ['slashing'] },
    },
  },
  {
    key: 'pf1/aji2yHRoqFAHHfm6',
    evidence:
      'Dwarven Urgrosh: CRB cr_equip_arms_armor.lst:195 TYPE ...Slashing; ALTTYPE ...Piercing, ALTDAMAGE:1d6, ALTCRITRANGE:1 (threat 20), ALTCRITMULT:x3.',
    ends: {
      damageTypes: ['slashing'],
      otherEnd: { dice: '1d6', threat: 20, mult: 3, damageTypes: ['piercing'] },
    },
  },
  {
    key: 'pf1/aQRocmXzAwvZkBEZ',
    evidence:
      'Chain Spear: UE ue_equip_arms_armor.lst:366 TYPE ...Piercing.Slashing, CRITRANGE:1 (threat 20), CRITMULT:x2; ALTTYPE ...Slashing, ALTDAMAGE:1d6, ALTCRITRANGE:1 (threat 20), ALTCRITMULT:x2; the native critRange:null is not taken.',
    criticalPolicy: { kind: 'book', threat: 20, mult: 2 },
    ends: {
      damageTypes: ['piercing', 'slashing'],
      otherEnd: { dice: '1d6', threat: 20, mult: 2, damageTypes: ['slashing'] },
    },
  },
  {
    key: 'pf1/TXd09UXUUNBWPk4Q',
    evidence:
      'Native Frost Brand and CRB p.471: +3 greatsword; inherit the stable Greatsword identity.',
    baseItemKey: 'pf1/oyUApQSVsAqzyjdz',
  },
  // Specific magic weapons of the pf1-content pack (root's decision
  // 2026-12-05, point 5): each record's own weapon is a stub, so the mapper
  // releases it with no weapon body and it takes its Base Item's weapon.
  {
    key: 'pf1-content/d2uYF6Khnkbli1cP',
    evidence:
      'Beaststrike Club: pf1-content src/pf-magic-items/Beaststrike_Club_d2uYF6Khnkbli1cP.yaml, baseTypes [Club]; description "This +1 club"; base Club, native weapons-and-ammo/club.vu3N4zCRDTUJ5FW4.yaml (pf1/vu3N4zCRDTUJ5FW4).',
    baseItemKey: 'pf1/vu3N4zCRDTUJ5FW4',
  },
  {
    key: 'pf1-content/rxohu6TMSGDXM2LS',
    evidence:
      'Blade of Binding: pf1-content src/pf-magic-items/Blade_of_Binding_rxohu6TMSGDXM2LS.yaml, baseTypes [Greatsword]; description "This +1 greatsword"; base Greatsword, native weapons-and-ammo/greatsword.oyUApQSVsAqzyjdz.yaml (pf1/oyUApQSVsAqzyjdz).',
    baseItemKey: 'pf1/oyUApQSVsAqzyjdz',
  },
  {
    key: 'pf1-content/acS8WyjoKA7zPrMi',
    evidence:
      'Boulderhead Mace: pf1-content src/pf-magic-items/Boulderhead_Mace_acS8WyjoKA7zPrMi.yaml, baseTypes [Heavy Mace]; description "this +1 heavy mace"; base Heavy Mace, native weapons-and-ammo/heavy-mace.AbmnL8ilLH6r95Oa.yaml (pf1/AbmnL8ilLH6r95Oa).',
    baseItemKey: 'pf1/AbmnL8ilLH6r95Oa',
  },
  {
    key: 'pf1-content/zuJ9vpa3G83SwLzd',
    evidence:
      'Dagger of Venom: pf1-content src/pf-magic-items/Dagger_of_Venom_zuJ9vpa3G83SwLzd.yaml, baseTypes [Dagger]; description "This black +1 dagger"; base Dagger, native weapons-and-ammo/dagger.fOSuWwRSZLTrROch.yaml (pf1/fOSuWwRSZLTrROch).',
    baseItemKey: 'pf1/fOSuWwRSZLTrROch',
  },
  {
    key: 'pf1-content/t703OJEFhDjqGM9u',
    evidence:
      'Fork of the Forgotten One: pf1-content src/pf-artifacts/Fork_of_the_Forgotten_One_t703OJEFhDjqGM9u.yaml, baseTypes [Ranseur]; description "This +5 flaming wounding unholy ranseur"; base Ranseur, native weapons-and-ammo/ranseur.naiJiv2t267Xyi09.yaml (pf1/naiJiv2t267Xyi09).',
    baseItemKey: 'pf1/naiJiv2t267Xyi09',
  },
  {
    key: 'pf1-content/BNxTXNJ5kUtnWxs4',
    evidence:
      'Guarding Blade: pf1-content src/pf-magic-items/Guarding_Blade_BNxTXNJ5kUtnWxs4.yaml, baseTypes [Short Sword]; description "This +1 dancing short sword"; base Shortsword (the base spells it as one word), native weapons-and-ammo/shortsword.05rD6YP5sVSrKY28.yaml (pf1/05rD6YP5sVSrKY28).',
    baseItemKey: 'pf1/05rD6YP5sVSrKY28',
  },
  {
    key: 'pf1-content/uEWfROJls9Td8TWk',
    evidence:
      'Hero\'s Blade: pf1-content src/pf-magic-items/Hero_s_Blade_uEWfROJls9Td8TWk.yaml, baseTypes [Longsword]; description "this ornate +2 longsword"; base Longsword, native weapons-and-ammo/longsword.zWRlna42PMJVX6un.yaml (pf1/zWRlna42PMJVX6un).',
    baseItemKey: 'pf1/zWRlna42PMJVX6un',
  },
  {
    key: 'pf1-content/eU00OShHxjUokcSg',
    evidence:
      'Lance of Jousting: pf1-content src/pf-magic-items/Lance_of_Jousting_eU00OShHxjUokcSg.yaml, baseTypes [Lance]; description "This ornately designed +1 lance"; base Lance, native weapons-and-ammo/lance.wuW25pHWYQGW81jL.yaml (pf1/wuW25pHWYQGW81jL).',
    baseItemKey: 'pf1/wuW25pHWYQGW81jL',
  },
  {
    key: 'pf1-content/3uDC2K6NWo3L6okS',
    evidence:
      'Shieldsplitter Lance: pf1-content src/pf-magic-items/Shieldsplitter_Lance_3uDC2K6NWo3L6okS.yaml, baseTypes [Lance]; description "This +1 keen lance"; base Lance, native weapons-and-ammo/lance.wuW25pHWYQGW81jL.yaml (pf1/wuW25pHWYQGW81jL).',
    baseItemKey: 'pf1/wuW25pHWYQGW81jL',
  },
  {
    key: 'pf1-content/0gIMa4XruFSFJrVI',
    evidence:
      'Silver Dagger, Masterwork: pf1-content src/pf-magic-items/Silver_Dagger__Masterwork_0gIMa4XruFSFJrVI.yaml, no baseTypes; description "this alchemical silver dagger"; base Dagger, native weapons-and-ammo/dagger.fOSuWwRSZLTrROch.yaml (pf1/fOSuWwRSZLTrROch).',
    baseItemKey: 'pf1/fOSuWwRSZLTrROch',
  },
  {
    key: 'pf1-content/HGoibYIJGpVI2jut',
    evidence:
      'Spirit Blade: pf1-content src/pf-magic-items/Spirit_Blade_HGoibYIJGpVI2jut.yaml, baseTypes [Dagger]; description "a +3 ghost touch dagger"; base Dagger, native weapons-and-ammo/dagger.fOSuWwRSZLTrROch.yaml (pf1/fOSuWwRSZLTrROch).',
    baseItemKey: 'pf1/fOSuWwRSZLTrROch',
  },
  {
    key: 'pf1-content/XCuVw5nkfUNs5Pj6',
    evidence:
      'Trident of Stability: pf1-content src/pf-magic-items/Trident_of_Stability_XCuVw5nkfUNs5Pj6.yaml, baseTypes [Trident]; description "this sturdy but tarnished +1 trident"; base Trident, native weapons-and-ammo/trident.2mw29eyL5mzZgKqR.yaml (pf1/2mw29eyL5mzZgKqR).',
    baseItemKey: 'pf1/2mw29eyL5mzZgKqR',
  },
  {
    key: 'pf1-content/gPg9NlZvgLqEG6KM',
    evidence:
      'Undercutting Axe: pf1-content src/pf-magic-items/Undercutting_Axe_gPg9NlZvgLqEG6KM.yaml, baseTypes [Battleaxe]; description "This +1 giant-bane battleaxe"; base Battle Axe (the base spells it as two words), native weapons-and-ammo/battle-axe.JIljkqPWhmvAPYbI.yaml (pf1/JIljkqPWhmvAPYbI).',
    baseItemKey: 'pf1/JIljkqPWhmvAPYbI',
  },
];

export function findWeaponImportRule(key: string) {
  return weaponImportRules.find((rule) => rule.key === key);
}

/**
 * A record the release carries with no weapon body, because the sheet
 * calculates that weapon itself (root's decision 2026-12-05, point 4). The
 * mapper emits the item without its native weapon.
 */
type NoWeaponBodyRule = { kind: 'noWeaponBody'; key: string; evidence: string };

const noWeaponBodyRules: readonly NoWeaponBodyRule[] = [
  {
    kind: 'noWeaponBody',
    key: 'pf1/1sU57tRb1My6XZMC',
    evidence:
      "Unarmed Strike: native monster-abilities/unarmed-strike.1sU57tRb1My6XZMC.yaml, type attack, action sizeRoll(1, 3, @size) bludgeoning, nonlethal. The sheet's built-in unarmed strike is this weapon: builtInUnarmedWeapon (src/lib/character-sheet-attacks.ts:83-97: 1d3 bludgeoning, 20/x2, light, always proficient), selected by weaponEntryId 'unarmed' (UNARMED_STRIKE_ID, src/lib/character-sheet-attack-types.ts:7) and calculated at src/lib/character-sheet-attacks.ts:548-591; a weapon on the Gear item would add a second unarmed strike.",
  },
];

export function findNoWeaponBodyRule(key: string) {
  return noWeaponBodyRules.find((rule) => rule.key === key);
}

// CRB pp.145–149, pinned cr_equip_arms_armor.lst:301–313.
const crossbowReloads = new Map<string, 'move' | 'fullRound' | 'free'>([
  ['Hand Crossbow', 'move'],
  ['Light Crossbow', 'move'],
  ['Heavy Crossbow', 'fullRound'],
  ['Repeating Light Crossbow', 'free'],
  ['Repeating Heavy Crossbow', 'free'],
]);
export function weaponReloadRule(baseType: string) {
  return crossbowReloads.get(baseType);
}

// CRB pp.145–149, pinned cr_equip_arms_armor.lst:305,316.
// These reviewed profiles share projectile Strength and move-action loading;
// other sling variants require their own source/model decisions.
const slingRule = {
  strengthDamage: 'sling',
  reload: 'move',
  thrown: false,
} as const;
const slingWeaponRules = new Map([
  ['Sling', slingRule],
  ['Halfling Sling Staff', slingRule],
]);
export function findSlingWeaponRule(baseType: string) {
  return slingWeaponRules.get(baseType);
}

/**
 * A shield's Bash action (#424 "Shield bash fallbacks"): Foundry gives it no
 * weapon proficiency (subType `shield`) and no handedness, so each pinned
 * shield needs a reviewed rule. `mapped` takes both from pinned PCGen rows
 * (the pinned PRD capture holds no equipment pages); `held` keeps today's
 * legacy fallback, which the candidate adapter refuses, because the pinned
 * sources do not settle it. A shield with a Bash and no rule stays held too.
 */
type ShieldBashRule =
  | {
      kind: 'mapped';
      key: string;
      proficiency: 'martial' | 'exotic';
      handedness: 'light' | 'oneHanded';
      evidence: string;
    }
  | { kind: 'held'; key: string; reason: string };

// CRB p.152 shield bash: "Shieldbash (Light Shield)" Martial, WIELD:Light and
// "Shieldbash (Heavy Shield)" Martial, WIELD:OneHanded (pinned
// cr_equip_arms_armor.lst:293-294; cr_profs_weapon.lst:16 Martial). A shield
// row typed ShieldBash bashes through these.
const crbLightBash =
  'CRB cr_equip_arms_armor.lst:293 Shieldbash (Light Shield): Martial, WIELD:Light';
const crbHeavyBash =
  'CRB cr_equip_arms_armor.lst:294 Shieldbash (Heavy Shield): Martial, WIELD:OneHanded';
const shieldBashRules: readonly ShieldBashRule[] = [
  {
    kind: 'mapped',
    key: 'pf1/l1qNkx4xGXelq6yY',
    proficiency: 'martial',
    handedness: 'light',
    evidence: `Light Wooden Shield: cr_equip_arms_armor.lst:110 Shield.Light ShieldBash, WIELD:Light; ${crbLightBash}.`,
  },
  {
    kind: 'mapped',
    key: 'pf1/iRB7ACzHf14VIk4M',
    proficiency: 'martial',
    handedness: 'light',
    evidence: `Light Steel Shield: cr_equip_arms_armor.lst:111 Shield.Light ShieldBash, WIELD:Light; ${crbLightBash}.`,
  },
  {
    kind: 'mapped',
    key: 'pf1/6zjwZeZmhqmAFC82',
    proficiency: 'martial',
    handedness: 'oneHanded',
    evidence: `Heavy Wooden Shield: cr_equip_arms_armor.lst:112 Shield.Heavy ShieldBash, WIELD:OneHanded; ${crbHeavyBash}.`,
  },
  {
    kind: 'mapped',
    key: 'pf1/2fK608aSYU9QDmzw',
    proficiency: 'martial',
    handedness: 'oneHanded',
    evidence: `Heavy Steel Shield: cr_equip_arms_armor.lst:113 Shield.Heavy ShieldBash, WIELD:OneHanded; ${crbHeavyBash}.`,
  },
  {
    kind: 'mapped',
    key: 'pf1/mcDNhbR4RQ5Z1ckQ',
    proficiency: 'martial',
    handedness: 'light',
    evidence: `Quickdraw light wooden shield: APG apg_equip_arms_armor.lst:53 Shield.Light, WIELD:Light, and :58 ShieldBash; ${crbLightBash}.`,
  },
  {
    kind: 'mapped',
    key: 'pf1/z5iAeUTo3r6qlEfd',
    proficiency: 'martial',
    handedness: 'light',
    evidence: `Quickdraw light steel shield: APG apg_equip_arms_armor.lst:54 Shield.Light, WIELD:Light, and :59 ShieldBash; ${crbLightBash}.`,
  },
  {
    kind: 'mapped',
    key: 'pf1/OZHfmAh4i6Bkoun3',
    proficiency: 'martial',
    handedness: 'oneHanded',
    evidence: `Wooden Snarlshield: aa2_equip_arms_armor.lst:32 Shield.Heavy ShieldBash, WIELD:OneHanded (gnog_equip_arms_armor.lst:11 WIELD:OneHanded); ${crbHeavyBash}.`,
  },
  {
    kind: 'mapped',
    key: 'pf1/Lq7YjIXW1SfV4EKr',
    proficiency: 'martial',
    handedness: 'oneHanded',
    evidence: `Steel Snarlshield: aa2_equip_arms_armor.lst:31 Shield.Heavy ShieldBash, WIELD:OneHanded (gnog_equip_arms_armor.lst:10 WIELD:OneHanded); ${crbHeavyBash}.`,
  },
  {
    kind: 'mapped',
    key: 'pf1/kc4ZuOEIEx1ZlXgJ',
    proficiency: 'exotic',
    handedness: 'light',
    evidence:
      'Leather Madu as a weapon: UC uc_equip_arms_armor.lst:86 PROFICIENCY:WEAPON|Madu, Exotic, 1d4 piercing, WIELD:Light; uc_profs_weapon.lst:121 Exotic.Light; lofpg_equip_general.lst:8 Exotic.',
  },
  {
    kind: 'mapped',
    key: 'pf1/h8Jq6rEHJ8xc4SIn',
    proficiency: 'exotic',
    handedness: 'light',
    evidence:
      'Steel Madu as a weapon: UC uc_equip_arms_armor.lst:87 PROFICIENCY:WEAPON|Madu, Exotic, 1d4 piercing, WIELD:Light; uc_profs_weapon.lst:121 Exotic.Light; lofpg_equip_general.lst:8 Exotic.',
  },
  {
    kind: 'mapped',
    key: 'pf1/inF1zaK0XoeTdBIc',
    proficiency: 'exotic',
    handedness: 'light',
    evidence:
      'Dwarven War-Shield as a weapon (the native Bash is its 1d6 piercing and slashing): aa2_equip_arms_armor.lst:48 Exotic, 1d6, WIELD:Light; aa2_profs_weapon.lst:20 Exotic.Light.',
  },
  {
    kind: 'held',
    key: 'pf1/mDqCTp8wMKbSOo1x',
    reason:
      'Klar: PCGen types its weapon use martial but disagrees on handedness: WIELD:Light at cotctpg_equip_arms_armor.lst:14 and vbol_equip_arms_armor.lst:17, OneHanded at iswg_equip_arms_armor.lst:11, aa_equip_arms_armor.lst:54 and ue_profs_weapon.lst:38.',
  },
  {
    kind: 'held',
    key: 'pf1/alQVMlHc89hMxK2M',
    reason:
      'Hard light shield: tg_equip.lst:41 types it a heavy shield with no bash weapon row, proficiency or WIELD; no pinned source settles its bash.',
  },
];

export function findShieldBashRule(key: string) {
  return shieldBashRules.find((rule) => rule.key === key);
}
