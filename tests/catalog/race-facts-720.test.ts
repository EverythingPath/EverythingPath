// @vitest-environment node
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';
import {
  representativeClassCatalog,
  representativeClassCounterparts,
} from '../../convex/lib/representativeClassCatalog';
import { representativeArchetypeCatalog } from '../../convex/lib/representativeArchetypeCatalog';
import { reviewedCuration as curation } from '../../scripts/catalog/reviewed-curation-data';
import { importCatalog } from '../../scripts/catalog/import';
import { mapEntry, upstreamRecord } from '../../scripts/catalog/map';
import {
  abilityKeys,
  abilityTargets,
  calculateCharacterSheet,
  catalogModifierTargets,
  type CharacterSheetCatalogEntry,
  type CharacterSheetInput,
  type SheetEntry,
} from '../../src/lib/character-sheet';
import { resolveCombinedForm } from '../../src/lib/character-sheet-combined-form';
import { resolveCompanionLinkedInput } from '../../src/lib/character-sheet-linked-inputs';
import {
  canonicalSkillKey,
  type SkillTarget,
} from '../../src/lib/character-sheet-skills';
import { importReleasedEntries } from './released-entries';
import { sheetDefinition } from './released-race-sheet';
import { racialTraits719 } from './released-racial-trait-keys';
import { alternateRow, raceSheet } from './released-racial-trait-sheet';
import { pinnedRecordFile, pinnedStore } from './pinned-sources';

// pbl-race-trees (PRD #251): the resolver cases read entries imported from the
// pinned store (tests/fixtures/pinned) with importReleasedEntries: the Foundry
// PF1 v11.11 and pf1-content 11.4.0 records the race-facts-720 fixture tree
// held (raceFacts720: the races with natural armor, size, speed, spell
// resistance and the other #328 unmapped changes, their standard Racial Traits,
// and the three weapons the Drow Noble names), and the seven Core Rulebook
// races with the records of the racial-traits-719 tree (racialTraits719), each
// set imported on its own as the tree was. The two proof blocks (the fixture
// bytes and the deterministic re-import) still read the race-facts-720 tree,
// for the proof-test deletion slice: each loads its provenance.json or the
// tree's import itself, and nothing a resolver case runs under reads either.
const fixtureRoot = resolve('tests/fixtures/race-facts-720');
const provenanceSchema = z.object({
  pins: z.object({
    pf1: z.object({ commit: z.string() }),
    'pf1-content': z.object({ commit: z.string() }),
  }),
  rawSources: z.array(
    z.object({ repo: z.string(), path: z.string(), sha256: z.string() }),
  ),
});
/** The tree's provenance.json, for the byte check. */
async function readProvenance() {
  return provenanceSchema.parse(
    JSON.parse(await readFile(join(fixtureRoot, 'provenance.json'), 'utf8')),
  );
}
const inputsOf = (root: string) => ({
  systemPath: join(root, 'pf1'),
  contentPath: join(root, 'pf1-content'),
  remaps: [],
  curation,
  wholeCorpus: false,
});
const race = {
  ogre: 'pf1/gZxiUYLYsGqQYwGZ',
  gnoll: 'pf1/ITHs6VCRdSQUsoen',
  lizardfolk: 'pf1/LU6Rgor1wTS5cCRN',
  merfolk: 'pf1/3lV30qfiQaWKB0sp',
  triton: 'pf1/DQGhOq3M3uxTFKYO',
  kobold: 'pf1/LMNzbqGSRAFQFE2Y',
  trox: 'pf1/qdFPM6gztJxvdiRf',
  grippli: 'pf1/MSLlV9YnompTd6xp',
  strix: 'pf1/MF8vCjLIGTmJl3Mo',
  gathlain: 'pf1/ubx4PIbRqmVT93Ds',
  wyvaran: 'pf1/4i8qiF2QnGnPOyKC',
  vanara: 'pf1/VkQBqlEG8GPmNnzI',
  drowNoble: 'pf1/jLZAApW8ymudcJpw',
  ghoran: 'pf1/2mWMyKiPWk6Y8cNx',
  primitiveHuman: 'pf1/m1Yvpz1t8S9x4PPr',
  oread: 'pf1/4qEXPDlfIj1cIvCe',
} as const;
const core = {
  human: 'pf1/e6IaBxKgMxy1yKlr',
  elf: 'pf1/NgIhxRI0axrf3fcO',
  dwarf: 'pf1/nEltI9y37rKJTeWo',
  gnome: 'pf1/efwHEwjvL9Z94MJI',
  halfElf: 'pf1/cCepRrfH5SalFfT4',
  halfOrc: 'pf1/dCAXgdA6Db1Z3ccz',
  halfling: 'pf1/Hf31mrYb3uucNyLO',
} as const;
const trait = (id: string) => `pf1-content/${id}`;
const t = {
  armorMerfolk: trait('8pL6ADeKtZt2FTum'),
  slowSpeedMerfolk: trait('hoHML8zQt0Qib7lN'),
  naturalArmorTriton: trait('HODSs5WDOVKrQJmT'),
  armorKobold: trait('2bzaqSpNN046f9ne'),
  naturalArmorGathlain: trait('Hl9pUifDtWTNl8Ce'),
  ghoranNaturalArmor: trait('DLslPcoXcnvQjIPH'),
  normalSpeedVanara: trait('XORCuKscv4fKV1EH'),
  spellResistanceDrowNoble: trait('JJCX1zB7PDtiyWry'),
  primitiveFeat: trait('9bVCgccjlCuW7YyP'),
  graniteSkin: trait('aD19XOFMcxvFTIYY'),
};
/**
 * The race-facts-720 tree's records by key, each entry the tree's import
 * emitted but the races' local ability score traits, which come with their
 * races. Their folder records come with the traits they hold, so the import
 * reads exactly the tree's files.
 */
