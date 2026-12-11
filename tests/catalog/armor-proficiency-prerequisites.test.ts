// @vitest-environment node
// party-importer-gaps (PRD #251): a feat's prerequisite that links one of
// Foundry's armor proficiency feats resolves to the record's name, "Armor
// Proficiency, Light", "Armor Proficiency, Medium" or "Armor Proficiency,
// Heavy" (packs/feats/armor-proficiency-*.yaml), which the importer read as a
// feat clause: only the feat's own row met it, so a Bard, whom the class
// makes proficient with light armor (PRD coreRulebook/classes/bard.html:404),
// was warned that Arcane Armor Training (CRB p. 118, the pinned body:
// "Prerequisites: Light Armor Proficiency, caster level 3rd") was not met. The importer now reads those names as the
// proficiency OR the feat: the class's proficiency meets the clause, and so
// does the feat, whose own armor proficiency does not import. Every record
// is the pinned one, from the shared store.
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { mapEntry, type PreviewEntry } from '../../scripts/catalog/map';
import {
  upstreamRecord,
  type LoadedRecord,
} from '../../scripts/catalog/records';
import {
  abilityKeys,
  abilityTargets,
  calculateCharacterSheet,
  type CharacterSheetCatalogEntry,
  type SheetEntry,
} from '../../src/lib/character-sheet';
import { readPinned } from './pinned-sources';

const pinned = {
  arcaneArmorTraining: 'feats/arcane-armor-training.3v85ul6tGGBZbtBg.yaml',
  arcaneArmorMastery: 'feats/arcane-armor-mastery.aUYSiYrtVHkgfHD6.yaml',
  light: 'feats/armor-proficiency-light.FszchlqR39lnNduC.yaml',
  medium: 'feats/armor-proficiency-medium.qQCgBVieojhmMuHL.yaml',
  heavy: 'feats/armor-proficiency-heavy.3MqcLuZfUJB8xMby.yaml',
  shield: 'feats/shield-proficiency.WZj7zDvuelEoeXWX.yaml',
  towerShield: 'feats/tower-shield-proficiency.PxwM4Uf4mcYs3Auq.yaml',
  bard: 'classes/bard.6GjOjO6r3R06fLwE.yaml',
  wizard: 'classes/wizard.0c4lYDywj6bQ0i8r.yaml',
  fighter: 'classes/fighter.WLqBCT5DqmGAx8Wd.yaml',
} as const;
type Name = keyof typeof pinned;
const keyOf = (name: Name) =>
  `pf1/${/\.([A-Za-z0-9]{16})\.yaml$/.exec(pinned[name])?.[1]}`;
const loaded = Object.fromEntries(
  await Promise.all(
    (Object.entries(pinned) as [Name, string][]).map(async ([name, file]) => {
      const path = `packs/${file}`;
      const record = upstreamRecord.parse(parse(await readPinned('pf1', path)));
      const source: LoadedRecord = {
        repo: 'pf1',
        pack: file.split('/')[0] ?? '',
        path,
        record,
      };
      return [name, source] as const;
    }),
  ),
) as Record<Name, LoadedRecord>;
const lookup = new Map(
  Object.values(loaded).map((source) => [`pf1/${source.record._id}`, source]),
);

function imported(name: Name, source = loaded[name]): PreviewEntry {
  return mapEntry({
    source,
    kind: name in { bard: 1, wizard: 1, fighter: 1 } ? 'class' : 'feat',
    lookup,
    resolveKey: (key) => (lookup.has(key) ? key : undefined),
    spellClassTags: new Set(),
  });
}

const proficiencyOrFeat = (
  category: 'light' | 'medium' | 'heavy',
  feat: Name,
) => ({
  anyOf: [
    { kind: 'proficiency', proficiency: { category } },
    { kind: 'feat', feat: keyOf(feat) },
  ],
});

describe('the pinned records', () => {
  it('name the three armor proficiency feats as Foundry does, and the shield feats as the name map already reads them', () => {
    expect(
      (['light', 'medium', 'heavy', 'shield', 'towerShield'] as const).map(
        (name) => loaded[name].record.name,
      ),
    ).toEqual([
      'Armor Proficiency, Light',
      'Armor Proficiency, Medium',
      'Armor Proficiency, Heavy',
      'Shield Proficiency',
      'Tower Shield Proficiency',
    ]);
  });
});

