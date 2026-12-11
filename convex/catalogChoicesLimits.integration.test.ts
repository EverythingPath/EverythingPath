/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { beforeAll, expect, test } from 'vitest';
import { computeFingerprint } from '../scripts/catalog/admission';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import { prepare, releaseFixture } from '../tests/catalog-release-fixture';
import { importedCatalogEntrySchema } from '../src/lib/catalog/imported-entry-schema';
import {
  canonicalReleaseJson,
  parseReleaseJson,
  type ReleaseRow,
} from '../src/lib/catalog/release-schema';
import { catalogRuntimeCompatibility } from '../src/lib/catalog/runtime-compatibility';
import { api } from './_generated/api';
import { storedIdentity } from './catalogIdentityAllocation';
import {
  projectSelectedCatalogChoices,
  readSelectedCatalogBoundary,
} from './lib/catalogReleaseBoundary';
import {
  createReleaseRanges,
  readReleaseRangeRows,
} from './lib/catalogReleaseRanges';
import schema from './schema';

// picker-read-ranges (PRD #251, LA2 and LA7): a sheet read on a release of
// the MVP's size, under Convex's enforced transaction limits tightened to
// 1,024 index ranges and 12 MiB read (convex-test `transactionLimits`). The
// selected release's definition and retirement rows are each read by one
// range, so the read does not refuse at Convex's 4,096 index ranges, and the
// catalog list is complete: past the old bound of 4,096 definitions before
// Spells, and refused, never cut, over 8,192 definitions returned. The sheet
// read (`characterSheet.read`) counts the held rows it returns beside the
// selectable ones; `catalogCopies.list` leaves held rows out, so they do not
// count there. Stored rows a read does not return (outside the release,
// replaced originals, and held rows for `catalogCopies.list`) count only
// toward the scan bound of 16,384 rows per source read; past it a source of
// compact rows refuses with its own message. The references browse-only
// definitions name are looked up one by one, at most 2,048.
//
// The release is prepared through the operator's batches; each identity is
// the allocator's (`storedIdentity`), inserted directly, and the selection is
// seeded as catalogReleaseSpellBrowser.integration.test.ts seeds it: the
// allocator and activation have their own tests, and running them over 7,100
// rows would take minutes.

const modules = import.meta.glob('./**/*.ts');
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const MiB = 1 << 20;
const transactionLimits = { databaseQueries: 1_024, bytesRead: 12 * MiB };

/** A description of `length` characters: a body of about the MVP's size. */
const text = (length: number) => 'x'.repeat(length);

function releasedDefinition({
  key,
  name,
  detail,
  descriptionLength,
}: {
  key: string;
  name: string;
  detail: Record<string, unknown> & { kind: string };
  descriptionLength: number;
}): ReleaseRow {
  return {
    kind: 'definition',
    key,
    payload: {
      externalKey: key,
      upstreamKey: key,
      pack: 'test',
      name,
      detail,
      description: text(descriptionLength),
      sources: [{ book: 'Test' }],
      modifiers: [],
      unsupported: [],
    },
  } as ReleaseRow;
}

const padded = (index: number) => String(index).padStart(4, '0');
const featKey = (index: number) => `test/limits-feat-${padded(index)}`;
const traitKey = (index: number) => `test/limits-trait-${padded(index)}`;
const spellKey = (index: number) => `test/limits-spell-${padded(index)}`;

/** Released Feats `from` to `to` (exclusive): the one Feat builder. */
function featRows(from: number, to: number, descriptionLength = 16) {
  return Array.from({ length: to - from }, (_, index) =>
    releasedDefinition({
      key: featKey(from + index),
      name: `Limits Feat ${padded(from + index)}`,
      detail: { kind: 'feat', featTypes: [], repeatable: 'no' },
      descriptionLength,
    }),
  );
}

/** Feats sort before Spells by kind, traits after them. */
function releaseRows({
  feats,
  traits,
  spells,
  descriptionLength,
}: {
  feats: number;
  traits: number;
  spells: number;
  descriptionLength: number;
}) {
  return [
    ...featRows(0, feats, descriptionLength),
    ...Array.from({ length: traits }, (_, index) =>
      releasedDefinition({
        key: traitKey(index),
        name: `Limits Trait ${padded(index)}`,
        detail: { kind: 'trait', traitType: 'combat' },
        descriptionLength,
      }),
    ),
    ...Array.from({ length: spells }, (_, index) =>
      releasedDefinition({
        key: spellKey(index),
        name: `Limits Spell ${padded(index)}`,
        detail: {
          kind: 'spell',
          levels: { wizard: index % 10 },
          grantedLevels: {},
          school: 'evo',
          subschools: [],
          descriptors: [],
        },
        descriptionLength,
      }),
    ),
  ];
}

