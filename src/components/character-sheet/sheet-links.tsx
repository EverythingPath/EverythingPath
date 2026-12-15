'use client';
import { useRef, useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { Destination } from './sheet-areas';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from '~/components/ui/dialog';
export function SheetLinks({
  title,
  trigger,
  children,
  description,
  className,
  links,
  onSelect,
}: {
  title: string;
  trigger: ReactNode;
  children?: ReactNode;
  description?: string;
  className?: string;
  links?: Destination[];
  onSelect?: (destination: Destination) => void;
}) {
  const [open, setOpen] = useState(false);
  const chosen = useRef<Destination | null>(null);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className={className}
          aria-label={title}
          title={title}
        >
          {trigger}
        </button>
      </DialogTrigger>
      <DialogContent
        onCloseAutoFocus={(event) => {
          if (chosen.current && onSelect) {
            event.preventDefault();
            onSelect(chosen.current);
            chosen.current = null;
          }
        }}
        className="max-h-[85dvh] overflow-y-auto"
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className={description ? '' : 'sr-only'}>
          {description ?? 'Choose a destination on this sheet.'}
        </DialogDescription>
        <div className="divide-foreground/15 flex flex-col divide-y">
          {children}
          {links?.map((link) => (
            <button
              type="button"
              key={link.label + link.id}
              onClick={() => {
                chosen.current = link;
                setOpen(false);
              }}
              className="hover:bg-muted flex min-h-12 items-center justify-between gap-2 py-2 text-left text-sm"
            >
              <span>
                {link.label}
                {link.hint ? (
                  <span className="text-muted-foreground block text-xs">
                    {link.hint}
                  </span>
                ) : null}
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0" />
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
