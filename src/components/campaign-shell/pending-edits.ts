'use client';
import { createContext, useContext, useLayoutEffect } from 'react';

export type PendingEdit = { label: string; save?: () => Promise<void> };
export const PendingEdits = createContext<Set<PendingEdit> | null>(null);

// The shell stays mounted while individual editors open, collapse and close.
export function usePendingEdit(
  pending: boolean,
  label: string,
  save?: () => Promise<void>,
) {
  const edits = useContext(PendingEdits);
  useLayoutEffect(() => {
    if (!pending || !edits) return;
    const entry = { label, save };
    edits.add(entry);
    return () => {
      edits.delete(entry);
    };
  }, [edits, pending, label, save]);
}
