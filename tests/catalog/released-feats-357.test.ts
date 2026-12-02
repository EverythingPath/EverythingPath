// @vitest-environment node
// pbl-released-feats-4 (PRD #251): the feat batch units' resolver blocks
// (feats-357 to feats-366), on entries imported from the pinned store. One
// import holds every key of the ten batches' key data (released-feat-keys.ts);
// each describe looks its feats up by name within its batch's named keys, as
// the batch units looked them up within their preview, and picks a Modifier's
// local Situation by its position (`indexSituation`), as each of the ten
// units' `situation(name, index, sheetEntryId)` did. Each case asserts what
// the importer emits for the named entries and what the resolver or the sheet
// computes from them; the batch reviews' records and comparison files are not
// read, so the units' checks of those stay with the units. A Situational
// Note is asserted by its shape (how many, each one's target, Situation and
// condition), never by its text.
//
// The last describe carries the assertions on rule-bearing fields of emitted
// entries that the units' proof blocks held, and the batch-wide ones of their
// resolver blocks, over the entries of each batch this file imports
// (pbl-released-kinds-decision-20261128.md and its addenda): the prerequisite
// kinds the parser-finding blocks named; each imported entry's rule-bearing
// fields against the literal table `batchFields`
// (released-feats-357-tables.ts); and the release gate's class for each named
// feat on the released import with the committed register (`batchGate`), run
// with `releasedGateStates` of released-buff-sheet.ts, the existing helper
// that gives a gate row's missing notices beside its class
// (released-admission.ts gives the class and reason only).
import { describe, expect, it } from 'vitest';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import { importedCatalogEntrySchema } from '../../src/lib/catalog/imported-entry-schema';
import {
  calculateCharacterSheetProjections,
  resolveSheet,
  type CharacterSheetInput,
} from '../../src/lib/character-sheet';
import {
  expectGateResult,
  releasedGateStates,
  type GateExpectation,
} from './released-buff-sheet';
import { importReleasedEntries } from './released-entries';
import {
  batchFields,
  batchGate,
  incidentalDetailFields,
  importedWithoutRow,
  incidentalFields,
  ruleBearingDetailFields,
  ruleBearingFields,
} from './released-feats-357-tables';
import {
  featBatches,
  featBatchKeys,
  type FeatBatch,
} from './released-feat-keys';
import { featBatch } from './released-feat-sheet';
import { expectAutomaticSkillFocus } from './skill-focus-assertions';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import { readCommittedRegisterAdmission } from '../../scripts/catalog/register-admission';
import { gateOutcomeOf } from './released-admission';

const batches = [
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
] as const satisfies readonly FeatBatch[];

const { entries, artifact } = await importReleasedEntries(
  featBatchKeys(batches),
);
// The release gate's results on the same import (one gate run).
const gateStates = await releasedGateStates(artifact);

type Batch = ReturnType<typeof featBatch>;
type Modifier = ReturnType<Batch['modifiers']>[number];

/**
 * The units' `situation(name, index = 0, sheetEntryId)`: the local Situation
 * of the Modifier at the index, on the feat key's sheet entry or the one
 * given.
 */
function situationOf(batch: Batch) {
  return (name: string, index = 0, sheetEntryId?: string) => ({
    ...batch.indexSituation(name, index),
    ...(sheetEntryId === undefined ? {} : { sheetEntryId }),
  });
}

/**
 * The units' `all(name, sheetEntryId)`: one local Situation for every
 * Modifier of the entry, each of which must have one.
 */
function allOf(batch: Batch) {
  const situation = situationOf(batch);
  return (name: string, sheetEntryId?: string) =>
    batch
      .modifiers(name)
      .map((_, index) => situation(name, index, sheetEntryId));
}

/** The units' `other`: an unrelated entry's bonus of the row's type. */
function other(row: Modifier, value: number, source = 'other-entry') {
  return {
    ...row,
    sheetEntryId: source,
    catalogEntryId: source,
    source,
    entryName: source,
    value,
    condition: undefined,
  };
}

/** The units' `withAbility`: the sheet with one base ability score changed. */
function withAbility(
  sheet: CharacterSheetInput,
  target: string,
  value: number,
): CharacterSheetInput {
  return {
    ...sheet,
    catalogEntries: sheet.catalogEntries.map((row) =>
      row._id === 'base'
        ? {
            ...row,
            modifiers: row.modifiers?.map((modifier) =>
              modifier.target === target ? { ...modifier, value } : modifier,
            ),
          }
        : row,
    ),
  };
}

/**
 * An entry's Situational Notes without their text (incidental, the catalog
 * digest's): how many it has, each one's target, Situation and condition.
 */
function noteShapes(row: { situationalNotes?: readonly { text: string }[] }) {
  return row.situationalNotes?.map(({ text: _text, ...rest }) => rest);
}

/** The current breakdowns of a sheet. */
const breakdowns = (
  sheet: CharacterSheetInput,
  options?: Parameters<typeof calculateCharacterSheetProjections>[1],
) => calculateCharacterSheetProjections(sheet, options).current.breakdowns;

/** The targets whose current total is neither 0 nor 10, with the total. */
function changedTotals(sheet: CharacterSheetInput) {
  return Object.entries(breakdowns(sheet))
    .filter(([, row]) => row.total !== 0 && row.total !== 10)
    .map(([target, row]) => [target, row.total]);
}

/**
 * The feats of the batch's key data (released-feat-keys.ts: its named feats
 * and the feats among its references), as the import emits them: a
 * population decided by the key data, not by the table a case checks.
 */
function batchFeats(batch: (typeof batches)[number]) {
  return featBatchKeys([batch]).flatMap((key) => {
    const row = entries.get(key);
    if (!row) throw new Error(`${key} was not imported`);
    return row.detail.kind === 'feat' ? [row] : [];
  });
}

/** The Modifiers on the given targets of the given entries. */
const modifiersOn = (
  rows: readonly { modifiers: readonly { target: string }[] }[],
  targets: readonly string[],
) =>
  rows.flatMap((row) =>
    row.modifiers.filter((modifier) => targets.includes(modifier.target)),
  );

describe('the feats-357 keys', () => {
  const batch = featBatch(entries, 'feats-357');
  const { entry, modifiers, featSheet } = batch;
  const situation = situationOf(batch);

  it('adds the Shielded Caster shield increments within the entry, scoped to its holder and nonstacking with other competence bonuses', () => {
    const rows = modifiers('Shielded Caster');
    expect(resolveSheet(rows).concentration.total).toBe(0);
    const base = situation('Shielded Caster');
    expect(resolveSheet(rows, { situations: [base] }).concentration.total).toBe(
      4,
    );
    expect(
      resolveSheet(rows, {
        situations: [base, situation('Shielded Caster', 1)],
      }).concentration.total,
    ).toBe(5);
    expect(
      resolveSheet(rows, {
        situations: [base, situation('Shielded Caster', 2)],
      }).concentration.total,
    ).toBe(6);
    expect(
      resolveSheet(rows, {
        situations: [situation('Shielded Caster', 0, 'other-holder')],
      }).concentration.total,
    ).toBe(0);
    const item = {
      ...rows[0]!,
      sheetEntryId: 'item',
      catalogEntryId: 'item',
      source: 'item',
      value: 3,
      condition: undefined,
    };
    expect(
      resolveSheet([...rows, item], {
        situations: [base, situation('Shielded Caster', 1)],
      }).concentration.total,
    ).toBe(5);
    expect(resolveSheet([...rows, item]).concentration.total).toBe(3);
  });

  it('doubles the Swamp Dweller Swim rank branch only in marshy terrain', () => {
    const rows = modifiers('Swamp Dweller');
    expect(resolveSheet(rows)['skill.swm'].total).toBe(0);
    expect(
      resolveSheet(rows, { situations: [situation('Swamp Dweller', 0)] })[
        'skill.swm'
      ].total,
    ).toBe(2);
    expect(
      resolveSheet(rows, {
        situations: [
          situation('Swamp Dweller', 0),
          situation('Swamp Dweller', 2),
        ],
      })['skill.swm'].total,
    ).toBe(4);
    expect(
      resolveSheet(rows, {
        situations: [
          situation('Swamp Dweller', 1),
          situation('Swamp Dweller', 3),
        ],
      })['skill.swm'].total,
    ).toBe(8);
  });

  it('keeps Swamper climb and swim always on, its Acrobatics balance-only, and stops when inactive', () => {
    const rows = modifiers('Swamper');
    const plain = resolveSheet(rows);
    expect(plain['skill.clm'].total).toBe(2);
    expect(plain['skill.swm'].total).toBe(2);
    expect(plain['skill.acr'].total).toBe(0);
    expect(
      resolveSheet(rows, { situations: [situation('Swamper', 2)] })['skill.acr']
        .total,
    ).toBe(2);
    const sheet = featSheet('Swamper', 'situation');
    expect(breakdowns(sheet)['skill.clm'].total).toBe(2);
    sheet.entries = sheet.entries.map((row) =>
      row.kind === 'feat' ? { ...row, active: false } : row,
    );
    expect(breakdowns(sheet)['skill.clm'].total).toBe(0);
  });

  it('resolves the Reckless Rage penalties with one Power Attack damage branch at a time', () => {
    const rows = modifiers('Reckless Rage');
    expect(resolveSheet(rows)['damage.melee'].total).toBe(0);
    const penalties = [
      situation('Reckless Rage', 0),
      situation('Reckless Rage', 1),
    ];
    const branches = [
      [2, 2],
      [3, 3],
      [4, 1],
    ] as const;
    expect(branches).toHaveLength(3);
    for (const [index, damage] of branches) {
      const totals = resolveSheet(rows, {
        situations: [...penalties, situation('Reckless Rage', index)],
      });
      expect(totals['damage.melee'].total).toBe(damage);
      expect(totals['attack.melee'].total).toBe(-1);
      expect(totals.cmb.total).toBe(-1);
      expect(totals['attack.ranged'].total).toBe(0);
    }
    // Every branch applies while raging or using raging song, like the
    // penalties: each of its five Modifiers has a local Situation.
    const labels = rows.map((row) => {
      const scope = row.condition?.situation;
      if (typeof scope !== 'object' || !('local' in scope))
        throw new Error('Expected local Situation');
      return scope.local;
    });
    expect(labels).toHaveLength(5);
    for (const label of labels)
      expect(label).toContain('while raging or using raging song');
    // Power Attack's +50% case covers two-handed weapons, one-handed weapons
    // in two hands and 1-1/2-Strength primary natural weapons; +2 excludes
    // them.
    const [, , normal, increased, halved] = labels;
    expect(increased).toEqual(
      expect.stringContaining('a one-handed weapon wielded in two hands'),
    );
    expect(increased).toContain(
      'a primary natural weapon that adds 1-1/2 times Strength',
    );
    expect(increased).toContain('a two-handed weapon');
    expect(normal).toContain('does not add 1-1/2 times Strength');
    expect(normal).not.toContain('two hands');
    expect(halved).toContain('off-hand weapon or secondary natural weapon');
    const naturalOneAndHalf = resolveSheet(rows, {
      situations: [...penalties, situation('Reckless Rage', 3)],
    });
    expect(naturalOneAndHalf['damage.melee'].total).toBe(3);
    expect(
      resolveSheet(rows, {
        situations: [
          ...penalties,
          situation('Reckless Rage', 3, 'other-holder'),
        ],
      })['damage.melee'].total,
    ).toBe(0);
  });

  it('uses shared Situations only where their scope matches', () => {
    const pbs = resolveSheet(modifiers('Point-Blank Shot (Mythic)'), {
      situations: ['within30ft'],
    });
    expect(pbs['attack.ranged'].total).toBe(1);
    expect(pbs['damage.ranged'].total).toBe(1);
    expect(pbs['attack.melee'].total).toBe(0);
    expect(
      resolveSheet(modifiers('Point-Blank Shot (Mythic)'))['attack.ranged']
        .total,
    ).toBe(0);
    const fey = resolveSheet(modifiers('Fey Foundling'), {
      situations: ['death'],
    });
    expect([
      fey['save.fort'].total,
      fey['save.ref'].total,
      fey['save.will'].total,
    ]).toEqual([2, 2, 2]);
    expect(
      resolveSheet(modifiers('Fey Foundling'), { situations: ['fear'] })[
        'save.will'
      ].total,
    ).toBe(0);
    expect(
      resolveSheet(modifiers('Deadhand Initiate'), { situations: ['fear'] })[
        'save.will'
      ].total,
    ).toBe(0);
    expect(
      resolveSheet(modifiers('Deadhand Initiate'), {
        situations: [situation('Deadhand Initiate')],
      })['save.will'].total,
    ).toBe(2);
  });

  it('keeps each Tribal Scars following and Masked Symbol concept to its own Situation', () => {
    const scars = modifiers('Tribal Scars');
    const bearpelt = resolveSheet(scars, {
      situations: [situation('Tribal Scars', 0), situation('Tribal Scars', 1)],
    });
    expect(bearpelt['save.fort'].total).toBe(1);
    expect(bearpelt['skill.int'].total).toBe(2);
    expect(bearpelt['save.ref'].total).toBe(0);
    expect(bearpelt.cmb.total).toBe(0);
    const greattusk = resolveSheet(scars, {
      situations: [situation('Tribal Scars', 2), situation('Tribal Scars', 3)],
    });
    expect(greattusk.cmb.total).toBe(2);
    expect(greattusk['skill.rid'].total).toBe(2);
    expect(greattusk['save.fort'].total).toBe(0);
    const symbol = modifiers('Masked Symbol');
    const fear = resolveSheet(symbol, {
      situations: [situation('Masked Symbol', 2)],
    });
    expect(fear['skill.int'].total).toBe(3);
    expect(fear['skill.dip'].total).toBe(0);
    expect(
      resolveSheet(symbol, { situations: [situation('Masked Symbol', 3)] })[
        'skill.dip'
      ].total,
    ).toBe(3);
  });

  it('keeps recipient effects, dice, uses and the Survivor stabilize rule off holder totals, as Notes without a Situation', () => {
    const names = [
      'Esoteric Abjuration',
      'Stance of the Xorn',
      'Basic Harmony',
      'Babble-Peddler',
      'Moonlight Summons',
      'Spider Summoner',
      'Kinslayer',
      'Elemental Strike',
      'Mighty Bite',
      'Sap Adept',
      'Swarm Scatter',
    ];
    expect(names).toHaveLength(11);
    for (const name of names) {
      expect(modifiers(name), name).toEqual([]);
      expect(noteShapes(entry(name)), name).toEqual([{}]);
    }
    const survivor = entry('Survivor');
    expect(survivor.modifiers).toEqual([]);
    // Its stabilize rule among its two Notes, neither with a Situation.
    expect(noteShapes(survivor)).toEqual([{}, {}]);
  });
});

