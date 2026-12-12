'use client';
import { useId } from 'react';
import { Button } from '~/components/ui/button';
import { ArchetypeCard } from './archetype-card';
import { ArchetypeCastingChoices } from './archetype-casting-choices';
import type { SpellNames } from './archetype-casting-view-model';
import type { buildArchetypeChoicesView } from './archetype-choices-view-model';
import type {
  ArchetypeGrantProps,
  ArchetypesController,
  FeatureNames,
} from './character-sheet-archetypes-view-model';
import { action, chip } from './sheet-parts';
import type {
  SheetWarningView,
  useCharacterSheet,
} from './use-character-sheet';
import { useHomeFocus } from './use-home-focus';

type Controller = ReturnType<typeof useCharacterSheet>;

/** One class's group as the block's Archetype choices give it. */
export type ArchetypeChoicesGroup = ReturnType<
  typeof buildArchetypeChoicesView
>['groups'][number];

/**
 * One class's Archetypes: chosen for the class as a whole, never for a
 * single Class Level, as cards that stack on the phone and sit side by side
 * from the tablet, and under them the casting conflicts its Archetypes
 * leave to the player (#422). Until the Archetypes and classes have arrived
 * its status line or failure with Try again sits under the heading, and
 * the sheet's selected Archetype keeps its card, not choosable. A focused
 * control that is disabled or removed passes focus to the group's home
 * (`useHomeFocus`): the status line when loading or empty, Try again when
 * failed, the group itself when ready. Try again moves focus to the status
 * line.
 */
export function ArchetypeClassGroup({
  group,
  featureNames,
  spellNames = {},
  grantProps,
  actions,
  warnings,
  warningController,
}: {
  group: ArchetypeChoicesGroup;
  featureNames: FeatureNames;
  /** Spell names for per-Spell casting conflicts, from the sheet's catalog. */
  spellNames?: SpellNames;
  grantProps: ArchetypeGrantProps;
  actions: ArchetypesController;
  warnings: SheetWarningView[];
  warningController: Controller['warnings'];
}) {
  const headingId = useId();
  const retryId = useId();
  const focus = useHomeFocus({ isHomeAskedOnMount: false });
  const classLevel = group.calculated?.classLevel ?? 0;
  const { list } = group;
  return (
    <div
      ref={focus.root}
      role="group"
      aria-labelledby={headingId}
      // Home when the list is ready: focus comes here when a control in the
      // group can no longer hold it; never a tab stop.
      tabIndex={-1}
      onFocus={focus.onFocus}
      onBlur={focus.onBlur}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h3 id={headingId} className="font-sans text-base">
          {group.name}
        </h3>
        {classLevel > 0 ? (
          <span className={chip}>Level {classLevel}</span>
        ) : null}
        <p className="text-muted-foreground text-xs">
          Applies to all {group.name} levels
        </p>
      </div>
      {list.kind === 'loading' || list.kind === 'empty' ? (
        // One status line for loading and empty, so focus on it stays
        // when an empty answer arrives.
        <p
          ref={focus.setHome}
          role="status"
          tabIndex={-1}
          className="text-muted-foreground text-sm"
        >
          {list.status}
        </p>
      ) : null}
      {list.kind === 'failed' ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm"
        >
          <p>{list.alert}</p>
          <Button
            ref={focus.setHome}
            id={retryId}
            type="button"
            variant="outline"
            size="sm"
            // Named with its class: each group that failed has its own.
            aria-labelledby={`${retryId} ${headingId}`}
            className={action}
            onClick={() => {
              focus.askHome();
              list.retry();
            }}
          >
            {list.retryLabel}
          </Button>
        </div>
      ) : null}
      {group.options.length === 0 ? null : (
        <ul
          aria-label={`${group.name} Archetypes`}
          className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
        >
          {group.options.map((option) => (
            <ArchetypeCard
              key={option.definition._id}
              group={group}
              option={option}
              featureNames={featureNames}
              grantProps={grantProps}
              actions={actions}
              warnings={warnings}
              warningController={warningController}
            />
          ))}
        </ul>
      )}
      <ArchetypeCastingChoices
        group={group}
        spellNames={spellNames}
        actions={actions}
        warnings={warnings}
        warningController={warningController}
      />
    </div>
  );
}
