/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import { releaseFixture } from '../tests/catalog-release-fixture';
import {
  featKey,
  featRows,
  padded,
  releasedDefinition,
  releasedRetirement,
  selectRelease,
  type Fixture,
} from '../tests/catalog-limits-release';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { selectCharacterAuthority } from '../tests/character-authority';
import type { ReleaseRow } from '../src/lib/catalog/release-schema';
import { isObject } from '../src/lib/catalog/release-schema';
import { projectHeldCatalog } from '../src/lib/catalog-copy-references';
import { api } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { readSelectedCatalogBoundary } from './lib/catalogReleaseBoundary';
import {
  byKind,
  readIdChoices,
  readKindChoices,
  retirementRangeRows,
} from './catalogChoices';
import schema from './schema';

// choices-by-kind (PRD #251, LA7): `catalogChoices.byKind` and `byIds`
// answer exactly what the sheet read's catalog list (`characterSheet.read`'s
// `catalogView`) holds of a kind or among some IDs: every case below compares
// whole rows with that list, read in the same state. On the party release
// narrowed to characters 3, 13 and 10 (an ordinary campaign: no fixture
// seeds), and on an MVP-sized release made of the party release's own rows
// repeated to the MVP release's counts by kind, under Convex's enforced
// transaction limits. Characters by number only.

const modules = import.meta.glob('./**/*.ts');
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const slow = 180_000;
const MiB = 1 << 20;

/** Every kind the list holds besides Spells and `base`, which it never offers. */
const kinds = [
  'archetype',
  'class',
  'classFeature',
  'condition',
  'feat',
  'item',
  'itemAbility',
  'manual',
  'race',
  'racialTrait',
  'spellEffect',
  'trait',
] as const;
type Kind = (typeof kinds)[number];

type Viewer = Fixture['owner'];
type Scope = {
  organizationId?: string;
  campaignId?: Id<'campaign'>;
  characterId: Id<'character'>;
};
type Definition = Doc<'catalogEntry'>;

const sortedRows = (rows: readonly Definition[]) =>
  [...rows].sort((left, right) => left._id.localeCompare(right._id));
const sortedIds = (ids: readonly string[]) => [...ids].sort();

/** A read's answer for a Character with a sheet. */
function answered<Answer>(answer: Answer | null | undefined): Answer {
  if (!answer) throw new Error('No answer');
  return answer;
}

/** The sheet read's catalog list and held IDs, as the client reads them. */
async function listOf(viewer: Viewer, scope: Scope) {
  const view = (await viewer.query(api.characterSheet.read, scope))
    ?.catalogView;
  if (!view) throw new Error('No catalog view');
  return {
    releaseNumber: view.releaseNumber,
    definitions: view.definitions,
    held: new Set<string>(view.heldDefinitionIds ?? []),
  };
}
type List = Awaited<ReturnType<typeof listOf>>;

/** The list's held IDs among `rows`. */
const heldAmong = (list: List, rows: readonly Definition[]) =>
  sortedIds(rows.flatMap((row) => (list.held.has(row._id) ? [row._id] : [])));

/**
 * `byKind` of every kind but `skipped` against the list: the same rows and
 * held IDs and release, and with the list's Spells (the Character's own and
 * the granted ones) the kinds make up the list. The count per kind returned.
 */
async function expectKindsEqualList(
  viewer: Viewer,
  scope: Scope,
  skipped: readonly Kind[] = [],
) {
  const list = await listOf(viewer, scope);
  const counts: Partial<Record<Kind, number>> = {};
  const union: Definition[] = list.definitions.filter(
    (row) =>
      row.detail.kind === 'spell' ||
      skipped.some((kind) => kind === row.detail.kind),
  );
  for (const kind of kinds) {
    if (skipped.includes(kind)) continue;
    const answer = answered(
      await viewer.query(api.catalogChoices.byKind, { ...scope, kind }),
    );
    const expected = list.definitions.filter(
      (row) => row.detail.kind === kind,
    );
    expect(answer.releaseNumber, kind).toBe(list.releaseNumber);
    expect(sortedRows(answer.definitions), kind).toEqual(sortedRows(expected));
    expect(sortedIds(answer.heldDefinitionIds), kind).toEqual(
      heldAmong(list, expected),
    );
    union.push(...answer.definitions);
    if (expected.length) counts[kind] = expected.length;
  }
  expect(sortedRows(union)).toEqual(sortedRows(list.definitions));
  return counts;
}

/**
 * `byIds(ids)` against the list: the rows it holds among them, the campaign's
 * preferred copies of asked originals, and those originals the list hides,
 * as stored; their held IDs; and every other ID asked named missing. The
 * missing IDs returned.
 */
async function expectIdsEqualList(
  viewer: Viewer,
  scope: Scope,
  ids: readonly string[],
) {
  const list = await listOf(viewer, scope);
  const answer = answered(
    await viewer.query(api.catalogChoices.byIds, { ...scope, ids: [...ids] }),
  );
  const asked = new Set(ids);
  const listedIds = new Set<string>(list.definitions.map((row) => row._id));
  // The list holds the campaign's preferred copy in place of an original it
  // replaces; asked for the original, the read answers both, as the sheet's
  // load holds both.
  const standIns = list.definitions.filter(
    (row) =>
      row.scope === 'campaign' &&
      row.campaignPreference === true &&
      row.copiedFrom !== undefined &&
      asked.has(row.copiedFrom),
  );
  const replacedIds = standIns.flatMap((row) =>
    row.copiedFrom && !listedIds.has(row.copiedFrom) ? [row.copiedFrom] : [],
  );
  const expected = list.definitions.filter(
    (row) => asked.has(row._id) || standIns.includes(row),
  );
  expect(answer.releaseNumber).toBe(list.releaseNumber);
  expect(
    sortedRows(answer.definitions.filter((row) => listedIds.has(row._id))),
  ).toEqual(sortedRows(expected));
  const originals = answer.definitions.filter(
    (row) => !listedIds.has(row._id),
  );
  expect(sortedIds(originals.map((row) => row._id))).toEqual(
    sortedIds(replacedIds),
  );
  for (const row of originals) expect(row.scope).toBe('global');
  expect(
    sortedIds(answer.heldDefinitionIds.filter((id) => listedIds.has(id))),
  ).toEqual(heldAmong(list, expected));
  const answeredIds = new Set<string>([
    ...expected.map((row) => row._id),
    ...replacedIds,
  ]);
  expect(sortedIds(answer.missingIds)).toEqual(
    sortedIds([...asked].filter((id) => !answeredIds.has(id))),
  );
  return answer.missingIds;
}

