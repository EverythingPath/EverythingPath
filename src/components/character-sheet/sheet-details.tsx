'use client';
import { useState } from 'react';
import { usePendingEdit } from '../campaign-shell/pending-edits';
import { useInitialMigrationMaintenance } from '../use-initial-migration-maintenance';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { formatCharacterKind } from '~/lib/character-kind';
import { classifyWriteFailure } from '~/lib/write-outcome';
import { Block } from './sheet-parts';
import type { useCharacterSheet } from './use-character-sheet';

type Save = ReturnType<typeof useCharacterSheet>['saveDetails'];
type Details = Parameters<Save>[0];

type Draft = { before: Details; values: Details };

function hasConflict(draft: Draft | null, saved: Details) {
  return (
    draft !== null &&
    (draft.before.name !== saved.name ||
      draft.before.kind !== saved.kind ||
      draft.before.description !== saved.description)
  );
}

function reconcile(draft: Draft, saved: Details): Draft {
  const { before, values } = draft;
  return {
    before: saved,
    values: {
      name: values.name === before.name ? saved.name : values.name,
      kind: values.kind === before.kind ? saved.kind : values.kind,
      description:
        values.description === before.description
          ? saved.description
          : values.description,
    },
  };
}

function useDetailsDraft(saved: Details, save: Save) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const maintenance = useInitialMigrationMaintenance();
  const disabled = saving || maintenance.readOnly;
  const conflict = hasConflict(draft, saved);
  const canSave = !disabled && !conflict;
  function change(patch: Partial<Details>) {
    setError('');
    setDraft((current) => ({
      before: current?.before ?? saved,
      values: { ...(current?.values ?? saved), ...patch },
    }));
  }
  async function submit() {
    if (!draft || !canSave) return;
    setSaving(true);
    try {
      await save(draft.before, draft.values);
      setDraft(null);
      setError('');
    } catch (cause) {
      const failure = classifyWriteFailure(cause);
      setError(
        failure.kind === 'unknown'
          ? 'Save unconfirmed. Check the saved details before trying again.'
          : (failure.message ?? 'Could not save character details.'),
      );
      throw cause;
    } finally {
      setSaving(false);
    }
  }
  usePendingEdit(
    Boolean(draft),
    'character details',
    canSave ? submit : undefined,
  );
  const values = draft ? draft.values : saved;
  function replaceDraft(next: Draft | null) {
    setDraft(next);
    setError('');
  }
  const valid = Boolean(values.name.trim() && draft && canSave);
  return {
    values,
    change,
    disabled,
    submit,
    conflict,
    draft,
    replaceDraft,
    saving,
    valid,
    maintenance,
    error,
  };
}

export function SheetDetails({ saved, save }: { saved: Details; save: Save }) {
  const {
    values,
    change,
    disabled,
    submit,
    conflict,
    draft,
    replaceDraft,
    saving,
    valid,
    maintenance,
    error,
  } = useDetailsDraft(saved, save);
  return (
    <Block anchor="sheet-record" title="Character details">
      <form
        data-find="Edit name, kind and notes"
        className="max-w-xl space-y-3 text-sm"
        onSubmit={(event) => {
          event.preventDefault();
          void submit().catch(() => {
            /* The form displays the failure. */
          });
        }}
      >
        <fieldset className="space-y-3" disabled={disabled}>
          <label className="grid gap-1">
            Name
            <Input
              required
              value={values.name}
              onChange={(event) => change({ name: event.target.value })}
            />
          </label>
          <label className="grid gap-1">
            Kind
            <select
              className="bg-field border-input min-h-11 border px-3"
              value={values.kind}
              onChange={(event) =>
                change({ kind: event.target.value === 'pc' ? 'pc' : 'npc' })
              }
            >
              <option value="pc">{formatCharacterKind('pc')}</option>
              <option value="npc">{formatCharacterKind('npc')}</option>
            </select>
          </label>
          <label className="grid gap-1">
            Notes
            <Textarea
              value={values.description}
              onChange={(event) => change({ description: event.target.value })}
            />
          </label>
          {conflict && draft && (
            <div role="alert" className="space-y-2 wrap-anywhere">
              <p className="text-amber-300">
                Another player changed these details. Review the saved version
                before saving your edits.
              </p>
              <p>
                {saved.name} · {formatCharacterKind(saved.kind)}
              </p>
              <p className="whitespace-pre-wrap">
                {saved.description.trim() ? saved.description : 'No notes'}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => replaceDraft(reconcile(draft, saved))}
              >
                Merge my edits
              </Button>
            </div>
          )}{' '}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!valid}>
              {saving ? 'Saving…' : 'Save details'}
            </Button>
            {draft && (
              <Button
                type="button"
                variant="outline"
                onClick={() => replaceDraft(null)}
              >
                Discard edits
              </Button>
            )}
          </div>
        </fieldset>
        {maintenance.readOnly && <p>{maintenance.message}</p>}
        {error && (
          <p role="alert" className="text-amber-300">
            {error}
          </p>
        )}
      </form>
    </Block>
  );
}
