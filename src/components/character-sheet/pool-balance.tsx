'use client';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import type { PlayState } from '~/lib/sheet-play';
import { sharedRemaining, type Resource } from './play-resources';

export function validCount(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= 9999;
}

export function PoolBalance({
  resource,
  form,
  rested,
}: {
  resource: Resource;
  form: UseFormReturn<PlayState>;
  rested: boolean;
}) {
  const rows = useWatch({ control: form.control, name: 'rows' });
  if (resource.ordinaryChannels && resource.limit !== undefined)
    return ordinaryBalance(resource.ordinaryChannels, {
      limit: resource.limit,
      rows,
      rested,
    });
  if (resource.combined)
    return combinedBalance(resource.combined, {
      rows,
      rested,
      key: resource.key,
    });
  return poolBalance(resource, rows, rested);
}

function ordinaryBalance(
  { keys, hiddenSpent }: NonNullable<Resource['ordinaryChannels']>,
  {
    limit,
    rows,
    rested,
  }: { limit: number; rows: PlayState['rows']; rested: boolean },
) {
  const spends = rows.filter((row) => keys.includes(row.key));
  if (spends.some((row) => !validCount(row.value))) return null;
  const hidden = rested ? 0 : hiddenSpent;
  const left = spends.reduce(
    (balance, row) => balance - row.value,
    limit - hidden,
  );
  return (
    <p
      aria-live="polite"
      className={left < 0 ? 'text-amber-300' : 'text-muted-foreground'}
    >
      {dailyBalance(left, limit)}
      {hiddenSpending(hidden, 'allowance')}
    </p>
  );
}

function poolBalance(
  resource: Resource,
  rows: PlayState['rows'],
  rested: boolean,
) {
  const pool = resource.shared;
  if (
    !pool ||
    rows.some(
      (row) => row.key.startsWith(pool.prefix) && !validCount(row.value),
    )
  )
    return null;
  const left = sharedRemaining(resource, rows, rested);
  if (!Number.isFinite(left)) return null;

  return (
    <p
      aria-live="polite"
      className={left < 0 ? 'text-amber-300' : 'text-muted-foreground'}
    >
      {pool.poolAmount === undefined && !pool.clericOnly
        ? sharedBalance(pool, left)
        : channelBalance(
            pool,
            left,
            rows.find((row) => row.key === resource.key)?.value ?? 0,
          )}
      {hiddenSpending(rested ? 0 : pool.hiddenSpent, 'pool')}
    </p>
  );
}

type Pool = NonNullable<Resource['shared']>;

function hiddenSpending(spent: number, subject: 'pool' | 'allowance') {
  if (!spent) return null;
  return ` · ${spent} spent on abilities outside this list still counts against this ${subject}.`;
}

function sharedBalance(pool: Pool, left: number) {
  if (left < 0) return `${-left} over the daily allowance`;
  const restricted = pool.paladin
    ? ` · ${left * 2} Lay on Hands uses left for channeling only`
    : '';
  return `${left} of ${pool.amount} left across all abilities${restricted}`;
}

function channelBalance(pool: Pool, left: number, spent: number) {
  if (pool.clericOnly && pool.poolAmount === undefined)
    return `Extra Cleric channels · ${dailyBalance(left, pool.amount)}`;
  const mixed =
    !pool.clericOnly &&
    pool.poolAmount !== undefined &&
    pool.poolAmount > pool.amount;
  const bound = mixed && left > 0 ? 'up to ' : '';
  const over = spent > pool.amount ? ' · spent above the current limit' : '';
  const ability = pool.destination;
  const grant = mixed ? ` · shared grant of ${pool.poolAmount}` : '';
  return `Extra ${ability} channels · ${bound}${left} of ${pool.amount} left${over}${grant}`;
}

export function dailyBalance(left: number, total: number) {
  return left < 0
    ? `${-left} over the daily allowance`
    : `${left} of ${total} left`;
}

function combinedBalance(
  {
    total,
    extraKey,
    hiddenSpent,
    savedExtra,
  }: NonNullable<Resource['combined']>,
  {
    rows,
    rested,
    key,
  }: { rows: PlayState['rows']; rested: boolean; key: string },
) {
  const recorded = (id: string) => rows.find((row) => row.key === id)?.value;
  const base = recorded(key) ?? 0;
  const extra = recorded(extraKey) ?? (rested ? 0 : savedExtra);
  if (!validCount(base) || !validCount(extra)) return null;
  const hidden = rested ? 0 : hiddenSpent;
  const left = total - base - extra - hidden;
  if (!Number.isFinite(left)) return null;
  return (
    <p
      aria-live="polite"
      className={left < 0 ? 'text-amber-300' : 'text-muted-foreground'}
    >
      {dailyBalance(left, total)}
      <span className="block text-xs">
        Recorded spending · {base} base · {extra} extra
        {hiddenSpending(hidden, 'allowance')}
      </span>
    </p>
  );
}
