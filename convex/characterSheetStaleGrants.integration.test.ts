// @vitest-environment edge-runtime
// stale-grant-definition-order (PRD #251), through the public functions: a
// stored Grant that a `grants` row gives is read under the definition that
// row names (S1), the first such row of its giver (D1). Fixture, inserted by
// this test: feat P grants feature Q, Q grants X, X grants Y; Z is another
// feature. A campaign's preferred copy X' of X grants Z instead of Y.
import { convexTest } from 'convex-test';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const modules = import.meta.glob('./**/*.ts');
preloadCalledConvexModules({ modules, testFile: import.meta.url });
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));

const feature = { modifiers: [], sources: [], stacksWithItself: false };

/** Campaigns A and B, the fixture's definitions, and a Character in `home`. */
async function fixture(home: 'A' | 'B') {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    await ctx.db.insert('user', {
      tokenIdentifier: 'test|owner',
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
          namespace: 'stale-grants',
          version: 1,
          workerKey: '0',
          caseKey: name,
          campaignKey: name,
        },
      });
    const campaigns = { A: await campaign('A'), B: await campaign('B') };
    const global = (
      name: string,
      grants: { catalogEntryId: Id<'catalogEntry'> }[] = [],
    ) => ({
      ...feature,
      scope: 'global' as const,
      name,
      ruleIdentity: `stale-grant-${name.toLowerCase()}`,
      grants,
    });
    const classFeature = (...args: Parameters<typeof global>) =>
      ctx.db.insert('catalogEntry', {
        ...global(...args),
        detail: { kind: 'classFeature' },
      });
    const y = await classFeature('Y');
    const z = await classFeature('Z');
    const x = await classFeature('X', [{ catalogEntryId: y }]);
    const q = await classFeature('Q', [{ catalogEntryId: x }]);
    const p = await ctx.db.insert('catalogEntry', {
      ...global('P', [{ catalogEntryId: q }]),
      detail: { kind: 'feat' },
    });
    return { campaigns, x, y, z, p };
  });
  const owner = t.withIdentity({ tokenIdentifier: 'test|owner' });
  const characterId = await owner.mutation(api.characterSheet.create, {
    campaignId: ids.campaigns[home],
    organizationId: 'org',
    name: 'Character 1',
    kind: 'pc',
    operationId: 'create',
  });
  return { t, owner, characterId, ...ids };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;

/** The campaign's preferred copy X' of X, whose row gives Z. */
const insertPreferredCopy = (
  { t, x, z }: Fixture,
  campaignId: Id<'campaign'>,
) =>
  t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      ...feature,
      detail: { kind: 'classFeature' },
      scope: 'campaign',
      campaignId,
      copiedFrom: x,
      campaignPreference: true,
      name: "X'",
      ruleIdentity: 'stale-grant-x',
      grants: [{ catalogEntryId: z }],
    }),
  );

async function readSheet({ owner, characterId }: Fixture) {
  const sheet = withSheetCatalog(
    await owner.query(api.characterSheet.read, { characterId }),
  );
  if (!sheet) throw new Error('Missing sheet');
  return sheet;
}

/** The resolved Grant of X's rule identity under `source`'s row. */
async function grantOfX(fixture: Fixture, source?: string) {
  const sheet = await readSheet(fixture);
  const grant = sheet.calculated.resolvedEntries.find(
    ({ entry }) =>
      'grantKey' in entry &&
      entry.grantKey?.entry === 'stale-grant-x' &&
      (source === undefined || entry.grantKey.source === source),
  );
  if (!grant || !('grantKey' in grant.entry) || !grant.entry.grantKey)
    throw new Error('Missing Grant of X');
  return { sheet, grant, grantKey: grant.entry.grantKey };
}

/**
 * The definition names of the Grant of X (its stored row, its resolved row)
 * and of the Grants its row gives.
 */
async function readX(fixture: Fixture, source?: string) {
  const { sheet, grant, grantKey } = await grantOfX(fixture, source);
  const name = (id: string | undefined) =>
    sheet.catalogEntries.find((row) => row._id === id)?.name;
  const definitionOf = ({
    entry,
  }: (typeof sheet.calculated.resolvedEntries)[number]) =>
    'catalogEntryId' in entry ? entry.catalogEntryId : undefined;
  const stored = sheet.entries.find((row) => row._id === grant.storedEntryId);
  return {
    stored:
      stored && 'catalogEntryId' in stored
        ? name(stored.catalogEntryId)
        : undefined,
    override:
      stored && 'catalogOverride' in stored
        ? stored.catalogOverride
        : undefined,
    resolved: name(definitionOf(grant)),
    gives: sheet.calculated.resolvedEntries
      .filter(
        ({ entry }) =>
          'grantKey' in entry && entry.grantKey?.source === grant.entry._id,
      )
      .map((row) => name(definitionOf(row)))
      .sort(),
    grantKey,
  };
}

/** A Note on the Grant of X, stored through `editGrantState`. */
async function noteOnX(fixture: Fixture, notes: string, source?: string) {
  const { grantKey } = await grantOfX(fixture, source);
  await fixture.owner.mutation(api.characterSheet.editGrantState, {
    characterId: fixture.characterId,
    grantKey,
    state: { notes },
    operationId: `note-${notes}`,
  });
}

