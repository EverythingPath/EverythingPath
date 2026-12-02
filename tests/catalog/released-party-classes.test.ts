// @vitest-environment node
// pbl-importer-tests (PRD #251): the class-row, gate-class and party-build
// cases of classes-596.test.ts and party-data-539.test.ts, batch tests the
// proof-test deletion slice deletes whole, on entries imported from the pinned
// store (importReleasedEntries) and the admission gate a release build runs
// on them: assessCatalogAdmission with the committed notice register
// (readCommittedRegisterAdmission), its rows read by released-admission.ts's
// gateResultsOf. A gate case pins each emitted entry's class and, for one not
// admitted, what it is held on (its missing notices whole, the hold its reason
// names) or the keys it depends on; never a reason's text. Expected values are
// literals. Nothing here reads a batch directory or a per-entry legal record.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import {
  partyBuildsPath,
  partyCharacterGaps,
  parsePartyBuilds,
} from '../../scripts/catalog/party/party-builds';
import {
  decodePartyScope,
  partyScopePath,
} from '../../scripts/catalog/party/party-scope';
import {
  readCommittedRegisterAdmission,
  type RegisterAdmission,
} from '../../scripts/catalog/register-admission';
import { committedSection15Confirmations } from '../../scripts/catalog/section15/section15-confirmations';
import { readPinned } from './pinned-sources';
import { gateResultsOf } from './released-admission';
import { importReleasedEntries } from './released-entries';
import type { Artifact } from './rule-value-sheets';

const FIGHTER = 'pf1/WLqBCT5DqmGAx8Wd';
const WEAPON_TRAINING = 'pf1/RzEzudurxQFirFoF';
const ARCANE_POOL = 'pf1/mpe3JHJMINddqLWr';
const SNOWBALL = 'pf1/rm5kl4j5srzgr333';
const EFREETI_BLOODLINE = 'pf1/Ce5bdKql2WZR8AsL';
/** The hold that keeps Weapon Training (#625) and its increments held. */
const WEAPON_TRAINING_HOLD = 'class-abilities-625-owner-owed-PZO9493';

/** The CRB Fighter and its seven class features, by key (classes-596). */
const FIGHTER_KEYS = [
  FIGHTER, // Fighter
  'pf1/CV8BsY3ciUb9TA1Y', // Bonus Feats (FGT)
  'pf1/h0Brxw6khcjlEf1T', // Bravery
  'pf1/5JFfSqLMCpbRmERa', // Armor Training
  WEAPON_TRAINING, // Weapon Training
  'pf1/iqeyCQIIVnNt0p3h', // Armor Training (Heavy Armor)
  'pf1/NwTe1Q2utlsmOAqK', // Armor Mastery
  'pf1/McXAM1BoPHZLO1n4', // Weapon Mastery
] as const;

/**
 * The Magus and the Foundry records of its full-corpus closure, with Arcane
 * Pool (party-data-539 K1): the import emits their 26 schedule increments
 * with them.
 */
