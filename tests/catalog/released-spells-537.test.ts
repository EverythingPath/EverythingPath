// @vitest-environment node
// pbl-released-spells-3 (PRD #251): the spell batch units' resolver blocks
// (spells-537 to spells-546), on entries imported from the pinned store. One
// import holds every Spell the two new files name (`spellFields537`,
// released-spells-537-tables.ts, which holds each one's expected
// rule-bearing fields; `spellBatches537`, these batches of `spellBatches` in
// released-spell-keys.ts, gives the names the cases look them up by). No
// case depends on a class record: the importer keeps a Spell's class levels
// as its record lists them, and no case reads the tags it reports for
// classes the import lacks. Each case asserts what the import emits for
// those Spells, what the sheet computes from them and what the admission
// gate decides for them, with literal expected values; the batch reviews'
// records are not read. A Note is asserted by its structure, never by its
// text.
import { describe, expect, it } from 'vitest';
import { outputSchema } from '../../src/lib/catalog/curation-output-schema';
import {
  importedCatalogEntrySchema,
  importedSpellDetailSchema,
} from '../../src/lib/catalog/imported-entry-schema';
import {
  calculateCharacterSheetProjections,
  type CharacterSheetInput,
} from '../../src/lib/character-sheet';
import { releasedAdmission } from './released-admission';
import { importReleasedEntries, type ReleasedEntry } from './released-entries';
import { batchesOf, spellcastingClasses } from './released-spell-keys';
import { expectGateResult } from './released-spell-gate';
import { importedSpell, spellBatch } from './released-spell-sheet';
import type { ExpectedAdmission } from './released-spells-527-tables';
import {
  admissions537,
  spellFields537,
  type SpellFields537,
} from './released-spells-537-tables';

const spellBatches537 = batchesOf([
  'spells-537',
  'spells-538',
  'spells-539',
  'spells-540',
  'spells-541',
  'spells-542',
  'spells-543',
  'spells-544',
  'spells-545',
  'spells-546',
]);
/** The Spells these batches' lookups name (109). */
const lookupSpells = Object.values(spellBatches537).flatMap((batch) =>
  Object.values(batch),
);
/**
 * The batch roots the integration rows record and the two releases build
 * with that the lookups do not name (23): the batch units' preview
 * comparisons covered every root, so their rule-bearing fields are compared
 * here too.
 */
const recordedSpells = [
  'pf1/oqwkzmt5vihwyil9', // Snow Shape
  'pf1/ot28i48h4ghmangq', // Emergency Force Sphere
  'pf1/pau0ejk30fs1eebl', // Endure Elements
  'pf1/sbdsqekv6fgqkdlm', // Sunder Breaker
  'pf1/so9c3vk1spf4qm8k', // Sheet Lightning
  'pf1/sxegdazcq7iptdjt', // Linked Legacy
  'pf1/t60mk6mv760g3xgl', // Body Double
  'pf1/tri2rd8gblf9ydwd', // Force Sword
  'pf1/u9a6ey6239snn5gd', // Secluded Grimoire
  'pf1/ufmim6b7rz1kj807', // Heatstroke
  'pf1/un8f473urcs9h6i2', // Locate Portal
  'pf1/v2of5xrsir2c45at', // Burdened Thoughts
  'pf1/v5j70knlwkibtb0s', // Arcane Pocket
  'pf1/vxi9c3xwa83xthka', // Summon Swarm
  'pf1/w0nnnapmxd8u3auq', // Babble
  'pf1/wt8fih9q3once7vr', // Fire Breath
  'pf1/wy9knmff355kb7iv', // Invisibility Sphere
  'pf1/x3futhgfkrz9ybmq', // Deja Vu
  'pf1/xrh33cwr9hrvda6l', // Transmute Potion to Poison
  'pf1/y71mqkh49c6lfgec', // Haunting Mists
  'pf1/yskuxrq0b9fkbimh', // Call the Void
  'pf1/z1a7ia8izqbseiin', // Burning Disarm
  'pf1/zkfm7fvyk5vka06y', // Detect Metal
] as const;
/**
 * The spellcasting classes the Spells' class levels name (all 28 tags of
 * `spellcastingClasses`): the importer resolves a level against the classes
 * it holds, as the batch trees held them.
 */
const classKeys = Object.values(spellcastingClasses);
const spellKeys = [...lookupSpells, ...recordedSpells];
const { entries } = await importReleasedEntries([...spellKeys, ...classKeys]);
/**
 * The roots the old batch gates of spells-537 to 545 admitted or omitted by
 * key that this file imports no Spell for (125), and the records named so
 * that the gate's results equal a whole-store import's (33: the link
 * targets the named keys' bodies reference).
 */
