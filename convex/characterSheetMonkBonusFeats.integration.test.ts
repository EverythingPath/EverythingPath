/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import buildsJson from '../scripts/catalog/party/party-builds.json' with { type: 'json' };
import {
  parsePartyBuilds,
  type PartyCharacter,
} from '../scripts/catalog/party/party-builds';
import { releaseFixture } from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { selectCharacterAuthority } from '../tests/character-authority';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';

// monk-bonus-feat-slots (PRD #251, LA1/LA5): a released monk's bonus feat
// slots, each with the printed named list for its level and the feats'
// prerequisites waived (`scripts/catalog/pcgen/schedule-slots.ts`, the two
// monk rules; `class-schedules.ts` `withSlot`). On the party release
// narrowed to characters 6 and 7, a player in an ORDINARY campaign (no
// fixture seeds) builds imported monks through the public functions. Every
// expected line is derived from the printed rule in its comment, never read
// from the calculation. Characters by number only.
//
// Core Rulebook coreRulebook/classes/monk.html:402 (Pathfinder Unchained
// unchained/classes/monk.html:409 prints the same): "At 1st level, 2nd level,
// and every 4 levels thereafter, a monk may select a bonus feat. These feats
// must be taken from the following list: Catch Off-Guard, Combat Reflexes,
// Deflect Arrows, Dodge, Improved Grapple, Scorpion Style, and Throw
// Anything. At 6th level, the following feats are added to the list:
// Gorgon's Fist, Improved Bull Rush, Improved Disarm, Improved Feint,
// Improved Trip, and Mobility. At 10th level, the following feats are added
// to the list: Improved Critical, Medusa's Wrath, Snatch Arrows, and Spring
// Attack. A monk need not have any of the prerequisites normally required
// for these feats to select them." The party release holds only the Core
// Monk; the Unchained Monk's rows are proven in
// `tests/catalog/class-schedules.test.ts`.
//
// Every sheet has Str 14, Dex 10, Con 12, Int 10, Wis 14, Cha 10 (the
// test's own; no committed file gives 6's or 7's scores). Dex 10 misses
// Dodge's "Dex 13" (CRB feats.html, Dodge); Power Attack needs "Str 13, base
// attack bonus +1", which a Monk 1 (base attack bonus +0) misses.

const modules = import.meta.glob('./**/*.ts');
const slow = 600_000;

const monkKey = 'pf1/W8dxwZ1CZiwLKsqr';
/** Bonus Feat (MNK): the acquisition, the 1st-level row. */
const acquisition = 'pf1/VjHjPja5QABBgRvR';
/** The row at a monk level: the acquisition at 1st, else its increment. */
const rowKey = (classLevel: number) =>
  classLevel === 1
    ? acquisition
    : `everythingpath/monk-bonus-feat-${classLevel}`;

/** The printed list's feats by name (pf1 418761d2 packs/feats), by the level that adds them. */
const listed = {
  1: {
    'Catch Off-Guard': 'pf1/bZ1YdzkT8NtRIEJ4',
    'Combat Reflexes': 'pf1/h9nHYLxXvIXBTmup',
    'Deflect Arrows': 'pf1/ACEQfonKVqh0fwkK',
    Dodge: 'pf1/JreaiTHdyWFNj3Tb',
    'Improved Grapple': 'pf1/ZmQkRk93nbHxsQSt',
    'Scorpion Style': 'pf1/2AfSIVge3bg8r6wr',
    'Throw Anything': 'pf1/gGfXQq0IZrxdcZDx',
  },
  6: {
    "Gorgon's Fist": 'pf1/nhUawPP4jfED3CYV',
    'Improved Bull Rush': 'pf1/dn2KgHFQRbuoNRx0',
    'Improved Disarm': 'pf1/711B9WNFgpdDKKf2',
    'Improved Feint': 'pf1/tocde3sKG1O3GKgd',
    'Improved Trip': 'pf1/gTrGPxzN054GfpkM',
    Mobility: 'pf1/R7L4SlGRlnThqFrP',
  },
  10: {
    'Improved Critical': 'pf1/TbOPtIL8Fv8obXtP',
    "Medusa's Wrath": 'pf1/sOCyCmNxe2MBbEaI',
    'Snatch Arrows': 'pf1/bHcqTC4Lf3aVl3VO',
    'Spring Attack': 'pf1/ugQyUpqPBDsqLyra',
  },
} as const;
/** The list's names at a monk level, sorted. */
const listAt = (classLevel: number) =>
  Object.entries(listed)
    .filter(([addedAt]) => Number(addedAt) <= classLevel)
    .flatMap(([, feats]) => Object.keys(feats))
    .sort();
