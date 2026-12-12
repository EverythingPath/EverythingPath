// @vitest-environment edge-runtime
import { convexTest } from 'convex-test';
import type { WithoutSystemFields } from 'convex/server';
import { expect, test } from 'vitest';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import {
  holdScheduledFunctions,
  runCatalogCopyTurns,
} from '../tests/catalog-copy-turns';
import { api, internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { applyToSheet } from './catalogCopyTurns';
import { updateCanonicalCharacterFacts } from './lib/canonicalCharacters';
import schema from './schema';

// customize-fanout-limit (PRD #251), fix round 1: the turns of a campaign's
// writes on one definition (convex/catalogCopyTurns.ts) end, in any order,
// at what the campaign's definitions finally are; a turn run again at any
// later time writes nothing; a Character that came to the campaign after a
// customization keeps its definitions, one that left keeps what it had, and
// a turn does not need the writer's account. Characters by number only.

holdScheduledFunctions();

const modules = import.meta.glob('./**/*.ts');

type Scope = {
  organizationId: string;
  campaignId: Id<'campaign'>;
  characterId: Id<'character'>;
};
type TurnArgs = {
  catalogEntryId: Id<'catalogEntry'>;
  operationId: string;
  actor: string;
  characterId: Id<'character'>;
  writeEpoch?: number;
};

function handlerOf(registered: unknown) {
  const handler: unknown = Reflect.get(Object(registered), '_handler');
  if (typeof handler !== 'function') throw new Error('Not a Convex function');
  return handler as (ctx: unknown, args: unknown) => Promise<unknown>;
}

async function fixture() {
  const t = convexTest(schema, modules);
  const [campaignId, elsewhereId] = await t.run(async (ctx) => {
    for (const name of ['owner', 'member', 'writer'])
      await ctx.db.insert('user', {
        tokenIdentifier: `test|${name}`,
        orgIds: [{ orgId: 'org', role: 'member' }],
        characterSheetDemo: true,
      });
    const campaign = (name: string) =>
      ctx.db.insert('campaign', {
        name,
        description: '',
        organizationId: 'org',
        ownerId: 'test|owner',
        e2eFixture: {
          namespace: 'turn-orders',
          version: 1,
          workerKey: '0',
          caseKey: 'turn-orders',
          campaignKey: name,
        },
      });
    return [await campaign('Party'), await campaign('Elsewhere')];
  });
  const owner = t.withIdentity({ tokenIdentifier: 'test|owner' });
  const member = t.withIdentity({ tokenIdentifier: 'test|member' });
  const writer = t.withIdentity({ tokenIdentifier: 'test|writer' });
  type Actor = typeof owner;
  const scopes = new Map<Id<'character'>, Scope>();
  const scope = (characterId: Id<'character'>) => {
    const found = scopes.get(characterId);
    if (!found) throw new Error('No scope');
    return found;
  };
  const read = async (characterId: Id<'character'>, actor: Actor = owner) => {
    const sheet = withSheetCatalog(
      await actor.query(api.characterSheet.read, scope(characterId)),
    );
    if (!sheet) throw new Error('No sheet');
    return sheet;
  };
  const create = async (
    name: string,
    actor: Actor = owner,
    inCampaign = campaignId,
  ) => {
    const characterId = await actor.mutation(api.characterSheet.create, {
      organizationId: 'org',
      campaignId: inCampaign,
      name,
      kind: 'pc',
      operationId: `create-${name}`,
    });
    scopes.set(characterId, {
      organizationId: 'org',
      campaignId: inCampaign,
      characterId,
    });
    return characterId;
  };

  // The probe class casts from the Wizard list; its copy is edited to
  // other lists. Each Spell is on some of them.
  const first = await create('1');
  const wizard = (await read(first)).catalogEntries.find(
    (row) => row.name === 'Wizard',
  );
  const wizardDetail = wizard?.detail;
  if (
    wizardDetail?.kind !== 'class' ||
    !('casting' in wizardDetail) ||
    !wizardDetail.casting
  )
    throw new Error('No Wizard');
  const classDetail = { ...wizardDetail, featuresByLevel: [] };
  const casting = wizardDetail.casting;
  const { probeClass, probeSpell, power } = await t.run(async (ctx) => {
    const global = (
      name: string,
      body: Pick<Doc<'catalogEntry'>, 'detail' | 'modifiers'>,
    ) =>
      ctx.db.insert('catalogEntry', {
        scope: 'global',
        name,
        ruleIdentity: name.toLowerCase().replaceAll(' ', '-'),
        stacksWithItself: false,
        sources: [],
        ...body,
      } as WithoutSystemFields<Doc<'catalogEntry'>>);
    const spell = (name: string, levels: Record<string, number>) =>
      global(name, {
        modifiers: [],
        detail: { kind: 'spell', levels, school: 'evocation' },
      });
    const ids = {
      probeClass: await global('Probe Class', {
        modifiers: [],
        detail: classDetail,
      }),
      probeSpell: await spell('Probe Spell', { wizard: 1, cleric: 2, bard: 3 }),
      power: await global('Power', {
        modifiers: [{ target: 'ability.str', bonusType: 'untyped', value: 2 }],
        detail: { kind: 'feat' },
      }),
    };
    await spell('Cleric Spell', { cleric: 1 });
    await spell('Wizard Spell', { wizard: 2 });
    return ids;
  });

  /** A sheet of the probe class with Power and the probe Spell recorded. */
  const sheet = async (
    name: string,
    actor: Actor = owner,
    inCampaign = campaignId,
  ) => {
    const characterId =
      name === '1' ? first : await create(name, actor, inCampaign);
    const level = (await read(characterId, actor)).entries.find(
      (row) => row.kind === 'classLevel',
    );
    if (!level) throw new Error('No class level');
    await actor.mutation(api.characterSheet.editClassLevel, {
      ...scope(characterId),
      entryId: level._id,
      classEntryId: probeClass,
      operationId: 'probe-level',
    });
    await actor.mutation(api.characterSheet.selectEntry, {
      ...scope(characterId),
      catalogEntryId: power,
      operationId: 'power',
    });
    await actor.mutation(api.characterSheetSpells.record, {
      ...scope(characterId),
      castingClassId: probeClass,
      catalogEntryId: probeSpell,
      operationId: 'probe-spell',
    });
    return characterId;
  };

  const scheduled = async (name: string) =>
    await t.run(async (ctx) =>
      (await ctx.db.system.query('_scheduled_functions').collect()).filter(
        (job) => job.name === name && job.state.kind === 'pending',
      ),
    );
  /** Runs the pending pages of `operationId`'s write, not its turns. */
  const pages = async (operationId: string) => {
    for (;;) {
      const page = (await scheduled('catalogCopyTurns:scheduleTurns')).find(
        (job) =>
          (job.args[0] as { operationId: string }).operationId === operationId,
      );
      if (!page) return;
      await t.run((ctx) => ctx.scheduler.cancel(page._id));
      await t.mutation(
        internal.catalogCopyTurns.scheduleTurns,
        page.args[0] as never,
      );
    }
  };
  /** Runs a turn in a transaction of its own; the documents it wrote. */
  const runTurn = async (args: TurnArgs) =>
    await t.run(async (ctx) => {
      const before = await ctx.meta.getTransactionMetrics();
      await handlerOf(applyToSheet)(ctx, args);
      return (
        (await ctx.meta.getTransactionMetrics()).documentsWritten.used -
        before.documentsWritten.used
      );
    });
  /** Takes `operationId`'s pending turn for one Character; the documents it wrote. */
  const turn = async (operationId: string, characterId: Id<'character'>) => {
    const job = (await scheduled('catalogCopyTurns:applyToSheet')).find(
      (one) => {
        const args = one.args[0] as TurnArgs;
        return (
          args.operationId === operationId && args.characterId === characterId
        );
      },
    );
    if (!job) throw new Error(`No turn of ${operationId}`);
    await t.run((ctx) => ctx.scheduler.cancel(job._id));
    return await runTurn(job.args[0] as TurnArgs);
  };

  /**
   * What a sheet stores: its rows, its Spell browser rows and summaries,
   * its warning acceptances and its facts, with its own ids (Character,
   * rows, Character-scoped definitions) named by position or rule identity
   * and without creation times, so sheets built alike compare equal.
   */
  const state = async (characterId: Id<'character'>) => {
    const stored = await t.run(async (ctx) => ({
      entries: await ctx.db
        .query('characterSheetEntry')
        .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
        .collect(),
      spells: await ctx.db
        .query('spellCatalogIndex')
        .withIndex('by_characterId_and_ruleIdentity', (q) =>
          q.eq('characterId', characterId),
        )
        .collect(),
      summaries: await ctx.db
        .query('spellCatalogSummary')
        .withIndex(
          'by_characterId_and_castingClassId_and_kind_and_value',
          (q) => q.eq('characterId', characterId),
        )
        .collect(),
      warnings: await ctx.db
        .query('acceptedWarning')
        .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
        .collect(),
      facts: (
        await ctx.db
          .query('catalogCharacterFacts')
          .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
          .collect()
      ).map((row) => row.facts),
      permanent: (await ctx.db.get('character', characterId))
        ?.sheetPermanentFacts,
      own: await ctx.db
        .query('catalogEntry')
        .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
        .collect(),
    }));
    const { own, ...body } = stored;
    let text = JSON.stringify(body).replaceAll(characterId, 'character');
    body.entries.forEach((row, index) => {
      text = text.replaceAll(row._id, `row-${index}`);
    });
    for (const row of own)
      text = text.replaceAll(
        row._id,
        `own:${(row.ruleIdentity ?? row.name).replaceAll(characterId, '')}`,
      );
    const parsed = JSON.parse(text, (key, value: unknown) =>
      key === '_id' || key === '_creationTime' ? undefined : value,
    ) as Record<string, unknown[]>;
    for (const key of ['spells', 'summaries'])
      parsed[key]?.sort((a, b) =>
        JSON.stringify(a).localeCompare(JSON.stringify(b)),
      );
    return parsed;
  };
  /** How many of a Character's stored rows name `catalogEntryId`. */
  const naming = async (
    characterId: Id<'character'>,
    catalogEntryId: Id<'catalogEntry'>,
  ) =>
    (await state(characterId)).entries?.filter((row) =>
      JSON.stringify(row).includes(catalogEntryId),
    ).length;
  const character = (characterId: Id<'character'>) =>
    t.run((ctx) => ctx.db.get('character', characterId));
  /** The Spell browser's level for the probe Spell under `castingClassId`. */
  const browserLevel = async (
    characterId: Id<'character'>,
    castingClassId: Id<'catalogEntry'>,
  ) =>
    await t.run(
      async (ctx) =>
        (
          await ctx.db
            .query('spellCatalogIndex')
            .withIndex('by_characterId_and_ruleIdentity', (q) =>
              q
                .eq('characterId', characterId)
                .eq('ruleIdentity', 'probe-spell'),
            )
            .collect()
        ).find((row) => row.castingClassId === castingClassId)?.level,
    );
  const customize = async (
    characterId: Id<'character'>,
    operationId: string,
    { actor = owner, catalogEntryId = probeClass } = {},
  ) =>
    await actor.mutation(api.catalogCopies.customizeForCampaign, {
      ...scope(characterId),
      catalogEntryId,
      operationId,
    });
  /** Edits the copy of the probe class to cast from `classTag`'s list. */
  const editList = async (
    characterId: Id<'character'>,
    copyId: Id<'catalogEntry'>,
    { classTag, operationId }: { classTag: string; operationId: string },
  ) =>
    await owner.mutation(api.catalogCopies.editDefinition, {
      ...scope(characterId),
      catalogEntryId: copyId,
      detail: { ...classDetail, casting: { ...casting, classTag } },
      operationId,
    });
  /** A public Character Move of `characterId` to `destination`, to its end. */
  const move = async (
    characterId: Id<'character'>,
    destination: Id<'campaign'>,
    actor: Actor = owner,
  ) => {
    const command = { characterId, operationId: `move-${destination}` };
    let progress = await actor.mutation(api.characterMoves.start, {
      ...command,
      destinationCampaignId: destination,
    });
    for (
      let step = 0;
      step < 50 &&
      (progress.state === 'preparing' || progress.state === 'ready');
      step++
    )
      progress = await actor.mutation(api.characterMoves.resume, command);
    expect(progress.state).toBe('completed');
    scopes.set(characterId, { ...scope(characterId), campaignId: destination });
  };
  return {
    t,
    owner,
    member,
    writer,
    campaignId,
    elsewhereId,
    probeClass,
    probeSpell,
    power,
    classDetail,
    casting,
    sheet,
    pages,
    turn,
    runTurn,
    state,
    naming,
    character,
    browserLevel,
    customize,
    editList,
    move,
    read,
    scope,
  };
}

test("an edit's turn before the customize's turn leaves the Spell browser where one transaction per write leaves it, as do the turns in their own order", async () => {
  const f = await fixture();
  const caller = await f.sheet('1');
  const control = await f.sheet('2');
  const early = await f.sheet('3');
  const late = await f.sheet('4');
  const copyId = await f.customize(caller, 'customize');
  await f.pages('customize');
  await f.turn('customize', control);
  await f.editList(caller, copyId, { classTag: 'cleric', operationId: 'edit' });
  await f.pages('edit');
  await f.turn('edit', control);
  // The edit's turn first, then the customize's.
  await f.turn('edit', early);
  await f.turn('customize', early);
  await f.turn('customize', late);
  await f.turn('edit', late);
  expect(await f.browserLevel(control, copyId)).toBe(2);
  const expected = await f.state(control);
  expect(await f.state(caller)).toEqual(expected);
  expect(await f.state(early)).toEqual(expected);
  expect(await f.state(late)).toEqual(expected);
});

test('the turns of two edits end on the later one in either order', async () => {
  const f = await fixture();
  const caller = await f.sheet('1');
  const control = await f.sheet('2');
  const reversed = await f.sheet('3');
  const copyId = await f.customize(caller, 'customize');
  await runCatalogCopyTurns(f.t);
  await f.editList(caller, copyId, {
    classTag: 'cleric',
    operationId: 'edit-earlier',
  });
  await f.pages('edit-earlier');
  await f.turn('edit-earlier', control);
  await f.editList(caller, copyId, {
    classTag: 'bard',
    operationId: 'edit-later',
  });
  await f.pages('edit-later');
  await f.turn('edit-later', control);
  await f.turn('edit-later', reversed);
  await f.turn('edit-earlier', reversed);
  expect(await f.browserLevel(control, copyId)).toBe(3);
  const expected = await f.state(control);
  expect(await f.state(caller)).toEqual(expected);
  expect(await f.state(reversed)).toEqual(expected);
});

test("a customize, an edit and a second player's customize interleaved: the second player's sheet is complete when the call returns, and every order of the turns ends there", async () => {
  const f = await fixture();
  const caller = await f.sheet('1');
  const control = await f.sheet('2');
  const second = await f.sheet('3', f.member);
  const mixed = await f.sheet('4');
  const copyId = await f.customize(caller, 'customize');
  await f.pages('customize');
  await f.turn('customize', control);
  await f.editList(caller, copyId, { classTag: 'cleric', operationId: 'edit' });
  await f.pages('edit');
  await f.turn('edit', control);
  // The second player customizes the original before either of their
  // turns ran: the existing copy, and their sheet as if both had run.
  expect(
    await f.customize(second, 'customize-again', { actor: f.member }),
  ).toBe(copyId);
  const expected = await f.state(control);
  expect(await f.state(second)).toEqual(expected);
  expect(await f.naming(second, f.probeClass)).toBe(0);
  expect((await f.character(second))?.sheetLastOperationId).toBe(
    'customize-again',
  );
  expect(await f.turn('edit', second)).toBe(0);
  expect(await f.turn('customize', second)).toBe(0);
  await f.turn('edit', mixed);
  await f.turn('customize', mixed);
  expect(await f.state(mixed)).toEqual(expected);
  expect(await f.state(caller)).toEqual(expected);
});

test("a turn run again by an operator after the player's own later write writes no document", async () => {
  const f = await fixture();
  const caller = await f.sheet('1');
  const holder = await f.sheet('2', f.member);
  const copyId = await f.customize(caller, 'customize');
  await f.editList(caller, copyId, { classTag: 'cleric', operationId: 'edit' });
  await runCatalogCopyTurns(f.t);
  expect(await f.naming(holder, copyId)).toBeGreaterThan(0);
  // The player's own write after the turns.
  const level = (await f.read(holder, f.member)).entries.find(
    (row) => row.kind === 'classLevel',
  );
  if (!level) throw new Error('No class level');
  await f.member.mutation(api.characterSheet.addClassLevel, {
    ...f.scope(holder),
    classEntryId: copyId,
    operationId: 'own-level',
  });
  const before = await f.state(holder);
  const revision = (await f.character(holder))?.sheetRevision;
  // The operator runs the campaign's turns of both writes again.
  for (const operationId of ['customize', 'edit']) {
    const turn = {
      catalogEntryId: copyId,
      operationId,
      actor: 'test|owner',
      characterId: holder,
    };
    expect(await f.runTurn(turn)).toBe(0);
  }
  await f.t.mutation(internal.catalogCopyTurns.scheduleTurns, {
    campaignId: f.campaignId,
    catalogEntryId: copyId,
    operationId: 'customize',
    actor: 'test|owner',
    cursor: null,
  });
  await runCatalogCopyTurns(f.t);
  expect(await f.state(holder)).toEqual(before);
  expect((await f.character(holder))?.sheetRevision).toBe(revision);
  expect((await f.character(holder))?.sheetLastOperationId).toBe('own-level');
});

test("a changed modifier with no row to write is recalculated and recorded on the holder's sheet by its first turn, and the turn run again writes nothing", async () => {
  const f = await fixture();
  const caller = await f.sheet('1');
  const holder = await f.sheet('2', f.member);
  const copyId = await f.customize(caller, 'customize', {
    catalogEntryId: f.power,
  });
  await runCatalogCopyTurns(f.t);
  expect(await f.naming(holder, copyId)).toBeGreaterThan(0);
  const permanent = (await f.state(holder)).permanent as unknown as {
    strength: number;
  };
  await f.owner.mutation(api.catalogCopies.editDefinition, {
    ...f.scope(caller),
    catalogEntryId: copyId,
    modifiers: [{ target: 'ability.str', bonusType: 'untyped', value: 4 }],
    operationId: 'edit-power',
  });
  await f.pages('edit-power');
  const rows = (await f.state(holder)).entries;
  const written = await f.turn('edit-power', holder);
  expect(written).toBeGreaterThan(0);
  expect((await f.state(holder)).entries).toEqual(rows);
  expect((await f.state(holder)).permanent).toEqual({
    ...permanent,
    strength: permanent.strength + 2,
  });
  const remote = await f.character(holder);
  expect(remote?.sheetLastOperationId).toBe('edit-power');
  expect(remote?.sheetUpdatedBy).toBe('test|owner');
  expect(
    await f.runTurn({
      catalogEntryId: copyId,
      operationId: 'edit-power',
      actor: 'test|owner',
      characterId: holder,
    }),
  ).toBe(0);
});

test('a Character that moved into the campaign after the customization keeps its definitions through a late page and an operator re-run', async () => {
  const f = await fixture();
  const caller = await f.sheet('1');
  const member = await f.sheet('2');
  const arrival = await f.sheet('3', f.owner, f.elsewhereId);
  const copyId = await f.customize(caller, 'customize');
  // The page runs after the Character arrived.
  await f.move(arrival, f.campaignId);
  const before = await f.state(arrival);
  await f.pages('customize');
  expect(await f.turn('customize', arrival)).toBe(0);
  expect(await f.turn('customize', member)).toBeGreaterThan(0);
  // The operator runs the campaign's turns again.
  await f.t.mutation(internal.catalogCopyTurns.scheduleTurns, {
    campaignId: f.campaignId,
    catalogEntryId: copyId,
    operationId: 'customize',
    actor: 'test|owner',
    cursor: null,
  });
  await runCatalogCopyTurns(f.t);
  expect(await f.state(arrival)).toEqual(before);
  expect(await f.naming(arrival, f.probeClass)).toBeGreaterThan(0);
  expect(await f.naming(arrival, copyId)).toBe(0);
});

test('a Character that moved out of the campaign before its turn keeps the original', async () => {
  const f = await fixture();
  const caller = await f.sheet('1');
  const leaving = await f.sheet('2');
  const copyId = await f.customize(caller, 'customize');
  await f.pages('customize');
  await f.move(leaving, f.elsewhereId);
  const before = await f.state(leaving);
  expect(await f.turn('customize', leaving)).toBe(0);
  expect(await f.state(leaving)).toEqual(before);
  expect(await f.naming(leaving, f.probeClass)).toBeGreaterThan(0);
  expect(await f.naming(leaving, copyId)).toBe(0);
});

test("the other sheets converge when the writer's account is gone before the turns run, attributed to the writer", async () => {
  const f = await fixture();
  const writer = await f.sheet('1', f.writer);
  const holder = await f.sheet('2', f.member);
  const copyId = await f.customize(writer, 'customize', { actor: f.writer });
  await f.t.run(async (ctx) => {
    const user = await ctx.db
      .query('user')
      .withIndex('by_tokenIdentifier', (q) =>
        q.eq('tokenIdentifier', 'test|writer'),
      )
      .unique();
    if (user) await ctx.db.delete('user', user._id);
  });
  await runCatalogCopyTurns(f.t);
  expect(await f.naming(holder, f.probeClass)).toBe(0);
  expect(await f.naming(holder, copyId)).toBeGreaterThan(0);
  const remote = await f.character(holder);
  expect(remote?.sheetLastOperationId).toBe('customize');
  expect(remote?.sheetUpdatedBy).toBe('test|writer');
});

// Fix round 2: a turn brings each stored document of a sheet that is
// calculated from catalog definitions to what the campaign's definitions
// give now, compared with what is stored; one case per document and kind of
// definition a public edit can reach.

/** A global Archetype of the probe class that casts from `classTag`'s list. */
const listArchetype = (probeClass: Id<'catalogEntry'>, classTag: string) => ({
  kind: 'archetype' as const,
  classEntryIds: [probeClass],
  adds: [],
  replaces: [],
  casting: { spellList: { classTag } },
});

test("an edit of a campaign Archetype's spell list refiles the Spell browser of every sheet that holds it, as the caller's", async () => {
  const f = await fixture();
  const caller = await f.sheet('1');
  const holder = await f.sheet('2');
  const archetype = await f.t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Probe Archetype',
      ruleIdentity: 'probe-archetype',
      stacksWithItself: false,
      sources: [],
      modifiers: [],
      detail: listArchetype(f.probeClass, 'wizard'),
    }),
  );
  for (const id of [caller, holder])
    await f.owner.mutation(api.characterSheet.setArchetypeSelected, {
      ...f.scope(id),
      classEntryId: f.probeClass,
      catalogEntryId: archetype,
      selected: true,
      operationId: 'select-archetype',
    });
  const copyId = await f.customize(caller, 'customize-archetype', {
    catalogEntryId: archetype,
  });
  await runCatalogCopyTurns(f.t);
  expect(await f.browserLevel(holder, f.probeClass)).toBe(1);
  await f.owner.mutation(api.catalogCopies.editDefinition, {
    ...f.scope(caller),
    catalogEntryId: copyId,
    detail: listArchetype(f.probeClass, 'cleric'),
    operationId: 'edit-archetype',
  });
  await runCatalogCopyTurns(f.t);
  expect(await f.browserLevel(caller, f.probeClass)).toBe(2);
  expect(await f.browserLevel(holder, f.probeClass)).toBe(2);
  expect(await f.state(holder)).toEqual(await f.state(caller));
});