const gateRoots = [
  'pf1/ook1mq55lqyeppel', // Touch of Slime
  'pf1/oplskt3tgws8ujv8', // Spectral Hand
  'pf1/orfdhrn1ze8h71ds', // Bristle
  'pf1/oyu8efso7sio8arn', // Disrupt Undead
  'pf1/ozcg2uihudylm27s', // Unwitting Ally
  'pf1/p0bhjyhpgn4pfgzi', // Resilient Sphere
  'pf1/p222zrbf0ynwblzd', // Cacophonous Call
  'pf1/p2kosvizylhy8vfa', // Commune
  'pf1/p7edwwc2h3mb0bo5', // Ghostbane Dirge, Mass
  'pf1/p8dbns0wei8eayas', // Sepia Snake Sigil
  'pf1/p8guuisr2o3butpj', // Blood Transcription
  'pf1/p8lm7khq3ynyif21', // Mage Hand
  'pf1/pa6mgkl4caihdrhm', // Giant Vermin
  'pf1/pasrd8rsy38vmaw6', // Diminish Plants
  'pf1/pawbnw1nm4f0b98e', // Elemental Body I
  'pf1/pbbzalvsxxhop3q3', // Thunderstomp, Greater
  'pf1/ph3krpxerzptnwbl', // Flaming Sphere, Greater
  'pf1/psrxebolpvm64xlg', // Corrosive Touch
  'pf1/qooag8g9dxck4lik', // Inflict Light Wounds
  'pf1/qwdi86zm5wbnd92l', // Rejuvenate Eidolon, Lesser
  'pf1/sfkg0szik18z0wrb', // Arcana Theft
  'pf1/sheso071mxbywlah', // Plant Shape III
  'pf1/sn3mvplvwktbc9hl', // Inflict Moderate Wounds, Mass
  'pf1/snj78r5rw96btfjn', // Create Water
  'pf1/spmmt3l9ch7t3zfj', // Tiny Hut
  'pf1/spni4gy84sp8ftkv', // Hide Campsite
  'pf1/steozrynqopyxiua', // Long Arm
  'pf1/sv9mj8rvqmfogwyu', // Summon Eidolon
  'pf1/sw043b79qfk3lj2e', // Flame Arrow
  'pf1/sw2nmtsjv1f2kx24', // Antiplant Shell
  'pf1/sxtpslsxy4yn66tg', // Amplify Elixir
  'pf1/t1w2zq5fx7mislq8', // Touch of Fatigue
  'pf1/t8ei2mrmqg7252vw', // Baleful Polymorph
  'pf1/tjdfluulncmqacc3', // Beast Shape I
  'pf1/tog7q2uezhexxp92', // Spike Growth
  'pf1/togu205od8d2tmuf', // Cure Moderate Wounds, Mass
  'pf1/tpid8izzs2rrfxv3', // Vortex
  'pf1/ts50hpvkdgerfp1a', // Touch of the Sea
  'pf1/tsndfcfijmgxs37p', // Darkness
  'pf1/tyhxeck30qtsp35q', // Ghostbane Dirge
  'pf1/tziyew0s5ufahcmv', // Earth Glide
  'pf1/u01yelxlhrd85181', // Unhallow
  'pf1/u3qfd57wvcmhgwca', // Summon Nature's Ally III
  'pf1/u7y6niex9e7tbhyp', // Resurgent Transformation
  'pf1/uddlhatt6uq4e5yf', // Hold Person, Mass
  'pf1/ug7ycubjoxgp7ppc', // Open/Close
  'pf1/ujo3w551azr3kran', // Passwall
  'pf1/ukuyfbufbglbzfco', // Move Earth
  'pf1/uo317ywjn95w316n', // Paladin's Sacrifice
  'pf1/uqh87jz757r2cb7r', // Detect Magic
  'pf1/uqm9qhmeetoiype1', // Wake of Light
  'pf1/ursm11405zobemi3', // Gate
  'pf1/uus00fo4fn7yro0w', // Vermin Shape I
  'pf1/uuzeynxotp9dzu15', // Expend
  'pf1/uv3bvuerhe0furhu', // Hollow Heroism
  'pf1/uwfm60ovjpdudwhc', // Strong Jaw
  'pf1/v05u8sl116ab2n9c', // Shillelagh
  'pf1/v0o7d0io653ctspi', // Ki Arrow
  'pf1/v1nropy1tvj0476l', // Urban Step
  'pf1/v2vylzr1sxk2em93', // Stone Discus
  'pf1/v42t5kpxc8mvd615', // Elemental Body IV
  'pf1/v6hay9644wlopisd', // Treasure Stitching
  'pf1/v8cj29iz2ok4z694', // Burrow
  'pf1/v8s6gfrhzzzhru7k', // Telekinetic Sphere
  'pf1/v9fm3tvbahmqlugg', // Twin Form
  'pf1/vappsitr1eswxhw8', // Reviving Finale
  'pf1/vct8uncenmmkf0up', // Hellmouth Lash
  'pf1/vd4xn8jmxica85ez', // Inflict Serious Wounds
  'pf1/vdh0yuzpjwhky6kr', // Poison
  'pf1/vefvam94asoxl7ow', // Gloomblind Bolts
  'pf1/vi5fko8sb8mxlk0i', // Fire Trap
  'pf1/vi7biwvv87ra1zef', // Aura of Greater Courage
  'pf1/vjnynvz1omleni8a', // Versatile Weapon
  'pf1/vr35zocojcg7gei8', // Cloak of Shade
  'pf1/vsr1e8ib0hfhbnxb', // Undetectable Alignment
  'pf1/vxmp5prgw5fj4h6f', // Hallow
  'pf1/vycoymg42schzzxq', // Burst of Speed
  'pf1/w6ttezzz9rt4qnh7', // Globe of Invulnerability
  'pf1/w74yfh5n4302nxcq', // Stay the Hand
  'pf1/w88ddxpu89qcr5c0', // Beast Shape III
  'pf1/wbgyh6dqjvytk13s', // Cacophonous Call, Mass
  'pf1/wcjlvlkpnjhx5pcf', // Acid Pit
  'pf1/wd41d3i472hmr8ib', // Touch of Gracelessness
  'pf1/weyfn0mg2oifasq1', // Seeming
  'pf1/wh9zc2reqneafxro', // Acid Arrow
  'pf1/wifi44l62ymqdvt8', // Unshakable Chill
  'pf1/wmpys61zcmmb4atb', // Howling Agony
  'pf1/wn0c48h6w8grfz68', // Strong Wings
  'pf1/wn45wjbebnbtdllt', // Icicle Dagger
  'pf1/wpi7zlhfdusin7yi', // Flames of the Faithful
  'pf1/wplgawb6aznjx7se', // Wail of the Banshee
  'pf1/wpzaw4xqa0tab7w0', // Saving Finale
  'pf1/wqvy12w1xgk6l9b0', // Overland Flight
  'pf1/wr96kbh0sqxecx63', // Disrupting Weapon
  'pf1/wralcmyi4tdcai24', // Black Tentacles
  'pf1/wu4y1ilg6iq28cr6', // Interposing Hand
  'pf1/wuxy7y7voivz3gza', // Acidic Spray
  'pf1/wvpa1pt2gyh75g3x', // Calcific Touch
  'pf1/x5hunybxpzhd3gcm', // Obscure Object
  'pf1/x619lrcykmmwts0f', // Find the Path
  'pf1/x6jifucvoih1b7sz', // Sonic Thrust
  'pf1/x6y3kyvxf8s31jhy', // Summon Nature's Ally IX
  'pf1/xgv1e2ayf1e0br9j', // Dispel Good
  'pf1/xhd6734dulevnwef', // Wind Wall
  'pf1/xhzme0v6tjq95fg6', // Meteor Swarm
  'pf1/xi1uouy7qlpfaqlr', // Purify Food and Drink
  'pf1/xjv9gmx42uqn7d85', // Firestream
  'pf1/xllxylvvqr82o2d5', // Detect Thoughts
  'pf1/xlzqpkl8fpm3sn4u', // Euphoric Tranquility
  'pf1/xmacjpo6tgm1xhnv', // Ironwood
  'pf1/xmkvpl56appk20cl', // Trap the Soul
  'pf1/xmw9a4h8bgvlx0ub', // Gusting Sphere
  'pf1/xoc3vhg3btmfjauq', // Cure Light Wounds
  'pf1/xpbgovfguxskvniy', // Reduce Animal
  'pf1/xsabwpuqlc8li9fu', // Web Bolt
  'pf1/xsecnbuvc3rbrefu', // Invisibility Purge
  'pf1/xskplzbnmivk1nnl', // Follow Aura
  'pf1/xuuzj9lr2xbwaim4', // Overwhelming Presence
  'pf1/xxaycxbdsmalf5ov', // Shades
  'pf1/xxtxuzcx83mazik7', // Inflict Moderate Wounds
  'pf1/xz8qrgucx8r9c6z2', // Screech
  'pf1/y02t95jfxtd6tewe', // Gallant Inspiration
  'pf1/y0cej7e2sp815q7l', // Blood Blaze
  'pf1/y653mq8kmma3kg3w', // Plant Shape I
  'pf1/yldjnorgbx4jsldz', // Elemental Body II
] as const;
const gateContext = [
  'pf1/0jwi6xovzukorxok', // Summon Nature's Ally I
  'pf1/2y9e1l6zso9tdg0a', // Reduce Person
  'pf1/3jaumkutti1ytulq', // Mark of Justice
  'pf1/4mw83czf7b62rar3', // Possession
  'pf1/61uvtd18e9s6zku3', // Giant Form I
  'pf1/774kmgcb7ygviht0', // Beast Shape II
  'pf1/78kwl5t99j9e8tzh', // Hold Person
  'pf1/8c326bzvz1dbe6q4', // Thunderstomp
  'pf1/8w67l6dzzsi6oz5f', // Create Pit
  'pf1/9ueps4vao672p3iu', // Summon Genie, Lesser
  'pf1/cvv6oimqks9n62vy', // Magic Weapon
  'pf1/d4oubr5bdoo8w1ev', // Eagle's Splendor
  'pf1/dhjhfv5hzthy0fgu', // Inflict Light Wounds, Mass
  'pf1/ed7fvzc2p4m6n7a2', // Shadow Conjuration
  'pf1/ejk08uk2e3h5eg3a', // Cure Light Wounds, Mass
  'pf1/exwa9xra4u82j0sx', // Globe of Invulnerability, Lesser
  'pf1/fb38vn4hm4rur6gm', // Wall of Force
  'pf1/gmgwyjfpeuuc4t4o', // Dispel Magic
  'pf1/hd32fuc6e7j4isbn', // Elemental Body III
  'pf1/hd7ukybisvv7j5r6', // Summon Monster V
  'pf1/hk3xhc08blqzniv0', // Daze
  'pf1/i616z7l5a9omg68k', // Spiral Ascent
  'pf1/ik4riccm7tozdwox', // Plant Shape II
  'pf1/kyo0kwhw2jhuztju', // Summon Monster I
  'pf1/lzos34s87qsc620l', // Flaming Sphere
  'pf1/m0q7u2z421ja82oz', // Monstrous Physique I
  'pf1/m1rmcpcaixcpz9ib', // Tongues
  'pf1/ns8jbp0ilbvbvuif', // Cat's Grace
  'pf1/oj36nfak6jc2s5ky', // Disguise Self
  'pf1/pgxpdq6q7783u5oo', // Inveigle Person
  'pf1/sg3eq6xpsum65fgm', // Dispel Evil
  'pf1/twthnjx7cnvfzez2', // Intellect Fortress I
  'pf1/vlzave855irdc7yu', // Ray of Exhaustion
] as const;
const gateKeys = [...spellKeys, ...gateRoots, ...gateContext];
const admissions = await releasedAdmission(gateKeys);

