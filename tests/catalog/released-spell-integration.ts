/// <reference types="vite/client" />
// pbl-released-spells-2 (PRD #251): the spell batches' integration steps,
// moved from released-spells-516.integration.test.ts so that it and
// released-spells-527.integration.test.ts run the same steps over their own
// rows. A row records a batch's Spells on one class's list of a
// Convex-backed saved sheet (`recordRowSpells`): the class baseline and its
// casting numbers; per Spell, the browser's row, the recorded entry, the
// saved definition, its collection row and level warning, a sheet the Spell
// leaves as it was, and a client preview equal to the saved sheet; a
// player-written running effect where the row carries one; and the refusals
// of other campaigns, Characters, outsiders and anonymous callers, then
// removal. The rule values each step reads are literals in the row.
import { convexTest } from 'convex-test';
import type { FunctionArgs, FunctionReturnType } from 'convex/server';
import { expect } from 'vitest';
import { api, internal } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import schema from '../../convex/schema';
import { calculateCharacterSheetPreview } from '../../src/components/character-sheet/calculate-character-sheet-preview';
import { extractCatalogDescriptionText } from '../../src/lib/catalog/description-text';
import { abilityKeys } from '../../src/lib/character-sheet';
import { findReviewedClassCasting } from '../../src/lib/character-sheet-casting-tables';
import { withSheetCatalog } from '../character-sheet-catalog';
import type { RegisterClass } from './released-admission';
import { spellcastingClasses } from './released-spell-keys';
import {
  importedClass,
  importedSpell,
  type ReleasedEntries,
} from './released-spell-sheet';

const modules = import.meta.glob('../../convex/**/*.ts');

/** One Spell a row records, with the literals its steps check. */
export type IntegrationSpell = {
  name: string;
  key: string;
  /** Its level on the row's class list, where it is recorded. */
  level: number;
  school: string;
  /** Its imported class levels, whole. */
  levels: Readonly<Record<string, number>>;
  /**
   * Its class as a release decides it, on the committed notice register
   * (captured at c361898a), as `registerClassesOf` gives it.
   */
  gate: RegisterClass;
  /** The sheet's warnings about its recorded entry: kind, check, message. */
  warnings: readonly (readonly [string, string, string])[];
  /** The operation ID its batch test recorded it with. */
  recordOperation: string;
};

/** The totals a step reads, current or permanent. */
export type Totals = {
  /** Ability scores in `abilityKeys` order. */
  scores: readonly number[];
  fortitude: number;
  reflex: number;
  will: number;
  attackMelee: number;
  damageMelee: number;
};

/**
 * A running Spell Effect a player writes for a recorded Spell, as the batch
 * test wrote it, with the totals while it runs (current, permanent, and the
 * client's under the fear Situation) and once it stops.
 */
export type RunningEffect = {
  name: string;
  spellKey: string;
  defaultCasterLevel: number;
  modifiers: FunctionArgs<
    typeof api.characterSheet.createSheetEntry
  >['modifiers'];
  /** The operation ID its batch test wrote it with. */
  operationId: string;
  running: Totals;
  runningPermanent: Totals;
  fearfulWill: number;
  fearfulPermanentWill: number;
};

/**
 * The class whose list a row's Spells go on, with its collection's heading:
 * the Wizard of the sheet's baseline catalog keeps a Spellbook; an Oracle,
 * installed from its released entry, knows its Spells.
 */
type CastingClass =
  | { className: 'Wizard'; heading: 'Spellbook' }
  | { className: 'Oracle'; heading: 'Spells known' };

export type IntegrationRow = CastingClass &
  RunningPath & {
    batch: string;
    scores: Partial<
      Record<
        | 'strength'
        | 'dexterity'
        | 'constitution'
        | 'intelligence'
        | 'wisdom'
        | 'charisma',
        number
      >
    >;
    /** The class baseline's totals, current and permanent, before any Spell. */
    baseline: Totals;
    /** The class baseline's casting at class level 1. */
    casting: { concentration: number; levelOneDc: number };
    spells: readonly [IntegrationSpell, ...IntegrationSpell[]];
    /**
     * The names and operation IDs the batch test passed (a step the batch
     * test did not run takes the one the other rows pass).
     */
    steps: StepArguments;
  };