const raceFacts720 = [
  'pf1-content/1npK4cEPv3XOSIT2', // Camouflage
  'pf1-content/1tOycM1c53b1tOsL', // Fey
  'pf1-content/2bzaqSpNN046f9ne', // Armor (Kobold)
  'pf1-content/3hnHDHLFtNDxJYCp', // Low-Light Vision (Vanara)
  'pf1-content/4EnFrSO7n6EO5fxO', // Delicious
  'pf1-content/4krEstETNnsuTsCl', // Languages (Vanara)
  'pf1-content/6jqXMlYzrcoMyHde', // Light Sensitivity (Kobold)
  'pf1-content/7IMx5MBTrYTOhTnf', // Ability Score Modifiers (Gathlain)
  'pf1-content/7fL4TAWC0d05MIyv', // Past-Life Knowledge (Ghoran)
  'pf1-content/7yKmMTrVOrcDObZj', // Flight (Wyvaran)
  'pf1-content/8pL6ADeKtZt2FTum', // Armor (Merfolk)
  'pf1-content/99pNNIwi4JrK0nDc', // Languages (Gathlain)
  'pf1-content/9bVCgccjlCuW7YyP', // Primitive Feat
  'pf1-content/9pH6zwWU6Dx2iFOf', // Darkvision (Grippli)
  'pf1-content/9yQcbZtiXfYObTnT', // Normal Speed (Strix)
  'pf1-content/AB09rH3NmgxxXdPf', // Darkvision (Trox)
  'pf1-content/ApO0RGr2Gzhmn8O3', // Darkvision (Kobold)
  'pf1-content/ArtoWaI22YDsrDHx', // Languages (Strix)
  'pf1-content/BUkCaVZZwAmcggRQ', // Languages (Triton)
  'pf1-content/BmioT34QBFUeczwK', // Swamp Stride
  'pf1-content/CxulnBwaWUQ8WlpW', // Low-Light Vision (Wyvaran)
  'pf1-content/DLslPcoXcnvQjIPH', // +2 Natural Armor
  'pf1-content/DbVNH3xkNdzeYdwL', // Monstrous Humanoid (Trox)
  'pf1-content/DhiYQkB9XHcThkS8', // Tremorsense
  'pf1-content/DiAFreCRKMIg0Ggl', // Grabbing Appendages
  'pf1-content/EEHp8xTA5wbN1b0x', // Natural Climber (Grippli)
  'pf1-content/EGuKja9c59lImGX4', // Low-Light Vision (Triton)
  'pf1-content/Fp6j8NnotqIeb4M9', // Weapon Familiarity (Grippli)
  'pf1-content/GnO1Z83Jk3OBOvYt', // Spell-Like Abilities (Gathlain)
  'pf1-content/HODSs5WDOVKrQJmT', // Natural Armor (Triton)
  'pf1-content/Hl9pUifDtWTNl8Ce', // Natural Armor (Gathlain)
  'pf1-content/JJCX1zB7PDtiyWry', // Spell Resistance (Drow Noble)
  'pf1-content/L6hDTTsdEWKBj4gE', // Suspicious
  'pf1-content/LYHxu819kk0ZQjEs', // Amphibious (Merfolk)
  'pf1-content/MA2VzVJZ9Xvso5qb', // Swim Speed (Triton)
  'pf1-content/NINkLcayOe5Zk7vQ', // Outsider
  'pf1-content/P4eBE9KoLo0nWAZ9', // Aquatic (Merfolk)
  'pf1-content/PpXi216y1kJgHY1C', // Frenzy
  'pf1-content/Q9pyiVLTHEk6i0fR', // Languages (Merfolk)
  'pf1-content/RXEGl40emjun7g7s', // Slow Speed (Triton)
  'pf1-content/S0kzNQEZQOJswP6b', // Languages (Wyvaran)
  'pf1-content/SX8UhZozeKaNJ7mS', // Reptilian (Kobold)
  'pf1-content/SlDu4fhDm9imymQ9', // Natural Magic
  'pf1-content/Sr021S4goMyRlaoQ', // Low-Light Vision (Gathlain)
  'pf1-content/UYSb1Adt09Nn6xut', // Slow Speed (Oread)
  'pf1-content/VKSewOw07cYNG8qy', // Darkvision (Wyvaran)
  'pf1-content/VqKrfxVGYTHWF2ZK', // Languages (Oread)
  'pf1-content/W9nFsXa8qFiY5VXd', // Burrow (Trox)
  'pf1-content/WeWIm2pWosb2oHQU', // Languages (Ghoran)
  'pf1-content/X3R13oOAjWS0XJys', // Spell-Like Abilities (Drow Noble)
  'pf1-content/X7Zw9GPsNULV907F', // Prehensile Tail (Vanara)
  'pf1-content/XNPNBWO2uRTlFiRM', // Low-Light Vision (Merfolk)
  'pf1-content/XORCuKscv4fKV1EH', // Normal Speed (Vanara)
  'pf1-content/a1AfZ5mrHLJQp6gs', // Dragon
  'pf1-content/aD19XOFMcxvFTIYY', // Granite Skin
  'pf1-content/aJGZNcrbFJhbzUaz', // Light Dependent
  'pf1-content/adLgjvqxTWpAWxFJ', // Plant
  'pf1-content/b7b9LL5pcA63eOv1', // Spell-Like Ability (Oread)
  'pf1-content/bv8MLtZM6d93MjzM', // Languages (Trox)
  'pf1-content/cFr4ZtTY4M2iTTWa', // Nocturnal (Strix)
  'pf1-content/czaE6LoPE63urloL', // Seed
  'pf1-content/fngyJ7hLuNGW6Sde', // +2 to Strength, Dexterity, or Constitution
  'pf1-content/fx2Ntw6KnYVn11Y5', // Hatred (Strix)
  'pf1-content/hb38MOrQMrpPM9td', // Low-Light Vision (Strix)
  'pf1-content/hoHML8zQt0Qib7lN', // Slow Speed (Merfolk)
  'pf1-content/izn5zeobE6jDrIJm', // Languages (Primitive Human)
  'pf1-content/kZzjvGGwu9wRBgUV', // Languages (Grippli)
  'pf1-content/lhDGN1bu2IsaabX4', // Normal Speed (Gathlain)
  'pf1-content/m3HLD2cA05cDMdNf', // Frightened by Magic
  'pf1-content/nsTVmSX9Xm4O1zqo', // Darkvision (Strix)
  'pf1-content/o4Uk5x9MPYEVfz9P', // Darkvision (Oread)
  'pf1-content/pULlMQbbclNFot6u', // Grippli
  'pf1-content/pbItjcPIPXPP15oc', // Energy Resistance (Oread)
  'pf1-content/sFP020JnXhgM61nH', // Darkvision (Triton)
  'pf1-content/stlt6dR5tNALAMbS', // Spell-Like Ability (Triton)
  'pf1-content/uZG1DnleOjnYTP0g', // Slapping Tail (Wyvaran)
  'pf1-content/ulA1l56n9dBEn3vI', // Native Outsider (Oread)
  'pf1-content/v1ZqegYAXB8xy77c', // Languages (Kobold)
  'pf1-content/waU7oallvY1411DX', // Nimble (Vanara)
  'pf1-content/wv8injiRN5senWUr', // Legless
  'pf1-content/xB3oJK3MVEI6juMi', // Savage Surge
  'pf1-content/y9fELjoo3IShhDhL', // Earth Affinity
  'pf1-content/yuruEfVS2uymgkrK', // Savage Skills
  'pf1-content/zdZOEI9cIHrsvQVx', // Crafty
  'pf1-content/zm6XyMJKiMv2RuPg', // Vanara
  'pf1/05rD6YP5sVSrKY28', // Shortsword (item)
  'pf1/2mWMyKiPWk6Y8cNx', // Ghoran
  'pf1/3lV30qfiQaWKB0sp', // Merfolk
  'pf1/4i8qiF2QnGnPOyKC', // Wyvaran
  'pf1/4qEXPDlfIj1cIvCe', // Oread
  'pf1/BgTqaNqyS3tnLGAg', // Hand Crossbow (item)
  'pf1/DQGhOq3M3uxTFKYO', // Triton
  'pf1/ITHs6VCRdSQUsoen', // Gnoll
  'pf1/LA6TC5679iOXDNwq', // Rapier (item)
  'pf1/LMNzbqGSRAFQFE2Y', // Kobold
  'pf1/LU6Rgor1wTS5cCRN', // Lizardfolk
  'pf1/MF8vCjLIGTmJl3Mo', // Strix
  'pf1/MSLlV9YnompTd6xp', // Grippli
  'pf1/VkQBqlEG8GPmNnzI', // Vanara
  'pf1/gZxiUYLYsGqQYwGZ', // Ogre
  'pf1/jLZAApW8ymudcJpw', // Drow Noble
  'pf1/m1Yvpz1t8S9x4PPr', // Primitive Human
  'pf1/qdFPM6gztJxvdiRf', // Trox
  'pf1/ubx4PIbRqmVT93Ds', // Gathlain
] as const;
/**
 * The racial-traits-719 tree's "Lashunta" race folder holds none of its
 * records, so it is named as context, as released-racial-traits.test.ts does:
 * with it the import reads exactly that tree's files.
 */
