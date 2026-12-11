/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { makeFunctionReference } from 'convex/server';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import {
  impactAdapter,
  releaseFixture,
  type ReleaseTest,
} from '../tests/catalog-release-fixture';
import {
  createPartyReleaseBuilder,
  type PartyReleaseBuild,
} from '../tests/catalog/party-sheet-release';
import buildsJson from '../scripts/catalog/party/party-builds.json' with { type: 'json' };
import { parsePartyBuilds } from '../scripts/catalog/party/party-builds';
import { runCatalogReleaseOperator } from '../scripts/catalog/release-operator';
import { catalogImplementationInputs } from '../scripts/catalog/release-inputs';
import {
  releaseByteCount,
  type ReleaseRow,
} from '../src/lib/catalog/release-schema';
import type { CatalogReleaseStatus } from '../src/lib/catalog/release-validators';
import { catalogRuntimeCompatibility } from '../src/lib/catalog/runtime-compatibility';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { candidateReadByteCount } from './lib/catalogCandidateDefinition';
import schema from './schema';

// sheet-limit-bytes-stable (PRD #251): the candidate read budget counts
// every `_creationTime` it reads at 18 bytes (`candidateReadByteCount`), so
// a sheet's `candidateReadBytes` is the same however many documents were
// inserted before it. Characters by number only.

describe('candidateReadByteCount [asserted]: each _creationTime at 18 bytes, never below the bytes read', () => {
  // A convex-test id: 32 characters, the counter padded before the table.
  const _id = '00000000000000000123catalogEntry';
  const document = (_creationTime: number) => ({
    _creationTime,
    _id,
    name: 'Fire Bolt',
  });
  // Creation times as the party release's reads print them: 18 characters,
  // and 13 (the stopped clock's first).
  const longest = document(1796515200031.8193);
  const shortest = document(1796515200000);

  test('a document whose _creationTime prints 18 characters counts its bytes', () => {
    // {"_creationTime":1796515200031.8193,"_id":"…","name":"Fire Bolt"}
    expect(releaseByteCount(longest)).toBe(96);
    expect(candidateReadByteCount(longest)).toBe(96);
  });

  test('one whose _creationTime prints 13 characters counts 5 more', () => {
    expect(releaseByteCount(shortest)).toBe(91);
    expect(candidateReadByteCount(shortest)).toBe(96);
  });

  test('a page of two documents counts 2 × (18 − 13) more', () => {
    expect(releaseByteCount([shortest, shortest])).toBe(185);
    expect(candidateReadByteCount([shortest, shortest])).toBe(195);
  });

  test('a document nested in a value counts its creation time at 18 too', () => {
    expect(releaseByteCount({ rows: [shortest] })).toBe(102);
    expect(candidateReadByteCount({ rows: [shortest] })).toBe(107);
  });

  test('a value with no _creationTime counts its bytes', () => {
    const value = {
      name: 'Carefully Hidden',
      modifiers: [{ value: 2 }],
      detail: { kind: 'trait' },
    };
    expect(releaseByteCount(value)).toBe(79);
    expect(candidateReadByteCount(value)).toBe(79);
  });
});

test('outside the release parser inputs [asserted]: no file of catalogImplementationInputs().parsers defines or imports candidateReadByteCount, so release fingerprints do not depend on it', async () => {
  const { files } = (await catalogImplementationInputs()).parsers;
  expect(Object.keys(files)).not.toContain(
    'convex/lib/catalogCandidateDefinition.ts',
  );
  expect(
    Object.entries(files).flatMap(([path, source]) =>
      source.includes('candidateReadByteCount') ? [path] : [],
    ),
  ).toEqual([]);
});

const modules = import.meta.glob('./**/*.ts');
// The party test's stopped clock: on it, each insert's creation time is
// the last one's plus 0.001, so it prints between 13 and 18 characters by
// how many documents came before.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-06T00:00:00Z'));
});
afterAll(() => vi.useRealTimers());
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const slow = 240_000;
const builds = parsePartyBuilds(buildsJson);
const ids = ['3', '13', '10'] as const;