// Fix round 3: the step asks the calculation which Spellcastings the sheet
// has, so a sheet that applies the Archetype by any route is brought along:
// a Selection saved without a class binding, and one that keeps its
// original class's binding after the class is switched to its Unchained
// version (the calculation matches it by class family).

/** A global Archetype; the probe class's Spell browser level on each sheet after its list is edited to the Cleric list. */
async function editedArchetypeLevels(
  f: Awaited<ReturnType<typeof fixture>>,
  {
    classEntryIds,
    select,
    castingClassId,
  }: {
    classEntryIds: Id<'catalogEntry'>[];
    select: (
      characterId: Id<'character'>,
      archetype: Id<'catalogEntry'>,
    ) => Promise<unknown>;
    castingClassId: Id<'catalogEntry'>;
  },
) {
  const caller = await f.sheet('1');
  const holder = await f.sheet('2');
  const detail = (classTag: string) => ({
    ...listArchetype(f.probeClass, classTag),
    classEntryIds,
  });
  const archetype = await f.t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Probe Archetype',
      ruleIdentity: 'probe-archetype',
      stacksWithItself: false,
      sources: [],
      modifiers: [],
      detail: detail('wizard'),
    }),
  );
  for (const id of [caller, holder]) await select(id, archetype);
  const copyId = await f.customize(caller, 'customize-archetype', {
    catalogEntryId: archetype,
  });
  await runCatalogCopyTurns(f.t);
  expect(await f.browserLevel(holder, castingClassId)).toBe(1);
  await f.owner.mutation(api.catalogCopies.editDefinition, {
    ...f.scope(caller),
    catalogEntryId: copyId,
    detail: detail('cleric'),
    operationId: 'edit-archetype',
  });
  await runCatalogCopyTurns(f.t);
  const calculated = (await f.read(holder)).calculated.spellcastings.find(
    (casting) => casting.classEntryId === castingClassId,
  )?.spellList.classTag;
  return {
    calculated,
    caller: await f.browserLevel(caller, castingClassId),
    holder: await f.browserLevel(holder, castingClassId),
  };
}

