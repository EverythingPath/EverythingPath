// @vitest-environment node
// pbl-released-race-batches (PRD #251): the behaviour the race batch units
// races-328 and racial-hd-329 checked, on entries and resources imported from
// the pinned store (`importReleasedEntries`): what the resolver or the sheet
// computes for a race and its Racial Traits, the rule-bearing fields of the
// races, their traits and the creature types, and the gate classes of the two
// race closures. Five imports, each from the literal key lists of
// released-race-keys.ts; expected values are literals here or in the
// generated tables of released-race-tables.ts.
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import { readCommittedRegisterAdmission } from '../../scripts/catalog/register-admission';
import { outputSchema } from '../../src/lib/catalog/curation-output-schema';
import { importedCatalogEntrySchema } from '../../src/lib/catalog/imported-entry-schema';
import {
  abilityKeys,
  abilityTargets,
  calculateCharacterSheet,
  calculateCharacterSheetProjections,
  resolveSheet,
  targetStage,
  type CharacterSheetInput,
} from '../../src/lib/character-sheet';
import { satisfiesRacialPrerequisite } from '../../src/lib/character-sheet-racial';
import { gateResultsOf } from './released-admission';
import { importReleasedEntries, type ReleasedEntry } from './released-entries';
import {
  heldRaceDefinition,
  heldRaceKeys,
  heldRaceTraitDefinition,
  sheetDefinition,
} from './released-race-sheet';
import {
  creatureTypeKeys,
  previewContext,
  previewRaces,
  s4aContext,
  s4aKeys,
  s4bKeys,
  traitRaceKeys,
} from './released-race-keys';
import {
  creatureTypeRows,
  incidentalDetailFields,
  incidentalFields,
  incidentalNoteFields,
  previewRows,
  ruleBearingDetailFields,
  ruleBearingFields,
  ruleBearingNoteFields,
} from './released-race-tables';
import { grantedTraitRow, raceSheet } from './released-racial-trait-sheet';

const imports = {
  s4a: await importReleasedEntries(s4aKeys, { context: s4aContext }),
  s4b: await importReleasedEntries(s4bKeys),
  preview: await importReleasedEntries(previewRaces, {
    context: previewContext,
  }),
  traitRaces: await importReleasedEntries(traitRaceKeys),
  creatureTypes: await importReleasedEntries(creatureTypeKeys),
} as const;
type ImportName = keyof typeof imports;

const ability = (race: string) => `local/race-ability-scores/${race}`;

// Races.
const HUMAN = 'pf1/e6IaBxKgMxy1yKlr';
const DWARF = 'pf1/nEltI9y37rKJTeWo';
const HALF_ORC = 'pf1/dCAXgdA6Db1Z3ccz';
const HALF_ELF = 'pf1/cCepRrfH5SalFfT4';
const ELF = 'pf1/NgIhxRI0axrf3fcO';
const GNOME = 'pf1/efwHEwjvL9Z94MJI';
const HALFLING = 'pf1/Hf31mrYb3uucNyLO';
const GILLMAN = 'pf1/Gy4jOckBEwMjByga';
const CHANGELING = 'pf1/9FBT6uqlRgaw9gug';
const GRINDYLOW = 'pf1/Lt4ZP5GCinGvTfnF';
const CECAELIA = 'pf1/NhEPoXIZWOOunSH7';
const NAGAJI = 'pf1/ZVzH0qb1Tqety6fU';
const GHORAN = 'pf1/2mWMyKiPWk6Y8cNx';
const STRIX = 'pf1/MF8vCjLIGTmJl3Mo';
const SYRINX = 'pf1/ryBQiQNP6ZrkwZCy';

/**
 * The local ability traits each import's races bring with them, which no key
 * list names. A race whose traits carry its ability scores (the Human, the
 * Half-Orc, the Half-Elf, the Changeling) brings none.
 */
const localTraits: Readonly<Record<ImportName, readonly string[]>> = {
  s4a: [ability(DWARF)],
  s4b: [ability(ELF), ability(GNOME), ability(HALFLING)],
  preview: previewRaces.map(ability),
  traitRaces: [GRINDYLOW, CECAELIA, NAGAJI, GHORAN, STRIX, SYRINX].map(ability),
  creatureTypes: [],
};
/** The keys each import names, as entries or as context. */
const listed: Readonly<Record<ImportName, readonly string[]>> = {
  s4a: [...s4aKeys, ...s4aContext],
  s4b: s4bKeys,
  preview: [...previewRaces, ...previewContext],
  traitRaces: traitRaceKeys,
  creatureTypes: creatureTypeKeys,
};
/** How many entries and resources each import emits. */
const emittedCounts: Readonly<
  Record<ImportName, { entries: number; resources: number }>
> = {
  s4a: { entries: 30, resources: 0 },
  s4b: { entries: 50, resources: 0 },
  preview: { entries: 35, resources: 0 },
  traitRaces: { entries: 76, resources: 0 },
  creatureTypes: { entries: 0, resources: 13 },
};

/** An imported entry; a key the import emits as a resource is refused. */
function entryOf(name: ImportName, key: string) {
  const { entries, resources } = imports[name];
  if (resources.has(key))
    throw new Error(`The ${name} import emits ${key} as a resource`);
  const row = entries.get(key);
  if (!row) throw new Error(`The ${name} import emits no entry ${key}`);
  return row;
}

