// @vitest-environment node
// pbl-released-feats-3 (PRD #251): the feat batch units' resolver blocks
// (feats-348 to feats-356), on entries imported from the pinned store. One
// import holds every key of the nine batches' key data (released-feat-keys.ts);
// each describe looks its feats up by name within its batch's named keys, as
// the batch units looked them up within their preview, and picks a Modifier's
// local Situation by its position (`indexSituation`), as each of the nine
// units' `situation(name, index)` did. Each case asserts what the importer
// emits for the named entries and what the resolver or the sheet computes
// from them; the batch reviews' records and comparison files are not read, so
// the units' checks of those stay with the units. The last describe carries
// the assertions on rule-bearing fields of emitted entries that the units'
// proof blocks held (pbl-released-kinds-decision-20261128.md).
import { describe, expect, it } from 'vitest';
import {
  assessCatalogAdmission,
  buildAssessmentBinding,
} from '../../scripts/catalog/admission';
import { readCommittedRegisterAdmission } from '../../scripts/catalog/register-admission';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import { importedCatalogEntrySchema } from '../../src/lib/catalog/imported-entry-schema';
import { reviewedAdmission } from '../../src/lib/catalog/reviewed-data';
import {
  calculateCharacterSheetProjections,
  resolveSheet,
} from '../../src/lib/character-sheet';
import { assessBatchAdmission } from './batch-admission';
import { importReleasedEntries } from './released-entries';
import {
  batchAdmission,
  batchFields,
  incidentalDetailFields,
  incidentalFields,
  ruleBearingDetailFields,
  ruleBearingFields,
} from './released-feats-348-tables';
import {
  featBatches,
  featBatchKeys,
  type FeatBatch,
} from './released-feat-keys';
import { assessmentStatus, featBatch } from './released-feat-sheet';
import { expectAutomaticSkillFocus } from './skill-focus-assertions';
import { assessWithUnclearedHolds } from './uncleared-holds';

const { entries, artifact } = await importReleasedEntries(
  featBatchKeys([
    'feats-348',
    'feats-349',
    'feats-350',
    'feats-351',
    'feats-352',
    'feats-353',
    'feats-354',
    'feats-355',
    'feats-356',
  ]),
);

// The gate's results on the released import: as the batch tests ran it (the
// assessment path alone, with the reviewed admission) and as a release build
// runs it (with the committed notice register).
const batchGateRun = assessBatchAdmission({ artifact, ...reviewedAdmission });
const batchGate = gateStates(batchGateRun);
// The gate as the feats-356 test ran it: no notice hold cleared.
const unclearedGateRun = assessWithUnclearedHolds({
  artifact,
  ...reviewedAdmission,
});
const releaseGate = gateStates(
  assessCatalogAdmission({
    artifact,
    ...(await readCommittedRegisterAdmission()),
  }),
);

/**
 * pbl-released-feats-4 (fix r1): every key the import emits that has no row
 * in a batch preview of feats-348 to feats-356, with its name and kind: the
 * references' classes, class features, races, racial traits and feats of
 * other batches, and what the importer emits with them. No preview of these
 * batches holds them, so they have no row in `batchFields`. Captured at
 * 596823ed by ep-orch/mvp-20261023/pbl-released-feats-4/list-348-without-row.mts.
 */
