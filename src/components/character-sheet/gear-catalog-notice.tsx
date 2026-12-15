'use client';
import { Button } from '~/components/ui/button';
import type { CatalogChoicesState } from './use-catalog-choices';

export function GearCatalogNotice({
  choices,
  label,
}: {
  choices: Exclude<CatalogChoicesState, { kind: 'ready' }>;
  label: string;
}) {
  return choices.kind === 'failed' ? (
    <div role="alert" className="flex items-center gap-2 text-sm">
      Could not load {label}.
      <Button type="button" variant="outline" onClick={choices.retry}>
        Try again
      </Button>
    </div>
  ) : (
    <p role="status" className="text-muted-foreground text-sm">
      Loading {label}…
    </p>
  );
}
