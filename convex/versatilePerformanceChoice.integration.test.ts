/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import type { FunctionArgs } from 'convex/server';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import { releaseFixture } from '../tests/catalog-release-fixture';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import {
  createPartyReleaseBuilder,
  type PartyReleaseBuild,
} from '../tests/catalog/party-sheet-release';
import { selectCharacterAuthority } from '../tests/character-authority';
import { pcgen716IdentityFiles } from '../tests/fixtures/pcgen-file-lists/identity-files';
import { promptPickRefusal } from '../src/lib/character-sheet-prompt-picks';
import { isObject } from '../src/lib/catalog/release-schema';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

// versatile-performance-choice (PRD #251; root's amendments 1 and 2 of
// 2026-12-08): the Bard's Versatile Performance (Core Rulebook p. 38) offers
// the nine types of Perform at Bard levels 2, 6, 10, 14 and 18, from the
// reviewed prompt map (scripts/catalog/reviewed-option-prompts.json) over the
// options the reviewed option selection emits from the pinned PCGen data. On
// a Catalog Release of the committed party scope narrowed to character 13's
// rows, built with --pcgen from the pinned store and installed by the
// operator, every sheet below is built in an ordinary campaign through the
// public functions; no screen offers the pick yet (the catalog-import page).
// The options and the prompt reach the party release only (the MVP release's
// build takes no PCGen owners). The pick is recorded; the skill substitution
// is not computed yet. Characters by number only.

const modules = import.meta.glob('./**/*.ts');
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const slow = 300_000;
const bard = 'pf1/6GjOjO6r3R06fLwE';
const versatilePerformance = 'pf1/HAqAsb5H56C6cZm3';
/** A Bard feature that is no type of Perform (Bardic Knowledge). */
const bardicKnowledge = 'pf1/Pb9pxYrx6tS87euP';
const list = 'Versatile Performance';
const option = (slug: string) =>
  `everythingpath/bard-versatile-performance-${slug}`;
/** Core Rulebook p. 38: the nine types of Perform, in the book's order. */
const options = [
  'act',
  'comedy',
  'dance',
  'keyboard-instruments',
  'oratory',
  'percussion-instruments',
  'sing',
  'string-instruments',
  'wind-instruments',
].map(option);
const [act = '', comedy = ''] = options;

let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>>;
let release: PartyReleaseBuild;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
let ordinary: Id<'campaign'>;
let released: Map<string, Id<'catalogEntry'>>;
beforeAll(async () => {
  builder = await createPartyReleaseBuilder(['13'], {
    pcgenFiles: pcgen716IdentityFiles,
  });
  release = await builder.build({ number: 1 });
  fixture = await releaseFixture(modules);
  await selectCharacterAuthority(fixture.t, 'sheet');
  await installPartyRelease(fixture.t, {
    artifactPath: release.artifactPath,
    number: 1,
    activate: true,
  });
  ordinary = await fixture.t.run((ctx) =>
    ctx.db.insert('campaign', {
      name: 'Ordinary',
      description: '',
      organizationId: 'org',
      ownerId: 'test|owner',
    }),
  );
  released = await releasedIds([
    bard,
    versatilePerformance,
    bardicKnowledge,
    ...options,
  ]);
}, slow);
afterAll(async () => {
  await builder?.dispose();
});

/** The stored global identity of each key (a read). */
async function releasedIds(keys: readonly string[]) {
  const found = await fixture.t.run(async (ctx) => {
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
  });
  return new Map(found);
}
function idOf(key: string) {
  const id = released.get(key);
  if (!id) throw new Error(`The release has no stored identity for ${key}.`);
  return id;
}

/**
 * A new Bard of `levels` levels in the ordinary campaign: Charisma 16 and,
 * at Bard 2, one rank of Perform at each of the first two levels.
 */
