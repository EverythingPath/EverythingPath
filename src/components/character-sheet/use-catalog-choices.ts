'use client';

import { api } from '@convex/_generated/api';
import { useConvex } from 'convex/react';
import type { FunctionArgs, FunctionReturnType } from 'convex/server';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import type { CharacterScope } from './character-scope';
import type { CharacterSheetSnapshot } from './use-character-sheet';

/** Every kind a picker may load; the Spell browser lists the Spells. */
export type CatalogChoiceKind = Exclude<
  FunctionArgs<typeof api.catalogChoices.byKind>['kind'],
  'spell'
>;

/** What a picker loads: one kind, or the definitions among some IDs. */
export type CatalogChoicesRequest =
  | { kind: 'byKind'; definitionKind: CatalogChoiceKind }
  | { kind: 'byIds'; ids: readonly string[] };

type KindAnswer = NonNullable<
  FunctionReturnType<typeof api.catalogChoices.byKind>
>;
type IdsAnswer = NonNullable<
  FunctionReturnType<typeof api.catalogChoices.byIds>
>;

/** The answer for the sheet's own release. */
export type CatalogChoicesReady = {
  kind: 'ready';
  definitions: KindAnswer['definitions'];
  heldDefinitionIds: KindAnswer['heldDefinitionIds'];
};

/**
 * A picker's catalog choices: `closed` asks and keeps nothing; `loading`
 * until the answer for the sheet's own release arrives; `ready` with it;
 * `failed` when the query refused or errored, kept here rather than thrown,
 * with `retry`, the same function on every render.
 */
export type CatalogChoicesState =
  | { kind: 'closed' }
  | { kind: 'loading' }
  | CatalogChoicesReady
  | { kind: 'failed'; retry: () => void };

/**
 * The same for IDs: `ready` also names the IDs the list does not hold, and
 * `retry` to ask again for a view that reads a missing ID as a failure.
 */
export type CatalogChoicesByIdsState =
  | Exclude<CatalogChoicesState, CatalogChoicesReady>
  | (CatalogChoicesReady & {
      missingIds: IdsAnswer['missingIds'];
      retry: () => void;
    });

type SheetCatalogView = NonNullable<CharacterSheetSnapshot['catalogView']>;

/**
 * What the hook reads of the sheet: its Character, its release and, while
 * the sheet still holds it, its catalog list with the held IDs.
 */
export type SheetRelease = {
  character: Pick<CharacterSheetSnapshot['character'], '_id'>;
  catalogView?: Pick<SheetCatalogView, 'releaseNumber'> &
    Partial<Pick<SheetCatalogView, 'definitions' | 'heldDefinitionIds'>>;
};

type ByKindRequest = Extract<CatalogChoicesRequest, { kind: 'byKind' }>;
type ByIdsRequest = Extract<CatalogChoicesRequest, { kind: 'byIds' }>;
type ChoicesInput<Request extends CatalogChoicesRequest> = {
  scope: CharacterScope;
  snapshot: SheetRelease | null | undefined;
  request: Request;
  isOpen: boolean;
};

type Question = ReturnType<typeof questionFor>;

function questionFor(
  scope: CharacterScope,
  characterId: string,
  request: CatalogChoicesRequest,
) {
  const args = {
    ...(scope.organizationId === undefined
      ? {}
      : { organizationId: scope.organizationId }),
    ...(scope.campaignId === undefined ? {} : { campaignId: scope.campaignId }),
    characterId,
  };
  return request.kind === 'byKind'
    ? {
        kind: 'byKind' as const,
        args: { ...args, kind: request.definitionKind },
      }
    : { kind: 'byIds' as const, args: { ...args, ids: [...request.ids] } };
}

type ConvexClient = NonNullable<ReturnType<typeof useConvex>>;

/** What the subscription has heard: nothing yet, or the client's result. */
type Heard = { kind: 'waiting' } | { kind: 'answered'; result: unknown };
const waiting: Heard = { kind: 'waiting' };

