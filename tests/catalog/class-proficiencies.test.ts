// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  mapClassProficiencies,
  pinnedWeaponBaseTypes,
} from '../../scripts/catalog/proficiencies';
import {
  upstreamRecord,
  type LoadedRecord,
} from '../../scripts/catalog/records';
import { importedCatalogEntrySchema } from '../../src/lib/catalog/imported-entry-schema';
import type { ManualProficiency } from '../../src/lib/character-sheet-proficiency-schema';
import { readPinned } from './pinned-sources';
import { importReleasedEntries, type ReleasedEntry } from './released-entries';

// class-proficiencies (PRD #251, #720): an imported class gives the weapon
// and armour proficiencies its record structures. The expectations are the
// printed class entries' (book and page with each case); a named weapon's
// base type is spelled as the pinned weapon record of that name spells it
// (`system.baseTypes`), which is what the sheet compares a wielded weapon's
// base type with.
const classes = {
  alchemist: 'pf1/JcaqlAawhf14q1lq',
  bard: 'pf1/6GjOjO6r3R06fLwE',
  bloodrager: 'pf1/E27lMw9YNOAjS009',
  cleric: 'pf1/SjFqQceVeVBzBwgn',
  druid: 'pf1/7eZQP0MzeO2svmVF',
  monk: 'pf1/W8dxwZ1CZiwLKsqr',
  unchainedMonk: 'pf1/5mQIOIw4hDhlREPo',
  paladin: 'pf1/ohptcds1d5oG6Bjh',
  rogue: 'pf1/24b0LaabeAlUx5gN',
  wizard: 'pf1/0c4lYDywj6bQ0i8r',
} as const;
/** The pinned weapon records (pf1 weapons-and-ammo) the classes name. */
const weapons = [
  'pf1/b5FfLdVhbcxQrNdU', // Brass Knuckles
  'pf1/sSvnAbXKDOSrMvGc', // Cestus
  'pf1/vu3N4zCRDTUJ5FW4', // Club
  'pf1/fOSuWwRSZLTrROch', // Dagger
  'pf1/mCwwHo32SU7kjGyu', // Dart
  'pf1/BgTqaNqyS3tnLGAg', // Hand Crossbow
  'pf1/F9GR4mUpehjkNdMj', // Handaxe
  'pf1/vqF4kshibBDN624D', // Heavy Crossbow
  'pf1/KmbhZ4Z674Yk9yIh', // Javelin
  'pf1/ik99jFlELGHbSryg', // Kama
  'pf1/RWbjRwSPsuPAUDhw', // Light Crossbow
  'pf1/zWRlna42PMJVX6un', // Longsword
  'pf1/Kn9rGMb1KReqJhc1', // Nunchaku
  'pf1/6eAg4BT0RM8tfyUN', // Quarterstaff
  'pf1/LA6TC5679iOXDNwq', // Rapier
  'pf1/2aof2pUTrlWL3F5d', // Sai
  'pf1/mkwz0g7RwRwWkFkN', // Sap
  'pf1/SjYkpvZqfgvh0EAd', // Scimitar
  'pf1/dgmR0QtZF8vePzcz', // Scythe
  'pf1/Ata6ajiY9wuAnBLB', // Shortbow
  'pf1/N37FFAdWjVV6EolR', // Shortspear
  'pf1/05rD6YP5sVSrKY28', // Shortsword
  'pf1/42M7kFLkyccrj1uf', // Shuriken
  'pf1/L4KYkvLrUYAQJcdl', // Siangham
  'pf1/oAb9EXEzaLRGfYxL', // Sickle
  'pf1/cJV7OBm9KiF2WWiu', // Sling
  'pf1/s0LFk8Jk5CsgOj7V', // Spear
  'pf1/n3E6bZfR6PVCRS3j', // Temple Sword
  'pf1/OPTlPwKg2NyQAjhe', // Whip
];

const named = (...baseTypes: string[]) =>
  baseTypes.map((baseType) => ({ baseType }));
const categories = (
  ...names: Extract<ManualProficiency, { category: string }>['category'][]
) => names.map((category) => ({ category }));
const order = (grant: ManualProficiency) =>
  'category' in grant
    ? `category:${grant.category}`
    : 'baseType' in grant
      ? `baseType:${grant.baseType}`
      : `group:${grant.group}`;
