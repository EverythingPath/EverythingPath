// @vitest-environment node
// pbl-released-spells-2 (PRD #251): the spell batch units' resolver blocks
// (spells-527 to spells-536), on entries imported from the pinned store. One
// import holds every Spell of these batches the two new files name
// (`spellFields527`, released-spells-527-tables.ts, which holds each one's
// expected fields; `spellBatches527`, these batches of `spellBatches` in
// released-spell-keys.ts, gives the names the cases look them up by). No
// case depends on a class record: the importer keeps a Spell's class levels
// as its record lists them, and no case reads the tags it reports for
// classes the import lacks. Each case
// asserts what the import emits for those Spells, what the sheet computes
// from them and what the admission gate decides for them, with literal
// expected values; the batch reviews' records are not read.
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { calculateCharacterSheetProjections } from '../../src/lib/character-sheet';
import { releasedAdmission } from './released-admission';
import { expectGateResult } from './released-spell-gate';
import { importReleasedEntries } from './released-entries';
import { batchesOf } from './released-spell-keys';
import { spellBatch } from './released-spell-sheet';
import {
  admissions527,
  spellFields527,
  type ExpectedAdmission,
  type SpellFields,
} from './released-spells-527-tables';

const spellBatches527 = batchesOf([
  'spells-527',
  'spells-528',
  'spells-529',
  'spells-530',
  'spells-531',
  'spells-532',
  'spells-533',
  'spells-534',
  'spells-535',
  'spells-536',
]);
/** The Spells these batches' lookups name (92). */
const lookupSpells = Object.values(spellBatches527).flatMap((batch) =>
  Object.values(batch),
);
/**
 * The other Spells the two new files name (17): those only the integration
 * rows record and the release's three of these batches.
 */
const recordedSpells = [
  'pf1/cnuin981hdq7ryit', // Gust of Wind
  'pf1/ft7bv1fjm7slgcpb', // Desperate Weapon
  'pf1/gmgwyjfpeuuc4t4o', // Dispel Magic
  'pf1/hxelivxom2c6cntk', // Hide Weapon
  'pf1/hw79kc0v9smvb6mj', // Breeze
  'pf1/j0bc0iii8zp1jiwr', // Read Magic
  'pf1/iqcjiyi9leldfzxt', // Form of the Dragon I
  'pf1/kq916lznxo0ig68v', // Silent Image
  'pf1/l83djt5019ujasjh', // Wall of Stone
  'pf1/llxrra87kbofmyhl', // Identify
  'pf1/lndeaqm2j2nvgm6p', // Burning Hands
  'pf1/m84969gni5iu4bdt', // Lightning Bolt
  'pf1/mlya2f32teqy6jpl', // Haunted Fey Aspect
  'pf1/mgliu7tgbwazm3w1', // Interrogation
  'pf1/nq4txj4d0dtzscu2', // Phase Door
  'pf1/nyafit6oz90jqakn', // Hollow Heroism, Greater
  'pf1/nsxngq65mbrzgwnm', // Permanency
] as const;
const spellKeys = [...lookupSpells, ...recordedSpells];
const { entries } = await importReleasedEntries(spellKeys);
/**
 * The lookups of the batches whose units asserted the gate's class for their
 * own Spells (spells-530 and spells-532 to 536; 59).
 */
const gatedLookups = Object.values(
  batchesOf([
    'spells-530',
    'spells-532',
    'spells-533',
    'spells-534',
    'spells-535',
    'spells-536',
  ]),
).flatMap((batch) => Object.values(batch));
/**
 * The other gated keys (115): the Spells the batch tests of spells-528 to
 * 536 named with a gate result that those lookups do not hold, the
 * integration rows' and the release's Spells, and the records the others'
 * results need named (context).
 */
