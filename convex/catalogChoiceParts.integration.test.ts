/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { beforeAll, expect, test } from 'vitest';
import {
  expectKindsAreListRows,
  expectSourcesJoinWholeList,
  readChoicesBySources,
} from '../tests/catalog-choice-sources';
import {
  featKey,
  featRows,
  padded,
  releaseRows,
  releasedDefinition,
  releasedRetirement,
  selectRelease,
  spellKey,
  traitKey,
} from '../tests/catalog-limits-release';
import {
  releaseFixture,
  setMigrationAuthority,
} from '../tests/catalog-release-fixture';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { api } from './_generated/api';
import { planReleaseParts } from './catalogChoices';
import schema from './schema';

// release-choice-parts (PRD #251, LA7): the release's global choices read in
// bounded parts. One query that projected every global ran past Convex's
// one-second limit on release 19 (913 definitions before Spells), and it
// read the whole release, Spells included, at every sheet edit. The plan
// (`releaseParts`) cuts each kind's stored globals into windows of creation
// time; a part (`releasePart`) reads its window's rows and the release rows
// they need by key, so what it reads follows its window and not the
// release. A window ends at a stored row, so rows stored later (the next
// release's identities) change no part a sheet already holds. Joined with
// the Character's own choices and the campaign's, the
// parts are the whole list (convex/catalogChoiceStates.integration.test.ts
// holds that over the table of definition shapes). The synthetic release is
// tests/catalog-limits-release.ts's.

const modules = import.meta.glob('./**/*.ts');
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

/** Stored globals of one kind, created at `times`. */
const stored = (
  kind: Parameters<typeof planReleaseParts>[0][number]['detail']['kind'],
  times: readonly number[],
) => times.map((_creationTime) => ({ detail: { kind }, _creationTime }));
const range = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, index) => from + index);

test('the plan cuts each kind into windows of its planned rows that together hold every stored row once; base definitions are left out, and a kind the list does not hold refuses', () => {
  expect(planReleaseParts([])).toEqual([]);
  // 400 Feats are windows of 192, 192 and 16; 192 traits are one.
  expect(
    planReleaseParts([
      ...stored('base', [0]),
      ...stored('feat', range(1, 401)),
      ...stored('trait', range(401, 593)),
    ]),
  ).toEqual([
    { kind: 'feat', after: null, through: 192 },
    { kind: 'feat', after: 192, through: 384 },
    { kind: 'feat', after: 384, through: 400 },
    { kind: 'trait', after: null, through: 592 },
  ]);
  // A class or an archetype reads every feature it names: 8 to a window.
  expect(planReleaseParts(stored('class', range(0, 8)))).toEqual([
    { kind: 'class', after: null, through: 7 },
  ]);
  expect(planReleaseParts(stored('archetype', range(0, 9)))).toEqual([
    { kind: 'archetype', after: null, through: 7 },
    { kind: 'archetype', after: 7, through: 8 },
  ]);
  expect(() => planReleaseParts(stored('spell', [1]))).toThrow(
    'Catalog choices of kind spell are not listed',
  );
});

test('rows stored later extend or follow the last window and move no earlier one', () => {
  const windows = (count: number) =>
    planReleaseParts(stored('feat', range(1, count + 1)));
  const [first, second, last] = windows(400);
  // Eight more, as one batch of the next release's identities.
  expect(windows(408)).toEqual([first, second, { ...last, through: 408 }]);
  expect(windows(600)).toEqual([
    first,
    second,
    { kind: 'feat', after: 384, through: 576 },
    { kind: 'feat', after: 576, through: 600 },
  ]);
});

