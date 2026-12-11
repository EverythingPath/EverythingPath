/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { z } from 'zod';
import { beforeAll, expect, test } from 'vitest';
import { api, internal } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { candidateDefinition } from '../../convex/lib/catalogCandidateDefinition';
import { calculateCharacterSheetPreview } from '../../src/components/character-sheet/calculate-character-sheet-preview';
import { withSheetCatalog } from '../character-sheet-catalog';
import {
  activationArgs,
  discover,
  prepare,
  reconcile,
  releaseFixture,
  type ReleaseTest,
} from '../catalog-release-fixture';
import {
  canonicalReleaseJson,
  type ReleaseJson,
} from '../../src/lib/catalog/release-schema';
import { importedCatalogEntrySchema } from '../../src/lib/catalog/imported-entry-schema';
import { preparedItemWeapon } from '../../src/lib/catalog/imported-item';
import { structureProblem } from '../../scripts/catalog/launch-verification';
import type { PreviewEntry } from '../../scripts/catalog/map';
import { baseline } from './weapon-baseline';
import { readPinned } from './pinned-sources';
import weaponSources from './weapon-source-bindings.json';
import { buildCatalogRelease } from '../../scripts/catalog/release';
import { createPartyReleaseBuilder } from './party-sheet-release';
import { installPartyRelease } from './party-release-install';
import { selectCharacterAuthority } from '../character-authority';

const modules = import.meta.glob('../../convex/**/*.ts');
const LONGSWORD = 'pf1/zWRlna42PMJVX6un';
const DAGGER = 'pf1/fOSuWwRSZLTrROch';
const JAVELIN = 'pf1/KmbhZ4Z674Yk9yIh';
const SHORTBOW = 'pf1/Ata6ajiY9wuAnBLB';
const COMPOSITE = 'pf1/msTiRxZVnecbPCA8';
const CROSSBOW = 'pf1/RWbjRwSPsuPAUDhw';
const SLING = 'pf1/cJV7OBm9KiF2WWiu';
const ARROW = 'pf1/23HXFjpPnuLFOylm';
const BOLT = 'pf1/v04yeRzoqrhYx0G7';
const FROST = 'pf1/TXd09UXUUNBWPk4Q';
const GREATSWORD = 'pf1/oyUApQSVsAqzyjdz';
const PRONGED = 'pf1/3sWj5S5ukzxl8oxK';
const QUARTERSTAFF = 'pf1/6eAg4BT0RM8tfyUN';
const HOOKED_HAMMER = 'pf1/VM6EF0t88wdSMQDd';
const WHIP = 'pf1/OPTlPwKg2NyQAjhe';
const SICKLE = 'pf1/oAb9EXEzaLRGfYxL';
const NET = 'pf1/6oevs2mE3QqqQEAK';
// weapon-no-body: the pinned Unarmed Strike (monster-abilities, type `attack`),
// and the pack's other records of type `attack`, whose bodies stay as they are.
const UNARMED = 'pf1/1sU57tRb1My6XZMC';
const unarmedFile =
  'packs/monster-abilities/unarmed-strike.1sU57tRb1My6XZMC.yaml';
const unarmedSha256 =
  'e7b9142087f0873ba33e166e8b775dbcec1a55bf2ad3e8acc7f0e36fb0e7d44d';
// Each with its legacy weapon's baseTypes and dice as the base c2fed28f
// releases them.
const otherAttacks = [
  ['bite.szjeStouwI3F3WdP', ['Bite'], '1d6'],
  ['claw.MZnbCVzqpvPsMvfT', ['Claw'], '1d4'],
  ['gore.3xwmfkQBA3R0Cozz', ['Gore'], '1d6'],
  ['hoof.pX3qRL8U1wfBcH80', ['Hoof'], '1d4'],
  ['pincer.iMix2jm1eh8V6cCN', ['Pincers'], '1d6'],
  ['slam.GrbQIXcmp5VXxYA7', ['Slam'], '1d4'],
  ['sting.cuOCNj2vlx0Q1X3J', ['Sting'], '1d4'],
  ['swarm-attack.qP52Vv8OelEql6Oq', [], null],
  ['tail-slap.ogIJ8XWiWFlJIF6S', ['Tail Slap'], '1d6'],
  ['talon.PfmCJRQ9qOgwcUxb', ['Talon'], '1d4'],
  ['tentacle.5gG3V7rB4Q7LoBFT', ['Tentacle'], '1d4'],
  ['wing.h9ogVoyFP7qMBJhg', ['Wing'], '1d4'],
] as const;
// A double weapon with no rule stating its ends, and siege records.
const preserved = [
  'bo-staff.hk9XXmx25qaSgOUV',
  'heavy-ballista.KOXje9UR6yAX0Z4i',
  'plague-bundle-siege.6S3DVUP2kyWPREt0',
];
// weapon-ends-criticals: the seven double weapons whose rules state their
// ends, each transcribed from its native record and its PCGen row (file and
// line): the first end's dice and critical are the native record's (the Chain
// Spear's critical its row's, root's decision 2026-12-05 point 2), each end's
// damage types the row's TYPE and ALTTYPE, the other end ALTDAMAGE,
// ALTCRITRANGE (1 is a threat of 20, 2 of 19) and ALTCRITMULT.
const melee = {
  handedness: 'twoHanded',
  attackType: 'melee',
  finesse: false,
  thrown: false,
  strengthDamage: 'melee',
} as const;
const doubleWeapons = [
  {
    file: 'quarterstaff.6eAg4BT0RM8tfyUN',
    row: ['core_rulebook/cr_equip_arms_armor.lst', 152],
    price: 0,
    weight: 4,
    weapon: {
      ...melee,
      baseType: 'Quarterstaff',
      proficiency: 'simple',
      groups: ['double', 'monk'],
      monk: true,
      dice: '1d6',
      damageTypes: ['bludgeoning'],
      threat: 20,
      mult: 2,
      otherEnd: { dice: '1d6', threat: 20, mult: 2 },
    },
  },
  {
    file: 'orc-double-axe.PmiF2bF8uhzghtuz',
    row: ['core_rulebook/cr_equip_arms_armor.lst', 189],
    price: 60,
    weight: 15,
    weapon: {
      ...melee,
      baseType: 'Orc Double Axe',
      proficiency: 'exotic',
      groups: ['axes', 'double'],
      monk: false,
      dice: '1d8',
      damageTypes: ['slashing'],
      threat: 20,
      mult: 3,
      otherEnd: { dice: '1d8', threat: 20, mult: 3 },
    },
  },
  {
    file: 'dire-flail.RY3sfrMSDs0OGLAH',
    row: ['core_rulebook/cr_equip_arms_armor.lst', 192],
    price: 90,
    weight: 10,
    weapon: {
      ...melee,
      baseType: 'Dire Flail',
      proficiency: 'exotic',
      groups: ['double', 'flails'],
      monk: false,
      dice: '1d8',
      damageTypes: ['bludgeoning'],
      threat: 20,
      mult: 2,
      otherEnd: { dice: '1d8', threat: 20, mult: 2 },
    },
  },
  {
    file: 'gnome-hooked-hammer.VM6EF0t88wdSMQDd',
    row: ['core_rulebook/cr_equip_arms_armor.lst', 193],
    price: 20,
    weight: 6,
    weapon: {
      ...melee,
      baseType: 'Gnome Hooked Hammer',
      proficiency: 'exotic',
      groups: ['double'],
      monk: false,
      dice: '1d8',
      damageTypes: ['bludgeoning'],
      threat: 20,
      mult: 3,
      otherEnd: { dice: '1d6', threat: 20, mult: 4, damageTypes: ['piercing'] },
    },
  },
  {
    file: 'two-bladed-sword.4nFjnETINUoBFWKX',
    row: ['core_rulebook/cr_equip_arms_armor.lst', 194],
    price: 100,
    weight: 10,
    weapon: {
      ...melee,
      baseType: 'Two-Bladed Sword',
      proficiency: 'exotic',
      groups: ['double'],
      monk: false,
      dice: '1d8',
      damageTypes: ['slashing'],
      threat: 19,
      mult: 2,
      otherEnd: { dice: '1d8', threat: 19, mult: 2 },
    },
  },
  {
    file: 'dwarven-urgrosh.aji2yHRoqFAHHfm6',
    row: ['core_rulebook/cr_equip_arms_armor.lst', 195],
    price: 50,
    weight: 12,
    weapon: {
      ...melee,
      baseType: 'Dwarven Urgrosh',
      proficiency: 'exotic',
      groups: ['double'],
      monk: false,
      dice: '1d8',
      damageTypes: ['slashing'],
      threat: 20,
      mult: 3,
      otherEnd: { dice: '1d6', threat: 20, mult: 3, damageTypes: ['piercing'] },
    },
  },
  {
    file: 'chain-spear.aQRocmXzAwvZkBEZ',
    row: ['ultimate_equipment/ue_equip_arms_armor.lst', 366],
    price: 15,
    weight: 13,
    weapon: {
      ...melee,
      baseType: 'Chain Spear',
      proficiency: 'exotic',
      groups: ['double', 'flails', 'spears'],
      monk: false,
      dice: '1d6',
      damageTypes: ['piercing', 'slashing'],
      threat: 20,
      mult: 2,
      otherEnd: { dice: '1d6', threat: 20, mult: 2, damageTypes: ['slashing'] },
    },
  },
] as const;
const fallbackSources = [
  'items/ghast-retch-flask.2PN3qewFLwGkAfIv',
  'weapons-and-ammo/gas-cylinder.8ZULFlFHvgrLZn3N',
  'items/thunderstone.akgicrcsuznrhvkk',
  'items/tanglefoot-bag.utncinnlwzscpzbd',
  'weapons-and-ammo/gargantuan-siege-tower.azCXfad0MVjPrRlm',
  'weapons-and-ammo/m1917-chemical-grenade.ePbnk98skXUyRdDY',
];
// weapon-base-items: the thirteen specific magic weapons of the pf1-content
// pack whose reviewed rules name a Base Item (root's decision 2026-12-05,
// point 5), each with its pinned file and its detail as the import gives it:
// the detail the base f772fdc2 releases with its legacy weapon taken out and
// the Base Item's key added (Fork of the Forgotten One also loses the
// weapon.damage finding of that legacy weapon). Each Base Item is the pf1
// weapon its record's baseTypes names, or (Silver Dagger, Masterwork, which
// has none) its description's "silver dagger".
const BLADE_OF_BINDING = 'pf1-content/rxohu6TMSGDXM2LS';
const LANCE_OF_JOUSTING = 'pf1-content/eU00OShHxjUokcSg';
const LANCE = 'pf1/wuW25pHWYQGW81jL';
const magic = (enhancement: number, masterwork: boolean) => ({
  magic: { enhancement, masterwork },
});
const baseItemWeapons = [
  {
    file: 'pf-magic-items/Beaststrike_Club_d2uYF6Khnkbli1cP',
    baseItemKey: 'pf1/vu3N4zCRDTUJ5FW4',
    price: 7300,
    weight: 3,
    extra: magic(1, true),
  },
  {
    file: 'pf-magic-items/Blade_of_Binding_rxohu6TMSGDXM2LS',
    baseItemKey: GREATSWORD,
    price: 12350,
    weight: 8,
    extra: magic(1, true),
  },
  {
    file: 'pf-magic-items/Boulderhead_Mace_acS8WyjoKA7zPrMi',
    baseItemKey: 'pf1/AbmnL8ilLH6r95Oa',
    price: 6812,
    weight: 8,
    extra: magic(1, true),
  },
  {
    file: 'pf-magic-items/Dagger_of_Venom_zuJ9vpa3G83SwLzd',
    baseItemKey: DAGGER,
    price: 8302,
    weight: 1,
    extra: magic(1, true),
  },
  {
    file: 'pf-artifacts/Fork_of_the_Forgotten_One_t703OJEFhDjqGM9u',
    baseItemKey: 'pf1/naiJiv2t267Xyi09',
    price: 0,
    weight: 12,
    extra: magic(5, false),
  },
  {
    file: 'pf-magic-items/Guarding_Blade_BNxTXNJ5kUtnWxs4',
    baseItemKey: 'pf1/05rD6YP5sVSrKY28',
    price: 65310,
    weight: 2,
    extra: magic(1, true),
  },
  {
    file: 'pf-magic-items/Hero_s_Blade_uEWfROJls9Td8TWk',
    baseItemKey: LONGSWORD,
    price: 17315,
    weight: 4,
    extra: magic(2, true),
  },
  {
    file: 'pf-magic-items/Lance_of_Jousting_eU00OShHxjUokcSg',
    baseItemKey: LANCE,
    price: 4310,
    weight: 10,
    extra: magic(1, true),
  },
  {
    file: 'pf-magic-items/Shieldsplitter_Lance_3uDC2K6NWo3L6okS',
    baseItemKey: LANCE,
    price: 18310,
    weight: 10,
    extra: magic(1, true),
  },
  {
    file: 'pf-magic-items/Silver_Dagger__Masterwork_0gIMa4XruFSFJrVI',
    baseItemKey: DAGGER,
    price: 322,
    weight: 1,
    extra: {},
  },
  {
    file: 'pf-magic-items/Spirit_Blade_HGoibYIJGpVI2jut',
    baseItemKey: DAGGER,
    price: 48502,
    weight: 1,
    extra: magic(3, true),
  },
  {
    file: 'pf-magic-items/Trident_of_Stability_XCuVw5nkfUNs5Pj6',
    baseItemKey: 'pf1/2mw29eyL5mzZgKqR',
    price: 9815,
    weight: 4,
    extra: magic(1, true),
  },
  {
    file: 'pf-magic-items/Undercutting_Axe_gPg9NlZvgLqEG6KM',
    baseItemKey: 'pf1/JIljkqPWhmvAPYbI',
    price: 23310,
    weight: 6,
    extra: magic(1, true),
  },
] as const;
// The Base Items the pinned tree adds for them, beyond the baseline's.
const baseItemFiles = [
  'club.vu3N4zCRDTUJ5FW4',
  'heavy-mace.AbmnL8ilLH6r95Oa',
  'ranseur.naiJiv2t267Xyi09',
  'shortsword.05rD6YP5sVSrKY28',
  'lance.wuW25pHWYQGW81jL',
  'trident.2mw29eyL5mzZgKqR',
  'battle-axe.JIljkqPWhmvAPYbI',
];
// The three root's decision leaves out, each with the legacy weapon the base
// f772fdc2 releases: Hammer of Thunderbolts (Large), The Shield of the Sun (a
// shield) and Sparkwake Starknife (its base's book is owed).
const legacyStub = {
  proficiency: 'simple',
  handedness: 'light',
  damageTypes: [],
  threat: 20,
  mult: 2,
  thrown: false,
};
const leftOut = [
  {
    file: 'pf-artifacts/Hammer_of_Thunderbolts_LOD0RZzE8IUQ3z6J',
    detail: {
      kind: 'item',
      consumable: false,
      price: 0,
      weight: 15,
      weapon: {
        ...legacyStub,
        baseTypes: ['Warhammer'],
        groups: ['hammers'],
        dice: null,
        finesse: false,
      },
      magic: { enhancement: 3, masterwork: false },
    },
  },
  {
    file: 'pf-artifacts/The_Shield_of_the_Sun_Wd5OtrsmTXksvAZu',
    detail: {
      kind: 'item',
      consumable: false,
      price: 0,
      weight: 2,
      weapon: {
        ...legacyStub,
        baseTypes: ['Shield'],
        groups: [],
        dice: null,
        finesse: false,
      },
      magic: { enhancement: 5, masterwork: false },
    },
  },
  {
    file: 'pf-magic-items/Sparkwake_Starknife_pxTYU6QS0PR4G4z5',
    detail: {
      kind: 'item',
      consumable: false,
      price: 21324,
      weight: 3,
      weapon: {
        ...legacyStub,
        baseTypes: ['Starknife'],
        groups: ['bladesLight', 'thrown'],
        dice: '1d4',
        finesse: true,
      },
      magic: { enhancement: 1, masterwork: true },
    },
  },
] as const;
const contentKey = (file: string) => `pf1-content/${file.split('_').at(-1)}`;
const angelfallFile = 'src/pf-magic-items/Angelfall_Bow_zaEFBVAIFds18oVh.yaml';
const angelfallSha256 =
  'd6a6a5ec5c6c1a52e05721bdaba9094a3e0d3e1c266de582883ca4276caf4ee3';