describe('the feats-358 keys', () => {
  const batch = featBatch(entries, 'feats-358');
  const { entry, modifiers, featSheet } = batch;
  const situation = situationOf(batch);

  // #724: the rank threshold is automatic, read from the skill's recorded
  // ranks.
  it('resolves each admitted Skill Focus from its own skill ranks and for that skill only, without stacking copies', () => {
    const skillFocus = [
      ['Skill Focus (Spellcraft)', 'skill.spl'],
      ['Skill Focus (Sense Motive)', 'skill.sen'],
      ['Skill Focus (Perform)', 'skill.prf'],
    ] as const;
    expect(skillFocus).toHaveLength(3);
    for (const [name, target] of skillFocus) {
      const rows = modifiers(name);
      expectAutomaticSkillFocus({ modifiers: rows, target });
      expect(
        resolveSheet(rows, { skillRanks: { [target]: 10, 'skill.clm': 10 } })[
          'skill.clm'
        ].total,
      ).toBe(0);
    }
    // No ranks and Charisma 10: Skill Focus's +3 alone.
    expect(
      breakdowns(featSheet('Skill Focus (Perform)', 'situation'))['skill.prf']
        .total,
    ).toBe(3);
  });

  it('applies the Discerning Eye and Zealous Mind required notes once, at the published scope', () => {
    const eye = modifiers('Discerning Eye');
    const illusions = resolveSheet(eye, { situations: ['illusions'] });
    expect([
      illusions['save.fort'].total,
      illusions['save.ref'].total,
      illusions['save.will'].total,
    ]).toEqual([2, 2, 2]);
    expect(
      resolveSheet(eye, { situations: ['enchantment'] })['save.will'].total,
    ).toBe(0);
    expect(
      resolveSheet(eye, {
        situations: [situation('Discerning Eye', 1, 'x')],
      })['skill.lin'].total,
    ).toBe(0);
    expect(
      resolveSheet(eye, { situations: [situation('Discerning Eye', 1)] })[
        'skill.lin'
      ].total,
    ).toBe(2);
    expect(resolveSheet(eye)['skill.lin'].total).toBe(0);
    const zealous = modifiers('Zealous Mind');
    expect(zealous).toHaveLength(1);
    expect(resolveSheet(zealous)['save.will'].total).toBe(0);
    const breakFree = resolveSheet(zealous, {
      situations: [situation('Zealous Mind')],
    });
    expect([
      breakFree['save.fort'].total,
      breakFree['save.will'].total,
    ]).toEqual([2, 2]);
  });

  it('keeps the Prophet Completion Benefit exclusive and its sacred and profane bonuses on separate Situations', () => {
    const rows = modifiers('Prophet');
    expect(rows.map((row) => [row.target, row.bonusType, row.value])).toEqual([
      ['ac', 'sacred', 1],
      ['ac', 'sacred', 2],
      ['saves', 'sacred', 2],
      ['ac', 'profane', 1],
      ['ac', 'profane', 2],
      ['saves', 'profane', 2],
    ]);
    // The aggregate AC target lands on the other-bonus AC leaf.
    expect(resolveSheet(rows)['ac.other'].total).toBe(0);
    const before = resolveSheet(rows, {
      situations: [situation('Prophet', 0)],
    });
    expect(before['ac.other'].total).toBe(1);
    expect(before['save.will'].total).toBe(0);
    const after = resolveSheet(rows, {
      situations: [situation('Prophet', 1), situation('Prophet', 2)],
    });
    expect(after['ac.other'].total).toBe(2);
    expect(after['save.ref'].total).toBe(2);
    // Before and after are exclusive; the sacred +2 replaces the +1.
    expect(
      resolveSheet(rows, {
        situations: [situation('Prophet', 0), situation('Prophet', 1)],
      })['ac.other'].total,
    ).toBe(2);
    expect(
      resolveSheet(rows, {
        situations: [situation('Prophet', 4), situation('Prophet', 5)],
      })['save.fort'].total,
    ).toBe(2);
    expect(
      resolveSheet(rows, { situations: [situation('Prophet', 3, 'other')] })[
        'ac.other'
      ].total,
    ).toBe(0);
  });

  it('resolves typed holder bonuses without stacking same-type bonuses from other entries', () => {
    const allied = modifiers('Allied Spellcaster');
    expect(
      resolveSheet(allied, {
        situations: [situation('Allied Spellcaster', 0)],
      }).casterLevel.total,
    ).toBe(2);
    expect(
      resolveSheet(allied, {
        situations: [situation('Allied Spellcaster', 1)],
      }).casterLevel.total,
    ).toBe(4);
    expect(
      resolveSheet([...allied, other(allied[0]!, 3)], {
        situations: [situation('Allied Spellcaster', 0)],
      }).casterLevel.total,
    ).toBe(3);
    expect(resolveSheet(allied).casterLevel.total).toBe(0);
    const stone = modifiers('Echoes of Stone');
    expect(
      resolveSheet(stone, { situations: [situation('Echoes of Stone', 0)] })[
        'skill.per'
      ].total,
    ).toBe(4);
    expect(
      resolveSheet(stone, {
        situations: [situation('Echoes of Stone', 0, 'another-holder')],
      })['skill.per'].total,
    ).toBe(0);
    expect(
      resolveSheet(stone, { situations: [situation('Echoes of Stone', 1)] })[
        'skill.sur'
      ].total,
    ).toBe(4);
    const swings = modifiers('Shield of Swings');
    const swung = resolveSheet([...swings, other(swings[0]!, 2, 'buckler')], {
      situations: [
        situation('Shield of Swings', 0),
        situation('Shield of Swings', 1),
      ],
    });
    // Shield bonuses do not stack: the +4 replaces a +2 buckler.
    expect(swung['ac.shield'].total).toBe(4);
    // The unit's relative check (CMD under both Situations equals CMD with
    // none plus 4), as its two totals.
    expect(resolveSheet(swings).cmd.total).toBe(0);
    expect(swung.cmd.total).toBe(4);
  });

  it('adds Persuasive (Mythic) as the increment only and keeps Criminal Reputation rank branches per skill', () => {
    const mythic = modifiers('Persuasive (Mythic)');
    const base = resolveSheet(mythic);
    expect([base['skill.dip'].total, base['skill.int'].total]).toEqual([2, 2]);
    // The base Persuasive bonus comes from its own entry and stacks
    // (untyped).
    expect(
      resolveSheet([...mythic, other(mythic[0]!, 2, 'persuasive')])['skill.dip']
        .total,
    ).toBe(4);
    const criminal = modifiers('Criminal Reputation');
    expect(resolveSheet(criminal)['skill.dip'].total).toBe(0);
    const low = resolveSheet(criminal, {
      situations: [situation('Criminal Reputation', 0)],
    });
    expect([low['skill.dip'].total, low['skill.int'].total]).toEqual([2, 0]);
    const high = resolveSheet(criminal, {
      situations: [
        situation('Criminal Reputation', 1),
        situation('Criminal Reputation', 2),
      ],
    });
    expect([high['skill.dip'].total, high['skill.int'].total]).toEqual([4, 2]);
  });

  it('keeps recipient, target, dice, resource and mythic-tier bodies off holder totals, as one Note without a Situation each', () => {
    const names = [
      'Knocking Blows',
      'Bolster Undead',
      'Starlight Summons',
      'Command Plants',
      'Tag-Team Interrogation',
      'Venomous Stare',
      'Fighting Frenzy',
      'Kirin Strike',
      'Focused Ooze Expertise',
      'Weapon Specialization (Mythic)',
      'Improved Drag (Mythic)',
      'Siege Commander',
    ];
    expect(names).toHaveLength(12);
    for (const name of names) {
      expect(modifiers(name), name).toEqual([]);
      expect(noteShapes(entry(name)), name).toEqual([{}]);
    }
  });
});

