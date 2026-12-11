// @vitest-environment node
// sanitize-draw-rolls (PRD #251): no raw `@Word[…]` enricher or `[[…]]`
// inline roll reaches a description the MVP scope ships, except the forms
// the sanitizer leaves as they are, listed below by key and reason.
//
// It reads the emitted description of every row the store import of
// campaign-mvp-v1 emits (`importScopeRows`, the import the catalog digest
// checks: the whole pinned store scoped as the release operator scopes it,
// with the importer's own link resolution), Foundry, PCGen-emitted
// (`everythingpath/…`) and local rows alike. It reads as many rows as the
// committed digest lists, and a row without a description fails it.
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { digestPath, importScopeRows, parseDigest } from './catalog-digest';

/**
 * A raw form: an enricher `@Word[`, or an inline roll `[[`, named by its
 * roll command when it has one (`[[/r`).
 */
const rawForm = /@([A-Za-z]+)\[|\[\[(\/[A-Za-z]+)?/g;

/** Each `<key> <form>` the row's description shows raw, once. */
function rawFormsOf(row: { externalKey: string; description?: unknown }) {
  const { externalKey, description } = row;
  if (typeof description !== 'string')
    return [`${externalKey} has no description to read`];
  return [
    ...new Set(
      [...description.matchAll(rawForm)].map(
        ([, word, command = '']) =>
          `${externalKey} ${word ? `@${word}` : `[[${command}`}`,
      ),
    ),
  ];
}

const distance =
  "PF1's distance enricher: Foundry converts the distance to the viewer's units (`dual`); the text needs that conversion, not a link's grammar.";
const toggle =
  "PF1's buff toggle: a control on a Foundry actor that names a buff, which the text would need resolved by name.";
const condition =
  "PF1's condition enricher: the text would need the condition's name from its id and options.";
const immediateRoll =
  'An immediate inline roll: Foundry evaluates its formula when the text renders, against the actor’s roll data or as a sum; the text has neither.';

/** Every raw form the MVP scope's descriptions keep, with why, by key. */
const kept: Readonly<Record<string, string>> = {
  'pf1-content/0xPskB6ehhq5g5f6 @Distance': distance, // Minesight (Dwarf)
  'pf1-content/17nj8pGeCnDOhExG @Distance': distance, // Blended View (Half-Elf)
  'pf1-content/2ltiVrbIQHhbrSGQ @Distance': distance, // Dragon Sight
  'pf1-content/45xNKgDQ3SvKpW58 @Distance': distance, // Craven
  'pf1-content/6JCG0ei0s0ossrtx @Distance': distance, // Stonecunning (Dwarf)
  'pf1-content/ACFSI8aOJAYr89QM @Distance': distance, // Darkvision (Dwarf)
  'pf1-content/CbUmX1PZrxABz6ob @Distance': distance, // Rock Stepper
  'pf1-content/JsvoElxHBPdle8s8 @Distance': distance, // Slow and Steady (Dwarf)
  'pf1-content/KqmKgeDMWBIS2qNP @Distance': distance, // Festive
  'pf1-content/MboeefX07pfct1hx @Distance': distance, // Darkvision (Gnome)
  'pf1-content/POCUxFT4m0DJf9s9 @Distance': distance, // Fleet of Foot
  'pf1-content/Pe7olUqkJIbDGl4q @Distance': distance, // Slow Speed (Gnome)
  'pf1-content/VKPGN4SPNATBrToA @Distance': distance, // Darkvision (Tiefling)
  'pf1-content/Yjq7MRAd5xn6GdPo @Distance': distance, // Blended View (Gnome)
  'pf1-content/Zty4nj3QFPOC0hYX @Distance': distance, // Breath Weapon (Dwarf)
  'pf1-content/aMGMC5XWT62jCouw @Distance': distance, // Inspire Imitation
  'pf1-content/bPXRe93Nx2bL4PL7 @Distance': distance, // Smog Sight
  'pf1-content/cblSp9CRry0z790A @Distance': distance, // Human Shadow
  'pf1-content/dWFPhuI7Vt2QDf0C @Distance': distance, // One of the Multitude
  'pf1-content/dtbQtYC7PMjK4Zs5 @Distance': distance, // Cliffside Charger (Cragkin)
  'pf1-content/e14A3nZwy20ElCS9 @Distance': distance, // Blended View (Elf)
  'pf1-content/eZ0c2h7CXvrIHclo @Distance': distance, // Fiendish Sprinter
  'pf1-content/fJekoMzjSbktf0X4 @Distance': distance, // Acute Darkvision
  'pf1-content/kqSFEBk1ycJ6PG8y @Distance': distance, // Small Quarter Ally
  'pf1-content/oqWnE9gSckkN51Wh @Distance': distance, // Drow-Blooded
  'pf1-content/pH0k5yxjVndAoFB6 @Distance': distance, // Iron Within
  'pf1-content/rnutFY0fOADYiPah @Distance': distance, // Dimdweller (Human)
  'pf1-content/siHk5xCzWJ6Cilke @Distance': distance, // Darkvision (Elf)
  'pf1-content/x2zsfToayeBdnrvD @Distance': distance, // Long-Limbed
  'pf1-content/xeEmYqR3IUXoby9x @Distance': distance, // Darkvision (Half-Orc)
  'pf1-content/xwr9DBDmvGMYHcut @Distance': distance, // Slow Speed (Halfling)
  'pf1-content/0padhC2cSPeYhbuU @Toggle': toggle, // Smite Good
  'pf1-content/Ral2Kd4diC6McjqC @Toggle': toggle, // Joyous Companion
  'pf1-content/kqSFEBk1ycJ6PG8y @Toggle': toggle, // Small Quarter Ally
  'pf1-content/mIoJHEWhujpANeaM @Toggle': toggle, // Luckbringer
  'pf1-content/pH0k5yxjVndAoFB6 @Toggle': toggle, // Iron Within
  'pf1/KmVwFz2ajNtvgvbp @Condition': condition, // Master Strike
  'pf1-content/55xgxJVviwsNqE0g [[': immediateRoll, // Base Attack Bonus
  'pf1-content/Gl5sWXBXpYD14pXl [[': immediateRoll, // Eidolon Saves
  'pf1-content/HYLK9yCcU73xaVNS [[': immediateRoll, // Ability Score Increase
  'pf1-content/I9aVgYTVbwwmdZYz [[': immediateRoll, // Bonus Tricks
  'pf1-content/ImmUxMdvqPXD55Qm [[': immediateRoll, // Ability Score Increase
  'pf1-content/JIxOZE8MULu6xtlz [[': immediateRoll, // Eidolon Feats
  'pf1-content/WMJq96Aa7kZgeVXI [[': immediateRoll, // STR/DEX Bonus
  'pf1-content/gQahVj8GpA8Yvguq [[': immediateRoll, // Evolution Pool (Chained)
  'pf1/MyKlcMHNiCixXl6K [[': immediateRoll, // Scar Hex
  'pf1/iq0zFnc5LMWnbOZd [[': immediateRoll, // Crystal Ball (Telepathy)
  'pf1/xOb5JuJKdNUsh6kP [[': immediateRoll, // Crystal Ball (Detect Thoughts)
};

describe('the descriptions campaign-mvp-v1 ships', () => {
  it('show no raw enricher or inline roll but the listed ones', async () => {
    const scope = 'campaign-mvp-v1';
    const { hashes } = parseDigest(
      scope,
      await readFile(digestPath(scope), 'utf8'),
    );
    const rows = await importScopeRows(scope);
    expect(rows.length).toBe(hashes.size);
    const found = rows.flatMap(rawFormsOf);
    expect(found.sort()).toEqual(Object.keys(kept).sort());
  }, 180_000);
});