/** A plain definition of `kind` of a scope, inserted directly. */
function homebrew<Detail extends Definition['detail']>(
  name: string,
  detail: Detail,
  scope:
    | { scope: 'campaign'; campaignId: Id<'campaign'> }
    | {
        scope: 'character';
        characterId: Id<'character'>;
        browseOnly?: true;
      },
) {
  return {
    ...scope,
    name,
    ruleIdentity: `test/choices-${name.toLowerCase().replaceAll(' ', '-')}`,
    sources: [],
    modifiers: [],
    stacksWithItself: false,
    detail,
  };
}

let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>>;
let partyArtifactPath: string;
/** The narrowed party release's definition rows. */
let partyRows: ReleaseRow[];
beforeAll(async () => {
  builder = await createPartyReleaseBuilder(['3', '13', '10']);
  const first = await builder.build({ number: 1 });
  partyArtifactPath = first.artifactPath;
  partyRows = first.artifact.batches
    .flat()
    .filter((row) => row.kind === 'definition');
}, slow);
afterAll(async () => {
  await builder?.dispose();
});

describe('on the party release, in an ordinary campaign', () => {
  let fixture: Fixture;
  let scope: Scope;
  /** What the Character's list holds and what it must not. */
  const seeded = {} as Record<
    | 'copy'
    | 'original'
    | 'campaignFeat'
    | 'ownTrait'
    | 'browseOnlyFeature'
    | 'grantedSpell'
    | 'ungrantedSpell'
    | 'elsewhereFeat'
    | 'otherCharacterTrait',
    Id<'catalogEntry'>
  >;
  beforeAll(async () => {
    fixture = await releaseFixture(modules);
    await selectCharacterAuthority(fixture.t, 'sheet');
    await installPartyRelease(fixture.t, {
      artifactPath: partyArtifactPath,
      number: 1,
      activate: true,
    });
    const [ordinary, elsewhere] = await fixture.t.run(async (ctx) => [
      await ctx.db.insert('campaign', {
        name: 'Ordinary',
        description: '',
        organizationId: 'org',
        ownerId: 'test|owner',
      }),
      await ctx.db.insert('campaign', {
        name: 'Elsewhere',
        description: '',
        organizationId: 'org',
        ownerId: 'test|owner',
      }),
    ]);
    const create = (name: string) =>
      fixture.owner.mutation(api.characterSheet.create, {
        organizationId: 'org',
        campaignId: ordinary,
        name,
        kind: 'pc',
        operationId: `create-${name}`,
      });
    const characterId = await create('Chooser');
    const otherId = await create('Other');
    scope = { organizationId: 'org', campaignId: ordinary, characterId };
    await fixture.t.run(async (ctx) => {
      const original = await ctx.db
        .query('catalogEntry')
        .withIndex('by_scope_and_detail_kind', (q) =>
          q.eq('scope', 'global').eq('detail.kind', 'feat'),
        )
        .first();
      if (!original) throw new Error('No released feat');
      const { _id, _creationTime, ...body } = original;
      seeded.original = _id;
      // A customized feat: the campaign's preferred copy.
      seeded.copy = await ctx.db.insert('catalogEntry', {
        ...body,
        name: `${body.name}, customized`,
        scope: 'campaign',
        campaignId: ordinary,
        copiedFrom: _id,
        campaignPreference: true,
      });
      seeded.campaignFeat = await ctx.db.insert(
        'catalogEntry',
        homebrew(
          'Campaign Feat',
          { kind: 'feat' },
          { scope: 'campaign', campaignId: ordinary },
        ),
      );
      // The Character's own Trait grants the customized Feat's original:
      // the sheet's rows name the preferred copy in its place.
      seeded.ownTrait = await ctx.db.insert('catalogEntry', {
        ...homebrew(
          'Own Trait',
          { kind: 'trait' },
          { scope: 'character', characterId },
        ),
        grants: [{ catalogEntryId: seeded.original }],
      });
      const spell = (name: string) =>
        homebrew(
          name,
          { kind: 'spell', levels: { wizard: 1 }, school: 'evocation' },
          { scope: 'character', characterId, browseOnly: true },
        );
      seeded.grantedSpell = await ctx.db.insert(
        'catalogEntry',
        spell('Granted Spell'),
      );
      seeded.ungrantedSpell = await ctx.db.insert(
        'catalogEntry',
        spell('Ungranted Spell'),
      );
      seeded.browseOnlyFeature = await ctx.db.insert('catalogEntry', {
        ...homebrew(
          'Browse Feature',
          {
            kind: 'classFeature',
            spellcasting: {
              optionKind: 'domain',
              extraSlot: 'domain',
              grantedSpells: {
                style: 'slot',
                spells: [
                  { spellLevel: 1, catalogEntryId: seeded.grantedSpell },
                ],
              },
            },
          },
          { scope: 'character', characterId, browseOnly: true },
        ),
        // A browse-only row the list reads as stored: its grant keeps the
        // original.
        grants: [{ catalogEntryId: seeded.original }],
      });
      seeded.elsewhereFeat = await ctx.db.insert(
        'catalogEntry',
        homebrew(
          'Elsewhere Feat',
          { kind: 'feat' },
          { scope: 'campaign', campaignId: elsewhere },
        ),
      );
      seeded.otherCharacterTrait = await ctx.db.insert(
        'catalogEntry',
        homebrew(
          'Other Trait',
          { kind: 'trait' },
          { scope: 'character', characterId: otherId },
        ),
      );
    });
  }, slow);

  test('for every kind the per-kind read equals the list of that kind, whole rows; with the Spells the kinds make up the list', async () => {
    const counts = await expectKindsEqualList(fixture.owner, scope);
    // The release's rows with the seeded ones: a customized feat in place of
    // its original and a campaign feat, the Character's own trait and its
    // browse-only feature (and the Spell it grants, among the Spells).
    // abyssal-blo-row: + the Abyssal Bloodrager Bloodline's four powers from
    // 8th level, which its option-power row reaches (97 -> 101).
    expect(counts).toEqual({
      class: 3,
      classFeature: 101,
      feat: 20,
      item: 10,
      race: 2,
      racialTrait: 11,
      trait: 4,
    });
    const list = await listOf(fixture.owner, scope);
    const ids = new Set(list.definitions.map((row) => row._id));
    // The preferred copy stands in for its original; the Character's own,
    // its browse-only feature and the Spell it grants are listed.
    expect(ids.has(seeded.copy)).toBe(true);
    expect(ids.has(seeded.original)).toBe(false);
    for (const id of [
      seeded.campaignFeat,
      seeded.ownTrait,
      seeded.browseOnlyFeature,
      seeded.grantedSpell,
    ])
      expect(ids.has(id)).toBe(true);
    expect(ids.has(seeded.ungrantedSpell)).toBe(false);
    // The sheet's own rows name the preferred copy for the original; its
    // browse-only rows are read as stored.
    const grantsOf = (id: string) =>
      list.definitions.find((row) => row._id === id)?.grants;
    expect(grantsOf(seeded.ownTrait)).toEqual([
      { catalogEntryId: seeded.copy },
    ]);
    expect(grantsOf(seeded.browseOnlyFeature)).toEqual([
      { catalogEntryId: seeded.original },
    ]);
  }, slow);

  test("the read by ID equals the list among a class's feature IDs and among a mixed set", async () => {
    const list = await listOf(fixture.owner, scope);
    const classes = list.definitions.flatMap((row) =>
      row.detail.kind === 'class' && 'featuresByLevel' in row.detail
        ? [row.detail.featuresByLevel.map((row) => row.catalogEntryId)]
        : [],
    );
    expect(classes.map((features) => features.length)).toEqual([35, 33, 17]);
    for (const features of classes)
      expect(
        await expectIdsEqualList(fixture.owner, scope, features),
      ).toEqual([]);
    const spellGlobal = await fixture.t.run(async (ctx) =>
      ctx.db
        .query('catalogEntry')
        .withIndex('by_scope_and_detail_kind', (q) =>
          q.eq('scope', 'global').eq('detail.kind', 'spell'),
        )
        .first(),
    );
    const missing = await expectIdsEqualList(fixture.owner, scope, [
      seeded.copy,
      seeded.original,
      seeded.campaignFeat,
      seeded.ownTrait,
      seeded.browseOnlyFeature,
      seeded.grantedSpell,
      seeded.ungrantedSpell,
      spellGlobal?._id ?? 'no-spell',
      'not-an-id',
      ...(classes[0]?.slice(0, 3) ?? []),
    ]);
    // The customized feat's original is answered as stored, beside its copy.
    expect(sortedIds(missing)).toEqual(
      sortedIds([
        seeded.ungrantedSpell,
        spellGlobal?._id ?? 'no-spell',
        'not-an-id',
      ]),
    );
  }, slow);

  test("another campaign's homebrew and another Character's own definition, asked by ID, are missing and never read out; a caller without access is refused as the sheet read refuses", async () => {
    const answer = await fixture.owner.query(api.catalogChoices.byIds, {
      ...scope,
      ids: [seeded.elsewhereFeat, seeded.otherCharacterTrait, seeded.ownTrait],
    });
    expect(answer?.definitions.map((row) => row._id)).toEqual([
      seeded.ownTrait,
    ]);
    expect(sortedIds(answer?.missingIds ?? [])).toEqual(
      sortedIds([seeded.elsewhereFeat, seeded.otherCharacterTrait]),
    );
    // Neither appears in any kind's read either.
    for (const kind of ['feat', 'trait'] as const) {
      const ids = (
        await fixture.owner.query(api.catalogChoices.byKind, { ...scope, kind })
      )?.definitions.map((row) => row._id);
      expect(ids).not.toContain(seeded.elsewhereFeat);
      expect(ids).not.toContain(seeded.otherCharacterTrait);
    }
    for (const outsiderScope of [
      { characterId: scope.characterId },
      scope,
    ]) {
      const refusal = await fixture.outsider
        .query(api.characterSheet.read, outsiderScope)
        .then(
          () => 'read',
          (error: unknown) => (error as Error).message,
        );
      expect(refusal).not.toBe('read');
      await expect(
        fixture.outsider.query(api.catalogChoices.byKind, {
          ...outsiderScope,
          kind: 'feat',
        }),
      ).rejects.toThrow(refusal);
      await expect(
        fixture.outsider.query(api.catalogChoices.byIds, {
          ...outsiderScope,
          ids: [seeded.ownTrait],
        }),
      ).rejects.toThrow(refusal);
      // Access comes first: past the ID cap, or for Spells, the outsider
      // still gets the sheet read's refusal.
      await expect(
        fixture.outsider.query(api.catalogChoices.byIds, {
          ...outsiderScope,
          ids: Array.from({ length: 257 }, (_, index) => `id-${index}`),
        }),
      ).rejects.toThrow(refusal);
      await expect(
        fixture.outsider.query(api.catalogChoices.byKind, {
          ...outsiderScope,
          kind: 'spell',
        }),
      ).rejects.toThrow(refusal);
    }
  }, slow);

  test('beside its counted lookups a read takes the access check and the release boundary, and by kind its four sources and the retirement range', async () => {
    const kindRead = await measuredKind({ ...fixture, scope }, 'trait');
    const idRead = await fixture.owner.run(async (ctx) => {
      const before = await ctx.meta.getTransactionMetrics();
      const plan = { counted: 0 };
      await readIdChoices(
        ctx,
        { ...scope, ids: [seeded.ownTrait, seeded.original] },
        plan,
      );
      const after = await ctx.meta.getTransactionMetrics();
      return {
        indexRanges: after.databaseQueries.used - before.databaseQueries.used,
        planned: plan.counted,
      };
    });
    // In this ordinary release; the fixture's control checks take four
    // more (`uncountedRanges`, 18 by kind and 13 by ID), and a `byIds`
    // asking a browse-only Spell takes three more Spell scans. The lookup
    // budget leaves 48 ranges beside the counted lookups.
    expect({
      byKind: kindRead.indexRanges - kindRead.planned,
      byIds: idRead.indexRanges - idRead.planned,
    }).toEqual({ byKind: 14, byIds: 9 });
  }, slow);

  test('Spells refuse, naming the Spell browser; more than 256 IDs refuse, naming the count', async () => {
    await expect(
      fixture.owner.query(api.catalogChoices.byKind, {
        ...scope,
        kind: 'spell',
      }),
    ).rejects.toThrow(
      'Spells are not listed by kind: the Spell browser lists them',
    );
    const ids = Array.from({ length: 257 }, (_, index) => `id-${index}`);
    await expect(
      fixture.owner.query(api.catalogChoices.byIds, { ...scope, ids }),
    ).rejects.toThrow('Catalog choices by ID take at most 256 IDs (257 asked)');
    expect(
      (
        await fixture.owner.query(api.catalogChoices.byIds, {
          ...scope,
          ids: ids.slice(0, 256),
        })
      )?.missingIds.length,
    ).toBe(256);
  }, slow);

  test("a class feature another Character's Customize replaced, asked by ID, is answered as stored and by the campaign's preferred copy, which the switch write grants; nothing is missing", async () => {
    const classes = answered(
      await fixture.owner.query(api.catalogChoices.byKind, {
        ...scope,
        kind: 'class',
      }),
    );
    const target = classes.definitions.find(
      (row) =>
        row.scope === 'global' &&
        row.detail.kind === 'class' &&
        'featuresByLevel' in row.detail &&
        row.detail.featuresByLevel.length > 0,
    );
    if (
      target?.detail.kind !== 'class' ||
      !('featuresByLevel' in target.detail)
    )
      throw new Error('No released class with features');
    const featureIds = target.detail.featuresByLevel.map(
      (row) => row.catalogEntryId,
    );
    const [customizedId] = featureIds;
    if (!customizedId) throw new Error('No feature');
    const copyId = await fixture.t.run(async (ctx) => {
      const original = await ctx.db.get('catalogEntry', customizedId);
      if (!original) throw new Error('No feature');
      const { _id, _creationTime, ...body } = original;
      return await ctx.db.insert('catalogEntry', {
        ...body,
        name: `${body.name}, customized`,
        scope: 'campaign',
        campaignId: scope.campaignId,
        copiedFrom: _id,
        campaignPreference: true,
      });
    });
    const answer = answered(
      await fixture.owner.query(api.catalogChoices.byIds, {
        ...scope,
        ids: featureIds,
      }),
    );
    expect(answer.missingIds).toEqual([]);
    const ids = answer.definitions.map((row) => row._id);
    expect(ids).toContain(copyId);
    expect(ids).toContain(customizedId);
    expect('preferredCopies' in answer).toBe(false);
    // The same as the list among the asked IDs and the copies beside them.
    await expectIdsEqualList(fixture.owner, scope, featureIds);
    // The switch write's sheet load names the copy in the class's features
    // (`projectHeldCatalog`).
    const [projected] = projectHeldCatalog<Definition>([
      target,
      ...answer.definitions,
    ]);
    expect(
      projected?.detail.kind === 'class' &&
        'featuresByLevel' in projected.detail &&
        projected.detail.featuresByLevel.map((row) => row.catalogEntryId),
    ).toEqual(featureIds.map((id) => (id === customizedId ? copyId : id)));
  }, slow);
});