const sorted = (grants: readonly ManualProficiency[] | undefined) =>
  [...(grants ?? [])].sort((left, right) =>
    order(left).localeCompare(order(right)),
  );
const prose = (entry: ReleasedEntry | undefined) =>
  (entry?.unsupported ?? [])
    .filter(({ field }) => field === 'weaponProf' || field === 'armorProf')
    .map(({ field, value }) => `${field}: ${String(value)}`);

let entries: ReadonlyMap<string, ReleasedEntry>;
let alone: ReadonlyMap<string, ReleasedEntry>;
beforeAll(async () => {
  ({ entries } = await importReleasedEntries(Object.values(classes), {
    context: weapons,
  }));
  // The Wizard with no weapon record beside it: nothing resolves its names.
  ({ entries: alone } = await importReleasedEntries([classes.wizard]));
}, 120_000);

describe('an imported class gives its structured proficiencies', () => {
  it('Bloodrager: simple and martial weapons, light and medium armour, shields but tower shields', () => {
    // Advanced Class Guide, the Bloodrager (pp. 15-22): "Bloodragers are proficient with all simple
    // and martial weapons, light armor, medium armor, and shields (except
    // tower shields)."
    const entry = entries.get(classes.bloodrager);
    expect(sorted(entry?.proficiencies)).toEqual(
      sorted(categories('simple', 'martial', 'light', 'medium', 'shield')),
    );
    expect(prose(entry)).toEqual([]);
  });

  it('Wizard: club, dagger, heavy crossbow, light crossbow and quarterstaff; no armour', () => {
    // Core Rulebook p. 78: "Wizards are proficient with the club, dagger,
    // heavy crossbow, light crossbow, and quarterstaff, but not with any type
    // of armor or shield."
    const entry = entries.get(classes.wizard);
    expect(sorted(entry?.proficiencies)).toEqual(
      sorted(
        named(
          'Club',
          'Dagger',
          'Heavy Crossbow',
          'Light Crossbow',
          'Quarterstaff',
        ),
      ),
    );
    expect(prose(entry)).toEqual([]);
  });

  it('Bard: simple weapons and its six named weapons, light armour and shields but tower shields', () => {
    // Core Rulebook p. 35: "Bards are proficient with all simple weapons,
    // plus the longsword, rapier, sap, short sword, shortbow, and whip.
    // Bards are also proficient with light armor and shields (except tower
    // shields)." The pinned short sword's base type is "Shortsword".
    const entry = entries.get(classes.bard);
    expect(sorted(entry?.proficiencies)).toEqual(
      sorted([
        ...categories('simple', 'light', 'shield'),
        ...named(
          'Longsword',
          'Rapier',
          'Sap',
          'Shortsword',
          'Shortbow',
          'Whip',
        ),
      ]),
    );
    expect(prose(entry)).toEqual([]);
  });

  it('Rogue: simple weapons and its five named weapons, light armour', () => {
    // Core Rulebook p. 67: "Rogues are proficient with all simple weapons,
    // plus the hand crossbow, rapier, sap, shortbow, and short sword. They
    // are proficient with light armor, but not with shields."
    const entry = entries.get(classes.rogue);
    expect(sorted(entry?.proficiencies)).toEqual(
      sorted([
        ...categories('simple', 'light'),
        ...named('Hand Crossbow', 'Rapier', 'Sap', 'Shortbow', 'Shortsword'),
      ]),
    );
    expect(prose(entry)).toEqual([]);
  });

  it('Monk: its named weapons, the record’s three Ultimate Equipment monk weapons among them; no armour', () => {
    // Core Rulebook p. 57: "Monks are proficient with the club, crossbow
    // (light or heavy), dagger, handaxe, javelin, kama, nunchaku,
    // quarterstaff, sai, shortspear, short sword, shuriken, siangham, sling,
    // and spear. Monks are not proficient with any armor or shields."
    // Ultimate Equipment pp. 17 and 20: "Monks are proficient with brass
    // knuckles", "with the cestus" and "with the temple sword".
    const entry = entries.get(classes.monk);
    expect(sorted(entry?.proficiencies)).toEqual(
      sorted(
        named(
          'Club',
          'Light Crossbow',
          'Heavy Crossbow',
          'Dagger',
          'Handaxe',
          'Javelin',
          'Kama',
          'Nunchaku',
          'Quarterstaff',
          'Sai',
          'Shortspear',
          'Shortsword',
          'Shuriken',
          'Siangham',
          'Sling',
          'Spear',
          'Brass Knuckles',
          'Cestus',
          'Temple Sword',
        ),
      ),
    );
    expect(prose(entry)).toEqual([]);
  });

  it('Druid: its ten named weapons, light and medium armour and shields; the no-metal rule stays prose', () => {
    // Core Rulebook p. 49: "Druids are proficient with the following
    // weapons: club, dagger, dart, quarterstaff, scimitar, scythe, sickle,
    // shortspear, sling, and spear. ... Druids are proficient with light and
    // medium armor but are prohibited from wearing metal armor ... Druids are
    // proficient with shields (except tower shields) but must use only wooden
    // ones." The prohibition is no proficiency: it stays prose.
    const entry = entries.get(classes.druid);
    expect(sorted(entry?.proficiencies)).toEqual(
      sorted([
        ...categories('light', 'medium', 'shield'),
        ...named(
          'Club',
          'Dagger',
          'Dart',
          'Quarterstaff',
          'Scimitar',
          'Scythe',
          'Sickle',
          'Shortspear',
          'Sling',
          'Spear',
        ),
      ]),
    );
    expect(prose(entry)).toEqual(['armorProf: No Metal Armors']);
  });

  it('Paladin: simple and martial weapons, all armour, shields but tower shields', () => {
    // Core Rulebook p. 61: "Paladins are proficient with all simple and
    // martial weapons, with all types of armor (heavy, medium, and light),
    // and with shields (except tower shields)."
    const entry = entries.get(classes.paladin);
    expect(sorted(entry?.proficiencies)).toEqual(
      sorted(
        categories('simple', 'martial', 'light', 'medium', 'heavy', 'shield'),
      ),
    );
    expect(prose(entry)).toEqual([]);
  });
});

