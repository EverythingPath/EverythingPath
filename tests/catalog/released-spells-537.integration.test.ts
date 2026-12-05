/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// pbl-released-spells-3 (PRD #251): the spell batches' integration tests
// (spells-537 to spells-546), on entries imported from the pinned store.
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
// (released-admission.ts), and for one not admitted the hold its reason
// names or the books its gate row misses (`expectGateResult`). The rows'
// Spells are imported with the 28 spellcasting classes. spells-544's and
// spells-546's releases run on the store records of everything their batch
// trees held, built as a release is built, on the committed notice register.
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

const s537_EndureElements = {
  name: 'Endure Elements',
  key: 'pf1/pau0ejk30fs1eebl',
  level: 1,
  school: 'abj',
  levels: {
    adept: 1,
    alchemist: 1,
    arcanist: 1,
    bloodrager: 1,
    cleric: 1,
    druid: 1,
    hunter: 1,
    investigator: 1,
    oracle: 1,
    paladin: 1,
    psychic: 1,
    ranger: 1,
    shaman: 1,
    sorcerer: 1,
    spiritualist: 1,
    summoner: 1,
    summonerUnchained: 1,
    warpriest: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s537_SnowShape = {
  name: 'Snow Shape',
  key: 'pf1/oqwkzmt5vihwyil9',
  level: 2,
  school: 'trs',
  levels: {
    arcanist: 2,
    cleric: 2,
    druid: 1,
    hunter: 1,
    oracle: 2,
    sorcerer: 2,
    warpriest: 2,
    wizard: 2,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 2 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s537_EmergencyForceSphere = {
  name: 'Emergency Force Sphere',
  key: 'pf1/ot28i48h4ghmangq',
  level: 4,
  school: 'evo',
  levels: { arcanist: 4, sorcerer: 4, wizard: 4 },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 4 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s538_Root = {
  name: 'Root',
  key: 'pf1/qdiec9pwx6jclgla',
  level: 0,
  school: 'trs',
  levels: { arcanist: 0, sorcerer: 0, wizard: 0 },
  gate: {
    class: 'held',
    missingNotices: ['Paizo Blog - Ultimate Cantrips'],
    heldOn: ['spells-538-Root-blog-origin'],
  },
  recordOperation: 'record-0',
  warnings: [],
  admission: {
    class: 'held',
    on: 'hold',
    names: 'spells-538-Root-blog-origin',
  },
} as const satisfies GatedSpell;
const s538_ExpeditiousRetreat = {
  name: 'Expeditious Retreat',
  key: 'pf1/pysrx5kxfjvsjjsi',
  level: 1,
  school: 'trs',
  levels: {
    alchemist: 1,
    arcanist: 1,
    bard: 1,
    bloodrager: 1,
    inquisitor: 1,
    investigator: 1,
    magus: 1,
    medium: 1,
    mesmerist: 1,
    occultist: 1,
    psychic: 1,
    skald: 1,
    sorcerer: 1,
    spiritualist: 1,
    summoner: 1,
    summonerUnchained: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s538_ExtremeFlexibility = {
  name: 'Extreme Flexibility',
  key: 'pf1/q2z1tw7ehj8684yw',
  level: 2,
  school: 'trs',
  levels: {
    alchemist: 2,
    arcanist: 2,
    bloodrager: 2,
    investigator: 2,
    magus: 2,
    medium: 2,
    psychic: 2,
    sorcerer: 2,
    witch: 2,
    wizard: 2,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 2 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s539_SunderBreaker = {
  name: 'Sunder Breaker',
  key: 'pf1/sbdsqekv6fgqkdlm',
  level: 1,
  school: 'abj',
  levels: { arcanist: 1, magus: 1, psychic: 1, sorcerer: 1, wizard: 1 },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s539_SilkToSteel = {
  name: 'Silk To Steel',
  key: 'pf1/ryr9ng43nvcwv4ml',
  level: 2,
  school: 'trs',
  levels: {
    arcanist: 2,
    bard: 2,
    occultist: 2,
    skald: 2,
    sorcerer: 2,
    witch: 2,
    wizard: 2,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 2 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s539_EvaluatorsLens = {
  name: "Evaluator's Lens",
  key: 'pf1/rsnriqszpqneevhi',
  level: 3,
  school: 'con',
  levels: {
    arcanist: 3,
    inquisitor: 2,
    occultist: 3,
    sorcerer: 3,
    summoner: 2,
    summonerUnchained: 2,
    witch: 3,
    wizard: 3,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 3 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s540_LinkedLegacy = {
  name: 'Linked Legacy',
  key: 'pf1/sxegdazcq7iptdjt',
  level: 1,
  school: 'div',
  levels: {
    arcanist: 1,
    bard: 1,
    medium: 1,
    mesmerist: 1,
    occultist: 1,
    psychic: 1,
    shaman: 1,
    skald: 1,
    sorcerer: 1,
    witch: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s540_BodyDouble = {
  name: 'Body Double',
  key: 'pf1/t60mk6mv760g3xgl',
  level: 2,
  school: 'ill',
  levels: {
    arcanist: 2,
    bard: 2,
    bloodrager: 2,
    magus: 2,
    skald: 2,
    sorcerer: 2,
    wizard: 2,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 2 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s540_SheetLightning = {
  name: 'Sheet Lightning',
  key: 'pf1/so9c3vk1spf4qm8k',
  level: 3,
  school: 'evo',
  levels: { arcanist: 3, druid: 3, hunter: 3, sorcerer: 3, wizard: 3 },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 3 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s541_SecludedGrimoire = {
  name: 'Secluded Grimoire',
  key: 'pf1/u9a6ey6239snn5gd',
  level: 1,
  school: 'con',
  levels: { arcanist: 1, magus: 1, sorcerer: 1, wizard: 1 },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s541_ForceSword = {
  name: 'Force Sword',
  key: 'pf1/tri2rd8gblf9ydwd',
  level: 2,
  school: 'evo',
  levels: {
    arcanist: 2,
    bloodrager: 2,
    magus: 2,
    occultist: 2,
    psychic: 2,
    sorcerer: 2,
    spiritualist: 2,
    witch: 2,
    wizard: 2,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 2 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s541_Heatstroke = {
  name: 'Heatstroke',
  key: 'pf1/ufmim6b7rz1kj807',
  level: 3,
  school: 'evo',
  levels: { arcanist: 3, druid: 3, hunter: 3, sorcerer: 3, wizard: 3 },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 3 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s542_ArcanePocket = {
  name: 'Arcane Pocket',
  key: 'pf1/v5j70knlwkibtb0s',
  level: 1,
  school: 'con',
  levels: { arcanist: 1, sorcerer: 1, wizard: 1 },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s542_LocatePortal = {
  name: 'Locate Portal',
  key: 'pf1/un8f473urcs9h6i2',
  level: 2,
  school: 'div',
  levels: {
    arcanist: 2,
    bard: 2,
    cleric: 2,
    druid: 2,
    hunter: 1,
    oracle: 2,
    psychic: 2,
    ranger: 1,
    shaman: 2,
    skald: 2,
    sorcerer: 2,
    summoner: 2,
    summonerUnchained: 2,
    warpriest: 2,
    witch: 2,
    wizard: 2,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 2 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s542_BurdenedThoughts = {
  name: 'Burdened Thoughts',
  key: 'pf1/v2of5xrsir2c45at',
  level: 3,
  school: 'enc',
  levels: {
    arcanist: 3,
    druid: 2,
    hunter: 2,
    shaman: 2,
    sorcerer: 3,
    witch: 2,
    wizard: 3,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 3 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s543_ForcedQuiet = {
  name: 'Forced Quiet',
  key: 'pf1/wfsfv3tocma2rqkr',
  level: 1,
  school: 'trs',
  levels: {
    arcanist: 1,
    bard: 1,
    inquisitor: 1,
    mesmerist: 1,
    psychic: 1,
    skald: 1,
    sorcerer: 1,
    witch: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s543_SummonSwarm = {
  name: 'Summon Swarm',
  key: 'pf1/vxi9c3xwa83xthka',
  level: 2,
  school: 'con',
  levels: {
    arcanist: 2,
    bard: 2,
    druid: 2,
    hunter: 2,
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
const s543_Babble = {
  name: 'Babble',
  key: 'pf1/w0nnnapmxd8u3auq',
  level: 3,
  school: 'enc',
  levels: {
    arcanist: 3,
    bard: 2,
    mesmerist: 2,
    psychic: 3,
    skald: 2,
    sorcerer: 3,
    witch: 3,
    wizard: 3,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 3 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s544_DejaVu = {
  name: 'Deja Vu',
  key: 'pf1/x3futhgfkrz9ybmq',
  level: 1,
  school: 'enc',
  levels: {
    arcanist: 1,
    bard: 1,
    mesmerist: 1,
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
const s544_FireBreath = {
  name: 'Fire Breath',
  key: 'pf1/wt8fih9q3once7vr',
  level: 2,
  school: 'evo',
  levels: {
    alchemist: 2,
    arcanist: 2,
    bloodrager: 2,
    investigator: 2,
    magus: 2,
    sorcerer: 2,
    wizard: 2,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 2 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s544_InvisibilitySphere = {
  name: 'Invisibility Sphere',
  key: 'pf1/wy9knmff355kb7iv',
  level: 3,
  school: 'ill',
  levels: {
    arcanist: 3,
    bard: 3,
    mesmerist: 3,
    occultist: 3,
    psychic: 3,
    skald: 3,
    sorcerer: 3,
    summonerUnchained: 3,
    wizard: 3,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 3 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s545_BurningDisarm = {
  name: 'Burning Disarm',
  key: 'pf1/z1a7ia8izqbseiin',
  level: 1,
  school: 'trs',
  levels: {
    arcanist: 1,
    cleric: 1,
    druid: 1,
    hunter: 1,
    oracle: 1,
    sorcerer: 1,
    warpriest: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s545_HauntingMists = {
  name: 'Haunting Mists',
  key: 'pf1/y71mqkh49c6lfgec',
  level: 2,
  school: 'ill',
  levels: {
    arcanist: 2,
    bard: 2,
    mesmerist: 2,
    psychic: 2,
    skald: 2,
    sorcerer: 2,
    witch: 2,
    wizard: 2,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-1',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 2 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s545_CalltheVoid = {
  name: 'Call the Void',
  key: 'pf1/yskuxrq0b9fkbimh',
  level: 3,
  school: 'evo',
  levels: { arcanist: 3, sorcerer: 3, witch: 3, wizard: 3 },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 3 spells yet.']],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s546_DetectMetal = {
  name: 'Detect Metal',
  key: 'pf1/zkfm7fvyk5vka06y',
  level: 1,
  school: 'div',
  levels: {
    alchemist: 1,
    arcanist: 1,
    bard: 1,
    investigator: 1,
    skald: 1,
    sorcerer: 1,
    summoner: 1,
    wizard: 1,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-0',
  warnings: [],
  admission: { class: 'admitted' },
} as const satisfies GatedSpell;
const s546_TacticalAcumen = {
  name: 'Tactical Acumen',
  key: 'pf1/zp2xsm4fdwfbw55k',
  level: 2,
  school: 'enc',
  levels: {
    arcanist: 2,
    bard: 2,
    inquisitor: 2,
    magus: 2,
    medium: 2,
    occultist: 2,
    paladin: 1,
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
const s546_SiphonMight = {
  name: 'Siphon Might',
  key: 'pf1/zrg6zgoc5l2zjo5k',
  level: 3,
  school: 'nec',
  levels: {
    arcanist: 3,
    druid: 3,
    hunter: 3,
    magus: 3,
    sorcerer: 3,
    summoner: 3,
    witch: 3,
    wizard: 3,
  },
  gate: { class: 'admitted', missingNotices: [] },
  recordOperation: 'record-2',
  warnings: [['rules', 'spellLevel', 'Wizard cannot cast level 3 spells yet.']],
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
    batch: 'spells-537',
    ...wizardRow,
    spellCount: 3,
    spells: [s537_EndureElements, s537_SnowShape, s537_EmergencyForceSphere],
    steps: {
      campaignName: 'Isolated held Spells #537',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-538',
    ...wizardRow,
    spellCount: 3,
    spells: [s538_Root, s538_ExpeditiousRetreat, s538_ExtremeFlexibility],
    steps: {
      campaignName: 'Isolated held Spells #538',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-539',
    ...wizardRow,
    spellCount: 3,
    spells: [s539_SunderBreaker, s539_SilkToSteel, s539_EvaluatorsLens],
    steps: {
      campaignName: 'Isolated held Spells #539',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-540',
    ...wizardRow,
    spellCount: 3,
    spells: [s540_LinkedLegacy, s540_BodyDouble, s540_SheetLightning],
    steps: {
      campaignName: 'Isolated held Spells #540',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-541',
    ...wizardRow,
    spellCount: 3,
    spells: [s541_SecludedGrimoire, s541_ForceSword, s541_Heatstroke],
    steps: {
      campaignName: 'Isolated held Spells #541',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-542',
    ...wizardRow,
    spellCount: 3,
    spells: [s542_ArcanePocket, s542_LocatePortal, s542_BurdenedThoughts],
    steps: {
      campaignName: 'Isolated held Spells #542',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-543',
    ...wizardRow,
    spellCount: 3,
    spells: [s543_ForcedQuiet, s543_SummonSwarm, s543_Babble],
    steps: {
      campaignName: 'Isolated held Spells #543',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-544',
    ...wizardRow,
    spellCount: 3,
    spells: [s544_DejaVu, s544_FireBreath, s544_InvisibilitySphere],
    steps: {
      campaignName: 'Isolated held Spells #544',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-545',
    ...wizardRow,
    spellCount: 3,
    spells: [s545_BurningDisarm, s545_HauntingMists, s545_CalltheVoid],
    steps: {
      campaignName: 'Isolated held Spells #545',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
  {
    batch: 'spells-546',
    ...wizardRow,
    spellCount: 3,
    spells: [s546_DetectMetal, s546_TacticalAcumen, s546_SiphonMight],
    steps: {
      campaignName: 'Isolated held Spells #546',
      secondCharacterBrowseLevel: 2,
      ...wizardSteps,
    },
  },
];

const rowKeys = rows.flatMap((row) => row.spells.map((spell) => spell.key));
/**
 * The records the rows' Spells reference, which the gate needs named (and the
 * sheet import as context, fix r1) for their results to equal a whole-store
 * import's: Wall of Force (Emergency
 * Force Sphere's), Invisibility (Invisibility Sphere's) and Ray of
 * Exhaustion (Heatstroke's).
 */
const gateContext = [
  'pf1/fb38vn4hm4rur6gm',
  'pf1/oylikodnyku2zewu',
  'pf1/vlzave855irdc7yu',
] as const;
// One import holds the rows' Spells, the 28 spellcasting classes, as the
// batch trees the old tests' previews came from held them (the importer
// resolves a Spell's class levels against the classes it holds), and, as
// context, `gateContext` (above): without it the gate fails Emergency Force
// Sphere, Heatstroke and Invisibility Sphere, which a release admits (the gate
// on the whole pinned store), and each row pins its Spells' classes. No row
// installs the Oracle.
const { entries, artifact } = await importReleasedEntries(
  [...rowKeys, ...Object.values(spellcastingClasses)],
  { context: [...gateContext] },
);
/** Each imported key's class on the committed notice register. */
const registerClasses = registerClassesOf(artifact);
const admissions = await releasedAdmission([...rowKeys, ...gateContext]);

describe('the row table', () => {
  test('holds ten record-only rows and refuses a missing Spell count or gate class, a held Spell without what it is held on, steps without the browse level, an empty Spell list or an effect on a record-only row', () => {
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
      // @ts-expect-error A held Spell without what it is held on.
      ((): GatedSpell => ({ ...gatedSpell, admission: { class: 'held' } }))(),
      ((): GatedSpell => ({
        ...gatedSpell,
        // @ts-expect-error A Spell held on books with none.
        admission: { class: 'held', on: 'notices', missingNotices: [] },
      }))(),
      ((): GatedRow => ({
        ...plainRow,
        // @ts-expect-error A row's steps without the second Character's browse level.
        steps: { campaignName: 'x', ...wizardSteps },
      }))(),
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
    expect(refused).toHaveLength(10);
  });
});

describe('recorded Spells of the spell batches on a saved sheet', () => {
  test.each(rows)(
    '$batch: the $className list records its $spellCount Spells, each with its gate class (and the hold or books of one not admitted), through the public writers, and others are refused',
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

/** The release steps both batch tests ran after building their release. */
async function stageAndReadLegal(
  release: Awaited<ReturnType<typeof createCatalogRelease>>,
  releaseNumber: number,
) {
  expect(Object.hasOwn(release.manifest, 'baseRelease')).toBe(true);
  expect(release.manifest.baseRelease).toBeNull();
  const transported = await validateCatalogReleaseArtifact(
    JSON.parse(serializeCatalogRelease(release)),
  );
  expect(Object.hasOwn(transported.manifest, 'baseRelease')).toBe(true);
  expect(transported.manifest.baseRelease).toBeNull();
  expect(computeFingerprint(transported)).toBe(computeFingerprint(release));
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
    await t.mutation(writeBatch, { releaseNumber, batchIndex, rows: batch });
  await t.mutation(internal.catalogRelease.finalize, { releaseNumber });
  // This control exists only in convex-test's isolated database. No
  // deployment or production catalog is touched by the test.
  await t.run(async (ctx) => {
    const releaseId = (
      await ctx.db
        .query('catalogRelease')
        .withIndex('by_releaseNumber', (q) =>
          q.eq('releaseNumber', releaseNumber),
        )
        .unique()
    )?._id;
    if (!releaseId) throw new Error('Missing isolated prepared release');
    await ctx.db.insert('catalogReleaseControl', {
      key: 'global',
      releaseNumber,
      releaseId,
      schemaIdentity: catalogRuntimeCompatibility.schema,
      calculationIdentity: catalogRuntimeCompatibility.calculation,
      isFixtureOnly: true,
    });
  });
  const legal = releaseLegalInputsSchema.parse(
    await t.query(api.catalogRelease.legalInputs, {}),
  );
  expect(computeFingerprint(legal.registry)).toBe(
    computeFingerprint(section15Registry),
  );
  expect(computeFingerprint(legal.resources)).toBe(
    computeFingerprint(legalResources),
  );
  return { transported, legal };
}

/**
 * A batch test's release on the store records of its candidates and of the
 * `context` its batch tree held beside them (no candidates), built as a
 * release is built, on the committed notice register.
 */
async function batchRelease({
  candidates,
  context,
  releaseNumber,
}: {
  candidates: readonly string[];
  context: readonly string[];
  releaseNumber: number;
}) {
  const files = await releasedRecordFiles([...candidates, ...context]);
  expect(files).toHaveLength(candidates.length + context.length);
  const tree = await materializePinnedTree(files);
  try {
    const artifact = await importCatalog({
      ...tree,
      remaps,
      curation: reviewedCuration,
      candidateKeys: [...candidates],
      wholeCorpus: false,
    });
    const release = await createCatalogRelease({
      artifact,
      attribution: committedRegisterAdmission(),
      legalResources,
      releaseNumber,
      compatibility: catalogRuntimeCompatibility,
      inputValues: {
        remaps,
        curation: reviewedCuration,
        localData: [],
        parsers: `isolated-spells-${releaseNumber}-proof`,
        sanitizers: `isolated-spells-${releaseNumber}-proof`,
        ruleResources: [],
        upstreamVerification: { status: 'unverified' },
      },
    });
    return { artifact, release };
  } finally {
    await tree.dispose();
  }
}

/**
 * The release context: what each old release test's batch tree held besides
 * its candidates, by key, so that the release imports what the old one did.
 * Besides the 28 spellcasting classes (the Spells' class levels and their
 * bindings resolve against them), each list's records are the batch's other
 * roots (each a Spell of the batch the old tree held; no candidate) and the
 * linked bodies (each a record a root's body links, which the old tree held
 * for its bindings and content closure).
 */
const release544Roots = [
  'pf1/wplgawb6aznjx7se', // Wail of the Banshee
  'pf1/wpzaw4xqa0tab7w0', // Saving Finale
  'pf1/wqpl7isf6ejukk7k', // Keep Watch
  'pf1/wqvy12w1xgk6l9b0', // Overland Flight
  'pf1/wr96kbh0sqxecx63', // Disrupting Weapon
  'pf1/wr9t8oyqfq9qjpvb', // Alluring Spores
  'pf1/wralcmyi4tdcai24', // Black Tentacles
  'pf1/wrh3m8ad4l8sbisc', // Deflect Blame
  'pf1/wsbgsmz8ebz1klbu', // Wall of Silver
  'pf1/wsbkqtbvovp47kzi', // Hunger for Flesh, Mass
  'pf1/wszbpzlzb0j14nic', // Strip Scales
  'pf1/wtw123wqg2eej75w', // Psychic Crush IV
  'pf1/wu4y1ilg6iq28cr6', // Interposing Hand
  'pf1/wueg9fxln3z761m1', // Epidemic
  'pf1/wuispaydz8jvw3io', // Echolocation
  'pf1/wuxy7y7voivz3gza', // Acidic Spray
  'pf1/wvpa1pt2gyh75g3x', // Calcific Touch
  'pf1/wvvk67okw1sueisy', // Pressure Adaptation
  'pf1/ww3w1e0ul2m0h9w5', // Rock Whip
  'pf1/ww7clmxes9m1t3w9', // Forest Friend
  'pf1/wy84mxf4hgqilrsr', // Greater Reversion
  'pf1/wy8c3at9nrhjfavm', // Simulacrum, Lesser
  'pf1/wyyqladj16hv7nny', // Prediction of Failure
  'pf1/wzcFH0zkQohrDDGh', // Flesh to Ooze
  'pf1/wzv7btl0r3l2nzmm', // Spider Climb, Communal
  'pf1/x23pz2agjub1eh89', // Make Whole
  'pf1/x2djoiwxmgh23slx', // Energy Siege Shot
  'pf1/x2j14gyvqbpmwrqb', // Enticing Adulation
  'pf1/x3t6kiraduh9y4oh', // Earth Tremor
  'pf1/x517qpo0blnlf5b6', // Intellect Fortress III
  'pf1/x5hunybxpzhd3gcm', // Obscure Object
  'pf1/x619lrcykmmwts0f', // Find the Path
  'pf1/x6jifucvoih1b7sz', // Sonic Thrust
  'pf1/x6wfvbtl78bcff4u', // Endure Elements, Communal
  'pf1/x6y3kyvxf8s31jhy', // Summon Nature's Ally IX
  'pf1/x7neaumayfuaxhv8', // Polymorph Familiar
  'pf1/x7s3dtr4wxaknadz', // Cleromancy
  'pf1/x9vmgwv0cumqzqqm', // Ego Whip III
  'pf1/xX5Xwkv4hrdbRZV3', // Sand Whirlwind
  'pf1/xa2zt0mep8jb5e59', // Thunderous Footfalls
  'pf1/xa4xvoswgiq54zzn', // Arcane Cannon
  'pf1/xag021fsy3j4cxi5', // Arboreal Hammer
  'pf1/xbdoazxgrpmiydst', // False Resurrection, Greater
  'pf1/xblmnw0r70sq8n86', // Dousing Rain
  'pf1/xbugxupato83gxs7', // Miserable Pity
  'pf1/xcjp1creu2nn3vjj', // Life Conduit
  'pf1/xco22162bwgxn7pj', // True Strike
  'pf1/xd2qwtfqojajmk6e', // Grand Destiny
  'pf1/xe1jqcbbal7w929x', // Sawtooth Terrain
  'pf1/xecQYkxKAN25Nk5r', // Summon Ship
  'pf1/xeewy48u4zmoec3i', // Expeditious Construction
  'pf1/xfks1h6x8ds8vdtn', // Batrachian Surge
  'pf1/xgttttgmjbb7hjij', // Amnesia
  'pf1/xgv1e2ayf1e0br9j', // Dispel Good
  'pf1/xhd6734dulevnwef', // Wind Wall
  'pf1/xhzme0v6tjq95fg6', // Meteor Swarm
  'pf1/xi1uouy7qlpfaqlr', // Purify Food and Drink
  'pf1/xjv9gmx42uqn7d85', // Firestream
  'pf1/xlch97n99ea0pog6', // Cat's Grace, Mass
  'pf1/xllxylvvqr82o2d5', // Detect Thoughts
  'pf1/xlzqpkl8fpm3sn4u', // Euphoric Tranquility
  'pf1/xmacjpo6tgm1xhnv', // Ironwood
  'pf1/xmkvpl56appk20cl', // Trap the Soul
  'pf1/xmw9a4h8bgvlx0ub', // Gusting Sphere
  'pf1/xnaypubwvslrof5d', // Ride the Lightning
  'pf1/xo5yzqobt2ozkyn6', // Familiar Figment
  'pf1/xoc3vhg3btmfjauq', // Cure Light Wounds
  'pf1/xooxcffqnx8rbgf7', // Infuse Self
  'pf1/xpbgovfguxskvniy', // Reduce Animal
  'pf1/xpfmcjqlxykunv69', // Empathy Conduit
  'pf1/xpmhu8rj7gbjns84', // Veil of Positive Energy
  'pf1/xpwa181h8eghfew2', // Monstrous Physique II
  'pf1/xqij3sw3189p2ehl', // Suppressing Stone
  'pf1/xr34rqguk8zpflhc', // Planetary Adaptation, Mass
  'pf1/xrolhxi6j3oksz0s', // Symbol of Debauchery
  'pf1/xsabwpuqlc8li9fu', // Web Bolt
  'pf1/xsecnbuvc3rbrefu', // Invisibility Purge
  'pf1/xskplzbnmivk1nnl', // Follow Aura
  'pf1/xuuzj9lr2xbwaim4', // Overwhelming Presence
  'pf1/xvgulhq46anyy9j1', // Familiar Double
  'pf1/xvvbh893jdcjz7x3', // Phantasmal Reminder
  'pf1/xwudq0udiudu4v8g', // Compassionate Ally
  'pf1/xxaycxbdsmalf5ov', // Shades
  'pf1/xxodhj1jhv51njjq', // Channel the Gift
  'pf1/xxtxuzcx83mazik7', // Inflict Moderate Wounds
  'pf1/xy93xzhyd1ikts79', // Unholy Ward
  'pf1/xz8qrgucx8r9c6z2', // Screech
  'pf1/xzdbl5iepaer8t6u', // Vermicious Assumption
  'pf1/y02t95jfxtd6tewe', // Gallant Inspiration
  'pf1/y0cej7e2sp815q7l', // Blood Blaze
  'pf1/y11razkerweu0z4z', // Restore Corpse
  'pf1/y1hge1ie9tozyd7v', // Thanatotic Fury
  'pf1/y1mplbqkgu5v11xg', // Old Salt's Curse
  'pf1/y2byo50vj2hrltl4', // Hungry Earth
  'pf1/y2uhoqr4itdbw5g4', // Shield of Faith
  'pf1/y3hqzfv3busmvhlc', // Nine Lives
] as const;
const release544Linked = [
  'pf1/7d6sv5ecvi7kho3m', // Fly
  'pf1/fb38vn4hm4rur6gm', // Wall of Force
  'pf1/lvp3fa556jb5kusd', // Hunger for Flesh
  'pf1/199pl2cgawz38smh', // Psychic Crush I
  'pf1/ppeb97nxg1rmdpme', // Contagion
  'pf1/jcr72piqo6g549e1', // Slow
  'pf1/bvsi2gzhq49mmt2f', // Simulacrum
  'pf1/t8ei2mrmqg7252vw', // Baleful Polymorph
  'pf1/3mfmhx8avu7h3iom', // Spider Climb
  'pf1/24zg8a05hqum3e6j', // Mending
  'pf1/8x0y3dyxmvdku35p', // Intellect Fortress II
  'pf1/twthnjx7cnvfzez2', // Intellect Fortress I
  'pf1/3lfx1ccxo2hdqrf3', // Telekinesis
  'pf1/pau0ejk30fs1eebl', // Endure Elements
  'pf1/0jwi6xovzukorxok', // Summon Nature's Ally I
  'pf1/tjdfluulncmqacc3', // Beast Shape I
  'pf1/774kmgcb7ygviht0', // Beast Shape II
  'pf1/w88ddxpu89qcr5c0', // Beast Shape III
  'pf1/br37848gchetel0q', // Beast Shape IV
  'pf1/z6xg1ckozmmx2s3q', // Ego Whip I
  'pf1/338vg8knwliacgbi', // False Resurrection
  'pf1/mxqi375ya2rka7cp', // True Resurrection
  'pf1/thh46ghi51lrl3cl', // Resurrection
  'pf1/4mw83czf7b62rar3', // Possession
  'pf1/c5anior2ysy6s2xy', // Raise Dead
  'pf1/yk5bgi6j9kbtigof', // Sanctuary
  'pf1/sg3eq6xpsum65fgm', // Dispel Evil
  'pf1/ns8jbp0ilbvbvuif', // Cat's Grace
  'pf1/2y9e1l6zso9tdg0a', // Reduce Person
  'pf1/m0q7u2z421ja82oz', // Monstrous Physique I
  'pf1/ewfehtcszgqok4d7', // Planetary Adaptation
  'pf1/evoz9r9n186nsjf0', // Planar Adaptation
  'pf1/g0x2fnktg1553wv1', // Symbol of Death
  'pf1/j9qpy0d585f8lpm4', // Web
  'pf1/0w3hvcp3gb2bhtv5', // Project Image
  'pf1/ed7fvzc2p4m6n7a2', // Shadow Conjuration
  'pf1/qooag8g9dxck4lik', // Inflict Light Wounds
] as const;
const release546Roots = [
  'pf1/zhrtqfnnsm9kwfiu', // Spiral Descent
  'pf1/zi1fpl4essgw5bbc', // Divine Vessel
  'pf1/zijz3jxq5xauhpd0', // Nature's Exile
  'pf1/zix20v5yxbiqyzcx', // Binding Earth, Mass
  'pf1/zk334ykycwiwb0gn', // Synesthesia
  'pf1/zk8l7i27fhfic3c1', // Astral Projection, Lesser
  'pf1/zkvylzsupqboef0z', // Hide from Animals
  'pf1/zlff9cmygw2tf3jo', // True Prognostication
  'pf1/zlo02mawsd5q1o8f', // Sculpt Sound
  'pf1/zmov0qwirfkkpnna', // Sign of Wrath
  'pf1/zms7u0g03ogxrvi3', // Sift
  'pf1/zo78sdakjwa65431', // Wall of Clockwork
  'pf1/zonwg3yt8pswj03y', // Repel Vermin
  'pf1/zotzaxjui2u1y3zb', // Blood Crow Strike
  'pf1/zpav8ywcqwkcuojw', // Consecrate
  'pf1/zpwd0f19q1lm04p3', // Phantom Steed
  'pf1/zq7xi7l5vgpqu7rt', // Magic Weapon, Greater
  'pf1/zqde5f3fxhad7ub4', // Lightning Lash
  'pf1/zqj5qzyl46af27v0', // Suggestion
  'pf1/zqs71gxt1hxstebf', // Bleed Glory
  'pf1/zqxepdoycyr9h8pm', // Shadow Transmutation, Greater
  'pf1/zrg6zgoc5l2zjo5k', // Siphon Might
  'pf1/zrwk56c6gl27zwfx', // Life Pact
  'pf1/zsgvcqslkbdtudpp', // Signifer's Rally
  'pf1/zsz4gewjgec5p6pi', // Hold Fey
  'pf1/zt7cje76dck9hwp9', // Crushing Despair
  'pf1/ztg59cklsxxtuodl', // Shroud of Innocuity
  'pf1/zth9v0zt54r6yad4', // Magic Boulder
  'pf1/zujht80bgjdk9cyb', // Align Weapon
  'pf1/zunl3gkgtgatogjp', // Sundering Shards
  'pf1/zuqlok69lapqc6lg', // Telepathic Bond
  'pf1/zus1nsp7k2nvol9t', // Vomit Swarm
  'pf1/zy57obfx0z741g3o', // Storm Sight
  'pf1/zyfm6dq35i4hip4u', // Hypnotic Pattern
  'pf1/zymaptg3vmnvfvxl', // Dancing Lights
  'pf1/zyzlq7sbjvozd6mb', // Curse of the Outcast
] as const;
const release546Linked = [
  'pf1/i616z7l5a9omg68k', // Spiral Ascent
  'pf1/fc7glgr01tgej071', // Binding Earth
  'pf1/lnahlmp5mih2ongh', // Astral Projection
  'pf1/pwueht12qqo0268e', // Divination
  'pf1/g2obld7y0lpyztes', // Water Walk
  'pf1/e4v1uv8hexeu9sxj', // Air Walk
  'pf1/cvv6oimqks9n62vy', // Magic Weapon
  'pf1/gmugktarbieojt59', // Flame Strike
  'pf1/iv56csqwu1no7ht8', // Shadow Transmutation
  'pf1/t44p3oeq43jwcgwg', // Polymorph, Greater
  'pf1/d40ia71c2eljm91k', // Polymorph
  'pf1/br37848gchetel0q', // Beast Shape IV
  'pf1/hd32fuc6e7j4isbn', // Elemental Body III
  'pf1/kouqz0pm1xl8xilm', // Alter Self
  'pf1/ik4riccm7tozdwox', // Plant Shape II
  'pf1/iqcjiyi9leldfzxt', // Form of the Dragon I
  'pf1/w88ddxpu89qcr5c0', // Beast Shape III
  'pf1/774kmgcb7ygviht0', // Beast Shape II
  'pf1/tjdfluulncmqacc3', // Beast Shape I
  'pf1/yldjnorgbx4jsldz', // Elemental Body II
  'pf1/pawbnw1nm4f0b98e', // Elemental Body I
  'pf1/y653mq8kmma3kg3w', // Plant Shape I
  'pf1/ptqu8gtrujxsvwy1', // Teleport
  'pf1/78kwl5t99j9e8tzh', // Hold Person
  'pf1/fv9mgob508qv99zz', // Magic Stone
] as const;

const FIRE_BREATH = 'pf1/wt8fih9q3once7vr';
const INVISIBILITY_SPHERE = 'pf1/wy9knmff355kb7iv';
const DEJA_VU = 'pf1/x3futhgfkrz9ybmq';
const TRANSMUTE_POTION_TO_POISON = 'pf1/xrh33cwr9hrvda6l';
/** Invisibility, which Invisibility Sphere's body links. */
const INVISIBILITY = 'pf1/oylikodnyku2zewu';
const DETECT_METAL = 'pf1/zkfm7fvyk5vka06y';
const TACTICAL_ACUMEN = 'pf1/zp2xsm4fdwfbw55k';

test('public legal readback preserves an isolated transported release that publishes the five Spells the register admits (spells-544)', async () => {
  // #544: Fire Breath, Invisibility Sphere (which links Invisibility), Deja
  // Vu and Transmute Potion to Poison; the register admits all five on their
  // books (captured at c361898a, pbl-attribution-readers/probe-part2/spells-544.json).
  const candidates = [
    FIRE_BREATH,
    INVISIBILITY_SPHERE,
    DEJA_VU,
    TRANSMUTE_POTION_TO_POISON,
    INVISIBILITY,
  ];
  expect(candidates).toHaveLength(5);
  // The rest of the batch tree the old test imported, as context.
  const context = [
    ...Object.values(spellcastingClasses),
    ...release544Roots,
    ...release544Linked,
  ];
  expect(context).toHaveLength(161);
  const { artifact, release } = await batchRelease({
    candidates,
    context,
    releaseNumber: 544,
  });
  expect(artifact.catalog.entries.map((row) => row.name).sort()).toEqual([
    'Deja Vu',
    'Fire Breath',
    'Invisibility',
    'Invisibility Sphere',
    'Transmute Potion to Poison',
  ]);
  const registerClasses = registerClassesOf(artifact);
  expect(
    Object.fromEntries(
      candidates.map((key) => [key, registerClasses.get(key)]),
    ),
  ).toEqual({
    [FIRE_BREATH]: { class: 'admitted', missingNotices: [] },
    [INVISIBILITY_SPHERE]: { class: 'admitted', missingNotices: [] },
    [DEJA_VU]: { class: 'admitted', missingNotices: [] },
    [TRANSMUTE_POTION_TO_POISON]: { class: 'admitted', missingNotices: [] },
    [INVISIBILITY]: { class: 'admitted', missingNotices: [] },
  });
  const { transported, legal } = await stageAndReadLegal(release, 544);
  // In the order the release emits them.
  expect(
    transported.batches
      .flat()
      .filter((row) => row.kind === 'definition')
      .map((row) => row.key),
  ).toEqual([
    INVISIBILITY,
    FIRE_BREATH,
    INVISIBILITY_SPHERE,
    DEJA_VU,
    TRANSMUTE_POTION_TO_POISON,
  ]);
  expect(
    transported.batches
      .flat()
      .find((row) => row.kind === 'report' && row.key === 'holds')?.payload,
  ).toMatchObject({ held: 0 });
  // The five Spells' notices, Invisibility's as the gate resolves them
  // (PZO9421 through its checked #716 confirmation, among them).
  expect(legal.requiredNotices).toEqual([
    'CRB',
    'PZO1110',
    'PZO1115',
    'PZO1117',
    'PZO1131',
    'PZO1132',
    'pcgen:PZO9421',
    'pf1-content/notice/b8c8e89a2b3e258472990a8cfbda86602b9bb10fa4e96a7c4ba97e30b970aa3c',
  ]);
  const page = buildLegalPageData(legal);
  const expected = buildLegalPageData({
    registry: section15Registry,
    resources: legalResources,
    requiredNotices: legal.requiredNotices,
    permanentNoticeSuperset: legalResources.permanentNoticeSuperset,
  });
  expect(computeFingerprint(page)).toBe(computeFingerprint(expected));
  expect(page.outstandingNotices).toEqual([]);
}, 90_000);

// The one full registry and chunk transport boundary for the later spell
// batches: the complete registry and resources through serialization, a
// null comparison base, staging, finalization, fixture-only activation and
// legal readback, with two Spells as the only candidates, both of which the
// register admits (captured at c361898a,
// pbl-attribution-readers/probe-part2/spells-546.json).
test('public legal readback preserves an isolated transported release that publishes the two Spells the register admits (spells-546)', async () => {
  const candidates = [DETECT_METAL, TACTICAL_ACUMEN];
  expect(candidates).toHaveLength(2);
  // The rest of the batch tree the old test imported, as context.
  const context = [
    ...Object.values(spellcastingClasses),
    ...release546Roots,
    ...release546Linked,
  ];
  expect(context).toHaveLength(89);
  const { artifact, release } = await batchRelease({
    candidates,
    context,
    releaseNumber: 546,
  });
  expect(artifact.catalog.entries.map((row) => row.name).sort()).toEqual([
    'Detect Metal',
    'Tactical Acumen',
  ]);
  const registerClasses = registerClassesOf(artifact);
  expect(
    Object.fromEntries(
      candidates.map((key) => [key, registerClasses.get(key)]),
    ),
  ).toEqual({
    [DETECT_METAL]: { class: 'admitted', missingNotices: [] },
    [TACTICAL_ACUMEN]: { class: 'admitted', missingNotices: [] },
  });
  const { transported, legal } = await stageAndReadLegal(release, 546);
  // In the order the release emits them.
  expect(
    transported.batches
      .flat()
      .filter((row) => row.kind === 'definition')
      .map((row) => row.key),
  ).toEqual([DETECT_METAL, TACTICAL_ACUMEN]);
  expect(
    transported.batches
      .flat()
      .find((row) => row.kind === 'report' && row.key === 'holds')?.payload,
  ).toMatchObject({ held: 0 });
  expect(legal.requiredNotices).toEqual([
    'CRB',
    'PZO1110',
    'PZO1118',
    'PZO1131',
    'pcgen:PZO9448',
    'pf1-content/notice/cd234a9e5aec6d8e1230bd493d64ae65b4b56dd6b3b116d777dadc7619275240',
  ]);
  const page = buildLegalPageData(legal);
  const expected = buildLegalPageData({
    registry: section15Registry,
    resources: legalResources,
    requiredNotices: legal.requiredNotices,
    permanentNoticeSuperset: legalResources.permanentNoticeSuperset,
  });
  expect(computeFingerprint(page)).toBe(computeFingerprint(expected));
  expect(page.outstandingNotices).toEqual([]);
}, 90_000);