/** An imported resource; a key the import emits as an entry is refused. */
function resourceOf(name: ImportName, key: string) {
  const { entries, resources } = imports[name];
  if (entries.has(key))
    throw new Error(`The ${name} import emits ${key} as an entry`);
  const row = resources.get(key);
  if (!row) throw new Error(`The ${name} import emits no resource ${key}`);
  return row;
}

type Detail = ReleasedEntry['detail'];
function detailOf<Kind extends Detail['kind']>(
  row: ReleasedEntry,
  kind: Kind,
): Extract<Detail, { kind: Kind }> {
  const { detail } = row;
  if (detail.kind !== kind)
    throw new Error(`${row.externalKey} is ${detail.kind}, not ${kind}`);
  // The guard above has established the kind.
  return detail as Extract<Detail, { kind: Kind }>;
}

/** A race's Grants: the Racial Traits its imported entry lists. */
const grantsOf = (name: ImportName, race: string) =>
  detailOf(entryOf(name, race), 'race').racialTraits ?? [];

/** Each Situational Note's structure: everything but its text. */
const noteShapes = (row: ReleasedEntry) =>
  (row.situationalNotes ?? []).map(({ text: _text, ...shape }) => shape);

/** The source fields the resolver takes with a Modifier of an entry. */
const sourcedFrom = (row: ReleasedEntry) => ({
  sheetEntryId: row.externalKey,
  entryName: row.name,
  source: row.externalKey,
  builtIn: false,
});

/**
 * The Modifiers of the named entries of an import, as the resolver takes
 * them, each sourced from its entry; a choice of ability resolves on the
 * sheet, not here.
 */
function sourced(name: ImportName, keys: readonly string[]) {
  return keys.flatMap((key) => {
    const row = entryOf(name, key);
    return row.modifiers.flatMap((raw) => {
      const modifier = outputSchema.options[0].omit({ kind: true }).parse(raw);
      if (modifier.target === 'ability.$choice') return [];
      return [{ ...modifier, target: modifier.target, ...sourcedFrom(row) }];
    });
  });
}

/**
 * The Modifiers of a race and its Grants on the given targets, each with the
 * key of the entry that carries it.
 */
function carriedModifiers(
  name: ImportName,
  race: string,
  targets: (target: string) => boolean,
) {
  return [race, ...grantsOf(name, race)].flatMap((key) =>
    entryOf(name, key)
      .modifiers.filter((modifier) => targets(modifier.target))
      .map((modifier) => ({ key, modifier })),
  );
}

const scores = (result: ReturnType<typeof calculateCharacterSheet>) =>
  abilityKeys.map((key) => result.abilities[key].score);
const bases = (result: ReturnType<typeof calculateCharacterSheet>) =>
  result.racial.proficiencies
    .map((grant) => ('baseType' in grant ? grant.baseType : ''))
    .sort();

/**
 * A sheet of ten in every ability, the race and, for a choice, its granted
 * trait's saved state, over the import's races and Racial Traits.
 */
function raceSheetOf(name: ImportName, count: number) {
  const definitions = [...imports[name].entries.values()]
    .filter((row) => ['race', 'racialTrait'].includes(row.detail.kind))
    .map((row) => sheetDefinition(row));
  expect(definitions).toHaveLength(count);
  return (race: string, choice?: string, trait?: string) =>
    calculateCharacterSheet(
      raceSheet({
        race,
        definitions,
        entries:
          choice && trait ? [grantedTraitRow({ race, trait, choice })] : [],
      }),
    );
}

/**
 * The Character's sheet with ten in every ability and the race as the release
 * emits it, its Grants resolved by the sheet to the Racial Traits the import
 * emitted with it (each race and trait adapted as `sheetDefinition` adapts it),
 * in the given Situations.
 */
function grantedRaceSheet(
  name: ImportName,
  race: string,
  situations: NonNullable<
    Parameters<typeof calculateCharacterSheet>[1]
  >['situations'] = [],
) {
  const definitions = [race, ...grantsOf(name, race)].map((key) =>
    sheetDefinition(entryOf(name, key)),
  );
  return calculateCharacterSheet(raceSheet({ race, definitions }), {
    situations,
  });
}

/** The Racial Traits behind a breakdown's conditional Modifiers, in order. */
const conditionalCarriers = (
  result: ReturnType<typeof calculateCharacterSheet>,
  target: 'save.fort' | 'save.ref' | 'save.will',
) => result.breakdowns[target].conditional.map((row) => row.catalogEntryId);

describe('the imports', () => {
  it.each(Object.keys(imports) as ImportName[])(
    'the %s import emits exactly its listed keys and its races’ local ability traits, each in the map it expects',
    (name) => {
      const { entries, resources } = imports[name];
      expect({ entries: entries.size, resources: resources.size }).toEqual(
        emittedCounts[name],
      );
      const expected = [...listed[name], ...localTraits[name]].sort();
      const emitted = name === 'creatureTypes' ? resources : entries;
      expect([...emitted.keys()].sort()).toEqual(expected);
    },
  );

  it('gives every race it imports no racial Hit Dice and no Modifier twice', () => {
    const races = (Object.keys(imports) as ImportName[]).flatMap((name) =>
      [...imports[name].entries.values()].filter(
        (row) => row.detail.kind === 'race',
      ),
    );
    // 3 (S4-A), 4 (S4-B), 6 (the preview's) and 7 (the trait races), the
    // Dwarf and the Halfling twice.
    expect(races).toHaveLength(20);
    for (const race of races) {
      expect(detailOf(race, 'race').racialHitDice, race.externalKey).toBe(0);
      const modifiers = race.modifiers.map((row) => JSON.stringify(row));
      expect(new Set(modifiers).size, race.externalKey).toBe(modifiers.length);
    }
  });
});

