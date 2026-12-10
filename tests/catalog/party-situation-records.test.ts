// @vitest-environment node
// party-situation-records (PRD #251, LA1 and LA5): the drafted curation
// records that give the party's Rage, Bloodrage, Well-Versed and Blood
// Sanctuary their printed numbers as Situational Modifiers, the Cloaks of
// Resistance +2, +4 and +5 and the grey Robe of the Archmagi their saves,
// and the Aasimar's Daylight its uses a day, beside class-situational-party's
// cases (released-class-features.test.ts). Each record is read from the
// overlay and bound to its pinned text; the entries are imported from the
// pinned store with the real importer. Expected values are the books' (page
// in a comment), never read from the import.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';
import {
  sourceDescription,
  upstreamRecord,
} from '../../scripts/catalog/records';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import {
  evaluateFormula,
  parseFormula,
} from '../../src/lib/character-sheet-formulas';
import { pinnedRecordFile, readPinned } from './pinned-sources';
import { importReleasedEntries } from './released-entries';

const keys = {
  rage: 'pf1/WSqWT9ZIshtC5vlV',
  greaterRage: 'pf1/IWNz5tJCnpig4UtX',
  mightyRage: 'pf1/0v0NLj0tuVAu2Cla',
  bloodrage: 'pf1/5op6M5xchCJNsYRt',
  greaterBloodrage: 'pf1/FsOPunvM3kGqD32i',
  mightyBloodrage: 'pf1/NoJMNxuXDTHzPMcm',
  indomitableWill: 'pf1/Q3x319WbNkCssApD',
  tirelessRage: 'pf1/aYdjgDZJCNvKpLQP',
  tirelessBloodrage: 'pf1/vETLfsVXQo1qG2PX',
  bloodCasting: 'pf1/HFab4vfATqdqnlSJ',
  wellVersed: 'pf1/wew6ophJrcab24m6',
  bloodSanctuary: 'pf1/xvBGDYUbsE4Ozean',
  cloak1: 'pf1/MrxwYWWezbJTZLog',
  cloak2: 'pf1/PIbBQB3Ijy20VkcZ',
  cloak3: 'pf1/2rDdqODASJmbq7WP',
  cloak4: 'pf1/sXdgwJBAyNAGaYZy',
  cloak5: 'pf1/wU8UByas24WFXOMn',
  greyRobe: 'pf1/yXDxW8hp2FgIxbdu',
  aasimarDaylight: 'pf1-content/LVToSTaVYtVk7Sa3',
} as const;
/** Spells the bodies link, so each description is emitted as in a release. */
const linkedSpells = [
  'pf1/usdv1eqvibmxun6x', // Bear's Endurance (Bloodrage)
  'pf1/7x2z0i8rcx7s81fk', // Daylight (the Aasimar's spell-like ability)
];
const { entries } = await importReleasedEntries([
  ...Object.values(keys),
  ...linkedSpells,
]);

const sha = (text: string) =>
  createHash('sha256').update(text, 'utf8').digest('hex');
function entryOf(key: string) {
  const entry = entries.get(key);
  if (!entry) throw new Error(`The import emits no entry for ${key}.`);
  return entry;
}
async function pinnedRecord(key: string) {
  const file = await pinnedRecordFile(key);
  const repo = key.slice(0, key.indexOf('/'));
  const record = upstreamRecord.parse(
    parse(await readPinned(repo as 'pf1', file.slice(repo.length + 1))),
  );
  return { record, description: sourceDescription(record) };
}
/** The overlay's note or description record of a key and target, by its pinned text. */
async function curated(
  key: string,
  kind: 'description' | 'note',
  target = 'description',
) {
  const { record, description } = await pinnedRecord(key);
  const text =
    kind === 'description'
      ? description
      : z
          .array(z.object({ target: z.string(), text: z.string() }))
          .parse(record.system.contextNotes ?? [])
          .find((note) => note.target === target)?.text;
  const found = reviewedCuration.records.filter(
    (row) =>
      row.externalKey === key &&
      row.kind === kind &&
      row.target === target &&
      text !== undefined &&
      row.textSha256 === sha(text),
  );
  expect(found, `${key} ${kind} ${target}`).toHaveLength(1);
  const [row] = found;
  if (!row) throw new Error('unreachable');
  return row;
}
/** The body's paragraphs as plain text. */
function ruleParagraphs(description: string) {
  return description
    .split(/<\/?p>/)
    .map((text) =>
      text
        .replace(/<[^>]+>/g, '')
        .replace(/@UUID\[[^\]]+\]\{([^}]+)\}/g, '$1')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
    .join(' ');
}
/** A drafted record: no reviewer, no diagnostic. */
function expectDrafted(row: { status: string; diagnostics: unknown[] }) {
  expect(row.status).toBe('drafted');
  expect(row).not.toHaveProperty('reviewedBy');
  expect(row.diagnostics).toEqual([]);
}
/** A curated formula through the sheet's own parser and evaluator, with the class levels given. */
function formulaWith(formula: string, levels: Record<string, number>) {
  return evaluateFormula(parseFormula(formula), (name) => {
    if (!name.startsWith('@classLevel.')) throw new Error(`${name} is unread`);
    return levels[name.slice('@classLevel.'.length)] ?? 0;
  });
}