const MAGUS_CLOSURE_KEYS = [
  ARCANE_POOL, // Arcane Pool
  'pf1/xZLcyrEKYZoJPS2k', // Magus
  'pf1/0AXAMXGLJIw7CGBd', // Heavy Armor
  'pf1/1s0MIxdtmMD2403h', // Grand Discovery
  'pf1/26k1Gi7t5BoqxhIj', // Vital Strike
  'pf1/2qcz39w9O2Qlms0Q', // Poison Resistance
  'pf1/7GNdI4zKfTcxNCk4', // Alchemy
  'pf1/7gHiZBNHjwefbBLI', // Bomb
  'pf1/8rsFtye3PwM6CKli', // Point-Blank Shot
  'pf1/A54sLfcyoR5HGNbP', // Poison Use
  'pf1/Bd6X95yJfPz6zPkP', // Magus Spells
  'pf1/FXjdFZlT0xiDr034', // Swift Poisoning
  'pf1/G1z392b58wRybqjL', // Improved Spell Combat
  'pf1/G7xqb0Ka8Bm9XAZz', // Instant Alchemy
  'pf1/HJ2vLLDYkihPxFkD', // Magus Arcana
  'pf1/IPy4aqFYbOppaqKC', // Cantrips
  'pf1/IyfoUjtyaS8lakWc', // Spell Recall
  'pf1/JcaqlAawhf14q1lq', // Alchemist
  'pf1/Js83QWyHQQ4PjP0m', // Medium Armor
  'pf1/OsEuRDHP7jcJ2fIJ', // Spellstrike
  'pf1/P0EhxFOJJXWMBiZi', // Spellbooks (MAG)
  'pf1/QhHS0Qr5FxH4LtaI', // Knowledge Pool
  'pf1/TeQgG1uEaWsMXBXX', // Persistent Mutagen
  'pf1/WIoNDjnbzdHBkLJr', // Swift Alchemy
  'pf1/XAMIufM24q2qAB7o', // True Magus
  'pf1/Xcim6WFtAtxJxnmA', // Discovery
  'pf1/afQ1oDc64797Cyq8', // Brew Potion (class feature)
  'pf1/dakApiblq3ad7AZI', // Improved Spell Recall
  'pf1/ePNt8fgtaAxmLnHs', // Fighter Training
  'pf1/gGfXQq0IZrxdcZDx', // Throw Anything (feat)
  'pf1/gmgwyjfpeuuc4t4o', // Dispel Magic
  'pf1/gzBR0qkMdu0KkLV0', // Bonus Feats (MAG)
  'pf1/i64BU7HTfaRJEYFj', // Greater Spell Access
  'pf1/j0bc0iii8zp1jiwr', // Read Magic
  'pf1/jlvZK3xsfsDC358a', // Throw Anything (class feature)
  'pf1/lj4yLDvoxGFHiwSk', // Spell Combat
  'pf1/n250dFlbykAIAg5Z', // Weapon Focus
  'pf1/nNVFVFRBCT4O2ab9', // Brew Potion (feat)
  'pf1/nWDMATASYzzAShr6', // Greater Spell Combat
  'pf1/onurpjwtdogsedsg', // Spellbook
  'pf1/tflIOhX6ukxtwXLx', // Poison Immunity
  'pf1/zLXBKnWXbZ2YKOBo', // Counterstrike
  'pf1/zrTVb83VhkFnEv6G', // Mutagen
] as const;

/**
 * The Fighter's 27 grant rows (`featuresByLevel`), in order, as #596's
 * reviewed class table gave them at the base (`classReview.featuresByLevel`
 * of the classes-596 inventory, which the old case compared the preview's
 * rows with).
 */