test('a retired (held) definition is returned and marked held by both reads, as the list lists it', async () => {
  const fixture = await releaseFixture(modules);
  const definitions = featRows(0, 5);
  // Feats 1 to 4 are held: four retirement rows.
  await selectRelease(fixture, [
    ...definitions,
    ...definitions.slice(1).map(releasedRetirement),
  ]);
  await expectKindsEqualList(fixture.owner, fixture.scope);
  const feats = await fixture.owner.query(api.catalogChoices.byKind, {
    ...fixture.scope,
    kind: 'feat',
  });
  const held = new Set<string>(feats?.heldDefinitionIds ?? []);
  expect(
    (feats?.definitions ?? []).flatMap((row) =>
      held.has(row._id) ? [row.ruleIdentity] : [],
    ),
  ).toEqual([featKey(1), featKey(2), featKey(3), featKey(4)]);
  const heldIds = [...held];
  const byIds = await fixture.owner.query(api.catalogChoices.byIds, {
    ...fixture.scope,
    ids: heldIds,
  });
  expect(sortedIds(byIds?.heldDefinitionIds ?? [])).toEqual(
    sortedIds(heldIds),
  );
  await expectIdsEqualList(fixture.owner, fixture.scope, heldIds);
}, slow);

/** The MVP release's definitions by kind (research/picker-read-bounded). */
const mvpCounts = {
  classFeature: 2_776,
  spell: 1_048,
  item: 893,
  racialTrait: 483,
  feat: 386,
  trait: 88,
  itemAbility: 20,
  class: 17,
  race: 8,
} as const;