async function completeMove(
  { owner, characterId }: Fixture,
  operationId: string,
  destinationCampaignId: Id<'campaign'>,
) {
  let progress = await owner.mutation(api.characterMoves.start, {
    characterId,
    operationId,
    destinationCampaignId,
  });
  for (let i = 0; i < 150 && progress.state !== 'completed'; i++)
    progress = await owner.mutation(api.characterMoves.resume, {
      characterId,
      operationId,
    });
  expect(progress.state).toBe('completed');
}

test("(1) a Grant noted under X, joining a campaign that prefers X' and moving on to B, is read under X' and its carried copy: Z, never Y", async () => {
  // Asserts: Character 1 in B selects P and notes the Grant of X (stored
  // under X). In campaign A, which prefers X' (giving Z), the stored row
  // still names X, and the Grant is read under X' and gives Z only. Moved
  // on to B, X' is carried as the Character's own copy: read under it, Z
  // only. A later `editGrantState` rewrites the row to the resolved
  // definition (not this slice's); the fix holds before such a write.
  const setup = await fixture('B');
  await insertPreferredCopy(setup, setup.campaigns.A);
  await setup.owner.mutation(api.characterSheet.selectEntry, {
    characterId: setup.characterId,
    catalogEntryId: setup.p,
    operationId: 'select-p',
  });
  await noteOnX(setup, 'Recorded under X');
  expect(await readX(setup)).toMatchObject({
    stored: 'X',
    resolved: 'X',
    gives: ['Y'],
  });
  await completeMove(setup, 'join-a', setup.campaigns.A);
  expect(await readX(setup)).toMatchObject({
    stored: 'X',
    override: undefined,
    resolved: "X'",
    gives: ['Z'],
  });
  await completeMove(setup, 'move-on-to-b', setup.campaigns.B);
  const movedOn = await readX(setup);
  expect(movedOn).toMatchObject({
    stored: 'X',
    override: undefined,
    resolved: "X'",
    gives: ['Z'],
  });
  const carried = (await readSheet(setup)).catalogEntries.find(
    (row) => row.name === "X'",
  );
  expect(carried).toMatchObject({
    scope: 'character',
    characterId: setup.characterId,
  });
});

test("(3) S2 control: Customize for campaign stores the noted Grant under X' with catalogOverride, read under X'", async () => {
  // Asserts: Character 1 in A notes the Grant of X; Customize for campaign
  // makes X' and rewrites the row to it with `catalogOverride` (an S2
  // state). With X' given Z's row, the Grant is read under X' and gives Z.
  const setup = await fixture('A');
  await setup.owner.mutation(api.characterSheet.selectEntry, {
    characterId: setup.characterId,
    catalogEntryId: setup.p,
    operationId: 'select-p',
  });
  await noteOnX(setup, 'Recorded under X');
  const copyId = await setup.owner.mutation(
    api.catalogCopies.customizeForCampaign,
    {
      characterId: setup.characterId,
      catalogEntryId: setup.x,
      operationId: 'customize-x',
    },
  );
  await setup.t.run((ctx) =>
    ctx.db.patch('catalogEntry', copyId, {
      name: "X'",
      grants: [{ catalogEntryId: setup.z }],
    }),
  );
  expect(await readX(setup)).toMatchObject({
    stored: "X'",
    override: true,
    resolved: "X'",
    gives: ['Z'],
  });
});

test.each([
  { order: 'X, D', first: 'X', gives: 'Y' },
  { order: 'D, X', first: 'D', gives: 'Z' },
])(
  '(8) D1: a one-off whose grants rows are $order gives the Grant under $first, new and with a Note stored, and only $gives',
  async ({ order, first, gives }) => {
    // Asserts: D is the Character's detached copy of X, its row giving Z.
    // A one-off from `createOneOff` has `grants` rows naming X and D (one
    // Grant Key) in the case's order: rows [X, D] give the Grant under X,
    // which gives Y only; rows [D, X] give it under D, which gives Z only.
    // Both hold for the new Grant and after a Note is stored on it.
    const setup = await fixture('A');
    await setup.owner.mutation(api.characterSheet.selectEntry, {
      characterId: setup.characterId,
      catalogEntryId: setup.p,
      operationId: 'select-p',
    });
    const { grantKey } = await grantOfX(setup);
    const d = await setup.owner.mutation(api.catalogCopies.detach, {
      characterId: setup.characterId,
      target: { kind: 'grant', grantKey },
      operationId: 'detach-x',
    });
    await setup.t.run((ctx) =>
      ctx.db.patch('catalogEntry', d, {
        name: 'D',
        grants: [{ catalogEntryId: setup.z }],
      }),
    );
    const rows = order === 'X, D' ? [setup.x, d] : [d, setup.x];
    const oneOff = await setup.owner.mutation(api.catalogCopies.createOneOff, {
      characterId: setup.characterId,
      operationId: 'one-off',
      definition: {
        name: 'Two rows',
        modifiers: [],
        sources: [],
        stacksWithItself: false,
        detail: { kind: 'feat' },
        grants: rows.map((catalogEntryId) => ({ catalogEntryId })),
      },
    });
    expect(await readX(setup, oneOff)).toMatchObject({
      stored: undefined,
      resolved: first,
      gives: [gives],
    });
    await noteOnX(setup, 'Recorded', oneOff);
    expect(await readX(setup, oneOff)).toMatchObject({
      stored: first,
      resolved: first,
      gives: [gives],
    });
  },
);
