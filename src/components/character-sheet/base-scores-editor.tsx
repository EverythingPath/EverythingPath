'use client';
import { usePendingEdit } from '../campaign-shell/pending-edits';
import { MaintenanceReason } from '~/components/campaign-shell/maintenance-reason';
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
import {
  calculatePointBuy,
  abilityKeys,
  abilityLabels,
  abilityTargets,
  type Ability,
  type AbilityScores,
  type CreationSettings,
} from '~/lib/character-sheet';
import { cn } from '~/lib/utils';
import { InlineWarnings } from './inline-warning';
import { SheetStatistic } from './sheet-statistic';
import {
  action,
  Block,
  fieldLabel,
  formatModifier,
  RemoteNotice,
  SaveFeedback,
} from './sheet-parts';
import type {
  SheetWarningView,
  useCharacterSheet,
} from './use-character-sheet';
import { useBaseScoresForm } from './use-sheet-forms';

type Controller = ReturnType<typeof useCharacterSheet>;
type ReadySheet = NonNullable<Controller['sheet']>;
type Abilities = ReadySheet['calculated']['abilities'];

// "{spent} / {budget} points" while the cost resolves; amber only while a
// point-buy warning is open. Under budget is a counter, not a warning.
function PointCounter({
  pointBuy,
  budget,
  dirty,
  warnings,
}: {
  pointBuy: NonNullable<ReadySheet['calculated']['pointBuy']>;
  budget: number;
  dirty: boolean;
  warnings: SheetWarningView[];
}) {
  // An open warning already gives the saved cost and budget. A draft
  // still needs its own live counter until it is saved.
  const hasOpenWarning = dirty
    ? (pointBuy.spent ?? 0) > budget
    : warnings.some((warning) => !warning.accepted);
  if (!dirty && hasOpenWarning && pointBuy.spent !== null) return null;
  return (
    <p
      className={cn(
        'font-mono text-xs',
        hasOpenWarning ? 'text-amber-300' : 'text-muted-foreground',
      )}
    >
      {pointBuy.spent === null
        ? 'Point-buy cost unresolved.'
        : `${pointBuy.spent} / ${budget} points`}
    </p>
  );
}

// Label | base input | current total | modifier, the message under the row.
const columns =
  'grid grid-cols-[minmax(0,1fr)_3.25rem_3.25rem_2.25rem] gap-x-1 sm:grid-cols-[minmax(0,1fr)_4.5rem_3.5rem_3rem] sm:gap-x-3';

type AbilityValue = Abilities[Ability];

function differsFromPermanent(current: AbilityValue, permanent: AbilityValue) {
  return (
    current.score !== permanent.score || current.modifier !== permanent.modifier
  );
}

// The permanent values, under a row whose current values differ from them
// (approved prototype's compact treatment): damage leaves the score and
// changes only the modifier, so both are compared.
function PermanentValues({
  label,
  current,
  permanent,
}: {
  label: string;
  current: AbilityValue;
  permanent: AbilityValue;
}) {
  if (!differsFromPermanent(current, permanent)) return null;
  return (
    <p className="text-muted-foreground col-span-4 flex items-baseline justify-end gap-x-2 text-xs">
      <span className={fieldLabel}>
        <span className="sr-only">{label} </span>Permanent
      </span>{' '}
      <span className="font-mono">{permanent.score}</span>{' '}
      <span className="font-mono">{formatModifier(permanent.modifier)}</span>
    </p>
  );
}

/**
 * The one permanent base-scores entry: six fields that are always present,
 * with no remove or disable control. The field holds the stored base score;
 * the total beside it is the calculated score with every adjustment, and
 * opens its breakdown. A typed draft stays in its field while its save is
 * pending.
 */
