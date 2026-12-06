// @vitest-environment node
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import { committedSection15Confirmations } from '../../scripts/catalog/section15/section15-confirmations';
import type { PreviewEntry } from '../../scripts/catalog/map';
import { pcgenNoticeBooks } from '../../scripts/catalog/pcgen-books';
import { readCommittedRegisterAdmission } from '../../scripts/catalog/register-admission';
import { importedCatalogEntrySchema } from '../../src/lib/catalog/imported-entry-schema';
import { readPinned } from './pinned-sources';
import { importReleasedEntries, type ReleasedEntry } from './released-entries';
import { gateOutcomeOf } from './released-admission';

// notice-ownline-1 (#328's number, the lowest owning issue of its rows):
// ten books outside the #716 crosswalk whose pinned PCGen OGL.txt carries
// their own Section 15 line (owner decision of 2026-10-31) join the PCGen
// notice books, Bestiary 6 with its automatic code and nine Adventure Path
// volumes with reviewed ones, each matched through an own-line alias. The
// record step checked their confirmations on a captured review (RECORD_RUN),
// which made their pcgen: records reviewed. The fixture is every row of the
// full-corpus --pcgen preview held only on one of these books before the
// batch, the 13 class features a Bestiary 6 line now reaches, and their
// reference closure (tests/fixtures/notice-ownline-328). pbl-importer-tests
// (PRD #251): those rows are imported from the pinned store
// (importReleasedEntries), not read from the fixture's entries.json: the
// fixture's rows by key, in its order, and as context the records their
// links, prerequisites and Spell class levels resolve against.
const RECORD_RUN =
  't3-review-6ba04bb6164d511d5e55eee49e376e09797001a9dfb6b75687eaa3cc02a033b2';
const AP = 'adventure_path';
const BOOKS = {
  PZO1137: {
    ogl: 'roleplaying_game/bestiary_6/OGL.txt',
    line: 76,
    title: 'Bestiary 6',
    titleFrom: 'book',
    opening: 'Pathfinder Roleplaying Game Bestiary 6 Copyright 2017, Paizo',
    admits: 46,
  },
  PZO90115: {
    ogl: `${AP}/ironfang_invasion/ap115/OGL.txt`,
    line: 57,
    title: 'Pathfinder Adventure Path #115: Trail of the Hunted',
    titleFrom: 'own-line-alias',
    opening: 'Pathfinder Adventure Path #115: Trail of the Hunted',
    admits: 13,
  },
  PZO9061: {
    ogl: `${AP}/shattered_star/ap61/OGL.txt`,
    line: 57,
    title: 'Pathfinder Adventure Path #61: Shards of Sin',
    titleFrom: 'own-line-alias',
    opening: 'Pathfinder Adventure Path #61: Shards of Sin Copyright',
    admits: 15,
  },
  PZO9055: {
    ogl: `${AP}/skull_and_shackles/ap55/OGL.txt`,
    line: 42,
    title: 'Pathfinder Adventure Path #55: The Wormwood Mutiny',
    titleFrom: 'own-line-alias',
    opening: 'Pathfinder Adventure Path #55: The Wormwood Mutiny Copyright',
    admits: 8,
  },
  PZO90117: {
    ogl: `${AP}/ironfang_invasion/ap117/OGL.txt`,
    line: 51,
    title: 'Pathfinder Adventure Path #117: Assault on Longshadow',
    titleFrom: 'own-line-alias',
    opening: 'Pathfinder Adventure Path #117: Assault on Longshadow ©',
    admits: 3,
  },
  PZO9008: {
    ogl: `${AP}/curse_of_the_crimson_throne/ap8/OGL.txt`,
    line: 39,
    title: 'Pathfinder 8: Seven Days to the Grave',
    titleFrom: 'own-line-alias',
    opening: 'Pathfinder 8: Seven Days to the Grave. Copyright',
    admits: 1,
  },
  PZO9009: {
    ogl: `${AP}/curse_of_the_crimson_throne/ap9/OGL.txt`,
    line: 45,
    title: 'Pathfinder 9: Escape from Old Korvosa',
    titleFrom: 'own-line-alias',
    opening: 'Pathfinder 9: Escape from Old Korvosa. Copyright 2008,',
    admits: 1,
  },
  PZO9010: {
    ogl: `${AP}/curse_of_the_crimson_throne/ap10/OGL.txt`,
    line: 39,
    title: 'Pathfinder 10: A History of Ashes',
    titleFrom: 'own-line-alias',
    opening: 'Pathfinder 10: A History of Ashes. Copyright 2008,',
    admits: 2,
  },
  PZO9016: {
    ogl: `${AP}/second_darkness/ap16/OGL.txt`,
    line: 39,
    title: 'Pathfinder 16: Endless Night',
    titleFrom: 'own-line-alias',
    opening: 'Pathfinder 16: Endless Night. Copyright 2008, Paizo Publishing,',
    admits: 1,
  },
  PZO9017: {
    ogl: `${AP}/second_darkness/ap17/OGL.txt`,
    line: 39,
    title: 'Pathfinder 17: A Memory of Darkness',
    titleFrom: 'own-line-alias',
    opening: 'Pathfinder 17: A Memory of Darkness. Copyright 2008,',
    admits: 1,
  },
} as const;
type Code = keyof typeof BOOKS;
const CODES = Object.keys(BOOKS) as Code[];

/**
 * Domains, subdomains and domain powers matched as admitted before this
 * batch, which Bestiary 6's reprints (b6_abilities_class.lst, "Updated
 * Version") give a PZO1137 line:
 * held on it while its confirmation is drafted, admitted again now it is checked.
 */
