'use client';
import type { Id } from '@convex/_generated/dataModel';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, GripVertical, X } from 'lucide-react';
import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { useMaintenanceReasonId } from '~/components/campaign-shell/maintenance-reason';
import { useInitialMigrationMaintenance } from '~/components/use-initial-migration-maintenance';
import { Button } from '~/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '~/components/ui/form';
import { Input } from '~/components/ui/input';
import { useChoiceCardDrag } from '~/components/weekly-draft-workspace/use-choice-card-drag';
import {
  buildSelectionPickerView,
  selectionPickerCopy,
} from './character-sheet-selections-view-model';
import { ChoiceSelect } from './choice-select';
import { SelectionDescription } from './selection-description';
import { SelectionGuidance } from './selection-guidance';
import { SelectionPreviewDetails } from './selection-preview';
import { UnverifiedBadge } from './unverified-badge';
import { UnverifiedReasons } from './unverified-reasons';
import { action, fieldLabel, SaveFeedback } from './sheet-parts';
import {
  describeSlotNoun,
  findRecordedLevel,
  type SelectionCandidateView,
  type SelectionControls,
  type SelectionLevelView,
  type SelectionPreview,
  type SelectionRowView,
  type SelectionSlotView,
} from './selection-view-types';
import type {
  CatalogChoicesReady,
  CatalogChoicesState,
} from './use-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';

/** Enough cards to browse; the search narrows a long catalog. */
const shownCardLimit = 30;

// Hover lifts and tints the border only, so a hovered card never imitates
// the staged one (approved playing-card choices).
const card =
  'hover:border-primary/60 aria-pressed:border-primary aria-pressed:bg-primary/15 hover:bg-background hover:text-foreground h-auto min-h-11 w-full min-w-0 cursor-grab touch-manipulation flex-col items-start justify-start gap-0.5 border-2 px-2.5 py-1.5 text-left whitespace-normal transition-transform select-none active:cursor-grabbing motion-safe:hover:-translate-y-0.5 motion-safe:focus-visible:-translate-y-0.5 motion-reduce:transform-none';

type Preview =
  | { kind: 'ready'; preview: SelectionPreview }
  | { kind: 'unavailable' }
  | { kind: 'failed' };

/**
 * The structural part of a Selection: a free-text choice and, for a feat, a Class
 * Level from the list or none. Rules are never checked here.
 */
function selectionSchema(levels: readonly SelectionLevelView[]) {
  return z.object({
    choice: z.string(),
    level: z
      .string()
      .refine(
        (value) =>
          value === '' || levels.some((level) => level.entryId === value),
        'Choose a level from the list.',
      ),
  });
}
type SelectionValues = z.infer<ReturnType<typeof selectionSchema>>;

/**
 * Why a card was not staged or saved. Every card is the slot's kind: a card
 * the list no longer offers is gone, whatever became of it.
 */
function describeUnavailable(candidate: SelectionCandidateView | undefined) {
  if (!candidate) return selectionPickerCopy.gone;
  if (candidate.unavailableReason)
    return `${candidate.name}: ${candidate.unavailableReason} Nothing changed.`;
  return 'This slot is no longer on the sheet. Nothing changed.';
}

/** The choice state the view is built from, out of its memo inputs. */
function choiceState(
  kind: CatalogChoicesState['kind'],
  retry: (() => void) | null,
  ready: Pick<CatalogChoicesReady, 'definitions' | 'heldDefinitionIds'> | null,
): CatalogChoicesState {
  if (kind === 'ready' && ready) return { kind, ...ready };
  if (kind === 'failed' && retry) return { kind, retry };
  return kind === 'closed' ? { kind } : { kind: 'loading' };
}

/**
 * The picker's view, worked out again only when one of its inputs changes:
 * the choice state's kind, its retry and its answer's arrays (the same while
 * the answer is), and the slot, sheet, pick replaced, maintenance, save and
 * staged card.
 */
function usePickerView(
  snapshot: CharacterSheetSnapshot,
  input: {
    slot: SelectionSlotView;
    choices: CatalogChoicesState;
    replacingName: string | null;
    isReadOnly: boolean;
    isSaving: boolean;
    stagedId: string | null;
  },
) {
  const { slot, choices, replacingName, isReadOnly, isSaving, stagedId } =
    input;
  const choiceKind = choices.kind;
  const retry = choices.kind === 'failed' ? choices.retry : null;
  const definitions = choices.kind === 'ready' ? choices.definitions : null;
  const heldDefinitionIds =
    choices.kind === 'ready' ? choices.heldDefinitionIds : null;
  return useMemo(
    () =>
      buildSelectionPickerView(snapshot, {
        slot,
        choices: choiceState(
          choiceKind,
          retry,
          definitions && heldDefinitionIds
            ? { definitions, heldDefinitionIds }
            : null,
        ),
        replacingName,
        isReadOnly,
        isSaving,
        stagedId,
      }),
    [
      snapshot,
      choiceKind,
      retry,
      definitions,
      heldDefinitionIds,
      slot,
      replacingName,
      isReadOnly,
      isSaving,
      stagedId,
    ],
  );
}

