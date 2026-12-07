/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import { releaseFixture } from '../tests/catalog-release-fixture';
import {
  createPartyReleaseBuilder,
  type PartyReleaseBuild,
} from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { materializePinnedTree } from '../tests/catalog/pinned-sources';
import { importCatalog } from '../scripts/catalog/import';
import {
  createCatalogRelease,
  serializeCatalogRelease,
} from '../scripts/catalog/release';
import { reviewedCuration } from '../scripts/catalog/reviewed-curation-data';
import reviewedRemaps from '../scripts/catalog/reviewed-remaps.json';
import { reviewedAdmissionSchema } from '../src/lib/catalog/admission-schema';
import section15Registry from '../src/lib/catalog/data/section15-registry.json';
import { legalResources } from '../src/lib/catalog/legal-resources-data';
import {
  isObject,
  validateCatalogReleaseArtifact,
} from '../src/lib/catalog/release-schema';
import { catalogRuntimeCompatibility } from '../src/lib/catalog/runtime-compatibility';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

// option-power-rows (PRD #251, LA2): the Fire and Healing Domains give
// their powers from the reviewed map (scripts/catalog/reviewed-option-powers.json)
// through the import, admission and a Catalog Release of the committed party
// scope narrowed to the rows of characters 3 and 6, built from the pinned store and
// installed by the operator (tests/catalog/party-release-install.ts, which
// partySheets.integration.test.ts also uses).
// Every sheet below is built through the public functions a signed-in
// player's client calls, on that release. Characters by number only.

const modules = import.meta.glob('./**/*.ts');
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const slow = 120_000;
const cleric = 'pf1/SjFqQceVeVBzBwgn';
const domains = 'pf1/zrUJt7YpAJkf2NC6';
const fireDomain = 'pf1/KbcnBk7n4tctvnI9';
const healingDomain = 'pf1/lqCm6Fy7JVezprqU';
/** A domain the map does not list (character 6's), which gives no powers. */
const gloryDomain = 'pf1/RL0hOHIz4MnsVgv9';
const fireBolt = 'pf1/V57hEfKt1MroRI91';
const fireResistance = 'pf1/VFejQ7mOCxSp26xk';
const rebukeDeath = 'pf1/8iWGEKKdoKTHsDy5';
const healersBlessing = 'pf1/a7yviTyteK4X7A0c';
const powers = [fireBolt, fireResistance, rebukeDeath, healersBlessing];

// The release of 3's rows, built once and installed once.
let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>>;
let release: PartyReleaseBuild;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
let released: Map<string, Id<'catalogEntry'>>;
beforeAll(async () => {
  // 3's rows, and 6's for the Glory Domain the removal case edits to.
  builder = await createPartyReleaseBuilder(['3', '6']);
  release = await builder.build({ number: 1 });
  fixture = await releaseFixture(modules);
  await installPartyRelease(fixture.t, {
    artifactPath: release.artifactPath,
    number: 1,
    activate: true,
  });
  released = await releasedIds([
    cleric,
    domains,
    fireDomain,
    healingDomain,
    gloryDomain,
    ...powers,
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

/** A new character of `levels` Cleric levels, with the writes that name it. */
async function clericOf(levels: number, name: string) {
  const characterId = await fixture.create(name);
  const scope = {
    organizationId: 'org',
    campaignId: fixture.campaignId,
    characterId,
  };
  const read = async () => {
    const sheet = await fixture.owner.query(api.characterSheet.read, {
      characterId,
    });
    if (!sheet) throw new Error('No sheet');
    return sheet;
  };
  const levelOne = (await read()).entries.find(
    (row) => row.kind === 'classLevel',
  );
  if (!levelOne) throw new Error('No first class level');
  await fixture.owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: levelOne._id,
    classEntryId: idOf(cleric),
    operationId: 'level-1',
  });
  for (let level = 2; level <= levels; level++)
    await fixture.owner.mutation(api.characterSheet.addClassLevel, {
      ...scope,
      classEntryId: idOf(cleric),
      operationId: `level-${level}`,
    });
  const choose = (key: string) =>
    fixture.owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: idOf(key),
      operationId: `choose-${key}`,
    });
  const levelIds = async () =>
    (await read()).entries.flatMap((row) =>
      row.kind === 'classLevel' ? [row._id] : [],
    );
  return { scope, read, choose, levelIds };
}
type Sheet = Awaited<ReturnType<Awaited<ReturnType<typeof clericOf>>['read']>>;

/** A resolved row as "<how> <state>" (see `powerRows`). */
function shownRow({
  entry,
  counting,
  dormant,
  reason,
}: Sheet['calculated']['resolvedEntries'][number]) {
  const how = 'grantKey' in entry && entry.grantKey ? 'granted' : 'chosen';
  if (dormant) return `${how} dormant ${reason?.kind ?? ''}`;
  return `${how} ${entry.active && counting ? 'active' : 'inactive'}`;
}
/**
 * Each of the four powers' rows on the sheet, as "<how> <state>": `granted`
 * (a Grant) or `chosen`; `active` (active and counting), `dormant`
 * (dormant, with its reason) or `inactive`.
 */