test('an edit of a campaign Archetype whose Selection has no class binding refiles the Spell browser of every sheet that holds it', async () => {
  const f = await fixture();
  expect(
    await editedArchetypeLevels(f, {
      classEntryIds: [f.probeClass],
      castingClassId: f.probeClass,
      select: async (characterId, archetype) => {
        const rowId = await f.owner.mutation(api.characterSheet.selectEntry, {
          ...f.scope(characterId),
          catalogEntryId: archetype,
          operationId: 'select-archetype',
        });
        const row = await f.t.run((ctx) =>
          ctx.db.get('characterSheetEntry', rowId),
        );
        expect(row?.state).toEqual({ kind: 'archetype' });
      },
    }),
  ).toEqual({ calculated: 'cleric', caller: 2, holder: 2 });
});

test("an edit of a campaign Archetype refiles the Spell browser of a sheet whose Selection keeps its original class's binding after a switch to the Unchained class", async () => {
  const f = await fixture();
  const unchained = await f.t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Probe Class (Unchained)',
      ruleIdentity: 'probe-class-unchained',
      stacksWithItself: false,
      sources: [],
      modifiers: [],
      detail: { ...f.classDetail, counterpartOf: f.probeClass },
    }),
  );
  expect(
    await editedArchetypeLevels(f, {
      classEntryIds: [f.probeClass, unchained],
      castingClassId: unchained,
      select: async (characterId, archetype) => {
        await f.owner.mutation(api.characterSheet.setArchetypeSelected, {
          ...f.scope(characterId),
          classEntryId: f.probeClass,
          catalogEntryId: archetype,
          selected: true,
          operationId: 'select-archetype',
        });
        const level = (await f.read(characterId)).entries.find(
          (row) => row.kind === 'classLevel',
        );
        if (!level) throw new Error('No class level');
        await f.owner.mutation(api.characterSheet.switchClassVersion, {
          ...f.scope(characterId),
          entryId: level._id,
          classEntryId: unchained,
          operationId: 'switch-class-version',
        });
        expect(
          (await f.read(characterId)).entries.find(
            (row) => row.kind === 'archetype',
          )?.state,
        ).toMatchObject({ classEntryId: f.probeClass });
      },
    }),
  ).toEqual({ calculated: 'cleric', caller: 2, holder: 2 });
});