/**
 * A row's rule-bearing fields as the tables hold them: each rule-bearing
 * field it carries, its detail without incidental fields, and each Note
 * without its text.
 */
function ruleFields(row: ReleasedEntry) {
  const ruleDetail: readonly string[] =
    ruleBearingDetailFields[
      row.detail.kind as keyof typeof ruleBearingDetailFields
    ];
  const projected: Record<string, unknown> = {};
  for (const field of ruleBearingFields) {
    const value = row[field];
    if (value === undefined) continue;
    if (field === 'detail')
      projected.detail = Object.fromEntries(
        Object.entries(row.detail).filter(([key]) => ruleDetail.includes(key)),
      );
    else if (field === 'situationalNotes')
      projected.situationalNotes = (row.situationalNotes ?? []).map((note) =>
        Object.fromEntries(
          Object.entries(note).filter(([key]) =>
            (ruleBearingNoteFields as readonly string[]).includes(key),
          ),
        ),
      );
    else projected[field] = value;
  }
  return projected;
}

/**
 * An emitted row against the field lists and its table row: each of its
 * fields, detail fields and Note fields is listed; it validates with the
 * entry schema; and its raw rule-bearing fields equal its row's.
 */
function expectTableRow(row: ReleasedEntry, expected: unknown) {
  importedCatalogEntrySchema.parse(row);
  const fields: readonly string[] = [...ruleBearingFields, ...incidentalFields];
  for (const field of Object.keys(row))
    expect(fields, `${row.externalKey}: ${field}`).toContain(field);
  const kind = row.detail.kind;
  if (!(kind in ruleBearingDetailFields))
    throw new Error(
      `${row.externalKey}: detail kind ${kind} is listed nowhere`,
    );
  const listedKind = kind as keyof typeof ruleBearingDetailFields;
  const detailFields: readonly string[] = [
    ...ruleBearingDetailFields[listedKind],
    ...incidentalDetailFields[listedKind],
  ];
  for (const field of Object.keys(row.detail))
    expect(detailFields, `${row.externalKey}: detail.${field}`).toContain(
      field,
    );
  const noteFields: readonly string[] = [
    ...ruleBearingNoteFields,
    ...incidentalNoteFields,
  ];
  for (const note of row.situationalNotes ?? [])
    for (const field of Object.keys(note))
      expect(noteFields, `${row.externalKey}: Note ${field}`).toContain(field);
  expect(ruleFields(row), row.externalKey).toEqual(expected);
}

