/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import { releaseFixture } from '../tests/catalog-release-fixture';
import {
  createPartyReleaseBuilder,
  type PartyReleaseBuild,
} from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import buildsJson from '../scripts/catalog/party/party-builds.json' with { type: 'json' };
import { parsePartyBuilds } from '../scripts/catalog/party/party-builds';
import { catalogReleaseLimits } from '../src/lib/catalog/release-limits';
import { isObject } from '../src/lib/catalog/release-schema';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

// party-sheets-saved (PRD #251, LA2 and LA7): characters 3, 13 and 10 of
// the party, whose every row the gate admits or a recorded exception
// covers, are created, built, changed and levelled through the public
// functions a signed-in player's client calls, on one Catalog Release of
// the committed party scope narrowed to their rows, built from the pinned
// store and installed by the operator as
// catalogReleaseScope.integration.test.ts installs one. Characters by
// number only. What the product does not do by design (docs) is asserted
// under `by design`.

const modules = import.meta.glob('./**/*.ts');
// A stopped clock: each document's creation time is in what the
// reconciliation reads. `candidateReadBytes` counts every `_creationTime` at
// 18 bytes (`candidateReadByteCount`, convex/lib/catalogCandidateDefinition.ts),
// and ids are fixed-length, so it is the
// same on every run and when other documents are inserted before these
// (catalogCandidateReadBytes.integration.test.ts).
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-06T00:00:00Z'));
});
afterAll(() => vi.useRealTimers());
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const slow = 120_000;
/** `actual` equals its literal expectation, named by `label`. */
function check(label: string, actual: unknown, literal: unknown) {
  expect(actual, label).toEqual(literal);
}

const builds = parsePartyBuilds(buildsJson);
const ids = ['3', '13', '10'] as const;
type CharacterId = (typeof ids)[number];

/**
 * Each build of the three in party-builds.json, as this file runs it: the
 * class and its levels now and next (the first test holds them to the
 * builds file).
 */
const plans = [
  { character: '3', className: 'Cleric', now: 8, next: 9 },
  { character: '13', className: 'Bard', now: 3, next: 4 },
  { character: '13', className: 'Bard', now: 4, next: 5 },
  { character: '10', className: 'Bloodrager', now: 4, next: 5 },
] as const satisfies readonly {
  character: CharacterId;
  className: string;
  now: number;
  next: number;
}[];
type Plan = (typeof plans)[number];

/** The Abyssal Bloodrager Bloodline, character 10's, and its six powers in level order (reviewed-option-powers.json). */
const abyssalBloodline = 'pf1/7D0gtn4Sf2kW3fQy';
const abyssalClaws = 'pf1/mqccrtNzx3ySqAMh';
const demonicBulk = 'pf1/j6zhUWW6CvRSfgdC';
/** Demon Resistances, the bloodrager's record, in pf1-content. */
const demonResistances = 'pf1-content/DQMvXOrYiCAM7iXE';
const abyssalPowers = [
  abyssalClaws,
  demonicBulk,
  demonResistances,
  'pf1/KjxrPdfhVvVHlY5r',
  'pf1/1NB0g29D60AeZlf7',
  'pf1/dx0d6aEaqBp3IJ2t',
];
const titleOf = ({ character, className, now, next }: Plan) =>
  `${character} (${className} ${now} → ${next})`;

function characterOf(id: CharacterId) {
  const found = builds.characters.find((row) => row.id === id);
  if (found?.kind !== 'character' || found.race.kind !== 'matched')
    throw new Error(`Character ${id} has no matched race.`);
  return { ...found, race: found.race };
}
type Group = keyof ReturnType<typeof characterOf>['keys'];
/** The matched keys a character's build names in one group, in its order. */
function keysOf(id: CharacterId, group: Group) {
  return (characterOf(id).keys[group] ?? []).flatMap((entry) =>
    entry.kind === 'matched' ? [entry.key] : [],
  );
}
/** Every matched key a character's build names, its race first. */
function allKeysOf(id: CharacterId) {
  const character = characterOf(id);
  return [
    character.race.key,
    ...Object.values(character.keys)
      .flat()
      .flatMap((entry) => (entry?.kind === 'matched' ? [entry.key] : [])),
  ];
}
const classKeyOf = (id: CharacterId) => keysOf(id, 'classes')[0] ?? '';
/** The keys steps 2 and 4a read back as rows: all but the class and 3's spells (gaps). */
const rowKeysOf = (id: CharacterId) =>
  allKeysOf(id)
    .filter((key) => key !== classKeyOf(id))
    .filter((key) => id !== '3' || !keysOf(id, 'spells').includes(key));

/**
 * Scores. No committed file gives a character's base scores; the committed
 * cases give the scores the resolver reads. Each character's sheet has them:
 * the party cases of tests/catalog/rule-values-d3.test.ts (`scores`: Con 14,
 * Int 16, Wis 12, Cha 18, the others 10), and, where a committed case names
 * the character with its own score, that score:
 * - 3: Wisdom 20, from tests/catalog/rule-values-domain-powers.test.ts,
 *   "character 3 (Cleric 8, Fire and Healing, Wisdom 20) shows Fire Bolt 8
 *   and Rebuke Death 8"; Charisma 22, from rule-values-d3.test.ts's paper
 *   case "3: Cleric 8, Charisma 22, Extra Channel; the paper writes 11",
 *   11 uses.
 * - 10: Constitution 12, from rule-values-d3.test.ts's "10: Bloodrager 4,
 *   Constitution 12", 11 rounds.
 * - 13: Charisma 18, from rule-values-d3.test.ts's "13: Bard 3, Charisma 18,
 *   Extra Performance" and "13: Bard 4, …", as the party cases.
 * The base scores are those the sheet needs for that: 3's released Aasimar
 * adds +2 Wisdom and +2 Charisma and its Headband of Alluring Charisma +2
 * adds +2 Charisma, so its base Wisdom is 18 and Charisma 18; a Human's +2
 * is left unchosen (no committed file chooses it). Steps 4a, 5 and 6 assert
 * the sheet's scores.
 */
const caseScores = {
  strength: 10,
  dexterity: 10,
  constitution: 14,
  intelligence: 16,
  wisdom: 12,
  charisma: 18,
};
const sheetScores: Record<CharacterId, Record<string, number>> = {
  '3': { ...caseScores, wisdom: 20, charisma: 22 },
  '13': caseScores,
  '10': { ...caseScores, constitution: 12 },
};
const baseScores: Record<CharacterId, Record<string, number>> = {
  '3': { ...sheetScores['3'], wisdom: 18, charisma: 18 },
  '13': sheetScores['13'],
  '10': sheetScores['10'],
};
/** The scores and modifiers the sheet reads, as literals. */
const abilitiesOf: Record<
  CharacterId,
  Record<string, { score: number; modifier: number }>
> = {
  '3': {
    strength: { score: 10, modifier: 0 },
    dexterity: { score: 10, modifier: 0 },
    constitution: { score: 14, modifier: 2 },
    intelligence: { score: 16, modifier: 3 },
    wisdom: { score: 20, modifier: 5 },
    charisma: { score: 22, modifier: 6 },
  },
  '13': {
    strength: { score: 10, modifier: 0 },
    dexterity: { score: 10, modifier: 0 },
    constitution: { score: 14, modifier: 2 },
    intelligence: { score: 16, modifier: 3 },
    wisdom: { score: 12, modifier: 1 },
    charisma: { score: 18, modifier: 4 },
  },
  '10': {
    strength: { score: 10, modifier: 0 },
    dexterity: { score: 10, modifier: 0 },
    constitution: { score: 12, modifier: 1 },
    intelligence: { score: 16, modifier: 3 },
    wisdom: { score: 12, modifier: 1 },
    charisma: { score: 18, modifier: 4 },
  },
};

/** 13 at Bard 4: committed for that build's now level and for 13's next from Bard 3. */
const bardFourMaxima = ['Bardic Performance 20 rounds'];
/**
 * The per-day maxima the committed cases give each build at its now level,
 * with the scores above, sorted as the sheet's list is (steps 4b and 5):
 * - 3: Channel Energy 11 (rule-values-d3.test.ts, "3: Cleric 8, Charisma
 *   22, Extra Channel"), Fire Bolt 8 and Rebuke Death 8
 *   (rule-values-domain-powers.test.ts, character 3's case), and the
 *   Aasimar's Daylight 1 (party-situation-records' drafted record,
 *   partySituationRecords.integration.test.ts).
 * - 13 at Bard 3: Bardic Performance 18 rounds (rule-values-d3.test.ts,
 *   "13: Bard 3, Charisma 18, Extra Performance").
 * - 13 at Bard 4: 20 rounds ("13 (Bard 4, Extra Performance)" and "13: Bard
 *   4, Charisma 18, Extra Performance").
 * - 10: Bloodrage 11 rounds ("10: Bloodrager 4, Constitution 12").
 * No committed case gives a build's numbers at its next level but 13's at
 * Bard 4 (20 rounds, step 6 of 13 at Bard 3).
 */
const committedMaxima: Record<string, readonly string[]> = {
  '3 (Cleric 8 → 9)': [
    'Channel Energy 11 uses',
    'Fire Bolt 8 uses',
    'Rebuke Death 8 uses',
    'Spell-Like Ability (Aasimar) 1 uses',
  ],
  '13 (Bard 3 → 4)': ['Bardic Performance 18 rounds'],
  '13 (Bard 4 → 5)': bardFourMaxima,
  '10 (Bloodrager 4 → 5)': ['Bloodrage 11 rounds'],
};

