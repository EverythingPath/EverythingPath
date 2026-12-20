import { ConvexError } from 'convex/values';
import { weeklySourceKey } from '../../src/lib/canonical-weekly-source';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import type { ReadCtx } from '../types';

type State = Doc<'canonicalMilitiaState'>;
type Snapshot = State['snapshot'];
type Member = Doc<'canonicalMilitiaCharacter'>;
type Facts = Member['facts'];
type StoredState = State & { members?: Member[] };

// A complete ledger must still fit the snapshot array used by weekly rules.
const maximumCharacters = 8192;

export function readMilitiaCharacter(
  ctx: ReadCtx,
  militiaId: Id<'militia'>,
  characterId: string,
) {
  return ctx.db
    .query('canonicalMilitiaCharacter')
    .withIndex('by_militiaId_and_characterId', (q) =>
      q.eq('militiaId', militiaId).eq('facts.characterId', characterId),
    )
    .unique();
}

export async function rosterCharacterIds(ctx: ReadCtx, state: State | null) {
  if (!state?.hasCharacterRows)
    return new Set(
      state?.snapshot.roster.people.map((p) => p.characterId) ?? [],
    );
  const rows = await ctx.db
    .query('canonicalMilitiaCharacter')
    .withIndex('by_militiaId_and_roster_position', (q) =>
      q.eq('militiaId', state.militiaId).gt('roster.position', undefined),
    )
    .take(257);
  if (rows.length > 256)
    throw new ConvexError('Too many people on the militia roster');
  return new Set(rows.map((row) => row.facts.characterId));
}

/**
 * Each Character owns its contribution to the source revision. Independent edits
 * write disjoint rows. The ledger, draft review and confirmation observe their
 * sum in the same transaction, before the selected release generation is added.
 */
export async function materializeMilitiaState(
  ctx: ReadCtx,
  state: State,
): Promise<StoredState> {
  if (!state.hasCharacterRows) return state;
  const members = await ctx.db
    .query('canonicalMilitiaCharacter')
    .withIndex('by_militiaId', (q) => q.eq('militiaId', state.militiaId))
    .take(maximumCharacters + 1);
  if (members.length > maximumCharacters)
    throw new ConvexError('Too many Characters in militia snapshot');
  const people = members
    .flatMap(({ facts, roster }) =>
      roster ? [{ characterId: facts.characterId, ...roster }] : [],
    )
    .sort((a, b) => a.position - b.position)
    .map(({ position: _position, ...person }) => person);
  return {
    ...state,
    members,
    revision:
      state.revision + members.reduce((total, row) => total + row.revision, 0),
    snapshot: {
      ...state.snapshot,
      characters: members.map((row) => row.facts),
      roster: { ...state.snapshot.roster, people },
    },
  };
}

function sharedSnapshot(snapshot: Snapshot): Snapshot {
  return {
    ...snapshot,
    characters: [],
    roster: { ...snapshot.roster, people: [] },
  };
}

function rosterByCharacter(snapshot: Snapshot) {
  return new Map(
    snapshot.roster.people.map(({ characterId, ...person }, position) => [
      characterId,
      { ...person, position },
    ]),
  );
}

async function insertMembers(
  ctx: MutationCtx,
  militiaId: Id<'militia'>,
  snapshot: Snapshot,
) {
  const roster = rosterByCharacter(snapshot);
  const ids = new Set(snapshot.characters.map((f) => f.characterId));
  if (
    ids.size !== snapshot.characters.length ||
    roster.size !== snapshot.roster.people.length ||
    [...roster.keys()].some((id) => !ids.has(id))
  )
    throw new ConvexError('Invalid militia Character or roster references');
  // The by_militiaId index preserves insertion order. Subsequent Character
  // creation appends and departure removes, without renumbering anyone else.
  for (const facts of snapshot.characters)
    await ctx.db.insert('canonicalMilitiaCharacter', {
      militiaId,
      facts,
      roster: roster.get(facts.characterId),
      revision: 0,
    });
}

export async function insertMilitiaState(
  ctx: MutationCtx,
  {
    campaignId,
    militiaId,
    snapshot,
  }: Pick<State, 'militiaId' | 'campaignId' | 'snapshot'>,
) {
  await insertMembers(ctx, militiaId, snapshot);
  return ctx.db.insert('canonicalMilitiaState', {
    campaignId,
    militiaId,
    revision: 0,
    hasCharacterRows: true,
    snapshot: sharedSnapshot(snapshot),
  });
}