describe('the feats-359 keys', () => {
  const batch = featBatch(entries, 'feats-359');
  const { entry, modifiers, featSheet } = batch;
  const situation = situationOf(batch);

  // #724: the rank threshold is automatic, read from Profession's recorded
  // ranks.
  it("resolves the admitted Skill Focus (Profession) from the chosen Profession's ranks only, without stacking copies", () => {
    const name = 'Skill Focus (Profession)';
    const rows = modifiers(name);
    expectAutomaticSkillFocus({ modifiers: rows, target: 'skill.pro' });
    expect(
      resolveSheet(rows, {
        skillRanks: { 'skill.pro': 10, 'skill.prf': 10 },
      })['skill.prf'].total,
    ).toBe(0);
    // No ranks and Wisdom 10: Skill Focus's +3 alone.
    expect(breakdowns(featSheet(name, 'situation'))['skill.pro'].total).toBe(3);
  });

  it('applies Possessed Hand penalties and insight bonuses at their published scope without stacking insight', () => {
    const rows = modifiers('Possessed Hand');
    const base = resolveSheet(rows);
    expect([
      base.concentration.total,
      base['skill.dev'].total,
      base['skill.slt'].total,
      base['attack.melee'].total,
      base['damage.melee'].total,
    ]).toEqual([-2, 1, 1, 0, 0]);
    const hand = resolveSheet(rows, {
      situations: [situation('Possessed Hand', 1)],
    });
    expect([
      hand['attack.melee'].total,
      hand['attack.ranged'].total,
      hand['damage.melee'].total,
    ]).toEqual([1, 1, 1]);
    // Insight bonuses do not stack: another entry's +2 replaces the +1.
    const dev = rows.find((row) => row.target === 'skill.dev');
    if (!dev) throw new Error('Missing Disable Device bonus');
    expect(resolveSheet([...rows, other(dev, 2)])['skill.dev'].total).toBe(2);
    expect(
      breakdowns(featSheet('Possessed Hand', 'situation')).concentration.total,
    ).toBe(-2);
  });

  it("uses the shared mindAffecting Situation for Eagle's Resolve and keeps its morale bonuses on the source Situation", () => {
    const rows = modifiers("Eagle's Resolve");
    expect(rows[0]?.condition?.situation).toBe('mindAffecting');
    expect(resolveSheet(rows)['save.will'].total).toBe(0);
    const mind = resolveSheet(rows, { situations: ['mindAffecting'] });
    expect([
      mind['save.fort'].total,
      mind['save.ref'].total,
      mind['save.will'].total,
      mind['attack.melee'].total,
    ]).toEqual([1, 1, 1, 0]);
    const both = resolveSheet(rows, {
      situations: ['mindAffecting', situation("Eagle's Resolve", 1)],
    });
    expect([
      both['save.will'].total,
      both['attack.melee'].total,
      both['damage.ranged'].total,
    ]).toEqual([3, 2, 2]);
    // Another morale bonus does not stack with the +2.
    const morale = rows[1];
    if (!morale) throw new Error('Missing morale bonus');
    expect(
      resolveSheet([...rows, other(morale, 2)], {
        situations: [situation("Eagle's Resolve", 1)],
      })['attack.melee'].total,
    ).toBe(2);
  });

  it('resolves holder-scoped combat, save and skill bonuses only in their Situations', () => {
    const hunter = modifiers('Improved Beast Hunter');
    expect(resolveSheet(hunter).cmb.total).toBe(0);
    const animals = resolveSheet(hunter, {
      situations: [situation('Improved Beast Hunter')],
    });
    expect([
      animals.cmb.total,
      animals.cmd.total,
      animals['save.ref'].total,
      animals['save.will'].total,
    ]).toEqual([4, 4, 2, 0]);
    const resilience = modifiers('Fiendish Resilience');
    const evasion = resolveSheet(
      [...resilience, other(resilience[0]!, 2, 'competence-item')],
      { situations: [situation('Fiendish Resilience')] },
    );
    expect(evasion['save.ref'].total).toBe(4);
    const spirit = modifiers('Elven Spirit');
    expect(spirit.map((row) => [row.target, row.bonusType])).toEqual([
      ['casterLevel', 'racial'],
      ['skill.spl', 'racial'],
    ]);
    expect(
      resolveSheet(spirit, { situations: [situation('Elven Spirit', 1)] })[
        'skill.spl'
      ].total,
    ).toBe(2);
    expect(
      resolveSheet(spirit, {
        situations: [situation('Elven Spirit', 0, 'another-holder')],
      }).casterLevel.total,
    ).toBe(0);
    const leap = modifiers('Leapfrog');
    const next = resolveSheet(leap, { situations: [situation('Leapfrog')] });
    expect(
      ['skill.acr', 'skill.clm', 'skill.fly', 'skill.rid', 'skill.swm'].map(
        (target) => next[target as 'skill.acr'].total,
      ),
    ).toEqual([4, 4, 4, 4, 4]);
    const haruspicy = modifiers('Haruspicy');
    const ritual = resolveSheet(haruspicy, {
      situations: [situation('Haruspicy', 0)],
    });
    expect([ritual['skill.kre'].total, ritual.casterLevel.total]).toEqual([
      2, 0,
    ]);
    const spell = resolveSheet(haruspicy, {
      situations: [situation('Haruspicy', 1)],
    });
    expect([spell['skill.kre'].total, spell.casterLevel.total]).toEqual([0, 1]);
    const persona = resolveSheet(modifiers('Convincing Persona'), {
      situations: [situation('Convincing Persona', 0)],
    });
    expect([persona['skill.blf'].total, persona['skill.dis'].total]).toEqual([
      5, 0,
    ]);
  });

  it('adds Acrobatic (Mythic) as the increment only and keeps Stunning Assault penalties behind its option', () => {
    const mythic = modifiers('Acrobatic (Mythic)');
    const base = resolveSheet(mythic);
    expect([base['skill.acr'].total, base['skill.fly'].total]).toEqual([2, 2]);
    // Acrobatic's own +2 comes from its own entry and stacks (untyped).
    expect(
      resolveSheet([...mythic, other(mythic[0]!, 2, 'acrobatic')])['skill.acr']
        .total,
    ).toBe(4);
    const assault = modifiers('Stunning Assault');
    expect(
      assault.map((row) => [row.target, row.value, row.condition?.option]),
    ).toEqual([
      ['attack.melee', -5, true],
      ['cmb', -5, true],
    ]);
  });

  it('keeps recipient, target, dice, resource, choice and mythic-tier bodies off holder totals, as one Note without a Situation each', () => {
    const names = [
      'Gray Maiden Initiate',
      'Feral Grace',
      'Seeds of Doubt',
      'Cleansing Burst',
      'Covering Shield',
      'Bravery in Action',
      'Stunning Fist Adept',
      'Two-Weapon Fighting (Mythic)',
      'Eschew Materials (Mythic)',
      'Step of the Flighty Fey',
      'Savage Surge',
      'Adept Champion',
    ];
    expect(names).toHaveLength(12);
    for (const name of names) {
      expect(modifiers(name), name).toEqual([]);
      expect(noteShapes(entry(name)), name).toEqual([{}]);
    }
  });
});

describe('the feats-360 keys', () => {
  const batch = featBatch(entries, 'feats-360');
  const { entry, modifiers, featSheet } = batch;
  const situation = situationOf(batch);

  it('applies Sure and Fleet racial bonuses unconditionally without stacking copies', () => {
    const rows = modifiers('Sure and Fleet');
    expect(rows.map((row) => [row.target, row.bonusType, row.value])).toEqual([
      ['skill.acr', 'racial', 2],
      ['skill.clm', 'racial', 2],
    ]);
    const base = resolveSheet(rows);
    expect([base['skill.acr'].total, base['skill.clm'].total]).toEqual([2, 2]);
    // The resolver stacks racial bonuses from different entries; a second
    // copy of this Rule Identity still adds nothing.
    expect(resolveSheet([...rows, other(rows[0]!, 4)])['skill.acr'].total).toBe(
      6,
    );
    const copy = rows.map((row) => ({
      ...row,
      sheetEntryId: 'copy',
      catalogEntryId: 'copy',
    }));
    expect(resolveSheet([...rows, ...copy])['skill.clm'].total).toBe(2);
    const sheet = breakdowns(featSheet('Sure and Fleet', 'situation'));
    expect([sheet['skill.acr'].total, sheet['skill.clm'].total]).toEqual([
      2, 2,
    ]);
  });

  it('uses the shared poison and identifyMagicItems Situations and keeps one save bonus per Jungle Survivalist', () => {
    const jungle = modifiers('Jungle Survivalist');
    expect(jungle[0]?.condition?.situation).toBe('poison');
    expect(resolveSheet(jungle)['save.fort'].total).toBe(0);
    const poison = resolveSheet(jungle, { situations: ['poison'] });
    expect([
      poison['save.fort'].total,
      poison['save.ref'].total,
      poison['save.will'].total,
      poison['skill.acr'].total,
    ]).toEqual([2, 2, 2, 0]);
    // Disease and poison together still give one +2 from this entry.
    expect(
      resolveSheet(jungle, {
        situations: ['poison', situation('Jungle Survivalist', 1)],
      })['save.fort'].total,
    ).toBe(2);
    const trees = resolveSheet(jungle, {
      situations: [situation('Jungle Survivalist', 3)],
    });
    expect([trees['skill.acr'].total, trees['skill.clm'].total]).toEqual([
      2, 2,
    ]);
    expect(
      resolveSheet(jungle, {
        situations: [situation('Jungle Survivalist', 5, 'another-holder')],
      })['skill.per'].total,
    ).toBe(0);
    const cursed = modifiers('Cursed Item Detection');
    expect(cursed[0]?.condition?.situation).toBe('identifyMagicItems');
    expect(resolveSheet(cursed)['skill.spl'].total).toBe(0);
    expect(
      resolveSheet(cursed, { situations: ['identifyMagicItems'] })['skill.spl']
        .total,
    ).toBe(2);
    expect(
      breakdowns(featSheet('Cursed Item Detection', 'situation'))['skill.spl']
        .total,
    ).toBe(0);
  });

  it("adds Wings of Air as Airy Step's +2 increment with Airy Step's own label", () => {
    const wings = modifiers('Wings of Air');
    expect(wings.map((row) => [row.target, row.bonusType, row.value])).toEqual([
      ['saves', 'untyped', 2],
    ]);
    // The label, as a literal (the unit compared it with Airy Step's
    // curation outputs, which carry it three times).
    const label =
      'Against an air/electricity descriptor or electricity-damage effect';
    expect(situation('Wings of Air').local).toBe(label);
    const airy = reviewedCuration.records.find(
      (row) => row.externalKey === 'pf1-content/VKUgfTRd170uSQyL',
    );
    expect(
      airy?.outputs.flatMap((output) =>
        output.kind === 'modifier' ? [output.condition?.situation] : [],
      ),
    ).toEqual([{ local: label }, { local: label }, { local: label }]);
    // A synthetic untyped +2 on another entry (built by `other`, standing in
    // for Airy Step's own bonus) stacks with it to the restated +4.
    const both = resolveSheet([...wings, { ...other(wings[0]!, 2, 'airy') }], {
      situations: [situation('Wings of Air')],
    });
    expect(both['save.ref'].total).toBe(4);
  });

  it('keeps exclusive and holder-scoped alternatives to the strongest applicable bonus', () => {
    const foe = modifiers('Foeslayer');
    expect(foe.map((row) => [row.target, row.bonusType, row.value])).toEqual([
      ['ac', 'dodge', 1],
      ['ac', 'dodge', 2],
    ]);
    expect(
      resolveSheet(foe, { situations: [situation('Foeslayer')] })['ac.other']
        .total,
    ).toBe(1);
    expect(
      resolveSheet(foe, {
        situations: [situation('Foeslayer'), situation('Foeslayer', 1)],
      })['ac.other'].total,
    ).toBe(2);
    const champion = modifiers('Champion of Righteousness');
    const either = resolveSheet(champion, {
      situations: [situation('Champion of Righteousness')],
    });
    expect([
      either['damage.melee'].total,
      either['damage.ranged'].total,
    ]).toEqual([2, 2]);
    expect(
      resolveSheet(champion, {
        situations: [
          situation('Champion of Righteousness'),
          situation('Champion of Righteousness', 1),
        ],
      })['damage.melee'].total,
    ).toBe(4);
    const wild = modifiers('Mage of the Wild');
    expect(wild.map((row) => row.target)).toEqual([
      'concentration',
      'skill.kar',
      'skill.spl',
    ]);
    const terrain = resolveSheet(wild, {
      situations: [situation('Mage of the Wild')],
    });
    expect([
      terrain.concentration.total,
      terrain['skill.kar'].total,
      terrain['skill.spl'].total,
      terrain.casterLevel.total,
    ]).toEqual([2, 2, 2, 0]);
    const mountain = modifiers('Indomitable Mountain Style');
    // Another morale bonus does not stack with the +4.
    expect(
      resolveSheet([...mountain, other(mountain[0]!, 2)], {
        situations: [situation('Indomitable Mountain Style')],
      }).cmd.total,
    ).toBe(4);
    const horde = resolveSheet(modifiers('Ferocious Horde'), {
      situations: [situation('Ferocious Horde')],
    });
    expect([horde['attack.melee'].total, horde['attack.ranged'].total]).toEqual(
      [2, 2],
    );
    const wrath = resolveSheet(modifiers("Nature's Wrath"), {
      situations: [situation("Nature's Wrath"), situation("Nature's Wrath", 1)],
    });
    expect([wrath['save.will'].total, wrath['attack.melee'].total]).toEqual([
      -1, 1,
    ]);
    const cleaver = modifiers('Goblin Cleaver');
    expect(
      resolveSheet(cleaver, { situations: [situation('Goblin Cleaver')] })[
        'attack.melee'
      ].total,
    ).toBe(2);
    expect(
      resolveSheet(cleaver, { situations: [situation('Goblin Cleaver')] })[
        'attack.ranged'
      ].total,
    ).toBe(0);
    expect(
      breakdowns(featSheet('Champion of Righteousness', 'situation'))[
        'damage.melee'
      ].total,
    ).toBe(0);
  });

  it('keeps choice, dice, resource, speed and recipient bodies off holder totals, as one Note without a Situation each', () => {
    const names = [
      'Cecaelia Focus Tattoo',
      'Hellknight Obsession',
      'Divination Guide',
      'Blood Vengeance',
      'Guided Star',
      'Focused Shot',
      'Aquatic Ancestry',
      'Graceful Flier',
      'Aphotic Explorer',
      'Extra Stamina',
      'Spirited Charge (Mythic)',
      'Riving Strike',
    ];
    expect(names).toHaveLength(12);
    for (const name of names) {
      expect(modifiers(name), name).toEqual([]);
      expect(noteShapes(entry(name)), name).toEqual([{}]);
    }
  });
});