describe('what is not a category or a pinned weapon stays prose, and nothing is guessed', () => {
  it('Alchemist: simple weapons and light armour; bombs stay prose', () => {
    // Advanced Player's Guide, the Alchemist (pp. 26-32): "Alchemists are proficient with all
    // simple weapons and bombs. They are also proficient with light armor,
    // but not with shields."
    const entry = entries.get(classes.alchemist);
    expect(sorted(entry?.proficiencies)).toEqual(
      sorted(categories('simple', 'light')),
    );
    expect(prose(entry)).toEqual(['weaponProf: Bombs']);
  });

  it('Cleric: simple weapons, light and medium armour and shields; the favoured weapon stays prose', () => {
    // Core Rulebook p. 39: "Clerics are proficient with all simple weapons,
    // light armor, medium armor, and shields (except tower shields). Clerics
    // are also proficient with the favored weapon of their deity."
    const entry = entries.get(classes.cleric);
    expect(sorted(entry?.proficiencies)).toEqual(
      sorted(categories('simple', 'light', 'medium', 'shield')),
    );
    expect(prose(entry)).toEqual(['weaponProf: Favored Weapon']);
  });

  it('Monk (Unchained): its named weapons; the monk weapon quality stays prose', () => {
    // Pathfinder Unchained, the Monk (pp. 14-19): "Monks are proficient with the club,
    // crossbow (light or heavy), dagger, handaxe, javelin, kama, nunchaku,
    // quarterstaff, sai, short sword, shortspear, shuriken, siangham, sling,
    // spear, and any weapon with the monk special weapon quality."
    const entry = entries.get(classes.unchainedMonk);
    expect(sorted(entry?.proficiencies)).toEqual(
      sorted(
        named(
          'Club',
          'Light Crossbow',
          'Heavy Crossbow',
          'Dagger',
          'Handaxe',
          'Javelin',
          'Kama',
          'Nunchaku',
          'Quarterstaff',
          'Sai',
          'Shortsword',
          'Shortspear',
          'Shuriken',
          'Siangham',
          'Sling',
          'Spear',
        ),
      ),
    );
    expect(prose(entry)).toEqual(['weaponProf: Monk Quality']);
  });

  it('a named weapon no loaded weapon record spells stays prose; the class keeps nothing guessed', () => {
    // The Wizard imported with no weapon record: none of its five names
    // resolves to a base type, so each is reported and none is given.
    const entry = alone.get(classes.wizard);
    expect(entry?.proficiencies).toBeUndefined();
    expect(prose(entry)).toEqual([
      'weaponProf: Club',
      'weaponProf: Dagger',
      'weaponProf: Heavy Crossbow',
      'weaponProf: Light Crossbow',
      'weaponProf: Quarterstaff',
    ]);
  });
});

