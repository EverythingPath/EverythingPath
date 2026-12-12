// @vitest-environment edge-runtime
import { expect, test } from 'vitest';
import { releaseFixture } from '../tests/catalog-release-fixture';
import {
  installReleasedBodies,
  readSavedSheet,
} from '../tests/released-catalog-entries';
import {
  promptPickRefusal,
  promptPickRemovalRefusal,
  type PromptPickRefusalReason,
  type PromptPickRemovalRefusalReason,
} from '../src/lib/character-sheet-prompt-picks';
import { readPoolPrompts } from '../src/lib/character-sheet-pool-prompts';
import { buildCharacterSheetGrantsView } from '../src/components/character-sheet/character-sheet-grants-view-model';
import { buildPoolPicksView } from '../src/components/character-sheet/pool-picks-view-model';
import {
  listGrantBlockSections,
  listSelectionSections,
} from '../src/components/character-sheet/character-sheet-view-helpers';
import { api } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { holdScheduledFunctions } from '../tests/catalog-copy-turns';

holdScheduledFunctions();

const modules = import.meta.glob('./**/*.ts');
const sources = import.meta.glob<string>('./**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

// fg-1a: a class feature's pool prompt names its members by stable key; a
// Catalog Release resolves each key to its Catalog Entry and durable rule
// identity, and the public write path refuses a pick outside the members, and
// a prompt list or level its source doesn't define, each with its typed
// reason. The bodies are synthetic, shaped as imported: a class listing a
// "Rage Powers" parent at 2nd level whose prompts at 2nd and 4th are pools,
// plus a tagged open prompt and an untagged (pre-fg-1a) open prompt.
const classKey = 'pf1/fgPromptBarbarian';
const parentKey = 'pf1/fgPromptRagePowers';
const memberKey = 'pf1/fgPromptAnimalFury';
const fourthMemberKey = 'pf1/fgPromptRollingDodge';
const outsiderKey = 'pf1/fgPromptEvilEye';
// Another entry with a member's name: a pick never matches a member by name.
const namesakeKey = 'pf1/fgPromptAnimalFuryNamesake';
const list = 'Barbarian: Rage Power';
const openList = 'Barbarian: Open Choice';
const legacyList = 'Barbarian: Legacy Choice';

const body = ({
  externalKey,
  name,
  pack,
  detail,
}: {
  externalKey: string;
  name: string;
  pack: string;
  detail: Record<string, unknown>;
}) => ({
  externalKey,
  upstreamKey: externalKey,
  pack,
  name,
  detail,
  description: `<p>${name} body.</p>`,
  sources: [{ book: 'PZO1110', pages: '9' }],
  modifiers: [],
  unsupported: [],
});
const parentBody = (members: readonly [string, ...string[]]) =>
  body({
    externalKey: parentKey,
    name: 'Rage Powers',
    pack: 'class-abilities',
    detail: {
      kind: 'classFeature',
      picksByLevel: [
        { kind: 'pool', classLevel: 2, list, count: 1, members },
        {
          kind: 'pool',
          classLevel: 4,
          list,
          count: 1,
          members: [memberKey, fourthMemberKey],
        },
        { kind: 'open', classLevel: 2, list: openList, count: 1 },
        { classLevel: 2, list: legacyList, count: 1 },
      ],
    },
  });
const option = (externalKey: string, name: string) =>
  body({
    externalKey,
    name,
    pack: 'class-abilities',
    detail: { kind: 'classFeature' },
  });
const classBody = body({
  externalKey: classKey,
  name: 'Prompt Barbarian',
  pack: 'classes',
  detail: {
    kind: 'class',
    hitDie: 12,
    bab: 'full',
    saves: { fort: 'good', ref: 'poor', will: 'poor' },
    classSkills: [],
    tag: 'promptbarbarian',
    classKind: 'base',
    skillRanksPerLevel: 4,
    featuresByLevel: [{ classLevel: 2, externalKey: parentKey }],
    picksByLevel: [],
  },
});
const classStub = {
  kind: 'class' as const,
  classKind: 'base' as const,
  hitDie: 6,
  bab: 'half' as const,
  saves: {
    fort: 'poor' as const,
    ref: 'poor' as const,
    will: 'good' as const,
  },
  skillRanksPerLevel: 2,
  classSkills: [],
  featuresByLevel: [],
  picksByLevel: [],
};
const releasedBodies = [
  parentBody([memberKey]),
  option(memberKey, 'Animal Fury'),
  option(fourthMemberKey, 'Rolling Dodge'),
  option(outsiderKey, 'Evil Eye'),
  option(namesakeKey, 'Animal Fury'),
  classBody,
];

/** Stored identity stubs for `stubs`, then `released` through a release. */
async function fixture({
  stubs,
  released,
}: {
  stubs: readonly { externalKey: string; name: string; kind: string }[];
  released: readonly { externalKey: string }[];
}) {
  const { t, owner, scope, create } = await releaseFixture(modules);
  const ids = new Map<string, Id<'catalogEntry'>>();
  const id = (key: string) => {
    const found = ids.get(key);
    if (!found) throw new Error(`Missing ${key}`);
    return found;
  };
  await t.run(async (ctx) => {
    for (const { externalKey, name, kind } of stubs) {
      const identity = {
        scope: 'global' as const,
        name,
        ruleIdentity: externalKey,
        modifiers: [],
        sources: [],
        stacksWithItself: false,
      };
      ids.set(
        externalKey,
        kind === 'class'
          ? await ctx.db.insert('catalogEntry', {
              ...identity,
              detail: classStub,
            })
          : await ctx.db.insert('catalogEntry', {
              ...identity,
              detail: { kind: 'classFeature' },
            }),
      );
    }
  });
  const install = () => installReleasedBodies(t, released, id);
  return { t, owner, scope, create, id, install };
}

const stubOf = (entry: ReturnType<typeof body>) => ({
  externalKey: entry.externalKey,
  name: entry.name,
  kind: String(entry.detail.kind),
});

/** The released bodies and a Character at Prompt Barbarian 2. */
async function barbarian() {
  const context = await fixture({
    stubs: releasedBodies.map(stubOf),
    released: releasedBodies,
  });
  await context.install();
  const { owner, scope, id } = context;
  const read = () => readSavedSheet(owner, scope);
  const level = (await read()).entries.find(
    (entry) => entry.kind === 'classLevel',
  );
  if (!level) throw new Error('Missing first Class Level');
  await owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: level._id,
    classEntryId: id(classKey),
    operationId: 'level-1',
  });
  await owner.mutation(api.characterSheet.addClassLevel, {
    ...scope,
    classEntryId: id(classKey),
    operationId: 'level-2',
  });
  const grantKey = { source: classKey, classLevel: 2, entry: parentKey };
  const source = (promptList: string, classLevel: number) => ({
    kind: 'prompt' as const,
    source: { kind: 'grant' as const, grantKey },
    list: promptList,
    classLevel,
  });
  let operation = 0;
  const operationId = () => `op-${(operation += 1)}`;
  const pickId = (
    catalogEntryId: Id<'catalogEntry'>,
    promptList: string,
    classLevel: number,
  ) =>
    owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId,
      selectionSource: source(promptList, classLevel),
      operationId: operationId(),
    });
  const pick = (key: string, promptList: string, classLevel: number) =>
    pickId(id(key), promptList, classLevel);
  const edit = (
    entryId: Id<'characterSheetEntry'>,
    change: {
      catalogEntryId?: Id<'catalogEntry'>;
      selectionSource?: ReturnType<typeof source>;
      notes?: string;
    },
  ) =>
    owner.mutation(api.characterSheet.editSelection, {
      ...scope,
      entryId,
      ...change,
      operationId: operationId(),
    });
  const row = async (entryId: Id<'characterSheetEntry'>) =>
    (await read()).calculated.resolvedEntries.find(
      (resolved) => resolved.storedEntryId === entryId,
    );
  /** Removes a prompt pick through the public write path. */
  const remove = (entryId: Id<'characterSheetEntry'>) =>
    owner.mutation(api.characterSheet.removePromptPick, {
      ...scope,
      entryId,
      operationId: operationId(),
    });
  return {
    ...context,
    read,
    source,
    pick,
    pickId,
    edit,
    row,
    remove,
    operationId,
  };
}