// Rage (Core Rulebook p. 32): "a +4 morale bonus to her Strength and
// Constitution, as well as a +2 morale bonus on Will saves. In addition, she
// takes a –2 penalty to Armor Class." Greater Rage (p. 34, 11th level): +6
// and +3; Mighty Rage (p. 34, 20th level): +8 and +4. The checked Rage buff's
// formulas (pf1/UgjpRD8vtiSWRxuL), by the class's own level.
const RAGE_SCORE = '4 + 2 * max(0, floor((@classLevel.barbarian - 2) / 9))';
const RAGE_WILL = '2 + max(0, floor((@classLevel.barbarian - 2) / 9))';
const raging = { local: 'while raging' };
// Bloodrage (Advanced Class Guide p. 15): the same numbers; greater
// bloodrage (p. 16, 11th level) +6 and +3, mighty bloodrage (p. 16, 20th
// level) +8 and +4.
const BLOODRAGE_SCORE =
  '4 + 2 * max(0, floor((@classLevel.bloodrager - 2) / 9))';
const BLOODRAGE_WILL = '2 + max(0, floor((@classLevel.bloodrager - 2) / 9))';
const bloodraging = { local: 'while bloodraging' };
const ragerModifiers = (
  score: string,
  will: string,
  situation: { local: string },
) => [
  {
    target: 'ability.str',
    bonusType: 'morale',
    value: { formula: score },
    condition: { situation },
  },
  {
    target: 'ability.con',
    bonusType: 'morale',
    value: { formula: score },
    condition: { situation },
  },
  {
    target: 'save.will',
    bonusType: 'morale',
    value: { formula: will },
    condition: { situation },
  },
  { target: 'ac', bonusType: 'untyped', value: -2, condition: { situation } },
];
const RAGE_MODIFIERS = ragerModifiers(RAGE_SCORE, RAGE_WILL, raging);
const BLOODRAGE_MODIFIERS = ragerModifiers(
  BLOODRAGE_SCORE,
  BLOODRAGE_WILL,
  bloodraging,
);
// What a Modifier cannot say stays a Note in the body's own sentences, true
// at every level (fix r1): the hit points without the body's fixed "2 hit
// points per Hit Die(s)" (the sheet computes 2, 3 or 4), fatigue followed by
// Tireless Rage's or Tireless Bloodrage's own sentence (17th level), and
// Bloodrage's restriction followed by Blood Casting's sentences (4th level).
const RAGE_NOTES = [
  {
    target: 'skills',
    situation: raging,
    text: 'While in rage, a barbarian cannot use any Charisma-, Dexterity-, or Intelligence-based skills (except Acrobatics, Fly, Intimidate, and Ride) or any ability that requires patience or concentration.',
  },
  {
    target: 'hp',
    situation: raging,
    text: 'The increase to Constitution grants the barbarian hit points, but these disappear when the rage ends and are not lost first like temporary hit points.',
  },
  {
    situation: raging,
    text: 'Temporary increases to Constitution, such as those gained from rage and spells like bear’s endurance, do not increase the total number of rounds that a barbarian can rage per day. A barbarian can end her rage as a free action and is fatigued after rage for a number of rounds equal to 2 times the number of rounds spent in the rage. Starting at 17th level, a barbarian no longer becomes fatigued at the end of her rage. A barbarian cannot enter a new rage while fatigued or exhausted but can otherwise enter rage multiple times during a single encounter or combat. If a barbarian falls unconscious, her rage immediately ends, placing her in peril of death.',
  },
];
const BLOODRAGE_NOTES = [
  {
    target: 'skills',
    situation: bloodraging,
    text: 'While bloodraging, a bloodrager cannot use any Charisma-, Dexterity-, or Intelligence-based skills (except Acrobatics, Fly, Intimidate, and Ride) or any ability that requires patience or concentration. At 4th level, the bloodrager gains the ability to cast spells even while bloodraging. He can also cast these spells defensively and can make concentration checks for these spells while bloodraging. While bloodraging, he can cast and concentrate on only his bloodrager spells; spells from other classes cannot be cast during this state.',
  },
  {
    target: 'hp',
    situation: bloodraging,
    text: 'The increase to Constitution grants the bloodrager hit points, but these disappear when the bloodrage ends and are not lost first like temporary hit points.',
  },
  {
    situation: bloodraging,
    text: "Temporary increases to Constitution (such as those gained from bloodraging or spells like Bear's Endurance) don’t increase the total number of rounds that a bloodrager can bloodrage per day. A bloodrager can end his bloodrage as a free action. When the bloodrage ends, he’s fatigued for a number of rounds equal to twice the number of rounds spent in the bloodrage. At 17th level, a bloodrager no longer becomes fatigued at the end of his bloodrage. A bloodrager cannot enter a new bloodrage while fatigued or exhausted, but can otherwise enter bloodrage multiple times during a single encounter or combat. If a bloodrager falls unconscious, his bloodrage immediately ends, placing him in peril of death.",
  },
];
const asOutputs = (
  modifiers: readonly object[],
  notes: readonly object[] = [],
) => [
  ...modifiers.map((modifier) => ({ kind: 'modifier', ...modifier })),
  ...notes.map((note) => ({ kind: 'note', ...note })),
];