const lashuntaFolder = 'pf1-content/AdTesmy8kKMUm2wL';

type Artifact = Awaited<ReturnType<typeof importCatalog>>;
let artifact: Artifact;
let coreArtifact: Artifact;
let definitions: CharacterSheetCatalogEntry[];
let coreDefinitions: CharacterSheetCatalogEntry[];
const sheetDefinitions = (from: Artifact) =>
  from.catalog.entries
    .filter((entry) => entry.detail.kind !== 'item')
    .map(sheetDefinition);
beforeAll(async () => {
  const [factsImport, coreImport] = await Promise.all([
    importReleasedEntries(raceFacts720),
    importReleasedEntries(racialTraits719, { context: [lashuntaFolder] }),
  ]);
  artifact = factsImport.artifact;
  coreArtifact = coreImport.artifact;
  definitions = sheetDefinitions(artifact);
  coreDefinitions = sheetDefinitions(coreArtifact);
});

function entry(key: string, from = artifact) {
  const found = from.catalog.entries.find((row) => row.externalKey === key);
  if (!found) throw new Error(`Missing fixture entry ${key}`);
  return found;
}
function calculate(raceKey: string, entries: SheetEntry[] = []) {
  const isCore = Object.values<string>(core).includes(raceKey);
  return calculateCharacterSheet(
    raceSheet({
      race: raceKey,
      definitions: [...(isCore ? coreDefinitions : definitions), longsword],
      entries,
    }),
  );
}
function skill(result: ReturnType<typeof calculate>, key: SkillTarget) {
  const found = result.skills.find((row) => row.key === key);
  if (!found) throw new Error(`Missing skill ${key}`);
  return { ranks: found.ranks, total: result.breakdowns[key].total };
}
/** The resolver's size contributions to a statistic. */
function sizeLines(applied: readonly { entryName: string; value: number }[]) {
  return applied
    .filter((row) => row.entryName === 'Size')
    .map((row) => row.value);
}
function unsupportedOf(key: string, field: string, from = artifact) {
  return entry(key, from).unsupported.filter((issue) => issue.field === field);
}
/** A pf1 record of the pinned store, as the importer loads it from its pack. */
async function storeRecord(key: string, pack: string) {
  const file = await pinnedRecordFile(key);
  return {
    repo: 'pf1' as const,
    pack,
    path: file.slice('pf1/'.length),
    record: upstreamRecord.parse(
      parse(await readFile(join(pinnedStore, file), 'utf8')),
    ),
  };
}