/** The refusal's `ConvexError` data. */
async function refusalOf(write: Promise<unknown>) {
  return await write.then(
    () => {
      throw new Error('The write was saved');
    },
    (error: { data?: unknown }) => error.data,
  );
}
const refused = (reason: PromptPickRefusalReason) => promptPickRefusal(reason);

test('a release keeps a pool prompt members by stable key and rule identity, and emits every open prompt tagged', async () => {
  const { t, id } = await barbarian();
  const parent = await t.run((ctx) =>
    ctx.db.get('catalogEntry', id(parentKey)),
  );
  const member = (key: string) => ({
    catalogEntryId: id(key),
    ruleIdentity: key,
  });
  expect(parent?.detail).toEqual({
    kind: 'classFeature',
    picksByLevel: [
      {
        kind: 'pool',
        classLevel: 2,
        list,
        count: 1,
        members: [member(memberKey)],
      },
      {
        kind: 'pool',
        classLevel: 4,
        list,
        count: 1,
        members: [member(memberKey), member(fourthMemberKey)],
      },
      { kind: 'open', classLevel: 2, list: openList, count: 1 },
      { kind: 'open', classLevel: 2, list: legacyList, count: 1 },
    ],
  });
});

// The input family is a prompt pick: a `prompt` source and a chosen entry.
// The public mutations that accept a `selectionSource` are pinned here, so a
// new one fails this test until it is covered below.
/** A function module: not a test, generated code or a Node action module. */
const isFunctionModule = (path: string) =>
  !path.includes('.test.') &&
  !path.startsWith('./_generated/') &&
  !/^['"]use node['"]/m.test(sources[path] ?? '');
/** A public mutation whose arguments include a Selection source. */
function acceptsSelectionSource(registered: unknown) {
  const fn = registered as {
    isMutation?: boolean;
    isPublic?: boolean;
    exportArgs?: () => string;
  } | null;
  return Boolean(
    fn?.isMutation &&
    fn.isPublic &&
    typeof fn.exportArgs === 'function' &&
    fn.exportArgs().includes('"selectionSource"'),
  );
}

test('the public mutations that accept a prompt source are exactly selectEntry and editSelection', async () => {
  const accepting: string[] = [];
  const unloadable: string[] = [];
  for (const [path, load] of Object.entries(modules).filter(([path]) =>
    isFunctionModule(path),
  )) {
    // A module that only loads in the Convex runtime, such as the component
    // configuration, is skipped, and pinned below.
    const exports = (await load().catch(() => {
      unloadable.push(path);
      return {};
    })) as Record<string, unknown>;
    for (const [name, registered] of Object.entries(exports))
      if (acceptsSelectionSource(registered)) accepting.push(`${path}:${name}`);
  }
  expect(unloadable).toEqual(['./convex.config.ts']);
  expect(accepting.sort()).toEqual([
    './characterSheet.ts:editSelection',
    './characterSheet.ts:selectEntry',
  ]);
});

// The refused set, over every pinned path: selectEntry, and editSelection
// changing the chosen entry, the source, or both.
const refusedPicks: readonly {
  name: string;
  entry: string;
  list: string;
  level: number;
  reason: PromptPickRefusalReason;
}[] = [
  {
    name: 'another entry',
    entry: outsiderKey,
    list,
    level: 2,
    reason: 'outsidePool',
  },
  {
    name: "a member's namesake",
    entry: namesakeKey,
    list,
    level: 2,
    reason: 'outsidePool',
  },
  {
    name: "the 4th-level pool's own member",
    entry: fourthMemberKey,
    list,
    level: 2,
    reason: 'outsidePool',
  },
  {
    name: 'an undefined list',
    entry: memberKey,
    list: 'Witch: Hex',
    level: 2,
    reason: 'undefinedList',
  },
  {
    name: 'an undefined level of a pool',
    entry: memberKey,
    list,
    level: 3,
    reason: 'undefinedLevel',
  },
  {
    name: 'an undefined level of an open list',
    entry: memberKey,
    list: openList,
    level: 4,
    reason: 'undefinedLevel',
  },
];

test('every path that accepts a prompt pick refuses the whole refused set with its typed reason, and saves nothing', async () => {
  const { id, read, source, pick, edit, row } = await barbarian();

  // What is accepted: an in-pool pick, which counts; the 4th-level pool's
  // own member; any option at an open prompt, tagged or untagged.
  const picked = await pick(memberKey, list, 2);
  expect(await row(picked)).toMatchObject({ counting: true, dormant: false });
  await pick(fourthMemberKey, list, 4);
  await pick(outsiderKey, openList, 2);
  await pick(outsiderKey, legacyList, 2);

  const before = (await read()).entries;
  for (const { name, entry, list: promptList, level, reason } of refusedPicks) {
    const expected = refused(reason);
    expect(
      await refusalOf(pick(entry, promptList, level)),
      `selectEntry: ${name}`,
    ).toEqual(expected);
    expect(
      await refusalOf(
        edit(picked, {
          catalogEntryId: id(entry),
          selectionSource: source(promptList, level),
        }),
      ),
      `editSelection, entry and source: ${name}`,
    ).toEqual(expected);
    if (promptList === list && level === 2)
      expect(
        await refusalOf(edit(picked, { catalogEntryId: id(entry) })),
        `editSelection, entry: ${name}`,
      ).toEqual(expected);
    if (entry === memberKey)
      expect(
        await refusalOf(
          edit(picked, { selectionSource: source(promptList, level) }),
        ),
        `editSelection, source: ${name}`,
      ).toEqual(expected);
  }
  expect((await read()).entries).toEqual(before);
});

test('a pool accepts a member through successive Catalog Copies and a campaign preference, by rule identity', async () => {
  const { t, owner, scope, id, read, pick, pickId, row, remove, operationId } =
    await barbarian();

  // Detach, then Save to catalog, twice: the second campaign copy's
  // immediate origin is the first copy, not the member.
  const picked = await pick(memberKey, list, 2);
  const definitionOf = async (entryId: Id<'characterSheetEntry'>) => {
    const entry = (await read()).entries.find((row) => row._id === entryId);
    if (!entry || !('catalogEntryId' in entry)) throw new Error('Missing pick');
    return entry.catalogEntryId;
  };
  let copy: Id<'catalogEntry'> = id(memberKey);
  for (const round of [1, 2]) {
    const detached = await owner.mutation(api.catalogCopies.detach, {
      ...scope,
      target: { kind: 'entry', entryId: picked },
      operationId: `detach-${round}`,
    });
    copy = await owner.mutation(api.catalogCopies.saveToCatalog, {
      ...scope,
      catalogEntryId: detached,
      operationId: `save-${round}`,
    });
  }
  const second = await t.run((ctx) => ctx.db.get('catalogEntry', copy));
  expect(second).toMatchObject({ scope: 'campaign', ruleIdentity: memberKey });
  expect(second?.copiedFrom).not.toBe(id(memberKey));
  expect(await definitionOf(picked)).toBe(copy);
  expect(await row(picked)).toMatchObject({ counting: true, dormant: false });
  await remove(picked);
  const again = await pickId(copy, list, 2);
  expect(await row(again)).toMatchObject({ counting: true, dormant: false });

  // A campaign preference: choosing the member saves its preferred copy.
  const preferred = await owner.mutation(
    api.catalogCopies.customizeForCampaign,
    {
      ...scope,
      catalogEntryId: id(fourthMemberKey),
      operationId: operationId(),
    },
  );
  const remapped = await pick(fourthMemberKey, list, 4);
  expect(await definitionOf(remapped)).toBe(preferred);

  // A copy of an outsider is still outside the pool.
  const outsiderCopy = await owner.mutation(
    api.catalogCopies.customizeForCampaign,
    { ...scope, catalogEntryId: id(outsiderKey), operationId: operationId() },
  );
  expect(await refusalOf(pickId(outsiderCopy, list, 2))).toEqual(
    refused('outsidePool'),
  );
});

test('after its source drops the prompt, changing the chosen entry refuses, and other edits keep the dormant pick', async () => {
  const { t, owner, scope, id, edit, pick, row, operationId } =
    await barbarian();
  const picked = await pick(memberKey, list, 2);
  const parentCopy = await owner.mutation(
    api.catalogCopies.customizeForCampaign,
    { ...scope, catalogEntryId: id(parentKey), operationId: operationId() },
  );
  const prompts = async () => {
    const parent = await t.run((ctx) => ctx.db.get('catalogEntry', parentCopy));
    if (parent?.detail.kind !== 'classFeature')
      throw new Error('Missing parent copy');
    return parent.detail.picksByLevel ?? [];
  };
  type Prompt = Awaited<ReturnType<typeof prompts>>[number];
  const keep = async (kept: (prompt: Prompt) => boolean) =>
    await owner.mutation(api.catalogCopies.editDefinition, {
      ...scope,
      catalogEntryId: parentCopy,
      detail: {
        kind: 'classFeature',
        picksByLevel: (await prompts()).filter(kept),
      } as Extract<Doc<'catalogEntry'>['detail'], { kind: 'classFeature' }>,
      operationId: operationId(),
    });

  // The list stays, at 4th level only.
  await keep((prompt) => prompt.list !== list || prompt.classLevel === 4);
  expect(await row(picked)).toMatchObject({ dormant: true });
  expect(
    await refusalOf(edit(picked, { catalogEntryId: id(fourthMemberKey) })),
  ).toEqual(refused('undefinedLevel'));
  await edit(picked, { notes: 'Kept while dormant' });

  // The list is gone.
  await keep((prompt) => prompt.list !== list);
  expect(
    await refusalOf(edit(picked, { catalogEntryId: id(outsiderKey) })),
  ).toEqual(refused('undefinedList'));
  await edit(picked, { notes: 'Still kept' });
  expect(await row(picked)).toMatchObject({
    dormant: true,
    entry: { catalogEntryId: id(memberKey), notes: 'Still kept' },
  });
});

test('a renamed or removed member refuses the release; a pick never matches a member by name', async () => {
  const renamedKey = 'pf1/fgPromptAnimalFuryRenamed';
  // The parent still names the member's old key; the catalog has "Animal
  // Fury" only under its new key.
  const renamed = [
    parentBody([memberKey]),
    option(renamedKey, 'Animal Fury'),
    option(fourthMemberKey, 'Rolling Dodge'),
    classBody,
  ];
  const first = await fixture({
    stubs: renamed.map(stubOf),
    released: renamed,
  });
  await expect(first.install()).rejects.toThrow(
    `Candidate reference ${memberKey} is unavailable for ${parentKey}`,
  );

  // A member key with no Catalog Entry at all.
  const removedKey = 'pf1/fgPromptRemoved';
  const removed = [
    parentBody([removedKey]),
    option(memberKey, 'Animal Fury'),
    option(fourthMemberKey, 'Rolling Dodge'),
    classBody,
  ];
  const second = await fixture({
    stubs: removed.map(stubOf),
    released: removed,
  });
  await expect(second.install()).rejects.toThrow(
    `Candidate reference ${removedKey} is unavailable for ${parentKey}`,
  );
});

// pool-pick-data: `removePromptPick` removes one pool prompt's pick, counting
// or dormant, and refuses every other entry with its typed reason.
/** The removal refusal's `ConvexError` data. */
const removalRefused = (reason: PromptPickRemovalRefusalReason) =>
  promptPickRemovalRefusal(reason);

test("a pool level counts only its own source's picks: the same list picked through another source is not counted", async () => {
  const { owner, scope, id, read, pick, operationId } = await barbarian();
  await pick(memberKey, list, 2);
  // Rage Powers selected directly: a second source of the same list.
  const direct = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: id(parentKey),
    operationId: operationId(),
  });
  const throughDirect = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: id(memberKey),
    selectionSource: {
      kind: 'prompt',
      source: { kind: 'entry', entryId: direct },
      list,
      classLevel: 2,
    },
    operationId: operationId(),
  });
  expect(
    (await read()).entries.find((entry) => entry._id === throughDirect),
  ).toMatchObject({
    catalogEntryId: id(memberKey),
    selectionSource: { source: { kind: 'entry', entryId: direct } },
  });
});