const BESTIARY_6_DOMAIN_POWERS = [
  'pf1-content/NwLUXUYORmEscErp',
  'pf1-content/cUS8Xjl7zVLX9zWF',
  'pf1/1BuSzuaMzcrxfwmn',
  'pf1/DrBBxD60RS1ldNvf',
  'pf1/JVavHI8hzZpladva',
  'pf1/KZ4dIav1Qcto78xO',
  'pf1/QJi75fvhCPwa2e5U',
  'pf1/SdVTnEgSeSG85b5O',
  'pf1/jYOMxBxMHT6MXajA',
  'pf1/kpad9nBQ6qr4uOCe',
  'pf1/rBrwiirykAPnPfkQ',
  'pf1/rIRjSUk4RBDH0whA',
  'pf1/xK4Vdp171RVcOSIB',
];
/**
 * Munavri's racial traits, held on PZO1137 and on PZO9284 and PZO9289 before
 * the batch. notice-alias-1, which landed first, aliased those two books to
 * their reviewed lines, so the traits are held on PZO1137 alone while it is
 * drafted and admitted once it is checked.
 */
const MUNAVRI_TRAITS = [
  'pf1-content/D8AVfhkKN6J30OJx',
  'pf1-content/GyJ1zrZi3yP17xN6',
  'pf1-content/PpI7Dg0KK2Bwxqr5',
  'pf1-content/bVVtVOY7So7gOXv8',
  'pf1-content/pzi5Wf9eBphxIKM5',
  'pf1-content/u2AvxtrlGvkCzmI4',
  'pf1-content/znm32ETypTz8Ui4D',
];
/**
 * Munavri and its ability-score row, held only on PZO1137: the promotion
 * review found them dependent omissions on the traits, which notice-alias-1
 * since admits, so they are admitted with the batch.
 */
const MUNAVRI = [
  'local/race-ability-scores/pf1/jhh6z3NZlImHjZ8H',
  'pf1/jhh6z3NZlImHjZ8H',
];
/**
 * Rows held only on a batch book that are omitted once it is checked: each
 * depends on a row held on a book outside the batch (Change Shape's on
 * PZO9439), on a failing row (Yaddithian's, `CORPUS_FAILURES`) or on such a
 * row.
 */
const DEPENDENT_OMISSIONS = [
  'local/race-ability-scores/pf1/sXIQ3MFLInN9SF7m',
  'pf1-content/S2fAbQom6ogn4gh9',
  'pf1-content/nzckjsqsXTEX8o8E',
  'pf1/sXIQ3MFLInN9SF7m',
];

/**
 * One of the full corpus's failures before and after the batch, in the
 * closure through Yaddithian: its Defensive Abilities trait keeps an unresolved
 * link.
 */
const CORPUS_FAILURES = ['pf1-content/cSe1S79oR6gJI9bF'];

/**
 * The rows of the notice-ownline-328 fixture, as its entries.json listed
 * them: entries, then resources, in its order. A `local/` row is a race's
 * ability-score row, which comes with its race.
 */
