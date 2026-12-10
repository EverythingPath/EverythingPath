/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, expect, test } from 'vitest';
import { z } from 'zod';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import {
  impactAdapter,
  releaseFixture,
} from '../tests/catalog-release-fixture';
import {
  buildMvpRaceRelease,
  type MvpRaceRelease,
} from '../tests/catalog/mvp-race-release';
import { runCatalogReleaseOperator } from '../scripts/catalog/release-operator';
import { isObject } from '../src/lib/catalog/release-schema';
import { catalogRuntimeCompatibility } from '../src/lib/catalog/runtime-compatibility';
import { makeFunctionReference } from 'convex/server';
import type { ReleaseRow } from '../src/lib/catalog/release-schema';
import type { CatalogReleaseStatus } from '../src/lib/catalog/release-validators';
import { api, internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';

// race-hold-740 (PRD #251, #740 IM-05): the eight campaign-mvp-v1 races, on
// one Catalog Release of a reduced campaign-mvp-v1 scope that keeps each race
// and its standard Racial Traits, built from the pinned store and installed
// by the operator, as convex/partySheets.integration.test.ts installs one.
// Each race is selected on its own saved sheet with ten in every ability
// through the public functions; the sheet shows each published ability change
// once, and every Modifier of every standard trait once, as literals from
// the race's published text (CRB pp. 21-27; ARG p. 251 for the Tiefling).

const modules = import.meta.glob('./**/*.ts');
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const slow = 300_000;

/** Each race's key and its standard Racial Traits, as the importer links them. */
const races = {
  Dwarf: {
    key: 'pf1/nEltI9y37rKJTeWo',
    traits: [
      'pf1-content/2F4IRW8AAicQ3VYc',
      'pf1-content/6JCG0ei0s0ossrtx',
      'pf1-content/ACFSI8aOJAYr89QM',
      'pf1-content/AO5nhhUfI1b4M37H',
      'pf1-content/GfQrx1OHTdOIVAWb',
      'pf1-content/JsvoElxHBPdle8s8',
      'pf1-content/JtJKg8vV58UJ6m1m',
      'pf1-content/T4PaZ33R29gTAFaT',
      'pf1-content/iBCPIWFExt679Zhh',
      'pf1-content/rBKJCVwy3X2VjFdU',
    ],
  },
  Elf: {
    key: 'pf1/NgIhxRI0axrf3fcO',
    traits: [
      'pf1-content/GS07eqHZBCT979tA',
      'pf1-content/IuApwtNYMYMTabOZ',
      'pf1-content/WOF6A7695wxFO2ie',
      'pf1-content/X3ixmmB9S07XqKNX',
      'pf1-content/bRO90tmeaH1tFi2g',
      'pf1-content/yQvZ03xcsuM8b595',
    ],
  },
  Gnome: {
    key: 'pf1/efwHEwjvL9Z94MJI',
    traits: [
      'pf1-content/FD2SILZXcIMjauvr',
      'pf1-content/IQ5vHUbNbGqVaVV5',
      'pf1-content/L4yOFpviuO9WvCyT',
      'pf1-content/LcZE7cPw87DMzJYl',
      'pf1-content/MiPbhGqPRX7H4C7a',
      'pf1-content/Pe7olUqkJIbDGl4q',
      'pf1-content/YHwpeek5IHtcZNDF',
      'pf1-content/ZaTEe0kZxKJuYYjT',
      'pf1-content/ikQ2BoHJlx4zYGvB',
      'pf1-content/mPD0yR9P3IGAC6nJ',
    ],
  },
  'Half-Elf': {
    key: 'pf1/cCepRrfH5SalFfT4',
    traits: [
      'pf1-content/1HOWCThotIz5ztx0',
      'pf1-content/3HbUyHrEVeDiTH1d',
      'pf1-content/I8Zy5iy8HpAxBZQb',
      'pf1-content/oTQL4P3IdoJQAkOB',
      'pf1-content/orOAYDkNl4pqYWA4',
      'pf1-content/rzYk40R1rWSfay4a',
      'pf1-content/srOpqbXesXBuvTqe',
      'pf1-content/wZZzaSmiF8hTuRo7',
    ],
  },
  'Half-Orc': {
    key: 'pf1/dCAXgdA6Db1Z3ccz',
    traits: [
      'pf1-content/JWzMBJeAQYDav9gw',
      'pf1-content/OyIvyI3x7V5HIzZL',
      'pf1-content/UawXK40Ix4vmfMkY',
      'pf1-content/VHmuEYXmx81Q5EmC',
      'pf1-content/iB5aNUyJPWjxx3tx',
      'pf1-content/sFlDW97gf1FHn217',
      'pf1-content/xeEmYqR3IUXoby9x',
    ],
  },
  Halfling: {
    key: 'pf1/Hf31mrYb3uucNyLO',
    traits: [
      'pf1-content/HVI7FNwj2ng10qtj',
      'pf1-content/XVo4DApULZaETYcz',
      'pf1-content/YMocjN3SlwHoQgW1',
      'pf1-content/cOod8wThcNc0expZ',
      'pf1-content/qoCLqjadKmJEN9R7',
      'pf1-content/sSs0BK09PLxjbkAa',
      'pf1-content/xwr9DBDmvGMYHcut',
    ],
  },
  Human: {
    key: 'pf1/e6IaBxKgMxy1yKlr',
    traits: [
      'pf1-content/BFszTUJLlDS1ZDB8',
      'pf1-content/LwDcZanOEHqVaYoh',
      'pf1-content/eNIYJNbM6UL7OdyE',
      'pf1-content/uAJ9hLZYdH2JX7J8',
    ],
  },
  Tiefling: {
    key: 'pf1/nVjKDLZSRONzYm8f',
    traits: [
      'pf1-content/748xpeIEFeiucTjV',
      'pf1-content/AKuDJrwJUZULsJcS',
      'pf1-content/BoKaaVK4wgIJW1i9',
      'pf1-content/CcJc9pWgmHCgTmGO',
      'pf1-content/PrbroPUHndaGtsXZ',
      'pf1-content/VKPGN4SPNATBrToA',
      'pf1-content/yUhK1WYx2tDgdCvZ',
    ],
  },
} as const;
type RaceName = keyof typeof races;
const raceNames = Object.keys(races) as RaceName[];

/** The released race's own Modifiers: its land speed and nothing else. */
const raceModifiers: Record<RaceName, unknown[]> = {
  Dwarf: [{ target: 'speed.land', bonusType: 'base', value: 20 }],
  Elf: [{ target: 'speed.land', bonusType: 'base', value: 30 }],
  Gnome: [{ target: 'speed.land', bonusType: 'base', value: 20 }],
  'Half-Elf': [{ target: 'speed.land', bonusType: 'base', value: 30 }],
  'Half-Orc': [{ target: 'speed.land', bonusType: 'base', value: 30 }],
  Halfling: [{ target: 'speed.land', bonusType: 'base', value: 20 }],
  Human: [{ target: 'speed.land', bonusType: 'base', value: 30 }],
  Tiefling: [{ target: 'speed.land', bonusType: 'base', value: 30 }],
};

/** The races whose published line is +2 to one ability score of the player's choice. */
const choiceTraits: Partial<Record<RaceName, string>> = {
  'Half-Elf': 'pf1-content/orOAYDkNl4pqYWA4',
  'Half-Orc': 'pf1-content/VHmuEYXmx81Q5EmC',
  Human: 'pf1-content/BFszTUJLlDS1ZDB8',
};

/**
 * The rows the races' and traits' description links reach, and what those
 * reach in turn: the gate admits a race only with every entry it links. The
 * Elf's six weapons and the Halfling's sling (Weapon Familiarity), Skill Focus
 * (Adaptability), Gnome Magic's four spells, and the Tiefling's Darkness,
 * Sorcerer, and Abyssal and Infernal bloodlines (Fiendish Sorcery) with their
 * class features, spells and bonus feats.
 */
const linkClosure = [
  'pf1/05i5rxwim12hwktu',
  'pf1/5cdmojmydhwowzy1',
  'pf1/711B9WNFgpdDKKf2',
  'pf1/71g6nmvy8qnodwyz',
  'pf1/77gXSucrxfrE9yWk',
  'pf1/7bJjKqNRrvpXJ4L3',
  'pf1/7zJTztNW7hdaqjKc',
  'pf1/8u1xa5javcxc6szk',
  'pf1/9pbl3ktd5oqejl19',
  'pf1/9tww9fc9049h6iqc',
  'pf1/AoWSbnuTSGIxmv61',
  'pf1/Ata6ajiY9wuAnBLB',
  'pf1/DuAcRnjBmOADOvj2',
  'pf1/ElqchQT5WB625HPg',
  'pf1/F5mCXQR9VZfKfpTH',
  'pf1/FUW5mIXHNBBIQ1Sq',
  'pf1/GGS4thGbUH5eKndT',
  'pf1/GYsnN9R8iakvAopY',
  'pf1/IPy4aqFYbOppaqKC',
  'pf1/K8t4QuJhu4yXPgGJ',
  'pf1/LA6TC5679iOXDNwq',
  'pf1/NFxHebU1XhEs5WJh',
  'pf1/PqJih70EG2A1XNGf',
  'pf1/Q0rRzB0zUWSPM3JC',
  'pf1/SUACufUXl12sUvnQ',
  'pf1/V2zY7BltkpSXwejy',
  'pf1/W1KWAZxUNxfCv8rG',
  'pf1/XUMkVRv3gMsysVbh',
  'pf1/YibSkrURB0yHprQK',
  'pf1/Zeq6RWYv5otvg8q7',
  'pf1/a6isom7wx0nmhwfp',
  'pf1/asX1tCPLkhm2UiwQ',
  'pf1/btXWioB3SKJv8YEG',
  'pf1/cJV7OBm9KiF2WWiu',
  'pf1/ct9fhh8uawn8e4md',
  'pf1/dn2KgHFQRbuoNRx0',
  'pf1/dopWa3n4mgTGpTYi',
  'pf1/duTYxfPMR1dCmpd8',
  'pf1/fVRnBIHR4Jq6btvm',
  'pf1/flrn1xmm2wfrxbkf',
  'pf1/iAbIGhm7T2OK9Brt',
  'pf1/k3zn13pbr5tr9zac',
  'pf1/knyako6zopc1chrv',
  'pf1/kyo0kwhw2jhuztju',
  'pf1/lpXdFoT6OqS5vi2X',
  'pf1/mi52crelhwuy6bmp',
  'pf1/msTiRxZVnecbPCA8',
  'pf1/mtxqp85izkb20djq',
  'pf1/nRASOVnnyC6FJRMV',
  'pf1/nWFr8SNcjcMqsXSH',
  'pf1/o0EifCkU3QUraDF3',
  'pf1/ol9newf4vrcx0kpf',
  'pf1/pmAO1Sni8xx71pLF',
  'pf1/ptqu8gtrujxsvwy1',
  'pf1/q070n0zoq3zojpas',
  'pf1/q4ixxjb4v281g2xv',
  'pf1/qf4bqjgeff1q4hjt',
  'pf1/qlQxKPARGGdOgNWm',
  'pf1/skgjjub1hng29nwo',
  'pf1/smbkd2yobhshbpqf',
  'pf1/tjog6bufg5b08lvq',
  'pf1/tr7m97npkbgm4wp7',
  'pf1/tsndfcfijmgxs37p',
  'pf1/vVkKDPniD09W5JgO',
  'pf1/wzNzs5M71JUjktPz',
  'pf1/xhzme0v6tjq95fg6',
  'pf1/y4b1zmhmsa0gvf06',
  'pf1/yHDVCenLfvduBVM7',
  'pf1/yaL9DS7Eu5OmsxnV',
  'pf1/zWRlna42PMJVX6un',
  'pf1/zqj5qzyl46af27v0',
  'pf1/zymaptg3vmnvfvxl',
];

let built: MvpRaceRelease;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
beforeAll(async () => {
  built = await buildMvpRaceRelease([
    ...raceNames.flatMap((name) => [races[name].key, ...races[name].traits]),
    ...linkClosure,
  ]);
  fixture = await releaseFixture(modules);
  await install(built.artifactPath);
}, slow);
afterAll(async () => {
  await built?.dispose();
});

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

/** The operator's prepare, allocate, reconcile and a fixture-only activation of release 1. */
async function install(artifactPath: string) {
  const { t } = fixture;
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
    args: ['allocate', '--number', '1'],
    allocationAdapter: {
      allocate: (args) =>
        t.mutation(internal.catalogIdentityAllocation.allocate, args),
    },
  });
  const { runId } = z.object({ runId: z.string() }).parse(
    await runCatalogReleaseOperator({
      args: ['reconcile', '--number', '1'],
      impactAdapter: impactAdapter(t),
    }),
  );
  await runCatalogReleaseOperator({
    args: [
      'activate',
      '--number',
      '1',
      '--run-id',
      runId,
      '--operation-id',
      'races-1',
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

/** The stored global identity of a released key (a read). */
async function releasedId(key: string) {
  const rows = await fixture.t.run((ctx) =>
    ctx.db
      .query('catalogEntry')
      .withIndex('by_scope_and_ruleIdentity', (q) =>
        q.eq('scope', 'global').eq('ruleIdentity', key),
      )
      .take(2),
  );
  const [row] = rows;
  if (rows.length !== 1 || !row)
    throw new Error(`The release has no single stored identity for ${key}.`);
  return row._id;
}

/** The release's body of a definition key. */
function releasedPayload(key: string) {
  const payload = built.artifact.batches
    .flat()
    .find((row) => row.kind === 'definition' && row.key === key)?.payload;
  if (!isObject(payload))
    throw new Error(`The release has no body for ${key}.`);
  return payload;
}

/**
 * A new saved sheet, Character `number`, with ten in every ability and the
 * race selected; a race whose published line is +2 to one ability score of
 * the player's choice has Strength chosen.
 */
async function raceSheet(name: RaceName, number: number) {
  const { owner, create } = fixture;
  const characterId = await create(String(number));
  const scope = { organizationId: 'org', characterId };
  await owner.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    operationId: `scores-${number}`,
    scores: {
      strength: 10,
      dexterity: 10,
      constitution: 10,
      intelligence: 10,
      wisdom: 10,
      charisma: 10,
    },
  });
  await owner.mutation(api.characterSheet.selectRace, {
    ...scope,
    operationId: `race-${number}`,
    catalogEntryId: await releasedId(races[name].key),
  });
  const choice = choiceTraits[name];
  if (choice) {
    const choiceId = await releasedId(choice);
    const granted = (await read(characterId)).calculated.resolvedEntries.find(
      ({ entry }) =>
        entry.kind === 'racialTrait' &&
        'catalogEntryId' in entry &&
        entry.catalogEntryId === choiceId,
    );
    if (!granted || !('grantKey' in granted.entry) || !granted.entry.grantKey)
      throw new Error(`${name} grants no ability choice.`);
    await owner.mutation(api.characterSheet.chooseRacialAbilityScore, {
      ...scope,
      operationId: `choice-${number}`,
      target: { grantKey: granted.entry.grantKey },
      ability: 'strength',
    });
  }
  return read(characterId);
}

async function read(characterId: Id<'character'>) {
  const sheet = await fixture.owner.query(api.characterSheet.read, {
    organizationId: 'org',
    characterId,
  });
  if (!sheet) throw new Error('No sheet');
  return sheet;
}
type Sheet = Awaited<ReturnType<typeof read>>;

/**
 * Every Modifier the race and its traits put on the sheet, one line each:
 * the statistic, whether it applies, is conditional, is suppressed or is
 * excluded, the entry's name, the bonus type and value, and its condition;
 * then each touched statistic's total. The base scores and built-in
 * Modifiers are left out.
 */
function contributions(sheet: Sheet) {
  const lines: string[] = [];
  const totals: string[] = [];
  const lists = ['applied', 'conditional', 'suppressed', 'excluded'] as const;
  for (const [target, statistic] of Object.entries(
    sheet.calculated.breakdowns,
  )) {
    const touched = lists.flatMap((list) =>
      (statistic[list] ?? [])
        .filter((row) => !row.builtIn && row.entryName !== 'Base scores')
        .map(
          (row) =>
            `${target} ${list}: ${row.entryName} ${row.bonusType} ${row.value}${row.condition ? ` ${JSON.stringify(row.condition)}` : ''}`,
        ),
    );
    lines.push(...touched);
    if (touched.length > 0) totals.push(`${target} = ${statistic.total}`);
  }
  return { lines: lines.sort(), totals: totals.sort() };
}

/** Each race's sheet as `contributions` reads it: literals from the released entries. */
const expected: Record<RaceName, { lines: string[]; totals: string[] }> = {
  // Dwarf (CRB p. 21): +2 Con, +2 Wis, −2 Cha on its ability score trait;
  // Defensive Training, Hardy, Stability, Greed, Stonecunning and Hatred
  // once each. IM-05's Stonecunning: one stonework Perception +2.
  Dwarf: {
    lines: [
      'ability.cha applied: Ability Score Modifiers (Dwarf) racial -2',
      'ability.con applied: Ability Score Modifiers (Dwarf) racial 2',
      'ability.wis applied: Ability Score Modifiers (Dwarf) racial 2',
      'ac.other conditional: Defensive Training (Dwarf) dodge 4 {"situation":"giants"}',
      'attack.melee conditional: Hatred (Dwarf) racial 1 {"situation":{"local":"vs. humanoids of the goblinoid subtype"}}',
      'attack.melee conditional: Hatred (Dwarf) racial 1 {"situation":{"local":"vs. humanoids of the orc subtype"}}',
      'attack.ranged conditional: Hatred (Dwarf) racial 1 {"situation":{"local":"vs. humanoids of the goblinoid subtype"}}',
      'attack.ranged conditional: Hatred (Dwarf) racial 1 {"situation":{"local":"vs. humanoids of the orc subtype"}}',
      'cmd conditional: Stability (Dwarf) racial 4 {"situation":"bullRushGround"}',
      'cmd conditional: Stability (Dwarf) racial 4 {"situation":"tripGround"}',
      'save.fort conditional: Hardy racial 2 {"situation":"poison"}',
      'save.fort conditional: Hardy racial 2 {"situation":"spellLike"}',
      'save.fort conditional: Hardy racial 2 {"situation":"spells"}',
      'save.ref conditional: Hardy racial 2 {"situation":"poison"}',
      'save.ref conditional: Hardy racial 2 {"situation":"spellLike"}',
      'save.ref conditional: Hardy racial 2 {"situation":"spells"}',
      'save.will conditional: Hardy racial 2 {"situation":"poison"}',
      'save.will conditional: Hardy racial 2 {"situation":"spellLike"}',
      'save.will conditional: Hardy racial 2 {"situation":"spells"}',
      'skill.apr conditional: Greed (Dwarf) racial 2 {"situation":{"local":"to determine the price of nonmagical goods containing precious metals or gemstones"}}',
      'skill.per conditional: Stonecunning (Dwarf) untyped 2 {"situation":{"local":"to notice unusual stonework"}}',
      'speed.land applied: Dwarf base 20',
    ],
    totals: [
      'ability.cha = 8',
      'ability.con = 12',
      'ability.wis = 12',
      'ac.other = 0',
      'attack.melee = 0',
      'attack.ranged = 0',
      'cmd = 0',
      'save.fort = 0',
      'save.ref = 0',
      'save.will = 0',
      'skill.apr = 0',
      'skill.per = 1',
      'speed.land = 20',
    ],
  },
  // Elf (CRB p. 22): +2 Dex, +2 Int, −2 Con; Elven Immunities, Keen Senses
  // and Elven Magic once each.
  Elf: {
    lines: [
      'ability.con applied: Ability Score Modifiers (Elf) racial -2',
      'ability.dex applied: Ability Score Modifiers (Elf) racial 2',
      'ability.int applied: Ability Score Modifiers (Elf) racial 2',
      'casterLevel conditional: Elven Magic (Elf) racial 2 {"situation":"spellResistance"}',
      'save.fort conditional: Elven Immunities (Elf) racial 2 {"situation":"enchantment"}',
      'save.ref conditional: Elven Immunities (Elf) racial 2 {"situation":"enchantment"}',
      'save.will conditional: Elven Immunities (Elf) racial 2 {"situation":"enchantment"}',
      'skill.per applied: Keen Senses (Elf) racial 2',
      'skill.spl conditional: Elven Magic (Elf) racial 2 {"situation":"identifyMagicItems"}',
      'speed.land applied: Elf base 30',
    ],
    totals: [
      'ability.con = 8',
      'ability.dex = 12',
      'ability.int = 12',
      'casterLevel = 0',
      'save.fort = 0',
      'save.ref = 0',
      'save.will = 0',
      'skill.per = 2',
      'skill.spl = 1',
      'speed.land = 30',
    ],
  },
  // Gnome (CRB p. 23): +2 Con, +2 Cha, −2 Str; Defensive Training, Illusion
  // Resistance, Keen Senses, Gnome Magic and Hatred once each.
  Gnome: {
    lines: [
      'ability.cha applied: Ability Score Modifiers (Gnome) racial 2',
      'ability.con applied: Ability Score Modifiers (Gnome) racial 2',
      'ability.str applied: Ability Score Modifiers (Gnome) racial -2',
      'ac.other conditional: Defensive Training (Gnome) dodge 4 {"situation":"giants"}',
      'attack.melee conditional: Hatred (Gnome) untyped 1 {"situation":{"local":"vs. humanoids of the goblinoid subtype"}}',
      'attack.melee conditional: Hatred (Gnome) untyped 1 {"situation":{"local":"vs. humanoids of the reptilian subtype"}}',
      'attack.ranged conditional: Hatred (Gnome) untyped 1 {"situation":{"local":"vs. humanoids of the goblinoid subtype"}}',
      'attack.ranged conditional: Hatred (Gnome) untyped 1 {"situation":{"local":"vs. humanoids of the reptilian subtype"}}',
      'save.fort conditional: Illusion Resistance racial 2 {"situation":"illusions"}',
      'save.ref conditional: Illusion Resistance racial 2 {"situation":"illusions"}',
      'save.will conditional: Illusion Resistance racial 2 {"situation":"illusions"}',
      'skill.per applied: Keen Senses (Gnome) racial 2',
      'speed.land applied: Gnome base 20',
      // Gnome Magic's +1 to illusion spell DCs applies only to an illusion
      // spell's DC, so a sheet with no spell lists it as excluded.
      'spellDC excluded: Gnome Magic (Gnome) untyped 1 {"school":"illusion"}',
    ],
    totals: [
      'ability.cha = 12',
      'ability.con = 12',
      'ability.str = 8',
      'ac.other = 1',
      'attack.melee = 0',
      'attack.ranged = 0',
      'save.fort = 0',
      'save.ref = 0',
      'save.will = 0',
      'skill.per = 2',
      'speed.land = 20',
      'spellDC = 0',
    ],
  },
  // Half-Elf (CRB p. 24): +2 to one chosen ability, Strength here; Elven
  // Immunities and Keen Senses once each.
  'Half-Elf': {
    lines: [
      'ability.str applied: +2 to One Ability Score (Half-Elf) racial 2',
      'save.fort conditional: Elven Immunities (Half-Elf) racial 2 {"situation":"enchantment"}',
      'save.ref conditional: Elven Immunities (Half-Elf) racial 2 {"situation":"enchantment"}',
      'save.will conditional: Elven Immunities (Half-Elf) racial 2 {"situation":"enchantment"}',
      'skill.per applied: Keen Senses (Half-Elf) racial 2',
      'speed.land applied: Half-Elf base 30',
    ],
    totals: [
      'ability.str = 12',
      'save.fort = 0',
      'save.ref = 0',
      'save.will = 0',
      'skill.per = 2',
      'speed.land = 30',
    ],
  },
  // Half-Orc (CRB p. 25): +2 to one chosen ability, Strength here;
  // Intimidating once.
  'Half-Orc': {
    lines: [
      'ability.str applied: +2 to One Ability Score (Half-Orc) racial 2',
      'skill.int applied: Intimidating racial 2',
      'speed.land applied: Half-Orc base 30',
    ],
    totals: ['ability.str = 12', 'skill.int = 2', 'speed.land = 30'],
  },
  // Halfling (CRB p. 26): +2 Dex, +2 Cha, −2 Str; Fearless, Halfling Luck,
  // Sure-Footed and Keen Senses once each.
  Halfling: {
    lines: [
      'ability.cha applied: Ability Score Modifiers (Halfling) racial 2',
      'ability.dex applied: Ability Score Modifiers (Halfling) racial 2',
      'ability.str applied: Ability Score Modifiers (Halfling) racial -2',
      'save.fort applied: Halfling Luck racial 1',
      'save.fort conditional: Fearless (Halfling) racial 2 {"situation":"fear"}',
      'save.ref applied: Halfling Luck racial 1',
      'save.ref conditional: Fearless (Halfling) racial 2 {"situation":"fear"}',
      'save.will applied: Halfling Luck racial 1',
      'save.will conditional: Fearless (Halfling) racial 2 {"situation":"fear"}',
      'skill.acr applied: Sure-Footed racial 2',
      'skill.clm applied: Sure-Footed racial 2',
      'skill.per applied: Keen Senses (Halfling) racial 2',
      'speed.land applied: Halfling base 20',
    ],
    totals: [
      'ability.cha = 12',
      'ability.dex = 12',
      'ability.str = 8',
      'save.fort = 1',
      'save.ref = 1',
      'save.will = 1',
      'skill.acr = 3',
      'skill.clm = 1',
      'skill.per = 2',
      'speed.land = 20',
    ],
  },
  // Human (CRB p. 27): +2 to one chosen ability, Strength here.
  Human: {
    lines: [
      'ability.str applied: +2 to One Ability Score (Human) racial 2',
      'speed.land applied: Human base 30',
    ],
    totals: ['ability.str = 12', 'speed.land = 30'],
  },
  // Tiefling (ARG p. 251): +2 Dex, +2 Int, −2 Cha; Skilled once.
  Tiefling: {
    lines: [
      'ability.cha applied: Ability Score Modifiers (Tiefling) racial -2',
      'ability.dex applied: Ability Score Modifiers (Tiefling) racial 2',
      'ability.int applied: Ability Score Modifiers (Tiefling) racial 2',
      'skill.blf applied: Skilled (Tiefling) racial 2',
      'skill.ste applied: Skilled (Tiefling) racial 2',
      'speed.land applied: Tiefling base 30',
    ],
    totals: [
      'ability.cha = 8',
      'ability.dex = 12',
      'ability.int = 12',
      'skill.blf = 1',
      'skill.ste = 3',
      'speed.land = 30',
    ],
  },
};

/** Each released race's own body: its kind facts and the traits it grants. */
const raceDetails: Record<
  RaceName,
  { size: string; creatureTypes: string[]; creatureSubtypes: string[] }
> = {
  Dwarf: {
    size: 'medium',
    creatureTypes: ['humanoid'],
    creatureSubtypes: ['dwarf'],
  },
  Elf: {
    size: 'medium',
    creatureTypes: ['humanoid'],
    creatureSubtypes: ['elf'],
  },
  Gnome: {
    size: 'small',
    creatureTypes: ['humanoid'],
    creatureSubtypes: ['gnome'],
  },
  'Half-Elf': {
    size: 'medium',
    creatureTypes: ['humanoid'],
    creatureSubtypes: ['human', 'elf'],
  },
  'Half-Orc': {
    size: 'medium',
    creatureTypes: ['humanoid'],
    creatureSubtypes: ['human', 'orc'],
  },
  Halfling: {
    size: 'small',
    creatureTypes: ['humanoid'],
    creatureSubtypes: ['halfling'],
  },
  Human: {
    size: 'medium',
    creatureTypes: ['humanoid'],
    creatureSubtypes: ['human'],
  },
  Tiefling: {
    size: 'medium',
    creatureTypes: ['outsider'],
    creatureSubtypes: ['native'],
  },
};

/** The races whose ability changes live on a generated ability score trait. */
const generated: readonly RaceName[] = [
  'Dwarf',
  'Elf',
  'Gnome',
  'Halfling',
  'Tiefling',
];

test.each(raceNames)(
  'the released %s carries only its land speed and grants its standard traits',
  (name) => {
    const payload = releasedPayload(races[name].key);
    // No ability change and no trait's Modifier lives on the race itself.
    expect(payload.modifiers).toEqual(raceModifiers[name]);
    expect(payload.detail).toEqual({
      kind: 'race',
      racialHitDice: 0,
      ...raceDetails[name],
      racialTraits: [
        ...(generated.includes(name)
          ? [`local/race-ability-scores/${races[name].key}`]
          : []),
        ...races[name].traits,
      ],
    });
  },
);

test.each(raceNames.map((name, index) => [name, index + 1] as const))(
  'a saved %s sheet shows each published ability change and each standard trait Modifier once',
  async (name, number) => {
    expect(contributions(await raceSheet(name, number))).toEqual(
      expected[name],
    );
  },
  slow,
);

/**
 * Each race and trait definition of the eight in the full build, as the
 * release labels it: its verification (state and reasons) and every
 * unsupported issue whole (each field, retained game content included, with
 * its value), each as JSON with sorted keys. Literals written from the full
 * build's admitted definitions (`race-hold-740/parity.txt`), not from this
 * release.
 */
const fullBuildLabels = [
  'local/race-ability-scores/pf1/Hf31mrYb3uucNyLO verification {"reasons":["outside the launch inventory"],"state":"unverified"}',
  'local/race-ability-scores/pf1/NgIhxRI0axrf3fcO verification {"reasons":["outside the launch inventory"],"state":"unverified"}',
  'local/race-ability-scores/pf1/efwHEwjvL9Z94MJI verification {"reasons":["outside the launch inventory"],"state":"unverified"}',
  'local/race-ability-scores/pf1/nEltI9y37rKJTeWo verification {"reasons":["outside the launch inventory"],"state":"unverified"}',
  'local/race-ability-scores/pf1/nVjKDLZSRONzYm8f verification {"reasons":["outside the launch inventory"],"state":"unverified"}',
  'pf1-content/1HOWCThotIz5ztx0 verification {"state":"verified"}',
  'pf1-content/2F4IRW8AAicQ3VYc verification {"state":"verified"}',
  'pf1-content/3HbUyHrEVeDiTH1d unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"languages":["common","elven"]}}',
  'pf1-content/3HbUyHrEVeDiTH1d verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/6JCG0ei0s0ossrtx verification {"state":"verified"}',
  'pf1-content/748xpeIEFeiucTjV verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/ACFSI8aOJAYr89QM unsupported {"field":"changes","reason":"Foundry\'s `set` operator replaces a value; it is not an additive Modifier and contributes nothing.","value":{"formula":"60","operator":"set","target":"sensedv","type":"base"}}',
  'pf1-content/ACFSI8aOJAYr89QM verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/AKuDJrwJUZULsJcS verification {"state":"verified"}',
  'pf1-content/AO5nhhUfI1b4M37H verification {"state":"verified"}',
  'pf1-content/BFszTUJLlDS1ZDB8 verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/BoKaaVK4wgIJW1i9 unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"actions":[{"_id":"T62z6pPpndJIGjBT","activation":{"type":"standard","unchained":{"cost":2,"type":"action"}},"description":"<p><a href=\\"catalog:pf1/tsndfcfijmgxs37p\\">darkness</a></p><p>This spell causes an object to radiate <em>darkness</em> out to a @Distance[20 ft;dual] radius. This <em>darkness</em> causes the illumination level in the area to drop one step, from bright light to normal light, from normal light to dim light, or from dim light to <em>darkness</em>. This spell has no effect in an area that is already dark. Creatures with light vulnerability or sensitivity take no penalties in normal light. All creatures gain concealment (20% miss chance) in dim light. All creatures gain total concealment (50% miss chance) in <em>darkness</em>.</p><p>Creatures with darkvision can see in an area of dim light or <em>darkness</em> without penalty. Nonmagical sources of light, such as torches and lanterns, do not increase the light level in an area of <em>darkness</em>. Magical light sources only increase the light level in an area if they are of a higher spell level than <em>darkness</em>.</p><p>If <em>darkness</em> is cast on a small object that is then placed inside or under a lightproof covering, the spell\'s effect is blocked until the covering is removed.</p><p>This spell does not stack with itself. <em>Darkness</em> can be used to counter or dispel any light spell of equal or lower spell level.</p>","duration":{"dismiss":true,"units":"minute","value":"@attributes.hd.total"},"name":"Darkness","range":{"units":"touch"},"target":{"value":"Object touched"}}],"uses":{"maxFormula":"1","per":"day","value":1}}}',
  'pf1-content/BoKaaVK4wgIJW1i9 verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/CcJc9pWgmHCgTmGO verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/FD2SILZXcIMjauvr verification {"state":"verified"}',
  'pf1-content/GS07eqHZBCT979tA unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"weaponProf":["Longbow","Composite Longbow","Shortbow","Composite Shortbow","Longsword","Rapier"]}}',
  'pf1-content/GS07eqHZBCT979tA unsupported {"field":"weaponProf","reason":"Weapon familiarity name matches no pinned weapon base type; it stays prose.","value":"Composite Longbow"}',
  'pf1-content/GS07eqHZBCT979tA unsupported {"field":"weaponProf","reason":"Weapon familiarity name matches no pinned weapon base type; it stays prose.","value":"Composite Shortbow"}',
  'pf1-content/GS07eqHZBCT979tA verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/GfQrx1OHTdOIVAWb unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"weaponProf":["Battleaxe","Heavy Pick","Warhammer"]}}',
  'pf1-content/GfQrx1OHTdOIVAWb verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/HVI7FNwj2ng10qtj verification {"state":"verified"}',
  'pf1-content/I8Zy5iy8HpAxBZQb verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/IQ5vHUbNbGqVaVV5 verification {"state":"verified"}',
  'pf1-content/IuApwtNYMYMTabOZ unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"languages":["common","elven"]}}',
  'pf1-content/IuApwtNYMYMTabOZ verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/JWzMBJeAQYDav9gw verification {"state":"verified"}',
  'pf1-content/JsvoElxHBPdle8s8 unsupported {"field":"changes","reason":"The race\'s own base speed gives land speed; this racial trait\'s speed change stays prose.","value":{"formula":"20","operator":"set","target":"landSpeed","type":"base"}}',
  'pf1-content/JsvoElxHBPdle8s8 verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/JtJKg8vV58UJ6m1m verification {"state":"verified"}',
  'pf1-content/L4yOFpviuO9WvCyT verification {"state":"verified"}',
  'pf1-content/LcZE7cPw87DMzJYl unsupported {"field":"changes","reason":"Unmapped target, bonus type, formula or calculation-stage dependency; contributes nothing.","value":{"formula":"2","target":"","type":"racial"}}',
  'pf1-content/LcZE7cPw87DMzJYl verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/LwDcZanOEHqVaYoh verification {"state":"verified"}',
  'pf1-content/MiPbhGqPRX7H4C7a unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"actions":[{"_id":"Vu3vsNWOHSnaKJZD","activation":{"type":"standard","unchained":{"cost":2,"type":"action"}},"area":"10 ft (3 m) radius area","description":"<p><a href=\\"catalog:pf1/zymaptg3vmnvfvxl\\">dancing lights</a></p><p>Depending on the version selected, you create up to four lights that resemble lanterns or torches (and cast that amount of light), or up to four glowing spheres of light (which look like will-o\'-wisps), or one faintly glowing, vaguely humanoid shape. The dancing lights must stay within a @Distance[10 ft;dual]-radius area in relation to each other but otherwise move as you desire (no concentration required): forward or back, up or down, straight or turning corners, or the like. The lights can move up to @Distance[100 ft;dual] per round. A light winks out if the distance between you and it exceeds the spell\'s range.</p><p>You can only have one dancing lights spell active at any one time. If you cast this spell while another casting is still in effect, the previous casting is dispelled. If you make this spell permanent, it does not count against this limit.</p><p>Dancing lights can be made permanent with a permanency spell.</p>","duration":{"units":"minute","value":"1"},"name":"Dancing Lights","range":{"units":"medium","value":"@attributes.hd.total * 10 +100"},"target":{"value":"up to 4 lights"},"uses":{"self":{"maxFormula":"gte(@abilities.cha.total, 11)","per":"day","value":1}}},{"_id":"AbY2AvU6kjKTcM9N","activation":{"type":"standard","unchained":{"cost":2,"type":"action"}},"description":"<p><a href=\\"catalog:pf1/mtxqp85izkb20djq\\">ghost sound</a>,</p><p>Ghost sound allows you to create a volume of sound that rises, recedes, approaches, or remains at a fixed place. You choose what type of sound ghost sound creates when casting it and cannot thereafter change the sound\'s basic character.</p><p>The volume of sound created depends on your level. You can produce as much noise as four normal humans per caster level (maximum 40 humans). Thus, talking, singing, shouting, walking, marching, or running sounds can be created. The noise a ghost sound spell produces can be virtually any type of sound within the volume limit. A horde of rats running and squeaking is about the same volume as eight humans running and shouting. A roaring lion is equal to the noise from 16 humans, while a roaring dragon is equal to the noise from 32 humans. Anyone who hears a ghost sound receives a Will save to disbelieve.</p><p>Ghost sound can enhance the effectiveness of a silent image spell.</p>","duration":{"units":"round","value":"@attributes.hd.total"},"name":"Ghost Sound","notes":{"effect":["Save DC includes the +1 benefit provided by this trait"]},"range":{"units":"close","value":"floor(@attributes.hd.total / 2) * 5 + 25"},"save":{"dc":"@abilities.cha.mod +10 + 1","description":"Disbelief","type":"will"},"uses":{"self":{"maxFormula":"gte(@abilities.cha.total, 11)","per":"day","value":1}}},{"_id":"ot9zzFzleIoAKruh","activation":{"type":"standard","unchained":{"cost":2,"type":"action"}},"description":"<p><a href=\\"catalog:pf1/a6isom7wx0nmhwfp\\">prestidigitation</a>.</p><p>Prestidigitations are minor tricks that novice spellcasters use for practice. Once cast, a prestidigitation spell enables you to perform simple magical effects for 1 hour. The effects are minor and have severe limitations. A prestidigitation can slowly lift @Weight[1;dual] of material. It can color, clean, or soil items in a @Distance[1 ft;dual] cube each round. It can chill, warm, or flavor @Weight[1;dual] of nonliving material. It cannot deal damage or affect the concentration of spellcasters. Prestidigitation can create small objects, but they look crude and artificial. The materials created by a prestidigitation spell are extremely fragile, and they cannot be used as tools, weapons, or spell components. Finally, prestidigitation lacks the power to duplicate any other spell effects. Any actual change to an object (beyond just moving, cleaning, or soiling it) persists only 1 hour.</p>","duration":{"units":"hour","value":"1"},"name":"Prestidigitation","range":{"units":"spec","value":"10 ft (3 m)"},"uses":{"self":{"maxFormula":"gte(@abilities.cha.total, 11)","per":"day","value":1}}},{"_id":"EOxmYkGUaLoQoHrl","activation":{"type":"standard","unchained":{"cost":2,"type":"action"}},"description":"<p><a href=\\"catalog:pf1/ct9fhh8uawn8e4md\\">speak with animals</a>.</p><p>You can ask questions of and receive answers from animals, but the spell doesn\'t make them any more friendly than normal. Wary and cunning animals are likely to be terse and evasive, while the more stupid ones make inane comments. If an animal is friendly toward you, it may do some favor or service for you.</p>","duration":{"units":"minute","value":"@attributes.hd.total"},"name":"Speak with Animals","range":{"units":"personal"},"target":{"value":"you"},"uses":{"self":{"maxFormula":"gte(@abilities.cha.total, 11)","per":"day","value":1}}}],"uses":{"maxFormula":"4 * gte(@abilities.cha.total, 11)","value":0}}}',
  'pf1-content/MiPbhGqPRX7H4C7a verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/OyIvyI3x7V5HIzZL unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"actions":[{"_id":"SPaNGzEuZVRYaTmi","activation":{"type":"nonaction","unchained":{"type":"nonaction"}},"duration":{"units":"inst"},"name":"Orc Ferocity","range":{"units":"personal"}}],"uses":{"maxFormula":"1","per":"day","value":1}}}',
  'pf1-content/OyIvyI3x7V5HIzZL verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/Pe7olUqkJIbDGl4q unsupported {"field":"changes","reason":"The race\'s own base speed gives land speed; this racial trait\'s speed change stays prose.","value":{"formula":"20","operator":"set","target":"landSpeed","type":"base"}}',
  'pf1-content/Pe7olUqkJIbDGl4q verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/PrbroPUHndaGtsXZ unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"languages":["common"]}}',
  'pf1-content/PrbroPUHndaGtsXZ verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/T4PaZ33R29gTAFaT verification {"state":"verified"}',
  'pf1-content/UawXK40Ix4vmfMkY verification {"state":"verified"}',
  'pf1-content/VHmuEYXmx81Q5EmC verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/VKPGN4SPNATBrToA unsupported {"field":"changes","reason":"Foundry\'s `set` operator replaces a value; it is not an additive Modifier and contributes nothing.","value":{"formula":"60","operator":"set","target":"sensedv","type":"base"}}',
  'pf1-content/VKPGN4SPNATBrToA verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/WOF6A7695wxFO2ie verification {"state":"verified"}',
  'pf1-content/X3ixmmB9S07XqKNX verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/XVo4DApULZaETYcz verification {"state":"verified"}',
  'pf1-content/YHwpeek5IHtcZNDF verification {"state":"verified"}',
  'pf1-content/YMocjN3SlwHoQgW1 unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"languages":["common","halfling"]}}',
  'pf1-content/YMocjN3SlwHoQgW1 verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/ZaTEe0kZxKJuYYjT unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"languages":["common","gnome","sylvan"]}}',
  'pf1-content/ZaTEe0kZxKJuYYjT verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/bRO90tmeaH1tFi2g verification {"state":"verified"}',
  'pf1-content/cOod8wThcNc0expZ unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"weaponProf":["Sling"]}}',
  'pf1-content/cOod8wThcNc0expZ verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/eNIYJNbM6UL7OdyE unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"languages":["common"]}}',
  'pf1-content/eNIYJNbM6UL7OdyE verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/iB5aNUyJPWjxx3tx unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"languages":["common","orc"]}}',
  'pf1-content/iB5aNUyJPWjxx3tx verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/iBCPIWFExt679Zhh verification {"state":"verified"}',
  'pf1-content/ikQ2BoHJlx4zYGvB verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/mPD0yR9P3IGAC6nJ verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/oTQL4P3IdoJQAkOB verification {"state":"verified"}',
  'pf1-content/orOAYDkNl4pqYWA4 verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/qoCLqjadKmJEN9R7 verification {"state":"verified"}',
  'pf1-content/rBKJCVwy3X2VjFdU unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"languages":["common","dwarven"]}}',
  'pf1-content/rBKJCVwy3X2VjFdU verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/rzYk40R1rWSfay4a verification {"state":"verified"}',
  'pf1-content/sFlDW97gf1FHn217 unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"weaponProf":["Greataxe","Falchion"]}}',
  'pf1-content/sFlDW97gf1FHn217 verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/sSs0BK09PLxjbkAa verification {"state":"verified"}',
  'pf1-content/srOpqbXesXBuvTqe verification {"state":"verified"}',
  'pf1-content/uAJ9hLZYdH2JX7J8 verification {"state":"verified"}',
  'pf1-content/wZZzaSmiF8hTuRo7 unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"links":{"supplements":[]}}}',
  'pf1-content/wZZzaSmiF8hTuRo7 verification {"state":"verified"}',
  'pf1-content/xeEmYqR3IUXoby9x unsupported {"field":"changes","reason":"Foundry\'s `set` operator replaces a value; it is not an additive Modifier and contributes nothing.","value":{"formula":"60","operator":"set","target":"sensedv","type":"base"}}',
  'pf1-content/xeEmYqR3IUXoby9x verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/xwr9DBDmvGMYHcut unsupported {"field":"changes","reason":"The race\'s own base speed gives land speed; this racial trait\'s speed change stays prose.","value":{"formula":"20","operator":"set","target":"landSpeed","type":"base"}}',
  'pf1-content/xwr9DBDmvGMYHcut verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1-content/yQvZ03xcsuM8b595 verification {"state":"verified"}',
  'pf1-content/yUhK1WYx2tDgdCvZ unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"creatureSubtypes":["native"],"creatureTypes":["outsider"]}}',
  'pf1-content/yUhK1WYx2tDgdCvZ verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1/Hf31mrYb3uucNyLO unsupported {"field":"curation.mechanics","reason":"Movement is not mapped from the source description. Halfling martial classification requires structured facts; Fearless explicit stacking is reviewed."}',
  'pf1/Hf31mrYb3uucNyLO unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"creatureSubtypes":["halfling"],"creatureTypes":["humanoid"],"languages":["common","halfling"],"speeds":{"land":20}}}',
  'pf1/Hf31mrYb3uucNyLO verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1/NgIhxRI0axrf3fcO unsupported {"field":"curation.mechanics","reason":"Movement is not mapped from the source description. Elven martial classification requires structured proficiency facts."}',
  'pf1/NgIhxRI0axrf3fcO unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"creatureSubtypes":["elf"],"creatureTypes":["humanoid"],"languages":["common","elven"],"speeds":{"land":30},"weaponProf":["Longbow","Longsword","Rapier","Shortbow"]}}',
  'pf1/NgIhxRI0axrf3fcO verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1/cCepRrfH5SalFfT4 unsupported {"field":"curation.mechanics","reason":"Movement is not mapped from the source description."}',
  'pf1/cCepRrfH5SalFfT4 unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"creatureSubtypes":["human","elf"],"creatureTypes":["humanoid"],"languages":["common","elven"],"links":{"supplements":[{"uuid":"Compendium.pf1.feats.Item.7zJTztNW7hdaqjKc"}]},"speeds":{"land":30}}}',
  'pf1/cCepRrfH5SalFfT4 verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1/dCAXgdA6Db1Z3ccz unsupported {"field":"curation.mechanics","reason":"Movement is not mapped from the source description. Orc martial classification requires structured proficiency facts."}',
  'pf1/dCAXgdA6Db1Z3ccz unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"creatureSubtypes":["human","orc"],"creatureTypes":["humanoid"],"languages":["common","orc"],"speeds":{"land":30},"weaponProf":["Greataxe","Falchion"]}}',
  'pf1/dCAXgdA6Db1Z3ccz verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1/e6IaBxKgMxy1yKlr unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"creatureSubtypes":["human"],"creatureTypes":["humanoid"],"languages":["common"],"speeds":{"land":30}}}',
  'pf1/e6IaBxKgMxy1yKlr verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1/efwHEwjvL9Z94MJI unsupported {"field":"curation.mechanics","reason":"Movement is not mapped from the source description. Obsessive needs a chosen Craft or Profession specialty; weapon familiarity needs structured facts."}',
  'pf1/efwHEwjvL9Z94MJI unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"creatureSubtypes":["gnome"],"creatureTypes":["humanoid"],"languages":["common","gnome","sylvan"],"speeds":{"land":20}}}',
  'pf1/efwHEwjvL9Z94MJI verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1/nEltI9y37rKJTeWo unsupported {"field":"curation.mechanics","reason":"Movement is not mapped from the source description. Dwarven martial classification requires structured proficiency facts."}',
  'pf1/nEltI9y37rKJTeWo unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"creatureSubtypes":["dwarf"],"creatureTypes":["humanoid"],"languages":["common","dwarven"],"speeds":{"land":20},"weaponProf":["Battle Axe","Heavy Pick","Warhammer"]}}',
  'pf1/nEltI9y37rKJTeWo verification {"reasons":["unproven mechanism"],"state":"unverified"}',
  'pf1/nVjKDLZSRONzYm8f unsupported {"field":"gameContent","reason":"Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.","value":{"creatureSubtypes":["native"],"creatureTypes":["outsider"],"languages":["common"],"speeds":{"land":30}}}',
  'pf1/nVjKDLZSRONzYm8f verification {"reasons":["unproven mechanism"],"state":"unverified"}',
];

/**
 * A value as JSON with every object's keys sorted, so one issue or label has
 * one spelling.
 */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (isObject(value))
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(',')}}`;
  return JSON.stringify(value);
}

/**
 * A released definition's verification and each of its unsupported issues,
 * whole, as `fullBuildLabels` lists them.
 */
function labelLines(key: string) {
  const payload = releasedPayload(key);
  return [
    `${key} verification ${canonicalJson(payload.verification)}`,
    ...z
      .array(z.unknown())
      .parse(payload.unsupported ?? [])
      .map((issue) => `${key} unsupported ${canonicalJson(issue)}`),
  ];
}

test('no race or trait definition of the eight carries an unsupported issue or a verification reason the full build does not', () => {
  const keys = raceNames.flatMap((name) => [
    races[name].key,
    ...(generated.includes(name)
      ? [`local/race-ability-scores/${races[name].key}`]
      : []),
    ...races[name].traits,
  ]);
  expect(new Set(keys).size).toBe(72);
  expect(keys.flatMap(labelLines).sort()).toEqual(fullBuildLabels);
});

/** The weapons the Dwarf's and the Half-Orc's Weapon Familiarity name, from their pinned weapon records. */
const familiarity = [
  [
    'Dwarf',
    9,
    [
      'Weapon Familiarity (Dwarf) {"baseType":"Battle Axe"}',
      'Weapon Familiarity (Dwarf) {"baseType":"Heavy Pick"}',
      'Weapon Familiarity (Dwarf) {"baseType":"Warhammer"}',
    ],
  ],
  [
    'Half-Orc',
    10,
    [
      'Weapon Familiarity (Half-Orc) {"baseType":"Falchion"}',
      'Weapon Familiarity (Half-Orc) {"baseType":"Greataxe"}',
    ],
  ],
] as const;

test.each(familiarity)(
  "a saved %s sheet's Weapon Familiarity gives each of its weapons once",
  async (name, number, grants) => {
    const sheet = await raceSheet(name, number);
    expect(
      sheet.calculated.proficiencies.grants
        .map(
          ({ name: entry, proficiency }) =>
            `${entry} ${JSON.stringify(proficiency)}`,
        )
        .sort(),
    ).toEqual(grants);
  },
  slow,
);

type Modifiers = ReleasedModifier[];
type ReleasedModifier = {
  target: string;
  bonusType: string;
  value: number;
  condition?: unknown;
};

/**
 * Replaces the Modifiers of a definition's body in the active release 1, as
 * a release built with that body would carry them, for the length of `run`.
 */
async function withModifiers(
  key: string,
  change: (modifiers: Modifiers) => Modifiers,
  run: () => Promise<void>,
) {
  const row = await fixture.t.run(async (ctx) => {
    const release = await ctx.db
      .query('catalogRelease')
      .withIndex('by_releaseNumber', (q) => q.eq('releaseNumber', 1))
      .unique();
    if (!release) throw new Error('No release 1');
    return ctx.db
      .query('catalogReleaseRow')
      .withIndex('by_releaseId_and_kind_and_key', (q) =>
        q.eq('releaseId', release._id).eq('kind', 'definition').eq('key', key),
      )
      .unique();
  });
  if (!row || !isObject(row.payload) || !Array.isArray(row.payload.modifiers))
    throw new Error(`No released body for ${key}`);
  const before = row.payload;
  const patch = (payload: unknown) =>
    fixture.t.run((ctx) =>
      ctx.db.patch('catalogReleaseRow', row._id, {
        payload,
      } as Partial<Doc<'catalogReleaseRow'>>),
    );
  await patch({
    ...before,
    modifiers: change(before.modifiers as Modifiers),
  });
  try {
    await run();
  } finally {
    await patch(before);
  }
}

test(
  'mutation: an ability change left on the race as well as on its trait fails the Dwarf case',
  async () => {
    await withModifiers(
      races.Dwarf.key,
      (modifiers) => [
        ...modifiers,
        { target: 'ability.con', bonusType: 'racial', value: 2 },
      ],
      async () => {
        const { lines } = contributions(await raceSheet('Dwarf', 21));
        expect(lines).not.toEqual(expected.Dwarf.lines);
        // The Constitution change shows twice: once from the trait, once
        // from the race.
        expect(
          lines
            .filter((line) => line.startsWith('ability.con '))
            .map((line) => line.replace(/^ability\.con \w+: /, ''))
            .sort(),
        ).toEqual([
          'Ability Score Modifiers (Dwarf) racial 2',
          'Dwarf racial 2',
        ]);
      },
    );
  },
  slow,
);

test(
  'mutation: a race note record repeating a trait Modifier fails the Elf case',
  async () => {
    await withModifiers(
      races.Elf.key,
      (modifiers) => [
        ...modifiers,
        { target: 'skill.per', bonusType: 'racial', value: 2 },
      ],
      async () => {
        const { lines } = contributions(await raceSheet('Elf', 22));
        expect(lines).not.toEqual(expected.Elf.lines);
        // Perception shows Keen Senses' +2 and the race's copy of it.
        expect(
          lines.filter((line) => line.startsWith('skill.per ')),
        ).toHaveLength(2);
      },
    );
  },
  slow,
);

test(
  "mutation: IM-05's Stonecunning note counted again on the Dwarf fails the Dwarf case",
  async () => {
    await withModifiers(
      races.Dwarf.key,
      (modifiers) => [
        ...modifiers,
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 2,
          condition: { situation: { local: 'to notice unusual stonework' } },
        },
      ],
      async () => {
        const sheet = contributions(await raceSheet('Dwarf', 23));
        expect(sheet).not.toEqual(expected.Dwarf);
        expect(
          sheet.lines.filter((line) => line.startsWith('skill.per ')),
        ).toHaveLength(2);
      },
    );
  },
  slow,
);

test(
  "mutation: a second copy of a trait's Modifier fails the Halfling case",
  async () => {
    await withModifiers(
      'pf1-content/HVI7FNwj2ng10qtj',
      (modifiers) => [...modifiers, ...modifiers],
      async () => {
        const { lines } = contributions(await raceSheet('Halfling', 24));
        expect(lines).not.toEqual(expected.Halfling.lines);
      },
    );
  },
  slow,
);