/** The arguments of a row's steps that differ between the batch tests. */
type StepArguments = {
  campaignName: string;
  /** The campaign's e2e fixture case and campaign key. */
  fixtureCase: string;
  classLevelOperation: string;
  crossCampaignRecordOperation: string;
  outsiderRemoveOperation: string;
  /** The level the second Character browses at. */
  secondCharacterBrowseLevel: number;
};

/**
 * Whether a row writes a running Spell Effect, as the batch test did: the
 * effect path carries at least one effect, the record-only path none.
 */
export type RunningPath =
  | { kind: 'recordOnly'; runningEffects?: never }
  | {
      kind: 'runningEffect';
      runningEffects: readonly [RunningEffect, ...RunningEffect[]];
    };

const notFound = 'Character not found';
const noAccess = 'You do not have access to this org';
const otherCharacter = 'Catalog Entry does not belong to this Character';

type Calculation = {
  abilities: Record<(typeof abilityKeys)[number], { score: number }>;
  derivedStatistics: Record<'fortitude' | 'reflex' | 'will', { total: number }>;
  breakdowns: Record<'attack.melee' | 'damage.melee', { total: number }>;
};

/** The totals of a saved sheet's or client preview's calculation. */
function totalsOf(calculated: Calculation): Totals {
  return {
    scores: abilityKeys.map((ability) => calculated.abilities[ability].score),
    fortitude: calculated.derivedStatistics.fortitude.total,
    reflex: calculated.derivedStatistics.reflex.total,
    will: calculated.derivedStatistics.will.total,
    attackMelee: calculated.breakdowns['attack.melee'].total,
    damageMelee: calculated.breakdowns['damage.melee'].total,
  };
}

type Harness = ReturnType<typeof convexTest>;
type Actor = ReturnType<Harness['withIdentity']>;
type Scope = {
  organizationId: string;
  campaignId: Id<'campaign'>;
  characterId: Id<'character'>;
};
type Filters = Scope & { castingClassId: Id<'catalogEntry'> };

/** A campaign of the org with an owner and a member, and an outsider of another org. */
async function campaignOf(t: Harness, row: IntegrationRow) {
  const tag = row.batch.replace('spells-', 'spell');
  const campaignId = await t.run(async (ctx) => {
    for (const [name, orgId] of [
      ['owner', 'org'],
      ['member', 'org'],
      ['outsider', 'other'],
    ] as const)
      await ctx.db.insert('user', {
        tokenIdentifier: `${tag}|${name}`,
        orgIds: [{ orgId, role: 'member' }],
        characterSheetDemo: true,
      });
    return ctx.db.insert('campaign', {
      name: row.steps.campaignName,
      description: '',
      organizationId: 'org',
      ownerId: `${tag}|owner`,
      e2eFixture: {
        namespace: row.batch,
        version: 1,
        workerKey: '0',
        caseKey: row.steps.fixtureCase,
        campaignKey: row.steps.fixtureCase,
      },
    });
  });
  return {
    tag,
    campaignId,
    owner: t.withIdentity({ tokenIdentifier: `${tag}|owner` }),
    member: t.withIdentity({ tokenIdentifier: `${tag}|member` }),
    outsider: t.withIdentity({ tokenIdentifier: `${tag}|outsider` }),
  };
}

/**
 * Installs the released Oracle with only the class metadata its Spell
 * collection needs, as the batch tests installed their pinned Oracle context.
 */
async function installOracle(
  t: Harness,
  characterId: Id<'character'>,
  entries: ReleasedEntries,
) {
  const context = importedClass(entries, spellcastingClasses.oracle);
  expect(context.name).toBe('Oracle');
  const casting = findReviewedClassCasting(context.detail.tag);
  if (!casting) throw new Error('Missing reviewed Oracle casting table');
  return t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'character',
      characterId,
      name: context.name,
      ruleIdentity: context.externalKey,
      sources: context.sources,
      modifiers: [],
      stacksWithItself: false,
      detail: {
        kind: 'class',
        hitDie: context.detail.hitDie,
        bab: context.detail.bab,
        saves: context.detail.saves,
        classSkills: context.detail.classSkills,
        classKind: context.detail.classKind,
        skillRanksPerLevel: context.detail.skillRanksPerLevel,
        featuresByLevel: [],
        picksByLevel: [],
        casting,
      },
    }),
  );
}