/** #411: the release holds `definition` (retires its identity). */
function releasedRetirement(definition: ReleaseRow): ReleaseRow {
  return {
    kind: 'report',
    key: `retirement:${definition.key}`,
    payload: parseReleaseJson(
      JSON.parse(
        canonicalReleaseJson({
          externalKey: definition.key,
          kind: 'definition',
          state: 'held',
          lastUsableDefinition: definition.payload,
          definitionFingerprint: computeFingerprint(definition.payload),
        }),
      ),
    ),
  } as ReleaseRow;
}

type Fixture = Awaited<ReturnType<typeof releaseFixture>>;

/**
 * Prepares release 1 of `rows`, inserts a stored identity for each of
 * `identities` (by default the release's definitions) and selects the
 * release.
 */
async function selectRelease(
  { t }: Fixture,
  rows: readonly ReleaseRow[],
  identities = rows.filter((row) => row.kind === 'definition'),
) {
  await prepare(t, [...rows]);
  for (let offset = 0; offset < identities.length; offset += 1_000)
    await t.run(async (ctx) => {
      for (const row of identities.slice(offset, offset + 1_000)) {
        const stored = storedIdentity(
          importedCatalogEntrySchema.parse(row.payload),
        );
        if (stored.kind !== 'stored') throw new Error(stored.reason);
        await ctx.db.insert('catalogEntry', stored.identity);
      }
    });
  await t.run(async (ctx) => {
    const release = await ctx.db
      .query('catalogRelease')
      .withIndex('by_releaseNumber', (q) => q.eq('releaseNumber', 1))
      .unique();
    if (!release) throw new Error('Missing release');
    await ctx.db.insert('catalogReleaseControl', {
      key: 'global',
      releaseNumber: 1,
      releaseId: release._id,
      schemaIdentity: catalogRuntimeCompatibility.schema,
      calculationIdentity: catalogRuntimeCompatibility.calculation,
      isFixtureOnly: true,
    });
  });
}

test('a sheet read on a release of 4,500 feats, 1,500 traits and 1,100 Spells lists every feat and trait within 1,024 index ranges and 12 MiB', async () => {
  const fixture = await releaseFixture(modules, { transactionLimits });
  await selectRelease(
    fixture,
    releaseRows({
      feats: 4_500,
      traits: 1_500,
      spells: 1_100,
      descriptionLength: 600,
    }),
  );
  const sheet = await fixture.owner.query(
    api.characterSheet.read,
    fixture.scope,
  );
  const definitions = sheet?.catalogView?.definitions ?? [];
  // The 6,000 released feats and traits are listed, Spells are not, beside
  // the 438 definitions the fixture's campaign and character hold.
  expect(definitions.length).toBe(6_438);
  expect(
    definitions.filter((row) => row.ruleIdentity.startsWith('test/limits-'))
      .length,
  ).toBe(6_000);
  expect(definitions.filter((row) => row.scope !== 'global').length).toBe(438);
  const listed = new Set(definitions.map((row) => row.ruleIdentity));
  expect(listed.has(featKey(0))).toBe(true);
  // Past the old bound of 4,096 definitions before Spells.
  expect(listed.has(featKey(4_096))).toBe(true);
  expect(listed.has(featKey(4_499))).toBe(true);
  expect(listed.has(traitKey(1_499))).toBe(true);
  expect(listed.has(spellKey(0))).toBe(false);
  // Nothing is held: the read leaves out an empty list of held IDs.
  expect(sheet?.catalogView?.heldDefinitionIds).toBeUndefined();
  // The release body is the listed one.
  expect(
    definitions.find((row) => row.ruleIdentity === featKey(4_499))?.description,
  ).toBe(text(600));
}, 180_000);