/**
 * Focus never falls to the page. The list area has one home element for
 * its state: the search field when ready, the status line when loading or
 * empty, Try again when failed (the picker gives it `setHome`). Opening and
 * Try again move focus home. After every change of the picker, if the
 * element that last had focus in it can no longer hold it (it has left the
 * picker, or it is disabled) and focus is not elsewhere on the page, focus
 * goes to the first that can take it: the home element, then the picker's
 * own group. An element that stays and can take focus keeps it, and focus
 * outside the picker is never taken.
 */
function useHomeFocus() {
  const root = useRef<HTMLDivElement>(null);
  const home = useRef<HTMLElement | null>(null);
  const lastFocused = useRef<EventTarget | null>(null);
  const isHomeAsked = useRef(true);
  useLayoutEffect(() => {
    /** An element can hold focus while it is in the picker and enabled. */
    const isFocusHolder = (element: HTMLElement | null) =>
      element !== null &&
      root.current?.contains(element) === true &&
      !element.matches(':disabled');
    const focused = lastFocused.current;
    const active = document.activeElement;
    // A browser drops focus from a disabled control to the body; jsdom
    // keeps it there.
    const isLost =
      focused instanceof Element &&
      !(focused instanceof HTMLElement && isFocusHolder(focused)) &&
      (active === null || active === document.body || active === focused);
    if (!isHomeAsked.current && !isLost) return;
    isHomeAsked.current = false;
    (isFocusHolder(home.current) ? home.current : root.current)?.focus();
  });
  return {
    root,
    setHome: useCallback((element: HTMLElement | null) => {
      home.current = element;
    }, []),
    /** Focus goes home once the picker has rendered its new state. */
    askHome: () => {
      isHomeAsked.current = true;
    },
    onFocus: (event: FocusEvent<HTMLDivElement>) => {
      lastFocused.current = event.target;
    },
    onBlur: (event: FocusEvent<HTMLDivElement>) => {
      const next = event.relatedTarget;
      if (next instanceof Node && event.currentTarget.contains(next)) return;
      // Focus left the picker: it is not taken back. A removed element (no
      // longer in the document) stays recorded, so the change that removed
      // it sends focus on; a disabled one is blurred by the change that
      // disabled it, which sends focus on before this runs.
      const left = event.target;
      queueMicrotask(() => {
        if (left.isConnected && lastFocused.current === left)
          lastFocused.current = null;
      });
    },
  };
}

