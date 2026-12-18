'use client';
import { flushSync } from 'react-dom';
import type { Tracking } from './daily-tracking';
import { dailyBalance } from './pool-balance';
import { spellSummary } from './play-resources';

export function TrackingSummary({
  hidden,
  tracking,
  open,
}: {
  hidden: boolean;
  tracking: Tracking;
  open: () => void;
}) {
  if (hidden) return null;
  const { counts, slots } = spellSummary(tracking.resources, tracking.saved);
  return (
    <>
      <p className="text-muted-foreground text-xs">
        {counts
          .map(
            ({ name, total, used }) =>
              name +
              ' ' +
              (used > total
                ? dailyBalance(total - used, total)
                : total - used + '/' + total + ' left'),
          )
          .join(' · ')}
      </p>
      {slots.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer py-3">
            Prepared spells · {slots.length}
          </summary>
          {slots.map(({ key, name, label, index, spent }) => (
            <button
              key={key}
              type="button"
              data-sheet-entry
              className="block min-h-11 w-full border-t py-1 text-left wrap-anywhere"
              onClick={() => {
                flushSync(open);
                const input = document.querySelector<HTMLInputElement>(
                  `#sheet-tracking input[name="rows.${index}.label"]`,
                );
                input?.focus({ preventScroll: true });
                input?.scrollIntoView({ block: 'center' });
              }}
            >
              {label} · {spent ? 'Spent' : 'Ready'}{' '}
              <span className="text-muted-foreground block text-xs">
                {name}
              </span>
            </button>
          ))}
        </details>
      )}
    </>
  );
}