const featKeys = { ...listed[1], ...listed[6], ...listed[10] };
const powerAttack = 'pf1/FUW5mIXHNBBIQ1Sq';

const scores = {
  strength: 14,
  dexterity: 10,
  constitution: 12,
  intelligence: 10,
  wisdom: 14,
  charisma: 10,
};

const builds = parsePartyBuilds(buildsJson);
function partyBuild(id: '6' | '7') {
  const found = builds.characters.find(
    (row): row is Extract<PartyCharacter, { kind: 'character' }> =>
      row.id === id && row.kind === 'character',
  );
  if (found?.levels.kind !== 'written')
    throw new Error(`Character ${id} has no written levels`);
  return { ...found, levels: found.levels };
}
/** The matched keys a party build names in every group but its spells. */
function partyKeys(build: ReturnType<typeof partyBuild>) {
  return [
    ...(build.race.kind === 'matched' ? [build.race.key] : []),
    ...Object.entries(build.keys)
      .filter(([group]) => group !== 'spells')
      .flatMap(([, entries]) =>
        (entries ?? []).flatMap((entry) =>
          entry.kind === 'matched' ? [entry.key] : [],
        ),
      ),
  ];
}

let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>>;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
let ordinary: Id<'campaign'>;
/** Each released global row by its stable key: its ID and name. */
let released: Map<string, { id: Id<'catalogEntry'>; name: string }>;

beforeAll(async () => {
  builder = await createPartyReleaseBuilder(['6', '7']);
  const first = await builder.build({ number: 1 });
  fixture = await releaseFixture(modules);
  await selectCharacterAuthority(fixture.t, 'sheet');
  await installPartyRelease(fixture.t, {
    artifactPath: first.artifactPath,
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
  const wanted = [
    monkKey,
    acquisition,
    powerAttack,
    ...Object.values(featKeys),
    ...partyKeys(partyBuild('6')),
    ...partyKeys(partyBuild('7')),
  ];
  const found = await fixture.t.run(async (ctx) => {
    const pairs: [string, { id: Id<'catalogEntry'>; name: string }][] = [];
    for (const key of new Set(wanted)) {
      const rows = await ctx.db
        .query('catalogEntry')
        .withIndex('by_scope_and_ruleIdentity', (q) =>
          q.eq('scope', 'global').eq('ruleIdentity', key),
        )
        .take(2);
      const [row] = rows;
      if (rows.length === 1 && row)
        pairs.push([key, { id: row._id, name: row.name }]);
    }
    return pairs;
  });
  released = new Map(found);
}, 1_800_000);
afterAll(async () => {
  await builder?.dispose();
});

function releasedId(key: string) {
  const row = released.get(key);
  if (!row) throw new Error(`The release lacks ${key}`);
  return row.id;
}

type Sheet = NonNullable<
  Awaited<
    ReturnType<typeof fixture.owner.query<typeof api.characterSheet.read>>
  >
>;
type Slot = Sheet['calculated']['selectionRules']['slots'][number];

let characters = 0;
/**
 * A monk the player creates in the ordinary campaign, with the scores
 * above and this many Monk levels (after any levels of `before`).
 */
async function createMonk(
  monkLevels: number,
  { before = [] }: { before?: readonly Id<'catalogEntry'>[] } = {},
) {
  characters += 1;
  const characterId = await fixture.owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId: ordinary,
    name: `Monk ${characters}`,
    kind: 'pc',
    operationId: `create-${characters}`,
  });
  const write = { organizationId: 'org', campaignId: ordinary, characterId };
  const read = async () => {
    const sheet = withSheetCatalog(
      await fixture.owner.query(api.characterSheet.read, { characterId }),
    );
    if (!sheet) throw new Error('No sheet');
    return sheet;
  };
  await fixture.owner.mutation(api.characterSheet.editBaseScores, {
    ...write,
    scores,
    operationId: 'scores',
  });
  const first = (await read()).entries.find((row) => row.kind === 'classLevel');
  if (!first) throw new Error('No first class level');
  let count = 0;
  const addLevel = async (classEntryId: Id<'catalogEntry'>) => {
    count += 1;
    if (count === 1)
      await fixture.owner.mutation(api.characterSheet.editClassLevel, {
        ...write,
        entryId: first._id,
        classEntryId,
        operationId: 'level-1',
      });
    else
      await fixture.owner.mutation(api.characterSheet.addClassLevel, {
        ...write,
        classEntryId,
        operationId: `level-${count}`,
      });
  };
  for (const classEntryId of before) await addLevel(classEntryId);
  for (let level = 0; level < monkLevels; level += 1)
    await addLevel(releasedId(monkKey));
  /** Selects a feat into the slot of the Monk row at this monk level. */
  const selectInto = (feat: string, classLevel: number) =>
    fixture.owner.mutation(api.characterSheet.selectEntry, {
      ...write,
      catalogEntryId: releasedId(feat),
      selectionSource: {
        kind: 'slot',
        grantedBy: {
          kind: 'grant',
          grantKey: {
            source: monkKey,
            classLevel,
            entry: rowKey(classLevel),
          },
        },
      },
      operationId: `slot-${feat}-${classLevel}`,
    });
  /** Selects a feat into the general feat slot. */
  const selectGeneral = (feat: string) =>
    fixture.owner.mutation(api.characterSheet.fillSelectionSlot, {
      ...write,
      slotId: 'feat:general',
      position: 0,
      catalogEntryId: releasedId(feat),
      operationId: `general-${feat}`,
    });
  return {
    write,
    read,
    selectInto,
    selectGeneral,
    addMonkLevel: () => addLevel(releasedId(monkKey)),
  };
}