/** The baseline catalog's class of the row, or the released Oracle installed. */
async function castingClassOf(
  t: Harness,
  baselineClassId: Id<'catalogEntry'> | undefined,
  {
    row,
    characterId,
    entries,
  }: {
    row: IntegrationRow;
    characterId: Id<'character'>;
    entries: ReleasedEntries;
  },
) {
  if (baselineClassId) return baselineClassId;
  if (row.className !== 'Oracle')
    throw new Error(`Missing ${row.className} baseline`);
  return installOracle(t, characterId, entries);
}

/**
 * The row's class at level 1 with the row's base scores; its totals and
 * casting are the row's literals.
 */
async function classBaseline({
  t,
  owner,
  member,
  scope,
  row,
  entries,
}: {
  t: Harness;
  owner: Actor;
  member: Actor;
  scope: Scope;
  row: IntegrationRow;
  entries: ReleasedEntries;
}) {
  const initial = withSheetCatalog(
    await owner.query(api.characterSheet.read, scope),
  );
  const level = initial?.entries.find((entry) => entry.kind === 'classLevel');
  if (!level) throw new Error('Missing initial class level');
  const castingClassId = await castingClassOf(
    t,
    initial?.catalogEntries.find(
      (entry) => entry.name === row.className && entry.detail.kind === 'class',
    )?._id,
    { row, characterId: scope.characterId, entries },
  );
  await member.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: level._id,
    classEntryId: castingClassId,
    operationId: row.steps.classLevelOperation,
  });
  await member.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    scores: row.scores,
    operationId: 'base-scores',
  });
  const baseline = await owner.query(api.characterSheet.read, scope);
  if (!baseline) throw new Error('Missing baseline calculation');
  expect(totalsOf(baseline.calculated)).toEqual(row.baseline);
  expect(totalsOf(baseline.permanentCalculated)).toEqual(row.baseline);
  const casting = baseline.calculated.spellcastings.find(
    (entry) => entry.classEntryId === castingClassId,
  );
  expect(casting).toMatchObject({
    classLevels: 1,
    casterLevel: { total: 1 },
    concentration: { total: row.casting.concentration },
  });
  expect(casting?.slots.find((slot) => slot.spellLevel === 1)?.dc.total).toBe(
    row.casting.levelOneDc,
  );
  return { castingClassId, baseline };
}

type Recording = {
  owner: Actor;
  member: Actor;
  scope: Scope;
  castingClassId: Id<'catalogEntry'>;
  baseline: NonNullable<FunctionReturnType<typeof api.characterSheet.read>>;
  row: IntegrationRow;
};

/** The saved definition is the inserted one, and its rule-bearing fields are the literals. */
function expectSavedDefinition({
  definition,
  entry,
  spell,
  characterId,
}: {
  definition: unknown;
  entry: ReturnType<typeof importedSpell>;
  spell: IntegrationSpell;
  characterId: Id<'character'>;
}) {
  expect(definition).toMatchObject({
    scope: 'character',
    characterId,
    ruleIdentity: entry.externalKey,
    sources: entry.sources,
    modifiers: [],
    detail: {
      kind: 'spell',
      levels: entry.detail.levels,
      school: entry.detail.school,
    },
  });
  expect(definition).toMatchObject({
    ruleIdentity: spell.key,
    modifiers: [],
    detail: { kind: 'spell', levels: spell.levels, school: spell.school },
  });
  expect((definition as { detail: { levels: unknown } }).detail.levels).toEqual(
    spell.levels,
  );
}

/**
 * Browses for one installed Spell, records it, and checks the saved entry,
 * definition, collection row and warnings, a sheet the Spell leaves as it was
 * and a client preview equal to the saved sheet.
 */