const importedWithoutRow: readonly string[] = [
  'everythingpath/fighter-armor-training-11', // Armor Training 3 (classFeature)
  'everythingpath/fighter-armor-training-15', // Armor Training 4 (classFeature)
  'everythingpath/fighter-armor-training-7', // Armor Training 2 (classFeature)
  'everythingpath/inquisitor-judgment-10', // Judgment 4/day (classFeature)
  'everythingpath/inquisitor-judgment-13', // Judgment 5/day (classFeature)
  'everythingpath/inquisitor-judgment-16', // Judgment 6/day (classFeature)
  'everythingpath/inquisitor-judgment-19', // Judgment 7/day (classFeature)
  'everythingpath/inquisitor-judgment-4', // Judgment 2/day (classFeature)
  'everythingpath/inquisitor-judgment-7', // Judgment 3/day (classFeature)
  'everythingpath/paladin-smite-evil-10', // Smite Evil 4/day (classFeature)
  'everythingpath/paladin-smite-evil-13', // Smite Evil 5/day (classFeature)
  'everythingpath/paladin-smite-evil-16', // Smite Evil 6/day (classFeature)
  'everythingpath/paladin-smite-evil-19', // Smite Evil 7/day (classFeature)
  'everythingpath/paladin-smite-evil-4', // Smite Evil 2/day (classFeature)
  'everythingpath/paladin-smite-evil-7', // Smite Evil 3/day (classFeature)
  'everythingpath/slayer-studied-target-10', // 3rd Studied Target (classFeature)
  'everythingpath/slayer-studied-target-15', // 4th Studied Target (classFeature)
  'everythingpath/slayer-studied-target-20', // 5th Studied Target (classFeature)
  'everythingpath/slayer-studied-target-5', // 2nd Studied Target (classFeature)
  'local/race-ability-scores/pf1/19JcztRuEWbrOqQW', // Ability Score Modifiers (Hobgoblin) (racialTrait)
  'local/race-ability-scores/pf1/4i8qiF2QnGnPOyKC', // Ability Score Modifiers (Wyvaran) (racialTrait)
  'local/race-ability-scores/pf1/FHY3oIk5zSOFncJH', // Ability Score Modifiers (Aasimar) (racialTrait)
  'local/race-ability-scores/pf1/Hf31mrYb3uucNyLO', // Ability Score Modifiers (Halfling) (racialTrait)
  'local/race-ability-scores/pf1/JOuAdPAOTat7d5v6', // Ability Score Modifiers (Orc) (racialTrait)
  'local/race-ability-scores/pf1/LMNzbqGSRAFQFE2Y', // Ability Score Modifiers (Kobold) (racialTrait)
  'local/race-ability-scores/pf1/NgIhxRI0axrf3fcO', // Ability Score Modifiers (Elf) (racialTrait)
  'local/race-ability-scores/pf1/PsRZOF49ZKtorZbs', // Ability Score Modifiers (Wyrwood) (racialTrait)
  'local/race-ability-scores/pf1/bOv30pyHB1gFbSTj', // Ability Score Modifiers (Goblin) (racialTrait)
  'local/race-ability-scores/pf1/efwHEwjvL9Z94MJI', // Ability Score Modifiers (Gnome) (racialTrait)
  'local/race-ability-scores/pf1/nEltI9y37rKJTeWo', // Ability Score Modifiers (Dwarf) (racialTrait)
  'local/race-ability-scores/pf1/nVjKDLZSRONzYm8f', // Ability Score Modifiers (Tiefling) (racialTrait)
  'local/race-ability-scores/pf1/yAS41rHv0WzDmuRm', // Ability Score Modifiers (Tengu) (racialTrait)
  'pf1-content/04r9dXVFjR0pE7iY', // Witch Knife (feat)
  'pf1-content/14LVyS60Qg1McdDO', // Boar Style (feat)
  'pf1-content/1NiYcDLPZqYUT0Jc', // Elemental Fist (feat)
  'pf1-content/2JWwVMFeqHnFDFSv', // Skill Focus (Stealth) (feat)
  'pf1-content/4fqoaibc3jzmEeNf', // Wilding Strike (feat)
  'pf1-content/5BQDRohYhtKZkurW', // Studied Combatant (feat)
  'pf1-content/BWBVdB9mTeHtNlLF', // Mobile Bulwark Style (feat)
  'pf1-content/Blkn380DkM6kDDxy', // Fast Learner (feat)
  'pf1-content/EDwa6PyFqI0cP5Pd', // Draconic Aspect (feat)
  'pf1-content/ENjkpTWbbNAHEoi2', // Azata Mischief (feat)
  'pf1-content/EswjYGIzAlg1fdTb', // Demon Hunter (feat)
  'pf1-content/GRDwQqsvtspPHrHj', // Desperate Swing (feat)
  'pf1-content/GjXeTboo2ZfulGuq', // Antagonize (feat)
  'pf1-content/Gux7KiSpRLj6nKxW', // Starry Grace (feat)
  'pf1-content/J0OrSFwDOvp2XNgJ', // Deathless Initiate (feat)
  'pf1-content/LuuFyWa6KYLfisCC', // Punishing Step (feat)
  'pf1-content/NkhzNoWJx6Gvd68a', // Wilding (feat)
  'pf1-content/PopIdrPioTyBwlQH', // Shield Wall (feat)
  'pf1-content/jDVyrcOaQchalM3C', // Spirit Sense (feat)
  'pf1-content/k4Y7qSzxO7UUzyjO', // Octopus Style (feat)
  'pf1-content/l7CqdrmNxsmEsBBG', // Orc (racialTrait)
  'pf1-content/lHpkh9WRLYgOP5kA', // Slashing Grace (feat)
  'pf1-content/lo2hoXCMbESWV4em', // Stick-Fighting Style (feat)
  'pf1-content/njTfIeFUlODWz8kC', // Awesome Throw (feat)
  'pf1-content/nzhy9W2TW16sSspK', // Banishing Critical (feat)
  'pf1-content/oyMcDftKfn3jiPkl', // Expert Sniper (feat)
  'pf1-content/pVEVblu8Ln9TC2f5', // Swordplay Style (feat)
  'pf1-content/q5koBlSJhsT4Piwg', // Swordplay Upset (feat)
  'pf1-content/qfC7oCO4ISFFJ2Pq', // Second Chance (feat)
  'pf1-content/s37YnyzMEl6K7YHQ', // Dimensional Awareness (feat)
  'pf1-content/uKpaIMlvkfLq4jsc', // Twin Thunders (feat)
  'pf1-content/uutpCVadAutfuCHi', // Deathless Master (feat)
  'pf1-content/witYarhLcitwPfdM', // Cautious Fighter (feat)
  'pf1-content/z94ffSZLIiZkZjl1', // Efreeti Stance (feat)
  'pf1-content/zBrrZynIB0EXagds', // Armor Focus (feat)
  'pf1-content/zNP31vRQbRDWjBy9', // Boar Ferocity (feat)
  'pf1/0bZf3SDkvVOe2ujH', // Lightning Reflexes (feat)
  'pf1/0spsP9ylE3goD3jc', // Mounted Combat (feat)
  'pf1/19JcztRuEWbrOqQW', // Hobgoblin (race)
  'pf1/24b0LaabeAlUx5gN', // Rogue (class)
  'pf1/26k1Gi7t5BoqxhIj', // Vital Strike (feat)
  'pf1/2TsDfK0SKC8IGVx4', // Smite Evil (classFeature)
  'pf1/2aTFNMs3pW6nUBlr', // Improved Unarmed Strike (feat)
  'pf1/3cq9YbgcMrAXC76j', // Dazzling Display (feat)
  'pf1/40X1l46RRbJE02qU', // Hypnotic Stare (classFeature)
  'pf1/4IIOGeT5qafH4HRa', // Masterful Tricks (classFeature)
  'pf1/4i8qiF2QnGnPOyKC', // Wyvaran (race)
  'pf1/4r83TfLHXrRmXtIn', // Animal Focus (classFeature)
  'pf1/53urYIbYYpQuoSLd', // Precise Shot (feat)
  'pf1/5JFfSqLMCpbRmERa', // Armor Training (classFeature)
  'pf1/5NS7Ec3WhKIkhygg', // Quarry (classFeature)
  'pf1/5op6M5xchCJNsYRt', // Bloodrage (classFeature)
  'pf1/5uUzVl0gLZ23vY96', // Occultist (class)
  'pf1/7mD4ZksvKFaorAfj', // Shield Focus (feat)
  'pf1/7zJTztNW7hdaqjKc', // Skill Focus (feat)
  'pf1/8rsFtye3PwM6CKli', // Point-Blank Shot (feat)
  'pf1/8snLqsJN4LLL00Nq', // Toughness (feat)
  'pf1/9FBT6uqlRgaw9gug', // Changeling (race)
  'pf1/9p0aAtCyLdcwnftS', // Wind Stance (feat)
  'pf1/Bs5i98ja24ODe9WL', // Hunter's Bond (classFeature)
  'pf1/DGDOm05afSJj454X', // Ninja (class)
  'pf1/E27lMw9YNOAjS009', // Bloodrager (class)
  'pf1/Ee7JHADKEK37tTHs', // Two-Weapon Fighting (feat)
  'pf1/FHY3oIk5zSOFncJH', // Aasimar (race)
  'pf1/FUW5mIXHNBBIQ1Sq', // Power Attack (feat)
  'pf1/Fv3FbmXptuDRiL5y', // Inquisitor (class)
  'pf1/GAoJIy6ycj3OovQT', // Kitsune (race)
  'pf1/GsjouI6B8X7BA5wN', // Stunning Fist (feat)
  'pf1/Hf31mrYb3uucNyLO', // Halfling (race)
  'pf1/Immo2BuSe5WGdRW9', // Hunter (class)
  'pf1/JNlMhMhcDO8wkXiw', // Critical Focus (feat)
  'pf1/JOuAdPAOTat7d5v6', // Orc (race)
  'pf1/JSPFo2fBkNlrtVqi', // Bodyguard (feat)
  'pf1/JnXrphJlr1ULx1MK', // Studied Target (classFeature)
  'pf1/JreaiTHdyWFNj3Tb', // Dodge (feat)
  'pf1/KMpuFun7YDFyuO8z', // Vine Leshy (race)
  'pf1/Kbuy0bkPlOYz5yaO', // Improved Steal (feat)
  'pf1/LMNzbqGSRAFQFE2Y', // Kobold (race)
  'pf1/MpvhQz62qw68D2pd', // Bane (classFeature)
  'pf1/NABgOSBRECIREaha', // Rapid Shot (feat)
  'pf1/NFxHebU1XhEs5WJh', // Combat Expertise (feat)
  'pf1/NgIhxRI0axrf3fcO', // Elf (race)
  'pf1/O0e0UCim27GPKFuW', // Diehard (feat)
  'pf1/O7Dn4bXZtMW0UstG', // Turn Undead (feat)
  'pf1/PsRZOF49ZKtorZbs', // Wyrwood (race)
  'pf1/QaMwiDFQdDwycTUO', // Disruptive (feat)
  'pf1/QvlxYVVsBDlykPKe', // Arcane Strike (feat)
  'pf1/R3a1OV18RwDJftvq', // Leadership (feat)
  'pf1/R7L4SlGRlnThqFrP', // Mobility (feat)
  'pf1/SS99IHuvIvzQ1v92', // Amateur Investigator (feat)
  'pf1/V2zY7BltkpSXwejy', // Spell Focus (feat)
  'pf1/VMVAqGze4cs3naya', // Nimble Moves (feat)
  'pf1/W8dxwZ1CZiwLKsqr', // Monk (class)
  'pf1/WLqBCT5DqmGAx8Wd', // Fighter (class)
  'pf1/XGvS0hHv58XAeQij', // Greater Bull Rush (feat)
  'pf1/Zeq6RWYv5otvg8q7', // Cleave (feat)
  'pf1/ZmQkRk93nbHxsQSt', // Improved Grapple (feat)
  'pf1/Zpd2gNTIy9U84n79', // Implements (classFeature)
  'pf1/bOv30pyHB1gFbSTj', // Goblin (race)
  'pf1/cCepRrfH5SalFfT4', // Half-Elf (race)
  'pf1/cOY76lMUkupH534m', // Slayer (class)
  'pf1/dCAXgdA6Db1Z3ccz', // Half-Orc (race)
  'pf1/dv8TDGs9c7h4awY2', // Mental Focus (classFeature)
  'pf1/e6IaBxKgMxy1yKlr', // Human (race)
  'pf1/efwHEwjvL9Z94MJI', // Gnome (race)
  'pf1/ehqx8txNRGMaNOPt', // Endurance (feat)
  'pf1/fLU25FvuRWMCSxPP', // Mesmerist (class)
  'pf1/fVRnBIHR4Jq6btvm', // Great Fortitude (feat)
  'pf1/fdEn4hZJkIhJEwrQ', // Resolve (classFeature)
  'pf1/gTrGPxzN054GfpkM', // Improved Trip (feat)
  'pf1/go4xOiSUP8R1QJ5N', // Improved Overrun (feat)
  'pf1/h9nHYLxXvIXBTmup', // Combat Reflexes (feat)
  'pf1/iAbIGhm7T2OK9Brt', // Iron Will (feat)
  'pf1/iYAQs7zjFbgcmect', // Spiritualist (class)
  'pf1/jCxcObXJfdDrx4WS', // Acrobatic (feat)
  'pf1/lRWXptGqGabk1vfH', // Critical Mastery (feat)
  'pf1/lxDJhpqwtR3J4UXx', // Agile Maneuvers (feat)
  'pf1/mMzCbplH8uWbU5XR', // Second Chance (classFeature)
  'pf1/mpe3JHJMINddqLWr', // Arcane Pool (classFeature)
  'pf1/n250dFlbykAIAg5Z', // Weapon Focus (feat)
  'pf1/nEltI9y37rKJTeWo', // Dwarf (race)
  'pf1/nVjKDLZSRONzYm8f', // Tiefling (race)
  'pf1/ohptcds1d5oG6Bjh', // Paladin (class)
  'pf1/pmAO1Sni8xx71pLF', // Blind-Fight (feat)
  'pf1/qI4IouTn4uvDPSXv', // Judgment (classFeature)
  'pf1/rp9HV7wYcMb333si', // Mounted Archery (feat)
  'pf1/ryQboCpsLfFBCzdL', // Phantom (classFeature)
  'pf1/tocde3sKG1O3GKgd', // Improved Feint (feat)
  'pf1/vWiTqHC4Y3Xn1Pme', // Weapon Finesse (feat)
  'pf1/w3wjj6s3N69BsMc3', // Ranger (class)
  'pf1/xZLcyrEKYZoJPS2k', // Magus (class)
  'pf1/yAS41rHv0WzDmuRm', // Tengu (race)
  'pf1/yM8xfml1Xrccfwux', // Samurai (class)
];

/** Each entry of the batch preview's key list, as the import emits it. */
function everyEntry(batch: FeatBatch) {
  const data: (typeof featBatches)[FeatBatch] = featBatches[batch];
  if (!('every' in data)) throw new Error(`${batch} lists no preview keys`);
  return data.every.map((key) => {
    const row = entries.get(key);
    if (!row) throw new Error(`${key} was not imported`);
    return row;
  });
}

