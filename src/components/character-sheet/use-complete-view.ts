'use client';

import { useMemo, useState } from 'react';

/** Retain JSON data while pending; scope changes and explicit null clear it. */
export function useCompleteView<Value>(
  scopeKey: string,
  incoming: Value | undefined,
) {
  // Once per object: one read again with the same content stays the
  // retained value, and comparing it costs nothing on later renders.
  const content = useMemo(() => JSON.stringify(incoming), [incoming]);
  const [selected, setSelected] = useState(() => ({
    scopeKey,
    value: incoming,
    content,
  }));
  if (selected.scopeKey !== scopeKey) {
    setSelected({ scopeKey, value: incoming, content });
    return incoming;
  }
  if (
    incoming !== undefined &&
    incoming !== selected.value &&
    content !== selected.content
  ) {
    setSelected({ scopeKey, value: incoming, content });
    return incoming;
  }
  return selected.value;
}
