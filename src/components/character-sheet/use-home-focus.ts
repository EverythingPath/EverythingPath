'use client';
import {
  useCallback,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
} from 'react';

/**
 * Focus never falls to the page. A list area has one home element for its
 * state (docs/catalog-kind-pickers-ui-contract.md, Focus): the search field
 * or the checked card when ready, the status line when loading or empty,
 * Try again when failed (the caller gives it `setHome`). Opening and Try
 * again move focus home. After every change of the root, if the element that
 * last had focus in it can no longer hold it (it has left the root, or it is
 * disabled) and focus is not elsewhere on the page, focus goes to the first
 * that can take it: the home element, then the root itself. An element that
 * stays and can take focus keeps it, and focus outside the root is never
 * taken. `isHomeAskedOnMount: false` leaves focus alone on mount, for a root
 * that is not opened by the player.
 */
export function useHomeFocus({ isHomeAskedOnMount = true } = {}) {
  const root = useRef<HTMLDivElement>(null);
  const home = useRef<HTMLElement | null>(null);
  const lastFocused = useRef<EventTarget | null>(null);
  const isHomeAsked = useRef(isHomeAskedOnMount);
  /** An element can hold focus while it is in the root and enabled. */
  const isFocusHolder = useCallback(
    (element: HTMLElement | null) =>
      element !== null &&
      root.current?.contains(element) === true &&
      !element.matches(':disabled'),
    [],
  );
  const focusHome = useCallback(() => {
    isHomeAsked.current = false;
    (isFocusHolder(home.current) ? home.current : root.current)?.focus();
  }, [isFocusHolder]);
  useLayoutEffect(() => {
    // A root not yet in the document (a panel's portal) keeps the ask.
    if (!root.current) return;
    const focused = lastFocused.current;
    const active = document.activeElement;
    // A browser drops focus from a disabled control to the body; jsdom
    // keeps it there.
    const isLost =
      focused instanceof Element &&
      !(focused instanceof HTMLElement && isFocusHolder(focused)) &&
      (active === null || active === document.body || active === focused);
    if (!isHomeAsked.current && !isLost) return;
    focusHome();
  });
  return {
    root,
    setHome: useCallback((element: HTMLElement | null) => {
      home.current = element;
    }, []),
    /** Focus goes home once the root has rendered its new state. */
    askHome: () => {
      isHomeAsked.current = true;
    },
    /** Focus goes home now: for a panel whose content has just opened. */
    focusHome,
    onFocus: (event: FocusEvent<HTMLDivElement>) => {
      lastFocused.current = event.target;
    },
    onBlur: (event: FocusEvent<HTMLDivElement>) => {
      const next = event.relatedTarget;
      if (next instanceof Node && event.currentTarget.contains(next)) return;
      // Focus left the root: it is not taken back. A removed element (no
      // longer in the document) stays recorded, so the change that removed
      // it sends focus on; a disabled one is blurred by the change that
      // disabled it, which sends focus on before this runs.
      const left = event.target;
      queueMicrotask(() => {
        if (left.isConnected && lastFocused.current === left)
          lastFocused.current = null;
      });
    },
  };
}

/** An element still on the page that can take focus now. */
function canTakeFocus(
  element: Element | null | undefined,
): element is HTMLElement {
  return (
    element instanceof HTMLElement &&
    element.isConnected &&
    !element.matches(':disabled')
  );
}

/**
 * A panel's open state that closes by itself, as Cancel closes it, when
 * `mustClose` holds while it is open: its answer left ready, or maintenance
 * began. Once that close is committed, `onClosed` runs; then, if focus fell
 * to the page with the panel, the first of `focusAway()` that can take
 * focus takes it (the panel's trigger, then what stands in for it). Focus
 * elsewhere on the page is left alone.
 */
export function useSelfClosingPanel({
  mustClose,
  focusAway,
  onClosed,
}: {
  mustClose: boolean;
  focusAway: () => readonly (Element | null | undefined)[];
  onClosed?: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [closings, setClosings] = useState(0);
  if (isOpen && mustClose) {
    setIsOpen(false);
    setClosings((count) => count + 1);
  }
  const closed = useEffectEvent(() => {
    onClosed?.();
    const active = document.activeElement;
    if (active && active !== document.body) return;
    focusAway().find(canTakeFocus)?.focus();
  });
  useLayoutEffect(() => {
    if (closings > 0) closed();
  }, [closings]);
  return { isOpen, setIsOpen };
}