describe('the races-328 batch tree: the six races of its preview', () => {
  it('emits each of the 12 preview keys as an entry with the rule-bearing fields of its table row, and the 23 Racial Traits of the Gillman, the Dwarf and the Halfling without a row', () => {
    const { entries, resources } = imports.preview;
    expect(resources.size).toBe(0);
    expect(Object.keys(previewRows)).toHaveLength(12);
    expect(previewContext).toHaveLength(23);
    for (const key of Object.keys(previewRows))
      expect(entries.has(key), key).toBe(true);
    const withoutRow: readonly string[] = previewContext;
    const rowless = [...entries.keys()].filter((key) => !(key in previewRows));
    expect(rowless.sort()).toEqual([...withoutRow].sort());
    // The preview's rows in the order the import emits them, as the old block
    // compared the import with the preview.
    expect([...entries.keys()].filter((key) => key in previewRows)).toEqual([
      'local/race-ability-scores/pf1/Gy4jOckBEwMjByga', // Gillman's
      'local/race-ability-scores/pf1/Hf31mrYb3uucNyLO', // Halfling's
      'local/race-ability-scores/pf1/ITHs6VCRdSQUsoen', // Gnoll's
      'local/race-ability-scores/pf1/LU6Rgor1wTS5cCRN', // Lizardfolk's
      'local/race-ability-scores/pf1/gZxiUYLYsGqQYwGZ', // Ogre's
      'local/race-ability-scores/pf1/nEltI9y37rKJTeWo', // Dwarf's
      'pf1/Gy4jOckBEwMjByga', // Gillman
      'pf1/Hf31mrYb3uucNyLO', // Halfling
      'pf1/ITHs6VCRdSQUsoen', // Gnoll
      'pf1/LU6Rgor1wTS5cCRN', // Lizardfolk
      'pf1/gZxiUYLYsGqQYwGZ', // Ogre
      'pf1/nEltI9y37rKJTeWo', // Dwarf
    ]);
    for (const row of entries.values()) {
      const expected = previewRows[row.externalKey];
      if (withoutRow.includes(row.externalKey)) {
        expect(expected, `${row.externalKey} is listed without a row`).toBe(
          undefined,
        );
        continue;
      }
      expectTableRow(row, expected);
    }
  });

  /** The held race and its ability score trait on an isolated sheet. */
  function heldRaceSheet(key: string): CharacterSheetInput {
    const race = heldRaceDefinition(entryOf('preview', key));
    const traits = grantsOf('preview', key);
    return {
      characterKind: 'pc',
      entries: [
        {
          _id: 'base-row',
          kind: 'base',
          active: true,
          catalogEntryId: 'base',
          state: { kind: 'base' },
        },
        {
          _id: 'race-row',
          kind: 'race',
          active: true,
          catalogEntryId: key,
          state: { kind: 'race' },
        },
      ],
      catalogEntries: [
        {
          _id: 'base',
          ruleIdentity: 'fixture-base',
          modifiers: abilityKeys.map((key) => ({
            target: abilityTargets[key],
            bonusType: 'base',
            value: 10,
          })),
        },
        { _id: key, ...race, detail: { ...race.detail, racialTraits: traits } },
        ...traits.map((traitKey) => {
          const trait = heldRaceTraitDefinition(entryOf('preview', traitKey));
          return {
            _id: traitKey,
            ...trait,
            detail: { ...trait.detail, raceEntryIds: [key] },
          };
        }),
      ],
    };
  }

  it.each([
    { key: heldRaceKeys.gnoll, scores: [12, 10, 12, 10, 10, 10] },
    { key: heldRaceKeys.lizardfolk, scores: [12, 10, 12, 10, 10, 10] },
    { key: heldRaceKeys.ogre, scores: [14, 10, 12, 8, 10, 8] },
  ])(
    'resolves the held race $key and its ability score trait once in current and permanent isolated sheets',
    ({ key, scores }) => {
      const race = entryOf('preview', key);
      expect(heldRaceDefinition(race).modifiers).toEqual(race.modifiers);
      expect(grantsOf('preview', key)).toEqual([ability(key)]);
      const result = calculateCharacterSheetProjections(heldRaceSheet(key));
      for (const projection of [result.current, result.permanent]) {
        expect(
          abilityKeys.map((ability) => projection.abilities[ability].score),
        ).toEqual(scores);
        expect(projection).toMatchObject({
          level: 0,
          racialHitDice: 0,
          hitDice: 0,
        });
        expect(
          projection.resolvedEntries.filter(
            (row) => row.entry.kind === 'race' && row.counting,
          ),
        ).toHaveLength(1);
      }
    },
  );

  it('applies the Gillman enchantment bonus and aboleth penalty, carried by its granted Enchantment Resistance trait, only in their own Situations on its sheet', () => {
    const resistance = 'pf1-content/f2KIBwlRL87kTqh5';
    const plain = grantedRaceSheet('preview', GILLMAN);
    expect(conditionalCarriers(plain, 'save.will')).toEqual([
      resistance,
      resistance,
    ]);
    expect(plain.breakdowns['save.will'].total).toBe(0);
    // The local Situations belong to the sheet entry the race grants.
    const [granted, ...others] = new Set(
      plain.breakdowns['save.will'].conditional.map((row) => row.sheetEntryId),
    );
    expect(others).toEqual([]);
    if (!granted) throw new Error('The Gillman sheet grants no save Modifier');
    for (const [local, total] of [
      ['vs. enchantment spells and effects from non-aboleth sources', 2],
      ['vs. enchantment spells and effects from aboleth sources', -2],
    ] as const) {
      const result = grantedRaceSheet('preview', GILLMAN, [
        { local, sheetEntryId: granted },
      ]);
      expect(
        (['save.fort', 'save.ref', 'save.will'] as const).map(
          (target) => result.breakdowns[target].total,
        ),
      ).toEqual([total, total, total]);
    }
  });
});