describe('the feats-361 keys', () => {
  const batch = featBatch(entries, 'feats-361');
  const { entry, modifiers, featSheet } = batch;
  const situation = situationOf(batch);

  // #724: the rank threshold is automatic, read from Craft's recorded ranks.
  it("resolves the admitted Skill Focus (Craft) from the chosen Craft's ranks only, without stacking copies", () => {
    const name = 'Skill Focus (Craft)';
    const rows = modifiers(name);
    expectAutomaticSkillFocus({ modifiers: rows, target: 'skill.crf' });
    expect(
      resolveSheet(rows, {
        skillRanks: { 'skill.crf': 10, 'skill.pro': 10 },
      })['skill.pro'].total,
    ).toBe(0);
    // No ranks and Intelligence 10: Skill Focus's +3 alone.
    expect(breakdowns(featSheet(name, 'situation'))['skill.crf'].total).toBe(3);
  });

  it('keeps exclusive rank, base attack bonus and completion branches to the strongest applicable bonus', () => {
    const beacon = modifiers('Spirit Beacon');
    expect(beacon.map((row) => [row.target, row.bonusType, row.value])).toEqual(
      [
        ['skill.per', 'untyped', 1],
        ['skill.per', 'untyped', 2],
        ['skill.sen', 'untyped', 1],
        ['skill.sen', 'untyped', 2],
        ['ac', 'dodge', 1],
        ['save.will', 'insight', 1],
      ],
    );
    expect(resolveSheet(beacon)['skill.per'].total).toBe(0);
    const chosen = resolveSheet(beacon, {
      situations: [situation('Spirit Beacon'), situation('Spirit Beacon', 3)],
    });
    expect([chosen['skill.per'].total, chosen['skill.sen'].total]).toEqual([
      1, 2,
    ]);
    const defended = resolveSheet(beacon, {
      situations: [
        situation('Spirit Beacon', 4),
        situation('Spirit Beacon', 5),
      ],
    });
    expect([
      defended['ac.other'].total,
      defended['save.will'].total,
      defended['save.fort'].total,
    ]).toEqual([1, 1, 0]);
    const phantom = modifiers('Vigilant Phantom');
    expect(
      resolveSheet(phantom, {
        situations: [
          situation('Vigilant Phantom'),
          situation('Vigilant Phantom', 1),
        ],
      })['skill.per'].total,
    ).toBe(8);
    expect(
      resolveSheet(phantom, {
        situations: [situation('Vigilant Phantom', 0, 'another-holder')],
      })['skill.per'].total,
    ).toBe(0);
    const snap = modifiers('Greater Snap Shot');
    expect(snap.map((row) => [row.target, row.value])).toEqual([
      ['damage.ranged', 2],
      ['damage.ranged', 4],
      ['damage.ranged', 6],
    ]);
    expect(
      resolveSheet(snap, {
        situations: [situation('Greater Snap Shot', 1)],
      })['damage.ranged'].total,
    ).toBe(4);
    expect(
      resolveSheet(snap, {
        situations: [situation('Greater Snap Shot', 1)],
      })['damage.melee'].total,
    ).toBe(0);
    const champion = modifiers('Champion');
    const challenge = resolveSheet(champion, {
      situations: [situation('Champion')],
    });
    expect([
      challenge['attack.melee'].total,
      challenge['attack.ranged'].total,
      challenge['ac.other'].total,
    ]).toEqual([1, 1, 1]);
    const completed = resolveSheet(champion, {
      situations: [
        situation('Champion'),
        situation('Champion', 1),
        situation('Champion', 2),
        situation('Champion', 3),
      ],
    });
    expect([
      completed['attack.melee'].total,
      completed['ac.other'].total,
    ]).toEqual([2, 2]);
    const ended = resolveSheet(champion, {
      situations: [situation('Champion', 4), situation('Champion', 5)],
    });
    expect([ended['attack.melee'].total, ended['ac.other'].total]).toEqual([
      -2, -2,
    ]);
    expect(
      breakdowns(featSheet('Champion', 'situation'))['attack.melee'].total,
    ).toBe(0);
  });

  it('uses the shared identifyMagicItems Situation, stacks Soulless Gaze tiers and adds the Deft Hands (Mythic) increment only', () => {
    const relic = modifiers('Relic Familiarity');
    expect(relic[1]?.condition?.situation).toBe('identifyMagicItems');
    expect(resolveSheet(relic)['skill.spl'].total).toBe(0);
    expect(
      resolveSheet(relic, { situations: ['identifyMagicItems'] })['skill.spl']
        .total,
    ).toBe(2);
    expect(
      resolveSheet(relic, { situations: [situation('Relic Familiarity')] })[
        'skill.apr'
      ].total,
    ).toBe(2);
    // Fox Trickery's Intelligence 19 condition keeps it off the shared
    // Situation.
    const fox = modifiers('Fox Trickery');
    expect(resolveSheet(fox, { situations: ['dirtyTrick'] }).cmb.total).toBe(0);
    expect(
      resolveSheet(fox, { situations: [situation('Fox Trickery')] }).cmb.total,
    ).toBe(4);
    const gaze = modifiers('Soulless Gaze');
    expect(gaze.map((row) => [row.value, row.stacksWithinEntry])).toEqual([
      [2, undefined],
      [2, true],
    ]);
    expect(resolveSheet(gaze)['skill.int'].total).toBe(2);
    expect(
      resolveSheet(gaze, { situations: [situation('Soulless Gaze', 1)] })[
        'skill.int'
      ].total,
    ).toBe(4);
    const deft = modifiers('Deft Hands (Mythic)');
    expect(deft.map((row) => [row.target, row.value, row.condition])).toEqual([
      ['skill.dev', 2, undefined],
      ['skill.slt', 2, undefined],
    ]);
    // Deft Hands' own untyped +2 from its entry stacks to the restated +4.
    expect(
      resolveSheet([...deft, other(deft[0]!, 2, 'deft-hands')])['skill.dev']
        .total,
    ).toBe(4);
    expect(
      breakdowns(featSheet('Deft Hands (Mythic)', 'situation'))['skill.slt']
        .total,
    ).toBe(2);
    expect(
      breakdowns(featSheet('Soulless Gaze', 'situation'))['skill.int'].total,
    ).toBe(2);
  });

  it('routes shield, dodge and penalty Modifiers to their published scope', () => {
    const underfoot = resolveSheet(modifiers('Underfoot (BotB)'), {
      situations: [
        situation('Underfoot (BotB)'),
        situation('Underfoot (BotB)', 1),
      ],
    });
    expect([
      underfoot['ac.shield'].total,
      underfoot['attack.melee'].total,
    ]).toEqual([2, 2]);
    const sword = modifiers('Swordplay Style');
    // A shield bonus from another source does not stack with Swordplay
    // Style.
    expect(
      resolveSheet([...sword, other(sword[0]!, 2)], {
        situations: [situation('Swordplay Style')],
      })['ac.shield'].total,
    ).toBe(2);
    expect(
      resolveSheet(modifiers('Stone Dodger'), {
        situations: [situation('Stone Dodger')],
      })['ac.other'].total,
    ).toBe(4);
    expect(
      resolveSheet(modifiers('Serpent Lash'), {
        situations: [situation('Serpent Lash')],
      }).cmb.total,
    ).toBe(-4);
    const shamed = resolveSheet(modifiers('Shamed'), {
      situations: [situation('Shamed')],
    });
    expect([
      shamed['attack.ranged'].total,
      shamed['skill.ste'].total,
      shamed['save.will'].total,
    ]).toEqual([1, 1, 0]);
    const associate = modifiers('Associate');
    expect(associate[0]?.bonusType).toBe('circumstance');
    const metals = resolveSheet(modifiers('Sense Metals and Minerals'), {
      situations: [
        situation('Sense Metals and Minerals'),
        situation('Sense Metals and Minerals', 1),
      ],
    });
    expect([metals['skill.per'].total, metals['skill.apr'].total]).toEqual([
      4, 4,
    ]);
  });

  it('keeps choice, dice, resource, speed, recipient and mythic-tier bodies off holder totals, as one Note without a Situation each', () => {
    const names = [
      'Ancient Tradition',
      'Virtuous Creed',
      'Esoteric Transmutation',
      'Graceful Athlete',
      'Frost Warrior',
      'Gather Might',
      'Hands of Valor',
      'Beacon of Hope',
      'Tengu Wings',
      'Defensive Combat Training (Mythic)',
      'Cunning',
      'Expert Sniper',
      'Meditation Master',
      'Tenebrous Spell',
    ];
    expect(names).toHaveLength(14);
    for (const name of names) {
      expect(modifiers(name), name).toEqual([]);
      expect(noteShapes(entry(name)), name).toEqual([{}]);
    }
  });
});