test('a campaign class that gains casting by an edit gets Spell browser rows on every sheet that holds it, as the caller', async () => {
  const f = await fixture();
  const caller = await f.sheet('1');
  const holder = await f.sheet('2');
  const { casting: _casting, ...plain } = f.classDetail;
  const plainClass = await f.t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Plain Class',
      ruleIdentity: 'plain-class',
      stacksWithItself: false,
      sources: [],
      modifiers: [],
      detail: plain,
    }),
  );
  for (const id of [caller, holder])
    await f.owner.mutation(api.characterSheet.addClassLevel, {
      ...f.scope(id),
      classEntryId: plainClass,
      operationId: 'plain-level',
    });
  const copyId = await f.customize(caller, 'customize-plain', {
    catalogEntryId: plainClass,
  });
  await runCatalogCopyTurns(f.t);
  // No row: the class casts nothing yet.
  expect(await f.browserLevel(holder, copyId)).toBeNull();
  await f.owner.mutation(api.catalogCopies.editDefinition, {
    ...f.scope(caller),
    catalogEntryId: copyId,
    detail: { ...plain, casting: { ...f.casting, classTag: 'cleric' } },
    operationId: 'edit-plain',
  });
  await runCatalogCopyTurns(f.t);
  expect(await f.browserLevel(caller, copyId)).toBe(2);
  expect(await f.browserLevel(holder, copyId)).toBe(2);
  expect(await f.state(holder)).toEqual(await f.state(caller));
});