// The source of every candidate of the batch records weapons-and-ammo-425
// to 429, in their order, captured at 82a36eb7 (pbl-delete-legal-records),
// when the per-entry legal records were deleted.
const weaponSourceBindings = z
  .array(
    z.object({
      repo: z.literal('pf1'),
      path: z.string(),
      sha256: z.string(),
    }),
  )
  .parse(weaponSources);
const laserPistolFile = 'packs/technology/laser-pistol.Cv5xR3jr618ojBYm.yaml';
const launcherCases = [
  [
    'pf1/RRh1u2ccgLv1ynu8',
    'packs/weapons-and-ammo/pistol.RRh1u2ccgLv1ynu8.yaml',
    '    capacity: 1',
  ],
  [
    'pf1/t5h6nBc1BuN8Eh5d',
    'packs/weapons-and-ammo/gastraphetes.t5h6nBc1BuN8Eh5d.yaml',
    'Reloading takes a full-round action',
  ],
  [
    'pf1/cy4pO52j4iAedcHZ',
    'packs/weapons-and-ammo/stonebow.cy4pO52j4iAedcHZ.yaml',
    'Loading a stonebow is a move action',
  ],
  [
    'pf1/rXxv6Q9b6Px3qhFE',
    'packs/weapons-and-ammo/tube-arrow-shooter.rXxv6Q9b6Px3qhFE.yaml',
    'Reloading a tube is a full-round action',
  ],
  [
    'pf1/eD48G3YnHyBYB3LC',
    'packs/weapons-and-ammo/heavy-wrist-launcher.eD48G3YnHyBYB3LC.yaml',
    'crossbow bolt instead of a featherweight dart',
  ],
  [
    'pf1/n0vno5RNBzsHvH33',
    'packs/weapons-and-ammo/brutal-bola.n0vno5RNBzsHvH33.yaml',
    'These bolas function as standard',
  ],
  [
    'pf1/Cv5xR3jr618ojBYm',
    laserPistolFile,
    '1 charge; <strong>Special</strong> Semi-automatic',
  ],
] as const;
let entries: PreviewEntry[];

beforeAll(async () => {
  const { materializePinnedTree } = await import('./pinned-sources');
  const { importCatalog } = await import('../../scripts/catalog/import');
  const { default: remaps } =
    await import('../../scripts/catalog/reviewed-remaps.json');
  const { reviewedCuration } =
    await import('../../scripts/catalog/reviewed-curation-data');
  const files = [
    ...new Set([
      ...weaponSourceBindings.map((row) => `${row.repo}/${row.path}`),
      `pf1/${laserPistolFile}`,
      ...baseline.map((row) => `pf1/${row.source}`),
      ...fallbackSources.map((source) => `pf1/packs/${source}.yaml`),
      'pf1/packs/weapons-and-ammo/horse-bow.lNkiFRCBELwKFaTg.yaml',
      'pf1/packs/weapons-and-ammo/orc-hornbow.2GcN9zdtzr0YbLve.yaml',
      'pf1/packs/weapons-and-ammo/pronged-arrow.3sWj5S5ukzxl8oxK.yaml',
      'pf1/packs/weapons-and-ammo/pistol.RRh1u2ccgLv1ynu8.yaml',
      ...preserved.map((name) => `pf1/packs/weapons-and-ammo/${name}.yaml`),
      ...doubleWeapons.map(
        ({ file }) => `pf1/packs/weapons-and-ammo/${file}.yaml`,
      ),
      `pf1-content/${angelfallFile}`,
      `pf1/${unarmedFile}`,
      ...[...baseItemWeapons, ...leftOut].map(
        ({ file }) => `pf1-content/src/${file}.yaml`,
      ),
      ...baseItemFiles.map((file) => `pf1/packs/weapons-and-ammo/${file}.yaml`),
      ...otherAttacks.map(
        ([file]) => `pf1/packs/monster-abilities/${file}.yaml`,
      ),
    ]),
  ];
  const tree = await materializePinnedTree(files, {
    sha256: Object.fromEntries([
      ...weaponSourceBindings.map((row) => [
        `${row.repo}/${row.path}`,
        row.sha256,
      ]),
      ...baseline.map((row) => [`pf1/${row.source}`, row.sha256]),
      [
        `pf1/${laserPistolFile}`,
        '4ead7274b89be36da2d8de7eb02067d1b37524ecac889bf5f623c67c473ad0c4',
      ],
      [`pf1-content/${angelfallFile}`, angelfallSha256],
      [`pf1/${unarmedFile}`, unarmedSha256],
    ]),
  });
  try {
    entries = (
      await importCatalog({
        ...tree,
        remaps,
        curation: reviewedCuration,
        wholeCorpus: false,
      })
    ).catalog.entries;
  } finally {
    await tree.dispose();
  }
});

function payload(key: string) {
  const row = entries.find((row) => row.externalKey === key);
  if (!row) throw new Error(`Missing fresh import ${key}`);
  return row;
}
const releasePayload = (entry: unknown) =>
  JSON.parse(JSON.stringify(entry)) as ReleaseJson;
/** The release weapon of a fresh import, as the release entry schema reads it. */
function releasedWeapon(key: string) {
  const { detail } = importedCatalogEntrySchema.parse(
    releasePayload(payload(key)),
  );
  if (
    detail.kind !== 'item' ||
    !detail.weapon ||
    !('baseType' in detail.weapon)
  )
    throw new Error(`Missing release weapon ${key}`);
  return detail.weapon;
}
function install(t: ReleaseTest, key: string) {
  return t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: key,
      ruleIdentity: key,
      stacksWithItself: false,
      sources: [],
      modifiers: [],
      detail: { kind: 'item', consumable: false },
    }),
  );
}
async function candidate(
  t: ReleaseTest,
  id: Id<'catalogEntry'>,
  releaseNumber = 1,
) {
  return t.run(async (ctx) => {
    const release = await ctx.db
      .query('catalogRelease')
      .withIndex('by_releaseNumber', (q) =>
        q.eq('releaseNumber', releaseNumber),
      )
      .unique();
    const stored = await ctx.db.get('catalogEntry', id);
    if (!release || !stored) throw new Error('Missing release or definition');
    return candidateDefinition(ctx, release, stored);
  });
}