/** The sheet's Monk bonus feat slots, by monk level. */
function monkSlots(sheet: Sheet) {
  return sheet.calculated.selectionRules.slots
    .filter(
      (slot): slot is Slot & { grantedBy: { kind: 'grant' } } =>
        slot.grantedBy?.kind === 'grant' &&
        slot.grantedBy.grantKey.source === monkKey,
    )
    .sort(
      (left, right) =>
        (left.grantedBy.grantKey.classLevel ?? 0) -
        (right.grantedBy.grantKey.classLevel ?? 0),
    );
}
/** A slot's named feats as the release names them, sorted. */
function slotNames(slot: Slot | undefined) {
  const byId = new Map(
    [...released.values()].map(({ id, name }) => [String(id), name]),
  );
  return (slot?.feats ?? []).map((id) => byId.get(id) ?? id).sort();
}
/** The checks a sheet warns on for one entry. */
const warningsOn = (sheet: Sheet, entryId: string) =>
  sheet.calculated.warnings
    .filter(
      ({ target }) => target.kind === 'entry' && target.entryId === entryId,
    )
    .map(({ check }) => check)
    .sort();
/** Whether the entry counts on the sheet (kept, not dormant). */
const counting = (sheet: Sheet, entryId: string) =>
  sheet.calculated.resolvedEntries.find((row) => row.storedEntryId === entryId)
    ?.counting;
const generalSlot = (sheet: Sheet) =>
  sheet.calculated.selectionRules.slots.find(({ id }) => id === 'feat:general');