/**
 * One subscription to one question, answered only by an update that arrives
 * after it subscribed: the Convex client keeps a query's result after its
 * last subscriber leaves, until its next transition, so a result read at
 * once may be the answer to an earlier subscription. The repository's query
 * client waits the same way when it restarts a failed query
 * (`restartFailedSubscription`, src/lib/convex-query-client.ts). A failure
 * is read as the `Error` the client throws, never thrown on.
 */
function createSubscription(convex: ConvexClient, question: Question) {
  const watch =
    question.kind === 'byKind'
      ? convex.watchQuery(api.catalogChoices.byKind, question.args)
      : convex.watchQuery(api.catalogChoices.byIds, question.args);
  let heard = waiting;
  return {
    subscribe(listener: () => void) {
      return watch.onUpdate(() => {
        try {
          heard = { kind: 'answered', result: watch.localQueryResult() };
        } catch (error) {
          heard = {
            kind: 'answered',
            result: error instanceof Error ? error : new Error(String(error)),
          };
        }
        listener();
      });
    },
    read: () => heard,
  };
}
type Subscription = ReturnType<typeof createSubscription>;

const noSubscription = {
  subscribe: () => () => undefined,
  read: () => waiting,
};

/**
 * A new subscription whenever the question or the attempt changes, the same
 * one otherwise. React drops the old subscription before it adds the new
 * one, so a question asked again reaches the server again.
 */
function useSubscription(
  convex: ConvexClient,
  question: Question | null,
  attempt: number,
): Subscription | typeof noSubscription {
  const key =
    question === null ? null : JSON.stringify([question.args, attempt]);
  const [held, setHeld] = useState<{
    key: string | null;
    subscription: Subscription | typeof noSubscription;
  }>(() => ({
    key,
    subscription: question
      ? createSubscription(convex, question)
      : noSubscription,
  }));
  if (held.key === key) return held.subscription;
  const next = {
    key,
    subscription: question
      ? createSubscription(convex, question)
      : noSubscription,
  };
  setHeld(next);
  return next.subscription;
}

function isAnswer(result: unknown): result is KindAnswer | IdsAnswer {
  return (
    typeof result === 'object' && result !== null && 'definitions' in result
  );
}

/**
 * What one answer reads as: a failure, nothing yet, another release's
 * answer, or the sheet's own.
 */
function readAnswer(
  result: unknown,
  {
    releaseNumber,
    retry,
  }: {
    releaseNumber: number | null | undefined;
    retry: () => void;
  },
): CatalogChoicesState | CatalogChoicesByIdsState {
  if (result instanceof Error) return { kind: 'failed', retry };
  if (!isAnswer(result) || result.releaseNumber !== releaseNumber)
    return { kind: 'loading' };
  const ready: CatalogChoicesReady = {
    kind: 'ready',
    definitions: result.definitions,
    heldDefinitionIds: result.heldDefinitionIds,
  };
  return 'missingIds' in result
    ? { ...ready, missingIds: result.missingIds, retry }
    : ready;
}

/**
 * `items`, or the array kept from before while it holds the same items in
 * the same order, so a view memoized on the array stays put.
 */
function useSameItems<Items extends readonly unknown[]>(
  items: Items | undefined,
) {
  const [kept, setKept] = useState(items);
  const isSame = hasSameItems(kept, items);
  if (!isSame) setKept(items);
  return isSame ? kept : items;
}

function hasSameItems(
  kept: readonly unknown[] | undefined,
  items: readonly unknown[] | undefined,
) {
  if (kept === items) return true;
  // One of them undefined, or arrays of other lengths.
  if (kept?.length !== items?.length) return false;
  return Boolean(kept?.every((item, index) => item === items?.[index]));
}

/**
 * One kind's choices from the catalog list the sheet holds: the list's
 * definitions of that kind, in its order, and the held IDs among them.
 * Undefined for a request by IDs, with none, or without a list. The list is
 * the same decision as
 * `catalogChoices.byKind`'s over the same sources (the Character's own
 * rows, its campaign's and the release's globals), read by sources a sheet
 * write does not read again but for the Character's own
 * (`useCompleteCharacterSheet`).
 */
