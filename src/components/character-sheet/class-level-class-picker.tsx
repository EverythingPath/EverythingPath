'use client';
import type { Id } from '@convex/_generated/dataModel';
import { Input } from '~/components/ui/input';
import { ChevronDown, TriangleAlert } from 'lucide-react';
import {
  Fragment,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { useMaintenanceReasonId } from '~/components/campaign-shell/maintenance-reason';
import { useInitialMigrationMaintenance } from '~/components/use-initial-migration-maintenance';
import { Button } from '~/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '~/components/ui/sheet';
import { useBreakpoint } from '~/components/use-breakpoint';
import { cn } from '~/lib/utils';
import type {
  buildClassChoicesView,
  ClassPanelList,
} from './class-choices-view-model';
import {
  listEntryRequirementGroups,
  PrerequisiteGroups,
} from './prerequisite-groups';
import { PrerequisiteProse } from './prerequisite-status';
import { action, chip, missingChoice } from './sheet-parts';
import { useHomeFocus, useSelfClosingPanel } from './use-home-focus';

type ClassChoicesView = ReturnType<typeof buildClassChoicesView>;
type Choice = Extract<ClassPanelList, { kind: 'ready' }>['choices'][number];
type EntryRequirements = NonNullable<Choice['entryRequirements']>;

/** Two objects with the same fields, each the same value. */
function hasSameFields(kept: object, next: object) {
  const keys = Object.keys(kept);
  return (
    keys.length === Object.keys(next).length &&
    keys.every(
      (key) =>
        Object.hasOwn(next, key) &&
        Object.is(Reflect.get(kept, key), Reflect.get(next, key)),
    )
  );
}

/**
 * The hook's choice state, kept while it says the same: the hook gives a
 * new object on every render, so a view memoized on it would be rebuilt
 * each time. This returns one of the hook's own objects, never a copy: the
 * last one kept, while each of its fields is the same value in the new
 * one, whatever fields the state has.
 */
export function useSteadyChoices<State extends object>(choices: State): State {
  const [kept, setKept] = useState(choices);
  const isSame = hasSameFields(kept, choices);
  if (!isSame) setKept(choices);
  return isSame ? kept : choices;
}

// A playing card (approved prototype): it lifts on hover and focus unless
// motion is reduced, and the chosen one is outlined and tinted. The class
// version chooser deals the same cards.
export const cardFrame =
  'bg-card border-foreground/25 hover:border-primary/60 has-[[aria-checked=true]]:border-primary has-[[aria-checked=true]]:bg-primary/15 flex min-w-0 flex-col border-2 transition-transform motion-safe:hover:-translate-y-0.5 motion-safe:has-[:focus-visible]:-translate-y-0.5 motion-reduce:transform-none';
export const cardChoice =
  'focus-visible:ring-ring/50 flex min-h-11 w-full min-w-0 cursor-pointer touch-manipulation flex-col items-start gap-1 px-2.5 py-2 text-left outline-none select-none focus-visible:ring-[3px] focus-visible:ring-inset';

const arrowSteps: Record<string, number> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
};

// Arrows, Home and End move between the cards without choosing one: a
// choice on a Class Level saves, so only Enter, Space or a tap chooses.
export function moveBetweenCards(event: KeyboardEvent<HTMLElement>) {
  const cards = [
    ...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'),
  ];
  if (!(event.target instanceof HTMLElement)) return;
  const index = cards.indexOf(event.target);
  if (index < 0) return;
  const step = arrowSteps[event.key];
  let next: number | null = null;
  if (step !== undefined) next = (index + step + cards.length) % cards.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = cards.length - 1;
  if (next === null) return;
  event.preventDefault();
  cards[next]?.focus();
}

function hasRequirementDetail(requirements: EntryRequirements | null) {
  return (
    requirements !== null &&
    (requirements.prerequisiteText.trim() !== '' ||
      requirements.checks.length > 0 ||
      requirements.currentStatus !== null)
  );
}

/** "Entry requirements met" or "…not met"; nothing while it is unresolved. */
function EntryStatus({ requirements }: { requirements: EntryRequirements }) {
  if (requirements.label === null) return null;
  const isUnmet = requirements.status === 'unmet';
  return (
    <span
      className={cn(
        chip,
        'gap-1',
        isUnmet
          ? 'border-amber-300/60 text-amber-300'
          : 'text-muted-foreground',
      )}
    >
      {isUnmet ? <TriangleAlert aria-hidden className="size-3" /> : null}
      {requirements.label}
    </span>
  );
}