describe('the feats-362 keys', () => {
  const batch = featBatch(entries, 'feats-362');
  const { entry, modifiers, featSheet } = batch;
  const situation = situationOf(batch);

  // #724: the rank threshold is automatic, read from the skill's recorded
  // ranks.
  it('resolves the admitted Skill Focus (Disguise) and (Knowledge [Geography]) from their own skill ranks, without stacking copies', () => {
    const skillFocus = [
      ['Skill Focus (Disguise)', 'skill.dis'],
      ['Skill Focus (Knowledge [Geography])', 'skill.kge'],
    ] as const;
    expect(skillFocus).toHaveLength(2);
    for (const [name, target] of skillFocus) {
      const rows = modifiers(name);
      expectAutomaticSkillFocus({ modifiers: rows, target });
      // No ranks and the skill's ability at 10: Skill Focus's +3 alone.
      expect(breakdowns(featSheet(name, 'situation'))[target].total, name).toBe(
        3,
      );
    }
  });

  it('keeps exclusive rank, spending and size branches to the strongest applicable bonus', () => {
    const read = modifiers('Stone Read');
    expect(read.map((row) => [row.target, row.value])).toEqual([
      ['skill.per', 3],
      ['skill.per', 6],
    ]);
    expect(situation('Stone Read').local).toContain(
      'fewer than 10 ranks in Knowledge (dungeoneering)',
    );
    expect(resolveSheet(read)['skill.per'].total).toBe(0);
    expect(
      resolveSheet(read, { situations: [situation('Stone Read')] })['skill.per']
        .total,
    ).toBe(3);
    expect(
      resolveSheet(read, {
        situations: [situation('Stone Read'), situation('Stone Read', 1)],
      })['skill.per'].total,
    ).toBe(6);
    const psychic = modifiers('Psychic Combatant');
    expect(psychic.map((row) => [row.target, row.value])).toEqual([
      ['saves', 1],
      ['saves', 2],
    ]);
    const spent = resolveSheet(psychic, {
      situations: [
        situation('Psychic Combatant'),
        situation('Psychic Combatant', 1),
      ],
    });
    expect([
      spent['save.fort'].total,
      spent['save.ref'].total,
      spent['save.will'].total,
    ]).toEqual([2, 2, 2]);
    const wings = modifiers('Dragonfly Wings');
    expect(wings.map((row) => [row.target, row.value])).toEqual([
      ['attack.melee', 1],
      ['attack.melee', 2],
    ]);
    // The +1 is only the increment over Dragonfly Style's own +1.
    expect(situation('Dragonfly Wings').local).toContain(
      "increment over Dragonfly Style's +1",
    );
    expect(
      resolveSheet(wings, { situations: [situation('Dragonfly Wings', 1)] })[
        'attack.melee'
      ].total,
    ).toBe(2);
    expect(
      resolveSheet(wings, { situations: [situation('Dragonfly Wings', 1)] })[
        'attack.ranged'
      ].total,
    ).toBe(0);
    const porcupine = modifiers('Porcupine Defense');
    expect(porcupine.map((row) => [row.target, row.value])).toEqual([
      ['attack', 2],
      ['cmd', 2],
    ]);
    const provoked = resolveSheet(porcupine, {
      situations: [situation('Porcupine Defense')],
    });
    expect([
      provoked['attack.melee'].total,
      provoked['attack.ranged'].total,
      provoked.cmd.total,
    ]).toEqual([2, 2, 0]);
    expect(
      resolveSheet(porcupine, {
        situations: [situation('Porcupine Defense', 1)],
      }).cmd.total,
    ).toBe(2);
    expect(
      breakdowns(featSheet('Stone Read', 'situation'))['skill.per'].total,
    ).toBe(0);
  });

  it('uses the shared fear Situation, keeps narrower bonuses local and adds imported Uncanny Alertness bonuses once', () => {
    const stoic = modifiers('Stoic');
    expect(stoic[0]?.condition?.situation).toBe('fear');
    expect(resolveSheet(stoic)['save.will'].total).toBe(0);
    const afraid = resolveSheet(stoic, { situations: ['fear'] });
    expect([
      afraid['save.fort'].total,
      afraid['save.ref'].total,
      afraid['save.will'].total,
    ]).toEqual([1, 1, 1]);
    expect(
      breakdowns(featSheet('Stoic', 'situation'), { situations: ['fear'] })[
        'save.will'
      ].total,
    ).toBe(1);
    // The shared Situations do not carry these bodies' narrower scopes.
    const narrower = [
      ['Urdefhan Bladebreaker', 'sunder', 'cmb'],
      ['Net Maneuvering', 'disarm', 'cmb'],
      ['Janni Tempest', 'trip', 'cmb'],
      ['Janni Tempest', 'bullRush', 'cmb'],
      ['Demonic Style', 'charging', 'attack.melee'],
    ] as const;
    expect(narrower).toHaveLength(5);
    for (const [name, shared, target] of narrower) {
      const rows = modifiers(name);
      expect(resolveSheet(rows, { situations: [shared] })[target].total).toBe(
        0,
      );
      expect(
        resolveSheet(rows, { situations: [situation(name)] })[target].total,
        name,
      ).toBeGreaterThan(0);
    }
    expect(modifiers('Urdefhan Bladebreaker')[0]?.bonusType).toBe(
      'circumstance',
    );
    const demonic = resolveSheet(modifiers('Demonic Style'), {
      situations: [situation('Demonic Style'), situation('Demonic Style', 1)],
    });
    expect([
      demonic['attack.melee'].total,
      demonic['damage.melee'].total,
    ]).toEqual([1, 2]);
    const alert = modifiers('Uncanny Alertness');
    expect(
      alert.map((row) => [row.target, row.value, row.condition?.situation]),
    ).toEqual([
      ['skill.per', 1, undefined],
      ['skill.sen', 1, undefined],
      ['saves', 2, { local: 'saving throws against sleep and charm effects' }],
    ]);
    // Alertness's own +2 from another entry stacks with the untyped +1.
    expect(
      resolveSheet([...alert, other(alert[0]!, 2, 'alertness')])['skill.per']
        .total,
    ).toBe(3);
    expect(
      resolveSheet(alert, { situations: [situation('Uncanny Alertness', 2)] })[
        'save.will'
      ].total,
    ).toBe(2);
    const projected = breakdowns(featSheet('Uncanny Alertness', 'situation'));
    expect([
      projected['skill.per'].total,
      projected['skill.sen'].total,
      projected['save.will'].total,
    ]).toEqual([1, 1, 0]);
  });

  it('routes penalties and typed bonuses to their published scope', () => {
    const ranged = resolveSheet(modifiers('Overwatch Style'), {
      situations: [situation('Overwatch Style')],
    });
    expect([
      ranged['attack.ranged'].total,
      ranged['attack.melee'].total,
    ]).toEqual([-2, 0]);
    const stab = resolveSheet(modifiers('Stabbing Shot'), {
      situations: [situation('Stabbing Shot')],
    });
    expect([stab['attack.melee'].total, stab['attack.ranged'].total]).toEqual([
      -2, -2,
    ]);
    expect(
      resolveSheet(modifiers('Octopus Thrash'), {
        situations: [situation('Octopus Thrash')],
      }).cmb.total,
    ).toBe(-5);
    expect(
      resolveSheet(modifiers('Neckbreaker'), {
        situations: [situation('Neckbreaker')],
      })['attack.melee'].total,
    ).toBe(-5);
    expect(
      resolveSheet(modifiers('Aldori Style Aegis'), {
        situations: [situation('Aldori Style Aegis')],
      })['ac.other'].total,
    ).toBe(-2);
    const guardian = modifiers('Guardian of the Wild');
    // Dodge bonuses from different sources stack.
    expect(
      resolveSheet([...guardian, other(guardian[0]!, 1)], {
        situations: [situation('Guardian of the Wild')],
      })['ac.other'].total,
    ).toBe(3);
    const dervish = modifiers('Flame Blade Dervish');
    expect(dervish[0]?.bonusType).toBe('competence');
    // A larger competence bonus from another source replaces, not adds.
    expect(
      resolveSheet([...dervish, other(dervish[0]!, 5)], {
        situations: [situation('Flame Blade Dervish')],
      })['skill.acr'].total,
    ).toBe(5);
    const swimmer = modifiers('Master Swimmer');
    expect(
      swimmer.map((row) => [row.target, row.bonusType, row.value]),
    ).toEqual([['skill.swm', 'racial', 2]]);
    // Racial bonuses stack in the resolver, so the +2 (instead of +8) is kept
    // to characters whose only swim speed comes from this feat.
    expect(situation('Master Swimmer').local).toContain('your only swim speed');
    expect(resolveSheet(swimmer)['skill.swm'].total).toBe(0);
    expect(
      resolveSheet(swimmer, { situations: [situation('Master Swimmer')] })[
        'skill.swm'
      ].total,
    ).toBe(2);
    expect(
      breakdowns(featSheet('Master Swimmer', 'situation'))['skill.swm'].total,
    ).toBe(0);
    expect(
      resolveSheet(modifiers('Blood Drinker'), {
        situations: [situation('Blood Drinker')],
      })['save.fort'].total,
    ).toBe(1);
    const scoped = [
      ['Team Pickpocketing', 'skill.slt', 4],
      ['Druidic Decoder', 'skill.lin', 5],
      ['Blistering Feint', 'skill.blf', 2],
      ['Position of Strength', 'skill.int', 4],
      ['Mantis Wisdom', 'attack.melee', 2],
      ['Improved Back to Back', 'ac.other', 2],
    ] as const;
    expect(scoped).toHaveLength(6);
    for (const [name, target, value] of scoped) {
      const rows = modifiers(name);
      expect(resolveSheet(rows)[target].total, name).toBe(0);
      expect(
        resolveSheet(rows, { situations: [situation(name)] })[target].total,
        name,
      ).toBe(value);
    }
    const planes = resolveSheet(modifiers('Outer Planes Traveler'), {
      situations: [situation('Outer Planes Traveler')],
    });
    expect(planes['save.ref'].total).toBe(2);
  });

  it('keeps choice, resource, metamagic, mythic-tier and recipient bodies off holder totals, as one Note without a Situation each', () => {
    const names = [
      "Mother's Gift",
      'Focused Aberration Expertise',
      'Foebane Magic',
      'Raging Vitality',
      'Deceitful Incompetence',
      'Improved Reposition (Mythic)',
      'Improved Dirty Trick (Mythic)',
      'Saving Shield (Mythic)',
      'Expanded Phrenic Pool',
      'Thundering Spell',
      'Burning Amplification',
      'Pao-Lung Self-Improvement',
      'Godless Healing',
      "Skald's Vigor",
    ];
    expect(names).toHaveLength(14);
    for (const name of names) {
      expect(modifiers(name), name).toEqual([]);
      expect(noteShapes(entry(name)), name).toEqual([{}]);
    }
  });
});

describe('the feats-363 keys', () => {
  const batch = featBatch(entries, 'feats-363');
  const { entry, modifiers, featSheet } = batch;
  const situation = situationOf(batch);
  const all = allOf(batch);

  // #724: the rank threshold is automatic, read from the skill's recorded
  // ranks.
  it('resolves the admitted Skill Focus (Use Magic Device), (Diplomacy) and (Knowledge [Planes]) from their own skill ranks, without stacking copies', () => {
    const skillFocus = [
      ['Skill Focus (Use Magic Device)', 'skill.umd'],
      ['Skill Focus (Diplomacy)', 'skill.dip'],
      ['Skill Focus (Knowledge [Planes])', 'skill.kpl'],
    ] as const;
    expect(skillFocus).toHaveLength(3);
    for (const [name, target] of skillFocus) {
      const rows = modifiers(name);
      expectAutomaticSkillFocus({ modifiers: rows, target });
      // No ranks and the skill's ability at 10: Skill Focus's +3 alone.
      expect(breakdowns(featSheet(name, 'situation'))[target].total, name).toBe(
        3,
      );
    }
  });

  it('keeps exclusive duel, cold and visibility branches to the strongest bonus and typed bonuses to their stacking rules', () => {
    const aldori = modifiers('Aldori Dueling Disciple');
    expect(aldori.map((row) => [row.target, row.bonusType, row.value])).toEqual(
      [
        ['skill.int', 'morale', 2],
        ['skill.int', 'morale', 4],
      ],
    );
    expect(situation('Aldori Dueling Disciple', 1).local).toContain(
      'participating in a duel',
    );
    expect(resolveSheet(aldori)['skill.int'].total).toBe(0);
    expect(
      resolveSheet(aldori, { situations: all('Aldori Dueling Disciple') })[
        'skill.int'
      ].total,
    ).toBe(4);
    // Morale bonuses from different sources do not stack.
    expect(
      resolveSheet([...aldori, other(aldori[0]!, 3)], {
        situations: [situation('Aldori Dueling Disciple')],
      })['skill.int'].total,
    ).toBe(3);
    const cold = modifiers('Cold Celerity');
    expect(cold.map((row) => [row.target, row.value])).toEqual([
      ['init', 2],
      ['attack', 1],
      ['attack', 1],
    ]);
    const freezing = resolveSheet(cold, { situations: all('Cold Celerity') });
    expect([
      freezing.init.total,
      freezing['attack.melee'].total,
      freezing['attack.ranged'].total,
    ]).toEqual([2, 1, 1]);
    const burned = resolveSheet(cold, {
      situations: [situation('Cold Celerity', 2)],
    });
    expect([burned.init.total, burned['attack.melee'].total]).toEqual([0, 1]);
    const mark = resolveSheet(modifiers("Lamashtu's Mark"), {
      situations: [situation("Lamashtu's Mark")],
    });
    expect([mark['skill.int'].total, mark['skill.dip'].total]).toEqual([2, -2]);
    // The unit's comparison of its two Modifiers' Situations, each as the
    // literal both carry.
    const visible = {
      local: "while Lamashtu's Mark is visible",
      sheetEntryId: entry("Lamashtu's Mark").externalKey,
    };
    expect(situation("Lamashtu's Mark")).toEqual(visible);
    expect(situation("Lamashtu's Mark", 1)).toEqual(visible);
    const kyton = modifiers('Kyton Shield');
    expect(kyton.map((row) => [row.target, row.bonusType, row.value])).toEqual([
      ['ac.shield', 'shield', 1],
    ]);
    // A real shield's bonus replaces, not adds to, the feat's shield bonus.
    expect(
      resolveSheet([...kyton, other(kyton[0]!, 2)], {
        situations: [situation('Kyton Shield')],
      })['ac.shield'].total,
    ).toBe(2);
    const kirin = modifiers('Kirin Style');
    expect(kirin.map((row) => [row.target, row.bonusType, row.value])).toEqual([
      ['saves', 'untyped', 2],
      ['ac.other', 'dodge', 2],
    ]);
    const identified = resolveSheet([...kirin, other(kirin[1]!, 1)], {
      situations: all('Kirin Style'),
    });
    // Dodge bonuses from different sources stack.
    expect([
      identified['save.fort'].total,
      identified['save.ref'].total,
      identified['save.will'].total,
      identified['ac.other'].total,
    ]).toEqual([2, 2, 2, 3]);
    const fox = modifiers('Fox Shape');
    expect(fox.map((row) => [row.target, row.bonusType, row.value])).toEqual([
      ['skill.dis', 'racial', 10],
    ]);
    expect(
      resolveSheet(fox, { situations: [situation('Fox Shape')] })['skill.dis']
        .total,
    ).toBe(10);
    const aware = resolveSheet(modifiers('Dimensional Awareness'), {
      situations: [situation('Dimensional Awareness')],
    });
    expect([aware['attack.melee'].total, aware['attack.ranged'].total]).toEqual(
      [2, 2],
    );
    const dolphin = resolveSheet(modifiers('Dolphin Style'), {
      situations: [situation('Dolphin Style')],
    });
    expect([
      dolphin['attack.melee'].total,
      dolphin['attack.ranged'].total,
    ]).toEqual([1, 0]);
    const lore = resolveSheet(modifiers('Exploit Lore'), {
      situations: all('Exploit Lore'),
    });
    expect([
      lore['attack.melee'].total,
      lore['attack.ranged'].total,
      lore['damage.melee'].total,
      lore['damage.ranged'].total,
    ]).toEqual([2, 2, 2, 2]);
    const reckless = resolveSheet(modifiers('Reckless Moves'), {
      situations: all('Reckless Moves'),
    });
    expect([
      reckless['skill.acr'].total,
      reckless['skill.clm'].total,
      reckless['skill.ste'].total,
    ]).toEqual([4, 4, 4]);
    const ledge = resolveSheet(modifiers('Ledge Walker'), {
      situations: all('Ledge Walker'),
    });
    expect([
      ledge['skill.clm'].total,
      ledge['save.fort'].total,
      ledge['save.ref'].total,
      ledge['save.will'].total,
      ledge.cmd.total,
    ]).toEqual([4, 4, 4, 4, 0]);
    const scoped = [
      ['Delectable Feint', 'skill.blf', 2],
      ['Passing Trick', 'skill.blf', 2],
      ['Assisted Ascension', 'skill.clm', 5],
      ['Sociable', 'skill.dip', 2],
      ['Brewmaster', 'skill.crf', 2],
      ['Brewmaster', 'skill.pro', 2],
    ] as const;
    expect(scoped).toHaveLength(6);
    for (const [name, target, value] of scoped) {
      const rows = modifiers(name);
      expect(resolveSheet(rows)[target].total, name).toBe(0);
      expect(
        resolveSheet(rows, { situations: all(name) })[target].total,
        name,
      ).toBe(value);
    }
    const unconditional = [
      "Lamashtu's Mark",
      'Aldori Dueling Disciple',
      'Kyton Shield',
      'Cold Celerity',
    ] as const;
    expect(unconditional).toHaveLength(4);
    for (const name of unconditional)
      expect(
        Object.values(breakdowns(featSheet(name, 'situation'))).every(
          (row) => row.total === 0 || row.total === 10,
        ),
        name,
      ).toBe(true);
  });

  it("adds Gate Breaker's Strength modifier to object damage only under its Situation", () => {
    const [damage] = entry('Gate Breaker').modifiers;
    expect(damage).toMatchObject({
      target: 'damage',
      value: { formula: '@ability.str.mod' },
    });
    const strong = withAbility(
      featSheet('Gate Breaker', 'situation'),
      'ability.str',
      14,
    );
    const scope = situation('Gate Breaker', 0, 'feat-row');
    expect(breakdowns(strong)['damage.melee'].total).toBe(0);
    const projected = breakdowns(strong, { situations: [scope] });
    expect([
      projected['damage.melee'].total,
      projected['damage.ranged'].total,
    ]).toEqual([2, 2]);
  });

  it('keeps choice, resource, metamagic, mythic-tier, recipient and cover bodies off holder totals, as one Note without a Situation each', () => {
    const names = [
      'Courage in Numbers',
      'Duck and Cover',
      'Channel Smite (Mythic)',
      'Tripping Staff (Mythic)',
      'Improved Familiar (Mythic)',
      'Malleable Form',
      'Witty Feint',
      'One with the Land',
      'Unbound Bravery',
      'Skilled Driver',
      "Murderer's Circle",
      'Second Wind',
      'Burning Spell',
      'Sickening Spell',
      'Concilator',
      'Banner of Doom',
    ];
    expect(names).toHaveLength(16);
    for (const name of names) {
      expect(modifiers(name), name).toEqual([]);
      expect(noteShapes(entry(name)), name).toEqual([{}]);
    }
  });
});