function powerRows(sheet: Sheet) {
  const keyOf = new Map(
    sheet.catalogEntries.map((row) => [String(row._id), row.ruleIdentity]),
  );
  const rows: Record<string, string[]> = Object.fromEntries(
    powers.map((key) => [key, []]),
  );
  for (const row of sheet.calculated.resolvedEntries) {
    if (!('catalogEntryId' in row.entry)) continue;
    const key = keyOf.get(String(row.entry.catalogEntryId));
    if (!key || !(key in rows)) continue;
    rows[key]?.push(shownRow(row));
  }
  return rows;
}
const optionClassWarnings = (sheet: Sheet) =>
  sheet.calculated.warnings.filter(
    ({ check }) => check === 'optionClassUnresolved',
  );

describe('admission', () => {
  test('with Fire Resistance out of the scope, the Fire Domain is refused and the refusal names Fire Resistance', async () => {
    // A tree of the Fire Domain, Fire Bolt and the Cleric's Domains, without
    // Fire Resistance. The refusal names Fire Resistance, which only the Fire
    // Domain's `grants` reference gives: without it admission still refuses
    // the domain (as an unresolved imported reference), but does not name it.
    const tree = await materializePinnedTree(
      [
        'fire-domain.KbcnBk7n4tctvnI9',
        'fire-bolt.V57hEfKt1MroRI91',
        'domains.zrUJt7YpAJkf2NC6',
      ].map((name) => `pf1/packs/class-abilities/${name}.yaml`),
    );
    try {
      const artifact = await importCatalog({
        systemPath: tree.systemPath,
        contentPath: tree.contentPath,
        remaps: reviewedRemaps,
        curation: reviewedCuration,
        wholeCorpus: false,
      });
      await expect(
        createCatalogRelease({
          artifact,
          attribution: {
            registry:
              reviewedAdmissionSchema.shape.registry.parse(section15Registry),
          },
          legalResources,
          releaseNumber: 1,
          compatibility: catalogRuntimeCompatibility,
          inputValues: {
            remaps: reviewedRemaps,
            curation: reviewedCuration,
            localData: [],
            parsers: 'option-power-rows',
            sanitizers: 'option-power-rows',
            ruleResources: [],
            upstreamVerification: { status: 'unverified' },
          },
        }).then((built) =>
          validateCatalogReleaseArtifact(
            JSON.parse(serializeCatalogRelease(built)),
          ),
        ),
      ).rejects.toThrow(
        `{"externalKey":"${fireDomain}","reason":"Broken structure or reference: ${fireResistance}."}`,
      );
    } finally {
      await tree.dispose();
    }
  });
});

describe('the release', () => {
  test('holds each domain’s body with its powers by key and class level, and the Cleric’s Domains as its parent', () => {
    const body = (key: string) => {
      const payload = release.artifact.batches
        .flat()
        .find((row) => row.kind === 'definition' && row.key === key)?.payload;
      if (!isObject(payload) || !isObject(payload.detail))
        throw new Error(`The release has no body for ${key}`);
      return { grants: payload.grants, optionOf: payload.detail.optionOf };
    };
    expect([body(fireDomain), body(healingDomain)]).toEqual([
      {
        grants: [
          { externalKey: fireBolt, classLevel: 1 },
          { externalKey: fireResistance, classLevel: 6 },
        ],
        optionOf: [domains],
      },
      {
        grants: [
          { externalKey: rebukeDeath, classLevel: 1 },
          { externalKey: healersBlessing, classLevel: 6 },
        ],
        optionOf: [domains],
      },
    ]);
  });

  test('stores each domain’s grants with the powers’ stored ids and class levels, and its optionOf, as the sheet reads them', async () => {
    const { choose, read } = await clericOf(1, 'Release reader');
    await choose(fireDomain);
    await choose(healingDomain);
    const sheet = await read();
    const stored = (key: string) => {
      const definition = sheet.catalogEntries.find(
        (row) => row._id === idOf(key),
      );
      return {
        grants: definition?.grants,
        optionOf:
          definition?.detail.kind === 'classFeature'
            ? definition.detail.optionOf
            : undefined,
      };
    };
    expect([stored(fireDomain), stored(healingDomain)]).toEqual([
      {
        grants: [
          { catalogEntryId: idOf(fireBolt), classLevel: 1 },
          { catalogEntryId: idOf(fireResistance), classLevel: 6 },
        ],
        optionOf: [domains],
      },
      {
        grants: [
          { catalogEntryId: idOf(rebukeDeath), classLevel: 1 },
          { catalogEntryId: idOf(healersBlessing), classLevel: 6 },
        ],
        optionOf: [domains],
      },
    ]);
  });
});

