'use client';

import type { NavigationLink } from '~/lib/app-navigation';
import { cn } from '~/lib/utils';
import { StripLink } from './strip-link';
import { usePageStripCurrentLink } from './use-page-strip-current-link';

export function AppPageStrip({ links }: { links: NavigationLink[] }) {
  const ref = usePageStripCurrentLink(links);
  if (!links.length) return null;
  // On a character sheet, Back already targets the campaign roster and
  // the bottom Campaign tab opens Home. Keep strips with other destinations.
  const rosterOnly =
    links.some(({ key, active }) => key === 'characters' && active) &&
    links.every(({ key }) => key === 'home' || key === 'characters');
  return (
    <nav
      ref={ref}
      aria-label="Pages"
      className={cn(
        'flex gap-1 overflow-x-auto px-2 pb-1.5 [scrollbar-width:none] md:hidden',
        rosterOnly && 'group-has-[[data-sheet-summary]]/shell:hidden',
      )}
    >
      {links.map((item) => (
        <StripLink key={item.key} item={item} />
      ))}
    </nav>
  );
}
