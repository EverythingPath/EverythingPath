'use client';
import { Columns2 } from 'lucide-react';
import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '~/components/ui/dialog';
import { cn } from '~/lib/utils';
import { LevelOptions, type LevelOptionsProps } from './level-options';
import { action } from './sheet-parts';

export function LevelComparisonDialog(props: LevelOptionsProps) {
  const { snapshot, classes, levels } = props;
  const many = classes.length > 2;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={levels.status.kind === 'saving'}
          className={action}
        >
          <Columns2 aria-hidden />
          {classes.length > 1 ? 'Compare classes' : 'Preview level'}
        </Button>
      </DialogTrigger>
      <DialogContent
        className={cn(
          many && 'lg:max-w-5xl',
          'flex max-h-[95dvh] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-clip p-0 [font-family:system-ui,sans-serif] sm:max-w-2xl [&_[data-slot=dialog-close]]:top-1 [&_[data-slot=dialog-close]]:right-1 [&_[data-slot=dialog-close]]:grid [&_[data-slot=dialog-close]]:size-11 [&_[data-slot=dialog-close]]:place-items-center',
        )}
      >
        <div className="border-foreground/15 shrink-0 border-b py-3 pr-12 pl-3 sm:pl-5">
          <DialogTitle
            className="truncate font-sans leading-tight"
            title={snapshot.character.name}
          >
            Level {snapshot.calculated.level + 1} · {snapshot.character.name}
          </DialogTitle>
          <DialogDescription className="mt-1 text-[13px] leading-snug [@media(max-height:450px)]:sr-only">
            {many
              ? 'Select one class to preview or two to compare.'
              : 'Choose a class below. You can enter HP now or later.'}
          </DialogDescription>
        </div>
        <LevelOptions {...props} />
      </DialogContent>
    </Dialog>
  );
}
