// @vitest-environment node
// party-importer-gaps (PRD #251): Fleet-Footed, an elf's alternate racial
// trait (Advanced Race Guide p. 22, PRD advancedRaceGuide/coreRaces/
// elves.html:386): "Elves with this racial trait receive Run as a bonus feat
// and a +2 racial bonus on initiative checks. This racial trait replaces keen
// senses and weapon familiarity." Its record links Run in its own
// `links.supplements` and carries `bonusFeats 1`, which imported as nothing.
// The reviewed rule (scripts/catalog/racial-trait-rules.ts) takes that change
// as the `supplementedFeat` fact, which now also reads the trait's own
// supplements: the trait gives a slot that takes Run only, as Adaptability's
// takes Skill Focus, apart from the Character's own feat slots. Every record
// is the pinned one, from the shared store.
import { describe, expect, it } from 'vitest';
import {
  calculateCharacterSheet,
  type CharacterSheetInput,
  type SheetEntry,
} from '../../src/lib/character-sheet';
import { importReleasedEntries } from './released-entries';
import { sheetDefinition } from './released-race-sheet';
import { alternateRow, raceSheet } from './released-racial-trait-sheet';

const elf = 'pf1/NgIhxRI0axrf3fcO';
const trait = (id: string) => `pf1-content/${id}`;
const fleetFooted = trait('hxoLQ9KV97O3emnL');
const keenSenses = trait('WOF6A7695wxFO2ie');
const weaponFamiliarity = trait('GS07eqHZBCT979tA');
const elfStandard = [
  trait('yQvZ03xcsuM8b595'), // Elven Immunities (Elf)
  trait('IuApwtNYMYMTabOZ'), // Languages (Elf)
  trait('X3ixmmB9S07XqKNX'), // Low-Light Vision (Elf)
  trait('bRO90tmeaH1tFi2g'), // Elven Magic (Elf)
  keenSenses,
  weaponFamiliarity,
];
const run = 'pf1/bXeW4kLCErPBFpNB';
const improvedInitiative = 'pf1/Uuiu3p982omhMEPj';

const released = await importReleasedEntries([
  elf,
  ...elfStandard,
  fleetFooted,
  run,
  improvedInitiative,
]);
const definitions = [...released.entries.values()]
  .filter((entry) =>
    ['race', 'racialTrait', 'feat'].includes(entry.detail.kind),
  )
  .map(sheetDefinition);
function entry(key: string) {
  const found = released.entries.get(key);
  if (!found) throw new Error(`Missing entry ${key}`);
  return found;
}

describe('the importer', () => {
  it('gives Fleet-Footed a slot that takes Run only, from its bonusFeats change and its own supplements, and keeps its +2 racial bonus on initiative', () => {
    const fleet = entry(fleetFooted);
    expect(fleet.grantsSlots).toEqual([
      { kind: 'feat', count: 1, feats: [run] },
    ]);
    expect(fleet.modifiers).toEqual([
      { target: 'init', bonusType: 'racial', value: 2 },
    ]);
    expect(
      fleet.unsupported.filter(
        ({ field, value }) =>
          field === 'changes' ||
          (field === 'racialTraitRule' &&
            (value as { name?: string }).name === 'Fleet-Footed'),
      ),
    ).toEqual([]);
    // The record's header names the two traits it replaces.
    expect(fleet.detail).toMatchObject({
      kind: 'racialTrait',
      standard: false,
      replaces: [keenSenses, weaponFamiliarity].sort(),
    });
  });
});

/** An elf with these rows, and the feat `inSlot` in Fleet-Footed's slot. */
function elfSheet({
  alternate,
  inSlot,
}: {
  alternate?: string;
  inSlot?: string;
}): CharacterSheetInput {
  const rows: SheetEntry[] = alternate ? [alternateRow(alternate)] : [];
  if (inSlot)
    rows.push({
      _id: 'slot-row',
      catalogEntryId: inSlot,
      kind: 'feat',
      active: true,
      selectionSource: {
        kind: 'slot',
        grantedBy: { kind: 'entry', entryId: `alternate:${fleetFooted}` },
        slotIndex: 0,
      },
      state: { kind: 'feat' },
    } as SheetEntry);
  return raceSheet({ race: elf, definitions, entries: rows });
}

