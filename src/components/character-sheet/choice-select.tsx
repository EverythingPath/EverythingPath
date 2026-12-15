'use client';
import type { ReactNode } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select';
import { cn } from '~/lib/utils';
import { missingChoice } from './sheet-parts';

// The empty choice has to be an item of its own: a Select item cannot carry
// the empty string that the forms use for "nothing chosen".
const noChoice = 'none';

/**
 * `disabled`: a saved value that is no longer a choice, shown as the current
 * value and not offered (a stale saved favored-class reward).
 */
export type ChoiceOption = { value: string; label: string; disabled?: true };

/** The empty choice dims with `isDim`; a chosen value also with `isDimWhenFilled`. */
function isDimmed({
  value,
  isDim,
  isDimWhenFilled = false,
}: {
  value: string;
  isDim: boolean;
  isDimWhenFilled?: boolean;
}) {
  return isDim && (value === '' || isDimWhenFilled);
}

/**
 * A compact chooser for one of a row's choices (approved prototype's pick
 * field): the empty choice is an option like any other so every choice can
 * be cleared, a missing choice wears the sheet's blue outline, and a choice
 * the rules do not expect here is dimmed until it is made (with
 * `isDimWhenFilled`, also once made: a pick that does not count).
 */
export function ChoiceSelect({
  label,
  value,
  options,
  emptyLabel,
  isMissing = false,
  isDim = false,
  isDimWhenFilled,
  disabled = false,
  describedBy,
  className,
  onValueChange,
  renderTrigger = (trigger) => trigger,
}: {
  label: string;
  value: string;
  options: readonly ChoiceOption[];
  emptyLabel: string;
  isMissing?: boolean;
  isDim?: boolean;
  /** With `isDim`, a chosen value is dimmed too, not only the empty choice. */
  isDimWhenFilled?: boolean;
  disabled?: boolean;
  /** Ids of the text that describes the choice: its help, its missing prompt. */
  describedBy?: string;
  className?: string;
  onValueChange: (value: string) => void;
  /** Wraps the trigger, for a form's control slot. */
  renderTrigger?: (trigger: ReactNode) => ReactNode;
}) {
  return (
    <Select
      value={value === '' ? noChoice : value}
      disabled={disabled}
      onValueChange={(next) => onValueChange(next === noChoice ? '' : next)}
    >
      {renderTrigger(
        <SelectTrigger
          aria-label={label}
          title={options.find((option) => option.value === value)?.label}
          aria-describedby={describedBy}
          className={cn(
            'w-full rounded-none font-mono text-sm data-[size=default]:h-11 md:py-1 md:data-[size=default]:h-8',
            isMissing && missingChoice,
            isDimmed({ value, isDim, isDimWhenFilled }) &&
              'text-muted-foreground',
            className,
          )}
        >
          <SelectValue />
        </SelectTrigger>,
      )}
      <SelectContent>
        <SelectItem value={noChoice}>{emptyLabel}</SelectItem>
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            disabled={option.disabled}
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
