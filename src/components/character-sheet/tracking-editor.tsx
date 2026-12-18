'use client';
import { flushSync } from 'react-dom';
import { usePendingEdit } from '../campaign-shell/pending-edits';
import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { z } from 'zod';
import { useFieldArray, useForm } from 'react-hook-form';
import { MaintenanceReason } from '~/components/campaign-shell/maintenance-reason';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { useInitialMigrationMaintenance } from '~/components/use-initial-migration-maintenance';
import { playStateSchema, type PlayState } from '~/lib/sheet-play';
import { classifyWriteFailure } from '~/lib/write-outcome';
import {
  spentCount,
  playForm,
  restoresDaily,
  saveValues,
} from './play-resources';
import type { Tracking } from './daily-tracking';
import { TrackingRow } from './tracking-row';
// The storage limit applies to changed records, not empty slots.
const editorSchema = z.object({
  ...playStateSchema.shape,
  rows: playStateSchema.shape.rows.element.array(),
});

const spendingReasons = {
  inactiveChannel:
    'spent on an inactive entry. Excluded from the current allowance.',
  inactive:
    'spent. The extra counter is inactive. Excluded from current allowances.',
  omitted: 'spent. Counters omitted at the 300-resource limit.',
  unresolved: 'spent. The daily allowance is unresolved.',
};

function trackingWarnings(current: Tracking, rested: boolean) {
  return (
    <>
      {current.truncated ? (
        <p className="text-amber-300">
          Only the first 300 trackable resources are shown. Check unusually high
          scores or duplicate sources.
        </p>
      ) : null}
      {!rested &&
        current.notices.map(({ key, name, unit, spent, reason }) => (
          <p key={key} className="text-muted-foreground text-xs">
            {name} · {spentCount(spent, unit)} {spendingReasons[reason]}
          </p>
        ))}
    </>
  );
}

export function TrackingEditor({
  current,
  reveal,
  dirty,
  changed,
  companion,
  begin,
  discard,
  save,
}: {
  current: Tracking;
  reveal: () => void;
  dirty: boolean;
  changed: boolean;
  companion: boolean;
  begin: () => void;
  discard: () => void;
  save: (data: PlayState) => Promise<void>;
}) {
  const maintenance = useInitialMigrationMaintenance();
  const reason = useId();
  const [rested, setRested] = useState(false);
  const [error, setError] = useState('');
  const { resources, saved } = current;
  const form = useForm<PlayState>({
    defaultValues: playForm(resources, saved),
    resolver: zodResolver(editorSchema),
  });
  const {
    control,
    register,
    formState: { errors, isSubmitting },
    setValue,
  } = form;
  const { fields, append, remove } = useFieldArray({ control, name: 'rows' });

  const setCount = (index: number, value: number) => {
    setValue(`rows.${index}.value`, value, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };
  function change(index: number, value: number) {
    begin();
    setCount(index, value);
  }
  function resetDaily() {
    begin();
    setRested(true);
    resources.forEach((resource, i) => {
      if (restoresDaily(resource)) setCount(i, 0);
    });
  }
  async function submit(data: PlayState) {
    setError('');
    const values = saveValues(data, saved, rested);
    if (!playStateSchema.safeParse(values).success) {
      setError('Keep up to 300 records. Remove unused effects.');
      return;
    }
    try {
      await save(values);
    } catch (cause) {
      const failure = classifyWriteFailure(cause);
      setError(
        failure.kind === 'unknown'
          ? 'Save unconfirmed. Check the latest values before trying again.'
          : (failure.message ?? 'Save refused.'),
      );
    }
  }
  const saveChanges = form.handleSubmit(submit, () =>
    setError('Check the highlighted counts and names.'),
  );
  useTrackingDraft({
    dirty,
    isSubmitting,
    readOnly: maintenance.readOnly,
    changed,
    saveChanges: () => {
      // Save and leave can submit a collapsed draft. Make invalid fields
      // reachable before validation tries to focus them.
      flushSync(reveal);
      return saveChanges();
    },
  });
  return (
    <form
      aria-label="Track daily use"
      aria-busy={isSubmitting}
      noValidate
      onChangeCapture={begin}
      onSubmit={saveChanges}
    >
      <MaintenanceReason notice={maintenance} id={reason} />
      <fieldset
        disabled={maintenance.readOnly || isSubmitting}
        aria-describedby={maintenance.readOnly ? reason : undefined}
        className="min-w-0 space-y-2 text-sm max-md:[&_button]:min-h-11 max-md:[&_input]:min-h-11"
      >
        {trackingWarnings(current, rested)}
        {companion ? (
          <label className="block">
            Paper Hit Dice
            <Input
              type="number"
              className="w-24"
              {...register('paperHitDice', {
                setValueAs: (raw: string) =>
                  raw === '' || raw === undefined ? undefined : Number(raw),
              })}
            />
            {errors.paperHitDice ? (
              <span role="alert">Use a whole number from 0 to 9999.</span>
            ) : null}
          </label>
        ) : null}
        <p className="text-muted-foreground text-xs">
          Prepare spells from Spells or enter them here. Record domain and other
          special slots here. Names do not grant spell access. Count items or
          charges remaining. Add an effect to track its target and remaining
          rounds. Use 0 for an ongoing effect and remove it when it ends.
        </p>
        <div className="grid max-h-[50dvh] grid-cols-1 gap-x-4 gap-y-2 overflow-y-auto p-1 lg:grid-cols-2">
          {fields.map((field, i) => {
            const resource = resources[i] ?? {
              key: field.key,
              kind: 'effect' as const,
              name: 'Effect ' + (i - resources.length + 1),
            };
            return (
              <TrackingRow
                key={field.id}
                resource={resource}
                rested={rested}
                collections={current.collections}
                form={form}
                i={i}
                change={change}
                remove={() => {
                  begin();
                  remove(i);
                }}
              />
            );
          })}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              begin();
              append({
                key: 'effect:' + crypto.randomUUID(),
                label: '',
                value: 1,
              });
            }}
          >
            Add effect
          </Button>
          {current.canRest ? (
            <Button
              data-restore
              type="button"
              variant="outline"
              onClick={resetDaily}
            >
              Restore daily uses
            </Button>
          ) : null}
        </div>
        {changed ? (
          <p role="alert">
            Tracking changed elsewhere. Keep a copy of your edits before loading
            the latest values.
          </p>
        ) : null}
        {error ? <p role="alert">{error}</p> : null}
        <div className="bg-card sticky bottom-0 flex flex-wrap gap-2 py-1">
          <Button type="submit" disabled={changed}>
            Save tracking
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              form.reset();
              setRested(false);
              setError('');
              discard();
            }}
          >
            {changed ? 'Load latest values' : 'Discard edits'}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
function useTrackingDraft({
  dirty,
  isSubmitting,
  readOnly,
  changed,
  saveChanges,
}: {
  dirty: boolean;
  isSubmitting: boolean;
  readOnly: boolean;
  changed: boolean;
  saveChanges: () => Promise<void>;
}) {
  usePendingEdit(
    dirty || isSubmitting,
    'daily tracking',
    readOnly || changed || isSubmitting ? undefined : saveChanges,
  );
}