/**
 * An entry's Situational Notes without their text (incidental, the catalog
 * digest's): how many it has, each one's target, Situation and condition.
 */
function noteShapes(row: { situationalNotes?: readonly { text: string }[] }) {
  return (row.situationalNotes ?? []).map(({ text: _text, ...rest }) => rest);
}

/** Each key's result in a gate's run: admitted, held, omitted or failed. */
function gateStates(gate: ReturnType<typeof assessCatalogAdmission>) {
  const states = new Map<string, string>();
  for (const row of gate.admitted) states.set(row.externalKey, 'admitted');
  for (const row of gate.held) states.set(row.externalKey, 'held');
  for (const row of gate.dependentOmissions)
    states.set(row.externalKey, 'omitted');
  for (const row of gate.failures) states.set(row.externalKey, 'failed');
  return states;
}

/**
 * Skill Focus (Linguistics) of feats-349, as the feats-350 and feats-351
 * units built it from that batch's preview: its Modifiers on another sheet
 * entry (`sheetEntryId`), sourced to its key.
 */
function otherSkillFocus(sheetEntryId: string) {
  return featBatch(entries, 'feats-349')
    .modifiers('Skill Focus (Linguistics)')
    .map((row) => ({ ...row, sheetEntryId }));
}

describe('the feats-348 keys', () => {
  const { entry, modifiers, indexSituation, featSheet } = featBatch(
    entries,
    'feats-348',
  );

  it('resolves balance and falling saves only in their exact local scopes, with nonstacking copies', () => {
    const rows = modifiers('Sure-Footed');
    expect(resolveSheet(rows)['skill.acr'].total).toBe(0);
    expect(resolveSheet(rows)['save.ref'].total).toBe(0);
    expect(
      resolveSheet(rows, { situations: [indexSituation('Sure-Footed')] })[
        'skill.acr'
      ].total,
    ).toBe(2);
    expect(
      resolveSheet(rows, { situations: [indexSituation('Sure-Footed', 1)] })[
        'save.ref'
      ].total,
    ).toBe(2);
    expect(
      resolveSheet(rows, { situations: ['charging'] })['save.ref'].total,
    ).toBe(0);
    expect(
      resolveSheet(rows, {
        situations: [
          { ...indexSituation('Sure-Footed'), sheetEntryId: 'foreign' },
        ],
      })['skill.acr'].total,
    ).toBe(0);
    const copies = rows.map((row) => ({
      ...row,
      sheetEntryId: 'copy',
      catalogEntryId: 'copy',
    }));
    expect(
      resolveSheet([...rows, ...copies], {
        situations: [
          indexSituation('Sure-Footed'),
          { ...indexSituation('Sure-Footed'), sheetEntryId: 'copy' },
        ],
      })['skill.acr'].total,
    ).toBe(2);
    expect(
      calculateCharacterSheetProjections(featSheet('Sure-Footed', 'situation'))
        .current.breakdowns['skill.acr'].total,
    ).toBe(0);
  });

  it('keeps secret messages, measured foes and holy-water Heal tasks narrower than ordinary skills', () => {
    expect(resolveSheet(modifiers('Secret Language'))['skill.blf'].total).toBe(
      0,
    );
    expect(
      resolveSheet(modifiers('Secret Language'), {
        situations: [indexSituation('Secret Language')],
      })['skill.blf'].total,
    ).toBe(5);
    const measured = resolveSheet(modifiers('Measure Foe'), {
      situations: [indexSituation('Measure Foe', 1)],
    });
    expect([
      measured['attack.melee'].total,
      measured['attack.ranged'].total,
      measured['ac.other'].total,
    ]).toEqual([1, 1, 1]);
    expect(
      resolveSheet(modifiers('Measure Foe'), {
        situations: [indexSituation('Measure Foe')],
      })['skill.sen'].total,
    ).toBe(-10);
    const water = modifiers('Holy Water Assault');
    expect(
      resolveSheet(water, { situations: ['poison'] })['skill.hea'].total,
    ).toBe(0);
    expect(
      resolveSheet(water, {
        situations: [indexSituation('Holy Water Assault', 2)],
      })['skill.hea'].total,
    ).toBe(4);
    expect(resolveSheet(modifiers('Derro Magister'))['skill.hea'].total).toBe(
      4,
    );
  });

  it('preserves exact spell-DC alternatives and the selected regeneration tradeoff', () => {
    const favored = modifiers('Favored Enemy Spellcasting');
    expect(resolveSheet(favored).spellDC.total).toBe(0);
    expect(
      resolveSheet(favored, {
        situations: [indexSituation('Favored Enemy Spellcasting')],
      }).spellDC.total,
    ).toBe(1);
    expect(
      resolveSheet(favored, {
        situations: [indexSituation('Favored Enemy Spellcasting', 1)],
      }).spellDC.total,
    ).toBe(2);
    expect(
      resolveSheet(favored, {
        situations: [
          indexSituation('Favored Enemy Spellcasting'),
          indexSituation('Favored Enemy Spellcasting', 1),
        ],
      }).spellDC.total,
    ).toBe(2);
    expect(
      resolveSheet(modifiers('Witch Knife (Mythic)'), {
        situations: [indexSituation('Witch Knife (Mythic)')],
      }).spellDC.total,
    ).toBe(1);
    expect(
      resolveSheet(modifiers('Regenerate Muscles'))['ability.str'].total,
    ).toBe(0);
    expect(
      resolveSheet(modifiers('Regenerate Muscles'), {
        situations: [indexSituation('Regenerate Muscles')],
      })['ability.str'].total,
    ).toBe(2);
    const projected = calculateCharacterSheetProjections(
      featSheet('Regenerate Muscles', 'situation'),
    );
    expect(projected.current.breakdowns['ability.str'].total).toBe(10);
    expect(projected.permanent.breakdowns['ability.str'].total).toBe(10);
  });

  it('applies no-rank Improvisation only to the selected skill and imports ten replacement rules without a Modifier', () => {
    const rows = modifiers('Improvisation');
    const index = rows.findIndex((row) => row.target === 'skill.per');
    const selected = resolveSheet(rows, {
      situations: [indexSituation('Improvisation', index)],
    });
    expect(selected['skill.per'].total).toBe(2);
    expect(selected['skill.ste'].total).toBe(0);
    expect(resolveSheet(rows)['skill.per'].total).toBe(0);
    const names = [
      'Improved Improvisation',
      'Improved Stonecunning',
      'Sure Grasp',
      'Ferocious Feint',
      'Draconic Heritage',
      'Draconic Manifestation',
      'Armor Material Expertise',
      'Hellknights Obedience',
      'Ambuscading Spell',
      'Lastwall Phalanx',
    ];
    expect(names).toHaveLength(10);
    for (const name of names) expect(entry(name).modifiers, name).toEqual([]);
  });

  it('keeps both restated Charging Hurler baselines manual, with its charge permission as one Note', () => {
    const hurler = entry('Charging Hurler');
    expect(hurler.modifiers).toEqual([]);
    for (const situations of [[], ['charging']]) {
      const selected = resolveSheet(modifiers('Charging Hurler'), {
        situations,
      });
      expect(selected['attack.ranged'].total).toBe(0);
      expect(selected['attack.melee'].total).toBe(0);
      expect(selected['ac.other'].total).toBe(0);
    }
    // Its charge permission is one Note without a Situation (its wording is
    // the catalog digest's).
    expect(noteShapes(hurler)).toEqual([{}]);
    expect(
      resolveSheet(modifiers('Master Sniper'), {
        situations: [indexSituation('Master Sniper')],
      })['attack.ranged'].total,
    ).toBe(-2);
    expect(
      resolveSheet(modifiers('Bull-Catcher Style'), {
        situations: ['grapple', 'charging'],
      }).cmb.total,
    ).toBe(0);
    expect(
      resolveSheet(modifiers('Bull-Catcher Style'), {
        situations: [indexSituation('Bull-Catcher Style')],
      }).cmb.total,
    ).toBe(2);
    expect(
      resolveSheet(modifiers('Bull-Catcher Style'), {
        situations: [
          { ...indexSituation('Bull-Catcher Style'), sheetEntryId: 'foreign' },
        ],
      }).cmb.total,
    ).toBe(0);
  });

  it('adds Sisterhood Rampart to the existing shield bonus only in its Style/Shield Wall scope', () => {
    const rows = modifiers('Sisterhood Rampart');
    const existing = {
      ...rows[0]!,
      value: 5,
      bonusType: 'shield' as const,
      condition: undefined,
      source: 'equipped-shield',
      sheetEntryId: 'equipped-shield',
      catalogEntryId: 'equipped-shield',
    };
    expect(resolveSheet([existing, ...rows])['ac.shield'].total).toBe(5);
    expect(
      resolveSheet([existing, ...rows], {
        situations: [indexSituation('Sisterhood Rampart')],
      })['ac.shield'].total,
    ).toBe(6);
    expect(
      resolveSheet([existing, ...rows], { situations: ['bullRush'] }).cmd.total,
    ).toBe(0);
  });

  it('imports Rat Stack with no Modifier', () => {
    expect(entry('Rat Stack').modifiers).toEqual([]);
  });
});