test('a sheet read whose catalog list would return 8,638 definitions (8,200 released) refuses, naming the count returned and the limit; so does the catalog list', async () => {
  const fixture = await releaseFixture(modules, { transactionLimits });
  await selectRelease(
    fixture,
    releaseRows({
      feats: 4_200,
      traits: 4_000,
      spells: 0,
      descriptionLength: 16,
    }),
  );
  await expect(
    fixture.owner.query(api.characterSheet.read, fixture.scope),
  ).rejects.toThrow(
    'Catalog choices exceed the 8192 definition limit (8638 returned)',
  );
  await expect(
    fixture.owner.query(api.catalogCopies.list, fixture.scope),
  ).rejects.toThrow(
    'Catalog choices exceed the 8192 definition limit (8638 returned)',
  );
}, 180_000);

test('with 8,193 stored global Feats of which one is in the selected release, a sheet read and the catalog list return that one beside the fixture options', async () => {
  const fixture = await releaseFixture(modules, { transactionLimits });
  const stored = featRows(0, 8_193);
  await selectRelease(fixture, stored.slice(0, 1), stored);
  const sheet = await fixture.owner.query(
    api.characterSheet.read,
    fixture.scope,
  );
  const definitions = sheet?.catalogView?.definitions ?? [];
  expect(definitions.length).toBe(439);
  expect(
    definitions.flatMap((row) =>
      row.scope === 'global' ? [row.ruleIdentity] : [],
    ),
  ).toEqual([featKey(0)]);
  const list = await fixture.owner.query(api.catalogCopies.list, fixture.scope);
  expect(list.length).toBe(439);
  expect(
    list.flatMap((row) => (row.scope === 'global' ? [row.ruleIdentity] : [])),
  ).toEqual([featKey(0)]);
}, 180_000);

test('over 16,384 stored global Feats, a sheet read and the catalog list refuse with the scan message: the list cannot be established', async () => {
  const fixture = await releaseFixture(modules, { transactionLimits });
  const stored = featRows(0, 16_385);
  await selectRelease(fixture, stored.slice(0, 1), stored);
  const scanRefusal =
    'Stored catalog rows exceed the 16384-row scan limit (16385 scanned)';
  await expect(
    fixture.owner.query(api.characterSheet.read, fixture.scope),
  ).rejects.toThrow(scanRefusal);
  await expect(
    fixture.owner.query(api.catalogCopies.list, fixture.scope),
  ).rejects.toThrow(scanRefusal);
}, 180_000);

/**
 * `released` Feats in the release, Feat 0 replaced by the campaign's
 * preferred copy, the next four held (retired) and 1,000 stored outside it:
 * `released` + 1,004 stored global rows.
 */
async function heldBesideStored(released: number) {
  const fixture = await releaseFixture(modules, { transactionLimits });
  const definitions = featRows(0, released);
  const held = featRows(released, released + 4);
  const outside = featRows(released + 4, released + 1_004);
  await selectRelease(
    fixture,
    [...definitions, ...held.map(releasedRetirement)],
    [...definitions, ...held, ...outside],
  );
  await fixture.t.run(async (ctx) => {
    const original = await ctx.db
      .query('catalogEntry')
      .withIndex('by_scope_and_ruleIdentity', (q) =>
        q.eq('scope', 'global').eq('ruleIdentity', featKey(0)),
      )
      .unique();
    if (!original) throw new Error('Missing original');
    await ctx.db.insert('catalogEntry', {
      name: 'Limits Feat 0000, campaign copy',
      ruleIdentity: featKey(0),
      modifiers: [],
      sources: [],
      stacksWithItself: false,
      scope: 'campaign',
      campaignId: fixture.campaignId,
      copiedFrom: original._id,
      campaignPreference: true,
      detail: { kind: 'feat' },
    });
  });
  return fixture;
}

