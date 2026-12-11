'use client';

import { api } from '@convex/_generated/api';
import { useMutation } from 'convex/react';
import { ConvexError } from 'convex/values';
import { useMemo, useState } from 'react';
import { formatGrantKeyId, type GrantKey } from '~/lib/character-sheet-grants';
import {
  createCharacterSheetOperationId,
  isOwnCharacterSheetOperation,
} from '~/lib/character-sheet-operations';
import { promptPickRefusalMessage } from '~/lib/character-sheet-prompt-picks';
import type { CharacterScope } from './character-scope';
import {
  buildPoolPicksView,
  type PoolPickSlotView,
} from './pool-picks-view-model';
import type { CharacterSheetSnapshot } from './use-character-sheet';
import { useEntryWriteStatus } from './use-character-sheet-entries';

type CatalogEntry = CharacterSheetSnapshot['catalogEntries'][number];

/**
 * A typed prompt pick refusal as the plain message the write status shows
 * ("… wasn't saved: This level already has its pick. Try again."); any
 * other failure as it came.
 */
async function withRefusalMessage(write: () => Promise<unknown>) {
  try {
    await write();
  } catch (error) {
    const message =
      error instanceof ConvexError
        ? promptPickRefusalMessage(error.data)
        : null;
    throw message ? new ConvexError(message) : error;
  }
}

/**
 * pool-pick-data: the pool pick screen's controller. Per slot of
 * `buildPoolPicksView`: pick (`selectEntry` with the prompt as its
 * Selection source), change (`editSelection` with the new option), remove
 * (`removePromptPick`), each with its status (saving, saved, refused with
 * the server's typed message, or unknown) under the slot's key, and, per
 * feature, the remote-change notice when another player's write adds,
 * removes or replaces one of its stored picks (a slot or a feature that only
 * appears or goes is no change). A removal-only slot (`removalOnly`) sends
 * nothing but its removal.
 */
export function useCharacterSheetPoolPicks(
  scope: CharacterScope,
  snapshot: CharacterSheetSnapshot | null | undefined,
  catalogChoices?: readonly CatalogEntry[],
) {
  const selectEntry = useMutation(api.characterSheet.selectEntry);
  const editSelection = useMutation(api.characterSheet.editSelection);
  const removePromptPick = useMutation(api.characterSheet.removePromptPick);
  const features = useMemo(
    () => (snapshot ? buildPoolPicksView(snapshot, catalogChoices) : []),
    [snapshot, catalogChoices],
  );
  const scopeKey = snapshot?.character._id ?? scope.characterId;
  const writes = useEntryWriteStatus({ scopeKey, subject: 'Pick' });
  const remote = useRemotePickChanges({
    scopeKey,
    entries: snapshot?.entries ?? null,
    operationId: snapshot?.lastOperationId,
  });
  /** A feature's Grant Key id, which the notice is kept under. */
  const grantIdOf = (entryId: string) => {
    const feature = features.find((candidate) => candidate.entryId === entryId);
    return feature ? formatGrantKeyId(feature.grantKey) : null;
  };
  function operation() {
    if (!snapshot) throw new Error('Character sheet is not available.');
    return {
      ...scope,
      characterId: snapshot.character._id,
      operationId: createCharacterSheetOperationId(),
    };
  }
  function slotFor(key: string) {
    const slot = features
      .flatMap(({ slots }) => slots)
      .find((candidate) => candidate.key === key);
    if (!slot) throw new Error('This pick is no longer available.');
    return slot;
  }
  function storedId(entryId: string) {
    const stored = snapshot?.entries.find((entry) => entry._id === entryId);
    if (!stored) throw new Error('This pick is no longer available.');
    return stored._id;
  }
  /** An option's definition id, as the sheet or the catalog choices hold it. */
  function catalogId(catalogEntryId: string) {
    const definition =
      snapshot?.catalogEntries.find((entry) => entry._id === catalogEntryId) ??
      catalogChoices?.find((entry) => entry._id === catalogEntryId);
    if (!definition) throw new Error('This option is no longer available.');
    return definition._id;
  }
  const write = (slot: PoolPickSlotView, action: () => Promise<unknown>) =>
    writes.write(() => withRefusalMessage(action), {
      key: slot.key,
      subject: slot.label,
    });
  const pick = (key: string, catalogEntryId: string) => {
    const slot = slotFor(key);
    const { classLevel } = slot;
    if (slot.removalOnly || classLevel === null)
      throw new Error('This pick can only be removed.');
    return write(slot, () =>
      selectEntry({
        ...operation(),
        catalogEntryId: catalogId(catalogEntryId),
        selectionSource: {
          kind: 'prompt',
          source: { kind: 'grant', grantKey: slot.grantKey },
          list: slot.list,
          classLevel,
        },
      }),
    );
  };
  const change = (key: string, catalogEntryId: string) => {
    const slot = slotFor(key);
    const { pick: current } = slot;
    if (!current) throw new Error('This level has no pick to change.');
    if (slot.removalOnly) throw new Error('This pick can only be removed.');
    return write(slot, () =>
      editSelection({
        ...operation(),
        entryId: storedId(current.entryId),
        catalogEntryId: catalogId(catalogEntryId),
      }),
    );
  };
  const remove = (key: string) => {
    const slot = slotFor(key);
    const { pick: current } = slot;
    if (!current) throw new Error('This level has no pick to remove.');
    return write(slot, () =>
      removePromptPick({ ...operation(), entryId: storedId(current.entryId) }),
    );
  };
  return {
    /** Each counting feature with pool prompts, with its slots. */
    features,
    /** The features by their Grant row id, for `renderExtra`. */
    featureFor: (entryId: string) =>
      features.find((feature) => feature.entryId === entryId) ?? null,
    statusFor: (key: string) => writes.statusFor(key),
    /** Another player changed a stored pick of this feature (its Grant row id). */
    hasRemoteChange: (entryId: string) => {
      const grantId = grantIdOf(entryId);
      return grantId !== null && remote.changed.has(grantId);
    },
    dismissRemoteChange: (entryId: string) => {
      const grantId = grantIdOf(entryId);
      if (grantId !== null) remote.dismiss(grantId);
    },
    pick,
    change,
    remove,
    /**
     * What a select's change does: the empty option removes the pick, an
     * option fills an empty slot or changes its pick in place; a
     * removal-only slot takes nothing but the empty option.
     */
    choose: (key: string, value: string) => {
      const slot = slotFor(key);
      if (value === slot.value) return Promise.resolve(true);
      if (!value) return slot.pick ? remove(key) : Promise.resolve(true);
      if (slot.removalOnly) return Promise.resolve(false);
      return slot.pick ? change(key, value) : pick(key, value);
    },
  };
}