const FIGHTER_GRANTS = [
  { classLevel: 1, externalKey: 'pf1/CV8BsY3ciUb9TA1Y' }, // Bonus Feats
  { classLevel: 2, externalKey: 'everythingpath/fighter-bonus-feats-2' }, // Bonus Feat
  { classLevel: 2, externalKey: 'pf1/h0Brxw6khcjlEf1T' }, // Bravery
  { classLevel: 3, externalKey: 'pf1/5JFfSqLMCpbRmERa' }, // Armor Training
  { classLevel: 4, externalKey: 'everythingpath/fighter-bonus-feats-4' }, // Bonus Feat
  { classLevel: 5, externalKey: 'pf1/RzEzudurxQFirFoF' }, // Weapon Training
  { classLevel: 6, externalKey: 'everythingpath/fighter-bonus-feats-6' }, // Bonus Feat
  { classLevel: 6, externalKey: 'everythingpath/fighter-bravery-6' }, // Bravery +2
  { classLevel: 7, externalKey: 'everythingpath/fighter-armor-training-7' }, // Armor Training 2
  { classLevel: 7, externalKey: 'pf1/iqeyCQIIVnNt0p3h' }, // Armor Training (Heavy Armor)
  { classLevel: 8, externalKey: 'everythingpath/fighter-bonus-feats-8' }, // Bonus Feat
  { classLevel: 9, externalKey: 'everythingpath/fighter-weapon-training-9' }, // Weapon Training 2
  { classLevel: 10, externalKey: 'everythingpath/fighter-bonus-feats-10' }, // Bonus Feat
  { classLevel: 10, externalKey: 'everythingpath/fighter-bravery-10' }, // Bravery +3
  { classLevel: 11, externalKey: 'everythingpath/fighter-armor-training-11' }, // Armor Training 3
  { classLevel: 12, externalKey: 'everythingpath/fighter-bonus-feats-12' }, // Bonus Feat
  { classLevel: 13, externalKey: 'everythingpath/fighter-weapon-training-13' }, // Weapon Training 3
  { classLevel: 14, externalKey: 'everythingpath/fighter-bonus-feats-14' }, // Bonus Feat
  { classLevel: 14, externalKey: 'everythingpath/fighter-bravery-14' }, // Bravery +4
  { classLevel: 15, externalKey: 'everythingpath/fighter-armor-training-15' }, // Armor Training 4
  { classLevel: 16, externalKey: 'everythingpath/fighter-bonus-feats-16' }, // Bonus Feat
  { classLevel: 17, externalKey: 'everythingpath/fighter-weapon-training-17' }, // Weapon Training 4
  { classLevel: 18, externalKey: 'everythingpath/fighter-bonus-feats-18' }, // Bonus Feat
  { classLevel: 18, externalKey: 'everythingpath/fighter-bravery-18' }, // Bravery +5
  { classLevel: 19, externalKey: 'pf1/NwTe1Q2utlsmOAqK' }, // Armor Mastery
  { classLevel: 20, externalKey: 'everythingpath/fighter-bonus-feats-20' }, // Bonus Feat
  { classLevel: 20, externalKey: 'pf1/McXAM1BoPHZLO1n4' }, // Weapon Mastery
] as const;

/**
 * The rows the Magus case expects the gate to admit: the Magus's full-corpus
 * closure as party-data-539 gave it at the base (its dependents.json, 68
 * rows) and Arcane Pool, by key, sorted. The case imports MAGUS_CLOSURE_KEYS;
 * this list is decided independently of that input.
 */
