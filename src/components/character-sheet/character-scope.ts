import type { CampaignScope } from '~/lib/campaign-scope';

export type CharacterScope<CharacterId extends string = string> =
  Partial<CampaignScope> & {
    characterId: CharacterId;
  };

/** Keep the sheet and both navigation subscribers on the same query. */
export function characterSheetReadArgs(scope: CharacterScope) {
  return { ...scope, includeLegalInputs: false, separateChoices: true };
}

/** Use the same identity for data retained across incomplete query responses. */
export function characterScopeKey(
  scope: CharacterScope,
  context: readonly unknown[] = [],
) {
  return JSON.stringify([
    scope.characterId,
    scope.campaignId ?? null,
    scope.organizationId ?? null,
    ...context,
  ]);
}
