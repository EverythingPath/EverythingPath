import { maximumUnit } from './entry-rule-values';
import { abilityKeys, abilityLabels } from '~/lib/character-sheet';
import { calculateCharacterSheetPreview } from './calculate-character-sheet-preview';
import type { NextLevelClass } from './class-choices-view-model';
import type { CharacterSheetSnapshot } from './use-character-sheet';

export type CurrentClass = NextLevelClass & { level: number };

export function nextName(path: CurrentClass) {
  return path.name + ' ' + (path.level + 1);
}

export function currentClasses(snapshot: CharacterSheetSnapshot) {
  const classes = new Map<string, CurrentClass>();
  for (const { classEntryId, classLevel } of snapshot.calculated.classLevels) {
    if (!classEntryId || !classLevel) continue;
    const definition = snapshot.catalogEntries.find(
      (row) => row._id === classEntryId,
    );
    if (definition?.detail.kind !== 'class' || !('hitDie' in definition.detail))
      continue;
    classes.set(classEntryId, {
      classEntryId: definition._id,
      name: definition.name,
      hitDie: definition.detail.hitDie,
      level: classLevel,
    });
  }
  return [...classes.values()];
}

type Progression = Pick<
  CharacterSheetSnapshot['calculated'],
  | 'ownProgression'
  | 'abilities'
  | 'dailyMaxima'
  | 'spellcastings'
  | 'budgets'
  | 'derivedStatistics'
>;

function measures(sheet: Progression) {
  const values = new Map<string, { label: string; value: number | null }>();
  values.set('bab', {
    label: 'Base attack',
    value: sheet.ownProgression.totalBases.bab,
  });
  values.set('feats', {
    label: 'General feats',
    value: sheet.budgets.generalFeats,
  });
  values.set('ac', {
    label: 'Armor Class',
    value: sheet.derivedStatistics.ac.total,
  });
  for (const key of abilityKeys) {
    values.set(key, {
      label: abilityLabels[key],
      value: sheet.abilities[key].score,
    });
  }
  measureDailyUses(sheet.dailyMaxima, values);
  for (const casting of sheet.spellcastings) {
    values.set('caster:' + casting.classEntryId, {
      label: casting.name + ' caster level',
      value: casting.casterLevel?.total ?? null,
    });
    for (const slot of casting.slots) {
      values.set('slot:' + casting.classEntryId + ':' + slot.spellLevel, {
        label: casting.name + ' · level ' + slot.spellLevel + ' slots',
        value: slot.total,
      });
    }
  }
  return values;
}

// Resolve the current classes once when the dialog opens. The list and
// comparison use the same release, held definitions and choice of rules.
export function previewLevel(
  snapshot: CharacterSheetSnapshot,
  path: CurrentClass,
) {
  const result = calculateCharacterSheetPreview(snapshot, {
    entries: [
      ...snapshot.entries,
      {
        _id: 'preview:level',
        kind: 'classLevel',
        active: true,
        state: {
          kind: 'classLevel',
          position: snapshot.calculated.level + 1,
          classEntryId: path.classEntryId,
          hpGained: null,
        },
      },
    ],
  });
  const existing = new Set(
    snapshot.calculated.resolvedEntries
      .filter((row) => row.counting)
      .map((row) => row.entry._id),
  );
  const gained = result.resolvedEntries.flatMap(({ counting, entry }) => {
    if (
      !counting ||
      existing.has(entry._id) ||
      !('catalogEntryId' in entry) ||
      !('grantKey' in entry) ||
      !entry.grantKey
    )
      return [];
    const definition = snapshot.catalogEntries.find(
      (row) => row._id === entry.catalogEntryId,
    );
    return definition
      ? [
          {
            id: entry._id,
            name: definition.name,
            description: definition.description,
          },
        ]
      : [];
  });
  const level = result.classLevels.at(-1);
  const scoreChanges = abilityKeys.flatMap((key) => {
    const score = result.abilities[key].score;
    const before = snapshot.calculated.abilities[key].score;
    return score === before
      ? []
      : [abilityLabels[key] + ' ' + before + ' → ' + score];
  });
  const highlight =
    gained.map((feature) => feature.name).join(', ') ||
    scoreChanges.join(', ') ||
    'Hit die d' + path.hitDie;
  return {
    path,
    highlight,
    gained,
    ranks: level?.skillRankBudget,
    ability: level?.abilityIncreaseDue,
    values: measures(result),
    saves: result.ownProgression.totalBases.saves,
  };
}

export function compareLevels(
  snapshot: CharacterSheetSnapshot,
  columns: ReturnType<typeof previewLevel>[],
) {
  const baseline = measures(snapshot.calculated);

  const keys = new Set([
    ...baseline.keys(),
    ...columns.flatMap((column) => [...column.values.keys()]),
  ]);
  const changes = [...keys].flatMap((key) => {
    const before = baseline.get(key)?.value;
    const after = columns.map((column) => column.values.get(key)?.value);
    if (key !== 'bab' && after.every((value) => value === before)) return [];
    const label =
      baseline.get(key)?.label ??
      columns.find((column) => column.values.has(key))?.values.get(key)?.label;
    return [{ key, label, before, after }];
  });
  return {
    columns,
    changes,
    saves: snapshot.calculated.ownProgression.totalBases.saves,
  };
}

function measureDailyUses(
  maxima: Progression['dailyMaxima'],
  values: Map<string, { label: string; value: number | null }>,
) {
  for (const maximum of maxima) {
    if (maximum.training) {
      const { amount, feat, group } = maximum.training;
      values.set('training:' + feat + ':' + group, {
        label:
          feat +
          ' · extra uses/day while wielding a weapon from the ' +
          group +
          ' group',
        value: amount,
      });
      if (maximum.value === null) continue;
    }
    const source = maximum.sources[0]?.name;
    if (source)
      values.set('daily:' + maximum.entryId + ':' + maximum.key, {
        label: source + ' · ' + maximumUnit(maximum),
        value: maximum.value,
      });
  }
}