test('rows created together stay in one window; more of them than a part may read refuse, since that part could never answer', () => {
  // 300 Feats at one time: one window holds them all.
  expect(planReleaseParts(stored('feat', Array(300).fill(7)))).toEqual([
    { kind: 'feat', after: null, through: 7 },
  ]);
  // Four created with a window's 191st row join it; the next starts after.
  expect(
    planReleaseParts(
      stored('feat', [
        ...range(0, 190),
        190,
        190,
        190,
        190,
        ...range(191, 200),
      ]),
    ),
  ).toEqual([
    { kind: 'feat', after: null, through: 190 },
    { kind: 'feat', after: 190, through: 199 },
  ]);
  // A part reads at most twice its planned 192 rows.
  expect(planReleaseParts(stored('feat', Array(384).fill(7)))).toHaveLength(1);
  expect(() => planReleaseParts(stored('feat', Array(385).fill(7)))).toThrow(
    'Catalog choices of kind feat cannot be read in bounded parts',
  );
});

/** The scribe's recorded Spell that no release holds. */
const unreleasedSpell = 'test/limits-spell-unreleased';

/** A stored Feat's fields besides its name, identity and owner. */
const fields = {
  modifiers: [],
  sources: [],
  stacksWithItself: false,
  detail: { kind: 'feat' as const },
};

/**
 * A release of 450 Feats, 250 traits and 40 Spells that retires two more
 * Feats and one more Spell; eight further Feats are stored outside it, and
 * the campaign prefers its own copy of Feat 0. Stored before Spells: 460
 * Feats; after: 250 traits. Under sheet authority the owner also has two
 * Characters outside any campaign: one with a definition of its own and its
 * own copy of a retired Feat, and a scribe with 43 release-governed rows (a
 * recorded Spell for each of the release's 40 and for the one it retires,
 * each under a name of its own, one more no release holds, and its own copy
 * of the other retired Feat).
 */
async function createPartsFixture() {
  const fixture = await releaseFixture(modules);
  await setMigrationAuthority(fixture.t, 'sheet');
  const outsideId = await fixture.owner.mutation(api.characterSheet.create, {
    name: 'Outside',
    kind: 'pc',
    operationId: 'create-outside',
  });
  const scribeId = await fixture.owner.mutation(api.characterSheet.create, {
    name: 'Scribe',
    kind: 'pc',
    operationId: 'create-scribe',
  });
  const released = featRows(0, 450, 200);
  const held = featRows(450, 452, 200);
  const outside = featRows(452, 460, 200);
  const rest = releaseRows({
    feats: 0,
    traits: 250,
    spells: 40,
    descriptionLength: 200,
  });
  // Spell 40, the one the release retires.
  const heldSpell = releaseRows({
    feats: 0,
    traits: 0,
    spells: 41,
    descriptionLength: 200,
  }).slice(-1);
  await selectRelease(
    fixture,
    [...released, ...[...held, ...heldSpell].map(releasedRetirement), ...rest],
    [...released, ...held, ...outside, ...rest, ...heldSpell],
  );
  const copyId = await fixture.t.run(async (ctx) => {
    const globalOf = async (ruleIdentity: string) => {
      const row = await ctx.db
        .query('catalogEntry')
        .withIndex('by_scope_and_ruleIdentity', (q) =>
          q.eq('scope', 'global').eq('ruleIdentity', ruleIdentity),
        )
        .unique();
      if (!row) throw new Error(`Missing ${ruleIdentity}`);
      return row;
    };
    const owned = { scope: 'character' as const, characterId: outsideId };
    await ctx.db.insert('catalogEntry', {
      ...fields,
      ...owned,
      name: 'A Feat of its own',
      ruleIdentity: 'test/limits-own',
    });
    await ctx.db.insert('catalogEntry', {
      ...fields,
      ...owned,
      name: 'Limits Feat 0450, its own copy',
      ruleIdentity: featKey(450),
      copiedFrom: (await globalOf(featKey(450)))._id,
    });
    const recorded = { scope: 'character' as const, characterId: scribeId };
    const recordSpell = async (index: number, ruleIdentity: string) => {
      const { _id, _creationTime, ...spell } = await globalOf(spellKey(index));
      await ctx.db.insert('catalogEntry', {
        ...spell,
        ...recorded,
        ruleIdentity,
        importedSpell: true,
        name: `Recorded ${ruleIdentity}`,
      });
    };
    for (let index = 0; index <= 40; index += 1)
      await recordSpell(index, spellKey(index));
    await recordSpell(0, unreleasedSpell);
    await ctx.db.insert('catalogEntry', {
      ...fields,
      ...recorded,
      name: 'Limits Feat 0451, its own copy',
      ruleIdentity: featKey(451),
      copiedFrom: (await globalOf(featKey(451)))._id,
    });
    return ctx.db.insert('catalogEntry', {
      ...fields,
      name: 'Limits Feat 0000, campaign copy',
      ruleIdentity: featKey(0),
      scope: 'campaign',
      campaignId: fixture.campaignId,
      copiedFrom: (await globalOf(featKey(0)))._id,
      campaignPreference: true,
    });
  });
  const campaign = {
    campaignId: fixture.campaignId,
    organizationId: fixture.scope.organizationId,
  };
  return { ...fixture, campaign, copyId, outsideId, scribeId };
}