/**
 * The party release's definition rows repeated, kind by kind, to `counts`:
 * each repetition a new key and name with the template's body, so its
 * references name the party release's own rows.
 */
function mvpSizedRows(counts: Record<string, number>) {
  const byKind = new Map<string, ReleaseRow[]>();
  for (const row of partyRows) {
    const payload: unknown = row.payload;
    const kind =
      isObject(payload) && isObject(payload.detail)
        ? String(payload.detail.kind)
        : '';
    byKind.set(kind, [...(byKind.get(kind) ?? []), row]);
  }
  return [...byKind].flatMap(([kind, templates]) => {
    const wanted = Math.max(counts[kind] ?? 0, templates.length);
    return Array.from({ length: wanted }, (_, index) => {
      const template = templates[index % templates.length];
      if (!template) throw new Error(`No ${kind} template`);
      if (index < templates.length) return template;
      const payload = template.payload as Record<string, unknown>;
      const key = `${template.key}-mvp-${padded(index)}`;
      return {
        ...template,
        key,
        payload: {
          ...payload,
          externalKey: key,
          upstreamKey: key,
          name: `${String(payload.name)} ${padded(index)}`,
        },
      } as ReleaseRow;
    });
  });
}

/**
 * One per-kind read, as the owner, with the index ranges and bytes it read
 * and the lookups it counted before it started them (`planned`).
 */