describe('a released monk’s bonus feat slots', () => {
  test(
    'a monk has a slot at 1st, 2nd, 6th and 10th level whose list reads 7, 7, 13 and 17 feats, prerequisites waived',
    async () => {
      const monk = await createMonk(10);
      const slots = monkSlots(await monk.read());
      // 1st, 2nd and every 4 levels thereafter: 1, 2, 6, 10 by 10th level.
      expect(
        slots.map((slot) => [
          slot.grantedBy.grantKey.classLevel,
          slot.grantedBy.grantKey.entry,
          slot.count,
          slot.feats?.length,
          slot.ignoresPrerequisites,
          slot.featTypes,
        ]),
      ).toEqual([
        [1, acquisition, 1, 7, true, undefined],
        [2, rowKey(2), 1, 7, true, undefined],
        [6, rowKey(6), 1, 13, true, undefined],
        [10, rowKey(10), 1, 17, true, undefined],
      ]);
      // The names, as printed (the 1st-level list; the 6th adds six).
      expect(slotNames(slots[0])).toEqual([
        'Catch Off-Guard',
        'Combat Reflexes',
        'Deflect Arrows',
        'Dodge',
        'Improved Grapple',
        'Scorpion Style',
        'Throw Anything',
      ]);
      expect(slotNames(slots[1])).toEqual(listAt(2));
      expect(slotNames(slots[2])).toEqual(
        [
          ...listAt(1),
          "Gorgon's Fist",
          'Improved Bull Rush',
          'Improved Disarm',
          'Improved Feint',
          'Improved Trip',
          'Mobility',
        ].sort(),
      );
      expect(slotNames(slots[3])).toEqual(listAt(10));
      expect(slotNames(slots[3])).toHaveLength(17);
      // A monk of 1st level has the one slot; of 2nd, two; of 6th, three.
      for (const [levels, count] of [
        [1, 1],
        [2, 2],
        [6, 3],
      ] as const) {
        const smaller = await createMonk(levels);
        expect(monkSlots(await smaller.read()), `Monk ${levels}`).toHaveLength(
          count,
        );
      }
    },
    slow,
  );

  test(
    'Dodge in the 1st-level slot at Dexterity 10 meets no prerequisite and the slot reads prerequisites waived, while the same Dodge as a general feat is warned; the slot uses up no general feat',
    async () => {
      const monk = await createMonk(1);
      const before = generalSlot(await monk.read());
      const dodge = await monk.selectInto(featKeys.Dodge, 1);
      const sheet = await monk.read();
      expect(warningsOn(sheet, dodge)).toEqual([]);
      expect(counting(sheet, dodge)).toBe(true);
      // The slot the sheet labels "Prerequisites waived"
      // (selection-slot-group.tsx reads `ignoresPrerequisites`).
      const [slot] = monkSlots(sheet);
      expect(slot).toMatchObject({
        ignoresPrerequisites: true,
        used: 1,
        remaining: 0,
      });
      // The general feat stays open: a 1st-level character's one feat.
      expect(before).toMatchObject({ count: 1, used: 0, remaining: 1 });
      expect(generalSlot(sheet)).toMatchObject({
        count: 1,
        used: 0,
        remaining: 1,
      });

      const general = await createMonk(1);
      const generalDodge = await general.selectGeneral(featKeys.Dodge);
      expect(warningsOn(await general.read(), generalDodge)).toEqual([
        'prerequisites.current',
      ]);
    },
    slow,
  );

  test(
    'Mobility in the 2nd-level slot is warned as outside the list and kept; in the 6th-level slot it is accepted',
    async () => {
      const monk = await createMonk(6);
      const second = await monk.selectInto(featKeys.Mobility, 2);
      const sixth = await monk.selectInto(featKeys.Mobility, 6);
      const sheet = await monk.read();
      // Mobility joins the list at 6th; its prerequisites (Dodge, Dex 13)
      // are waived in either slot.
      expect(warningsOn(sheet, second)).toEqual(['featSlotType']);
      expect(counting(sheet, second)).toBe(true);
      expect(warningsOn(sheet, sixth)).toEqual([]);
      expect(counting(sheet, sixth)).toBe(true);
    },
    slow,
  );

  test(
    'Power Attack in a slot is warned as outside the list and kept after a reload; its prerequisites are not asked (the known gap)',
    async () => {
      const monk = await createMonk(1);
      const entry = await monk.selectInto(powerAttack, 1);
      for (const sheet of [await monk.read(), await monk.read()]) {
        expect(sheet.entries.find((row) => row._id === entry)).toMatchObject({
          catalogEntryId: releasedId(powerAttack),
          selectionSource: {
            kind: 'slot',
            grantedBy: {
              kind: 'grant',
              grantKey: { source: monkKey, classLevel: 1, entry: acquisition },
            },
          },
        });
        // Known gap, pinned (queue item monk-slot-waiver-listed-only): the
        // waiver applies to whatever feat fills the slot, so Power
        // Attack's "base attack bonus +1", unmet by a Monk 1, is not
        // warned here; limiting the waiver to the listed feats changes a
        // calculation file. Today only the list is warned.
        expect(warningsOn(sheet, entry)).toEqual(['featSlotType']);
        expect(counting(sheet, entry)).toBe(true);
      }
      // The same Power Attack as a general feat asks its prerequisites.
      const general = await createMonk(1);
      const generalEntry = await general.selectGeneral(powerAttack);
      expect(warningsOn(await general.read(), generalEntry)).toEqual([
        'prerequisites.current',
      ]);
    },
    slow,
  );

  test(
    'deleting the 2nd monk level makes its slot’s Grant dormant with the Selection’s slot kept, and regaining it restores both',
    async () => {
      const monk = await createMonk(2);
      const reflexes = await monk.selectInto(featKeys['Combat Reflexes'], 2);
      const levels = (await monk.read()).entries.filter(
        (row) => row.kind === 'classLevel',
      );
      const secondLevel = levels[1];
      if (!secondLevel) throw new Error('Missing the 2nd Class Level');
      await fixture.owner.mutation(api.characterSheet.deleteClassLevel, {
        ...monk.write,
        entryId: secondLevel._id,
        operationId: 'delete-level',
      });
      const dormant = await monk.read();
      expect(
        monkSlots(dormant).map((slot) => slot.grantedBy.grantKey.classLevel),
      ).toEqual([1]);
      expect(dormant.entries.find((row) => row._id === reflexes)).toMatchObject(
        {
          selectionSource: {
            kind: 'slot',
            grantedBy: {
              kind: 'grant',
              grantKey: { source: monkKey, classLevel: 2, entry: rowKey(2) },
            },
          },
        },
      );
      expect(
        dormant.calculated.resolvedEntries.find(
          (row) => row.storedEntryId === reflexes,
        ),
      ).toMatchObject({ dormant: true, counting: false });

      await monk.addMonkLevel();
      const restored = await monk.read();
      expect(
        monkSlots(restored).map(({ grantedBy, used }) => [
          grantedBy.grantKey.classLevel,
          used,
        ]),
      ).toEqual([
        [1, 0],
        [2, 1],
      ]);
      expect(counting(restored, reflexes)).toBe(true);
      expect(warningsOn(restored, reflexes)).toEqual([]);
    },
    slow,
  );
});

