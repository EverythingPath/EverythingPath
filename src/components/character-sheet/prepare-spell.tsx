'use client';
import { useState } from 'react';
import { usePendingEdit } from '../campaign-shell/pending-edits';
import { Button } from '~/components/ui/button';
import type { useCharacterSpellsPage } from './use-character-spells-page';

type Preparations = NonNullable<
  ReturnType<typeof useCharacterSpellsPage>['preparations']
>;

// Fill only an empty ordinary slot. Replacements, restricted slots and
// two-slot preparations stay explicit in Daily tracking.
export function PrepareSpell({
  name,
  level,
  preparations,
}: {
  name: string;
  level: number;
  preparations: Preparations;
}) {
  const [saving, setSaving] = useState(false);
  usePendingEdit(saving, 'spell preparation');
  const [failed, setFailed] = useState(false);
  const { resources, saved, save } = preparations;
  const slots = resources.filter((resource) => resource.slot?.level === level);
  if (!slots.length) return null;
  const rows = saved?.data.rows ?? [];
  const available = slots.find(
    (slot) =>
      !rows.some((row) => row.key === slot.key && (row.value || row.label)),
  );
  const copies = slots.filter((slot) =>
    rows.some((row) => row.key === slot.key && row.label === name),
  ).length;
  async function prepare() {
    if (!available || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await save(saved?.revision ?? 0, {
        ...saved?.data,
        rows: [
          ...rows.filter((row) => row.key !== available.key),
          { key: available.key, label: name, value: 0 },
        ],
      });
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="col-span-full flex flex-wrap items-center gap-x-2 text-sm md:col-start-3">
      {available ? (
        <Button
          type="button"
          className="min-h-11 md:min-h-9"
          variant="outline"
          aria-label={'Prepare ' + name + ' in ' + available.name}
          disabled={saving}
          onClick={() => void prepare()}
        >
          {saving
            ? 'Preparing…'
            : 'Prepare · slot ' + (slots.indexOf(available) + 1)}
        </Button>
      ) : (
        <span className="text-muted-foreground">
          No empty slots · Edit in Daily tracking
        </span>
      )}
      <span role="status">{copies ? 'Prepared × ' + copies : ''}</span>
      {failed && (
        <span role="alert" className="text-amber-300">
          Check Daily tracking before trying again. The slot may have changed.
        </span>
      )}
    </div>
  );
}