describe('the feats-349 keys', () => {
  const { entry, modifiers, indexSituation, featSheet } = featBatch(
    entries,
    'feats-349',
  );

  it('imports Practiced Leadership’s cohort Will bonus as an enchantment Note, with no Modifier', () => {
    const leadership = entry('Practiced Leadership');
    expect(leadership.modifiers).toEqual([]);
    expect(noteShapes(leadership)).toEqual([
      {},
      { target: 'save.will', situation: 'enchantment' },
    ]);
  });

  // #724: the rank threshold is automatic, read from the skill's recorded ranks.
  it('gives Skill Focus (Linguistics) +3, or +6 at 10 ranks, without a Situation or a stacking same-Source copy', () => {
    const data = modifiers('Skill Focus (Linguistics)');
    expectAutomaticSkillFocus({ modifiers: data, target: 'skill.lin' });
    // No ranks: Skill Focus's +3.
    for (const projection of Object.values(
      calculateCharacterSheetProjections(
        featSheet('Skill Focus (Linguistics)', 'situation'),
      ),
    ))
      expect(projection.breakdowns['skill.lin'].total).toBe(3);
  });

  it('pins the retry and opposed-Perception numbers without inserting Normal or recipient penalties', () => {
    expect(resolveSheet(modifiers('Confabulist'))['skill.blf'].total).toBe(0);
    expect(
      resolveSheet(modifiers('Confabulist'), {
        situations: [indexSituation('Confabulist')],
      })['skill.blf'].total,
    ).toBe(-5);
    for (const [index, value] of [
      [0, 2],
      [1, 10],
    ])
      expect(
        resolveSheet(modifiers('Tenacious Hunter'), {
          situations: [indexSituation('Tenacious Hunter', index)],
        })['skill.per'].total,
      ).toBe(value);
    const expressionless = resolveSheet(modifiers('Expressionless'), {
      situations: [indexSituation('Expressionless')],
    });
    expect(expressionless['skill.blf'].total).toBe(2);
    expect(expressionless['skill.dip'].total).toBe(0);
    expect(expressionless['skill.sen'].total).toBe(0);
  });

  it('pins conditional spell DC, dragon saves, crafting and next-attack focus values', () => {
    const cases = [
      ['Spell Bane', 'spellDC', 2],
      ['Dragonheart', 'save.fort', 1],
      ['Demon Grafter', 'skill.hea', 2],
      ['Natural Poison Harvester', 'skill.crf', 2],
      ['Strike True', 'attack.melee', 4],
      ['Hellcat Stealth', 'skill.ste', -10],
    ] as const;
    expect(cases).toHaveLength(6);
    for (const [name, target, value] of cases) {
      const rows = modifiers(name);
      expect(resolveSheet(rows)[target].total).toBe(0);
      expect(
        resolveSheet(rows, { situations: [indexSituation(name)] })[target]
          .total,
      ).toBe(value);
    }
    expect(resolveSheet(modifiers('Dispel Synergy'))['save.will'].total).toBe(
      0,
    );
    expect(
      resolveSheet(modifiers('Advanced Ranger Trap'))['skill.per'].total,
    ).toBe(0);
    expect(
      resolveSheet(modifiers('Natural Poison Harvester'), {
        situations: [indexSituation('Natural Poison Harvester')],
      }).spellDC.total,
    ).toBe(0);
  });

  it('keeps stamina alternatives, location scope and rank thresholds exact', () => {
    const stalker = modifiers('Moonlight Stalker');
    for (const [index, value] of [
      [0, 2],
      [2, 4],
    ]) {
      const attack = resolveSheet(stalker, {
        situations: [indexSituation('Moonlight Stalker', index)],
      });
      expect(attack['attack.melee'].total).toBe(value);
      expect(attack['damage.melee'].total).toBe(value);
    }
    const corsair = modifiers('Corsair of Taldor');
    expect(
      resolveSheet(corsair, {
        situations: [indexSituation('Corsair of Taldor')],
      }).init.total,
    ).toBe(2);
    expect(
      resolveSheet(corsair, {
        situations: [indexSituation('Corsair of Taldor')],
      })['damage.melee'].total,
    ).toBe(0);
    expect(
      resolveSheet(corsair, {
        situations: [indexSituation('Corsair of Taldor', 1)],
      })['damage.melee'].total,
    ).toBe(1);
    for (const [index, value] of [
      [0, 2],
      [1, 4],
    ])
      expect(
        resolveSheet(modifiers('Light Gravity Acclimation'), {
          situations: [indexSituation('Light Gravity Acclimation', index)],
        })['skill.acr'].total,
      ).toBe(value);
  });

  it('adds no replacement baselines or imaginary engine behavior', () => {
    const names = [
      'Earth Child Style',
      'Combat Rhythm',
      'Improved Mounted Archery',
      'Aquadynamic Focus',
      'Octopus Focus',
      'Focused Plant Expertise',
      'Improved Wilding Strike',
    ];
    expect(names).toHaveLength(7);
    for (const name of names) expect(entry(name).modifiers, name).toEqual([]);
    const projection = calculateCharacterSheetProjections(
      featSheet('Earth Child Style', 'situation'),
    ).current;
    expect(projection.breakdowns['ac.other'].total).toBe(0);
    expect(projection.breakdowns['damage.melee'].total).toBe(0);
  });
});

describe('the feats-350 keys', () => {
  const { entry, modifiers, indexSituation, featSheet } = featBatch(
    entries,
    'feats-350',
  );

  // #724: the rank threshold is automatic, read from each skill's own ranks.
  it("gives Engineering +3, or +6 at 10 ranks, without a Situation, a stacking copy or another skill's ranks", () => {
    const name = 'Skill Focus (Knowledge [Engineering])',
      rows = modifiers(name);
    expectAutomaticSkillFocus({ modifiers: rows, target: 'skill.ken' });
    const different = resolveSheet(
      [...rows, ...otherSkillFocus('linguistics')],
      {
        skillRanks: { 'skill.lin': 10 },
      },
    );
    expect(different['skill.ken'].total).toBe(3);
    expect(different['skill.lin'].total).toBe(6);
    // No ranks and Intelligence 10: Skill Focus's +3 alone.
    expect(
      calculateCharacterSheetProjections(featSheet(name, 'situation')).current
        .breakdowns['skill.ken'].total,
    ).toBe(3);
  });

  it('pins real conditional values without changing normal totals or recipient statistics', () => {
    const cases = [
      ['Citystep', 'skill.ste', 5],
      ['Stone Shroud', 'skill.ste', 4],
      ['Secret Signs', 'skill.blf', 4],
      ['Canny Tumble', 'attack.melee', 2],
      ['Merciless Magic', 'spellDC', 1],
      ['Signature Strike Style', 'skill.per', 2],
    ] as const;
    expect(cases).toHaveLength(6);
    for (const [name, target, value] of cases) {
      expect(resolveSheet(modifiers(name))[target].total).toBe(0);
      expect(
        resolveSheet(modifiers(name), { situations: [indexSituation(name)] })[
          target
        ].total,
      ).toBe(value);
    }
    expect(entry('Lifeless Gaze').modifiers[0]).toMatchObject({
      target: 'skill.blf',
      bonusType: 'insight',
      value: 2,
    });
    expect(resolveSheet(modifiers('Lifeless Gaze'))['skill.blf'].total).toBe(2);
    const names = [
      'Camouflaged Trap',
      'Fanged Crown Massacre',
      'Extend the Bulwark',
      'Gruesome Shapechanger',
    ];
    expect(names).toHaveLength(4);
    for (const name of names) expect(entry(name).modifiers).toEqual([]);
  });

  it('imports replacement baselines, SLA tables, ritual values and whole action rules without a Modifier, Got Your Back’s as one Note', () => {
    const names = [
      'Barracuda Style',
      'Improved Studied Combatant',
      'Horn of the Criosphinx',
      'Finesse Shot',
      "Erastil's Blessing",
      'Got Your Back',
      'Feral Combat Training',
      'Climbing Vine',
    ];
    expect(names).toHaveLength(8);
    for (const name of names) expect(entry(name).modifiers, name).toEqual([]);
    expect(noteShapes(entry('Got Your Back'))).toEqual([{}]);
  });
});