test('removePromptPick removes one pool pick, counting or dormant, and nothing else', async () => {
  const { owner, scope, read, pick, row, remove, operationId } =
    await barbarian();
  const picked = await pick(memberKey, list, 2);
  const fourth = await pick(fourthMemberKey, list, 4);
  const open = await pick(outsiderKey, openList, 2);
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: picked,
    notes: 'Taken at 2nd',
    operationId: operationId(),
  });

  // A counting pick: only its row goes; the level reads unpicked again.
  const before = (await read()).entries;
  expect(await row(picked)).toMatchObject({ counting: true, dormant: false });
  await remove(picked);
  expect((await read()).entries).toEqual(
    before.filter((entry) => entry._id !== picked),
  );
  expect(await row(picked)).toBeUndefined();
  expect(await row(fourth)).toMatchObject({ counting: true, dormant: false });
  expect(await row(open)).toMatchObject({ counting: true, dormant: false });
  const again = await pick(memberKey, list, 2);
  expect(await row(again)).toMatchObject({ counting: true, dormant: false });

  // A dormant pick: with the 2nd Class Level gone, Rage Powers is no longer
  // granted, and its picks are dormant; removing one keeps the others.
  const levels = (await read()).entries.filter(
    (entry) => entry.kind === 'classLevel',
  );
  const second = levels[1];
  if (!second) throw new Error('Missing second Class Level');
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: second._id,
    operationId: operationId(),
  });
  expect(await row(fourth)).toMatchObject({ counting: false, dormant: true });
  // Kept, it counts anyway; its Keep flag goes with it.
  await owner.mutation(api.characterSheet.setDormantEntryKept, {
    ...scope,
    target: { entryId: fourth },
    kept: true,
    operationId: operationId(),
  });
  expect(await row(fourth)).toMatchObject({ counting: true, dormant: true });
  const dormant = (await read()).entries;
  await remove(fourth);
  expect((await read()).entries).toEqual(
    dormant.filter((entry) => entry._id !== fourth),
  );
  expect(await row(again)).toMatchObject({ dormant: true });
});

