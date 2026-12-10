/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { beforeAll, expect, test } from 'vitest';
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

// spell-browser-release-list (PRD #251, LA2): a Spell browser page that
// charged reads for release Spells the Character has no index row for ends
// before the Character's stored index rows, and the next call reads them on
// a fresh budget, so a page whose release Spells spend the read budget (64
// of them, four charged documents each, 256 in all) does not refuse. The
// reviewers' two requests (spell-browser-release-list-review-r3), on
// fixtures of synthetic Wizard Spells whose release bodies are 2,300 bytes
// (the MVP Wizard list's mean is 2,325), under Convex's enforced limits.

const modules = import.meta.glob('./**/*.ts');
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const slow = 300_000;
const bodyBytes = 2_300;

type BrowseResult = FunctionReturnType<typeof api.characterSheetSpells.browse>;
type Caster = {
  scope: { organizationId: string; characterId: Id<'character'> };
  castingClassId: Id<'catalogEntry'>;
};

function spellRow(index: number, level: (index: number) => number): ReleaseRow {
  const number = String(index).padStart(3, '0');
  const key = `pf1/boundary-spell-${number}`;
  const payload = {
    externalKey: key,
    upstreamKey: key,
    pack: 'spells',
    name: `Boundary Spell ${number}`,
    detail: {
      kind: 'spell' as const,
      levels: { wizard: level(index) },
      grantedLevels: {},
      school: 'evo',
      subschools: [],
      descriptors: [],
    },
    description: '',
    sources: [{ book: 'PZO1110', pages: '1' }],
    modifiers: [],
    unsupported: [],
  };
  return {
    kind: 'definition',
    key,
    payload: {
      ...payload,
      description: 'x'.repeat(bodyBytes - releaseByteCount(payload)),
    },
  };
}

/**
 * A fixture campaign's Wizard without index rows for a first release of
 * `rows`, activated; it has the campaign's two seeded Spells (Breeze at 0,
 * Haste at 3) as stored index rows, which the release does not hold.
 */
async function releasedWizard(rows: ReleaseRow[]) {
  const fixture = await releaseFixture(modules, { transactionLimits: true });
  const characterId = await fixture.create('boundary wizard');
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
    operationId: 'boundary-wizard',
  });
  await prepare(fixture.t, rows);
  await allocateReleaseIdentities(fixture.t);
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
  const caster: Caster = { scope, castingClassId: wizard._id };
  const browse = (
    filters: { spellLevel?: number },
    cursor: string | null,
    numItems: number,
  ): Promise<BrowseResult> =>
    fixture.owner.query(api.characterSheetSpells.browse, {
      ...caster.scope,
      castingClassId: caster.castingClassId,
      catalogReleaseNumber: 1,
      ...filters,
      paginationOpts: { cursor, numItems },
    });
  return { fixture, caster, browse };
}

const names = (page: BrowseResult) => page.page.map((row) => row.name);
const boundaryNames = (from: number, to: number) =>
  Array.from(
    { length: to - from },
    (_, index) => `Boundary Spell ${String(from + index).padStart(3, '0')}`,
  );

test(
  'a page whose 64 release Spells without index rows spend the read budget ends before the two stored Spells, which the next call returns',
  async () => {
    const { browse } = await releasedWizard(
      Array.from({ length: 64 }, (_, index) =>
        spellRow(index, (spell) => spell % 10),
      ),
    );
    const first = await browse({}, null, 100);
    expect(names(first)).toEqual(boundaryNames(0, 64));
    expect(first.isDone).toBe(false);
    // The cursor is the stored phase's start, as a Character with index rows
    // for every release Spell reaches it.
    expect(first.continueCursor).toBe('release-base:1:');
    const next = await browse({}, first.continueCursor, 100);
    expect(names(next)).toEqual(['Breeze', 'Haste']);
    expect(next.isDone).toBe(true);
  },
  slow,
);

test(
  'the last 64 release Spells of a level without index rows end a page before the one stored Spell at that level, which the next call returns',
  async () => {
    const { fixture, caster, browse } = await releasedWizard(
      Array.from({ length: 85 }, (_, index) => spellRow(index, () => 1)),
    );
    // A stored Spell at Wizard level 1 that the release does not hold, as a
    // Character's index row keeps one from before the release.
    await fixture.t.run(async (ctx) => {
      const ruleIdentity = 'pf1/boundary-stored';
      const levels = { wizard: 1 };
      const catalogEntryId = await ctx.db.insert('catalogEntry', {
        scope: 'global',
        name: 'Stored Spell',
        ruleIdentity,
        detail: { kind: 'spell', levels, school: 'evo', description: 'Kept.' },
        sources: [],
        modifiers: [],
        stacksWithItself: false,
      });
      await ctx.db.insert('spellCatalogIndex', {
        characterId: caster.scope.characterId,
        castingClassId: caster.castingClassId,
        catalogEntryId,
        ruleIdentity,
        name: 'Stored Spell',
        level: 1,
        levels,
        school: 'evo',
        available: true,
        recorded: false,
      });
    });
    const levelOne = { spellLevel: 1 };
    const opening = await browse(levelOne, null, 21);
    expect(names(opening)).toEqual(boundaryNames(0, 21));
    const last = await browse(levelOne, opening.continueCursor, 100);
    expect(names(last)).toEqual(boundaryNames(21, 85));
    expect(last.continueCursor).toBe('release-base:1:');
    const stored = await browse(levelOne, last.continueCursor, 100);
    expect(names(stored)).toEqual(['Stored Spell']);
    expect(stored.isDone).toBe(true);
  },
  slow,
);
