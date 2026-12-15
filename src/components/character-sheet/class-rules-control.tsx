'use client';
import type { Id } from '@convex/_generated/dataModel';
import { ChevronDown } from 'lucide-react';
import {
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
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
import type { CharacterScope } from './character-scope';
import {
  buildClassSwitchPreview,
  classSwitchFeatureIds,
  type buildClassChoicesView,
  type ClassPanelList,
} from './class-choices-view-model';
import {
  cardChoice,
  cardFrame,
  moveBetweenCards,
  useSteadyChoices,
} from './class-level-class-picker';
import { ClassSwitchPreview } from './class-switch-preview';
import type { SaveStatus } from './save-status';
import { action, chip, SaveFeedback } from './sheet-parts';
import {
  useCatalogChoices,
  type CatalogChoicesState,
} from './use-catalog-choices';
import type {
  CharacterSheetSnapshot,
  SheetWarningView,
  useCharacterSheet,
} from './use-character-sheet';
import { useHomeFocus, useSelfClosingPanel } from './use-home-focus';

type Classes = ReturnType<typeof useCharacterSheet>['classes'];
type ClassChoicesView = ReturnType<typeof buildClassChoicesView>;
type RulesChoice = Extract<
  ReturnType<ClassChoicesView['rulesUsedFor']>,
  { kind: 'shown' }
>['choices'][number];

/**
 * What the rules switch's preview asks with: the route's scope, the sheet
 * and its class question, for a target's class features the sheet does not
 * hold.
 */
export type ClassSwitchSource = {
  scope: CharacterScope;
  snapshot: CharacterSheetSnapshot;
  classChoices: CatalogChoicesState;
};

const idle: SaveStatus = { kind: 'idle' };

/** The class casts, or its levels advance another class's casting. */
function hasCastingLinks(
  panel: ClassPanelList,
  classEntryId: Id<'catalogEntry'>,
) {
  const detail =
    panel.kind === 'ready'
      ? panel.choices.find((choice) => choice.classEntryId === classEntryId)
          ?.definition.detail
      : undefined;
  if (!detail) return false;
  return (
    ('casting' in detail && detail.casting !== undefined) ||
    ('castingAdvances' in detail && detail.castingAdvances !== undefined)
  );
}

/**
 * One definition as a card: its label, where it lives, Unchained where its
 * label does not already say so, and whether it is the one in use.
 */
function RulesCard({
  choice,
  isChecked,
  isTabStop,
  homeRef,
  onChoose,
}: {
  choice: RulesChoice;
  isChecked: boolean;
  isTabStop: boolean;
  /** The panel's home element when this is its checked card. */
  homeRef?: Ref<HTMLButtonElement>;
  onChoose: () => void;
}) {
  const id = useId();
  const isUnchainedUnsaid =
    choice.version === 'unchained' && !choice.label.includes('Unchained');
  return (
    <div className={cardFrame}>
      <button
        ref={homeRef}
        type="button"
        role="radio"
        aria-checked={isChecked}
        aria-label={choice.label}
        aria-describedby={`${id}-facts`}
        tabIndex={isTabStop ? 0 : -1}
        className={cardChoice}
        onClick={onChoose}
      >
        <span className="font-sans text-base leading-tight [overflow-wrap:anywhere]">
          {choice.label}
        </span>
        <span
          id={`${id}-facts`}
          className="flex min-w-0 flex-wrap items-center gap-1 text-xs"
        >
          {/* The spaces keep the facts apart in the description; the flex
              row ignores them. */}
          <span className="text-muted-foreground">{choice.origin}</span>
          {isUnchainedUnsaid ? (
            <>
              {' '}
              <span className={chip}>Unchained</span>
            </>
          ) : null}
          {choice.inUse ? (
            <>
              {' '}
              <span className={chip}>In use</span>
            </>
          ) : null}
        </span>
      </button>
    </div>
  );
}

/**
 * The switch to a chosen version or copy (`candidate`): the target's class
 * features the sheet does not hold, asked by IDs only while there are any,
 * and what the preview shows meanwhile (`buildClassSwitchPreview`), worked
 * out again only when the sheet, an answer or the target changes.
 */
function useRulesSwitchPreview({
  entryId,
  candidate,
  switchSource: { scope, snapshot, classChoices },
}: {
  entryId: Id<'characterSheetEntry'>;
  candidate: Id<'catalogEntry'> | null;
  switchSource: ClassSwitchSource;
}) {
  const ids = candidate
    ? classSwitchFeatureIds(snapshot, classChoices, candidate)
    : [];
  const features = useSteadyChoices(
    useCatalogChoices({
      scope,
      snapshot,
      request: { kind: 'byIds', ids },
      isOpen: ids.length > 0,
    }),
  );
  return useMemo(
    () =>
      candidate
        ? buildClassSwitchPreview(snapshot, {
            classes: classChoices,
            features,
            entryId,
            classEntryId: candidate,
          })
        : null,
    [snapshot, classChoices, features, entryId, candidate],
  );
}

/**
 * The Rules panel's chosen version or copy (`candidate`), held only while
 * the answer offers it: when it does not (another player's Customize put
 * its copy in its place), the panel is as it opened, the class in use
 * checked and nothing asked. `isRetrying`: Try again in the preview sends
 * focus to its status line until another card is chosen.
 */
function useRulesCandidate(choices: readonly RulesChoice[]) {
  const [chosen, setChosen] = useState<Id<'catalogEntry'> | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const candidate = choices.some(
    (choice) => choice.classEntryId === chosen && !choice.inUse,
  )
    ? chosen
    : null;
  if (chosen !== candidate) {
    setChosen(null);
    setIsRetrying(false);
  }
  return {
    candidate,
    choose: (classEntryId: Id<'catalogEntry'> | null) => {
      setIsRetrying(false);
      setChosen(classEntryId);
    },
    isRetrying,
    setIsRetrying,
  };
}

/**
 * The open chooser: every version and every Catalog Copy of the class as
 * cards, and once another is chosen the preview of what the switch keeps
 * and recalculates with Switch all and Cancel; while the target's class
 * features load or fail, their status line or failure with Try again in
 * the preview's place, and no Switch all. Choosing a card never saves.
 * Focus stays in the panel (`useHomeFocus`): its home is the checked card,
 * or the preview's status line after Try again until the preview arrives.
 */
function RulesPanel({
  entryId,
  className,
  choices,
  panel,
  switchSource,
  warnings,
  onSwitch,
  onCancel,
}: {
  entryId: Id<'characterSheetEntry'>;
  className: string;
  choices: RulesChoice[];
  /** The class panel's cards, which say whether the target casts. */
  panel: ClassPanelList;
  switchSource: ClassSwitchSource;
  warnings: readonly SheetWarningView[];
  onSwitch: (classEntryId: Id<'catalogEntry'>) => void;
  onCancel: () => void;
}) {
  const isWide = useBreakpoint('wide');
  const focus = useHomeFocus();
  const previewId = useId();
  const { candidate, choose, isRetrying, setIsRetrying } =
    useRulesCandidate(choices);
  const preview = useRulesSwitchPreview({ entryId, candidate, switchSource });
  const inUseId = choices.find((choice) => choice.inUse)?.classEntryId;
  const checked = candidate ?? inUseId ?? null;
  const isStatusHome = isRetrying && preview?.kind === 'loading';
  const side = isWide ? 'right' : 'bottom';
  const title = `Rules of ${className}`;
  const cancel = (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className={action}
      onClick={onCancel}
    >
      Cancel
    </Button>
  );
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
          {title}
        </SheetTitle>
        <SheetDescription>
          Every {className} level follows the same version and the same copy of
          it. Nothing changes until you switch.
        </SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pb-6">
        <div
          role="radiogroup"
          aria-label={title}
          className="grid gap-2 p-1"
          onKeyDown={moveBetweenCards}
        >
          {choices.map((choice) => (
            <RulesCard
              key={choice.classEntryId}
              choice={choice}
              isChecked={checked === choice.classEntryId}
              isTabStop={checked === choice.classEntryId}
              homeRef={
                checked === choice.classEntryId && !isStatusHome
                  ? focus.setHome
                  : undefined
              }
              onChoose={() => choose(choice.inUse ? null : choice.classEntryId)}
            />
          ))}
        </div>
        {switchPreviewArea({
          preview,
          candidate,
          statusRef: isStatusHome ? focus.setHome : undefined,
          onRetry: () => {
            focus.askHome();
            setIsRetrying(true);
          },
          cancel,
          previewId,
          className,
          warnings,
          panel,
          onSwitch,
        })}
      </div>
    </SheetContent>
  );
}