const gatedOthers = [
  'pf1/0jwi6xovzukorxok', // Summon Nature's Ally I
  'pf1/0khn0u6nd4fat6wb', // Symbol of Sleep
  'pf1/2nn2tshkn4p7k25l', // Entangle
  'pf1/2y9e1l6zso9tdg0a', // Reduce Person
  'pf1/3mfmhx8avu7h3iom', // Spider Climb
  'pf1/49yc9dpr4kvgki2s', // Magic Missile
  'pf1/4re1j2w8wkvsvnsi', // Heal (context)
  'pf1/774kmgcb7ygviht0', // Beast Shape II
  'pf1/879sdozw7ca7ci9k', // Stone Fist
  'pf1/a1jn7g374wcrb9mz', // Stone to Flesh
  'pf1/aa0w7tk852iqn3ni', // Detect Undead
  'pf1/aoov6nqfm195txdb', // Forceful Hand
  'pf1/atml1a51o9w777w7', // Undead Anatomy I
  'pf1/bvojk0ljz9brf9ig', // Symbol of Fear
  'pf1/c5ipv2mivkdb03sb', // Evolution Surge, Lesser (context)
  'pf1/d0d86z521shpman1', // Sending
  'pf1/d40ia71c2eljm91k', // Polymorph
  'pf1/dvwyzofd0yifs1ac', // Harm (context)
  'pf1/ecfp8vGjgZevbTJi', // Shield Speech
  'pf1/ejk08uk2e3h5eg3a', // Cure Light Wounds, Mass
  'pf1/exwa9xra4u82j0sx', // Globe of Invulnerability, Lesser
  'pf1/fb38vn4hm4rur6gm', // Wall of Force
  'pf1/fdg9goug5f6s1qtx', // Transmute Mud to Rock
  'pf1/ffsr22oaciurke4e', // Desecrate
  'pf1/fsHGAXTXiuvWHE9w', // Torrent of Elemental Rage
  'pf1/g0x2fnktg1553wv1', // Symbol of Death
  'pf1/g66w32kdup1f43bp', // Scrying
  'pf1/gmgwyjfpeuuc4t4o', // Dispel Magic
  'pf1/hd32fuc6e7j4isbn', // Elemental Body III
  'pf1/hi72gh3dlf7a1qyt', // Maze
  'pf1/i929fpupr0ekvf1o', // Mental Barrier I (context)
  'pf1/iqcjiyi9leldfzxt', // Form of the Dragon I
  'pf1/j0bc0iii8zp1jiwr', // Read Magic
  'pf1/jy64xofud29j5ju6', // Pain Strike
  'pf1/kq916lznxo0ig68v', // Silent Image
  'pf1/kyo0kwhw2jhuztju', // Summon Monster I
  'pf1/l83djt5019ujasjh', // Wall of Stone
  'pf1/llxrra87kbofmyhl', // Identify
  'pf1/lndeaqm2j2nvgm6p', // Burning Hands
  'pf1/lzos34s87qsc620l', // Flaming Sphere
  'pf1/m84969gni5iu4bdt', // Lightning Bolt
  'pf1/mf6k8tg8xu0wedoz', // Summon Monster VI
  'pf1/mfmo3q7h6kqr15fa', // Symbol of Stunning
  'pf1/mgliu7tgbwazm3w1', // Interrogation
  'pf1/mh42f68xv26jo42m', // Evolution Surge
  'pf1/mi52crelhwuy6bmp', // Summon Monster IX
  'pf1/miz7g08q96mwwwel', // Break
  'pf1/mlya2f32teqy6jpl', // Haunted Fey Aspect
  'pf1/msaqovkgfxi6q8s8', // Message
  'pf1/mt3gozaeg6qqy180', // Warp Wood
  'pf1/mtxqp85izkb20djq', // Ghost Sound
  'pf1/mxexufme4unc4l6c', // Spellstaff
  'pf1/n390v9tbwxya1tz4', // Bleed
  'pf1/n879x6fw79jiofew', // Ray of Frost
  'pf1/n8k4pdmjjg8xuv7l', // Arcane Mark
  'pf1/ni93l43asrq29ytd', // Wandering Star Motes
  'pf1/nkd3xocluvt1rovu', // Alter Winds
  'pf1/nll8ip8348eti0ff', // Geyser
  'pf1/nlovnqpe4d8rl8v0', // King's Castle
  'pf1/nmxe47ncur6ana11', // Protective Spirit
  'pf1/nnj51dwfkwd15ngj', // Wish
  'pf1/nnocwsre2mckj58a', // Excruciating Deformation
  'pf1/nokru6mxk9p3r513', // See Invisibility
  'pf1/norn02g8zdsspf2j', // Cure Serious Wounds
  'pf1/nowxktq1nvisdk3k', // Sound Burst
  'pf1/np203icv5b3gr1s9', // Phantom Trap
  'pf1/nq4txj4d0dtzscu2', // Phase Door
  'pf1/nqfoy30smshc3c6w', // Wall of Thorns
  'pf1/nsxngq65mbrzgwnm', // Permanency
  'pf1/ntcb8hjlxps8v212', // Sleepwalk
  'pf1/nyafit6oz90jqakn', // Hollow Heroism, Greater
  'pf1/nznqmwpavfediten', // Enter Image
  'pf1/o0s3eo85npgigh3w', // Cloak of Chaos
  'pf1/o19l8k7fdvpfeorz', // Universal Formula
  'pf1/o3p12niamae7dswc', // Denounce
  'pf1/o4rwtizvdj7216qd', // Seamantle
  'pf1/o4ywdvsm1oty8blq', // Explosive Runes
  'pf1/o6vh3lrmi1hsdzmm', // Instant Summons
  'pf1/o87h8gjxevcbztgd', // Remove Curse
  'pf1/o8jhvddxgunzx94i', // Clashing Rocks
  'pf1/o9kqm42x6xkfjem3', // Programmed Image
  'pf1/ocbjt6z7amc3yn8w', // Remove Disease
  'pf1/odcyzsuexods8ek9', // Holy Word
  'pf1/odel1qsctfkp8rdm', // Forbiddance
  'pf1/oeemcnfjod9zd7my', // Repel Metal or Stone
  'pf1/ofw6gnp6r7t2wcba', // Geas, Lesser
  'pf1/ohy0ty2dawfaaqwd', // Hydraulic Push
  'pf1/oj36nfak6jc2s5ky', // Disguise Self
  'pf1/okui7mft5bquqfrg', // Unholy Blight
  'pf1/oldkskjzzxe6383i', // Deflection
  'pf1/oylikodnyku2zewu', // Invisibility
  'pf1/p8dbns0wei8eayas', // Sepia Snake Sigil
  'pf1/pasrd8rsy38vmaw6', // Diminish Plants
  'pf1/pawbnw1nm4f0b98e', // Elemental Body I
  'pf1/pwueht12qqo0268e', // Divination (context)
  'pf1/steozrynqopyxiua', // Long Arm
  'pf1/tjdfluulncmqacc3', // Beast Shape I
  'pf1/tog7q2uezhexxp92', // Spike Growth
  'pf1/tsndfcfijmgxs37p', // Darkness
  'pf1/ujo3w551azr3kran', // Passwall
  'pf1/ukuyfbufbglbzfco', // Move Earth
  'pf1/uqh87jz757r2cb7r', // Detect Magic
  'pf1/ursm11405zobemi3', // Gate
  'pf1/usdv1eqvibmxun6x', // Bear's Endurance
  'pf1/uus00fo4fn7yro0w', // Vermin Shape I
  'pf1/v5i28j1imuannezt', // Ooze Form I (context)
  'pf1/vqfrp8t0c1lw1jna', // Heroism (context)
  'pf1/w6ttezzz9rt4qnh7', // Globe of Invulnerability
  'pf1/wu4y1ilg6iq28cr6', // Interposing Hand
  'pf1/xllxylvvqr82o2d5', // Detect Thoughts
  'pf1/xoc3vhg3btmfjauq', // Cure Light Wounds (context)
  'pf1/yldjnorgbx4jsldz', // Elemental Body II (context)
  'pf1/z0duc2v2n3ioynta', // Heroism, Greater (context)
  'pf1/zpav8ywcqwkcuojw', // Consecrate
  'pf1/zymaptg3vmnvfvxl', // Dancing Lights
] as const;
const gateKeys = [...gatedLookups, ...gatedOthers];
const admissions = await releasedAdmission(gateKeys);

