'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useMaintenanceReasonId } from '~/components/campaign-shell/maintenance-reason';
import { useInitialMigrationMaintenance } from '~/components/use-initial-migration-maintenance';
import { cn } from '~/lib/utils';
import { ChoiceSelect } from './choice-select';
import type { PoolPickFeatureView } from './pool-picks-view-model';
import { SelectionDescription } from './selection-description';
import { fieldLabel, RemoteNotice, SaveFeedback } from './sheet-parts';
import type { useCharacterSheetPoolPicks } from './use-character-sheet-pool-picks';

export type PoolPickWrites = Pick<
  ReturnType<typeof useCharacterSheetPoolPicks>,
  'choose' | 'statusFor' | 'hasRemoteChange' | 'dismissRemoteChange'
>;

const slotAttribute = 'data-pool-pick-slot';

/**
 * Focuses the select of this slot if it is still there and can take focus,
 * else the feature's first select that can, else the feature itself. A
 * select's trigger is a button, disabled while it saves or under maintenance.
 */
function focusHome(feature: HTMLElement, key: string | null) {
  const triggers = Array.from(
    feature.querySelectorAll<HTMLElement>(`[${slotAttribute}]`),
  ).flatMap((slot) => {
    const trigger = slot.querySelector<HTMLElement>('[role="combobox"]');
    return trigger && !trigger.matches(':disabled')
      ? [{ key: slot.getAttribute(slotAttribute), trigger }]
      : [];
  });
  const home = triggers.find((each) => each.key === key) ?? triggers.at(0);
  (home?.trigger ?? feature).focus();
}

/**
 * pool-pick-screen: a class feature's pool picks under its Class features
 * row: one select per slot of the view model, the chosen option's
 * description beneath it, a pick at a level not reached dimmed and removal
 * only with its line, a pick without a level removal only with its line and
 * dimmed when it does not count or its class has no level left, the first
 * level not reached as one line, and the feature's remote-change notice. The
 * labels, options and lines are the view model's. Each select's Saving… and
 * Saved. keep a line of their own, so the player's own save moves nothing; a
 * refusal takes the lines it needs. The notice has a kept row: in a plain
 * Grant's row it moves nothing; in a kept Grant's row on a phone it outgrows
 * the row while it shows. A select is disabled while it saves and under
 * maintenance. When its save ends and focus was lost, focus returns to that
 * select if it can take focus, else to the feature's first select that can,
 * else to the feature itself, a group named by the feature.
 * A removal whose select the sheet dropped before its save ended still says
 * Saved., inside the kept notice row: with no remote notice showing it moves
 * nothing; beside a remote notice the row may grow while it shows.
 */
export function PoolPickChoices({
  feature,
  writes,
  className,
}: {
  feature: PoolPickFeatureView;
  writes: PoolPickWrites;
  className?: string;
}) {
  const maintenance = useInitialMigrationMaintenance();
  const reasonId = useMaintenanceReasonId(maintenance);
  const baseId = useId();
  const container = useRef<HTMLDivElement>(null);
  const [operatedKey, setOperatedKey] = useState<string | null>(null);
  const operatedStatus =
    operatedKey === null ? null : writes.statusFor(operatedKey).kind;
  // The sheet can drop the operated select before its save ends (a removed
  // pick at a level no longer reached); its status then shows in the kept
  // notice row.
  const goneStatus =
    operatedKey !== null &&
    !feature.slots.some(({ key }) => key === operatedKey)
      ? writes.statusFor(operatedKey)
      : ({ kind: 'idle' } as const);
  // Radix returns focus to the trigger as it closes, while the save has
  // already disabled it, so focus can end on the page: once the save ends,
  // it goes back to the select that was operated, else the feature's first,
  // else the feature itself, so it never stays on the page.
  useEffect(() => {
    if (operatedStatus !== 'saved' && operatedStatus !== 'error') return;
    const active = document.activeElement;
    if (active !== null && active !== document.body) return;
    if (container.current) focusHome(container.current, operatedKey);
  }, [operatedKey, operatedStatus]);
  return (
    <div
      ref={container}
      role="group"
      aria-label={feature.name}
      tabIndex={-1}
      className={cn('flex flex-col gap-2 outline-none', className)}
    >
      {feature.slots.map((slot, index) => {
        const status = writes.statusFor(slot.key);
        const notReachedId = `${baseId}-not-reached-${index}`;
        const describedBy = [
          reasonId,
          slot.notReachedText ? notReachedId : null,
        ].filter(Boolean);
        return (
          <div
            key={slot.key}
            {...{ [slotAttribute]: slot.key }}
            className="flex min-w-0 flex-col gap-0.5"
          >
            <span aria-hidden className={fieldLabel}>
              {slot.label}
            </span>
            <ChoiceSelect
              label={slot.label}
              value={slot.value}
              options={slot.options.map(({ value, label, disabled }) => ({
                value,
                label,
                ...(disabled ? { disabled: true } : {}),
              }))}
              emptyLabel={slot.emptyLabel}
              isMissing={slot.missing}
              isDim={slot.dimmed}
              isDimWhenFilled
              disabled={status.kind === 'saving' || maintenance.readOnly}
              describedBy={
                describedBy.length ? describedBy.join(' ') : undefined
              }
              className="min-h-11 md:min-h-8 md:max-w-sm"
              onValueChange={(value) => {
                setOperatedKey(slot.key);
                void writes.choose(slot.key, value);
              }}
            />
            {slot.pick ? (
              <SelectionDescription text={slot.pick.description} />
            ) : null}
            {slot.notReachedText ? (
              <p id={notReachedId} className="text-muted-foreground text-xs">
                {slot.notReachedText}
              </p>
            ) : null}
            {/*
             * A line kept for Saving… and Saved.; a refusal takes the lines
             * it needs.
             */}
            <div className="min-h-4">
              <SaveFeedback
                status={status}
                savedText="Saved."
                savingText="Saving…"
                shouldHideWhenIdle
              />
            </div>
          </div>
        );
      })}
      {feature.nextLevelText ? (
        <p className="text-muted-foreground text-xs">{feature.nextLevelText}</p>
      ) : null}
      {/*
       * A row kept for the notice and its Dismiss, and for a dropped select's
       * line: at least 72px on a phone, 36px from 768px. The summary above
       * says when it grows.
       */}
      <div data-testid="pool-pick-notice-row" className="min-h-16 md:min-h-8">
        <SaveFeedback
          status={goneStatus}
          savedText="Saved."
          savingText="Saving…"
          shouldHideWhenIdle
        />
        <RemoteNotice
          isShown={writes.hasRemoteChange(feature.entryId)}
          message="Updated by another player."
          subject={feature.name}
          onDismiss={() => writes.dismissRemoteChange(feature.entryId)}
        />
      </div>
    </div>
  );
}