describe('races-328 S4-A: Human, Dwarf and Half-Orc', () => {
  it('grants every standard trait the Advanced Race Guide lists, keeps each race Medium without racial Hit Dice, and gives the Dwarf race only its land speed, counting its trait Modifiers once', () => {
    const grants = (race: string) => [...grantsOf('s4a', race)].sort();
    expect(grants(HUMAN)).toEqual([
      'pf1-content/BFszTUJLlDS1ZDB8', // +2 to One Ability Score (Human)
      'pf1-content/LwDcZanOEHqVaYoh', // Skilled (Human)
      'pf1-content/eNIYJNbM6UL7OdyE', // Languages (Human)
      'pf1-content/uAJ9hLZYdH2JX7J8', // Bonus Feat (Human)
    ]);
    expect(grants(DWARF)).toEqual([
      ability(DWARF),
      'pf1-content/2F4IRW8AAicQ3VYc', // Greed (Dwarf)
      'pf1-content/6JCG0ei0s0ossrtx', // Stonecunning (Dwarf)
      'pf1-content/ACFSI8aOJAYr89QM', // Darkvision (Dwarf)
      'pf1-content/AO5nhhUfI1b4M37H', // Hardy
      'pf1-content/GfQrx1OHTdOIVAWb', // Weapon Familiarity (Dwarf)
      'pf1-content/JsvoElxHBPdle8s8', // Slow and Steady (Dwarf)
      'pf1-content/JtJKg8vV58UJ6m1m', // Hatred (Dwarf)
      'pf1-content/T4PaZ33R29gTAFaT', // Stability (Dwarf)
      'pf1-content/iBCPIWFExt679Zhh', // Defensive Training (Dwarf)
      'pf1-content/rBKJCVwy3X2VjFdU', // Languages (Dwarf)
    ]);
    expect(grants(HALF_ORC)).toEqual([
      'pf1-content/JWzMBJeAQYDav9gw', // Orc Blood
      'pf1-content/OyIvyI3x7V5HIzZL', // Orc Ferocity
      'pf1-content/UawXK40Ix4vmfMkY', // Intimidating
      'pf1-content/VHmuEYXmx81Q5EmC', // +2 to One Ability Score (Half-Orc)
      'pf1-content/iB5aNUyJPWjxx3tx', // Languages (Half-Orc)
      'pf1-content/sFlDW97gf1FHn217', // Weapon Familiarity (Half-Orc)
      'pf1-content/xeEmYqR3IUXoby9x', // Darkvision (Half-Orc)
    ]);
    for (const race of [HUMAN, DWARF, HALF_ORC])
      expect(entryOf('s4a', race).detail).toMatchObject({
        kind: 'race',
        size: 'medium',
        racialHitDice: 0,
      });
    // The Dwarf's checked notes sit on its traits (dodge vs giants, saves vs
    // poison and spells, attack vs orc and goblinoid humanoids, CMD,
    // Appraise), so each bonus is counted once, on its trait.
    expect(entryOf('s4a', DWARF).modifiers).toEqual([
      { target: 'speed.land', bonusType: 'base', value: 20 },
    ]);
    const traitModifiers = grantsOf('s4a', DWARF).flatMap((key) =>
      entryOf('s4a', key).modifiers.map((modifier) => JSON.stringify(modifier)),
    );
    expect(new Set(traitModifiers).size).toBe(traitModifiers.length);
  });

  it('counts the overlapping Situations of the Dwarf’s granted Hardy trait once on its sheet', () => {
    const hardy = 'pf1-content/AO5nhhUfI1b4M37H';
    const plain = grantedRaceSheet('s4a', DWARF);
    expect(conditionalCarriers(plain, 'save.will')).toEqual([
      hardy,
      hardy,
      hardy,
    ]);
    expect(plain.breakdowns['save.will'].total).toBe(0);
    expect(
      grantedRaceSheet('s4a', DWARF, ['poison', 'spells', 'spellLike'])
        .breakdowns['save.will'].total,
    ).toBe(2);
  });

  it('resolves the Human, the Dwarf and the Half-Orc on isolated sheets', () => {
    const sheet = raceSheetOf('s4a', 25);
    // Dwarf: +2 Con, +2 Wis, -2 Cha through its ability score trait.
    const dwarfSheet = sheet(DWARF);
    expect(scores(dwarfSheet)).toEqual([10, 10, 12, 10, 12, 8]);
    expect(bases(dwarfSheet)).toEqual([
      'Battle Axe',
      'Heavy Pick',
      'Warhammer',
    ]);
    // Human and Half-Orc: the +2 is the player's choice, from the trait.
    for (const [race, trait] of [
      [HUMAN, 'pf1-content/BFszTUJLlDS1ZDB8'],
      [HALF_ORC, 'pf1-content/VHmuEYXmx81Q5EmC'],
    ] as const) {
      expect(scores(sheet(race))).toEqual([10, 10, 10, 10, 10, 10]);
      expect(scores(sheet(race, 'charisma', trait))).toEqual([
        10, 10, 10, 10, 10, 12,
      ]);
    }
    // Human: one bonus feat slot at 1st level and one extra rank per level.
    const humanSheet = sheet(HUMAN);
    expect(
      humanSheet.selectionRules.slots.filter((slot) =>
        slot.id.includes('pf1-content/uAJ9hLZYdH2JX7J8'),
      ),
    ).toMatchObject([{ kind: 'feat', count: 1 }]);
    expect(humanSheet.racial.bonusSkillRanksPerLevel).toBe(1);
    // Half-Orc: counts as human and orc (Orc Blood); greataxe and falchion.
    const halfOrcSheet = sheet(HALF_ORC);
    expect(halfOrcSheet.racial.countsAsRaces).toEqual(
      [HALF_ORC, HUMAN, 'pf1/JOuAdPAOTat7d5v6'].sort(),
    );
    expect(
      satisfiesRacialPrerequisite(halfOrcSheet.racial, { race: [HUMAN] }),
    ).toBe(true);
    expect(bases(halfOrcSheet)).toEqual(['Falchion', 'Greataxe']);
    // Intimidating: +2 Intimidate (the Half-Orc 2, the Human 0).
    expect(halfOrcSheet.breakdowns['skill.int'].total).toBe(2);
    expect(humanSheet.breakdowns['skill.int'].total).toBe(0);
  });
});

