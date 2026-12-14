'use client';
import { useId, useRef } from 'react';
import { Form } from '~/components/ui/form';
import { cn } from '~/lib/utils';
import { LevelProgress } from './level-progress';
import { RowCatalogDefinition } from './row-catalog-definition';
import { ClassLevelActions } from './class-level-actions';
import { CastingAdvancesCell } from './class-level-casting-advances';
import {
  AbilityIncreaseCell,
  ChoicesFeedback,
  ClassChoiceCell,
  FavoredClassBonusCell,
} from './class-level-choices';
import { ClassLevelHitPoints } from './class-level-hit-points';
import type { buildClassChoicesView } from './class-choices-view-model';
import {
  ClassRulesControl,
  type ClassSwitchSource,
} from './class-rules-control';
import { PrerequisiteGroups } from './prerequisite-groups';
import type {
  SheetWarningView,
  useCharacterSheet,
} from './use-character-sheet';
import { useClassLevelChoicesForm } from './use-sheet-forms';

type Controller = ReturnType<typeof useCharacterSheet>;
type ReadySheet = NonNullable<Controller['sheet']>;
type LevelRow = ReadySheet['levels'][number];
type LevelMetadata = ReadySheet['calculated']['classLevels'][number];
type Classes = Controller['classes'];
type ClassChoicesView = ReturnType<typeof buildClassChoicesView>;

/** The row's DOM anchor: found again after an append or a deletion. */
export function getLevelAnchorId(entryId: string) {
  return `sheet-level-${entryId}`;
}

/** Level · Class · Hit points · Favored · Ability · ranks and gains · definition · actions. */
export const levelColumns =
  'md:grid-cols-[3.5rem_minmax(0,1.2fr)_minmax(5.5rem,0.9fr)_minmax(0,1.2fr)_minmax(0,1fr)_2rem_8rem] md:gap-x-1 lg:grid-cols-[3.5rem_minmax(0,1.2fr)_5.5rem_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.8fr)_2rem_8rem] lg:gap-x-2';

const cell = 'min-w-0 md:row-start-1';
const actionsCell =
  'col-span-2 col-start-1 row-start-1 ml-16 flex items-center justify-end md:col-span-1 md:col-start-7 md:ml-0 lg:col-start-8';

/** The class's own name for its rules: the original version's, where offered. */
export function findFamilyName(
  choicesView: ClassChoicesView,
  row: LevelRow,
  fallback: string,
) {
  const rulesUsed = choicesView.rulesUsedFor(row._id);
  if (rulesUsed.kind === 'hidden') return fallback;
  return (
    rulesUsed.choices.find((choice) => choice.version === 'original')?.name ??
    fallback
  );
}

/**
 * One Class Level, mounted once per stable entry and kept through reorders
 * so its drafts, focus and field errors travel with it. Its label is its
 * current position. The class, favored class bonus and ability increase are
 * chosen in place and saved as chosen; hit points are typed and saved with
 * their own button. Each warning sits by the field it is about; the level's
 * rank allocation is spent and warned about in the Skills block, and its
 * class's weapon proficiency choice is made in the Proficiencies block. A
 * Prestige Class's first level shows its entry prerequisites now and at
 * that level, apart from the level's own order. A class with more than one
 * version or Catalog Copy in the catalogs offers the rules switch for all
 * its levels under the class, on its first level only. A Prestige Class
 * Level that advances existing spellcasting chooses the class for each
 * advance under its other choices.
 */