async function measuredKind(
  { owner, scope }: { owner: Viewer; scope: Scope },
  kind: Kind,
) {
  return owner.run(async (ctx) => {
    const before = await ctx.meta.getTransactionMetrics();
    const plan = { counted: 0 };
    const answer = await readKindChoices(ctx, { ...scope, kind }, plan);
    const after = await ctx.meta.getTransactionMetrics();
    return {
      definitions: answer?.definitions.length ?? 0,
      indexRanges: after.databaseQueries.used - before.databaseQueries.used,
      bytesRead: after.bytesRead.used - before.bytesRead.used,
      planned: plan.counted,
    };
  });
}

/**
 * A measured read of the party release's rows, from its definitions, index
 * ranges and plan: what the read decides. Its bytes, which the rows' content
 * decides, are asserted by their bound (`expectUnderBounds`).
 */
const readAs = ([definitions, indexRanges, planned]: [
  number,
  number,
  number,
]) => ({ definitions, indexRanges, planned });

/** `measured` without its bytes, compared with `readAs`. */
function withoutBytes(measured: Partial<Record<Kind, unknown>>) {
  return Object.fromEntries(
    Object.entries(measured).map(([kind, value]) => {
      const { definitions, indexRanges, planned } = value as {
        definitions: number;
        indexRanges: number;
        planned: number;
      };
      return [kind, { definitions, indexRanges, planned }];
    }),
  );
}

/** Every read of `measured` under 2,048 index ranges and 8 MiB. */
function expectUnderBounds(measured: Partial<Record<Kind, unknown>>) {
  for (const [kind, value] of Object.entries(measured)) {
    const { indexRanges, bytesRead } = value as {
      indexRanges: number;
      bytesRead: number;
    };
    expect(indexRanges, kind).toBeLessThan(2_048);
    expect(bytesRead, kind).toBeLessThan(8 * MiB);
  }
}

/**
 * The index ranges a per-kind read takes beside the lookups it counts: the
 * access check, the release boundary, the kind's four source ranges and the
 * retirement range.
 */
const uncountedRanges = 18;

/** `measured` read exactly its counted lookups and the uncounted ranges. */
function expectPlanned(measured: Record<string, unknown>) {
  for (const [kind, value] of Object.entries(measured)) {
    const { indexRanges, planned } = value as {
      indexRanges: number;
      planned: number;
    };
    expect(indexRanges - planned, kind).toBe(uncountedRanges);
  }
}

/**
 * A database whose every call counts how many of its promises are pending
 * together: the lookups a read has started and not yet settled.
 */
function countingDatabase<Database extends object>(database: Database) {
  let pending = 0;
  const counts = { peak: 0 };
  const wrap = <Target extends object>(target: Target): Target =>
    new Proxy(target, {
      get(object, property) {
        const value: unknown = Reflect.get(object, property);
        if (typeof value !== 'function') return value;
        return (...args: unknown[]) => {
          const result: unknown = value.apply(object, args);
          if (result instanceof Promise) {
            pending++;
            counts.peak = Math.max(counts.peak, pending);
            return result.finally(() => pending--);
          }
          return result && typeof result === 'object' ? wrap(result) : result;
        };
      },
    });
  return { database: wrap(database), counts };
}

/**
 * The most lookups `byKind`'s handler has pending together for `kind`, run
 * as the owner over a counting database.
 */
async function peakLookups({ owner, scope }: Fixture, kind: Kind) {
  // The registered function's handler, called with a counting database:
  // Convex's public transaction metrics give only totals, and only a
  // database the handler is handed sees how many lookups are pending at once.
  const { _handler: handler } = byKind as unknown as {
    _handler: (ctx: unknown, args: unknown) => Promise<unknown>;
  };
  return owner.run(async (ctx) => {
    const { database, counts } = countingDatabase(ctx.db);
    await handler({ ...ctx, db: database }, { ...scope, kind });
    return counts.peak;
  });
}

/** The MVP-sized release with `items` released Items, under Convex limits. */
async function mvpSizedWithItems(items: number) {
  const fixture = await releaseFixture(modules, { transactionLimits: true });
  await selectRelease(fixture, mvpSizedRows({ ...mvpCounts, item: items }));
  return fixture;
}

/** The bytes the selected release's boundary (control and release) reads. */
async function boundaryBytes({ t }: Fixture) {
  return t.run(async (ctx) => {
    const before = await ctx.meta.getTransactionMetrics();
    await readSelectedCatalogBoundary(ctx);
    const after = await ctx.meta.getTransactionMetrics();
    return after.bytesRead.used - before.bytesRead.used;
  });
}

/**
 * A released Feat customized for the fixture campaign (its preferred copy)
 * and a Trait of the Character's own granting the original.
 */
async function seedGrantedPreference({ t, campaignId, scope }: Fixture) {
  return t.run(async (ctx) => {
    const original = await ctx.db
      .query('catalogEntry')
      .withIndex('by_scope_and_detail_kind', (q) =>
        q.eq('scope', 'global').eq('detail.kind', 'feat'),
      )
      .first();
    if (!original) throw new Error('No released feat');
    const { _id, _creationTime, ...body } = original;
    const copy = await ctx.db.insert('catalogEntry', {
      ...body,
      name: `${body.name}, customized`,
      scope: 'campaign',
      campaignId,
      copiedFrom: _id,
      campaignPreference: true,
    });
    const ownTrait = await ctx.db.insert('catalogEntry', {
      ...homebrew(
        'Granting Trait',
        { kind: 'trait' },
        { scope: 'character', characterId: scope.characterId },
      ),
      grants: [{ catalogEntryId: _id }],
    });
    return { original: _id, copy, ownTrait };
  });
}

