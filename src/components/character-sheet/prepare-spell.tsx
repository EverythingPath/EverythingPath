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
  const preparation = preparations(name, level);
  if (!preparation) return null;
  const { copies, available } = preparation;
  async function prepare() {
    if (!available || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await available.prepare();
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
          {saving ? 'Preparing…' : 'Prepare · slot ' + available.number}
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