/** A Cleric whose Fire domain is chosen through the Domains prompt. */
async function clericDomain(
  owner: Awaited<ReturnType<typeof barbarian>>['owner'],
  create: Awaited<ReturnType<typeof barbarian>>['create'],
  operationId: () => string,
) {
  const clericId = await create('Cleric');
  const cleric = { organizationId: 'org', characterId: clericId };
  const clericSheet = await readSavedSheet(owner, cleric);
  const clericClass = clericSheet.catalogEntries.find(
    (entry) => entry.detail.kind === 'class' && entry.name === 'Cleric',
  );
  const fireDomain = clericSheet.catalogEntries.find(
    (entry) => entry.ruleIdentity === 'domain-fire',
  );
  const firstLevel = clericSheet.entries.find(
    (entry) => entry.kind === 'classLevel',
  );
  if (!clericClass || !fireDomain || !firstLevel)
    throw new Error('Missing Cleric fixture rows');
  await owner.mutation(api.characterSheet.editClassLevel, {
    ...cleric,
    entryId: firstLevel._id,
    classEntryId: clericClass._id,
    operationId: operationId(),
  });
  const domains = (
    await readSavedSheet(owner, cleric)
  ).calculated.resolvedEntries.find(
    ({ entry }) =>
      'grantKey' in entry && entry.grantKey?.entry === 'cleric-domains',
  );
  if (!domains || !('grantKey' in domains.entry) || !domains.entry.grantKey)
    throw new Error('Missing Domains Grant');
  const domain = await owner.mutation(api.characterSheet.selectEntry, {
    ...cleric,
    catalogEntryId: fireDomain._id,
    selectionSource: {
      kind: 'prompt',
      source: { kind: 'grant', grantKey: domains.entry.grantKey },
      list: 'Domains',
      classLevel: 1,
    },
    operationId: operationId(),
  });
  return { cleric, domain, firstLevel };
}

test('removePromptPick refuses a Grant, a slot Selection, an unsourced Selection, an open prompt pick, a Class Level and a domain choice, and saves nothing', async () => {
  const { owner, scope, create, id, read, pick, remove, operationId } =
    await barbarian();
  const grantKey = { source: classKey, classLevel: 2, entry: parentKey };
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey,
    state: { notes: 'Recorded' },
    operationId: operationId(),
  });
  const sheet = await read();
  const grant = sheet.entries.find(
    (entry) => 'grantKey' in entry && entry.grantKey?.entry === parentKey,
  );
  const feat = sheet.catalogEntries.find(
    (entry) => entry.detail.kind === 'feat',
  );
  const classLevel = sheet.entries.find((entry) => entry.kind === 'classLevel');
  if (!grant || !feat || !classLevel) throw new Error('Missing fixture rows');
  const slotted = await owner.mutation(api.characterSheet.fillSelectionSlot, {
    ...scope,
    slotId: 'feat:general',
    position: 0,
    catalogEntryId: feat._id,
    operationId: operationId(),
  });
  const unsourced = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: id(outsiderKey),
    operationId: operationId(),
  });
  const open = await pick(outsiderKey, openList, 2);
  const legacy = await pick(outsiderKey, legacyList, 2);

  const { cleric, domain, firstLevel } = await clericDomain(
    owner,
    create,
    operationId,
  );

  const before = (await read()).entries;
  for (const [name, entryId, reason] of [
    ['a Grant', grant._id, 'grant'],
    ['a slot Selection', slotted, 'notPromptPick'],
    ['an unsourced Selection', unsourced, 'notPromptPick'],
    ['a Class Level', classLevel._id, 'notPromptPick'],
    ['an open prompt pick', open, 'openPrompt'],
    ['an untagged open prompt pick', legacy, 'openPrompt'],
  ] as const)
    expect(await refusalOf(remove(entryId)), name).toEqual(
      removalRefused(reason),
    );
  expect((await read()).entries).toEqual(before);

  const clericBefore = (await readSavedSheet(owner, cleric)).entries;
  expect(
    await refusalOf(
      owner.mutation(api.characterSheet.removePromptPick, {
        ...cleric,
        entryId: domain,
        operationId: operationId(),
      }),
    ),
    'a domain choice',
  ).toEqual(removalRefused('spellcastingChoice'));
  expect((await readSavedSheet(owner, cleric)).entries).toEqual(clericBefore);

  // Without its Cleric level the Domains Grant is gone and the domain
  // dormant: still a domain choice, by the chosen option's kind.
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...cleric,
    entryId: firstLevel._id,
    operationId: operationId(),
  });
  const dormantDomain = (
    await readSavedSheet(owner, cleric)
  ).calculated.resolvedEntries.find(
    ({ storedEntryId }) => storedEntryId === domain,
  );
  expect(dormantDomain).toMatchObject({ dormant: true });
  const clericDormant = (await readSavedSheet(owner, cleric)).entries;
  expect(
    await refusalOf(
      owner.mutation(api.characterSheet.removePromptPick, {
        ...cleric,
        entryId: domain,
        operationId: operationId(),
      }),
    ),
    'a dormant domain choice',
  ).toEqual(removalRefused('spellcastingChoice'));
  expect((await readSavedSheet(owner, cleric)).entries).toEqual(clericDormant);
});

type Prompts = NonNullable<
  Extract<
    Doc<'catalogEntry'>['detail'],
    { kind: 'classFeature' }
  >['picksByLevel']
>;
/** The campaign's copy of Rage Powers, its prompts as `edit` makes them. */
async function editPrompts(
  context: Awaited<ReturnType<typeof barbarian>>,
  edit: (prompts: Prompts) => Prompts,
) {
  const { t, owner, scope, id, operationId } = context;
  const copy = await owner.mutation(api.catalogCopies.customizeForCampaign, {
    ...scope,
    catalogEntryId: id(parentKey),
    operationId: operationId(),
  });
  const copied = await t.run((ctx) => ctx.db.get('catalogEntry', copy));
  if (copied?.detail.kind !== 'classFeature') throw new Error('Missing copy');
  await owner.mutation(api.catalogCopies.editDefinition, {
    ...scope,
    catalogEntryId: copy,
    detail: {
      ...copied.detail,
      picksByLevel: edit(copied.detail.picksByLevel ?? []),
    },
    operationId: operationId(),
  });
}
/** The campaign's copy of Rage Powers, without the prompts of `dropped`. */
const dropLists = (
  context: Awaited<ReturnType<typeof barbarian>>,
  dropped: readonly string[],
) =>
  editPrompts(context, (prompts) =>
    prompts.filter((prompt) => !dropped.includes(prompt.list)),
  );