const character = (() => {
  const found = builds.characters.find((row) => row.id === '3');
  if (found?.kind !== 'character' || found.race.kind !== 'matched')
    throw new Error('Character 3 has no matched race.');
  return { ...found, race: found.race };
})();
type Group = keyof typeof character.keys;
/** The matched keys 3's build names in one group, in its order. */
const keysOf = (group: Group) =>
  (character.keys[group] ?? []).flatMap((entry) =>
    entry.kind === 'matched' ? [entry.key] : [],
  );
const classKey = keysOf('classes')[0] ?? '';
/** 3 at Cleric 8, the base scores of partySheets.integration.test.ts. */
const now = 8;
const baseScores = {
  strength: 10,
  dexterity: 10,
  constitution: 14,
  intelligence: 16,
  wisdom: 18,
  charisma: 18,
};

const beginBoundary = makeFunctionReference<
  'mutation',
  { manifest: unknown; writeEpoch?: number },
  CatalogReleaseStatus
>('catalogRelease:begin');
const writeBatchBoundary = makeFunctionReference<
  'mutation',
  { releaseNumber: number; batchIndex: number; rows: ReleaseRow[] },
  CatalogReleaseStatus
>('catalogRelease:writeBatch');

/** The operator's prepare and allocate, then reconcile and a fixture-only activation, as the party test installs. */
async function install(
  t: ReleaseTest,
  {
    artifactPath,
    number,
    activate,
  }: { artifactPath: string; number: number; activate: boolean },
) {
  await runCatalogReleaseOperator({
    args: ['prepare', '--artifact', artifactPath],
    adapter: {
      begin: (args) => t.mutation(beginBoundary, args),
      writeBatch: (args) => t.mutation(writeBatchBoundary, args),
      finalize: (args) => t.mutation(internal.catalogRelease.finalize, args),
      inspect: (args) => t.query(internal.catalogRelease.inspect, args),
      inspectRows: (args) => t.query(internal.catalogRelease.inspectRows, args),
    },
  });
  await runCatalogReleaseOperator({
    args: ['allocate', '--number', String(number)],
    allocationAdapter: {
      allocate: (args) =>
        t.mutation(internal.catalogIdentityAllocation.allocate, args),
    },
  });
  if (!activate) return;
  const { runId } = z.object({ runId: z.string() }).parse(
    await runCatalogReleaseOperator({
      args: ['reconcile', '--number', String(number)],
      impactAdapter: impactAdapter(t),
    }),
  );
  await runCatalogReleaseOperator({
    args: [
      'activate',
      '--number',
      String(number),
      '--run-id',
      runId,
      '--operation-id',
      `party-${number}`,
      '--schema',
      catalogRuntimeCompatibility.schema,
      '--calculation',
      catalogRuntimeCompatibility.calculation,
      '--fixture-only',
      '--target-kind',
      'preview',
    ],
    activationAdapter: {
      activate: (args) =>
        t.mutation(internal.catalogReleaseActivation.activate, {
          ...args,
          runId: args.runId as Id<'catalogImpactRun'>,
        }),
      status: () => t.query(internal.catalogReleaseActivation.status, {}),
    },
  });
}

type Fixture = Awaited<ReturnType<typeof releaseFixture>>;
type IdOf = (key: string) => Id<'catalogEntry'>;
type Sheet3 = {
  fixture: Fixture;
  idOf: IdOf;
  characterId: Id<'character'>;
};

/** Inserts `count` documents no sheet reads, before the release installs. */
async function insertUnrelated(t: ReleaseTest, count: number) {
  await t.run(async (ctx) => {
    for (let index = 0; index < count; index++)
      await ctx.db.insert('user', {
        tokenIdentifier: `test|unrelated-${index}`,
        orgIds: [],
      });
  });
}

/**
 * The party release installed as the party test installs it (1 active, 2
 * prepared), and one reconciliation run of release 2 discovered.
 */