test('held rows, a replaced original and stored rows outside the release do not count toward the return bound; the sheet read counts the held rows it returns', async () => {
  // 7,750 released: the sheet read returns 8,192 (the four held listed as
  // held), the catalog list 8,188 (held left out), of 8,754 stored global
  // rows.
  const atSheetBound = await heldBesideStored(7_750);
  const sheet = await atSheetBound.owner.query(
    api.characterSheet.read,
    atSheetBound.scope,
  );
  const definitions = sheet?.catalogView?.definitions ?? [];
  expect(definitions.length).toBe(8_192);
  const heldIds = new Set<string>(sheet?.catalogView?.heldDefinitionIds ?? []);
  expect(
    definitions.flatMap((row) =>
      heldIds.has(row._id) ? [row.ruleIdentity] : [],
    ),
  ).toEqual([featKey(7_750), featKey(7_751), featKey(7_752), featKey(7_753)]);
  expect(
    definitions.flatMap((row) =>
      row.ruleIdentity === featKey(0) ? [row.scope] : [],
    ),
  ).toEqual(['campaign']);
  const list = await atSheetBound.owner.query(
    api.catalogCopies.list,
    atSheetBound.scope,
  );
  expect(list.length).toBe(8_188);
  expect(list.some((row) => row.ruleIdentity === featKey(7_750))).toBe(false);
  // 7,754 released: the catalog list returns 8,192; the sheet read lists the
  // four held besides and refuses.
  const atListBound = await heldBesideStored(7_754);
  expect(
    (await atListBound.owner.query(api.catalogCopies.list, atListBound.scope))
      .length,
  ).toBe(8_192);
  await expect(
    atListBound.owner.query(api.characterSheet.read, atListBound.scope),
  ).rejects.toThrow(
    'Catalog choices exceed the 8192 definition limit (8196 returned)',
  );
}, 180_000);

/**
 * A browse-only class feature of the Character granting `count` browse-only
 * Spells of its own, each a valid target, beside a two-Feat release, under
 * Convex's enforced limits.
 */
async function grantingFeature(count: number) {
  const fixture = await releaseFixture(modules, { transactionLimits: true });
  await selectRelease(fixture, featRows(0, 2));
  const { characterId } = fixture.scope;
  await fixture.t.run(async (ctx) => {
    const spells = [];
    for (let index = 0; index < count; index++)
      spells.push({
        spellLevel: 1,
        catalogEntryId: await ctx.db.insert('catalogEntry', {
          scope: 'character',
          characterId,
          browseOnly: true,
          name: `Granted Spell ${padded(index)}`,
          ruleIdentity: `test/granted-spell-${padded(index)}`,
          sources: [],
          modifiers: [],
          stacksWithItself: false,
          detail: { kind: 'spell', levels: { wizard: 1 }, school: 'evocation' },
        }),
      });
    await ctx.db.insert('catalogEntry', {
      scope: 'character',
      characterId,
      browseOnly: true,
      name: 'Granting feature',
      ruleIdentity: 'test/granting-feature',
      sources: [],
      modifiers: [],
      stacksWithItself: false,
      detail: {
        kind: 'classFeature',
        spellcasting: {
          optionKind: 'domain',
          extraSlot: 'domain',
          grantedSpells: { style: 'slot', spells },
        },
      },
    });
  });
  return fixture;
}

/**
 * One registered read, as the owner, through `ctx.runQuery` (its argument
 * and return validators included), with the index ranges it used.
 */
async function measuredRead(
  { owner, scope }: Fixture,
  endpoint: 'characterSheet.read' | 'catalogCopies.list',
) {
  return owner.run(async (ctx) => {
    const before = await ctx.meta.getTransactionMetrics();
    const definitions =
      endpoint === 'characterSheet.read'
        ? ((await ctx.runQuery(api.characterSheet.read, scope))?.catalogView
            ?.definitions ?? [])
        : await ctx.runQuery(api.catalogCopies.list, scope);
    const after = await ctx.meta.getTransactionMetrics();
    return {
      definitions: definitions.length,
      indexRanges:
        after.databaseQueries.used - before.databaseQueries.used,
    };
  });
}

test('browse-only definitions naming 2,048 references (2,012 granted Spells beside the fixture 36): both reads return them under Convex 4,096 index ranges; 2,049 refuse before any lookup', async () => {
  // The fixture's browse-only definitions name 36 references themselves.
  const atBound = await grantingFeature(2_012);
  // The fixture's 438 options, the two released Feats, the feature and its
  // 2,012 Spells.
  expect(await measuredRead(atBound, 'characterSheet.read')).toEqual({
    definitions: 2_453,
    indexRanges: 2_096,
  });
  expect(await measuredRead(atBound, 'catalogCopies.list')).toEqual({
    definitions: 2_453,
    indexRanges: 2_068,
  });
  const pastBound = await grantingFeature(2_013);
  const grantRefusal =
    'Granted catalog references exceed the 2048-reference lookup limit (2049 referenced)';
  await expect(
    pastBound.owner.query(api.characterSheet.read, pastBound.scope),
  ).rejects.toThrow(grantRefusal);
  await expect(
    pastBound.owner.query(api.catalogCopies.list, pastBound.scope),
  ).rejects.toThrow(grantRefusal);
}, 180_000);