describe('the feats-364 keys', () => {
  const batch = featBatch(entries, 'feats-364');
  const { entry, modifiers, featSheet } = batch;
  const situation = situationOf(batch);
  const all = allOf(batch);

  // #724: the rank threshold is automatic, read from the skill's recorded
  // ranks.
  it('resolves the admitted Skill Focus (Escape Artist), (Appraise) and (Knowledge [Religion]) from their own skill ranks, without stacking copies', () => {
    const skillFocus = [
      ['Skill Focus (Escape Artist)', 'skill.esc'],
      ['Skill Focus (Appraise)', 'skill.apr'],
      ['Skill Focus (Knowledge [Religion])', 'skill.kre'],
    ] as const;
    expect(skillFocus).toHaveLength(3);
    for (const [name, target] of skillFocus) {
      const rows = modifiers(name);
      expectAutomaticSkillFocus({ modifiers: rows, target });
      // No ranks and the skill's ability at 10: Skill Focus's +3 alone.
      expect(breakdowns(featSheet(name, 'situation'))[target].total, name).toBe(
        3,
      );
    }
  });

  it('keeps exclusive rank and attitude branches to the strongest bonus and typed bonuses to their stacking rules', () => {
    const psychovore = modifiers('Psychovore Style');
    expect(
      psychovore.map((row) => [row.target, row.bonusType, row.value]),
    ).toEqual([
      ['ac.other', 'dodge', 1],
      ['ac.other', 'dodge', 2],
      ['ac.other', 'dodge', 3],
    ]);
    expect(resolveSheet(psychovore)['ac.other'].total).toBe(0);
    expect(
      resolveSheet(psychovore, {
        situations: [situation('Psychovore Style', 1)],
      })['ac.other'].total,
    ).toBe(2);
    // Exclusive rank branches give only the strongest; dodge bonuses from
    // different sources stack.
    expect(
      resolveSheet([...psychovore, other(psychovore[0]!, 1)], {
        situations: all('Psychovore Style'),
      })['ac.other'].total,
    ).toBe(4);
    const ghost = resolveSheet(modifiers('Ghost Guide'), {
      situations: all('Ghost Guide'),
    });
    expect([ghost['skill.dip'].total, ghost['skill.sen'].total]).toEqual([
      4, 4,
    ]);
    const below = resolveSheet(modifiers('Ghost Guide'), {
      situations: [situation('Ghost Guide'), situation('Ghost Guide', 2)],
    });
    expect([below['skill.dip'].total, below['skill.sen'].total]).toEqual([
      2, 2,
    ]);
    expect(
      resolveSheet(modifiers('Ironclad Logic'), {
        situations: all('Ironclad Logic'),
      })['skill.dip'].total,
    ).toBe(8);
    // Focused Discipline's saves use the shared fear Situation; its morale
    // bonuses do not stack with another morale bonus.
    const focused = modifiers('Focused Discipline');
    expect(focused[0]?.condition?.situation).toBe('fear');
    expect(resolveSheet(focused)['save.will'].total).toBe(0);
    const fear = resolveSheet(focused, { situations: ['fear'] });
    expect([
      fear['save.fort'].total,
      fear['save.ref'].total,
      fear['save.will'].total,
      fear['attack.melee'].total,
    ]).toEqual([2, 2, 2, 0]);
    const resisted = resolveSheet([...focused, other(focused[1]!, 3)], {
      situations: [situation('Focused Discipline', 1)],
    });
    expect([
      resisted['attack.melee'].total,
      resisted['attack.ranged'].total,
    ]).toEqual([3, 3]);
    const unresisted = resolveSheet(focused, {
      situations: [situation('Focused Discipline', 1)],
    });
    expect([
      unresisted['attack.melee'].total,
      unresisted['damage.ranged'].total,
      unresisted.cmb.total,
    ]).toEqual([2, 2, 2]);
    const rage = modifiers('Sympathetic Rage');
    expect(rage.map((row) => [row.target, row.bonusType, row.value])).toEqual([
      ['ability.str', 'morale', 2],
      ['ability.con', 'morale', 2],
      ['save.will', 'morale', 2],
      ['ac', 'untyped', -2],
    ]);
    // The unit's comparison of its first and fourth Modifiers' Situations,
    // each as the literal both carry.
    const raging = {
      local: 'while in a sympathetic rage',
      sheetEntryId: entry('Sympathetic Rage').externalKey,
    };
    expect(situation('Sympathetic Rage')).toEqual(raging);
    expect(situation('Sympathetic Rage', 3)).toEqual(raging);
    const enraged = resolveSheet(rage, {
      situations: [situation('Sympathetic Rage')],
    });
    expect([
      enraged['ability.str'].total,
      enraged['ability.con'].total,
      enraged['save.will'].total,
      enraged['ac.other'].total,
    ]).toEqual([2, 2, 2, -2]);
    // A real rage's +4 morale bonus replaces, not adds to, the weaker one.
    expect(
      resolveSheet([...rage, other(rage[0]!, 4)], {
        situations: [situation('Sympathetic Rage')],
      })['ability.str'].total,
    ).toBe(4);
    const scars = modifiers('Nightmare Scars');
    expect(resolveSheet(scars)['skill.int'].total).toBe(2);
    const favored = resolveSheet(scars, {
      situations: [situation('Nightmare Scars')],
    });
    expect([favored['skill.dip'].total, favored['skill.han'].total]).toEqual([
      2, 2,
    ]);
    const disfavored = resolveSheet(scars, {
      situations: [situation('Nightmare Scars', 2)],
    });
    expect([
      disfavored['skill.dip'].total,
      disfavored['skill.han'].total,
    ]).toEqual([-2, -2]);
    const ozem = modifiers('Legacy of Ozem');
    expect(ozem.map((row) => [row.target, row.bonusType, row.value])).toEqual([
      ['damage', 'sacred', 1],
    ]);
    expect(
      resolveSheet([...ozem, other(ozem[0]!, 2)], {
        situations: [situation('Legacy of Ozem')],
      })['damage.melee'].total,
    ).toBe(2);
    // Fascinated by the Mundane's own benefit is unconditional; Diplomacy
    // joins it only after the goal.
    const fascinated = modifiers('Fascinated by the Mundane');
    const always = resolveSheet(fascinated);
    expect(
      [
        'skill.blf',
        'skill.dis',
        'skill.han',
        'skill.int',
        'skill.prf',
        'skill.umd',
        'skill.dip',
      ].map((target) => always[target as 'skill.blf'].total),
    ).toEqual([2, 2, 2, 2, 2, 2, 0]);
    expect(
      resolveSheet(fascinated, {
        situations: [situation('Fascinated by the Mundane', 6)],
      })['skill.dip'].total,
    ).toBe(2);
    const scoped = [
      ['Iconoclast', 'skill.int', 5],
      ['Shield Snag', 'skill.clm', 4],
      ['Ancient Draconic', 'casterLevel', 1],
      ['Earthtouched', 'casterLevel', 1],
      ['Scorching Weapons', 'save.ref', 2],
      ['Patient Strike', 'attack.ranged', 2],
      ['Black Powder Spectacle', 'skill.int', 4],
      ['Black Powder Spectacle', 'skill.prf', 4],
      ['Wings of the Androsphinx', 'ac.other', 2],
      ['Spring-Heeled Style', 'attack.melee', 2],
      ['Cruelty', 'damage.ranged', 2],
      ['Electric Eel Style', 'cmb', 4],
      ['Shrewd Tactician', 'skill.sen', 3],
    ] as const;
    expect(scoped).toHaveLength(13);
    for (const [name, target, value] of scoped) {
      const rows = modifiers(name);
      expect(resolveSheet(rows)[target].total, name).toBe(0);
      expect(
        resolveSheet(rows, { situations: all(name) })[target].total,
        name,
      ).toBe(value);
    }
    const sheets = [
      'Nightmare Scars',
      'Sympathetic Rage',
      'Focused Discipline',
      'Psychovore Style',
    ] as const;
    expect(sheets).toHaveLength(4);
    for (const name of sheets)
      expect(changedTotals(featSheet(name, 'situation')), name).toEqual(
        name === 'Nightmare Scars' ? [['skill.int', 2]] : [],
      );
  });

  it("adds Monkey Style's Wisdom bonus to Acrobatics and Intimidate Animals' Wisdom modifier only under its Situation", () => {
    const [acrobatics] = entry('Monkey Style').modifiers;
    expect(acrobatics).toMatchObject({
      target: 'skill.acr',
      value: { formula: 'max(0, @ability.wis.mod)' },
    });
    expect(acrobatics?.condition).toBeUndefined();
    const wise = withAbility(
      featSheet('Monkey Style', 'situation'),
      'ability.wis',
      14,
    );
    expect(breakdowns(wise)['skill.acr'].total).toBe(2);
    // A Wisdom penalty is not a bonus: the formula floors at 0.
    const foolish = withAbility(
      featSheet('Monkey Style', 'situation'),
      'ability.wis',
      8,
    );
    expect(breakdowns(foolish)['skill.acr'].total).toBe(0);
    const animals = withAbility(
      featSheet('Intimidate Animals', 'situation'),
      'ability.wis',
      16,
    );
    expect(breakdowns(animals)['skill.int'].total).toBe(0);
    expect(
      breakdowns(animals, {
        situations: [situation('Intimidate Animals', 0, 'feat-row')],
      })['skill.int'].total,
    ).toBe(3);
  });

  it('keeps resource, mythic-tier, replacement, recipient and scaling bodies off holder totals, as one Note without a Situation each', () => {
    const names = [
      'Psychic Virtuoso',
      'Twin Thunders',
      'Censoring Critical',
      'Pesh Healing',
      'Gnome Trickster (Mythic)',
      'Hymn Singer',
      'Death from Above',
      'Distance Thrower',
      'Arcane Shield',
      'Primal Ancestry',
      'Improved Stalwart',
      'Skyseeker Thrash',
      'Spiritual Training',
      'Blighted Critical',
      'Bless Equipment',
      'Augment Summoning (Mythic)',
    ];
    expect(names).toHaveLength(16);
    for (const name of names) {
      expect(modifiers(name), name).toEqual([]);
      expect(noteShapes(entry(name)), name).toEqual([{}]);
    }
  });
});

