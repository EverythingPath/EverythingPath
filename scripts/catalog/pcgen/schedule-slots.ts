import { canonicalReleaseJson } from '../../../src/lib/catalog/release-schema';
import type { At, ScheduleClassName } from './schedule-model';
import { reviewedSchedule, rowKeyOf } from './schedules';

/**
 * S3: the reviewed bonus feat slots of a class schedule's rows. Each rule
 * gives one feat slot to the feature's acquisition and to each of its
 * increments, so a part replacement of a row removes that row's slot. A slot
 * is restricted to the feat types the printed rule names, or to the feats it
 * names (a list that may grow by class level), or both; the types are
 * Foundry's feat tags (`Combat`, `Item Creation`, `Metamagic`, `Teamwork`),
 * the feats their stable keys. The sheet warns, never refuses, on a feat
 * outside the slot (#313), and a slot that waives prerequisites waives them
 * for whatever feat fills it.
 *
 * Outstanding, with no default (S3 design §2d):
 * - Wizard 5/10/15/20, "a metamagic feat, an item creation feat, or Spell
 *   Mastery" (wizard.html:397): the sheet ANDs feat types with named feats,
 *   so the union needs calculator code (#716).
 * - The Scaled Fist's additions to the monk's list (Dragon Style and the
 *   rest, PCGen lod_abilities_class.lst:278): an archetype's list, which no
 *   rule here gives.
 * - Ranger combat style, Sorcerer and Bloodrager bloodline feats: the pool
 *   depends on a choice (#716/#739).
 */
export type ScheduleSlotRule = {
  className: ScheduleClassName;
  /** The schedule's feature (`id`) whose rows each grant a slot. */
  feature: string;
  /** Foundry feat tags; a feat of any of them fits the slot. */
  featTypes?: readonly string[];
  /**
   * The named feats by stable key, each list added at a class level: a row
   * at class level L takes every list added at L or below.
   */
  feats?: readonly { addedAt: number; keys: readonly string[] }[];
  /** The printed rule waives the slot's feats' prerequisites. */
  ignoresPrerequisites?: true;
  /** The PRD line printing the rule, under the capture's `pages/`. */
  printed: At;
};

/**
 * The monk's bonus feat list (CRB monk.html:402; Pathfinder Unchained
 * monk.html:409 prints the same), by the class level that adds each part.
 * Each key is the one pinned feats-pack record of that name (pf1 418761d2
 * packs/feats), never the same-name class ability (Deflect Arrows
 * `pf1/EiDhmv4BnQAq2xRw`, Throw Anything `pf1/jlvZK3xsfsDC358a`, Snatch
 * Arrows `pf1/UuALULc4QtYDIZOX`, Improved Trip `pf1-content/eMAPmGJ0X5DPWB7U`).
 */
const monkBonusFeatList = [
  {
    // "These feats must be taken from the following list: Catch Off-Guard,
    // Combat Reflexes, Deflect Arrows, Dodge, Improved Grapple, Scorpion
    // Style, and Throw Anything."
    addedAt: 1,
    keys: [
      'pf1/bZ1YdzkT8NtRIEJ4', // Catch Off-Guard
      'pf1/h9nHYLxXvIXBTmup', // Combat Reflexes
      'pf1/ACEQfonKVqh0fwkK', // Deflect Arrows
      'pf1/JreaiTHdyWFNj3Tb', // Dodge
      'pf1/ZmQkRk93nbHxsQSt', // Improved Grapple
      'pf1/2AfSIVge3bg8r6wr', // Scorpion Style
      'pf1/gGfXQq0IZrxdcZDx', // Throw Anything
    ],
  },
  {
    // "At 6th level, the following feats are added to the list: Gorgon's
    // Fist, Improved Bull Rush, Improved Disarm, Improved Feint, Improved
    // Trip, and Mobility."
    addedAt: 6,
    keys: [
      'pf1/nhUawPP4jfED3CYV', // Gorgon's Fist
      'pf1/dn2KgHFQRbuoNRx0', // Improved Bull Rush
      'pf1/711B9WNFgpdDKKf2', // Improved Disarm
      'pf1/tocde3sKG1O3GKgd', // Improved Feint
      'pf1/gTrGPxzN054GfpkM', // Improved Trip
      'pf1/R7L4SlGRlnThqFrP', // Mobility
    ],
  },
  {
    // "At 10th level, the following feats are added to the list: Improved
    // Critical, Medusa's Wrath, Snatch Arrows, and Spring Attack."
    addedAt: 10,
    keys: [
      'pf1/TbOPtIL8Fv8obXtP', // Improved Critical
      'pf1/sOCyCmNxe2MBbEaI', // Medusa's Wrath
      'pf1/bHcqTC4Lf3aVl3VO', // Snatch Arrows
      'pf1/ugQyUpqPBDsqLyra', // Spring Attack
    ],
  },
] as const;

