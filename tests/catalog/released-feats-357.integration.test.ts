/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// pbl-released-feats-4 (PRD #251): the feat batches' integration tests
// (feats357 to feats366), on entries imported from the pinned store, in two
// tables.
//
// The sheet rows install imported feat definitions (featDefinition, the
// `situation` shape of the batch adapters feats-357 to feats-366, with
// feats-355's for Skill Focus (Climb)) on a Character of an isolated campaign
// of a fresh Convex test database, with the shared setup of
// released-feat-integration.ts, and run their batch test's steps against the
// saved sheet, with the arguments that test sent: selecting the first feat,
// where the batch test did a catalog copy of it beside it, switched off, the
// first switched off where the test did, replacing the selection's feat with
// a second and a third (and, for feats357 and feats360, with the admitted
// Skill Focus of an earlier batch), and each total as a literal; the client
// preview's derived statistics against the saved sheet's where the batch test
// compared them (before the second feat's replacement is saved, too). Each
// inserted definition's rule-bearing fields are pinned as literals
// (`expectPinned`) beside the round-trip assertions, and each row ends with
// its test's refusals, with its arguments and their messages. The
// classes of the inserted feats are the release gate's class of each in
// released-feats-357.test.ts (its gate table).
//
// The release rows are the batch tests' release round trips (feats358,
// feats359 and feats361 to feats366). Each old test built its release from
// the batch review's candidates and one control. A row names those same
// feats (`feats`), each through its batch's name-checked lookup. Their store
// records are materialised with the files' SHA-256 digests the old tests
// passed (as literals), imported with the reviewed curation, built into a
// Catalog Release on the committed notice register, serialized, prepared batch by batch
// in the test database, activated by a fixture-only control there and read
// back as public legal inputs and the legal page.
import { makeFunctionReference } from 'convex/server';
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';
import { api, internal } from '../../convex/_generated/api';
import schema from '../../convex/schema';
import { computeFingerprint } from '../../scripts/catalog/admission';
import { importCatalog } from '../../scripts/catalog/import';
import {
  createCatalogRelease,
  serializeCatalogRelease,
} from '../../scripts/catalog/release';
import remaps from '../../scripts/catalog/reviewed-remaps.json';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import { calculateCharacterSheetPreview } from '../../src/components/character-sheet/calculate-character-sheet-preview';
import { buildLegalPageData } from '../../src/lib/catalog/legal-page-data';
import { releaseLegalInputsSchema } from '../../src/lib/catalog/release-legal-inputs';
import { validateCatalogReleaseArtifact } from '../../src/lib/catalog/release-schema';
import type { CatalogReleaseStatus } from '../../src/lib/catalog/release-validators';
import { legalResources } from '../../src/lib/catalog/legal-resources-data';
import { catalogRuntimeCompatibility } from '../../src/lib/catalog/runtime-compatibility';
import { section15Registry } from '../../src/lib/catalog/section15-registry-data';
import { materializePinnedTree } from './pinned-sources';
import { committedRegisterAdmission } from './released-admission';
import { importReleasedEntries, releasedRecordFiles } from './released-entries';
import { featBatchKeys, type FeatBatch } from './released-feat-keys';
import {
  localAt,
  pinnedFieldsCheck,
  replaceFeat,
  setUp,
  type FeatRow,
  type Setup,
} from './released-feat-integration';
import { featBatch, type FeatDefinition } from './released-feat-sheet';

// One import for every row: the ten batches' keys, their references
// included, and feats-355's, whose Skill Focus (Climb) the feats357 row
// installs as its batch test did. Each release row imports its own feats
// again, as its batch test did, because a release is built from every entry
// of the artifact it is given.
const { entries } = await importReleasedEntries(
  featBatchKeys([
    'feats-355',
    'feats-357',
    'feats-358',
    'feats-359',
    'feats-360',
    'feats-361',
    'feats-362',
    'feats-363',
    'feats-364',
    'feats-365',
    'feats-366',
  ]),
);

/**
 * The rule-bearing fields of each inserted definition, as literals captured
 * from the committed batch previews through `featDefinition`: its Modifiers
 * with their conditions (a Situation), its Situational Notes with their
 * Situations but not their text, its prerequisites and its slot grants.
 * Incidental fields (rule identity, sources and pages, prerequisite text,
 * description, feat types) are left to the catalog digest. The batch tests
 * compared the saved and listed definitions with one built from the batch's
 * committed preview; a round-trip assertion here compares with the inserted
 * definition, so these pins keep a wrongly imported rule failing.
 */