describe('the feats-365 keys', () => {
  const batch = featBatch(entries, 'feats-365');
  const { entry, modifiers, featSheet } = batch;
  const situation = situationOf(batch);
  const all = allOf(batch);
  const skillFocus = 'Skill Focus (Acrobatics)';

  // #724: the rank threshold is automatic, read from the skill's recorded
  // ranks.
  it('resolves the admitted Skill Focus (Acrobatics) from its own skill ranks, without stacking copies', () => {
    const rows = modifiers(skillFocus);
    expectAutomaticSkillFocus({ modifiers: rows, target: 'skill.acr' });
    // No ranks and the skill's ability at 10: Skill Focus's +3 alone.
    expect(
      breakdowns(featSheet(skillFocus, 'situation'))['skill.acr'].total,
    ).toBe(3);
  });

  it('keeps exclusive tiers and options to the strongest bonus and typed bonuses to their stacking rules', () => {
    // Garen's Discipline applies only to the chosen save type; its base
    // attack bonus tiers are exclusive within each save.
    const garen = modifiers("Garen's Discipline");
    expect(garen.map((row) => [row.target, row.bonusType, row.value])).toEqual(
      ['save.fort', 'save.ref', 'save.will'].flatMap((target) =>
        [2, 3, 4].map((value) => [target, 'untyped', value]),
      ),
    );
    expect(situation("Garen's Discipline", 4).local).toBe(
      "Reflex saves chosen with Garen's Discipline (once per round, after using Combat Expertise, fighting defensively or total defense), with base attack bonus +11 to +15",
    );
    expect(resolveSheet(garen)['save.ref'].total).toBe(0);
    const reflex = resolveSheet(garen, {
      situations: [situation("Garen's Discipline", 4)],
    });
    expect([
      reflex['save.fort'].total,
      reflex['save.ref'].total,
      reflex['save.will'].total,
    ]).toEqual([0, 3, 0]);
    const will = resolveSheet(garen, {
      situations: [6, 7, 8].map((index) =>
        situation("Garen's Discipline", index),
      ),
    });
    expect([
      will['save.fort'].total,
      will['save.ref'].total,
      will['save.will'].total,
    ]).toEqual([0, 0, 4]);
    // Orc Weapon Expertise's Defender shield bonuses are exclusive and do not
    // stack with another shield bonus.
    const orc = modifiers('Orc Weapon Expertise');
    expect(orc.map((row) => [row.target, row.bonusType, row.value])).toEqual([
      ['damage', 'untyped', 1],
      ['ac.shield', 'shield', 1],
      ['ac.shield', 'shield', 2],
      ['cmb', 'untyped', 2],
    ]);
    const defender = [
      situation('Orc Weapon Expertise', 1),
      situation('Orc Weapon Expertise', 2),
    ];
    expect(resolveSheet(orc, { situations: defender })['ac.shield'].total).toBe(
      2,
    );
    expect(
      resolveSheet([...orc, other(orc[1]!, 3)], { situations: defender })[
        'ac.shield'
      ].total,
    ).toBe(3);
    const bully = resolveSheet(orc, {
      situations: [situation('Orc Weapon Expertise')],
    });
    expect([
      bully['damage.melee'].total,
      bully['damage.ranged'].total,
      bully.cmb.total,
      bully['ac.shield'].total,
    ]).toEqual([1, 1, 0, 0]);
    // Dodge bonuses from different sources stack.
    const cautious = modifiers('Cautious Fighter');
    expect(resolveSheet(cautious)['ac.other'].total).toBe(0);
    expect(
      resolveSheet([...cautious, other(cautious[0]!, 2)], {
        situations: all('Cautious Fighter'),
      })['ac.other'].total,
    ).toBe(4);
    // Morale bonuses do not stack with another morale bonus.
    const desperate = modifiers('Desperate Battler');
    const alone = resolveSheet(desperate, {
      situations: all('Desperate Battler'),
    });
    expect([
      alone['attack.melee'].total,
      alone['damage.melee'].total,
      alone['attack.ranged'].total,
    ]).toEqual([1, 1, 0]);
    expect(
      resolveSheet([...desperate, other(desperate[0]!, 2)], {
        situations: all('Desperate Battler'),
      })['attack.melee'].total,
    ).toBe(2);
    const canines = resolveSheet(modifiers('Dog-Sniff-Hate'), {
      situations: all('Dog-Sniff-Hate'),
    });
    expect([
      canines['attack.melee'].total,
      canines['attack.ranged'].total,
      canines['damage.melee'].total,
    ]).toEqual([1, 1, 2]);
    const fey = resolveSheet(modifiers('Fey-Guarded'), {
      situations: all('Fey-Guarded'),
    });
    expect([
      fey['save.fort'].total,
      fey['save.ref'].total,
      fey['save.will'].total,
    ]).toEqual([2, 2, 2]);
    // No Name's Bluff bonus is unconditional; its grit Disguise bonus is
    // not.
    const noName = modifiers('No Name');
    expect(resolveSheet(noName)['skill.blf'].total).toBe(2);
    expect(resolveSheet(noName)['skill.dis'].total).toBe(0);
    expect(
      resolveSheet(noName, { situations: [situation('No Name', 1)] })[
        'skill.dis'
      ].total,
    ).toBe(10);
    // Magical Aptitude (Mythic) increases the base feat's untyped bonus.
    const aptitude = resolveSheet(modifiers('Magical Aptitude (Mythic)'));
    expect([aptitude['skill.spl'].total, aptitude['skill.umd'].total]).toEqual([
      2, 2,
    ]);
    const scoped = [
      ['Bat Shape', 'skill.dis', 10],
      ['Shocking Amplification', 'attack.ranged', -1],
      ['Shocking Amplification', 'spellDC', -1],
      ['Bloody Assault', 'attack.melee', -5],
      ['Bloody Assault', 'cmb', -5],
      ['Great Hatred', 'attack.melee', 1],
      ['Sweeping Disarm', 'cmb', -5],
      ['Footslasher', 'attack.melee', -2],
      ['Hardy Liver', 'save.fort', 2],
      ['Know Weakness', 'damage.ranged', 1],
      ['Runic Charge', 'casterLevel', 2],
      ["Dryad's Apprentice", 'skill.crf', 4],
      ['Burn! Burn! Burn!', 'save.ref', 4],
      ['Elemental Focus (Mythic)', 'spellDC', 1],
      ['Shark Tear', 'attack.melee', 1],
      ['Gloom Strike', 'attack.ranged', 1],
      ['Tengu Raven Form', 'ac.natural', 4],
    ] as const;
    expect(scoped).toHaveLength(17);
    for (const [name, target, value] of scoped) {
      const rows = modifiers(name);
      expect(resolveSheet(rows)[target].total, name).toBe(0);
      expect(
        resolveSheet(rows, { situations: all(name) })[target].total,
        name,
      ).toBe(value);
    }
    // Only No Name's Bluff and the mythic Magical Aptitude increases change
    // an unconditional holder total.
    const sheets = [
      'No Name',
      'Magical Aptitude (Mythic)',
      "Garen's Discipline",
      'Desperate Battler',
      'Cautious Fighter',
    ] as const;
    expect(sheets).toHaveLength(5);
    for (const name of sheets)
      expect(changedTotals(featSheet(name, 'situation')), name).toEqual(
        name === 'No Name'
          ? [['skill.blf', 2]]
          : name === 'Magical Aptitude (Mythic)'
            ? [
                ['skill.spl', 2],
                ['skill.umd', 2],
              ]
            : [],
      );
  });

  it("adds Fury's Fall's Dexterity bonus to CMB only on trips and applies Tengu Raven Form's ability changes only in raven form", () => {
    const [trip] = entry("Fury's Fall").modifiers;
    expect(trip).toMatchObject({
      target: 'cmb',
      value: { formula: 'max(0, @ability.dex.mod)' },
      condition: { situation: 'trip' },
    });
    const nimble = withAbility(
      featSheet("Fury's Fall", 'situation'),
      'ability.dex',
      16,
    );
    expect(breakdowns(nimble).cmb.total).toBe(0);
    expect(breakdowns(nimble, { situations: ['trip'] }).cmb.total).toBe(3);
    // A Dexterity penalty is not a bonus: the formula floors at 0.
    const clumsy = withAbility(
      featSheet("Fury's Fall", 'situation'),
      'ability.dex',
      8,
    );
    expect(breakdowns(clumsy, { situations: ['trip'] }).cmb.total).toBe(0);
    const raven = featSheet('Tengu Raven Form', 'situation');
    const human = breakdowns(raven);
    expect([
      human['ability.str'].total,
      human['ability.dex'].total,
      human['ac.natural'].total,
    ]).toEqual([10, 10, 0]);
    const form = breakdowns(raven, {
      situations: all('Tengu Raven Form', 'feat-row'),
    });
    expect([
      form['ability.str'].total,
      form['ability.dex'].total,
      form['ac.natural'].total,
    ]).toEqual([14, 8, 4]);
  });

  it('keeps resource, mythic-power, recipient, replacement and scaling bodies off holder totals, as one Note without a Situation each', () => {
    const names = [
      'Extended Animal Focus',
      'Startoss Comet',
      'Intuitive Spell',
      'Martial Mastery',
      'Natural Ruler',
      'Gnawer',
      'Improved Rending Fury',
      'Rapid Shot (Mythic)',
      'Shaping Focus',
      'Greater Wild Empathy',
      'Welcome Pain',
      'Accursed',
      'Merciless Precision',
      'Shield Focus (Mythic)',
      'Channel Deific Essence',
      'Nimble Striker',
      'Improved Low Blow',
      'Expanded Arcana',
      'Dragon Ferocity',
      'Goblin Gunslinger',
      'Drow Nobility',
    ];
    expect(names).toHaveLength(21);
    for (const name of names) {
      expect(modifiers(name), name).toEqual([]);
      expect(noteShapes(entry(name)), name).toEqual([{}]);
    }
  });
});

describe('the feats-366 keys', () => {
  const batch = featBatch(entries, 'feats-366');
  const { entry, modifiers, featSheet } = batch;
  const situation = situationOf(batch);
  const all = allOf(batch);

  // #724: the rank threshold is automatic, read from the skill's recorded
  // ranks.
  it('resolves both admitted Skill Focus from their own skill ranks, without stacking copies', () => {
    const skillFocus = [
      ['Skill Focus (Sleight of Hand)', 'skill.slt'],
      ['Skill Focus (Knowledge [History])', 'skill.khi'],
    ] as const;
    expect(skillFocus).toHaveLength(2);
    for (const [name, target] of skillFocus) {
      const rows = modifiers(name);
      expectAutomaticSkillFocus({ modifiers: rows, target });
      // No ranks and the skill's ability at 10: Skill Focus's +3 alone.
      expect(breakdowns(featSheet(name, 'situation'))[target].total).toBe(3);
    }
  });

  it('applies the local Situations only when selected and keeps typed bonuses to their stacking rules', () => {
    // Storm Survivor: exclusive rank branches per skill, and the save bonus.
    const storm = modifiers('Storm Survivor');
    expect(storm.map((row) => [row.target, row.bonusType, row.value])).toEqual([
      ['skill.per', 'circumstance', 2],
      ['skill.per', 'circumstance', 4],
      ['skill.sur', 'circumstance', 2],
      ['skill.sur', 'circumstance', 4],
      ['saves', 'circumstance', 2],
    ]);
    expect(situation('Storm Survivor', 1).local).toBe(
      'in a storm, with at least 10 Perception ranks',
    );
    const calm = resolveSheet(storm);
    expect([
      calm['skill.per'].total,
      calm['skill.sur'].total,
      calm['save.fort'].total,
    ]).toEqual([0, 0, 0]);
    const veteran = resolveSheet(storm, {
      situations: [1, 2, 4].map((index) => situation('Storm Survivor', index)),
    });
    expect([
      veteran['skill.per'].total,
      veteran['skill.sur'].total,
      veteran['save.fort'].total,
      veteran['save.ref'].total,
      veteran['save.will'].total,
    ]).toEqual([4, 2, 2, 2, 2]);
    // Circumstance bonuses from different sources stack.
    expect(
      resolveSheet([...storm, other(storm[0]!, 3)], {
        situations: [situation('Storm Survivor')],
      })['skill.per'].total,
    ).toBe(5);
    // Sacred bonuses do not stack with another sacred bonus.
    const grace = modifiers('Reward of Grace');
    const graced = resolveSheet(grace, { situations: all('Reward of Grace') });
    expect([
      graced['attack.melee'].total,
      graced['attack.ranged'].total,
    ]).toEqual([1, 1]);
    expect(
      resolveSheet([...grace, other(grace[0]!, 2)], {
        situations: all('Reward of Grace'),
      })['attack.melee'].total,
    ).toBe(2);
    const scoped = [
      ['Reward of Grace', 'attack.melee', 1],
      ['Staggering Blow', 'attack.melee', -2],
      ['Staggering Blow', 'attack.ranged', -2],
      ['Boar Ferocity', 'skill.int', 2],
      ['Smell Fear', 'skill.per', 4],
    ] as const;
    expect(scoped).toHaveLength(5);
    for (const [name, target, value] of scoped) {
      const rows = modifiers(name);
      expect(resolveSheet(rows)[target].total, name).toBe(0);
      expect(
        resolveSheet(rows, { situations: all(name) })[target].total,
        name,
      ).toBe(value);
    }
    // No reviewed body changes an unconditional holder total.
    const sheets = [
      'Storm Survivor',
      'Reward of Grace',
      'Staggering Blow',
      'Boar Ferocity',
      'Smell Fear',
    ] as const;
    expect(sheets).toHaveLength(5);
    for (const name of sheets)
      expect(changedTotals(featSheet(name, 'situation')), name).toEqual([]);
    expect(
      breakdowns(featSheet('Smell Fear', 'situation'), {
        situations: all('Smell Fear', 'feat-row'),
      })['skill.per'].total,
    ).toBe(4);
  });

  it('imports the protected supporting bodies with no Modifier and no Note, and the other listed bodies with no Modifier', () => {
    // Supporting bodies in earlier batch fixtures, imported empty.
    const protectedRoots = [
      'Mantis Style',
      'Armor Focus',
      'Dimensional Dervish',
      'Cerberus Style',
      'Voice of the Sibyl',
      'Empty Quiver Flexibility',
    ];
    expect(protectedRoots).toHaveLength(6);
    for (const name of protectedRoots) {
      expect(entry(name).modifiers, name).toEqual([]);
      expect(entry(name).situationalNotes, name).toBeUndefined();
    }
    const names = [
      'Center of Power',
      'Elf-Magic Defense',
      'Tempting Bargain',
      'Studied Spell',
      'Supernatural Spy',
      'Shield Slam (Mythic)',
      'Magic Trick',
      'Elemental Knowledge',
      'Swift Swimmer',
      'Deadly Dealer',
    ];
    expect(names).toHaveLength(10);
    for (const name of names) expect(modifiers(name), name).toEqual([]);
  });
});

