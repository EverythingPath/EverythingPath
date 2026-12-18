'use client';
import { useId, useState } from 'react';
import { Button } from '~/components/ui/button';
import { useSheetCatalog } from './sheet-catalog-context';
import { TrainingFields, trainingEditor } from './training-fields';
import { abundantTactics } from '~/lib/character-sheet-training';
import { Input } from '~/components/ui/input';
import { fieldAction, fieldLabel } from './sheet-parts';

/**
 * The recorded choice for a feat, trait or other choice-bearing Selection,
 * e.g. the weapon for Weapon Focus. Optional; the typed text survives a
 * refused add so it can be retried.
 */
export function CatalogChoiceForm({
  name,
  identity,
  isDisabled,
  onSubmit,
  onCancel,
}: {
  name: string;
  identity?: string;
  isDisabled: boolean;
  onSubmit: (choice: string | undefined) => void;
  onCancel: () => void;
}) {
  const [choice, setChoice] = useState('');
  const training = trainingEditor(
    useSheetCatalog()?.snapshot,
    identity === abundantTactics ? identity : undefined,
  );
  const choiceId = useId();
  const hintId = useId();
  return (
    <form
      noValidate
      aria-label={`Add ${name}`}
      className="border-foreground/20 mt-1 flex flex-col gap-1 border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (isDisabled) return;
        onSubmit(choice.trim() || undefined);
      }}
    >
      {training ? (
        <TrainingFields
          editor={training}
          value={choice}
          disabled={isDisabled}
          change={setChoice}
        />
      ) : (
        <label htmlFor={choiceId} className={fieldLabel}>
          Choice
        </label>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {!training && (
          <Input
            id={choiceId}
            type="text"
            autoComplete="off"
            value={choice}
            disabled={isDisabled}
            aria-describedby={hintId}
            className="h-11 flex-1 basis-48 md:h-8"
            onChange={(event) => setChoice(event.target.value)}
          />
        )}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Button
            type="submit"
            size="sm"
            className={fieldAction}
            disabled={isDisabled}
          >
            Add <span className="sr-only">{name}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={fieldAction}
            onClick={onCancel}
          >
            Cancel
          </Button>
        </div>
      </div>
      <p id={hintId} className="text-muted-foreground text-xs">
        Optional. Recorded with this selection.
      </p>
    </form>
  );
}
