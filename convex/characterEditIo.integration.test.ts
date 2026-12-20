/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { expect, test } from 'vitest';
import { militiaSnapshotSchema } from '../src/lib/canonical-weekly-source';
import { featRows, selectRelease } from '../tests/catalog-limits-release';
import {
  prepare,
  reconcile,
  releaseFixture,
  setMigrationAuthority,
} from '../tests/catalog-release-fixture';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import { acceptedCampaignSetup } from '../tests/rules/accepted-campaign';
import { api, internal } from './_generated/api';
import type { MutationCtx } from './_generated/server';
import {
  materializeMilitiaState,
  saveMilitiaSnapshot,
} from './lib/militiaCharacterStorage';
import {
  updateCanonicalCharacter,
  updateCanonicalCharacterFacts,
} from './lib/canonicalCharacters';
import { readSelectedCanonicalMilitiaState } from './lib/selectedCanonicalMilitiaState';

const modules = import.meta.glob('./**/*.ts');
preloadCalledConvexModules({ modules, testFile: import.meta.url });

async function measure(ctx: MutationCtx, call: () => Promise<unknown>) {
  const before = await ctx.meta.getTransactionMetrics();
  await call();
  const after = await ctx.meta.getTransactionMetrics();
  return {
    bytes: after.bytesRead.used - before.bytesRead.used,
    documents: after.documentsRead.used - before.documentsRead.used,
    written: after.bytesWritten.used - before.bytesWritten.used,
    writes: after.documentsWritten.used - before.documentsWritten.used,
  };
}

async function editFixture(count: number) {
  const fixture = await releaseFixture(modules);
  const { t, owner, campaignId, scope, create } = fixture;
  await setMigrationAuthority(t, 'sheet');
  await selectRelease(fixture, featRows(0, 8, 1400));
  const stateId = await t.run(async (ctx) => {
    await ctx.db.patch('campaign', campaignId, { e2eFixture: undefined });
    const militiaId = await ctx.db.insert('militia', {
      campaignId,
      name: 'Town watch',
    });
    const id = await ctx.db.insert('canonicalMilitiaState', {
      campaignId,
      militiaId,
      revision: 0,
      snapshot: militiaSnapshotSchema.parse({
        rank: 1,
        training: 0,
        treasuryCopper: 100,
        notoriety: 0,
        focus: 'Loyalty',
        roster: { people: [], teams: [], officers: [] },
        characters: [],
        settlements: [],
        bonuses: [],
      }),
    });
    await updateCanonicalCharacter(ctx, scope.characterId);
    return id;
  });
  const feats = await t.run((ctx) =>
    ctx.db
      .query('catalogEntry')
      .withIndex('by_scope_and_ruleIdentity', (q) => q.eq('scope', 'global'))
      .collect(),
  );
  for (const feat of feats)
    await owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      operationId: feat.ruleIdentity,
      catalogEntryId: feat._id,
    });
  for (let i = 1; i < count; i++) await create('Party member ' + i);
  const campaign = { campaignId, organizationId: scope.organizationId };
  const source = () =>
    t.run(async (ctx) => {
      const state = await ctx.db.get('canonicalMilitiaState', stateId);
      if (!state) throw new Error('Missing militia state');
      return materializeMilitiaState(ctx, state);
    });
  const read = () =>
    owner.query(api.characterSheet.read, {
      ...scope,
      separateChoices: true,
      includeLegalInputs: false,
    });
  return { ...fixture, campaign, source, read };
}

test('party size does not change the bytes or document counts of single Character edits', async () => {
  const single = await measureEdits(1);
  expect(await measureEdits(12)).toEqual(single);
});