it('copies every fixture record byte for byte from the pinned checkouts', async () => {
  const provenance = await readProvenance();
  expect(provenance.pins.pf1.commit).toBe(
    '418761d2e16a6037c0156bb4a241f7cea5a2986d',
  );
  expect(provenance.pins['pf1-content'].commit).toBe(
    '02f4ab0d92e0d64f9eb2d127f42fd809cb23db7d',
  );
  for (const source of provenance.rawSources) {
    const text = await readFile(join(fixtureRoot, source.repo, source.path));
    expect(createHash('sha256').update(text).digest('hex'), source.path).toBe(
      source.sha256,
    );
  }
});

describe('skill targets', () => {
  it('counts Elf Keen Senses on Perception: 2 at 0 ranks and Wisdom 10 (CRB p. 22)', () => {
    const elf = calculate(core.elf);
    expect(skill(elf, 'skill.per')).toMatchObject({ ranks: 0, total: 2 });
    expect(elf.abilities.wisdom.score).toBe(10);
  });

  it('counts the other Core Rulebook skill traits on their runtime skills', () => {
    // Halfling: Dex 12, Str 8; Sure-Footed +2 Acrobatics and Climb, Keen
    // Senses +2 Perception (CRB p. 26).
    const halfling = calculate(core.halfling);
    expect(skill(halfling, 'skill.acr').total).toBe(3);
    expect(skill(halfling, 'skill.clm').total).toBe(1);
    expect(skill(halfling, 'skill.per').total).toBe(2);
    // Gnome and Half-Elf Keen Senses (CRB pp. 23, 24); Half-Orc Intimidating
    // (CRB p. 25) before its ability choice is made.
    expect(skill(calculate(core.gnome), 'skill.per').total).toBe(2);
    expect(skill(calculate(core.halfElf), 'skill.per').total).toBe(2);
    expect(skill(calculate(core.halfOrc), 'skill.int').total).toBe(2);
    // Human and Dwarf have no unconditional skill Modifier: Perception is
    // Wisdom alone (Dwarf +2 Wisdom, CRB p. 21).
    expect(skill(calculate(core.human), 'skill.per').total).toBe(0);
    expect(skill(calculate(core.dwarf), 'skill.per').total).toBe(1);
  });

  it('imports only runtime Modifier targets and class skill keys', async () => {
    const catalog = await importCatalog({
      systemPath: resolve('tests/fixtures/catalog/pf1'),
      contentPath: resolve('tests/fixtures/catalog/pf1-content'),
      remaps: [],
      wholeCorpus: false,
    });
    const runtimeTargets = new Set<string>(catalogModifierTargets);
    for (const from of [artifact, coreArtifact, catalog])
      for (const row of [...from.catalog.entries, ...from.catalog.resources]) {
        for (const modifier of row.modifiers)
          expect(runtimeTargets.has(modifier.target), row.name).toBe(true);
        if ('classSkills' in row.detail)
          for (const key of row.detail.classSkills ?? [])
            expect(canonicalSkillKey(key), `${row.name}: ${key}`).toBe(key);
      }
  });

  it('gives an imported class its class skills and reports Artistry and Lore, which the sheet lacks', async () => {
    // The CRB Fighter's store record, mapped on its own.
    const fighter = mapEntry({
      source: await storeRecord('pf1/WLqBCT5DqmGAx8Wd', 'classes'),
      kind: 'class',
      resolveKey: () => undefined,
      lookup: new Map(),
      spellClassTags: new Set(),
    });
    // CRB p. 55: Climb, Craft, Handle Animal, Intimidate, Knowledge
    // (dungeoneering, engineering), Profession, Ride, Survival and Swim.
    expect(fighter.detail).toMatchObject({
      classSkills: [
        'skill.clm',
        'skill.crf',
        'skill.han',
        'skill.int',
        'skill.kdu',
        'skill.ken',
        'skill.pro',
        'skill.rid',
        'skill.sur',
        'skill.swm',
      ],
    });
    expect(
      fighter.unsupported.filter((issue) => issue.field === 'classSkills'),
    ).toEqual([
      {
        field: 'classSkills',
        reason:
          'The sheet has no Artistry or Lore skill; this class skill stays prose.',
        value: 'art',
      },
      {
        field: 'classSkills',
        reason:
          'The sheet has no Artistry or Lore skill; this class skill stays prose.',
        value: 'lor',
      },
    ]);
    const level: SheetEntry = {
      _id: 'level-1',
      kind: 'classLevel',
      active: true,
      state: {
        kind: 'classLevel',
        classEntryId: fighter.externalKey,
        position: 1,
        hpGained: 10,
        skillRanks: { 'skill.clm': 1 },
      },
    };
    const result = calculateCharacterSheet(
      raceSheet({
        race: core.human,
        definitions: [...coreDefinitions, sheetDefinition(fighter)],
        entries: [level],
      }),
    );
    // One rank and the +3 trained class skill bonus at Str 10.
    expect(skill(result, 'skill.clm')).toMatchObject({ ranks: 1, total: 4 });
  });
});