async function recordSpell(
  { owner, member, scope, castingClassId, baseline, row }: Recording,
  {
    spell,
    entry,
    catalogEntryId,
  }: {
    spell: IntegrationSpell;
    entry: ReturnType<typeof importedSpell>;
    catalogEntryId: Id<'catalogEntry'>;
  },
) {
  expect(entry.name).toBe(spell.name);
  const filters = { ...scope, castingClassId };
  const page = await member.query(api.characterSheetSpells.browse, {
    ...filters,
    spellLevel: spell.level,
    paginationOpts: { cursor: null, numItems: 25 },
  });
  expect(page.page).toContainEqual(
    expect.objectContaining({
      catalogEntryId,
      name: spell.name,
      spellLevel: spell.level,
      school: spell.school,
    }),
  );
  const entryId = await member.mutation(api.characterSheetSpells.record, {
    ...filters,
    catalogEntryId,
    operationId: spell.recordOperation,
  });
  const saved = withSheetCatalog(
    await owner.query(api.characterSheet.read, scope),
  );
  if (!saved) throw new Error('Missing isolated saved sheet');
  expect(saved.entries.find((item) => item._id === entryId)).toMatchObject({
    kind: 'spell',
    state: { kind: 'spell', castingClassId, level: spell.level },
  });
  expectSavedDefinition({
    definition: saved.catalogEntries.find(
      (item) => item._id === catalogEntryId,
    ),
    entry,
    spell,
    characterId: scope.characterId,
  });
  const collection = saved.calculated.spellCollections.collections.find(
    (item) => item.classEntryId === castingClassId,
  );
  expect(collection).toMatchObject({ heading: row.heading });
  expect(JSON.stringify(collection)).toContain(entryId);
  expect(collection?.spells).toContainEqual({
    entryId,
    catalogEntryId,
    ruleIdentity: spell.key,
    name: spell.name,
    classEntryId: castingClassId,
    castingClassName: row.className,
    school: spell.school,
    description: extractCatalogDescriptionText({ html: entry.description }),
    spellLevel: spell.level,
    explicitLevel: spell.level,
    offList: false,
    twoSlots: false,
  });
  expect(
    saved.calculated.warnings
      .filter((warning) => warning.subject === entryId)
      .map((warning) => [warning.kind, warning.check, warning.message]),
  ).toEqual(spell.warnings);
  // The recorded Spell moves nothing on the sheet.
  expect(totalsOf(saved.calculated)).toEqual(row.baseline);
  expect(totalsOf(saved.permanentCalculated)).toEqual(row.baseline);
  for (const key of [
    'abilities',
    'derivedStatistics',
    'proficiencies',
    'spellcastings',
    'spellEffects',
  ] as const)
    expect(saved.calculated[key], key).toEqual(baseline.calculated[key]);
  for (const key of [
    'abilities',
    'derivedStatistics',
    'proficiencies',
  ] as const)
    expect(saved.permanentCalculated[key], key).toEqual(
      baseline.permanentCalculated[key],
    );
  // The client preview equals the saved sheet.
  const client = calculateCharacterSheetPreview(saved);
  for (const key of [
    'abilities',
    'derivedStatistics',
    'spellCollections',
    'spellEffects',
    'spellcastings',
  ] as const)
    expect(client[key], key).toEqual(saved.calculated[key]);
  expect(
    (await member.query(api.characterSheet.read, scope))?.calculated.abilities,
  ).toEqual(saved.calculated.abilities);
  return entryId;
}

/**
 * A player-written running effect, never an imported or admitted Spell
 * Effect (recording its Spell never creates it): its totals while it runs
 * and once it stops are literals.
 */
async function runEffect(
  { owner, member, scope, row }: Recording,
  effect: RunningEffect,
) {
  const effectId = await member.mutation(api.characterSheet.createSheetEntry, {
    ...scope,
    name: effect.name,
    modifiers: effect.modifiers,
    detail: {
      kind: 'spellEffect',
      spellKey: effect.spellKey,
      defaultCasterLevel: effect.defaultCasterLevel,
      lastsOverOneDay: false,
    },
    operationId: effect.operationId,
  });
  const running = withSheetCatalog(
    await owner.query(api.characterSheet.read, scope),
  );
  if (!running) throw new Error('Missing running-effect preview');
  expect(totalsOf(running.calculated)).toEqual(effect.running);
  expect(totalsOf(running.permanentCalculated)).toEqual(
    effect.runningPermanent,
  );
  const client = calculateCharacterSheetPreview(running);
  expect(client.abilities).toEqual(running.calculated.abilities);
  expect(client.breakdowns['attack.melee'].total).toBe(
    running.calculated.breakdowns['attack.melee'].total,
  );
  expect(
    calculateCharacterSheetPreview(running, {}, { situations: ['fear'] })
      .derivedStatistics.will.total,
  ).toBe(effect.fearfulWill);
  expect(
    calculateCharacterSheetPreview(
      running,
      {},
      { situations: ['fear'], permanentOnly: true },
    ).derivedStatistics.will.total,
  ).toBe(effect.fearfulPermanentWill);
  await member.mutation(api.characterSheet.editSheetEntry, {
    ...scope,
    entryId: effectId,
    active: false,
    operationId: 'stop-running-effect',
  });
  const stopped = await owner.query(api.characterSheet.read, scope);
  if (!stopped) throw new Error('Missing stopped-effect sheet');
  expect(totalsOf(stopped.calculated)).toEqual(row.baseline);
}

