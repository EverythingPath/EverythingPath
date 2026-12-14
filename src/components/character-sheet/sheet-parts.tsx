'use client';
import { X } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Button } from '~/components/ui/button';
import { cn } from '~/lib/utils';
import type { SaveStatus } from './save-status';

// The living sheet's shared idioms (approved prototype, #208): ruled block
// headings, the small mono field labels, chips, and the blue outline on a
// choice the sheet still needs.

export const blockHeading =
  'text-muted-foreground font-sans text-xs tracking-[0.15em] uppercase';
export const fieldLabel =
  'text-muted-foreground font-mono text-[11px] tracking-wide uppercase';
export const chip =
  'border-foreground/40 inline-flex items-center border px-1.5 py-0.5 font-mono text-xs leading-tight';
export const missingChoice = 'ring-2 ring-sky-400/80';
/** Touch-sized on the phone, compact from 768px. */
export const action = 'min-h-11 md:min-h-9';
/** Match the input or class picker on the same line. */
export const fieldAction = 'h-11 md:h-8';

/** The adjacent Equipment and Attacks blocks share the same button columns. */
export const addActions = '@container grid w-full grid-cols-2 gap-1.5';
export const addAction =
  'h-auto min-h-11 min-w-0 justify-start gap-1 rounded-none py-1 text-left text-xs whitespace-normal only:col-span-full has-[>svg]:px-2 md:min-h-9';

export function Block({
  anchor,
  title,
  aside,
  children,
  className,
}: {
  anchor?: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section
      id={anchor}
      tabIndex={anchor ? -1 : undefined}
      aria-labelledby={id}
      className={cn('border-foreground/20 bg-card border p-3', className)}
    >
      <header className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={id} className={blockHeading}>
          {title}
        </h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

/**
 * Saved text politely; a failure as an alert, verbatim, beside its editor.
 *
 * The status region stays mounted while idle: screen readers may skip a live
 * region that is inserted together with its text. `shouldHideWhenIdle` only
 * takes the empty region out of the layout (sr-only), never out of the tree.
 */
export function SaveFeedback({
  status,
  savedText,
  savingText,
  shouldHideWhenIdle = false,
}: {
  status: SaveStatus;
  savedText: string;
  savingText?: string;
  shouldHideWhenIdle?: boolean;
}) {
  const statusText =
    status.kind === 'saved'
      ? savedText
      : status.kind === 'saving'
        ? savingText
        : null;
  return (
    <>
      <p
        role="status"
        className={cn(
          'text-muted-foreground text-xs',
          shouldHideWhenIdle && !statusText && 'sr-only',
        )}
      >
        {statusText}
      </p>
      {status.kind === 'error' ? (
        <p
          role="alert"
          className="text-destructive w-full text-xs [overflow-wrap:anywhere]"
        >
          {status.message}
        </p>
      ) : null}
    </>
  );
}

/** Another player's change, beside what it touched, until dismissed. */
export function RemoteNotice({
  isShown,
  message,
  subject,
  onDismiss,
}: {
  isShown: boolean;
  message: string;
  /** Names the dismiss button: "Dismiss <subject> update". */
  subject: string;
  onDismiss: () => void;
}) {
  if (!isShown) return null;
  return (
    <p
      role="status"
      className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 text-xs text-sky-300"
    >
      <span>{message}</span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-7 px-1.5 text-xs md:h-6"
        onClick={onDismiss}
      >
        <X aria-hidden className="size-3.5" />
        Dismiss <span className="sr-only">{subject} update</span>
      </Button>
    </p>
  );
}

/** The word a view shows where it cannot state a value. */
export const unresolvedValue = 'Unresolved';
export const isUnresolvedValue = (value: string) => value === unresolvedValue;
/** A small muted line beneath a value. */
export const noteText =
  'text-muted-foreground text-xs [overflow-wrap:anywhere]';

/**
 * One value as a summary cell in a grid of statistics: a group named by its
 * label, optionally described, holding the value and the lines beneath it.
 */
export function StatisticCell({
  label,
  describedBy,
  children,
}: {
  label: string;
  describedBy?: string;
  children: ReactNode;
}) {
  const labelId = useId();
  return (
    <li className="min-w-0">
      <div
        role="group"
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        className="border-foreground/15 flex h-full min-w-0 flex-col gap-1 border p-2"
      >
        <span
          id={labelId}
          className={cn(fieldLabel, '[overflow-wrap:anywhere]')}
        >
          {label}
        </span>
        {children}
      </div>
    </li>
  );
}

/** A cell's number; Unresolved is muted and small, never a number. */
export function StatisticValue({
  value,
  size = 'text-xl',
}: {
  value: string;
  size?: string;
}) {
  return (
    <span
      className={cn(
        'font-mono leading-none',
        isUnresolvedValue(value) ? 'text-muted-foreground text-sm' : size,
      )}
    >
      {value}
    </span>
  );
}

export function formatModifier(modifier: number) {
  return modifier >= 0 ? `+${modifier}` : String(modifier);
}

/** A linked warning or entry can live inside a collapsed identity editor. */
export function revealSheetTarget(
  target: HTMLElement,
  focus?: HTMLElement,
  block: ScrollLogicalPosition = 'nearest',
) {
  if (target.closest('[data-sheet-area][hidden]')) {
    target.dispatchEvent(
      new CustomEvent('reveal-sheet-target', { bubbles: true, detail: focus }),
    );
    return;
  }
  let parent = target.closest('details');
  while (parent) {
    parent.open = true;
    parent = parent.parentElement?.closest('details') ?? null;
  }
  if (focus) {
    if (!focus.matches('a,button,input,select,textarea,summary,[tabindex]'))
      focus.tabIndex = -1;
    focus.focus({ preventScroll: true });
  }
  target.scrollIntoView?.({
    block,
    behavior: block === 'start' ? 'instant' : getScrollBehavior(),
  });
}

/** Honour reduced motion when scrolling to a sheet control. */
export function getScrollBehavior(): ScrollBehavior {
  const shouldReduceMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return shouldReduceMotion ? 'auto' : 'smooth';
}