async function installReleases(
  t: ReleaseTest,
  {
    active,
    prepared,
  }: { active: PartyReleaseBuild; prepared: PartyReleaseBuild },
) {
  await install(t, {
    artifactPath: active.artifactPath,
    number: 1,
    activate: true,
  });
  await install(t, {
    artifactPath: prepared.artifactPath,
    number: 2,
    activate: false,
  });
  const runId = await t.mutation(internal.catalogReleaseImpact.start, {
    releaseNumber: 2,
  });
  while (
    !(await t.mutation(internal.catalogReleaseImpact.discover, { runId }))
  );
  return runId;
}

/** The stored global identity of each key 3's build names (a read). */
async function releasedIdsOfThree(t: ReleaseTest): Promise<IdOf> {
  const keys = [
    character.race.key,
    ...Object.values(character.keys)
      .flat()
      .flatMap((entry) => (entry?.kind === 'matched' ? [entry.key] : [])),
  ];
  const released = new Map(
    await t.run(async (ctx) => {
      const pairs: [string, Id<'catalogEntry'>][] = [];
      for (const key of keys) {
        const rows = await ctx.db
          .query('catalogEntry')
          .withIndex('by_scope_and_ruleIdentity', (q) =>
            q.eq('scope', 'global').eq('ruleIdentity', key),
          )
          .take(2);
        if (rows.length === 1 && rows[0]) pairs.push([key, rows[0]._id]);
      }
      return pairs;
    }),
  );
  return (key) => {
    const id = released.get(key);
    if (!id) throw new Error(`The release has no stored identity for ${key}.`);
    return id;
  };
}

const writeOf = ({ fixture, characterId }: Sheet3) => ({
  organizationId: 'org',
  campaignId: fixture.campaignId,
  characterId,
});

async function sheetOf({ fixture, characterId }: Sheet3) {
  const sheet = await fixture.owner.query(api.characterSheet.read, {
    characterId,
  });
  if (!sheet) throw new Error('No sheet');
  return sheet;
}

/** Step 1: creates 3 with its race, scores and the class at its now level. */
async function createCharacter(fixture: Fixture, idOf: IdOf): Promise<Sheet3> {
  const sheet: Sheet3 = {
    fixture,
    idOf,
    characterId: await fixture.create(`Character 3 at ${now}`),
  };
  const write = writeOf(sheet);
  await fixture.owner.mutation(api.characterSheet.selectRace, {
    ...write,
    catalogEntryId: idOf(character.race.key),
    operationId: 'race',
  });
  await fixture.owner.mutation(api.characterSheet.editBaseScores, {
    ...write,
    scores: baseScores,
    operationId: 'scores',
  });
  const levelOne = (await sheetOf(sheet)).entries.find(
    (row) => row.kind === 'classLevel',
  );
  if (!levelOne) throw new Error('No first class level');
  await fixture.owner.mutation(api.characterSheet.editClassLevel, {
    ...write,
    entryId: levelOne._id,
    classEntryId: idOf(classKey),
    operationId: 'level-1',
  });
  for (let level = 2; level <= now; level++)
    await fixture.owner.mutation(api.characterSheet.addClassLevel, {
      ...write,
      classEntryId: idOf(classKey),
      operationId: `level-${level}`,
    });
  return sheet;
}

/** Step 2, first half: feats and traits in their slots, in the build's order. */
async function fillSlots(sheet: Sheet3) {
  const slots = (await sheetOf(sheet)).calculated.selectionRules.slots;
  const positions = (wanted: (slot: (typeof slots)[number]) => boolean) =>
    slots.filter(wanted).flatMap((slot) =>
      Array.from({ length: slot.count }, (_, position) => ({
        slotId: slot.id,
        position,
      })),
    );
  const featPositions = [
    ...positions((slot) => slot.id === 'feat:general'),
    ...positions((slot) => slot.kind === 'feat' && slot.id !== 'feat:general'),
  ];
  const traitPositions = positions((slot) => slot.id === 'trait:general');
  for (const [group, at] of [
    ['feats', featPositions],
    ['traits', traitPositions],
  ] as const)
    for (const [index, key] of keysOf(group).entries()) {
      const position = at[index];
      if (!position) throw new Error(`No slot for ${key}`);
      await sheet.fixture.owner.mutation(api.characterSheet.fillSelectionSlot, {
        ...writeOf(sheet),
        ...position,
        catalogEntryId: sheet.idOf(key),
        operationId: `${group}-${key}`,
      });
    }
}