// Each expected shape is an independent native/PCGen transcription, not an
// adapter passed to the release or sheet. All payloads come from importCatalog.
test('all 101 selected imports retain source expectations; supported profiles cross the release and public saved-sheet boundary', async () => {
  expect(baseline).toHaveLength(101);
  const supported = baseline.filter((row) => !row.candidateRefusal);
  const { t, owner, outsider, scope } = await releaseFixture(modules);
  const ids = new Map<string, Id<'catalogEntry'>>();
  for (const row of supported) {
    const id = await install(t, row.key);
    ids.set(row.key, id);
    await t.run((ctx) =>
      ctx.db.insert('characterSheetEntry', {
        characterId: scope.characterId,
        catalogEntryId: id,
        kind: 'item',
        active: true,
        state: { kind: 'item' },
      }),
    );
  }
  await prepare(
    t,
    supported.map((row) => ({
      kind: 'definition',
      key: row.key,
      payload: releasePayload(payload(row.key)),
    })),
  );
  for (const row of baseline) {
    expect(payload(row.key).detail, row.key).toMatchObject(row.expected);
    for (const field of [
      'dice',
      'threat',
      'mult',
      'reload',
      'strengthDamage',
      'strengthRating',
      'rangeIncrement',
      'thrownRangeIncrement',
    ])
      if (row.expected.weapon && !Object.hasOwn(row.expected.weapon, field))
        expect(payload(row.key).detail, row.key).not.toHaveProperty(
          `weapon.${field}`,
        );
    if (row.candidateRefusal) continue;
    expect(
      (await candidate(t, ids.get(row.key)!)).detail,
      row.key,
    ).toMatchObject(row.expected);
  }
  const runId = await reconcile(t, scope.characterId);
  await t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(runId),
  );
  for (let reload = 0; reload < 2; reload++) {
    const saved = withSheetCatalog(
      await owner.query(api.characterSheet.read, scope),
    );
    for (const row of supported) {
      const detail = saved?.catalogEntries.find(
        (entry) => entry._id === ids.get(row.key),
      )?.detail;
      expect(detail, row.key).toMatchObject(row.expected);
      for (const field of [
        'dice',
        'threat',
        'mult',
        'reload',
        'strengthDamage',
        'strengthRating',
        'rangeIncrement',
        'thrownRangeIncrement',
      ])
        if (row.expected.weapon && !Object.hasOwn(row.expected.weapon, field))
          expect(detail, row.key).not.toHaveProperty(`weapon.${field}`);
      if ('weapon' in row.expected)
        expect(detail).not.toHaveProperty('ammunition');
    }
    expect(
      saved?.catalogEntries.find((row) => row._id === ids.get(FROST))?.detail,
    ).toMatchObject({
      baseItem: ids.get(GREATSWORD),
      magic: { enhancement: 3, masterwork: true },
    });
  }
  await expect(outsider.query(api.characterSheet.read, scope)).rejects.toThrow(
    'You do not have access to this org',
  );
  await expect(
    outsider.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: ids.get(LONGSWORD)!,
      operationId: 'outsider',
    }),
  ).rejects.toThrow('You do not have access to this org');
});

test('published weapon routines retain Strength, thrown ranges, reload and inherited Frost Brand statistics after save and reload', async () => {
  const { t, owner, outsider, scope } = await releaseFixture(modules);
  const keys = [
    LONGSWORD,
    DAGGER,
    JAVELIN,
    SHORTBOW,
    COMPOSITE,
    CROSSBOW,
    SLING,
    ARROW,
    BOLT,
    FROST,
    GREATSWORD,
    'pf1/lNkiFRCBELwKFaTg',
    'pf1/2GcN9zdtzr0YbLve',
  ];
  const ids = new Map<string, Id<'catalogEntry'>>();
  for (const key of keys) ids.set(key, await install(t, key));
  // One carried item makes this Character part of the release impact run.
  await t.run((ctx) =>
    ctx.db.insert('characterSheetEntry', {
      characterId: scope.characterId,
      catalogEntryId: ids.get(ARROW)!,
      kind: 'item',
      active: true,
      state: { kind: 'item' },
    }),
  );
  await prepare(
    t,
    keys.map((key) => ({
      kind: 'definition',
      key,
      payload: releasePayload(payload(key)),
    })),
  );
  const runId = await reconcile(t, scope.characterId);
  await t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(runId),
  );
  for (const category of ['simple', 'martial'] as const)
    await owner.mutation(api.characterSheet.setManualProficiency, {
      ...scope,
      proficiency: { category },
      disposition: 'added',
      operationId: `proficiency-${category}`,
    });
  for (const baseType of ['Longbow', 'Orc Hornbow'])
    await owner.mutation(api.characterSheet.setManualProficiency, {
      ...scope,
      proficiency: { baseType },
      disposition: 'added',
      operationId: `proficiency-${baseType}`,
    });
  const itemIds = new Map<string, Id<'characterSheetEntry'>>();
  for (const key of keys.filter((key) => key !== ARROW && key !== GREATSWORD))
    itemIds.set(
      key,
      await owner.mutation(api.characterSheet.selectEntry, {
        ...scope,
        catalogEntryId: ids.get(key)!,
        operationId: `carry-${key}`,
      }),
    );
  const read = async () => {
    const sheet = withSheetCatalog(
      await owner.query(api.characterSheet.read, scope),
    );
    if (!sheet) throw new Error('Missing saved sheet');
    return sheet;
  };
  const routine = (sheet: Awaited<ReturnType<typeof read>>, key: string) => {
    const row = sheet.calculated.attackRoutines.find(
      (row) => row.name === payload(key).name,
    );
    if (!row) throw new Error(`Missing routine ${key}`);
    return row;
  };
  for (const [strength, bowDamage, compositeDamage, slingDamage] of [
    [8, -1, -1, -1],
    [18, 0, 0, 4],
  ]) {
    await owner.mutation(api.characterSheet.editBaseScores, {
      ...scope,
      scores: { strength },
      operationId: `strength-${strength}`,
    });
    const saved = await read();
    expect(routine(saved, LONGSWORD).single[0]?.damageDice).toBe('1d8');
    expect(routine(saved, LONGSWORD).single[0]?.criticalThreat.total).toBe(19);
    expect(routine(saved, LONGSWORD).single[0]?.criticalMultiplier.total).toBe(
      2,
    );
    expect(routine(saved, SHORTBOW).single[0]?.attackBonus.total).toBe(0);
    expect(routine(saved, COMPOSITE).single[0]?.attackBonus.total).toBe(
      strength === 8 ? -2 : 0,
    );
    for (const [key, feet] of [
      [SHORTBOW, 60],
      [COMPOSITE, 110],
      [CROSSBOW, 80],
      [SLING, 50],
      [JAVELIN, 30],
    ] as const)
      expect(routine(saved, key).single[0]?.rangeIncrement?.total).toBe(feet);
    expect(routine(saved, SHORTBOW).single[0]?.damageBonus.total).toBe(
      bowDamage,
    );
    expect(routine(saved, SHORTBOW).single[0]?.damageDice).toBe('1d6');
    expect(routine(saved, SHORTBOW).single[0]?.criticalMultiplier.total).toBe(
      3,
    );
    expect(routine(saved, COMPOSITE).single[0]?.damageBonus.total).toBe(
      compositeDamage,
    );
    for (const key of ['pf1/lNkiFRCBELwKFaTg', 'pf1/2GcN9zdtzr0YbLve']) {
      expect(routine(saved, key).single[0]?.damageBonus.total).toBe(
        compositeDamage,
      );
      expect(routine(saved, key).single[0]?.attackBonus.total).toBe(
        strength === 8 ? -2 : 0,
      );
    }
    expect(routine(saved, CROSSBOW).single[0]?.damageBonus.total).toBe(0);
    expect(routine(saved, SLING).single[0]?.damageBonus.total).toBe(
      slingDamage,
    );
    expect(routine(saved, CROSSBOW).attackRateNotes.join(' ')).toContain(
      'move',
    );
    expect(routine(saved, DAGGER).mode).toBe('melee');
    expect(routine(saved, JAVELIN).mode).toBe('thrown');
    expect(routine(saved, FROST).single[0]?.damageDice).toBe('2d6');
    expect(routine(saved, FROST).single[0]?.damageBonus.total).toBe(
      strength === 8 ? 2 : 9,
    );
    expect((await read()).calculated.attackRoutines).toEqual(
      saved.calculated.attackRoutines,
    );
  }
  const saved = await read();
  expect(
    saved.entries.some(
      (row) =>
        'catalogEntryId' in row && row.catalogEntryId === ids.get(GREATSWORD),
    ),
  ).toBe(false);
  expect(
    saved.catalogEntries.some((row) => row._id === ids.get(GREATSWORD)),
  ).toBe(true);
  const plainArrow = saved.entries.find(
    (row) => row.kind === 'item' && row.catalogEntryId === ids.get(ARROW),
  );
  if (!plainArrow) throw new Error('Missing plain Arrow');
  for (const [weaponKey, ammoId] of [
    [SHORTBOW, plainArrow._id],
    [CROSSBOW, itemIds.get(BOLT)!],
  ] as const) {
    const attack = saved.entries.find(
      (row) =>
        row.kind === 'attackRoutine' &&
        row.state.weaponEntryId === itemIds.get(weaponKey),
    );
    if (!attack) throw new Error('Missing ammunition attack');
    await owner.mutation(api.characterSheet.editAttackRoutine, {
      ...scope,
      entryId: attack._id,
      ammunitionEntryId: ammoId,
      operationId: `plain-ammunition-${weaponKey}`,
    });
  }
  expect(
    (await read()).calculated.attackRoutines.find(
      (row) => row.name === 'Shortbow',
    )?.ammunitionEntryId,
  ).toBe(plainArrow._id);
  expect(
    (await read()).calculated.attackRoutines.find(
      (row) => row.name === 'Light Crossbow',
    )?.ammunitionEntryId,
  ).toBe(itemIds.get(BOLT));
  const composite = saved.catalogEntries.find(
    (row) => row._id === ids.get(COMPOSITE),
  );
  if (composite?.detail?.kind !== 'item' || !composite.detail.weapon)
    throw new Error('Missing composite profile');
  // A normal authored equipment record can specify the CRB Strength rating.
  await owner.mutation(api.characterSheet.createSheetEntry, {
    ...scope,
    name: 'Composite Longbow (+2 Strength)',
    modifiers: [],
    detail: {
      ...composite.detail,
      weapon: { ...composite.detail.weapon, strengthRating: 2 },
    },
    operationId: 'rated-composite',
  });
  for (const [strength, damage] of [
    [18, 2],
    [8, -1],
  ]) {
    await owner.mutation(api.characterSheet.editBaseScores, {
      ...scope,
      scores: { strength },
      operationId: `rated-strength-${strength}`,
    });
    const rated = (await read()).calculated.attackRoutines.find(
      (row) => row.name === 'Composite Longbow (+2 Strength)',
    );
    expect(rated?.single[0]?.damageBonus.total).toBe(damage);
  }
  await owner.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    scores: { strength: 18 },
    operationId: 'restore-strength',
  });
  const daggerRoutine = saved.entries.find(
    (row) =>
      row.kind === 'attackRoutine' &&
      row.state.weaponEntryId === itemIds.get(DAGGER),
  );
  if (!daggerRoutine) throw new Error('Missing Dagger routine');
  await owner.mutation(api.characterSheet.editAttackRoutine, {
    ...scope,
    entryId: daggerRoutine._id,
    mode: 'thrown',
    rangeIncrements: 2,
    operationId: 'throw-dagger',
  });
  const thrown = routine(await read(), DAGGER);
  expect(thrown.mode).toBe('thrown');
  expect(thrown.single[0]?.rangeIncrement?.total).toBe(10);
  expect(thrown.single[0]?.rangePenalty).toBe(-2);
  expect(thrown.single[0]?.damageBonus.total).toBe(4);
  await expect(
    outsider.mutation(api.characterSheet.createAttackRoutine, {
      ...scope,
      weaponEntryId: itemIds.get(DAGGER)!,
      operationId: 'outsider-routine',
    }),
  ).rejects.toThrow('You do not have access to this org');
});

