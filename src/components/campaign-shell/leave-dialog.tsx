'use client';
import type { Departure } from './navigation-guard';
import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '~/components/ui/dialog';
import type { PendingEdit } from './pending-edits';

export function LeaveDialog({
  blocked,
  saving,
  pending,
  workspacePending,
  saveAndLeave,
  leave,
  close,
}: {
  blocked: Departure | null;
  saving: boolean;
  pending: PendingEdit[];
  workspacePending: boolean;
  saveAndLeave: (departure: Departure) => Promise<void>;
  leave: (departure: Departure) => void;
  close: () => void;
}) {
  const hasDrafts = pending.length > 0;
  const canSave =
    hasDrafts && pending.every((edit) => edit.save) && !workspacePending;
  return (
    <Dialog
      open={blocked !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {hasDrafts ? 'Check character changes' : 'Changes are still saving'}
          </DialogTitle>
          <DialogDescription>
            {hasDrafts
              ? 'Changes to ' +
                [...new Set(pending.map((edit) => edit.label))].join(', ') +
                ' were pending when you tried to leave. You may lose any unsaved edits.'
              : 'Leaving now may lose changes that have not finished saving. Wait a moment, or leave anyway.'}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            {hasDrafts ? 'Keep editing' : 'Stay'}
          </Button>
          {blocked && canSave && (
            <Button
              disabled={saving}
              onClick={() => void saveAndLeave(blocked)}
            >
              {saving ? 'Saving…' : 'Save and leave'}
            </Button>
          )}
          <Button
            variant="destructive"
            disabled={saving}
            onClick={() => {
              const departure = blocked;
              close();
              if (departure) leave(departure);
            }}
          >
            {canSave ? 'Discard and leave' : 'Leave anyway'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