/** A single transaction moves an inline source without changing its logical revision. */
async function separateMilitiaCharacters(ctx: MutationCtx, state: State) {
  await insertMembers(ctx, state.militiaId, state.snapshot);
  await ctx.db.patch('canonicalMilitiaState', state._id, {
    hasCharacterRows: true,
    snapshot: sharedSnapshot(state.snapshot),
  });
}

/** A whole-week write retains unchanged rows and folds departed revisions into the base. */
export async function saveMilitiaSnapshot(
  ctx: MutationCtx,
  state: StoredState,
  { revision, snapshot }: Pick<State, 'revision' | 'snapshot'>,
) {
  if (!state.hasCharacterRows) {
    await ctx.db.patch('canonicalMilitiaState', state._id, {
      revision,
      snapshot,
    });
    return;
  }
  if (!state.members)
    throw new ConvexError('Militia Character rows were not loaded');
  const roster = rosterByCharacter(snapshot);
  const remaining = new Map(
    snapshot.characters.map((facts) => [facts.characterId, facts]),
  );
  let baseRevision = revision;
  for (const row of state.members) {
    const id = row.facts.characterId;
    const facts = remaining.get(id);
    if (!facts) {
      await ctx.db.delete('canonicalMilitiaCharacter', row._id);
      continue;
    }
    remaining.delete(id);
    baseRevision -= row.revision;
    const person = roster.get(id);
    if (
      weeklySourceKey([facts, person ?? null]) !==
      weeklySourceKey([row.facts, row.roster ?? null])
    )
      await ctx.db.patch('canonicalMilitiaCharacter', row._id, {
        facts,
        roster: person,
      });
  }
  for (const facts of remaining.values())
    await ctx.db.insert('canonicalMilitiaCharacter', {
      militiaId: state.militiaId,
      facts,
      roster: roster.get(facts.characterId),
      revision: 0,
    });
  await ctx.db.patch('canonicalMilitiaState', state._id, {
    revision: baseRevision,
    snapshot: sharedSnapshot(snapshot),
  });
}

type CharacterUpdate = {
  facts: Facts;
  previous: Facts | null;
  kind: Doc<'character'>['kind'];
  isEdit: boolean;
};

function matchesMember(
  update: CharacterUpdate,
  stored: Facts,
  rosterKind?: CharacterUpdate['kind'],
) {
  return (
    (rosterKind === undefined || rosterKind === update.kind) &&
    weeklySourceKey(update.previous ?? stored) === weeklySourceKey(update.facts)
  );
}

// A deferred catalog refresh records a sheet revision if it wrote anything.
// Do not let a storage conversion alone turn that refresh into an edit.
function unchangedRefresh(snapshot: Snapshot, update: CharacterUpdate) {
  if (update.isEdit) return false;
  const { characterId } = update.facts;
  const stored = snapshot.characters.find(
    (row) => row.characterId === characterId,
  );
  const person = snapshot.roster.people.find(
    (row) => row.characterId === characterId,
  );
  return stored && matchesMember(update, stored, person?.kind);
}

/** Undefined means there is no work. Null means a new Character. */
async function readOrSeparateCharacter(
  ctx: MutationCtx,
  militia: Doc<'militia'>,
  update: CharacterUpdate,
) {
  const militiaId = militia._id;
  const { characterId } = update.facts;
  const row = await readMilitiaCharacter(ctx, militiaId, characterId);
  if (row) return row;
  const state = await ctx.db
    .query('canonicalMilitiaState')
    .withIndex('by_militiaId', (q) => q.eq('militiaId', militiaId))
    .unique();
  if (state?.campaignId !== militia.campaignId) return;
  if (state.hasCharacterRows) return null;
  if (unchangedRefresh(state.snapshot, update)) return;
  await separateMilitiaCharacters(ctx, state);
  return readMilitiaCharacter(ctx, militiaId, characterId);
}

export async function saveMilitiaCharacter(
  ctx: MutationCtx,
  militia: Doc<'militia'>,
  update: CharacterUpdate,
) {
  const { facts, kind } = update;
  const row = await readOrSeparateCharacter(ctx, militia, update);
  if (row === undefined) return;
  if (!row) {
    await ctx.db.insert('canonicalMilitiaCharacter', {
      militiaId: militia._id,
      facts,
      revision: 1,
    });
    return;
  }
  if (matchesMember(update, row.facts, row.roster?.kind)) return;
  await ctx.db.patch('canonicalMilitiaCharacter', row._id, {
    facts,
    revision: row.revision + 1,
    roster: row.roster && { ...row.roster, kind },
  });
}