test("a campaign class that loses casting by an edit leaves every holder's Spell browser rows as the caller's", async () => {
  const f = await fixture();
  const caller = await f.sheet('1');
  const holder = await f.sheet('2');
  const copyId = await f.customize(caller, 'customize');
  await runCatalogCopyTurns(f.t);
  const { casting: _casting, ...plain } = f.classDetail;
  await f.owner.mutation(api.catalogCopies.editDefinition, {
    ...f.scope(caller),
    catalogEntryId: copyId,
    detail: plain,
    operationId: 'edit-no-casting',
  });
  await runCatalogCopyTurns(f.t);
  expect(await f.state(holder)).toEqual(await f.state(caller));
  // Both keep the class's rows, filed as not available but for the Spell the
  // sheet recorded (the probe Spell), and no summary counts an available
  // Spell that is not recorded: the class has no Spell browser any more.
  for (const id of [caller, holder]) {
    const { spells, summaries } = await f.t.run(async (ctx) => ({
      spells: await ctx.db
        .query('spellCatalogIndex')
        .withIndex('by_characterId_and_castingClassId_and_name', (q) =>
          q.eq('characterId', id).eq('castingClassId', copyId),
        )
        .collect(),
      summaries: await ctx.db
        .query('spellCatalogSummary')
        .withIndex(
          'by_characterId_and_castingClassId_and_kind_and_value',
          (q) => q.eq('characterId', id).eq('castingClassId', copyId),
        )
        .collect(),
    }));
    expect(spells.length).toBeGreaterThan(1);
    expect(
      spells.filter((row) => row.available).map((row) => row.ruleIdentity),
    ).toEqual(['probe-spell']);
    expect(spells.find((row) => row.available)?.recorded).toBe(true);
    expect(summaries.length).toBeGreaterThan(0);
    expect(summaries.map((row) => row.unrecordedCount)).toEqual(
      summaries.map(() => 0),
    );
  }
});