describe('natural armor', () => {
  it('maps every race and trait natural armor change as a natural armor bonus to AC', () => {
    const naturalArmor = (value: number) => [
      { target: 'ac.natural', bonusType: 'naturalArmor', value },
    ];
    const onAc = (key: string) =>
      entry(key).modifiers.filter((row) => row.target === 'ac.natural');
    // Bestiary p. 155 (Gnoll), ARG pp. 226 and 229 (Lizardfolk, Ogre).
    expect(onAc(race.gnoll)).toEqual(naturalArmor(2));
    expect(onAc(race.lizardfolk)).toEqual(naturalArmor(1));
    expect(onAc(race.ogre)).toEqual(naturalArmor(2));
    // Armor (Merfolk), ARG p. 194: Foundry type `base`.
    expect(onAc(t.armorMerfolk)).toEqual(naturalArmor(2));
    expect(onAc(race.merfolk)).toEqual([]);
    // Triton and Gathlain were `untyped`, Kobold `racial`.
    expect(onAc(t.naturalArmorTriton)).toEqual(naturalArmor(2));
    expect(onAc(t.naturalArmorGathlain)).toEqual(naturalArmor(1));
    expect(onAc(t.armorKobold)).toEqual(naturalArmor(1));
    // Ghoran's checked description output, re-homed by #719, counts once.
    expect(onAc(t.ghoranNaturalArmor)).toEqual(naturalArmor(2));
    for (const key of [race.gnoll, race.lizardfolk, race.ogre, race.merfolk])
      expect(unsupportedOf(key, 'changes')).not.toContainEqual(
        expect.objectContaining({
          value: expect.objectContaining({ target: 'nac' }),
        }),
      );
  });

  it('keeps Granite Skin (Oread) a racial bonus to natural armor', () => {
    // Granite Skin, ARG p. 144: "They gain a +1 racial bonus to natural
    // armor." It is the only race or trait natural armor the pinned text
    // types as racial.
    expect(entry(t.graniteSkin).modifiers).toEqual([
      { target: 'ac.natural', bonusType: 'racial', value: 1 },
    ]);
    expect(entry(t.graniteSkin).detail).toMatchObject({
      raceKeys: [race.oread],
    });
  });

  it("stacks Granite Skin's racial bonus with a fused eidolon's natural armor", () => {
    // Bonuses of different types stack (CRB p. 12), and natural armor stacks
    // with every other AC bonus except another natural armor bonus (CRB
    // p. 179), so the +1 racial bonus adds to the eidolon's natural armor.
    const standard = fusedOread();
    const granite = fusedOread(alternateRow(t.graniteSkin));
    expect(standard.calculated.breakdowns['ac.natural'].total).toBe(0);
    expect(granite.calculated.breakdowns['ac.natural'].total).toBe(1);
    // Summoner 4 (APG Table 2–9): 10 + eidolon natural armor 4 + eidolon
    // Dex 13 (+1) + Shielded Meld 2, and Granite Skin +1.
    expect(standard.form?.armorClass.total).toBe(17);
    expect(granite.form?.armorClass.total).toBe(18);
  });

  it('totals natural armor once on the sheet', () => {
    const natural = (key: string) =>
      calculate(key).breakdowns['ac.natural'].total;
    expect(natural(race.gnoll)).toBe(2);
    expect(natural(race.lizardfolk)).toBe(1);
    expect(natural(race.ogre)).toBe(2);
    expect(natural(race.merfolk)).toBe(2);
    expect(natural(race.triton)).toBe(2);
    expect(natural(race.kobold)).toBe(1);
    expect(natural(race.gathlain)).toBe(1);
    expect(natural(race.ghoran)).toBe(2);
    // Ogre: 10 + natural armor 2 − 1 Large size.
    expect(calculate(race.ogre).derivedStatistics.ac.total).toBe(11);
  });
});