// The batch units (spells-529 to 536) bound the class levels every Spell of
// their import emitted to its record's learnedAt.class (none for a record
// without one), spells-529 to 531 its descriptors to the review's published
// list, and all of them required no Modifiers; spells-532 counted the
// Situational Notes its Spells emitted against the review's. Here every Spell
// this file imports is compared whole with its committed row: its name,
// class levels, descriptors and each Note's Situation, and no Modifiers.
describe('every Spell this file imports', () => {
  it('imports 109 Spells, each with its spellFields527 row’s class levels, descriptors and Note Situations and no Modifiers, and emits nothing else and no row it does not import', () => {
    expect(lookupSpells).toHaveLength(92);
    expect(recordedSpells).toHaveLength(17);
    expect(new Set(spellKeys).size).toBe(109);
    // The import's other entries, which have no row: none.
    const otherEntries: readonly string[] = [];
    expect(otherEntries).toHaveLength(0);
    const rows: Readonly<Record<string, SpellFields | undefined>> =
      spellFields527;
    expect(entries.size).toBe(109);
    for (const [key, row] of entries) {
      const expected = rows[key];
      if (expected && otherEntries.includes(key))
        throw new Error(`${key} has a row and is a listed entry`);
      if (otherEntries.includes(key)) continue;
      if (!expected)
        throw new Error(`${key} (${row.name}) has no row and is not listed`);
      if (row.detail.kind !== 'spell') throw new Error(`${key} is no Spell`);
      expect(
        {
          name: row.name,
          levels: row.detail.levels,
          descriptors: row.detail.descriptors,
          situations: (row.situationalNotes ?? []).map(
            (note) => note.situation ?? null,
          ),
          modifiers: row.modifiers,
        },
        key,
      ).toEqual({ ...expected, modifiers: [] });
    }
    expect(
      [...Object.keys(spellFields527), ...otherEntries].filter(
        (key) => !entries.has(key),
      ),
    ).toEqual([]);
  });

  it('names in spellBatches527 only Spells of spellFields527', () => {
    const named = Object.values(spellBatches527).flatMap((batch) =>
      Object.values(batch),
    );
    expect(named).toHaveLength(92);
    for (const key of named) expect(Object.keys(spellFields527)).toContain(key);
  });
});