describe('the sheet', () => {
  test(
    'a Cleric 8 who chooses the Fire and Healing Domains holds exactly the four powers, each one granted row, active, with no optionClassUnresolved warning',
    async () => {
      const { choose, read } = await clericOf(8, 'Cleric 8');
      const fire = await choose(fireDomain);
      const healing = await choose(healingDomain);
      const sheet = await read();
      // The Grants the two domain rows give: the four powers, and nothing else.
      const keyOf = new Map(
        sheet.catalogEntries.map((row) => [String(row._id), row.ruleIdentity]),
      );
      expect(
        sheet.calculated.resolvedEntries
          .flatMap(({ entry }) =>
            'grantKey' in entry &&
            (entry.grantKey?.source === fire ||
              entry.grantKey?.source === healing) &&
            'catalogEntryId' in entry
              ? [
                  `${entry.grantKey.source === fire ? 'Fire' : 'Healing'} ${entry.grantKey.classLevel} ${keyOf.get(String(entry.catalogEntryId))}`,
                ]
              : [],
          )
          .sort(),
      ).toEqual([
        `Fire 1 ${fireBolt}`,
        `Fire 6 ${fireResistance}`,
        `Healing 1 ${rebukeDeath}`,
        `Healing 6 ${healersBlessing}`,
      ]);
      expect(powerRows(sheet)).toEqual({
        [fireBolt]: ['granted active'],
        [fireResistance]: ['granted active'],
        [rebukeDeath]: ['granted active'],
        [healersBlessing]: ['granted active'],
      });
      expect(optionClassWarnings(sheet)).toEqual([]);
    },
    slow,
  );

  test(
    'a Cleric 5 who chooses both holds Fire Bolt and Rebuke Death, active, and neither level-6 power',
    async () => {
      const { choose, read } = await clericOf(5, 'Cleric 5');
      await choose(fireDomain);
      await choose(healingDomain);
      const sheet = await read();
      expect(powerRows(sheet)).toEqual({
        [fireBolt]: ['granted active'],
        [fireResistance]: [],
        [rebukeDeath]: ['granted active'],
        [healersBlessing]: [],
      });
      expect(optionClassWarnings(sheet)).toEqual([]);
    },
    slow,
  );

  test(
    'a Cleric 8 with notes on both level-6 powers, levelled down to Cleric 5: Fire Bolt and Rebuke Death stay active, the level-6 powers are dormant (sourceMissing)',
    async () => {
      const { scope, choose, read, levelIds } = await clericOf(8, 'Down to 5');
      const fire = await choose(fireDomain);
      const healing = await choose(healingDomain);
      for (const [source, entry] of [
        [fire, fireResistance],
        [healing, healersBlessing],
      ] as const)
        await fixture.owner.mutation(api.characterSheet.editGrantState, {
          ...scope,
          grantKey: { source, classLevel: 6, entry },
          state: { notes: 'Gained at 6th level' },
          operationId: `note-${entry}`,
        });
      for (const entryId of (await levelIds()).slice(5))
        await fixture.owner.mutation(api.characterSheet.deleteClassLevel, {
          ...scope,
          entryId,
          operationId: `lose-${entryId}`,
        });
      expect(await levelIds()).toHaveLength(5);
      const sheet = await read();
      expect(powerRows(sheet)).toEqual({
        [fireBolt]: ['granted active'],
        [fireResistance]: ['granted dormant sourceMissing'],
        [rebukeDeath]: ['granted active'],
        [healersBlessing]: ['granted dormant sourceMissing'],
      });
      expect(optionClassWarnings(sheet)).toEqual([]);
    },
    slow,
  );

  test(
    'removing the Fire Domain (its Selection edited to the Glory Domain) leaves no Fire power, and the Healing powers active',
    async () => {
      const { scope, choose, read } = await clericOf(8, 'No Fire');
      const fire = await choose(fireDomain);
      await choose(healingDomain);
      await fixture.owner.mutation(api.characterSheet.editSelection, {
        ...scope,
        entryId: fire,
        catalogEntryId: idOf(gloryDomain),
        operationId: 'fire-to-glory',
      });
      const sheet = await read();
      expect(powerRows(sheet)).toEqual({
        [fireBolt]: [],
        [fireResistance]: [],
        [rebukeDeath]: ['granted active'],
        [healersBlessing]: ['granted active'],
      });
      expect(optionClassWarnings(sheet)).toEqual([]);
    },
    slow,
  );

  test(
    'a Cleric 8 who chose Fire Bolt by hand before the Fire Domain shows both Fire Bolt rows, the chosen one and the granted one',
    async () => {
      const { choose, read } = await clericOf(8, 'Hand-picked');
      await choose(fireBolt);
      await choose(fireDomain);
      await choose(healingDomain);
      const sheet = await read();
      expect(powerRows(sheet)).toEqual({
        [fireBolt]: ['chosen active', 'granted active'],
        [fireResistance]: ['granted active'],
        [rebukeDeath]: ['granted active'],
        [healersBlessing]: ['granted active'],
      });
      expect(optionClassWarnings(sheet)).toEqual([]);
    },
    slow,
  );
});