const NOTICE_OWNLINE_ENTRIES = [
  'local/race-ability-scores/pf1/TpfcHDjKatQL3XBl', // Ability Score Modifiers (Naiad)
  'local/race-ability-scores/pf1/ZnRc2qF1ZfpajxEe', // Ability Score Modifiers (Rougarou)
  'local/race-ability-scores/pf1/aCyDEyMB5PKJAuTi', // Ability Score Modifiers (Monkey Goblin)
  'local/race-ability-scores/pf1/apWl6JIJ8U8p0azq', // Ability Score Modifiers (Skinwalker)
  'local/race-ability-scores/pf1/jhh6z3NZlImHjZ8H', // Ability Score Modifiers (Munavri)
  'local/race-ability-scores/pf1/sXIQ3MFLInN9SF7m', // Ability Score Modifiers (Yaddithian)
  'pf1-content/0N742nfnJEnmb3e8', // Fey Nature
  'pf1-content/0XgGpXLyrJnfXKTy', // Low-Light Vision (Naiad)
  'pf1-content/6n9J97h6gn1mOAbt', // Pendant of the Souk
  'pf1-content/8faRAII4NRHmr6IC', // Languages (Naiad)
  'pf1-content/90dTTAwTO8fFqkv5', // Loping Ointment
  'pf1-content/9j5vSsuKVhLdukD1', // Speed (Naiad)
  'pf1-content/AkesIVjl5X2Wwaa9', // Shard of Greed
  'pf1-content/Bo22tPEShkp9lDsy', // Boarding Pike of Repelling
  'pf1-content/CC1Boy4WDqelAvgi', // Hospitality's Hammock
  'pf1-content/CFt1m4daSN9JYDs7', // Vindictive Harpoon
  'pf1-content/CUZBfHYtMC8TvbgK', // Wand of misery
  'pf1-content/Cnfo5E1FQnEHb2r2', // Change Shape (Rougarou)
  'pf1-content/D8AVfhkKN6J30OJx', // Darkvision (Munavri)
  'pf1-content/DpDVB2TUMQDJ6Woo', // Water Bond
  'pf1-content/EpMVtxBLnkAejMM4', // Senses (Rougarou)
  'pf1-content/F2vwzAbfdcBL1fRt', // The Eclipsing Eye
  'pf1-content/FZ6FgKC8g50F07A4', // Slow (Yaddithian)
  'pf1-content/Fmse1onevvznBjIQ', // Cloak of Woodland Creatures
  'pf1-content/GOok0fr7IH6NcanT', // Horn of Lies
  'pf1-content/GRKrvhxNSmIhTyt2', // Shard of Wrath
  'pf1-content/GlLRGgDP90v3uQFm', // Claws (Yaddithian)
  'pf1-content/GtJaY2q3tl8XjXHD', // Extraction Scarificator
  'pf1-content/GvFaeATph374hJki', // Sting grenade
  'pf1-content/GyJ1zrZi3yP17xN6', // Spell-Like Ability (Munavri)
  'pf1-content/H1YJQ8kSvDqfq09q', // Water Bond
  'pf1-content/ISDM23EtuZrM7FYC', // Natural Weapon (Rougarou)
  'pf1-content/KcKL4MwYVQSlgUpO', // Eyjatas
  'pf1-content/LT971vOhxSDloEne', // Long-Nose Form
  'pf1-content/MHNxeoT3fFxa3kL2', // Change Shape (Skinwalker - Aerieborn)
  'pf1-content/Mcwemd060mClxF10', // Shard of Pride
  'pf1-content/Nhhd0xS2XSQ2luEe', // Cosmic Mind
  'pf1-content/NwLUXUYORmEscErp', // Void
  'pf1-content/OvvfataS15Q6V1va', // Lamentation of the Faithless
  'pf1-content/PpI7Dg0KK2Bwxqr5', // Spell Resistance (Munavri)
  'pf1-content/Q0XEauIPjxaPBVE9', // Freeze in Place
  'pf1-content/RHgM4cgHBEdnC8d4', // Armor Material Expertise
  'pf1-content/S2fAbQom6ogn4gh9', // Wereraptor-Kin (Aerieborn)
  'pf1-content/SsVJrEBMgoI67xfk', // Improved Dark Sight
  'pf1-content/TfNHuLddN4Vm9VQa', // Blinded Competence
  'pf1-content/VaEKrdtYkhibC8lC', // Visineir
  'pf1-content/WCxIMzfaq7mV3b2o', // Inspiration
  'pf1-content/X33mXkgyuZ1XxCUY', // Languages (Monkey Goblin)
  'pf1-content/ZEVsEIPpOyHmpmEe', // Spell-Like Ability (Skinwalker)
  'pf1-content/ZOQZp0yFDlVGkg5I', // Shard of Sloth
  'pf1-content/a7nraRpo1VzmXYAj', // Prehensile Tail (Monkey Goblin)
  'pf1-content/aVWHlRt22VE801jt', // Darkvision (Yaddithian)
  'pf1-content/bPkht5w4AKauP8Ip', // Animal-Minded
  'pf1-content/bVVtVOY7So7gOXv8', // Telepathy
  'pf1-content/bhfMHwrJLDpOVqHL', // Guided
  'pf1-content/bo5DF4Z5ZBJF8Gtq', // Shard of Envy
  'pf1-content/cSe1S79oR6gJI9bF', // Defensive Abilities
  'pf1-content/cUS8Xjl7zVLX9zWF', // Scalykind
  'pf1-content/czYJxaJuyifupsEk', // Cat Burglar's Boots
  'pf1-content/e6oHfv1pVnQf20f5', // Languages (Yaddithian)
  'pf1-content/eNeKXqhZNnBDrGxb', // Slow Speed (Monkey Goblin)
  'pf1-content/ew7pVTMEqJFFMiHv', // Inspiration
  'pf1-content/ftgyfyMQrkd13wLq', // Frostspore
  'pf1-content/gtX9G5wW8v27NHX8', // Murky Spell
  'pf1-content/jTl1H5er8dV64VIV', // Natural Climber (Monkey Goblin)
  'pf1-content/kqGqKpckxLlm6vJE', // Long-Lived
  'pf1-content/lDMWHefyuyZNgNVh', // Steadfast Grapple
  'pf1-content/mCQvy9sQgS937eTg', // Languages (Skinwalker)
  'pf1-content/mLxAldGcZ0UnEfd7', // Change Shape (Skinwalker)
  'pf1-content/mxAZt5hsgh47RoPT', // Distracting Explosion
  'pf1-content/mzPKh9hoXgp3JzMn', // Tidewater Cutlass
  'pf1-content/nKqfw6pq1Kdvqu4u', // Grenade Expert
  'pf1-content/nzckjsqsXTEX8o8E', // Change Shape (Skinwalker, Fly Speed)
  'pf1-content/ooSNhKL1gAttc99g', // Low-Light Vision (Monkey Goblin)
  'pf1-content/pKahNCoK9u7RSKvW', // Shard of Gluttony
  'pf1-content/pSdm7z2VY0LcYlsP', // Rugose
  'pf1-content/pzi5Wf9eBphxIKM5', // Languages (Munavri)
  'pf1-content/rS2yCnlcKHDftXpu', // Skelterhide
  'pf1-content/sVo2dxtFjXWlqrKx', // Buccaneer's Blood (Skull and Shackles)
  'pf1-content/ssXI2jdiN8uZhnqV', // Paradox Box
  'pf1-content/t8bYOIfASvrjYViA', // Stench-gas bladder
  'pf1-content/tXvHqNFiSC2O7cRJ', // Languages (Rougarou)
  'pf1-content/tytGdulaXOh9UpI5', // Acrobatic (Monkey Goblin)
  'pf1-content/u06YS9FvVU8JEH36', // Low-Light Vision (Skinwalker)
  'pf1-content/u2AvxtrlGvkCzmI4', // Advanced Object Reading
  'pf1-content/uZpc1gp5PCQX6yYt', // Second-Story Harness
  'pf1-content/uzhgk8uC65Oe4tci', // Recalcitrant
  'pf1-content/v7LfU0RE81V9bBGO', // Shard of Lust
  'pf1-content/wrtqxxSXAKTX8kPZ', // Fearless (Monkey Goblin)
  'pf1-content/ywEkS5H4KoTkNfUO', // Usher of the Black Rain
  'pf1-content/z32SBXeVSPI3MFzu', // Elf-Magic Defense
  'pf1-content/znm32ETypTz8Ui4D', // Light Blindness (Munavri)
  'pf1/17j3ttrl49u5k69b', // Hobbling Bomb Admixture
  'pf1/1BuSzuaMzcrxfwmn', // Intense Celebration
  'pf1/1vh2ewwvzvxunoxk', // Protection from Energy
  'pf1/26vm5jhjkxpq1xm3', // Summon Monster II
  'pf1/2aTFNMs3pW6nUBlr', // Improved Unarmed Strike
  'pf1/4ya1fs9tyvsqnwqx', // Status
  'pf1/6k2vdevlvg4cu7gd', // Opportunistic Loyalty
  'pf1/7f9tbbxfod3to7yu', // Advanced Scurvy
  'pf1/DrBBxD60RS1ldNvf', // Venomous Saliva
  'pf1/JVavHI8hzZpladva', // The Stars are Right
  'pf1/KZ4dIav1Qcto78xO', // Stars Subdomain
  'pf1/QJi75fvhCPwa2e5U', // Dark Tapestry Subdomain
  'pf1/SdVTnEgSeSG85b5O', // Tyrannical Strike
  'pf1/TdVKK47usXLu4zxs', // Injection Spear
  'pf1/TpfcHDjKatQL3XBl', // Naiad
  'pf1/ZmQkRk93nbHxsQSt', // Improved Grapple
  'pf1/ZnRc2qF1ZfpajxEe', // Rougarou
  'pf1/aCyDEyMB5PKJAuTi', // Monkey Goblin
  'pf1/apWl6JIJ8U8p0azq', // Skinwalker
  'pf1/b7cjr9x4kqnq9o0l', // Barghest Feast
  'pf1/btXWioB3SKJv8YEG', // Extend Spell
  'pf1/cdedzw5d9ui73ua7', // Dragon's Breath
  'pf1/ct9fhh8uawn8e4md', // Speak with Animals
  'pf1/cuthceisvorerlyl', // Incendiary Catalyst
  'pf1/fn5c5u6v6qf2hmdb', // Secret Speech
  'pf1/g2msiy3asviz0b1n', // Object Reading
  'pf1/gfoicuqroajfcsru', // Grenade, Sting
  'pf1/hBB8NF2FxK4WRIAS', // Pata
  'pf1/hd7ukybisvv7j5r6', // Summon Monster V
  'pf1/iqcjiyi9leldfzxt', // Form of the Dragon I
  'pf1/j1ZxglTWSOgubdHH', // Totem Spear
  'pf1/jYOMxBxMHT6MXajA', // Dragon Subdomain
  'pf1/jhh6z3NZlImHjZ8H', // Munavri
  'pf1/kjke96zd1j1jz48z', // Stinking Cloud
  'pf1/kpad9nBQ6qr4uOCe', // Dragonbreath
  'pf1/kyo0kwhw2jhuztju', // Summon Monster I
  'pf1/ljz85cb6CjZbUD71', // Expel Blood
  'pf1/mjxpdh9jlmr92f1q', // Draconic Reservoir
  'pf1/p1jponiizert50x8', // Cloud of Seasickness
  'pf1/rBrwiirykAPnPfkQ', // It Came from Beyond
  'pf1/rIRjSUk4RBDH0whA', // Chastisement
  'pf1/rgtekmzusxufhcuf', // Ointment, Loping
  'pf1/s6q72tw2zra9sycu', // Insanity
  'pf1/sXIQ3MFLInN9SF7m', // Yaddithian
  'pf1/tjdfluulncmqacc3', // Beast Shape I
  'pf1/tv6idm3k5h3wulmc', // Recorporeal Incarnation
  'pf1/vax8ojz8g3oovwzu', // Sunbeam
  'pf1/xK4Vdp171RVcOSIB', // Feed on Fear
  'pf1/xhzme0v6tjq95fg6', // Meteor Swarm
  'pf1/yq526n0cnif8zu5s', // Ja Noi Aspect
  'pf1/zyfm6dq35i4hip4u', // Hypnotic Pattern
] as const;
const NOTICE_OWNLINE_RESOURCES = [
  'pf1-content/3gWiIT6wfp48VKQA', // Deinotherium (Megafauna)
  'pf1-content/AEX2YcCfyaCtFR6u', // Quetzalcoatlus (Dinosaur)
] as const;
/**
 * The records the rows' links, prerequisites and Spell class levels resolve
 * against, imported as context (their entries are not rows): with them the
 * store import of every row equals the fixture's row whole.
 */
