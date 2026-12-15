'use client';
import { createContext, useContext } from 'react';
import type { createWorkspace } from './store';

export type WorkspaceController = {
  store: ReturnType<typeof createWorkspace>;
  retry: () => void;
};
export const ControllerContext = createContext<WorkspaceController | null>(
  null,
);

// Null outside any Workspace owner (for example the campaign list).
export function useWorkspaceController(): WorkspaceController | null {
  return useContext(ControllerContext);
}