const MAGUS_CLOSURE_ADMITTED = [
  'everythingpath/alchemist-bomb-11',
  'everythingpath/alchemist-bomb-13',
  'everythingpath/alchemist-bomb-15',
  'everythingpath/alchemist-bomb-17',
  'everythingpath/alchemist-bomb-19',
  'everythingpath/alchemist-bomb-3',
  'everythingpath/alchemist-bomb-5',
  'everythingpath/alchemist-bomb-7',
  'everythingpath/alchemist-bomb-9',
  'everythingpath/alchemist-discovery-10',
  'everythingpath/alchemist-discovery-12',
  'everythingpath/alchemist-discovery-14',
  'everythingpath/alchemist-discovery-16',
  'everythingpath/alchemist-discovery-18',
  'everythingpath/alchemist-discovery-4',
  'everythingpath/alchemist-discovery-6',
  'everythingpath/alchemist-discovery-8',
  'everythingpath/alchemist-poison-resistance-5',
  'everythingpath/alchemist-poison-resistance-8',
  'everythingpath/magus-bonus-feats-11',
  'everythingpath/magus-bonus-feats-17',
  'everythingpath/magus-magus-arcana-12',
  'everythingpath/magus-magus-arcana-15',
  'everythingpath/magus-magus-arcana-18',
  'everythingpath/magus-magus-arcana-6',
  'everythingpath/magus-magus-arcana-9',
  'pf1/0AXAMXGLJIw7CGBd',
  'pf1/1s0MIxdtmMD2403h',
  'pf1/26k1Gi7t5BoqxhIj',
  'pf1/2qcz39w9O2Qlms0Q',
  'pf1/7GNdI4zKfTcxNCk4',
  'pf1/7gHiZBNHjwefbBLI',
  'pf1/8rsFtye3PwM6CKli',
  'pf1/A54sLfcyoR5HGNbP',
  'pf1/Bd6X95yJfPz6zPkP',
  'pf1/FXjdFZlT0xiDr034',
  'pf1/G1z392b58wRybqjL',
  'pf1/G7xqb0Ka8Bm9XAZz',
  'pf1/HJ2vLLDYkihPxFkD',
  'pf1/IPy4aqFYbOppaqKC',
  'pf1/IyfoUjtyaS8lakWc',
  'pf1/JcaqlAawhf14q1lq',
  'pf1/Js83QWyHQQ4PjP0m',
  'pf1/OsEuRDHP7jcJ2fIJ',
  'pf1/P0EhxFOJJXWMBiZi',
  'pf1/QhHS0Qr5FxH4LtaI',
  'pf1/TeQgG1uEaWsMXBXX',
  'pf1/WIoNDjnbzdHBkLJr',
  'pf1/XAMIufM24q2qAB7o',
  'pf1/Xcim6WFtAtxJxnmA',
  'pf1/afQ1oDc64797Cyq8',
  'pf1/dakApiblq3ad7AZI',
  'pf1/ePNt8fgtaAxmLnHs',
  'pf1/gGfXQq0IZrxdcZDx',
  'pf1/gmgwyjfpeuuc4t4o',
  'pf1/gzBR0qkMdu0KkLV0',
  'pf1/i64BU7HTfaRJEYFj',
  'pf1/j0bc0iii8zp1jiwr',
  'pf1/jlvZK3xsfsDC358a',
  'pf1/lj4yLDvoxGFHiwSk',
  'pf1/mpe3JHJMINddqLWr',
  'pf1/n250dFlbykAIAg5Z',
  'pf1/nNVFVFRBCT4O2ab9',
  'pf1/nWDMATASYzzAShr6',
  'pf1/onurpjwtdogsedsg',
  'pf1/tflIOhX6ukxtwXLx',
  'pf1/xZLcyrEKYZoJPS2k',
  'pf1/zLXBKnWXbZ2YKOBo',
  'pf1/zrTVb83VhkFnEv6G',
] as const;

/**
 * What the gate gives an entry: its class and, held, the notices it lacks
 * (never none) and the hold its reason names; omitted, the keys it depends on
 * (at least one). An admitted entry lacks no notice.
 */
type GateRow =
  | {
      class: 'admitted';
      missingNotices?: never;
      hold?: never;
      dependsOn?: never;
    }
  | {
      class: 'held';
      missingNotices: readonly [string, ...string[]];
      hold?: string;
      dependsOn?: never;
    }
  | {
      class: 'omitted';
      dependsOn: readonly [string, ...string[]];
      missingNotices?: never;
      hold?: never;
    };
const heldRow = {
  class: 'held',
  missingNotices: ['PZO9493'],
} as const satisfies GateRow;
// @ts-expect-error A held row lacks at least one notice.
void ({ ...heldRow, missingNotices: [] } satisfies GateRow);
// @ts-expect-error An admitted row lacks no notice.
void ({ ...heldRow, class: 'admitted' } satisfies GateRow);
// @ts-expect-error An omission names the keys it depends on.
void ({ class: 'omitted' } satisfies GateRow);
// @ts-expect-error An omission depends on at least one key.
void ({ class: 'omitted', dependsOn: [] } satisfies GateRow);
// @ts-expect-error A held row depends on nothing.
void ({ ...heldRow, dependsOn: [FIGHTER] } satisfies GateRow);

const admitted = { class: 'admitted' } as const satisfies GateRow;
const heldOnWeaponTrainingHold = {
  ...heldRow,
  hold: WEAPON_TRAINING_HOLD,
} as const satisfies GateRow;

/**
 * The gate's result for every row the artifact emits, entries and resources,
 * on the committed register, or on it as `change` alters it.
 */