async function bardOf(levels: number, name: string) {
  const characterId = await fixture.owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId: ordinary,
    name,
    kind: 'pc',
    operationId: `create-${name}`,
  });
  const scope = { organizationId: 'org', campaignId: ordinary, characterId };
  const read = async () => {
    const sheet = await fixture.owner.query(api.characterSheet.read, {
      characterId,
    });
    if (!sheet) throw new Error('No sheet');
    return sheet;
  };
  await fixture.owner.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    scores: {
      strength: 10,
      dexterity: 14,
      constitution: 12,
      intelligence: 10,
      wisdom: 10,
      charisma: 16,
    },
    operationId: 'scores',
  });
  const levelOne = (await read()).entries.find(
    (row) => row.kind === 'classLevel',
  );
  if (!levelOne) throw new Error('No first class level');
  await fixture.owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: levelOne._id,
    classEntryId: idOf(bard),
    hpGained: 8,
    operationId: 'level-1',
  });
  for (let level = 2; level <= levels; level++)
    await fixture.owner.mutation(api.characterSheet.addClassLevel, {
      ...scope,
      classEntryId: idOf(bard),
      operationId: `level-${level}`,
    });
  const levelIds = (await read()).entries.flatMap((row) =>
    row.kind === 'classLevel' ? [row._id] : [],
  );
  for (const entryId of levelIds.slice(0, 2))
    await fixture.owner.mutation(api.characterSheet.editClassLevel, {
      ...scope,
      entryId,
      skillRanks: { 'skill.prf': 1 },
      operationId: `ranks-${entryId}`,
    });
  /** Versatile Performance's counting row on the sheet, if the Bard has it. */
  const feature = async () =>
    (await read()).calculated.resolvedEntries.find(
      ({ entry, counting }) =>
        counting &&
        'catalogEntryId' in entry &&
        entry.catalogEntryId === idOf(versatilePerformance),
    );
  /** The feature's prompt of `classLevel` (`list` unless named), as a Selection source. */
  const promptOf = async (classLevel: number, named = list) => {
    const row = await feature();
    if (!row) throw new Error('No Versatile Performance row');
    // Versatile Performance is the Bard's Grant at level 2.
    if (!('grantKey' in row.entry) || !row.entry.grantKey)
      throw new Error('Versatile Performance is not a Grant');
    const source = { kind: 'grant' as const, grantKey: row.entry.grantKey };
    return { kind: 'prompt' as const, source, list: named, classLevel };
  };
  /** Picks `key` at the feature's prompt of `classLevel` (`list` unless named). */
  const pick = async (
    key: string,
    classLevel: number,
    named = list,
  ): Promise<Id<'characterSheetEntry'>> =>
    fixture.owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: idOf(key),
      selectionSource: await promptOf(classLevel, named),
      operationId: `pick-${key}-${classLevel}-${named}-${Math.random()}`,
    });
  return { scope, read, feature, promptOf, pick };
}
type Sheet = Awaited<ReturnType<Awaited<ReturnType<typeof bardOf>>['read']>>;