/**
 * Every field of an imported entry, of the Spell detail and of a Situational
 * Note, rule-bearing or incidental (the decision file and its addenda), as
 * the table's generator lists them.
 */
const ruleBearingFields = [
  'detail',
  'modifiers',
  'situationalNotes',
  'sourceKey',
  'prerequisites',
  'grantsSlots',
  // option-power-rows: an option's powers by key and class level.
  'grants',
  'countsAsRaces',
  'proficiencies',
  'ruleValues',
  'stacksWithItself',
] as const;
const incidentalFields = [
  'externalKey',
  'upstreamKey',
  'pack',
  'name',
  'description',
  'guidanceText',
  'prerequisiteText',
  'sources',
  'attributionFrom',
  'verification',
  'unsupported',
  'provenance',
] as const;
const spellDetailFields = [
  'kind',
  'levels',
  'grantedLevels',
  'school',
  'subschools',
  'descriptors',
] as const;
const ruleBearingNoteFields = ['target', 'situation', 'condition'] as const;
const incidentalNoteFields = ['text'] as const;

/**
 * The emitted entry's rule-bearing fields, read from the raw row: each
 * rule-bearing field it carries, whole, and its Situational Notes without
 * their text. It refuses a field on no list.
 */
function ruleBearing(row: ReleasedEntry) {
  const listed: readonly string[] = [...ruleBearingFields, ...incidentalFields];
  for (const field of Object.keys(row))
    if (!listed.includes(field))
      throw new Error(`${row.externalKey}: field ${field} is on no list`);
  const projected: Record<string, unknown> = {};
  for (const field of ruleBearingFields) {
    if (!(field in row) || row[field] === undefined) continue;
    projected[field] =
      field === 'situationalNotes'
        ? row.situationalNotes?.map((note) => {
            const structure: Record<string, unknown> = {};
            for (const key of Object.keys(note)) {
              const ruleKeys: readonly string[] = ruleBearingNoteFields;
              const textKeys: readonly string[] = incidentalNoteFields;
              if (ruleKeys.includes(key))
                structure[key] = note[key as keyof typeof note];
              else if (!textKeys.includes(key))
                throw new Error(`${row.externalKey}: Note field ${key}`);
            }
            return structure;
          })
        : row[field];
  }
  return projected;
}