describe('size', () => {
  it("maps each race's size, with Foundry's Medium default when the record has none", () => {
    const sizes = Object.fromEntries(
      Object.entries(race).map(([name, key]) => {
        const { detail } = entry(key);
        return [name, detail.kind === 'race' ? detail.size : undefined];
      }),
    );
    expect(sizes).toEqual({
      ogre: 'large',
      gnoll: 'medium',
      lizardfolk: 'medium',
      merfolk: 'medium',
      triton: 'medium',
      kobold: 'small',
      trox: 'large',
      grippli: 'small',
      strix: 'medium',
      gathlain: 'medium',
      wyvaran: 'medium',
      vanara: 'medium',
      drowNoble: 'medium',
      ghoran: 'medium',
      primitiveHuman: 'medium',
      oread: 'medium',
    });
    expect(entry(core.halfling, coreArtifact).detail).toMatchObject({
      size: 'small',
    });
    expect(entry(core.gnome, coreArtifact).detail).toMatchObject({
      size: 'small',
    });
    expect(entry(core.elf, coreArtifact).detail).toMatchObject({
      size: 'medium',
    });
  });

  // Halfling (CRB p. 26): "+1 size bonus to their AC, a +1 size bonus on
  // attack rolls, a –1 penalty to their CMB and CMD, and a +4 size bonus on
  // Stealth checks"; Fly: "Small +2, Large –2" (CRB p. 96). Ogre (ARG
  // p. 229): "−1 size penalty to their AC, −1 … attack rolls, +1 on combat
  // maneuver checks and to their CMD, and a −4 size penalty on Stealth".
  it.each([
    ['Halfling', core.halfling, 1],
    ['Gnome', core.gnome, 1],
    ['Ogre', race.ogre, -1],
    ['Trox', race.trox, -1],
  ])('applies the size modifiers of a %s once each', (_name, key, step) => {
    const result = calculate(key, [weaponRow, routineRow]);
    expect(sizeLines(result.derivedStatistics.ac.applied)).toEqual([step]);
    expect(sizeLines(result.derivedStatistics.cmb.applied)).toEqual([-step]);
    expect(sizeLines(result.derivedStatistics.cmd.applied)).toEqual([-step]);
    expect(
      sizeLines(result.attackRoutines[0]?.single[0]?.attackBonus.applied ?? []),
    ).toEqual([step]);
    expect(sizeLines(result.breakdowns['skill.ste'].applied)).toEqual([
      4 * step,
    ]);
    expect(sizeLines(result.breakdowns['skill.fly'].applied)).toEqual([
      2 * step,
    ]);
  });

  it('gives a Medium race no size modifier', () => {
    const result = calculate(race.gnoll);
    expect(sizeLines(result.derivedStatistics.ac.applied)).toEqual([]);
    expect(sizeLines(result.breakdowns['skill.ste'].applied)).toEqual([]);
    expect(sizeLines(result.breakdowns['skill.fly'].applied)).toEqual([]);
  });

  it('totals Small Stealth and Fly from Dexterity and size', () => {
    // Halfling Dex 12: Stealth +1 + 4, Fly +1 + 2.
    const halfling = calculate(core.halfling);
    expect(skill(halfling, 'skill.ste').total).toBe(5);
    expect(skill(halfling, 'skill.fly').total).toBe(3);
    // Ogre Dex 10: Stealth −4, Fly −2.
    const ogre = calculate(race.ogre);
    expect(skill(ogre, 'skill.ste').total).toBe(-4);
    expect(skill(ogre, 'skill.fly').total).toBe(-2);
  });
});

describe('speeds and spell resistance', () => {
  const landOnly = 'The sheet computes land speed only';
  it('gives each race its land speed as a base Modifier and reports every other speed, with what it would derive', () => {
    const speeds = (key: string) =>
      unsupportedOf(key, 'speeds').map(({ value, reason }) => ({
        value,
        reason,
      }));
    // stats-d2: land speed is the race's `base` Modifier.
    expect(
      entry(race.lizardfolk).modifiers.filter(
        ({ target }) => target === 'speed.land',
      ),
    ).toEqual([{ target: 'speed.land', bonusType: 'base', value: 30 }]);
    expect(speeds(race.lizardfolk)).toEqual([
      {
        value: { swim: 30 },
        reason: `${landOnly}; the swim speed and its +8 racial bonus on Swim checks to perform a special action or avoid a hazard stay prose.`,
      },
    ]);
    expect(speeds(race.grippli)).toContainEqual({
      value: { climb: 20 },
      reason: `${landOnly}; the climb speed and its +8 racial bonus on Climb checks stay prose.`,
    });
    // Strix, ARG: "a fly speed of 60 feet (average maneuverability)"; the
    // record leaves the maneuverability empty, which Foundry reads as average.
    expect(speeds(race.strix)).toContainEqual({
      value: { fly: 60, flyManeuverability: 'average' },
      reason: `${landOnly}; the fly speed, its maneuverability modifier on Fly checks and Fly as a class skill stay prose.`,
    });
    expect(speeds(race.gathlain)).toContainEqual({
      value: { fly: 40, flyManeuverability: 'poor' },
      reason: `${landOnly}; the fly speed, its maneuverability modifier on Fly checks and Fly as a class skill stay prose.`,
    });
    expect(speeds(race.wyvaran)).toContainEqual({
      value: { fly: 30, flyManeuverability: 'clumsy' },
      reason: `${landOnly}; the fly speed, its maneuverability modifier on Fly checks and Fly as a class skill stay prose.`,
    });
    expect(speeds(race.trox)).toContainEqual({
      value: { burrow: 20 },
      reason: `${landOnly}; the burrow speed stays prose.`,
    });
    expect(speeds(race.merfolk).map(({ value }) => value)).toEqual([
      { swim: 50 },
    ]);
  });

  it('derives no Climb, Swim or Fly bonus from a speed', () => {
    // Grippli (Str 8) climbs 20 ft.; Lizardfolk (Str 12) swims 30 ft.;
    // Gathlain (Dex 12) flies with poor maneuverability, Wyvaran (Dex 12)
    // with clumsy.
    expect(skill(calculate(race.grippli), 'skill.clm').total).toBe(-1);
    expect(skill(calculate(race.lizardfolk), 'skill.swm').total).toBe(1);
    expect(skill(calculate(race.gathlain), 'skill.fly').total).toBe(1);
    expect(skill(calculate(race.wyvaran), 'skill.fly').total).toBe(1);
  });

  it('reports trait speed changes, and never counts Vanara Normal Speed as a Climb bonus', () => {
    expect(unsupportedOf(t.slowSpeedMerfolk, 'changes')).toEqual([
      {
        field: 'changes',
        reason:
          "The race's own base speed gives land speed; this racial trait's speed change stays prose.",
        value: {
          target: 'landSpeed',
          formula: '5',
          type: 'base',
          operator: 'set',
        },
      },
      {
        field: 'changes',
        reason: `${landOnly}; this speed change stays prose.`,
        value: {
          target: 'swimSpeed',
          formula: '50',
          type: 'base',
          operator: 'set',
        },
      },
    ]);
    // Normal Speed (Vanara), ARG p. 206: "a base speed of 30 ft and a Climb
    // speed of 20 ft"; Foundry encodes the climb speed as `skill.clm set 20`.
    expect(unsupportedOf(t.normalSpeedVanara, 'changes')).toContainEqual({
      field: 'changes',
      reason:
        "Foundry's `set` operator replaces a value; it is not an additive Modifier and contributes nothing.",
      value: {
        target: 'skill.clm',
        formula: '20',
        type: 'untyped',
        operator: 'set',
      },
    });
    expect(entry(t.normalSpeedVanara).modifiers).toEqual([]);
    // Vanara: no Strength adjustment, so Climb stays 0.
    expect(skill(calculate(race.vanara), 'skill.clm').total).toBe(0);
  });

  it('reports spell resistance as unsupported', () => {
    // Drow Noble, Bestiary p. 115: "spell resistance (SR) equal to 11 plus
    // their total number of class levels".
    expect(unsupportedOf(t.spellResistanceDrowNoble, 'changes')).toEqual([
      {
        field: 'changes',
        reason:
          'The sheet has no spell resistance statistic; this spell resistance stays prose.',
        value: {
          target: 'spellResist',
          formula: '11 + @attributes.hd.total',
          type: 'untyped',
        },
      },
    ]);
  });
});