async function measureEdits(count: number) {
  const fixture = await editFixture(count);
  const { owner, scope, campaign, read, source } = fixture;
  const initial = await read();
  if (!initial) throw new Error('Missing sheet');
  const level = initial.entries.find((row) => row.kind === 'classLevel');
  if (!level) throw new Error('Expected a sheet with a class level');
  const { name, description, kind } = initial.character;
  const before = { name, description, kind };
  const { revision } = await source();
  const rename = await owner.run((ctx) =>
    measure(ctx, () =>
      ctx.runMutation(api.characterSheet.editDetails, {
        ...scope,
        before,
        details: { ...before, name: 'Vessa Vale' },
        operationId: 'rename',
      }),
    ),
  );
  const hp = await owner.run((ctx) =>
    measure(ctx, () =>
      ctx.runMutation(api.characterSheet.editClassLevel, {
        ...scope,
        operationId: 'hp',
        entryId: level._id,
        hpGained: 8,
      }),
    ),
  );
  expect((await source()).revision).toBe(revision);
  const scores = await owner.run((ctx) =>
    measure(ctx, () =>
      ctx.runMutation(api.characterSheet.editBaseScores, {
        ...scope,
        operationId: 'scores',
        scores: { strength: 16 },
      }),
    ),
  );
  const advance = await owner.run((ctx) =>
    measure(ctx, () =>
      ctx.runMutation(api.characterSheet.addClassLevel, {
        ...scope,
        operationId: 'advance',
        hpGained: 5,
      }),
    ),
  );
  const list = await owner.run((ctx) =>
    measure(ctx, () =>
      ctx.runQuery(api.character.listCampaignCharacters, campaign),
    ),
  );
  const byCampaign = await owner.run((ctx) =>
    measure(ctx, () => ctx.runQuery(api.character.listByCampaign, campaign)),
  );
  const notes = await owner.run((ctx) =>
    measure(ctx, () =>
      ctx.runMutation(api.character.updateCharacter, {
        ...scope,
        operationId: 'notes',
        patch: { description: 'Scout of the valley' },
      }),
    ),
  );
  for (const edit of [rename, notes]) {
    expect(edit.documents).toBeLessThan(16);
    expect(edit.bytes).toBeLessThan(5_500);
    expect(edit.writes).toBe(1);
  }
  for (const edit of [hp, scores, advance]) {
    expect(edit.documents).toBeLessThan(50);
    expect(edit.bytes).toBeLessThan(33_000);
    expect(edit.written).toBeLessThan(2_100);
  }
  expect([hp.writes, scores.writes, advance.writes]).toEqual([2, 4, 4]);
  for (const query of [list, byCampaign]) {
    expect(query.documents).toBeLessThanOrEqual(3 * count + 12);
    expect(query.bytes).toBeLessThan(23_000);
  }
  await checkSavedEdits(fixture, {
    initialRevision: initial.revision,
    levelId: level._id,
    revision,
  });
  return { rename, hp, scores, advance, notes };
}

async function checkSavedEdits(
  {
    read,
    source,
    owner,
    campaign,
    scope,
  }: Awaited<ReturnType<typeof editFixture>>,
  {
    initialRevision,
    levelId,
    revision,
  }: { initialRevision: number; levelId: string; revision: number },
) {
  const current = await read();
  if (!current) throw new Error('Missing saved sheet');
  expect(current.revision).toBe(initialRevision + 4);
  expect(current.entries.find((row) => row._id === levelId)).toMatchObject({
    state: { hpGained: 8 },
  });
  expect(current.character).toMatchObject({
    sheetLastOperationId: 'advance',
    sheetUpdatedBy: 'test|owner',
  });
  expect(current.character.name).toBe('Vessa Vale');
  expect(current.character.description).toBe('Scout of the valley');
  expect(current.calculated.level).toBe(2);
  expect(current.calculated.abilities.strength.score).toBe(16);
  const state = await source();
  expect(state.revision).toBe(revision + 2);
  expect(
    state.snapshot.characters.find(
      (row) => row.characterId === scope.characterId,
    ),
  ).toMatchObject({ level: 2, strength: 16 });
  expect(
    (await owner.query(api.character.listCampaignCharacters, campaign)).find(
      (row) => row.character._id === scope.characterId,
    )?.character,
  ).toMatchObject({ name: 'Vessa Vale', level: 2, strength: 16 });
}