describe('the importer', () => {
  it('reads Arcane Armor Training’s linked Light Armor Proficiency as light armor proficiency or the feat (CRB p. 118)', () => {
    expect(imported('arcaneArmorTraining').prerequisites).toEqual([
      proficiencyOrFeat('light', 'light'),
      { kind: 'casterLevel', casterLevel: 3 },
    ]);
  });

  it('reads Arcane Armor Mastery’s and Armor Proficiency, Heavy’s linked Medium Armor Proficiency as medium armor proficiency or the feat (CRB p. 118)', () => {
    expect(imported('arcaneArmorMastery').prerequisites).toEqual([
      { kind: 'feat', feat: keyOf('arcaneArmorTraining') },
      proficiencyOrFeat('medium', 'medium'),
      { kind: 'casterLevel', casterLevel: 7 },
    ]);
    // "Light Armor Proficiency" is plain text there: the category, as before.
    expect(imported('heavy').prerequisites).toEqual([
      { kind: 'proficiency', proficiency: { category: 'light' } },
      proficiencyOrFeat('medium', 'medium'),
    ]);
  });

  it('reads a link to Armor Proficiency, Heavy as heavy armor proficiency or the feat (no pinned feat links it: a target that does)', () => {
    const target = {
      ...loaded.arcaneArmorTraining,
      record: {
        ...loaded.arcaneArmorTraining.record,
        _id: 'HeavyLinkTarget',
        system: {
          description: {
            value:
              '<p><strong>Prerequisites</strong>: @UUID[Compendium.pf1.feats.Item.3MqcLuZfUJB8xMby]{Heavy Armor Proficiency}.</p>',
          },
        },
      },
    };
    expect(imported('arcaneArmorTraining', target).prerequisites).toEqual([
      proficiencyOrFeat('heavy', 'heavy'),
    ]);
  });

  it('reads the shield feats’ links as their proficiency categories, as before: the pinned Tower Shield Proficiency’s linked Shield Proficiency is a shield clause, and a link to Tower Shield Proficiency a towerShield one', () => {
    expect(imported('towerShield').prerequisites).toEqual([
      { kind: 'proficiency', proficiency: { category: 'shield' } },
    ]);
    expect(
      imported(
        'arcaneArmorTraining',
        linking(
          '@UUID[Compendium.pf1.feats.Item.PxwM4Uf4mcYs3Auq]{Tower Shield Proficiency}.',
        ),
      ).prerequisites,
    ).toEqual([
      { kind: 'proficiency', proficiency: { category: 'towerShield' } },
    ]);
  });
});

/** A feat whose prerequisite line is `line`, its links to the pinned feats. */
function linking(line: string): LoadedRecord {
  return {
    ...loaded.arcaneArmorTraining,
    record: {
      ...loaded.arcaneArmorTraining.record,
      _id: 'LinkingTarget',
      system: {
        description: {
          value: `<p><strong>Prerequisites</strong>: ${line}</p>`,
        },
      },
    },
  };
}

// Only a clause that is the link alone is read as the proficiency or the feat.
// Every pinned prerequisite that links an armor or shield proficiency feat has
// that form (nine); a link followed by a book citation, or one alternative of
// an "or" clause, keeps the feat-only reading the importer gave before, so a
// Character proficient by class is warned unless another alternative of the
// "or" clause is met. Widening them is the queued item
// `linked-proficiency-clause-forms`; these cases pin today's reading until
// then.
describe('the forms the importer does not widen (linked-proficiency-clause-forms)', () => {
  it('a link followed by a book citation reads as the feat alone', () => {
    // queued: linked-proficiency-clause-forms
    expect(
      imported(
        'arcaneArmorTraining',
        linking(
          '@UUID[Compendium.pf1.feats.Item.FszchlqR39lnNduC]{Light Armor Proficiency} (Core Rulebook 118), caster level 3rd.',
        ),
      ).prerequisites,
    ).toEqual([
      { kind: 'feat', feat: keyOf('light') },
      { kind: 'casterLevel', casterLevel: 3 },
    ]);
  });

  it('a link as one alternative of an or clause reads as the feat or the other alternative', () => {
    // queued: linked-proficiency-clause-forms
    expect(
      imported(
        'arcaneArmorTraining',
        linking(
          '@UUID[Compendium.pf1.feats.Item.FszchlqR39lnNduC]{Light Armor Proficiency} or Dexterity 13, caster level 3rd.',
        ),
      ).prerequisites,
    ).toEqual([
      {
        anyOf: [
          { kind: 'feat', feat: keyOf('light') },
          { kind: 'ability', ability: 'dexterity', min: 13 },
        ],
      },
      { kind: 'casterLevel', casterLevel: 3 },
    ]);
  });
});

