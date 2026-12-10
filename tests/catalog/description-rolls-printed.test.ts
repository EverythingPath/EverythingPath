// @vitest-environment node
// sanitize-draw-rolls (PRD #251): five Core Rulebook spells of
// campaign-mvp-v1 whose pinned bodies hold a deferred roll (`[[/r …]]`),
// imported from the pinned store with the real importer, read as the book
// prints them, and an Ioun Stone's roll table draw (`@Draw[…]`) reads as an
// unresolved link does without failing the gate as a broken reference.
//
// The printed text is the Core Rulebook's as PCGen's pinned
// `core_rulebook/cr_spells.lst` carries it (its `SOURCEPAGE` and `DESC`,
// where `d%%` is its escape for "d%"), never the importer's output. Where
// Foundry puts a roll beside the printed "d%" (`d% [[/r d100]]`), the roll
// renders as its formula after it, so the row reads "d% d100": every printed
// word, then the die Foundry rolls.
import { describe, expect, it } from 'vitest';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import { section15Registry } from '../../src/lib/catalog/section15-registry-data';
import { importReleasedEntries } from './released-entries';

const SYMBOL_OF_WEAKNESS = 'pf1/ylewzn5nlzy7ugdm';
const TELEPORT = 'pf1/ptqu8gtrujxsvwy1';
const CONFUSION = 'pf1/n0bsyxchnigkkuqo';
const SPELL_TURNING = 'pf1/uyn64zazmaydnk7o';
const REINCARNATE = 'pf1/3w1ozzzf8hk0gdzm';
const INCANDESCENT_BLUE_SPHERE = 'pf1-content/4LqB3gonqhdaoEgE';
/** The feat the stone's Method 1 links. */
const BLIND_FIGHT = 'pf1/pmAO1Sni8xx71pLF';

const released = await importReleasedEntries([
  SYMBOL_OF_WEAKNESS,
  TELEPORT,
  CONFUSION,
  SPELL_TURNING,
  REINCARNATE,
  INCANDESCENT_BLUE_SPHERE,
  BLIND_FIGHT,
]);
const description = (key: string) => {
  const entry = released.entries.get(key);
  if (!entry) throw new Error(`The import emits no ${key}.`);
  return entry.description;
};

describe('a Core Rulebook spell with a deferred roll reads as printed', () => {
  it.each([
    // CRB p. 357, cr_spells.lst:613: "…every creature within 60 feet of a
    // symbol of weakness instead suffers crippling weakness that deals 3d6
    // points of Strength damage."
    [
      'Symbol of Weakness',
      SYMBOL_OF_WEAKNESS,
      'instead suffers crippling weakness that deals 3d6 points of Strength damage.',
    ],
    // CRB p. 358, cr_spells.lst Teleport.MOD: "When traveling to a false
    // destination, roll 1d20+80 to obtain results on the table, rather than
    // rolling d%, since there is no real destination for you to hope to
    // arrive at or even be off target from."
    [
      'Teleport',
      TELEPORT,
      'When traveling to a false destination, roll 1d20+80 to obtain results on the table, rather than rolling d%(d100), since there is no real destination for you to hope to arrive at or even be off target from.',
    ],
    // CRB p. 258, cr_spells.lst Confusion.MOD: "Roll on the following table
    // at the start of each subject's turn each round to see what it does in
    // that round. d% | Behavior 01-25 | Act normally"
    [
      'Confusion',
      CONFUSION,
      "Roll on the following table at the start of each subject's turn each round to see what it does in that round.</p><table><tbody><tr><th>d% d100</th><th>Behavior</th></tr> <tr><td>01-25</td><td>Act normally</td></tr>",
    ],
    // CRB p. 347, cr_spells.lst:1317: "Roll randomly to determine the
    // result. [d% Effect]; [01-70 Spell drains away without effect.]"
    [
      'Spell Turning',
      SPELL_TURNING,
      'Roll randomly to determine the result.</p><table><tbody><tr><th>d% d100</th><th>Effect</th></tr><tr><td>01-70</td><td>Spell drains away without effect.</td></tr>',
    ],
    // CRB p. 331, cr_spells.lst:1239: "The spell can bring back a creature
    // that has died of old age. [d% Incarnation Str Dex Con]; [01 Bugbear +4
    // +2 +2]"
    [
      'Reincarnate',
      REINCARNATE,
      'The spell can bring back a creature that has died of old age.</p><table><tbody><tr><th>d% d100</th><th>Incarnation</th><th>Str</th><th>Dex</th><th>Con</th></tr><tr><td>01</td><td>Bugbear</td><td>+4</td><td>+2</td><td>+2</td></tr>',
    ],
  ])('%s', (_name, key, printed) => {
    expect(description(key)).toContain(printed);
    expect(description(key)).not.toContain('[[');
  });
});

describe('an Ioun Stone’s roll table draw', () => {
  it('reads as an unresolved link does, beside its resolved catalog link', () => {
    expect(description(INCANDESCENT_BLUE_SPHERE)).toContain(
      '<p><strong>Method 1, Fixed: </strong><a href="catalog:pf1/pmAO1Sni8xx71pLF">Blind-Fight</a></p><p><strong>Method 2, Variable:</strong> Reference unavailable</p>',
    );
    expect(description(INCANDESCENT_BLUE_SPHERE)).not.toContain('@Draw');
  });

  it('reports no unresolved link, so the gate does not fail it as a broken reference', () => {
    const stone = released.entries.get(INCANDESCENT_BLUE_SPHERE);
    expect(
      stone?.unsupported.filter(({ field }) => field === 'description.link'),
    ).toEqual([]);
    const gate = assessCatalogAdmission({
      artifact: released.artifact,
      registry: section15Registry,
    });
    expect(
      gate.failures.filter(
        ({ externalKey, reason }) =>
          externalKey === INCANDESCENT_BLUE_SPHERE &&
          reason.startsWith('Broken structure or reference'),
      ),
    ).toEqual([]);
  });
});