describe('Rage and Bloodrage: one drafted record each, under one local Situation', () => {
  it.each([
    {
      name: 'Rage',
      key: keys.rage,
      modifiers: RAGE_MODIFIERS,
      notes: RAGE_NOTES,
      levelFeatures: [keys.tirelessRage],
      amount: '2 hit points per Hit Dice',
    },
    {
      name: 'Bloodrage',
      key: keys.bloodrage,
      modifiers: BLOODRAGE_MODIFIERS,
      notes: BLOODRAGE_NOTES,
      levelFeatures: [keys.tirelessBloodrage, keys.bloodCasting],
      amount: '2 hit points per Hit Die',
    },
  ] as const)(
    '$name: its description record, bound to the pinned body, gives Strength and Constitution and Will morale and AC −2, and the rest as Notes in the body’s sentences and its later features’, each naming its level; the import emits them on the entry',
    async ({ key, modifiers, notes, levelFeatures, amount }) => {
      const { description: pinned } = await pinnedRecord(key);
      const row = await curated(key, 'description');
      expectDrafted(row);
      expect(row.outputs).toEqual(asOutputs(modifiers, notes));
      // Every sentence is the body's, with the fixed hit points left out,
      // or a later feature's, which names its level (fix r1).
      const body = ruleParagraphs(pinned).replace(`${amount}`, 'hit points');
      const later = await Promise.all(
        levelFeatures.map(async (feature) =>
          ruleParagraphs((await pinnedRecord(feature)).description),
        ),
      );
      for (const text of later)
        expect(text).toMatch(/^(?:At|Starting at) \d+th level, /);
      const sources = [body, ...later].join(' ');
      for (const { text } of notes)
        for (const sentence of text.split(/(?<=[.;]) (?=[A-Z])/))
          expect(sources, sentence).toContain(sentence);
      for (const text of later)
        expect(notes.map((note) => note.text).join(' ')).toContain(text);
      expect(notes.map((note) => note.text).join(' ')).not.toMatch(
        /\d+ hit points per Hit Dice?/,
      );
      const entry = entryOf(key);
      expect(entry.modifiers).toEqual(modifiers);
      expect(entry.situationalNotes).toEqual(notes);
    },
  );

  it('the step features carry nothing of their own, so no number counts twice: Greater and Mighty Rage, Greater and Mighty Bloodrage; Indomitable Will (14th) carries nothing either (Core Rulebook p. 34; Advanced Class Guide p. 16)', () => {
    for (const key of [
      keys.greaterRage,
      keys.mightyRage,
      keys.greaterBloodrage,
      keys.mightyBloodrage,
      keys.indomitableWill,
    ]) {
      const entry = entryOf(key);
      expect(entry.modifiers, entry.name).toEqual([]);
      expect(entry.situationalNotes ?? [], entry.name).toEqual([]);
      expect(
        reviewedCuration.records.filter((row) => row.externalKey === key),
        entry.name,
      ).toEqual([]);
    }
  });

  it.each([
    ['barbarian', RAGE_SCORE, RAGE_WILL],
    ['bloodrager', BLOODRAGE_SCORE, BLOODRAGE_WILL],
  ] as const)(
    'the %s: +4/+2 at 1st and 10th, +6/+3 at 11th and 19th, +8/+4 at 20th; another class’s levels add nothing',
    (className, score, will) => {
      // Core Rulebook p. 32-34; Advanced Class Guide p. 15-16.
      for (const [level, scores, saves] of [
        [1, 4, 2],
        [10, 4, 2],
        [11, 6, 3],
        [19, 6, 3],
        [20, 8, 4],
      ] as const) {
        const levels = { [className]: level };
        expect(formulaWith(score, levels), `${className} ${level}`).toBe(
          scores,
        );
        expect(formulaWith(will, levels), `${className} ${level}`).toBe(saves);
      }
      const other = className === 'barbarian' ? 'bloodrager' : 'barbarian';
      expect(formulaWith(score, { [className]: 4, [other]: 20 })).toBe(4);
      expect(formulaWith(will, { [className]: 4, [other]: 20 })).toBe(2);
      expect(formulaWith(score, { [other]: 20 })).toBe(4);
    },
  );
});