/** Another campaign, an outsider and an anonymous caller are refused. */
async function expectCampaignRefusals(
  {
    t,
    tag,
    member,
    outsider,
    filters,
    steps,
  }: {
    t: Harness;
    tag: string;
    member: Actor;
    outsider: Actor;
    filters: Filters;
    steps: StepArguments;
  },
  firstSpellId: Id<'catalogEntry'>,
) {
  const otherCampaignId = await t.run((ctx) =>
    ctx.db.insert('campaign', {
      name: 'Other campaign',
      description: '',
      organizationId: 'org',
      ownerId: `${tag}|owner`,
    }),
  );
  const scope = {
    organizationId: filters.organizationId,
    campaignId: filters.campaignId,
    characterId: filters.characterId,
  };
  const page = { paginationOpts: { cursor: null, numItems: 25 } };
  await expect(
    member.query(api.characterSheet.read, {
      ...scope,
      campaignId: otherCampaignId,
    }),
  ).rejects.toThrow(notFound);
  await expect(
    member.query(api.characterSheetSpells.browse, {
      ...filters,
      ...page,
      campaignId: otherCampaignId,
    }),
  ).rejects.toThrow(notFound);
  await expect(
    member.mutation(api.characterSheetSpells.record, {
      ...filters,
      campaignId: otherCampaignId,
      catalogEntryId: firstSpellId,
      operationId: steps.crossCampaignRecordOperation,
    }),
  ).rejects.toThrow(notFound);
  await expect(outsider.query(api.characterSheet.read, scope)).rejects.toThrow(
    noAccess,
  );
  await expect(
    outsider.query(api.characterSheetSpells.browse, { ...filters, ...page }),
  ).rejects.toThrow(noAccess);
  await expect(t.query(api.characterSheet.read, scope)).rejects.toThrow(
    noAccess,
  );
  await expect(
    t.mutation(api.characterSheetSpells.record, {
      ...filters,
      catalogEntryId: firstSpellId,
      operationId: 'unauthenticated-record-refused',
    }),
  ).rejects.toThrow(noAccess);
}

/**
 * A second Character of the campaign, on the Wizard list, neither lists nor
 * records the first Character's Spell.
 */
async function expectSeparateCatalog(
  { member, filters }: { member: Actor; filters: Filters },
  {
    firstSpellId,
    spellLevel,
  }: {
    firstSpellId: Id<'catalogEntry'>;
    spellLevel: number;
  },
) {
  const secondCharacterId = await member.mutation(api.characterSheet.create, {
    organizationId: filters.organizationId,
    campaignId: filters.campaignId,
    name: 'Separate Character catalog',
    kind: 'pc',
    operationId: 'create-separate-spell-catalog',
  });
  const secondScope = {
    organizationId: filters.organizationId,
    campaignId: filters.campaignId,
    characterId: secondCharacterId,
  };
  const secondSheet = withSheetCatalog(
    await member.query(api.characterSheet.read, secondScope),
  );
  const secondLevel = secondSheet?.entries.find(
    (entry) => entry.kind === 'classLevel',
  );
  const secondWizard = secondSheet?.catalogEntries.find(
    (entry) => entry.name === 'Wizard' && entry.detail.kind === 'class',
  );
  if (!secondLevel || !secondWizard)
    throw new Error('Missing second Character Wizard baseline');
  await member.mutation(api.characterSheet.editClassLevel, {
    ...secondScope,
    entryId: secondLevel._id,
    classEntryId: secondWizard._id,
    operationId: 'second-character-wizard',
  });
  const secondBrowser = await member.query(api.characterSheetSpells.browse, {
    ...secondScope,
    castingClassId: secondWizard._id,
    spellLevel,
    paginationOpts: { cursor: null, numItems: 25 },
  });
  expect(secondBrowser.page.map((entry) => entry.catalogEntryId)).not.toContain(
    firstSpellId,
  );
  await expect(
    member.mutation(api.characterSheetSpells.record, {
      ...secondScope,
      castingClassId: secondWizard._id,
      catalogEntryId: firstSpellId,
      operationId: 'another-character-spell-refused',
    }),
  ).rejects.toThrow(otherCharacter);
}