const NOTICE_OWNLINE_REFERENCES = [
  // Linked from Spell-Like Ability (Munavri).
  'pf1/9kqq7i49ujvq8n5z', // Charge Object
  'pf1/dymdg2azgrfh7fi3', // Implant False Reading
  // Linked from the Animal Companion Feats table of the two companions'
  // embedded content (Deinotherium, Quetzalcoatlus).
  'pf1/jCxcObXJfdDrx4WS', // Acrobatic
  'pf1/lxDJhpqwtR3J4UXx', // Agile Maneuvers
  'pf1/FszchlqR39lnNduC', // Armor Proficiency, Light
  'pf1/qQCgBVieojhmMuHL', // Armor Proficiency, Medium
  'pf1/3MqcLuZfUJB8xMby', // Armor Proficiency, Heavy
  'pf1/rMR6ahXEfYqASE7D', // Athletic
  'pf1/h9nHYLxXvIXBTmup', // Combat Reflexes
  'pf1-content/g4dygpwC8Fk6l8fe', // Devotion against the Unnatural
  'pf1/O0e0UCim27GPKFuW', // Diehard
  'pf1-content/XhsoIZjhnrDrsg8w', // Disruptive Companion
  'pf1/JreaiTHdyWFNj3Tb', // Dodge
  'pf1/ehqx8txNRGMaNOPt', // Endurance
  'pf1-content/l4JNljLZfIr5QnVs', // Feral Grace
  'pf1-content/qD2lU6ciACn98LPI', // Ferocious Beast
  'pf1-content/RQWKXq6vKsqGDJMK', // Ferocious Feint
  'pf1-content/jqJMif3EA3f5CwK5', // Friendly Face
  'pf1/fVRnBIHR4Jq6btvm', // Great Fortitude
  'pf1-content/1F0dlShIZp8SrIhJ', // Greater Tenacious Hunter
  'pf1-content/O6bLhILylLxX0EPX', // Hefty Brute
  'pf1/dn2KgHFQRbuoNRx0', // Improved Bull Rush
  'pf1/Uuiu3p982omhMEPj', // Improved Initiative
  'pf1-content/QrZnS8x7kNPoocJ0', // Improved Intercept Blow
  'pf1/go4xOiSUP8R1QJ5N', // Improved Overrun
  'pf1-content/T30vZ3jWRPmkwoRm', // Intercept Blow
  'pf1/O0jbkTJcIji9BNiF', // Intimidating Prowess
  'pf1/0bZf3SDkvVOe2ujH', // Lightning Reflexes
  'pf1-content/Z3UeOfVAM9syxe4D', // Linnorm Hunter Style
  'pf1-content/wnRO71UYXPCsWlB7', // Linnorm Hunter Retreat
  'pf1/R7L4SlGRlnThqFrP', // Mobility
  'pf1/FUW5mIXHNBBIQ1Sq', // Power Attack
  'pf1-content/hNqrulLkwvifCykO', // Reflexive Interception
  'pf1/bXeW4kLCErPBFpNB', // Run
  'pf1-content/mDwTQyjuSM0mhTu7', // Share Feature
  'pf1/7zJTztNW7hdaqjKc', // Skill Focus
  'pf1/ugQyUpqPBDsqLyra', // Spring Attack
  'pf1/f5FPqAYWlKj3zCIY', // Stealthy
  'pf1-content/RyVxVGbRmdwBgXCU', // Tenacious Hunter
  'pf1/8snLqsJN4LLL00Nq', // Toughness
  'pf1/n250dFlbykAIAg5Z', // Weapon Focus
  'pf1/n1wLrcwaqOSDqrOo', // Improved Natural Armor
  // Named by a row's prerequisites.
  'pf1/yAS41rHv0WzDmuRm', // Tengu: a prerequisite of Long-Nose Form
  'pf1/PsRZOF49ZKtorZbs', // Wyrwood: a prerequisite of Freeze in Place
  'pf1/6BKIB9hjKwSJorAZ', // Fetchling: a prerequisite of Improved Dark Sight
  'pf1/19JcztRuEWbrOqQW', // Hobgoblin: a prerequisite of Distracting Explosion, Recalcitrant, Elf-Magic Defense
  'pf1/pmAO1Sni8xx71pLF', // Blind-Fight: a prerequisite of Blinded Competence
  'pf1/iAbIGhm7T2OK9Brt', // Iron Will: a prerequisite of Recalcitrant
  'pf1/JcaqlAawhf14q1lq', // Alchemist: a prerequisite of Distracting Explosion
  'pf1/w3wjj6s3N69BsMc3', // Ranger: a prerequisite of Elf-Magic Defense
  'pf1/WLqBCT5DqmGAx8Wd', // Fighter: a prerequisite of Armor Material Expertise
  'pf1/5JFfSqLMCpbRmERa', // Armor Training: a prerequisite of Armor Material Expertise
  'pf1-content/plCg9oi3WIg8094L', // Dark Sight: a prerequisite of Improved Dark Sight
  'pf1-content/owWExO9Oy3GseT23', // Gloom Sight: a prerequisite of Improved Dark Sight
  'pf1-content/XsCuzUrK8UUa6DUN', // Blinded Blade Style: a prerequisite of Blinded Competence
  'pf1-content/x2DOqdqO5I82TQtq', // Improved Blind-Fight: a prerequisite of Blinded Competence
  'pf1/7gHiZBNHjwefbBLI', // Bomb: a prerequisite of Distracting Explosion
  'pf1/gGfXQq0IZrxdcZDx', // Throw Anything: a prerequisite of Grenade Expert
  'pf1/XmALhWqXdN9yOmtd', // Favored Enemy: a prerequisite of Elf-Magic Defense
  // Classes whose tags the rows' Spells give levels to.
  'pf1/uynVENa0deVdmf53', // Antipaladin
  'pf1/GK6rAenFfgJNNJCX', // Arcanist
  'pf1/6GjOjO6r3R06fLwE', // Bard
  'pf1/E27lMw9YNOAjS009', // Bloodrager
  'pf1/SjFqQceVeVBzBwgn', // Cleric
  'pf1/7eZQP0MzeO2svmVF', // Druid
  'pf1/Immo2BuSe5WGdRW9', // Hunter
  'pf1/Fv3FbmXptuDRiL5y', // Inquisitor
  'pf1/s27zdYVFenYBVtfu', // Investigator
  'pf1/xZLcyrEKYZoJPS2k', // Magus
  'pf1/xtRbNEKYYq4cRiwI', // Medium
  'pf1/fLU25FvuRWMCSxPP', // Mesmerist
  'pf1/5uUzVl0gLZ23vY96', // Occultist
  'pf1/5S0u8yFcP861wgd1', // Oracle
  'pf1/0ahLHNR2864mih3n', // Psychic
  'pf1/jMi3GBtvdG0WhH8L', // Shaman
  'pf1/G2SqFdNKFxbujzbH', // Skald
  'pf1/AoWSbnuTSGIxmv61', // Sorcerer
  'pf1/iYAQs7zjFbgcmect', // Spiritualist
  'pf1/BrnHPJ2EVSQSyNQ8', // Summoner
  'pf1/5iDrtRQMuIhLymUA', // Summoner (Unchained)
  'pf1/KgxFsHNv0g1GbvmS', // Warpriest
  'pf1/RC4D4WFT5kRKkdqp', // Witch
  'pf1/0c4lYDywj6bQ0i8r', // Wizard
] as const;