test('editing one Character preserves other selected facts without copying them into the stored snapshot', async () => {
  const { t, owner, scope, campaign, source } = await editFixture(2);
  const state = await source();
  const otherId = await t.run(async (ctx) => {
    const other = (await ctx.db.query('catalogCharacterFacts').collect()).find(
      (row) => row.characterId !== scope.characterId,
    );
    if (!other) throw new Error('Missing party member');
    await ctx.db.patch('catalogCharacterFacts', other._id, {
      facts: { ...other.facts, charisma: 19 },
    });
    await saveMilitiaSnapshot(ctx, state, {
      revision: state.revision,
      snapshot: {
        ...state.snapshot,
        roster: {
          ...state.snapshot.roster,
          people: [{ characterId: other.characterId, kind: 'pc', hitDice: 0 }],
        },
      },
    });
    return other.characterId;
  });
  const selected = () =>
    t.run((ctx) => readSelectedCanonicalMilitiaState(ctx, state.militiaId));
  const before = await selected();
  if (!before) throw new Error('Missing selected militia');
  await owner.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    operationId: 'scores',
    scores: { strength: 16 },
  });
  const after = await selected();
  expect(after?.revision).toBe(before.revision + 1);
  expect(
    after?.snapshot.characters.find((row) => row.characterId === otherId)
      ?.charisma,
  ).toBe(19);
  expect(
    (await source()).snapshot.characters.find(
      (row) => row.characterId === otherId,
    ),
  ).toEqual(
    state.snapshot.characters.find((row) => row.characterId === otherId),
  );
  expect(after?.snapshot.roster.people).toEqual([
    { characterId: otherId, kind: 'pc', hitDice: 0 },
  ]);
  expect(
    (await owner.query(api.character.listCampaignCharacters, campaign)).find(
      (row) => row.character._id === otherId,
    ),
  ).toMatchObject({ isOnRoster: true, character: { charisma: 19 } });
  expect(
    (await owner.query(api.character.listByCampaign, campaign)).find(
      (row) => row._id === otherId,
    )?.charisma,
  ).toBe(19);
});

test('a real text edit reopens a sealed release for review while an identical submission writes nothing', async () => {
  const { t, owner, scope, read } = await editFixture(1);
  const initial = await read();
  if (!initial) throw new Error('Missing sheet');
  const { name, description, kind } = initial.character;
  const before = { name, description, kind };
  const base = await t.query(internal.catalogRelease.inspect, {
    releaseNumber: 1,
  });
  await prepare(t, featRows(0, 8, 1400), 2, {
    releaseNumber: 1,
    artifactFingerprint: base.manifest.artifactFingerprint,
  });
  const runId = await reconcile(t, scope.characterId, 2);
  const status = () => t.query(internal.catalogReleaseImpact.status, { runId });
  const unchanged = await owner.run((ctx) =>
    measure(ctx, () =>
      ctx.runMutation(api.characterSheet.editDetails, {
        ...scope,
        before,
        details: before,
        operationId: 'unchanged',
      }),
    ),
  );
  expect(unchanged.writes).toBe(0);
  expect((await read())?.revision).toBe(initial.revision);
  expect(await status()).toMatchObject({ isReady: true });
  await owner.mutation(api.characterSheet.editDetails, {
    ...scope,
    before,
    details: { ...before, name: 'Vessa Vale' },
    operationId: 'rename',
  });
  expect(await status()).toMatchObject({ isReady: false, pendingCount: 1 });
});