// The batch units of spells-528 to 536 asserted the admission gate's class
// for named Spells: those it admitted, the batch's others it held, spells-536's
// dependent omission and held reasons, and the record-level 3.5-tag holds of
// Shield Speech and Torrent of Elemental Rage. Here the gate a release runs
// decides them on their store records with the committed register
// (released-admission.ts), each against its committed row: its class, and
// for a row not admitted the hold its reason names or the books its gate row
// misses, whole (the reason's text is not pinned).
describe('the admission gate on these Spells’ store records', () => {
  it('gives the 174 keys it gates their admissions527 row’s class, and the hold or book each not admitted one is held on, with no row without a key', () => {
    expect(gatedLookups).toHaveLength(59);
    expect(gatedOthers).toHaveLength(115);
    expect(new Set(gateKeys).size).toBe(174);
    expect(admissions.size).toBe(174);
    const rows: Readonly<Record<string, ExpectedAdmission | undefined>> =
      admissions527;
    for (const [key, result] of admissions) {
      const expected = rows[key];
      if (!expected) throw new Error(`${key} (${result.name}) has no row`);
      expectGateResult(result, expected, `${key} ${expected.name}`);
    }
    expect(
      Object.keys(admissions527).filter((key) => !admissions.has(key)),
    ).toEqual([]);
  });
});

describe('the spells-527 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-527');
  it.each([
    ["Eagle's Splendor", 'wizard', 2],
    ['Human Potential', 'wizard', 2],
    ['Magic Weapon', 'wizard', 1],
    ['Beacon of Luck', 'cleric', 3],
  ] as const)(
    'recording %s on the %s list at level %i imports no Modifiers and preserves base statistics in both projections',
    (name, classTag, level) => {
      expect(spell(name).detail.levels[classTag]).toBe(level);
      const projected = calculateCharacterSheetProjections(
        sheet(name, classTag),
      );
      for (const projection of [projected.current, projected.permanent]) {
        expect(projection.abilities.strength.score).toBe(10);
        expect(projection.abilities.charisma.score).toBe(10);
        expect(projection.derivedStatistics.will.total).toBe(0);
      }
      expect(spell(name).modifiers).toEqual([]);
    },
  );

  it('imports Delayed Blast Fireball’s fire descriptor (#738)', () => {
    expect(spell('Delayed Blast Fireball').detail.descriptors).toEqual([
      'fire',
    ]);
  });
});