type Entry = CharacterSheetSnapshot['entries'][number];
type PickSignatures = ReadonlyMap<string, string>;

/**
 * The Grant Key id a stored prompt pick's source names: its Grant's, or the
 * Grant Key of the stored row it names; else that row's id.
 */
function pickSourceId(
  entries: readonly Entry[],
  reference:
    | { kind: 'grant'; grantKey: GrantKey }
    | { kind: 'entry'; entryId: string },
) {
  if (reference.kind === 'grant') return formatGrantKeyId(reference.grantKey);
  const stored = entries.find((entry) => entry._id === reference.entryId);
  return stored && 'grantKey' in stored && stored.grantKey
    ? formatGrantKeyId(stored.grantKey)
    : reference.entryId;
}

/**
 * Per source, its stored prompt picks as a change is measured: list, level,
 * row and entry. Read from the stored rows, so whether a feature shows has
 * no part in it.
 */
function storedPickSignatures(entries: readonly Entry[]): PickSignatures {
  const picks = new Map<string, string[]>();
  for (const entry of entries) {
    const source =
      'selectionSource' in entry ? entry.selectionSource : undefined;
    if (source?.kind !== 'prompt' || !('catalogEntryId' in entry)) continue;
    const id = pickSourceId(entries, source.source);
    picks.set(id, [
      ...(picks.get(id) ?? []),
      JSON.stringify([
        source.list,
        source.classLevel ?? null,
        entry._id,
        entry.catalogEntryId,
      ]),
    ]);
  }
  return new Map(
    [...picks].map(([id, rows]) => [id, JSON.stringify(rows.sort())]),
  );
}

/** The features already changed, and each whose picks differ now. */
function changedFeatures(
  changed: ReadonlySet<string>,
  before: PickSignatures,
  after: PickSignatures,
) {
  const next = new Set(changed);
  for (const entryId of new Set([...before.keys(), ...after.keys()]))
    if ((before.get(entryId) ?? '[]') !== (after.get(entryId) ?? '[]'))
      next.add(entryId);
  return next;
}

/**
 * Per Grant Key id, whether another player's write added, removed or
 * replaced one of its stored picks since this device last looked, measured
 * against the stored picks alone: a slot appearing on a level-up, or a
 * feature hidden and shown again, is no change. Dismissing one feature's
 * notice leaves the others.
 */
function useRemotePickChanges({
  scopeKey,
  entries,
  operationId,
}: {
  scopeKey: string;
  entries: readonly Entry[] | null;
  operationId: string | null | undefined;
}) {
  const signatures: PickSignatures | null = useMemo(
    () => (entries ? storedPickSignatures(entries) : null),
    [entries],
  );
  const [seen, setSeen] = useState({
    scopeKey,
    signatures,
    operationId,
    changed: new Set<string>(),
  });
  if (seen.scopeKey !== scopeKey)
    setSeen({ scopeKey, signatures, operationId, changed: new Set() });
  else if (seen.signatures !== signatures) {
    const isRemote =
      !isOwnCharacterSheetOperation(operationId) ||
      seen.operationId === operationId;
    const changed =
      seen.signatures && signatures && isRemote
        ? changedFeatures(seen.changed, seen.signatures, signatures)
        : seen.changed;
    setSeen({ scopeKey, signatures, operationId, changed });
  }
  return {
    changed: seen.scopeKey === scopeKey ? seen.changed : new Set<string>(),
    dismiss: (grantId: string) =>
      setSeen((previous) => {
        const changed = new Set(previous.changed);
        changed.delete(grantId);
        return { ...previous, changed };
      }),
  };
}