function SelectionCard({
  candidate,
  isStaged,
  isPickerDisabled,
  pointer,
}: {
  candidate: SelectionCandidateView;
  isStaged: boolean;
  /** Saving or read-only maintenance: no card can be staged. */
  isPickerDisabled: boolean;
  pointer: ReturnType<typeof useChoiceCardDrag> & {
    onPress: () => void;
  };
}) {
  const nameId = useId();
  const descriptionId = useId();
  const proseId = useId();
  const unavailableId = useId();
  const labelId = useId();
  const isUnavailable = candidate.unavailableReason !== null;
  const isUnverified = candidate.label?.state === 'unverified';
  // A card that cannot be staged never reaches the staged detail, so it
  // shows its own Unverified reasons as text.
  const cannotStage = isUnavailable || isPickerDisabled;
  const describedBy = [
    isUnavailable ? unavailableId : null,
    isUnverified ? labelId : null,
    candidate.description.trim() ? descriptionId : null,
    candidate.prerequisiteText ? proseId : null,
  ].filter((id) => id !== null);
  const drag = pointer.drag;
  const isDragged =
    drag?.moved === true && drag.value === candidate.catalogEntryId;
  return (
    <li className="min-w-0">
      <Button
        type="button"
        variant="outline"
        aria-pressed={isStaged}
        disabled={isUnavailable}
        aria-labelledby={nameId}
        aria-describedby={describedBy.join(' ') || undefined}
        onPointerDown={(event) => {
          pointer.onPress();
          pointer.down(event, candidate.catalogEntryId);
        }}
        onPointerMove={pointer.move}
        onPointerUp={pointer.up}
        onPointerCancel={pointer.cancel}
        onLostPointerCapture={pointer.cancel}
        onKeyDown={pointer.keyDown}
        onClick={(event) => pointer.click(event, candidate.catalogEntryId)}
        style={
          isDragged
            ? {
                transform: `translate(${drag.x - drag.startX}px, ${drag.y - drag.startY}px)`,
                position: 'relative',
                zIndex: 20,
                transition: 'none',
              }
            : undefined
        }
        className={card}
      >
        <span className="flex w-full min-w-0 items-start gap-1.5">
          <GripVertical
            aria-hidden
            className="text-muted-foreground mt-0.5 size-3.5 shrink-0 pointer-coarse:hidden"
          />
          <span
            id={nameId}
            className="min-w-0 flex-1 font-sans text-sm [overflow-wrap:anywhere]"
          >
            {candidate.name}
          </span>
          <UnverifiedBadge
            label={candidate.label}
            descriptionId={labelId}
            className="py-0"
          />
          {isStaged ? <Check aria-hidden className="size-4 shrink-0" /> : null}
        </span>
        {isUnavailable ? (
          <span
            id={unavailableId}
            className="text-muted-foreground text-xs font-normal [overflow-wrap:anywhere]"
          >
            {candidate.unavailableReason}
          </span>
        ) : null}
        <UnverifiedReasons
          label={candidate.label}
          id={labelId}
          isShown={cannotStage}
          className="font-normal"
        />
        {candidate.description.trim() ? (
          <span
            id={descriptionId}
            className="line-clamp-2 text-xs font-normal [overflow-wrap:anywhere]"
          >
            {candidate.description}
          </span>
        ) : null}
        {candidate.prerequisiteText ? (
          <span
            id={proseId}
            className="text-muted-foreground line-clamp-2 text-xs font-normal [overflow-wrap:anywhere]"
          >
            {candidate.prerequisiteText}
          </span>
        ) : null}
      </Button>
    </li>
  );
}

/**
 * Choosing what fills one slot position (approved playing-card choices):
 * search, then tap a card or drag it into the highlighted selection area.
 * The staged card shows what its prerequisites would be, now and at the
 * level gained, and every candidate stays selectable: a failed check is an
 * advisory, never a block. A card the slot cannot take returns to the list
 * with the reason. The picker keeps its input until the save succeeds, and
 * Escape or Close leaves without an edit. Its cards are the slot kind's own
 * catalog choices, loaded on opening: a loading line, a failure with Try
 * again or an empty line stands in their place until they are ready
 * (docs/catalog-kind-pickers-ui-contract.md).
 */