for (const invalid of ['missing', 'duplicate', 'wrongKind'] as const)
  test(`Base Item refuses a ${invalid} stable target`, async () => {
    const { t } = await releaseFixture(modules);
    const frost = await install(t, FROST);
    if (invalid === 'wrongKind')
      await t.run((ctx) =>
        ctx.db.insert('catalogEntry', {
          scope: 'global',
          name: 'Target',
          ruleIdentity: GREATSWORD,
          stacksWithItself: false,
          sources: [],
          modifiers: [],
          detail: { kind: 'manual' },
        }),
      );
    if (invalid === 'duplicate') {
      await install(t, GREATSWORD);
      await install(t, GREATSWORD);
    }
    await prepare(t, [
      {
        kind: 'definition',
        key: FROST,
        payload: releasePayload(payload(FROST)),
      },
    ]);
    const expected = {
      missing: `Candidate reference ${GREATSWORD} is unavailable for ${FROST}`,
      duplicate: `Duplicate global ruleIdentity ${GREATSWORD}`,
      wrongKind: `Candidate Base Item ${GREATSWORD} is not an item`,
    };
    await expect(candidate(t, frost)).rejects.toMatchObject({
      data: expected[invalid],
    });
  });

test('released pinned Pronged Arrow Situation affects only the saved routine firing that ammunition', async () => {
  const { t, owner, scope } = await releaseFixture(modules);
  const keys = [SHORTBOW, CROSSBOW, PRONGED, BOLT];
  const ids = new Map<string, Id<'catalogEntry'>>();
  for (const key of keys) ids.set(key, await install(t, key));
  await t.run((ctx) =>
    ctx.db.insert('characterSheetEntry', {
      characterId: scope.characterId,
      catalogEntryId: ids.get(PRONGED)!,
      kind: 'item',
      active: true,
      state: { kind: 'item' },
    }),
  );
  await prepare(
    t,
    keys.map((key) => ({
      kind: 'definition',
      key,
      payload: releasePayload(payload(key)),
    })),
  );
  const runId = await reconcile(t, scope.characterId);
  await t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(runId),
  );
  const itemIds = new Map<string, Id<'characterSheetEntry'>>();
  const first = await owner.query(api.characterSheet.read, scope);
  const arrow = first?.entries.find(
    (row) => row.kind === 'item' && row.catalogEntryId === ids.get(PRONGED),
  );
  if (!arrow) throw new Error('Missing Pronged Arrow');
  itemIds.set(PRONGED, arrow._id);
  for (const key of [SHORTBOW, CROSSBOW, BOLT])
    itemIds.set(
      key,
      await owner.mutation(api.characterSheet.selectEntry, {
        ...scope,
        catalogEntryId: ids.get(key)!,
        operationId: `ammo-carry-${key}`,
      }),
    );
  for (const { weapon, ammo } of [
    { weapon: SHORTBOW, ammo: PRONGED },
    { weapon: CROSSBOW, ammo: BOLT },
  ]) {
    const sheet = await owner.query(api.characterSheet.read, scope);
    const routine = sheet?.entries.find(
      (row) =>
        row.kind === 'attackRoutine' &&
        row.state.weaponEntryId === itemIds.get(weapon),
    );
    if (!routine) throw new Error('Missing ammunition routine');
    await owner.mutation(api.characterSheet.editAttackRoutine, {
      ...scope,
      entryId: routine._id,
      ammunitionEntryId: itemIds.get(ammo)!,
      operationId: `ammo-${weapon}`,
    });
  }
  for (let reload = 0; reload < 2; reload++) {
    const sheet = withSheetCatalog(
      await owner.query(api.characterSheet.read, scope),
    );
    if (!sheet) throw new Error('Missing ammunition sheet');
    const arrow = sheet.catalogEntries.find(
      (row) => row._id === ids.get(PRONGED),
    );
    expect(arrow?.detail).toMatchObject({ ammunition: true });
    expect(arrow?.situationalNotes?.map((note) => note.text)).toContain(
      'Originally used for hunting game, a pronged arrow deals damage as if one size category smaller, but you gain a +1 bonus on attack rolls against creatures or objects one or more size categories smaller than you.',
    );
    expect(arrow?.modifiers).toContainEqual({
      target: 'attack',
      bonusType: 'untyped',
      value: 1,
      condition: {
        weapon: '$self',
        situation: {
          local:
            'against creatures or objects one or more size categories smaller than you',
        },
      },
    });
    const local =
      'against creatures or objects one or more size categories smaller than you';
    const selected = calculateCharacterSheetPreview(
      sheet,
      {},
      { situations: [{ local, sheetEntryId: itemIds.get(PRONGED)! }] },
    );
    const attacks = (routines: typeof selected.attackRoutines) =>
      Object.fromEntries(
        routines.map((row) => [row.name, row.single[0]?.attackBonus.total]),
      );
    const before = attacks(sheet.calculated.attackRoutines),
      after = attacks(selected.attackRoutines);
    expect(after.Shortbow).toBe(before.Shortbow! + 1);
    expect(after['Light Crossbow']).toBe(before['Light Crossbow']);
  }
});

const expectedMalformedIssue = {
  enum: expect.objectContaining({
    code: 'invalid_union',
    path: ['detail', 'weapon'],
    errors: expect.arrayContaining([
      expect.arrayContaining([
        expect.objectContaining({
          code: 'invalid_value',
          path: ['proficiency'],
          values: ['simple', 'martial', 'exotic', 'always'],
        }),
      ]),
    ]),
  }),
  formula: expect.objectContaining({
    code: 'invalid_format',
    path: ['detail', 'weapon', 'dice'],
  }),
  reference: expect.objectContaining({
    code: 'invalid_format',
    path: ['detail', 'baseItemKey'],
  }),
  unknownWeaponField: expect.objectContaining({
    code: 'invalid_union',
    path: ['detail', 'weapon'],
    errors: expect.arrayContaining([
      expect.arrayContaining([
        expect.objectContaining({
          code: 'unrecognized_keys',
          path: [],
          keys: ['inventedMechanic'],
        }),
      ]),
    ]),
  }),
  unknownItemField: expect.objectContaining({
    code: 'unrecognized_keys',
    path: ['detail'],
    keys: ['inventedMechanic'],
  }),
};

for (const invalid of [
  'enum',
  'formula',
  'reference',
  'unknownWeaponField',
  'unknownItemField',
] as const)
  test(`release ingestion refuses malformed ${invalid} without dropping it`, async () => {
    const { t } = await releaseFixture(modules);
    const body = payload(LONGSWORD);
    if (body.detail.kind !== 'item' || !body.detail.weapon)
      throw new Error('Missing weapon');
    const weapon = body.detail.weapon;
    const details = {
      enum: { ...body.detail, weapon: { ...weapon, proficiency: 'siege' } },
      formula: { ...body.detail, weapon: { ...weapon, dice: '1d8 + @str' } },
      reference: { ...body.detail, baseItemKey: '../Greatsword' },
      unknownWeaponField: {
        ...body.detail,
        weapon: { ...weapon, inventedMechanic: true },
      },
      unknownItemField: { ...body.detail, inventedMechanic: true },
    };
    const poisoned = { ...body, detail: details[invalid] };
    const parsed = importedCatalogEntrySchema.safeParse(poisoned);
    if (parsed.success)
      throw new Error(`Malformed ${invalid} passed validation`);
    expect(parsed.error.issues).toEqual(
      expect.arrayContaining([expectedMalformedIssue[invalid]]),
    );
    const row = {
      kind: 'definition' as const,
      key: LONGSWORD,
      payload: releasePayload(poisoned),
    };
    const rejection = expect(prepare(t, [row])).rejects;
    if (
      invalid === 'enum' ||
      invalid === 'unknownWeaponField' ||
      invalid === 'unknownItemField'
    )
      await rejection.toMatchObject({
        message: `Validator error: Expected one of object, object, object, object, object, got \`${canonicalReleaseJson(row)}\``,
      });
    else
      await rejection.toMatchObject({
        name: 'ZodError',
        issues: expect.arrayContaining([expectedMalformedIssue[invalid]]),
      });
  });

// A double weapon with no rule stating its ends, and a siege engine.
for (const [key, name] of [
  ['pf1/hk9XXmx25qaSgOUV', 'Bo Staff'],
  ['pf1/KOXje9UR6yAX0Z4i', 'Heavy Ballista'],
] as const)
  test(`excluded ${name} (${key}) retains its legacy shape and refuses single-ended candidate admission`, async () => {
    expect(payload(key).name).toBe(name);
    const imported = payload(key);
    expect(imported.detail).toHaveProperty('weapon.baseTypes');
    expect(imported.detail).not.toHaveProperty('weapon.baseType');
    const { t } = await releaseFixture(modules);
    const id = await install(t, key);
    await prepare(t, [
      { kind: 'definition', key, payload: releasePayload(imported) },
    ]);
    await expect(candidate(t, id)).rejects.toThrow(
      `Unsupported candidate weapon ${key}: unsupported or incomplete imported profile (legacy weapon shape)`,
    );
  });

test('siege ammunition retains its previous unsupported classification', () => {
  expect(payload('pf1/6S3DVUP2kyWPREt0').detail).not.toHaveProperty(
    'ammunition',
  );
});

for (const { file, price, weight, weapon } of doubleWeapons)
  test(`a double weapon's rule gives the release and the stored definition both ends: ${file}`, async () => {
    const key = `pf1/${file.split('.')[1]}`;
    const detail = { kind: 'item', consumable: false, price, weight, weapon };
    const imported = payload(key);
    expect(imported.detail).toEqual(detail);
    expect(preparedItemWeapon({ weapon: releasedWeapon(key) })).toEqual(weapon);
    expect(
      structureProblem(releasePayload(imported), new Map()),
    ).toBeUndefined();
    const { t } = await releaseFixture(modules);
    const id = await install(t, key);
    await prepare(t, [
      { kind: 'definition', key, payload: releasePayload(imported) },
    ]);
    expect((await candidate(t, id)).detail).toEqual(detail);
  });

test("each end of the seven double weapons is its PCGen row's, and the two ends deal the native record's damage types", async () => {
  const damageWords = (tags: string | undefined) =>
    (tags ?? '')
      .split('.')
      .filter((tag) => ['Bludgeoning', 'Piercing', 'Slashing'].includes(tag))
      .map((tag) => tag.toLowerCase())
      .sort();
  const nativeSchema = z.looseObject({
    system: z.looseObject({
      actions: z
        .array(
          z.looseObject({
            damage: z.looseObject({
              parts: z.array(z.looseObject({ types: z.array(z.string()) })),
            }),
          }),
        )
        .length(1),
    }),
  });
  for (const {
    file,
    row: [path, line],
  } of doubleWeapons) {
    const key = `pf1/${file.split('.')[1]}`;
    const text = await readPinned(
      'pcgen',
      `data/pathfinder/paizo/roleplaying_game/${path}`,
    );
    const tags = new Map(
      (text.split('\n')[line - 1] ?? '')
        .split('\t')
        .filter(Boolean)
        .slice(1)
        .map((tag) => [
          tag.slice(0, tag.indexOf(':')),
          tag.slice(tag.indexOf(':') + 1),
        ]),
    );
    const native = nativeSchema.parse(
      parseYaml(await readPinned('pf1', `packs/weapons-and-ammo/${file}.yaml`)),
    );
    const weapon = releasedWeapon(key);
    const first = [...weapon.damageTypes].sort();
    const other = [...(weapon.otherEnd?.damageTypes ?? first)].sort();
    expect(first, key).toEqual(damageWords(tags.get('TYPE')));
    expect(other, key).toEqual(damageWords(tags.get('ALTTYPE')));
    expect(weapon.otherEnd, key).toMatchObject({
      dice: tags.get('ALTDAMAGE'),
      threat: 21 - Number(tags.get('ALTCRITRANGE')),
      mult: Number(tags.get('ALTCRITMULT')?.slice(1)),
    });
    expect([...new Set([...first, ...other])].sort(), key).toEqual(
      [...(native.system.actions[0]?.damage.parts[0]?.types ?? [])].sort(),
    );
  }
});