/** The keys of the sheet's resolved rows, as the party test's `rowsByKey`. */
async function presentKeys(sheet: Sheet3) {
  const read = await sheetOf(sheet);
  const definitions = new Map(
    read.catalogEntries.map((row) => [String(row._id), row.ruleIdentity]),
  );
  return new Set(
    read.calculated.resolvedEntries.flatMap(({ entry }) =>
      'catalogEntryId' in entry
        ? (definitions.get(String(entry.catalogEntryId)) ?? [])
        : [],
    ),
  );
}

/**
 * Step 2, second half: each domain, class feature and item nothing granted.
 * 3 records no spells, and step 3 enters no one-off for 3.
 */
async function selectUngranted(sheet: Sheet3) {
  for (const group of [
    'bloodlinesAndDomains',
    'classFeatures',
    'equipment',
  ] as const) {
    const present = await presentKeys(sheet);
    for (const key of keysOf(group))
      if (!present.has(key))
        await sheet.fixture.owner.mutation(api.characterSheet.selectEntry, {
          ...writeOf(sheet),
          catalogEntryId: sheet.idOf(key),
          operationId: `${group}-${key}`,
        });
  }
}

/** Release 2's evaluation of the sheet, as the party test's `limitsOf` reads it. */
async function evaluateSheet(
  { fixture, characterId }: Sheet3,
  runId: Id<'catalogImpactRun'>,
) {
  const evaluation = await fixture.t.query(
    internal.catalogReleaseImpact.evaluate,
    { runId, characterId },
  );
  return { evaluated: evaluation.result.kind, usage: evaluation.usage };
}

/**
 * Character 3's sheet at Cleric 8 on a fresh fixture, as the party test
 * makes it (steps 1 to 3), after `unrelated` documents no sheet reads, and
 * release 2's evaluation of it.
 */
async function evaluateThree(
  first: PartyReleaseBuild,
  second: PartyReleaseBuild,
  unrelated: number,
) {
  const fixture = await releaseFixture(modules);
  await insertUnrelated(fixture.t, unrelated);
  const runId = await installReleases(fixture.t, {
    active: first,
    prepared: second,
  });
  const sheet = await createCharacter(
    fixture,
    await releasedIdsOfThree(fixture.t),
  );
  await fillSlots(sheet);
  await selectUngranted(sheet);
  return evaluateSheet(sheet, runId);
}

/** 3's usage of release 2, as partySheets.integration.test.ts's `limits now` holds it. */
const usageOfThree = {
  evaluated: 'unaffected',
  usage: {
    sheetRows: 21,
    definitions: 61,
    keyedDependencies: 61,
    relationships: 115,
    keyedRelationships: 0,
    definitionRows: { count: 17, key: 'pf1/SjFqQceVeVBzBwgn' },
    candidateReadBytes: 401_561,
    spellReferenceScan: 0,
    listedSpellReasons: {
      liveSpells: 0,
      list: { count: 0, key: 'casting:cleric' },
    },
    spellReferenceRows: { count: 0, key: null },
  },
};

test(
  'stable [asserted]: character 3’s usage of the party release is the same literal with 1000 unrelated documents inserted before the release installs',
  async () => {
    const builder = await createPartyReleaseBuilder(ids);
    try {
      const first = await builder.build({ number: 1 });
      const second = await builder.build({
        number: 2,
        previous: first.artifactPath,
      });
      const asItIs = await evaluateThree(first, second, 0);
      const crowded = await evaluateThree(first, second, 1000);
      expect(crowded).toEqual(asItIs);
      expect(asItIs).toEqual(usageOfThree);
      expect(crowded).toEqual(usageOfThree);
    } finally {
      await builder.dispose();
    }
  },
  slow,
);
