'use client';
import { ArrowLeft } from 'lucide-react';
import {
  GuardedLink,
  plainClick,
} from '~/components/campaign-shell/navigation-guard';
import type { BackLink as CharacterSheetBackLink } from '~/lib/campaign-routes';
import { Button } from '~/components/ui/button';

export type BackLink = {
  /** A trusted origin route, never redirect input. */
  href: CharacterSheetBackLink['href'];
  /** "Sheet" is the Spells page's one way back to its own sheet. */
  label: CharacterSheetBackLink['label'] | 'Sheet';
  onNavigate?: () => void;
};

export function SheetBack({
  back,
  compact = false,
}: {
  back: BackLink;
  compact?: boolean;
}) {
  return (
    <Button
      asChild
      variant="ghost"
      size="sm"
      className={compact ? 'size-11 shrink-0 p-0' : '-ml-2 min-h-9 px-2'}
    >
      <GuardedLink
        href={back.href}
        title={back.label}
        onClick={(event) => {
          if (back.onNavigate && plainClick(event)) {
            event.preventDefault();
            back.onNavigate();
          }
        }}
      >
        <ArrowLeft aria-hidden />{' '}
        <span className={compact ? 'sr-only' : undefined}>{back.label}</span>
      </GuardedLink>
    </Button>
  );
}