// Root's decision 2026-12-05, point 2: the PCGen row's critical, CRB
// cr_equip_arms_armor.lst:188 (Whip) and :146 (Sickle), CRITRANGE:1 and
// CRITMULT:x2; every other field is the native record's.
for (const [key, price, weapon] of [
  [
    WHIP,
    1,
    {
      baseType: 'Whip',
      proficiency: 'exotic',
      groups: ['flails'],
      handedness: 'oneHanded',
      attackType: 'melee',
      dice: '1d3',
      damageTypes: ['slashing'],
      threat: 20,
      mult: 2,
      finesse: true,
      monk: false,
      thrown: false,
      strengthDamage: 'melee',
    },
  ],
  [
    SICKLE,
    6,
    {
      baseType: 'Sickle',
      proficiency: 'simple',
      groups: ['bladesLight'],
      handedness: 'light',
      attackType: 'melee',
      dice: '1d6',
      damageTypes: ['slashing'],
      threat: 20,
      mult: 2,
      finesse: true,
      monk: false,
      thrown: false,
      strengthDamage: 'melee',
    },
  ],
] as const)
  test(`the book's critical replaces the native disabled critical with no hold: ${key}`, () => {
    const body = payload(key);
    expect(body.detail).toEqual({
      kind: 'item',
      consumable: false,
      price,
      weight: 2,
      weapon,
    });
    expect(
      body.unsupported.filter(({ field }) => field.startsWith('weapon.')),
    ).toEqual([]);
  });

// The isolated copy of the Whip record keeps the Whip's key, so the mapper
// receives the Whip's committed `book` rule (20/x2); its native action is
// rewritten to an 18-20/x3 critical, which differs in threat and multiplier.
test("a book critical's threat and multiplier win over a native critical that differs from them", async () => {
  const path = 'packs/weapons-and-ammo/whip.OPTlPwKg2NyQAjhe.yaml';
  const source = z
    .looseObject({
      system: z.looseObject({
        actions: z
          .array(z.looseObject({ ability: z.looseObject({}) }))
          .length(1),
      }),
    })
    .parse(parseYaml(await readPinned('pf1', path)));
  const action = source.system.actions[0]!;
  expect(action.ability).toMatchObject({ critRange: null });
  action.ability = { ...action.ability, critRange: 18, critMult: 3 };
  const { materializePinnedTree } = await import('./pinned-sources');
  const { importCatalog } = await import('../../scripts/catalog/import');
  const { default: remaps } =
    await import('../../scripts/catalog/reviewed-remaps.json');
  const { reviewedCuration } =
    await import('../../scripts/catalog/reviewed-curation-data');
  const tree = await materializePinnedTree([`pf1/${path}`]);
  try {
    await writeFile(join(tree.systemPath, path), stringifyYaml(source));
    const body = (
      await importCatalog({
        ...tree,
        remaps,
        curation: reviewedCuration,
        wholeCorpus: false,
      })
    ).catalog.entries.find((row) => row.externalKey === WHIP);
    expect(body?.detail).toMatchObject({
      weapon: { dice: '1d3', threat: 20, mult: 2 },
    });
    expect(
      body?.unsupported.filter(({ field }) => field.startsWith('weapon.')),
    ).toEqual([]);
  } finally {
    await tree.dispose();
  }
});

test('a record whose native action disables criticals and has no rule keeps its base body: Net', () => {
  const body = payload(NET);
  expect(body.detail).toEqual({
    kind: 'item',
    consumable: false,
    price: 20,
    weight: 6,
    weapon: {
      baseType: 'Net',
      proficiency: 'exotic',
      groups: ['thrown'],
      handedness: 'oneHanded',
      attackType: 'ranged',
      damageTypes: [],
      finesse: false,
      monk: false,
      thrown: true,
      strengthDamage: 'thrown',
      rangeIncrement: 10,
    },
  });
  expect(
    body.unsupported.filter(({ field }) => field.startsWith('weapon.')),
  ).toEqual([
    {
      field: 'weapon.damage',
      reason:
        'Source has no primary damage dice; special non-damaging attack remains held.',
    },
  ]);
});

test("a saved routine with a Quarterstaff and its other end gives two lines; the Gnome Hooked Hammer's other end is its own", async () => {
  const keys = [QUARTERSTAFF, HOOKED_HAMMER];
  const { t, owner, scope } = await releaseFixture(modules);
  const ids = new Map<string, Id<'catalogEntry'>>();
  for (const key of keys) ids.set(key, await install(t, key));
  // One carried item makes this Character part of the release impact run.
  await t.run((ctx) =>
    ctx.db.insert('characterSheetEntry', {
      characterId: scope.characterId,
      catalogEntryId: ids.get(QUARTERSTAFF)!,
      kind: 'item',
      active: true,
      state: { kind: 'item' },
    }),
  );
  await prepare(
    t,
    keys.map((key) => ({
      kind: 'definition',
      key,
      payload: releasePayload(payload(key)),
    })),
  );
  const runId = await reconcile(t, scope.characterId);
  await t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(runId),
  );
  // No class levels (base attack bonus +0), Strength 18 (+4), proficient
  // with simple weapons and the Gnome Hooked Hammer, no feats.
  await owner.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    scores: { strength: 18 },
    operationId: 'strength-18',
  });
  for (const proficiency of [
    { category: 'simple' },
    { baseType: 'Gnome Hooked Hammer' },
  ] as const)
    await owner.mutation(api.characterSheet.setManualProficiency, {
      ...scope,
      proficiency,
      disposition: 'added',
      operationId: `proficiency-${JSON.stringify(proficiency)}`,
    });
  const routines = new Map<string, Id<'characterSheetEntry'>>();
  for (const key of keys) {
    const weaponEntryId = await owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: ids.get(key)!,
      operationId: `carry-${key}`,
    });
    routines.set(
      key,
      await owner.mutation(api.characterSheet.createAttackRoutine, {
        ...scope,
        weaponEntryId,
        offHand: { kind: 'otherEnd', mode: 'melee' },
        operationId: `both-ends-${key}`,
      }),
    );
  }
  for (let reload = 0; reload < 2; reload++) {
    const saved = withSheetCatalog(
      await owner.query(api.characterSheet.read, scope),
    );
    if (!saved) throw new Error('Missing two-ended sheet');
    const routine = (key: string) => {
      const row = saved.calculated.attackRoutines.find(
        (row) => row.entryId === routines.get(key),
      );
      if (!row) throw new Error(`Missing routine ${key}`);
      return row;
    };
    const staff = routine(QUARTERSTAFF);
    expect(staff.full).toHaveLength(2);
    // First end: +0 base attack, +4 Strength, -4 for two-weapon fighting
    // with a light off hand (the other end counts as light) = +0; damage
    // full Strength, +4.
    expect(staff.full.find((line) => line.hand === 'main')).toMatchObject({
      end: 'primary',
      attackBonus: { total: 0 },
      damageBonus: { total: 4 },
      damageDice: '1d6',
      damageType: 'bludgeoning',
      criticalThreat: { total: 20 },
      criticalMultiplier: { total: 2 },
    });
    // Other end: +0 base attack, +4 Strength, -8 for the light off hand
    // without Two-Weapon Fighting = -4; damage half Strength, +2.
    expect(staff.full.find((line) => line.hand === 'off')).toMatchObject({
      end: 'otherEnd',
      attackBonus: { total: -4 },
      damageBonus: { total: 2 },
      damageDice: '1d6',
      damageType: 'bludgeoning',
      criticalThreat: { total: 20 },
      criticalMultiplier: { total: 2 },
    });
    expect(
      routine(HOOKED_HAMMER).full.find((line) => line.hand === 'off'),
    ).toMatchObject({
      end: 'otherEnd',
      damageDice: '1d6',
      damageType: 'piercing',
      criticalThreat: { total: 20 },
      criticalMultiplier: { total: 4 },
    });
    expect(
      routine(HOOKED_HAMMER).full.find((line) => line.hand === 'main'),
    ).toMatchObject({
      damageDice: '1d8',
      damageType: 'bludgeoning',
      criticalMultiplier: { total: 3 },
    });
  }
});

for (const source of fallbackSources)
  test(`fallback diagnostics describe only the selected legacy mapping: ${source}`, () => {
    const row = payload(`pf1/${source.split('.')[1]}`);
    expect(row.detail).toHaveProperty('weapon.baseTypes');
    expect(
      row.unsupported.filter((finding) => finding.field.startsWith('weapon')),
    ).toEqual([
      {
        field: 'weapon.damage',
        reason: 'Damage formula needs feature mapping.',
        value: '',
      },
    ]);
  });

// Archived old-shape bodies: Angelfall's native placeholder is 1d4 melee despite
// its composite-longbow description; no historical release conversion supported it.
for (const [key, baseType, handedness, dice] of [
  ['pf1-content/zaEFBVAIFds18oVh', 'Longbow', 'light', '1d4'],
  [LONGSWORD, 'Longsword', '1h', '1d8'],
  [CROSSBOW, 'Light Crossbow', 'ranged', '1d8'],
] as const)
  test(`candidate conversion refuses unqualified old weapon shape with identity: ${key}`, async () => {
    const { t, scope } = await releaseFixture(modules);
    const id = await install(t, key);
    const body = payload(LONGSWORD);
    await t.run((ctx) =>
      ctx.db.insert('characterSheetEntry', {
        characterId: scope.characterId,
        catalogEntryId: id,
        kind: 'item',
        active: true,
        state: { kind: 'item' },
      }),
    );
    await prepare(t, [
      {
        kind: 'definition',
        key,
        payload: releasePayload({
          ...body,
          externalKey: key,
          upstreamKey: key,
          detail: {
            kind: 'item',
            consumable: false,
            price: 0,
            weight: 0,
            weapon: {
              baseTypes: [baseType],
              proficiency: 'simple',
              groups: [],
              handedness,
              dice,
              damageTypes: [],
              threat: 20,
              mult: 2,
              finesse: false,
              thrown: false,
            },
          },
        }),
      },
    ]);
    await expect(candidate(t, id)).rejects.toThrow(
      `Unsupported candidate weapon ${key}: unsupported or incomplete imported profile (legacy weapon shape)`,
    );
    await expect(candidate(t, id)).rejects.toMatchObject({
      data: `Unsupported candidate weapon ${key}: unsupported or incomplete imported profile (legacy weapon shape)`,
    });
  });

for (const key of ['pf1/lNkiFRCBELwKFaTg', 'pf1/2GcN9zdtzr0YbLve'])
  test(`native composite tag supplies the bow profile independently of display name: ${key}`, () => {
    expect(payload(key).detail).toMatchObject({
      weapon: {
        strengthDamage: 'compositeBow',
        strengthRating: 0,
        reload: 'free',
      },
    });
  });