// The Mad Dog's Rage (fix r1): the archetype's own feature replaces Rage, "A
// mad dog gains this ability at 4th level, except that her effective
// barbarian level for the ability is equal to her barbarian level - 3"
// (Animal Archive; PCGen anar_abilities_class.lst:83), so a drafted structure
// record gives it Rage's Modifiers and Notes by the effective level.
const madDog = {
  owner: 'everythingpath/barbarian-mad-dog',
  rage: 'everythingpath/barbarian-mad-dog-rage',
} as const;
const MAD_DOG_SCORE = '4 + 2 * max(0, floor((@classLevel.barbarian - 5) / 9))';
const MAD_DOG_WILL = '2 + max(0, floor((@classLevel.barbarian - 5) / 9))';

describe('the Mad Dog’s Rage: one drafted structure record, Rage’s lines by the effective level', () => {
  it('its drafted record binds the checked record’s source and gives Rage’s Modifiers by the barbarian level - 3 and Rage’s Notes; the import emits them on the entry', async () => {
    const records = (reviewedCuration.structures ?? []).filter(
      (row) => row.externalKey === madDog.rage,
    );
    const checked = records.filter(({ status }) => status === 'checked');
    const drafted = records.filter(({ status }) => status === 'drafted');
    expect(checked.map(({ fields }) => Object.keys(fields))).toEqual([
      ['description'],
    ]);
    expect(drafted).toHaveLength(1);
    const [row] = drafted;
    expect(row?.sourceSha256).toBe(checked[0]?.sourceSha256);
    expect(row).not.toHaveProperty('reviewedBy');
    const modifiers = ragerModifiers(MAD_DOG_SCORE, MAD_DOG_WILL, raging);
    expect(row?.fields).toEqual({
      modifiers,
      situationalNotes: RAGE_NOTES,
    });
    const { entries: owned } = await importReleasedEntries([madDog.owner]);
    const entry = owned.get(madDog.rage);
    expect(entry?.description).toBe(
      'A mad dog gains this ability at 4th level, except that her effective barbarian level for the ability is equal to her barbarian level - 3.',
    );
    expect(entry?.modifiers).toEqual(modifiers);
    expect(entry?.situationalNotes).toEqual(RAGE_NOTES);
  });

  it('+4/+2 from Barbarian 4 (effective 1) to 13 (effective 10), +6/+3 from 14 (effective 11, Greater Rage) and at 20 (effective 17): Mighty Rage needs effective 20 (Core Rulebook p. 32-34)', () => {
    for (const [level, scores, saves] of [
      [4, 4, 2],
      [13, 4, 2],
      [14, 6, 3],
      [20, 6, 3],
    ] as const) {
      const levels = { barbarian: level };
      expect(formulaWith(MAD_DOG_SCORE, levels), `${level}`).toBe(scores);
      expect(formulaWith(MAD_DOG_WILL, levels), `${level}`).toBe(saves);
      // The same as Rage's at the effective level.
      expect(formulaWith(RAGE_SCORE, { barbarian: level - 3 })).toBe(scores);
      expect(formulaWith(RAGE_WILL, { barbarian: level - 3 })).toBe(saves);
    }
  });
});