describe('the party', () => {
  /**
   * The build's Class Levels of each released class in its order, then
   * its released feats, each selected as the sheet takes it; `slotted`
   * goes into the Monk's 1st-level slot. The release holds neither the
   * Ecclesitheurge (6), Scaled Fist (7) nor Dragon Disciple (7), so 6 is a
   * Cleric 5 / Monk 1 and 7 a Bloodrager 4 / Monk 1 here.
   */
  async function partyMonk(id: '6' | '7', slotted?: string) {
    const build = partyBuild(id);
    const classKey = (name: string) =>
      (build.keys.classes ?? []).flatMap((entry) =>
        entry.kind === 'matched' && entry.name === name ? [entry.key] : [],
      )[0];
    const before = build.levels.build.now.flatMap(({ class: name, level }) => {
      const key = classKey(name);
      return key && key !== monkKey && released.has(key)
        ? Array.from({ length: level }, () => releasedId(key))
        : [];
    });
    const monkLevels =
      build.levels.build.now.find(({ class: name }) => name === 'Monk')
        ?.level ?? 0;
    const monk = await createMonk(monkLevels, { before });
    const feats: Record<string, string> = {};
    for (const entry of build.keys.feats ?? []) {
      if (entry.kind !== 'matched' || !released.has(entry.key)) continue;
      const held = (await monk.read()).calculated.resolvedEntries.some(
        ({ entry: row }) =>
          'catalogEntryId' in row &&
          row.catalogEntryId === releasedId(entry.key),
      );
      if (held) continue;
      feats[entry.name] =
        entry.key === slotted
          ? await monk.selectInto(entry.key, 1)
          : await fixture.owner.mutation(api.characterSheet.selectEntry, {
              ...monk.write,
              catalogEntryId: releasedId(entry.key),
              operationId: `feat-${entry.key}`,
            });
    }
    return { monk, feats };
  }

  test(
    '6 (Cleric 5 / Monk 1): Dodge, its one feat on the list, fills the 1st-level slot with no warning',
    async () => {
      const { monk, feats } = await partyMonk('6', featKeys.Dodge);
      const sheet = await monk.read();
      const dodge = feats.Dodge;
      if (!dodge) throw new Error('No Dodge');
      expect(warningsOn(sheet, dodge)).toEqual([]);
      expect(
        monkSlots(sheet).map(({ used, remaining }) => [used, remaining]),
      ).toEqual([[1, 0]]);
    },
    slow,
  );

  test(
    '7 (Bloodrager 4 / Monk 1): its Monk slot is there with the seven feats, and none of its feats is on the list',
    async () => {
      const { monk } = await partyMonk('7');
      const sheet = await monk.read();
      const slots = monkSlots(sheet);
      expect(slots.map((slot) => slotNames(slot))).toEqual([listAt(1)]);
      // Nothing of the build fills it: it stays open, one feat to select.
      expect(slots.map(({ used, remaining }) => [used, remaining])).toEqual([
        [0, 1],
      ]);
      const named = (partyBuild('7').keys.feats ?? []).flatMap((entry) =>
        entry.kind === 'matched' ? [entry.key] : [],
      );
      expect(
        named.filter((key) => Object.values(listed[1]).includes(key as never)),
      ).toEqual([]);
    },
    slow,
  );
});