/** The tests below only read: one fixture serves them. */
let prepared: ReturnType<typeof createPartsFixture> | undefined;
const partsFixture = () => (prepared ??= createPartsFixture());

test('on a release of 450 Feats, 250 traits and 40 Spells the parts are five windows, each read from its own rows, and joined with the other sources they are the whole list', async () => {
  const fixture = await partsFixture();
  const { owner, scope, campaign, copyId } = fixture;
  // The whole list, as the sheet read it before the parts.
  const joined = await expectSourcesJoinWholeList(
    owner,
    scope,
    campaign.campaignId,
  );
  // 460 stored Feats in windows of 192, 192 and 76; 250 traits in 192 and
  // 58. Spells have their own browser and no part.
  expect(joined.plan.releaseNumber).toBe(1);
  expect(joined.plan.parts.map(({ kind }) => kind)).toEqual([
    'feat',
    'feat',
    'feat',
    'trait',
    'trait',
  ]);
  const [first, second, third, fourth, fifth] = joined.plan.parts;
  if (!first || !second || !third || !fourth || !fifth)
    throw new Error('Expected five parts');
  expect([first.after, fourth.after]).toEqual([null, null]);
  expect([second.after, third.after, fifth.after]).toEqual([
    first.through,
    second.through,
    fourth.through,
  ]);
  expect(joined.releaseNumbers).toEqual([1]);
  // The first window leaves out the original the campaign's copy replaces;
  // the third lists the two retired Feats as held and none of the eight
  // stored outside the release.
  expect(joined.parts.map((part) => part.definitions.length)).toEqual([
    191, 192, 68, 192, 58,
  ]);
  const part = (index: number) => {
    const answer = joined.parts[index];
    if (!answer) throw new Error(`Missing part ${index}`);
    return answer;
  };
  const identities = (index: number) =>
    part(index).definitions.map((row) => row.ruleIdentity);
  expect(identities(0)[0]).toBe(featKey(1));
  expect(identities(1)[0]).toBe(featKey(192));
  expect(identities(2).slice(-3)).toEqual([
    featKey(449),
    featKey(450),
    featKey(451),
  ]);
  expect(identities(4).at(-1)).toBe(traitKey(249));
  const heldIds = new Set<string>(part(2).heldDefinitionIds);
  expect(
    part(2).definitions.flatMap((row) =>
      heldIds.has(row._id) ? [row.ruleIdentity] : [],
    ),
  ).toEqual([featKey(450), featKey(451)]);
  expect(joined.parts.flatMap((answer) => answer.heldDefinitionIds)).toEqual(
    part(2).heldDefinitionIds,
  );
  // The campaign's rows come from its own read, which holds no global.
  expect(
    joined.campaign?.definitions.filter((row) => row.scope !== 'campaign'),
  ).toEqual([]);
  expect(joined.campaign?.definitions.some((row) => row._id === copyId)).toBe(
    true,
  );

  // A part reads its window: each stored row, its release row or its
  // retirement, the campaign's copy, the probe for retirements, the release
  // selection and the caller's access. The release holds 740 definition
  // rows; the whole list reads them all.
  const windows = [192, 192, 76, 192, 58];
  const reads = await owner.run(async (ctx) => {
    const measured = [];
    for (const window of joined.plan.parts) {
      const before = await ctx.meta.getTransactionMetrics();
      await ctx.runQuery(api.catalogChoices.releasePart, {
        ...campaign,
        part: window,
      });
      const after = await ctx.meta.getTransactionMetrics();
      measured.push(after.documentsRead.used - before.documentsRead.used);
    }
    const documentsRead = async (read: () => Promise<unknown>) => {
      const before = await ctx.meta.getTransactionMetrics();
      await read();
      const after = await ctx.meta.getTransactionMetrics();
      return after.documentsRead.used - before.documentsRead.used;
    };
    return {
      parts: measured,
      whole: await documentsRead(() =>
        ctx.runQuery(api.catalogChoices.forCampaign, campaign),
      ),
      onlyCampaign: await documentsRead(() =>
        ctx.runQuery(api.catalogChoices.forCampaign, {
          ...campaign,
          onlyCampaign: true,
        }),
      ),
      onlyOwn: await documentsRead(() =>
        ctx.runQuery(api.catalogChoices.forSheet, { ...scope, onlyOwn: true }),
      ),
    };
  });
  for (const [index, rows] of windows.entries())
    expect(reads.parts[index]).toBeLessThanOrEqual(2 * rows + 16);
  expect(reads.whole).toBeGreaterThan(460 + 250 + 740);
  // The campaign's own rows and the Character's read no release body and
  // no stored global: the campaign's copy and the three retirements, or the
  // Character's own rows, with the release selection and the caller's
  // access.
  expect(reads.onlyCampaign).toBeLessThan(24);
  const ownRows = await fixture.t.run(async (ctx) => {
    const rows = await ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId_and_browseOnly', (q) =>
        q.eq(
          'characterId',
          ctx.db.normalizeId('character', scope.characterId)!,
        ),
      )
      .collect();
    return rows.length;
  });
  expect(reads.onlyOwn).toBeLessThan(ownRows + 24);
}, 180_000);

