import type { CharacterSheetInput, ResolveOptions } from './character-sheet';
import { compareClassLevelPosition } from './character-sheet-class-levels';
import {
  characterSheetClassFamily,
  recordedClassFamily,
} from './character-sheet-grants';
import { ruleKeyMatches } from './character-sheet-rule-keys';

/**
 * A monk's unarmed damage for a Medium monk, by monk level: Core Rulebook
 * Table 3–10: Monk, its Unarmed Damage column, which the Unarmed Strike
 * class feature applies (CRB pp. 56–58; PRD coreRulebook/classes/monk.html
 * :356-376, :392). Pathfinder Unchained p. 14's Unarmed Strike reads the
 * same column of its Table 1–2: Monk, which prints these dice at every level
 * (PRD unchained/classes/monk.html :375-394, :418). Both books' Small or
 * Large tables (monk.html :393-400; unchained :421-434) are the calculator's
 * size steps from these (`scaleAttackDice`).
 */
export const monkUnarmedDamageTable = [
  { fromLevel: 1, dice: '1d6' },
  { fromLevel: 4, dice: '1d8' },
  { fromLevel: 8, dice: '1d10' },
  { fromLevel: 12, dice: '2d6' },
  { fromLevel: 16, dice: '2d8' },
  { fromLevel: 20, dice: '2d10' },
] as const;

/**
 * The two monks whose levels give the damage, each counting only its own
 * levels (owner, #414, as the flurry does): the class's rule key and its
 * Unarmed Strike feature's, built-in or imported (`character-sheet-rule-keys.ts`).
 */
const monkVersions = [
  { classIdentity: 'monk', featureIdentity: 'monk-unarmed-strike' },
  {
    classIdentity: 'unchained-monk',
    featureIdentity: 'unchained-monk-unarmed-strike',
  },
] as const;

/** The table's row for a monk level, if the level has one. */
function monkUnarmedRow(monkLevel: number) {
  return monkUnarmedDamageTable.reduce(
    (found, row, index) => (monkLevel >= row.fromLevel ? index : found),
    -1,
  );
}

/** Table 3–10's Medium unarmed damage at a monk level; none below 1st. */
export function monkUnarmedDamageDice(monkLevel: number) {
  return monkUnarmedDamageTable[monkUnarmedRow(monkLevel)]?.dice;
}

type MonkUnarmedStrike = NonNullable<ResolveOptions['monkUnarmedStrike']>;

/**
 * The monk unarmed damage the sheet's active Class Levels give, as the
 * attack calculator takes it (`ResolveOptions.monkUnarmedStrike`): the dice
 * at Medium, which the calculator steps to the Character's size. Each
 * version reads its own levels and the better die wins; levels of other
 * classes add nothing. The source is the winning version's own Unarmed
 * Strike row, or its first Class Level when the sheet holds no such row.
 * Items and features that raise the effective monk level and archetypes
 * that change the damage are not read.
 */
export function resolveMonkUnarmedStrike(
  input: CharacterSheetInput,
): MonkUnarmedStrike | undefined {
  let best: { row: number; sheetEntryId: string } | undefined;
  for (const version of monkVersions) {
    const found = versionUnarmedRow(input, version);
    if (found && (!best || found.row > best.row)) best = found;
  }
  const dice = best && monkUnarmedDamageTable[best.row]?.dice;
  return best && dice ? { dice, sheetEntryId: best.sheetEntryId } : undefined;
}

/**
 * One version's table row by its own active Class Levels, and its source:
 * its own Unarmed Strike row, else its first Class Level by position
 * (`compareClassLevelPosition`, as the sheet orders Class Levels elsewhere;
 * the input keeps the order the rows were read in). None without a level of
 * that version.
 */
function versionUnarmedRow(
  input: CharacterSheetInput,
  version: (typeof monkVersions)[number],
) {
  const levels = input.entries
    .filter(
      (entry) =>
        entry.kind === 'classLevel' &&
        entry.active &&
        ruleKeyMatches(
          definitionOf(input, entry.state.classEntryId)?.ruleIdentity,
          version.classIdentity,
        ),
    )
    .sort(compareClassLevelPosition);
  const [first] = levels;
  const row = monkUnarmedRow(levels.length);
  if (!first || row < 0) return undefined;
  const families = {
    own: classFamilies(input, levels),
    sheet: classFamilies(
      input,
      input.entries.filter((entry) => entry.kind === 'classLevel'),
    ),
  };
  const feature = input.entries.find(
    (entry) =>
      entry.kind === 'classFeature' &&
      entry.active &&
      ruleKeyMatches(
        definitionOf(input, entry.catalogEntryId)?.ruleIdentity,
        version.featureIdentity,
      ) &&
      ownedBy(input, entry, families),
  );
  return { row, sheetEntryId: (feature ?? first)._id };
}

/** The class families of some Class Levels (`characterSheetClassFamily`). */
function classFamilies(
  input: CharacterSheetInput,
  levels: readonly CharacterSheetInput['entries'][number][],
) {
  return new Set(
    levels.flatMap((entry) => {
      const definition =
        entry.kind === 'classLevel'
          ? definitionOf(input, entry.state.classEntryId)
          : undefined;
      return definition
        ? [characterSheetClassFamily(definition, input.catalogEntries)]
        : [];
    }),
  );
}

/**
 * Whether a feature row is the version's own (fix r2): the imported Unarmed
 * Strike's rule key is both versions', so a row its key matches must also
 * come from the version's class family (`own`), by the Grant, Selection or
 * Class Level it records among the sheet's class families
 * (`recordedClassFamily`); a Selection that records no class is the
 * version's by its key alone. Both built-in versions are one family, where
 * the key alone tells them apart.
 */
function ownedBy(
  input: CharacterSheetInput,
  entry: CharacterSheetInput['entries'][number],
  families: { own: ReadonlySet<string>; sheet: ReadonlySet<string> },
) {
  const recorded = recordedClassFamily(input, entry, families.sheet);
  return recorded === undefined || families.own.has(recorded);
}

function definitionOf(input: CharacterSheetInput, id: string | null) {
  return id === null
    ? undefined
    : input.catalogEntries.find((candidate) => candidate._id === id);
}