test('removePromptPick refuses an open pick dormant once its granting Class Level is deleted, and saves nothing', async () => {
  const { owner, scope, read, pick, row, remove, operationId } =
    await barbarian();
  const open = await pick(outsiderKey, openList, 2);
  const legacy = await pick(outsiderKey, legacyList, 2);
  const second = (await read()).entries.filter(
    (entry) => entry.kind === 'classLevel',
  )[1];
  if (!second) throw new Error('Missing second Class Level');
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: second._id,
    operationId: operationId(),
  });
  expect(await row(open)).toMatchObject({ dormant: true });
  const before = (await read()).entries;
  expect(await refusalOf(remove(open))).toEqual(removalRefused('openPrompt'));
  expect(await refusalOf(remove(legacy))).toEqual(removalRefused('openPrompt'));
  expect((await read()).entries).toEqual(before);
});

/** The `listGone` message, true wherever the row is: by kind, dormant or kept. */
const listGoneMessage =
  "Its source no longer defines this pick's prompt; use Discard on the pick's own row";
/** Keeps each dormant pick. */
async function keepPicks(
  { owner, scope, operationId }: Awaited<ReturnType<typeof barbarian>>,
  picks: readonly Id<'characterSheetEntry'>[],
) {
  for (const entryId of picks)
    await owner.mutation(api.characterSheet.setDormantEntryKept, {
      ...scope,
      target: { entryId },
      kept: true,
      operationId: operationId(),
    });
}
/**
 * The rows a dormant pick of `kind` is among: its kind's section, in the
 * block the sheet shows it in (the Grants block's Class features; Feats in
 * Feats & traits), under "Not counting now" while dormant, among the
 * section's rows once kept.
 */
function rowsOfKind(
  sheet: Awaited<ReturnType<typeof readSavedSheet>>,
  { kind, kept }: { kind: 'classFeature' | 'feat'; kept: boolean },
) {
  const sections = buildCharacterSheetGrantsView({
    entries: sheet.calculated.resolvedEntries,
    catalogEntries: sheet.catalogEntries,
  });
  const block =
    kind === 'feat'
      ? listSelectionSections(sections)
      : listGrantBlockSections(sections);
  const section = block.find((shown) => shown.kind === kind);
  expect(section?.title).toBe(kind === 'feat' ? 'Feats' : 'Class features');
  expect(section?.dormantLabel).toMatch(/^Not counting now \(\d+\)$/);
  return (kept ? section?.rows : section?.dormantRows) ?? [];
}
/**
 * A pick `removePromptPick` refuses as `listGone` leaves through its own
 * row's Discard (`discardDormantEntry`), in its kind's section: under Not
 * counting now while dormant, among the section's rows once kept.
 * `removeSheetEntry` refuses a class feature or feat pick by its kind.
 */
async function discardsListGone(
  context: Awaited<ReturnType<typeof barbarian>>,
  picks: readonly Id<'characterSheetEntry'>[],
  {
    kept = false,
    kind = 'classFeature',
  }: { kept?: boolean; kind?: 'classFeature' | 'feat' } = {},
) {
  const { owner, scope, read, row, remove, operationId } = context;
  if (kept) await keepPicks(context, picks);
  const sheet = await read();
  const rows = rowsOfKind(sheet, { kind, kept });
  for (const entryId of picks) {
    expect(await row(entryId)).toMatchObject({ dormant: true });
    expect(rows.find(({ rowId }) => rowId === entryId)).toMatchObject({
      kept,
      canDiscard: true,
    });
    const refusal = await refusalOf(remove(entryId));
    expect(refusal).toEqual(removalRefused('listGone'));
    expect(refusal).toMatchObject({ message: listGoneMessage });
    await expect(
      owner.mutation(api.characterSheet.removeSheetEntry, {
        ...scope,
        entryId,
        operationId: operationId(),
      }),
    ).rejects.toThrow(
      'Character Sheet Entry does not belong to this Character',
    );
  }
  expect((await read()).entries).toEqual(sheet.entries);
  for (const entryId of picks) {
    await owner.mutation(api.characterSheet.discardDormantEntry, {
      ...scope,
      target: { entryId },
      operationId: operationId(),
    });
    expect(await row(entryId)).toBeUndefined();
  }
}

test("removePromptPick refuses an open or pool pick whose source's campaign copy no longer defines its list, and saves nothing; Discard removes each", async () => {
  const context = await barbarian();
  const open = await context.pick(outsiderKey, openList, 2);
  const pooled = await context.pick(memberKey, list, 2);
  await dropLists(context, [openList, list]);
  await discardsListGone(context, [open, pooled]);
});

test("removePromptPick refuses a pool pick whose source's campaign copy dropped only its level and kept the list, and saves nothing; Discard removes it", async () => {
  const context = await barbarian();
  const pooled = await context.pick(memberKey, list, 2);
  await editPrompts(context, (prompts) =>
    prompts.filter((prompt) => prompt.list !== list || prompt.classLevel !== 2),
  );
  const feature = readPoolPrompts(await context.read()).find(
    ({ grantKey }) => grantKey.entry === parentKey,
  );
  expect(feature?.levels).toEqual([
    expect.objectContaining({ list, classLevel: 4, picks: [] }),
  ]);
  await discardsListGone(context, [pooled]);
});

test('a kept pick whose list or only whose level is gone: its row and Discard are among the Class features rows, the refusal sends the player to it, and Discard removes it', async () => {
  const listGone = await barbarian();
  const pooled = await listGone.pick(memberKey, list, 2);
  const open = await listGone.pick(outsiderKey, openList, 2);
  await dropLists(listGone, [list, openList]);
  await discardsListGone(listGone, [pooled, open], { kept: true });

  const levelGone = await barbarian();
  const atSecond = await levelGone.pick(memberKey, list, 2);
  await editPrompts(levelGone, (prompts) =>
    prompts.filter((prompt) => prompt.list !== list || prompt.classLevel !== 2),
  );
  await discardsListGone(levelGone, [atSecond], { kept: true });
});

/** A Feat, the only member of the campaign copy's Rage Power pool at 2nd. */
async function featInPool(context: Awaited<ReturnType<typeof barbarian>>) {
  const feat = await context.t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Pool Feat',
      ruleIdentity: 'pf1/fgPromptPoolFeat',
      modifiers: [],
      sources: [],
      stacksWithItself: false,
      detail: { kind: 'feat' },
    }),
  );
  await editPrompts(context, (prompts) =>
    prompts.map((prompt) =>
      prompt.kind === 'pool' && prompt.list === list && prompt.classLevel === 2
        ? {
            ...prompt,
            members: [
              { catalogEntryId: feat, ruleIdentity: 'pf1/fgPromptPoolFeat' },
            ],
          }
        : prompt,
    ),
  );
  return feat;
}

test("a Feat picked through a class feature's pool whose list is dropped: the refusal sends the player to its own row, under Feats in Feats & traits, and Discard removes it, dormant and kept", async () => {
  for (const kept of [false, true]) {
    const context = await barbarian();
    const picked = await context.pickId(await featInPool(context), list, 2);
    expect(await context.row(picked)).toMatchObject({
      entry: { kind: 'feat' },
    });
    await dropLists(context, [list]);
    await discardsListGone(context, [picked], { kept, kind: 'feat' });
  }
});