test('a text edit repopulates missing facts and refuses an incompatible selection', async () => {
  const { t, owner, scope } = await editFixture(1);
  const change = (description: string) =>
    owner.mutation(api.character.updateCharacter, {
      ...scope,
      patch: { description },
    });
  await t.run(async (ctx) => {
    const live = await ctx.db.query('catalogCharacterFacts').unique();
    if (!live) throw new Error('Missing published facts');
    await ctx.db.delete('catalogCharacterFacts', live._id);
  });
  await change('New notes');
  await t.run(async (ctx) => {
    expect(await ctx.db.query('catalogCharacterFacts').unique()).toMatchObject({
      releaseNumber: 1,
      characterId: scope.characterId,
    });
    const control = await ctx.db.query('catalogReleaseControl').unique();
    if (!control) throw new Error('Missing selection');
    await ctx.db.patch('catalogReleaseControl', control._id, {
      schemaIdentity: 'unknown',
    });
  });
  await expect(change('Invalid selection')).rejects.toThrow('fails closed');
});

async function measureEnrolledEdit(count: number) {
  const { t, owner, scope, source } = await editFixture(count);
  const state = await source();
  const people = state.snapshot.characters.map(({ characterId }) => ({
    characterId,
    kind: 'pc' as const,
    hitDice: 0,
  }));
  // A party can also grow the officers array in the weekly data. A Character
  // edit must have no reason to read or rewrite that document.
  const officers = people.map(({ characterId }) => ({
    characterId,
    role: 'commandant' as const,
  }));
  await t.run((ctx) =>
    saveMilitiaSnapshot(ctx, state, {
      revision: state.revision + 1,
      snapshot: {
        ...state.snapshot,
        roster: { ...state.snapshot.roster, people, officers },
      },
    }),
  );
  const shared = () =>
    t.run((ctx) => ctx.db.get('canonicalMilitiaState', state._id));
  const before = await shared();
  expect(before?.snapshot.characters).toEqual([]);
  expect(before?.snapshot.roster.people).toEqual([]);
  const edit = await owner.run((ctx) =>
    measure(ctx, () =>
      ctx.runMutation(api.characterSheet.editBaseScores, {
        ...scope,
        operationId: 'enrolled',
        scores: { strength: 16 },
      }),
    ),
  );
  expect(await shared()).toEqual(before);
  const after = await source();
  expect(after.revision).toBe(state.revision + 2);
  expect(after.snapshot.roster.people).toEqual(people);
  expect(after.snapshot.roster.officers).toEqual(officers);
  expect(after.snapshot.characters[0]).toMatchObject({
    characterId: scope.characterId,
    strength: 16,
  });
  return edit;
}

test('an enrolled Character edit costs the same at the full roster limit', async () => {
  const single = await measureEnrolledEdit(1);
  const full = await measureEnrolledEdit(256);
  expect(full).toEqual(single);
}, 60_000);

test('the first edit moves an old inline roster atomically without invalidating a review', async () => {
  const { t, owner, scope, source } = await editFixture(3);
  const state = await source();
  const people = state.snapshot.characters
    .map(({ characterId }, i) => ({
      characterId,
      kind: 'pc' as const,
      hitDice: i === 0 ? 0 : null,
    }))
    .reverse();
  const snapshot = {
    ...state.snapshot,
    roster: { ...state.snapshot.roster, people },
  };
  await t.run(async (ctx) => {
    for (const row of state.members ?? [])
      await ctx.db.delete('canonicalMilitiaCharacter', row._id);
    await ctx.db.patch('canonicalMilitiaState', state._id, {
      revision: 27,
      hasCharacterRows: undefined,
      snapshot,
    });
  });
  const selected = () =>
    t.run((ctx) => readSelectedCanonicalMilitiaState(ctx, state.militiaId));
  const before = await selected();
  expect(before?.snapshot).toEqual(snapshot);
  const refresh = await t.run(async (ctx) => {
    const current = await ctx.db.get('character', scope.characterId);
    if (!current) throw new Error('Missing Character');
    return measure(ctx, () => updateCanonicalCharacterFacts(ctx, current));
  });
  expect(refresh.writes).toBe(0);
  await owner.mutation(api.character.updateCharacter, {
    ...scope,
    patch: { description: 'Scout of the valley' },
  });
  const after = await selected();
  expect(after?.snapshot).toEqual(snapshot);
  expect(after?.revision).toBe(27);
  expect(after?.members).toHaveLength(3);
  await owner.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    operationId: 'after-split',
    scores: { strength: 17 },
  });
  expect((await selected())?.revision).toBe(28);
  expect((await source()).snapshot.roster.people).toEqual(people);
});