describe('races-328 S4-B: Half-Elf, Elf, Gnome and Halfling', () => {
  it('grants every standard trait the Advanced Race Guide lists, keeps each race at its size without racial Hit Dice, and gives each race only its land speed, counting its trait Modifiers once', () => {
    const grants = (race: string) => [...grantsOf('s4b', race)].sort();
    expect(grants(HALF_ELF)).toEqual([
      'pf1-content/1HOWCThotIz5ztx0', // Keen Senses (Half-Elf)
      'pf1-content/3HbUyHrEVeDiTH1d', // Languages (Half-Elf)
      'pf1-content/I8Zy5iy8HpAxBZQb', // Low-Light Vision (Half-Elf)
      'pf1-content/oTQL4P3IdoJQAkOB', // Elven Immunities (Half-Elf)
      'pf1-content/orOAYDkNl4pqYWA4', // +2 to One Ability Score (Half-Elf)
      'pf1-content/rzYk40R1rWSfay4a', // Elf Blood
      'pf1-content/srOpqbXesXBuvTqe', // Multitalented
      'pf1-content/wZZzaSmiF8hTuRo7', // Adaptability
    ]);
    expect(grants(ELF)).toEqual([
      ability(ELF),
      'pf1-content/GS07eqHZBCT979tA', // Weapon Familiarity (Elf)
      'pf1-content/IuApwtNYMYMTabOZ', // Languages (Elf)
      'pf1-content/WOF6A7695wxFO2ie', // Keen Senses (Elf)
      'pf1-content/X3ixmmB9S07XqKNX', // Low-Light Vision (Elf)
      'pf1-content/bRO90tmeaH1tFi2g', // Elven Magic (Elf)
      'pf1-content/yQvZ03xcsuM8b595', // Elven Immunities (Elf)
    ]);
    expect(grants(GNOME)).toEqual([
      ability(GNOME),
      'pf1-content/FD2SILZXcIMjauvr', // Hatred (Gnome)
      'pf1-content/IQ5vHUbNbGqVaVV5', // Defensive Training (Gnome)
      'pf1-content/L4yOFpviuO9WvCyT', // Keen Senses (Gnome)
      'pf1-content/LcZE7cPw87DMzJYl', // Obsessive
      'pf1-content/MiPbhGqPRX7H4C7a', // Gnome Magic (Gnome)
      'pf1-content/Pe7olUqkJIbDGl4q', // Slow Speed (Gnome)
      'pf1-content/YHwpeek5IHtcZNDF', // Illusion Resistance
      'pf1-content/ZaTEe0kZxKJuYYjT', // Languages (Gnome)
      'pf1-content/ikQ2BoHJlx4zYGvB', // Low-Light Vision (Gnome)
      'pf1-content/mPD0yR9P3IGAC6nJ', // Weapon Familiarity (Gnome)
    ]);
    expect(grants(HALFLING)).toEqual([
      ability(HALFLING),
      'pf1-content/HVI7FNwj2ng10qtj', // Halfling Luck
      'pf1-content/XVo4DApULZaETYcz', // Keen Senses (Halfling)
      'pf1-content/YMocjN3SlwHoQgW1', // Languages (Halfling)
      'pf1-content/cOod8wThcNc0expZ', // Weapon Familiarity (Halfling)
      'pf1-content/qoCLqjadKmJEN9R7', // Fearless (Halfling)
      'pf1-content/sSs0BK09PLxjbkAa', // Sure-Footed
      'pf1-content/xwr9DBDmvGMYHcut', // Slow Speed (Halfling)
    ]);
    for (const [race, size, speed] of [
      [HALF_ELF, 'medium', 30],
      [ELF, 'medium', 30],
      [GNOME, 'small', 20],
      [HALFLING, 'small', 20],
    ] as const) {
      expect(entryOf('s4b', race).detail).toMatchObject({
        kind: 'race',
        size,
        racialHitDice: 0,
      });
      // The race's checked notes sit on its traits, so each bonus counts
      // once, on its trait.
      expect(entryOf('s4b', race).modifiers).toEqual([
        { target: 'speed.land', bonusType: 'base', value: speed },
      ]);
      const traitModifiers = grantsOf('s4b', race).flatMap((key) =>
        entryOf('s4b', key).modifiers.map((modifier) =>
          JSON.stringify({ key, modifier }),
        ),
      );
      expect(new Set(traitModifiers).size).toBe(traitModifiers.length);
    }
  });

  it('resolves the S4-B races and their traits on isolated sheets', () => {
    const sheet = raceSheetOf('s4b', 38);
    // Str, Dex, Con, Int, Wis, Cha.
    expect(scores(sheet(ELF))).toEqual([10, 12, 8, 12, 10, 10]);
    expect(scores(sheet(GNOME))).toEqual([8, 10, 12, 10, 10, 12]);
    expect(scores(sheet(HALFLING))).toEqual([8, 12, 10, 10, 10, 12]);
    expect(scores(sheet(HALF_ELF))).toEqual([10, 10, 10, 10, 10, 10]);
    expect(
      scores(sheet(HALF_ELF, 'charisma', 'pf1-content/orOAYDkNl4pqYWA4')),
    ).toEqual([10, 10, 10, 10, 10, 12]);
    // Half-Elf: Elf Blood, Multitalented and Adaptability's Skill Focus slot.
    const halfElfSheet = sheet(HALF_ELF);
    expect(halfElfSheet.racial.countsAsRaces).toEqual(
      [HALF_ELF, ELF, HUMAN].sort(),
    );
    expect(
      satisfiesRacialPrerequisite(halfElfSheet.racial, { race: [ELF] }),
    ).toBe(true);
    expect(halfElfSheet.racial.favoredClassCount).toBe(2);
    expect(
      halfElfSheet.selectionRules.slots.filter((slot) =>
        slot.id.includes('pf1-content/wZZzaSmiF8hTuRo7'),
      ),
    ).toMatchObject([{ kind: 'feat', count: 1 }]);
    // Keen Senses: +2 racial Perception on each race (Wisdom 10 throughout).
    for (const race of [HALF_ELF, ELF, GNOME, HALFLING])
      expect(sheet(race).breakdowns['skill.per'].total, race).toBe(2);
    // Sure-Footed: +2 Climb (at Strength 8 the Halfling 1, the Gnome -1).
    expect(sheet(HALFLING).breakdowns['skill.clm'].total).toBe(1);
    expect(sheet(GNOME).breakdowns['skill.clm'].total).toBe(-1);
    // Weapon Familiarity: four Elf bows, longsword and rapier where a pinned
    // base type exists; the Halfling sling.
    expect(bases(sheet(ELF))).toEqual([
      'Longbow',
      'Longsword',
      'Rapier',
      'Shortbow',
    ]);
    expect(bases(sheet(HALFLING))).toEqual(['Sling']);
    expect(bases(sheet(GNOME))).toEqual([]);
    // Gnome and Halfling are Small; Elf and Half-Elf Medium.
    expect(sheet(GNOME).racial.size).toBe('small');
    expect(sheet(HALFLING).racial.size).toBe('small');
    expect(sheet(ELF).racial.size).toBe('medium');
    // Halfling Luck +1 on every save (the Halfling 1, the Gnome 0 at
    // Wisdom 10); Obsessive gives no default skill bonus.
    expect(sheet(HALFLING).breakdowns['save.will'].total).toBe(1);
    expect(sheet(GNOME).breakdowns['save.will'].total).toBe(0);
    expect(entryOf('s4b', 'pf1-content/LcZE7cPw87DMzJYl').modifiers).toEqual(
      [],
    );
  });

  it('stacks the Halfling’s granted Fearless with its granted Halfling Luck on its sheet', () => {
    const luck = 'pf1-content/HVI7FNwj2ng10qtj';
    const fearless = 'pf1-content/qoCLqjadKmJEN9R7';
    const plain = grantedRaceSheet('s4b', HALFLING);
    expect(
      plain.breakdowns['save.will'].applied.map((row) => row.catalogEntryId),
    ).toEqual([luck]);
    expect(conditionalCarriers(plain, 'save.will')).toEqual([fearless]);
    expect(plain.breakdowns['save.will'].total).toBe(1);
    expect(
      grantedRaceSheet('s4b', HALFLING, ['fear']).breakdowns['save.will'].total,
    ).toBe(3);
  });

  it('stacks Fearless with Halfling Luck across the two trait entries and keeps the Gnome bonuses in their Situations', () => {
    const luck = sourced('s4b', [
      'pf1-content/HVI7FNwj2ng10qtj',
      'pf1-content/qoCLqjadKmJEN9R7',
    ]);
    expect(resolveSheet(luck)['save.will'].total).toBe(1);
    expect(
      resolveSheet(luck, { situations: ['fear'] })['save.will'].total,
    ).toBe(3);
    const gnomeDefence = sourced('s4b', [
      'pf1-content/IQ5vHUbNbGqVaVV5',
      'pf1-content/YHwpeek5IHtcZNDF',
    ]);
    expect(resolveSheet(gnomeDefence)['ac.other'].total).toBe(0);
    expect(
      resolveSheet(gnomeDefence, { situations: ['giants'] })['ac.other'].total,
    ).toBe(4);
    expect(resolveSheet(gnomeDefence)['save.will'].total).toBe(0);
    expect(
      resolveSheet(gnomeDefence, { situations: ['illusions'] })['save.will']
        .total,
    ).toBe(2);
    // Hatred: +1 attack only against the two named humanoid subtypes.
    expect(
      entryOf('s4b', 'pf1-content/FD2SILZXcIMjauvr').modifiers.map(
        (modifier) => modifier.condition,
      ),
    ).toEqual([
      { situation: { local: 'vs. humanoids of the reptilian subtype' } },
      { situation: { local: 'vs. humanoids of the goblinoid subtype' } },
    ]);
    // Gnome Magic: +1 to illusion spell DCs, per school.
    expect(entryOf('s4b', 'pf1-content/MiPbhGqPRX7H4C7a').modifiers).toEqual([
      {
        target: 'spellDC',
        bonusType: 'untyped',
        value: 1,
        condition: { school: 'illusion' },
      },
    ]);
  });
});