for (const [key, expected] of [
  ['pf1/7zvBqNNlc5i5EtFd', { thrown: true, thrownRangeIncrement: 10 }],
  ['pf1/mCwwHo32SU7kjGyu', { handedness: 'light' }],
  ['pf1/42M7kFLkyccrj1uf', { handedness: 'light' }],
  [
    'pf1/ZBnZt4RlEg7ckoKE',
    { handedness: 'oneHanded', dice: '1d8', reload: 'move' },
  ],
] as const)
  test(`source context resolves the selected grip or thrown contract: ${key}`, () => {
    expect(payload(key).detail).toMatchObject({ weapon: expected });
  });

test('Mancatcher no-critical source contract stays explicitly unresolved in the attack model', () => {
  const body = payload('pf1/c2cwyWi0Jn5PMggb');
  expect(body.detail).not.toHaveProperty('weapon.threat');
  expect(body.detail).not.toHaveProperty('weapon.mult');
  expect(body.unsupported).toContainEqual({
    field: 'weapon.critical',
    reason:
      'Source specifies no critical multiplier; the stored attack model cannot represent a non-critical attack.',
  });
});

for (const [key, field] of [
  ['pf1/CUFJ4SDh7TKSrjx0', 'strengthDamage'],
  ['pf1/vyRDu111njgEV8xw', 'reload'],
  ['pf1/J0zfGICU57qryKxj', 'criticalEffects'],
] as const)
  test(`held ${field} cannot produce a calculable candidate: ${key}`, async () => {
    const { t } = await releaseFixture(modules);
    const id = await install(t, key);
    await prepare(t, [
      { kind: 'definition', key, payload: releasePayload(payload(key)) },
    ]);
    await expect(candidate(t, id)).rejects.toMatchObject({
      data: `Unsupported candidate weapon ${key}: unresolved ${field}`,
    });
  });

test('the independent expectation fixture reproduces from pinned source files and explicit source decisions', () => {
  expect(
    execFileSync(process.execPath, ['tests/catalog/weapon-expectations.mjs'], {
      encoding: 'utf8',
    }),
  ).toContain('Source-derived expectations: 101 records;');
});

test('the actual pinned Angelfall Bow placeholder is refused at the real candidate boundary', async () => {
  const key = 'pf1-content/zaEFBVAIFds18oVh';
  expect(
    createHash('sha256')
      .update(await readPinned('pf1-content', angelfallFile))
      .digest('hex'),
  ).toBe(angelfallSha256);
  const body = payload(key);
  expect(body.name).toBe('Angelfall Bow');
  expect(body.detail).toMatchObject({
    weapon: { baseTypes: ['Longbow'], dice: '1d4', handedness: 'light' },
  });
  const { t } = await releaseFixture(modules);
  const id = await install(t, key);
  await prepare(t, [
    { kind: 'definition', key, payload: releasePayload(body) },
  ]);
  await expect(candidate(t, id)).rejects.toMatchObject({
    data: `Unsupported candidate weapon ${key}: unsupported or incomplete imported profile (legacy weapon shape)`,
  });
});

test('unreviewed sling variants refuse instead of inheriting ordinary sling statistics', async () => {
  const cases = [
    [
      'pf1/JRfUcNzydUeBm76p',
      'spear-sling.JRfUcNzydUeBm76p',
      'Loading a spear-sling is a standard',
    ],
    [
      'pf1/VwxTLVOEPfbvIv9B',
      'sling-glove.VwxTLVOEPfbvIv9B',
      'Loading a sling glove is a free action',
    ],
    [
      'pf1/nSZTb7vN2SH2KwRG',
      'halfling-double-sling.nSZTb7vN2SH2KwRG',
      'use the second end to make one additional ranged attack',
    ],
  ] as const;
  const { t } = await releaseFixture(modules);
  const ids = new Map<string, Id<'catalogEntry'>>();
  for (const [key, file, passage] of cases) {
    expect(
      await readPinned('pf1', `packs/weapons-and-ammo/${file}.yaml`),
    ).toContain(passage);
    ids.set(key, await install(t, key));
  }
  await prepare(
    t,
    cases.map(([key]) => ({
      kind: 'definition',
      key,
      payload: releasePayload(payload(key)),
    })),
  );
  for (const [key] of cases) {
    // These used to have plausible but incorrect fields already present, so
    // the missing-field guard alone could not protect this source contract.
    await expect(candidate(t, ids.get(key)!)).rejects.toMatchObject({
      data: `Unsupported candidate weapon ${key}: unsupported or incomplete imported profile (legacy weapon shape)`,
    });
    expect(payload(key).detail, key).not.toHaveProperty('weapon.reload');
    expect(payload(key).detail, key).not.toHaveProperty(
      'weapon.strengthDamage',
    );
  }
});

test('the native double group refuses a one-ended conversion independently of its base-type name', async () => {
  const key = 'pf1/nSZTb7vN2SH2KwRG';
  const path =
    'packs/weapons-and-ammo/halfling-double-sling.nSZTb7vN2SH2KwRG.yaml';
  const raw: unknown = parseYaml(await readPinned('pf1', path));
  const source = z
    .looseObject({
      system: z.looseObject({
        baseTypes: z.array(z.string()),
        weaponGroups: z.array(z.string()),
        properties: z.record(z.string(), z.unknown()).optional(),
      }),
    })
    .parse(raw);
  expect(source.system.weaponGroups).toContain('double');
  expect(source.system.properties?.dbl).not.toBe(true);
  // Mutate only the isolated copy's base alias. The real source's double
  // classification must still win over a reviewed single-ended profile.
  source.system.baseTypes = ['Sling'];
  const { materializePinnedTree } = await import('./pinned-sources');
  const { importCatalog } = await import('../../scripts/catalog/import');
  const { default: remaps } =
    await import('../../scripts/catalog/reviewed-remaps.json');
  const { reviewedCuration } =
    await import('../../scripts/catalog/reviewed-curation-data');
  const tree = await materializePinnedTree([`pf1/${path}`]);
  try {
    await writeFile(join(tree.systemPath, path), stringifyYaml(source));
    const artifact = await importCatalog({
      ...tree,
      remaps,
      curation: reviewedCuration,
      wholeCorpus: false,
    });
    const body = artifact.catalog.entries.find(
      (row) => row.externalKey === key,
    );
    expect(body?.detail).toHaveProperty(
      'weapon.groups',
      expect.arrayContaining(['double']),
    );
    const { t } = await releaseFixture(modules);
    const id = await install(t, key);
    await prepare(t, [
      { kind: 'definition', key, payload: releasePayload(body) },
    ]);
    await expect(candidate(t, id)).rejects.toMatchObject({
      data: `Unsupported candidate weapon ${key}: unsupported or incomplete imported profile (legacy weapon shape)`,
    });
  } finally {
    await tree.dispose();
  }
});

test('saved Whip and Sickle give ordinary attacks at 20/x2; Mancatcher, Net and Lasso profiles expose incomplete statistics instead', async () => {
  const ordinary = [WHIP, SICKLE];
  const incomplete = ['pf1/c2cwyWi0Jn5PMggb', NET, 'pf1/P1zlk4ivL3jjyvp2'];
  const keys = [...ordinary, ...incomplete];
  const { t, owner, scope } = await releaseFixture(modules);
  const ids = new Map<string, Id<'catalogEntry'>>();
  for (const key of keys) ids.set(key, await install(t, key));
  await t.run((ctx) =>
    ctx.db.insert('characterSheetEntry', {
      characterId: scope.characterId,
      catalogEntryId: ids.get(keys[0]!)!,
      kind: 'item',
      active: true,
      state: { kind: 'item' },
    }),
  );
  await prepare(
    t,
    keys.map((key) => ({
      kind: 'definition',
      key,
      payload: releasePayload(payload(key)),
    })),
  );
  const runId = await reconcile(t, scope.characterId);
  await t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(runId),
  );
  // No class levels (base attack bonus +0), Strength 14 (+2), proficient
  // with simple weapons and the Whip, no feats.
  await owner.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    scores: { strength: 14 },
    operationId: 'strength-14',
  });
  for (const proficiency of [
    { category: 'simple' },
    { baseType: 'Whip' },
  ] as const)
    await owner.mutation(api.characterSheet.setManualProficiency, {
      ...scope,
      proficiency,
      disposition: 'added',
      operationId: `proficiency-${JSON.stringify(proficiency)}`,
    });
  const incompleteWarning = expect.objectContaining({
    kind: 'unresolved',
    message: expect.stringContaining('statistics are incomplete'),
  });
  const routines = new Map<string, Id<'characterSheetEntry'>>();
  for (const key of keys) {
    const weaponEntryId = await owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: ids.get(key)!,
      operationId: `unresolved-carry-${key}`,
    });
    routines.set(
      key,
      await owner.mutation(api.characterSheet.createAttackRoutine, {
        ...scope,
        weaponEntryId,
        operationId: `unresolved-routine-${key}`,
      }),
    );
  }
  for (let reload = 0; reload < 2; reload++) {
    const saved = withSheetCatalog(
      await owner.query(api.characterSheet.read, scope),
    );
    if (!saved) throw new Error('Missing unresolved profile sheet');
    const lines = new Map(
      saved.calculated.attackRoutines.map((row) => [row.entryId, row]),
    );
    // Each: +0 base attack and +2 Strength to hit; one hand (the Whip
    // one-handed, the Sickle light) adds Strength once, +2, to damage.
    for (const [key, dice] of [
      [WHIP, '1d3'],
      [SICKLE, '1d6'],
    ] as const)
      expect(lines.get(routines.get(key)!), key).toMatchObject({
        single: [
          {
            attackBonus: { total: 2 },
            damageBonus: { total: 2 },
            damageDice: dice,
            damageType: 'slashing',
            criticalThreat: { total: 20 },
            criticalMultiplier: { total: 2 },
          },
        ],
        warnings: expect.not.arrayContaining([incompleteWarning]),
      });
    for (const key of incomplete)
      expect(lines.get(routines.get(key)!), key).toMatchObject({
        single: [],
        full: [],
        warnings: expect.arrayContaining([incompleteWarning]),
      });
  }
});

// Pinned Pistol (Ultimate Combat p.43): capacity 1 and firearm ammunition;
// its reload/Strength procedure has no reviewed stored-profile mapping.
test('an unreviewed native Pistol cannot become unlimited attacks with zero Strength', async () => {
  const key = 'pf1/RRh1u2ccgLv1ynu8';
  const body = payload(key);
  expect(body.name).toBe('Pistol');
  const { t, owner, scope } = await releaseFixture(modules);
  const id = await install(t, key);
  await prepare(t, [
    { kind: 'definition', key, payload: releasePayload(body) },
  ]);
  await expect(candidate(t, id)).rejects.toMatchObject({
    data: `Unsupported candidate weapon ${key}: unresolved strengthDamage, reload`,
  });
  const before = await owner.query(api.characterSheet.read, scope);
  const runId = await discover(t);
  expect(
    await t.mutation(internal.catalogReleaseImpact.finish, { runId }),
  ).toBe(false);
  expect(await owner.query(api.characterSheet.read, scope)).toEqual(before);
});

test('source-backed unreviewed ranged procedures are explicitly held before conversion', async () => {
  for (const [key, path, passage] of launcherCases) {
    expect(await readPinned('pf1', path), key).toContain(passage);
    expect(payload(key).detail, key).toHaveProperty('weapon.unresolved', [
      'strengthDamage',
      'reload',
    ]);
  }
});