describe('on an MVP-sized release, under Convex limits', () => {
  let fixture: Fixture;
  let granted: Awaited<ReturnType<typeof seedGrantedPreference>>;
  beforeAll(async () => {
    fixture = await releaseFixture(modules, { transactionLimits: true });
    await selectRelease(fixture, mvpSizedRows(mvpCounts));
    granted = await seedGrantedPreference(fixture);
  }, slow);

  test("the read by ID equals the list among a class's feature IDs and among a mixed set", async () => {
    const list = await listOf(fixture.owner, fixture.scope);
    const features = list.definitions.flatMap((row) =>
      row.detail.kind === 'class' && 'featuresByLevel' in row.detail
        ? row.detail.featuresByLevel.map((feature) => feature.catalogEntryId)
        : [],
    );
    const ofKind = (kind: Kind, count: number) =>
      list.definitions
        .filter((row) => row.detail.kind === kind)
        .slice(0, count)
        .map((row) => row._id);
    expect(
      await expectIdsEqualList(fixture.owner, fixture.scope, [
        ...new Set(features),
      ].slice(0, 256)),
    ).toEqual([]);
    expect(
      await expectIdsEqualList(fixture.owner, fixture.scope, [
        granted.ownTrait,
        granted.copy,
        granted.original,
        ...ofKind('item', 40),
        ...ofKind('racialTrait', 40),
        ...ofKind('feat', 40),
        ...ofKind('class', 10),
        ...ofKind('race', 5),
      ]),
      // The original is answered as stored, beside its preferred copy.
    ).toEqual([]);
    expect(
      list.definitions.find((row) => row._id === granted.ownTrait)?.grants,
    ).toEqual([{ catalogEntryId: granted.copy }]);
  }, slow);

  test('every kind that fits equals the list; class features refuse, naming their count', async () => {
    const counts = await expectKindsEqualList(fixture.owner, fixture.scope, [
      'classFeature',
    ]);
    // The release's rows, the fixture campaign's and Character's seeds, and
    // the customized Feat (in its original's place) and the granting Trait.
    expect(counts).toEqual({
      archetype: 18,
      class: 39,
      feat: 422,
      item: 942,
      itemAbility: 11,
      race: 13,
      racialTrait: 502,
      spellEffect: 13,
      trait: 93,
    });
    await expect(
      fixture.owner.query(api.catalogChoices.byKind, {
        ...fixture.scope,
        kind: 'classFeature',
      }),
    ).rejects.toThrow(
      'Catalog choices of kind classFeature exceed the 1280 definition limit (at least 1506 stored)',
    );
  }, slow);

  test('each picker kind reads under 2,048 index ranges and 8 MiB', async () => {
    const measured: Partial<Record<Kind, unknown>> = {};
    for (const kind of kinds)
      if (kind !== 'classFeature')
        measured[kind] = await measuredKind(fixture, kind);
    // Definitions, index ranges and planned lookups exactly; bytes, which
    // the party release's rows decide, under 8 MiB. Items, the costliest,
    // use 44% of 2,048 index ranges (Convex allows 4,096) and read about
    // 1.5 MiB of 8 MiB (Convex allows 16 MiB).
    expect(withoutBytes(measured)).toEqual({
      archetype: readAs([18, 18, 0]),
      class: readAs([39, 120, 102]),
      condition: readAs([0, 18, 0]),
      feat: readAs([422, 404, 386]),
      item: readAs([942, 911, 893]),
      itemAbility: readAs([11, 18, 0]),
      manual: readAs([0, 18, 0]),
      race: readAs([13, 37, 19]),
      racialTrait: readAs([502, 503, 485]),
      spellEffect: readAs([13, 18, 0]),
      trait: readAs([93, 107, 89]),
    });
    expectPlanned(measured);
    expectUnderBounds(measured);
  }, slow);

  test("a kind's read does not grow with the other kinds: twice the items, the same feat read", async () => {
    const doubled = await releaseFixture(modules, { transactionLimits: true });
    await selectRelease(
      doubled,
      mvpSizedRows({ ...mvpCounts, item: 2 * mvpCounts.item }),
    );
    await seedGrantedPreference(doubled);
    // The doubled release holds 1,786 items: their read refuses.
    await expect(
      doubled.owner.query(api.catalogChoices.byKind, {
        ...doubled.scope,
        kind: 'item',
      }),
    ).rejects.toThrow(
      'Catalog choices of kind item exceed the 1280 definition limit (at least 1330 stored)',
    );
    // The feat read's index ranges are the same, and its bytes but for the
    // release document's, whose manifest lists one more batch's digests.
    const featRead = async (release: Fixture) => {
      const { definitions, indexRanges, bytesRead } = await measuredKind(
        release,
        'feat',
      );
      return {
        definitions,
        indexRanges,
        bytesBesideRelease: bytesRead - (await boundaryBytes(release)),
      };
    };
    expect(await featRead(doubled)).toEqual(await featRead(fixture));
  }, slow);

  test('at the Item cap, 1,280 stored (1,231 released beside the fixture 49), the Item read stays under 2,048 index ranges and 8 MiB with at most 256 lookups pending together; one more Item refuses with the count', async () => {
    // The MVP release's full Item admission, 1,107, and the cap.
    const admitted = await mvpSizedWithItems(1_107);
    const atCap = await mvpSizedWithItems(1_231);
    // 61% of 2,048 index ranges and 2.1 MB of 8 MiB; Convex allows 1,000
    // concurrent IO operations.
    const measured = {
      admitted: await measuredKind(admitted, 'item'),
      atCap: await measuredKind(atCap, 'item'),
    };
    expect(measured).toEqual({
      admitted: {
        definitions: 1_156,
        indexRanges: 1_125,
        bytesRead: 1_960_821,
        planned: 1_107,
      },
      atCap: {
        definitions: 1_280,
        indexRanges: 1_249,
        bytesRead: 2_176_443,
        planned: 1_231,
      },
    });
    expectPlanned(measured);
    expect(await peakLookups(atCap, 'item')).toBe(256);
    const pastCap = await mvpSizedWithItems(1_232);
    await expect(
      pastCap.owner.query(api.catalogChoices.byKind, {
        ...pastCap.scope,
        kind: 'item',
      }),
    ).rejects.toThrow(
      'Catalog choices of kind item exceed the 1280 definition limit (1281 stored)',
    );
  }, slow);

  test('each kind with release rows at its cap reads under 2,048 index ranges and 8 MiB', async () => {
    // The fixture campaign's and Character's own rows of each kind beside
    // the released ones, which make up the rest of the cap.
    const caps = {
      class: { cap: 64, seeded: 22 },
      classFeature: { cap: 1_280, seeded: 225 },
      feat: { cap: 1_280, seeded: 36 },
      race: { cap: 256, seeded: 5 },
      racialTrait: { cap: 960, seeded: 19 },
      trait: { cap: 1_280, seeded: 4 },
    } as const;
    const measured: Partial<Record<Kind, unknown>> = {};
    for (const [kind, { cap, seeded }] of Object.entries(caps) as [
      keyof typeof caps,
      (typeof caps)[keyof typeof caps],
    ][]) {
      const release = await releaseFixture(modules, {
        transactionLimits: true,
      });
      await selectRelease(
        release,
        mvpSizedRows({ ...mvpCounts, [kind]: cap - seeded }),
      );
      measured[kind] = await measuredKind(release, kind);
    }
    // Definitions, index ranges and planned lookups exactly; bytes, which
    // the party release's rows decide, under 8 MiB. Traits are the tightest,
    // at 63% of 2,048 index ranges; Feats read the most, about 2.1 MB of
    // 8 MiB.
    expect(withoutBytes(measured)).toEqual({
      class: readAs([64, 145, 127]),
      classFeature: readAs([1_280, 1_091, 1_073]),
      feat: readAs([1_280, 1_262, 1_244]),
      race: readAs([256, 280, 262]),
      racialTrait: readAs([960, 961, 943]),
      trait: readAs([1_280, 1_294, 1_276]),
    });
    expectPlanned(measured);
    expectUnderBounds(measured);
  }, 600_000);
});

