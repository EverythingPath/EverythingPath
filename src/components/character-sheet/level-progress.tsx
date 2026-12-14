'use client';
import { useSelectionOrder } from './selection-order-context';
import { chip, fieldLabel } from './sheet-parts';
import type { useCharacterSheet } from './use-character-sheet';

type Sheet = NonNullable<ReturnType<typeof useCharacterSheet>['sheet']>;

// A granted feature can inherit its level from a parent selection. Use the
// same resolved position as the recorded prerequisites, including after a move.
export function LevelProgress({
  level,
  metadata,
}: {
  level: number;
  metadata: Sheet['calculated']['classLevels'][number] | undefined;
}) {
  const order = useSelectionOrder();
  const gained = order?.view.allRows.filter(
    (row) =>
      row.counting &&
      row.recordedLevel === level &&
      ['feat', 'trait', 'classFeature'].includes(row.kind),
  );
  return (
    <div className="contents min-w-0 items-baseline gap-2 md:col-span-full md:flex lg:col-span-1 lg:col-start-6 lg:row-start-1 lg:flex-nowrap lg:pt-1">
      <span className="col-start-1 row-start-4 shrink-0 self-center font-mono text-sm lg:w-10">
        <span className={fieldLabel + ' lg:sr-only'}>Ranks </span>
        {metadata?.skillRanksSpent ?? 0}/{metadata?.skillRankBudget ?? '—'}
      </span>
      <div className="col-span-full flex min-w-0 flex-wrap gap-1 empty:hidden">
        {gained?.map((row) => (
          <span key={row.rowId} className={chip + ' max-w-full wrap-anywhere'}>
            {row.name}
          </span>
        ))}
      </div>
    </div>
  );
}
