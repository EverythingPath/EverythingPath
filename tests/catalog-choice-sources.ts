import { expect } from 'vitest';
import { api } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';
import type { ReleaseTest } from './catalog-release-fixture';

type Reader = Pick<ReleaseTest, 'query'>;

/**
 * release-choice-parts: the catalog list as the sheet joins its sources
 * (`useCompleteCharacterSheet`): the Character's own choices, its campaign's
 * and each part of the release's globals, in that order. `campaignId` is the
 * Character's campaign; without one the release is read for the caller.
 */
export async function readChoicesBySources(
  reader: Reader,
  scope: { characterId: Id<'character'>; organizationId?: string },
  campaignId?: Id<'campaign'>,
) {
  const releaseScope = campaignId
    ? { campaignId, organizationId: scope.organizationId }
    : {};
  const own = await reader.query(api.catalogChoices.forSheet, {
    ...scope,
    onlyOwn: true,
  });
  if (!own) throw new Error('Expected a sheet');
  const campaign = campaignId
    ? await reader.query(api.catalogChoices.forCampaign, {
        campaignId,
        organizationId: scope.organizationId,
        onlyCampaign: true,
      })
    : null;
  const plan = await reader.query(
    api.catalogChoices.releaseParts,
    releaseScope,
  );
  const parts = [];
  for (const part of plan.parts)
    parts.push(
      await reader.query(api.catalogChoices.releasePart, {
        ...releaseScope,
        part,
      }),
    );
  const sources = [own, ...(campaign ? [campaign] : []), ...parts];
  return {
    plan,
    campaign,
    parts,
    isComplete: parts.every((part) => part.isComplete),
    /** One number when every source answered for the same release. */
    releaseNumbers: [
      ...new Set([
        plan.releaseNumber,
        ...sources.map((source) => source.releaseNumber),
      ]),
    ],
    definitions: sources.flatMap((source) => source.definitions),
    heldDefinitionIds: sources.flatMap((source) => source.heldDefinitionIds),
  };
}

/**
 * Expects a campaign Character's list by its sources to be the whole list of
 * one read each (its own choices, then `forCampaign` without parts): the
 * same definitions in the same order and the same held IDs.
 */
export async function expectSourcesJoinWholeList(
  reader: Reader,
  scope: { characterId: Id<'character'>; organizationId?: string },
  campaignId: Id<'campaign'>,
) {
  const joined = await readChoicesBySources(reader, scope, campaignId);
  const own = await reader.query(api.catalogChoices.forSheet, {
    ...scope,
    onlyOwn: true,
  });
  const whole = await reader.query(api.catalogChoices.forCampaign, {
    campaignId,
    organizationId: scope.organizationId,
  });
  expect(joined.isComplete).toBe(true);
  expect(joined.definitions).toEqual([
    ...(own?.definitions ?? []),
    ...whole.definitions,
  ]);
  expect(joined.heldDefinitionIds).toEqual([
    ...(own?.heldDefinitionIds ?? []),
    ...whole.heldDefinitionIds,
  ]);
  return joined;
}