/**
 * Released Archetypes filling the Archetype cap (64) beside the fixture's
 * `seeded` ones, each naming one Class and `features` Class Features: with
 * `shared`, the same features for every Archetype (half replacing the
 * Class's, half added); without, its own features, all added.
 */
function archetypeRows({
  seeded,
  features,
  shared,
}: {
  seeded: number;
  features: number;
  shared: boolean;
}) {
  const feature = (key: string) =>
    releasedDefinition({
      key,
      name: `Choices ${key.slice(5)}`,
      detail: { kind: 'classFeature' },
      descriptionLength: 32,
    });
  const featureKeys = (archetype: number) =>
    Array.from({ length: features }, (_, index) =>
      shared
        ? `test/choices-feature-${padded(index)}`
        : `test/choices-feature-${padded(archetype)}-${padded(index)}`,
    );
  const replaced = shared ? featureKeys(0).slice(0, features / 2) : [];
  const choicesClass = releasedDefinition({
    key: 'test/choices-class',
    name: 'Choices Class',
    descriptionLength: 32,
    detail: {
      kind: 'class',
      tag: 'choices',
      classKind: 'base',
      hitDie: 8,
      bab: 'threeQuarters',
      saves: { fort: 'good', ref: 'poor', will: 'poor' },
      classSkills: [],
      skillRanksPerLevel: 2,
      featuresByLevel: replaced.map((externalKey, index) => ({
        classLevel: index + 1,
        externalKey,
      })),
    },
  });
  const archetypes = Array.from({ length: 64 - seeded }, (_, archetype) => {
    const keys = featureKeys(archetype);
    return releasedDefinition({
      key: `test/choices-archetype-${padded(archetype)}`,
      name: `Choices Archetype ${padded(archetype)}`,
      descriptionLength: 32,
      detail: {
        kind: 'archetype',
        classKeys: [choicesClass.key],
        replaces: replaced.map((externalKey, index) => ({
          classLevel: index + 1,
          externalKey,
          scope: 'whole',
        })),
        adds: keys
          .filter((key) => !replaced.includes(key))
          .map((externalKey, index) => ({
            classLevel: (index % 20) + 1,
            externalKey,
          })),
      },
    });
  });
  const featureRows = [
    ...new Set(archetypes.flatMap((_, archetype) => featureKeys(archetype))),
  ].map(feature);
  return [choicesClass, ...featureRows, ...archetypes];
}

/** A release of `rows` under Convex limits, with the fixture's seeds. */
async function releaseOf(
  rows: readonly ReleaseRow[],
  identities?: ReleaseRow[],
) {
  const fixture = await releaseFixture(modules, { transactionLimits: true });
  await selectRelease(fixture, rows, identities);
  return fixture;
}

/**
 * A per-kind read that refuses, as the owner: its refusal and the number of
 * documents it read before it.
 */
async function refusedKind({ owner, scope }: Fixture, kind: Kind) {
  return owner.run(async (ctx) => {
    const before = await ctx.meta.getTransactionMetrics();
    const refusal = await readKindChoices(ctx, { ...scope, kind }).then(
      () => 'served',
      (error: unknown) => (error instanceof Error ? error.message : ''),
    );
    const after = await ctx.meta.getTransactionMetrics();
    return {
      refusal,
      documentsRead: after.documentsRead.used - before.documentsRead.used,
    };
  });
}

/** The Archetypes and Class Features the fixture seeds. */
const seededArchetypes = 18;

