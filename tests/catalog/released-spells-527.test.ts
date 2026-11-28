// @vitest-environment node
// pbl-released-spells-2 (PRD #251): the spell batch units' resolver blocks
// (spells-527 to spells-536), on entries imported from the pinned store. One
// import holds every Spell of these batches the two new files name
// (`spellFields527`, released-spells-527-tables.ts, which holds each one's
// expected fields; `spellBatches527` in released-spell-keys.ts gives the
// names the cases look them up by). No case depends on a class record: the
// importer keeps a Spell's class levels as its record lists them, and no
// case reads the tags it reports for classes the import lacks. Each case
// asserts what the import emits for those Spells, what the sheet computes
// from them and what the admission gate decides for them, with literal
// expected values; the batch reviews' records are not read.
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { calculateCharacterSheetProjections } from '../../src/lib/character-sheet';
import { releasedAdmission } from './released-admission';
import { importReleasedEntries } from './released-entries';
import { spellBatches527 } from './released-spell-keys';
import { spellBatch } from './released-spell-sheet';
import {
  admissions527,
  spellFields527,
  type ExpectedAdmission,
  type SpellFields,
} from './released-spells-527-tables';

const fieldRows: readonly (readonly [string, SpellFields])[] =
  Object.entries(spellFields527);
const { entries } = await importReleasedEntries(fieldRows.map(([key]) => key));
const admissionRows: readonly (readonly [string, ExpectedAdmission])[] =
  Object.entries(admissions527);
const admissions = await releasedAdmission(admissionRows.map(([key]) => key));

// The batch units (spells-529 to 536) bound the class levels every Spell of
// their import emitted to its record's learnedAt.class (none for a record
// without one), spells-529 to 531 its descriptors to the review's published
// list, and all of them required no Modifiers; spells-532 counted the
// Situational Notes its Spells emitted against the review's. Here every Spell
// this file imports is compared whole with its committed row: its name,
// class levels, descriptors and each Note's Situation, and no Modifiers.
describe('every Spell this file imports', () => {
  it('imports the 109 Spells of spellFields527, each with the row’s class levels, descriptors and Note Situations and no Modifiers', () => {
    expect(fieldRows).toHaveLength(109);
    const spells = [...entries.values()].filter(
      (row) => row.detail.kind === 'spell',
    );
    expect(spells).toHaveLength(109);
    for (const [key, expected] of fieldRows) {
      const row = entries.get(key);
      if (row?.detail.kind !== 'spell') throw new Error(`${key} is no Spell`);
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
// for a row not admitted the hold or book its reason names (the
// reason's text is not pinned).
describe('the admission gate on these Spells’ store records', () => {
  it('gives the 174 keys of admissions527 their committed class, and the hold or book each not admitted one is held on', () => {
    expect(admissionRows).toHaveLength(174);
    expect(admissions.size).toBe(174);
    for (const [key, expected] of admissionRows) {
      const result = admissions.get(key);
      if (!result) throw new Error(`No gate result for ${key}`);
      expect(result.class, `${key} ${expected.name}`).toBe(expected.class);
      if (expected.class !== 'admitted')
        expect(result.reason, key).toContain(expected.names);
    }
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
