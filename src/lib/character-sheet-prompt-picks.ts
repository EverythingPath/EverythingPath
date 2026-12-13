import { normalizeCharacterSheetChoiceName } from './character-sheet-archetype-helpers';

/**
 * fg-1a: why the write path refuses a prompt pick. A refusal's `ConvexError`
 * data is a `PromptPickRefusal`, as a blocked deletion's is
 * `{ code: 'DELETION_BLOCKED', message, ... }`.
 */
export const promptPickRefusalMessages = {
  undefinedList: 'Choose a prompt list its source defines',
  undefinedLevel: 'Choose a prompt level its source defines',
  outsidePool: 'Choose an option this prompt offers',
  // pool-pick-data: a pool prompt level takes its `count` of picks, and a
  // list a pool names takes an option once, whatever level holds it.
  countReached: 'This level already has its pick',
  alreadyPicked: 'This option is already picked',
} as const;
export type PromptPickRefusalReason = keyof typeof promptPickRefusalMessages;
export type PromptPickRefusal = {
  code: 'PROMPT_PICK_REFUSED';
  reason: PromptPickRefusalReason;
  message: (typeof promptPickRefusalMessages)[PromptPickRefusalReason];
};

export function promptPickRefusal(
  reason: PromptPickRefusalReason,
): PromptPickRefusal {
  return {
    code: 'PROMPT_PICK_REFUSED',
    reason,
    message: promptPickRefusalMessages[reason],
  };
}

/**
 * pool-pick-data: why `characterSheet.removePromptPick` refuses an entry. It
 * removes only a pool prompt's pick; the other prompt kinds keep their own
 * writes or have none yet.
 */
export const promptPickRemovalRefusalMessages = {
  grant: 'A Grant comes from its source and cannot be removed',
  notPromptPick: 'Choose a prompt pick to remove',
  spellcastingChoice:
    'A domain, school or bloodline choice is not removed here',
  openPrompt: 'Only a pick from a list of options is removed here',
  // The source's definition, as the catalog holds it now, has no prompt for
  // the pick's list (at its level, if it has one): the list is gone, or only
  // the pick's level. The pick's row, with its Discard (`discardDormantEntry`),
  // is in the section of the pick's kind: Class features for a class
  // feature, Feats & traits for a feat or trait. It is under "Not counting
  // now" while dormant; once kept, among the section's rows, which Feats &
  // traits heads "Granted and kept".
  listGone:
    "Its source no longer defines this pick's prompt; use Discard on the pick's own row",
} as const;
export type PromptPickRemovalRefusalReason =
  keyof typeof promptPickRemovalRefusalMessages;
export type PromptPickRemovalRefusal = {
  code: 'PROMPT_PICK_REMOVAL_REFUSED';
  reason: PromptPickRemovalRefusalReason;
  message: (typeof promptPickRemovalRefusalMessages)[PromptPickRemovalRefusalReason];
};

export function promptPickRemovalRefusal(
  reason: PromptPickRemovalRefusalReason,
): PromptPickRemovalRefusal {
  return {
    code: 'PROMPT_PICK_REMOVAL_REFUSED',
    reason,
    message: promptPickRemovalRefusalMessages[reason],
  };
}

/**
 * pool-pick-data: the message of a prompt pick write's typed refusal (a
 * `PromptPickRefusal` or `PromptPickRemovalRefusal`) from a `ConvexError`'s
 * data; null for anything else.
 */
export function promptPickRefusalMessage(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  if (!('code' in data) || !('message' in data)) return null;
  const isRefusal =
    data.code === 'PROMPT_PICK_REFUSED' ||
    data.code === 'PROMPT_PICK_REMOVAL_REFUSED';
  return isRefusal && typeof data.message === 'string' ? data.message : null;
}

/** A prompt as a definition's `picksByLevel` holds it; a pool has `kind: 'pool'`. */
type DefinedPrompt = { list: string; classLevel: number; kind?: string };

/**
 * pool-pick-data: the prompts a definition names for a pick: those of its
 * list, at its level when it has one, else at any level.
 */
export function namedPrompts<Prompt extends DefinedPrompt>(
  prompts: readonly Prompt[],
  pick: { list: string; classLevel?: number | null },
): Prompt[] {
  const list = normalizeCharacterSheetChoiceName(pick.list);
  return prompts.filter(
    (prompt) =>
      normalizeCharacterSheetChoiceName(prompt.list) === list &&
      (pick.classLevel == null || prompt.classLevel === pick.classLevel),
  );
}

/**
 * pool-pick-data: what a definition's prompts make of a pick. A pool pick
 * only when every prompt it names for the pick (`namedPrompts`) is a pool;
 * one open or untagged prompt among them makes it an open prompt's pick;
 * none, and its prompt is gone. The write, the removal and the reader all
 * decide by this.
 */
export function promptPickKind(
  prompts: readonly DefinedPrompt[],
  pick: { list: string; classLevel?: number | null },
): 'pool' | 'open' | 'gone' {
  const named = namedPrompts(prompts, pick);
  if (!named.length) return 'gone';
  return named.every((prompt) => prompt.kind === 'pool') ? 'pool' : 'open';
}

/** A pool's member as a definition's `picksByLevel` holds it. */
type DefinedMember = { ruleIdentity: string };

/**
 * pool-pick-data: the one pool level a definition has for a list at a level,
 * however many pool prompts declare it there; null unless `promptPickKind`
 * makes a pick there a pool pick. Its members are every declaration's, once
 * by rule identity (the first declaration's entry), each with its `room`:
 * the count of the first declaration that holds it, which the write checks
 * the level's pool picks against. The level's `count` is the largest
 * declared, every member's room when the declarations agree. Without a level,
 * the list's pools at every level. The write accepts a pool pick by this,
 * and the reader offers the level by it.
 */
export function poolLevel<Member extends DefinedMember>(
  prompts: readonly (DefinedPrompt & {
    count: number;
    members?: readonly Member[];
  })[],
  pick: { list: string; classLevel?: number | null },
): { count: number; members: (Member & { room: number })[] } | null {
  if (promptPickKind(prompts, pick) !== 'pool') return null;
  const declarations = namedPrompts(prompts, pick);
  const members = new Map<string, Member & { room: number }>();
  for (const { count, members: declared = [] } of declarations)
    for (const member of declared)
      if (!members.has(member.ruleIdentity))
        members.set(member.ruleIdentity, { ...member, room: count });
  return {
    count: Math.max(...declarations.map(({ count }) => count)),
    members: [...members.values()],
  };
}