test('for a Character outside a campaign the sources join to the whole list of one read: its own definitions, its copy of a retired Feat held, and every global as released', async () => {
  const { owner, outsideId } = await partsFixture();
  const outside = { characterId: outsideId };
  const whole = await owner.query(api.catalogChoices.forSheet, outside);
  if (!whole) throw new Error('Expected a sheet');
  const joined = await readChoicesBySources(owner, outside);
  expect(joined.isComplete).toBe(true);
  expect(joined.releaseNumbers).toEqual([1]);
  expect(joined.definitions).toEqual(whole.definitions);
  expect(joined.heldDefinitionIds).toEqual(whole.heldDefinitionIds);
  // No campaign replaces an original here: all 452 listed Feats (two held)
  // and the 250 traits.
  expect(joined.parts.map((part) => part.definitions.length)).toEqual([
    192, 192, 68, 192, 58,
  ]);
  const held = new Set<string>(joined.heldDefinitionIds);
  expect(
    joined.definitions.flatMap((row) =>
      held.has(row._id) ? [`${row.scope} ${row.ruleIdentity}`] : [],
    ),
  ).toEqual([
    `character ${featKey(450)}`,
    `global ${featKey(450)}`,
    `global ${featKey(451)}`,
  ]);
  expect(
    joined.definitions.some((row) => row.ruleIdentity === 'test/limits-own'),
  ).toBe(true);
  // A picker's kind is that kind's rows of the list: the Character's own
  // Feat and its held copy, then the globals in the parts' order.
  expect(await expectKindsAreListRows(owner, outside, joined)).toEqual(
    expect.arrayContaining(['feat', 'trait']),
  );
}, 180_000);