test('a list open at one level and a pool at another: a pick without a level is an open prompt pick, one at the pool level a pool pick', async () => {
  const context = await barbarian();
  const { owner, scope, id, read, source, pick, row, remove, operationId } =
    context;
  // The Rage Power list: open at 2nd, a pool at 4th.
  await editPrompts(context, (prompts) =>
    prompts
      .filter((prompt) => prompt.list !== list || prompt.classLevel !== 2)
      .map((prompt) =>
        prompt.list === openList ? { ...prompt, list } : prompt,
      ),
  );
  const { classLevel: _level, ...withoutLevel } = source(list, 2);
  const levelless = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: id(outsiderKey),
    selectionSource: withoutLevel,
    operationId: operationId(),
  });
  const openAtSecond = await pick(memberKey, list, 2);
  // Neither open pick takes the pool level's room.
  const poolAtFourth = await pick(fourthMemberKey, list, 4);
  const feature = readPoolPrompts(await read()).find(
    ({ grantKey }) => grantKey.entry === parentKey,
  );
  expect(feature?.unlevelledPicks).toEqual([]);
  expect(
    feature?.levels.map(({ classLevel, members, picks }) => [
      classLevel,
      members.map(({ ruleIdentity, pickedAtLevel, pickedWithoutLevel }) => [
        ruleIdentity,
        pickedAtLevel,
        pickedWithoutLevel,
      ]),
      picks.map(({ entryId }) => entryId),
    ]),
  ).toEqual([
    [
      4,
      [
        [memberKey, 2, false],
        [fourthMemberKey, null, false],
      ],
      [poolAtFourth],
    ],
  ]);
  const before = (await read()).entries;
  for (const entryId of [levelless, openAtSecond])
    expect(await refusalOf(remove(entryId))).toEqual(
      removalRefused('openPrompt'),
    );
  expect((await read()).entries).toEqual(before);
  await remove(poolAtFourth);
  expect(await row(poolAtFourth)).toBeUndefined();
  expect(await row(levelless)).toMatchObject({ counting: true });
  expect(await row(openAtSecond)).toMatchObject({ counting: true });
});

/** The Rage Power list open at 2nd and a pool at 4th, on the campaign's copy. */
const openAtSecondPoolAtFourth = (
  context: Awaited<ReturnType<typeof barbarian>>,
) =>
  editPrompts(context, (prompts) =>
    prompts
      .filter((prompt) => prompt.list !== list || prompt.classLevel !== 2)
      .map((prompt) =>
        prompt.list === openList ? { ...prompt, list } : prompt,
      ),
  );

test('an option is held once per Grant and list, whatever prompt each pick came through: selectEntry and editSelection refuse its repeat at a pool level, and the reader offers it there as picked', async () => {
  const context = await barbarian();
  const { id, read, pick, edit, row } = context;
  await openAtSecondPoolAtFourth(context);
  const open = await pick(memberKey, list, 2);
  const before = (await read()).entries;
  expect(await refusalOf(pick(memberKey, list, 4))).toEqual(
    refused('alreadyPicked'),
  );
  expect((await read()).entries).toEqual(before);
  const fourth = await pick(fourthMemberKey, list, 4);
  const saved = (await read()).entries;
  expect(
    await refusalOf(edit(fourth, { catalogEntryId: id(memberKey) })),
  ).toEqual(refused('alreadyPicked'));
  expect((await read()).entries).toEqual(saved);
  expect(
    readPoolPrompts(await read())[0]?.levels[0]?.members.map(
      ({ ruleIdentity, pickedAtLevel }) => [ruleIdentity, pickedAtLevel],
    ),
  ).toEqual([
    [memberKey, 2],
    [fourthMemberKey, null],
  ]);
  expect(await row(open)).toMatchObject({ counting: true });
  expect(await row(fourth)).toMatchObject({ counting: true });
});

test('an option picked at a pool level is not picked again through the open prompt of its list, with a level or without', async () => {
  const context = await barbarian();
  const { owner, scope, id, read, source, pick, operationId } = context;
  await openAtSecondPoolAtFourth(context);
  await pick(memberKey, list, 4);
  const before = (await read()).entries;
  expect(await refusalOf(pick(memberKey, list, 2))).toEqual(
    refused('alreadyPicked'),
  );
  const { classLevel: _level, ...withoutLevel } = source(list, 2);
  expect(
    await refusalOf(
      owner.mutation(api.characterSheet.selectEntry, {
        ...scope,
        catalogEntryId: id(memberKey),
        selectionSource: withoutLevel,
        operationId: operationId(),
      }),
    ),
  ).toEqual(refused('alreadyPicked'));
  expect((await read()).entries).toEqual(before);
});

/** Members of a campaign copy's pool, by rule identity. */
const membersOf = (
  { id }: Awaited<ReturnType<typeof barbarian>>,
  keys: readonly string[],
) => keys.map((key) => ({ catalogEntryId: id(key), ruleIdentity: key }));
/** The campaign copy's Rage Power pool at 2nd takes two picks of Animal Fury or Rolling Dodge. */
const countTwoAtSecond = (context: Awaited<ReturnType<typeof barbarian>>) =>
  editPrompts(context, (prompts) =>
    prompts.map((prompt) =>
      prompt.kind === 'pool' && prompt.list === list && prompt.classLevel === 2
        ? {
            ...prompt,
            count: 2,
            members: membersOf(context, [memberKey, fourthMemberKey]),
          }
        : prompt,
    ),
  );

test('at a level that takes two picks an option is held once: selectEntry and editSelection refuse its repeat, an edit of a pick to its own option saves, and the other select disables it', async () => {
  const context = await barbarian();
  const { id, read, pick, edit, row } = context;
  await countTwoAtSecond(context);
  const fury = await pick(memberKey, list, 2);
  const before = (await read()).entries;
  expect(await refusalOf(pick(memberKey, list, 2))).toEqual(
    refused('alreadyPicked'),
  );
  expect((await read()).entries).toEqual(before);
  const dodge = await pick(fourthMemberKey, list, 2);
  const saved = (await read()).entries;
  expect(
    await refusalOf(edit(dodge, { catalogEntryId: id(memberKey) })),
  ).toEqual(refused('alreadyPicked'));
  expect((await read()).entries).toEqual(saved);
  await edit(fury, { catalogEntryId: id(memberKey), notes: 'Still Fury' });
  expect(await row(fury)).toMatchObject({
    counting: true,
    entry: { catalogEntryId: id(memberKey), notes: 'Still Fury' },
  });
  expect(await row(dodge)).toMatchObject({ counting: true });
  await context.remove(dodge);
  const [first, second] = buildPoolPicksView(await read())[0]?.slots ?? [];
  expect(first?.options).toContainEqual(
    expect.objectContaining({ name: 'Animal Fury', disabled: false }),
  );
  expect(second?.options).toContainEqual(
    expect.objectContaining({
      label: 'Animal Fury · picked at this level',
      disabled: true,
    }),
  );
});