const released = await importReleasedEntries(
  [...NOTICE_OWNLINE_ENTRIES, ...NOTICE_OWNLINE_RESOURCES].filter(
    (key) => !key.startsWith('local/'),
  ),
  { context: NOTICE_OWNLINE_REFERENCES },
);
/** The rows by key, in the order given; a key the import lacks is refused. */
function rowsOf(
  keys: readonly string[],
  rows: ReadonlyMap<string, ReleasedEntry>,
) {
  return keys.map((key) => {
    const row = rows.get(key);
    if (!row) throw new Error(`The store import emits no row for ${key}.`);
    return row;
  });
}
const fixture = z
  .object({
    entries: z.array(importedCatalogEntrySchema),
    resources: z.array(importedCatalogEntrySchema),
  })
  .parse({
    entries: rowsOf(NOTICE_OWNLINE_ENTRIES, released.entries),
    resources: rowsOf(NOTICE_OWNLINE_RESOURCES, released.resources),
  }) as unknown as { entries: PreviewEntry[]; resources: PreviewEntry[] };

/** A release artifact over the fixture, every upstream record in scope. */
function artifactOf({ entries, resources }: typeof fixture) {
  const rows = [...entries, ...resources];
  const upstream = [...new Set(rows.map((entry) => entry.upstreamKey))];
  return {
    curation: { missing: [], unresolvedMechanics: [] },
    catalog: { entries, resources, remaps: [] },
    comparison: {
      coverageComplete: true,
      summary: {
        upstreamRecords: upstream.length,
        admitted: upstream.length,
        excluded: 0,
        unassigned: 0,
        byKind: {},
      },
      packs: [],
      records: upstream.map((upstreamKey) => ({
        repo: 'pf1',
        pack: 'fixture',
        path: `${upstreamKey}.yaml`,
        externalKey: upstreamKey,
        name: upstreamKey,
        status: 'admitted' as const,
        reason: 'In scope',
      })),
    },
  };
}
/** The gate's input as a release gives it: the committed notice register. */
const register = await readCommittedRegisterAdmission();
/**
 * The release gate under the #227 rule over the fixture: committed (the
 * confirmations checked), or with the batch's confirmations drafted in memory
 * and their pcgen: records unreviewed, as before the record step.
 */
