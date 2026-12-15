'use client';
import type { ReactNode } from 'react';
import { Skeleton } from '~/components/ui/skeleton';
import { SheetBack, type BackLink } from './sheet-back';
export type { BackLink } from './sheet-back';

// The full sheet places Back beside the name. Standalone pages and the
// loading fallback reserve a separate row for it.
export function CharacterSheetFrame({
  back,
  children,
}: {
  back?: BackLink | null;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-4 md:px-6 md:pb-6">
      {back !== undefined && (
        <div className="mb-2 pt-2 md:pt-3">
          {back ? (
            <SheetBack back={back} />
          ) : (
            <Skeleton aria-hidden className="h-9 w-40" />
          )}
        </div>
      )}
      {children}
    </main>
  );
}

// The sheet's shape while it loads: the summary row over the three blocks.
export function CharacterSheetSkeleton({ back }: { back: BackLink | null }) {
  return (
    <CharacterSheetFrame back={back}>
      <div
        role="status"
        aria-label="Loading character sheet…"
        className="space-y-3"
      >
        <div
          aria-hidden
          className="border-foreground/15 flex flex-col gap-2 border-b pb-2 md:flex-row md:items-end md:justify-between"
        >
          <Skeleton className="h-7 w-48" />
          <div className="flex gap-3">
            <Skeleton className="h-10 w-12" />
            <Skeleton className="h-10 w-12" />
            <Skeleton className="h-10 w-12" />
          </div>
        </div>
        <Skeleton aria-hidden className="h-20 rounded-none" />
        <Skeleton aria-hidden className="h-40 rounded-none" />
        <Skeleton aria-hidden className="h-64 rounded-none lg:w-5/12" />
      </div>
    </CharacterSheetFrame>
  );
}