test("in a full level that takes two picks, editSelection resubmitting a pick's own option through a source new to the write (its list in another casing) saves it in place, and the level stays full", async () => {
  const context = await barbarian();
  const { id, read, source, pick, edit, row } = context;
  await countTwoAtSecond(context);
  const fury = await pick(memberKey, list, 2);
  const dodge = await pick(fourthMemberKey, list, 2);
  const dodgeBefore = (await row(dodge))?.entry;
  // `editSelection` compares the source as stored, so another casing is a
  // new source and goes through the prompt checks; the prompt names lists
  // trimmed and lowercased, so it is the same list at the same level.
  const selectionSource = source(list.toUpperCase(), 2);
  await edit(fury, { catalogEntryId: id(memberKey), selectionSource });
  expect(await row(fury)).toMatchObject({
    counting: true,
    entry: { catalogEntryId: id(memberKey), selectionSource },
  });
  expect((await row(dodge))?.entry).toEqual(dodgeBefore);
  const level = readPoolPrompts(await read())[0]?.levels.find(
    ({ classLevel }) => classLevel === 2,
  );
  expect(level?.picks.map(({ entryId }) => entryId)).toEqual([fury, dodge]);
  expect(await refusalOf(pick(memberKey, list, 2))).toEqual(
    refused('countReached'),
  );
});

test('a pick without a level, by a direct write, does not repeat an option of its list: selectEntry and editSelection refuse it', async () => {
  const context = await barbarian();
  const { owner, scope, id, read, source, operationId } = context;
  await openAtSecondPoolAtFourth(context);
  const { classLevel: _level, ...withoutLevel } = source(list, 2);
  const select = (key: string) =>
    owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: id(key),
      selectionSource: withoutLevel,
      operationId: operationId(),
    });
  await select(memberKey);
  const dodge = await select(fourthMemberKey);
  const before = (await read()).entries;
  expect(await refusalOf(select(memberKey))).toEqual(refused('alreadyPicked'));
  expect(
    await refusalOf(context.edit(dodge, { catalogEntryId: id(memberKey) })),
  ).toEqual(refused('alreadyPicked'));
  expect((await read()).entries).toEqual(before);
});

test('a list declared twice as a pool at one level is one level: one key, the members of both, as many selects as the write gives room; a pick fills one select and is removed', async () => {
  const context = await barbarian();
  const { read, pick, row, remove } = context;
  await editPrompts(context, (prompts) => [
    ...prompts,
    {
      kind: 'pool' as const,
      classLevel: 2,
      list,
      count: 1,
      members: membersOf(context, [fourthMemberKey]),
    },
  ]);
  const [feature] = readPoolPrompts(await read());
  expect(new Set(feature?.levels.map(({ key }) => key)).size).toBe(
    feature?.levels.length,
  );
  expect(
    feature?.levels.map(({ classLevel, count, members }) => [
      classLevel,
      count,
      members.map(({ ruleIdentity }) => ruleIdentity),
    ]),
  ).toEqual([
    [2, 1, [memberKey, fourthMemberKey]],
    [4, 1, [memberKey, fourthMemberKey]],
  ]);
  expect(await roundTrips(context)).toEqual([[0, 0]]);
  const fury = await pick(memberKey, list, 2);
  const slots = buildPoolPicksView(await read())[0]?.slots ?? [];
  expect(
    slots.flatMap(({ classLevel, pick: shown }) =>
      classLevel === 2 ? [shown?.entryId ?? null] : [],
    ),
  ).toEqual([fury]);
  expect(await refusalOf(pick(fourthMemberKey, list, 2))).toEqual(
    refused('countReached'),
  );
  await remove(fury);
  expect(await row(fury)).toBeUndefined();
});

/** A select the screen lets the player fill: reached, empty, with an option enabled. */
function isOpenSelect(
  slot: ReturnType<typeof buildPoolPicksView>[number]['slots'][number],
) {
  return (
    slot.reached &&
    slot.classLevel !== null &&
    slot.value === '' &&
    slot.options.some(({ disabled }) => !disabled)
  );
}
/** A feature's selects at one list and level, in order. */
function selectsAt(
  view: ReturnType<typeof buildPoolPicksView>,
  {
    entryId,
    list: atList,
    classLevel,
  }: { entryId: string; list: string; classLevel: number | null },
) {
  return (
    view
      .find((feature) => feature.entryId === entryId)
      ?.slots.filter(
        (slot) => slot.list === atList && slot.classLevel === classLevel,
      ) ?? []
  );
}
/**
 * Each select the reader offers (reached and empty) saved through
 * `selectEntry` with its first enabled option: the next read shows the
 * pick at that level, in the level's first empty select (a pick stores its
 * Grant, list and level, not a position), and `removePromptPick` removes
 * it. For each trip, the select's place in its level and where the pick
 * shows.
 */
async function roundTrips(context: Awaited<ReturnType<typeof barbarian>>) {
  const { owner, scope, read, row, remove, operationId } = context;
  const trips: [number, number][] = [];
  const view = buildPoolPicksView(await read());
  for (const feature of view)
    for (const slot of feature.slots.filter(isOpenSelect)) {
      const at = { entryId: feature.entryId, ...slot };
      const level = selectsAt(view, at);
      const offered = slot.options.find(({ disabled }) => !disabled);
      const saved = await owner.mutation(api.characterSheet.selectEntry, {
        ...scope,
        catalogEntryId: offered?.value as Id<'catalogEntry'>,
        selectionSource: {
          kind: 'prompt',
          source: { kind: 'grant', grantKey: slot.grantKey },
          list: slot.list,
          classLevel: slot.classLevel ?? undefined,
        },
        operationId: operationId(),
      });
      const after = selectsAt(buildPoolPicksView(await read()), at);
      const shownAt = after.findIndex(({ pick }) => pick?.entryId === saved);
      expect(after[shownAt]?.value).toBe(offered?.value);
      expect(shownAt).toBe(level.findIndex(({ value }) => value === ''));
      await remove(saved);
      expect(await row(saved)).toBeUndefined();
      trips.push([level.indexOf(slot), shownAt]);
    }
  return trips;
}

test("the round trip: every select the reader offers, saved through the public write, shows its pick at that level, in the level's first empty select, and is removed; a level where the list is also open offers none, and its open pick stays an open pick", async () => {
  expect(await roundTrips(await barbarian())).toEqual([[0, 0]]);
  // Two selects at 2nd: a pick made in the second shows in the first.
  const twoPicks = await barbarian();
  await countTwoAtSecond(twoPicks);
  expect(await roundTrips(twoPicks)).toEqual([
    [0, 0],
    [1, 0],
  ]);

  const mixed = await barbarian();
  const { owner, scope, id, read, pick, row, remove, operationId } = mixed;
  // The Rage Power list at 2nd is open and a pool; at 4th, a pool.
  await editPrompts(mixed, (prompts) =>
    prompts.map((prompt) =>
      prompt.list === openList ? { ...prompt, list } : prompt,
    ),
  );
  for (const _level of [3, 4])
    await owner.mutation(api.characterSheet.addClassLevel, {
      ...scope,
      classEntryId: id(classKey),
      operationId: operationId(),
    });
  expect(
    readPoolPrompts(await read())[0]?.levels.map(
      ({ classLevel }) => classLevel,
    ),
  ).toEqual([4]);
  expect(await roundTrips(mixed)).toEqual([[0, 0]]);
  const open = await pick(memberKey, list, 2);
  expect(await row(open)).toMatchObject({ counting: true });
  expect(
    readPoolPrompts(await read())[0]?.levels.flatMap(({ picks }) => picks),
  ).toEqual([]);
  expect(await refusalOf(remove(open))).toEqual(removalRefused('openPrompt'));
});