export function BaseScoresEditor({
  scores,
  abilities,
  creationSettings,
  pointBuy,
  warnings,
  warningController,
  breakdowns,
  modifierBreakdowns,
  permanent,
  save,
}: {
  scores: AbilityScores;
  abilities: Abilities;
  creationSettings: CreationSettings;
  pointBuy: ReadySheet['calculated']['pointBuy'];
  warnings: SheetWarningView[];
  warningController: Controller['warnings'];
  breakdowns: ReadySheet['calculated']['breakdowns'];
  modifierBreakdowns: ReadySheet['calculated']['abilityModifierBreakdowns'];
  /** The same abilities without Temporary Effects. */
  permanent: Abilities;
  save: Controller['saveBaseScores'];
}) {
  const maintenance = useInitialMigrationMaintenance();
  const editor = useBaseScoresForm({ scores, save });
  const isSaving = editor.status.kind === 'saving';
  const preview = useScorePreview(editor, {
    creationSettings,
    pointBuy,
    readOnly: maintenance.readOnly,
  });
  const pointBuyWarnings = warnings.filter(
    (warning) => warning.target.kind === 'pointBuy',
  );
  const hasPermanentDifference = abilityKeys.some((ability) =>
    differsFromPermanent(abilities[ability], permanent[ability]),
  );
  return (
    <Block
      anchor="sheet-scores"
      title="Ability scores"
      aside={
        preview && creationSettings.abilityMethod.kind === 'pointBuy' ? (
          <PointCounter
            pointBuy={preview}
            budget={creationSettings.abilityMethod.budget}
            dirty={editor.dirty}
            warnings={pointBuyWarnings}
          />
        ) : null
      }
    >
      <InlineWarnings
        warnings={pointBuyWarnings}
        controller={warningController}
        className="mb-2"
      />
      <Form {...editor.form}>
        <form
          noValidate
          aria-label="Ability scores"
          className="space-y-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (maintenance.readOnly) return;
            void editor.save();
          }}
        >
          <div aria-hidden className={`${columns} ${fieldLabel} pb-0.5`}>
            <span />
            <span className="text-center">Base</span>
            <span className="text-center">
              {editor.dirty ? 'Saved' : 'Current'}
            </span>
            <span className="text-center">Mod</span>
          </div>
          {abilityKeys.map((ability) => (
            <FormField
              key={ability}
              control={editor.form.control}
              name={ability}
              render={({ field, fieldState }) => (
                <FormItem
                  className={`${columns} border-foreground/10 items-center gap-y-1 border-b py-1`}
                >
                  <FormLabel className="font-mono text-base font-normal">
                    {abilityLabels[ability]}
                  </FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      data-score={ability}
                      disabled={maintenance.readOnly}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      className="h-11 px-1 text-center font-mono md:h-8"
                    />
                  </FormControl>
                  <span className="flex justify-center font-mono text-base">
                    <span className="sr-only">
                      {abilityLabels[ability]} total{' '}
                    </span>
                    <SheetStatistic
                      label={abilityLabels[ability]}
                      statistic={breakdowns[abilityTargets[ability]]}
                      target={abilityTargets[ability]}
                      isNarrow
                      className="text-base"
                    />
                  </span>
                  <span className="flex justify-center font-mono text-base">
                    <SheetStatistic
                      label={`${abilityLabels[ability]} modifier`}
                      statistic={modifierBreakdowns[ability]}
                      target={abilityTargets[ability]}
                      format={formatModifier}
                      isNarrow
                      className="text-base"
                    />
                  </span>
                  {fieldState.error && (
                    <FormMessage role="alert" className="col-span-4" />
                  )}
                  {editor.remoteFields.get(ability) &&
                    fieldState.isDirty &&
                    Number(field.value) !== scores[ability] && (
                      <div className="col-span-4 text-sm text-amber-300">
                        {abilityLabels[ability]} · Saved {scores[ability]} ·
                        Yours {field.value}
                        <button
                          type="button"
                          className="ml-2 min-h-11 underline"
                          onClick={() =>
                            editor.form.resetField(ability, {
                              defaultValue: String(scores[ability]),
                            })
                          }
                        >
                          Use saved {abilityLabels[ability]}
                        </button>
                      </div>
                    )}
                  <PermanentValues
                    label={abilityLabels[ability]}
                    current={abilities[ability]}
                    permanent={permanent[ability]}
                  />
                </FormItem>
              )}
            />
          ))}
          {hasPermanentDifference ? (
            <p className="text-muted-foreground pt-1 text-xs">
              Permanent values exclude short-duration spells, conditions,
              consumables and ability damage.
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2">
            <Button
              type="submit"
              size="sm"
              className={action}
              disabled={isSaving || maintenance.readOnly}
            >
              {isSaving ? 'Saving…' : 'Save scores'}
            </Button>
            {editor.dirty && !isSaving && (
              <span role="status" className="text-sm text-amber-300">
                Unsaved scores
              </span>
            )}
            <SaveFeedback status={editor.status} savedText="Scores saved." />
            <MaintenanceReason notice={maintenance} />
            <RemoteNotice
              isShown={editor.hasRemoteChange}
              message={
                editor.form.formState.isDirty
                  ? 'Updated by another player. Your edits are kept.'
                  : 'Updated by another player.'
              }
              subject="ability scores"
              onDismiss={editor.dismissRemoteChange}
            />
          </div>
        </form>
      </Form>
    </Block>
  );
}

function useScorePreview(
  editor: ReturnType<typeof useBaseScoresForm>,
  {
    creationSettings,
    pointBuy,
    readOnly,
  }: {
    creationSettings: CreationSettings;
    pointBuy: ReadySheet['calculated']['pointBuy'];
    readOnly: boolean;
  },
) {
  const isSaving = editor.status.kind === 'saving';
  usePendingEdit(
    editor.dirty || isSaving,
    'scores',
    readOnly || isSaving ? undefined : editor.save,
  );
  const draft = editor.form.watch();
  const preview = editor.dirty
    ? calculatePointBuy({
        abilityMethod: creationSettings.abilityMethod,
        baseModifiers: abilityKeys.map((key) => ({
          target: abilityTargets[key],
          bonusType: 'base',
          value: Number(draft[key]),
        })),
      })
    : pointBuy;
  return preview;
}