test('every nonselected calculable native profile with missing ranged semantics refuses at the real candidate boundary', async () => {
  const included = new Set(baseline.map((row) => row.key));
  const incomplete = entries.flatMap((row) => {
    if (included.has(row.externalKey) || row.detail.kind !== 'item') return [];
    const weapon = row.detail.weapon;
    if (
      !weapon ||
      !('baseType' in weapon) ||
      weapon.attackType !== 'ranged' ||
      !weapon.dice ||
      weapon.threat === undefined ||
      weapon.mult === undefined
    )
      return [];
    // The stored calculator otherwise interprets these omissions as zero
    // Strength damage and unlimited attacks. This is its completeness contract,
    // not a list of weapon names or an expected profile copied from the mapper.
    const missing: ('strengthDamage' | 'reload')[] = [];
    if (weapon.strengthDamage === undefined) missing.push('strengthDamage');
    if (!weapon.thrown && weapon.reload === undefined) missing.push('reload');
    return missing.length ? [{ row, missing }] : [];
  });
  const { t } = await releaseFixture(modules);
  const ids = new Map<string, Id<'catalogEntry'>>();
  for (const { row } of incomplete)
    ids.set(row.externalKey, await install(t, row.externalKey));
  await prepare(
    t,
    incomplete.map(({ row }) => ({
      kind: 'definition',
      key: row.externalKey,
      payload: releasePayload(row),
    })),
  );
  for (const { row, missing } of incomplete) {
    expect(row.detail, row.externalKey).toHaveProperty(
      'weapon.unresolved',
      missing,
    );
    await expect(candidate(t, ids.get(row.externalKey)!)).rejects.toMatchObject(
      {
        data: `Unsupported candidate weapon ${row.externalKey}: unresolved ${missing.join(', ')}`,
      },
    );
  }
  for (const [key] of launcherCases)
    expect(incomplete.map(({ row }) => row.externalKey)).toContain(key);
});

test('a self-referential Base Item refuses with identity and preserves the public saved sheet', async () => {
  const { t, owner, scope } = await releaseFixture(modules);
  const id = await install(t, FROST);
  await install(t, GREATSWORD);
  await t.run((ctx) =>
    ctx.db.insert('characterSheetEntry', {
      characterId: scope.characterId,
      catalogEntryId: id,
      kind: 'item',
      active: true,
      state: { kind: 'item' },
    }),
  );
  const first = await prepare(
    t,
    [FROST, GREATSWORD].map((key) => ({
      kind: 'definition',
      key,
      payload: releasePayload(payload(key)),
    })),
  );
  const firstRun = await reconcile(t, scope.characterId);
  await t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(firstRun),
  );
  const selected = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: id,
    operationId: 'valid-frost',
  });
  const frostRoutineId = await owner.mutation(
    api.characterSheet.createAttackRoutine,
    {
      ...scope,
      weaponEntryId: selected,
      operationId: 'valid-frost-routine',
    },
  );
  const before = await owner.query(api.characterSheet.read, scope);
  const calculated = withSheetCatalog(before)?.calculated;
  const frostRoutines = calculated?.attackRoutines.filter(
    (routine) => routine.entryId === frostRoutineId,
  );
  expect(frostRoutines).toHaveLength(1);
  expect(frostRoutines?.[0]?.single[0]?.damageDice).toBe('2d6');
  const body = payload(FROST);
  if (body.detail.kind !== 'item') throw new Error('Missing Frost Brand item');
  await prepare(
    t,
    [
      {
        kind: 'definition',
        key: FROST,
        payload: releasePayload({
          ...body,
          detail: { ...body.detail, baseItemKey: FROST },
        }),
      },
    ],
    2,
    {
      releaseNumber: 1,
      artifactFingerprint: first.manifest.artifactFingerprint,
    },
  );
  await expect(candidate(t, id, 2)).rejects.toMatchObject({
    data: `Candidate Base Item ${FROST} cannot reference itself`,
  });
  const nextRun = await discover(t, 2);
  expect(
    await t.mutation(internal.catalogReleaseImpact.finish, { runId: nextRun }),
  ).toBe(false);
  expect(await owner.query(api.characterSheet.read, scope)).toEqual(before);
});

// The released Unarmed Strike as the base c2fed28f releases it, transcribed
// from its pinned record, less its weapon (root's decision 2026-12-05, point
// 4): the sheet's built-in unarmed strike is its weapon.
const unarmedDescription =
  '<p>The damage from an unarmed strike is considered weapon damage for the purposes of effects that give you a bonus on weapon damage rolls.</p><p>An unarmed strike is always considered a light weapon. Therefore, you can use the Weapon Finesse feat to apply your Dexterity modifier instead of your Strength modifier to attack rolls with an unarmed strike.</p><p>Unarmed strikes do not count as natural weapons (see Combat in core rulebook).</p>';
const unarmedDetail = { kind: 'item', consumable: false, price: 0, weight: 0 };
const unarmedEntry = {
  externalKey: UNARMED,
  upstreamKey: UNARMED,
  pack: 'monster-abilities',
  name: 'Unarmed Strike',
  detail: unarmedDetail,
  description: unarmedDescription,
  sources: [{ book: 'PZO1110', pages: '142, 149' }],
  modifiers: [],
  unsupported: [
    {
      field: 'gameContent',
      reason:
        'Source game-content fields retained for feature curation; only explicitly mapped detail/modifiers have an interpretation.',
      value: {
        actions: [
          {
            _id: 'h1prw1ahiomk0bs5',
            ability: { attack: 'str', damage: 'str', damageMult: 1 },
            actionType: 'mwak',
            activation: { type: 'attack', unchained: { type: 'attack' } },
            damage: {
              parts: [
                { formula: 'sizeRoll(1, 3, @size)', types: ['bludgeoning'] },
              ],
            },
            name: 'Attack',
            nonlethal: true,
            range: { units: 'melee' },
            tag: 'unarmedStrike',
          },
        ],
      },
    },
  ],
  situationalNotes: [
    {
      target: 'damage',
      text: 'The damage from an unarmed strike is considered weapon damage for the purposes of effects that give you a bonus on weapon damage rolls.',
    },
    {
      target: 'attack',
      text: 'Unarmed strikes do not count as natural weapons (see Combat in core rulebook).',
    },
  ],
};

test('Unarmed Strike is released with no weapon body and every other field as at the base, and the structure check passes it', async () => {
  const imported = payload(UNARMED);
  expect(imported).toEqual(unarmedEntry);
  expect(structureProblem(releasePayload(imported), new Map())).toBeUndefined();
  // The candidate conversion, which refused the legacy weapon, now admits it.
  const { t } = await releaseFixture(modules);
  const id = await install(t, UNARMED);
  await prepare(t, [
    { kind: 'definition', key: UNARMED, payload: releasePayload(imported) },
  ]);
  expect((await candidate(t, id)).detail).toEqual(unarmedDetail);
});

test('the other pinned monster-abilities records of type attack keep their legacy weapon bodies', () => {
  for (const [file, baseTypes, dice] of otherAttacks) {
    const key = `pf1/${file.split('.')[1]}`;
    expect(payload(key).detail, key).toMatchObject({
      weapon: { baseTypes, dice },
    });
    expect(payload(key).detail, key).not.toHaveProperty('weapon.baseType');
  }
});

test('a saved sheet carrying Unarmed Strike in Gear has exactly the attack lines it has without it, the built-in unarmed strike among them', async () => {
  const { t, owner, scope } = await releaseFixture(modules);
  const ids = new Map<string, Id<'catalogEntry'>>();
  for (const key of [UNARMED, ARROW]) ids.set(key, await install(t, key));
  // One carried Arrow makes this Character part of the release impact run;
  // it has no weapon, so it adds no attack line.
  const carriedArrow = await t.run((ctx) =>
    ctx.db.insert('characterSheetEntry', {
      characterId: scope.characterId,
      catalogEntryId: ids.get(ARROW)!,
      kind: 'item',
      active: true,
      state: { kind: 'item' },
    }),
  );
  await prepare(
    t,
    [UNARMED, ARROW].map((key) => ({
      kind: 'definition',
      key,
      payload: releasePayload(payload(key)),
    })),
  );
  const runId = await reconcile(t, scope.characterId);
  await t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(runId),
  );
  // No class levels (base attack bonus +0) and Strength 14 (+2).
  await owner.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    scores: { strength: 14 },
    operationId: 'strength-14',
  });
  const builtIn = await owner.mutation(api.characterSheet.createAttackRoutine, {
    ...scope,
    weaponEntryId: 'unarmed',
    operationId: 'built-in-unarmed',
  });
  const read = async () => {
    const sheet = withSheetCatalog(
      await owner.query(api.characterSheet.read, scope),
    );
    if (!sheet) throw new Error('Missing saved sheet');
    return sheet;
  };
  const without = (await read()).calculated.attackRoutines;
  // The built-in unarmed strike: +2 to hit and to damage, 1d3 nonlethal
  // bludgeoning, 20/x2 (CRB pp. 142, 182).
  const builtInLine = {
    attackKind: 'unarmed',
    damageKind: 'nonlethal',
    attackBonus: { total: 2 },
    damageBonus: { total: 2 },
    damageDice: '1d3',
    damageType: 'bludgeoning',
    criticalThreat: { total: 20 },
    criticalMultiplier: { total: 2 },
  };
  const builtInLines = [
    {
      entryId: builtIn,
      weaponEntryId: 'unarmed',
      single: [builtInLine],
      full: [builtInLine],
    },
  ];
  expect(without).toMatchObject(builtInLines);
  // The carried Arrow's Note 0, on attack, as the sheet attaches it to a
  // melee attack bonus.
  const arrowNote = {
    builtIn: false,
    catalogEntryId: ids.get(ARROW)!,
    entryName: 'Arrow',
    noteIndex: 0,
    sheetEntryId: carriedArrow,
    source: ARROW,
    target: 'attack.melee',
    text: 'An arrow used as a melee weapon is treated as a light improvised weapon (-4 penalty on attack rolls) and deals damage as a dagger of its size (critical multiplier x2).',
    waiting: false,
  };
  // Without the item, each line's attack bonus has one Note, the Arrow's,
  // and its damage bonus none.
  for (const line of [...without[0]!.single, ...without[0]!.full]) {
    expect(line.attackBonus.notes).toEqual([arrowNote]);
    expect(line.damageBonus.notes).toBeUndefined();
  }
  const carried = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: ids.get(UNARMED)!,
    operationId: 'carry-unarmed-strike',
  });
  // The item's Notes as the sheet attaches them: its Note 1 on attack and
  // Note 0 on damage, each on melee statistics.
  const unarmedNote = (
    noteIndex: number,
    target: 'attack.melee' | 'damage.melee',
    text: string,
  ) => ({
    builtIn: false,
    catalogEntryId: ids.get(UNARMED)!,
    entryName: 'Unarmed Strike',
    noteIndex,
    sheetEntryId: carried,
    source: UNARMED,
    target,
    text,
    waiting: false,
  });
  const attackNote = unarmedNote(
    1,
    'attack.melee',
    'Unarmed strikes do not count as natural weapons (see Combat in core rulebook).',
  );
  const damageNote = unarmedNote(
    0,
    'damage.melee',
    'The damage from an unarmed strike is considered weapon damage for the purposes of effects that give you a bonus on weapon damage rolls.',
  );
  type Line = (typeof without)[number]['single'][number];
  const withUnarmedNotes = (line: Line) => ({
    ...line,
    attackBonus: { ...line.attackBonus, notes: [arrowNote, attackNote] },
    damageBonus: { ...line.damageBonus, notes: [damageNote] },
  });
  for (let reload = 0; reload < 2; reload++) {
    const sheet = await read();
    expect(sheet.entries.find((row) => row._id === carried)).toMatchObject({
      kind: 'item',
      catalogEntryId: ids.get(UNARMED),
    });
    expect(
      sheet.catalogEntries.find((row) => row._id === ids.get(UNARMED))?.detail,
    ).toEqual(unarmedDetail);
    // The carried item's own two Situational Notes attach, once each, to
    // each melee line's attack bonus (after the Arrow's Note) and damage
    // bonus, as every carried item's Notes do; nothing else on the lines
    // differs from the sheet without it.
    expect(sheet.calculated.attackRoutines).toEqual(
      without.map((routine) => ({
        ...routine,
        single: routine.single.map(withUnarmedNotes),
        full: routine.full.map(withUnarmedNotes),
      })),
    );
    expect(sheet.calculated.attackRoutines).toMatchObject(builtInLines);
    expect(JSON.stringify(sheet.calculated)).not.toContain(
      'statistics are incomplete',
    );
  }
});