/** The rows a Versatile Performance prompt recorded, by option key and level. */
function picks(sheet: Sheet) {
  const keyOf = new Map(
    sheet.catalogEntries.map((row) => [String(row._id), row.ruleIdentity]),
  );
  return sheet.entries.flatMap((row) => {
    const source = 'selectionSource' in row ? row.selectionSource : undefined;
    return source?.kind === 'prompt' &&
      source.list === list &&
      'catalogEntryId' in row
      ? [`${keyOf.get(String(row.catalogEntryId))} ${source.classLevel}`]
      : [];
  });
}
/** Each skill's total, as the sheet shows it. */
function skills(sheet: Sheet, keys: readonly ('skill.blf' | 'skill.dis' | 'skill.prf')[]) {
  return Object.fromEntries(
    keys.map((key) => [key, sheet.calculated.breakdowns[key]?.total]),
  );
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

describe('the release', () => {
  test('holds Versatile Performance with one pick of the nine types of Perform at Bard levels 2, 6, 10, 14 and 18, and each type with its book sentence', () => {
    const body = (key: string) => {
      const payload = release.artifact.batches
        .flat()
        .find((row) => row.kind === 'definition' && row.key === key)?.payload;
      if (!isObject(payload) || !isObject(payload.detail))
        throw new Error(`The release has no body for ${key}`);
      return payload;
    };
    expect(body(versatilePerformance).detail).toMatchObject({
      kind: 'classFeature',
      picksByLevel: [2, 6, 10, 14, 18].map((classLevel) => ({
        kind: 'pool',
        classLevel,
        list,
        count: 1,
        members: options,
      })),
    });
    const { description } = body(act);
    expect(typeof description === 'string' ? description : '').toMatch(
      /^Act \(Bluff, Disguise\)\. He can use his bonus in that skill in place of his bonus in associated skills\./,
    );
  });
});

describe('the prompt', () => {
  test(
    'a Bard 1 has no Versatile Performance and so no prompt; a Bard 2’s offers the nine types at level 2 and refuses level 1',
    async () => {
      const first = await bardOf(1, 'Bard 1');
      expect(await first.feature()).toBeUndefined();
      const second = await bardOf(2, 'Bard 2 prompt');
      const sheet = await second.read();
      const stored = sheet.catalogEntries.find(
        (row) => row._id === idOf(versatilePerformance),
      );
      const prompts =
        stored?.detail.kind === 'classFeature'
          ? (stored.detail.picksByLevel ?? [])
          : [];
      expect(
        prompts
          .filter(({ classLevel }) => classLevel <= 2)
          .map((prompt) => ({
            classLevel: prompt.classLevel,
            members:
              prompt.kind === 'pool'
                ? prompt.members.map(({ ruleIdentity }) => ruleIdentity)
                : [],
          })),
      ).toEqual([{ classLevel: 2, members: options }]);
      expect(await refusalOf(second.pick(act, 1))).toEqual(
        promptPickRefusal('undefinedLevel'),
      );
    },
    slow,
  );

  test(
    'a Bard 2 picks Act at level 2: recorded on the feature, counting; an option outside the pool and a list the feature lacks are refused',
    async () => {
      const { read, pick } = await bardOf(2, 'Bard 2 Act');
      const before = (await read()).entries;
      expect(await refusalOf(pick(bardicKnowledge, 2))).toEqual(
        promptPickRefusal('outsidePool'),
      );
      expect(await refusalOf(pick(act, 2, 'Act'))).toEqual(
        promptPickRefusal('undefinedList'),
      );
      expect((await read()).entries).toEqual(before);
      const picked = await pick(act, 2);
      const sheet = await read();
      expect(picks(sheet)).toEqual([`${act} 2`]);
      expect(
        sheet.calculated.resolvedEntries.find(
          ({ storedEntryId }) => storedEntryId === picked,
        ),
      ).toMatchObject({ counting: true, dormant: false });
    },
    slow,
  );

  test(
    'versatile-performance-skills: with Act picked, Bluff, Disguise and Perform read +3, +3 and +8, as without it (the substitution is not computed yet)',
    async () => {
      const { read, pick } = await bardOf(2, 'Bard 2 skills');
      const keys = ['skill.blf', 'skill.dis', 'skill.prf'] as const;
      const base = skills(await read(), keys);
      await pick(act, 2);
      expect(base).toEqual({ 'skill.blf': 3, 'skill.dis': 3, 'skill.prf': 8 });
      expect(skills(await read(), keys)).toEqual(base);
    },
    slow,
  );

  test(
    'the limit: a second pick at level 2 and a repeat of Act there are refused; the prompt’s count of one is enforced',
    async () => {
      const { read, pick } = await bardOf(2, 'Bard 2 count');
      await pick(act, 2);
      const after = (await read()).entries;
      expect(await refusalOf(pick(comedy, 2))).toEqual(
        promptPickRefusal('countReached'),
      );
      // The level's room is checked before the option's repeat.
      expect(await refusalOf(pick(act, 2))).toEqual(
        promptPickRefusal('countReached'),
      );
      expect(picks(await read())).toEqual([`${act} 2`]);
      expect((await read()).entries).toEqual(after);
    },
    slow,
  );

  test(
    'a Bard 6 with Act at level 2: Act again at level 6 is refused as already picked, and Comedy there is saved',
    async () => {
      const { read, pick } = await bardOf(6, 'Bard 6 repeat');
      await pick(act, 2);
      expect(await refusalOf(pick(act, 6))).toEqual(
        promptPickRefusal('alreadyPicked'),
      );
      await pick(comedy, 6);
      expect(picks(await read())).toEqual([`${act} 2`, `${comedy} 6`]);
    },
    slow,
  );

  test(
    'editSelection attaches a Bard 2’s existing Act Selection to the level-2 prompt, where it counts as the feature’s pick, refuses an option outside the pool, and changes the pick to Comedy in place: one Selection',
    async () => {
      const { scope, read, promptOf } = await bardOf(2, 'Bard 2 attach');
      const entryId = await fixture.owner.mutation(
        api.characterSheet.selectEntry,
        { ...scope, catalogEntryId: idOf(act), operationId: 'act-alone' },
      );
      expect(picks(await read())).toEqual([]);
      const edit = (
        changes: Pick<
          FunctionArgs<typeof api.characterSheet.editSelection>,
          'catalogEntryId' | 'selectionSource'
        >,
        operationId: string,
      ) =>
        fixture.owner.mutation(api.characterSheet.editSelection, {
          ...scope,
          entryId,
          ...changes,
          operationId,
        });
      const prompt = await promptOf(2);
      expect(
        await refusalOf(
          edit(
            { catalogEntryId: idOf(bardicKnowledge), selectionSource: prompt },
            'attach-outside',
          ),
        ),
      ).toEqual(promptPickRefusal('outsidePool'));
      await edit({ selectionSource: prompt }, 'attach');
      const attached = await read();
      expect(picks(attached)).toEqual([`${act} 2`]);
      expect(
        attached.calculated.resolvedEntries.find(
          ({ storedEntryId }) => storedEntryId === entryId,
        ),
      ).toMatchObject({ counting: true, dormant: false });
      await edit({ catalogEntryId: idOf(comedy) }, 'change');
      const changed = await read();
      expect(picks(changed)).toEqual([`${comedy} 2`]);
      const optionRows = changed.entries.filter(
        (row) =>
          'catalogEntryId' in row &&
          (row.catalogEntryId === idOf(act) ||
            row.catalogEntryId === idOf(comedy)),
      );
      expect(optionRows.map(({ _id }) => _id)).toEqual([entryId]);
    },
    slow,
  );

  test(
    'a Bard 6 picks Act at level 2 and Comedy at level 6',
    async () => {
      const { read, pick } = await bardOf(6, 'Bard 6');
      await pick(act, 2);
      await pick(comedy, 6);
      expect(picks(await read())).toEqual([`${act} 2`, `${comedy} 6`]);
    },
    slow,
  );
});
