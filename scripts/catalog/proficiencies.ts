import type { ManualProficiency } from '../../src/lib/character-sheet-proficiency-schema.ts';
import type { LoadedRecord, SourceRecord, Unsupported } from './records.ts';
import { readArray, readStrings } from './values.ts';

// Foundry's proficiency category keys (#306).
const proficiencyCategoryKeys: Record<
  string,
  Extract<ManualProficiency, { category: string }>['category']
> = {
  simple: 'simple',
  martial: 'martial',
  lgt: 'light',
  med: 'medium',
  hvy: 'heavy',
  shl: 'shield',
  twr: 'towerShield',
};

/**
 * The sheet category a Foundry proficiency value names: one of the table's own
 * keys only, so an inherited name (`constructor`, `toString`) is no category.
 */
export function proficiencyCategory(value: unknown) {
  return typeof value === 'string' &&
    Object.hasOwn(proficiencyCategoryKeys, value)
    ? proficiencyCategoryKeys[value]
    : undefined;
}

function compactName(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * The base types of the loaded weapon records by compact name (lower case,
 * letters and digits only), never chosen by load order. A compact name one
 * spelling gives resolves to it. When several spellings share it, it resolves
 * to the spelling of the record that is that base weapon (its own name has
 * the same compact name), if exactly one spelling has such a record; otherwise
 * it is left out, so the name stays prose (pinned: `Shortsword` over a magic
 * weapon's `Short Sword`, `Battle Axe` over `Battleaxe`).
 */
export function pinnedWeaponBaseTypes(loaded: readonly LoadedRecord[]) {
  const spellings = new Map<string, Map<string, boolean>>();
  for (const { record } of loaded)
    if (record.type === 'weapon')
      for (const baseType of readStrings(record.system.baseTypes)) {
        const key = compactName(baseType);
        const byKey = spellings.get(key) ?? new Map<string, boolean>();
        spellings.set(key, byKey);
        byKey.set(
          baseType,
          byKey.get(baseType) === true || compactName(record.name) === key,
        );
      }
  const weaponBaseTypes = new Map<string, string>();
  for (const [key, byKey] of spellings) {
    const [only, ...others] =
      byKey.size === 1
        ? [...byKey.keys()]
        : [...byKey]
            .filter(([, isBase]) => isBase)
            .map(([spelling]) => spelling);
    if (only !== undefined && others.length === 0)
      weaponBaseTypes.set(key, only);
  }
  return weaponBaseTypes;
}

/**
 * The pinned weapon base type a named weapon resolves to, if any: the one
 * resolver of a Racial Trait's weapon familiarity and a class's named
 * weapons.
 */
export function resolveWeaponBaseType(
  weaponBaseTypes: ReadonlyMap<string, string>,
  name: string,
) {
  return weaponBaseTypes.get(compactName(name));
}

/**
 * class-proficiencies (#720): a class's structured weapon and armour
 * proficiencies. A category key gives its category and a named weapon the
 * pinned base type it resolves to; anything else (bombs, a deity's favoured
 * weapon, the monk weapon quality, the Druid's no-metal armour) stays prose
 * and is reported. Each grant is given once, in the record's order, weapons
 * first.
 */
export function mapClassProficiencies({
  record: { system },
  weaponBaseTypes,
}: {
  record: SourceRecord;
  weaponBaseTypes: ReadonlyMap<string, string>;
}) {
  const proficiencies = new Map<string, ManualProficiency>();
  const unsupported: Unsupported[] = [];
  for (const field of ['weaponProf', 'armorProf'] as const)
    for (const value of readArray(system[field])) {
      const category = proficiencyCategory(value);
      const baseType =
        field === 'weaponProf' && typeof value === 'string' && !category
          ? resolveWeaponBaseType(weaponBaseTypes, value)
          : undefined;
      if (category) proficiencies.set(`category:${category}`, { category });
      else if (baseType)
        proficiencies.set(`baseType:${baseType}`, { baseType });
      else
        unsupported.push({
          field,
          reason:
            field === 'weaponProf'
              ? 'Neither a proficiency category key nor a name that resolves to exactly one pinned weapon base type; it stays prose.'
              : 'Not a proficiency category key; it stays prose.',
          value,
        });
    }
  return { proficiencies: [...proficiencies.values()], unsupported };
}