/**
 * One class as a card: its name, hit die, Prestige Class or Unchained
 * marker and entry status, and, behind its own toggle, the requirement's
 * wording and the clauses checked at the level it would be entered. An
 * unmet requirement warns; the card can still be chosen.
 */
function ClassCard({
  name,
  choice,
  requirements,
  isChecked,
  isTabStop,
  homeRef,
  onChoose,
}: {
  name: string;
  choice: Choice | null;
  requirements: EntryRequirements | null;
  isChecked: boolean;
  isTabStop: boolean;
  /** The panel's home element when this is its checked card. */
  homeRef?: Ref<HTMLButtonElement>;
  onChoose: () => void;
}) {
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const hitDie = choice?.hitDie ?? null;
  const isUnchained = choice?.isUnchained ?? false;
  const hasDetail = hasRequirementDetail(requirements);
  const facts = [
    hitDie !== null && {
      key: 'hitDie',
      node: <span className="text-muted-foreground font-mono">d{hitDie}</span>,
    },
    choice?.classKind === 'prestige' && {
      key: 'prestige',
      node: <span className={chip}>Prestige Class</span>,
    },
    isUnchained && {
      key: 'unchained',
      node: <span className={chip}>Unchained</span>,
    },
    requirements?.label && {
      key: 'entry',
      node: <EntryStatus requirements={requirements} />,
    },
    choice?.unavailableReason && {
      key: 'retired',
      node: (
        <span className="text-muted-foreground">
          {choice.unavailableReason}
        </span>
      ),
    },
  ].filter((fact) => typeof fact === 'object' && fact !== null);
  const isUnavailable = Boolean(choice?.unavailableReason);
  return (
    <div className={cardFrame}>
      <button
        ref={homeRef}
        type="button"
        role="radio"
        aria-checked={isChecked}
        aria-labelledby={`${id}-name`}
        aria-describedby={facts.length > 0 ? `${id}-facts` : undefined}
        tabIndex={isTabStop ? 0 : -1}
        disabled={isUnavailable}
        aria-disabled={isUnavailable || undefined}
        className={cn(
          cardChoice,
          isUnavailable && 'cursor-not-allowed opacity-60',
        )}
        onClick={onChoose}
      >
        <span
          id={`${id}-name`}
          className={cn(
            'font-sans text-base leading-tight [overflow-wrap:anywhere]',
            choice === null && 'text-muted-foreground',
          )}
        >
          {name}
        </span>
        <span
          id={`${id}-facts`}
          className="flex min-w-0 flex-wrap items-center gap-1 text-xs"
        >
          {facts.map((fact, index) => (
            // Spaced, so the description reads as separate facts.
            <Fragment key={fact.key}>
              {index > 0 ? ' ' : null}
              {fact.node}
            </Fragment>
          ))}
        </span>
      </button>
      {requirements && hasDetail ? (
        <>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={isOpen}
            aria-controls={`${id}-detail`}
            className="text-muted-foreground min-h-10 justify-start rounded-none px-2.5 text-xs font-normal md:min-h-8"
            onClick={() => setIsOpen((open) => !open)}
          >
            <ChevronDown
              aria-hidden
              className={cn(
                'size-3.5 transition-transform motion-reduce:transition-none',
                isOpen && 'rotate-180',
              )}
            />
            Entry requirements <span className="sr-only">for {name}</span>
          </Button>
          <div
            id={`${id}-detail`}
            hidden={!isOpen}
            className="border-foreground/10 flex min-w-0 flex-col gap-1.5 border-t px-2.5 py-2"
          >
            <PrerequisiteProse text={requirements.prerequisiteText} />
            <PrerequisiteGroups
              groups={listEntryRequirementGroups(requirements)}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}

/**
 * The panel's class cards and which card is checked: the shown card of the
 * chosen class, else Unspecified. While the cards are not shown, Unspecified
 * is checked only when no class is chosen.
 */
function checkedCards(panel: ClassPanelList, value: Id<'catalogEntry'> | null) {
  const cards = panel.kind === 'ready' ? panel.choices : [];
  const checked = cards.some((choice) => choice.classEntryId === value)
    ? value
    : null;
  return {
    cards,
    checked,
    isUnspecifiedChecked:
      checked === null && (panel.kind === 'ready' || value === null),
  };
}

/**
 * The cards inside the open picker: Unspecified, then every class the
 * Character can take, original and Unchained apart, once the class list has
 * arrived; until then its status line or its failure with Try again, above
 * Unspecified. The next level's cards carry their appended entry status; a
 * Class Level's cards preview entry at that level. Focus stays in the panel
 * (`useHomeFocus`): its home is the checked card, the status line while
 * loading, or Try again. Nothing here writes or changes the sheet.
 */
function ClassPickerPanel({
  label,
  value,
  view,
  entryId,
  onChoose,
}: {
  label: string;
  value: Id<'catalogEntry'> | null;
  view: ClassChoicesView;
  entryId?: Id<'characterSheetEntry'>;
  onChoose: (choice: Choice | null) => void;
}) {
  const isWide = useBreakpoint('wide');
  const focus = useHomeFocus();
  const { panel } = view;
  const { cards, checked, isUnspecifiedChecked } = checkedCards(panel, value);
  const [query, setQuery] = useState('');
  const canSearch = cards.length > 6;
  const term = query.trim().toLowerCase();
  const matches = cards.filter((card) =>
    card.name.toLowerCase().includes(term),
  );
  const checkedVisible = matches.some((card) => card.classEntryId === checked);
  // An empty list keeps the checked Unspecified card as home, as before;
  // only Loading makes the status line home.
  const isStatusHome = panel.kind === 'loading';
  const isUnspecifiedHome = isPickerHome(panel.kind, checked);
  const side = isWide ? 'right' : 'bottom';
  return (
    <SheetContent
      ref={focus.root}
      side={side}
      data-side={side}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        focus.focusHome();
      }}
      onFocus={focus.onFocus}
      onBlur={focus.onBlur}
      className={cn(
        'gap-0',
        isWide
          ? 'w-full sm:max-w-md'
          : 'max-h-[85dvh] pb-[env(safe-area-inset-bottom)]',
      )}
    >
      <SheetHeader className="pr-12">
        <SheetTitle className="font-sans text-xl font-normal">
          {label}
        </SheetTitle>
        <SheetDescription>
          You can choose any class, even with unmet requirements.
        </SheetDescription>
        {canSearch && (
          <Input
            type="search"
            className="min-h-11 text-base"
            aria-label="Find a class"
            placeholder="Find a class"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              const only = matches[0];
              if (
                event.key === 'Enter' &&
                term &&
                matches.length === 1 &&
                only
              ) {
                event.preventDefault();
                onChoose(only);
              }
            }}
          />
        )}
        {!matches.length && term && (
          <p role="status" className="text-sm">
            No matching classes.
          </p>
        )}
      </SheetHeader>
      <div className="min-h-0 overflow-y-auto px-4 pb-6">
        {panel.kind === 'failed' ? (
          <div
            role="alert"
            className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm"
          >
            <p>{panel.alert}</p>
            <Button
              ref={focus.setHome}
              type="button"
              variant="outline"
              size="sm"
              className={action}
              onClick={() => {
                focus.askHome();
                panel.retry();
              }}
            >
              {panel.retryLabel}
            </Button>
          </div>
        ) : panel.kind === 'ready' ? null : (
          // Keyed by state: an empty answer replaces the Loading line, so
          // focus on it moves to the checked Unspecified card.
          <p
            key={panel.kind}
            ref={isStatusHome ? focus.setHome : undefined}
            role="status"
            tabIndex={-1}
            className="text-muted-foreground mb-2 text-sm"
          >
            {panel.status}
          </p>
        )}
        <div
          role="radiogroup"
          aria-label={label}
          className="grid grid-cols-2 items-start gap-2 p-1"
          onKeyDown={moveBetweenCards}
        >
          <ClassCard
            name="Unspecified"
            choice={null}
            requirements={null}
            isChecked={isUnspecifiedChecked}
            isTabStop={!checkedVisible}
            homeRef={isUnspecifiedHome ? focus.setHome : undefined}
            onChoose={() => onChoose(null)}
          />
          {matches.map((choice) => (
            <ClassCard
              key={choice.classEntryId}
              name={choice.name}
              choice={choice}
              requirements={
                entryId && choice.classKind === 'prestige'
                  ? view.preview(choice.classEntryId, entryId)
                  : choice.entryRequirements
              }
              isChecked={checked === choice.classEntryId}
              isTabStop={checked === choice.classEntryId}
              homeRef={
                checked === choice.classEntryId ? focus.setHome : undefined
              }
              onChoose={() => onChoose(choice)}
            />
          ))}
        </div>
      </div>
    </SheetContent>
  );
}

