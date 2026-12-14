'use client';
import { flushSync } from 'react-dom';
import type { Tracking } from './daily-tracking';

function slotSummary({ saved, resources }: Tracking) {
  const spent = new Map(saved?.rows.map((row) => [row.key, row.value]));
  const counts = new Map<string, { total: number; used: number }>();
  for (const resource of resources) {
    if (
      resource.kind !== 'prepared' &&
      !(resource.kind === 'daily' && resource.key.startsWith('spell:'))
    )
      continue;
    const name = resource.name.split(' · ')[0] ?? resource.name;
    const count = counts.get(name) ?? { total: 0, used: 0 };
    count.total += resource.limit ?? 1;
    count.used += spent.get(resource.key) ?? 0;
    counts.set(name, count);
  }
  return [...counts]
    .map(
      ([name, { total, used }]) =>
        name + ' ' + (total - used) + '/' + total + ' left',
    )
    .join(' · ');
}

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
  const saved = new Map(tracking.saved?.rows.map((row) => [row.key, row]));
  const slots = tracking.resources.flatMap(({ key, kind, name }, index) => {
    const row = saved.get(key);
    if (!row?.label || (kind !== 'prepared' && kind !== 'atWill')) return [];
    return [
      {
        key,
        name,
        index,
        label: row.label,
        spent: kind === 'prepared' && row.value > 0,
      },
    ];
  });
  return (
    <>
      <p className="text-muted-foreground text-xs">{slotSummary(tracking)}</p>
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
