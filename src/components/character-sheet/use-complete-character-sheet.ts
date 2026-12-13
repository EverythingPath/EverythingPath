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

type SharedChoices = FunctionReturnType<typeof api.catalogChoices.forCampaign>;
type Choices = FunctionReturnType<typeof api.catalogChoices.forSheet>;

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

function mergeChoices(
  sheet: CharacterSheetSnapshot,
  choices: NonNullable<Choices>,
  shared: SharedChoices | undefined,
) {
  const definitions = orderedChoices(sheet, choices);
  const held = new Set(choices.heldDefinitionIds);
  if (sheet.character.campaignId) {
    if (
      shared?.campaignId !== sheet.character.campaignId ||
      shared.releaseNumber !== choices.releaseNumber
    )
      return undefined;
    requireCatalogChoicesWithinLimit(
      definitions.length + shared.definitions.length,
    );
    definitions.push(...shared.definitions);
    for (const id of shared.heldDefinitionIds) held.add(id);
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
  shared: SharedChoices | undefined,
) {
  if (!sheet?.catalogView?.separateChoices) return sheet;
  if (!choices) return choices;
  if (!matchesSheet(sheet, choices)) return undefined;
  const { separateChoices: _separateChoices, ...view } = sheet.catalogView;
  const merged = mergeChoices(sheet, choices, shared);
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

/** Keep the last complete release view while any subscription is pending. */
export function useCompleteCharacterSheet(
  scope: CharacterScope,
  incoming: CharacterSheetSnapshot | null | undefined,
) {
  const separate = incoming?.catalogView?.separateChoices;
  const campaignId = separate ? incoming?.character.campaignId : undefined;
  const choices = useQuery(
    api.catalogChoices.forSheet,
    separate ? { ...scope, onlyOwn: Boolean(campaignId) } : 'skip',
  );
  const shared = useQuery(
    api.catalogChoices.forCampaign,
    campaignId ? { campaignId, organizationId: scope.organizationId } : 'skip',
  );
  const complete = useMemo(
    () => completeSheet(incoming, choices, shared),
    [incoming, choices, shared],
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