/**
 * A class chooser that keeps the row's compact footprint: the field shows
 * the chosen class and opens its cards in the side panel (a bottom sheet on
 * the phone). Choosing a card closes the panel and hands the class, and its
 * card, to the caller, which stages the next level's class or saves a Class
 * Level's. Unspecified stays a choice. The cards come from the Class Levels
 * block's class choices (`choicesView`); under maintenance the field does
 * not open, described by the block's reason, and an open panel closes as
 * if dismissed: nothing is chosen, and focus goes to the field, or to
 * `fallbackFocusId` while the field cannot take it.
 */
export function ClassPicker({
  label,
  value,
  selectedName,
  choicesView,
  entryId,
  disabled,
  isMissing = false,
  className,
  onValueChange,
  onOpenChange,
  fallbackFocusId,
  renderTrigger = (trigger) => trigger,
}: {
  label: string;
  value: Id<'catalogEntry'> | null;
  /** The chosen class's name on the field; null for Unspecified. */
  selectedName: string | null;
  /** The Class Levels block's class choices: the panel and its cards. */
  choicesView: ClassChoicesView;
  /** The Class Level being edited; omitted for the next level. */
  entryId?: Id<'characterSheetEntry'>;
  disabled: boolean;
  isMissing?: boolean;
  className?: string;
  onValueChange: (
    classEntryId: Id<'catalogEntry'> | null,
    choice: Choice | null,
  ) => void;
  /** The panel opened or closed. */
  onOpenChange?: (isOpen: boolean) => void;
  /** What takes focus when the panel closes and the field cannot. */
  fallbackFocusId?: string;
  /** Wraps the trigger, for a form's control slot. */
  renderTrigger?: (trigger: ReactNode) => ReactNode;
}) {
  const maintenance = useInitialMigrationMaintenance();
  const reasonId = useMaintenanceReasonId(maintenance);
  const trigger = useRef<HTMLButtonElement>(null);
  const { isOpen, setIsOpen } = useSelfClosingPanel({
    mustClose: !choicesView.isChoosingEnabled,
    focusAway: () => [
      trigger.current,
      fallbackFocusId ? document.getElementById(fallbackFocusId) : null,
    ],
    onClosed: () => onOpenChange?.(false),
  });
  function changeOpen(open: boolean) {
    setIsOpen(open);
    onOpenChange?.(open);
  }
  return (
    <Sheet open={isOpen} onOpenChange={changeOpen}>
      {renderTrigger(
        <SheetTrigger asChild>
          <Button
            ref={trigger}
            type="button"
            variant="outline"
            role="combobox"
            aria-label={label}
            title={selectedName ?? undefined}
            aria-describedby={
              choicesView.isChoosingDescribedByReason ? reasonId : undefined
            }
            disabled={disabled || !choicesView.isChoosingEnabled}
            className={cn(
              'h-11 w-full min-w-0 justify-between gap-1 rounded-none px-2 font-mono text-sm font-normal md:h-8',
              isMissing && missingChoice,
              !selectedName && 'text-muted-foreground',
              className,
            )}
          >
            <span className="min-w-0 truncate">
              {selectedName ?? 'Unspecified'}
            </span>
            <ChevronDown aria-hidden className="size-4 opacity-50" />
          </Button>
        </SheetTrigger>,
      )}
      {isOpen ? (
        <ClassPickerPanel
          label={label}
          value={value}
          view={choicesView}
          entryId={entryId}
          onChoose={(choice) => {
            changeOpen(false);
            onValueChange(choice?.classEntryId ?? null, choice);
          }}
        />
      ) : null}
    </Sheet>
  );
}
function isPickerHome(status: string, checked: string | null) {
  return status !== 'failed' && status !== 'loading' && checked === null;
}