async function releasedGate(
  artifact: Artifact,
  change: (
    register: RegisterAdmission,
  ) => Partial<Parameters<typeof assessCatalogAdmission>[0]> = () => ({}),
) {
  const register = await readCommittedRegisterAdmission();
  const rows = [...artifact.catalog.entries, ...artifact.catalog.resources];
  return gateResultsOf(
    assessCatalogAdmission({ artifact, ...register, ...change(register) }),
    new Map(rows.map((row) => [row.externalKey, row.name] as const)),
  );
}

/** Every key the artifact emits, entries and resources. */
function emittedKeys(artifact: Artifact) {
  return [...artifact.catalog.entries, ...artifact.catalog.resources].map(
    (row) => row.externalKey,
  );
}

/**
 * Checks the gate's result for every key the artifact emits against
 * `expected` (decision file, fifth addendum). Both populations a gate case
 * has, the keys the import emits and the keys the gate reports on any of its
 * lists, are checked against the expected keys (a row, or `withoutRow`, the
 * literal list of imports with no expected row) in both directions: an
 * emitted key or a gate key that is expected neither way fails, naming it; a
 * row whose key is not emitted, or that the gate gives no result, fails; a
 * key both with a row and in `withoutRow` fails. For each row: the class, a
 * held row's missing notices whole and its hold, an omission's dependencies.
 */
function expectGateRows({
  artifact,
  gate,
  expected,
  withoutRow = [],
}: {
  artifact: Artifact;
  gate: Awaited<ReturnType<typeof releasedGate>>;
  expected: Readonly<Record<string, GateRow>>;
  withoutRow?: readonly string[];
}) {
  // Every lookup is by own keys: Sets of the literals' keys and the gate's
  // Map, never `in` on an object, which also finds inherited names.
  const emitted = emittedKeys(artifact);
  const emittedSet = new Set(emitted);
  const rows = new Set(Object.keys(expected));
  const noRow = new Set(withoutRow);
  const isExpected = (key: string) => rows.has(key) || noRow.has(key);
  expect(
    emitted.filter((key) => !isExpected(key)),
    'emitted keys with no row and not listed without one',
  ).toEqual([]);
  expect(
    withoutRow.filter((key) => rows.has(key)),
    'keys both with a row and listed without one',
  ).toEqual([]);
  expect(
    [...rows].filter((key) => !emittedSet.has(key)),
    'rows whose key the import does not emit',
  ).toEqual([]);
  expect(
    [...gate.keys()].filter((key) => !isExpected(key)),
    'gate results for keys with no row and not listed without one',
  ).toEqual([]);
  expect(
    [...rows].filter((key) => !gate.has(key)),
    'rows the gate gives no result',
  ).toEqual([]);
  for (const [key, row] of Object.entries(expected)) {
    const result = gate.get(key);
    if (!result) throw new Error(`The gate gives ${key} no result.`);
    expect(result.class, key).toBe(row.class);
    expect(result.missingNotices, key).toEqual(row.missingNotices ?? []);
    if (row.hold) expect(result.reason, key).toContain(row.hold);
    for (const dependency of row.dependsOn ?? [])
      expect(result.reason, key).toContain(dependency);
  }
}

