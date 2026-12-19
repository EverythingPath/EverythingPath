'use client';

import { useMemo } from 'react';
import { useQuery } from 'convex/react';
import { api } from '@convex/_generated/api';
import type { FunctionReturnType } from 'convex/server';
import { requireCatalogChoicesWithinLimit } from '~/lib/catalog-choice-limit';
import { mergeBrowseOnlyDefinitions } from '~/lib/browse-only-definitions';
import { characterScopeKey, type CharacterScope } from './character-scope';
import type { CharacterSheetSnapshot } from './use-character-sheet';
import { useCompleteView } from './use-complete-view';
import { useReleaseChoices } from './use-release-choices';

type SharedChoices = FunctionReturnType<typeof api.catalogChoices.forCampaign>;
type Choices = FunctionReturnType<typeof api.catalogChoices.forSheet>;
type ReleaseChoices = ReturnType<typeof useReleaseChoices>;

/** The original list starts with owned choices in sheet dependency order. */
function orderedChoices(
  sheet: CharacterSheetSnapshot,
  choices: NonNullable<Choices>,
) {
  const offered = new Map(choices.definitions.map((row) => [row._id, row]));
  const own = sheet.catalogEntries.flatMap((entry) => {
    if (entry.scope !== 'character' || entry.browseOnly) return [];
    const choice = offered.get(entry._id);
    if (!choice) return [];
    offered.delete(entry._id);
    return [choice];
  });
  return [...own, ...offered.values()];
}

/**
 * The Character's own choices, then its campaign's, then the release's
 * globals: the order one whole-list read gave them. Undefined while a
 * source is missing or answers for another campaign or release.
 */
function mergeChoices(
  sheet: CharacterSheetSnapshot,
  choices: NonNullable<Choices>,
  { shared, release }: { shared?: SharedChoices; release: ReleaseChoices },
) {
  const definitions = orderedChoices(sheet, choices);
  const held = new Set(choices.heldDefinitionIds);
  const sources = [];
  if (sheet.character.campaignId) {
    if (shared?.campaignId !== sheet.character.campaignId) return undefined;
    sources.push(shared);
  }
  if (!release) return undefined;
  sources.push(release);
  let count = definitions.length;
  for (const source of sources) {
    if (source.releaseNumber !== choices.releaseNumber) return undefined;
    count += source.definitions.length;
  }
  requireCatalogChoicesWithinLimit(count);
  for (const source of sources) {
    for (const row of source.definitions) definitions.push(row);
    for (const id of source.heldDefinitionIds) held.add(id);
  }
  return { definitions, held };
}

function matchesSheet(
  sheet: CharacterSheetSnapshot,
  choices: NonNullable<Choices>,
) {
  return (
    choices.characterId === sheet.character._id &&
    choices.campaignId === (sheet.character.campaignId ?? null) &&
    choices.revision === sheet.revision &&
    choices.releaseNumber === sheet.catalogView?.releaseNumber
  );
}

/** Never combine choices across a move, level change or release activation. */
function completeSheet(
  sheet: CharacterSheetSnapshot | null | undefined,
  choices: Choices | undefined,
  rest: { shared?: SharedChoices; release: ReleaseChoices },
) {
  if (!sheet?.catalogView?.separateChoices) return sheet;
  if (!choices) return choices;
  if (!matchesSheet(sheet, choices)) return undefined;
  const { separateChoices: _separateChoices, ...view } = sheet.catalogView;
  const merged = mergeChoices(sheet, choices, rest);
  if (!merged) return undefined;
  const { definitions, held } = merged;
  return {
    ...sheet,
    catalogView: {
      ...view,
      definitions,
      ...(held.size
        ? {
            heldDefinitionIds: definitions.flatMap((row) =>
              held.has(row._id) ? [row._id] : [],
            ),
          }
        : {}),
    },
  };
}

/**
 * Keep the last complete release view while any subscription is pending.
 * The list is read by its sources: the Character's own choices with the
 * sheet's revision, the campaign's, and the release's globals in bounded
 * parts (`useReleaseChoices`). Only the first follows a sheet edit.
 */
export function useCompleteCharacterSheet(
  scope: CharacterScope,
  incoming: CharacterSheetSnapshot | null | undefined,
) {
  const separate = Boolean(incoming?.catalogView?.separateChoices);
  const campaignId = separate ? incoming?.character.campaignId : undefined;
  const choices = useQuery(
    api.catalogChoices.forSheet,
    separate ? { ...scope, onlyOwn: true } : 'skip',
  );
  const shared = useQuery(
    api.catalogChoices.forCampaign,
    campaignId
      ? { campaignId, organizationId: scope.organizationId, onlyCampaign: true }
      : 'skip',
  );
  const release = useReleaseChoices({
    isEnabled: separate,
    campaignId,
    organizationId: scope.organizationId,
  });
  const complete = useMemo(
    () => completeSheet(incoming, choices, { shared, release }),
    [incoming, choices, shared, release],
  );
  // An unscoped character route survives moves. Clear the previous
  // campaign as soon as the sheet identifies the new destination, even
  // while either of its choice subscriptions is still loading.
  const destination = useCompleteView(
    characterScopeKey(scope),
    incoming === undefined
      ? undefined
      : (incoming?.character.campaignId ?? null),
  );
  const snapshot = useCompleteView(
    characterScopeKey(scope, [destination]),
    complete,
  );
  return useMemo(
    () => (snapshot ? mergeBrowseOnlyDefinitions(snapshot) : snapshot),
    [snapshot],
  );
}