test("the thirteen specific magic weapons whose rules name a Base Item are released with that Base Item's key and no weapon, and the structure check passes them", () => {
  const released = new Map(
    entries.map((row) => [row.externalKey, releasePayload(row)]),
  );
  for (const { file, baseItemKey, price, weight, extra } of baseItemWeapons) {
    const key = contentKey(file);
    expect(payload(key).detail, key).toEqual({
      kind: 'item',
      consumable: false,
      baseItemKey,
      price,
      weight,
      ...extra,
    });
    // The record keeps only its retained game content as a finding.
    expect(
      payload(key).unsupported.map(({ field }) => field),
      key,
    ).toEqual(['gameContent']);
    expect(structureProblem(released.get(key), released), key).toBeUndefined();
  }
  expect(payload(BLADE_OF_BINDING).detail).toMatchObject({
    baseItemKey: 'pf1/oyUApQSVsAqzyjdz',
  });
  expect(payload('pf1-content/0gIMa4XruFSFJrVI').detail).toMatchObject({
    baseItemKey: 'pf1/fOSuWwRSZLTrROch',
  });
});

test('Hammer of Thunderbolts, The Shield of the Sun and Sparkwake Starknife keep their legacy weapons, which the structure check refuses', () => {
  const released = new Map(
    entries.map((row) => [row.externalKey, releasePayload(row)]),
  );
  for (const { file, detail } of leftOut) {
    const key = contentKey(file);
    expect(payload(key).detail, key).toEqual(detail);
    expect(structureProblem(released.get(key), released), key).toBe(
      'unsupported or incomplete imported profile (legacy weapon shape)',
    );
  }
});

test("a saved sheet's Blade of Binding and Lance of Jousting attack with their Base Items' weapons", async () => {
  const { t, owner, scope } = await releaseFixture(modules);
  const keys = [BLADE_OF_BINDING, GREATSWORD, LANCE_OF_JOUSTING, LANCE, ARROW];
  const ids = new Map<string, Id<'catalogEntry'>>();
  for (const key of keys) ids.set(key, await install(t, key));
  // One carried Arrow makes this Character part of the release impact run.
  await t.run((ctx) =>
    ctx.db.insert('characterSheetEntry', {
      characterId: scope.characterId,
      catalogEntryId: ids.get(ARROW)!,
      kind: 'item',
      active: true,
      state: { kind: 'item' },
    }),
  );
  await prepare(
    t,
    keys.map((key) => ({
      kind: 'definition',
      key,
      payload: releasePayload(payload(key)),
    })),
  );
  const runId = await reconcile(t, scope.characterId);
  await t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(runId),
  );
  await owner.mutation(api.characterSheet.setManualProficiency, {
    ...scope,
    proficiency: { category: 'martial' },
    disposition: 'added',
    operationId: 'proficiency-martial',
  });
  // No class levels (base attack bonus +0) and Strength 18 (+4).
  await owner.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    scores: { strength: 18 },
    operationId: 'strength-18',
  });
  for (const key of [BLADE_OF_BINDING, LANCE_OF_JOUSTING])
    await owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: ids.get(key)!,
      operationId: `carry-${key}`,
    });
  const sheet = withSheetCatalog(
    await owner.query(api.characterSheet.read, scope),
  );
  if (!sheet) throw new Error('Missing saved sheet');
  const line = (name: string) =>
    sheet.calculated.attackRoutines.find((row) => row.name === name)?.single[0];
  // Each is wielded in two hands: +4 Strength and +1 enhancement to hit,
  // 6 (one and a half times Strength) and +1 enhancement to damage.
  // Blade of Binding: the Greatsword's dice, 2d6, and critical, 19-20/x2.
  expect(line('Blade of Binding')).toMatchObject({
    attackBonus: { total: 5 },
    damageDice: '2d6',
    damageBonus: { total: 7 },
    criticalThreat: { total: 19 },
    criticalMultiplier: { total: 2 },
  });
  // Lance of Jousting: the Lance's dice, 1d8, and critical, 20/x3.
  expect(line('Lance of Jousting')).toMatchObject({
    attackBonus: { total: 5 },
    damageDice: '1d8',
    damageBonus: { total: 7 },
    criticalThreat: { total: 20 },
    criticalMultiplier: { total: 3 },
  });
});

test("a sheet proficient with the Dagger by base type, as an imported class's named weapon grants it, wields Dagger of Venom without the nonproficiency penalty", async () => {
  // class-proficiencies pins an imported class's named weapon as a base-type
  // grant (the imported Wizard's "Wizard: Dagger" is { baseType: 'Dagger' },
  // convex/classProficiencies.integration.test.ts); a manual grant of the
  // same base type is matched by the same matchesProficiency.
  const { t, owner, scope } = await releaseFixture(modules);
  const VENOM = 'pf1-content/zuJ9vpa3G83SwLzd';
  const keys = [VENOM, DAGGER, ARROW];
  const ids = new Map<string, Id<'catalogEntry'>>();
  for (const key of keys) ids.set(key, await install(t, key));
  // One carried Arrow makes this Character part of the release impact run.
  await t.run((ctx) =>
    ctx.db.insert('characterSheetEntry', {
      characterId: scope.characterId,
      catalogEntryId: ids.get(ARROW)!,
      kind: 'item',
      active: true,
      state: { kind: 'item' },
    }),
  );
  await prepare(
    t,
    keys.map((key) => ({
      kind: 'definition',
      key,
      payload: releasePayload(payload(key)),
    })),
  );
  const runId = await reconcile(t, scope.characterId);
  await t.mutation(
    internal.catalogReleaseActivation.activate,
    activationArgs(runId),
  );
  // No class levels (base attack bonus +0) and Strength 18 (+4).
  await owner.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    scores: { strength: 18 },
    operationId: 'strength-18',
  });
  await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: ids.get(VENOM)!,
    operationId: 'carry-venom',
  });
  const attack = async () => {
    const sheet = withSheetCatalog(
      await owner.query(api.characterSheet.read, scope),
    );
    return sheet?.calculated.attackRoutines.find(
      (row) => row.name === 'Dagger of Venom',
    )?.single[0]?.attackBonus.total;
  };
  // With no proficiency: +4 Strength, +1 enhancement, -4 not proficient.
  expect(await attack()).toBe(1);
  await owner.mutation(api.characterSheet.setManualProficiency, {
    ...scope,
    proficiency: { baseType: 'Dagger' },
    disposition: 'added',
    operationId: 'proficiency-dagger',
  });
  // Proficient with the Dagger: +4 Strength, +1 enhancement.
  expect(await attack()).toBe(5);
});

test("the released Wizard's first Class Level makes a saved sheet proficient with the Dagger of Venom through its Base Item, the Dagger", async () => {
  // One Catalog Release holds the imported Wizard and the Dagger of Venom:
  // the committed party scope narrowed to character 11, whose class is the
  // Wizard (pf1/0c4lYDywj6bQ0i8r; its named weapons as class-proficiencies
  // pins them, "Wizard: Dagger" among them), with this file's imported
  // Dagger of Venom and Dagger definitions added, installed as the operator
  // does. Characters by number only.
  const WIZARD = 'pf1/0c4lYDywj6bQ0i8r';
  const VENOM = 'pf1-content/zuJ9vpa3G83SwLzd';
  const builder = await createPartyReleaseBuilder(['11']);
  try {
    const party = await builder.build({ number: 1 });
    const artifact = await buildCatalogRelease({
      releaseNumber: 1,
      compatibility: party.artifact.manifest.compatibility,
      inputs: {
        upstream: {},
        remaps: {},
        curation: {},
        localData: {},
        parsers: {},
        sanitizers: {},
        ruleResources: {},
        legal: {},
        attribution: {},
      },
      rows: [
        ...party.artifact.batches.flat(),
        ...[VENOM, DAGGER].map((key) => ({
          kind: 'definition' as const,
          key,
          payload: releasePayload(payload(key)),
        })),
      ],
    });
    const artifactPath = join(dirname(party.artifactPath), 'with-venom.json');
    await writeFile(artifactPath, JSON.stringify(artifact));
    const { t, owner } = await releaseFixture(modules);
    await selectCharacterAuthority(t, 'sheet');
    await installPartyRelease(t, { artifactPath, number: 1, activate: true });
    const found = await t.run(async (ctx) => {
      const pairs: [string, Id<'catalogEntry'>][] = [];
      for (const key of [WIZARD, VENOM]) {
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
    const ids = new Map(found);
    const idOf = (key: string) => {
      const id = ids.get(key);
      if (!id)
        throw new Error(`The release has no stored identity for ${key}.`);
      return id;
    };
    // An ordinary campaign: no fixture seeds, so no built-in class.
    const campaignId = await t.run((ctx) =>
      ctx.db.insert('campaign', {
        name: 'Ordinary',
        description: '',
        organizationId: 'org',
        ownerId: 'test|owner',
      }),
    );
    const characterId = await owner.mutation(api.characterSheet.create, {
      organizationId: 'org',
      campaignId,
      name: 'Venom',
      kind: 'pc',
      operationId: 'create-venom',
    });
    const scope = { organizationId: 'org', campaignId, characterId };
    const read = async () => {
      const sheet = await owner.query(api.characterSheet.read, {
        characterId,
      });
      if (!sheet) throw new Error('No sheet');
      return sheet;
    };
    await owner.mutation(api.characterSheet.editBaseScores, {
      ...scope,
      scores: { strength: 18 },
      operationId: 'strength-18',
    });
    await owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: idOf(VENOM),
      operationId: 'carry-venom',
    });
    const attack = async () =>
      (await read()).calculated.attackRoutines.find(
        (row) => row.name === 'Dagger of Venom',
      )?.single[0]?.attackBonus.total;
    // No Class Level: Strength +4, enhancement +1, not proficient -4: +1.
    expect(await attack()).toBe(1);
    const levelOne = (await read()).entries.find(
      (row) => row.kind === 'classLevel',
    );
    if (!levelOne) throw new Error('No first class level');
    await owner.mutation(api.characterSheet.editClassLevel, {
      ...scope,
      entryId: levelOne._id,
      classEntryId: idOf(WIZARD),
      hpGained: 6,
      operationId: 'wizard-1',
    });
    // Wizard 1: base attack bonus +0, Strength +4, enhancement +1, and the
    // Wizard's dagger proficiency reaches the Dagger of Venom through its
    // Base Item: +5.
    expect(await attack()).toBe(5);
  } finally {
    await builder.dispose();
  }
}, 300_000);