test("a Character's own choices past 32 release-governed rows are the whole list's own rows, read from each recorded Spell's release row by its key and the release's retirements by one range", async () => {
  const { t, owner, scribeId } = await partsFixture();
  const scribe = { characterId: scribeId };
  const whole = await owner.query(api.catalogChoices.forSheet, scribe);
  const own = await owner.query(api.catalogChoices.forSheet, {
    ...scribe,
    onlyOwn: true,
  });
  if (!whole || !own) throw new Error('Expected a sheet');
  // The whole list holds the release as two ranges and lists the
  // Character's own rows first.
  const ownIds = new Set<string>(own.definitions.map((row) => row._id));
  expect(own.definitions).toEqual(
    whole.definitions.slice(0, own.definitions.length),
  );
  expect(own.heldDefinitionIds).toEqual(
    whole.heldDefinitionIds.filter((id) => ownIds.has(id)),
  );
  // A recorded Spell reads as its release body, the retired one as its
  // last usable body, and the one no release holds as stored.
  const recorded = own.definitions.filter((row) => row.importedSpell);
  expect(recorded).toHaveLength(42);
  const nameOf = (ruleIdentity: string) =>
    recorded.find((row) => row.ruleIdentity === ruleIdentity)?.name;
  expect(nameOf(spellKey(0))).toBe('Limits Spell 0000');
  expect(nameOf(spellKey(39))).toBe('Limits Spell 0039');
  expect(nameOf(spellKey(40))).toBe('Limits Spell 0040');
  expect(nameOf(unreleasedSpell)).toBe(`Recorded ${unreleasedSpell}`);
  const held = new Set<string>(own.heldDefinitionIds);
  expect(
    own.definitions.flatMap((row) =>
      held.has(row._id) ? [row.ruleIdentity] : [],
    ),
  ).toEqual([spellKey(40), featKey(451)]);

  // What it reads: the Character's rows, the release row of each of the 40
  // released Spells, the three retirements, the release selection and the
  // caller's access. The release's 740 definition rows stay unread.
  const ownRows = await t.run(async (ctx) => {
    const rows = await ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId_and_browseOnly', (q) =>
        q.eq('characterId', scribeId),
      )
      .collect();
    return rows.length;
  });
  const used = await owner.run(async (ctx) => {
    const before = await ctx.meta.getTransactionMetrics();
    await ctx.runQuery(api.catalogChoices.forSheet, {
      ...scribe,
      onlyOwn: true,
    });
    const after = await ctx.meta.getTransactionMetrics();
    return {
      documentsRead: after.documentsRead.used - before.documentsRead.used,
      databaseQueries: after.databaseQueries.used - before.databaseQueries.used,
    };
  });
  expect(used.documentsRead).toBeGreaterThanOrEqual(ownRows + 40);
  expect(used.documentsRead).toBeLessThan(ownRows + 40 + 24);
  // One lookup for each recorded Spell's release row and one range for the
  // retirements: a lookup of each governed row's retirement as well would
  // be 43 more.
  expect(used.databaseQueries).toBeLessThan(41 + 43);
}, 180_000);

test('a window past twice its planned rows answers incomplete and decides nothing; one within it is read whole', async () => {
  const { owner, campaign } = await partsFixture();
  const { parts } = await owner.query(
    api.catalogChoices.releaseParts,
    campaign,
  );
  const [first, second, third] = parts;
  if (!first || !second || !third) throw new Error('Expected parts');
  // All 460 stored Feats: past 384.
  expect(
    await owner.query(api.catalogChoices.releasePart, {
      ...campaign,
      part: { kind: 'feat', after: null, through: third.through },
    }),
  ).toEqual({
    releaseNumber: 1,
    definitions: [],
    heldDefinitionIds: [],
    isComplete: false,
  });
  // Two planned windows as one: 384 rows, the most a part reads.
  const double = await owner.query(api.catalogChoices.releasePart, {
    ...campaign,
    part: { kind: 'feat', after: first.after, through: second.through },
  });
  expect(double.isComplete).toBe(true);
  expect(double.definitions).toHaveLength(383);
}, 180_000);

