/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// pbl-released-feats-3 (PRD #251): the feat batches' integration tests
// (feats348 to feats356), on entries imported from the pinned store, in two
// tables.
//
// The sheet rows install imported feat definitions (featDefinition, the
// `situation` shape of the batch adapters feats-348 to feats-356) on a
// Character of an isolated campaign of a fresh Convex test database, with the
// shared setup of released-feat-integration.ts, and run their batch test's
// steps against the saved sheet, with the arguments that test sent: selecting
// the first feat, where the batch test did a catalog copy of it and Skill
// Focus (Linguistics) of feats-349 beside it, switched off and on, replacing
// the selection's feat with a second and a third, switching it off, and each
// total as a literal; the client preview's derived statistics against the
// saved sheet's where the batch test compared them (before the third feat's
// replacement is saved, too). Each inserted definition's rule-bearing fields
// are pinned as literals (`expectPinned`) beside the round-trip assertions.
// The rows of feats348 to feats355 end with the shared refusals
// (`expectForeignAndAnonymousRefusals`, `expectRefusals`), which hold the
// refusals of their batch tests with their messages; those of feats351 to
// feats354 also refuse a definition of another Character, as their tests
// did; the feats356 row makes its test's refusals, with its arguments.
//
// The release rows are the batch tests' release round trips (feats348 to
// feats355): a Catalog Release built from the row's feats through the
// importer and the admission gate, serialized, prepared through the release
// command, activated by a fixture-only control in the test database and read
// back as public legal inputs and the legal page.
import { makeFunctionReference } from 'convex/server';
import { convexTest } from 'convex-test';
import { describe, expect, test } from 'vitest';
import { api, internal } from '../../convex/_generated/api';
import schema from '../../convex/schema';
import {
  createCatalogRelease,
  serializeCatalogRelease,
} from '../../scripts/catalog/release';
import { runCatalogReleaseCommand } from '../../scripts/catalog/release-command';
import remaps from '../../scripts/catalog/reviewed-remaps.json';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import { calculateCharacterSheetPreview } from '../../src/components/character-sheet/calculate-character-sheet-preview';
import { buildLegalPageData } from '../../src/lib/catalog/legal-page-data';
import { legalResourcesSchema } from '../../src/lib/catalog/legal-types';
import { reconstructReleaseRegistry } from '../../src/lib/catalog/release-registry';
import {
  releaseFingerprint,
  validateCatalogReleaseArtifact,
} from '../../src/lib/catalog/release-schema';
import type { CatalogReleaseStatus } from '../../src/lib/catalog/release-validators';
import { legalResources } from '../../src/lib/catalog/legal-resources-data';
import { catalogRuntimeCompatibility } from '../../src/lib/catalog/runtime-compatibility';
import { section15Registry } from '../../src/lib/catalog/section15-registry-data';
import {
  featReleaseFixtureCalculation,
  findReleaseCompatibilityProblems,
} from './release-compatibility';
import { importCatalog } from '../../scripts/catalog/import';
import { materializePinnedTree } from './pinned-sources';
import {
  committedRegisterAdmission,
  registerClassesOf,
  type RegisterClass,
} from './released-admission';
import { importReleasedEntries, releasedRecordFiles } from './released-entries';
import { featBatchKeys, type FeatBatch } from './released-feat-keys';
import {
  localAt,
  pinnedFieldsCheck,
  replaceFeat,
  setUp,
  toggle,
  type FeatRow,
  type Setup,
} from './released-feat-integration';
import { featBatch, type FeatDefinition } from './released-feat-sheet';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import { gateOutcomeOf } from './released-admission';

// One import for every sheet row: the nine batches' keys, their references
// included. Each release row imports its own feats again (`importOwn`),
// because a release is built from every entry of the artifact it is given.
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
/** Each imported key's class on the committed notice register. */
const registerClasses = registerClassesOf(artifact);

/**
 * The rule-bearing fields of each inserted definition, as literals: its
 * Modifiers with their conditions (a Situation), its Situational Notes with
 * their Situations but not their text, its prerequisites and its slot grants. Incidental fields
 * (rule identity, sources and pages, prerequisite text, description, feat
 * types) are left to the catalog digest. The batch tests compared the saved
 * and listed definitions with one built from the batch's committed preview; a
 * round-trip assertion here compares with the inserted definition, so these
 * pins keep a wrongly imported rule failing.
 */
