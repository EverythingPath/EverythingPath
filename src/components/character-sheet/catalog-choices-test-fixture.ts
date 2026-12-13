import { api } from '@convex/_generated/api';
import { act } from '@testing-library/react';
import type { FunctionReference } from 'convex/server';
import { convexNames } from '../../../tests/convex-names';

// A stand-in for the Convex client as far as `useCatalogChoices` can tell
// (PRD #251), for tests that mock `convex/react`:
//
//   vi.mock('convex/react', async () => ({
//     useConvex: (await import('./catalog-choices-test-fixture'))
//       .useFakeConvex,
//   }));
//
// It behaves as Convex's client does (convex 1.45, `browser/sync`): one
// subscription per function and arguments, shared by every watch of them,
// asked of the server when its first subscriber arrives and dropped with its
// last; a result stays readable after its last subscriber leaves until the
// next transition rebuilds the results from the subscribed queries; a read
// of a failed query throws a new `Error` each time; and a watch's `onUpdate`
// runs when a transition changes its query's result.
// `answerCatalogChoices` plays the server: each call is one transition.

const nameOf = convexNames({
  byKind: api.catalogChoices.byKind,
  byIds: api.catalogChoices.byIds,
});

type Result = { value: unknown };

/** What the server was asked, and what the client holds. */
export const catalogChoicesServer = {
  /** Each time a subscription reached the server, in order. */
  asks: [] as { name: string; args: object }[],
  /** The update callbacks of each subscribed query. */
  subscribers: new Map<string, Set<() => void>>(),
  /** The server's latest answer to each subscribed query. */
  answers: new Map<string, Result>(),
  /** What the client reads, as of the last transition. */
  results: new Map<string, Result>(),
};

/** Call in `beforeEach`. */
export function resetCatalogChoicesServer() {
  catalogChoicesServer.asks = [];
  catalogChoicesServer.subscribers.clear();
  catalogChoicesServer.answers.clear();
  catalogChoicesServer.results.clear();
}

function tokenOf(name: string, args: object) {
  return JSON.stringify([name, args]);
}

function transition() {
  const { subscribers, answers, results } = catalogChoicesServer;
  const next = new Map(
    [...answers].filter(([token]) => subscribers.has(token)),
  );
  const changed = [...next].filter(
    ([token, result]) => results.get(token) !== result,
  );
  catalogChoicesServer.results = next;
  for (const [token] of changed)
    for (const callback of subscribers.get(token) ?? []) callback();
}

const fakeConvex = {
  watchQuery(query: FunctionReference<'query'>, args: object = {}) {
    const name = nameOf(query);
    const token = tokenOf(name, args);
    return {
      onUpdate(callback: () => void) {
        const { subscribers, answers } = catalogChoicesServer;
        const callbacks = subscribers.get(token) ?? new Set<() => void>();
        if (callbacks.size === 0)
          catalogChoicesServer.asks.push({ name, args });
        callbacks.add(callback);
        subscribers.set(token, callbacks);
        return () => {
          callbacks.delete(callback);
          if (callbacks.size > 0) return;
          subscribers.delete(token);
          answers.delete(token);
        };
      },
      localQueryResult() {
        const result = catalogChoicesServer.results.get(token);
        if (result?.value instanceof Error)
          throw new Error(result.value.message);
        return result?.value;
      },
    };
  },
};

/** `useConvex`'s stand-in: the one fake client. */
export function useFakeConvex() {
  return fakeConvex;
}

/**
 * The server answers (or, with an `Error`, refuses) the subscribed query
 * `name` with `args`, as `catalogChoices.byKind` or `byIds` would, in one
 * transition. An answer to a query nobody subscribes is dropped.
 */
export function answerCatalogChoices(
  name: 'byKind' | 'byIds',
  args: object,
  value: unknown,
) {
  act(() => {
    const token = tokenOf(name, args);
    if (catalogChoicesServer.subscribers.has(token))
      catalogChoicesServer.answers.set(token, { value });
    transition();
  });
}
