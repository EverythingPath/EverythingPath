import type { DailyMaximum, FeatureNumber } from '~/lib/character-sheet';
import type { CharacterSheetSnapshot } from './use-character-sheet';

function activeClericEntries({
  calculated,
  catalogEntries,
}: CharacterSheetSnapshot) {
  const definitions = new Map<string, string>(
    catalogEntries
      .filter(
        (row) =>
          row.ruleIdentity === 'pf1/kXXz1lO4i7CibHJ9' &&
          row.detail.kind === 'classFeature',
      )
      .map((row) => [row._id, row.name]),
  );
  return new Map(
    (definitions.size ? calculated.resolvedEntries : []).flatMap(
      ({ entry, counting, origin }) => {
        if (!counting || entry.kind !== 'classFeature') return [];
        const id = entry.catalogEntryId;
        if (!definitions.has(id)) return [];
        return [
          [entry._id, { id, origin, name: definitions.get(id) }] as const,
        ];
      },
    ),
  );
}

export function inactiveClericCopies(snapshot: CharacterSheetSnapshot) {
  const { calculated } = snapshot;
  const channels = calculated.dailyMaxima.filter(isClericChannel);
  if (!channels.length) return [];
  const active = activeClericEntries(snapshot);
  if (!active.size) return [];
  // Reuse the current definition's rule index. A missing entry or an
  // unrelated selection can't establish what a saved key used to mean.
  return calculated.resolvedEntries.flatMap(({ entry, counting }) => {
    if (counting || entry.active !== false || entry.kind !== 'classFeature')
      return [];
    const host = channels.find(
      (row) => active.get(row.entryId)?.id === entry.catalogEntryId,
    );
    if (!host) return [];
    const name = active.get(host.entryId)?.name;
    return [
      {
        entryId: entry._id,
        ruleValueIndex: host.ruleValueIndex,
        name: name?.trim() ? name : 'Channel Energy',
      },
    ];
  });
}

function isClericChannel(row: DailyMaximum) {
  return row.key === 'classFeat_channelEnergy' && row.unit === 'uses';
}

// A manual selection of the same Cleric feature doesn't grant a second
// daily allowance. Neither a matching name nor the engine target alone
// identifies the definition that supplied it.
export function repeatedClericChannels(snapshot: CharacterSheetSnapshot) {
  const { calculated } = snapshot;
  const repeated = new Map<DailyMaximum, string>();
  const channels = calculated.dailyMaxima.filter(isClericChannel);
  if (channels.length < 2) return repeated;
  const entries = activeClericEntries(snapshot);
  const matches = channels.filter((row) => entries.has(row.entryId));
  const first = matches[0];
  if (!first || matches.length < 2 || first.value === null) return repeated;
  const agree = matches.every(
    (row) =>
      entries.get(row.entryId)?.id === entries.get(first.entryId)?.id &&
      row.ruleValueIndex === first.ruleValueIndex &&
      !row.pool &&
      !row.training &&
      row.value === first.value &&
      row.floor?.sum === first.floor?.sum,
  );
  if (agree)
    for (const row of matches)
      repeated.set(
        row,
        entries.get(row.entryId)?.origin === 'grant'
          ? 'Class grant'
          : 'Manual selection',
      );
  return repeated;
}

// A single pool target can still cover unrelated abilities. Only linked
// copies establish one destination for a separate Extra Channel grant.
export function singleClericGrant(
  maxima: readonly DailyMaximum[],
  repeated?: ReadonlyMap<DailyMaximum, string>,
) {
  if (!repeated?.size) return;
  const channels = maxima.filter(isClericChannel);
  if (!channels.every((row) => repeated.has(row))) return;
  const grant = maxima.find(
    ({ key, pool }) =>
      key === 'extraChannel' &&
      pool?.key === 'extraChannel' &&
      pool.targets.length === 1 &&
      pool.targets[0]?.key === 'classFeat_channelEnergy',
  );
  const first = channels[0];
  if (!grant || !first) return;
  return {
    maximum: grant,
    bounded: first.value === 0 && (first.floor?.sum ?? 0) < 0,
  };
}

// Depending on the release, this is the preparation amount or capacity.
// Neither limits total spending after recovering points.
export function isReservoir(maximum: DailyMaximum) {
  return (
    maximum.unit === 'points' && maximum.key === 'classFeat_arcaneReservoir'
  );
}

export function maximumUnit(maximum: DailyMaximum) {
  return isReservoir(maximum) ? maximum.unit : maximum.unit + '/day';
}

export type DisplayMaximum = DailyMaximum & {
  oneClericAllowance?: boolean;
  clericGrant?: 'full' | 'bounded';
};

/** One entry's own dice and per-day maxima, each present only when it has one. */
export type EntryRuleValues = {
  featureNumbers?: readonly FeatureNumber[];
  dailyMaxima?: readonly DisplayMaximum[];
};
/** An entry's own rule values, by its sheet entry ID. */
export type EntryRuleValueLookup = (entryId: string) => EntryRuleValues;

/**
 * The read's dice and per-day maxima grouped by entry once (rotation-6 fix
 * r2), so every view model that builds a row gives it the same numbers:
 * the grant rows, the saved feats and traits, each active race, the sheet
 * entries and the personal adjustments; `buildCharacterSheetView` builds it
 * once per sheet view and gives it to each (fix r3). Which row shows each kind is
 * checked kind by kind by `rule-value-row-coverage.test.tsx`.
 */
export function indexEntryRuleValues(
  {
    featureNumbers,
    dailyMaxima,
  }: {
    featureNumbers: readonly FeatureNumber[];
    dailyMaxima: readonly DailyMaximum[];
  },
  repeated?: ReadonlyMap<DailyMaximum, string>,
): EntryRuleValueLookup {
  const byEntry = new Map<
    string,
    { featureNumbers: FeatureNumber[]; dailyMaxima: DisplayMaximum[] }
  >();
  const valuesOf = (entryId: string) => {
    const known = byEntry.get(entryId);
    if (known) return known;
    const created = { featureNumbers: [], dailyMaxima: [] };
    byEntry.set(entryId, created);
    return created;
  };
  for (const number of featureNumbers)
    valuesOf(number.entryId).featureNumbers.push(number);
  const grant = singleClericGrant(dailyMaxima, repeated);
  for (const maximum of dailyMaxima) {
    const values = valuesOf(maximum.entryId).dailyMaxima;
    if (repeated?.has(maximum))
      values.push({ ...maximum, oneClericAllowance: true });
    else if (maximum === grant?.maximum)
      values.push({
        ...maximum,
        clericGrant: grant.bounded ? 'bounded' : 'full',
      });
    else values.push(maximum);
  }
  return (entryId) => {
    const values = byEntry.get(entryId);
    if (!values) return {};
    return {
      ...(values.featureNumbers.length
        ? { featureNumbers: values.featureNumbers }
        : {}),
      ...(values.dailyMaxima.length ? { dailyMaxima: values.dailyMaxima } : {}),
    };
  };
}

export function trainingDescription({ training, value }: DailyMaximum) {
  if (!training) return;
  const { group, amount, feat } = training;
  const total =
    value === null
      ? 'Base uses are not tracked.'
      : `${value} base, ${value + amount} total when applicable.`;
  return `+${amount} ${feat} uses/day only while wielding a weapon from the ${group} group. ${total}`;
}

export function channelDestination({
  key,
  name,
}: {
  key: string;
  name: string;
}) {
  if (key === 'classFeat_channelEnergy') return 'Cleric';
  if (key === 'pf1/tHObxrPeyhimmz9V') return 'Paladin';
  return name;
}