describe('a read counts its lookups and bounds its retirement range', () => {
  test('by ID, an own Trait granting an asked global Feat with a preferred copy reads that copy once, as many lookups as it counts', async () => {
    const fixture = await releaseOf(featRows(0, 3));
    const granted = await seedGrantedPreference(fixture);
    const ids = [granted.ownTrait, granted.original];
    // The answer is the list's: the Trait naming the copy, and the copy
    // beside the original, which is answered as stored, so nothing is
    // missing.
    expect(
      await expectIdsEqualList(fixture.owner, fixture.scope, ids),
    ).toEqual([]);
    const measured = await fixture.owner.run(async (ctx) => {
      const before = await ctx.meta.getTransactionMetrics();
      const plan = { counted: 0 };
      const answer = answered(
        await readIdChoices(ctx, { ...fixture.scope, ids }, plan),
      );
      const after = await ctx.meta.getTransactionMetrics();
      return {
        grants: answer.definitions.map((row) => [row._id, row.grants ?? null]),
        indexRanges: after.databaseQueries.used - before.databaseQueries.used,
        planned: plan.counted,
      };
    });
    // Two gets, the copy once, the Feat's release row and its retirement;
    // beside them the access check and the release boundary (13).
    expect(measured).toEqual({
      grants: [
        [granted.ownTrait, [{ catalogEntryId: granted.copy }]],
        [granted.copy, null],
        [granted.original, null],
      ],
      indexRanges: 18,
      planned: 5,
    });
  }, slow);
  test("a kind stored far past its cap refuses with the kind's count after at most the cap and one row of each source, not with Convex's read limit", async () => {
    const fixture = await releaseOf(featRows(0, 3));
    // 8,500 stored global Items with 2,050-character descriptions: about
    // 19 MB, past Convex's 16 MiB read limit if a source took them all.
    for (let offset = 0; offset < 8_500; offset += 500)
      await fixture.t.run(async (ctx) => {
        for (let index = offset; index < offset + 500; index++)
          await ctx.db.insert('catalogEntry', {
            ...homebrew(
              `Far Item ${padded(index)}`,
              { kind: 'item', consumable: false },
              { scope: 'campaign', campaignId: fixture.campaignId },
            ),
            scope: 'global',
            campaignId: undefined,
            description: 'x'.repeat(2_050),
          });
      });
    // The global source came back full (1,281 rows), so the count is a
    // lower bound: those and the fixture's 49 seeded Items. The rows read
    // are those 1,330 and 6 of the access check and the release boundary.
    expect(await refusedKind(fixture, 'item')).toEqual({
      refusal:
        'Catalog choices of kind item exceed the 1280 definition limit (at least 1330 stored)',
      documentsRead: 1_336,
    });
  }, slow);

  test("the reviewers' Archetype shape at the cap reads each distinct reference once and is served", async () => {
    // 46 released Archetypes, each naming one Class and the same 24 Class
    // Features: 25 distinct references, each a target and its release row.
    const shape = await releaseOf(
      archetypeRows({ seeded: seededArchetypes, features: 24, shared: true }),
    );
    const measured = { archetype: await measuredKind(shape, 'archetype') };
    // 46 release rows, 25 targets and their 25 release rows: 96 counted.
    expect(measured).toEqual({
      archetype: {
        definitions: 64,
        indexRanges: 114,
        bytesRead: 142_760,
        planned: 96,
      },
    });
    expectPlanned(measured);
  }, slow);

  test('distinct references just under the lookup budget are served; one more each refuses with the count, by kind and by ID', async () => {
    // Each of 46 Archetypes names 21 Class Features of its own: 46 release
    // rows, the Class and its release row, and 966 targets with theirs.
    const under = await releaseOf(
      archetypeRows({
        seeded: seededArchetypes,
        features: 21,
        shared: false,
      }),
    );
    const measured = { archetype: await measuredKind(under, 'archetype') };
    expect(measured).toEqual({
      archetype: {
        definitions: 64,
        indexRanges: 1_998,
        bytesRead: 775_598,
        planned: 1_980,
      },
    });
    expectPlanned(measured);
    const over = await releaseOf(
      archetypeRows({
        seeded: seededArchetypes,
        features: 22,
        shared: false,
      }),
    );
    await expect(
      over.owner.query(api.catalogChoices.byKind, {
        ...over.scope,
        kind: 'archetype',
      }),
    ).rejects.toThrow(
      'Catalog choice lookups exceed the 2000-lookup limit (2072 counted)',
    );
    const released = await over.t.run(async (ctx) =>
      (
        await ctx.db
          .query('catalogEntry')
          .withIndex('by_scope_and_detail_kind', (q) =>
            q.eq('scope', 'global').eq('detail.kind', 'archetype'),
          )
          .take(64)
      ).map((row) => row._id),
    );
    await expect(
      over.owner.query(api.catalogChoices.byIds, {
        ...over.scope,
        ids: released,
      }),
    ).rejects.toThrow(
      'Catalog choice lookups exceed the 2000-lookup limit (2210 counted)',
    );
  }, slow);

  test(`${retirementRangeRows} retirements at the Item cap are read by their range, under 8 MiB`, async () => {
    const items = mvpSizedRows({ ...mvpCounts, item: 1_231 });
    const retired = featRows(0, retirementRangeRows, 2_048);
    const atBound = await releaseOf([
      ...items,
      ...retired.map(releasedRetirement),
    ]);
    const measured = { item: await measuredKind(atBound, 'item') };
    expect(measured).toEqual({
      item: {
        definitions: 1_280,
        indexRanges: 1_249,
        bytesRead: 4_865_613,
        planned: 1_231,
      },
    });
    expectPlanned(measured);
    expect(measured.item.bytesRead).toBeLessThan(8 * MiB);
  }, slow);

  test('past the bound a small kind reads each retirement by its key, and a held row is answered as the list answers it; the Item cap past the bound refuses with the count', async () => {
    const feats = featRows(0, 5);
    // Feats 1 to 4 held; unrelated retirements make one past the bound.
    const retired = [
      ...feats.slice(1),
      ...featRows(1_000, 1_000 + retirementRangeRows - 3, 2_048),
    ];
    const past = await releaseOf(
      [...feats, ...retired.map(releasedRetirement)],
      feats,
    );
    const measured = { feat: await measuredKind(past, 'feat') };
    expect(measured).toEqual({
      feat: {
        definitions: 41,
        indexRanges: 28,
        bytesRead: 2_709_330,
        planned: 10,
      },
    });
    expect(measured.feat.indexRanges - measured.feat.planned).toBe(
      uncountedRanges,
    );
    const list = await listOf(past.owner, past.scope);
    const answer = answered(
      await past.owner.query(api.catalogChoices.byKind, {
        ...past.scope,
        kind: 'feat',
      }),
    );
    const expected = list.definitions.filter(
      (row) => row.detail.kind === 'feat',
    );
    expect(sortedRows(answer.definitions)).toEqual(sortedRows(expected));
    expect(sortedIds(answer.heldDefinitionIds)).toEqual(
      heldAmong(list, expected),
    );
    expect(
      answer.definitions.flatMap((row) =>
        answer.heldDefinitionIds.includes(row._id) ? [row.ruleIdentity] : [],
      ),
    ).toEqual([featKey(1), featKey(2), featKey(3), featKey(4)]);
    const items = mvpSizedRows({ ...mvpCounts, item: 1_231 });
    const itemsPast = await releaseOf([
      ...items,
      ...featRows(0, retirementRangeRows + 1, 2_048).map(releasedRetirement),
    ]);
    await expect(
      itemsPast.owner.query(api.catalogChoices.byKind, {
        ...itemsPast.scope,
        kind: 'item',
      }),
    ).rejects.toThrow(
      'Catalog choice lookups exceed the 2000-lookup limit (2462 counted)',
    );
  }, 600_000);
});