test("an edit of a campaign Spell's levels refiles it in the Spell browser of every sheet that holds it, as the caller's", async () => {
  const f = await fixture();
  const caller = await f.sheet('1');
  const holder = await f.sheet('2');
  const copyId = await f.customize(caller, 'customize-spell', {
    catalogEntryId: f.probeSpell,
  });
  await runCatalogCopyTurns(f.t);
  await f.owner.mutation(api.catalogCopies.editDefinition, {
    ...f.scope(caller),
    catalogEntryId: copyId,
    detail: {
      kind: 'spell',
      levels: { wizard: 4, cleric: 2, bard: 3 },
      school: 'evocation',
    },
    operationId: 'edit-spell',
  });
  await runCatalogCopyTurns(f.t);
  expect(await f.browserLevel(caller, f.probeClass)).toBe(4);
  expect(await f.browserLevel(holder, f.probeClass)).toBe(4);
  expect(await f.state(holder)).toEqual(await f.state(caller));
});

// CRB p. 66: the Ranger's hunter's bond at 4th level; an Archetype whose
// edit replaces it takes the animal companion's support (the Guide's rule,
// APG p. 125). The keys are those `companionGrantingFeatures` names.
test("an Archetype edit that replaces a holder's companion feature interrupts the holder's Companion Relationship, and the Companion's stored facts are those its definitions give", async () => {
  const f = await fixture();
  const caller = await f.sheet('1');
  const holder = await f.sheet('2');
  const { ranger, guide, bond } = await f.t.run(async (ctx) => {
    const global = (
      name: string,
      ruleIdentity: string,
      detail: Doc<'catalogEntry'>['detail'],
    ) =>
      ctx.db.insert('catalogEntry', {
        scope: 'global',
        name,
        ruleIdentity,
        stacksWithItself: false,
        sources: [],
        modifiers: [],
        detail,
      } as WithoutSystemFields<Doc<'catalogEntry'>>);
    const bond = await global("Hunter's Bond", 'pf1/Bs5i98ja24ODe9WL', {
      kind: 'classFeature',
    });
    const rangerId = await global('Ranger', 'pf1/w3wjj6s3N69BsMc3', {
      kind: 'class',
      classKind: 'base',
      hitDie: 10,
      bab: 'full',
      saves: { fort: 'good', ref: 'good', will: 'poor' },
      skillRanksPerLevel: 6,
      classSkills: [],
      featuresByLevel: [{ classLevel: 4, catalogEntryId: bond }],
      picksByLevel: [],
    });
    return {
      bond,
      ranger: rangerId,
      guide: await global('Guide', 'everythingpath/ranger-guide', {
        kind: 'archetype',
        classEntryIds: [rangerId],
        replaces: [],
        adds: [],
      }),
    };
  });
  for (const [id, levels] of [
    [caller, 1],
    [holder, 4],
  ] as const) {
    for (let level = 1; level <= levels; level++)
      await f.owner.mutation(api.characterSheet.addClassLevel, {
        ...f.scope(id),
        classEntryId: ranger,
        operationId: `ranger-${level}`,
      });
    await f.owner.mutation(api.characterSheet.setArchetypeSelected, {
      ...f.scope(id),
      classEntryId: ranger,
      catalogEntryId: guide,
      selected: true,
      operationId: 'guide',
    });
  }
  const companion = await f.owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId: f.campaignId,
    name: '3',
    kind: 'npc',
    operationId: 'create-3',
  });
  const companionLevel = (
    await f.owner.query(api.characterSheet.read, { characterId: companion })
  )?.entries.find((row) => row.kind === 'classLevel');
  if (!companionLevel) throw new Error('No companion level');
  await f.owner.mutation(api.characterSheet.deleteClassLevel, {
    characterId: companion,
    entryId: companionLevel._id,
    operationId: 'classless',
  });
  // An animal companion's progression reads the ranger levels the link
  // lends, so its stored facts follow the relationship's status.
  await f.owner.mutation(api.characterSheet.setCompanionProgression, {
    characterId: companion,
    operationId: 'progression',
    progression: {
      species: 'wolf',
      hpGained: 10,
      skillRanks: {},
      abilityIncreases: [],
      advancementChoice: 'species',
      keep: false,
    },
  });
  const source = (await f.read(holder)).entries.find(
    (row) => row.kind === 'classLevel' && row.state.classEntryId === ranger,
  );
  if (!source) throw new Error('No ranger level');
  await f.owner.mutation(api.companionRelationships.link, {
    associatedCharacterId: holder,
    companionCharacterId: companion,
    kind: 'animalCompanion',
    sources: [
      {
        key: 'hunters-bond',
        label: "Hunter's bond",
        sheetEntryId: source._id,
        enabled: true,
      },
    ],
    operationId: 'link',
  });
  const status = async () =>
    (
      await f.t.run((ctx) =>
        ctx.db
          .query('companionRelationship')
          .withIndex('by_companionCharacterId', (q) =>
            q.eq('companionCharacterId', companion),
          )
          .unique(),
      )
    )?.status;
  expect(await status()).toBe('active');
  const facts = () =>
    f.t.run(
      async (ctx) =>
        (
          await ctx.db
            .query('catalogCharacterFacts')
            .withIndex('by_characterId', (q) => q.eq('characterId', companion))
            .unique()
        )?.facts,
    );
  const linkedFacts = await facts();
  const copyId = await f.customize(caller, 'customize-guide', {
    catalogEntryId: guide,
  });
  await runCatalogCopyTurns(f.t);
  expect(await status()).toBe('active');
  await f.owner.mutation(api.catalogCopies.editDefinition, {
    ...f.scope(caller),
    catalogEntryId: copyId,
    detail: {
      kind: 'archetype',
      classEntryIds: [ranger],
      replaces: [{ classLevel: 4, catalogEntryId: bond, scope: 'whole' }],
      adds: [],
    },
    operationId: 'edit-guide',
  });
  await f.pages('edit-guide');
  // The holder's turn alone, before the Companion's own.
  await f.turn('edit-guide', holder);
  expect(await status()).toBe('interrupted');
  expect(await facts()).not.toEqual(linkedFacts);
  // The Companion's stored facts are those its definitions give now.
  expect(
    await f.t.run(async (ctx) => {
      const before = await ctx.meta.getTransactionMetrics();
      const character = await ctx.db.get('character', companion);
      if (!character) throw new Error('No companion');
      await updateCanonicalCharacterFacts(ctx, character);
      return (
        (await ctx.meta.getTransactionMetrics()).documentsWritten.used -
        before.documentsWritten.used
      );
    }),
  ).toBe(0);
  expect(await f.turn('edit-guide', companion)).toBe(0);
});

