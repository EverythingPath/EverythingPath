'use client';
import type { Tracking } from './daily-tracking';
import { useId } from 'react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import type { PlayState } from '~/lib/sheet-play';
import { spentCount, type Resource } from './play-resources';
import { dailyBalance, PoolBalance, validCount } from './pool-balance';

export function TrackingRow({
  resource,
  rested,
  collections,
  form,
  i,
  change,
  remove,
}: {
  resource: Resource;
  rested: boolean;
  collections: Tracking['collections'];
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
  const suggestionsId = useId();
  const errorId = useId();
  const countId = useId();
  const invalidCount = Boolean(errors.rows?.[i]?.value);
  const suggestions = recordedNames(collections, resource.slot);
  const { name, kind, limit } = resource;

  function balance() {
    if (resource.shared?.includedInHost) return null;
    if (resource.ordinaryChannels ?? resource.combined ?? resource.shared)
      return <PoolBalance resource={resource} form={form} rested={rested} />;
    if (limit === undefined || !validCount(value)) return null;
    return (
      <span
        className={value > limit ? 'text-amber-300' : 'text-muted-foreground'}
      >
        {' '}
        · {dailyBalance(limit - value, limit)}
      </span>
    );
  }

  function counterNotes() {
    const { instruction, shared, inactiveExtra } = resource;
    return (
      <>
        {instruction && (
          <p className="text-muted-foreground text-xs">{instruction}</p>
        )}
        {shared && !shared.includedInHost && (
          <p className="text-muted-foreground text-xs">
            Only spending recorded as extras reduces this pool.
          </p>
        )}
        {!rested && inactiveExtra && (
          <p className="text-muted-foreground text-xs">
            {spentCount(inactiveExtra.value, inactiveExtra.unit)} spent. The
            extra counter is inactive. Excluded from this allowance.
          </p>
        )}
      </>
    );
  }

  function labelField() {
    if (!['effect', 'prepared', 'atWill'].includes(kind)) return null;
    return (
      <>
        {' '}
        <Input
          aria-label={name}
          data-sheet-entry={kind === 'effect' ? undefined : true}
          list={suggestions.length ? suggestionsId : undefined}
          placeholder={
            kind === 'effect' ? 'Effect and target' : 'Prepared spell'
          }
          maxLength={160}
          {...register(`rows.${i}.label`)}
        />
        {suggestions.length > 0 && (
          <datalist id={suggestionsId}>
            {suggestions.map((name) => (
              <option value={name} key={name} />
            ))}
          </datalist>
        )}
      </>
    );
  }
  function countControl() {
    const isDaily = kind === 'daily';
    const label = isDaily ? 'spent' : kind === 'stock' ? 'remaining' : 'rounds';
    return kind === 'prepared' ? (
      <Button
        type="button"
        variant="outline"
        className="w-full self-end sm:w-40"
        aria-pressed={value > 0}
        aria-label={`${name} spent`}
        onClick={() => change(i, value ? 0 : 1)}
      >
        {value ? 'Spent · restore' : 'Mark spent'}
      </Button>
    ) : kind === 'atWill' ? null : (
      <div className="grid grid-cols-[auto_5rem_auto] items-center gap-x-1">
        <label
          htmlFor={countId}
          className="text-muted-foreground col-start-2 text-center text-xs"
        >
          {label}
        </label>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="col-start-1 max-md:size-11"
          aria-label={'Decrease ' + name}
          disabled={value <= 0}
          onClick={() => change(i, value - 1)}
        >
          −
        </Button>
        <Input
          id={countId}
          type="number"
          aria-label={name + ' ' + label}
          className="px-1 text-center font-mono aria-invalid:scroll-mb-16"
          aria-invalid={invalidCount}
          aria-describedby={invalidCount ? errorId : undefined}
          {...register(`rows.${i}.value`, { valueAsNumber: true })}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="max-md:size-11"
          aria-label={'Increase ' + name}
          disabled={value >= 9999}
          onClick={() => change(i, value + 1)}
        >
          +
        </Button>
        {invalidCount && (
          <span
            id={errorId}
            role="alert"
            className="col-span-full text-xs text-amber-300"
          >
            Whole number, 0–9999.
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="border-foreground/10 flex flex-wrap items-center gap-2 border-t pt-2">
      <div className="min-w-0 flex-1 basis-44 wrap-anywhere">
        {name}
        {balance()}
        {counterNotes()}
        {labelField()}
      </div>
      {countControl()}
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

      {kind === 'effect' && value === 0 ? (
        <span className="text-muted-foreground text-xs">Ongoing</span>
      ) : null}
    </div>
  );
}
function recordedNames(
  collections: Tracking['collections'],
  slot: Resource['slot'],
) {
  if (!slot) return [];
  const spells =
    collections.find((c) => c.classEntryId === slot.castingId)?.spells ?? [];
  return [
    ...new Set(
      spells
        .filter((s) => s.spellLevel === slot.level && !s.offList && !s.twoSlots)
        .map((s) => s.name),
    ),
  ].sort();
}