describe('the spells-528 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-528');
  it.each([
    ['Glitterdust', 'wizard', 2],
    ['Negative Reaction', 'wizard', 1],
    ['Emblem of Greed', 'wizard', 6],
    ['Remove Fear', 'cleric', 1],
  ] as const)(
    'recording %s on the %s list at level %i imports no Modifiers and leaves current and permanent base statistics unchanged',
    (name, classTag, level) => {
      expect(spell(name).detail.levels[classTag]).toBe(level);
      const projected = calculateCharacterSheetProjections(
        sheet(name, classTag),
      );
      for (const projection of [projected.current, projected.permanent]) {
        expect(projection.abilities.strength.score).toBe(10);
        expect(projection.abilities.charisma.score).toBe(10);
        expect(projection.derivedStatistics.will.total).toBe(0);
      }
      expect(spell(name).modifiers).toEqual([]);
    },
  );
});

describe('the spells-529 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-529');
  it.each([
    'Acute Senses',
    "Nereid's Grace",
    'Blood Rage',
    'Glue Seal',
    'Fog Cloud',
    'Form of the Alien Dragon III',
    'Visualization of the Body',
  ])('imports %s without Modifiers', (name) => {
    expect(spell(name).modifiers).toEqual([]);
  });

  it.each([
    ['Acute Senses', 'alchemist', 2],
    ['Blood Rage', 'sorcerer', 3],
    ['Unholy Aura', 'cleric', 8],
    ['Fog Cloud', 'wizard', 2],
  ] as const)(
    'recording %s on the %s list at level %i preserves current and permanent base totals',
    (name, classTag, level) => {
      expect(spell(name).detail.levels[classTag]).toBe(level);
      const projected = calculateCharacterSheetProjections(
        sheet(name, classTag),
      );
      for (const projection of [projected.current, projected.permanent]) {
        expect(projection.abilities.strength.score).toBe(10);
        expect(projection.abilities.charisma.score).toBe(10);
        expect(projection.derivedStatistics.will.total).toBe(0);
      }
    },
  );
});

describe('the spells-530 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-530');
  it.each([
    ['Resistance', 'arcanist', 0],
    ['Ooze Form II', 'alchemist', 6],
    ['Legendary Proportions', 'alchemist', 6],
    ['Atavism', 'druid', 4],
    ['Mental Barrier II', 'psychic', 3],
    ['Wall of Lava', 'arcanist', 8],
    ['Fungal Blisters', 'alchemist', 2],
    ['Ceremony', 'cleric', 1],
    ['Power Word Blind', 'arcanist', 7],
    ['Vomit Twin', 'alchemist', 3],
  ] as const)(
    'recording %s on the %s list at level %i grants no passive bonus to Strength or Constitution',
    (name, classTag, level) => {
      expect(spell(name).detail.levels[classTag]).toBe(level);
      const projected = calculateCharacterSheetProjections(
        sheet(name, classTag),
      );
      for (const view of [projected.current, projected.permanent]) {
        expect(view.abilities.strength.score).toBe(10);
        expect(view.abilities.constitution.score).toBe(10);
      }
    },
  );
});

