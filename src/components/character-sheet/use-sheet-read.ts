'use client';

import type { api } from '@convex/_generated/api';
import { useQueries, type RequestForQueries } from 'convex/react';
import type { FunctionArgs, FunctionReturnType } from 'convex/server';
import { ConvexError } from 'convex/values';
import { useMemo, useState } from 'react';

type SheetRead =
  | typeof api.characterSheet.read
  | typeof api.characterSheetLinkedInputs.list;

/**
 * Keep the editor mounted during a single transient read timeout. A fresh
 * subscription avoids reusing a failure cached by another subscriber.
 * Callers memoize their request by the primitive scope and projection.
 */
export function useSheetRead<Query extends SheetRead>(
  request: { query: Query; args: FunctionArgs<Query> } | null,
) {
  const key = request && JSON.stringify(request.args);
  const [retried, setRetried] = useState<string | null>(null);
  const recovering = retried === key;
  const queries = useMemo((): RequestForQueries => {
    if (!request) return {};
    return {
      sheet: {
        query: request.query,
        args: recovering ? { ...request.args, retryRead: true } : request.args,
      },
    };
  }, [request, recovering]);
  const results: {
    sheet?: FunctionReturnType<Query> | Error;
  } = useQueries(queries);
  const read = results.sheet;
  if (!(read instanceof Error)) return read;
  if (
    recovering ||
    read instanceof ConvexError ||
    !read.message.includes('Function execution timed out (maximum duration:')
  )
    throw read;
  setRetried(key);
  return undefined;
}