describe('the save features: conditional save lines', () => {
  it('Well-Versed: a description record, +4 untyped on all saves against bardic performance, sonic, and language-dependent effects (Core Rulebook p. 38)', async () => {
    const row = await curated(keys.wellVersed, 'description');
    expectDrafted(row);
    const situation = {
      local:
        'against bardic performance, sonic, and language-dependent effects',
    };
    const modifiers = [
      {
        target: 'saves',
        bonusType: 'untyped',
        value: 4,
        condition: { situation },
      },
    ];
    expect(row.outputs).toEqual(asOutputs(modifiers));
    const { description } = await pinnedRecord(keys.wellVersed);
    expect(ruleParagraphs(description)).toContain(
      'The character gains a +4 bonus on saving throws made against bardic performance, sonic, and language-dependent effects.',
    );
    expect(entryOf(keys.wellVersed).modifiers).toEqual(modifiers);
  });

  it('Blood Sanctuary: a note record on its Foundry context note, +2 untyped on all saves against spells that he or an ally casts (Advanced Class Guide p. 16)', async () => {
    const row = await curated(keys.bloodSanctuary, 'note', 'allSavingThrows');
    expectDrafted(row);
    expect(row.text).toBe(
      '+2 bonus on saving throws against spells that he or an ally casts',
    );
    const situation = { local: 'against spells that he or an ally casts' };
    const modifiers = [
      {
        target: 'saves',
        bonusType: 'untyped',
        value: 2,
        condition: { situation },
      },
    ];
    expect(row.outputs).toEqual(asOutputs(modifiers));
    const { description } = await pinnedRecord(keys.bloodSanctuary);
    expect(ruleParagraphs(description)).toContain(
      'He gains a +2 bonus on saving throws against spells that he or an ally casts.',
    );
    // No description record: the note record is the entry's one record.
    expect(
      reviewedCuration.records.filter(
        (record) =>
          record.externalKey === keys.bloodSanctuary &&
          record.kind === 'description',
      ),
    ).toEqual([]);
    expect(entryOf(keys.bloodSanctuary).modifiers).toEqual(modifiers);
  });
});