test('selectEntry and editSelection refuse a pool pick without a level, and an open pick without one is still accepted', async () => {
  const { owner, scope, id, read, source, pick, edit, row, operationId } =
    await barbarian();
  const { classLevel: _pool, ...poolWithoutLevel } = source(list, 2);
  const { classLevel: _open, ...openWithoutLevel } = source(openList, 2);
  const select = (key: string, selectionSource: typeof poolWithoutLevel) =>
    owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: id(key),
      selectionSource,
      operationId: operationId(),
    });
  const before = (await read()).entries;
  expect(await refusalOf(select(memberKey, poolWithoutLevel))).toEqual(
    refused('undefinedLevel'),
  );
  expect((await read()).entries).toEqual(before);
  const picked = await pick(memberKey, list, 2);
  const saved = (await read()).entries;
  expect(
    await refusalOf(
      owner.mutation(api.characterSheet.editSelection, {
        ...scope,
        entryId: picked,
        selectionSource: poolWithoutLevel,
        operationId: operationId(),
      }),
    ),
  ).toEqual(refused('undefinedLevel'));
  expect((await read()).entries).toEqual(saved);
  await edit(picked, { notes: 'Still at 2nd' });
  const open = await select(outsiderKey, openWithoutLevel);
  expect(await row(open)).toMatchObject({ counting: true });
});

test('a stored pool pick without a level: the reader lists it on its own, its member reads as picked, the write refuses that member at each level, and the removal takes it', async () => {
  const { t, scope, id, read, pick, row, remove } = await barbarian();
  const levelless = await t.run((ctx) =>
    ctx.db.insert('characterSheetEntry', {
      characterId: scope.characterId,
      kind: 'classFeature',
      active: true,
      catalogEntryId: id(memberKey),
      state: { kind: 'classFeature' },
      selectionSource: {
        kind: 'prompt',
        source: {
          kind: 'grant',
          grantKey: { source: classKey, classLevel: 2, entry: parentKey },
        },
        list,
      },
    }),
  );
  expect(await row(levelless)).toMatchObject({ counting: true });
  const feature = readPoolPrompts(await read()).find(
    ({ grantKey }) => grantKey.entry === parentKey,
  );
  expect(feature?.unlevelledPicks).toEqual([
    {
      list,
      pick: {
        entryId: levelless,
        catalogEntryId: id(memberKey),
        counting: true,
        dormant: false,
      },
    },
  ]);
  expect(
    feature?.levels.map(({ classLevel, members }) => [
      classLevel,
      members.map(({ ruleIdentity, pickedWithoutLevel }) => [
        ruleIdentity,
        pickedWithoutLevel,
      ]),
    ]),
  ).toEqual([
    [2, [[memberKey, true]]],
    [
      4,
      [
        [memberKey, true],
        [fourthMemberKey, false],
      ],
    ],
  ]);
  for (const classLevel of [2, 4])
    expect(await refusalOf(pick(memberKey, list, classLevel))).toEqual(
      refused('alreadyPicked'),
    );
  await remove(levelless);
  expect(await row(levelless)).toBeUndefined();
});

/**
 * A second class's level, Rage Powers' state recorded, its granting level
 * deleted, the Grant kept, then the Barbarian's last level deleted: the
 * Grant counts with no Class Level of its class left.
 */
async function keepWithoutItsClass(
  context: Awaited<ReturnType<typeof barbarian>>,
) {
  const { t, owner, scope, id, read, operationId } = context;
  const secondClass = await t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'character',
      characterId: scope.characterId,
      name: 'Another Class',
      ruleIdentity: 'review/class',
      modifiers: [],
      sources: [],
      stacksWithItself: false,
      detail: classStub,
    }),
  );
  await owner.mutation(api.characterSheet.addClassLevel, {
    ...scope,
    classEntryId: secondClass,
    operationId: operationId(),
  });
  const ofClass = (await read()).entries.filter(
    (entry) =>
      entry.kind === 'classLevel' && entry.state.classEntryId === id(classKey),
  );
  const [firstLevel, granting] = ofClass;
  if (!firstLevel || !granting) throw new Error('Missing Class Levels');
  const grantKey = { source: classKey, classLevel: 2, entry: parentKey };
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey,
    state: { notes: 'Keep this feature in the sheet' },
    operationId: operationId(),
  });
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: granting._id,
    operationId: operationId(),
  });
  await owner.mutation(api.characterSheet.setDormantEntryKept, {
    ...scope,
    target: { grantKey },
    kept: true,
    operationId: operationId(),
  });
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: firstLevel._id,
    operationId: operationId(),
  });
  return grantKey;
}

test('a kept pool Grant whose class has no Class Level left still lists its stored picks, every level not reached', async () => {
  const context = await barbarian();
  const { read } = context;
  const picked = await context.pick(memberKey, list, 2);
  const grantKey = await keepWithoutItsClass(context);
  const features = readPoolPrompts(await read());
  expect(
    features.map(({ grantKey: key, classLevels, levels }) => ({
      grantKey: key,
      classLevels,
      levels: levels.map(({ classLevel, reached, picks }) => ({
        classLevel,
        reached,
        picks: picks.map(({ entryId }) => entryId),
      })),
    })),
  ).toEqual([
    {
      grantKey,
      classLevels: 0,
      levels: [
        { classLevel: 2, reached: false, picks: [picked] },
        { classLevel: 4, reached: false, picks: [] },
      ],
    },
  ]);
});

test('in a kept Grant whose class has no Class Level left, every slot, with a level or without, is dimmed and removal only', async () => {
  const context = await barbarian();
  const { owner, scope, id, read, source, operationId } = context;
  const atSecond = await context.pick(memberKey, list, 2);
  const { classLevel: _level, ...withoutLevel } = source(openList, 2);
  const unlevelled = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: id(outsiderKey),
    selectionSource: withoutLevel,
    operationId: operationId(),
  });
  // The open list becomes a pool on the campaign's copy: its level-less
  // pick is now a pool pick.
  await editPrompts(context, (prompts) =>
    prompts.map((prompt) =>
      prompt.list === openList
        ? {
            ...prompt,
            kind: 'pool' as const,
            members: [
              { catalogEntryId: id(outsiderKey), ruleIdentity: outsiderKey },
            ],
          }
        : prompt,
    ),
  );
  await keepWithoutItsClass(context);
  const [feature] = buildPoolPicksView(await read());
  expect(
    feature?.slots.map(
      ({ pick, classLevel, dimmed, removalOnly, reached }) => ({
        entryId: pick?.entryId,
        classLevel,
        dimmed,
        removalOnly,
        reached,
      }),
    ),
  ).toEqual([
    {
      entryId: atSecond,
      classLevel: 2,
      dimmed: true,
      removalOnly: true,
      reached: false,
    },
    {
      entryId: unlevelled,
      classLevel: null,
      dimmed: true,
      removalOnly: true,
      reached: false,
    },
  ]);
});