describe('the other #328 unmapped changes', () => {
  it("gives the Drow Noble's ownerless weapon proficiencies as base types", () => {
    // Bestiary p. 115: "proficient with the hand crossbow, rapier, and short
    // sword".
    expect(entry(race.drowNoble).proficiencies).toEqual([
      { baseType: 'Hand Crossbow' },
      { baseType: 'Rapier' },
      { baseType: 'Shortsword' },
    ]);
    expect(
      calculate(race.drowNoble)
        .racial.proficiencies.map((grant) =>
          'baseType' in grant ? grant.baseType : '',
        )
        .sort(),
    ).toEqual(['Hand Crossbow', 'Rapier', 'Shortsword']);
  });

  it('gives the Outsider creature type its structured weapon proficiency categories', async () => {
    // Bestiary p. 309: "proficient with all simple and martial weapons".
    const catalog = await importCatalog({
      systemPath: resolve('tests/fixtures/catalog/pf1'),
      contentPath: resolve('tests/fixtures/catalog/pf1-content'),
      remaps: [],
      wholeCorpus: false,
    });
    const outsider = catalog.catalog.resources.find(
      (row) => row.externalKey === 'pf1/cV7yHt8i5YCV0ZTd',
    );
    expect(outsider?.proficiencies).toEqual([
      { category: 'simple' },
      { category: 'martial' },
    ]);
  });

  it("reports a race's weapon familiarity when no Racial Trait plan resolves it", async () => {
    // The Drow Noble's store record mapped on its own: without the pf1-content
    // pack there is no plan to own or resolve its named weapons (Bestiary
    // p. 115), so each is reported.
    const drowNoble = mapEntry({
      source: await storeRecord(race.drowNoble, 'races'),
      kind: 'race',
      resolveKey: () => undefined,
      lookup: new Map(),
      spellClassTags: new Set(),
    });
    expect(drowNoble.proficiencies).toBeUndefined();
    expect(
      drowNoble.unsupported.filter((issue) => issue.field === 'weaponProf'),
    ).toEqual(
      ['Hand Crossbow', 'Rapier', 'Shortsword'].map((value) => ({
        field: 'weaponProf',
        reason:
          'No Racial Trait plan resolves this weapon familiarity to a pinned weapon base type; it stays prose.',
        value,
      })),
    );
  });

  it('reports Primitive Feat, whose only source is a blog post, as unsupported', () => {
    expect(entry(t.primitiveFeat).grantsSlots).toBeUndefined();
    expect(unsupportedOf(t.primitiveFeat, 'changes')).toEqual([
      {
        field: 'changes',
        reason:
          'No reviewed bonus feat rule: the source is a Paizo blog post, not a published product; it contributes nothing.',
        value: { target: 'bonusFeats', formula: '1', type: 'untyped' },
      },
    ]);
  });

  it("keeps Ghoran's conditional Escape Artist penalty out of its ordinary total", () => {
    // Delicious, Ultimate Wilderness p. 15: "–2 penalty on Escape Artist and
    // combat maneuver checks to escape a grapple against a creature that has
    // a bite attack with the grab ability".
    const ghoran = entry(race.ghoran);
    expect(
      ghoran.modifiers.filter((row) => row.target.startsWith('skill.')),
    ).toEqual([]);
    expect(unsupportedOf(race.ghoran, 'changes')).toEqual([
      {
        field: 'changes',
        reason:
          'Conditional in the source (Delicious, Ultimate Wilderness p. 15: only to escape a grapple against a creature with a bite attack and grab); the checked description note states it, so it contributes nothing.',
        value: { target: 'skill.esc', formula: '-2', type: 'untyped' },
      },
    ]);
    expect(ghoran.situationalNotes).toContainEqual(
      expect.objectContaining({ target: 'skill.esc' }),
    );
    // Dex 10 and no ranks.
    expect(skill(calculate(race.ghoran), 'skill.esc').total).toBe(0);
  });

  it('infers no Racial Hit Dice', () => {
    for (const from of [artifact, coreArtifact])
      for (const row of from.catalog.entries)
        if (row.detail.kind === 'race')
          expect(row.detail.racialHitDice, row.name).toBe(0);
  });
});