function gate({ drafted }: { drafted: boolean }) {
  const registry = { ...register.registry };
  const confirmations = committedSection15Confirmations.map((item) =>
    drafted && item.code in BOOKS
      ? { ...item, review: { status: 'drafted' as const } }
      : item,
  );
  if (drafted)
    for (const code of CODES)
      registry[`pcgen:${code}`] = {
        ...registry[`pcgen:${code}`]!,
        reviewStatus: 'unreviewed',
      };
  return assessCatalogAdmission({
    artifact: artifactOf(fixture),
    ...register,
    registry,
    section15: { confirmations },
  });
}
const missingOf = (reason: string) =>
  [...reason.matchAll(/lacks reviewed notices: ([^.]*)\./g)].flatMap(
    ([, codes]) => codes!.split(', '),
  );
const keysOf = (rows: readonly { externalKey: string }[]) =>
  rows.map(({ externalKey }) => externalKey).sort();

describe('notice-ownline-1: ten books on their own Section 15 line', () => {
  it('are PCGen notice books, each tied to its folder through one .pcc', () => {
    const rows = pcgenNoticeBooks.books.filter(({ code }) => code.id in BOOKS);
    expect(rows.map(({ code }) => code.id).sort()).toEqual([...CODES].sort());
    for (const { code, packs, title } of rows) {
      const book = BOOKS[code.id as Code];
      const folder = book.ogl.replace(/\/OGL\.txt$/, '');
      expect(packs, code.id).toEqual([{ folder, pcc: title.file }]);
      // Bestiary 6's code matches by name; the volumes' are reviewed, drafted
      // as PZO9067's is: the record step checks the confirmation.
      expect(code.match, code.id).toBe(
        code.id === 'PZO1137' ? 'automatic' : 'reviewed',
      );
      if (code.match === 'reviewed')
        expect(code.review.status, code.id).toBe('drafted');
    }
    // Tied without the space-named Bestiary 6 for Players .pcc.
    expect(rows.find(({ code }) => code.id === 'PZO1137')?.title.file).toBe(
      'roleplaying_game/bestiary_6/_bestiary_6.pcc',
    );
  });

  it('match each book on its own line in the pinned OGL.txt, checked by the record step, with a reviewed pcgen: record', async () => {
    for (const code of CODES) {
      const book = BOOKS[code];
      const confirmation = committedSection15Confirmations.find(
        (item) => item.code === code,
      );
      expect(confirmation, code).toMatchObject({
        status: 'matched',
        ownLine: {
          line: book.line,
          title: book.title,
          titleFrom: book.titleFrom,
        },
        pcgen: { path: book.ogl },
        review: { status: 'checked', receipt: RECORD_RUN },
      });
      const text = await readPinned(
        'pcgen',
        `data/pathfinder/paizo/${book.ogl}`,
      );
      expect(createHash('sha256').update(text).digest('hex'), code).toBe(
        confirmation?.status === 'matched' ? confirmation.pcgen.sha256 : '',
      );
      // The line's first eight words; the rest of the notice is not copied here.
      const words = text
        .replace(/^﻿/, '')
        .split('\n')
        [book.line - 1]!.split(' ');
      expect(words.slice(0, 8).join(' '), code).toBe(book.opening);
      expect(register.registry[`pcgen:${code}`], code).toMatchObject({
        checkedAgainst: 'pcgen',
        reviewStatus: 'reviewed',
      });
    }
  });

  it('held every fixture row on a batch book while the confirmations were drafted (in memory)', () => {
    const now = gate({ drafted: true });
    expect(keysOf(now.failures)).toEqual(CORPUS_FAILURES);
    const batchHeld = now.held.filter(({ reason }) =>
      missingOf(reason).some((code) => code in BOOKS),
    );
    // 97 held only on a batch book, Munavri's seven traits, 13 class
    // features on PZO1137, and the closure's rows held on outside books as
    // well.
    const onlyBatch = batchHeld.filter(({ reason }) =>
      missingOf(reason).every((code) => code in BOOKS),
    );
    expect(onlyBatch).toHaveLength(
      97 + MUNAVRI_TRAITS.length + BESTIARY_6_DOMAIN_POWERS.length,
    );
    for (const key of [...BESTIARY_6_DOMAIN_POWERS, ...MUNAVRI_TRAITS])
      expect(
        missingOf(now.held.find((row) => row.externalKey === key)!.reason),
        key,
      ).toEqual(['PZO1137']);
    expect(
      now.admitted.filter(({ requiredNotices }) =>
        requiredNotices.some((notice) =>
          CODES.some((code) => notice === code || notice === `pcgen:${code}`),
        ),
      ),
    ).toEqual([]);
  });

  it('admit the rows held only on these notices as committed, the confirmations checked, and no row on another book', () => {
    const drafted = gate({ drafted: true });
    const checked = gate({ drafted: false });
    expect(keysOf(checked.failures)).toEqual(CORPUS_FAILURES);
    const before = new Set(keysOf(drafted.admitted));
    const gained = checked.admitted.filter(
      ({ externalKey }) => !before.has(externalKey),
    );
    // Admitted before stays admitted.
    expect(keysOf(checked.admitted)).toEqual(
      expect.arrayContaining([...before]),
    );
    const heldBefore = new Map(
      drafted.held.map((row) => [row.externalKey, missingOf(row.reason)]),
    );
    const perBook = new Map<string, number>();
    for (const row of gained) {
      // Each was held only on batch notices, and now requires their pcgen: record.
      const missing = heldBefore.get(row.externalKey) ?? [];
      expect(missing.length, row.externalKey).toBeGreaterThan(0);
      expect(
        missing.every((code) => code in BOOKS),
        row.externalKey,
      ).toBe(true);
      expect(row.missingNotices, row.externalKey).toEqual([]);
      for (const code of missing)
        expect(row.requiredNotices, row.externalKey).toContain(`pcgen:${code}`);
      if (
        [...BESTIARY_6_DOMAIN_POWERS, ...MUNAVRI_TRAITS, ...MUNAVRI].includes(
          row.externalKey,
        )
      )
        continue;
      // A counted row was held on exactly one batch book: the per-book
      // counts below are rows per book, so a second code fails here rather
      // than going uncounted (fix r3).
      expect(missing, row.externalKey).toHaveLength(1);
      const [code] = missing;
      perBook.set(code!, (perBook.get(code!) ?? 0) + 1);
    }
    expect(Object.fromEntries(perBook)).toEqual(
      Object.fromEntries(CODES.map((code) => [code, BOOKS[code].admits])),
    );
    expect(gained).toHaveLength(
      91 +
        MUNAVRI.length +
        MUNAVRI_TRAITS.length +
        BESTIARY_6_DOMAIN_POWERS.length,
    );
    // The 13 class features held on PZO1137 while drafted are admitted again,
    // and Munavri with its traits.
    expect(keysOf(checked.admitted)).toEqual(
      expect.arrayContaining([
        ...BESTIARY_6_DOMAIN_POWERS,
        ...MUNAVRI_TRAITS,
        ...MUNAVRI,
      ]),
    );
    expect(keysOf(checked.dependentOmissions)).toEqual(
      expect.arrayContaining(DEPENDENT_OMISSIONS),
    );
    // A row also lacking a book outside the batch stays held on that book alone.
    for (const row of checked.held) {
      const missing = missingOf(row.reason);
      expect(
        missing.filter((code) => code in BOOKS),
        row.externalKey,
      ).toEqual([]);
      if (heldBefore.get(row.externalKey)?.some((code) => code in BOOKS))
        expect(missing.length, row.externalKey).toBeGreaterThan(0);
    }
  });
});