describe('the Fighter (classes-596)', async () => {
  const fighterImport = await importReleasedEntries(FIGHTER_KEYS);

  it('matches the imported Fighter with the PRD table: d10, full BAB, good Fortitude, poor Reflex and Will, 2 + Int, ten class skills', () => {
    const fighter = fighterImport.entries.get(FIGHTER);
    if (!fighter) throw new Error('The import emits no Fighter.');
    expect(fighter.detail).toMatchObject({
      kind: 'class',
      hitDie: 10,
      bab: 'full',
      saves: { fort: 'good', ref: 'poor', will: 'poor' },
      skillRanksPerLevel: 2,
      classSkills: [
        'skill.clm',
        'skill.crf',
        'skill.han',
        'skill.int',
        'skill.kdu',
        'skill.ken',
        'skill.pro',
        'skill.rid',
        'skill.sur',
        'skill.swm',
      ],
    });
    const features =
      fighter.detail.kind === 'class' ? fighter.detail.featuresByLevel : [];
    // Every grant row, its class level and key, in the order the import
    // emits them.
    expect(features).toEqual(FIGHTER_GRANTS);
    // The class levels of each feature's rows: the feature's own and its
    // schedule increments' (PRD core rulebook classes/fighter.html, the
    // class table's Special column).
    const rowsOf = (parent: string) =>
      features
        .filter(
          (row) =>
            row.externalKey === parent ||
            fighterImport.entries.get(row.externalKey)?.attributionFrom ===
              parent,
        )
        .map((row) => row.classLevel);
    expect(rowsOf('pf1/CV8BsY3ciUb9TA1Y')).toEqual([
      1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20,
    ]);
    expect(rowsOf('pf1/h0Brxw6khcjlEf1T')).toEqual([2, 6, 10, 14, 18]);
    expect(rowsOf('pf1/5JFfSqLMCpbRmERa')).toEqual([3, 7, 11, 15]);
    expect(rowsOf(WEAPON_TRAINING)).toEqual([5, 9, 13, 17]);
    expect(rowsOf('pf1/NwTe1Q2utlsmOAqK')).toEqual([19]);
    expect(rowsOf('pf1/McXAM1BoPHZLO1n4')).toEqual([20]);
    // Heavy Armor is the kept Foundry non-row at 7th (no table entry).
    expect(rowsOf('pf1/iqeyCQIIVnNt0p3h')).toEqual([7]);
    expect(features).toHaveLength(27);
    // The import emits the Fighter and exactly the rows it grants.
    expect([...fighterImport.entries.keys()].sort()).toEqual(
      [FIGHTER, ...FIGHTER_GRANTS.map((row) => row.externalKey)].sort(),
    );
  });

  it('omits the Fighter as a dependent of Weapon Training and its 9th, 13th and 17th level increments, held on their hold, and admits every other row', async () => {
    const heldRows = [
      'everythingpath/fighter-weapon-training-13',
      'everythingpath/fighter-weapon-training-17',
      'everythingpath/fighter-weapon-training-9',
      WEAPON_TRAINING,
    ] as const;
    const expected: Record<string, GateRow> = {
      [FIGHTER]: { class: 'omitted', dependsOn: heldRows },
      ...Object.fromEntries(
        heldRows.map((key) => [key, heldOnWeaponTrainingHold]),
      ),
      'pf1/CV8BsY3ciUb9TA1Y': admitted,
      'pf1/h0Brxw6khcjlEf1T': admitted,
      'pf1/5JFfSqLMCpbRmERa': admitted,
      'pf1/iqeyCQIIVnNt0p3h': admitted,
      'pf1/NwTe1Q2utlsmOAqK': admitted,
      'pf1/McXAM1BoPHZLO1n4': admitted,
      'everythingpath/fighter-armor-training-11': admitted,
      'everythingpath/fighter-armor-training-15': admitted,
      'everythingpath/fighter-armor-training-7': admitted,
      'everythingpath/fighter-bonus-feats-10': admitted,
      'everythingpath/fighter-bonus-feats-12': admitted,
      'everythingpath/fighter-bonus-feats-14': admitted,
      'everythingpath/fighter-bonus-feats-16': admitted,
      'everythingpath/fighter-bonus-feats-18': admitted,
      'everythingpath/fighter-bonus-feats-2': admitted,
      'everythingpath/fighter-bonus-feats-20': admitted,
      'everythingpath/fighter-bonus-feats-4': admitted,
      'everythingpath/fighter-bonus-feats-6': admitted,
      'everythingpath/fighter-bonus-feats-8': admitted,
      'everythingpath/fighter-bravery-10': admitted,
      'everythingpath/fighter-bravery-14': admitted,
      'everythingpath/fighter-bravery-18': admitted,
      'everythingpath/fighter-bravery-6': admitted,
    };
    expect(Object.keys(expected)).toHaveLength(28);
    expectGateRows({
      artifact: fighterImport.artifact,
      gate: await releasedGate(fighterImport.artifact),
      expected,
    });
  });
});