export function ClassLevelRow({
  row,
  index,
  count,
  metadata,
  classes,
  choicesView,
  switchSource,
  warnings,
  sheetWarnings,
  warningController,
  saveHitPoints,
  saveClassLevel,
  isChangingLevels,
  moveLevel,
  insertLevel,
  onDelete,
}: {
  row: LevelRow;
  index: number;
  count: number;
  metadata: LevelMetadata | undefined;
  classes: Classes;
  /** The block's class choices: each row's class, rules and validation. */
  choicesView: ClassChoicesView;
  /** What the rules switch's preview asks for a target's class features. */
  switchSource: ClassSwitchSource;
  /** The warnings aimed at this level. */
  warnings: SheetWarningView[];
  /** Every warning on the sheet, which name those a version switch touches. */
  sheetWarnings: SheetWarningView[];
  warningController: Controller['warnings'];
  saveHitPoints: Controller['saveHitPoints'];
  saveClassLevel: Controller['saveClassLevel'];
  isChangingLevels: boolean;
  moveLevel: Controller['levels']['move'];
  insertLevel: Controller['levels']['insert'];
  onDelete: () => void;
}) {
  const level = index + 1;
  const headingId = useId();
  const item = useRef<HTMLLIElement>(null);
  const chosenClass = choicesView.classOf(row.state.classEntryId);
  const familyName = chosenClass
    ? findFamilyName(choicesView, row, chosenClass.name)
    : null;
  const isFirstOfClass = choicesView.firstLevelOfClass(row._id) === row._id;
  const choices = useClassLevelChoicesForm({
    classEntryId: row.state.classEntryId,
    operationId: classes.lastOperationId,
    isClassVersionChange: choicesView.isVersionChange,
    classChoices: choicesView.rowChoices,
    favoredClassBonus: row.state.favoredClassBonus,
    abilityIncrease: row.state.abilityIncrease,
    save: async (changes) => {
      await saveClassLevel(row._id, changes);
    },
  });
  const cellProps = { level, editor: choices, warnings, warningController };
  return (
    <li
      ref={item}
      id={getLevelAnchorId(row._id)}
      aria-labelledby={headingId}
      className={cn(
        'border-foreground/20 grid grid-cols-2 items-start gap-2 border-t py-2 md:gap-y-0 md:px-2 md:py-1.5',
        levelColumns,
      )}
    >
      <h3
        id={headingId}
        tabIndex={-1}
        className="col-start-1 row-start-1 w-fit self-center font-mono text-base md:self-start md:py-1.5"
      >
        Level {level}
      </h3>
      <Form {...choices.form}>
        <ClassChoiceCell
          {...cellProps}
          choicesView={choicesView}
          entryId={row._id}
          headingId={headingId}
          versionControl={
            chosenClass && familyName && isFirstOfClass ? (
              <ClassRulesControl
                entryId={row._id}
                className={familyName}
                classes={classes}
                choicesView={choicesView}
                switchSource={switchSource}
                warnings={sheetWarnings}
                disabled={isChangingLevels}
                focusAway={() => [
                  // The row's class field, its first field, then its heading.
                  item.current?.querySelector('[role="combobox"]'),
                  document.getElementById(headingId),
                ]}
              />
            ) : null
          }
          classLabel={
            chosenClass && metadata?.classLevel
              ? `${chosenClass.name} ${metadata.classLevel}`
              : null
          }
          className={cn(cell, 'md:col-start-2')}
        />
        <ClassLevelHitPoints
          level={level}
          hpGained={row.state.hpGained}
          hitDie={chosenClass?.hitDie ?? null}
          warnings={warnings}
          warningController={warningController}
          save={(hpGained) => saveHitPoints(row._id, hpGained)}
          className={cn(cell, 'md:col-start-3')}
        />
        <FavoredClassBonusCell
          {...cellProps}
          rewards={classes.favoredClassRewardsFor(row._id)}
          savedBonus={row.state.favoredClassBonus}
          savedReward={classes.savedFavoredClassRewardFor(row._id)}
          className={cn(cell, 'md:col-start-4')}
        />
        <AbilityIncreaseCell
          {...cellProps}
          isDue={metadata?.abilityIncreaseDue ?? false}
          className={cn(cell, 'md:col-start-5')}
        />
        <LevelProgress level={level} metadata={metadata} />
        <ClassLevelActions
          level={level}
          className={chosenClass?.name ?? 'Unspecified'}
          headingId={headingId}
          isFirst={index === 0}
          isLast={index === count - 1}
          isBusy={isChangingLevels}
          cellClassName={actionsCell}
          onInsertBefore={() => void insertLevel(level)}
          onMove={(position) => void moveLevel(row._id, position)}
          onDelete={onDelete}
        />
        <ChoicesFeedback
          level={level}
          editor={choices}
          className="col-span-full"
        />
      </Form>
      <CastingAdvancesCell
        entryId={row._id}
        classes={classes}
        warningController={warningController}
        className="col-span-full"
      />
      <PrerequisiteGroups
        groups={row.prerequisites}
        warningController={warningController}
        className="col-span-full"
      />
      <RowCatalogDefinition
        rowId={row._id}
        target={{ kind: 'entry', entryId: row._id }}
        compact
      />
    </li>
  );
}