// gate-outcome-cases: the whole gate outcome of three keys, drafted and
// committed: a Munavri trait (held, then admitted), the Aerieborn trait and
// pf1-content/ZEVsEIPpOyHmpmEe (held in both). Closes `munavri-omission`,
// `aerieborn-second-hold`, `still-held-drafted-removed` (`results-base.tsv`).
// Each outcome is compared with the rows the gate gave at 6332a837, written
// out.
describe('notice-ownline-1: the whole gate outcome of three keys (gate-outcome-cases)', () => {
  it('the whole gate outcome of pf1-content/D8AVfhkKN6J30OJx (a Munavri trait): held drafted, admitted committed', () => {
    expect(
      gateOutcomeOf(gate({ drafted: true }), 'pf1-content/D8AVfhkKN6J30OJx'),
    ).toEqual([
      {
        list: 'held',
        row: {
          externalKey: 'pf1-content/D8AVfhkKN6J30OJx',
          name: 'Darkvision (Munavri)',
          reason:
            'Held under #227: declared book PZO1137, PZO9284, PZO9289 lacks reviewed notices: PZO1137.',
          requiredNotices: [
            'PZO1110',
            'PZO1127',
            'PZO1137',
            'PZO9284',
            'PZO9289',
          ],
          missingNotices: ['PZO1137'],
          evidence: [],
        },
      },
    ]);
    expect(
      gateOutcomeOf(gate({ drafted: false }), 'pf1-content/D8AVfhkKN6J30OJx'),
    ).toEqual([
      {
        list: 'admitted',
        row: {
          externalKey: 'pf1-content/D8AVfhkKN6J30OJx',
          name: 'Darkvision (Munavri)',
          reason:
            'Admitted under #227: declared book PZO1137, PZO9284, PZO9289.',
          requiredNotices: [
            'PZO1110',
            'PZO1127',
            'PZO9284',
            'PZO9289',
            'pcgen:PZO1137',
          ],
          missingNotices: [],
          evidence: [],
        },
      },
    ]);
  });

  it('the whole gate outcome of pf1-content/MHNxeoT3fFxa3kL2 (Aerieborn): held drafted and committed', () => {
    expect(
      gateOutcomeOf(gate({ drafted: true }), 'pf1-content/MHNxeoT3fFxa3kL2'),
    ).toEqual([
      {
        list: 'held',
        row: {
          externalKey: 'pf1-content/MHNxeoT3fFxa3kL2',
          name: 'Change Shape (Skinwalker - Aerieborn)',
          reason:
            'Held under #227: declared book PZO90115 lacks reviewed notices: PZO90115, PZO9439.',
          requiredNotices: [
            'PZO1110',
            'PZO1112',
            'PZO1131',
            'PZO1133',
            'PZO90115',
            'PZO9439',
            'pcgen:PZO9280',
            'pf1-content/notice/2cf187d8ee06bcafe68c2b64c4c3898ecb7e84b9f201e9cd89308d21d632fec5',
          ],
          missingNotices: ['PZO90115', 'PZO9439'],
          evidence: [],
        },
      },
    ]);
    expect(
      gateOutcomeOf(gate({ drafted: false }), 'pf1-content/MHNxeoT3fFxa3kL2'),
    ).toEqual([
      {
        list: 'held',
        row: {
          externalKey: 'pf1-content/MHNxeoT3fFxa3kL2',
          name: 'Change Shape (Skinwalker - Aerieborn)',
          reason:
            'Held under #227: declared book PZO90115 lacks reviewed notices: PZO9439.',
          requiredNotices: [
            'PZO1110',
            'PZO1112',
            'PZO1131',
            'PZO1133',
            'PZO9439',
            'pcgen:PZO90115',
            'pcgen:PZO9280',
            'pf1-content/notice/2cf187d8ee06bcafe68c2b64c4c3898ecb7e84b9f201e9cd89308d21d632fec5',
          ],
          missingNotices: ['PZO9439'],
          evidence: [],
        },
      },
    ]);
  });

  it('the whole gate outcome of pf1-content/ZEVsEIPpOyHmpmEe: held drafted and committed', () => {
    expect(
      gateOutcomeOf(gate({ drafted: true }), 'pf1-content/ZEVsEIPpOyHmpmEe'),
    ).toEqual([
      {
        list: 'held',
        row: {
          externalKey: 'pf1-content/ZEVsEIPpOyHmpmEe',
          name: 'Spell-Like Ability (Skinwalker)',
          reason:
            'Held under #227: declared book PZO1133, PZO9280, PZO9439 lacks reviewed notices: PZO9439.',
          requiredNotices: [
            'PZO1110',
            'PZO1131',
            'PZO1133',
            'PZO9439',
            'pcgen:PZO9280',
            'pf1-content/notice/2cf187d8ee06bcafe68c2b64c4c3898ecb7e84b9f201e9cd89308d21d632fec5',
          ],
          missingNotices: ['PZO9439'],
          evidence: [],
        },
      },
    ]);
    expect(
      gateOutcomeOf(gate({ drafted: false }), 'pf1-content/ZEVsEIPpOyHmpmEe'),
    ).toEqual([
      {
        list: 'held',
        row: {
          externalKey: 'pf1-content/ZEVsEIPpOyHmpmEe',
          name: 'Spell-Like Ability (Skinwalker)',
          reason:
            'Held under #227: declared book PZO1133, PZO9280, PZO9439 lacks reviewed notices: PZO9439.',
          requiredNotices: [
            'PZO1110',
            'PZO1131',
            'PZO1133',
            'PZO9439',
            'pcgen:PZO9280',
            'pf1-content/notice/2cf187d8ee06bcafe68c2b64c4c3898ecb7e84b9f201e9cd89308d21d632fec5',
          ],
          missingNotices: ['PZO9439'],
          evidence: [],
        },
      },
    ]);
  });
});