describe('the spells-531 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-531');
  it.each([
    ['Ward Shield', ['spells']],
    ['Symbol of Slowing', [null, null, null, null]],
    ['Guardian of Faith', [null, null, null, null, null, null]],
    ['Caging Bomb Admixture', [null]],
    ['Metabolic Molting', [null]],
    ['Wall of Sound', [null]],
  ] as const)(
    '%s imports its Situational Notes with the Situations %j',
    (name, situations) => {
      const notes = spell(name).situationalNotes;
      if (!notes) throw new Error(`${name} has no Situational Notes`);
      expect(notes).toHaveLength(situations.length);
      expect(notes.map((note) => note.situation ?? null)).toEqual(situations);
    },
  );

  it.each([
    ['Mental Barrier I', 'psychic', 2],
    ['Plant Shape II', 'alchemist', 6],
    ['Prayer', 'cleric', 3],
    ['Firebrand', 'arcanist', 7],
    ['Insect Scouts', 'antipaladin', 4],
    ['Harrowing', 'arcanist', 3],
    ['Diamond Spray', 'arcanist', 3],
    ['Caging Bomb Admixture', 'alchemist', 6],
    ['Grease', 'arcanist', 1],
    ['Blood Money', 'arcanist', 1],
    ['Aid', 'adept', 2],
  ] as const)(
    'recording %s on the %s list at level %i grants no passive bonus to Strength or Constitution',
    (name, classTag, level) => {
      expect(spell(name).detail.levels[classTag]).toBe(level);
      const projected = calculateCharacterSheetProjections(
        sheet(name, classTag),
      );
      for (const view of [projected.current, projected.permanent]) {
        expect(view.abilities.strength.score).toBe(10);
        expect(view.abilities.constitution.score).toBe(10);
      }
    },
  );
});

describe('the spells-532 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-532');
  it.each([
    ['Blood Armor', 'alchemist', 2],
    ['Rigor Mortis', 'arcanist', 4],
    ['Rags to Riches', 'alchemist', 3],
    ["Identifier's Eye", 'alchemist', 2],
    ['Dazzling Blade', 'arcanist', 1],
    ['Mind Over Matter', 'mesmerist', 2],
    ['Ethereal Envelope', 'psychic', 5],
    ['Enlarge Person', 'alchemist', 1],
    ['Cushioning Bands', 'arcanist', 2],
    ['Second Wind', 'antipaladin', 3],
  ] as const)(
    'recording %s on the %s list at level %i never applies it as a running effect',
    (name, classTag, level) => {
      expect(spell(name).detail.levels[classTag]).toBe(level);
      const projected = calculateCharacterSheetProjections(
        sheet(name, classTag),
      );
      for (const calculated of [projected.current, projected.permanent]) {
        expect(calculated.abilities.strength.score).toBe(10);
        expect(calculated.abilities.constitution.score).toBe(10);
        expect(calculated.spellEffects).toEqual([]);
      }
    },
  );

  it('preserves Jolt’s absent optional properties through JSON and schema transport without substituting null', () => {
    const jolt = spell('Jolt');
    const transported: unknown = JSON.parse(JSON.stringify(jolt));
    const schema = z.object({
      prerequisiteText: z.string().optional(),
      unsupported: z.array(
        z.object({ field: z.string(), value: z.unknown().optional() }),
      ),
    });
    const roundtrip = schema.parse(transported);
    expect(Object.hasOwn(jolt, 'prerequisiteText')).toBe(false);
    expect(Object.hasOwn(roundtrip, 'prerequisiteText')).toBe(false);
    expect(roundtrip.prerequisiteText).toBeUndefined();
    const issue = jolt.unsupported.find(
      (row) => row.field === 'curation.mechanics',
    );
    const readback = roundtrip.unsupported.find(
      (row) => row.field === 'curation.mechanics',
    );
    expect(issue).toBeDefined();
    expect(Object.hasOwn(issue ?? {}, 'value')).toBe(false);
    expect(Object.hasOwn(readback ?? {}, 'value')).toBe(false);
    expect(readback?.value).toBeUndefined();
  });
});