/** An outsider can neither record nor remove; the member removes the first Spell only. */
async function expectRemoval(
  {
    owner,
    member,
    outsider,
    filters,
    steps,
  }: {
    owner: Actor;
    member: Actor;
    outsider: Actor;
    filters: Filters;
    steps: StepArguments;
  },
  {
    firstSpellId,
    recordedIds,
  }: {
    firstSpellId: Id<'catalogEntry'>;
    recordedIds: readonly [
      Id<'characterSheetEntry'>,
      ...Id<'characterSheetEntry'>[],
    ];
  },
) {
  const scope = {
    organizationId: filters.organizationId,
    campaignId: filters.campaignId,
    characterId: filters.characterId,
  };
  const [firstEntryId, ...others] = recordedIds;
  await expect(
    outsider.mutation(api.characterSheetSpells.record, {
      ...filters,
      catalogEntryId: firstSpellId,
      operationId: 'outsider-record-refused',
    }),
  ).rejects.toThrow(noAccess);
  await expect(
    outsider.mutation(api.characterSheetSpells.remove, {
      ...scope,
      entryId: firstEntryId,
      operationId: steps.outsiderRemoveOperation,
    }),
  ).rejects.toThrow(noAccess);
  expect(
    (await owner.query(api.characterSheet.read, scope))?.entries.some(
      (entry) => entry._id === firstEntryId,
    ),
  ).toBe(true);
  await member.mutation(api.characterSheetSpells.remove, {
    ...scope,
    entryId: firstEntryId,
    operationId: 'member-removes-spell',
  });
  const removed = await owner.query(api.characterSheet.read, scope);
  expect(removed?.entries.some((entry) => entry._id === firstEntryId)).toBe(
    false,
  );
  for (const entryId of others)
    expect(removed?.entries.some((entry) => entry._id === entryId)).toBe(true);
}

/**
 * Runs every step of a row (above) on a fresh convex-test deployment, with
 * the row's Spells and the Oracle taken from the imported entries, after
 * checking each Spell's class on the committed notice register against the
 * row's literal (`registerClasses`: `registerClassesOf` on the same import).
 */
export async function recordRowSpells(
  row: IntegrationRow,
  entries: ReleasedEntries,
  registerClasses: ReadonlyMap<string, RegisterClass>,
) {
  for (const spell of row.spells)
    expect(registerClasses.get(spell.key), spell.name).toEqual(spell.gate);
  const t = convexTest(schema, modules);
  const people = await campaignOf(t, row);
  const characterId = await people.owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId: people.campaignId,
    name: 'Source-backed Spell collection preview',
    kind: 'pc',
    operationId: `create-${row.batch}`,
  });
  const scope = {
    organizationId: 'org',
    campaignId: people.campaignId,
    characterId,
  };
  const { castingClassId, baseline } = await classBaseline({
    t,
    ...people,
    scope,
    row,
    entries,
  });
  // The internal writer installs only into this convex-test Character
  // catalog; no shipping permission, running Spell Effect or Catalog
  // Release is created.
  const installed = row.spells.map((spell) =>
    importedSpell(entries, spell.key),
  );
  const spellIds = await people.owner.mutation(
    internal.characterSheetSpells.installPreparedCatalog,
    { ...scope, spells: installed, operationId: 'isolated-spell-catalog' },
  );
  const recording = { ...people, scope, castingClassId, baseline, row };
  const recordedIds: Id<'characterSheetEntry'>[] = [];
  for (const [index, spell] of row.spells.entries()) {
    const entry = installed[index];
    const catalogEntryId = spellIds[index];
    if (!entry || !catalogEntryId)
      throw new Error(`Missing installed Spell: ${spell.name}`);
    recordedIds.push(
      await recordSpell(recording, { spell, entry, catalogEntryId }),
    );
  }
  if (row.kind === 'runningEffect')
    for (const effect of row.runningEffects) await runEffect(recording, effect);
  const [firstEntryId, ...otherEntryIds] = recordedIds;
  const [firstSpellId] = spellIds;
  if (!firstEntryId || !firstSpellId) throw new Error('Missing recorded Spell');
  const filters = { ...scope, castingClassId };
  await expectCampaignRefusals(
    { t, ...people, filters, steps: row.steps },
    firstSpellId,
  );
  await expectSeparateCatalog(
    { member: people.member, filters },
    { firstSpellId, spellLevel: row.steps.secondCharacterBrowseLevel },
  );
  await expectRemoval(
    { ...people, filters, steps: row.steps },
    { firstSpellId, recordedIds: [firstEntryId, ...otherEntryIds] },
  );
}