/** A pinned store record as the importer loads it. */
async function pinnedRecord(
  repo: 'pf1' | 'pf1-content',
  path: string,
): Promise<LoadedRecord> {
  return {
    repo,
    pack: path.split('/').at(-2) ?? '',
    path,
    record: upstreamRecord.parse(parse(await readPinned(repo, path))),
  };
}

describe('the named-weapon resolver never chooses by record order', () => {
  // The pinned Shortsword is the base weapon `Shortsword`; the pinned
  // Guarding Blade, a magic weapon, spells its base type `Short Sword`. Both
  // compact to `shortsword`, and the sheet compares spellings exactly.
  const paths = {
    bard: ['pf1', 'packs/classes/bard.6GjOjO6r3R06fLwE.yaml'],
    shortsword: [
      'pf1',
      'packs/weapons-and-ammo/shortsword.05rD6YP5sVSrKY28.yaml',
    ],
    guardingBlade: [
      'pf1-content',
      'src/pf-magic-items/Guarding_Blade_BNxTXNJ5kUtnWxs4.yaml',
    ],
  } as const;
  let bard: LoadedRecord;
  let shortsword: LoadedRecord;
  let guardingBlade: LoadedRecord;
  beforeAll(async () => {
    bard = await pinnedRecord(...paths.bard);
    shortsword = await pinnedRecord(...paths.shortsword);
    guardingBlade = await pinnedRecord(...paths.guardingBlade);
  });
  const bardFrom = (...loaded: LoadedRecord[]) =>
    mapClassProficiencies({
      record: bard.record,
      weaponBaseTypes: pinnedWeaponBaseTypes(loaded),
    });

  it('the record that is the base weapon decides, in either order: Shortsword', () => {
    for (const loaded of [
      [shortsword, guardingBlade],
      [guardingBlade, shortsword],
    ]) {
      const { proficiencies, unsupported } = bardFrom(...loaded);
      expect(proficiencies).toEqual([
        { category: 'simple' },
        { baseType: 'Shortsword' },
        { category: 'light' },
        { category: 'shield' },
      ]);
      expect(unsupported.map(({ value }) => value)).toEqual([
        'Longsword',
        'Rapier',
        'Sap',
        'Shortbow',
        'Whip',
      ]);
    }
  });

  it('two base-weapon records spelling the name differently: the name stays prose, the class keeps the rest', () => {
    const renamed: LoadedRecord = {
      ...shortsword,
      record: {
        ...shortsword.record,
        name: 'Short Sword',
        system: { ...shortsword.record.system, baseTypes: ['Short Sword'] },
      },
    };
    for (const loaded of [
      [shortsword, renamed],
      [renamed, shortsword],
    ]) {
      const { proficiencies, unsupported } = bardFrom(...loaded);
      expect(proficiencies).toEqual([
        { category: 'simple' },
        { category: 'light' },
        { category: 'shield' },
      ]);
      expect(unsupported).toContainEqual({
        field: 'weaponProf',
        reason:
          'Neither a proficiency category key nor a name that resolves to exactly one pinned weapon base type; it stays prose.',
        value: 'Shortsword',
      });
    }
  });

  it('only a category table key is a category: an inherited name stays prose and the class imports', () => {
    const { proficiencies, unsupported } = mapClassProficiencies({
      record: {
        ...bard.record,
        system: {
          ...bard.record.system,
          weaponProf: ['simple', 'constructor', 'toString'],
          armorProf: ['lgt', '__proto__', 'hasOwnProperty'],
        },
      },
      weaponBaseTypes: pinnedWeaponBaseTypes([]),
    });
    expect(proficiencies).toEqual([
      { category: 'simple' },
      { category: 'light' },
    ]);
    // What the import validates every entry's grants with.
    expect(
      importedCatalogEntrySchema.shape.proficiencies.safeParse(proficiencies)
        .success,
    ).toBe(true);
    expect(
      unsupported.map(({ field, value }) => `${field}: ${String(value)}`),
    ).toEqual([
      'weaponProf: constructor',
      'weaponProf: toString',
      'armorProf: __proto__',
      'armorProf: hasOwnProperty',
    ]);
  });
});