describe("the release's gate on the two race closures", () => {
  const register = readCommittedRegisterAdmission();
  it.each([
    ['s4a', 30],
    ['s4b', 50],
  ] as const)(
    'admits every entry the %s import emits (%i)',
    async (name, count) => {
      const { artifact } = imports[name];
      const gate = gateResultsOf(
        assessCatalogAdmission({ artifact, ...(await register) }),
        new Map(
          artifact.catalog.entries.map((row) => [row.externalKey, row.name]),
        ),
      );
      const expected = [...listed[name], ...localTraits[name]];
      expect(expected).toHaveLength(count);
      expect(
        Object.fromEntries([...gate].map(([key, row]) => [key, row.class])),
      ).toEqual(Object.fromEntries(expected.map((key) => [key, 'admitted'])));
    },
  );
});

describe('the races whose Racial Traits carry their Modifiers', () => {
  it.each([
    // Natural Armor (Changeling)
    { race: CHANGELING, trait: 'pf1-content/Qx1JqPVW0quaOGfY', armor: 1 },
    // Natural Armor (Grindylow)
    { race: GRINDYLOW, trait: 'pf1-content/ttCN9QWoKGpAXX4H', armor: 2 },
    // Natural Armor (Cecaelia)
    { race: CECAELIA, trait: 'pf1-content/v5Uff6XAqbnWbk4j', armor: 2 },
    // Armored Scales
    { race: NAGAJI, trait: 'pf1-content/xoItsNqchG4wE6OG', armor: 1 },
    // +2 Natural Armor
    { race: GHORAN, trait: 'pf1-content/DLslPcoXcnvQjIPH', armor: 2 },
  ])(
    'gives $race its natural armor $armor once, on its Racial Trait $trait, and its sheet that total',
    ({ race, trait, armor }) => {
      expect(
        carriedModifiers(
          'traitRaces',
          race,
          (target) => target === 'ac.natural',
        ),
      ).toEqual([
        {
          key: trait,
          modifier: {
            target: 'ac.natural',
            bonusType: 'naturalArmor',
            value: armor,
          },
        },
      ]);
      expect(targetStage('ac.natural')).toBe(5);
      const definitions = [race, ...grantsOf('traitRaces', race)].map((key) =>
        sheetDefinition(entryOf('traitRaces', key)),
      );
      expect(
        calculateCharacterSheet(raceSheet({ race, definitions })).breakdowns[
          'ac.natural'
        ].total,
      ).toBe(armor);
    },
  );

  it('keeps the Ghoran’s conditional Escape Artist penalty a reported change and a Note, gives it no skill Modifier, and applies its CMB penalty only in its own Situation', () => {
    const situation = {
      local:
        'to escape a grapple against a creature with a bite attack and grab',
    };
    const ghoran = entryOf('traitRaces', GHORAN);
    expect(
      carriedModifiers('traitRaces', GHORAN, (target) =>
        target.startsWith('skill.'),
      ),
    ).toEqual([]);
    // #720: the raw Escape Artist −2 is conditional in the source, so it is
    // reported and contributes nothing; the Note states it.
    expect(ghoran.unsupported).toContainEqual(
      expect.objectContaining({
        field: 'changes',
        value: { target: 'skill.esc', formula: '-2', type: 'untyped' },
      }),
    );
    expect(noteShapes(ghoran)).toEqual([{ target: 'skill.esc', situation }]);
    const cmbModifier = outputSchema.options[0]
      .omit({ kind: true })
      .extend({ target: z.literal('cmb') });
    const cmb = ghoran.modifiers
      .filter((row) => row.target === 'cmb')
      .map((raw) => ({ ...cmbModifier.parse(raw), ...sourcedFrom(ghoran) }));
    expect(cmb).toHaveLength(1);
    expect(targetStage('cmb')).toBe(5);
    expect(resolveSheet(cmb).cmb.total).toBe(0);
    expect(
      resolveSheet(cmb, {
        situations: [{ ...situation, sheetEntryId: GHORAN }],
      }).cmb.total,
    ).toBe(-2);
  });

  it('gives the Strix its light conditions and the Syrinx its night conditions as separate local Situations, each on its Nocturnal trait', () => {
    for (const [race, trait, local] of [
      // Nocturnal (Strix)
      [STRIX, 'pf1-content/cFr4ZtTY4M2iTTWa', 'in dim light or darkness'],
      // Nocturnal (Syrinx)
      [SYRINX, 'pf1-content/eselzEcuEzC858lz', 'at night'],
    ] as const)
      expect(
        carriedModifiers('traitRaces', race, (target) =>
          ['skill.per', 'skill.ste'].includes(target),
        ),
        race,
      ).toEqual(
        ['skill.per', 'skill.ste'].map((target) => ({
          key: trait,
          modifier: {
            target,
            bonusType: 'racial',
            value: 2,
            condition: { situation: { local } },
          },
        })),
      );
  });
});