// The batch units' "reextracts every root" blocks compared every Spell the
// batch tree's import emitted with its batch preview (detail, Modifiers,
// Situational Notes among the fields), and their "pins all 100 complete
// roots" blocks bound each root's raw record. Here every Spell this file
// imports is compared with its committed row, captured from those previews:
// its whole Spell detail (class and granted levels, school, subschools,
// descriptors), its Modifiers and its Notes' structure.
describe('every Spell this file imports', () => {
  it('lists every field of the entry, Spell detail and Note schemas as rule-bearing or incidental', () => {
    expect(Object.keys(importedCatalogEntrySchema.shape).sort()).toEqual(
      [...ruleBearingFields, ...incidentalFields].sort(),
    );
    expect(Object.keys(importedSpellDetailSchema.shape).sort()).toEqual(
      [...spellDetailFields].sort(),
    );
    expect(
      Object.keys(outputSchema.options[1].omit({ kind: true }).shape).sort(),
    ).toEqual([...ruleBearingNoteFields, ...incidentalNoteFields].sort());
  });

  it('imports 132 Spells, each with its spellFields537 row’s Spell detail, Modifiers and Note structure, and the 28 listed classes, and emits nothing else and no row or class it does not import', () => {
    expect(lookupSpells).toHaveLength(109);
    expect(recordedSpells).toHaveLength(23);
    expect(new Set(spellKeys).size).toBe(132);
    // The import's other entries, which have no row: the 28 classes.
    expect(classKeys).toHaveLength(28);
    const classes = new Set<string>(classKeys);
    const rows: Readonly<Record<string, SpellFields537 | undefined>> =
      spellFields537;
    expect(entries.size).toBe(160);
    let spells = 0;
    for (const [key, row] of entries) {
      const expected = rows[key];
      if (expected && classes.has(key))
        throw new Error(`${key} has a row and is a listed class`);
      if (classes.has(key)) {
        expect(row.detail.kind, `${key} ${row.name}`).toBe('class');
        continue;
      }
      if (!expected)
        throw new Error(
          `${key} (${row.name}) has no row and is no listed class`,
        );
      // Validated as a Spell; the raw row is what is compared.
      importedSpell(entries, key);
      const { name, ...fields } = expected;
      expect(ruleBearing(row), `${key} ${name}`).toEqual(fields);
      spells += 1;
    }
    expect(spells).toBe(132);
    expect(
      [...Object.keys(spellFields537), ...classKeys].filter(
        (key) => !entries.has(key),
      ),
    ).toEqual([]);
  });
});

