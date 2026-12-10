/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// pbl-released-spells-2 (PRD #251): the spell batches' integration tests
// (spells-527 to spells-536), on entries imported from the pinned store.
// Each row records a batch's Spells on the Wizard list of a Convex-backed
// saved sheet and runs the steps of released-spell-integration.ts
// (`recordRowSpells`), which the batch tests ran: the class baseline and its
// casting numbers; per Spell, the browser's row, the recorded entry, the
// saved definition, its collection row and level warning, a sheet the Spell
// leaves as it was, and a client preview equal to the saved sheet; and the
// refusals of other campaigns, Characters, outsiders and anonymous callers,
// then removal. The rule values each step reads are literals in the row;
// each row also asserts its number of Spells and, for each Spell, the
// admission gate's class on its store record with the committed register
// (released-admission.ts), and for one not admitted the hold or book its
// reason names. spells-536's release of six Spells runs on their store
// records, built as a release is built, on the committed notice register.
import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { describe, expect, test } from 'vitest';
import { api, internal } from '../../convex/_generated/api';
import schema from '../../convex/schema';
import { computeFingerprint } from '../../scripts/catalog/admission';
import { importCatalog } from '../../scripts/catalog/import';
import {
  createCatalogRelease,
  serializeCatalogRelease,
} from '../../scripts/catalog/release';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import remaps from '../../scripts/catalog/reviewed-remaps.json';
import { buildLegalPageData } from '../../src/lib/catalog/legal-page-data';
import { releaseLegalInputsSchema } from '../../src/lib/catalog/release-legal-inputs';
import { validateCatalogReleaseArtifact } from '../../src/lib/catalog/release-schema';
import type { CatalogReleaseStatus } from '../../src/lib/catalog/release-validators';
import { legalResources } from '../../src/lib/catalog/legal-resources-data';
import { catalogRuntimeCompatibility } from '../../src/lib/catalog/runtime-compatibility';
import { section15Registry } from '../../src/lib/catalog/section15-registry-data';
import { materializePinnedTree } from './pinned-sources';
import {
  committedRegisterAdmission,
  registerClassesOf,
  releasedAdmission,
} from './released-admission';
import { expectGateResult, type GateExpectation } from './released-spell-gate';
import { importReleasedEntries, releasedRecordFiles } from './released-entries';
import {
  recordRowSpells,
  type IntegrationRow,
  type IntegrationSpell,
  type RunningEffect,
  type RunningPath,
  type Totals,
} from './released-spell-integration';
import { spellcastingClasses } from './released-spell-keys';

const modules = import.meta.glob('../../convex/**/*.ts');

/**
 * A 1st-level Wizard with Strength 10 and Intelligence, Wisdom and Charisma
 * 14: +2 Will from the good save, +2 from Wisdom.
 */
const wizardIntWisCha14: Totals = {
  scores: [10, 10, 10, 14, 14, 14],
  fortitude: 0,
  reflex: 0,
  will: 4,
  attackMelee: 0,
  damageMelee: 0,
};

/**
 * A row's Spell with the admission gate's class for it on its store record
 * with the committed register (released-admission.ts), and for one not
 * admitted the books its gate row misses (whole) or the hold its reason
 * names, as `expectGateResult` (released-spell-gate.ts) checks it.
 */
type GatedSpell = IntegrationSpell & { admission: GateExpectation };

/** A row with its number of Spells as a literal and each Spell's gate class. */
type GatedRow = IntegrationRow & {
  spellCount: number;
  spells: readonly [GatedSpell, ...GatedSpell[]];
};