describe('K1: Arcane Pool (Magus), a false scripted match (party-data-539)', () => {
  it('is admitted on its reviewed book override and frozen stored notices', async () => {
    const { artifact } = await importReleasedEntries([ARCANE_POOL]);
    expectGateRows({
      artifact,
      gate: await releasedGate(artifact),
      expected: { [ARCANE_POOL]: admitted },
    });
  });

  it('admits the Magus’s whole closure', async () => {
    const { artifact } = await importReleasedEntries(MAGUS_CLOSURE_KEYS);
    expect(MAGUS_CLOSURE_ADMITTED).toHaveLength(69);
    expectGateRows({
      artifact,
      gate: await releasedGate(artifact),
      expected: Object.fromEntries(
        MAGUS_CLOSURE_ADMITTED.map((key) => [key, admitted]),
      ),
      withoutRow: [],
    });
  });
});

describe('K3: Reign of Winter part 1 (PZO9067), a book with its own Section 15 line (party-data-539)', async () => {
  const { artifact } = await importReleasedEntries([SNOWBALL]);

  it('admits Snowball on the checked confirmation', async () => {
    expectGateRows({
      artifact,
      gate: await releasedGate(artifact),
      expected: { [SNOWBALL]: admitted },
    });
  });

  it('holds Snowball on PZO9067 when the confirmation is drafted', async () => {
    // The state the batch was written in, before the record step.
    const drafted = committedSection15Confirmations.map((item) =>
      item.code === 'PZO9067'
        ? { ...item, review: { status: 'drafted' as const } }
        : item,
    );
    const before = await releasedGate(artifact, ({ registry }) => {
      const record = registry['pcgen:PZO9067'];
      if (!record) throw new Error('The register has no pcgen:PZO9067.');
      return {
        registry: {
          ...registry,
          'pcgen:PZO9067': { ...record, reviewStatus: 'unreviewed' },
        },
        section15: { confirmations: drafted },
      };
    });
    expectGateRows({
      artifact,
      gate: before,
      expected: { [SNOWBALL]: { class: 'held', missingNotices: ['PZO9067'] } },
    });
  });
});

describe('K6: Bloodline Arcana, matched through its bloodline (party-data-539)', () => {
  const bytes = readFileSync(partyBuildsPath, 'utf8');
  const builds = parsePartyBuilds(JSON.parse(bytes));
  const five = builds.characters.find((row) => row.id === '5');
  if (!five) throw new Error('The party builds have no character 5.');

  it('leaves character 5 no unmatched name, and matches the sheet’s word on the Efreeti Bloodline', () => {
    expect(partyCharacterGaps(five)).toEqual([]);
    expect(five.keys.bloodlinesAndDomains).toEqual([
      {
        kind: 'matched',
        key: EFREETI_BLOODLINE,
        name: 'Efreeti Bloodline',
        note: expect.stringContaining('"Bloodline Arcana"'),
      },
    ]);
  });

  it('is the Efreeti Bloodline root of the committed scope, from these builds', async () => {
    const scope = decodePartyScope(
      JSON.parse(readFileSync(partyScopePath, 'utf8')),
    );
    expect(scope.binding.builds.sha256).toBe(
      createHash('sha256').update(bytes).digest('hex'),
    );
    expect(
      scope.roots.find((root) => root.key === EFREETI_BLOODLINE),
    ).toMatchObject({ characters: ['5'] });
    // The bloodline record is the one that states it.
    const body = await readPinned(
      'pf1',
      'packs/class-abilities/efreeti-bloodline.Ce5bdKql2WZR8AsL.yaml',
    );
    expect(body).toContain('<p><b>Bloodline Arcana:</b> Whenever you cast');
  });
});