// The batch units of spells-537 to 545 asserted the admission gate's class
// for the roots their batch gate admitted (each wave's re-assessed rows), for
// spells-544's dependent omission, and held for every other root. Here the
// gate a release runs decides them on their store records with the
// committed register (released-admission.ts), each against its committed
// row: its class, and for a row not admitted the books its gate row misses,
// whole, or the hold its reason names (the reason's text is not pinned).
describe('the admission gate on these Spells’ store records', () => {
  it('types a held row with what it is held on: a hold identifier, or a non-empty list of missing notices', () => {
    const admitted: ExpectedAdmission = {
      name: 'Type check',
      class: 'admitted',
    };
    const refused = [
      // @ts-expect-error A held row without what it is held on.
      ((): ExpectedAdmission => ({ name: 'Type check', class: 'held' }))(),
      ((): ExpectedAdmission => ({
        name: 'Type check',
        class: 'held',
        on: 'notices',
        // @ts-expect-error A row held on books with none.
        missingNotices: [],
      }))(),
      // @ts-expect-error A named hold without its id.
      ((): ExpectedAdmission => ({ ...admitted, class: 'held', on: 'hold' }))(),
      // @ts-expect-error An admitted row spread onto the held class without what it is held on.
      ((): ExpectedAdmission => ({ ...admitted, class: 'held' }))(),
      // @ts-expect-error An admitted row with missing notices.
      ((): ExpectedAdmission => ({ ...admitted, missingNotices: ['CRB'] }))(),
    ];
    expect(refused).toHaveLength(5);
  });

  it('gives the 290 keys it names their admissions537 row’s class, and the books or hold each held one is held on, with no row without a key', () => {
    expect(gateRoots).toHaveLength(125);
    expect(gateContext).toHaveLength(33);
    expect(new Set(gateKeys).size).toBe(290);
    expect(admissions.size).toBe(290);
    const rows: Readonly<Record<string, ExpectedAdmission | undefined>> =
      admissions537;
    for (const [key, result] of admissions) {
      const expected = rows[key];
      if (!expected) throw new Error(`${key} (${result.name}) has no row`);
      expectGateResult(result, expected, `${key} ${expected.name}`);
    }
    expect(
      Object.keys(admissions537).filter((key) => !admissions.has(key)),
    ).toEqual([]);
  });

  it('refuses an empty hold identifier', () => {
    const result = admissions.get('pf1/qdiec9pwx6jclgla');
    expect(() =>
      expectGateResult(
        result,
        { class: 'held', on: 'hold', names: '' },
        'Root',
      ),
    ).toThrow('Root: an empty hold identifier');
  });
});

type Ability =
  | 'strength'
  | 'dexterity'
  | 'constitution'
  | 'intelligence'
  | 'wisdom'
  | 'charisma';
type Projection = ReturnType<
  typeof calculateCharacterSheetProjections
>['current'];
type Breakdown = keyof Projection['breakdowns'];
const allAbilities = [
  'strength',
  'dexterity',
  'constitution',
  'intelligence',
  'wisdom',
  'charisma',
] as const satisfies readonly Ability[];

/**
 * The holder statistics one batch block read, in both projections of a
 * recorded Spell's sheet: each named ability score 10, each named breakdown
 * total 0, and no running Spell Effect.
 */
function expectHolderUnchanged(
  input: CharacterSheetInput,
  name: string,
  read: {
    abilities: readonly [Ability, ...Ability[]];
    breakdowns: readonly [Breakdown, ...Breakdown[]];
  },
) {
  const result = calculateCharacterSheetProjections(input);
  for (const projection of [result.current, result.permanent]) {
    for (const ability of read.abilities)
      expect(projection.abilities[ability].score, name).toBe(10);
    for (const breakdown of read.breakdowns)
      expect(projection.breakdowns[breakdown].total, name).toBe(0);
    expect(projection.spellEffects, name).toEqual([]);
  }
}

/** A Note without a target, Situation or condition. */
const plainNote = { text: expect.any(String) };

describe('the spells-537 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-537');
  it('records 8 Spells at their class levels without changing holder statistics, and surfaces only their scoped Notes by Situation', () => {
    const recorded = [
      ['Ironskin', 'druid', 2],
      ['Oath of Peace', 'paladin', 4],
      ['Aspect of the Nightingale', 'bard', 1],
      ['Cloak of Shadows', 'bard', 5],
      ["Zephyr's Fleetness", 'ranger', 3],
      ['Ape Walk', 'druid', 3],
      ["Heroes' Feast", 'cleric', 6],
      ['Invisibility', 'wizard', 2],
    ] as const;
    expect(recorded).toHaveLength(8);
    for (const [name, tag, level] of recorded) {
      expect(spell(name).detail.levels[tag], name).toBe(level);
      expectHolderUnchanged(sheet(name, tag), name, {
        abilities: ['strength'],
        breakdowns: [
          'ac.natural',
          'ac.other',
          'save.will',
          'skill.ste',
          'skill.clm',
          'skill.dip',
        ],
      });
    }
    const feast = calculateCharacterSheetProjections(
      sheet("Heroes' Feast", 'cleric'),
    ).current;
    expect(
      feast.entryNotes.map((note) => note.situation ?? null).sort(),
    ).toEqual([null, 'fear', 'poison'].sort());
    expect(spell("Heroes' Feast").situationalNotes).toContainEqual({
      situation: 'poison',
      text: expect.any(String),
    });
    expect(spell('Discordant Blast').situationalNotes).toContainEqual(
      expect.objectContaining({ situation: 'bullRush' }),
    );
    expect(spell('Vision of Hell').situationalNotes).toContainEqual(
      expect.objectContaining({ situation: 'fear' }),
    );
    // Protected roots keep their earlier-batch form: no Notes at all.
    expect(spell('Invisibility').situationalNotes).toBeUndefined();
    expect(
      calculateCharacterSheetProjections(sheet('Invisibility', 'wizard'))
        .current.entryNotes,
    ).toEqual([]);
  });
});

describe('the spells-538 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-538');
  it('records 8 Spells at their class levels without changing holder statistics, and surfaces only their Notes, by structure', () => {
    const recorded = [
      ['Aldori Alacrity', 'bard', 2],
      ['Expeditious Retreat', 'wizard', 1],
      ['Extreme Flexibility', 'wizard', 2],
      ['Fiery Body', 'wizard', 9],
      ['Root', 'wizard', 0],
      ['Divide Mind', 'psychic', 9],
      ['Hex Ward', 'witch', 1],
      ['Displacement', 'wizard', 3],
    ] as const;
    expect(recorded).toHaveLength(8);
    for (const [name, tag, level] of recorded) {
      expect(spell(name).detail.levels[tag], name).toBe(level);
      expectHolderUnchanged(sheet(name, tag), name, {
        abilities: ['dexterity'],
        breakdowns: [
          'ac.natural',
          'ac.other',
          'save.will',
          'skill.esc',
          'skill.acr',
        ],
      });
    }
    const alacrity = calculateCharacterSheetProjections(
      sheet('Aldori Alacrity', 'bard'),
    ).current;
    expect(alacrity.entryNotes).toHaveLength(1);
    expect(alacrity.entryNotes[0]).not.toHaveProperty('situation');
    expect(spell('Aldori Alacrity').situationalNotes).toEqual([plainNote]);
    expect(spell('Cleansing Fire').situationalNotes).toEqual([plainNote]);
    expect(spell("Dahak's Release").situationalNotes).toEqual([plainNote]);
    // Protected roots keep their earlier-batch form: no Notes at all.
    expect(spell('Displacement').situationalNotes).toBeUndefined();
    expect(
      calculateCharacterSheetProjections(sheet('Displacement', 'wizard'))
        .current.entryNotes,
    ).toEqual([]);
  });
});