test("the release's parts are read by a campaign's members for its sheets and by any registered user for their own; neither read returns another campaign's rows", async () => {
  const { t, owner, outsider, campaign } = await partsFixture();
  const plan = await owner.query(api.catalogChoices.releaseParts, campaign);
  const [part] = plan.parts;
  if (!part) throw new Error('Expected parts');
  // No one signed in, and a caller with no account.
  const unregistered = t.withIdentity({ tokenIdentifier: 'test|nobody' });
  for (const reader of [t, unregistered]) {
    await expect(
      reader.query(api.catalogChoices.releaseParts, {}),
    ).rejects.toThrow('Authentication required');
    await expect(
      reader.query(api.catalogChoices.releasePart, { part }),
    ).rejects.toThrow('Authentication required');
  }
  // A campaign's parts and its own rows need its organization.
  const refusal = 'You do not have access to this org';
  await expect(
    outsider.query(api.catalogChoices.releaseParts, campaign),
  ).rejects.toThrow(refusal);
  await expect(
    outsider.query(api.catalogChoices.releasePart, { ...campaign, part }),
  ).rejects.toThrow(refusal);
  await expect(
    outsider.query(api.catalogChoices.forCampaign, {
      ...campaign,
      onlyCampaign: true,
    }),
  ).rejects.toThrow(refusal);
  await expect(
    owner.query(api.catalogChoices.releaseParts, { organizationId: 'org' }),
  ).rejects.toThrow('Campaign is required for an organization');
  // A registered user of another organization reads the release for their
  // own sheets: the same windows, the globals as released, and the original
  // the campaign replaced, never its copy.
  expect(await outsider.query(api.catalogChoices.releaseParts, {})).toEqual(
    plan,
  );
  const own = await outsider.query(api.catalogChoices.releasePart, { part });
  expect(own.isComplete).toBe(true);
  expect(own.definitions).toHaveLength(192);
  expect(own.definitions.filter((row) => row.scope !== 'global')).toEqual([]);
  expect(own.definitions[0]?.ruleIdentity).toBe(featKey(0));
}, 180_000);

// It stores a row in the fixture the tests above read: keep it after them.
test("a global stored after the plan was read, as the next release's identities are, changes no answer of that plan's parts; the plan that follows holds it in the kind's last window", async () => {
  const { t, owner, campaign } = await partsFixture();
  const readParts = async (
    plan: Awaited<ReturnType<typeof readChoicesBySources>>['plan'],
  ) => {
    const answers = [];
    for (const part of plan.parts)
      answers.push(
        await owner.query(api.catalogChoices.releasePart, {
          ...campaign,
          part,
        }),
      );
    return answers;
  };
  const plan = await owner.query(api.catalogChoices.releaseParts, campaign);
  const before = await readParts(plan);
  await t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      ...fields,
      scope: 'global',
      name: 'A Feat of the next release',
      ruleIdentity: 'test/limits-next',
    }),
  );
  expect(await readParts(plan)).toEqual(before);
  const next = await owner.query(api.catalogChoices.releaseParts, campaign);
  const [first, second, third, ...traits] = plan.parts;
  if (!third) throw new Error('Expected parts');
  expect(next.parts).toEqual([
    first,
    second,
    { ...third, through: expect.any(Number) },
    ...traits,
  ]);
  expect(next.parts[2]?.through).toBeGreaterThan(third.through);
  // The selected release does not hold the row, so no part offers it.
  expect(await readParts(next)).toEqual(before);
}, 180_000);