const pinnedFields = {
  Swamper: {
    modifiers: [
      {
        target: 'skill.clm',
        bonusType: 'untyped',
        value: 2,
      },
      {
        target: 'skill.swm',
        bonusType: 'untyped',
        value: 2,
      },
      {
        target: 'skill.acr',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local:
              'Acrobatics checks to maintain your balance when moving across a slippery surface',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked: 'Favored terrain (swamp) class feature',
        kind: 'unchecked',
      },
    ],
  },
  'Shielded Caster': {
    modifiers: [
      {
        target: 'concentration',
        bonusType: 'competence',
        value: 4,
        condition: {
          situation: {
            local:
              'Shielded Caster: adjacent to an ally who also has this feat',
          },
        },
      },
      {
        target: 'concentration',
        bonusType: 'competence',
        value: 1,
        condition: {
          situation: {
            local:
              'Shielded Caster: adjacent ally with this feat wields a buckler or light shield',
          },
        },
        stacksWithinEntry: true,
      },
      {
        target: 'concentration',
        bonusType: 'competence',
        value: 2,
        condition: {
          situation: {
            local:
              'Shielded Caster: adjacent ally with this feat wields a heavy or tower shield',
          },
        },
        stacksWithinEntry: true,
      },
    ],
    situationalNotes: [{}],
  },
  'Esoteric Abjuration': {
    modifiers: [],
    situationalNotes: [{}],
  },
  'Skill Focus (Climb)': {
    modifiers: [
      {
        target: 'skill.clm',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.clm / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  'Skill Focus (Perform)': {
    modifiers: [
      {
        target: 'skill.prf',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.prf / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  'Echoes of Stone': {
    modifiers: [
      {
        target: 'skill.per',
        bonusType: 'racial',
        value: 4,
        condition: {
          situation: {
            local: 'Perception checks underground',
          },
        },
      },
      {
        target: 'skill.sur',
        bonusType: 'racial',
        value: 4,
        condition: {
          situation: {
            local:
              'Survival checks to avoid becoming lost in caverns and rocky areas',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        race: ['pf1/4qEXPDlfIj1cIvCe'],
        kind: 'race',
      },
    ],
  },
  'Persuasive (Mythic)': {
    modifiers: [
      {
        target: 'skill.dip',
        bonusType: 'untyped',
        value: 2,
      },
      {
        target: 'skill.int',
        bonusType: 'untyped',
        value: 2,
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        feat: 'pf1/L10V7jTzmMYz62zz',
        kind: 'feat',
      },
    ],
  },
  'Skill Focus (Profession)': {
    modifiers: [
      {
        target: 'skill.pro',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.pro / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  'Possessed Hand': {
    modifiers: [
      {
        target: 'concentration',
        bonusType: 'untyped',
        value: -2,
      },
      {
        target: 'attack',
        bonusType: 'insight',
        value: 1,
        condition: {
          situation: {
            local:
              'attacks with your possessed hand using a one-handed weapon, light weapon, unarmed strike, or natural attack',
          },
        },
      },
      {
        target: 'damage',
        bonusType: 'insight',
        value: 1,
        condition: {
          situation: {
            local:
              'attacks with your possessed hand using a one-handed weapon, light weapon, unarmed strike, or natural attack',
          },
        },
      },
      {
        target: 'skill.dev',
        bonusType: 'insight',
        value: 1,
      },
      {
        target: 'skill.slt',
        bonusType: 'insight',
        value: 1,
      },
    ],
    situationalNotes: [{}],
  },
  "Eagle's Resolve": {
    modifiers: [
      {
        target: 'saves',
        bonusType: 'untyped',
        value: 1,
        condition: {
          situation: 'mindAffecting',
        },
      },
      {
        target: 'attack',
        bonusType: 'morale',
        value: 2,
        condition: {
          situation: {
            local:
              'against the source of a mind-affecting effect whose saving throw you just succeeded at, for the rounds this feat gives',
          },
        },
      },
      {
        target: 'damage',
        bonusType: 'morale',
        value: 2,
        condition: {
          situation: {
            local:
              'against the source of a mind-affecting effect whose saving throw you just succeeded at, for the rounds this feat gives',
          },
        },
      },
      {
        target: 'saves',
        bonusType: 'morale',
        value: 2,
        condition: {
          situation: {
            local:
              'against the source of a mind-affecting effect whose saving throw you just succeeded at, for the rounds this feat gives',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        feat: 'pf1/iAbIGhm7T2OK9Brt',
        kind: 'feat',
      },
    ],
  },
  'Sure and Fleet': {
    modifiers: [
      {
        target: 'skill.acr',
        bonusType: 'racial',
        value: 2,
      },
      {
        target: 'skill.clm',
        bonusType: 'racial',
        value: 2,
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked: 'Fleet of foot racial trait',
        kind: 'unchecked',
      },
      {
        race: ['pf1/Hf31mrYb3uucNyLO'],
        kind: 'race',
      },
    ],
  },
  'Jungle Survivalist': {
    modifiers: [
      {
        target: 'saves',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: 'poison',
        },
      },
      {
        target: 'saves',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'against diseases',
          },
        },
      },
      {
        target: 'saves',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local:
              'against the distraction ability of creatures with the swarm subtype',
          },
        },
      },
      {
        target: 'skill.acr',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'Acrobatics and Climb checks when climbing trees',
          },
        },
      },
      {
        target: 'skill.clm',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'Acrobatics and Climb checks when climbing trees',
          },
        },
      },
      {
        target: 'skill.per',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local:
              'Perception checks against creatures that gain a racial bonus on Stealth checks in vegetation',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked: 'Favored terrain ( jungle) class feature',
        kind: 'unchecked',
      },
    ],
  },
  'Champion of Righteousness': {
    modifiers: [
      {
        target: 'damage',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local:
              'weapon damage rolls against creatures that are chaotic or evil but not both',
          },
        },
      },
      {
        target: 'damage',
        bonusType: 'untyped',
        value: 4,
        condition: {
          situation: {
            local:
              'weapon damage rolls against creatures that are both chaotic and evil',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked: '10 Hit Dice',
        kind: 'unchecked',
      },
      {
        alignment: ['LG'],
        kind: 'alignment',
      },
    ],
  },
  'Skill Focus (Craft)': {
    modifiers: [
      {
        target: 'skill.crf',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.crf / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  'Deft Hands (Mythic)': {
    modifiers: [
      {
        target: 'skill.dev',
        bonusType: 'untyped',
        value: 2,
      },
      {
        target: 'skill.slt',
        bonusType: 'untyped',
        value: 2,
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        feat: 'pf1/SMyexRzOm5PfjT5I',
        kind: 'feat',
      },
    ],
  },
  'Relic Familiarity': {
    modifiers: [
      {
        target: 'skill.apr',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: "Appraise checks to determine an item's value",
          },
        },
      },
      {
        target: 'skill.spl',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: 'identifyMagicItems',
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        race: ['pf1/4i8qiF2QnGnPOyKC'],
        kind: 'race',
      },
    ],
  },
  'Skill Focus (Disguise)': {
    modifiers: [
      {
        target: 'skill.dis',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.dis / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  'Uncanny Alertness': {
    modifiers: [
      {
        target: 'skill.per',
        bonusType: 'untyped',
        value: 1,
      },
      {
        target: 'skill.sen',
        bonusType: 'untyped',
        value: 1,
      },
      {
        target: 'saves',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'saving throws against sleep and charm effects',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        feat: 'pf1/Q1cY8r0Pvb66pMG0',
        kind: 'feat',
      },
    ],
  },
  Stoic: {
    modifiers: [
      {
        target: 'saves',
        bonusType: 'untyped',
        value: 1,
        condition: {
          situation: 'fear',
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        feat: 'pf1/iAbIGhm7T2OK9Brt',
        kind: 'feat',
      },
    ],
  },
  'Skill Focus (Use Magic Device)': {
    modifiers: [
      {
        target: 'skill.umd',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.umd / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  "Lamashtu's Mark": {
    modifiers: [
      {
        target: 'skill.int',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: "while Lamashtu's Mark is visible",
          },
        },
      },
      {
        target: 'skill.dip',
        bonusType: 'untyped',
        value: -2,
        condition: {
          situation: {
            local: "while Lamashtu's Mark is visible",
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        ability: 'constitution',
        min: 13,
        kind: 'ability',
      },
      {
        unchecked: 'Lamashtu as patron deity',
        kind: 'unchecked',
      },
    ],
  },
  'Kyton Shield': {
    modifiers: [
      {
        target: 'ac.shield',
        bonusType: 'shield',
        value: 1,
        condition: {
          situation: {
            local: 'while using Kyton Style and wielding a spiked chain',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        ability: 'wisdom',
        min: 15,
        kind: 'ability',
      },
      {
        proficiency: {
          baseType: 'spiked chain',
        },
        kind: 'proficiency',
      },
      {
        feat: 'pf1-content/28CQTNWzgU6fLLoM',
        kind: 'feat',
      },
      {
        bab: 5,
        kind: 'bab',
      },
      {
        skillRanks: 'skill.kpl',
        min: 3,
        kind: 'skillRanks',
      },
      {
        unchecked: 'ki pool class feature',
        kind: 'unchecked',
      },
    ],
  },
  'Skill Focus (Escape Artist)': {
    modifiers: [
      {
        target: 'skill.esc',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.esc / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  'Nightmare Scars': {
    modifiers: [
      {
        target: 'skill.dip',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local:
              'to affect the attitude of magical beasts, monstrous humanoids or worshipers of Lamashtu',
          },
        },
      },
      {
        target: 'skill.han',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local:
              'to affect the attitude of magical beasts, monstrous humanoids or worshipers of Lamashtu',
          },
        },
      },
      {
        target: 'skill.dip',
        bonusType: 'untyped',
        value: -2,
        condition: {
          situation: {
            local: 'to affect the attitude of any other creature',
          },
        },
      },
      {
        target: 'skill.han',
        bonusType: 'untyped',
        value: -2,
        condition: {
          situation: {
            local: 'to affect the attitude of any other creature',
          },
        },
      },
      {
        target: 'skill.int',
        bonusType: 'untyped',
        value: 2,
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked: 'Worshiper of Lamashtu',
        kind: 'unchecked',
      },
    ],
  },
  'Sympathetic Rage': {
    modifiers: [
      {
        target: 'ability.str',
        bonusType: 'morale',
        value: 2,
        condition: {
          situation: {
            local: 'while in a sympathetic rage',
          },
        },
      },
      {
        target: 'ability.con',
        bonusType: 'morale',
        value: 2,
        condition: {
          situation: {
            local: 'while in a sympathetic rage',
          },
        },
      },
      {
        target: 'save.will',
        bonusType: 'morale',
        value: 2,
        condition: {
          situation: {
            local: 'while in a sympathetic rage',
          },
        },
      },
      {
        target: 'ac',
        bonusType: 'untyped',
        value: -2,
        condition: {
          situation: {
            local: 'while in a sympathetic rage',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        anyOf: [
          {
            race: ['pf1/dCAXgdA6Db1Z3ccz'],
            kind: 'race',
          },
          {
            race: ['pf1/JOuAdPAOTat7d5v6'],
            kind: 'race',
          },
        ],
      },
      {
        unchecked: 'nonlawful',
        kind: 'unchecked',
      },
    ],
  },
  'Skill Focus (Acrobatics)': {
    modifiers: [
      {
        target: 'skill.acr',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.acr / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  'No Name': {
    modifiers: [
      {
        target: 'skill.blf',
        bonusType: 'untyped',
        value: 2,
      },
      {
        target: 'skill.dis',
        bonusType: 'untyped',
        value: 10,
        condition: {
          situation: {
            local:
              'for 10 minutes per gunslinger level (minimum 10 minutes) after spending 1 grit point',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked: 'Grit class feature or Amateur Gunslinger feat',
        kind: 'unchecked',
      },
      {
        skillRanks: 'skill.blf',
        min: 4,
        kind: 'skillRanks',
      },
    ],
  },
  'Tengu Raven Form': {
    modifiers: [
      {
        target: 'ability.str',
        bonusType: 'size',
        value: 4,
        condition: {
          situation: {
            local: 'in raven form',
          },
        },
      },
      {
        target: 'ability.dex',
        bonusType: 'untyped',
        value: -2,
        condition: {
          situation: {
            local: 'in raven form',
          },
        },
      },
      {
        target: 'ac.natural',
        bonusType: 'naturalArmor',
        value: 4,
        condition: {
          situation: {
            local: 'in raven form',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        feat: 'pf1-content/qFce4BDmGzgpzRZ6',
        kind: 'feat',
      },
      {
        characterLevel: 7,
        kind: 'characterLevel',
      },
      {
        race: ['pf1/yAS41rHv0WzDmuRm'],
        kind: 'race',
      },
    ],
  },
  'Skill Focus (Sleight of Hand)': {
    modifiers: [
      {
        target: 'skill.slt',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.slt / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  'Storm Survivor': {
    modifiers: [
      {
        target: 'skill.per',
        bonusType: 'circumstance',
        value: 2,
        condition: {
          situation: {
            local: 'in a storm, with fewer than 10 Perception ranks',
          },
        },
      },
      {
        target: 'skill.per',
        bonusType: 'circumstance',
        value: 4,
        condition: {
          situation: {
            local: 'in a storm, with at least 10 Perception ranks',
          },
        },
      },
      {
        target: 'skill.sur',
        bonusType: 'circumstance',
        value: 2,
        condition: {
          situation: {
            local: 'in a storm, with fewer than 10 Survival ranks',
          },
        },
      },
      {
        target: 'skill.sur',
        bonusType: 'circumstance',
        value: 4,
        condition: {
          situation: {
            local: 'in a storm, with at least 10 Survival ranks',
          },
        },
      },
      {
        target: 'saves',
        bonusType: 'circumstance',
        value: 2,
        condition: {
          situation: {
            local: 'against adverse effects from a storm',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        skillRanks: 'skill.kna',
        min: 2,
        kind: 'skillRanks',
      },
      {
        skillRanks: 'skill.sur',
        min: 2,
        kind: 'skillRanks',
      },
    ],
  },
  'Smell Fear': {
    modifiers: [
      {
        target: 'skill.per',
        bonusType: 'untyped',
        value: 4,
        condition: {
          situation: {
            local:
              'to detect shaken, frightened or panicked creatures using scent',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        feat: 'pf1-content/ITqwFw6U32n5YDML',
        kind: 'feat',
      },
      {
        anyOf: [
          {
            race: ['pf1/dCAXgdA6Db1Z3ccz'],
            kind: 'race',
          },
          {
            race: ['pf1/JOuAdPAOTat7d5v6'],
            kind: 'race',
          },
        ],
      },
    ],
  },
} as const;

const expectPinnedFields = pinnedFieldsCheck(pinnedFields);

/**
 * `expectPinned` of the shared setup over a definition's rule-bearing fields
 * with each Situational Note's text left out: its Notes' number, targets,
 * Situations and conditions are pinned, its wording is the catalog digest's.
 */
function expectPinned(name: PinnedFeat, definition: FeatDefinition) {
  expectPinnedFields(name, {
    ...definition,
    ...(definition.situationalNotes
      ? {
          situationalNotes: definition.situationalNotes.map(
            ({ text: _text, ...rest }) => rest,
          ),
        }
      : {}),
  } as FeatDefinition);
}

type PinnedFeat = keyof typeof pinnedFields;
type EntryId = Awaited<ReturnType<Setup['select']>>;
type DefinitionId = Awaited<ReturnType<Setup['insert']>>;
type ClientSheet = Awaited<ReturnType<Setup['readClient']>>;

/**
 * A feat of the batch by name, after the batch adapter's checks
 * (`situation`), its rule-bearing fields pinned.
 */
function pinnedDefinition(batch: FeatBatch, name: PinnedFeat) {
  const definition = featBatch(entries, batch).definition(name, 'situation');
  expectPinned(name, definition);
  return definition;
}

/** Every base ability score 10, as every batch test of this slice set them. */
async function baseScores({ member, scope }: Setup) {
  await member.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    scores: {
      strength: 10,
      dexterity: 10,
      constitution: 10,
      intelligence: 10,
      wisdom: 10,
      charisma: 10,
    },
    operationId: 'base-scores',
  });
}

/** Edits the selection with exactly the changes given; nothing is added. */
async function editSelection(
  { member, scope }: Setup,
  change: {
    entryId: EntryId;
    active?: boolean;
    catalogEntryId?: DefinitionId;
    operationId: string;
  },
) {
  await member.mutation(api.characterSheet.editSelection, {
    ...scope,
    ...change,
  });
}

/** Selects a definition outside the feat slot (a further selection). */
function selectEntry(
  { member, scope }: Setup,
  catalogEntryId: DefinitionId,
  operationId: string,
) {
  return member.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId,
    operationId,
  });
}

/** A Character-scoped catalog copy of a definition under another name. */
function insertCopy(
  { t, scope }: Setup,
  { definition, name }: { definition: FeatDefinition; name: string },
) {
  return t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'character',
      characterId: scope.characterId,
      ...definition,
      name,
      stacksWithItself: false,
    }),
  );
}

/** A campaign-scoped copy of a definition in the other campaign. */
function insertForeign(
  { t, wrongCampaignId }: Setup,
  definition: FeatDefinition,
) {
  return t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'campaign',
      campaignId: wrongCampaignId,
      ...definition,
      stacksWithItself: false,
    }),
  );
}

/** The listed catalog copy of the given ID. */
async function listed({ member, scope }: Setup, id: DefinitionId) {
  return (await member.query(api.catalogCopies.list, scope)).find(
    (row) => row._id === id,
  );
}

/**
 * The client preview of the saved sheet with the selection's feat replaced
 * (and, where the batch test also switched it on, `active`).
 */
function stagedReplacement(
  saved: ClientSheet,
  entryId: EntryId,
  { catalogEntryId, active }: { catalogEntryId: DefinitionId; active?: true },
) {
  return calculateCharacterSheetPreview(saved, {
    entries: saved.entries.map((row) =>
      row._id !== entryId
        ? row
        : active
          ? { ...row, catalogEntryId, active }
          : { ...row, catalogEntryId },
    ),
  });
}

/** A local Situation of the definition's Modifier at the index, on an entry. */
function at(definition: FeatDefinition, index: number, sheetEntryId: string) {
  return { ...localAt(definition, index), sheetEntryId };
}

/** A breakdown's total in the client preview under the given Situations. */
function previewTotal(
  sheet: ClientSheet,
  target: string,
  situations: Parameters<typeof calculateCharacterSheetPreview>[2] = {},
) {
  const breakdowns: Record<string, { total: number }> =
    calculateCharacterSheetPreview(sheet, {}, situations).breakdowns;
  const breakdown = breakdowns[target];
  if (!breakdown) throw new Error(`No ${target} breakdown`);
  return breakdown.total;
}

/** A breakdown's total on the saved sheet. */
function savedTotal(sheet: ClientSheet, target: string) {
  const breakdowns: Record<string, { total: number }> =
    sheet.calculated.breakdowns;
  const breakdown = breakdowns[target];
  if (!breakdown) throw new Error(`No ${target} breakdown`);
  return breakdown.total;
}

/**
 * The number of definitions of imported feats installed on the Character
 * (`featDefinition` names each "Released fixture: <name>"; catalog copies
 * keep their own names), as listed: a row that installs one feat fewer
 * fails.
 */
async function expectInstalled({ member, scope }: Setup, count: number) {
  expect(
    (await member.query(api.catalogCopies.list, scope)).filter((row) =>
      row.name.startsWith('Released fixture: '),
    ),
  ).toHaveLength(count);
}

/**
 * The refusals every batch test of this slice made, with its arguments:
 * replacing the selection's feat with the other campaign's copy (the feat
 * only), reading the sheet through the other campaign, and an anonymous
 * caller and the outsider reading the sheet, listing the catalog copies and
 * switching the selection off; each names its message. Then the saved
 * selection holds the given feat, switched on, no legal inputs are
 * published, and the Character lists `installed` imported definitions.
 */
async function expectRefusalsAndFinalSelection(
  setup: Setup,
  {
    selectedId,
    foreignId,
    finalId,
    installed,
  }: {
    selectedId: EntryId;
    foreignId: DefinitionId;
    finalId: DefinitionId;
    installed: number;
  },
) {
  const { t, member, outsider, owner, scope } = setup;
  const noAccess = 'You do not have access to this org';
  await expect(
    member.mutation(api.characterSheet.editSelection, {
      ...scope,
      entryId: selectedId,
      catalogEntryId: foreignId,
      operationId: 'foreign-entry',
    }),
  ).rejects.toThrow('Catalog Entry does not belong to this Character');
  await expect(
    member.query(api.characterSheet.read, {
      ...scope,
      campaignId: setup.wrongCampaignId,
    }),
  ).rejects.toThrow('Character not found');
  for (const actor of [t, outsider]) {
    await expect(actor.query(api.characterSheet.read, scope)).rejects.toThrow(
      noAccess,
    );
    await expect(actor.query(api.catalogCopies.list, scope)).rejects.toThrow(
      noAccess,
    );
    await expect(
      actor.mutation(api.characterSheet.editSelection, {
        ...scope,
        entryId: selectedId,
        active: false,
        operationId: 'denied-edit',
      }),
    ).rejects.toThrow(noAccess);
  }
  expect(
    (await owner.query(api.characterSheet.read, scope))?.entries.find(
      (row) => row._id === selectedId,
    ),
  ).toMatchObject({ active: true, catalogEntryId: finalId });
  await expectInstalled(setup, installed);
  expect(await t.query(api.catalogRelease.legalInputs, {})).toBeNull();
}

/** A Skill Focus definition's one Modifier (#724), the formula a literal. */
function skillFocusModifiers(target: string, formula: string) {
  return [{ target, bonusType: 'untyped', value: { formula } }];
}

/**
 * The opening the batch tests whose first feat is an admitted Skill Focus
 * shared (feats358, feats359 and feats361 to feats366): all six scores 10;
 * the three definitions installed, then a copy of the first and the other
 * campaign's copy of it; the first selected, its +3 on the saved sheet and in
 * the client preview, whose derived statistics equal the saved sheet's, its
 * one Modifier as the literal formula; listed as inserted; the copy selected
 * beside it without stacking, then switched off; the second feat staged in
 * the preview of the current sheet and saved in its place (the feat only),
 * and the two derived statistics compared.
 */
async function skillFocusOpening(
  setup: Setup,
  {
    batch,
    names,
    target,
    formula,
  }: {
    batch: FeatBatch;
    names: readonly [PinnedFeat, PinnedFeat, PinnedFeat];
    target: string;
    formula: string;
  },
) {
  await baseScores(setup);
  const [focus, second, third] = names.map((name) =>
    pinnedDefinition(batch, name),
  ) as [FeatDefinition, FeatDefinition, FeatDefinition];
  // Character-scoped fixtures exercise the bodies without a global release.
  const focusId = await setup.insert(focus);
  const copyId = await insertCopy(setup, {
    definition: focus,
    name: `${names[0]} Catalog Copy`,
  });
  const secondId = await setup.insert(second);
  const thirdId = await setup.insert(third);
  const foreignId = await insertForeign(setup, focus);
  const selectedId = await setup.select(focusId);
  const saved = await setup.readClient();
  // #724: no ranks and the skill's ability at 10, so Skill Focus adds +3
  // with nothing selected.
  expect(savedTotal(saved, target)).toBe(3);
  expect(calculateCharacterSheetPreview(saved).derivedStatistics).toEqual(
    saved.calculated.derivedStatistics,
  );
  expect(focus.modifiers).toEqual(skillFocusModifiers(target, formula));
  expect(previewTotal(saved, target)).toBe(3);
  expect(await listed(setup, focusId)).toMatchObject(focus);
  // A second copy of the same Rule Identity does not stack with the first.
  const copySelectionId = await selectEntry(setup, copyId, 'select-copy');
  const doubled = await setup.readClient();
  expect(savedTotal(doubled, target)).toBe(3);
  await editSelection(setup, {
    entryId: copySelectionId,
    active: false,
    operationId: 'disable-copy',
  });
  // Staged replacement equals the saved replacement: the second feat.
  const current = await setup.readClient();
  const staged = stagedReplacement(current, selectedId, {
    catalogEntryId: secondId,
  });
  await replaceFeat(setup, selectedId, { catalogEntryId: secondId });
  const replaced = await setup.readClient();
  expect(staged.derivedStatistics).toEqual(
    replaced.calculated.derivedStatistics,
  );
  return { second, third, thirdId, selectedId, foreignId, replaced };
}

/** The third feat saved in the selection's place (the feat only). */
async function replaceWithThird(
  setup: Setup,
  selectedId: EntryId,
  thirdId: DefinitionId,
) {
  await replaceFeat(setup, selectedId, { catalogEntryId: thirdId });
  return setup.readClient();
}

const sheetRows: FeatRow[] = [
  {
    batch: 'feats-357',
    title:
      'Swamper, then Shielded Caster, Esoteric Abjuration and Skill Focus (Climb) of feats-355 in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before Shielded Caster is saved, the Climb +2 once for both copies and off when switched off, the balance Acrobatics +2 and the concentration +6 only in their holder’s Situations, nothing for the recipient rule and the +3 Climb follow the selections, and others are refused',
    async check(setup) {
      await baseScores(setup);
      const swamper = pinnedDefinition('feats-357', 'Swamper');
      const shielded = pinnedDefinition('feats-357', 'Shielded Caster');
      const abjuration = pinnedDefinition('feats-357', 'Esoteric Abjuration');
      // Character-scoped fixtures exercise bodies without a global
      // release.
      const swamperId = await setup.insert(swamper);
      const shieldedId = await setup.insert(shielded);
      const copyId = await insertCopy(setup, {
        definition: swamper,
        name: 'Swamper Catalog Copy',
      });
      const abjurationId = await setup.insert(abjuration);
      const admittedId = await setup.insert(
        pinnedDefinition('feats-355', 'Skill Focus (Climb)'),
      );
      const foreignId = await insertForeign(setup, swamper);
      const selectedId = await setup.select(swamperId);
      const saved = await setup.readClient();
      expect(savedTotal(saved, 'skill.clm')).toBe(2);
      expect(savedTotal(saved, 'skill.swm')).toBe(2);
      expect(savedTotal(saved, 'skill.acr')).toBe(0);
      expect(calculateCharacterSheetPreview(saved).derivedStatistics).toEqual(
        saved.calculated.derivedStatistics,
      );
      const balance = localAt(swamper, 2);
      expect(
        previewTotal(saved, 'skill.acr', {
          situations: [{ ...balance, sheetEntryId: selectedId }],
        }),
      ).toBe(2);
      expect(
        previewTotal(saved, 'skill.acr', {
          situations: [{ ...balance, sheetEntryId: 'other-holder' }],
        }),
      ).toBe(0);
      expect(await listed(setup, swamperId)).toMatchObject(swamper);
      // A second copy of the same Rule Identity does not stack with the
      // first.
      const secondId = await selectEntry(setup, copyId, 'select-copy');
      const doubled = await setup.readClient();
      expect(savedTotal(doubled, 'skill.clm')).toBe(2);
      await editSelection(setup, {
        entryId: secondId,
        active: false,
        operationId: 'disable-copy',
      });
      await editSelection(setup, {
        entryId: selectedId,
        active: false,
        operationId: 'disable-original',
      });
      const inactive = await setup.readClient();
      expect(savedTotal(inactive, 'skill.clm')).toBe(0);
      // Staged replacement equals the saved replacement: Shielded Caster.
      const staged = stagedReplacement(inactive, selectedId, {
        catalogEntryId: shieldedId,
        active: true,
      });
      await editSelection(setup, {
        entryId: selectedId,
        catalogEntryId: shieldedId,
        active: true,
        operationId: 'replace-with-shielded',
      });
      const caster = await setup.readClient();
      expect(staged.derivedStatistics).toEqual(
        caster.calculated.derivedStatistics,
      );
      expect(savedTotal(caster, 'concentration')).toBe(0);
      expect(
        previewTotal(caster, 'concentration', {
          situations: [
            at(shielded, 0, selectedId),
            at(shielded, 2, selectedId),
          ],
        }),
      ).toBe(6);
      // A recipient-only body changes no holder total.
      await editSelection(setup, {
        entryId: selectedId,
        catalogEntryId: abjurationId,
        operationId: 'replace-with-abjuration',
      });
      const recipient = await setup.readClient();
      expect(recipient.calculated.derivedStatistics).toEqual(
        inactive.calculated.derivedStatistics,
      );
      // Existing #355 admission remains a separate control, outside #357
      // inventory.
      await editSelection(setup, {
        entryId: selectedId,
        catalogEntryId: admittedId,
        operationId: 'existing-admission-control',
      });
      const admitted = await setup.readClient();
      // #724: its +3 applies with no ranks and nothing selected.
      expect(
        admitted.calculated.breakdowns['skill.clm'].applied,
      ).toContainEqual(
        expect.objectContaining({ sheetEntryId: selectedId, value: 3 }),
      );
      await expectRefusalsAndFinalSelection(setup, {
        selectedId,
        foreignId,
        finalId: admittedId,
        installed: 4,
      });
    },
  },
  {
    batch: 'feats-358',
    title:
      'Skill Focus (Perform) with a catalog copy, then Persuasive (Mythic) and Echoes of Stone in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before Persuasive (Mythic) is saved, the Perform +3 once for both copies, the Diplomacy and Intimidate +2 and the underground Perception +4 in its Situation follow the selections, and others are refused',
    async check(setup) {
      const { third, thirdId, selectedId, foreignId, replaced } =
        await skillFocusOpening(setup, {
          batch: 'feats-358',
          names: [
            'Skill Focus (Perform)',
            'Persuasive (Mythic)',
            'Echoes of Stone',
          ],
          target: 'skill.prf',
          formula: '3 + 3 * min(1, floor(@skillRanks.prf / 10))',
        });
      expect(savedTotal(replaced, 'skill.dip')).toBe(2);
      expect(savedTotal(replaced, 'skill.int')).toBe(2);
      // A racial body applies only in its scoped Situation.
      const oread = await replaceWithThird(setup, selectedId, thirdId);
      expect(savedTotal(oread, 'skill.per')).toBe(0);
      expect(
        previewTotal(oread, 'skill.per', {
          situations: [at(third, 0, selectedId)],
        }),
      ).toBe(4);
      await expectRefusalsAndFinalSelection(setup, {
        selectedId,
        foreignId,
        finalId: thirdId,
        installed: 3,
      });
    },
  },
  {
    batch: 'feats-359',
    title:
      "Skill Focus (Profession) with a catalog copy, then Possessed Hand and Eagle's Resolve in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before Possessed Hand is saved, the Profession +3 once for both copies, the concentration −2 and Disable Device and Sleight of Hand +1, and the mind-affecting Will +1 only in its shared Situation follow the selections, and others are refused",
    async check(setup) {
      const { thirdId, selectedId, foreignId, replaced } =
        await skillFocusOpening(setup, {
          batch: 'feats-359',
          names: [
            'Skill Focus (Profession)',
            'Possessed Hand',
            "Eagle's Resolve",
          ],
          target: 'skill.pro',
          formula: '3 + 3 * min(1, floor(@skillRanks.pro / 10))',
        });
      expect(savedTotal(replaced, 'concentration')).toBe(-2);
      expect(savedTotal(replaced, 'skill.dev')).toBe(1);
      expect(savedTotal(replaced, 'skill.slt')).toBe(1);
      // A body applies its shared Situation only when it is active.
      const resolute = await replaceWithThird(setup, selectedId, thirdId);
      expect(savedTotal(resolute, 'save.will')).toBe(0);
      expect(
        previewTotal(resolute, 'save.will', { situations: ['mindAffecting'] }),
      ).toBe(1);
      await expectRefusalsAndFinalSelection(setup, {
        selectedId,
        foreignId,
        finalId: thirdId,
        installed: 3,
      });
    },
  },
  {
    batch: 'feats-360',
    title:
      'Sure and Fleet, then Jungle Survivalist, Champion of Righteousness and Skill Focus (Profession) of feats-359 in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before Jungle Survivalist is saved, the Acrobatics and Climb +2 once for both copies, the poison Fortitude +2 and the tree Climb +2 only in their Situations, the stronger Champion of Righteousness damage +4 and the +3 Profession follow the selections, and others are refused',
    async check(setup) {
      await baseScores(setup);
      const fleet = pinnedDefinition('feats-360', 'Sure and Fleet');
      const jungle = pinnedDefinition('feats-360', 'Jungle Survivalist');
      const champion = pinnedDefinition(
        'feats-360',
        'Champion of Righteousness',
      );
      // Character-scoped fixtures exercise bodies without a global
      // release.
      const fleetId = await setup.insert(fleet);
      const copyId = await insertCopy(setup, {
        definition: fleet,
        name: 'Sure and Fleet Catalog Copy',
      });
      const jungleId = await setup.insert(jungle);
      const championId = await setup.insert(champion);
      const admittedId = await setup.insert(
        pinnedDefinition('feats-359', 'Skill Focus (Profession)'),
      );
      const foreignId = await insertForeign(setup, fleet);
      const selectedId = await setup.select(fleetId);
      const saved = await setup.readClient();
      expect(savedTotal(saved, 'skill.acr')).toBe(2);
      expect(savedTotal(saved, 'skill.clm')).toBe(2);
      expect(savedTotal(saved, 'skill.swm')).toBe(0);
      expect(calculateCharacterSheetPreview(saved).derivedStatistics).toEqual(
        saved.calculated.derivedStatistics,
      );
      expect(await listed(setup, fleetId)).toMatchObject(fleet);
      // A second copy of the same Rule Identity does not stack with the
      // first.
      const secondId = await selectEntry(setup, copyId, 'select-copy');
      const doubled = await setup.readClient();
      expect(savedTotal(doubled, 'skill.acr')).toBe(2);
      await editSelection(setup, {
        entryId: secondId,
        active: false,
        operationId: 'disable-copy',
      });
      // Staged replacement equals the saved replacement: Jungle Survivalist.
      const current = await setup.readClient();
      const staged = stagedReplacement(current, selectedId, {
        catalogEntryId: jungleId,
      });
      await replaceFeat(setup, selectedId, { catalogEntryId: jungleId });
      const survivalist = await setup.readClient();
      expect(staged.derivedStatistics).toEqual(
        survivalist.calculated.derivedStatistics,
      );
      expect(savedTotal(survivalist, 'save.fort')).toBe(0);
      expect(savedTotal(survivalist, 'skill.acr')).toBe(0);
      // The shared poison Situation applies the body's save bonus.
      expect(
        previewTotal(survivalist, 'save.fort', { situations: ['poison'] }),
      ).toBe(2);
      const trees = localAt(jungle, 3);
      expect(
        previewTotal(survivalist, 'skill.clm', {
          situations: [{ ...trees, sheetEntryId: selectedId }],
        }),
      ).toBe(2);
      expect(
        previewTotal(survivalist, 'skill.clm', {
          situations: [{ ...trees, sheetEntryId: 'other-holder' }],
        }),
      ).toBe(0);
      // Exclusive alternatives keep the stronger Champion of Righteousness
      // bonus.
      await replaceFeat(setup, selectedId, { catalogEntryId: championId });
      const righteous = await setup.readClient();
      const either = at(champion, 0, selectedId);
      const both = at(champion, 1, selectedId);
      expect(savedTotal(righteous, 'damage.melee')).toBe(0);
      expect(
        previewTotal(righteous, 'damage.melee', { situations: [either, both] }),
      ).toBe(4);
      // Existing #359 admission remains a separate control, outside #360
      // inventory.
      await editSelection(setup, {
        entryId: selectedId,
        catalogEntryId: admittedId,
        operationId: 'existing-admission-control',
      });
      const admitted = await setup.readClient();
      // #724: its +3 applies with no ranks and nothing selected.
      expect(
        admitted.calculated.breakdowns['skill.pro'].applied,
      ).toContainEqual(
        expect.objectContaining({ sheetEntryId: selectedId, value: 3 }),
      );
      await expectRefusalsAndFinalSelection(setup, {
        selectedId,
        foreignId,
        finalId: admittedId,
        installed: 4,
      });
    },
  },
  {
    batch: 'feats-361',
    title:
      'Skill Focus (Craft) with a catalog copy, then Deft Hands (Mythic) and Relic Familiarity in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before Deft Hands (Mythic) is saved, the Craft +3 once for both copies, the Disable Device and Sleight of Hand +2 without the Craft bonus, and the identify-magic-items Spellcraft +2 only in its shared Situation follow the selections, and others are refused',
    async check(setup) {
      const { thirdId, selectedId, foreignId, replaced } =
        await skillFocusOpening(setup, {
          batch: 'feats-361',
          names: [
            'Skill Focus (Craft)',
            'Deft Hands (Mythic)',
            'Relic Familiarity',
          ],
          target: 'skill.crf',
          formula: '3 + 3 * min(1, floor(@skillRanks.crf / 10))',
        });
      // The increment applies without a Situation; the Craft bonus is
      // gone.
      expect(savedTotal(replaced, 'skill.dev')).toBe(2);
      expect(savedTotal(replaced, 'skill.slt')).toBe(2);
      expect(savedTotal(replaced, 'skill.crf')).toBe(0);
      // A body applies its shared Situation only when it is active.
      const familiar = await replaceWithThird(setup, selectedId, thirdId);
      expect(savedTotal(familiar, 'skill.spl')).toBe(0);
      expect(
        previewTotal(familiar, 'skill.spl', {
          situations: ['identifyMagicItems'],
        }),
      ).toBe(2);
      await expectRefusalsAndFinalSelection(setup, {
        selectedId,
        foreignId,
        finalId: thirdId,
        installed: 3,
      });
    },
  },
  {
    batch: 'feats-362',
    title:
      'Skill Focus (Disguise) with a catalog copy, then Uncanny Alertness and Stoic in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before Uncanny Alertness is saved, the Disguise +3 once for both copies, the Perception and Sense Motive +1 without the Disguise bonus, the sleep-and-charm Will +2 and the fear Will +1 only in their Situations follow the selections, and others are refused',
    async check(setup) {
      const { second, thirdId, selectedId, foreignId, replaced } =
        await skillFocusOpening(setup, {
          batch: 'feats-362',
          names: ['Skill Focus (Disguise)', 'Uncanny Alertness', 'Stoic'],
          target: 'skill.dis',
          formula: '3 + 3 * min(1, floor(@skillRanks.dis / 10))',
        });
      // The imported +1 bonuses apply without a Situation; the Disguise
      // bonus is gone.
      expect(savedTotal(replaced, 'skill.per')).toBe(1);
      expect(savedTotal(replaced, 'skill.sen')).toBe(1);
      expect(savedTotal(replaced, 'skill.dis')).toBe(0);
      expect(savedTotal(replaced, 'save.will')).toBe(0);
      expect(
        previewTotal(replaced, 'save.will', {
          situations: [at(second, 2, selectedId)],
        }),
      ).toBe(2);
      // A body applies its shared Situation only when it is active.
      const stoical = await replaceWithThird(setup, selectedId, thirdId);
      expect(savedTotal(stoical, 'save.will')).toBe(0);
      expect(previewTotal(stoical, 'save.will', { situations: ['fear'] })).toBe(
        1,
      );
      await expectRefusalsAndFinalSelection(setup, {
        selectedId,
        foreignId,
        finalId: thirdId,
        installed: 3,
      });
    },
  },
  {
    batch: 'feats-363',
    title:
      "Skill Focus (Use Magic Device) with a catalog copy, then Lamashtu's Mark and Kyton Shield in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before Lamashtu's Mark is saved, the Use Magic Device +3 once for both copies, the visible-mark Intimidate +2 and Diplomacy −2 and the shield +1 only in their Situations follow the selections, and others are refused",
    async check(setup) {
      const { second, third, thirdId, selectedId, foreignId, replaced } =
        await skillFocusOpening(setup, {
          batch: 'feats-363',
          names: [
            'Skill Focus (Use Magic Device)',
            "Lamashtu's Mark",
            'Kyton Shield',
          ],
          target: 'skill.umd',
          formula: '3 + 3 * min(1, floor(@skillRanks.umd / 10))',
        });
      // The visible-mark bonus and penalty apply only under their Situation.
      expect(savedTotal(replaced, 'skill.int')).toBe(0);
      expect(savedTotal(replaced, 'skill.dip')).toBe(0);
      expect(savedTotal(replaced, 'skill.umd')).toBe(0);
      const visible = { situations: [at(second, 0, selectedId)] };
      expect([
        previewTotal(replaced, 'skill.int', visible),
        previewTotal(replaced, 'skill.dip', visible),
      ]).toEqual([2, -2]);
      // A body's typed shield bonus applies only under its Situation.
      const shielded = await replaceWithThird(setup, selectedId, thirdId);
      expect(savedTotal(shielded, 'ac.shield')).toBe(0);
      expect(
        previewTotal(shielded, 'ac.shield', {
          situations: [at(third, 0, selectedId)],
        }),
      ).toBe(1);
      await expectRefusalsAndFinalSelection(setup, {
        selectedId,
        foreignId,
        finalId: thirdId,
        installed: 3,
      });
    },
  },
  {
    batch: 'feats-364',
    title:
      'Skill Focus (Escape Artist) with a catalog copy, then Nightmare Scars and Sympathetic Rage in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before Nightmare Scars is saved, the Escape Artist +3 once for both copies, the Intimidate +2, the attitude Diplomacy and Handle Animal +2 or −2 and the rage Strength, Constitution and Will bonuses only in their Situations follow the selections, and others are refused',
    async check(setup) {
      const { second, third, thirdId, selectedId, foreignId, replaced } =
        await skillFocusOpening(setup, {
          batch: 'feats-364',
          names: [
            'Skill Focus (Escape Artist)',
            'Nightmare Scars',
            'Sympathetic Rage',
          ],
          target: 'skill.esc',
          formula: '3 + 3 * min(1, floor(@skillRanks.esc / 10))',
        });
      // The Intimidate bonus is unconditional; the attitude bonus and
      // penalty apply only under their exclusive Situations.
      expect(savedTotal(replaced, 'skill.int')).toBe(2);
      expect(savedTotal(replaced, 'skill.dip')).toBe(0);
      expect(savedTotal(replaced, 'skill.esc')).toBe(0);
      const kin = { situations: [at(second, 0, selectedId)] };
      expect([
        previewTotal(replaced, 'skill.dip', kin),
        previewTotal(replaced, 'skill.han', kin),
      ]).toEqual([2, 2]);
      const strangers = { situations: [at(second, 2, selectedId)] };
      expect([
        previewTotal(replaced, 'skill.dip', strangers),
        previewTotal(replaced, 'skill.han', strangers),
      ]).toEqual([-2, -2]);
      // A body's morale bonuses apply only under its rage Situation.
      const raging = await replaceWithThird(setup, selectedId, thirdId);
      expect(savedTotal(raging, 'ability.str')).toBe(10);
      expect(savedTotal(raging, 'save.will')).toBe(0);
      const enraged = { situations: [at(third, 0, selectedId)] };
      expect([
        previewTotal(raging, 'ability.str', enraged),
        previewTotal(raging, 'ability.con', enraged),
        previewTotal(raging, 'save.will', enraged),
      ]).toEqual([12, 12, 2]);
      await expectRefusalsAndFinalSelection(setup, {
        selectedId,
        foreignId,
        finalId: thirdId,
        installed: 3,
      });
    },
  },
  {
    batch: 'feats-365',
    title:
      'Skill Focus (Acrobatics) with a catalog copy, then No Name and Tengu Raven Form in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before No Name is saved, the Acrobatics +3 once for both copies, the Bluff +2, the grit Disguise +10 and the raven-form ability and natural armor changes only in their Situations follow the selections, and others are refused',
    async check(setup) {
      const { second, third, thirdId, selectedId, foreignId, replaced } =
        await skillFocusOpening(setup, {
          batch: 'feats-365',
          names: ['Skill Focus (Acrobatics)', 'No Name', 'Tengu Raven Form'],
          target: 'skill.acr',
          formula: '3 + 3 * min(1, floor(@skillRanks.acr / 10))',
        });
      // The Bluff bonus is unconditional; the grit Disguise bonus applies
      // only under its Situation.
      expect(savedTotal(replaced, 'skill.blf')).toBe(2);
      expect(savedTotal(replaced, 'skill.dis')).toBe(0);
      expect(savedTotal(replaced, 'skill.acr')).toBe(0);
      expect(
        previewTotal(replaced, 'skill.dis', {
          situations: [at(second, 1, selectedId)],
        }),
      ).toBe(10);
      // A body's form changes apply only under its raven form
      // Situation.
      const tengu = await replaceWithThird(setup, selectedId, thirdId);
      expect(savedTotal(tengu, 'ability.str')).toBe(10);
      expect(savedTotal(tengu, 'ac.natural')).toBe(0);
      const flying = { situations: [at(third, 0, selectedId)] };
      expect([
        previewTotal(tengu, 'ability.str', flying),
        previewTotal(tengu, 'ability.dex', flying),
        previewTotal(tengu, 'ac.natural', flying),
      ]).toEqual([14, 8, 4]);
      await expectRefusalsAndFinalSelection(setup, {
        selectedId,
        foreignId,
        finalId: thirdId,
        installed: 3,
      });
    },
  },
  {
    batch: 'feats-366',
    title:
      'Skill Focus (Sleight of Hand) with a catalog copy, then Storm Survivor and Smell Fear in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before Storm Survivor is saved, the Sleight of Hand +3 once for both copies, the storm Perception and save bonuses and the scent Perception +4 only in their Situations follow the selections, and others are refused',
    async check(setup) {
      const { second, third, thirdId, selectedId, foreignId, replaced } =
        await skillFocusOpening(setup, {
          batch: 'feats-366',
          names: [
            'Skill Focus (Sleight of Hand)',
            'Storm Survivor',
            'Smell Fear',
          ],
          target: 'skill.slt',
          formula: '3 + 3 * min(1, floor(@skillRanks.slt / 10))',
        });
      // The storm bonuses apply only under their Situations; the 10-rank
      // branch is exclusive with the base branch for the same skill.
      expect(savedTotal(replaced, 'skill.per')).toBe(0);
      expect(savedTotal(replaced, 'save.will')).toBe(0);
      expect(savedTotal(replaced, 'skill.slt')).toBe(0);
      // Every one of its five Modifiers has a local Situation, as the batch
      // test's helper required.
      const situations = second.modifiers.map((_, index) =>
        at(second, index, selectedId),
      );
      expect(situations).toHaveLength(5);
      const [low, high, , , saves] = situations;
      const inStorm = { situations: [low!, high!, saves!] };
      expect([
        previewTotal(replaced, 'skill.per', inStorm),
        previewTotal(replaced, 'skill.sur', inStorm),
        previewTotal(replaced, 'save.fort', inStorm),
        previewTotal(replaced, 'save.will', inStorm),
      ]).toEqual([4, 0, 2, 2]);
      // A body's Perception bonus applies only under its scent
      // Situation.
      const scented = await replaceWithThird(setup, selectedId, thirdId);
      expect(savedTotal(scented, 'skill.per')).toBe(0);
      expect(
        previewTotal(scented, 'skill.per', {
          situations: [at(third, 0, selectedId)],
        }),
      ).toBe(4);
      await expectRefusalsAndFinalSelection(setup, {
        selectedId,
        foreignId,
        finalId: thirdId,
        installed: 3,
      });
    },
  },
];

describe('the released feat integration rows', () => {
  test('cover the ten batch tests’ sheet tests', () => {
    expect(sheetRows.map((row) => row.batch)).toEqual([
      'feats-357',
      'feats-358',
      'feats-359',
      'feats-360',
      'feats-361',
      'feats-362',
      'feats-363',
      'feats-364',
      'feats-365',
      'feats-366',
    ]);
  });

  for (const row of sheetRows)
    test(`${row.batch}: ${row.title}`, async () =>
      row.check(await setUp(row.batch)));
});

/**
 * The batch tests' release round trips (feats358, feats359, feats361 to
 * feats366). Each built its release from the batch review's candidates, the
 * old test's control last (`feats`, in the review's order), materialising
 * their store records with the review's SHA-256 digests (`files`, the store
 * path of each feat's record with its digest, in the same order). Each row
 * here builds it as a release is built, on the committed notice register:
 * `definitions` is the published definitions' keys, a literal in the order
 * the release emits them,
 * `requiredNotices` the notices it requires and `held` its holds report's
 * count, each captured at c361898a
 * (pbl-attribution-readers/probe-part2/release-<batch>.json).
 */
type ReleaseRow = {
  batch: Exclude<FeatBatch, 'feats-357' | 'feats-360'>;
  feats: readonly [string, ...string[]];
  files: Readonly<Record<string, string>>;
  /** The number of entries its import emits: one per feat. */
  entries: number;
  definitions: readonly [string, ...string[]];
  requiredNotices: readonly [string, ...string[]];
  held: number;
};

const releaseRows: readonly ReleaseRow[] = [
  {
    batch: 'feats-358',
    feats: [
      'Skill Focus (Spellcraft)',
      'Skill Focus (Sense Motive)',
      'Skill Focus (Perform)',
      'Echoes of Stone',
    ],
    files: {
      'pf1-content/src/pf-feats/Skill_Focus__Spellcraft__iuyQGv9f6vdPC1Nj.yaml':
        'd2d54da4ce0a9ffa9f35d33cfda469f74aee21156af658410b73a30879f35e63',
      'pf1-content/src/pf-feats/Skill_Focus__Sense_Motive__kNe3aEHS1byqAX50.yaml':
        '70428304ae3e05b248766bdc6cc4b21bba1ba168de7e59716e2c3448b2428df9',
      'pf1-content/src/pf-feats/Skill_Focus__Perform__kSI3WpP2rsR2VRH5.yaml':
        '27be30b2dbf90ab9a73c90c4c951a2b412e4e1dc902bb56b12952da2cefe50fb',
      'pf1-content/src/pf-feats/Echoes_of_Stone_kTxM3FRmhGH20dBB.yaml':
        '829ff70fc756c013df81ab885c6ac04c950c765ba606e7d707fd2fea9793b2eb',
    },
    entries: 4,
    definitions: [
      'pf1-content/iuyQGv9f6vdPC1Nj',
      'pf1-content/kNe3aEHS1byqAX50',
      'pf1-content/kSI3WpP2rsR2VRH5',
      'pf1-content/kTxM3FRmhGH20dBB',
    ],
    requiredNotices: ['PZO1110', 'PZO1121'],
    held: 0,
  },
  {
    batch: 'feats-359',
    feats: ['Skill Focus (Profession)', 'Possessed Hand'],
    files: {
      'pf1-content/src/pf-feats/Skill_Focus__Profession__lXmRbAWO1KhZuBuh.yaml':
        'e6c088813a0c18bd94ebeea2ed5505dfc837c7b485d6d6b7ec3d408134da3547',
      'pf1-content/src/pf-feats/Possessed_Hand_lXqVX3zL9FAWFBhX.yaml':
        '69a6ab23051f11455cd6a7b4e0e1533aecb9c71d0230451e2a374efcf059a552',
    },
    entries: 2,
    definitions: [
      'pf1-content/lXmRbAWO1KhZuBuh',
      'pf1-content/lXqVX3zL9FAWFBhX',
    ],
    requiredNotices: [
      'PZO1110',
      'pcgen:PZO9471',
      'pf1-content/notice/ba4494ea4c4f7eda65e9af4681fc14571a1bbffd0ca59e04bfe4e98efe19adfb',
    ],
    held: 0,
  },
  {
    batch: 'feats-361',
    feats: ['Skill Focus (Craft)', 'Deft Hands (Mythic)'],
    files: {
      'pf1-content/src/pf-feats/Skill_Focus__Craft__pslODOJK0u0wOxqL.yaml':
        '08f43a60d760e80f94cf330371ac411b67709ed2ca34860404a731a3276526e1',
      'pf1-content/src/pf-feats/Deft_Hands__Mythic__q9hFk08r5GlOmRdY.yaml':
        'baf7f745dbb76d7d33005790044c45425c654d279f4b0efa488ba4498a3d2f9a',
    },
    entries: 2,
    definitions: [
      'pf1-content/pslODOJK0u0wOxqL',
      'pf1-content/q9hFk08r5GlOmRdY',
    ],
    requiredNotices: ['PZO1110', 'PZO1126'],
    held: 0,
  },
  {
    batch: 'feats-362',
    feats: [
      'Skill Focus (Disguise)',
      'Skill Focus (Knowledge [Geography])',
      'Uncanny Alertness',
    ],
    files: {
      'pf1-content/src/pf-feats/Skill_Focus__Disguise__qWcruct7zqZyKtbX.yaml':
        'e9023b8242eb8439c07a4624e22d4311a3acc7387b4a39350f2b007bdc97f277',
      'pf1-content/src/pf-feats/Skill_Focus__Knowledge__Geography___r9XAvlQ9lvVRl5LA.yaml':
        '93efea25c93ea60fc6c60d5bc2a33aa41577167530e7d9e7fb44085893f9699c',
      'pf1-content/src/pf-feats/Uncanny_Alertness_ri6m5LnRgj3gaTNn.yaml':
        '8f17407c8a1047adcaa33de66845f0ab02640227f1e41c8f984c6027e02253aa',
    },
    entries: 3,
    definitions: [
      'pf1-content/qWcruct7zqZyKtbX',
      'pf1-content/r9XAvlQ9lvVRl5LA',
      'pf1-content/ri6m5LnRgj3gaTNn',
    ],
    requiredNotices: ['PZO1110', 'PZO1117'],
    held: 0,
  },
  {
    batch: 'feats-363',
    feats: [
      'Skill Focus (Use Magic Device)',
      'Skill Focus (Diplomacy)',
      'Skill Focus (Knowledge [Planes])',
      "Lamashtu's Mark",
    ],
    files: {
      'pf1-content/src/pf-feats/Skill_Focus__Use_Magic_Device__s6Sy6KxxYSXDOmJa.yaml':
        '2eb4005e1417193e896f1701c84d42815def5079274f748cbffa05e4a9dbd578',
      'pf1-content/src/pf-feats/Skill_Focus__Diplomacy__sQi2KLYCUMUZ1zj3.yaml':
        'f5c5ff489f3b87b57d91001f22c64c2382286131e103bfb716d3da328bea696e',
      'pf1-content/src/pf-feats/Skill_Focus__Knowledge__Planes___sUwMFZMDtVqqLswV.yaml':
        '65ce4cb5982ad95f4f608a2ab87c05c6064d88791f28d036b4711a0f2f0bfba2',
      'pf1-content/src/pf-feats/Lamashtu_s_Mark_sSZHBv1JnIrCOgBj.yaml':
        'c5b17df4f855886a756efae1e8b85d38a446abecb70eb3eb6cec084a0bd2b2fc',
    },
    entries: 4,
    definitions: [
      'pf1-content/s6Sy6KxxYSXDOmJa',
      'pf1-content/sQi2KLYCUMUZ1zj3',
      'pf1-content/sUwMFZMDtVqqLswV',
    ],
    requiredNotices: ['PZO1110'],
    held: 1,
  },
  {
    batch: 'feats-364',
    feats: [
      'Skill Focus (Escape Artist)',
      'Skill Focus (Appraise)',
      'Skill Focus (Knowledge [Religion])',
      'Nightmare Scars',
    ],
    files: {
      'pf1-content/src/pf-feats/Skill_Focus__Escape_Artist__vdQNZjiXvUQiwmvk.yaml':
        '4e53cff56151a0e14c33dfb544be2b5dc4ef170396d87037a6c73f3129288e8c',
      'pf1-content/src/pf-feats/Skill_Focus__Appraise__vkie3lLGq6LgYp8D.yaml':
        '05c7bf5b958bde51fe333fdcf35b9a081f34e5ad3e9dd58792be0e8b7563fa2a',
      'pf1-content/src/pf-feats/Skill_Focus__Knowledge__Religion___weePoRFNXCKBgP1S.yaml':
        'daf793054bf52f07b1c80cdd0e8a8d4cd0dafa023e5da26d9e9d558e7159a6cf',
      'pf1-content/src/pf-feats/Nightmare_Scars_uedVsjZ7zo1BcxaX.yaml':
        '39b0afb3f2721b43ddc89216497f5913f84b19f96cef792af3f42ed154435568',
    },
    entries: 4,
    definitions: [
      'pf1-content/uedVsjZ7zo1BcxaX',
      'pf1-content/vdQNZjiXvUQiwmvk',
      'pf1-content/vkie3lLGq6LgYp8D',
      'pf1-content/weePoRFNXCKBgP1S',
    ],
    requiredNotices: [
      'PZO1110',
      'pcgen:PZO9267',
      'pf1-content/notice/802f3be1a06e8b0957f9445d1c29c3f489c03c8384e4ade53a76bf0e5fbbc03f',
    ],
    held: 0,
  },
  {
    batch: 'feats-365',
    feats: ['Skill Focus (Acrobatics)', 'Cautious Fighter'],
    files: {
      'pf1-content/src/pf-feats/Skill_Focus__Acrobatics__xgRstzkd1nDznrjH.yaml':
        '9423026eb62d5ff2bbd16954806b0ab824904d73eab65065e9387fa212ce99f1',
      'pf1-content/src/pf-feats/Cautious_Fighter_witYarhLcitwPfdM.yaml':
        '7ef4e1a73d167601c747eb647e6e9fb02fe52684b8368e3ef8e7effb47b1f73a',
    },
    entries: 2,
    definitions: [
      'pf1-content/witYarhLcitwPfdM',
      'pf1-content/xgRstzkd1nDznrjH',
    ],
    requiredNotices: ['PZO1110', 'PZO1121', 'PZO1131'],
    held: 0,
  },
  {
    batch: 'feats-366',
    feats: [
      'Skill Focus (Sleight of Hand)',
      'Skill Focus (Knowledge [History])',
      'Boar Ferocity',
    ],
    files: {
      'pf1-content/src/pf-feats/Skill_Focus__Sleight_of_Hand__zWybSUTo0L3ti0Ve.yaml':
        '313061fec20d19a2b967388a3bb43b05b6befc9987f005d96c385cc0daa09eab',
      'pf1-content/src/pf-feats/Skill_Focus__Knowledge__History___zes8vxX3D6CKoYC2.yaml':
        '4b301b7c927b69e0616bb16c08fb2455af77058dd5ae9c01f6e24d22295c1ad9',
      'pf1-content/src/pf-feats/Boar_Ferocity_zNP31vRQbRDWjBy9.yaml':
        '062721724866014cf548f329b93fe24739248d7744cc243361030f0870608c61',
    },
    entries: 3,
    definitions: [
      'pf1-content/zNP31vRQbRDWjBy9',
      'pf1-content/zWybSUTo0L3ti0Ve',
      'pf1-content/zes8vxX3D6CKoYC2',
    ],
    requiredNotices: ['PZO1110', 'PZO1118', 'PZO1131'],
    held: 0,
  },
];

const modules = import.meta.glob('../../convex/**/*.ts');

describe('the released feat release rows', () => {
  test('cover the eight batch tests’ release round trips', () => {
    expect(releaseRows.map((row) => row.batch)).toEqual([
      'feats-358',
      'feats-359',
      'feats-361',
      'feats-362',
      'feats-363',
      'feats-364',
      'feats-365',
      'feats-366',
    ]);
  });

  // The in-test import and release build take about 8 s unloaded.
  for (const row of releaseRows)
    test(`${row.batch}: an isolated release of ${row.feats.join(', ')} publishes ${row.definitions.length === row.feats.length ? 'every one' : `${row.definitions.length} of them`}, roundtrips and serves complete public legal inputs`, async () => {
      // Each key through the batch's name-checked lookup.
      const { entry } = featBatch(entries, row.batch);
      const keys = row.feats.map((name) => entry(name).externalKey);
      // The store record of each feat, in the row's order, is the file the
      // row gives a digest for.
      expect(await releasedRecordFiles(keys)).toEqual(Object.keys(row.files));
      const tree = await materializePinnedTree(Object.keys(row.files), {
        sha256: row.files,
      });
      try {
        const artifact = await importCatalog({
          ...tree,
          remaps,
          curation: reviewedCuration,
          candidateKeys: keys,
          wholeCorpus: false,
        });
        expect(artifact.catalog.entries).toHaveLength(row.entries);
        const releaseNumber = Number(row.batch.slice('feats-'.length));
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
            parsers: `isolated-${row.batch}-proof`,
            sanitizers: `isolated-${row.batch}-proof`,
            ruleResources: [],
            upstreamVerification: { status: 'unverified' },
          },
        });
        const transported = await validateCatalogReleaseArtifact(
          JSON.parse(serializeCatalogRelease(release)),
        );
        expect(computeFingerprint(transported)).toBe(
          computeFingerprint(release),
        );
        const rows = transported.batches.flat();
        expect(
          rows
            .filter((published) => published.kind === 'definition')
            .map((published) => published.key),
        ).toEqual(row.definitions);
        expect(
          rows.find(
            (published) =>
              published.kind === 'legal' && published.key === 'requiredNotices',
          )?.payload,
        ).toEqual(row.requiredNotices);
        expect(
          rows.find(
            (published) =>
              published.kind === 'report' && published.key === 'holds',
          )?.payload,
        ).toMatchObject({ held: row.held });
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
            releaseNumber,
            batchIndex,
            rows: batch,
          });
        await t.mutation(internal.catalogRelease.finalize, { releaseNumber });
        expect(await t.query(api.catalogRelease.legalInputs, {})).toBeNull();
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
        expect(legal.requiredNotices).toContain('PZO1110');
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
});