describe('the spells-539 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-539');
  it('records 8 Spells at their class levels without changing holder statistics, and surfaces only their Notes, by structure', () => {
    const recorded = [
      ['Litany of Defense', 'paladin', 2],
      ['Hedging Weapons', 'cleric', 1],
      ["Firewalker's Meditation", 'cleric', 4],
      ['Hidden Speech', 'bard', 2],
      ['Silk To Steel', 'wizard', 2],
      ["Evaluator's Lens", 'wizard', 3],
      ['Tongues, Communal', 'wizard', 4],
      ['Haste', 'wizard', 3],
    ] as const;
    expect(recorded).toHaveLength(8);
    for (const [name, tag, level] of recorded) {
      expect(spell(name).detail.levels[tag], name).toBe(level);
      expectHolderUnchanged(sheet(name, tag), name, {
        abilities: ['dexterity'],
        breakdowns: [
          'ac.armor',
          'ac.shield',
          'ac.other',
          'save.fort',
          'save.ref',
          'skill.blf',
        ],
      });
    }
    const litany = calculateCharacterSheetProjections(
      sheet('Litany of Defense', 'paladin'),
    ).current;
    expect(litany.entryNotes).toHaveLength(1);
    expect(litany.entryNotes[0]).not.toHaveProperty('situation');
    expect(spell('Litany of Defense').situationalNotes).toEqual([plainNote]);
    expect(spell('Summon Genie, Greater').situationalNotes).toEqual([
      plainNote,
    ]);
    expect(spell('Flickering Lights').situationalNotes).toEqual([plainNote]);
    // Protected roots keep their earlier-batch form: no Notes at all.
    expect(spell('Haste').situationalNotes).toBeUndefined();
    expect(
      calculateCharacterSheetProjections(sheet('Haste', 'wizard')).current
        .entryNotes,
    ).toEqual([]);
  });
});

describe('the spells-540 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-540');
  it('records 8 Spells at their class levels without changing holder statistics, and surfaces only their Notes, by structure', () => {
    const recorded = [
      ['Tap Inner Beauty', 'cleric', 1],
      ['Psychic Leech', 'wizard', 3],
      ['Visualization of the Mind', 'cleric', 2],
      ['Scent Trail', 'druid', 2],
      ["Aroden's Magic Army", 'wizard', 7],
      ['Celestial Companion', 'druid', 2],
      ['Music of the Spheres', 'cleric', 6],
      ['Shield', 'wizard', 1],
    ] as const;
    expect(recorded).toHaveLength(8);
    for (const [name, tag, level] of recorded) {
      expect(spell(name).detail.levels[tag], name).toBe(level);
      expectHolderUnchanged(sheet(name, tag), name, {
        abilities: ['strength', 'dexterity', 'charisma'],
        breakdowns: [
          'ac.armor',
          'ac.shield',
          'ac.other',
          'save.fort',
          'save.will',
          'skill.dip',
          'skill.sur',
        ],
      });
    }
    const beauty = calculateCharacterSheetProjections(
      sheet('Tap Inner Beauty', 'cleric'),
    ).current;
    expect(beauty.entryNotes).toHaveLength(1);
    expect(beauty.entryNotes[0]).not.toHaveProperty('situation');
    expect(spell('Tap Inner Beauty').situationalNotes).toEqual([plainNote]);
    expect(spell('Summon Meladaemon').situationalNotes).toEqual([plainNote]);
    expect(spell('Blood Biography').situationalNotes).toEqual([plainNote]);
    // Protected roots keep their earlier-batch form: no Notes at all.
    expect(spell('Shield').situationalNotes).toBeUndefined();
    expect(
      calculateCharacterSheetProjections(sheet('Shield', 'wizard')).current
        .entryNotes,
    ).toEqual([]);
  });
});

describe('the spells-541 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-541');
  it('records 8 Spells at their class levels without changing holder statistics, and surfaces only their Notes, by structure', () => {
    const recorded = [
      ['True Appraisal', 'cleric', 1],
      ['Channel Vigor', 'cleric', 3],
      ['Deadly Juggernaut', 'cleric', 3],
      ['Bestow Grace', 'paladin', 2],
      ['Aspect of the Bear', 'druid', 2],
      ['See Beyond', 'wizard', 3],
      ['Heroic Invocation', 'wizard', 9],
      ['Mage Armor', 'wizard', 1],
    ] as const;
    expect(recorded).toHaveLength(8);
    for (const [name, tag, level] of recorded) {
      expect(spell(name).detail.levels[tag], name).toBe(level);
      expectHolderUnchanged(sheet(name, tag), name, {
        abilities: ['strength', 'constitution', 'charisma'],
        breakdowns: [
          'ac.armor',
          'ac.natural',
          'ac.other',
          'cmb',
          'save.fort',
          'save.will',
          'skill.apr',
          'skill.per',
        ],
      });
    }
    const appraisal = calculateCharacterSheetProjections(
      sheet('True Appraisal', 'cleric'),
    ).current;
    expect(appraisal.entryNotes).toHaveLength(1);
    expect(appraisal.entryNotes[0]).not.toHaveProperty('situation');
    expect(spell('True Appraisal').situationalNotes).toEqual([plainNote]);
    expect(spell('Summon Minor Ally').situationalNotes).toEqual([plainNote]);
    expect(spell('Summon Infernal Host').situationalNotes).toEqual([plainNote]);
    expect(spell('Channel Vigor').situationalNotes).toEqual([plainNote]);
    // Protected roots keep their earlier-batch form: no Notes at all.
    expect(spell('Mage Armor').situationalNotes).toBeUndefined();
    expect(
      calculateCharacterSheetProjections(sheet('Mage Armor', 'wizard')).current
        .entryNotes,
    ).toEqual([]);
  });
});

