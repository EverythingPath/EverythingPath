'use client';
import { useState } from 'react';
import { Button } from '~/components/ui/button';
import { cn } from '~/lib/utils';
import {
  compareLevels,
  nextName,
  type CurrentClass,
  type previewLevel,
} from './level-comparison';
import { SelectionDescription } from './selection-description';
import { formatModifier } from './sheet-parts';
import type { CharacterSheetSnapshot } from './use-character-sheet';
type ClassId = CurrentClass['classEntryId'];

function change(
  before: number | null | undefined,
  after: number | null | undefined,
  signed: boolean,
) {
  const format = (n: number | null | undefined) =>
    n == null ? '—' : signed ? formatModifier(n) : String(n);
  if (before === undefined && after != null) return 'New · ' + format(after);
  if (before === after) return after == null ? '—' : 'Stays ' + format(after);
  return format(before) + ' → ' + format(after);
}

export function LevelComparisonTable({
  snapshot,
  columns,
  chosen,
  choose,
}: {
  snapshot: CharacterSheetSnapshot;
  columns: ReturnType<typeof previewLevel>[];
  chosen: ClassId | undefined;
  choose: (id: ClassId) => void;
}) {
  const [openFeature, setOpenFeature] = useState<string>();
  const { changes, saves } = compareLevels(snapshot, columns);
  const paths = columns.map((column) => column.path);
  const feature = columns
    .flatMap((c) => c.gained)
    .find((g) => g.id === openFeature);
  const saveRows = [
    { name: 'Current', saves },
    ...columns.map((column) => ({
      name: nextName(column.path),
      saves: column.saves,
    })),
  ];
  return (
    <>
      <table className="w-full table-fixed text-center text-sm wrap-anywhere max-sm:text-[13px]">
        <caption className="sr-only">
          Changes at level {snapshot.calculated.level + 1}
        </caption>
        <thead>
          <tr>
            <th scope="col" className="w-[30%] text-left font-normal">
              Next level
            </th>
            {paths.map((path) => (
              <th key={path.classEntryId} scope="col" className="p-0.5">
                <Button
                  type="button"
                  aria-label={'Choose ' + nextName(path)}
                  aria-pressed={chosen === path.classEntryId}
                  variant="outline"
                  className="hover:bg-muted hover:text-foreground h-auto min-h-16 w-full flex-col gap-1 px-0.5 text-[13px] whitespace-normal aria-pressed:border-sky-300 aria-pressed:bg-sky-300/10 sm:text-sm"
                  onClick={() => choose(path.classEntryId)}
                >
                  <span>{nextName(path)}</span>
                  <span className="text-sky-300">
                    {chosen === path.classEntryId ? 'Chosen' : 'Choose'}
                  </span>
                </Button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-foreground/15 divide-y [&_td]:px-1 [&_td]:py-2 [&_th]:text-left [&_th]:font-normal">
          <tr>
            <th scope="row">New features</th>
            {columns.map(({ path, gained }) => (
              <td key={path.classEntryId}>
                {gained.length
                  ? gained.map((g) =>
                      g.description ? (
                        <Button
                          type="button"
                          variant="link"
                          key={g.id}
                          aria-expanded={openFeature === g.id}
                          onClick={() =>
                            setOpenFeature(
                              openFeature === g.id ? undefined : g.id,
                            )
                          }
                          className="h-auto min-h-11 w-full px-0 text-[13px] whitespace-normal text-sky-300 underline decoration-dotted underline-offset-4 sm:text-sm"
                        >
                          {g.name}
                        </Button>
                      ) : (
                        <span className="block" key={g.id}>
                          {g.name}
                        </span>
                      ),
                    )
                  : '—'}
              </td>
            ))}
          </tr>
          {feature?.description && (
            <tr>
              <td colSpan={columns.length + 1} className="bg-muted text-left">
                <strong>{feature.name}</strong>
                <SelectionDescription
                  text={feature.description}
                  className="mt-1 text-sm"
                />
              </td>
            </tr>
          )}
          {changes.map(({ key, label, before, after }) => (
            <tr key={key}>
              <th scope="row">{label}</th>
              {paths.map((path, i) => (
                <td
                  key={path.classEntryId}
                  className={cn(
                    'tabular-nums',
                    after[i] !== before && 'text-sky-300',
                  )}
                >
                  {change(before, after[i], key === 'bab')}
                </td>
              ))}
            </tr>
          ))}
          <tr>
            <th scope="row">Skill ranks</th>
            {columns.map(({ path, ranks }) => (
              <td key={path.classEntryId}>{ranks ?? '—'}</td>
            ))}
          </tr>
          <tr>
            <th scope="row">Hit die</th>
            {paths.map((path) => (
              <td key={path.classEntryId}>d{path.hitDie}</td>
            ))}
          </tr>
        </tbody>
      </table>
      <table className="mt-2 w-full table-fixed text-center text-sm tabular-nums max-sm:text-xs [&_td]:py-1.5 [&_th]:font-medium">
        <thead>
          <tr className="text-muted-foreground">
            <th scope="col" className="w-[46%] text-left">
              Base saves
            </th>
            <th scope="col">Fort</th>
            <th scope="col">Ref</th>
            <th scope="col">Will</th>
          </tr>
        </thead>
        <tbody>
          {saveRows.map((row) => (
            <tr key={row.name} className="border-foreground/15 border-t">
              <th scope="row" className="text-left wrap-anywhere">
                {row.name}
              </th>
              {(['fort', 'ref', 'will'] as const).map((key) => {
                const n = row.saves[key];
                return (
                  <td
                    key={key}
                    className={cn(n !== saves[key] && 'text-sky-300')}
                  >
                    {n === null ? '—' : formatModifier(n)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {columns.some((c) => c.ability) && (
        <p className="mt-2 text-sm">
          An ability increase is available at this level.
        </p>
      )}
    </>
  );
}