const pinnedFields = {
  'Sure-Footed': {
    modifiers: [
      {
        target: 'skill.acr',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'to keep your balance',
          },
        },
      },
      {
        target: 'save.ref',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'to avoid falling',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked: 'Quadruped animal or magical beast',
        kind: 'unchecked',
      },
    ],
  },
  'Secret Language': {
    modifiers: [
      {
        target: 'skill.blf',
        bonusType: 'circumstance',
        value: 5,
        condition: {
          situation: {
            local:
              'to pass secret messages to another character with Secret Language',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        skillRanks: 'skill.blf',
        min: 1,
        kind: 'skillRanks',
      },
      {
        skillRanks: 'skill.lin',
        min: 1,
        kind: 'skillRanks',
      },
      {
        skillRanks: 'skill.sen',
        min: 1,
        kind: 'skillRanks',
      },
    ],
  },
  'Charging Hurler': {
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      {
        feat: 'pf1/8rsFtye3PwM6CKli',
        kind: 'feat',
      },
    ],
  },
  'Skill Focus (Linguistics)': {
    modifiers: [
      {
        target: 'skill.lin',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.lin / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  Confabulist: {
    modifiers: [
      {
        target: 'skill.blf',
        bonusType: 'untyped',
        value: -5,
        condition: {
          situation: {
            local:
              'on the immediate second attempt at the same deception after a failed Bluff',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        skillRanks: 'skill.blf',
        min: 9,
        kind: 'skillRanks',
      },
      {
        skillRanks: 'skill.sen',
        min: 9,
        kind: 'skillRanks',
      },
    ],
  },
  'Earth Child Style': {
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      {
        ability: 'wisdom',
        min: 13,
        kind: 'ability',
      },
      {
        anyOf: [
          {
            race: ['pf1/nEltI9y37rKJTeWo'],
            kind: 'race',
          },
          {
            race: ['pf1/efwHEwjvL9Z94MJI'],
            kind: 'race',
          },
        ],
      },
      {
        unchecked: 'defensive training racial trait',
        kind: 'unchecked',
      },
      {
        feat: 'pf1/2aTFNMs3pW6nUBlr',
        kind: 'feat',
      },
      {
        skillRanks: 'skill.acr',
        min: 3,
        kind: 'skillRanks',
      },
    ],
  },
  'Skill Focus (Knowledge [Engineering])': {
    modifiers: [
      {
        target: 'skill.ken',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.ken / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  Citystep: {
    modifiers: [
      {
        target: 'skill.ste',
        bonusType: 'circumstance',
        value: 5,
        condition: {
          situation: {
            local: 'Using a crowd as cover',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        skillRanks: 'skill.ste',
        min: 1,
        kind: 'skillRanks',
      },
      {
        race: ['pf1/cCepRrfH5SalFfT4'],
        kind: 'race',
      },
    ],
  },
  'Barracuda Style': {
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      {
        ability: 'wisdom',
        min: 13,
        kind: 'ability',
      },
      {
        feat: 'pf1/2aTFNMs3pW6nUBlr',
        kind: 'feat',
      },
      {
        skillRanks: 'skill.acr',
        min: 3,
        kind: 'skillRanks',
      },
      {
        skillRanks: 'skill.swm',
        min: 3,
        kind: 'skillRanks',
      },
    ],
  },
  'Skill Focus (Bluff)': {
    modifiers: [
      {
        target: 'skill.blf',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.blf / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  'Skill Focus (Knowledge [Arcana])': {
    modifiers: [
      {
        target: 'skill.kar',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.kar / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  'Skill Focus (Knowledge [Nature])': {
    modifiers: [
      {
        target: 'skill.kna',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.kna / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  Warmonger: {
    modifiers: [
      {
        target: 'skill.blf',
        bonusType: 'competence',
        value: 4,
        condition: {
          situation: {
            local:
              'Convincing another character to go to war or attack a creature or group',
          },
        },
      },
      {
        target: 'skill.dip',
        bonusType: 'competence',
        value: 4,
        condition: {
          situation: {
            local:
              'Convincing another character to go to war or attack a creature or group',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        ability: 'charisma',
        min: 13,
        kind: 'ability',
      },
      {
        race: ['pf1/19JcztRuEWbrOqQW'],
        kind: 'race',
      },
    ],
  },
  'All-Consuming Swing': {
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      {
        ability: 'strength',
        min: 13,
        kind: 'ability',
      },
      {
        feat: 'pf1/FUW5mIXHNBBIQ1Sq',
        kind: 'feat',
      },
      {
        feat: 'pf1/Zeq6RWYv5otvg8q7',
        kind: 'feat',
      },
      {
        feat: 'pf1/26k1Gi7t5BoqxhIj',
        kind: 'feat',
      },
      {
        bab: 8,
        kind: 'bab',
      },
    ],
  },
  'Skill Focus (Survival)': {
    modifiers: [
      {
        target: 'skill.sur',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.sur / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  'Skill Focus (Ride)': {
    modifiers: [
      {
        target: 'skill.rid',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.rid / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  'Skill Focus (Swim)': {
    modifiers: [
      {
        target: 'skill.swm',
        bonusType: 'untyped',
        value: {
          formula: '3 + 3 * min(1, floor(@skillRanks.swm / 10))',
        },
      },
    ],
    situationalNotes: [{}],
  },
  'Fey Friend': {
    modifiers: [
      {
        target: 'skill.blf',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'Against fey',
          },
        },
      },
      {
        target: 'skill.dip',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'Against fey',
          },
        },
      },
      {
        target: 'skill.sen',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'Against fey',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked: 'Worshiper of one of the Eldest',
        kind: 'unchecked',
      },
    ],
  },
  Torchbearer: {
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    prerequisites: [
      {
        characterLevel: 5,
        kind: 'characterLevel',
      },
    ],
  },
  'Artifact Hunter': {
    modifiers: [
      {
        target: 'skill.umd',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local:
              'Emulating a class feature, ability score, race or alignment; fewer than 10 Use Magic Device ranks',
          },
        },
      },
      {
        target: 'skill.umd',
        bonusType: 'untyped',
        value: 4,
        condition: {
          situation: {
            local:
              'Emulating a class feature, ability score, race or alignment; at least 10 Use Magic Device ranks',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked:
          'You must have come within sight of a legendary artifact at some point in your past',
        kind: 'unchecked',
      },
    ],
  },
  'Ghost Whisperer': {
    modifiers: [
      {
        target: 'skill.blf',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'Against undead creatures or when speaking Necril',
          },
        },
      },
      {
        target: 'skill.dip',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'Against undead creatures or when speaking Necril',
          },
        },
      },
      {
        target: 'skill.int',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'Against undead creatures or when speaking Necril',
          },
        },
      },
      {
        target: 'skill.sen',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'Against undead creatures or when speaking Necril',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked: 'Ability to cast 3rd-level spells',
        kind: 'unchecked',
      },
    ],
  },
  Client: {
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked:
          "The character must own a business that can supply a single type of good worth 10 gp or more in bulk to a Keleshite merchant house, or a business that can donate a unique rare good (an antique, an object of archeological interest, an artwork, or a magical weapon) of the patron's choice at least once per month",
        kind: 'unchecked',
      },
    ],
  },
  'Vigilant Eidolon': {
    modifiers: [
      {
        target: 'skill.per',
        bonusType: 'untyped',
        value: 4,
        condition: {
          situation: {
            local:
              'Eidolon in reach, neither helpless nor unconscious; fewer than 10 Perception ranks',
          },
        },
      },
      {
        target: 'skill.per',
        bonusType: 'untyped',
        value: 8,
        condition: {
          situation: {
            local:
              'Eidolon in reach, neither helpless nor unconscious; at least 10 Perception ranks',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked: 'Eidolon class feature',
        kind: 'unchecked',
      },
    ],
  },
  'Weather Eye': {
    modifiers: [
      {
        target: 'skill.sur',
        bonusType: 'untyped',
        value: 4,
        condition: {
          situation: {
            local: 'To predict weather',
          },
        },
      },
      {
        target: 'save.fort',
        bonusType: 'untyped',
        value: 1,
        condition: {
          situation: {
            local: 'To avoid effects of extreme weather',
          },
        },
      },
      {
        target: 'save.ref',
        bonusType: 'untyped',
        value: 1,
        condition: {
          situation: {
            local: 'To avoid effects of extreme weather',
          },
        },
      },
      {
        target: 'save.will',
        bonusType: 'untyped',
        value: 1,
        condition: {
          situation: {
            local: 'To avoid effects of extreme weather',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        skillRanks: 'skill.sur',
        min: 3,
        kind: 'skillRanks',
      },
      {
        unchecked: 'must worship nature',
        kind: 'unchecked',
      },
    ],
  },
  "Death's Suitor": {
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked: 'Risen Guard 20 TPA',
        kind: 'unchecked',
      },
    ],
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
  'Carrion Feeder': {
    modifiers: [
      {
        target: 'saves',
        bonusType: 'racial',
        value: 2,
        condition: {
          situation: {
            local: 'Against diseases',
          },
        },
      },
      {
        target: 'saves',
        bonusType: 'racial',
        value: 2,
        condition: {
          situation: {
            local: 'Against ingested poisons',
          },
        },
      },
      {
        target: 'skill.sur',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'Finding food only for yourself',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        race: ['pf1/yAS41rHv0WzDmuRm'],
        kind: 'race',
      },
    ],
  },
  'Brain Eater': {
    modifiers: [
      {
        target: 'skills',
        bonusType: 'insight',
        value: 2,
        condition: {
          situation: {
            local:
              'Within 1 hour after Brain Eater successfully consumes an eligible brain',
          },
        },
      },
      {
        target: 'save.will',
        bonusType: 'insight',
        value: 2,
        condition: {
          situation: {
            local:
              'Within 1 hour after Brain Eater successfully consumes an eligible brain',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked: 'Ghoul',
        kind: 'unchecked',
      },
      {
        ability: 'intelligence',
        min: 17,
        kind: 'ability',
      },
    ],
  },
  'Cornugon Shield': {
    modifiers: [
      {
        target: 'ac.other',
        bonusType: 'shield',
        value: 1,
        condition: {
          situation: {
            local:
              'wielding a spiked chain without fighting defensively or using total defense',
          },
        },
      },
      {
        target: 'ac.other',
        bonusType: 'shield',
        value: 2,
        condition: {
          situation: {
            local:
              'wielding a spiked chain while fighting defensively or using total defense',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        ability: 'dexterity',
        min: 15,
        kind: 'ability',
      },
      {
        feat: 'pf1/n250dFlbykAIAg5Z',
        choice: 'spiked chain',
        kind: 'feat',
      },
    ],
  },
  'Studied Expertise': {
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked: 'Inspirational expertise investigator talent',
        kind: 'unchecked',
      },
    ],
  },
} as const;

const expectPinnedFields = pinnedFieldsCheck(pinnedFields);

/**
 * `expectPinned` of the shared setup over a definition's rule-bearing fields
 * with each Situational Note's text left out (fix r1): its Notes' number,
 * targets, Situations and conditions are pinned, its wording is the catalog
 * digest's.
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
 * (`situation`), its rule-bearing fields pinned; with its class on the
 * committed notice register (captured at c361898a) where the batch test
 * checked its disposition, `null` where it did not.
 */
function pinnedDefinition(
  batch: FeatBatch,
  name: PinnedFeat,
  gate: RegisterClass | null,
) {
  const definition = featBatch(entries, batch).definition(name, 'situation');
  expectPinned(name, definition);
  if (gate !== null)
    expect(registerClasses.get(definition.ruleIdentity), name).toEqual(gate);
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
  {
    definition,
    name,
    copiedFrom,
  }: { definition: FeatDefinition; name: string; copiedFrom?: DefinitionId },
) {
  return t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'character',
      characterId: scope.characterId,
      ...definition,
      name,
      ...(copiedFrom ? { copiedFrom } : {}),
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

/** The client preview of the saved sheet with the selection's feat replaced. */
function stagedReplacement(
  saved: ClientSheet,
  entryId: EntryId,
  catalogEntryId: DefinitionId,
) {
  return calculateCharacterSheetPreview(saved, {
    entries: saved.entries.map((row) =>
      row._id === entryId ? { ...row, catalogEntryId } : row,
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

/** The saved selection holds the given feat, switched on or off. */
async function expectFinalSelection(
  { owner, scope }: Setup,
  entryId: EntryId,
  expected: { active: boolean; catalogEntryId: DefinitionId },
) {
  expect(
    (await owner.query(api.characterSheet.read, scope))?.entries.find(
      (row) => row._id === entryId,
    ),
  ).toMatchObject(expected);
}

/**
 * The feats351 to feats354 tests' further refusal: a definition installed on
 * another Character of the campaign cannot be selected on this one.
 */
async function expectForeignCharacterRefusal(
  { t, owner, member, scope }: Setup,
  definition: FeatDefinition,
) {
  const foreignCharacter = await owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId: scope.campaignId,
    name: 'Other Character',
    kind: 'pc',
    operationId: 'other-character',
  });
  const foreignCharacterDefinition = await t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'character',
      characterId: foreignCharacter,
      ...definition,
      stacksWithItself: false,
    }),
  );
  await expect(
    member.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: foreignCharacterDefinition,
      operationId: 'foreign-character-definition',
    }),
  ).rejects.toThrow('Catalog Entry does not belong to this Character');
}

/**
 * The steps the feats350 to feats355 tests shared after the first feat was
 * listed: a catalog copy of it selected beside it and Skill Focus
 * (Linguistics) of feats-349, the copy switched off, the original off and on
 * again, and Skill Focus (Linguistics) switched off; `totals` are the
 * expected totals on the first feat's target (both selected, the copy off,
 * the original off). It returns the copy's ID, its selection and the
 * Situations the totals are read under.
 */
async function mixedCopies(
  setup: Setup,
  {
    focus,
    focusId,
    selectedId,
    target,
    copyName,
    copyOperation,
    situations,
    totals,
  }: {
    focus: FeatDefinition;
    focusId: DefinitionId;
    selectedId: EntryId;
    target: string;
    copyName: string;
    copyOperation: string;
    situations: (
      duplicateId: EntryId,
    ) => Parameters<typeof calculateCharacterSheetPreview>[2];
    totals: readonly [number, number, number];
  },
) {
  const copyId = await insertCopy(setup, {
    definition: focus,
    name: copyName,
    copiedFrom: focusId,
  });
  const duplicateId = await selectEntry(setup, copyId, copyOperation);
  const linguisticId = await setup.insert(
    pinnedDefinition('feats-349', 'Skill Focus (Linguistics)', null),
  );
  const otherId = await selectEntry(setup, linguisticId, 'select-other-skill');
  // #724: Skill Focus (Linguistics) applies its +3 with no Situation.
  const mixedSaved = await setup.readClient();
  const mixedOptions = situations(duplicateId);
  expect(previewTotal(mixedSaved, target, mixedOptions)).toBe(totals[0]);
  expect(previewTotal(mixedSaved, 'skill.lin', mixedOptions)).toBe(3);
  await editSelection(setup, {
    entryId: duplicateId,
    active: false,
    operationId: 'disable-high-copy',
  });
  const lowerSaved = await setup.readClient();
  expect(previewTotal(lowerSaved, target, mixedOptions)).toBe(totals[1]);
  await editSelection(setup, {
    entryId: selectedId,
    active: false,
    operationId: 'disable-original',
  });
  const inactiveFocus = await setup.readClient();
  expect(previewTotal(inactiveFocus, target, mixedOptions)).toBe(totals[2]);
  expect(previewTotal(inactiveFocus, 'skill.lin', mixedOptions)).toBe(3);
  await editSelection(setup, {
    entryId: selectedId,
    active: true,
    operationId: 'restore-original',
  });
  await editSelection(setup, {
    entryId: otherId,
    active: false,
    operationId: 'disable-other-skill',
  });
  return { copyId, duplicateId, mixedOptions };
}

/**
 * The feats352 to feats354 tests' replacement with the copy still selected:
 * the copy is switched on again and the original's feat replaced (no
 * `active`, as those tests sent); the copy alone still contributes `total`
 * on the target and no contribution is the replaced selection's; both
 * definitions are listed as installed; the copy switched off leaves 0.
 */
async function replaceBesideCopy(
  setup: Setup,
  {
    focus,
    focusId,
    copyId,
    copyName,
    duplicateId,
    selectedId,
    replacementId,
    target,
    mixedOptions,
    total,
  }: {
    focus: FeatDefinition;
    focusId: DefinitionId;
    copyId: DefinitionId;
    copyName: string;
    duplicateId: EntryId;
    selectedId: EntryId;
    replacementId: DefinitionId;
    target: string;
    mixedOptions: Parameters<typeof calculateCharacterSheetPreview>[2];
    total: number;
  },
) {
  await editSelection(setup, {
    entryId: duplicateId,
    active: true,
    operationId: 'restore-high-copy-before-replacement',
  });
  await replaceFeat(setup, selectedId, { catalogEntryId: replacementId });
  const replaced = await setup.readClient();
  expect(replaced.entries.find((row) => row._id === selectedId)).toMatchObject({
    active: true,
    catalogEntryId: replacementId,
  });
  expect(replaced.entries.find((row) => row._id === duplicateId)).toMatchObject(
    { active: true, catalogEntryId: copyId },
  );
  const replacedPreview = calculateCharacterSheetPreview(
    replaced,
    {},
    mixedOptions,
  );
  const breakdowns: Record<
    string,
    {
      total: number;
      applied: { sheetEntryId: string }[];
      suppressed: { sheetEntryId: string }[];
    }
  > = replacedPreview.breakdowns;
  const breakdown = breakdowns[target];
  if (!breakdown) throw new Error(`No ${target} breakdown`);
  // The remaining copy still contributes; replacing the original selection
  // must remove only that selection's contribution.
  expect(breakdown.total).toBe(total);
  expect(breakdown.applied).toContainEqual(
    expect.objectContaining({ sheetEntryId: duplicateId, value: total }),
  );
  for (const contribution of [...breakdown.applied, ...breakdown.suppressed])
    expect(contribution.sheetEntryId).not.toBe(selectedId);
  expect(await listed(setup, focusId)).toMatchObject(focus);
  expect(await listed(setup, copyId)).toMatchObject({
    ...focus,
    name: copyName,
    copiedFrom: focusId,
  });
  await editSelection(setup, {
    entryId: duplicateId,
    active: false,
    operationId: 'disable-remaining-focus-copy',
  });
  const noFocus = await setup.readClient();
  expect(previewTotal(noFocus, target, mixedOptions)).toBe(0);
}

/**
 * The feats348 to feats355 tests' last steps: the selection's feat replaced
 * by the third (no `active`), the client preview staged on the first saved
 * sheet before it equal to the saved sheet after it; the third feat's
 * Situation (its first Modifier's) on the selection gives `scoped` on its
 * target, 0 without it, 0 on another holder and 0 with the selection off;
 * then the shared refusals and the final selection, off with the third feat.
 */
async function replaceWithThird(
  setup: Setup,
  {
    saved,
    selectedId,
    third,
    thirdId,
    target,
    scoped,
    foreignCharacter,
  }: {
    saved: ClientSheet;
    selectedId: EntryId;
    third: FeatDefinition;
    thirdId: DefinitionId;
    target: string;
    scoped: number;
    /**
     * The definition the feats351 to feats354 tests installed on another
     * Character, `null` for the batch tests that installed none.
     */
    foreignCharacter: FeatDefinition | null;
  },
) {
  const staged = stagedReplacement(saved, selectedId, thirdId);
  await replaceFeat(setup, selectedId, { catalogEntryId: thirdId });
  const thirdSaved = await setup.readClient();
  expect(staged.derivedStatistics).toEqual(
    thirdSaved.calculated.derivedStatistics,
  );
  const scope = at(third, 0, selectedId);
  const breakdowns: Record<string, { total: number }> =
    thirdSaved.calculated.breakdowns;
  expect(breakdowns[target]?.total).toBe(0);
  expect(previewTotal(thirdSaved, target, { situations: [scope] })).toBe(
    scoped,
  );
  expect(
    previewTotal(thirdSaved, target, {
      situations: [{ ...scope, sheetEntryId: 'other' }],
    }),
  ).toBe(0);
  await toggle(setup, selectedId, false);
  const inactive = await setup.readClient();
  expect(previewTotal(inactive, target, { situations: [scope] })).toBe(0);
  await setup.expectForeignAndAnonymousRefusals(selectedId, third);
  if (foreignCharacter)
    await expectForeignCharacterRefusal(setup, foreignCharacter);
  await setup.expectRefusals(selectedId, true);
  await expectFinalSelection(setup, selectedId, {
    active: false,
    catalogEntryId: thirdId,
  });
}

/**
 * The feats348 to feats355 tests' second feat in place of the first (no
 * `active`): nothing it names applies to ranged or melee attacks or AC,
 * saved or previewed charging, and it is listed as installed.
 */
async function replaceWithRestated(
  setup: Setup,
  {
    selectedId,
    second,
    secondId,
  }: { selectedId: EntryId; second: FeatDefinition; secondId: DefinitionId },
) {
  await replaceFeat(setup, selectedId, { catalogEntryId: secondId });
  const secondSaved = await setup.readClient();
  for (const projected of [
    secondSaved.calculated,
    calculateCharacterSheetPreview(
      secondSaved,
      {},
      { situations: ['charging'] },
    ),
  ]) {
    expect(projected.breakdowns['attack.ranged'].total).toBe(0);
    expect(projected.breakdowns['attack.melee'].total).toBe(0);
    expect(projected.breakdowns['ac.other'].total).toBe(0);
  }
  expect(await listed(setup, secondId)).toMatchObject(second);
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

/** A Skill Focus definition's one Modifier (#724), the formula a literal. */
function skillFocusModifiers(target: string, formula: string) {
  return [{ target, bonusType: 'untyped', value: { formula } }];
}

/**
 * The first feat selected on an all-10 sheet: its saved current and
 * permanent totals on the target are `total`, and the client preview's
 * derived statistics equal the saved sheet's.
 */
async function selectFirst(
  setup: Setup,
  {
    focusId,
    target,
    total,
  }: { focusId: DefinitionId; target: string; total: number },
) {
  await baseScores(setup);
  const selectedId = await setup.select(focusId);
  const saved = await setup.readClient();
  const current: Record<string, { total: number }> =
    saved.calculated.breakdowns;
  const permanent: Record<string, { total: number }> =
    saved.permanentCalculated.breakdowns;
  expect(current[target]?.total).toBe(total);
  expect(permanent[target]?.total).toBe(total);
  expect(calculateCharacterSheetPreview(saved).derivedStatistics).toEqual(
    saved.calculated.derivedStatistics,
  );
  return { selectedId, saved };
}

/** The feats351 and feats352 tests' three Skill Focus feats each. */
const skillFocusRows = {
  'feats-351': [
    [
      'Skill Focus (Bluff)',
      'skill.blf',
      '3 + 3 * min(1, floor(@skillRanks.blf / 10))',
    ],
    [
      'Skill Focus (Knowledge [Arcana])',
      'skill.kar',
      '3 + 3 * min(1, floor(@skillRanks.kar / 10))',
    ],
    [
      'Skill Focus (Knowledge [Nature])',
      'skill.kna',
      '3 + 3 * min(1, floor(@skillRanks.kna / 10))',
    ],
  ],
  'feats-352': [
    [
      'Skill Focus (Survival)',
      'skill.sur',
      '3 + 3 * min(1, floor(@skillRanks.sur / 10))',
    ],
    [
      'Skill Focus (Ride)',
      'skill.rid',
      '3 + 3 * min(1, floor(@skillRanks.rid / 10))',
    ],
    [
      'Skill Focus (Swim)',
      'skill.swm',
      '3 + 3 * min(1, floor(@skillRanks.swm / 10))',
    ],
  ],
} as const satisfies Record<
  string,
  readonly (readonly [PinnedFeat, string, string])[]
>;

const sheetRows: FeatRow[] = [
  {
    batch: 'feats-348',
    title:
      'Sure-Footed, then Charging Hurler and Secret Language in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before the last replacement is saved, the falling Reflex +2, no charging attack or AC and the secret-message Bluff +5 follow the selection, and others are refused',
    async check(setup) {
      const focus = pinnedDefinition('feats-348', 'Sure-Footed', {
        class: 'admitted',
        missingNotices: [],
      });
      const secretLanguage = pinnedDefinition('feats-348', 'Secret Language', {
        class: 'admitted',
        missingNotices: [],
      });
      const hurler = pinnedDefinition('feats-348', 'Charging Hurler', null);
      const focusId = await setup.insert(focus);
      const hurlerId = await setup.insert(hurler);
      const secretLanguageId = await setup.insert(secretLanguage);
      const { selectedId, saved } = await selectFirst(setup, {
        focusId,
        target: 'save.ref',
        total: 0,
      });
      expect(
        previewTotal(saved, 'save.ref', {
          situations: [at(focus, 1, selectedId)],
        }),
      ).toBe(2);
      expect(await listed(setup, focusId)).toMatchObject(focus);
      await replaceWithRestated(setup, {
        selectedId,
        second: hurler,
        secondId: hurlerId,
      });
      await replaceWithThird(setup, {
        saved,
        selectedId,
        third: secretLanguage,
        thirdId: secretLanguageId,
        target: 'skill.blf',
        scoped: 5,
        foreignCharacter: null,
      });
      await expectInstalled(setup, 3);
    },
  },
  {
    batch: 'feats-349',
    title:
      'Skill Focus (Linguistics), then Earth Child Style and Confabulist in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before the last replacement is saved, the +3 Linguistics, no charging attack or AC and the retry Bluff −5 follow the selection, and others are refused',
    async check(setup) {
      const focus = pinnedDefinition('feats-349', 'Skill Focus (Linguistics)', {
        class: 'admitted',
        missingNotices: [],
      });
      const confabulist = pinnedDefinition('feats-349', 'Confabulist', {
        class: 'admitted',
        missingNotices: [],
      });
      const style = pinnedDefinition('feats-349', 'Earth Child Style', null);
      const focusId = await setup.insert(focus);
      const styleId = await setup.insert(style);
      const confabulistId = await setup.insert(confabulist);
      // #724: no ranks and the skill's ability at 10, so Skill Focus adds +3
      // with nothing selected.
      const { selectedId, saved } = await selectFirst(setup, {
        focusId,
        target: 'skill.lin',
        total: 3,
      });
      expect(focus.modifiers).toEqual(
        skillFocusModifiers(
          'skill.lin',
          '3 + 3 * min(1, floor(@skillRanks.lin / 10))',
        ),
      );
      expect(previewTotal(saved, 'skill.lin')).toBe(3);
      expect(await listed(setup, focusId)).toMatchObject(focus);
      await replaceWithRestated(setup, {
        selectedId,
        second: style,
        secondId: styleId,
      });
      await replaceWithThird(setup, {
        saved,
        selectedId,
        third: confabulist,
        thirdId: confabulistId,
        target: 'skill.blf',
        scoped: -5,
        foreignCharacter: null,
      });
      await expectInstalled(setup, 3);
    },
  },
  {
    batch: 'feats-350',
    title:
      'Skill Focus (Knowledge [Engineering]) with a catalog copy and Skill Focus (Linguistics) beside it, then Barracuda Style and Citystep in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before the last replacement is saved, one +3 for both copies, no charging attack or AC and the urban Stealth +5 follow the selections, and others are refused',
    async check(setup) {
      const focus = pinnedDefinition(
        'feats-350',
        'Skill Focus (Knowledge [Engineering])',
        { class: 'admitted', missingNotices: [] },
      );
      const citystep = pinnedDefinition('feats-350', 'Citystep', {
        class: 'held',
        missingNotices: [],
      });
      const style = pinnedDefinition('feats-350', 'Barracuda Style', null);
      const focusId = await setup.insert(focus);
      const styleId = await setup.insert(style);
      const citystepId = await setup.insert(citystep);
      const { selectedId, saved } = await selectFirst(setup, {
        focusId,
        target: 'skill.ken',
        total: 3,
      });
      expect(focus.modifiers).toEqual(
        skillFocusModifiers(
          'skill.ken',
          '3 + 3 * min(1, floor(@skillRanks.ken / 10))',
        ),
      );
      expect(previewTotal(saved, 'skill.ken')).toBe(3);
      expect(await listed(setup, focusId)).toMatchObject(focus);
      // #724: both copies apply +3 (no ranks) with nothing selected; one Source.
      await mixedCopies(setup, {
        focus,
        focusId,
        selectedId,
        target: 'skill.ken',
        copyName: 'Engineering Catalog Copy',
        copyOperation: 'second-engineering',
        situations: () => ({}),
        totals: [3, 3, 0],
      });
      await replaceWithRestated(setup, {
        selectedId,
        second: style,
        secondId: styleId,
      });
      await replaceWithThird(setup, {
        saved,
        selectedId,
        third: citystep,
        thirdId: citystepId,
        target: 'skill.ste',
        scoped: 5,
        foreignCharacter: null,
      });
      await expectInstalled(setup, 4);
    },
  },
  ...skillFocusRows['feats-351'].map(
    ([name, target, formula]): FeatRow => ({
      batch: 'feats-351',
      title: `saved ${name} with a catalog copy and Skill Focus (Linguistics) beside it, then All-Consuming Swing and Warmonger in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before the last replacement is saved, one +3 for both copies, no charging attack or AC and the challenged-foe Bluff +4 follow the selections, and others, and another Character's definition, are refused`,
      async check(setup) {
        const focus = pinnedDefinition('feats-351', name, {
          class: 'admitted',
          missingNotices: [],
        });
        const warmonger = pinnedDefinition('feats-351', 'Warmonger', {
          class: 'held',
          missingNotices: [],
        });
        const swing = pinnedDefinition(
          'feats-351',
          'All-Consuming Swing',
          null,
        );
        const focusId = await setup.insert(focus);
        const swingId = await setup.insert(swing);
        const warmongerId = await setup.insert(warmonger);
        // #724: no ranks and the skill's ability at 10, so Skill Focus adds
        // +3 with nothing selected.
        const { selectedId, saved } = await selectFirst(setup, {
          focusId,
          target,
          total: 3,
        });
        expect(focus.modifiers).toEqual(skillFocusModifiers(target, formula));
        expect(previewTotal(saved, target)).toBe(3);
        expect(await listed(setup, focusId)).toMatchObject(focus);
        // #724: both copies apply +3 (no ranks) with nothing selected; one
        // Source.
        await mixedCopies(setup, {
          focus,
          focusId,
          selectedId,
          target,
          copyName: 'Skill Focus Catalog Copy',
          copyOperation: 'second-skill-focus',
          situations: () => ({}),
          totals: [3, 3, 0],
        });
        await replaceWithRestated(setup, {
          selectedId,
          second: swing,
          secondId: swingId,
        });
        await replaceWithThird(setup, {
          saved,
          selectedId,
          third: warmonger,
          thirdId: warmongerId,
          target: 'skill.blf',
          scoped: 4,
          foreignCharacter: focus,
        });
        await expectInstalled(setup, 4);
      },
    }),
  ),
  ...skillFocusRows['feats-352'].map(
    ([name, target, formula]): FeatRow => ({
      batch: 'feats-352',
      title: `saved ${name} with a catalog copy and Skill Focus (Linguistics) beside it, then Torchbearer beside the copy and Fey Friend in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before the last replacement is saved, one +3 for both copies and for the copy alone, and the fey-interaction Bluff +2 follow the selections, and others, and another Character's definition, are refused`,
      async check(setup) {
        const focus = pinnedDefinition('feats-352', name, {
          class: 'admitted',
          missingNotices: [],
        });
        const feyFriend = pinnedDefinition('feats-352', 'Fey Friend', {
          class: 'admitted',
          missingNotices: [],
        });
        const torchbearer = pinnedDefinition('feats-352', 'Torchbearer', null);
        const focusId = await setup.insert(focus);
        const torchbearerId = await setup.insert(torchbearer);
        const feyFriendId = await setup.insert(feyFriend);
        // #724: no ranks and the skill's ability at 10, so Skill Focus adds
        // +3 with nothing selected.
        const { selectedId, saved } = await selectFirst(setup, {
          focusId,
          target,
          total: 3,
        });
        expect(focus.modifiers).toEqual(skillFocusModifiers(target, formula));
        expect(previewTotal(saved, target)).toBe(3);
        expect(await listed(setup, focusId)).toMatchObject(focus);
        // #724: both copies apply +3 (no ranks) with nothing selected; one
        // Source.
        const { copyId, duplicateId, mixedOptions } = await mixedCopies(setup, {
          focus,
          focusId,
          selectedId,
          target,
          copyName: 'Skill Focus Catalog Copy',
          copyOperation: 'second-skill-focus',
          situations: () => ({}),
          totals: [3, 3, 0],
        });
        await replaceBesideCopy(setup, {
          focus,
          focusId,
          copyId,
          copyName: 'Skill Focus Catalog Copy',
          duplicateId,
          selectedId,
          replacementId: torchbearerId,
          target,
          mixedOptions,
          total: 3,
        });
        expect(await listed(setup, torchbearerId)).toMatchObject(torchbearer);
        await replaceWithThird(setup, {
          saved,
          selectedId,
          third: feyFriend,
          thirdId: feyFriendId,
          target: 'skill.blf',
          scoped: 2,
          foreignCharacter: focus,
        });
        await expectInstalled(setup, 4);
      },
    }),
  ),
  {
    batch: 'feats-353',
    title:
      "saved Artifact Hunter with a catalog copy and Skill Focus (Linguistics) beside it, then Client beside the copy and Ghost Whisperer in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before the last replacement is saved, the artifact Use Magic Device +2 or +4 for both copies and +4 for the copy alone, and the ghost Bluff +2 follow the selections, and others, and another Character's definition, are refused",
    async check(setup) {
      const focus = pinnedDefinition('feats-353', 'Artifact Hunter', {
        class: 'admitted',
        missingNotices: [],
      });
      const ghost = pinnedDefinition('feats-353', 'Ghost Whisperer', {
        class: 'admitted',
        missingNotices: [],
      });
      const client = pinnedDefinition('feats-353', 'Client', null);
      const focusId = await setup.insert(focus);
      const clientId = await setup.insert(client);
      const ghostId = await setup.insert(ghost);
      const { selectedId, saved } = await selectFirst(setup, {
        focusId,
        target: 'skill.umd',
        total: 0,
      });
      expect(
        previewTotal(saved, 'skill.umd', {
          situations: [at(focus, 1, selectedId)],
        }),
      ).toBe(4);
      expect(await listed(setup, focusId)).toMatchObject(focus);
      const { copyId, duplicateId, mixedOptions } = await mixedCopies(setup, {
        focus,
        focusId,
        selectedId,
        target: 'skill.umd',
        copyName: 'Artifact Hunter Catalog Copy',
        copyOperation: 'second-skill-focus',
        situations: (duplicateId) => ({
          situations: [at(focus, 0, selectedId), at(focus, 1, duplicateId)],
        }),
        totals: [4, 2, 0],
      });
      await replaceBesideCopy(setup, {
        focus,
        focusId,
        copyId,
        copyName: 'Artifact Hunter Catalog Copy',
        duplicateId,
        selectedId,
        replacementId: clientId,
        target: 'skill.umd',
        mixedOptions,
        total: 4,
      });
      expect(await listed(setup, clientId)).toMatchObject(client);
      await replaceWithThird(setup, {
        saved,
        selectedId,
        third: ghost,
        thirdId: ghostId,
        target: 'skill.blf',
        scoped: 2,
        foreignCharacter: focus,
      });
      await expectInstalled(setup, 4);
    },
  },
  {
    batch: 'feats-354',
    title:
      "saved Vigilant Eidolon with a catalog copy and Skill Focus (Linguistics) beside it, then Death's Suitor beside the copy and Weather Eye in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before the last replacement is saved, the eidolon Perception +4 or +8 for both copies and +8 for the copy alone, and the weather-prediction Survival +4 follow the selections, and others, and another Character's definition, are refused",
    async check(setup) {
      const focus = pinnedDefinition('feats-354', 'Vigilant Eidolon', {
        class: 'admitted',
        missingNotices: [],
      });
      const weatherEye = pinnedDefinition('feats-354', 'Weather Eye', {
        class: 'admitted',
        missingNotices: [],
      });
      const deathsSuitor = pinnedDefinition(
        'feats-354',
        "Death's Suitor",
        null,
      );
      const focusId = await setup.insert(focus);
      const deathsSuitorId = await setup.insert(deathsSuitor);
      const weatherEyeId = await setup.insert(weatherEye);
      const { selectedId, saved } = await selectFirst(setup, {
        focusId,
        target: 'skill.per',
        total: 0,
      });
      expect(
        previewTotal(saved, 'skill.per', {
          situations: [at(focus, 1, selectedId)],
        }),
      ).toBe(8);
      expect(await listed(setup, focusId)).toMatchObject(focus);
      const { copyId, duplicateId, mixedOptions } = await mixedCopies(setup, {
        focus,
        focusId,
        selectedId,
        target: 'skill.per',
        copyName: 'Vigilant Eidolon Catalog Copy',
        copyOperation: 'second-vigilant-eidolon',
        situations: (duplicateId) => ({
          situations: [at(focus, 0, selectedId), at(focus, 1, duplicateId)],
        }),
        totals: [8, 4, 0],
      });
      await replaceBesideCopy(setup, {
        focus,
        focusId,
        copyId,
        copyName: 'Vigilant Eidolon Catalog Copy',
        duplicateId,
        selectedId,
        replacementId: deathsSuitorId,
        target: 'skill.per',
        mixedOptions,
        total: 8,
      });
      expect(await listed(setup, deathsSuitorId)).toMatchObject(deathsSuitor);
      await replaceWithThird(setup, {
        saved,
        selectedId,
        third: weatherEye,
        thirdId: weatherEyeId,
        target: 'skill.sur',
        scoped: 4,
        foreignCharacter: focus,
      });
      await expectInstalled(setup, 4);
    },
  },
  {
    batch: 'feats-355',
    title:
      'Skill Focus (Climb) with a catalog copy and Skill Focus (Linguistics) beside it, then Brain Eater and Carrion Feeder in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before the last replacement is saved, one +3 for both copies, no charging attack or AC and the disease Fortitude +2 follow the selections, and others are refused',
    async check(setup) {
      const focus = pinnedDefinition('feats-355', 'Skill Focus (Climb)', {
        class: 'admitted',
        missingNotices: [],
      });
      const carrion = pinnedDefinition('feats-355', 'Carrion Feeder', {
        class: 'admitted',
        missingNotices: [],
      });
      const brainEater = pinnedDefinition('feats-355', 'Brain Eater', null);
      const focusId = await setup.insert(focus);
      const brainEaterId = await setup.insert(brainEater);
      const carrionId = await setup.insert(carrion);
      const { selectedId, saved } = await selectFirst(setup, {
        focusId,
        target: 'skill.clm',
        total: 3,
      });
      expect(focus.modifiers).toEqual(
        skillFocusModifiers(
          'skill.clm',
          '3 + 3 * min(1, floor(@skillRanks.clm / 10))',
        ),
      );
      expect(previewTotal(saved, 'skill.clm')).toBe(3);
      expect(await listed(setup, focusId)).toMatchObject(focus);
      // #724: both copies apply +3 (no ranks) with nothing selected; one Source.
      await mixedCopies(setup, {
        focus,
        focusId,
        selectedId,
        target: 'skill.clm',
        copyName: 'Climb Catalog Copy',
        copyOperation: 'second-engineering',
        situations: () => ({}),
        totals: [3, 3, 0],
      });
      await replaceWithRestated(setup, {
        selectedId,
        second: brainEater,
        secondId: brainEaterId,
      });
      await replaceWithThird(setup, {
        saved,
        selectedId,
        third: carrion,
        thirdId: carrionId,
        target: 'save.fort',
        scoped: 2,
        foreignCharacter: null,
      });
      await expectInstalled(setup, 4);
    },
  },
  {
    batch: 'feats-356',
    title:
      'Cornugon Shield with a catalog copy, then Studied Expertise and Skill Focus (Climb) of feats-355 in its place: listed as installed, the derived statistics of the client preview equal those of the saved sheet, also before Studied Expertise is saved, the shield-branch AC +1 or +2 once for both copies, nothing for the recipient rule and the +3 Climb follow the selections, others are refused, and no legal inputs are published',
    async check(setup) {
      const { t, scope } = setup;
      await baseScores(setup);
      const shield = pinnedDefinition('feats-356', 'Cornugon Shield', {
        class: 'admitted',
        missingNotices: [],
      });
      const studied = pinnedDefinition('feats-356', 'Studied Expertise', null);
      // Character-scoped fixtures exercise the bodies without a global release.
      const shieldId = await setup.insert(shield);
      const studiedId = await setup.insert(studied);
      const copyId = await insertCopy(setup, {
        definition: shield,
        name: 'Cornugon Catalog Copy',
      });
      const admittedId = await setup.insert(
        pinnedDefinition('feats-355', 'Skill Focus (Climb)', null),
      );
      const foreignId = await t.run((ctx) =>
        ctx.db.insert('catalogEntry', {
          scope: 'campaign',
          campaignId: setup.wrongCampaignId,
          ...shield,
          stacksWithItself: false,
        }),
      );
      const selectedId = await setup.select(shieldId);
      const saved = await setup.readClient();
      expect(saved.calculated.breakdowns['ac.other'].total).toBe(0);
      expect(calculateCharacterSheetPreview(saved).derivedStatistics).toEqual(
        saved.calculated.derivedStatistics,
      );
      const plain = at(shield, 0, selectedId);
      const defensive = at(shield, 1, selectedId);
      expect(previewTotal(saved, 'ac.other', { situations: [plain] })).toBe(1);
      expect(previewTotal(saved, 'ac.other', { situations: [defensive] })).toBe(
        2,
      );
      expect(
        previewTotal(saved, 'ac.other', {
          situations: [{ ...defensive, sheetEntryId: 'other-holder' }],
        }),
      ).toBe(0);
      expect(await listed(setup, shieldId)).toMatchObject(shield);
      const secondId = await selectEntry(setup, copyId, 'select-copy');
      const doubled = await setup.readClient();
      const options = {
        situations: [plain, { ...defensive, sheetEntryId: secondId }],
      };
      expect(previewTotal(doubled, 'ac.other', options)).toBe(2);
      await editSelection(setup, {
        entryId: secondId,
        active: false,
        operationId: 'disable-copy',
      });
      const disabledCopy = await setup.readClient();
      expect(previewTotal(disabledCopy, 'ac.other', options)).toBe(1);
      await editSelection(setup, {
        entryId: selectedId,
        active: false,
        operationId: 'disable-original',
      });
      const inactive = await setup.readClient();
      expect(previewTotal(inactive, 'ac.other', options)).toBe(0);
      const staged = stagedReplacement(saved, selectedId, studiedId);
      await replaceFeat(setup, selectedId, {
        catalogEntryId: studiedId,
        active: true,
      });
      const recipient = await setup.readClient();
      expect(staged.derivedStatistics).toEqual(
        recipient.calculated.derivedStatistics,
      );
      expect(recipient.calculated.breakdowns['attack.melee'].total).toBe(0);
      expect(recipient.calculated.breakdowns['attack.ranged'].total).toBe(0);
      expect(await listed(setup, studiedId)).toMatchObject(studied);
      // Existing #355 admission remains a separate control, outside #356 inventory.
      await replaceFeat(setup, selectedId, { catalogEntryId: admittedId });
      const admitted = await setup.readClient();
      // #724: its +3 applies with no ranks and nothing selected.
      expect(
        admitted.calculated.breakdowns['skill.clm'].applied,
      ).toContainEqual(
        expect.objectContaining({ sheetEntryId: selectedId, value: 3 }),
      );
      const noAccess = 'You do not have access to this org';
      await expect(
        setup.member.mutation(api.characterSheet.editSelection, {
          ...scope,
          entryId: selectedId,
          catalogEntryId: foreignId,
          operationId: 'foreign-entry',
        }),
      ).rejects.toThrow('Catalog Entry does not belong to this Character');
      await expect(
        setup.member.query(api.characterSheet.read, {
          ...scope,
          campaignId: setup.wrongCampaignId,
        }),
      ).rejects.toThrow('Character not found');
      for (const actor of [t, setup.outsider]) {
        await expect(
          actor.query(api.characterSheet.read, scope),
        ).rejects.toThrow(noAccess);
        await expect(
          actor.query(api.catalogCopies.list, scope),
        ).rejects.toThrow(noAccess);
        await expect(
          actor.mutation(api.characterSheet.editSelection, {
            ...scope,
            entryId: selectedId,
            active: false,
            operationId: 'denied-edit',
          }),
        ).rejects.toThrow(noAccess);
      }
      await expectFinalSelection(setup, selectedId, {
        active: true,
        catalogEntryId: admittedId,
      });
      await expectInstalled(setup, 3);
      expect(await t.query(api.catalogRelease.legalInputs, {})).toBeNull();
    },
  },
];

describe('the released feat integration rows', () => {
  test('cover the nine batch tests’ sheet tests, feats351 and feats352 with three Skill Focus feats each', () => {
    expect(sheetRows.map((row) => row.batch)).toEqual([
      'feats-348',
      'feats-349',
      'feats-350',
      'feats-351',
      'feats-351',
      'feats-351',
      'feats-352',
      'feats-352',
      'feats-352',
      'feats-353',
      'feats-354',
      'feats-355',
      'feats-356',
    ]);
  });

  for (const row of sheetRows)
    test(`${row.batch}: ${row.title}`, async () =>
      row.check(await setUp(row.batch)));
});

/**
 * The batch tests' release round trips (feats348 to feats355). Each read the
 * batch's frozen release (`release.json`); each row here builds its release
 * from its batch's feats of the sheet row, imported on their own, as a release
 * is built, on the committed notice register. `definitions` is the published
 * definitions' keys, a literal in release order, `requiredNotices` the
 * notices the release requires and `held` its holds report's count, each
 * captured at c361898a (pbl-attribution-readers/probe-part2/release-<batch>.json).
 */
type ReleaseRow = {
  batch: Exclude<FeatBatch, 'feats-356'>;
  feats: readonly [string, ...string[]];
  /** The number of entries its import emits: one per feat. */
  entries: number;
  definitions: readonly string[];
  requiredNotices: readonly [string, ...string[]];
  held: number;
};

const releaseRows: readonly ReleaseRow[] = [
  {
    batch: 'feats-348',
    feats: [
      'Sure-Footed',
      'Secret Language',
      'Charging Hurler',
      'Witch Knife (Mythic)',
    ],
    entries: 4,
    definitions: [
      'pf1-content/Pw3Lk60sTAhLaixx',
      'pf1-content/PzMe8e2iGno248GZ',
      'pf1-content/QTXygu0gK9R5jCTK',
      'pf1-content/RADDhLqKsKxEROeZ',
    ],
    requiredNotices: [
      'PZO1110',
      'PZO1117',
      'PZO1118',
      'PZO1126',
      'PZO1131',
      'pcgen:PZO9429',
      'pcgen:PZO9457',
    ],
    held: 0,
  },
  {
    batch: 'feats-349',
    feats: ['Skill Focus (Linguistics)', 'Confabulist', 'Earth Child Style'],
    entries: 3,
    definitions: [
      'pf1-content/RoPj7l8WXPKyqS4L',
      'pf1-content/S5iCMyQ7Hs0Rk5v9',
      'pf1-content/TA7qGwyL5uXk7dfP',
    ],
    requiredNotices: [
      'PZO1110',
      'PZO1118',
      'PZO1131',
      'pcgen:PZO1134',
      'pf1-content/notice/4a2997cd65e5ef1d1d0600226742692db8cc4ad6a4e6189b325bc10721fc0e00',
    ],
    held: 0,
  },
  {
    batch: 'feats-350',
    feats: [
      'Skill Focus (Knowledge [Engineering])',
      'Citystep',
      'Barracuda Style',
    ],
    entries: 3,
    definitions: ['pf1-content/UHGTb3NPHxp6v7yl'],
    requiredNotices: ['PZO1110'],
    held: 2,
  },
  {
    batch: 'feats-351',
    feats: [
      'Skill Focus (Bluff)',
      'Skill Focus (Knowledge [Arcana])',
      'Skill Focus (Knowledge [Nature])',
      'Warmonger',
      'All-Consuming Swing',
    ],
    entries: 5,
    definitions: [
      'pf1-content/Vi8Fh4JceKVHZ7jK',
      'pf1-content/Vvz4wGmyxEdAaJa0',
      'pf1-content/WMfe0yuef5IYgE7i',
      'pf1-content/WpBVJBVM75adw1we',
    ],
    requiredNotices: [
      'PZO1110',
      'PZO1117',
      'PZO1131',
      'pcgen:PZO9446',
      'pf1-content/notice/8143b52ca1422b2573b7bbbaa6b8fdd29d54bd6863b7cae08f2a922566f3d19b',
    ],
    held: 1,
  },
  {
    batch: 'feats-352',
    feats: [
      'Skill Focus (Survival)',
      'Skill Focus (Ride)',
      'Skill Focus (Swim)',
      'Fey Friend',
      'Torchbearer',
    ],
    entries: 5,
    definitions: [
      'pf1-content/XnJjz7As3jJkS4iF',
      'pf1-content/XqffHbY9Ba425Ntk',
      'pf1-content/YLm1ODpv3a1OrHmy',
      'pf1-content/Z7kvSCJd3aMgwXrn',
      'pf1-content/ZRkknePy6wjAgoVH',
    ],
    requiredNotices: [
      'PZO1110',
      'PZO1115',
      'PZO1117',
      'pcgen:PZO9267',
      'pcgen:PZO9430',
      'pf1-content/notice/7d75468ec859d3452bcef8458792e6ef19c7aafcf9cbaf2f759fdf4bc923b2a2',
      'pf1-content/notice/802f3be1a06e8b0957f9445d1c29c3f489c03c8384e4ade53a76bf0e5fbbc03f',
      'pf1-content/notice/a5bd35cf544ff9ef092fc108d115668e8318ee0b77462ebb06dd039233a35867',
    ],
    held: 0,
  },
  {
    batch: 'feats-353',
    feats: ['Artifact Hunter', 'Ghost Whisperer', 'Client'],
    entries: 3,
    definitions: [
      'pf1-content/Zh3A2qFgGt3oMqj1',
      'pf1-content/a3MUIUA68jld5jy4',
    ],
    requiredNotices: [
      'PZO1110',
      'PZO1125',
      'PZO1129',
      'pcgen:PZO1135',
      'pcgen:PZO9433',
      'pcgen:PZO9474',
      'pf1-content/notice/239d3e1794909a79a3b523d63f9f429d4b37554f6dcb4614030f07d86615a901',
      'pf1-content/notice/939759a38800f19789eaf54f31c61402440c69a75330be1a780dd06133fd8a22',
    ],
    held: 1,
  },
  {
    batch: 'feats-354',
    feats: ['Vigilant Eidolon', 'Weather Eye', "Death's Suitor"],
    entries: 3,
    definitions: [
      'pf1-content/btPa6TNK9LcIw9iX',
      'pf1-content/cFiVg0c7ro1BdYIM',
      'pf1-content/cJF0aAObbmVXfdp6',
    ],
    requiredNotices: [
      'PZO1110',
      'PZO1117',
      'pcgen:PZO9221',
      'pcgen:PZO9436',
      'pf1-content/notice/46db8d001434cf681a8b97ef571ed259a9ff127ff5c3e49f6a14b7cab2d23ce5',
    ],
    held: 0,
  },
  {
    batch: 'feats-355',
    feats: ['Skill Focus (Climb)', 'Carrion Feeder', 'Brain Eater'],
    entries: 3,
    definitions: [
      'pf1-content/eAroDzSWozgl0Dg7',
      'pf1-content/eLQUV5Hswm8vNLfE',
    ],
    requiredNotices: ['PZO1110', 'PZO1121'],
    held: 1,
  },
];

const modules = import.meta.glob('../../convex/**/*.ts');

/**
 * The reviewed curation with only the records of the given keys: its
 * structures, rule values and Situations whole. The import of those keys
 * reads no other record; with the whole curation a release of a few feats
 * reports each of the other 13,700 records as unused (26 MB of report rows,
 * about 8 s a release), and no assertion reads those rows.
 */
function ownCuration(keys: readonly string[]) {
  return {
    ...reviewedCuration,
    records: reviewedCuration.records.filter((record) =>
      keys.includes(record.externalKey),
    ),
  };
}

/**
 * The given feats imported on their own, as a batch release imported its
 * candidates (`candidateKeys`): a release is built from every entry of the
 * artifact it is given.
 */
async function importOwn(
  keys: readonly string[],
  curation: typeof reviewedCuration,
) {
  const tree = await materializePinnedTree(await releasedRecordFiles(keys));
  try {
    return await importCatalog({
      ...tree,
      remaps,
      curation,
      candidateKeys: [...keys],
      wholeCorpus: false,
    });
  } finally {
    await tree.dispose();
  }
}

describe('the released feat release rows', () => {
  test('cover the eight batch tests’ release round trips', () => {
    expect(releaseRows.map((row) => row.batch)).toEqual([
      'feats-348',
      'feats-349',
      'feats-350',
      'feats-351',
      'feats-352',
      'feats-353',
      'feats-354',
      'feats-355',
    ]);
  });

  for (const row of releaseRows)
    test(`${row.batch}: an isolated release of ${row.feats.join(', ')} publishes ${row.definitions.length === row.feats.length ? 'every one' : `${row.definitions.length} of them`}, roundtrips and serves complete public legal inputs`, async () => {
      // Each key through the batch's name-checked lookup.
      const { entry } = featBatch(entries, row.batch);
      const keys = row.feats.map((name) => entry(name).externalKey);
      const artifact = await importOwn(keys, ownCuration(keys));
      // The curation's other records only change what the import reports
      // as unused (curation.ts, `unused`): the emitted entries are those of
      // an import with the whole reviewed curation.
      expect(artifact.catalog.entries).toHaveLength(row.entries);
      expect(artifact.curation.unused).toEqual([]);
      expect(artifact.catalog.entries).toEqual(
        (await importOwn(keys, reviewedCuration)).catalog.entries,
      );
      const releaseNumber = Number(row.batch.slice('feats-'.length));
      const release = await createCatalogRelease({
        artifact,
        attribution: committedRegisterAdmission(),
        legalResources,
        releaseNumber,
        // The calculation identity the frozen releases were prepared with,
        // as they recorded it (fix r1); the schema is the current one.
        compatibility: {
          schema: catalogRuntimeCompatibility.schema,
          calculation: featReleaseFixtureCalculation,
        },
        inputValues: {
          remaps,
          curation: ownCuration(keys),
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
      expect(await releaseFingerprint(transported)).toBe(
        await releaseFingerprint(release),
      );
      expect(
        release.batches
          .flat()
          .filter((published) => published.kind === 'definition')
          .map((published) => published.key),
      ).toEqual(row.definitions);
      expect(
        release.batches
          .flat()
          .filter((published) => published.kind === 'resource'),
      ).toEqual([]);
      expect(
        release.batches
          .flat()
          .find(
            (published) =>
              published.kind === 'legal' && published.key === 'requiredNotices',
          )?.payload,
      ).toEqual(row.requiredNotices);
      expect(
        release.batches
          .flat()
          .find(
            (published) =>
              published.kind === 'report' && published.key === 'holds',
          )?.payload,
      ).toMatchObject({ held: row.held });
      // Each feat in the release's reports, as the frozen releases recorded
      // each candidate: its inventory record and applied curation record, and
      // a hold report for each feat it does not publish.
      const reports = release.batches
        .flat()
        .filter((published) => published.kind === 'report');
      const reported = (prefix: string, key: string) =>
        reports.some(
          (published) =>
            published.key.startsWith(prefix) &&
            typeof published.payload === 'object' &&
            published.payload !== null &&
            'externalKey' in published.payload &&
            published.payload.externalKey === key,
        );
      for (const key of keys) {
        expect(reported('content:inventory:', key), key).toBe(true);
        expect(reported('curation:applied:', key), key).toBe(true);
        expect(
          reports.some((published) => published.key === `holds:${key}`),
          key,
        ).toBe(!row.definitions.includes(key));
      }
      expect(
        findReleaseCompatibilityProblems({
          compatibility: release.manifest.compatibility,
          recordedCalculation: featReleaseFixtureCalculation,
        }),
      ).toEqual([]);
      const t = convexTest(schema, modules);
      expect(await t.query(api.catalogRelease.legalInputs, {})).toBeNull();
      const writeBatchBoundary = makeFunctionReference<
        'mutation',
        {
          releaseNumber: number;
          batchIndex: number;
          rows: unknown;
          writeEpoch?: number;
        },
        CatalogReleaseStatus
      >('catalogRelease:writeBatch');
      expect(
        await runCatalogReleaseCommand({
          command: { kind: 'prepare', artifact: transported },
          adapter: {
            begin: (args) => t.mutation(internal.catalogRelease.begin, args),
            writeBatch: (args) => t.mutation(writeBatchBoundary, args),
            finalize: (args) =>
              t.mutation(internal.catalogRelease.finalize, args),
            inspect: (args) => t.query(internal.catalogRelease.inspect, args),
          },
        }),
      ).toMatchObject({ state: 'prepared' });
      expect(await t.query(api.catalogRelease.legalInputs, {})).toBeNull();
      // This control exists only in convex-test's isolated database. No
      // deployment or production catalog is touched by the test.
      await t.run((ctx) =>
        ctx.db.insert('catalogReleaseControl', {
          key: 'global',
          releaseNumber: release.manifest.releaseNumber,
          schemaIdentity: catalogRuntimeCompatibility.schema,
          calculationIdentity: release.manifest.compatibility.calculation,
        }),
      );
      const published = await t.query(api.catalogRelease.legalInputs, {});
      if (!published) throw new Error('Missing isolated legal readback');
      const legalRow = (key: string) =>
        release.batches
          .flat()
          .find(
            (published) => published.kind === 'legal' && published.key === key,
          )?.payload;
      expect(await releaseFingerprint(published.requiredNotices)).toBe(
        await releaseFingerprint(legalRow('requiredNotices')),
      );
      expect(await releaseFingerprint(published.permanentNoticeSuperset)).toBe(
        await releaseFingerprint(legalRow('permanentNoticeSuperset')),
      );
      expect(await releaseFingerprint(published.resources)).toBe(
        await releaseFingerprint(legalRow('resources')),
      );
      expect(await releaseFingerprint(published.registry)).toBe(
        await releaseFingerprint(
          await reconstructReleaseRegistry(release.batches.flat()),
        ),
      );
      const page = buildLegalPageData(published);
      const expected = buildLegalPageData({
        registry: section15Registry,
        // The transport keeps the resources it was prepared with; the public
        // page applies the current Paizo notice (src/lib/legal/site-legal.ts).
        resources: legalResourcesSchema.parse(legalRow('resources')),
        requiredNotices: published.requiredNotices,
        permanentNoticeSuperset: published.permanentNoticeSuperset,
      });
      expect(await releaseFingerprint(page)).toBe(
        await releaseFingerprint(expected),
      );
      expect(page.outstandingNotices).toEqual([]);
      expect(
        page.sections
          .find((section) => section.id === 'section15')
          ?.notices.map((notice) => notice.id),
      ).toEqual(
        expect.arrayContaining(['pf1-system', 'pf1-content', 'keepnet']),
      );
    }, 90_000);
});

// gate-outcome-cases: the whole gate outcome of Bloodrage on the committed
// notice register: failures, two. Closes `bloodrage-failures-removed`
// (`results-base.tsv`). Each outcome is compared with the rows the gate gave at
// 6332a837, written out.
describe('released-feats-348: whole gate outcomes (gate-outcome-cases)', () => {
  test('the whole gate outcome of pf1/5op6M5xchCJNsYRt (Bloodrage) on the committed notice register: failures, two', () => {
    const gate = assessCatalogAdmission({
      artifact,
      ...committedRegisterAdmission(),
    });
    expect(gateOutcomeOf(gate, 'pf1/5op6M5xchCJNsYRt')).toEqual([
      {
        list: 'failures',
        row: {
          externalKey: 'pf1/5op6M5xchCJNsYRt',
          reason:
            "Refused rule-value record: The rule-value record was reviewed against another description (sha256:80a6a050fc4a4ad2b65b29b392b4420284b4eb56d2868e1b3a238691fee83664; the entry's is sha256:911432e24c67dbeafdeb0d5656288f2f065cd823f8bbc5b694a6aa5404d00b52); it gives no rule values until it is reviewed again.",
        },
      },
      {
        list: 'failures',
        row: {
          externalKey: 'pf1/5op6M5xchCJNsYRt',
          reason:
            'Broken structure or reference: unresolved imported reference.',
        },
      },
    ]);
  });
});