describe('the spells-542 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-542');
  it('records 9 Spells at their class levels without changing holder statistics, and surfaces only their Notes, by structure', () => {
    const recorded = [
      ["Bomber's Eye", 'alchemist', 1],
      ['Bone Fists', 'cleric', 2],
      ['Rite of Bodily Purity', 'cleric', 1],
      ['Stalwart Resolve', 'cleric', 2],
      ['Wild Instinct', 'druid', 2],
      ['Bullet Shield', 'wizard', 2],
      ['Foresight', 'wizard', 9],
      ["Bear's Endurance", 'wizard', 2],
      ['Delusional Pride', 'wizard', 1],
    ] as const;
    expect(recorded).toHaveLength(9);
    for (const [name, tag, level] of recorded) {
      expect(spell(name).detail.levels[tag], name).toBe(level);
      expectHolderUnchanged(sheet(name, tag), name, {
        abilities: ['strength', 'constitution', 'charisma'],
        breakdowns: [
          'ac.armor',
          'ac.natural',
          'ac.other',
          'cmb',
          'save.fort',
          'save.will',
          'skill.apr',
          'skill.per',
        ],
      });
    }
    const bomber = calculateCharacterSheetProjections(
      sheet("Bomber's Eye", 'alchemist'),
    ).current;
    expect(bomber.entryNotes).toHaveLength(1);
    expect(bomber.entryNotes[0]).not.toHaveProperty('situation');
    expect(spell("Bomber's Eye").situationalNotes).toEqual([plainNote]);
    expect(spell('Spell Turning').situationalNotes).toEqual([plainNote]);
    expect(spell('Irradiate').situationalNotes).toEqual([plainNote]);
    expect(spell('Oath of Justice').situationalNotes).toEqual([plainNote]);
    expect(spell('Inveigle Monster').situationalNotes).toEqual([plainNote]);
    // Protected roots keep their earlier-batch form: no Notes at all.
    expect(spell("Bear's Endurance").situationalNotes).toBeUndefined();
    expect(
      calculateCharacterSheetProjections(sheet("Bear's Endurance", 'wizard'))
        .current.entryNotes,
    ).toEqual([]);
  });
});

describe('the spells-543 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-543');
  it('records 9 Spells at their class levels without changing holder statistics, and surfaces only their Notes, by structure', () => {
    const recorded = [
      ['Heroism', 'wizard', 3],
      ['Threefold Aspect', 'druid', 5],
      ['Resinous Skin', 'wizard', 3],
      ['Forced Quiet', 'wizard', 1],
      ['Find Traps', 'cleric', 2],
      ['Bless', 'cleric', 1],
      ["Eagle's Splendor, Mass", 'wizard', 6],
      ['Animal Aspect', 'wizard', 2],
      ['Haunting Choir', 'bard', 3],
    ] as const;
    expect(recorded).toHaveLength(9);
    for (const [name, tag, level] of recorded) {
      expect(spell(name).detail.levels[tag], name).toBe(level);
      expectHolderUnchanged(sheet(name, tag), name, {
        abilities: allAbilities,
        breakdowns: [
          'ac.armor',
          'ac.natural',
          'ac.other',
          'cmb',
          'save.fort',
          'save.will',
          'skill.acr',
          'skill.clm',
          'skill.per',
          'skill.ste',
        ],
      });
    }
    const quiet = calculateCharacterSheetProjections(
      sheet('Forced Quiet', 'wizard'),
    ).current;
    expect(quiet.entryNotes).toHaveLength(1);
    expect(quiet.entryNotes[0]).not.toHaveProperty('situation');
    expect(spell('Forced Quiet').situationalNotes).toEqual([plainNote]);
    expect(spell('Salvage').situationalNotes).toEqual([plainNote]);
    expect(spell('Slick Walls').situationalNotes).toEqual([plainNote]);
    expect(spell('Riding Possession').situationalNotes).toEqual([plainNote]);
    // Protected roots keep their earlier-batch form: no Notes at all.
    expect(spell('Heroism').situationalNotes).toBeUndefined();
    expect(
      calculateCharacterSheetProjections(sheet('Heroism', 'wizard')).current
        .entryNotes,
    ).toEqual([]);
  });
});

