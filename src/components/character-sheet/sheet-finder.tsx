'use client';
import { useRef, useState, useSyncExternalStore } from 'react';
import { Search } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';

type Destination = {
  key: string;
  name: string;
  element: HTMLElement;
  section: string;
};
function destinationName(element: HTMLElement) {
  if (element instanceof HTMLInputElement) return element.value;
  if (element.matches('tr'))
    return element.querySelector('th')?.firstChild?.textContent;
  return element.getAttribute('aria-label') ?? element.textContent;
}
function destinations(root: HTMLElement) {
  const links: Destination[] = [];
  for (const el of root.querySelectorAll<HTMLElement>(
    'h2,h3,h4,tr[data-skill],[data-warning-key],[data-sheet-entry]',
  )) {
    if (
      el.matches(
        '[hidden]:not(tr[data-skill]), [hidden] *, [data-sheet-entry] :is(h3, h4)',
      )
    )
      continue;
    const name = destinationName(el);
    if (!name?.trim()) continue;
    const section =
      el.closest('section')?.querySelector('h2,h3')?.textContent ?? '';
    links.push({
      key: String(links.length),
      name: name.trim(),
      element: el,
      section: el.matches('h2') || section === name ? '' : section,
    });
  }
  return links;
}

function watchConnection(notify: () => void) {
  window.addEventListener('offline', notify);
  window.addEventListener('online', notify);
  return () => {
    window.removeEventListener('offline', notify);
    window.removeEventListener('online', notify);
  };
}
export function SheetFinder({
  resetSkillFilters,
}: {
  resetSkillFilters: () => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const online = useSyncExternalStore(
    watchConnection,
    () => navigator.onLine,
    () => true,
  );
  const [links, setLinks] = useState<Destination[] | null>(null);
  const [query, setQuery] = useState('');
  const chosen = useRef<HTMLElement | null>(null);
  const results = links?.filter(({ name, section }) =>
    query.trim()
      ? name.toLowerCase().includes(query.trim().toLowerCase())
      : !section,
  );
  function jump(el: HTMLElement) {
    if (el.hidden && el.matches('tr[data-skill]')) resetSkillFilters();
    chosen.current = el;
    setLinks(null);
  }
  return (
    <>
      {!online && (
        <span role="status" className="text-sm text-amber-300">
          Offline · Keep this page open until saves finish.
        </span>
      )}
      <button
        ref={trigger}
        type="button"
        className="inline-flex min-h-11 items-center gap-1 text-sky-300 underline underline-offset-4 md:min-h-8"
        onClick={(event) => {
          const root = event.currentTarget.closest('main');
          if (root) {
            setLinks(destinations(root));
            setQuery('');
          }
        }}
      >
        <Search className="size-4" aria-hidden /> Find on sheet
      </button>
      <Dialog
        open={links !== null}
        onOpenChange={(open) => {
          if (!open) setLinks(null);
        }}
      >
        <DialogContent
          className="max-h-[90dvh] grid-rows-[auto_auto_minmax(0,1fr)]"
          onCloseAutoFocus={(event) => {
            const el = chosen.current;
            chosen.current = null;
            event.preventDefault();
            if (!el?.isConnected) {
              trigger.current?.focus();
              return;
            }
            for (
              let parent = el.parentElement;
              parent;
              parent = parent.parentElement
            )
              if (parent instanceof HTMLDetailsElement) parent.open = true;
            const focus =
              el.querySelector<HTMLElement>('input:not(:disabled)') ??
              el.querySelector<HTMLElement>('button:not(:disabled)') ??
              el;
            if (!focus.matches('a,input,button')) focus.tabIndex = -1;
            focus.focus({ preventScroll: true });
            el.scrollIntoView({ block: 'center' });
          }}
        >
          <div>
            <DialogTitle>Find on sheet</DialogTitle>
            <DialogDescription>
              Jump to a section or search for a skill, item or warning.
            </DialogDescription>
          </div>
          <Input
            type="search"
            aria-label="Find on sheet"
            placeholder="Search this character"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && results?.[0])
                jump(results[0].element);
            }}
          />
          <div className="divide-y overflow-y-auto">
            {results?.map(({ name, element, section, key }) => (
              <button
                type="button"
                key={key}
                className="hover:bg-muted flex min-h-11 w-full items-center justify-between gap-2 text-left text-sm"
                onClick={() => jump(element)}
              >
                {name}
                {section && (
                  <span className="text-muted-foreground text-xs">
                    {section}
                  </span>
                )}
              </button>
            ))}
            {!results?.length && (
              <p role="status">No matching sections or entries.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