// Row 2 of round 2 (no mechanism change): a hit die changed and changed back
// before a sheet's turns ran leaves that sheet's warning acceptance, which
// the changed hit die would have taken; every other stored document is the
// control's, whose turn ran between the edits.
test("a class edit changed back before a delayed sheet's turns keeps that sheet's warning acceptance; every other stored document is the control's", async () => {
  const f = await fixture();
  const caller = await f.sheet('1');
  const control = await f.sheet('2');
  const delayed = await f.sheet('3');
  const copyId = await f.customize(caller, 'customize');
  await runCatalogCopyTurns(f.t);
  for (const id of [control, delayed]) {
    const row = (await f.read(id)).entries.find(
      (entry) => entry.kind === 'classLevel',
    );
    if (!row) throw new Error('No class level');
    await f.owner.mutation(api.characterSheet.editClassLevel, {
      ...f.scope(id),
      entryId: row._id,
      hpGained: 20,
      operationId: 'rolled-hp',
    });
    const warning = (await f.read(id)).calculated.warnings.find(
      (row) => row.kind === 'rules' && row.check === 'hpGainedAboveMaximum',
    );
    if (warning?.kind !== 'rules') throw new Error('No HP warning');
    await f.owner.mutation(api.characterSheet.acceptWarning, {
      ...f.scope(id),
      check: warning.check,
      subject: warning.subject,
      fingerprint: warning.fingerprint,
      operationId: 'accept-hp',
    });
  }
  const edit = (operationId: string, hitDie: number) =>
    f.owner.mutation(api.catalogCopies.editDefinition, {
      ...f.scope(caller),
      catalogEntryId: copyId,
      detail: { ...f.classDetail, hitDie },
      operationId,
    });
  await edit('first-edit', 12);
  await f.pages('first-edit');
  await f.turn('first-edit', control);
  expect((await f.state(control)).warnings).toHaveLength(0);
  await edit('undo-edit', f.classDetail.hitDie);
  await f.pages('undo-edit');
  await f.turn('undo-edit', control);
  await f.turn('undo-edit', delayed);
  await f.turn('first-edit', delayed);
  const { warnings: kept, ...delayedRest } = await f.state(delayed);
  const { warnings: none, ...controlRest } = await f.state(control);
  expect(kept).toHaveLength(1);
  expect(none).toHaveLength(0);
  expect(delayedRest).toEqual(controlRest);
});