function useListedChoices(
  view: SheetRelease['catalogView'],
  request: CatalogChoicesRequest | undefined,
): CatalogChoicesReady | undefined {
  const kind = request?.kind === 'byKind' ? request.definitionKind : undefined;
  const listed = view?.definitions;
  const held = view?.heldDefinitionIds;
  const definitions = useSameItems(
    useMemo(
      () =>
        kind === undefined
          ? undefined
          : listed?.filter((row) => row.detail.kind === kind),
      [listed, kind],
    ),
  );
  const heldDefinitionIds = useSameItems(
    useMemo(() => {
      if (!definitions) return undefined;
      const ids = new Set<string>(definitions.map((row) => row._id));
      return (held ?? []).filter((id) => ids.has(id));
    }, [definitions, held]),
  );
  return useMemo(
    () =>
      definitions && heldDefinitionIds
        ? { kind: 'ready', definitions, heldDefinitionIds }
        : undefined,
    [definitions, heldDefinitionIds],
  );
}

/**
 * The catalog choices a picker shows, loaded when it opens
 * (`catalogChoices.byKind` or `byIds`) and dropped when it closes:
 * docs/catalog-kind-pickers-ui-contract.md. A kind is answered from the
 * sheet's catalog list while the sheet holds one, and asks nothing: a
 * `byKind` subscription reads the Character, so it would read the kind
 * again on every sheet write for rows the sheet already has. An answer
 * whose release is not the sheet's is dropped and reads `loading` until the
 * sheet's own release's answer arrives, as the Spell browser does
 * (`use-character-spell-browser.ts`).
 * From each ask (opening, `retry`, another kind or other IDs) it reads
 * `loading` until the new subscription's first answer. A failed query stays
 * here as `failed`, where `useQuery` would throw it to the route's error
 * page; `retry` subscribes again, so the server runs the query again.
 */
export function useCatalogChoices(
  input: ChoicesInput<ByKindRequest>,
): CatalogChoicesState;
export function useCatalogChoices(
  input: ChoicesInput<ByIdsRequest>,
): CatalogChoicesByIdsState;
export function useCatalogChoices(
  input: ChoicesInput<CatalogChoicesRequest>,
): CatalogChoicesState | CatalogChoicesByIdsState;
export function useCatalogChoices({
  scope,
  snapshot,
  request,
  isOpen,
}: ChoicesInput<CatalogChoicesRequest>):
  | CatalogChoicesState
  | CatalogChoicesByIdsState {
  const listed = useListedChoices(
    snapshot?.catalogView,
    isOpen ? request : undefined,
  );
  const asked = useAskedChoices({
    scope,
    snapshot,
    request,
    isOpen: isOpen && !listed,
  });
  return listed ?? asked;
}

/** The choices asked of the server: `closed` while `isOpen` is false. */
function useAskedChoices({
  scope,
  snapshot,
  request,
  isOpen,
}: ChoicesInput<CatalogChoicesRequest>):
  | CatalogChoicesState
  | CatalogChoicesByIdsState {
  const convex = useConvex();
  if (convex === undefined)
    throw new Error('useCatalogChoices must be used under ConvexProvider');
  const [attempt, setAttempt] = useState(0);
  // One function for the hook's life, so a view memoized on it stays put.
  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  const characterId = isOpen ? snapshot?.character._id : undefined;
  const question =
    characterId === undefined ? null : questionFor(scope, characterId, request);
  const subscription = useSubscription(convex, question, attempt);
  const heard = useSyncExternalStore(
    subscription.subscribe,
    subscription.read,
    subscription.read,
  );
  if (characterId === undefined) return { kind: 'closed' };
  if (heard.kind === 'waiting') return { kind: 'loading' };
  return readAnswer(heard.result, {
    releaseNumber: snapshot?.catalogView?.releaseNumber,
    retry,
  });
}