describe('import report', () => {
  it('loses no Modifier a race imported as one entry would count', () => {
    // Ghoran's natural armor is the checked description output on its trait;
    // the race's raw change is not counted beside it.
    for (const row of artifact.catalog.racialTraits?.races ?? [])
      expect(row.lostModifiers, row.name).toEqual([]);
    expect(
      artifact.catalog.racialTraits?.races.find(
        (row) => row.externalKey === race.ghoran,
      )?.addedModifiers,
    ).toEqual([]);
  });
});

describe('identities', () => {
  // The race-facts-720 tree's import, read only by the proof block below (for
  // the proof-test deletion slice); no resolver case reads it.
  let proofTreeArtifact: Artifact;
  beforeAll(async () => {
    proofTreeArtifact = await importCatalog(inputsOf(fixtureRoot));
  });

  it('re-imports deterministically and keeps the checked #328 race records binding', async () => {
    expect(await importCatalog(inputsOf(fixtureRoot))).toEqual(
      proofTreeArtifact,
    );
    const checked = curation.records.filter(
      (record) =>
        record.status === 'checked' &&
        Object.values<string>(race).includes(record.externalKey),
    );
    expect(checked.length).toBeGreaterThan(0);
    expect(proofTreeArtifact.curation.stale).toEqual([]);
    const applied = new Set(
      proofTreeArtifact.curation.applied.map(
        (record) => `${record.externalKey}:${record.textSha256}`,
      ),
    );
    for (const record of checked)
      expect(applied.has(`${record.externalKey}:${record.textSha256}`)).toBe(
        true,
      );
  });
});

/** The Core Rulebook longsword, to read the size modifier on an attack. */
const longsword: CharacterSheetCatalogEntry = {
  _id: 'longsword',
  name: 'Longsword',
  ruleIdentity: 'longsword',
  modifiers: [],
  detail: {
    kind: 'item',
    weapon: {
      baseType: 'longsword',
      proficiency: 'martial',
      handedness: 'oneHanded',
      attackType: 'melee',
      dice: '1d8',
      damageTypes: ['slashing'],
      threat: 19,
      mult: 2,
      strengthDamage: 'melee',
    },
  },
};
const weaponRow: SheetEntry = {
  _id: 'weapon-row',
  kind: 'item',
  active: true,
  catalogEntryId: 'longsword',
  state: { kind: 'item' },
};
const routineRow: SheetEntry = {
  _id: 'routine',
  kind: 'attackRoutine',
  active: true,
  state: {
    kind: 'attackRoutine',
    name: 'Longsword',
    weaponEntryId: 'weapon-row',
    hands: 'one',
    mode: 'melee',
  },
};

/**
 * A level 4 Oread Synthesist fused with its eidolon (Ultimate Magic pp. 80–81),
 * with the given extra rows, and the summoner's own sheet.
 */
function fusedOread(...extra: SheetEntry[]) {
  const summoner = raceSheet({
    race: race.oread,
    definitions: [
      ...definitions,
      ...representativeClassCatalog.map((definition) => ({
        ...definition,
        _id: definition.ruleIdentity,
        detail: {
          ...definition.detail,
          counterpartOf:
            representativeClassCounterparts[definition.ruleIdentity],
        },
      })),
      ...representativeArchetypeCatalog,
    ],
    entries: [
      ...extra,
      ...[1, 2, 3, 4].map(
        (position): SheetEntry => ({
          _id: `level-${position}`,
          kind: 'classLevel',
          active: true,
          state: {
            kind: 'classLevel',
            position,
            classEntryId: 'summoner',
            hpGained: 8,
          },
        }),
      ),
      {
        _id: 'synthesist',
        kind: 'archetype',
        active: true,
        catalogEntryId: 'summoner-synthesist',
        state: { kind: 'archetype', classEntryId: 'summoner' },
      },
    ],
  });
  const calculated = calculateCharacterSheet(summoner);
  const eidolon = calculateCharacterSheet(fusedEidolon, {
    companionProgressionSources: [
      {
        sourceKey: 'fused-eidolon',
        ruleKind: 'synthesistEidolon',
        counting: true,
      },
    ],
    companionLinkedInputs: [
      resolveCompanionLinkedInput({
        input: { kind: 'classLevels', classRuleIdentity: 'summoner' },
        candidates: [
          { sourceKey: 'fused-eidolon', kind: 'available', value: 4 },
        ],
      }),
    ],
  });
  const form = resolveCombinedForm({
    summoner: { input: summoner, calculated },
    eidolon: { kind: 'calculated', calculated: eidolon },
    calculateFused: (options) => calculateCharacterSheet(summoner, options),
  });
  return { calculated, form };
}

/** The biped eidolon of the combined form tests. */
const bipedScores = {
  strength: 16,
  dexterity: 12,
  constitution: 13,
  intelligence: 7,
  wisdom: 10,
  charisma: 11,
};
const fusedEidolon: CharacterSheetInput = {
  characterKind: 'npc',
  entries: [
    {
      _id: 'eidolon-base',
      kind: 'base',
      active: true,
      catalogEntryId: 'eidolon-scores',
      state: { kind: 'base' },
    },
  ],
  catalogEntries: [
    {
      _id: 'eidolon-scores',
      ruleIdentity: 'base',
      modifiers: abilityKeys.map((ability) => ({
        target: abilityTargets[ability],
        bonusType: 'base',
        value: bipedScores[ability],
      })),
    },
  ],
  companionProgression: {
    kind: 'eidolon',
    baseForm: 'biped',
    size: 'medium',
    hpGained: 20,
    skillRanks: {},
    abilityIncreases: [],
    classSkills: [],
    armorBonusAsArmor: 0,
    evolutions: [],
    keep: false,
  },
};