describe('the spells-533 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-533');
  it.each([
    ['Death Knell', 'antipaladin', 1],
    ['Heightened Reflexes', 'bard', 2],
    ['Stoneskin', 'adept', 4],
    ['Heal, Mass', 'cleric', 9],
    ['Alter Self', 'alchemist', 2],
    ['Incorporeal Chains', 'psychic', 6],
    ['Pesh Vigor', 'alchemist', 1],
    ['Instant Weapon', 'arcanist', 2],
    ['Calculated Luck', 'cleric', 3],
    ['Release the Hounds', 'arcanist', 5],
  ] as const)(
    'recording %s on the %s list at level %i does not apply it as an effect',
    (name, classTag, level) => {
      expect(spell(name).detail.levels[classTag]).toBe(level);
      const projected = calculateCharacterSheetProjections(
        sheet(name, classTag),
      );
      for (const calculated of [projected.current, projected.permanent]) {
        expect(calculated.abilities.strength.score).toBe(10);
        expect(calculated.abilities.constitution.score).toBe(10);
        expect(calculated.spellEffects).toEqual([]);
      }
    },
  );

  it('imports Armor of Darkness, whose record lists only a Darkness domain level, with that granted level and no class levels', () => {
    const armor = spell('Armor of Darkness');
    expect(armor.detail.grantedLevels).toEqual({ domain: { Darkness: 4 } });
    expect(armor.detail.levels).toEqual({});
  });
});

describe('the spells-534 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-534');
  it.each([
    ['Barkskin', 'alchemist', 2],
    ['Cultural Adaptation', 'arcanist', 1],
    ['Caustic Blood', 'alchemist', 4],
    ['Mathematical Curse', 'antipaladin', 2],
    ['Certain Grip', 'alchemist', 2],
    ['Resounding Clang', 'bard', 2],
    ['Monstrous Physique I', 'alchemist', 3],
    ['Reflexive Barrier', 'magus', 3],
    ['Karmic Blessing', 'cleric', 1],
    ['Ray of Enfeeblement', 'arcanist', 1],
  ] as const)(
    'recording %s on the %s list at level %i does not apply it as a running effect',
    (name, classTag, level) => {
      expect(spell(name).detail.levels[classTag]).toBe(level);
      const projected = calculateCharacterSheetProjections(
        sheet(name, classTag),
      );
      for (const result of [projected.current, projected.permanent]) {
        expect(result.abilities.strength.score).toBe(10);
        expect(result.abilities.constitution.score).toBe(10);
        expect(result.abilities.dexterity.score).toBe(10);
        expect(result.spellEffects).toEqual([]);
      }
    },
  );
});

describe('the spells-535 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-535');
  it.each([
    ['Sensory Amplifier', 'druid', 4],
    ['Shield Other', 'cleric', 2],
    ['Charnel House', 'antipaladin', 3],
    ['Sanctify Armor', 'inquisitor', 4],
    ['Decollate', 'alchemist', 4],
    ['Gift of the Deep', 'arcanist', 5],
    ['Fire Shield', 'alchemist', 4],
    ['Ant Haul', 'alchemist', 1],
    ['Sirocco', 'arcanist', 6],
  ] as const)(
    'recording %s on the %s list at level %i does not make it a running effect',
    (name, classTag, level) => {
      expect(spell(name).detail.levels[classTag]).toBe(level);
      const projected = calculateCharacterSheetProjections(
        sheet(name, classTag),
      );
      for (const result of [projected.current, projected.permanent]) {
        expect(result.abilities.strength.score).toBe(10);
        expect(result.abilities.dexterity.score).toBe(10);
        expect(result.spellEffects).toEqual([]);
      }
    },
  );
});

describe('the spells-536 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-536');
  it.each([
    ['Corruption Resistance', 'antipaladin', 2],
    ['Jump', 'alchemist', 1],
    ["Cat's Grace", 'adept', 2],
    ['Guidance', 'adept', 0],
    ['Power Word Stun', 'arcanist', 8],
    ['Freezing Sphere', 'arcanist', 6],
    ['Dimension Door', 'arcanist', 4],
    ['Barbed Chains', 'antipaladin', 1],
  ] as const)(
    'recording %s on the %s list at level %i does not turn it into an effect',
    (name, classTag, level) => {
      expect(spell(name).detail.levels[classTag]).toBe(level);
      const projected = calculateCharacterSheetProjections(
        sheet(name, classTag),
      );
      for (const projection of [projected.current, projected.permanent]) {
        expect(projection.abilities.strength.score).toBe(10);
        expect(projection.abilities.dexterity.score).toBe(10);
        expect(projection.spellEffects).toEqual([]);
      }
    },
  );
});