async function reviewFixture(size: number) {
  const fixture = await releaseFixture(modules);
  const { t, owner, campaignId, scope } = fixture;
  await setMigrationAuthority(t, 'sheet');
  await selectRelease(fixture, featRows(0, 8, 1400));
  await t.run((ctx) =>
    ctx.db.patch('campaign', campaignId, { e2eFixture: undefined }),
  );
  const campaign = { organizationId: scope.organizationId, campaignId };
  for (let i = 1; i < 12; i++)
    await owner.mutation(api.character.createCharacter, {
      organizationId: scope.organizationId,
      character: {
        campaignId,
        name: 'Scout ' + i,
        description: 'x'.repeat(size),
        kind: 'pc',
        level: 6,
        strength: 12,
        dexterity: 13,
        constitution: 14,
        intelligence: 15,
        wisdom: 16,
        charisma: 17,
      },
    });
  const options = await owner.query(api.canonicalSetup.options, { campaignId });
  if (!options) throw new Error('Missing setup options');
  const setup = acceptedCampaignSetup(scope.characterId);
  setup.state.militiaSnapshot.characters = options.characters.map(
    ({ name: _name, ...facts }) => facts,
  );
  setup.state.militiaSnapshot.roster.people = options.characters.map(
    ({ characterId }) => ({ characterId, kind: 'pc', hitDice: null }),
  );
  const key = await owner.mutation(api.canonicalSetup.initialize, {
    campaignId,
    initializationId: 'review',
    setup,
  });
  return { ...fixture, campaign, key };
}

async function measureReview(size: number) {
  const { owner, campaignId, campaign, key } = await reviewFixture(size);
  const militiaScope = { campaignId, militiaId: key.militiaId };
  const roster = await owner.run((ctx) =>
    measure(ctx, () =>
      ctx.runQuery(api.character.listCampaignCharacters, {
        ...campaign,
        levelDetails: 'none',
      }),
    ),
  );
  const officers = await owner.run((ctx) =>
    measure(ctx, () =>
      ctx.runQuery(api.character.listByCampaign, {
        ...campaign,
        includeInactive: true,
        levelDetails: 'militiaOnly',
      }),
    ),
  );
  const ledger = await owner.run((ctx) =>
    measure(ctx, () => ctx.runQuery(api.canonicalLedger.read, militiaScope)),
  );
  const workspace = await owner.run((ctx) =>
    measure(ctx, () =>
      ctx.runQuery(api.canonicalDraftPersistence.workspace, { campaignId }),
    ),
  );
  const preview = await owner.run((ctx) =>
    measure(ctx, () =>
      ctx.runQuery(api.canonicalDraftPersistence.preview, key),
    ),
  );
  const navigation = await owner.run((ctx) =>
    measure(ctx, () =>
      ctx.runQuery(api.campaign.listNavigationContexts, {
        organizationId: campaign.organizationId,
      }),
    ),
  );
  return { roster, officers, ledger, workspace, preview, navigation };
}