describe('the sheet', () => {
  const fleetSlotId = `feat:alternate:${fleetFooted}:0`;
  const fleetSlot = (sheet: ReturnType<typeof calculateCharacterSheet>) =>
    sheet.selectionRules.slots.find((slot) => slot.id === fleetSlotId);
  // Every warning but the one a sheet with no Class Level gives.
  const warningsOf = (sheet: ReturnType<typeof calculateCharacterSheet>) =>
    sheet.warnings
      .filter(({ check }) => check !== 'levelZero')
      .map(({ check, kind, subject, message }) => ({
        check,
        kind,
        subject,
        message,
      }));

  it('an elf with Fleet-Footed and the slot empty has the slot that takes Run only, one feat left to select, and is told so', () => {
    const sheet = calculateCharacterSheet(elfSheet({ alternate: fleetFooted }));
    expect(fleetSlot(sheet)).toMatchObject({
      kind: 'feat',
      count: 1,
      feats: [run],
      label: 'Fleet-Footed feats',
      grantedBy: { kind: 'entry', entryId: `alternate:${fleetFooted}` },
      used: 0,
      remaining: 1,
    });
    // ARG p. 22: the trait gives one feat, Run, still to be chosen.
    expect(warningsOf(sheet)).toEqual([
      {
        check: 'featSlotBudget',
        kind: 'incomplete',
        subject: fleetSlotId,
        message: '1 fleet-footed feat remains to select.',
      },
    ]);
  });

  it('another feat in the slot counts, fills it, and is warned as not the feat the slot takes (the slot offers every feat; the sheet warns)', () => {
    const sheet = calculateCharacterSheet(
      elfSheet({ alternate: fleetFooted, inSlot: improvedInitiative }),
    );
    expect(fleetSlot(sheet)).toMatchObject({ used: 1, remaining: 0 });
    expect(
      sheet.resolvedEntries.find(({ entry }) => entry._id === 'slot-row'),
    ).toMatchObject({ counting: true });
    // ARG p. 22: the slot takes Run only.
    expect(warningsOf(sheet)).toEqual([
      {
        check: 'featSlotType',
        kind: 'rules',
        subject: 'slot-row',
        message: 'Improved Initiative does not match this bonus feat slot.',
      },
    ]);
    // Improved Initiative counts: +4 (CRB p. 127) beside Fleet-Footed's +2
    // racial (ARG p. 22); Dexterity 10.
    expect(sheet.breakdowns.init.total).toBe(6);
  });

  it('Run in the slot is the trait’s and counts, fills no other slot, asks nothing of Run, and leaves no warning', () => {
    const sheet = calculateCharacterSheet(
      elfSheet({ alternate: fleetFooted, inSlot: run }),
    );
    expect(fleetSlot(sheet)).toMatchObject({ used: 1, remaining: 0 });
    // No other slot is used: Run takes none of the Character's own.
    expect(
      sheet.selectionRules.slots
        .filter((slot) => slot.used > 0)
        .map((slot) => slot.id),
    ).toEqual([fleetSlotId]);
    expect(
      sheet.resolvedEntries.find(({ entry }) => entry._id === 'slot-row'),
    ).toMatchObject({ counting: true });
    expect(
      sheet.prerequisites.filter(({ entryId }) => entryId === 'slot-row'),
    ).toEqual([]);
    expect(warningsOf(sheet)).toEqual([]);
    // ARG p. 22: +2 racial on initiative; Dexterity 10.
    expect(sheet.breakdowns.init.total).toBe(2);
  });

  it('an elf without the trait has no Run slot, and Keen Senses and Weapon Familiarity count only without Fleet-Footed', () => {
    const plain = calculateCharacterSheet(elfSheet({}));
    expect(
      plain.selectionRules.slots.filter((slot) => slot.feats?.includes(run)),
    ).toEqual([]);
    expect(plain.breakdowns.init.total).toBe(0);
    const counting = (sheet: typeof plain, key: string) =>
      sheet.resolvedEntries.find(
        ({ entry: row }) =>
          'catalogEntryId' in row && row.catalogEntryId === key,
      )?.counting;
    expect(counting(plain, keenSenses)).toBe(true);
    expect(counting(plain, weaponFamiliarity)).toBe(true);
    const fleet = calculateCharacterSheet(elfSheet({ alternate: fleetFooted }));
    expect(counting(fleet, keenSenses)).toBe(false);
    expect(counting(fleet, weaponFamiliarity)).toBe(false);
  });
});
