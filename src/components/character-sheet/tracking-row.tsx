'use client';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import type { PlayState } from '~/lib/sheet-play';
import type { Resource } from './play-resources';

export function TrackingRow({
  resource,
  form,
  i,
  change,
  remove,
}: {
  resource: Resource;
  form: UseFormReturn<PlayState>;
  i: number;
  change: (i: number, value: number) => void;
  remove: () => void;
}) {
  const {
    register,
    control,
    formState: { errors },
  } = form;
  const value = useWatch({ control, name: `rows.${i}.value` });
  const { name, kind, instruction, limit } = resource;

  function countControl() {
    const isDaily = kind === 'daily';
    const label = isDaily ? 'spent' : kind === 'stock' ? 'remaining' : 'rounds';
    return kind === 'prepared' ? (
      <Button
        type="button"
        variant="outline"
        aria-pressed={value > 0}
        aria-label={`${name} spent`}
        onClick={() => change(i, value ? 0 : 1)}
      >
        {value ? 'Spent · restore' : 'Mark spent'}
      </Button>
    ) : kind === 'atWill' ? null : (
      <div className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          variant="outline"
          aria-label={'Decrease ' + name}
          disabled={value <= 0}
          onClick={() => change(i, value - 1)}
        >
          −
        </Button>
        <label className="text-muted-foreground text-xs">
          {label}
          <Input
            type="number"
            aria-label={name + ' ' + label}
            className="w-20"
            {...register(`rows.${i}.value`, { valueAsNumber: true })}
          />
        </label>
        <Button
          type="button"
          variant="outline"
          aria-label={'Increase ' + name}
          disabled={value >= 9999}
          onClick={() => change(i, value + 1)}
        >
          +
        </Button>
        {kind === 'effect' ? (
          <Button
            type="button"
            variant="ghost"
            aria-label={'Remove ' + name}
            onClick={remove}
          >
            Remove
          </Button>
        ) : null}
      </div>
    );
  }
  return (
    <div className="border-foreground/10 flex flex-wrap items-center gap-2 border-t pt-2">
      <div className="min-w-0 flex-1 basis-44 wrap-anywhere">
        {name}
        {limit !== undefined ? (
          <span
            className={
              value > limit ? 'text-amber-300' : 'text-muted-foreground'
            }
          >
            {' '}
            · {limit - value} of {limit} left
          </span>
        ) : null}
        {instruction ? (
          <p className="text-muted-foreground text-xs">{instruction}</p>
        ) : null}
        {['effect', 'prepared', 'atWill'].includes(kind) ? (
          <Input
            aria-label={name}
            placeholder={
              kind === 'effect' ? 'Effect and target' : 'Prepared spell'
            }
            maxLength={160}
            {...register(`rows.${i}.label`)}
          />
        ) : null}
      </div>
      {countControl()}
      {kind === 'effect' && value === 0 ? (
        <span className="text-muted-foreground text-xs">Ongoing</span>
      ) : null}
      {errors.rows?.[i] ? (
        <p role="alert" className="w-full text-amber-300">
          Enter a whole count from 0 to 9999.
        </p>
      ) : null}
    </div>
  );
}