export const scheduleSlotRules: readonly ScheduleSlotRule[] = [
  {
    // "These bonus feats must be selected from those listed as combat feats."
    className: 'Fighter',
    feature: 'bonus-feats',
    featTypes: ['Combat'],
    printed: 'coreRulebook/classes/fighter.html:380',
  },
  {
    // "These bonus feats must be selected from those listed as combat feats."
    className: 'Cavalier',
    feature: 'bonus-feat',
    featTypes: ['Combat'],
    printed: 'advancedPlayersGuide/baseClasses/cavalier.html:392',
  },
  {
    // "...from those listed as combat, item creation, or metamagic feats."
    className: 'Magus',
    feature: 'bonus-feats',
    featTypes: ['Combat', 'Item Creation', 'Metamagic'],
    printed: 'ultimateMagic/spellcasters/magus.html:424',
  },
  {
    // "These bonus feats must be selected from those listed as teamwork feats."
    className: 'Inquisitor',
    feature: 'teamwork-feat',
    featTypes: ['Teamwork'],
    printed: 'advancedPlayersGuide/baseClasses/inquisitor.html:432',
  },
  {
    // "A monk need not have any of the prerequisites normally required for
    // these feats to select them."
    className: 'Monk',
    feature: 'bonus-feat',
    feats: monkBonusFeatList,
    ignoresPrerequisites: true,
    printed: 'coreRulebook/classes/monk.html:402',
  },
  {
    // The same list and waiver; both monks' schedules name the one
    // acquisition, so the two rules give its row equal slots.
    className: 'Monk (Unchained)',
    feature: 'bonus-feat',
    feats: monkBonusFeatList,
    ignoresPrerequisites: true,
    printed: 'unchained/classes/monk.html:409',
  },
];

export type ScheduleSlot = {
  kind: 'feat';
  count: number;
  featTypes?: string[];
  /** Stable keys, sorted. */
  feats?: string[];
  ignoresPrerequisites?: true;
};

/** A rule's slot on a row at this class level; no key it does not give. */
function slotAt(rule: ScheduleSlotRule, classLevel: number): ScheduleSlot {
  if (!rule.featTypes && !rule.feats)
    throw new Error(
      `Slot rule for ${rule.className} ${rule.feature} names no feat types or feats.`,
    );
  const feats = rule.feats
    ?.filter(({ addedAt }) => addedAt <= classLevel)
    .flatMap(({ keys }) => keys);
  return {
    kind: 'feat',
    count: 1,
    ...(rule.featTypes ? { featTypes: [...rule.featTypes] } : {}),
    ...(feats ? { feats: [...new Set(feats)].sort() } : {}),
    ...(rule.ignoresPrerequisites ? { ignoresPrerequisites: true } : {}),
  };
}

/**
 * Each slot-bearing row's catalog key (the acquisition's Foundry key, else
 * the increment's), with its slot. A rule naming no reviewed class or
 * feature, or neither feat types nor feats, throws; so does a row two rules
 * claim, unless both give it a canonically equal slot (both monks list one
 * acquisition).
 */
export function reviewedScheduleSlots(
  rules: readonly ScheduleSlotRule[] = scheduleSlotRules,
) {
  const slots = new Map<string, ScheduleSlot>();
  for (const rule of rules) {
    const schedule = reviewedSchedule(rule.className);
    if (!schedule)
      throw new Error(`Slot rule names no reviewed class: ${rule.className}.`);
    const feature = schedule.features.find(({ id }) => id === rule.feature);
    if (!feature)
      throw new Error(
        `Slot rule names no ${rule.className} feature: ${rule.feature}.`,
      );
    for (const classLevel of feature.levels) {
      const key = rowKeyOf(schedule, feature, classLevel);
      const slot = slotAt(rule, classLevel);
      const claimed = slots.get(key);
      if (
        claimed &&
        canonicalReleaseJson(claimed) !== canonicalReleaseJson(slot)
      )
        throw new Error(`Two slot rules give ${key} different slots.`);
      slots.set(key, slot);
    }
  }
  return slots;
}