describe('racial-hd-329: the 13 creature types', () => {
  it('emits each creature type as a resource with the detail of its seed and the Modifiers of its table row', () => {
    const { entries, resources } = imports.creatureTypes;
    expect(entries.size).toBe(0);
    // In the order the import emits them, as the old block compared them.
    expect([...resources.keys()]).toEqual([
      'pf1/0jjH2XJVd6dzlaSm', // Fey
      'pf1/6Uh8PAjR3BE7dult', // Monstrous Humanoid
      'pf1/AbOSfjvKMqpNihdM', // Plant
      'pf1/AjUleVwKSsSaDI4N', // Magical Beast
      'pf1/D1vugd9jeyAQrLVX', // Ooze
      'pf1/H8FbMUps5Z0gQdvV', // Construct
      'pf1/S38eYYsK7pRhPbwg', // Humanoid
      'pf1/WJqmmfXscPVpcISH', // Animal
      'pf1/WiROthmRgcwDncDM', // Aberration
      'pf1/X2WLdbFFedaah6VC', // Dragon
      'pf1/cV7yHt8i5YCV0ZTd', // Outsider
      'pf1/g3gX00gTvJU478ju', // Vermin
      'pf1/mp1Zmbx0OAzSW4oW', // Undead
    ]);
    expect(Object.keys(creatureTypeRows).sort()).toEqual(
      [...resources.keys()].sort(),
    );
    for (const key of resources.keys())
      expectTableRow(resourceOf('creatureTypes', key), creatureTypeRows[key]);
  });
});
