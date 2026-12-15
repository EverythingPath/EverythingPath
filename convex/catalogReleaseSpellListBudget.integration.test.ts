/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { beforeAll, expect, test as vitestTest } from 'vitest';
import type { FunctionReturnType } from 'convex/server';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import {
  activationArgs,
  allocateReleaseIdentities,
  impactAdapter,
  prepare,
  releaseFixture,
} from '../tests/catalog-release-fixture';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import {
  releaseByteCount,
  type ReleaseRow,
} from '../src/lib/catalog/release-schema';
import { runCatalogReleaseImpactCommand } from '../scripts/catalog/release-impact-command';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { inBothPagings } from './catalogReleaseSpellList.paging-test-helper';

// spell-browser-release-list (PRD #251, LA2): a Spell browser page under a
// selected release looks ahead on its whole read budget (256 documents,
// 256,000 bytes) before a row joins it, so a page of the largest permitted
// size (100 items) ends early instead of refusing, on a list the MVP's size. The list holds 264 Spells
// (the MVP's Bard list has 264, its Wizard list 625), each body 3,441 bytes:
// the 90th percentile of the MVP Wizard list's Spell bodies (mean 2,325,
// largest 8,263, by `releaseByteCount` of the MVP release's payloads). One
// more Spell of the list is retired as the activation tests retire one
// (catalogReleaseActivation.integration.test.ts, a held report staged by
// discovery), under Convex's enforced transaction limits.

const modules = import.meta.glob('./**/*.ts');
// Each case runs twice: as convex-test pages, and as a deployment pages
// (`productionPaging`).
const test = inBothPagings(vitestTest);
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const slow = 300_000;
const spellCount = 264;
const bodyBytes = 3_441;
const schools = ['abj', 'con', 'div', 'enc', 'evo', 'ill', 'nec', 'trs'];
const retiredKey = 'pf1/budget-retired';

function budgetPayload(index: number) {
  const number = String(index).padStart(3, '0');
  const key = `pf1/budget-spell-${number}`;
  const payload = {
    externalKey: key,
    upstreamKey: key,
    pack: 'spells',
    name: `Budget Spell ${number}`,
    detail: {
      kind: 'spell' as const,
      levels: { wizard: index % 10 },
      grantedLevels: {},
      school: schools[index % schools.length] ?? 'evo',
      subschools: [],
      descriptors: [],
    },
    description: '',
    sources: [{ book: 'PZO1110', pages: '1' }],
    modifiers: [],
    unsupported: [],
  };
  // The description fills the body to its size.
  return {
    ...payload,
    description: 'x'.repeat(bodyBytes - releaseByteCount(payload)),
  };
}
const payloads = Array.from({ length: spellCount }, (_, index) =>
  budgetPayload(index),
);

type BrowseResult = FunctionReturnType<typeof api.characterSheetSpells.browse>;
type BrowseRow = BrowseResult['page'][number];
type Fixture = Awaited<ReturnType<typeof releaseFixture>>;
type Caster = {
  scope: { organizationId: string; characterId: Id<'character'> };
  castingClassId: Id<'catalogEntry'>;
};

let fixture: Fixture;
let bare: Caster;
let indexed: Caster;

/** A Character of the fixture campaign that takes one level of Wizard. */
async function newWizard(name: string): Promise<Caster> {
  const characterId = await fixture.create(name);
  const scope = { organizationId: 'org', characterId };
  const sheet = withSheetCatalog(
    await fixture.owner.query(api.characterSheet.read, scope),
  );
  const wizard = sheet?.catalogEntries.find((row) => row.name === 'Wizard');
  const level = sheet?.entries.find((row) => row.kind === 'classLevel');
  if (!wizard || !level) throw new Error('Missing Wizard');
  await fixture.owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: level._id,
    classEntryId: wizard._id,
    operationId: `wizard-${name}`,
  });
  return { scope, castingClassId: wizard._id };
}

beforeAll(async () => {
  fixture = await releaseFixture(modules, { transactionLimits: true });
  bare = await newWizard('bare');
  indexed = await newWizard('indexed');
  await fixture.t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Retired Budget Spell',
      ruleIdentity: retiredKey,
      detail: {
        kind: 'spell',
        levels: { wizard: 1 },
        school: 'evo',
        description: 'Retired.',
      },
      sources: [],
      modifiers: [],
      stacksWithItself: false,
    }),
  );
  const rows: ReleaseRow[] = [
    ...payloads.map(
      (payload): ReleaseRow => ({
        kind: 'definition',
        key: payload.externalKey,
        payload,
      }),
    ),
    {
      kind: 'report',
      key: `retirement:${retiredKey}`,
      payload: {
        status: 'held',
        lastUsableDefinition: {
          ...budgetPayload(999),
          externalKey: retiredKey,
          upstreamKey: retiredKey,
          name: 'Retired Budget Spell',
          detail: { ...budgetPayload(999).detail, levels: { wizard: 1 } },
        },
      },
    },
  ];
  await prepare(fixture.t, rows);
  await allocateReleaseIdentities(fixture.t);
  // The indexed Wizard holds an index row for each Spell of the list, the
  // retired one included, as recording or installing them writes it.
  await fixture.t.run(async (ctx) => {
    for (const key of [
      ...payloads.map((payload) => payload.externalKey),
      retiredKey,
    ]) {
      const identity = await ctx.db
        .query('catalogEntry')
        .withIndex('by_scope_and_ruleIdentity', (q) =>
          q.eq('scope', 'global').eq('ruleIdentity', key),
        )
        .unique();
      if (!identity) throw new Error(`Missing identity ${key}`);
      await ctx.db.insert('spellCatalogIndex', {
        characterId: indexed.scope.characterId,
        castingClassId: indexed.castingClassId,
        catalogEntryId: identity._id,
        ruleIdentity: key,
        name: identity.name,
        level: null,
        school: '',
        levels: {},
        available: false,
        recorded: false,
      });
    }
  });
  const result = await runCatalogReleaseImpactCommand({
    adapter: impactAdapter(fixture.t),
    releaseNumber: 1,
    maxSteps: 50_000,
  });
  expect(result).toMatchObject({ stopped: 'ready' });
  await fixture.t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(result.runId),
  );
}, slow);