describe('the save items', () => {
  // Core Rulebook p. 507: "a +1 to +5 resistance bonus on all saving throws
  // (Fortitude, Reflex, and Will)", the cloak's own number.
  it.each([
    [2, keys.cloak2],
    [4, keys.cloak4],
    [5, keys.cloak5],
  ] as const)(
    'the Cloak of Resistance +%i: a description record, a resistance bonus of its number on saves, as the checked +1 and +3 records (Core Rulebook p. 507)',
    async (bonus, key) => {
      const row = await curated(key, 'description');
      expectDrafted(row);
      const modifiers = [
        { target: 'saves', bonusType: 'resistance', value: bonus },
      ];
      expect(row.outputs).toEqual(asOutputs(modifiers));
      expect(entryOf(key).modifiers).toEqual(modifiers);
    },
  );

  it('the cloaks +1 and +3 keep their checked records', async () => {
    for (const [bonus, key] of [
      [1, keys.cloak1],
      [3, keys.cloak3],
    ] as const) {
      const row = await curated(key, 'description');
      expect(row.status).toBe('checked');
      expect(row.outputs).toEqual([
        {
          kind: 'modifier',
          target: 'saves',
          bonusType: 'resistance',
          value: bonus,
        },
      ]);
    }
  });

  it('the grey Robe of the Archmagi: +4 resistance on saves and +2 enhancement on caster level against spell resistance, each worn by an arcane spellcaster, and its armor bonus as the import emits it (Core Rulebook p. 527)', async () => {
    const arcane = { local: 'worn by an arcane spellcaster' };
    const description = await curated(keys.greyRobe, 'description');
    expectDrafted(description);
    expect(description.outputs).toEqual([
      {
        kind: 'modifier',
        target: 'saves',
        bonusType: 'resistance',
        value: 4,
        condition: { situation: arcane },
      },
      {
        kind: 'note',
        text: "Only an arcane spellcaster can fully realize this potent magic item's powers once the robe is donned.",
      },
      {
        kind: 'note',
        text: 'If a white robe is donned by an evil character, she immediately gains three permanent negative levels. The same is true with respect to a black robe donned by a good character. An evil or good character who puts on a gray robe, or a neutral character who dons either a white or black robe, gains two permanent negative levels. These negative levels remain as long as the garment is worn and cannot be overcome in any way (including through restoration spells). Negative levels are immediately removed if the robe is removed from the wearer.',
      },
    ]);
    const note = await curated(keys.greyRobe, 'note', 'cl');
    expectDrafted(note);
    expect(note.outputs).toEqual([
      {
        kind: 'modifier',
        target: 'casterLevel',
        bonusType: 'enhancement',
        value: 2,
        condition: {
          situation: {
            local:
              'on caster level checks made to overcome spell resistance, worn by an arcane spellcaster',
          },
        },
      },
    ]);
    // Foundry's untyped "aac" +5 stays as the import emits it: its
    // replacement is not this slice's.
    expect(entryOf(keys.greyRobe).modifiers).toEqual([
      { target: 'ac.armor', bonusType: 'untyped', value: 5 },
      {
        target: 'casterLevel',
        bonusType: 'enhancement',
        value: 2,
        condition: {
          situation: {
            local:
              'on caster level checks made to overcome spell resistance, worn by an arcane spellcaster',
          },
        },
      },
      {
        target: 'saves',
        bonusType: 'resistance',
        value: 4,
        condition: { situation: arcane },
      },
    ]);
  });
});

describe('the Aasimar’s Daylight', () => {
  it('a drafted per-day record, 1 use a day under the row’s Foundry tag, which the row leaves to its name; the import emits it on the entry (Bestiary p. 7)', async () => {
    const { record } = await pinnedRecord(keys.aasimarDaylight);
    // The row sets no tag: the system derives it from the name.
    expect(record.name).toBe('Spell-Like Ability (Aasimar)');
    expect(record.system).not.toHaveProperty('tag');
    const found = (reviewedCuration.ruleValues ?? []).filter(
      (row) => row.externalKey === keys.aasimarDaylight,
    );
    expect(found).toHaveLength(1);
    const [row] = found;
    expect(row?.status).toBe('drafted');
    expect(row).not.toHaveProperty('reviewedBy');
    const daily = {
      kind: 'dailyMaximum',
      key: 'spelllikeAbilityAasimar',
      amount: 1,
      unit: 'uses',
    };
    expect(row?.outputs).toEqual([
      {
        kind: 'ruleValue',
        ruleValue: {
          key: 'spelllikeAbilityAasimar',
          kind: 'dailyMaximum',
          amount: 1,
          unit: 'uses',
        },
      },
    ]);
    const entry = entryOf(keys.aasimarDaylight);
    expect(row?.descriptionSha256).toBe(sha(entry.description ?? ''));
    expect(entry.ruleValues).toEqual([daily]);
  });
});