export function SelectionPicker({
  slot,
  position,
  replacing,
  choices,
  snapshot,
  levels,
  controls,
  onClose,
  onSaved,
}: {
  slot: SelectionSlotView;
  position: number;
  replacing: SelectionRowView | null;
  /** The slot kind's catalog choices (`useCatalogChoices`). */
  choices: CatalogChoicesState;
  /** The sheet read the choices and the preview are read against. */
  snapshot: CharacterSheetSnapshot;
  levels: SelectionLevelView[];
  controls: SelectionControls;
  onClose: () => void;
  onSaved: () => void;
}) {
  const maintenance = useInitialMigrationMaintenance();
  const reasonId = useMaintenanceReasonId(maintenance);
  const titleId = useId();
  const noun = describeSlotNoun(slot);
  const isFeat = slot.kind === 'feat';
  const [query, setQuery] = useState('');
  const [stagedId, setStagedId] = useState<Id<'catalogEntry'> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const form = useForm<SelectionValues>({
    resolver: zodResolver(selectionSchema(levels)),
    defaultValues: {
      choice: replacing?.choice ?? '',
      level:
        findRecordedLevel(levels, replacing?.gainedAtClassLevel ?? null)
          ?.entryId ?? '',
    },
  });
  const [choiceValue, levelValue] = useWatch({
    control: form.control,
    name: ['choice', 'level'],
  });
  const values = { choice: choiceValue, level: levelValue };
  const status = controls.statusForSlot(slot.id, position);
  const isSaving = status.kind === 'saving';
  const view = usePickerView(snapshot, {
    slot,
    choices,
    replacingName: replacing?.name ?? null,
    isReadOnly: maintenance.readOnly,
    isSaving,
    stagedId,
  });
  const list = view.list;
  const candidates = list.kind === 'ready' ? list.candidates : [];
  const isDisabled = !view.isChoosingEnabled;
  const focus = useHomeFocus();

  function previewFor(
    catalogEntryId: Id<'catalogEntry'>,
    { choice, level }: SelectionValues,
  ): Preview {
    try {
      const preview = controls.preview({
        slotId: slot.id,
        position,
        catalogEntryId,
        choice: choice.trim() || null,
        ...(isFeat
          ? {
              gainedAtClassLevel:
                findRecordedLevel(levels, level || null)?.entryId ?? null,
            }
          : {}),
      });
      return preview ? { kind: 'ready', preview } : { kind: 'unavailable' };
    } catch {
      return { kind: 'failed' };
    }
  }

  function stage(catalogEntryId: string) {
    const candidate = candidates.find(
      (candidate) => candidate.catalogEntryId === catalogEntryId,
    );
    const result = candidate
      ? previewFor(candidate.catalogEntryId, form.getValues())
      : ({ kind: 'unavailable' } as const);
    if (
      !candidate ||
      candidate.unavailableReason ||
      result.kind === 'unavailable'
    ) {
      setNotice(describeUnavailable(candidate));
      return;
    }
    setNotice(null);
    setStagedId(candidate.catalogEntryId);
  }

  const pointer = useChoiceCardDrag({ disabled: isDisabled, onChoose: stage });
  const staged =
    view.staged.kind === 'staged' ? view.staged.candidate : undefined;
  const preview = staged ? previewFor(staged.catalogEntryId, values) : null;
  const search = query.trim().toLowerCase();
  const matches = search
    ? candidates.filter((candidate) =>
        candidate.name.toLowerCase().includes(search),
      )
    : candidates;

  async function save(submitted: SelectionValues) {
    if (!staged || isDisabled) return;
    if (!Number.isSafeInteger(position) || position < 0) {
      setNotice('Choose an open slot. Nothing changed.');
      return;
    }
    if (previewFor(staged.catalogEntryId, submitted).kind === 'unavailable') {
      setNotice(describeUnavailable(staged));
      return;
    }
    const isSaved = await controls.fill({
      slotId: slot.id,
      position,
      catalogEntryId: staged.catalogEntryId,
      choice: submitted.choice.trim() || null,
      ...(isFeat
        ? {
            gainedAtClassLevel:
              findRecordedLevel(levels, submitted.level || null)?.entryId ??
              null,
          }
        : {}),
    });
    if (isSaved) onSaved();
  }

  function closeOnEscape(event: KeyboardEvent<HTMLDivElement>) {
    // A menu or a dragged card handles its own Escape first.
    if (
      event.key !== 'Escape' ||
      event.defaultPrevented ||
      !(
        event.target instanceof Node &&
        event.currentTarget.contains(event.target)
      )
    )
      return;
    event.preventDefault();
    onClose();
  }

  // A staged card another player's change took away goes back with a reason.
  const feedback =
    notice ??
    (view.staged.kind === 'gone' ? view.staged.notice : pointer.feedback);
  return (
    <div
      ref={focus.root}
      role="group"
      aria-labelledby={titleId}
      // Focus comes here when the home element of the state cannot hold it,
      // whatever else in the picker could; never a tab stop.
      tabIndex={-1}
      onKeyDown={closeOnEscape}
      onFocus={focus.onFocus}
      onBlur={focus.onBlur}
      className="border-foreground/30 bg-background mt-2 flex min-w-0 flex-col gap-2 border p-2"
    >
      <div className="flex items-center justify-between gap-2">
        <p
          id={titleId}
          className="min-w-0 font-sans text-sm [overflow-wrap:anywhere]"
        >
          {view.texts.title}
          <span className="sr-only">{view.texts.titleSlot}</span>
        </p>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 md:size-8"
          onClick={onClose}
        >
          <X aria-hidden className="size-4" />
          <span className="sr-only">Close picker</span>
        </Button>
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        {list.kind === 'loading' || list.kind === 'empty' ? (
          // One status line for loading and empty, so focus on it stays
          // when an empty answer arrives.
          <p
            ref={focus.setHome}
            role="status"
            tabIndex={-1}
            className="text-muted-foreground py-2 text-sm"
          >
            {list.status}
          </p>
        ) : list.kind === 'failed' ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm"
          >
            <p>{list.alert}</p>
            <Button
              ref={focus.setHome}
              type="button"
              variant="outline"
              size="sm"
              className={action}
              onClick={() => {
                focus.askHome();
                list.retry();
              }}
            >
              {list.retryLabel}
            </Button>
          </div>
        ) : (
          <>
            <Input
              ref={focus.setHome}
              type="search"
              autoComplete="off"
              aria-label={list.searchLabel}
              placeholder={list.searchLabel}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-11 md:h-8"
            />
            <p className="text-muted-foreground text-xs">
              <span className="pointer-coarse:hidden">
                {view.texts.dragHint}
              </span>
              <span className="hidden pointer-coarse:inline">
                {view.texts.tapHint}
              </span>
            </p>
            {matches.length === 0 ? (
              <p className="text-muted-foreground text-sm [overflow-wrap:anywhere]">
                No {isFeat ? 'feats' : 'traits'} match “{query.trim()}”.
              </p>
            ) : (
              <ul
                aria-label={list.listLabel}
                className="grid max-h-72 grid-cols-1 gap-1.5 overflow-y-auto p-1 sm:grid-cols-2"
              >
                {matches.slice(0, shownCardLimit).map((candidate) => (
                  <SelectionCard
                    key={candidate.catalogEntryId}
                    candidate={candidate}
                    isStaged={candidate.catalogEntryId === stagedId}
                    isPickerDisabled={isDisabled}
                    pointer={{ ...pointer, onPress: () => setNotice(null) }}
                  />
                ))}
              </ul>
            )}
            {matches.length > shownCardLimit ? (
              <p className="text-muted-foreground text-xs">
                Showing {shownCardLimit} of {matches.length}. Search to narrow
                the list.
              </p>
            ) : null}
          </>
        )}
      </div>
      {feedback ? (
        <p role="status" className="text-muted-foreground text-xs">
          {feedback}
        </p>
      ) : null}
      <Form {...form}>
        <form
          noValidate
          aria-label={`New ${noun}`}
          className="flex min-w-0 flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit(save)();
          }}
        >
          <div
            ref={pointer.targetRef}
            role="group"
            aria-label={`${slot.label} selection`}
            data-drop-active={pointer.drag?.overTarget ?? false}
            className="data-[drop-active=true]:border-primary data-[drop-active=true]:bg-primary/15 border-foreground/30 min-h-14 border-2 border-dashed p-2 text-sm transition-colors"
          >
            {staged ? (
              <div className="flex min-w-0 flex-col gap-1">
                <p className="font-sans text-base [overflow-wrap:anywhere]">
                  {staged.name}
                </p>
                <UnverifiedBadge label={staged.label} showsReasons />
                <SelectionDescription text={staged.description} />
                <SelectionGuidance text={staged.guidanceText} />
                {preview?.kind === 'ready' ? (
                  <SelectionPreviewDetails preview={preview.preview} />
                ) : preview?.kind === 'failed' ? (
                  <p className="text-muted-foreground text-xs">
                    Prerequisites can’t be shown right now. You can still add
                    it.
                  </p>
                ) : (
                  <p className="text-xs text-amber-300">
                    {describeUnavailable(staged)}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-muted-foreground">
                <span className="pointer-coarse:hidden">Drop a card here</span>
                <span className="hidden pointer-coarse:inline">
                  None selected
                </span>
              </p>
            )}
          </div>
          {staged ? (
            <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
              <FormField
                control={form.control}
                name="choice"
                render={({ field }) => (
                  <FormItem className="min-w-0 flex-1 basis-40 gap-0.5">
                    <FormLabel className={fieldLabel}>Choice</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        autoComplete="off"
                        className="h-11 md:h-8"
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
              {isFeat ? (
                <FormField
                  control={form.control}
                  name="level"
                  render={({ field, fieldState }) => (
                    <FormItem className="min-w-0 flex-1 basis-40 gap-0.5">
                      <FormLabel className={fieldLabel}>Level gained</FormLabel>
                      <ChoiceSelect
                        label="Level gained"
                        value={field.value}
                        emptyLabel="No level"
                        options={levels.map((level) => ({
                          value: level.entryId,
                          label: level.label,
                        }))}
                        className="h-11 md:h-8"
                        onValueChange={field.onChange}
                        renderTrigger={(trigger) => (
                          <FormControl>{trigger}</FormControl>
                        )}
                      />
                      {fieldState.error ? <FormMessage role="alert" /> : null}
                    </FormItem>
                  )}
                />
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {staged ? (
              <Button
                type="submit"
                size="sm"
                className={action}
                aria-describedby={reasonId}
                disabled={isDisabled}
              >
                {view.texts.confirm}
              </Button>
            ) : null}
            <SaveFeedback
              status={status}
              savedText="Saved."
              shouldHideWhenIdle
            />
          </div>
        </form>
      </Form>
    </div>
  );
}