describe('the feats-351 keys', () => {
  const { entry, modifiers, indexSituation, featSheet } = featBatch(
    entries,
    'feats-351',
  );

  it.each([
    ['Skill Focus (Bluff)', 'skill.blf'],
    ['Skill Focus (Knowledge [Arcana])', 'skill.kar'],
    ['Skill Focus (Knowledge [Nature])', 'skill.kna'],
  ] as const)(
    // #724: the rank threshold is automatic, read from each skill's own ranks.
    'resolves %s from its own ranks, with nonstacking copies',
    (name, target) => {
      const rows = modifiers(name);
      expectAutomaticSkillFocus({ modifiers: rows, target });
      const result = resolveSheet([...rows, ...otherSkillFocus('other')], {
        skillRanks: { 'skill.lin': 10 },
      });
      expect(result[target].total).toBe(3);
      expect(result['skill.lin'].total).toBe(6);
      // No ranks and the skill's ability at 10: Skill Focus's +3 alone.
      expect(
        calculateCharacterSheetProjections(featSheet(name, 'situation')).current
          .breakdowns[target].total,
      ).toBe(3);
    },
  );

  it('resolves published conditional values and keeps recipient/replacement mechanics separate', () => {
    const cases = [
      ['Azata Style', 'ac.other', 1],
      ['Careful Flyer', 'skill.acr', 2],
      ['Warmonger', 'skill.blf', 4],
      ['Cry Challenge', 'ac.other', 4],
      ['Realistic Likeness', 'skill.dis', 10],
      ['Bullseye Shot', 'attack.ranged', 4],
      ['Swordplay Deflection', 'ac.other', 4],
      ['Demonologist', 'skill.kar', 2],
    ] as const;
    expect(cases).toHaveLength(8);
    for (const [name, target, value] of cases) {
      expect(resolveSheet(modifiers(name))[target].total).toBe(0);
      expect(
        resolveSheet(modifiers(name), { situations: [indexSituation(name)] })[
          target
        ].total,
      ).toBe(value);
    }
    const names = [
      "Protector's Strike",
      'Tenacious Transmutation',
      'Mobile Fortress',
      'Phantom Ally',
      'Tandem Evasion',
      'Improved Armor Focus',
      'All-Consuming Swing',
    ];
    expect(names).toHaveLength(7);
    for (const name of names) expect(entry(name).modifiers, name).toEqual([]);
    expect(
      resolveSheet(modifiers('Mark of the Devoted'))['save.will'].total,
    ).toBe(1);
  });

  it('resolves Extreme Mood Swings’ literal penalties in their Situations and imports the governing rules as Notes', () => {
    expect(
      resolveSheet(modifiers('Extreme Mood Swings'), {
        situations: [indexSituation('Extreme Mood Swings')],
      })['save.will'].total,
    ).toBe(-1);
    expect(
      resolveSheet(modifiers('Extreme Mood Swings'), {
        situations: [indexSituation('Extreme Mood Swings', 2)],
      })['save.will'].total,
    ).toBe(-2);
    // The governing rules are Notes without a Situation.
    expect(noteShapes(entry('Verdant Step'))).toEqual([{}, {}]);
    expect(noteShapes(entry('Shapeless Familiar'))).toEqual([{}, {}, {}, {}]);
  });
});

describe('the feats-352 keys', () => {
  const { entry, modifiers, indexSituation, featSheet } = featBatch(
    entries,
    'feats-352',
  );

  it.each([
    ['Skill Focus (Survival)', 'skill.sur'],
    ['Skill Focus (Ride)', 'skill.rid'],
    ['Skill Focus (Swim)', 'skill.swm'],
  ] as const)(
    // #724: the rank threshold is automatic, read from the skill's own ranks.
    'resolves %s from its own ranks, with same-Source copies',
    (name, target) => {
      const rows = modifiers(name);
      expectAutomaticSkillFocus({ modifiers: rows, target });
      const projected = calculateCharacterSheetProjections(
        featSheet(name, 'situation'),
      );
      // No ranks and the skill's ability at 10: Skill Focus's +3 alone.
      expect(projected.current.breakdowns[target].total).toBe(3);
      expect(projected.permanent.breakdowns[target].total).toBe(3);
    },
  );

  it('resolves base and scoped numeric benefits without granting recipient or replacement mechanics', () => {
    expect(resolveSheet(modifiers('Warrior Priest')).init.total).toBe(1);
    expect(resolveSheet(modifiers('Warrior Priest')).concentration.total).toBe(
      0,
    );
    expect(
      resolveSheet(modifiers('Warrior Priest'), {
        situations: [indexSituation('Warrior Priest', 1)],
      }).concentration.total,
    ).toBe(2);
    expect(resolveSheet(modifiers("Scavenger's Eye"))['skill.apr'].total).toBe(
      2,
    );
    expect(
      resolveSheet(modifiers("Scavenger's Eye"), {
        situations: [indexSituation("Scavenger's Eye", 1)],
      })['skill.apr'].total,
    ).toBe(4);
    expect(resolveSheet(modifiers('Fey Friend'))['skill.blf'].total).toBe(0);
    expect(
      resolveSheet(modifiers('Fey Friend'), {
        situations: [indexSituation('Fey Friend')],
      })['skill.blf'].total,
    ).toBe(2);
    expect(
      resolveSheet(modifiers('Fury of the Tainted'))['save.fort'].total,
    ).toBe(0);
    expect(
      resolveSheet(modifiers('Fury of the Tainted'), {
        situations: [indexSituation('Fury of the Tainted')],
      })['save.fort'].total,
    ).toBe(4);
    const names = [
      'Glorious Blaze',
      'Stable Gallop',
      'Flaying Critical',
      'Dwarven Hatred Style',
      'Improved Punishing Step',
      'Ancestral Weapon Mastery',
    ];
    expect(names).toHaveLength(6);
    for (const name of names) expect(entry(name).modifiers).toEqual([]);
  });

  it('imports the Notes of seven feats with governing substitutions in their shape: how many, none with a Situation', () => {
    // Each as Notes without a Situation (their wording is the catalog
    // digest's).
    const shapes = [
      ['Unconquerable Resolve', [{}]],
      ['Lingering Breath', [{}]],
      ['Improved Weapon of the Chosen', [{}, {}]],
      ['Flickering Step', [{}, {}]],
      ['True Deception', [{}, {}, {}, {}]],
      ['Targeted Blow', [{}, {}]],
      ['Peacemaker', [{}]],
    ] as const;
    expect(shapes).toHaveLength(7);
    for (const [name, expected] of shapes)
      expect(noteShapes(entry(name)), name).toEqual(expected);
  });
});

describe('the feats-353 keys', () => {
  const { entry, modifiers, indexSituation, featSheet } = featBatch(
    entries,
    'feats-353',
  );

  it('resolves reviewed fixed and manually scoped values without another recipient’s benefits', () => {
    expect(resolveSheet(modifiers('Ironhide'))['ac.natural'].total).toBe(1);
    const ghost = modifiers('Ghost Whisperer');
    expect(resolveSheet(ghost)['skill.blf'].total).toBe(0);
    expect(
      resolveSheet(ghost, { situations: [indexSituation('Ghost Whisperer')] })[
        'skill.blf'
      ].total,
    ).toBe(2);
    expect(
      resolveSheet(ghost, {
        situations: [
          {
            ...indexSituation('Ghost Whisperer'),
            sheetEntryId: 'another-holder',
          },
        ],
      })['skill.blf'].total,
    ).toBe(0);
    const hunter = modifiers('Artifact Hunter');
    const copy = hunter.map((row) => ({
      ...row,
      sheetEntryId: 'copy',
      catalogEntryId: 'copy',
    }));
    expect(
      resolveSheet([...hunter, ...copy], {
        situations: [
          indexSituation('Artifact Hunter'),
          { ...indexSituation('Artifact Hunter', 1), sheetEntryId: 'copy' },
        ],
      })['skill.umd'].total,
    ).toBe(4);
    expect(
      resolveSheet(hunter, { situations: [indexSituation('Artifact Hunter')] })[
        'skill.umd'
      ].total,
    ).toBe(2);
    expect(modifiers('Clarifying Channel')).toEqual([]);
    expect(modifiers('Lead from the Back')).toEqual([]);
    expect(modifiers('Brutal Grappler')).toEqual([]);
    expect(modifiers('Demonic Nemesis').map((row) => row.target)).toEqual([
      'damage',
    ]);
    const names = ['Taunt', 'Dragon Roar', 'Gory Finish'];
    expect(names).toHaveLength(3);
    for (const name of names) {
      expect(
        reviewedCuration.records
          .filter((row) => row.externalKey === entry(name).externalKey)
          .flatMap((row) => row.outputs)
          .some((row) => row.kind === 'note' && row.situation === 'fear'),
      ).toBe(false);
    }
    expect(
      calculateCharacterSheetProjections(featSheet('Ironhide', 'situation'))
        .current.breakdowns['ac.natural'].total,
    ).toBe(1);
  });
});