/**
 * What shows below the Rules panel's cards for the chosen switch: the
 * status line while the target's class features load, their failure with
 * Try again, or the preview with Switch all; Cancel beside each. Nothing
 * while the class in use is checked.
 */
function switchPreviewArea({
  preview,
  candidate,
  statusRef,
  onRetry,
  cancel,
  previewId,
  className,
  warnings,
  panel,
  onSwitch,
}: {
  preview: ReturnType<typeof useRulesSwitchPreview>;
  candidate: Id<'catalogEntry'> | null;
  statusRef: Ref<HTMLParagraphElement> | undefined;
  onRetry: () => void;
  cancel: ReactNode;
  previewId: string;
  className: string;
  warnings: readonly SheetWarningView[];
  panel: ClassPanelList;
  onSwitch: (classEntryId: Id<'catalogEntry'>) => void;
}) {
  if (!preview) return null;
  if (preview.kind === 'ready')
    return candidate && preview.description ? (
      <div className="flex flex-col gap-3">
        <ClassSwitchPreview
          id={previewId}
          description={preview.description}
          className={className}
          warnings={warnings}
          hasCasting={hasCastingLinks(panel, candidate)}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            className={action}
            aria-describedby={previewId}
            disabled={!preview.isSwitchEnabled}
            onClick={() => onSwitch(candidate)}
          >
            Switch all {className} levels
          </Button>
          {cancel}
        </div>
      </div>
    ) : null;
  // Waiting for the target's class features: their status line or their
  // failure with Try again, in one layout with Cancel.
  return (
    <div className="flex flex-col gap-3">
      {preview.kind === 'loading' ? (
        <p
          ref={statusRef}
          role="status"
          tabIndex={-1}
          className="text-muted-foreground text-sm"
        >
          {preview.status}
        </p>
      ) : (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm"
        >
          <p>{preview.alert}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={action}
            onClick={() => {
              onRetry();
              preview.retry();
            }}
          >
            {preview.retryLabel}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">{cancel}</div>
    </div>
  );
}

/**
 * Rules used for a level and whether its panel is open. An open panel
 * closes as Cancel closes it when Rules used hides (the class answer left
 * ready, such as for another release) or stops opening (maintenance
 * began); focus then goes to the first of the trigger and `focusAway()`
 * that can take it.
 */
function useRulesUsed({
  choicesView,
  entryId,
  trigger,
  focusAway,
}: {
  choicesView: ClassChoicesView;
  entryId: Id<'characterSheetEntry'>;
  trigger: RefObject<HTMLButtonElement | null>;
  focusAway: () => readonly (Element | null | undefined)[];
}) {
  const rulesUsed = choicesView.rulesUsedFor(entryId);
  const shown = rulesUsed.kind === 'shown' ? rulesUsed : null;
  const { isOpen, setIsOpen } = useSelfClosingPanel({
    mustClose: !shown?.isOpenEnabled,
    focusAway: () => [trigger.current, ...focusAway()],
  });
  return {
    choices: shown?.choices ?? [],
    isOpenEnabled: shown?.isOpenEnabled ?? false,
    isOpen,
    setIsOpen,
  };
}

/**
 * The rules every Class Level of a class follows (#583): one version of the
 * class, original or Unchained, and one Catalog Copy of it, the campaign's,
 * the Character's own or the shared one, switched in one write and never
 * by editing each level. It sits once per class, on its first level. The
 * compact button opens the chooser in the side panel (a bottom sheet on the
 * phone); only Switch all saves. While the class is switching the control
 * waits, reports Saving…, the saved rules or the refusal with Retry, and
 * keeps its focus. The displayed rules are the saved ones until then. It
 * shows once the sheet's class list has arrived (`rulesUsedFor`); under
 * maintenance it shows disabled, described by the block's reason, and an
 * open panel closes as Cancel closes it.
 */
export function ClassRulesControl({
  entryId,
  className,
  classes,
  choicesView,
  switchSource,
  warnings,
  disabled,
  focusAway,
}: {
  entryId: Id<'characterSheetEntry'>;
  /** The class's name, for "Rules of Fighter" and "Change all Fighter levels". */
  className: string;
  /** The class writes and their statuses. */
  classes: Classes;
  /** The block's class choices: Rules used and the class panel's cards. */
  choicesView: ClassChoicesView;
  switchSource: ClassSwitchSource;
  /** The sheet's warnings, which name the ones a switch reopens or clears. */
  warnings: readonly SheetWarningView[];
  /** A change to the Class Levels in flight. */
  disabled: boolean;
  /**
   * Where focus goes, in order, when the open panel closes by itself and
   * Rules used cannot take it: the row's class field, then its heading.
   */
  focusAway: () => readonly (Element | null | undefined)[];
}) {
  const maintenance = useInitialMigrationMaintenance();
  const reasonId = useMaintenanceReasonId(maintenance);
  const descriptionId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const { choices, isOpenEnabled, isOpen, setIsOpen } = useRulesUsed({
    choicesView,
    entryId,
    trigger,
    focusAway,
  });
  // The definition this control last asked for: its feedback and its Retry.
  const [attempt, setAttempt] = useState<Id<'catalogEntry'> | null>(null);
  const inUse = choices.find((choice) => choice.inUse);
  if (!inUse) return null;
  const status = classes.statusFor(entryId);
  const isSaving = status.kind === 'saving';
  const isDisabled = disabled || !isOpenEnabled;
  const describedBy = [descriptionId, reasonId].filter(Boolean).join(' ');

  function switchTo(classEntryId: Id<'catalogEntry'>) {
    if (isDisabled || isSaving) return;
    setAttempt(classEntryId);
    void classes.switchRules(entryId, classEntryId);
  }

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Sheet
        open={isOpen}
        onOpenChange={(open) => {
          if (open && (isDisabled || isSaving)) return;
          setIsOpen(open);
        }}
      >
        <SheetTrigger asChild>
          <Button
            ref={trigger}
            type="button"
            variant="outline"
            size="sm"
            aria-describedby={describedBy}
            // Saving keeps focus here: aria-disabled, not disabled.
            aria-disabled={isSaving || undefined}
            disabled={isDisabled}
            className={cn(
              'h-auto min-h-11 w-full min-w-0 justify-between gap-1 rounded-none px-2 text-xs font-normal whitespace-normal md:min-h-7',
              'aria-disabled:cursor-wait aria-disabled:opacity-60',
            )}
          >
            <span className="min-w-0 text-left [overflow-wrap:anywhere]">
              Rules used: {inUse.label}
            </span>
            <ChevronDown aria-hidden className="size-3.5 shrink-0 opacity-50" />
          </Button>
        </SheetTrigger>
        {isOpen ? (
          <RulesPanel
            entryId={entryId}
            className={className}
            choices={choices}
            panel={choicesView.panel}
            switchSource={switchSource}
            warnings={warnings}
            onSwitch={(classEntryId) => {
              setIsOpen(false);
              switchTo(classEntryId);
            }}
            onCancel={() => setIsOpen(false)}
          />
        ) : null}
      </Sheet>
      <p id={descriptionId} className="text-muted-foreground text-xs">
        Change all {className} levels
      </p>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <SaveFeedback
          status={attempt ? status : idle}
          savedText="Class version saved."
          savingText="Saving…"
          shouldHideWhenIdle
        />
        {attempt && status.kind === 'error' ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2 text-xs md:h-6"
            aria-describedby={reasonId}
            disabled={isDisabled}
            onClick={() => switchTo(attempt)}
          >
            Retry <span className="sr-only">rules of {className}</span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
