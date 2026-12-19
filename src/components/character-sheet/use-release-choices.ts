'use client';

import { useMemo, useState } from 'react';
import { useQueries, useQuery, type RequestForQueries } from 'convex/react';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import type { FunctionArgs, FunctionReturnType } from 'convex/server';

type ReleaseScope = FunctionArgs<typeof api.catalogChoices.releaseParts>;
type ReleasePlan = FunctionReturnType<typeof api.catalogChoices.releaseParts>;
type PartArgs = FunctionArgs<typeof api.catalogChoices.releasePart>;
type ReleasePart = FunctionReturnType<typeof api.catalogChoices.releasePart>;

/** The plan last read for a scope, and whether its parts answered it whole. */
type HeldPlan = { scope: ReleaseScope; plan: ReleasePlan; isSettled: boolean };

/**
 * A part's key among the subscriptions: its kind and where its window
 * starts, which no other window of a plan shares. A window keeps its key,
 * and with it its subscription, when a plan lists others before it.
 */
const partKey = ({ kind, after }: ReleasePlan['parts'][number]) =>
  `${kind}:${after}`;

/** The held plan when it was read for `scope`, whichever object names it. */
function keptFor(held: HeldPlan | undefined, scope: ReleaseScope | undefined) {
  const isKept =
    held !== undefined &&
    scope !== undefined &&
    held.scope.campaignId === scope.campaignId &&
    held.scope.organizationId === scope.organizationId;
  return isKept ? held : undefined;
}

/**
 * The parts' answers joined in the plan's order: undefined while one is
 * unanswered, outgrew its window or answers for another release than the
 * plan's; the failure of one that failed.
 */
function joinParts(
  plan: ReleasePlan | undefined,
  answers: Record<string, ReleasePart | Error | undefined>,
) {
  if (!plan) return undefined;
  const definitions: ReleasePart['definitions'] = [];
  const heldDefinitionIds: ReleasePart['heldDefinitionIds'] = [];
  let isPending = false;
  for (const window of plan.parts) {
    const part = answers[partKey(window)];
    if (part instanceof Error) return part;
    if (!part?.isComplete || part.releaseNumber !== plan.releaseNumber)
      isPending = true;
    else {
      for (const row of part.definitions) definitions.push(row);
      for (const id of part.heldDefinitionIds) heldDefinitionIds.push(id);
    }
  }
  return isPending
    ? undefined
    : { releaseNumber: plan.releaseNumber, definitions, heldDefinitionIds };
}

/**
 * The plan to read the parts by: the one listed now, else the kept one. A
 * kept plan whose parts answered is not read again; while one whose parts
 * stopped agreeing is, it keeps its parts subscribed.
 */
function useListedPlan(
  scope: ReleaseScope | undefined,
  kept: HeldPlan | undefined,
) {
  const listed = useQuery(
    api.catalogChoices.releaseParts,
    scope && !kept?.isSettled ? scope : 'skip',
  );
  return scope ? (listed ?? kept?.plan) : undefined;
}

/** The plan's parts, one subscription each, joined; a failed part throws. */
function usePartChoices(plan: ReleasePlan | undefined, scope: ReleaseScope) {
  const requests = useMemo(() => {
    const queries: RequestForQueries = {};
    for (const part of plan?.parts ?? []) {
      const args: PartArgs = { ...scope, part };
      queries[partKey(part)] = { query: api.catalogChoices.releasePart, args };
    }
    return queries;
  }, [plan, scope]);
  const answers: Record<string, ReleasePart | Error | undefined> =
    useQueries(requests);
  const choices = useMemo(() => joinParts(plan, answers), [plan, answers]);
  if (choices instanceof Error) throw choices;
  return choices;
}

/**
 * The release's global choices for a sheet's pickers, read in the bounded
 * parts `catalogChoices.releaseParts` lists, one subscription each. No part
 * reads the Character, so a sheet edit reads none of them again. Undefined
 * until every part answers complete for the plan's release: a part read
 * across a release activation waits for the subscriptions to agree. A
 * failed part throws to the route's error page, as `useQuery` does.
 *
 * Under a selected release the plan is read until its parts answer, then
 * kept: a part's window ends at a stored row, so the identities stored for
 * the next release are in none, and reading the plan again for each of them
 * would cost an open sheet every stored global. A part that stops agreeing
 * (the release changed) has the plan read again. With no release selected
 * the stored globals are the list, and the plan stays subscribed to hold a
 * new one; so does a plan of no part, which no part could tell of the next
 * release.
 */
export function useReleaseChoices({
  isEnabled,
  campaignId,
  organizationId,
}: {
  isEnabled: boolean;
  /** The sheet's campaign; a Character outside one reads the caller's own. */
  campaignId: Id<'campaign'> | undefined;
  organizationId: string | undefined;
}) {
  const scope = useMemo(
    (): ReleaseScope => (campaignId ? { campaignId, organizationId } : {}),
    [campaignId, organizationId],
  );
  const read = isEnabled ? scope : undefined;
  const [held, setHeld] = useState<HeldPlan>();
  const kept = keptFor(held, read);
  const plan = useListedPlan(read, kept);
  const choices = usePartChoices(plan, scope);
  if (plan) {
    const isSettled =
      choices !== undefined &&
      plan.releaseNumber !== null &&
      plan.parts.length > 0;
    if (kept?.plan !== plan || kept.isSettled !== isSettled)
      setHeld({ scope, plan, isSettled });
  }
  return choices;
}