/**
 * A holder with a linked Companion, both turns of its customize run, and
 * a Catalog Impact Run in progress: the Companion's impact work row.
 */
async function linkedHolderDuringImpactRun() {
  const f = await fixture();
  const caller = await f.sheet('1');
  const holder = await f.sheet('2');
  const companion = await f.sheet('3');
  const level = (await f.read(holder)).entries.find(
    (row) => row.kind === 'classLevel',
  );
  if (!level) throw new Error('No class level');
  await f.owner.mutation(api.companionRelationships.link, {
    associatedCharacterId: holder,
    companionCharacterId: companion,
    kind: 'cohort',
    sources: [
      {
        key: 'leadership',
        label: 'Leadership',
        enabled: true,
        sheetEntryId: level._id,
      },
    ],
    operationId: 'link',
  });
  const copyId = await f.customize(caller, 'customize');
  await runCatalogCopyTurns(f.t);
  const { prepare, discover } =
    await import('../tests/catalog-release-fixture');
  await prepare(f.t);
  const runId = await discover(f.t);
  const work = () =>
    f.t.run((ctx) =>
      ctx.db
        .query('catalogImpactWork')
        .withIndex('by_runId_and_characterId', (q) =>
          q.eq('runId', runId).eq('characterId', companion),
        )
        .unique(),
    );
  return { f, caller, holder, copyId, work };
}

test('during a Catalog Impact Run, a turn run again on a current sheet with a linked Companion writes no document and records nothing', async () => {
  const { f, holder, copyId, work } = await linkedHolderDuringImpactRun();
  const before = await work();
  const revision = (await f.character(holder))?.sheetRevision;
  expect(
    await f.runTurn({
      catalogEntryId: copyId,
      operationId: 'customize',
      characterId: holder,
      actor: 'test|owner',
    }),
  ).toBe(0);
  expect(await work()).toEqual(before);
  expect((await f.character(holder))?.sheetRevision).toBe(revision);
});

test("during a Catalog Impact Run, the second edit's turn on a sheet the first edit's turn already brought along writes no document", async () => {
  const { f, caller, holder, copyId, work } =
    await linkedHolderDuringImpactRun();
  await f.editList(caller, copyId, {
    classTag: 'cleric',
    operationId: 'first',
  });
  await f.editList(caller, copyId, { classTag: 'bard', operationId: 'second' });
  await f.pages('first');
  await f.pages('second');
  const unmarked = await work();
  expect(await f.turn('first', holder)).toBeGreaterThan(0);
  expect(await f.browserLevel(holder, copyId)).toBe(3);
  // The turn that wrote marks the Companion it refreshed for the run.
  const before = await work();
  expect(before?.revision).toBeGreaterThan(unmarked?.revision ?? 0);
  expect(await f.turn('second', holder)).toBe(0);
  expect(await work()).toEqual(before);
  expect((await f.character(holder))?.sheetLastOperationId).toBe('first');
});
