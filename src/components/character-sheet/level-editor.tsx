'use client';
import { useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { abilityLabels, type FavoredClassBonus } from '~/lib/character-sheet';
import {
  favoredClassReward,
  favoredClassRewardChoiceName,
} from '~/lib/character-sheet-favored-class-rewards';
import type {
  SheetWarningView,
  useCharacterSheet,
} from './use-character-sheet';
import type {
  useClassLevelChoicesForm,
  useClassLevelForm,
} from './use-sheet-forms';

type Level = NonNullable<
  ReturnType<typeof useCharacterSheet>['sheet']
>['levels'][number];

function bonusLabel(bonus: FavoredClassBonus | null | undefined) {
  switch (bonus?.choice) {
    case 'hp':
      return '+1 HP';
    case 'skill':
      return '+1 rank';
    case 'alt':
      return bonus.note;
    case 'reward': {
      const reward = favoredClassReward(bonus.reward);
      return reward
        ? favoredClassRewardChoiceName(reward, bonus.target)
        : 'Unlisted reward';
    }
    default:
      return null;
  }
}

function editStatus(
  editor:
    | ReturnType<typeof useClassLevelForm>
    | ReturnType<typeof useClassLevelChoicesForm>,
) {
  const dirty = editor.form.formState.isDirty;
  if (editor.status.kind === 'error') return 'Save failed';
  if (editor.status.kind === 'saving') return 'Saving…';
  if (dirty) return 'Unsaved edits';
  if (editor.hasRemoteChange) return 'Updated by another player';
  return null;
}

// Collapsing keeps drafts, errors and warning links mounted.
// Show saved choices when collapsed and the fields themselves when open.
export function LevelEditor({
  compact,
  state,
  classLabel,
  choices,
  hitPoints,
  warnings,
  children,
}: {
  compact: boolean;
  state: Level['state'];
  classLabel: string | null;
  choices: ReturnType<typeof useClassLevelChoicesForm>;
  hitPoints: ReturnType<typeof useClassLevelForm>;
  warnings: SheetWarningView[];
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(!state.classEntryId);
  const hpStatus = editStatus(hitPoints);
  const choiceStatus = editStatus(choices);
  if (!compact) return children;
  const status =
    hpStatus ??
    choiceStatus ??
    (warnings.some((w) => !w.accepted) ? 'Review' : null);
  const bonus = bonusLabel(state.favoredClassBonus);
  const ability = state.abilityIncrease;
  return (
    <details
      className="group/level col-span-full min-w-0"
      open={expanded}
      // Warning links and level-up also open the native disclosure.
      onToggle={(event) => {
        setExpanded(event.currentTarget.open);
      }}
    >
      <summary
        onClick={(event) => {
          // A resize can unmount the disclosure before its queued toggle event.
          event.preventDefault();
          setExpanded(!expanded);
        }}
        className="border-foreground/30 bg-field hover:border-foreground/60 flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 border px-2 py-1 font-mono text-sm group-open/level:border-transparent group-open/level:bg-transparent"
      >
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 group-open/level:hidden">
          <span className="border-foreground/30 border-r pr-2 wrap-anywhere">
            {classLabel ?? 'Choose class'}
          </span>
          <span className="whitespace-nowrap">{state.hpGained ?? '—'} HP</span>
          {bonus ? <span className="wrap-anywhere">{bonus}</span> : null}
          {ability ? (
            <span className="whitespace-nowrap">
              +1 {abilityLabels[ability].slice(0, 3).toUpperCase()}
            </span>
          ) : null}
          {status ? <span className="text-amber-300">{status}</span> : null}
        </span>
        <span className="text-muted-foreground ml-auto flex shrink-0 items-center gap-1">
          <span className="group-open/level:hidden">Edit</span>
          <span className="hidden group-open/level:inline">
            Close level editor
          </span>
          <ChevronRight
            className="size-4 group-open/level:rotate-90"
            aria-hidden
          />
        </span>
      </summary>
      <div className="mt-2 grid grid-cols-2 items-start gap-2 sm:grid-cols-4">
        {children}
      </div>
    </details>
  );
}