describe('the rule-bearing fields and gate results of the feats-357 to feats-366 entries', () => {
  // The parser-finding blocks' prerequisite kinds (feats-357.test.ts:388 and
  // the same block of feats-358 to feats-366), for each feat they named.
  it.each([
    ['feats-357', 'Elemental Strike', ['anyOf']],
    [
      'feats-357',
      'Bull-Catcher Wrangler',
      ['ability', 'feat', 'feat', 'feat', 'feat', 'anyOf'],
    ],
    ['feats-357', 'Flumefire Rage', ['ability', 'anyOf']],
    ['feats-358', 'Crisis of Conscience', ['alignment', 'unchecked']],
    ['feats-358', 'Distant Spell Link', ['anyOf', 'unchecked']],
    ['feats-358', 'Deny Death', ['unchecked', 'feat']],
    ['feats-359', 'Convincing Persona', ['unchecked']],
    ['feats-359', 'Endure Pain', ['unchecked']],
    ['feats-359', 'Altitude Affinity', ['feat']],
    ['feats-360', 'Flexible Foe', ['bab', 'unchecked', 'classFeature']],
    ['feats-360', 'Share Feature', ['unchecked', 'unchecked']],
    [
      'feats-361',
      'Greater Snap Shot',
      ['ability', 'feat', 'feat', 'feat', 'feat', 'bab'],
    ],
    ['feats-361', 'Celestial Servant', ['unchecked']],
    ['feats-361', 'Ferocious Beast', ['skillRanks', 'unchecked']],
    ['feats-361', 'Juju Way', ['skillRanks', 'unchecked']],
    ['feats-362', 'Uncanny Alertness', ['feat']],
    [
      'feats-362',
      'Neckbreaker',
      ['feat', 'feat', 'feat', 'feat', 'feat', 'feat', 'skillRanks'],
    ],
    ['feats-362', 'Voracious Blade', ['feat', 'bab', 'unchecked']],
    ['feats-362', 'Flame Blade Dervish', ['unchecked']],
    [
      'feats-362',
      'Owl Dive',
      [
        'ability',
        'feat',
        'feat',
        'feat',
        'anyOf',
        'skillRanks',
        'skillRanks',
        'skillRanks',
      ],
    ],
    ['feats-363', 'Secured Armor', ['anyOf', 'classFeature', 'unchecked']],
    ['feats-363', 'Kinetic Counter', ['unchecked', 'unchecked']],
    ['feats-363', 'Counterpunch', ['ability', 'feat', 'feat', 'feat', 'anyOf']],
    ['feats-363', 'Monster Spotter', ['unchecked', 'unchecked']],
    ['feats-363', 'Ledge Walker', ['ability', 'race', 'unchecked']],
    // #780: "caster level 11th or monk level 11th" is a typed alternative.
    [
      'feats-364',
      'Lantern Glare',
      ['feat', 'feat', 'feat', 'feat', 'alignment', 'anyOf'],
    ],
    ['feats-364', 'Improved Stalwart', ['feat', 'feat', 'feat', 'bab']],
    [
      'feats-364',
      'Tangle Feet',
      ['feat', 'feat', 'unchecked', 'race', 'unchecked'],
    ],
    ['feats-364', 'Toxic Spray', ['feat', 'feat', 'race']],
    ['feats-364', 'Fascinated by the Mundane', ['unchecked']],
    // #780: "caster level 1st or monk level 1st" is a typed alternative.
    ['feats-365', 'Lantern Style', ['feat', 'alignment', 'anyOf']],
    ['feats-365', 'Fey-Guarded', ['anyOf']],
    ['feats-365', 'Elemental Focus (Mythic)', ['feat']],
    [
      'feats-365',
      'Linnorm Hunter Retreat',
      ['ability', 'ability', 'feat', 'feat', 'bab', 'unchecked'],
    ],
    [
      'feats-366',
      'Jabbing Master',
      ['feat', 'feat', 'feat', 'feat', 'feat', 'feat', 'anyOf'],
    ],
    ['feats-366', 'Fight On', ['ability', 'anyOf']],
    ['feats-366', 'Supernatural Spy', ['unchecked']],
  ] as const)(
    'imports the %s feat %s with the prerequisite kinds %j',
    (batch, name, kinds) => {
      expect(
        featBatch(entries, batch)
          .entry(name)
          .prerequisites?.map((atom) => ('kind' in atom ? atom.kind : 'anyOf')),
      ).toEqual(kinds);
    },
  );

  // feats-360.test.ts:441: one kind among Twin Thunders Master's, as the
  // unit's `toContain`.
  it('imports Twin Thunders Master with an unchecked prerequisite among its kinds', () => {
    expect(
      featBatch(entries, 'feats-360')
        .entry('Twin Thunders Master')
        .prerequisites?.map((atom) => ('kind' in atom ? atom.kind : 'anyOf')),
    ).toContain('unchecked');
  });

  // feats-366.test.ts:502.
  it('imports Magic Trick with no prerequisites', () => {
    expect(
      featBatch(entries, 'feats-366').entry('Magic Trick').prerequisites,
    ).toBeUndefined();
  });

  // The resolver blocks' batch-wide checks over the preview (feats-358.test.ts
  // :300 to :303 and the same block of feats-359 to feats-366), carried over
  // the feats of the batch's key data the file imports, their number as a
  // literal (the decision file): no Modifier on the listed targets (fix r1:
  // the population is the key data's, not the field table's). The batch
  // totals of Modifiers and of entries with one are carried per entry by the
  // cases below (the second addendum): the imported entries with a preview
  // row (350) are compared with their rows, the others are accounted for by
  // the population check, and these cases check the feats they name.
  it.each([
    ['feats-360', 44, ['casterLevel']],
    ['feats-361', 46, ['casterLevel', 'spellDC', 'hp']],
    ['feats-362', 81, ['casterLevel', 'spellDC', 'hp']],
    ['feats-363', 60, ['casterLevel', 'spellDC', 'hp']],
    ['feats-364', 77, ['spellDC', 'hp']],
    ['feats-365', 75, ['hp']],
    ['feats-366', 41, ['hp']],
  ] as const)(
    'imports no Modifier on the targets the %s unit excluded over the %i feats of its key data (%j)',
    (batch, count, targets) => {
      const rows = batchFeats(batch);
      expect(rows).toHaveLength(count);
      expect(modifiersOn(rows, targets)).toEqual([]);
    },
  );

  // feats-357.test.ts:531 and the same comparison in feats-358 to feats-366
  // (the batch tree's import against the preview, in Modifiers and
  // Situational Notes), and the review's normalized atoms the proofs held
  // equal to the preview's prerequisites (feats-357.test.ts:475 and the same
  // loop in feats-358 to feats-366), over every imported entry with a row in
  // a batch preview. Fix r1: the population is what the import emits. Each
  // emitted entry is exactly one of a key with a row in `batchFields`
  // (compared by the cases below) and a key of `importedWithoutRow` (the
  // committed list of emitted keys no batch preview of feats-357 to
  // feats-366 holds); a row or a listed key the import does not emit fails.
  it('imports every entry either with a batch preview row (350) or in the list of imports without one (219)', () => {
    const rowKeys = Object.values(batchFields).flatMap((table) =>
      Object.keys(table),
    );
    expect(rowKeys).toHaveLength(350);
    expect(new Set(rowKeys).size).toBe(350);
    const withoutRow: readonly string[] = importedWithoutRow;
    expect(withoutRow).toHaveLength(219);
    expect(new Set(withoutRow).size).toBe(219);
    const rows = new Set(rowKeys);
    const listed = new Set(withoutRow);
    const emitted = [...entries.keys()];
    expect(emitted).toHaveLength(569);
    // Neither (an import no case compares) or both fails.
    expect(emitted.filter((key) => rows.has(key) === listed.has(key))).toEqual(
      [],
    );
    expect(rowKeys.filter((key) => !entries.has(key))).toEqual([]);
    expect(withoutRow.filter((key) => !entries.has(key))).toEqual([]);
  });

  it.each([
    ['feats-357', 26],
    ['feats-358', 29],
    ['feats-359', 25],
    ['feats-360', 28],
    ['feats-361', 33],
    ['feats-362', 47],
    ['feats-363', 42],
    ['feats-364', 47],
    ['feats-365', 48],
    ['feats-366', 25],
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

  // The release gate's class for each named feat, on the released import
  // with the committed register (addendum 3): each old assertion that named
  // a feat with a class (the units' dispositions, batch-gate lists and
  // feat-wave launch reviews, the integration tests' dispositions) and the
  // other named feats, each with the gate row's missing notices where it is
  // held for them, or the hold its reason names. Fix r1: the population is
  // the batch's named feats (released-feat-keys.ts), each of which must have
  // a row, and the table holds no other name.
  it.each([
    ['feats-357', 24],
    ['feats-358', 27],
    ['feats-359', 25],
    ['feats-360', 27],
    ['feats-361', 33],
    ['feats-362', 46],
    ['feats-363', 41],
    ['feats-364', 46],
    ['feats-365', 48],
    ['feats-366', 25],
  ] as const)(
    'gives each named %s feat in the gate table (%i) its class from the release gate, with what it is held on',
    (batch, count) => {
      const table: Readonly<Record<string, GateExpectation>> = batchGate[batch];
      const named = Object.keys(featBatches[batch].named);
      expect(named).toHaveLength(count);
      expect(Object.keys(table).sort()).toEqual([...named].sort());
      const { entry } = featBatch(entries, batch);
      for (const name of named) {
        const expected = table[name];
        if (!expected) throw new Error(`${batch} has no gate row for ${name}`);
        expectGateResult(
          gateStates.get(entry(name).externalKey),
          name,
          expected,
        );
      }
    },
  );
});

// gate-outcome-cases: the whole gate outcome of Bloodrage on the committed
// notice register: failures, two. Closes `bloodrage-failures-removed`
// (`results-base.tsv`). Each outcome is compared with the rows the gate gave at
// 6332a837, written out.
describe('released-feats-357: whole gate outcomes (gate-outcome-cases)', () => {
  it('the whole gate outcome of pf1/5op6M5xchCJNsYRt (Bloodrage) on the committed notice register: failures, two', async () => {
    const gate = assessCatalogAdmission({
      artifact,
      ...(await readCommittedRegisterAdmission()),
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