test('release ranges answer a lookup from the rows read, and read a key the range was cut before; a held Feat past a cut retirement range stays held', async () => {
  const fixture = await releaseFixture(modules);
  const definitions = featRows(0, 5);
  // Feats 1 to 4 are held: four retirement rows.
  await selectRelease(fixture, [
    ...definitions,
    ...definitions.slice(1).map(releasedRetirement),
  ]);
  // The public reads, whose ranges are complete: held IDs listed by the
  // sheet read, held Feats left out of the catalog list.
  const sheet = await fixture.owner.query(
    api.characterSheet.read,
    fixture.scope,
  );
  const heldIds = new Set<string>(sheet?.catalogView?.heldDefinitionIds ?? []);
  expect(
    (sheet?.catalogView?.definitions ?? []).flatMap((row) =>
      heldIds.has(row._id) ? [row.ruleIdentity] : [],
    ),
  ).toEqual([featKey(1), featKey(2), featKey(3), featKey(4)]);
  expect(
    (await fixture.owner.query(api.catalogCopies.list, fixture.scope)).flatMap(
      (row) =>
        row.ruleIdentity.startsWith('test/limits-') ? [row.ruleIdentity] : [],
    ),
  ).toEqual([featKey(0)]);
  await fixture.t.run(async (ctx) => {
    const boundary = await readSelectedCatalogBoundary(ctx);
    const release = boundary.release;
    if (!release) throw new Error('Missing release');
    const globals = await ctx.db
      .query('catalogEntry')
      .withIndex('by_scope_and_ruleIdentity', (q) =>
        q.eq('scope', 'global').eq('ruleIdentity', featKey(0)),
      )
      .take(2);
    const complete = createReleaseRanges({
      ctx,
      release,
      rangeRows: await readReleaseRangeRows(ctx, release._id),
      globals,
    });
    expect((await complete.definitionRow(featKey(2)))?.key).toBe(featKey(2));
    expect(await complete.definitionRow('test/absent')).toBeNull();
    expect(await complete.retirementRow('test/absent')).toBeNull();
    expect((await complete.globalDefinition(featKey(0)))?._id).toBe(
      globals[0]?._id,
    );
    // A global identity the read does not hold is read per key.
    expect((await complete.globalDefinition(featKey(1)))?.ruleIdentity).toBe(
      featKey(1),
    );
    // Ranges cut at 2 rows (each reads 3): the definition range holds Feats
    // 0 to 2, the retirement range Feats 1 to 3. The rest is read per key.
    const cut = createReleaseRanges({
      ctx,
      release,
      rangeRows: await readReleaseRangeRows(ctx, release._id, 2),
      globals: [],
    });
    expect((await cut.definitionRow(featKey(0)))?.key).toBe(featKey(0));
    expect((await cut.definitionRow(featKey(4)))?.key).toBe(featKey(4));
    expect(await cut.definitionRow('test/absent')).toBeNull();
    expect((await cut.retirementRow(featKey(4)))?.key).toBe(
      'retirement:test/limits-feat-0004',
    );
    expect(await cut.retirementRow(featKey(0))).toBeNull();
    // The list's decision over the cut ranges: Feat 4's retirement is read
    // per key, and Feat 4 is held.
    const stored = await Promise.all(
      definitions.map(async ({ key }) => {
        const row = await ctx.db
          .query('catalogEntry')
          .withIndex('by_scope_and_ruleIdentity', (q) =>
            q.eq('scope', 'global').eq('ruleIdentity', key),
          )
          .unique();
        if (!row) throw new Error(`Missing ${key}`);
        return row;
      }),
    );
    const choices = await projectSelectedCatalogChoices(ctx, stored, {
      boundary,
      ranges: cut,
    });
    expect(
      choices.map(({ definition, isHeld }) => [
        definition.ruleIdentity,
        isHeld,
      ]),
    ).toEqual([
      [featKey(0), false],
      [featKey(1), true],
      [featKey(2), true],
      [featKey(3), true],
      [featKey(4), true],
    ]);
  });
});