function browse(
  { scope, castingClassId }: Caster,
  cursor: string | null,
  filters: { spellLevel?: number; search?: string } = {},
) {
  return fixture.owner.query(api.characterSheetSpells.browse, {
    ...scope,
    castingClassId,
    catalogReleaseNumber: 1,
    ...filters,
    paginationOpts: { cursor, numItems: 100 },
  });
}

/** Every page of 100 items to the end, and each page's row count. */
async function walk(
  caster: Caster,
  filters: { spellLevel?: number; search?: string } = {},
) {
  const rows: BrowseRow[] = [];
  const sizes: number[] = [];
  let cursor: string | null = null;
  for (let call = 0; call < 40; call++) {
    const page: BrowseResult = await browse(caster, cursor, filters);
    rows.push(...page.page);
    sizes.push(page.page.length);
    if (page.isDone) return { rows, sizes };
    cursor = page.continueCursor;
  }
  throw new Error('Spell browser did not finish');
}

const listNames = payloads.map((payload) => payload.name);

test.each([
  // Each row charges its definition and its release body (about 4.1 kB) to
  // hydrate, and the page ends on the whole budget (256,000 bytes) before it
  // reaches 100 items; a row without an index row also charges its release
  // metadata.
  ['without index rows', () => bare, 58],
  ['with an index row for each Spell', () => indexed, 62],
])(
  'a Wizard %s pages a 264-Spell list of MVP-sized bodies 100 items at a time without a refusal, each Spell once',
  async (_kind, caster, firstPageRows) => {
    const first = await browse(caster(), null);
    expect(first.page).toHaveLength(firstPageRows);
    expect(first.isDone).toBe(false);
    const { rows, sizes } = await walk(caster());
    expect(rows.map((row) => row.name)).toEqual([
      ...listNames,
      // The fixture campaign's two seeded Spells, not in this release.
      'Breeze',
      'Haste',
    ]);
    expect(new Set(rows.map((row) => row.ruleIdentity)).size).toBe(266);
    expect(sizes.every((size) => size > 0 && size <= 100)).toBe(true);
  },
  slow,
);

test('a retired Spell of the list is not offered to a Wizard without its index row, nor with it', async () => {
  for (const caster of [bare, indexed]) {
    expect(
      (await walk(caster, { search: 'Retired' })).rows.map((row) => row.name),
    ).toEqual([]);
    const levelOne = (await walk(caster, { spellLevel: 1 })).rows.map(
      (row) => row.name,
    );
    expect(levelOne).toHaveLength(27);
    expect(levelOne).not.toContain('Retired Budget Spell');
  }
});

// spell-browser-add-paging (PRD #251, LA2): a page pinned at an end reads to
// it whatever its item count; when its read budget runs out first it answers
// with the split (`SplitRequired`, a `splitCursor` where it stopped, its end
// as `continueCursor`), never a shorter page, and the client reads the two
// halves in its place.
test.each([
  ['without index rows', () => bare, 58],
  ['with an index row for each Spell', () => indexed, 62],
])(
  'a Wizard %s: a page of 25 pinned past its read budget answers with the split, and its two halves hold each Spell once',
  async (_kind, caster, firstHalfRows) => {
    const { scope, castingClassId } = caster();
    const read = (paginationOpts: {
      cursor: string | null;
      numItems: number;
      endCursor?: string;
    }) =>
      fixture.owner.query(api.characterSheetSpells.browse, {
        ...scope,
        castingClassId,
        catalogReleaseNumber: 1,
        paginationOpts,
      });
    // Three pages of 25, as the client loads them.
    let cursor: string | null = null;
    for (let page = 0; page < 3; page++)
      cursor = (await read({ cursor, numItems: 25 })).continueCursor;
    if (!cursor) throw new Error('No third page end');
    // The first page pinned at the third page's end: 75 rows, past the
    // budget's 58 or 62.
    const whole = await read({ cursor: null, numItems: 25, endCursor: cursor });
    expect(whole).toMatchObject({
      isDone: false,
      continueCursor: cursor,
      pageStatus: 'SplitRequired',
    });
    const splitCursor = whole.splitCursor;
    if (!splitCursor) throw new Error('No split cursor');
    const first = await read({
      cursor: null,
      numItems: 25,
      endCursor: splitCursor,
    });
    const second = await read({
      cursor: splitCursor,
      numItems: 25,
      endCursor: cursor,
    });
    for (const half of [first, second]) {
      expect(half.pageStatus ?? null).toBeNull();
      expect(half.isDone).toBe(false);
    }
    expect(first.continueCursor).toBe(splitCursor);
    expect(second.continueCursor).toBe(cursor);
    expect(first.page).toHaveLength(firstHalfRows);
    expect([...first.page, ...second.page].map((row) => row.name)).toEqual(
      listNames.slice(0, 75),
    );
  },
  slow,
);