/**
 * Step 5's change: the build's first feat replaced, in its slot, by a feat
 * another of the three takes (a test edit, not a fact about the character).
 */
const changeOf: Record<CharacterId, { from: string; to: string }> = {
  // Glorious Heat for Combat Reflexes (10's).
  '3': { from: 'pf1-content/01MUL5N0meygR4Am', to: 'pf1/h9nHYLxXvIXBTmup' },
  // Arcane Armor Training for Combat Reflexes (10's).
  '13': { from: 'pf1/3v85ul6tGGBZbtBg', to: 'pf1/h9nHYLxXvIXBTmup' },
  // Power Attack for Selective Channeling (3's).
  '10': { from: 'pf1/FUW5mIXHNBBIQ1Sq', to: 'pf1/WnWRcte0jppClLpz' },
};

// The release, built once for all three characters and installed once.
let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>>;
let first: PartyReleaseBuild;
let second: PartyReleaseBuild;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
let measuring: Id<'catalogImpactRun'>;
beforeAll(async () => {
  builder = await createPartyReleaseBuilder(ids);
  first = await builder.build({ number: 1 });
  // Release 2 holds the same content, prepared and never activated: the
  // reconciliation runs that measure each sheet's use of the limits (LA7)
  // run on it.
  second = await builder.build({ number: 2, previous: first.artifactPath });
  fixture = await releaseFixture(modules);
  await installPartyRelease(fixture.t, {
    artifactPath: first.artifactPath,
    number: 1,
    activate: true,
  });
  await installPartyRelease(fixture.t, {
    artifactPath: second.artifactPath,
    number: 2,
    activate: false,
  });
  // One reconciliation run of release 2, discovered once and kept open:
  // every later sheet write marks its character for it, and its evaluation
  // reads the sheet as it is.
  measuring = await fixture.t.mutation(internal.catalogReleaseImpact.start, {
    releaseNumber: 2,
  });
  while (
    !(await fixture.t.mutation(internal.catalogReleaseImpact.discover, {
      runId: measuring,
    }))
  );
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
function idOf(released: Map<string, Id<'catalogEntry'>>, key: string) {
  const id = released.get(key);
  if (!id) throw new Error(`The release has no stored identity for ${key}.`);
  return id;
}

async function sheetOf(characterId: Id<'character'>) {
  const sheet = await fixture.owner.query(api.characterSheet.read, {
    characterId,
  });
  if (!sheet) throw new Error('No sheet');
  return sheet;
}
type Sheet = Awaited<ReturnType<typeof sheetOf>>;
/** The sheet's resolved rows by rule identity: each one's definition, state and label. */
function rowsByKey(sheet: Sheet) {
  const definitions = new Map(
    sheet.catalogEntries.map((row) => [String(row._id), row]),
  );
  const rows = new Map<
    string,
    {
      catalogEntryId: string;
      name: string;
      active: boolean;
      counting: boolean;
      granted: boolean;
      label: unknown;
    }[]
  >();
  for (const { entry, counting } of sheet.calculated.resolvedEntries) {
    if (!('catalogEntryId' in entry)) continue;
    const definition = definitions.get(String(entry.catalogEntryId));
    if (!definition) continue;
    const list = rows.get(definition.ruleIdentity) ?? [];
    list.push({
      catalogEntryId: definition._id,
      name: definition.name,
      active: entry.active,
      counting,
      granted: 'grantKey' in entry && Boolean(entry.grantKey),
      label: definition.verification,
    });
    rows.set(definition.ruleIdentity, list);
  }
  return rows;
}
/** Each per-day maximum as "<feature> <value> <unit>". */
const maximaOf = (sheet: Sheet) =>
  sheet.calculated.dailyMaxima
    .map(({ sources, value, unit }) => `${sources[0]?.name} ${value} ${unit}`)
    .sort();
/** Release 1's body of a key: its name and its label. */
function releasedBody(key: string) {
  const payload = first.artifact.batches
    .flat()
    .find((row) => row.kind === 'definition' && row.key === key)?.payload;
  if (!isObject(payload)) return undefined;
  return { name: payload.name, label: payload.verification };
}

/** Each row's name and label are those release 1's body gives its key. */
function expectAsReleased(
  key: string,
  rows: readonly { name: unknown; label: unknown }[],
) {
  const body = releasedBody(key);
  for (const row of rows) {
    expect(row.name, key).toBe(body?.name);
    expect(row.label, key).toEqual(body?.label);
  }
}
/** A row as step 4a's literals give it: name, state and label. */
const shown = (row: {
  name: string;
  active: boolean;
  counting: boolean;
  label: unknown;
}) =>
  `${row.name} | ${row.active && row.counting ? 'active' : 'inactive'} | ${JSON.stringify(row.label)}`;

/**
 * The release limits (src/lib/catalog/release-limits.ts, LA7), one line
 * each. The product returns these in the reconciliation's `usage` for each
 * build at its now and next level (`limitsOf`, literals in `expected`).
 * definitionRows, spellReferenceRows and the list count of
 * listedSpellReasons are the largest operand their guards compared, with the
 * key that first reached it (`recordLimitReach` keeps the maximum; a later,
 * smaller comparison does not lower it). keyedDependencies is every key
 * `readKeyedChanges` reached (`seen.size`); its guard compares that count as
 * each key is followed, list members read earlier included, so the total is
 * larger than the last comparison only when a Spell list's members are read
 * after it. keyedRelationships is every keyed edge kept (`edges.length`), a
 * list's member edges included, which the guard's `relationshipCount` does
 * not count, so it equals the guard's count unless a list read has members
 * (as for 3, whose list nodes have none) and is larger when one has:
 *
 * - sheetRows ("One Character Sheet's rows that release reconciliation
 *   reads"): `usage.sheetRows`.
 * - dependencies ("Distinct definitions and keys one sheet's reconciliation
 *   reaches"): `usage.definitions`; and `usage.keyedDependencies`, the keys
 *   `readKeyedChanges` reached, a list's members included, where its guard
 *   compares the count as it follows each key, not as it adds a list's
 *   members.
 * - relationships ("Distinct relationships (edges) among them, old and new
 *   counted once"): `usage.relationships`; and `usage.keyedRelationships`,
 *   every keyed edge `readKeyedChanges` kept, a list's member edges
 *   included, which its guard (convex/catalogReleaseImpact.ts,
 *   `relationshipCount`) does not count.
 * - definitionRows ("Candidate features, references, prompt members or
 *   Modifiers of one definition", and since option-power-rows an option's
 *   Grant rows): `usage.definitionRows`, the largest of one definition the
 *   evaluation's candidate reads compared
 *   (convex/lib/catalogCandidateDefinition.ts, `checkDefinitionRows`), with
 *   its rule identity. Over the limit the evaluation fails.
 * - candidateReadBytes: `usage.candidateReadBytes`, the evaluation's read
 *   budget for the sheet, its masters and their links (`recordCandidateRead`).
 *   Over the limit the evaluation fails.
 * - spellReferenceScan ("A Character's changed Spell references
 *   reconciliation checks for liveness"): `usage.spellReferenceScan`, the
 *   reference edges `readLiveSpellKeys` read. It never refuses: past it the
 *   Character's own key counts as changed.
 * - listedSpellReasons ("Changed Spells a list or a Character's browser
 *   names before standing for the rest"): `usage.listedSpellReasons`, the
 *   live Spells `readLiveSpellKeys` found and the most members of one list
 *   node `readKeyedChanges` compared, with its key. It never refuses: past
 *   it the Character's key, or the list's key, counts as changed.
 * - spellReferenceRows ("One Spell's browser rows or private definitions on
 *   one Character"): `usage.spellReferenceRows`, the most rows of one Spell
 *   `isLiveSpellReference` compared, with its key. Over the limit the
 *   evaluation fails.
 * "Under its limit" (`expectUnderLimits`): the evaluation's result for each
 * build at now and next is not `failed`, and each returned number, the
 * count of a `{ count, key }` and both of listedSpellReasons' counts, is
 * below its limit's value.
 *
 * Applied elsewhere too, and not covered by these numbers:
 * - definitionRows and candidateReadBytes also guard every ordinary read
 *   under a selected release (convex/lib/catalogReleaseBoundary.ts,
 *   convex/lib/releaseSpellBrowser.ts), each definition on its own budget;
 *   discovery (`keyedReleaseEdges`, `discoverDefinition`) applies
 *   definitionRows, once in `beforeAll` before any party sheet exists, its
 *   outcome not asserted; and the linked sheets of an affected result read
 *   on a second budget.
 * - spellCopies: convex/lib/releaseSpellBrowser.ts, `releaseSpellChange`,
 *   `readLegacySpellDefinitions` and `readLegacySpellCopies`, in
 *   `characterSheetSpells.browse` and `browserInfo`. Not returned by the
 *   product; not exercised here.
 *
 * Not per sheet (the case `limits of the release`):
 * - resourceRows: the resource rows one page of prepare discovery reads
 *   (`discoverResources`), whatever the sheet; a sheet reads only the
 *   casting tables of the release and its base (`readCastingResources`).
 *   Release 2 and release 1 each hold 6, one page.
 * - spellClassLists: one release Spell's class lists
 *   (`stageSpellMetadata`); the release's most is 25.
 * - identityLookupRows: stored definitions of a key without a global
 *   definition (`findStableDefinition`); the release has none.
 * - activationIdentityLength: the activation's operation id (`party-1`, 7).
 * - characterBatchRows: the Characters one operator impact batch takes.
 * - reverseSpellBatchRows: one page of reverse discovery reads the browser
 *   index references of one changed Spell (`discoverReverseSpells`).
 * - inspectionRows: the rows one operator inspection page takes.
 * - spellPageRows: one Spell browser request's rows, bounded by the page the
 *   request asks (`boundedBrowserPagination`).
 * - spellPageBytes: the metadata byte budget, fixed per filter request
 *   (`createSpellMetadataReadBudget`).
 */
const fieldsOf = (value: unknown) =>
  isObject(value) ? Object.values(value) : [];
/** The numbers the reconciliation of release 2 returns for one sheet, and its result. */
async function limitsOf(characterId: Id<'character'>) {
  const evaluation = await fixture.t.query(
    internal.catalogReleaseImpact.evaluate,
    { runId: measuring, characterId },
  );
  const usage = evaluation.usage;
  if (!usage) throw new Error(`No usage: ${JSON.stringify(evaluation.result)}`);
  return {
    evaluated: evaluation.result.kind,
    sheetRows: usage.sheetRows,
    definitions: usage.definitions,
    keyedDependencies: usage.keyedDependencies,
    relationships: usage.relationships,
    keyedRelationships: usage.keyedRelationships,
    definitionRows: usage.definitionRows,
    candidateReadBytes: usage.candidateReadBytes,
    spellReferenceScan: usage.spellReferenceScan,
    listedSpellReasons: usage.listedSpellReasons,
    spellReferenceRows: usage.spellReferenceRows,
  };
}
type Limits = Awaited<ReturnType<typeof limitsOf>>;
/** Each returned number, by its limit. */
const limitOf = {
  sheetRows: catalogReleaseLimits.sheetRows,
  definitions: catalogReleaseLimits.dependencies,
  keyedDependencies: catalogReleaseLimits.dependencies,
  relationships: catalogReleaseLimits.relationships,
  keyedRelationships: catalogReleaseLimits.relationships,
  definitionRows: catalogReleaseLimits.definitionRows,
  candidateReadBytes: catalogReleaseLimits.candidateReadBytes,
  spellReferenceScan: catalogReleaseLimits.spellReferenceScan,
  liveSpells: catalogReleaseLimits.listedSpellReasons,
  list: catalogReleaseLimits.listedSpellReasons,
  spellReferenceRows: catalogReleaseLimits.spellReferenceRows,
};
function expectUnderLimits(used: Limits) {
  // The reconciliation call was not refused.
  expect(used.evaluated).not.toBe('failed');
  const numbers: Record<keyof typeof limitOf, number> = {
    sheetRows: used.sheetRows,
    definitions: used.definitions,
    keyedDependencies: used.keyedDependencies,
    relationships: used.relationships,
    keyedRelationships: used.keyedRelationships,
    definitionRows: used.definitionRows.count,
    candidateReadBytes: used.candidateReadBytes,
    spellReferenceScan: used.spellReferenceScan,
    liveSpells: used.listedSpellReasons.liveSpells,
    list: used.listedSpellReasons.list.count,
    spellReferenceRows: used.spellReferenceRows.count,
  };
  for (const name of Object.keys(limitOf) as (keyof typeof limitOf)[])
    expect(numbers[name], name).toBeLessThan(limitOf[name]);
}

test('limits of the release [asserted]: the limits no one sheet uses, with the release’s numbers', async () => {
  const rows = (build: PartyReleaseBuild) => build.artifact.batches.flat();
  // resourceRows: release 2's resource rows and its base's, one discovery page each.
  expect(
    [second, first].map(
      (build) => rows(build).filter((row) => row.kind === 'resource').length,
    ),
  ).toEqual([6, 6]);
  // spellClassLists: the most class lists of one release Spell.
  const classLists = Math.max(
    ...rows(second).flatMap((row) =>
      row.kind === 'definition' &&
      isObject(row.payload) &&
      isObject(row.payload.detail) &&
      row.payload.detail.kind === 'spell'
        ? [fieldsOf(row.payload.detail.levels).length]
        : [],
    ),
  );
  check('spell class lists', classLists, 25);
  expect(classLists).toBeLessThan(catalogReleaseLimits.spellClassLists);
  // identityLookupRows: every release definition has its global definition.
  const keys = rows(second).flatMap((row) =>
    row.kind === 'definition' ? [row.key] : [],
  );
  const released = await releasedIds(keys);
  expect(keys.filter((key) => !released.has(key))).toEqual([]);
  // activationIdentityLength: the activation's operation id.
  expect('party-1'.length).toBeLessThan(
    catalogReleaseLimits.activationIdentityLength,
  );
});

test('the plans are the builds of 3, 13 and 10 in party-builds.json, and the release holds every key they name', async () => {
  for (const id of ids) {
    const character = characterOf(id);
    const levels =
      character.levels.kind === 'open'
        ? character.levels.builds
        : [character.levels.build];
    expect(
      levels.map(({ now, next }) => [
        now,
        next.kind === 'known' ? next.classes : next,
      ]),
    ).toEqual(
      plans
        .filter((plan) => plan.character === id)
        .map(({ className, now, next }) => [
          [{ class: className, level: now }],
          [{ class: className, level: next }],
        ]),
    );
    const released = await releasedIds(allKeysOf(id));
    expect(allKeysOf(id).filter((key) => !released.has(key))).toEqual([]);
  }
  // The narrowed scope never qualifies; the gates still write both artifacts.
  for (const build of [first, second])
    expect(build.message).toContain(
      'Scoped qualification FAILED for campaign-party-v1',
    );
});

for (const plan of plans) {
  const id = plan.character;
  const title = titleOf(plan);
  describe(title, () => {
    let characterId: Id<'character'>;
    let released: Map<string, Id<'catalogEntry'>>;
    let beforeChange: Sheet;
    let beforeLevel: Sheet;
    /** The class features step 2 chose by hand: neither the class nor a chosen domain or bloodline granted them. */
    let byHand: string[] = [];
    const write = () => ({
      organizationId: 'org',
      campaignId: fixture.campaignId,
      characterId,
    });

    test('step 1 [asserted]: creates the character with its race and its class at its now level', async () => {
      released = await releasedIds(allKeysOf(id));
      characterId = await fixture.create(`Character ${id} at ${plan.now}`);
      const classId = idOf(released, classKeyOf(id));
      await fixture.owner.mutation(api.characterSheet.selectRace, {
        ...write(),
        catalogEntryId: idOf(released, characterOf(id).race.key),
        operationId: 'race',
      });
      await fixture.owner.mutation(api.characterSheet.editBaseScores, {
        ...write(),
        scores: baseScores[id],
        operationId: 'scores',
      });
      const levelOne = (await sheetOf(characterId)).entries.find(
        (row) => row.kind === 'classLevel',
      );
      if (!levelOne) throw new Error('No first class level');
      await fixture.owner.mutation(api.characterSheet.editClassLevel, {
        ...write(),
        entryId: levelOne._id,
        classEntryId: classId,
        operationId: 'level-1',
      });
      for (let level = 2; level <= plan.now; level++)
        await fixture.owner.mutation(api.characterSheet.addClassLevel, {
          ...write(),
          classEntryId: classId,
          operationId: `level-${level}`,
        });
      const sheet = await sheetOf(characterId);
      expect(
        sheet.entries.flatMap((row) =>
          row.kind === 'classLevel' ? [row.state.classEntryId] : [],
        ),
      ).toEqual(Array.from({ length: plan.now }, () => classId));
      expect(
        sheet.entries.flatMap((row) =>
          row.kind === 'race' ? [[row.catalogEntryId, row.active]] : [],
        ),
      ).toEqual([[idOf(released, characterOf(id).race.key), true]]);
    });

    test('step 2 [asserted]: makes every choice the build names, each bound to its released definition', async () => {
      let sheet = await sheetOf(characterId);
      const slots = sheet.calculated.selectionRules.slots;
      check(
        `${title} slots`,
        slots.map((slot) => `${slot.id} ${slot.count}`),
        expectedOf(title).slots,
      );
      const positions = (wanted: (slot: (typeof slots)[number]) => boolean) =>
        slots.filter(wanted).flatMap((slot) =>
          Array.from({ length: slot.count }, (_, position) => ({
            slotId: slot.id,
            position,
          })),
        );
      // Feats fill the general slots in the build's order, then any other
      // feat slot (a Human's bonus feat); the builds don't say which feat
      // took which slot.
      const featPositions = [
        ...positions((slot) => slot.id === 'feat:general'),
        ...positions(
          (slot) => slot.kind === 'feat' && slot.id !== 'feat:general',
        ),
      ];
      const traitPositions = positions((slot) => slot.id === 'trait:general');
      for (const [group, at] of [
        ['feats', featPositions],
        ['traits', traitPositions],
      ] as const)
        for (const [index, key] of keysOf(id, group).entries()) {
          const position = at[index];
          if (!position) throw new Error(`No slot for ${key}`);
          await fixture.owner.mutation(api.characterSheet.fillSelectionSlot, {
            ...write(),
            ...position,
            catalogEntryId: idOf(released, key),
            operationId: `${group}-${key}`,
          });
        }
      // A domain or bloodline first, then each class feature it and the
      // class do not grant, then the gear.
      for (const group of [
        'bloodlinesAndDomains',
        'classFeatures',
        'equipment',
      ] as const) {
        const present = rowsByKey(await sheetOf(characterId));
        if (group === 'classFeatures')
          byHand = keysOf(id, group).filter((key) => !present.has(key));
        for (const key of keysOf(id, group))
          if (!present.has(key))
            await fixture.owner.mutation(api.characterSheet.selectEntry, {
              ...write(),
              catalogEntryId: idOf(released, key),
              operationId: `${group}-${key}`,
            });
      }
      if (id !== '3')
        for (const key of keysOf(id, 'spells'))
          await fixture.owner.mutation(api.characterSheetSpells.record, {
            ...write(),
            castingClassId: idOf(released, classKeyOf(id)),
            catalogEntryId: idOf(released, key),
            operationId: `spell-${key}`,
          });
      sheet = await sheetOf(characterId);
      // How each row the build names is on the sheet: chosen, or granted
      // by the class, a domain or the race, each bound to its released
      // definition.
      const rows = rowsByKey(sheet);
      check(
        `${title} how`,
        Object.fromEntries(
          rowKeysOf(id).map((key) => [
            key,
            (rows.get(key) ?? []).map((row) =>
              row.catalogEntryId !== released.get(key)
                ? 'unbound'
                : row.granted
                  ? 'granted'
                  : 'chosen',
            ),
          ]),
        ),
        expectedOf(title).how,
      );
      // Where each feat and trait was saved.
      const keyOf = new Map(
        sheet.catalogEntries.map((row) => [String(row._id), row.ruleIdentity]),
      );
      check(
        `${title} placed`,
        sheet.entries.flatMap((row) =>
          (row.kind === 'feat' || row.kind === 'trait') && row.selectionSlot
            ? [
                `${keyOf.get(String(row.catalogEntryId))} ${row.selectionSlot.id} ${row.selectionSlot.position}`,
              ]
            : [],
        ),
        expectedOf(title).placed,
      );
    });

    if (id === '10')
      test('step 2 [asserted]: choosing the Abyssal Bloodrager Bloodline grants the two bloodline powers the build names, Claws (1st) and Demonic Bulk (4th), each one active Grant, and none of its later powers at Bloodrager 4; none is chosen by hand', async () => {
        // option-power-rows: the reviewed map's Abyssal row (Claws at 1,
        // Demonic Bulk at 4, Demon Resistances at 8, Abyssal Bloodrage at
        // 12, Demonic Aura at 16, Demonic Immunities at 20).
        expect(byHand).toEqual([]);
        const rows = rowsByKey(await sheetOf(characterId));
        expect(
          Object.fromEntries(
            abyssalPowers.map((key) => [
              key,
              (rows.get(key) ?? []).map(
                (row) =>
                  `${row.granted ? 'granted' : 'chosen'} ${row.active && row.counting ? 'active' : 'inactive'}`,
              ),
            ]),
          ),
        ).toEqual({
          [abyssalClaws]: ['granted active'],
          [demonicBulk]: ['granted active'],
          [demonResistances]: [],
          'pf1/KjxrPdfhVvVHlY5r': [],
          'pf1/1NB0g29D60AeZlf7': [],
          'pf1/dx0d6aEaqBp3IJ2t': [],
        });
      });

    if (id === '3')
      test('step 2 [asserted]: choosing the Fire and Healing Domains grants the four domain powers the build names, Rebuke Death, Fire Bolt, Fire Resistance and Healer’s Blessing, each one active Grant; none is chosen by hand', async () => {
        // option-power-rows: the reviewed map's rows (Fire Bolt and Rebuke
        // Death at 1, Fire Resistance and Healer's Blessing at 6).
        expect(byHand).toEqual([]);
        const rows = rowsByKey(await sheetOf(characterId));
        expect(
          Object.fromEntries(
            [
              'pf1/8iWGEKKdoKTHsDy5',
              'pf1/V57hEfKt1MroRI91',
              'pf1/VFejQ7mOCxSp26xk',
              'pf1/a7yviTyteK4X7A0c',
            ].map((key) => [
              key,
              (rows.get(key) ?? []).map(
                (row) =>
                  `${row.granted ? 'granted' : 'chosen'} ${row.active && row.counting ? 'active' : 'inactive'}`,
              ),
            ]),
          ),
        ).toEqual({
          'pf1/8iWGEKKdoKTHsDy5': ['granted active'],
          'pf1/V57hEfKt1MroRI91': ['granted active'],
          'pf1/VFejQ7mOCxSp26xk': ['granted active'],
          'pf1/a7yviTyteK4X7A0c': ['granted active'],
        });
      });

    if (id === '3')
      test('step 2 [asserted]: the Fire and Healing Domains give the Cleric 8 one domain slot at each spell level it casts and their spells to 4th level, Fire’s off the cleric list in the domain slot only', async () => {
        // domain-granted-spells: the checked Fire and Healing records
        // (reviewed-granted-spells.json). Cleric 8, Wisdom 20 (+5): CRB
        // Table 3–5 4/4/3/3/2 per day for 0 to 4th, the bonus spells
        // 2/1/1/1 (Table 1–3) and one domain slot from 1st (CRB p. 38).
        const [casting] = (await sheetOf(characterId)).calculated.spellcastings;
        expect(
          casting?.slots.map(
            ({ spellLevel, base, bonus, extra, total }) =>
              `${spellLevel}: ${base} + ${bonus} + ${extra} = ${total}`,
          ),
        ).toEqual([
          '0: 4 + 0 + 0 = 4',
          '1: 4 + 2 + 1 = 7',
          '2: 3 + 1 + 1 = 5',
          '3: 3 + 1 + 1 = 5',
          '4: 2 + 1 + 1 = 4',
        ]);
        expect(casting?.extraSlots).toEqual([
          { kind: 'domain', label: '+1 domain' },
        ]);
        expect(
          casting?.grantedSpells.map(
            ({ spellLevel, ruleIdentity, sources, domainSlotOnly }) =>
              `${spellLevel} ${ruleIdentity} ${sources.map(({ name }) => name).join(', ')}${domainSlotOnly ? ' (domain slot only)' : ''}`,
          ),
        ).toEqual([
          '1 pf1/lndeaqm2j2nvgm6p Fire Domain (domain slot only)', // Burning Hands
          '1 pf1/xoc3vhg3btmfjauq Healing Domain', // Cure Light Wounds
          '2 pf1/e67esdjp4nojtbr7 Healing Domain', // Cure Moderate Wounds
          '2 pf1/1b6irvf27vdt5c1l Fire Domain (domain slot only)', // Produce Flame
          '3 pf1/norn02g8zdsspf2j Healing Domain', // Cure Serious Wounds
          '3 pf1/6oq1wcryviik9ice Fire Domain (domain slot only)', // Fireball
          '4 pf1/sa076xymi52eq3to Healing Domain', // Cure Critical Wounds
          '4 pf1/92hth51cs9oi0nfe Fire Domain (domain slot only)', // Wall of Fire
        ]);
      });

    if (id === '3')
      describe('by design', () => {
        // docs/character-sheet/spellcasting.md, Scope: "It records no
        // prepared spells, no casts and no slots used". A Cleric's
        // Spellcasting records nothing and browses its whole class list, so
        // recording any of the 22 prepared spells 3's build names is refused
        // with that message, and the sheet holds none of them.
        test('step 2 [by design]: recording each of the 22 prepared spells the build names is refused, and the sheet holds none of them', async () => {
          const spells = keysOf(id, 'spells');
          expect(spells).toHaveLength(22);
          for (const key of spells)
            await expect(
              fixture.owner.mutation(api.characterSheetSpells.record, {
                ...write(),
                castingClassId: idOf(released, classKeyOf(id)),
                catalogEntryId: idOf(released, key),
                operationId: `spell-${key}`,
              }),
            ).rejects.toThrow(
              'This Spellcasting browses its whole list without recording Spells',
            );
          const rows = rowsByKey(await sheetOf(characterId));
          expect(spells.filter((key) => rows.has(key))).toEqual([]);
        });
      });

    test('step 3 [asserted]: enters each excepted name as a one-off entry', async () => {
      const unmatched = Object.values(characterOf(id).keys).flatMap((entries) =>
        (entries ?? []).flatMap((entry) =>
          entry.kind === 'unmatched' ? [entry.name] : [],
        ),
      );
      // Only 10 names one, a trait (party-exceptions.json).
      expect(unmatched).toEqual(
        id === '10' ? ['Carefully Hidden (Human; Keleshite)'] : [],
      );
      for (const name of unmatched)
        await fixture.owner.mutation(api.catalogCopies.createOneOff, {
          ...write(),
          definition: {
            name,
            stacksWithItself: false,
            sources: [],
            modifiers: [],
            detail: { kind: 'trait' },
          },
          operationId: `one-off-${name}`,
        });
      const sheet = await sheetOf(characterId);
      const resolved = new Map(
        sheet.calculated.resolvedEntries.map(({ entry, counting }) => [
          String(entry._id),
          { active: entry.active, counting },
        ]),
      );
      expect(
        sheet.catalogEntries
          .filter((row) => row.ruleIdentity.startsWith('one-off:'))
          .map((row) => {
            const entry = sheet.entries.find(
              (candidate) =>
                'catalogEntryId' in candidate &&
                String(candidate.catalogEntryId) === String(row._id),
            );
            return {
              name: row.name,
              scope: row.scope,
              kind: row.detail.kind,
              label: row.verification ?? null,
              entry: entry && {
                kind: entry.kind,
                ...resolved.get(String(entry._id)),
              },
            };
          }),
      ).toEqual(
        unmatched.map((name) => ({
          name,
          scope: 'character',
          kind: 'trait',
          label: null,
          entry: { kind: 'trait', active: true, counting: true },
        })),
      );
    });

    test('step 4a [asserted]: reads back every row the build names, active and bound to its released definition, with the release’s name and label', async () => {
      const sheet = await sheetOf(characterId);
      const rows = rowsByKey(sheet);
      // Each row is bound to the released definition's own id: a row bound
      // to another definition of the same rule identity, name and label
      // fails here.
      check(
        `${title} bound`,
        Object.fromEntries(
          rowKeysOf(id).map((key) => [
            key,
            (rows.get(key) ?? []).map(({ catalogEntryId }) => catalogEntryId),
          ]),
        ),
        Object.fromEntries(
          rowKeysOf(id).map((key) => [
            key,
            expectedOf(title).shown[key]?.map(() => idOf(released, key)),
          ]),
        ),
      );
      check(
        `${title} class levels bound`,
        sheet.entries.flatMap((row) =>
          row.kind === 'classLevel' ? [row.state.classEntryId] : [],
        ),
        Array.from({ length: plan.now }, () => idOf(released, classKeyOf(id))),
      );
      for (const key of rowKeysOf(id))
        expectAsReleased(key, rows.get(key) ?? []);
      check(
        `${title} shown`,
        Object.fromEntries(
          rowKeysOf(id).map((key) => [key, (rows.get(key) ?? []).map(shown)]),
        ),
        expectedOf(title).shown,
      );
      // The class, on every class level, with the release's name and label.
      const classDefinition = sheet.catalogEntries.find(
        (row) => row._id === released.get(classKeyOf(id)),
      );
      expectAsReleased(classKeyOf(id), [
        {
          name: classDefinition?.name,
          label: classDefinition?.verification,
        },
      ]);
      check(
        `${title} class`,
        `${classDefinition?.name} | ${JSON.stringify(classDefinition?.verification)}`,
        expectedOf(title).class,
      );
      expect(sheet.calculated.abilities).toEqual(abilitiesOf[id]);
      beforeChange = sheet;
    });

    test('step 4b [asserted]: reads back the per-day maxima the committed cases give', () => {
      // The sheet's whole list is the committed numbers.
      check(`${title} maxima`, maximaOf(beforeChange), committedMaxima[title]);
    });

    test('limits now [asserted]: what the sheet uses of each release limit, each under it', async () => {
      const used = await limitsOf(characterId);
      check(`${title} limits now`, used, expectedOf(title).limitsNow);
      expectUnderLimits(used);
    });

    test('step 5 [asserted]: changes one saved choice; that row takes the new choice and every other row keeps its id and content', async () => {
      const { from, to } = changeOf[id];
      const changed = beforeChange.entries.find(
        (row) =>
          row.kind === 'feat' && row.catalogEntryId === released.get(from),
      );
      if (changed?.kind !== 'feat' || !changed.selectionSlot)
        throw new Error(`No saved ${from}`);
      const slot = changed.selectionSlot;
      const toId = idOf(await releasedIds([to]), to);
      await fixture.owner.mutation(api.characterSheet.fillSelectionSlot, {
        ...write(),
        slotId: slot.id,
        position: slot.position,
        catalogEntryId: toId,
        operationId: 'change',
      });
      const sheet = await sheetOf(characterId);
      // The same rows by id, in the same order.
      expect(sheet.entries.map((row) => row._id)).toEqual(
        beforeChange.entries.map((row) => row._id),
      );
      const after = new Map(sheet.entries.map((row) => [row._id, row]));
      for (const row of beforeChange.entries)
        expect(after.get(row._id), `${row.kind} ${row._id}`).toEqual(
          row._id === changed._id ? { ...row, catalogEntryId: toId } : row,
        );
      expect(rowsByKey(sheet).has(from)).toBe(false);
      expect(sheet.calculated.abilities).toEqual(abilitiesOf[id]);
      check(
        `${title} maxima after change`,
        maximaOf(sheet),
        committedMaxima[title],
      );
      beforeLevel = sheet;
    });

    test('step 6 [asserted]: levels to the next level through the public path; the class schedule adds its features there and nothing saved is lost', async () => {
      const classId = idOf(released, classKeyOf(id));
      await fixture.owner.mutation(api.characterSheet.addClassLevel, {
        ...write(),
        classEntryId: classId,
        operationId: 'next-level',
      });
      const sheet = await sheetOf(characterId);
      // Every earlier row keeps its id and its content, Class Levels
      // included; the one row added is a Class Level of the released class.
      const after = new Map(sheet.entries.map((row) => [row._id, row]));
      for (const row of beforeLevel.entries)
        expect(after.get(row._id), `${row.kind} ${row._id}`).toEqual(row);
      const earlier = new Set(beforeLevel.entries.map((row) => row._id));
      const added = sheet.entries.filter((row) => !earlier.has(row._id));
      expect(
        added.map((row) => ({
          kind: row.kind,
          classEntryId:
            row.kind === 'classLevel' ? row.state.classEntryId : null,
          active: row.active,
        })),
      ).toEqual([{ kind: 'classLevel', classEntryId: classId, active: true }]);
      expect(
        sheet.entries.flatMap((row) =>
          row.kind === 'classLevel' ? [row.state.classEntryId] : [],
        ),
      ).toEqual(Array.from({ length: plan.next }, () => classId));
      const before = rowsByKey(beforeLevel);
      const now = rowsByKey(sheet);
      expect([...before.keys()].filter((key) => !now.has(key))).toEqual([]);
      check(
        `${title} added`,
        [...now.entries()]
          .filter(([key]) => !before.has(key))
          .map(
            ([key, found]) =>
              `${key} ${found.map((row) => row.name).join(', ')}`,
          )
          .sort(),
        expectedOf(title).added,
      );
      check(
        `${title} maxima next`,
        maximaOf(sheet),
        expectedOf(title).maximaNext,
      );
      expect(sheet.calculated.abilities).toEqual(abilitiesOf[id]);
    });

    test('limits next [asserted]: what the sheet uses of each release limit, each under it', async () => {
      const used = await limitsOf(characterId);
      check(`${title} limits next`, used, expectedOf(title).limitsNext);
      expectUnderLimits(used);
    });
  });
}

test('the cross-module power: an Abyssal Bloodrager at level 8 has Demon Resistances granted active by its bloodline, the pf1-content record, beside Claws and Demonic Bulk', async () => {
  // Character 10 reaches Bloodrager 5; this sheet raises its class and
  // bloodline to 8 and makes no other choice.
  const released = await releasedIds([
    classKeyOf('10'),
    abyssalBloodline,
    ...abyssalPowers,
  ]);
  const write = (characterId: Id<'character'>) => ({
    organizationId: 'org',
    campaignId: fixture.campaignId,
    characterId,
  });
  const characterId = await fixture.create('An Abyssal Bloodrager at 8');
  const levelOne = (await sheetOf(characterId)).entries.find(
    (row) => row.kind === 'classLevel',
  );
  if (!levelOne) throw new Error('No first class level');
  const classId = idOf(released, classKeyOf('10'));
  await fixture.owner.mutation(api.characterSheet.editClassLevel, {
    ...write(characterId),
    entryId: levelOne._id,
    classEntryId: classId,
    operationId: 'level-1',
  });
  for (let level = 2; level <= 8; level++)
    await fixture.owner.mutation(api.characterSheet.addClassLevel, {
      ...write(characterId),
      classEntryId: classId,
      operationId: `level-${level}`,
    });
  await fixture.owner.mutation(api.characterSheet.selectEntry, {
    ...write(characterId),
    catalogEntryId: idOf(released, abyssalBloodline),
    operationId: 'bloodline',
  });
  const rows = rowsByKey(await sheetOf(characterId));
  expect(
    Object.fromEntries(
      abyssalPowers.map((key) => [
        key,
        (rows.get(key) ?? []).map(
          (row) =>
            `${row.granted ? 'granted' : 'chosen'} ${row.active && row.counting ? 'active' : 'inactive'} ${row.catalogEntryId === released.get(key) ? 'bound' : 'unbound'}`,
        ),
      ]),
    ),
  ).toEqual({
    [abyssalClaws]: ['granted active bound'],
    [demonicBulk]: ['granted active bound'],
    [demonResistances]: ['granted active bound'],
    'pf1/KjxrPdfhVvVHlY5r': [],
    'pf1/1NB0g29D60AeZlf7': [],
    'pf1/dx0d6aEaqBp3IJ2t': [],
  });
});

type Expected = {
  slots: string[];
  how: Record<string, string[]>;
  placed: string[];
  shown: Record<string, string[]>;
  class: string;
  limitsNow: Limits;
  added: string[];
  maximaNext: readonly string[];
  limitsNext: Limits;
};
function expectedOf(title: string): Expected {
  const found = expected[title];
  if (!found) throw new Error(`No expectations for ${title}`);
  return found;
}
/**
 * What each build's sheet shows, captured at the base (29c673ed) and
 * written here as literals: the selection slots, how each row the build
 * names is on the sheet, where each feat and trait was saved, each row's
 * name and label as release 1 gives it, the class's, the per-day maxima
 * at the next level (the sheet's present values; for 13 at Bard 4 the
 * committed numbers, `bardFourMaxima`), what each sheet uses of the release limits now and next
 * (the five #413 F2 numbers at the base, the guards' operands since
 * sheet-limit-usage, on the stopped clock; candidateReadBytes with each
 * `_creationTime` at 18 bytes since sheet-limit-bytes-stable), and what the
 * next level adds. 3's four domain powers are granted, its two domains
 * labelled for their drafted option-power rows and its limits counted since
 * option-power-rows; since domain-granted-spells its two domains' checked
 * granted-spell records add their 18 Spells to 3's reads, and 13's Cure
 * Light Wounds, a Healing domain Spell, has its mechanism proven.
 */
const expected: Record<string, Expected> = {
  '3 (Cleric 8 → 9)': {
    slots: ['feat:general 4', 'trait:general 2', 'trait:drawback 1'],
    how: {
      'pf1/FHY3oIk5zSOFncJH': ['chosen'],
      'pf1-content/Hr7VZkVINGbLYfpo': ['granted'],
      'pf1-content/VfIksZzCRMtktSu6': ['granted'],
      'pf1/KbcnBk7n4tctvnI9': ['chosen'],
      'pf1/lqCm6Fy7JVezprqU': ['chosen'],
      'pf1/8iWGEKKdoKTHsDy5': ['granted'],
      'pf1/RaFl9SpbAlXqhsDk': ['granted'],
      'pf1/V57hEfKt1MroRI91': ['granted'],
      'pf1/VFejQ7mOCxSp26xk': ['granted'],
      'pf1/Wkv124hVPATT35bm': ['granted'],
      'pf1/a7yviTyteK4X7A0c': ['granted'],
      'pf1/kXXz1lO4i7CibHJ9': ['granted'],
      'pf1/kx2ZfV2wjlAZgQ6E': ['granted'],
      'pf1-content/01MUL5N0meygR4Am': ['chosen'],
      'pf1-content/LOqjyn9MNNbWLabh': ['chosen'],
      'pf1/WnWRcte0jppClLpz': ['chosen'],
      'pf1/pgRX4VpFemwv9R0E': ['chosen'],
      'pf1-content/JalH63VxUIp3urjY': ['chosen'],
      'pf1/2fK608aSYU9QDmzw': ['chosen'],
      'pf1/MrxwYWWezbJTZLog': ['chosen'],
      'pf1/h65qEp22nsyRoeRa': ['chosen'],
      'pf1/sv1iKPTOpaiZMOWk': ['chosen'],
    },
    placed: [
      'pf1-content/01MUL5N0meygR4Am feat:general 0',
      'pf1-content/LOqjyn9MNNbWLabh feat:general 1',
      'pf1/WnWRcte0jppClLpz feat:general 2',
      'pf1/pgRX4VpFemwv9R0E feat:general 3',
      'pf1-content/JalH63VxUIp3urjY trait:general 0',
    ],
    shown: {
      'pf1/FHY3oIk5zSOFncJH': [
        'Aasimar | active | {"reasons":["outside the launch inventory"],"state":"unverified"}',
      ],
      'pf1-content/Hr7VZkVINGbLYfpo': [
        'Celestial Resistance | active | {"reasons":["outside the launch inventory"],"state":"unverified"}',
      ],
      'pf1-content/VfIksZzCRMtktSu6': [
        'Darkvision (Aasimar) | active | {"reasons":["outside the launch inventory"],"state":"unverified"}',
      ],
      'pf1/KbcnBk7n4tctvnI9': [
        'Fire Domain | active | {"reasons":["unproven mechanism","curation record not reviewed"],"state":"unverified"}',
      ],
      'pf1/lqCm6Fy7JVezprqU': [
        'Healing Domain | active | {"reasons":["unproven mechanism","curation record not reviewed"],"state":"unverified"}',
      ],
      'pf1/8iWGEKKdoKTHsDy5': [
        'Rebuke Death | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/RaFl9SpbAlXqhsDk': [
        'Orisons | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/V57hEfKt1MroRI91': [
        'Fire Bolt | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/VFejQ7mOCxSp26xk': [
        'Fire Resistance | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/Wkv124hVPATT35bm': [
        'Aura | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/a7yviTyteK4X7A0c': [
        'Healer\'s Blessing | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/kXXz1lO4i7CibHJ9': [
        'Channel Energy | active | {"reasons":["unproven mechanism","curation record not reviewed"],"state":"unverified"}',
      ],
      'pf1/kx2ZfV2wjlAZgQ6E': [
        'Spontaneous Casting (CLE) | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1-content/01MUL5N0meygR4Am': [
        'Glorious Heat | active | {"reasons":["outside the launch inventory"],"state":"unverified"}',
      ],
      'pf1-content/LOqjyn9MNNbWLabh': [
        'Quick Channel | active | {"reasons":["outside the launch inventory"],"state":"unverified"}',
      ],
      'pf1/WnWRcte0jppClLpz': [
        'Selective Channeling | active | {"reasons":["definition differs from the verified one","unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/pgRX4VpFemwv9R0E': [
        'Extra Channel | active | {"reasons":["definition differs from the verified one","unproven mechanism","curation record not reviewed"],"state":"unverified"}',
      ],
      'pf1-content/JalH63VxUIp3urjY': [
        'Envoy of Healing (Sarenrae) | active | {"reasons":["outside the launch inventory"],"state":"unverified"}',
      ],
      'pf1/2fK608aSYU9QDmzw': [
        'Heavy Steel Shield | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/MrxwYWWezbJTZLog': [
        'Cloak of Resistance +1 | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/h65qEp22nsyRoeRa': [
        'Full Plate | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/sv1iKPTOpaiZMOWk': [
        'Headband of Alluring Charisma +2 | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
    },
    class: 'Cleric | {"reasons":["unproven mechanism"],"state":"unverified"}',
    limitsNow: {
      evaluated: 'unaffected',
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
    added: ['everythingpath/cleric-channel-energy-9 Channel Energy 5d6'],
    maximaNext: [
      'Channel Energy 11 uses',
      'Fire Bolt 8 uses',
      'Rebuke Death 8 uses',
      'Spell-Like Ability (Aasimar) 1 uses',
    ],
    limitsNext: {
      evaluated: 'unaffected',
      sheetRows: 22,
      definitions: 61,
      keyedDependencies: 61,
      relationships: 115,
      keyedRelationships: 0,
      definitionRows: { count: 17, key: 'pf1/SjFqQceVeVBzBwgn' },
      candidateReadBytes: 402_110,
      spellReferenceScan: 0,
      listedSpellReasons: {
        liveSpells: 0,
        list: { count: 0, key: 'casting:cleric' },
      },
      spellReferenceRows: { count: 0, key: null },
    },
  },
  '13 (Bard 3 → 4)': {
    slots: [
      'feat:general 2',
      'trait:general 2',
      'trait:drawback 1',
      'feat:grant:20:pf1/e6IaBxKgMxy1yKlr::28:pf1-content/uAJ9hLZYdH2JX7J8:0 1',
    ],
    how: {
      'pf1/e6IaBxKgMxy1yKlr': ['chosen'],
      'pf1/2M56kfIOws5yYtxq': ['granted'],
      'pf1/HAqAsb5H56C6cZm3': ['granted'],
      'pf1/IPy4aqFYbOppaqKC': ['granted'],
      'pf1/Kq3GVZ1yMv3ERQCJ': ['granted'],
      'pf1/Pb9pxYrx6tS87euP': ['granted'],
      'pf1/RF8ioMkLc7LNnNT1': ['granted'],
      'pf1/ZfCUTi1MiLgR4T7I': ['granted'],
      'pf1/h56K6HEBOItImPPL': ['granted'],
      'pf1/tWE66WvFjS1o0S4y': ['granted'],
      'pf1/wew6ophJrcab24m6': ['granted'],
      'pf1/3v85ul6tGGBZbtBg': ['chosen'],
      'pf1/6yGoL82RidBHmXPb': ['chosen'],
      'pf1/F2GJXemdlPolvx4D': ['chosen'],
      'pf1-content/Cvgd7Dehxxj6Muup': ['chosen'],
      'pf1-content/qxxGzzh6bRTc8KFo': ['chosen'],
      'pf1/24zg8a05hqum3e6j': ['chosen'],
      'pf1/4jsss37x0pplib8f': ['chosen'],
      'pf1/5nr9o7o0it6ewf17': ['chosen'],
      'pf1/ec2zmvdzi4m3puh4': ['chosen'],
      'pf1/ftk1lfeflos25q4s': ['chosen'],
      'pf1/g8j278xcu2s1zlwy': ['chosen'],
      'pf1/ik9u3eel5vfwrtb5': ['chosen'],
      'pf1/lry6pw5mccb92gtx': ['chosen'],
      'pf1/p8lm7khq3ynyif21': ['chosen'],
      'pf1/ug7ycubjoxgp7ppc': ['chosen'],
      'pf1/uqh87jz757r2cb7r': ['chosen'],
      'pf1/wpzaw4xqa0tab7w0': ['chosen'],
      'pf1/xoc3vhg3btmfjauq': ['chosen'],
      'pf1/zymaptg3vmnvfvxl': ['chosen'],
      'pf1/74nJBzdY4yvMZcBe': ['chosen'],
      'pf1/LA6TC5679iOXDNwq': ['chosen'],
      'pf1/MrxwYWWezbJTZLog': ['chosen'],
      'pf1/RWbjRwSPsuPAUDhw': ['chosen'],
      'pf1/iGu21zy6QtroUZ4O': ['chosen'],
    },
    placed: [
      'pf1/3v85ul6tGGBZbtBg feat:general 0',
      'pf1/6yGoL82RidBHmXPb feat:general 1',
      'pf1/F2GJXemdlPolvx4D feat:grant:20:pf1/e6IaBxKgMxy1yKlr::28:pf1-content/uAJ9hLZYdH2JX7J8:0 0',
      'pf1-content/Cvgd7Dehxxj6Muup trait:general 0',
      'pf1-content/qxxGzzh6bRTc8KFo trait:general 1',
    ],
    shown: {
      'pf1/e6IaBxKgMxy1yKlr': [
        'Human | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/2M56kfIOws5yYtxq': [
        'Inspire Competence | active | {"state":"verified"}',
      ],
      'pf1/HAqAsb5H56C6cZm3': [
        'Versatile Performance | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/IPy4aqFYbOppaqKC': [
        'Cantrips | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/Kq3GVZ1yMv3ERQCJ': [
        'Distraction | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/Pb9pxYrx6tS87euP': [
        'Bardic Knowledge | active | {"reasons":["unproven mechanism","curation record not reviewed"],"state":"unverified"}',
      ],
      'pf1/RF8ioMkLc7LNnNT1': [
        'Countersong | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/ZfCUTi1MiLgR4T7I': [
        'Bardic Performance | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/h56K6HEBOItImPPL': [
        'Inspire Courage | active | {"reasons":["curation record not reviewed"],"state":"unverified"}',
      ],
      'pf1/tWE66WvFjS1o0S4y': [
        'Fascinate | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/wew6ophJrcab24m6': [
        'Well-Versed | active | {"reasons":["unproven mechanism","curation record not reviewed"],"state":"unverified"}',
      ],
      'pf1/3v85ul6tGGBZbtBg': [
        'Arcane Armor Training | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/6yGoL82RidBHmXPb': [
        'Extra Performance | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/F2GJXemdlPolvx4D': [
        'Lingering Performance | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1-content/Cvgd7Dehxxj6Muup': [
        'Fate\'s Favored | active | {"reasons":["outside the launch inventory"],"state":"unverified"}',
      ],
      'pf1-content/qxxGzzh6bRTc8KFo': [
        'Reactionary | active | {"state":"verified"}',
      ],
      'pf1/24zg8a05hqum3e6j': [
        'Mending | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/4jsss37x0pplib8f': [
        'Mirror Image | active | {"reasons":["definition differs from the verified one","unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/5nr9o7o0it6ewf17': [
        'Hideous Laughter | active | {"reasons":["definition differs from the verified one","unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/ec2zmvdzi4m3puh4': [
        'Glitterdust | active | {"reasons":["definition differs from the verified one","unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/ftk1lfeflos25q4s': [
        'Chord of Shards | active | {"reasons":["outside the launch inventory"],"state":"unverified"}',
      ],
      'pf1/g8j278xcu2s1zlwy': [
        'Resistance | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/ik9u3eel5vfwrtb5': [
        'Grease | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/lry6pw5mccb92gtx': [
        'Summon Instrument | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/p8lm7khq3ynyif21': [
        'Mage Hand | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/ug7ycubjoxgp7ppc': [
        'Open/Close | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/uqh87jz757r2cb7r': [
        'Detect Magic | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/wpzaw4xqa0tab7w0': [
        'Saving Finale | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/xoc3vhg3btmfjauq': [
        'Cure Light Wounds | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/zymaptg3vmnvfvxl': [
        'Dancing Lights | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/74nJBzdY4yvMZcBe': [
        'Musical instrument, masterwork | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/LA6TC5679iOXDNwq': [
        'Rapier | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/MrxwYWWezbJTZLog': [
        'Cloak of Resistance +1 | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/RWbjRwSPsuPAUDhw': [
        'Light Crossbow | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/iGu21zy6QtroUZ4O': ['Chain Shirt | active | {"state":"verified"}'],
    },
    class: 'Bard | {"reasons":["unproven mechanism"],"state":"unverified"}',
    limitsNow: {
      evaluated: 'unaffected',
      sheetRows: 31,
      definitions: 67,
      keyedDependencies: 67,
      relationships: 111,
      keyedRelationships: 0,
      definitionRows: { count: 35, key: 'pf1/6GjOjO6r3R06fLwE' },
      candidateReadBytes: 415_151,
      spellReferenceScan: 0,
      listedSpellReasons: {
        liveSpells: 0,
        list: { count: 0, key: 'casting:bard' },
      },
      spellReferenceRows: { count: 0, key: null },
    },
    added: [],
    maximaNext: bardFourMaxima,
    limitsNext: {
      evaluated: 'unaffected',
      sheetRows: 32,
      definitions: 67,
      keyedDependencies: 67,
      relationships: 111,
      keyedRelationships: 0,
      definitionRows: { count: 35, key: 'pf1/6GjOjO6r3R06fLwE' },
      candidateReadBytes: 416_550,
      spellReferenceScan: 0,
      listedSpellReasons: {
        liveSpells: 0,
        list: { count: 0, key: 'casting:bard' },
      },
      spellReferenceRows: { count: 0, key: null },
    },
  },
  '13 (Bard 4 → 5)': {
    slots: [
      'feat:general 2',
      'trait:general 2',
      'trait:drawback 1',
      'feat:grant:20:pf1/e6IaBxKgMxy1yKlr::28:pf1-content/uAJ9hLZYdH2JX7J8:0 1',
    ],
    how: {
      'pf1/e6IaBxKgMxy1yKlr': ['chosen'],
      'pf1/2M56kfIOws5yYtxq': ['granted'],
      'pf1/HAqAsb5H56C6cZm3': ['granted'],
      'pf1/IPy4aqFYbOppaqKC': ['granted'],
      'pf1/Kq3GVZ1yMv3ERQCJ': ['granted'],
      'pf1/Pb9pxYrx6tS87euP': ['granted'],
      'pf1/RF8ioMkLc7LNnNT1': ['granted'],
      'pf1/ZfCUTi1MiLgR4T7I': ['granted'],
      'pf1/h56K6HEBOItImPPL': ['granted'],
      'pf1/tWE66WvFjS1o0S4y': ['granted'],
      'pf1/wew6ophJrcab24m6': ['granted'],
      'pf1/3v85ul6tGGBZbtBg': ['chosen'],
      'pf1/6yGoL82RidBHmXPb': ['chosen'],
      'pf1/F2GJXemdlPolvx4D': ['chosen'],
      'pf1-content/Cvgd7Dehxxj6Muup': ['chosen'],
      'pf1-content/qxxGzzh6bRTc8KFo': ['chosen'],
      'pf1/24zg8a05hqum3e6j': ['chosen'],
      'pf1/4jsss37x0pplib8f': ['chosen'],
      'pf1/5nr9o7o0it6ewf17': ['chosen'],
      'pf1/ec2zmvdzi4m3puh4': ['chosen'],
      'pf1/ftk1lfeflos25q4s': ['chosen'],
      'pf1/g8j278xcu2s1zlwy': ['chosen'],
      'pf1/ik9u3eel5vfwrtb5': ['chosen'],
      'pf1/lry6pw5mccb92gtx': ['chosen'],
      'pf1/p8lm7khq3ynyif21': ['chosen'],
      'pf1/ug7ycubjoxgp7ppc': ['chosen'],
      'pf1/uqh87jz757r2cb7r': ['chosen'],
      'pf1/wpzaw4xqa0tab7w0': ['chosen'],
      'pf1/xoc3vhg3btmfjauq': ['chosen'],
      'pf1/zymaptg3vmnvfvxl': ['chosen'],
      'pf1/74nJBzdY4yvMZcBe': ['chosen'],
      'pf1/LA6TC5679iOXDNwq': ['chosen'],
      'pf1/MrxwYWWezbJTZLog': ['chosen'],
      'pf1/RWbjRwSPsuPAUDhw': ['chosen'],
      'pf1/iGu21zy6QtroUZ4O': ['chosen'],
    },
    placed: [
      'pf1/3v85ul6tGGBZbtBg feat:general 0',
      'pf1/6yGoL82RidBHmXPb feat:general 1',
      'pf1/F2GJXemdlPolvx4D feat:grant:20:pf1/e6IaBxKgMxy1yKlr::28:pf1-content/uAJ9hLZYdH2JX7J8:0 0',
      'pf1-content/Cvgd7Dehxxj6Muup trait:general 0',
      'pf1-content/qxxGzzh6bRTc8KFo trait:general 1',
    ],
    shown: {
      'pf1/e6IaBxKgMxy1yKlr': [
        'Human | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/2M56kfIOws5yYtxq': [
        'Inspire Competence | active | {"state":"verified"}',
      ],
      'pf1/HAqAsb5H56C6cZm3': [
        'Versatile Performance | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/IPy4aqFYbOppaqKC': [
        'Cantrips | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/Kq3GVZ1yMv3ERQCJ': [
        'Distraction | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/Pb9pxYrx6tS87euP': [
        'Bardic Knowledge | active | {"reasons":["unproven mechanism","curation record not reviewed"],"state":"unverified"}',
      ],
      'pf1/RF8ioMkLc7LNnNT1': [
        'Countersong | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/ZfCUTi1MiLgR4T7I': [
        'Bardic Performance | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/h56K6HEBOItImPPL': [
        'Inspire Courage | active | {"reasons":["curation record not reviewed"],"state":"unverified"}',
      ],
      'pf1/tWE66WvFjS1o0S4y': [
        'Fascinate | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/wew6ophJrcab24m6': [
        'Well-Versed | active | {"reasons":["unproven mechanism","curation record not reviewed"],"state":"unverified"}',
      ],
      'pf1/3v85ul6tGGBZbtBg': [
        'Arcane Armor Training | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/6yGoL82RidBHmXPb': [
        'Extra Performance | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/F2GJXemdlPolvx4D': [
        'Lingering Performance | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1-content/Cvgd7Dehxxj6Muup': [
        'Fate\'s Favored | active | {"reasons":["outside the launch inventory"],"state":"unverified"}',
      ],
      'pf1-content/qxxGzzh6bRTc8KFo': [
        'Reactionary | active | {"state":"verified"}',
      ],
      'pf1/24zg8a05hqum3e6j': [
        'Mending | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/4jsss37x0pplib8f': [
        'Mirror Image | active | {"reasons":["definition differs from the verified one","unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/5nr9o7o0it6ewf17': [
        'Hideous Laughter | active | {"reasons":["definition differs from the verified one","unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/ec2zmvdzi4m3puh4': [
        'Glitterdust | active | {"reasons":["definition differs from the verified one","unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/ftk1lfeflos25q4s': [
        'Chord of Shards | active | {"reasons":["outside the launch inventory"],"state":"unverified"}',
      ],
      'pf1/g8j278xcu2s1zlwy': [
        'Resistance | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/ik9u3eel5vfwrtb5': [
        'Grease | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/lry6pw5mccb92gtx': [
        'Summon Instrument | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/p8lm7khq3ynyif21': [
        'Mage Hand | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/ug7ycubjoxgp7ppc': [
        'Open/Close | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/uqh87jz757r2cb7r': [
        'Detect Magic | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/wpzaw4xqa0tab7w0': [
        'Saving Finale | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/xoc3vhg3btmfjauq': [
        'Cure Light Wounds | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/zymaptg3vmnvfvxl': [
        'Dancing Lights | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/74nJBzdY4yvMZcBe': [
        'Musical instrument, masterwork | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/LA6TC5679iOXDNwq': [
        'Rapier | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/MrxwYWWezbJTZLog': [
        'Cloak of Resistance +1 | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/RWbjRwSPsuPAUDhw': [
        'Light Crossbow | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/iGu21zy6QtroUZ4O': ['Chain Shirt | active | {"state":"verified"}'],
    },
    class: 'Bard | {"reasons":["unproven mechanism"],"state":"unverified"}',
    limitsNow: {
      evaluated: 'unaffected',
      sheetRows: 32,
      definitions: 67,
      keyedDependencies: 67,
      relationships: 111,
      keyedRelationships: 0,
      definitionRows: { count: 35, key: 'pf1/6GjOjO6r3R06fLwE' },
      candidateReadBytes: 415_421,
      spellReferenceScan: 0,
      listedSpellReasons: {
        liveSpells: 0,
        list: { count: 0, key: 'casting:bard' },
      },
      spellReferenceRows: { count: 0, key: null },
    },
    added: [
      'everythingpath/bard-inspire-courage-5 Inspire Courage +2',
      'pf1/5lDEyC6WejFyTEho Exchange Spell (Medium)',
      'pf1/msQWK7TW7mufzf8l Lore Master',
    ],
    maximaNext: ['Bardic Performance 22 rounds', 'Lore Master 1 uses'],
    limitsNext: {
      evaluated: 'unaffected',
      sheetRows: 33,
      definitions: 67,
      keyedDependencies: 67,
      relationships: 111,
      keyedRelationships: 0,
      definitionRows: { count: 35, key: 'pf1/6GjOjO6r3R06fLwE' },
      candidateReadBytes: 416_820,
      spellReferenceScan: 0,
      listedSpellReasons: {
        liveSpells: 0,
        list: { count: 0, key: 'casting:bard' },
      },
      spellReferenceRows: { count: 0, key: null },
    },
  },
  '10 (Bloodrager 4 → 5)': {
    slots: [
      'feat:general 2',
      'trait:general 2',
      'trait:drawback 1',
      'feat:grant:20:pf1/e6IaBxKgMxy1yKlr::28:pf1-content/uAJ9hLZYdH2JX7J8:0 1',
    ],
    how: {
      'pf1/e6IaBxKgMxy1yKlr': ['chosen'],
      'pf1/7D0gtn4Sf2kW3fQy': ['chosen'],
      'pf1/5op6M5xchCJNsYRt': ['granted'],
      'pf1/9EX00obqhGHcrOdp': ['granted'],
      'pf1/j6zhUWW6CvRSfgdC': ['granted'],
      'pf1/mqccrtNzx3ySqAMh': ['granted'],
      'pf1/FUW5mIXHNBBIQ1Sq': ['chosen'],
      'pf1/h9nHYLxXvIXBTmup': ['chosen'],
      'pf1/n250dFlbykAIAg5Z': ['chosen'],
      'pf1-content/qxxGzzh6bRTc8KFo': ['chosen'],
      'pf1/steozrynqopyxiua': ['chosen'],
      'pf1/sz7j540uypmqqvti': ['chosen'],
      'pf1/oXoCHa3VES4B98oz': ['chosen'],
      'pf1/q2HbIx7a7YpGJ3Kn': ['chosen'],
    },
    placed: [
      'pf1/FUW5mIXHNBBIQ1Sq feat:general 0',
      'pf1/h9nHYLxXvIXBTmup feat:general 1',
      'pf1/n250dFlbykAIAg5Z feat:grant:20:pf1/e6IaBxKgMxy1yKlr::28:pf1-content/uAJ9hLZYdH2JX7J8:0 0',
      'pf1-content/qxxGzzh6bRTc8KFo trait:general 0',
    ],
    shown: {
      'pf1/e6IaBxKgMxy1yKlr': [
        'Human | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/7D0gtn4Sf2kW3fQy': [
        'Abyssal Bloodrager Bloodline | active | {"reasons":["unproven mechanism","curation record not reviewed"],"state":"unverified"}',
      ],
      'pf1/5op6M5xchCJNsYRt': [
        'Bloodrage | active | {"reasons":["unproven mechanism","curation record not reviewed"],"state":"unverified"}',
      ],
      'pf1/9EX00obqhGHcrOdp': [
        'Fast Movement | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/j6zhUWW6CvRSfgdC': [
        'Demonic Bulk | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/mqccrtNzx3ySqAMh': [
        'Abyssal Claws (BLO) | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/FUW5mIXHNBBIQ1Sq': [
        'Power Attack | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/h9nHYLxXvIXBTmup': [
        'Combat Reflexes | active | {"state":"verified"}',
      ],
      'pf1/n250dFlbykAIAg5Z': [
        'Weapon Focus | active | {"reasons":["unproven mechanism","curation record not reviewed"],"state":"unverified"}',
      ],
      'pf1-content/qxxGzzh6bRTc8KFo': [
        'Reactionary | active | {"state":"verified"}',
      ],
      'pf1/steozrynqopyxiua': [
        'Long Arm | active | {"reasons":["definition differs from the verified one"],"state":"unverified"}',
      ],
      'pf1/sz7j540uypmqqvti': [
        'Shield | active | {"reasons":["definition differs from the verified one","unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/oXoCHa3VES4B98oz': [
        'Lucerne Hammer | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
      'pf1/q2HbIx7a7YpGJ3Kn': [
        'Agile Breastplate | active | {"reasons":["unproven mechanism"],"state":"unverified"}',
      ],
    },
    class:
      'Bloodrager | {"reasons":["unproven mechanism"],"state":"unverified"}',
    limitsNow: {
      evaluated: 'unaffected',
      sheetRows: 17,
      definitions: 57,
      keyedDependencies: 57,
      relationships: 105,
      keyedRelationships: 0,
      definitionRows: { count: 33, key: 'pf1/E27lMw9YNOAjS009' },
      candidateReadBytes: 290_660,
      spellReferenceScan: 0,
      listedSpellReasons: {
        liveSpells: 0,
        list: { count: 0, key: 'casting:bloodrager' },
      },
      spellReferenceRows: { count: 0, key: null },
    },
    added: ['pf1/ZfnHhhTFQVo0Lj4P Improved Uncanny Dodge'],
    maximaNext: ['Bloodrage 13 rounds'],
    limitsNext: {
      evaluated: 'unaffected',
      sheetRows: 18,
      definitions: 57,
      keyedDependencies: 57,
      relationships: 105,
      keyedRelationships: 0,
      definitionRows: { count: 33, key: 'pf1/E27lMw9YNOAjS009' },
      candidateReadBytes: 288_553,
      spellReferenceScan: 0,
      listedSpellReasons: {
        liveSpells: 0,
        list: { count: 0, key: 'casting:bloodrager' },
      },
      spellReferenceRows: { count: 0, key: null },
    },
  },
};