const toCatalog = (entry: PreviewEntry): CharacterSheetCatalogEntry =>
  ({
    _id: entry.externalKey,
    ruleIdentity: entry.externalKey,
    name: entry.name,
    modifiers: entry.modifiers,
    detail: entry.detail,
    ...(entry.prerequisites ? { prerequisites: entry.prerequisites } : {}),
    ...(entry.proficiencies ? { proficiencies: entry.proficiencies } : {}),
  }) as CharacterSheetCatalogEntry;

/**
 * Whether the feat's armor proficiency clause is met now, on a Character of
 * three levels of the class holding the feat and the given other feats.
 */
function clauseMet(
  className: 'bard' | 'wizard' | 'fighter',
  feat: 'arcaneArmorTraining' | 'arcaneArmorMastery' | 'heavy',
  others: readonly Name[] = [],
) {
  const featRow = (name: Name, order: number): SheetEntry => ({
    _id: `${name}-row`,
    catalogEntryId: keyOf(name),
    kind: 'feat',
    active: true,
    gainedAtClassLevel: `${className}-1`,
    choiceOrder: order,
    state: { kind: 'feat', slot: 'general' },
  });
  const sheet = calculateCharacterSheet({
    characterKind: 'pc',
    entries: [
      {
        _id: 'base-row',
        kind: 'base',
        active: true,
        catalogEntryId: 'base',
        state: { kind: 'base' },
      },
      ...[1, 2, 3].map(
        (position): SheetEntry => ({
          _id: `${className}-${position}`,
          kind: 'classLevel',
          active: true,
          state: {
            kind: 'classLevel',
            classEntryId: keyOf(className),
            position,
            hpGained: 6,
          },
        }),
      ),
      ...others.map((name, index) => featRow(name, index)),
      featRow(feat, others.length),
    ],
    catalogEntries: [
      {
        _id: 'base',
        ruleIdentity: 'base',
        modifiers: abilityKeys.map((key) => ({
          target: abilityTargets[key],
          bonusType: 'base',
          value: 10,
        })),
      },
      ...(Object.keys(pinned) as Name[]).map((name) =>
        toCatalog(imported(name)),
      ),
    ] as CharacterSheetCatalogEntry[],
  });
  return sheet.prerequisites
    .filter(
      ({ entryId, clause, view }) =>
        entryId === `${feat}-row` && view === 'current' && 'anyOf' in clause,
    )
    .map(({ met }) => met);
}

describe('the sheet', () => {
  // PRD coreRulebook/classes/bard.html:404: "Bards are also proficient with
  // light armor and shields (except tower shields)."
  it('a Bard 3 meets Arcane Armor Training’s Light Armor Proficiency by the class', () => {
    expect(clauseMet('bard', 'arcaneArmorTraining')).toEqual([true]);
  });

  // PRD coreRulebook/classes/wizard.html:381: "... but not with any type of
  // armor or shield."
  it('a Wizard 3 without the proficiency is still warned', () => {
    expect(clauseMet('wizard', 'arcaneArmorTraining')).toEqual([false]);
  });

  it('a Wizard 3 with the Armor Proficiency, Light feat meets it, as before', () => {
    expect(clauseMet('wizard', 'arcaneArmorTraining', ['light'])).toEqual([
      true,
    ]);
  });

  // PRD coreRulebook/classes/fighter.html:379: "all armor (heavy, light, and
  // medium)"; bard.html:404: the Bard has light armor only.
  it('Medium Armor Proficiency: a Fighter 3 meets it by the class, a Bard 3 does not, a Bard 3 with the Armor Proficiency, Medium feat does', () => {
    expect(clauseMet('fighter', 'heavy')).toEqual([true]);
    expect(clauseMet('bard', 'heavy')).toEqual([false]);
    expect(clauseMet('bard', 'heavy', ['medium'])).toEqual([true]);
  });
});