describe('the spells-544 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-544');
  it('records 9 Spells at their class levels without changing holder statistics, and surfaces only their Notes, by structure', () => {
    const recorded = [
      ['Shield of Faith', 'cleric', 1],
      ['Veil of Positive Energy', 'paladin', 1],
      ['Forest Friend', 'druid', 2],
      ['Enticing Adulation', 'wizard', 4],
      ["Cat's Grace, Mass", 'wizard', 6],
      ['Grand Destiny', 'wizard', 5],
      ['True Strike', 'wizard', 1],
      ['Batrachian Surge', 'druid', 1],
      ['Monstrous Physique II', 'wizard', 4],
    ] as const;
    expect(recorded).toHaveLength(9);
    for (const [name, tag, level] of recorded) {
      expect(spell(name).detail.levels[tag], name).toBe(level);
      expectHolderUnchanged(sheet(name, tag), name, {
        abilities: allAbilities,
        breakdowns: [
          'ac.armor',
          'ac.natural',
          'ac.other',
          'cmb',
          'save.fort',
          'save.will',
          'skill.acr',
          'skill.clm',
          'skill.per',
          'skill.ste',
        ],
      });
    }
    const friend = calculateCharacterSheetProjections(
      sheet('Forest Friend', 'druid'),
    ).current;
    expect(friend.entryNotes).toHaveLength(1);
    expect(friend.entryNotes[0]).not.toHaveProperty('situation');
    expect(spell('Forest Friend').situationalNotes).toEqual([plainNote]);
    expect(spell('Summon Ship').situationalNotes).toEqual([plainNote]);
    expect(spell('Intellect Fortress III').situationalNotes).toEqual([
      plainNote,
    ]);
    expect(spell('Veil of Positive Energy').situationalNotes).toEqual([
      plainNote,
    ]);
    // Protected roots keep their earlier-batch form: no Notes at all.
    expect(spell('Shield of Faith').situationalNotes).toBeUndefined();
    expect(
      calculateCharacterSheetProjections(sheet('Shield of Faith', 'cleric'))
        .current.entryNotes,
    ).toEqual([]);
  });
});

describe('the spells-545 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-545');
  it('records 9 Spells at their class levels without changing holder statistics, and surfaces only their Notes, by structure', () => {
    const recorded = [
      ['Aspect of the Falcon', 'ranger', 1],
      ['Heart of the Mammoth', 'wizard', 8],
      ['Geniekind', 'wizard', 5],
      ['Heroism, Greater', 'wizard', 6],
      ['Blend', 'wizard', 1],
      ['Tears to Wine', 'wizard', 2],
      ['Shining Cord', 'magus', 3],
      ['Vex Giant', 'ranger', 3],
      ['Giant Form II', 'wizard', 8],
    ] as const;
    expect(recorded).toHaveLength(9);
    for (const [name, tag, level] of recorded) {
      expect(spell(name).detail.levels[tag], name).toBe(level);
      expectHolderUnchanged(sheet(name, tag), name, {
        abilities: allAbilities,
        breakdowns: [
          'ac.armor',
          'ac.natural',
          'ac.other',
          'cmb',
          'save.fort',
          'save.will',
          'skill.per',
          'skill.ste',
          'skill.dip',
        ],
      });
    }
    const blend = calculateCharacterSheetProjections(
      sheet('Blend', 'wizard'),
    ).current;
    expect(blend.entryNotes).toHaveLength(1);
    expect(blend.entryNotes[0]).not.toHaveProperty('situation');
    expect(spell('Blend').situationalNotes).toEqual([plainNote]);
    expect(spell('Daze Monster').situationalNotes).toEqual([plainNote]);
    expect(spell('Resilient Reservoir').situationalNotes).toEqual([plainNote]);
    expect(spell('Grave Words').situationalNotes).toEqual([plainNote]);
    // Protected roots keep their earlier-batch form: no Notes at all.
    expect(spell('Giant Form II').situationalNotes).toBeUndefined();
    expect(
      calculateCharacterSheetProjections(sheet('Giant Form II', 'wizard'))
        .current.entryNotes,
    ).toEqual([]);
  });
});

describe('the spells-546 Spells', () => {
  const { spell, sheet } = spellBatch(entries, 'spells-546');
  it('records 9 Spells at their class levels without changing holder statistics, and surfaces only their Notes, by structure', () => {
    const recorded = [
      ['Divine Vessel', 'oracle', 8],
      ['Tactical Acumen', 'wizard', 2],
      ['Siphon Might', 'wizard', 3],
      ['Shroud of Innocuity', 'wizard', 3],
      ['Wall of Clockwork', 'wizard', 5],
      ['Curse of the Outcast', 'witch', 6],
      ['Storm Sight', 'wizard', 2],
      ['Crushing Despair', 'wizard', 4],
      ['Magic Weapon, Greater', 'wizard', 3],
    ] as const;
    expect(recorded).toHaveLength(9);
    for (const [name, tag, level] of recorded) {
      expect(spell(name).detail.levels[tag], name).toBe(level);
      expectHolderUnchanged(sheet(name, tag), name, {
        abilities: allAbilities,
        breakdowns: [
          'ac.armor',
          'ac.natural',
          'ac.other',
          'cmb',
          'save.fort',
          'save.ref',
          'save.will',
          'skill.per',
          'skill.dip',
        ],
      });
    }
    const acumen = calculateCharacterSheetProjections(
      sheet('Tactical Acumen', 'wizard'),
    ).current;
    expect(acumen.entryNotes).toHaveLength(1);
    expect(acumen.entryNotes[0]).not.toHaveProperty('situation');
    expect(spell('Tactical Acumen').situationalNotes).toEqual([plainNote]);
    expect(spell('Spiral Descent').situationalNotes).toEqual([plainNote]);
    expect(spell('Wall of Clockwork').situationalNotes).toEqual([plainNote]);
    // Protected roots keep their earlier-batch form: no Notes at all.
    expect(spell('Align Weapon').situationalNotes).toBeUndefined();
    expect(
      calculateCharacterSheetProjections(
        sheet('Magic Weapon, Greater', 'wizard'),
      ).current.entryNotes,
    ).toEqual([]);
  });
});