const s527_GustofWind = {
  name: 'Gust of Wind',
  key: 'pf1/cnuin981hdq7ryit',
  level: 2,
  school: 'evo',
  levels: {
    arcanist: 2,
    bloodrager: 2,
    druid: 2,
    hunter: 2,
    magus: 2,
    occultist: 2,
    sorcerer: 2,
    wizard: 2,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 2 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s527_HumanPotential = {
  name: 'Human Potential',
  key: 'pf1/czos99r7p78h74k5',
  level: 2,
  school: 'trs',
  levels: {
    alchemist: 2,
    arcanist: 2,
    bard: 2,
    investigator: 2,
    medium: 2,
    psychic: 2,
    skald: 2,
    sorcerer: 2,
    wizard: 2,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 2 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s528_Glitterdust = {
  name: 'Glitterdust',
  key: 'pf1/ec2zmvdzi4m3puh4',
  level: 2,
  school: 'con',
  levels: {
    arcanist: 2,
    bard: 2,
    bloodrager: 2,
    magus: 2,
    mesmerist: 2,
    occultist: 2,
    skald: 2,
    sorcerer: 2,
    summoner: 2,
    summonerUnchained: 2,
    witch: 2,
    wizard: 2,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 2 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s528_NegativeReaction = {
  name: 'Negative Reaction',
  key: 'pf1/e2ito0vg49gmlpqi',
  level: 1,
  school: 'ill',
  levels: {
    arcanist: 1,
    bard: 1,
    magus: 1,
    medium: 1,
    psychic: 1,
    skald: 1,
    sorcerer: 1,
    witch: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s529_FogCloud = {
  name: 'Fog Cloud',
  key: 'pf1/g33euis7yi9pwddy',
  level: 2,
  school: 'con',
  levels: {
    arcanist: 2,
    druid: 2,
    hunter: 2,
    magus: 2,
    shaman: 2,
    sorcerer: 2,
    summonerUnchained: 2,
    witch: 2,
    wizard: 2,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 2 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s529_DesperateWeapon = {
  name: 'Desperate Weapon',
  key: 'pf1/ft7bv1fjm7slgcpb',
  level: 1,
  school: 'con',
  levels: {
    antipaladin: 1,
    arcanist: 1,
    bard: 1,
    bloodrager: 1,
    cleric: 1,
    hunter: 1,
    inquisitor: 1,
    magus: 1,
    occultist: 1,
    oracle: 1,
    ranger: 1,
    skald: 1,
    sorcerer: 1,
    warpriest: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s530_DispelMagic = {
  name: 'Dispel Magic',
  key: 'pf1/gmgwyjfpeuuc4t4o',
  level: 3,
  school: 'abj',
  levels: {
    antipaladin: 3,
    arcanist: 3,
    bard: 3,
    cleric: 3,
    druid: 4,
    hunter: 4,
    inquisitor: 3,
    magus: 3,
    medium: 3,
    mesmerist: 3,
    occultist: 3,
    oracle: 3,
    paladin: 3,
    psychic: 3,
    shaman: 3,
    skald: 3,
    sorcerer: 3,
    spiritualist: 3,
    summoner: 3,
    summonerUnchained: 3,
    warpriest: 3,
    witch: 3,
    wizard: 3,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 3 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s530_Resistance = {
  name: 'Resistance',
  key: 'pf1/g8j278xcu2s1zlwy',
  level: 0,
  school: 'abj',
  levels: {
    arcanist: 0,
    bard: 0,
    cleric: 0,
    druid: 0,
    hunter: 0,
    inquisitor: 0,
    medium: 0,
    occultist: 0,
    oracle: 0,
    paladin: 1,
    psychic: 0,
    shaman: 0,
    skald: 0,
    sorcerer: 0,
    spiritualist: 0,
    summoner: 0,
    summonerUnchained: 0,
    warpriest: 0,
    witch: 0,
    wizard: 0,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s531_HideWeapon = {
  name: 'Hide Weapon',
  key: 'pf1/hxelivxom2c6cntk',
  level: 1,
  school: 'trs',
  levels: {
    antipaladin: 1,
    arcanist: 1,
    bloodrager: 1,
    hunter: 1,
    inquisitor: 1,
    magus: 1,
    ranger: 1,
    sorcerer: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s531_Breeze = {
  name: 'Breeze',
  key: 'pf1/hw79kc0v9smvb6mj',
  level: 0,
  school: 'evo',
  levels: {
    arcanist: 0,
    sorcerer: 0,
    wizard: 0,
  },
  gate: {
    class: 'held',
    missingNotices: ['Paizo Blog - Ultimate Cantrips'],
    heldOn: ['spells-531-Breeze-blog-origin'],
  },
  recordOperation: 'record-1',
  warnings: [],
  admission: {
    class: 'held',
    on: 'hold',
    names: 'spells-531-Breeze-blog-origin',
  },
} as const satisfies GatedSpell;
const s532_EnlargePerson = {
  name: 'Enlarge Person',
  key: 'pf1/jnlr9cuepka1l26e',
  level: 1,
  school: 'trs',
  levels: {
    alchemist: 1,
    arcanist: 1,
    bloodrager: 1,
    investigator: 1,
    magus: 1,
    medium: 1,
    occultist: 1,
    psychic: 1,
    sorcerer: 1,
    summoner: 1,
    summonerUnchained: 1,
    witch: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s532_ReadMagic = {
  name: 'Read Magic',
  key: 'pf1/j0bc0iii8zp1jiwr',
  level: 0,
  school: 'div',
  levels: {
    adept: 0,
    antipaladin: 1,
    arcanist: 0,
    bard: 0,
    cleric: 0,
    druid: 0,
    hunter: 0,
    inquisitor: 0,
    magus: 0,
    medium: 0,
    mesmerist: 0,
    occultist: 0,
    oracle: 0,
    paladin: 1,
    psychic: 0,
    ranger: 1,
    shaman: 0,
    skald: 0,
    sorcerer: 0,
    spiritualist: 0,
    summoner: 0,
    summonerUnchained: 0,
    warpriest: 0,
    witch: 0,
    wizard: 0,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s532_FormoftheDragonI = {
  name: 'Form of the Dragon I',
  key: 'pf1/iqcjiyi9leldfzxt',
  level: 6,
  school: 'trs',
  levels: {
    alchemist: 6,
    arcanist: 6,
    investigator: 6,
    magus: 6,
    sorcerer: 6,
    wizard: 6,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 6 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s533_SilentImage = {
  name: 'Silent Image',
  key: 'pf1/kq916lznxo0ig68v',
  level: 1,
  school: 'ill',
  levels: {
    arcanist: 1,
    bard: 1,
    magus: 1,
    medium: 1,
    mesmerist: 1,
    occultist: 1,
    psychic: 1,
    skald: 1,
    sorcerer: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s533_AlterSelf = {
  name: 'Alter Self',
  key: 'pf1/kouqz0pm1xl8xilm',
  level: 2,
  school: 'trs',
  levels: {
    alchemist: 2,
    arcanist: 2,
    bard: 2,
    investigator: 2,
    magus: 2,
    medium: 2,
    mesmerist: 2,
    psychic: 2,
    shaman: 2,
    skald: 2,
    sorcerer: 2,
    summoner: 2,
    summonerUnchained: 2,
    witch: 2,
    wizard: 2,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 2 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s533_WallofStone = {
  name: 'Wall of Stone',
  key: 'pf1/l83djt5019ujasjh',
  level: 5,
  school: 'con',
  levels: {
    adept: 5,
    arcanist: 5,
    cleric: 5,
    druid: 6,
    hunter: 6,
    magus: 5,
    occultist: 5,
    oracle: 5,
    shaman: 6,
    sorcerer: 5,
    summoner: 4,
    summonerUnchained: 5,
    warpriest: 5,
    wizard: 5,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 5 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s534_Identify = {
  name: 'Identify',
  key: 'pf1/llxrra87kbofmyhl',
  level: 1,
  school: 'div',
  levels: {
    alchemist: 1,
    arcanist: 1,
    bard: 1,
    investigator: 1,
    medium: 1,
    occultist: 1,
    psychic: 1,
    skald: 1,
    sorcerer: 1,
    spiritualist: 1,
    summoner: 1,
    summonerUnchained: 1,
    witch: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s534_BurningHands = {
  name: 'Burning Hands',
  key: 'pf1/lndeaqm2j2nvgm6p',
  level: 1,
  school: 'evo',
  levels: {
    adept: 1,
    arcanist: 1,
    bloodrager: 1,
    magus: 1,
    occultist: 1,
    shaman: 1,
    sorcerer: 1,
    witch: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s534_LightningBolt = {
  name: 'Lightning Bolt',
  key: 'pf1/m84969gni5iu4bdt',
  level: 3,
  school: 'evo',
  levels: {
    adept: 3,
    arcanist: 3,
    bloodrager: 3,
    magus: 3,
    occultist: 3,
    sorcerer: 3,
    witch: 3,
    wizard: 3,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 3 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s535_HauntedFeyAspect = {
  name: 'Haunted Fey Aspect',
  key: 'pf1/mlya2f32teqy6jpl',
  level: 0,
  school: 'ill',
  levels: {
    arcanist: 0,
    bard: 0,
    medium: 0,
    mesmerist: 0,
    psychic: 0,
    skald: 0,
    sorcerer: 0,
    wizard: 0,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s535_Interrogation = {
  name: 'Interrogation',
  key: 'pf1/mgliu7tgbwazm3w1',
  level: 1,
  school: 'nec',
  levels: {
    arcanist: 1,
    inquisitor: 1,
    mesmerist: 1,
    psychic: 1,
    sorcerer: 1,
    witch: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s535_FireShield = {
  name: 'Fire Shield',
  key: 'pf1/nfm6i9z9r3n2fku7',
  level: 4,
  school: 'evo',
  levels: {
    alchemist: 4,
    arcanist: 4,
    bloodrager: 4,
    investigator: 4,
    magus: 4,
    occultist: 4,
    sorcerer: 4,
    summoner: 3,
    summonerUnchained: 4,
    wizard: 4,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 4 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s536_Jump = {
  name: 'Jump',
  key: 'pf1/ns2zo6qgd9co02uf',
  level: 1,
  school: 'trs',
  levels: {
    alchemist: 1,
    arcanist: 1,
    bloodrager: 1,
    druid: 1,
    hunter: 1,
    investigator: 1,
    magus: 1,
    psychic: 1,
    ranger: 1,
    sorcerer: 1,
    summoner: 1,
    summonerUnchained: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s536_CatsGrace = {
  name: "Cat's Grace",
  key: 'pf1/ns8jbp0ilbvbvuif',
  level: 2,
  school: 'trs',
  levels: {
    adept: 2,
    alchemist: 2,
    arcanist: 2,
    bard: 2,
    bloodrager: 2,
    druid: 2,
    hunter: 2,
    investigator: 2,
    magus: 2,
    medium: 2,
    mesmerist: 2,
    psychic: 2,
    ranger: 2,
    skald: 2,
    sorcerer: 2,
    summoner: 2,
    summonerUnchained: 2,
    wizard: 2,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 2 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s536_DimensionDoor = {
  name: 'Dimension Door',
  key: 'pf1/ojwg1ki98tq8xyh9',
  level: 4,
  school: 'con',
  levels: {
    arcanist: 4,
    bard: 4,
    magus: 4,
    medium: 3,
    mesmerist: 4,
    occultist: 4,
    psychic: 4,
    skald: 4,
    sorcerer: 4,
    spiritualist: 4,
    summoner: 3,
    summonerUnchained: 4,
    witch: 4,
    wizard: 4,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 4 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
/**
 * The Wizard every row records on, as each of the ten batch tests set it up:
 * the baseline catalog's Wizard at level 1 with Strength 10 and
 * Intelligence, Wisdom and Charisma 14, and no running effect.
 */
const wizardRow = {
  className: 'Wizard',
  heading: 'Spellbook',
  scores: { strength: 10, intelligence: 14, wisdom: 14, charisma: 14 },
  baseline: wizardIntWisCha14,
  casting: { concentration: 3, levelOneDc: 13 },
  kind: 'recordOnly',
} as const;

/**
 * The operation IDs all ten batch tests passed; each row writes its campaign
 * name and its second Character's browse level, which these steps read from
 * the row.
 */
const wizardSteps = {
  fixtureCase: 'Wizard',
  classLevelOperation: 'class-baseline',
  crossCampaignRecordOperation: 'wrong-campaign-record-refused',
  outsiderRemoveOperation: 'outsider-remove-refused',
} as const satisfies Omit<
  IntegrationRow['steps'],
  'campaignName' | 'secondCharacterBrowseLevel'
>;

const rows: readonly GatedRow[] = [
  {
    batch: 'spells-527',
    ...wizardRow,
    spellCount: 2,
    spells: [s527_GustofWind, s527_HumanPotential],
    steps: {
      campaignName: 'Isolated held Spells #527',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-528',
    ...wizardRow,
    spellCount: 2,
    spells: [s528_Glitterdust, s528_NegativeReaction],
    steps: {
      campaignName: 'Isolated held Spells #528',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-529',
    ...wizardRow,
    spellCount: 2,
    spells: [s529_FogCloud, s529_DesperateWeapon],
    steps: {
      campaignName: 'Isolated held Spells #529',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-530',
    ...wizardRow,
    spellCount: 2,
    spells: [s530_DispelMagic, s530_Resistance],
    steps: {
      campaignName: 'Isolated held Spells #530',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-531',
    ...wizardRow,
    spellCount: 2,
    spells: [s531_HideWeapon, s531_Breeze],
    steps: {
      campaignName: 'Isolated held Spells #531',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-532',
    ...wizardRow,
    spellCount: 3,
    spells: [s532_EnlargePerson, s532_ReadMagic, s532_FormoftheDragonI],
    steps: {
      campaignName: 'Isolated held Spells #532',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-533',
    ...wizardRow,
    spellCount: 3,
    spells: [s533_SilentImage, s533_AlterSelf, s533_WallofStone],
    steps: {
      campaignName: 'Isolated held Spells #533',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-534',
    ...wizardRow,
    spellCount: 3,
    spells: [s534_Identify, s534_BurningHands, s534_LightningBolt],
    steps: {
      campaignName: 'Isolated held Spells #534',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-535',
    ...wizardRow,
    spellCount: 3,
    spells: [s535_HauntedFeyAspect, s535_Interrogation, s535_FireShield],
    steps: {
      campaignName: 'Isolated held Spells #535',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-536',
    ...wizardRow,
    spellCount: 3,
    spells: [s536_Jump, s536_CatsGrace, s536_DimensionDoor],
    steps: {
      campaignName: 'Isolated held Spells #536',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
];

// One import holds the rows' Spells and, as context, Detect Magic
// (`DETECT_MAGIC`), which Identify's body references: without it the gate
// fails Identify, which a release admits (the gate on the whole pinned
// store), and each row pins its Spells' classes. No row installs the Oracle or
// reads a class record: the importer keeps a Spell's class levels as its
// record lists them.
const rowKeys = rows.flatMap((row) => row.spells.map((spell) => spell.key));
/**
 * Detect Magic, which Identify's body references: the gate needs it named,
 * and the sheet import as context (fix r1).
 */
const DETECT_MAGIC = 'pf1/uqh87jz757r2cb7r';
const { entries, artifact } = await importReleasedEntries(rowKeys, {
  context: [DETECT_MAGIC],
});
/** Each imported key's class on the committed notice register. */
const registerClasses = registerClassesOf(artifact);
const admissions = await releasedAdmission([...rowKeys, DETECT_MAGIC]);

describe('the row table', () => {
  test('holds ten record-only rows and refuses a missing Spell count or gate class, an empty Spell list or an effect on a record-only row', () => {
    expect(rows).toHaveLength(10);
    const [plainRow] = rows;
    if (plainRow?.kind !== 'recordOnly') throw new Error('Missing row');
    // Only the type matters here: no step runs these shapes.
    const effects: readonly [RunningEffect] = [
      {
        name: 'Type check only',
        spellKey: plainRow.spells[0].key,
        defaultCasterLevel: 1,
        operationId: 'type-check-only',
        modifiers: [],
        running: wizardIntWisCha14,
        runningPermanent: wizardIntWisCha14,
        fearfulWill: 4,
        fearfulPermanentWill: 4,
      },
    ];
    const [gatedSpell] = plainRow.spells;
    const refused = [
      // @ts-expect-error A row without its Spell count.
      ((): GatedRow => ({ ...plainRow, spellCount: undefined }))(),
      // @ts-expect-error A Spell without its gate class.
      ((): GatedSpell => ({ ...gatedSpell, admission: undefined }))(),
      // @ts-expect-error A held Spell without the hold or book it is held on.
      ((): GatedSpell => ({ ...gatedSpell, admission: { class: 'held' } }))(),
      // @ts-expect-error A row spread with an empty Spell list.
      ((): IntegrationRow => ({ ...plainRow, spells: [] }))(),
      // @ts-expect-error A record-only path with an effect.
      ((): RunningPath => ({ kind: 'recordOnly', runningEffects: effects }))(),
      // @ts-expect-error A record-only row spread with an effect.
      ((): IntegrationRow => ({ ...plainRow, runningEffects: effects }))(),
      // @ts-expect-error A record-only row spread onto the effect path without an effect.
      ((): IntegrationRow => ({ ...plainRow, kind: 'runningEffect' }))(),
      // @ts-expect-error An effect path with an empty effect list.
      ((): RunningPath => ({ kind: 'runningEffect', runningEffects: [] }))(),
    ];
    expect(refused).toHaveLength(8);
  });
});

describe('recorded Spells of the spell batches on a saved sheet', () => {
  test.each(rows)(
    '$batch: the $className list records its $spellCount Spells, each with its gate class (and the hold or book of one not admitted), through the public writers, and others are refused',
    async (row) => {
      expect(row.spells).toHaveLength(row.spellCount);
      for (const spell of row.spells)
        expectGateResult(
          admissions.get(spell.key),
          spell.admission,
          spell.name,
        );
      await recordRowSpells(row, entries, registerClasses);
    },
  );
});

// spells-536's release boundary for the spell batches #529 to #536: six
// Spells, one linking another, together through import, a null comparison
// base, serialization, staging, finalization, fixture-only activation and
// legal readback, with exactly the definitions the register admits
// published. Every key, class and notice is a literal (captured at c361898a,
// pbl-attribution-readers/probe-part2/spells-536.json); each record is the
// store's.
const PHASE_DOOR = 'pf1/nq4txj4d0dtzscu2';
const DIMENSION_DOOR = 'pf1/ojwg1ki98tq8xyh9';
const HOLLOW_HEROISM_GREATER = 'pf1/nyafit6oz90jqakn';
const PERMANENCY = 'pf1/nsxngq65mbrzgwnm';
/** Greater Heroism, which Greater Hollow Heroism's body links. */
const HEROISM_GREATER = 'pf1/z0duc2v2n3ioynta';
/** Heroism, which Greater Heroism's body links. */
const HEROISM = 'pf1/vqfrp8t0c1lw1jna';

test('public legal readback preserves an isolated transported release that publishes the six Spells the register admits', async () => {
  // Greater Hollow Heroism links Greater Heroism, which links Heroism; the
  // register admits all six on their books.
  const keys = [
    PHASE_DOOR,
    DIMENSION_DOOR,
    HOLLOW_HEROISM_GREATER,
    PERMANENCY,
    HEROISM_GREATER,
    HEROISM,
  ];
  // The Spells' class levels resolve against the spellcasting classes, which
  // the import reads as context, as it read the batch tree's classes; they
  // are no candidates.
  const files = await releasedRecordFiles([
    ...keys,
    ...Object.values(spellcastingClasses),
  ]);
  expect(files).toHaveLength(34);
  const tree = await materializePinnedTree(files);
  try {
    const artifact = await importCatalog({
      ...tree,
      remaps,
      curation: reviewedCuration,
      candidateKeys: keys,
      wholeCorpus: false,
    });
    expect(artifact.catalog.entries.map((row) => row.name).sort()).toEqual([
      'Dimension Door',
      'Heroism',
      'Heroism, Greater',
      'Hollow Heroism, Greater',
      'Permanency',
      'Phase Door',
    ]);
    const registerClasses = registerClassesOf(artifact);
    expect(
      Object.fromEntries(keys.map((key) => [key, registerClasses.get(key)])),
    ).toEqual({
      [PHASE_DOOR]: { class: 'admitted', missingNotices: [] },
      [DIMENSION_DOOR]: { class: 'admitted', missingNotices: [] },
      [HOLLOW_HEROISM_GREATER]: { class: 'admitted', missingNotices: [] },
      [PERMANENCY]: { class: 'admitted', missingNotices: [] },
      [HEROISM_GREATER]: { class: 'admitted', missingNotices: [] },
      [HEROISM]: { class: 'admitted', missingNotices: [] },
    });
    const release = await createCatalogRelease({
      artifact,
      attribution: committedRegisterAdmission(),
      legalResources,
      releaseNumber: 536,
      compatibility: catalogRuntimeCompatibility,
      inputValues: {
        remaps,
        curation: reviewedCuration,
        localData: [],
        parsers: 'isolated-spells-536-proof',
        sanitizers: 'isolated-spells-536-proof',
        ruleResources: [],
        upstreamVerification: { status: 'unverified' },
      },
    });
    expect(Object.hasOwn(release.manifest, 'baseRelease')).toBe(true);
    expect(release.manifest.baseRelease).toBeNull();
    const transported = await validateCatalogReleaseArtifact(
      JSON.parse(serializeCatalogRelease(release)),
    );
    expect(Object.hasOwn(transported.manifest, 'baseRelease')).toBe(true);
    expect(transported.manifest.baseRelease).toBeNull();
    expect(computeFingerprint(transported)).toBe(computeFingerprint(release));
    const rows = transported.batches.flat();
    // In the order the release emits them.
    expect(
      rows.filter((row) => row.kind === 'definition').map((row) => row.key),
    ).toEqual([
      PHASE_DOOR,
      PERMANENCY,
      HOLLOW_HEROISM_GREATER,
      DIMENSION_DOOR,
      HEROISM,
      HEROISM_GREATER,
    ]);
    expect(
      rows.find((row) => row.kind === 'report' && row.key === 'holds')?.payload,
    ).toMatchObject({ held: 0 });
    const t = convexTest(schema, modules);
    const writeBatch = makeFunctionReference<
      'mutation',
      { releaseNumber: number; batchIndex: number; rows: unknown },
      CatalogReleaseStatus
    >('catalogRelease:writeBatch');
    await t.mutation(internal.catalogRelease.begin, {
      manifest: transported.manifest,
    });
    for (const [batchIndex, batch] of transported.batches.entries())
      await t.mutation(writeBatch, {
        releaseNumber: 536,
        batchIndex,
        rows: batch,
      });
    await t.mutation(internal.catalogRelease.finalize, { releaseNumber: 536 });
    // This control exists only in convex-test's isolated database. No
    // deployment or production catalog is touched by the test.
    await t.run(async (ctx) => {
      const releaseId = (
        await ctx.db
          .query('catalogRelease')
          .withIndex('by_releaseNumber', (q) => q.eq('releaseNumber', 536))
          .unique()
      )?._id;
      if (!releaseId) throw new Error('Missing isolated prepared release');
      await ctx.db.insert('catalogReleaseControl', {
        key: 'global',
        releaseNumber: 536,
        releaseId,
        schemaIdentity: catalogRuntimeCompatibility.schema,
        calculationIdentity: catalogRuntimeCompatibility.calculation,
        isFixtureOnly: true,
      });
    });
    const legal = releaseLegalInputsSchema.parse(
      await t.query(api.catalogRelease.legalInputs, {}),
    );
    // The six Spells' notices, as the gate resolves them (Heroism's PZO9424
    // through its checked #716 confirmation, among them).
    expect(legal.requiredNotices).toEqual([
      'CRB',
      'PZO1110',
      'PZO1112',
      'PZO1115',
      'PZO1121',
      'PZO1131',
      'pcgen:PZO1134',
      'pcgen:PZO9424',
      'pf1-content/notice/4a2997cd65e5ef1d1d0600226742692db8cc4ad6a4e6189b325bc10721fc0e00',
      'pf1-content/notice/eb6d9efe0c87ac83dbeb76ce99b1564dc8a3d63fbe935280773981c169d94ad6',
    ]);
    expect(computeFingerprint(legal.registry)).toBe(
      computeFingerprint(section15Registry),
    );
    expect(computeFingerprint(legal.resources)).toBe(
      computeFingerprint(legalResources),
    );
    const page = buildLegalPageData(legal);
    const expected = buildLegalPageData({
      registry: section15Registry,
      resources: legalResources,
      requiredNotices: legal.requiredNotices,
      permanentNoticeSuperset: legalResources.permanentNoticeSuperset,
    });
    expect(computeFingerprint(page)).toBe(computeFingerprint(expected));
    expect(page.outstandingNotices).toEqual([]);
  } finally {
    await tree.dispose();
  }
}, 90_000);