describe('the feats-354 keys', () => {
  const { modifiers, indexSituation, featSheet } = featBatch(
    entries,
    'feats-354',
  );

  it('resolves published values with exact scopes and recipient isolation', () => {
    expect(
      resolveSheet(modifiers('Breadth of Experience'))['skill.kdu'].total,
    ).toBe(2);
    expect(resolveSheet(modifiers('Noble Impostor'))['skill.blf'].total).toBe(
      2,
    );
    const eidolon = modifiers('Vigilant Eidolon');
    expect(resolveSheet(eidolon)['skill.per'].total).toBe(0);
    expect(
      resolveSheet(eidolon, {
        situations: [indexSituation('Vigilant Eidolon')],
      })['skill.per'].total,
    ).toBe(4);
    expect(
      resolveSheet(eidolon, {
        situations: [
          {
            ...indexSituation('Vigilant Eidolon', 1),
            sheetEntryId: 'another-holder',
          },
        ],
      })['skill.per'].total,
    ).toBe(0);
    const copy = eidolon.map((row) => ({
      ...row,
      sheetEntryId: 'copy',
      catalogEntryId: 'copy',
    }));
    expect(
      resolveSheet([...eidolon, ...copy], {
        situations: [
          indexSituation('Vigilant Eidolon'),
          { ...indexSituation('Vigilant Eidolon', 1), sheetEntryId: 'copy' },
        ],
      })['skill.per'].total,
    ).toBe(8);
    const delver = modifiers('Master Delver');
    expect(resolveSheet(delver)['skill.kdu'].total).toBe(2);
    expect(resolveSheet(delver)['skill.per'].total).toBe(0);
    expect(
      resolveSheet(delver, {
        situations: [indexSituation('Master Delver', 1)],
      })['skill.per'].total,
    ).toBe(2);
    const names = [
      "Summoner's Call",
      'Coven Caster',
      'Protective Strike',
      'Shared Quarry',
      'Combat Advice',
    ];
    expect(names).toHaveLength(5);
    for (const name of names) expect(modifiers(name)).toEqual([]);
    expect(
      calculateCharacterSheetProjections(
        featSheet('Breadth of Experience', 'situation'),
      ).current.breakdowns['skill.kdu'].total,
    ).toBe(2);
  });

  it('scopes Dilettante ranks separately to the Knowledge skill being checked', () => {
    const values = modifiers('Dilettante');
    const selected = indexSituation('Dilettante');
    const resolved = resolveSheet(values, { situations: [selected] });
    expect(resolved['skill.kar'].total).toBe(2);
    expect(resolved['skill.kdu'].total).toBe(0);
  });
});

describe('the feats-355 keys', () => {
  const { modifiers, indexSituation, featSheet } = featBatch(
    entries,
    'feats-355',
  );

  // #724: the rank threshold is automatic, read from the skill's recorded ranks.
  it('gives Skill Focus (Climb) +3, or +6 at 10 ranks, without a Situation or a stacking same-Source copy', () => {
    const data = modifiers('Skill Focus (Climb)');
    expectAutomaticSkillFocus({ modifiers: data, target: 'skill.clm' });
    expect(
      resolveSheet(data, {
        skillRanks: { 'skill.clm': 10, 'skill.swm': 10 },
      })['skill.swm'].total,
    ).toBe(0);
    // No ranks: Skill Focus's +3.
    for (const projection of Object.values(
      calculateCharacterSheetProjections(
        featSheet('Skill Focus (Climb)', 'situation'),
      ),
    ))
      expect(projection.breakdowns['skill.clm'].total).toBe(3);
  });

  it('keeps lawful and ingested-poison scopes exact and does not apply recipient benefits to the holder', () => {
    const prankster = modifiers('Imperial Prankster');
    expect(resolveSheet(prankster).cmb.total).toBe(0);
    expect(
      resolveSheet(prankster, { situations: ['lawfulCreatures'] }).cmb.total,
    ).toBe(2);
    expect(
      resolveSheet(prankster, {
        situations: [
          'lawfulCreatures',
          indexSituation('Imperial Prankster', 1),
        ],
      }).cmb.total,
    ).toBe(4);
    const carrion = modifiers('Carrion Feeder');
    expect(
      resolveSheet(carrion, { situations: ['poison'] })['save.fort'].total,
    ).toBe(0);
    expect(
      resolveSheet(carrion, {
        situations: [indexSituation('Carrion Feeder', 1)],
      })['save.fort'].total,
    ).toBe(2);
    expect(
      resolveSheet(carrion, {
        situations: [indexSituation('Carrion Feeder', 2)],
      })['skill.sur'].total,
    ).toBe(2);
    const names = [
      'Shared Manipulation',
      'Foment the Blood',
      'Harrying Partners',
      'Punch Through',
      'Weapon Trick',
    ];
    expect(names).toHaveLength(5);
    for (const name of names) expect(modifiers(name)).toEqual([]);
  });

  it('selects rank branches independently for each Prosperity and Fey Insight skill', () => {
    const prosperity = modifiers('Prosperity and Pride');
    const mixed = resolveSheet(prosperity, {
      situations: [
        indexSituation('Prosperity and Pride', 1),
        indexSituation('Prosperity and Pride', 2),
      ],
    });
    expect(mixed['skill.apr'].total).toBe(4);
    expect(mixed['skill.dip'].total).toBe(2);
    expect(
      resolveSheet(prosperity, {
        situations: [indexSituation('Prosperity and Pride', 1)],
      })['skill.dip'].total,
    ).toBe(0);
    const fey = modifiers('Fey Insight');
    const feyMixed = resolveSheet(fey, {
      situations: [
        indexSituation('Fey Insight', 1),
        indexSituation('Fey Insight', 2),
        indexSituation('Fey Insight', 4),
      ],
    });
    expect(feyMixed['skill.blf'].total).toBe(4);
    expect(feyMixed['skill.dip'].total).toBe(2);
    expect(feyMixed['skill.sen'].total).toBe(2);
    expect(
      resolveSheet(fey, { situations: [indexSituation('Fey Insight', 1)] })[
        'skill.sen'
      ].total,
    ).toBe(0);
  });
});

describe('the feats-356 keys', () => {
  const { entry, modifiers, indexSituation, featSheet } = featBatch(
    entries,
    'feats-356',
  );

  it('resolves Cornugon shield branches, ordinary shield stacking, copies and inactive state', () => {
    const rows = modifiers('Cornugon Shield');
    expect(resolveSheet(rows)['ac.other'].total).toBe(0);
    expect(
      resolveSheet(rows, { situations: [indexSituation('Cornugon Shield')] })[
        'ac.other'
      ].total,
    ).toBe(1);
    expect(
      resolveSheet(rows, {
        situations: [indexSituation('Cornugon Shield', 1)],
      })['ac.other'].total,
    ).toBe(2);
    const copied = rows.map((row) => ({
      ...row,
      sheetEntryId: 'copy',
      catalogEntryId: 'copy',
    }));
    const shield = {
      ...rows[0]!,
      sheetEntryId: 'shield',
      source: 'shield',
      value: 3,
      condition: undefined,
    };
    expect(
      resolveSheet([...rows, ...copied], {
        situations: [
          indexSituation('Cornugon Shield'),
          { ...indexSituation('Cornugon Shield', 1), sheetEntryId: 'copy' },
        ],
      })['ac.other'].total,
    ).toBe(2);
    expect(
      resolveSheet([...rows, shield], {
        situations: [indexSituation('Cornugon Shield', 1)],
      })['ac.other'].total,
    ).toBe(3);
    const sheet = featSheet('Cornugon Shield', 'situation');
    expect(
      calculateCharacterSheetProjections(sheet).current.breakdowns['ac.other']
        .total,
    ).toBe(0);
    sheet.entries = sheet.entries.map((row) =>
      row.kind === 'feat' ? { ...row, active: false } : row,
    );
    expect(
      calculateCharacterSheetProjections(sheet, {
        situations: [
          { ...indexSituation('Cornugon Shield', 1), sheetEntryId: 'feat-row' },
        ],
      }).current.breakdowns['ac.other'].total,
    ).toBe(0);
  });

  it('keeps each Shingle Runner skill rank branch independent and scoped to its holder', () => {
    const rows = modifiers('Shingle Runner');
    expect(resolveSheet(rows)['skill.acr'].total).toBe(0);
    const mixed = resolveSheet(rows, {
      situations: [
        indexSituation('Shingle Runner', 1),
        indexSituation('Shingle Runner', 2),
      ],
    });
    expect(mixed['skill.acr'].total).toBe(4);
    expect(mixed['skill.clm'].total).toBe(2);
    expect(mixed['skill.swm'].total).toBe(0);
    expect(
      resolveSheet(rows, {
        situations: [
          { ...indexSituation('Shingle Runner', 1), sheetEntryId: 'other' },
        ],
      })['skill.acr'].total,
    ).toBe(0);
  });

  it('adds the Hard-Headed stamina increment only to the named saves and leaves helmet bonuses separate', () => {
    const rows = modifiers('Hard-Headed');
    const saved = resolveSheet(rows, {
      situations: [
        indexSituation('Hard-Headed', 2),
        indexSituation('Hard-Headed', 4),
      ],
    });
    expect(saved['save.fort'].total).toBe(4);
    expect(saved['save.ref'].total).toBe(4);
    expect(saved['save.will'].total).toBe(4);
    expect(saved.cmb.total).toBe(0);
    expect(saved['attack.melee'].total).toBe(0);
    expect(
      resolveSheet(rows, { situations: ['fear', 'poison'] })['save.will'].total,
    ).toBe(0);
    expect(
      resolveSheet(rows, {
        situations: [
          indexSituation('Hard-Headed', 0),
          indexSituation('Hard-Headed', 1),
        ],
      }).cmb.total,
    ).toBe(1);
  });

  it('stacks the additional Draconic Paragon bonus with Glide without broadening sleep to fear or paralysis', () => {
    const glide = modifiers('Draconic Glide');
    const paragon = modifiers('Draconic Paragon');
    const sleep = resolveSheet([...glide, ...paragon], {
      situations: [
        indexSituation('Draconic Glide'),
        indexSituation('Draconic Paragon'),
      ],
    });
    expect(sleep['save.will'].total).toBe(4);
    expect(
      resolveSheet(glide, {
        situations: [indexSituation('Draconic Glide', 1)],
      })['save.fort'].total,
    ).toBe(2);
    expect(
      resolveSheet([...glide, ...paragon], { situations: ['fear'] })[
        'save.will'
      ].total,
    ).toBe(0);
  });

  it('resolves the Risky Striker AC penalty at BAB thresholds without applying its damage to all attacks', () => {
    const rows = modifiers('Risky Striker');
    for (const [bab, penalty] of [
      [1, -1],
      [3, -1],
      [4, -2],
      [8, -3],
      [12, -4],
      [20, -6],
    ]) {
      const base = {
        ...rows[0]!,
        target: 'bab' as const,
        bonusType: 'base' as const,
        value: bab!,
        condition: undefined,
        source: 'class-bab',
      };
      const totals = resolveSheet([...rows, base], {
        situations: [indexSituation('Risky Striker')],
      });
      expect(totals['ac.other'].total).toBe(penalty);
      expect(totals['damage.melee'].total).toBe(0);
    }
  });

  it('keeps recipient effects, spell-specific dice and restated companion end states off holder totals, as Notes', () => {
    const names = [
      'Studied Expertise',
      'Telepathic Distraction',
      'Eldritch Aid',
      'Blissful Spell',
      'Summon Neutral Monster',
      'Favored Animal Focus',
      "Poisoner's Channel",
      'Devotion against the Unnatural',
      'Storm Warrior',
      'Deadly Horns',
    ];
    expect(names).toHaveLength(10);
    for (const name of names) {
      expect(modifiers(name), name).toEqual([]);
      expect(noteShapes(entry(name)), name).toEqual([{}]);
    }
    expect(modifiers('Skill Focus (Artistry)')).toEqual([]);
  });

  it('uses exact narrower circumstances for Underfoot, Juke, Pack Intimidation and Deadly Troupe', () => {
    expect(
      resolveSheet(modifiers('Underfoot (APG)'), {
        situations: [indexSituation('Underfoot (APG)', 1)],
      })['ac.other'].total,
    ).toBe(2);
    expect(
      resolveSheet(modifiers('Juke'), { situations: ['charging'] })['ac.other']
        .total,
    ).toBe(0);
    expect(
      resolveSheet(modifiers('Juke'), { situations: [indexSituation('Juke')] })[
        'ac.other'
      ].total,
    ).toBe(4);
    expect(
      resolveSheet(modifiers('Pack Intimidation'), {
        situations: [indexSituation('Pack Intimidation', 2)],
      })['skill.int'].total,
    ).toBe(6);
    expect(
      resolveSheet(modifiers('Deadly Troupe'), {
        situations: [
          indexSituation('Deadly Troupe', 3),
          indexSituation('Deadly Troupe', 4),
        ],
      }).cmb.total,
    ).toBe(2);
    expect(
      resolveSheet(modifiers('Deadly Troupe'), {
        situations: ['steal', 'dirtyTrick'],
      }).cmb.total,
    ).toBe(0);
  });
});

