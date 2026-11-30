// pbl-released-buffs (PRD #251): the admission gate's class for each buff the
// released buff tests name, on their released import (`releasedGateStates` in
// released-buff-sheet.ts), as committed data: per batch and name, the list the
// gate puts the buff on (`class`) and, for a buff it does not admit, the gate
// row's missing notices (`missingNotices`, compared whole) where it has any,
// else the one identifier its reason names (`names`: the hold's id or the
// first entry a dependent omission names), which the cases find in the
// reason; a reason that names none gives the class alone
// (`GateExpectation`, `expectGateResult` in released-buff-sheet.ts). The
// reason's text is not pinned. It carries the gate assertions of
// the batch units' re-extraction (buffs-547.test.ts:618,
// pf-buffs-548.test.ts:679, pf-buffs-549.test.ts:750), which ran the
// batch-test gate on each batch preview; the release's gate reads the notice
// register instead, so most classes differ from those (the mapping lists
// each). Captured at 0a3d18d6 from the released import, where each class
// equals the gate's on a whole-store import of the same keys. The buffs whose
// two results differ are left out (the cases name them): their class depends
// on racial-trait records the import does not hold.

import type { GateExpectation } from './released-buff-sheet';

export const buffGateClasses = {
  'buffs-547': {
    'Accurate Stance': { class: 'admitted' },
    Aid: { class: 'admitted' },
    Bane: { class: 'held', names: 'buffs-547-source-page-D2huasedfGMSetP7' },
    Barkskin: { class: 'admitted' },
    Bless: { class: 'admitted' },
    "Bull's Strength": { class: 'admitted' },
    'Calm Stance': { class: 'admitted' },
    'Dire Prophecy': { class: 'admitted' },
    'Divine Favor': { class: 'admitted' },
    'Fighting Defensively': { class: 'admitted' },
    Fly: { class: 'admitted' },
    'Guarded Stance': { class: 'admitted' },
    'Hard Light Shield': {
      class: 'dependentOmission',
      names: 'pf1/alQVMlHc89hMxK2M',
    },
    Haste: { class: 'admitted' },
    'Heroism, Greater': {
      class: 'dependentOmission',
      names: 'pf1/z0duc2v2n3ioynta',
    },
    'Inspire Courage': { class: 'admitted' },
    'Knockdown Stance': { class: 'admitted' },
    Magboots: { class: 'dependentOmission', names: 'pf1/nK3XfCurRf9nRZiD' },
    'Mage Armor': { class: 'admitted' },
    'Powerful Stance': { class: 'admitted' },
    'Prayer (Negative)': { class: 'admitted' },
    Rage: { class: 'admitted' },
    'Rage (Unchained)': { class: 'admitted' },
    'Reckless Stance': { class: 'admitted' },
    Shield: { class: 'admitted' },
    'Shield of Faith': { class: 'admitted' },
    Slow: { class: 'admitted' },
    'Strength Stance': { class: 'admitted' },
    'Total Defense': { class: 'admitted' },
    'Veemod (Black)': {
      class: 'dependentOmission',
      names: 'pf1/0BtaS9u6bxDBaKhH',
    },
    'Veemod (Brown)': {
      class: 'dependentOmission',
      names: 'pf1/0BtaS9u6bxDBaKhH',
    },
    'Veemod (Green)': {
      class: 'dependentOmission',
      names: 'pf1/0BtaS9u6bxDBaKhH',
    },
    'Veemod (Powered Armor)': {
      class: 'dependentOmission',
      names: 'pf1/eecEg8w7FECEclV5',
    },
    Ward: { class: 'admitted' },
  },
  'pf-buffs-548': {
    'Acute Senses': { class: 'admitted' },
    'Animal Focus (Bear)': { class: 'admitted' },
    'Animal Focus (Falcon)': { class: 'failure' },
    'Animal Focus (Owl)': { class: 'admitted' },
    'Aspect of the Bear': { class: 'admitted' },
    'Aspect of the Wolf': { class: 'admitted' },
    'Blessing of Courage and Life': {
      class: 'held',
      names: 'pf-buffs-548-emotion-attribution-93oIrx2wLSx0jMkM',
    },
    'Blessings of Luck and Resolve': { class: 'failure' },
    'Bullet Shield': { class: 'admitted' },
    'Burst of Glory': { class: 'held', missingNotices: ['PZO9202'] },
    'Change Shape (Skinwalker - Beast Talker, Natural Armor)': {
      class: 'held',
      missingNotices: ['PZO9439'],
    },
    'Cloak of Chaos': { class: 'admitted' },
    'Crushing Despair': {
      class: 'held',
      names: 'pf-buffs-548-emotion-attribution-6k7GsF01oeTNRdHn',
    },
    "Darkvision 60'": { class: 'held' },
    'Debilitating Injury (Disoriented)': {
      class: 'dependentOmission',
      names: 'pf1/nL9Ds9nflmID84vo',
    },
    'Dispel Chaos': { class: 'admitted' },
    'Dispel Good': { class: 'admitted' },
    'Divine Power': { class: 'admitted' },
    'Evil Eye (AC)': { class: 'admitted' },
    'Evil Eye (Saves)': { class: 'admitted' },
    'Great Cleave': {
      class: 'dependentOmission',
      names: 'pf1/6HSMdwX1VS6nZ6Zf',
    },
    Guidance: { class: 'admitted' },
    Halo: { class: 'dependentOmission', names: 'pf1-content/2NXp8S2ZZ2Lh5LS3' },
    'Ill Omen': { class: 'admitted' },
    'Inspire Heroics': { class: 'admitted' },
    Jump: { class: 'admitted' },
    'Lay of the Land': { class: 'admitted' },
    Lunge: { class: 'admitted' },
    'Mind Blank': { class: 'dependentOmission', names: 'pf1/vl2mznu91c3efcam' },
    'Perfect Placement': { class: 'admitted' },
    'Protection From Good': { class: 'admitted' },
    'Protection From Law': { class: 'admitted' },
    Resistance: { class: 'admitted' },
    'Sanctify Armor': { class: 'admitted' },
    'Shield of Law': { class: 'admitted' },
    'Squeezing (large)': { class: 'held' },
    'Stunning Barrier': { class: 'admitted' },
    'Tap Inner Beauty': { class: 'admitted' },
    'Threefold Aspect (Adult)': { class: 'admitted' },
    'Threefold Aspect (Young Adult)': { class: 'admitted' },
    'Unerring Weapon': { class: 'admitted' },
    'Veil of Positive Energy': { class: 'admitted' },
  },
  'pf-buffs-549': {
    Adoration: {
      class: 'held',
      names: 'pf-buffs-549-emotion-attribution-cCD0u4e8iVPQiEEB',
    },
    'Alter Self (Small)': { class: 'admitted' },
    'Angelic Aspect (Lesser)': { class: 'failure' },
    'Animal Focus (Frog)': { class: 'failure' },
    'Animal Focus (Wolf)': { class: 'admitted' },
    'Anticipate Peril': { class: 'admitted' },
    'Banner, Greater': { class: 'admitted' },
    'Blessing of Fervor (Atk, AC, Ref)': { class: 'admitted' },
    'Certain Grip': { class: 'admitted' },
    'Change Shape (Skinwalker, Natural Armor)': {
      class: 'held',
      missingNotices: ['PZO9439'],
    },
    'Channel Vigor (Limbs)': { class: 'held', missingNotices: ['PZO9202'] },
    'Channel Vigor (Torso)': { class: 'held', missingNotices: ['PZO9202'] },
    Charging: { class: 'held' },
    Chastise: { class: 'admitted' },
    'Combat Expertise': { class: 'admitted' },
    'Cover (Soft)': { class: 'held' },
    'Death Knell': { class: 'admitted' },
    'Debilitating Injury (Bewildered)': {
      class: 'dependentOmission',
      names: 'pf1/nL9Ds9nflmID84vo',
    },
    'Dispel Evil': { class: 'admitted' },
    'Dispel Law': { class: 'admitted' },
    'Evil Eye (Atk)': { class: 'admitted' },
    'Evil Eye (Skill)': { class: 'admitted' },
    Glibness: { class: 'admitted' },
    'Good Hope': {
      class: 'held',
      names: 'pf-buffs-549-emotion-attribution-kkDzmQdg0RjnwSLj',
    },
    'Holy Aura': { class: 'admitted' },
    Identify: { class: 'dependentOmission', names: 'pf1/llxrra87kbofmyhl' },
    Jitterbugs: { class: 'admitted' },
    'Magic Fang': { class: 'admitted' },
    'Magic Fang, Greater': { class: 'admitted' },
    'Magic Vestment': { class: 'admitted' },
    'Magic Weapon, Greater': { class: 'admitted' },
    'Pernicious Poison': { class: 'admitted' },
    'Protection From Evil': { class: 'admitted' },
    'Remove Fear': {
      class: 'held',
      names: 'pf-buffs-549-emotion-attribution-lpBAgRhDew61Vmzo',
    },
    'Righteous Might': { class: 'admitted' },
    'Small Quarter Ally': {
      class: 'dependentOmission',
      names: 'pf1-content/kqSFEBk1ycJ6PG8y',
    },
    'Smite Evil': { class: 'admitted' },
    'Threefold Aspect (Elderly)': { class: 'admitted' },
    'Touch of Good': { class: 'admitted' },
    "Tremorsense 30'": { class: 'held' },
    'Unbreakable Heart': { class: 'held', missingNotices: ['PZO9202'] },
    'Unholy Aura': { class: 'admitted' },
    'Weapon of Awe': {
      class: 'held',
      names: 'pf-buffs-549-emotion-attribution-Pet3yM3SB2VfqgPy',
    },
    'Wrathful Mantle': { class: 'admitted' },
  },
} as const satisfies Record<string, Record<string, GateExpectation>>;