// One level-one Character plus eleven level-six scouts, all enrolled. The
// workspace reads current names once. Reviews with unchanged facts never need notes.
test('full roster lists skip level rows and weekly review avoids redundant Character reads', async () => {
  const plain = await measureReview(0);
  const noted = await measureReview(1024);
  expect(noted.workspace.bytes - plain.workspace.bytes).toBe(11 * 1024);
  expect(noted.workspace.documents).toBeLessThan(50);
  expect(noted.workspace.bytes).toBeLessThan(35000);
  for (const key of ['ledger', 'preview', 'navigation'] as const)
    expect(noted[key]).toEqual(plain[key]);
  expect(noted.roster.documents).toBeLessThan(50);
  expect(noted.roster.bytes).toBeLessThan(34000);
  expect(noted.officers.documents).toBeLessThan(38);
  expect(noted.officers.bytes).toBeLessThan(28000);
  for (const read of [noted.ledger, noted.preview]) {
    expect(read.documents).toBeLessThan(39);
    expect(read.bytes).toBeLessThan(17000);
    expect(read.writes).toBe(0);
  }
  expect(noted.navigation.bytes).toBeLessThan(1000);
});

test('roster names stay live without invalidating a review, and archiving still invalidates it', async () => {
  const { owner, outsider, campaignId, scope, key, campaign } =
    await reviewFixture(0);
  const workspace = () =>
    owner.query(api.canonicalDraftPersistence.workspace, { campaignId });
  const preview = () => owner.query(api.canonicalDraftPersistence.preview, key);
  const original = await workspace();
  expect(original?.people).toHaveLength(12);
  expect(original?.setupNotes).toBe('Accepted mid-campaign state');
  await expect(
    outsider.query(api.canonicalDraftPersistence.workspace, { campaignId }),
  ).rejects.toThrow('Campaign access required');
  const reviewed = await preview();
  await owner.mutation(api.character.updateCharacter, {
    ...scope,
    patch: { name: 'New name' },
  });
  expect((await workspace())?.people).toContainEqual({
    characterId: scope.characterId,
    name: 'New name',
  });
  expect(await preview()).toEqual(reviewed);
  const summary = await owner.query(api.character.listCampaignCharacters, {
    ...campaign,
    levelDetails: 'none',
  });
  expect(summary).toHaveLength(12);
  expect(
    summary.every(
      (row) => row.isOnRoster && row.character.classLevels === undefined,
    ),
  ).toBe(true);
  expect(
    summary.find((row) => row.character.name === 'Scout 3')?.character.level,
  ).toBe(6);
  await owner.mutation(api.character.archiveCharacter, {
    ...scope,
    isActive: false,
  });
  expect(
    (await workspace())?.snapshot.characters.find(
      (row) => row.characterId === scope.characterId,
    )?.isActive,
  ).toBe(false);
  expect((await preview()).reviewed.sourceRevision).toBe(
    reviewed.reviewed.sourceRevision + 1,
  );
});

test('a stale roster reference exposes neither private names nor changed private sheet facts', async () => {
  const { t, owner, campaignId, scope, key } = await reviewFixture(0);
  const workspace = () =>
    owner.query(api.canonicalDraftPersistence.workspace, { campaignId });
  const before = await workspace();
  const reviewed = await owner.query(
    api.canonicalDraftPersistence.preview,
    key,
  );
  await t.run(async (ctx) => {
    const row = await ctx.db
      .query('catalogCharacterFacts')
      .withIndex('by_characterId', (q) =>
        q.eq('characterId', scope.characterId),
      )
      .unique();
    if (!row) throw new Error('Missing published Character facts');
    await ctx.db.patch('character', scope.characterId, {
      campaignId: undefined,
      name: 'Private',
    });
    await ctx.db.patch('catalogCharacterFacts', row._id, {
      facts: { ...row.facts, charisma: 24 },
    });
  });
  const after = await workspace();
  expect(after?.people).toContainEqual({
    characterId: scope.characterId,
    name: null,
  });
  expect(after?.snapshot).toEqual(before?.snapshot);
  expect(await owner.query(api.canonicalDraftPersistence.preview, key)).toEqual(
    reviewed,
  );
});