// The assertions on rule-bearing fields of emitted entries that the units'
// proof blocks held, by pbl-released-kinds-decision-20261128.md: one that
// names its entry is ported with its literal; one over every entry of a batch
// runs over every entry of that batch the file imports, with their number as
// a literal. Where a proof bound the import to its batch preview, or the
// gate's result to the batch's admission, the expected values are the
// literal tables of released-feats-348-tables.ts.
describe('the rule-bearing fields and admission results the feats-348 to feats-356 proofs asserted', () => {
  // feats-351.test.ts:343: the review's mapped prerequisites, which its batch
  // proof (feats-351.test.ts:85) holds equal to the emitted ones.
  it('imports Cornugon Trip with the Improved Trip feat as a prerequisite', () => {
    expect(
      featBatch(entries, 'feats-351').entry('Cornugon Trip').prerequisites,
    ).toContainEqual({ kind: 'feat', feat: 'pf1/gTrGPxzN054GfpkM' });
  });

  // feats-353.test.ts:115.
  it('imports Incorporeal Intuition with one Modifier, on Knowledge (religion)', () => {
    expect(
      featBatch(entries, 'feats-353')
        .modifiers('Incorporeal Intuition')
        .map((row) => row.target),
    ).toEqual(['skill.kre']);
  });

  // feats-354.test.ts:482: the review's normalized atoms, which its batch
  // proof (feats-354.test.ts:434) holds equal to the emitted prerequisites.
  it('imports the reviewed prerequisite atoms of the feats-354 parser diagnoses', () => {
    const cases = [
      {
        name: 'Marked for Glory',
        index: 0,
        atom: {
          anyOf: [
            { feat: 'pf1/fVRnBIHR4Jq6btvm' },
            { feat: 'pf1/iAbIGhm7T2OK9Brt' },
            { feat: 'pf1/0bZf3SDkvVOe2ujH' },
          ],
        },
      },
      {
        name: 'Breadth of Experience',
        index: 0,
        atom: {
          anyOf: [
            { race: ['pf1/nEltI9y37rKJTeWo'] },
            { race: ['pf1/NgIhxRI0axrf3fcO'] },
            { race: ['pf1/efwHEwjvL9Z94MJI'] },
          ],
        },
      },
      {
        name: 'Pummeling Style',
        index: 1,
        atom: {
          unchecked:
            "base attack bonus +6, brawler's flurry class feature, or flurry of blows class feature",
        },
      },
      {
        name: 'Two-Weapon Grace',
        index: 1,
        atom: {
          anyOf: [
            { feat: 'pf1-content/VKiygqYNaKA9BkbE' },
            { feat: 'pf1-content/lHpkh9WRLYgOP5kA' },
            { feat: 'pf1-content/Gux7KiSpRLj6nKxW' },
          ],
        },
      },
      {
        name: 'Twin Thunders Flurry',
        index: 2,
        atom: {
          unchecked:
            'Improved Two-Weapon Fighting and Two-Weapon Fighting, or flurry of blows class feature',
        },
      },
      {
        name: 'Liberator',
        index: 0,
        atom: {
          unchecked:
            'You must have been enslaved for at least 6 months, or have the Imprisoned or Kidnapped background (see Ultimate Campaign)',
        },
      },
      {
        name: 'Noble Impostor',
        index: 0,
        atom: {
          unchecked:
            'Must not be a member of an established family or a member of nobility',
        },
      },
      {
        name: 'Multiweapon Defense',
        index: 0,
        atom: { unchecked: 'Three or more arms' },
      },
      {
        name: 'Consecrate Spell',
        index: 1,
        atom: { unchecked: 'able to prepare or cast consecrate' },
      },
      {
        name: 'Gruesome Butcher',
        index: 0,
        atom: {
          unchecked:
            'You must have been rendered unconscious and left for dead on a battlefield between warring factions or have the Child Soldier or Drafted background',
        },
      },
      {
        name: 'Eagle Knight Candidate',
        index: 1,
        atom: {
          unchecked:
            "convince four different Eagle Knights and either a member of the People's Council or an Andoran town mayor to write letters of commendation on your behalf",
        },
      },
      {
        name: 'Curse of Vengeance',
        index: 0,
        atom: {
          unchecked:
            'Ability to cast at least one spell or spell-like ability with the curse descriptor, worshiper of Calistria',
        },
      },
      {
        name: 'Master of Knowledge',
        index: 1,
        atom: { unchecked: 'Skill Focus (Knowledge [any])' },
      },
      {
        name: 'Improved Second Chance',
        index: 2,
        atom: { feat: 'pf1-content/qfC7oCO4ISFFJ2Pq' },
      },
      {
        name: 'Dampen Presence',
        index: 0,
        atom: { feat: 'pf1-content/2JWwVMFeqHnFDFSv' },
      },
    ];
    expect(cases).toHaveLength(15);
    const { entry } = featBatch(entries, 'feats-354');
    for (const { name, index, atom } of cases)
      expect(entry(name).prerequisites?.[index], name).toMatchObject(atom);
  });

  // feats-348.test.ts:150, feats-349.test.ts:139 and the same comparison in
  // feats-350 to feats-356 (the batch tree's import against the preview, in
  // Modifiers and Situational Notes; feats-355.test.ts:324 in the whole
  // detail), with the review's mapped facts (prerequisites, no
  // proficiencies) the proofs held equal to the preview
  // (feats-348.test.ts:104, feats-354.test.ts:434, feats-356.test.ts:362),
  // over every imported entry with a row in the batch's preview (fix r1:
  // reference keys included). pbl-released-feats-4 (fix r1): the population
  // is what the import emits. Each emitted entry is exactly one of a key with
  // a row in `batchFields` (compared by the cases below) and a key of
  // `importedWithoutRow` (the emitted keys no batch preview of feats-348 to
  // feats-356 holds); a row or a listed key the import does not emit fails.
  it('imports every entry either with a batch preview row (275) or in the list of imports without one (165)', () => {
    const keys = Object.values(batchFields).flatMap((table) =>
      Object.keys(table),
    );
    expect(keys).toHaveLength(275);
    expect(new Set(keys).size).toBe(275);
    expect(importedWithoutRow).toHaveLength(165);
    expect(new Set(importedWithoutRow).size).toBe(165);
    const rows = new Set(keys);
    const listed = new Set<string>(importedWithoutRow);
    const emitted = [...entries.keys()];
    expect(emitted).toHaveLength(440);
    // Neither (an import no case compares) or both fails.
    expect(emitted.filter((key) => rows.has(key) === listed.has(key))).toEqual(
      [],
    );
    expect(keys.filter((key) => !entries.has(key))).toEqual([]);
    expect(importedWithoutRow.filter((key) => !entries.has(key))).toEqual([]);
  });

  it.each([
    ['feats-348', 28],
    ['feats-349', 24],
    ['feats-350', 25],
    ['feats-351', 26],
    ['feats-352', 21],
    ['feats-353', 13],
    ['feats-354', 26],
    ['feats-355', 12],
    ['feats-356', 100],
  ] as const)(
    'imports each imported entry with a %s preview row (%i) with the rule-bearing fields and detail that row held',
    (batch, count) => {
      const table: Readonly<Record<string, Readonly<object>>> =
        batchFields[batch];
      expect(Object.keys(table)).toHaveLength(count);
      const known = new Set<string>([
        ...ruleBearingFields,
        ...incidentalFields,
        'detail',
      ]);
      const knownDetail = new Set<string>([
        ...ruleBearingDetailFields,
        ...incidentalDetailFields,
      ]);
      for (const [key, expected] of Object.entries(table)) {
        const row: Record<string, unknown> | undefined = entries.get(key);
        if (!row) throw new Error(`${key} was not imported`);
        const detail = importedCatalogEntrySchema.parse(row).detail;
        if (detail.kind !== 'feat') throw new Error(`${key} is no feat`);
        // A field the import emits that neither list names fails.
        expect(
          Object.keys(row).filter((field) => !known.has(field)),
          key,
        ).toEqual([]);
        expect(
          Object.keys(row.detail as object).filter(
            (field) => !knownDetail.has(field),
          ),
          key,
        ).toEqual([]);
        const projected: Record<string, unknown> = { name: row.name };
        for (const field of ruleBearingFields)
          if (row[field] !== undefined)
            projected[field] =
              field === 'situationalNotes'
                ? (row[field] as { text: string }[]).map(
                    ({ text: _text, ...rest }) => rest,
                  )
                : row[field];
        const rawDetail = row.detail as Record<string, unknown>;
        projected.detail = Object.fromEntries(
          ruleBearingDetailFields
            .filter((field) => rawDetail[field] !== undefined)
            .map((field) => [field, rawDetail[field]]),
        );
        expect(projected, key).toEqual(expected);
      }
    },
  );

  // The gate's sets over the batch preview (fix r1, finding 2): admitted,
  // held, dependently omitted and failed, each completely, over every
  // imported entry with a row in the batch's preview, with the batch test's
  // arguments: feats-348.test.ts:167 to :175 and the same block of feats-349
  // to feats-355 (the reviewed admission, the default clearance), and
  // feats-356.test.ts:450 to :457 (no notice hold cleared).
  it.each([
    {
      batch: 'feats-348',
      holds: 'cleared',
      admitted: ['pf1-content/R351L670WEKmPCFW'],
      held: 27,
    },
    {
      batch: 'feats-349',
      holds: 'cleared',
      admitted: ['pf1-content/TA7qGwyL5uXk7dfP'],
      held: 23,
    },
    {
      batch: 'feats-350',
      holds: 'cleared',
      admitted: ['pf1-content/UHGTb3NPHxp6v7yl'],
      held: 24,
    },
    {
      batch: 'feats-351',
      holds: 'cleared',
      admitted: [
        'pf1-content/Vi8Fh4JceKVHZ7jK',
        'pf1-content/Vvz4wGmyxEdAaJa0',
        'pf1-content/WMfe0yuef5IYgE7i',
      ],
      held: 23,
    },
    {
      batch: 'feats-352',
      holds: 'cleared',
      admitted: [
        'pf1-content/XnJjz7As3jJkS4iF',
        'pf1-content/Z7kvSCJd3aMgwXrn',
        'pf1-content/ZRkknePy6wjAgoVH',
      ],
      held: 18,
    },
    { batch: 'feats-353', holds: 'cleared', admitted: [], held: 13 },
    { batch: 'feats-354', holds: 'cleared', admitted: [], held: 26 },
    {
      batch: 'feats-355',
      holds: 'cleared',
      admitted: ['pf1-content/eLQUV5Hswm8vNLfE'],
      held: 11,
    },
    { batch: 'feats-356', holds: 'uncleared', admitted: [], held: 100 },
  ] as const)(
    'gives the $batch entries the batch test’s gate sets (holds $holds): only the listed admitted, every other entry held ($held), none omitted or failed',
    ({ batch, holds, admitted, held }) => {
      const keys = Object.keys(batchFields[batch]);
      const gate = holds === 'cleared' ? batchGateRun : unclearedGateRun;
      const inBatch = (rows: readonly { externalKey: string }[]) =>
        rows
          .map((row) => row.externalKey)
          .filter((key) => keys.includes(key))
          .sort();
      expect(inBatch(gate.admitted)).toEqual(admitted);
      const heldKeys = inBatch(gate.held);
      expect(heldKeys).toHaveLength(held);
      expect(heldKeys).toEqual(
        keys
          .filter((key) => !(admitted as readonly string[]).includes(key))
          .sort(),
      );
      expect(inBatch(gate.dependentOmissions)).toEqual([]);
      expect(inBatch(gate.failures)).toEqual([]);
    },
  );

  // The gate's result over the batch preview (feats-348.test.ts:173,
  // feats-349.test.ts:161 and the same assertion in feats-350 to
  // feats-355; feats-356.test.ts:454): the committed Attribution
  // Assessment's status, the gate as the batch tests ran it (the assessment
  // path alone) and as a release build runs it (the committed notice
  // register), each on the released import, for each named feat.
  it.each([
    ['feats-348', 26],
    ['feats-349', 23],
    ['feats-350', 22],
    ['feats-351', 25],
    ['feats-352', 21],
    ['feats-353', 12],
    ['feats-354', 25],
    ['feats-355', 11],
    ['feats-356', 21],
  ] as const)(
    'gives each named %s feat (%i) its committed assessment status and the gate results of the batch tests and of a release build',
    (batch, count) => {
      const table: Readonly<Record<string, object>> = batchAdmission[batch];
      expect(Object.keys(table)).toHaveLength(count);
      const { entry } = featBatch(entries, batch);
      for (const [name, expected] of Object.entries(table)) {
        const key = entry(name).externalKey;
        expect(
          {
            assessment: assessmentStatus(key),
            batchGate: batchGate.get(key),
            releaseGate: releaseGate.get(key),
          },
          name,
        ).toEqual(expected);
      }
    },
  );

  // feats-356.test.ts:479 to :524, on the released import: with no notice
  // hold cleared, Cornugon Shield stays held on its notice holds whether its
  // assessment is confirmed with its recorded notices or with its book's
  // concrete PCGen notice identity, and none of the batch's feats is
  // admitted.
  it('holds Cornugon Shield on its PZO9407 notice holds with no notice hold cleared, confirmed or not', () => {
    const feats = everyEntry('feats-356');
    expect(feats).toHaveLength(100);
    const { entry } = featBatch(entries, 'feats-356');
    const cornugon = entry('Cornugon Shield');
    const allConfirmed = reviewedAdmission.assessments.map((row) =>
      row.externalKey === cornugon.externalKey
        ? { ...row, status: 'confirmed' as const }
        : row,
    );
    const confirmed = assessWithUnclearedHolds({
      artifact,
      ...reviewedAdmission,
      assessments: allConfirmed,
    });
    expect(
      confirmed.held.find((row) => row.externalKey === cornugon.externalKey)
        ?.reason,
    ).toContain('Notice holds: pcgen:PZO9407 (');
    // The book's concrete notice identity, as the batch review recorded it.
    const requiredNotices = [
      'PZO1110',
      'pf1-content/notice/c2298dee2c61114e319fbf2753fe4483eb48eae73449ecac0697978c04f197d9',
    ];
    const parsed = importedCatalogEntrySchema.parse(cornugon);
    if (parsed.detail.kind !== 'feat') throw new Error('Expected feat');
    const binding = buildAssessmentBinding({
      artifact,
      entry: { ...parsed, detail: parsed.detail },
      requiredNotices,
      evidenceIds: ['feats-356-g4NJK0LglC0s5zy8'],
      ...reviewedAdmission,
    });
    const heldIdentity = assessWithUnclearedHolds({
      artifact,
      ...reviewedAdmission,
      assessments: allConfirmed.map((row) =>
        row.externalKey === cornugon.externalKey
          ? { ...row, ...binding, requiredNotices }
          : row,
      ),
    });
    expect(
      heldIdentity.held.find((row) => row.externalKey === cornugon.externalKey)
        ?.reason,
    ).toContain('Notice holds');
    const batchKeys = new Set(feats.map((row) => row.externalKey));
    expect(
      confirmed.admitted.filter((row) => batchKeys.has(row.externalKey)),
    ).toEqual([]);
  });

  // feats-356.test.ts:334, over every entry of the batch preview.
  it('imports 55 Modifiers over the 100 feats-356 entries', () => {
    const feats = everyEntry('feats-356');
    expect(feats).toHaveLength(100);
    expect(feats.flatMap((row) => row.modifiers)).toHaveLength(55);
  });
});
