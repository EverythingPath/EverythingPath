'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheck, CirclePlus } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { cn } from '~/lib/utils';
import { nextName, previewLevel, type CurrentClass } from './level-comparison';
import { LevelComparisonTable } from './level-comparison-table';
import { numberField } from './numeric-form-fields';
import { action, SaveFeedback } from './sheet-parts';
import type {
  CharacterSheetSnapshot,
  useCharacterSheet,
} from './use-character-sheet';

export type LevelOptionsProps = {
  snapshot: CharacterSheetSnapshot;
  classes: CurrentClass[];
  levels: ReturnType<typeof useCharacterSheet>['levels'];
};
type ClassId = CurrentClass['classEntryId'];
const hpSchema = z.object({ hp: numberField('Hit points', true) });

function rollWarning(raw: string, selected: CurrentClass | undefined) {
  if (!selected || !raw) return '';
  const roll = Number(raw);
  if (!Number.isFinite(roll)) return 'Hit points must be a number';
  if (Number.isInteger(roll) && roll > 0 && roll <= selected.hitDie) return '';
  return (
    'Outside 1–' +
    selected.hitDie +
    '. Check the roll or keep it as an exception.'
  );
}

function useComparisonPair(
  snapshot: CharacterSheetSnapshot,
  classes: CurrentClass[],
) {
  const [pair, setPair] = useState<ClassId[]>(() =>
    classes.length <= 2 ? classes.map((c) => c.classEntryId) : [],
  );
  const [replacement, setReplacement] = useState<CurrentClass>();
  const [chosen, setChosen] = useState<ClassId>();
  const options = useMemo(
    () => classes.map((path) => previewLevel(snapshot, path)),
    [snapshot, classes],
  );
  const columns = pair.flatMap((id) =>
    options.filter((option) => option.path.classEntryId === id),
  );
  const selected = replacement
    ? undefined
    : columns.find(({ path }) => path.classEntryId === chosen)?.path;
  const showPreview = columns.length > 0 && !replacement;
  const list = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  function update(ids: ClassId[]) {
    setReplacement(undefined);
    setPair(ids);
    if (chosen && !ids.includes(chosen)) setChosen(undefined);
    if (ids.length === 2)
      requestAnimationFrame(() => {
        panel.current?.focus({ preventScroll: true });
        if (scroller.current && panel.current)
          scroller.current.scrollTop = panel.current.offsetTop;
      });
  }
  function toggle(path: CurrentClass) {
    const key = path.classEntryId;
    if (pair.includes(key)) update(pair.filter((k) => k !== key));
    else if (pair.length === 2) {
      setReplacement(path);
      requestAnimationFrame(() =>
        list.current?.querySelector('button')?.focus(),
      );
    } else update([...pair, key]);
  }
  function showList() {
    setReplacement(undefined);
    requestAnimationFrame(() => {
      if (scroller.current) scroller.current.scrollTop = 0;
      list.current?.querySelector('button')?.focus({ preventScroll: true });
    });
  }
  return {
    options,
    columns,
    selected,
    showPreview,
    pair,
    replacement,
    chosen,
    setChosen,
    update,
    toggle,
    showList,
    list,
    panel,
    scroller,
  };
}

export function LevelOptions({ snapshot, classes, levels }: LevelOptionsProps) {
  const selection = useComparisonPair(snapshot, classes);
  const { options, columns, selected, showPreview, pair, replacement, chosen } =
    selection;
  const id = useId();
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm({ resolver: zodResolver(hpSchema), defaultValues: { hp: '' } });
  const hp = watch('hp').trim();
  const busy = levels.status.kind === 'saving';
  const message = errors.hp?.message ?? rollWarning(hp, selected);
  return (
    <>
      <div
        ref={selection.scroller}
        className={cn(
          'relative min-h-0 overflow-y-auto overscroll-contain px-3 py-2 sm:px-5',
          classes.length > 2 &&
            showPreview &&
            'lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start lg:gap-6',
        )}
      >
        {classes.length > 2 && (
          <div
            ref={selection.list}
            tabIndex={-1}
            className="mb-2 space-y-1 outline-none lg:sticky lg:top-0"
          >
            <p className="flex justify-between gap-2 text-sm font-medium">
              Current classes{' '}
              <span className="text-muted-foreground text-xs" role="status">
                {columns.length} of 2 selected
              </span>
            </p>
            {replacement ? (
              <div
                className="grid gap-1"
                role="group"
                aria-label="Change comparison"
              >
                <p className="text-sm">
                  Compare with {replacement.name}? Choose which class to keep.
                </p>
                {columns.map(({ path }) => (
                  <Button
                    type="button"
                    variant="outline"
                    key={path.classEntryId}
                    className={action}
                    onClick={() =>
                      selection.update([
                        path.classEntryId,
                        replacement.classEntryId,
                      ])
                    }
                  >
                    Keep {path.name}
                  </Button>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  className={action}
                  onClick={selection.showList}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              options.map(({ path, highlight }) => {
                const included = pair.includes(path.classEntryId);
                const Icon = included ? CircleCheck : CirclePlus;
                return (
                  <Button
                    type="button"
                    key={path.classEntryId}
                    variant="outline"
                    aria-pressed={included}
                    onClick={() => selection.toggle(path)}
                    className="hover:bg-muted hover:text-foreground h-auto min-h-11 w-full justify-start text-left whitespace-normal aria-pressed:border-sky-300 aria-pressed:bg-sky-300/10"
                  >
                    <span className="flex-1 wrap-anywhere">
                      {path.name}
                      <span className="text-muted-foreground mt-0.5 block text-xs font-normal">
                        {highlight}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono">
                      {path.level} → {path.level + 1}
                    </span>
                    <Icon aria-hidden />
                  </Button>
                );
              })
            )}
          </div>
        )}
        {showPreview && (
          <div ref={selection.panel} tabIndex={-1} className="outline-none">
            {classes.length > 2 && (
              <Button
                type="button"
                variant="link"
                className="min-h-11 px-0 text-sky-300 lg:hidden"
                onClick={selection.showList}
              >
                Change classes
              </Button>
            )}
            <LevelComparisonTable
              columns={columns}
              snapshot={snapshot}
              chosen={chosen}
              choose={selection.setChosen}
            />
          </div>
        )}
      </div>
      {selected && (
        <form
          noValidate
          onSubmit={handleSubmit(({ hp }) => {
            if (!busy)
              void levels.add(
                selected.classEntryId,
                hp.trim() ? Number(hp) : undefined,
              );
          })}
          className="border-foreground/20 bg-card shrink-0 space-y-1 border-t px-3 py-2 sm:px-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor={id} className="text-sm">
              HP roll · d{selected.hitDie}
              <span className="text-muted-foreground block text-xs">
                Optional · die only
              </span>
            </label>
            <Input
              id={id}
              {...register('hp')}
              disabled={busy}
              inputMode="decimal"
              autoComplete="off"
              className="h-11 w-16 text-center"
              aria-invalid={Boolean(errors.hp)}
              aria-describedby={id + '-note'}
            />
            <Button
              type="submit"
              className="h-auto min-h-11 max-w-full whitespace-normal max-[460px]:w-full"
              disabled={busy}
            >
              Add {nextName(selected)}
            </Button>
          </div>
          <p
            className="text-xs text-amber-300 empty:hidden"
            id={id + '-note'}
            role="status"
          >
            {message}
          </p>
          <SaveFeedback
            status={levels.status}
            savedText=""
            savingText="Adding level…"
            shouldHideWhenIdle
          />
        </form>
      )}
    </>
  );
}