test('with no release selected every stored global is a choice, and one stored after the plan was read is in no window of that plan: its last window ends at the last row it listed', async () => {
  const { t, owner, campaignId, scope } = await releaseFixture(modules);
  await setMigrationAuthority(t, 'sheet');
  const campaign = { campaignId, organizationId: scope.organizationId };
  const store = (name: string) =>
    t.run((ctx) =>
      ctx.db.insert('catalogEntry', {
        ...fields,
        scope: 'global',
        name,
        ruleIdentity: `test/unreleased-${name}`,
      }),
    );
  const listed = async (
    plan: Awaited<ReturnType<typeof readChoicesBySources>>['plan'],
  ) => {
    const ids = [];
    for (const part of plan.parts) {
      const answer = await owner.query(api.catalogChoices.releasePart, {
        ...campaign,
        part,
      });
      expect(answer.isComplete).toBe(true);
      ids.push(...answer.definitions.map((row) => row._id));
    }
    return ids;
  };
  const stored = [await store('first'), await store('second')];
  const plan = await owner.query(api.catalogChoices.releaseParts, campaign);
  expect(plan.releaseNumber).toBeNull();
  const before = await listed(plan);
  expect(before).toEqual(expect.arrayContaining(stored));
  const later = await store('later');
  expect(await listed(plan)).toEqual(before);
  const next = await owner.query(api.catalogChoices.releaseParts, campaign);
  expect(next.parts).toHaveLength(plan.parts.length);
  const after = await listed(next);
  expect(after).toHaveLength(before.length + 1);
  expect(after).toContain(later);
  expect(after.filter((id) => id !== later)).toEqual(before);
}, 180_000);

test('a part counts a lookup for every row its definitions name: eight classes of 128 features each are read, and sixteen in one window refuse past the 2,000 a read may count', async () => {
  const fixture = await releaseFixture(modules);
  const { t, owner, campaignId, scope } = fixture;
  await setMigrationAuthority(t, 'sheet');
  const campaign = { campaignId, organizationId: scope.organizationId };
  const classKey = (index: number) => `test/limits-class-${padded(index)}`;
  const featureKey = (index: number, feature: number) =>
    `test/limits-feature-${padded(index)}-${padded(feature)}`;
  const classes = range(0, 16);
  const features = range(0, 128);
  const body = {
    classKind: 'base' as const,
    hitDie: 10,
    bab: 'full' as const,
    saves: {
      fort: 'good' as const,
      ref: 'poor' as const,
      will: 'poor' as const,
    },
    skillRanksPerLevel: 2,
    classSkills: [],
  };
  // The classes are released; their features are stored and not released,
  // so each is one lookup of its stored row.
  await selectRelease(
    fixture,
    classes.map((index) =>
      releasedDefinition({
        key: classKey(index),
        name: `Limits Class ${padded(index)}`,
        detail: {
          kind: 'class',
          ...body,
          tag: `limitsClass${padded(index)}`,
          featuresByLevel: features.map((feature) => ({
            classLevel: 1 + (feature % 20),
            externalKey: featureKey(index, feature),
          })),
        },
        descriptionLength: 16,
      }),
    ),
    [],
  );
  const global = {
    scope: 'global' as const,
    stacksWithItself: false,
    sources: [],
    modifiers: [],
  };
  for (const index of classes)
    await t.run(async (ctx) => {
      for (const feature of features)
        await ctx.db.insert('catalogEntry', {
          ...global,
          name: featureKey(index, feature),
          ruleIdentity: featureKey(index, feature),
          detail: { kind: 'classFeature' },
        });
      await ctx.db.insert('catalogEntry', {
        ...global,
        name: classKey(index),
        ruleIdentity: classKey(index),
        detail: {
          kind: 'class',
          ...body,
          featuresByLevel: [],
          picksByLevel: [],
        },
      });
    });
  const { parts } = await owner.query(
    api.catalogChoices.releaseParts,
    campaign,
  );
  const [first, second, ...rest] = parts.filter(
    (part) => part.kind === 'class',
  );
  if (!first || !second) throw new Error('Expected two class windows');
  expect(rest).toEqual([]);
  // Eight classes: their release rows, their preferred copies and 1,024
  // features.
  const eight = await owner.query(api.catalogChoices.releasePart, {
    ...campaign,
    part: first,
  });
  expect(eight.isComplete).toBe(true);
  expect(eight.definitions).toHaveLength(8);
  await expect(
    owner.query(api.catalogChoices.releasePart, {
      ...campaign,
      part: { kind: 'class', after: null, through: second.through },
    }),
  ).rejects.toThrow('Catalog choice lookups exceed the 2000-lookup limit');
}, 180_000);
