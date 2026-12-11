// pbl-released-companions (PRD #251): a historical capture, first written by
// ep-orch/mvp-20261023/pbl-released-companions/generate-tables.mts at the base
// (0a3d18d6) from the five batches' committed previews and the release gate.
// Those previews are retired, so the generator cannot run again: do not
// regenerate (it would put back the old preview rows). Committed test data
// for released-companions.test.ts, never read from a store file or the
// import at test time.
//
// Maintained by hand since: a row a later change to the import alters (a
// curation record, a reviewed mapping rule) is edited to equal what the
// import now emits, with a comment above it naming the change and its book
// and page, and the expectation worked from that record or rule, never
// copied from the test's output. Such rows: Unarmed Strike
// `pf1/1sU57tRb1My6XZMC` (weapon-no-body), Endurance `pf1/ehqx8txNRGMaNOPt`
// and Weapon Focus `pf1/n250dFlbykAIAg5Z` (feat-data-gaps).
//
// - `ruleRows`: for each of the 276 keys the unit file's two imports emit that a batch
//   preview held (entries or closure), the map its kind is emitted in and
//   its rule-bearing fields as the preview held them (no name: a case that
//   looks a row up by name checks it there): `detail`
//   without its incidental fields, and each Situational Note without its
//   text;
// - `gateRows`: for each of the 233 batch keys, the class the release's gate gives
//   it on the released import (`releasedGate`, released-companion-gate.ts)
//   and, for a held or omitted row, its missing notices, whole, the named
//   hold its reason gives, if any, and the keys an omission depends on; each
//   equal to what the gate gives on the complete whole-store artifact of the
//   same keys;
// - the field lists: every field of the entry schema, of a Situational Note
//   and of each listed detail kind's schema, rule-bearing (in the table) or
//   incidental
//   (the decision file's list: identity, sources, tags, feat types,
//   description and Note text, prerequisite text; and what the importer did
//   not map, `unsupported`, which a case that reads it asserts itself).

/** An imported entry's or resource's rule-bearing fields, as a table holds them. */
export type RuleRow = {
  /** The map the importer emits it in. */
  map: 'entries' | 'resources';
  detail: Readonly<Record<string, unknown>>;
  modifiers: readonly unknown[];
  situationalNotes?: readonly Readonly<Record<string, unknown>>[];
  sourceKey?: string;
  prerequisites?: readonly unknown[];
  grantsSlots?: readonly unknown[];
  countsAsRaces?: unknown;
  proficiencies?: readonly unknown[];
  ruleValues?: readonly unknown[];
  stacksWithItself?: true;
};

/**
 * The gate's class for a batch key and what of its reason is carried: for a
 * held or omitted row its missing notices, whole; for a held row the named
 * hold its reason gives, if any; for an omission the keys it depends on.
 */
export type GateRow =
  | {
      kind: 'admitted' | 'failed';
      missingNotices?: never;
      hold?: never;
      dependsOn?: never;
    }
  | {
      kind: 'held';
      missingNotices: readonly string[];
      hold?: string;
      dependsOn?: never;
    }
  | {
      kind: 'omitted';
      missingNotices: readonly string[];
      dependsOn: readonly [string, ...string[]];
      hold?: never;
    };

export const ruleBearingFields = [
  'detail',
  'modifiers',
  'situationalNotes',
  'sourceKey',
  'prerequisites',
  'grantsSlots',
  'countsAsRaces',
  'proficiencies',
  'ruleValues',
  'stacksWithItself',
] as const;

export const incidentalFields = [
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

export const ruleBearingNoteFields = [
  'target',
  'situation',
  'condition',
] as const;

export const incidentalNoteFields = ['text'] as const;

export const ruleBearingDetailFields: Readonly<
  Record<string, readonly string[]>
> = {
  itemAbility: [
    'kind',
    'appliesTo',
    'bonusEquivalent',
    'doublesThreat',
    'weaponDamageTypes',
    'choice',
    'foeEnhancement',
    'damageDice',
  ],
  item: [
    'kind',
    'consumable',
    'price',
    'weight',
    'ammunition',
    'baseItemKey',
    'weapon',
    'armor',
    'magic',
  ],
  companionFeature: ['kind', 'tag', 'associations'],
  companion: ['kind', 'abilities', 'size', 'creatureTypes'],
  feat: ['kind', 'repeatable', 'additionalTraits'],
  spell: [
    'kind',
    'school',
    'subschools',
    'descriptors',
    'levels',
    'grantedLevels',
  ],
};

export const incidentalDetailFields: Readonly<
  Record<string, readonly string[]>
> = {
  itemAbility: [],
  item: [],
  companionFeature: [],
  companion: [],
  feat: ['featTypes'],
  spell: [],
};

export const ruleRows: Readonly<Record<string, RuleRow>> = {
  'pf1-content/0RRzAISUevCLqcrZ': {
    detail: { kind: 'itemAbility', appliesTo: 'shield', bonusEquivalent: 2 },
    modifiers: [],
    situationalNotes: [
      {},
      {},
      {},
      {},
      {},
      { target: 'attack' },
      { target: 'ac' },
      {},
      {},
    ],
    map: 'entries',
  },
  'pf1-content/0VOzNrORXJjHEEHe': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'melee',
      bonusEquivalent: 1,
      weaponDamageTypes: ['bludgeoning', 'slashing'],
    },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }],
    map: 'entries',
  },
  'pf1-content/0sY03JuSvzQcMHja': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'melee',
      bonusEquivalent: 1,
      weaponDamageTypes: ['bludgeoning'],
    },
    modifiers: [],
    situationalNotes: [{ target: 'damage' }],
    map: 'entries',
  },
  'pf1-content/0wTHpOq0DwKVzpdr': {
    detail: { kind: 'itemAbility', appliesTo: 'ranged', bonusEquivalent: 4 },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/17dPLHjA3j6BKfIH': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 5 },
    modifiers: [],
    situationalNotes: [{}, {}, { target: 'damage' }, {}, { target: 'ac' }, {}],
    map: 'entries',
  },
  'pf1-content/18qjMjleexi1wO7R': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'weapon',
      bonusEquivalent: 2,
      damageDice: [
        { on: 'hit', dice: '1d6', damageType: 'acid' },
        { on: 'crit', dice: '1d10', damageType: 'acid' },
      ],
    },
    modifiers: [],
    situationalNotes: [{}, { target: 'damage' }],
    map: 'entries',
  },
  'pf1-content/1TO09L6Wa8VasAVe': {
    detail: { kind: 'itemAbility', appliesTo: 'ranged', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }, {}, {}],
    map: 'entries',
  },
  'pf1-content/1ZKtmktEk4za36nm': {
    detail: { kind: 'itemAbility', appliesTo: 'shield', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{ target: 'skill.swm' }, {}],
    map: 'entries',
  },
  'pf1-content/1ywyc84me8yK0Bau': {
    detail: { kind: 'itemAbility', appliesTo: 'shield', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/1z9eTs6uxIAjoQHC': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [
      {
        target: 'saves',
        bonusType: 'untyped',
        value: 4,
        condition: {
          situation: {
            local:
              'against landslides, avalanches, tunnel collapses, and similar effects',
          },
        },
      },
    ],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/28McsVsX40Cyt0qN': {
    detail: { kind: 'itemAbility', appliesTo: 'shield', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, {}],
    map: 'entries',
  },
  'pf1-content/28mZaOq3CfDqL9O4': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 2 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/2vmaLzoKk7Ri4Lkl': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [{ target: 'skill.esc', bonusType: 'competence', value: 15 }],
    map: 'entries',
  },
  'pf1-content/3Vz0BnUvfPxl0g6q': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'armorOrShield',
      bonusEquivalent: 0,
    },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/3lGeXAtaPAMM1QYP': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 4 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/3mtia22foEU8CA8y': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/3pGnFgpDimSEwHhs': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'armorOrShield',
      bonusEquivalent: 5,
    },
    modifiers: [],
    situationalNotes: [{}],
    map: 'entries',
  },
  'pf1-content/44AmrK1t4uDywex6': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'armorOrShield',
      bonusEquivalent: 0,
    },
    modifiers: [],
    situationalNotes: [{}],
    map: 'entries',
  },
  'pf1-content/47R7dzs488PktZ0N': {
    detail: { kind: 'itemAbility', appliesTo: 'ranged', bonusEquivalent: 2 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/4FpsrdOdZN2Guv6H': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [{ target: 'skill.ste', bonusType: 'competence', value: 15 }],
    map: 'entries',
  },
  'pf1-content/4OyCfYX4wp02wesU': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'armorOrShield',
      bonusEquivalent: 0,
    },
    modifiers: [],
    situationalNotes: [{}],
    map: 'entries',
  },
  'pf1-content/4XqrcCdeUcqQSqKp': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 3 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/5BDDxVM0QS9zJMkR': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{ target: 'damage' }, { target: 'damage' }, {}],
    map: 'entries',
  },
  'pf1-content/5RwAF7SPxLZSkU9I': {
    detail: { kind: 'itemAbility', appliesTo: 'weapon', bonusEquivalent: 1 },
    modifiers: [
      {
        target: 'skill.blf',
        bonusType: 'insight',
        value: 4,
        condition: {
          situation: {
            local:
              "to conceal the weapon from members of other religions, while an adherent of the weapon's deity",
          },
        },
      },
      {
        target: 'skill.dis',
        bonusType: 'insight',
        value: 4,
        condition: {
          situation: {
            local:
              "to conceal the weapon from members of other religions, while an adherent of the weapon's deity",
          },
        },
      },
      {
        target: 'skill.slt',
        bonusType: 'insight',
        value: 4,
        condition: {
          situation: {
            local:
              "to conceal the weapon from members of other religions, while an adherent of the weapon's deity",
          },
        },
      },
    ],
    situationalNotes: [{}, {}, { target: 'attack' }, {}, {}],
    map: 'entries',
  },
  'pf1-content/5ZfByFMfpQ2xsJsE': {
    detail: { kind: 'itemAbility', appliesTo: 'shield', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }, {}, { target: 'cmb' }, {}],
    map: 'entries',
  },
  'pf1-content/5t22SvLyN9ou1TlC': {
    detail: { kind: 'itemAbility', appliesTo: 'ranged', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}, { target: 'attack' }, {}],
    map: 'entries',
  },
  'pf1-content/5wxzZrLbI7VXiGgN': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/5yzou4GrccvAA3sb': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/6jpkHSPYLaGhgOw6': {
    detail: { kind: 'itemAbility', appliesTo: 'weapon', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, { target: 'attack' }, { target: 'damage' }, {}, {}],
    map: 'entries',
  },
  'pf1-content/6moCHpaNcqmJbQSs': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'weapon',
      bonusEquivalent: 1,
      damageDice: [
        {
          on: 'hit',
          dice: '1d6',
          damageType: 'untyped',
          situation: {
            local:
              'against a creature the wielder has tracked with Survival in the past day',
          },
        },
      ],
    },
    modifiers: [
      {
        target: 'skill.sur',
        bonusType: 'enhancement',
        value: { formula: '@item.enhancement' },
        condition: {
          situation: {
            local: 'to track a creature the weapon has damaged in the past day',
          },
        },
      },
    ],
    map: 'entries',
  },
  'pf1-content/6tQ7vviaExYHUJAe': {
    detail: { kind: 'itemAbility', appliesTo: 'ranged', bonusEquivalent: 2 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/6vSSaXW9jhdn976n': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'armorOrShield',
      bonusEquivalent: 0,
    },
    modifiers: [
      {
        target: 'saves',
        bonusType: 'resistance',
        value: 3,
        condition: { situation: 'poison' },
      },
    ],
    map: 'entries',
  },
  'pf1-content/73KsLBovvqUtczcP': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/78XqKvmqNkAImdK0': {
    detail: { kind: 'itemAbility', appliesTo: 'weapon', bonusEquivalent: 2 },
    modifiers: [
      {
        target: 'saves',
        bonusType: 'morale',
        value: 2,
        condition: {
          situation: {
            local: "against spells from the weapon's opposed school of magic",
          },
        },
      },
      { target: 'skill.dip', bonusType: 'untyped', value: -2 },
      {
        target: 'attack',
        bonusType: 'untyped',
        value: -5,
        condition: {
          situation: { local: 'while carrying two runeforged weapons' },
        },
      },
      {
        target: 'save.will',
        bonusType: 'untyped',
        value: -5,
        condition: {
          situation: { local: 'while carrying two runeforged weapons' },
        },
      },
      {
        target: 'skills',
        bonusType: 'untyped',
        value: -5,
        condition: {
          situation: { local: 'while carrying two runeforged weapons' },
        },
      },
      {
        target: 'init',
        bonusType: 'insight',
        value: 2,
        condition: {
          situation: {
            local:
              'while sinful or virtuous with the same type of sin or virtue as the weapon',
          },
        },
      },
      {
        target: 'ac',
        bonusType: 'dodge',
        value: 1,
        condition: {
          situation: {
            local:
              'while sinful or virtuous with the same type of sin or virtue as the weapon',
          },
        },
      },
    ],
    situationalNotes: [
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
      {},
    ],
    map: 'entries',
  },
  'pf1-content/7RZHBGxdecIbAqbz': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 3 },
    modifiers: [
      {
        target: 'attack',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: { local: 'on unarmed attack rolls (not natural weapons)' },
        },
      },
      {
        target: 'damage',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: { local: 'on unarmed damage rolls (not natural weapons)' },
        },
      },
      {
        target: 'cmb',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local: 'on unarmed combat maneuver checks made to grapple',
          },
        },
      },
    ],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/7YygZ0xtPXaE3WUz': {
    detail: { kind: 'itemAbility', appliesTo: 'ranged', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/7fHKRzJYYwizpUMo': {
    detail: { kind: 'itemAbility', appliesTo: 'ranged', bonusEquivalent: 0 },
    modifiers: [
      {
        target: 'skill.ste',
        bonusType: 'competence',
        value: 15,
        condition: {
          situation: {
            local: 'to remain hidden after sniping with the weapon',
          },
        },
      },
    ],
    map: 'entries',
  },
  'pf1-content/88ERXWXRioVhUKWK': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/8VA336eJRW3B8GhW': {
    detail: { kind: 'itemAbility', appliesTo: 'shield', bonusEquivalent: 4 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/8XFHtmGIuSTSGsS1': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'armor',
      bonusEquivalent: 1,
      choice: 'creatureType',
    },
    modifiers: [],
    situationalNotes: [{ target: 'ac' }, {}],
    map: 'entries',
  },
  'pf1-content/8eEuMLcS3IX2WkI7': {
    detail: { kind: 'itemAbility', appliesTo: 'ranged', bonusEquivalent: 2 },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/90I0SDekCD84WpH6': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{}, {}],
    map: 'entries',
  },
  'pf1-content/93qmS50ukqnnzrAL': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'melee',
      bonusEquivalent: 1,
      weaponDamageTypes: ['piercing'],
    },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/9CcdDASLZSOQm5Y3': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }, {}],
    map: 'entries',
  },
  'pf1-content/9LhCuuEOtw3z0ZkL': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'melee',
      bonusEquivalent: 1,
      weaponDamageTypes: ['piercing', 'slashing'],
    },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }, {}, {}],
    map: 'entries',
  },
  'pf1-content/9bXtjuH2QvRblIkH': {
    detail: { kind: 'itemAbility', appliesTo: 'weapon', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/9eJlwjX0CSpGSSNI': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 3 },
    modifiers: [],
    situationalNotes: [{}, {}],
    map: 'entries',
  },
  'pf1-content/9fivEFrDK7Cmq1AC': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/9hXZpZlWsV5ejf4e': {
    detail: { kind: 'itemAbility', appliesTo: 'weapon', bonusEquivalent: 2 },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/9yJWvdUkS0fVUG84': {
    detail: { kind: 'itemAbility', appliesTo: 'ranged', bonusEquivalent: 2 },
    modifiers: [],
    situationalNotes: [{}, {}],
    map: 'entries',
  },
  'pf1-content/A8j4ZpDkqgl8e2yb': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 2 },
    modifiers: [{ target: 'save.will', bonusType: 'resistance', value: 2 }],
    situationalNotes: [{ target: 'save.will' }, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/ACzoYPDdehPgL2Fk': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [{ target: 'skill.esc', bonusType: 'competence', value: 10 }],
    map: 'entries',
  },
  'pf1-content/AbviDKQpdEJkzRH3': {
    detail: { kind: 'itemAbility', appliesTo: 'shield', bonusEquivalent: 1 },
    modifiers: [
      {
        target: 'ac',
        bonusType: 'deflection',
        value: 1,
        condition: { situation: { local: 'against ranged weapons' } },
      },
    ],
    situationalNotes: [{}, {}, {}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/B2KAHgk7GdtzAU5R': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'armorOrShield',
      bonusEquivalent: 0,
    },
    modifiers: [],
    situationalNotes: [{}, {}],
    map: 'entries',
  },
  'pf1-content/B93hPhBUnXDXKNBt': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/Bd0lZDCWLWjgEJzv': {
    detail: { kind: 'itemAbility', appliesTo: 'ranged', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/BiquORGSwwA0ZzMK': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/Bpy6935X1nKbZ2pS': {
    detail: { kind: 'itemAbility', appliesTo: 'shield', bonusEquivalent: 2 },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/BvL8j0FzVJuGJrjZ': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [{ target: 'skill.swm', bonusType: 'competence', value: 15 }],
    map: 'entries',
  },
  'pf1-content/C1QoYqp2W4lIoWJs': {
    detail: { kind: 'itemAbility', appliesTo: 'shield', bonusEquivalent: 1 },
    modifiers: [
      {
        target: 'attack',
        bonusType: 'enhancement',
        value: 1,
        condition: { weapon: '$self' },
      },
      {
        target: 'damage',
        bonusType: 'enhancement',
        value: 1,
        condition: { weapon: '$self' },
      },
    ],
    situationalNotes: [{}],
    sourceKey: 'bashing',
    map: 'entries',
  },
  'pf1-content/C5npQL4wTJI5x2Ts': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 1 },
    modifiers: [
      {
        target: 'cmb',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local:
              "to disarm or sunder a challenged foe's weapon (cavalier wielder)",
          },
        },
      },
      {
        target: 'cmd',
        bonusType: 'untyped',
        value: 4,
        condition: {
          situation: {
            local:
              'against disarm and sunder attempts from a challenged foe (cavalier wielder)',
          },
        },
      },
    ],
    situationalNotes: [{ target: 'damage' }],
    map: 'entries',
  },
  'pf1-content/C6AUebRJctWVhZI4': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{ target: 'skill.ste' }, { target: 'skill.ste' }],
    map: 'entries',
  },
  'pf1-content/CLpsUU5y1nKMJOqH': {
    detail: { kind: 'itemAbility', appliesTo: 'weapon', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/CM8GyE1jGgZG196v': {
    detail: { kind: 'itemAbility', appliesTo: 'shield', bonusEquivalent: 2 },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/Cnr3KLmajjgLo22f': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{}, {}],
    map: 'entries',
  },
  'pf1-content/CooESOIAcPJ1Q5s6': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 2 },
    modifiers: [],
    situationalNotes: [{}, { target: 'damage' }, { target: 'cmb' }],
    map: 'entries',
  },
  'pf1-content/D15nrpSqMUZMb076': {
    detail: { kind: 'itemAbility', appliesTo: 'weapon', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, { target: 'saves' }, {}],
    map: 'entries',
  },
  'pf1-content/DAlEgkoi3Ar16Sbs': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 5 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/DR161atTx3xeLuR3': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 3 },
    modifiers: [
      {
        target: 'cmb',
        bonusType: 'enhancement',
        value: 2,
        condition: { situation: 'reposition' },
      },
    ],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/DaZMtTHcqd5colrz': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/DkboXHWEmWAKrS1O': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [
      {
        target: 'skill.blf',
        bonusType: 'competence',
        value: 2,
        condition: { situation: { local: 'during violent conflict' } },
      },
      {
        target: 'skill.int',
        bonusType: 'competence',
        value: 2,
        condition: { situation: { local: 'during violent conflict' } },
      },
    ],
    situationalNotes: [{ target: 'attack' }],
    map: 'entries',
  },
  'pf1-content/E5jfgma2vpopfrkr': {
    detail: { kind: 'itemAbility', appliesTo: 'weapon', bonusEquivalent: 3 },
    modifiers: [],
    sourceKey: 'haste',
    map: 'entries',
  },
  'pf1-content/EPlL3UMiOp0ayBU4': {
    detail: { kind: 'itemAbility', appliesTo: 'weapon', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/ESa4zBfizx2LWPGx': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'armorOrShield',
      bonusEquivalent: 1,
    },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/EbMvtdTfBOUGczcy': {
    detail: { kind: 'itemAbility', appliesTo: 'ranged', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/EbYg8o7SI2E7Dwcm': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 1 },
    modifiers: [
      {
        target: 'saves',
        bonusType: 'competence',
        value: 2,
        condition: {
          situation: { local: 'against acid- and earth-based effects' },
        },
      },
    ],
    situationalNotes: [{}, { target: 'damage' }, { target: 'saves' }],
    map: 'entries',
  },
  'pf1-content/EgBFCQmcAkuF2Xmq': {
    detail: { kind: 'itemAbility', appliesTo: 'weapon', bonusEquivalent: 2 },
    modifiers: [],
    situationalNotes: [{}, {}],
    map: 'entries',
  },
  'pf1-content/EiB85MCGNZYd1uQG': {
    detail: { kind: 'itemAbility', appliesTo: 'ranged', bonusEquivalent: 4 },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/ErHgYTMtC7fVFUTN': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/FEykXTn6oR0PWKn2': {
    detail: { kind: 'itemAbility', appliesTo: 'shield', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, {}],
    map: 'entries',
  },
  'pf1-content/FsOY4SRWAqWVf6WB': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'melee',
      bonusEquivalent: 1,
      damageDice: [{ on: 'hit', dice: '2d6', damageType: 'nonlethal' }],
    },
    modifiers: [],
    situationalNotes: [{}, {}],
    map: 'entries',
  },
  'pf1-content/GT0akONArUpmFmPy': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [
      { target: 'skill.dev' },
      {},
      {},
      { target: 'skill.dev' },
      {},
      {},
    ],
    map: 'entries',
  },
  'pf1-content/GWEmWfngvQvEqjkY': {
    detail: { kind: 'itemAbility', appliesTo: 'ranged', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{}, { target: 'damage' }, {}],
    map: 'entries',
  },
  'pf1-content/GeB93KLI83vfW64j': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [
      { target: 'saves', situation: 'fear' },
      { target: 'saves', situation: 'fear' },
    ],
    map: 'entries',
  },
  'pf1-content/GelmnVEp62GQJRiK': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [
      {
        target: 'cmb',
        bonusType: 'enhancement',
        value: 2,
        condition: {
          situation: {
            local:
              'while active, to disarm, grapple, reposition, steal or trip using a natural weapon or unarmed strike',
          },
        },
      },
    ],
    situationalNotes: [{}, {}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/GsUGX1vNeH8t0bls': {
    detail: { kind: 'itemAbility', appliesTo: 'ranged', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/HdND5N1lvTdJPZhT': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'armorOrShield',
      bonusEquivalent: 2,
    },
    modifiers: [],
    situationalNotes: [{}, {}],
    map: 'entries',
  },
  'pf1-content/HnjpvtpaVj6KSX9N': {
    detail: { kind: 'itemAbility', appliesTo: 'weapon', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{}, {}],
    map: 'entries',
  },
  'pf1-content/HpBIIDCEuBanx6OI': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 2 },
    modifiers: [],
    situationalNotes: [{}, { target: 'attack' }, {}],
    map: 'entries',
  },
  'pf1-content/I2hjMefCiSOzrj3D': {
    detail: {
      kind: 'itemAbility',
      appliesTo: 'melee',
      bonusEquivalent: 5,
      weaponDamageTypes: ['slashing'],
    },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/IG36xYuXJzzvobjM': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 0 },
    modifiers: [{ target: 'skill.acr', bonusType: 'competence', value: 5 }],
    situationalNotes: [{ target: 'skill.acr' }],
    map: 'entries',
  },
  'pf1-content/Ib74ZPp13bNo6K38': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 1 },
    modifiers: [
      {
        target: 'cmb',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local:
              "on the steal combat maneuver check a sticky weapon's critical hit allows",
          },
        },
      },
    ],
    situationalNotes: [{}, {}, { target: 'cmb' }],
    map: 'entries',
  },
  'pf1-content/IfHEHbLRBFpC85Dp': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 2 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, { target: 'cmb' }, {}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/Ii2yw8yoj7FFtOJj': {
    detail: { kind: 'itemAbility', appliesTo: 'melee', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/IiBaJz4vhmuKk6y4': {
    detail: { kind: 'itemAbility', appliesTo: 'weapon', bonusEquivalent: 0 },
    modifiers: [],
    situationalNotes: [{}, {}, {}],
    map: 'entries',
  },
  'pf1-content/ImsFX0ll29kkrRlH': {
    detail: { kind: 'itemAbility', appliesTo: 'weapon', bonusEquivalent: 1 },
    modifiers: [],
    situationalNotes: [{ target: 'skill.blf' }, {}],
    map: 'entries',
  },
  'pf1-content/ItkNjxs4dChOdyzd': {
    detail: { kind: 'itemAbility', appliesTo: 'armor', bonusEquivalent: 5 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}, {}],
    map: 'entries',
  },
  'pf1-content/JEMOQ1rWJuPjYE3Y': {
    detail: { kind: 'itemAbility', appliesTo: 'shield', bonusEquivalent: 2 },
    modifiers: [],
    situationalNotes: [{}, {}, {}, {}, {}, {}, {}],
    map: 'entries',
  },
  // Released with no weapon body: the sheet's built-in unarmed strike is its
  // weapon (weapon-no-body).
  'pf1/1sU57tRb1My6XZMC': {
    detail: { kind: 'item', consumable: false, price: 0, weight: 0 },
    modifiers: [],
    situationalNotes: [{ target: 'damage' }, { target: 'attack' }],
    map: 'entries',
  },
  'pf1/3xwmfkQBA3R0Cozz': {
    detail: {
      kind: 'item',
      consumable: false,
      price: 0,
      weight: 0,
      weapon: {
        baseTypes: ['Gore'],
        groups: ['natural'],
        proficiency: 'always',
        handedness: 'light',
        dice: '1d6',
        damageTypes: ['piercing'],
        threat: 20,
        mult: 2,
        finesse: false,
        thrown: false,
      },
    },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }],
    map: 'entries',
  },
  'pf1/5gG3V7rB4Q7LoBFT': {
    detail: {
      kind: 'item',
      consumable: false,
      price: 0,
      weight: 0,
      weapon: {
        baseTypes: ['Tentacle'],
        groups: ['natural'],
        proficiency: 'always',
        handedness: 'light',
        dice: '1d4',
        damageTypes: ['bludgeoning'],
        threat: 20,
        mult: 2,
        finesse: false,
        thrown: false,
      },
    },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }],
    map: 'entries',
  },
  'pf1/GrbQIXcmp5VXxYA7': {
    detail: {
      kind: 'item',
      consumable: false,
      price: 0,
      weight: 0,
      weapon: {
        baseTypes: ['Slam'],
        groups: ['natural'],
        proficiency: 'always',
        handedness: 'light',
        dice: '1d4',
        damageTypes: ['bludgeoning'],
        threat: 20,
        mult: 2,
        finesse: false,
        thrown: false,
      },
    },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }],
    map: 'entries',
  },
  'pf1/MZnbCVzqpvPsMvfT': {
    detail: {
      kind: 'item',
      consumable: false,
      price: 0,
      weight: 0,
      weapon: {
        baseTypes: ['Claw'],
        groups: ['natural'],
        proficiency: 'always',
        handedness: 'light',
        dice: '1d4',
        damageTypes: ['bludgeoning', 'slashing'],
        threat: 20,
        mult: 2,
        finesse: false,
        thrown: false,
      },
    },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }, { target: 'damage' }],
    map: 'entries',
  },
  'pf1/PfmCJRQ9qOgwcUxb': {
    detail: {
      kind: 'item',
      consumable: false,
      price: 0,
      weight: 0,
      weapon: {
        baseTypes: ['Talon'],
        groups: ['natural'],
        proficiency: 'always',
        handedness: 'light',
        dice: '1d4',
        damageTypes: ['slashing'],
        threat: 20,
        mult: 2,
        finesse: false,
        thrown: false,
      },
    },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }],
    map: 'entries',
  },
  'pf1/Q1cY8r0Pvb66pMG0': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'skill.sen',
        bonusType: 'untyped',
        value: { formula: '2 + 2 * min(1, floor(@skillRanks.sen / 10))' },
      },
      {
        target: 'skill.per',
        bonusType: 'untyped',
        value: { formula: '2 + 2 * min(1, floor(@skillRanks.per / 10))' },
      },
    ],
    situationalNotes: [{}],
    map: 'entries',
  },
  'pf1/cuOCNj2vlx0Q1X3J': {
    detail: {
      kind: 'item',
      consumable: false,
      price: 0,
      weight: 0,
      weapon: {
        baseTypes: ['Sting'],
        groups: ['natural'],
        proficiency: 'always',
        handedness: 'light',
        dice: '1d4',
        damageTypes: ['piercing'],
        threat: 20,
        mult: 2,
        finesse: false,
        thrown: false,
      },
    },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }],
    map: 'entries',
  },
  'pf1/g66w32kdup1f43bp': {
    detail: {
      kind: 'spell',
      levels: {
        arcanist: 4,
        bard: 3,
        cleric: 5,
        druid: 4,
        hunter: 4,
        medium: 3,
        mesmerist: 3,
        occultist: 4,
        oracle: 5,
        psychic: 4,
        shaman: 4,
        skald: 3,
        sorcerer: 4,
        spiritualist: 5,
        warpriest: 5,
        witch: 4,
        wizard: 4,
      },
      grantedLevels: {},
      school: 'div',
      subschools: ['scrying'],
      descriptors: [],
    },
    modifiers: [],
    map: 'entries',
  },
  'pf1/h9ogVoyFP7qMBJhg': {
    detail: {
      kind: 'item',
      consumable: false,
      price: 0,
      weight: 0,
      weapon: {
        baseTypes: ['Wing'],
        groups: ['natural'],
        proficiency: 'always',
        handedness: 'light',
        dice: '1d4',
        damageTypes: ['bludgeoning'],
        threat: 20,
        mult: 2,
        finesse: false,
        thrown: false,
      },
    },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }],
    map: 'entries',
  },
  'pf1/iMix2jm1eh8V6cCN': {
    detail: {
      kind: 'item',
      consumable: false,
      price: 0,
      weight: 0,
      weapon: {
        baseTypes: ['Pincers'],
        groups: ['natural'],
        proficiency: 'always',
        handedness: 'light',
        dice: '1d6',
        damageTypes: ['bludgeoning'],
        threat: 20,
        mult: 2,
        finesse: false,
        thrown: false,
      },
    },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }],
    map: 'entries',
  },
  'pf1/ogIJ8XWiWFlJIF6S': {
    detail: {
      kind: 'item',
      consumable: false,
      price: 0,
      weight: 0,
      weapon: {
        baseTypes: ['Tail Slap'],
        groups: ['natural'],
        proficiency: 'always',
        handedness: 'light',
        dice: '1d6',
        damageTypes: ['bludgeoning'],
        threat: 20,
        mult: 2,
        finesse: false,
        thrown: false,
      },
    },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }],
    map: 'entries',
  },
  'pf1/pX3qRL8U1wfBcH80': {
    detail: {
      kind: 'item',
      consumable: false,
      price: 0,
      weight: 0,
      weapon: {
        baseTypes: ['Hoof'],
        groups: ['natural'],
        proficiency: 'always',
        handedness: 'light',
        dice: '1d4',
        damageTypes: ['bludgeoning'],
        threat: 20,
        mult: 2,
        finesse: false,
        thrown: false,
      },
    },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }],
    map: 'entries',
  },
  'pf1/qP52Vv8OelEql6Oq': {
    detail: {
      kind: 'item',
      consumable: false,
      price: 0,
      weight: 0,
      weapon: {
        baseTypes: [],
        groups: [],
        proficiency: 'natural',
        handedness: 'light',
        dice: null,
        damageTypes: ['untyped'],
        threat: 20,
        mult: 2,
        finesse: false,
        thrown: false,
      },
    },
    modifiers: [],
    situationalNotes: [
      { target: 'attack' },
      { target: 'attack' },
      { target: 'damage' },
      { target: 'damage' },
      {},
      {},
    ],
    map: 'entries',
  },
  'pf1/szjeStouwI3F3WdP': {
    detail: {
      kind: 'item',
      consumable: false,
      price: 0,
      weight: 0,
      weapon: {
        baseTypes: ['Bite'],
        groups: ['natural'],
        proficiency: 'always',
        handedness: 'light',
        dice: '1d6',
        damageTypes: ['piercing', 'bludgeoning', 'slashing'],
        threat: 20,
        mult: 2,
        finesse: false,
        thrown: false,
      },
    },
    modifiers: [],
    situationalNotes: [{ target: 'attack' }, { target: 'damage' }],
    map: 'entries',
  },
  'pf1-content/5uKoaeTitZUnfnQ1': {
    detail: {
      kind: 'companionFeature',
      tag: '',
      associations: ['Animal Companion'],
    },
    modifiers: [
      {
        target: 'save.will',
        bonusType: 'morale',
        value: 4,
        condition: { situation: 'enchantment' },
      },
    ],
    map: 'resources',
  },
  'pf1-content/FLDY1YB8IHw4G4gV': {
    detail: {
      kind: 'companionFeature',
      tag: '',
      associations: ['Animal Companion'],
    },
    modifiers: [],
    situationalNotes: [{ target: 'save.ref' }],
    map: 'resources',
  },
  'pf1-content/HYLK9yCcU73xaVNS': {
    detail: {
      kind: 'companionFeature',
      tag: '',
      associations: ['Animal Companion'],
    },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1-content/I9aVgYTVbwwmdZYz': {
    detail: {
      kind: 'companionFeature',
      tag: '',
      associations: ['Animal Companion'],
    },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1-content/Jcth45jjTCvvGBUS': {
    detail: {
      kind: 'companionFeature',
      tag: '',
      associations: ['Animal Companion'],
    },
    modifiers: [],
    situationalNotes: [{ target: 'save.ref' }],
    map: 'resources',
  },
  'pf1-content/ZaBFpK3HT49DAUpE': {
    detail: {
      kind: 'companionFeature',
      tag: '',
      associations: ['Animal Companion'],
    },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1-content/fZ8uC8TAnvzYp9YQ': {
    detail: {
      kind: 'companionFeature',
      tag: '',
      associations: ['Animal Companion'],
    },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1-content/g6t6hQoc95ASlz7D': {
    detail: {
      kind: 'companionFeature',
      tag: '',
      associations: ['Animal Companion'],
    },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1-content/nWKp65a3AOFqJOs6': {
    detail: {
      kind: 'companionFeature',
      tag: '',
      associations: ['Animal Companion'],
    },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1-content/oczJR5oLDOOxV8mk': {
    detail: {
      kind: 'companionFeature',
      tag: 'animalCompanion',
      associations: [],
    },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1-content/rSxgmcPwAAmFL4r9': {
    detail: {
      kind: 'companionFeature',
      tag: '',
      associations: ['Animal Companion'],
    },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1-content/w8QhU9qZ4VXxO4Ij': {
    detail: {
      kind: 'companionFeature',
      tag: '',
      associations: ['Animal Companion'],
    },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1/B4tsrPOAtyEOmwAr': {
    detail: { kind: 'companionFeature', tag: '', associations: ['Familiar'] },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1/EbgtpUXqVup5iXeD': {
    detail: { kind: 'companionFeature', tag: 'familiar', associations: [] },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1/GgqfqGq8vopOdN32': {
    detail: { kind: 'companionFeature', tag: '', associations: ['Familiar'] },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1/OrbV3Q6U2BdnL8tR': {
    detail: { kind: 'companionFeature', tag: '', associations: ['Familiar'] },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1/XttM5JcGilkhdFCW': {
    detail: { kind: 'companionFeature', tag: '', associations: ['Familiar'] },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1/YtzidlXTKvVyiNcY': {
    detail: { kind: 'companionFeature', tag: '', associations: ['Familiar'] },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1/iYSmTvVIXZt2uMov': {
    detail: { kind: 'companionFeature', tag: '', associations: ['Familiar'] },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1/mUPO7LpDVJtOoP4W': {
    detail: { kind: 'companionFeature', tag: '', associations: ['Familiar'] },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1/ooxP3ifhV6kC0wTM': {
    detail: { kind: 'companionFeature', tag: '', associations: ['Familiar'] },
    modifiers: [],
    situationalNotes: [{ target: 'save.ref' }],
    map: 'resources',
  },
  'pf1/yNMQccEicirDocG7': {
    detail: { kind: 'companionFeature', tag: '', associations: ['Familiar'] },
    modifiers: [],
    situationalNotes: [{}],
    map: 'resources',
  },
  'pf1-content/1F0dlShIZp8SrIhJ': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      { feat: 'pf1/h9nHYLxXvIXBTmup', kind: 'feat' },
      { feat: 'pf1-content/RyVxVGbRmdwBgXCU', kind: 'feat' },
      { skillRanks: 'skill.per', min: 3, kind: 'skillRanks' },
      { skillRanks: 'skill.ste', min: 3, kind: 'skillRanks' },
      { unchecked: 'animal companion', kind: 'unchecked' },
    ],
    map: 'entries',
  },
  'pf1-content/O6bLhILylLxX0EPX': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      { kind: 'unchecked', unchecked: 'Animal companion or familiar' },
    ],
    map: 'entries',
  },
  'pf1-content/QrZnS8x7kNPoocJ0': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      { feat: 'pf1-content/T30vZ3jWRPmkwoRm', kind: 'feat' },
      { bab: 6, kind: 'bab' },
      { unchecked: 'animal companion', kind: 'unchecked' },
    ],
    map: 'entries',
  },
  'pf1-content/RQWKXq6vKsqGDJMK': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      { skillRanks: 'skill.blf', min: 1, kind: 'skillRanks' },
      { unchecked: 'animal companion', kind: 'unchecked' },
    ],
    map: 'entries',
  },
  'pf1-content/RyVxVGbRmdwBgXCU': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'skill.per',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: {
            local:
              'opposing Stealth checks other than pinpointing an invisible creature',
          },
        },
      },
      {
        target: 'skill.per',
        bonusType: 'untyped',
        value: 10,
        condition: {
          situation: {
            local: 'using Perception to pinpoint an invisible creature',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      { skillRanks: 'skill.per', min: 3, kind: 'skillRanks' },
      { skillRanks: 'skill.ste', min: 3, kind: 'skillRanks' },
      { unchecked: 'animal companion', kind: 'unchecked' },
    ],
    map: 'entries',
  },
  'pf1-content/T30vZ3jWRPmkwoRm': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      { bab: 1, kind: 'bab' },
      { unchecked: 'animal companion', kind: 'unchecked' },
    ],
    map: 'entries',
  },
  'pf1-content/XhsoIZjhnrDrsg8w': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [{ unchecked: 'Animal companion', kind: 'unchecked' }],
    map: 'entries',
  },
  'pf1-content/Z3UeOfVAM9syxe4D': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      { ability: 'charisma', min: 13, kind: 'ability' },
      { kind: 'unchecked', unchecked: 'must have or be an animal companion' },
    ],
    map: 'entries',
  },
  'pf1-content/g4dygpwC8Fk6l8fe': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      { unchecked: 'Animal companion', kind: 'unchecked' },
      { unchecked: 'devotion special ability', kind: 'unchecked' },
    ],
    map: 'entries',
  },
  'pf1-content/hNqrulLkwvifCykO': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      { feat: 'pf1-content/T30vZ3jWRPmkwoRm', kind: 'feat' },
      { bab: 3, kind: 'bab' },
      { unchecked: 'animal companion', kind: 'unchecked' },
      { unchecked: 'evasion', kind: 'unchecked' },
    ],
    map: 'entries',
  },
  'pf1-content/jqJMif3EA3f5CwK5': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [{ unchecked: 'Animal companion', kind: 'unchecked' }],
    map: 'entries',
  },
  'pf1-content/l4JNljLZfIr5QnVs': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      { feat: 'pf1/vWiTqHC4Y3Xn1Pme', kind: 'feat' },
      { bab: 3, kind: 'bab' },
      { unchecked: 'animal companion', kind: 'unchecked' },
    ],
    map: 'entries',
  },
  'pf1-content/mDwTQyjuSM0mhTu7': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      { unchecked: 'Animal companion', kind: 'unchecked' },
      {
        unchecked: 'master must have the chosen class feature',
        kind: 'unchecked',
      },
    ],
    map: 'entries',
  },
  'pf1-content/qD2lU6ciACn98LPI': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      { skillRanks: 'skill.int', min: 1, kind: 'skillRanks' },
      { unchecked: 'animal companion', kind: 'unchecked' },
    ],
    map: 'entries',
  },
  'pf1-content/wnRO71UYXPCsWlB7': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    prerequisites: [
      { ability: 'charisma', min: 13, kind: 'ability' },
      { ability: 'dexterity', min: 13, kind: 'ability' },
      { feat: 'pf1/JreaiTHdyWFNj3Tb', kind: 'feat' },
      { feat: 'pf1-content/Z3UeOfVAM9syxe4D', kind: 'feat' },
      { bab: 4, kind: 'bab' },
      { kind: 'unchecked', unchecked: 'must have or be an animal companion' },
    ],
    map: 'entries',
  },
  'pf1/0bZf3SDkvVOe2ujH': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [{ target: 'save.ref', bonusType: 'untyped', value: 2 }],
    map: 'entries',
  },
  'pf1/3MqcLuZfUJB8xMby': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    prerequisites: [
      { proficiency: { category: 'light' }, kind: 'proficiency' },
      {
        anyOf: [
          { kind: 'proficiency', proficiency: { category: 'medium' } },
          { feat: 'pf1/qQCgBVieojhmMuHL', kind: 'feat' },
        ],
      },
    ],
    map: 'entries',
  },
  'pf1/7zJTztNW7hdaqjKc': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    map: 'entries',
  },
  'pf1/8snLqsJN4LLL00Nq': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'hp',
        bonusType: 'untyped',
        value: { formula: 'max(3, @hitDice)' },
      },
    ],
    map: 'entries',
  },
  'pf1/FUW5mIXHNBBIQ1Sq': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'cmb',
        bonusType: 'untyped',
        value: { formula: '-1 - floor(@bab / 4)' },
        condition: { option: true },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      { ability: 'strength', min: 13, kind: 'ability' },
      { bab: 1, kind: 'bab' },
    ],
    map: 'entries',
  },
  'pf1/FszchlqR39lnNduC': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    map: 'entries',
  },
  'pf1/JreaiTHdyWFNj3Tb': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [{ target: 'ac', bonusType: 'dodge', value: 1 }],
    prerequisites: [{ ability: 'dexterity', min: 13, kind: 'ability' }],
    map: 'entries',
  },
  'pf1/O0e0UCim27GPKFuW': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}, {}],
    prerequisites: [{ feat: 'pf1/ehqx8txNRGMaNOPt', kind: 'feat' }],
    map: 'entries',
  },
  'pf1/O0jbkTJcIji9BNiF': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'skill.int',
        bonusType: 'untyped',
        value: { formula: '@ability.str.mod' },
      },
    ],
    map: 'entries',
  },
  'pf1/R7L4SlGRlnThqFrP': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'ac',
        bonusType: 'dodge',
        value: 4,
        condition: {
          situation: {
            local:
              'against attacks of opportunity caused by movement within or out of a threatened area',
          },
        },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      { ability: 'dexterity', min: 13, kind: 'ability' },
      { feat: 'pf1/JreaiTHdyWFNj3Tb', kind: 'feat' },
    ],
    map: 'entries',
  },
  'pf1/Uuiu3p982omhMEPj': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [{ target: 'init', bonusType: 'untyped', value: 4 }],
    map: 'entries',
  },
  'pf1/bXeW4kLCErPBFpNB': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'skill.acr',
        bonusType: 'untyped',
        value: 4,
        condition: { situation: { local: 'to jump after a running start' } },
      },
    ],
    situationalNotes: [{}],
    map: 'entries',
  },
  'pf1/dn2KgHFQRbuoNRx0': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'cmb',
        bonusType: 'untyped',
        value: 2,
        condition: { situation: 'bullRush' },
      },
      {
        target: 'cmd',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: { local: 'against a bull rush combat maneuver' },
        },
      },
    ],
    situationalNotes: [{ target: 'cmb', situation: 'bullRush' }],
    prerequisites: [
      { ability: 'strength', min: 13, kind: 'ability' },
      { feat: 'pf1/FUW5mIXHNBBIQ1Sq', kind: 'feat' },
      { bab: 1, kind: 'bab' },
    ],
    map: 'entries',
  },
  // Endurance's drafted curation record (feat-data-gaps, CRB p. 122): +4 on
  // the listed Swim checks and Fortitude saves, each in its own Situation, and
  // a Note for the Constitution checks and sleeping in armor.
  'pf1/ehqx8txNRGMaNOPt': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'skill.swm',
        bonusType: 'untyped',
        value: 4,
        condition: {
          situation: {
            local:
              'Swim checks made to resist nonlethal damage from exhaustion',
          },
        },
      },
      {
        target: 'save.fort',
        bonusType: 'untyped',
        value: 4,
        condition: {
          situation: {
            local:
              'Fortitude saves made to avoid nonlethal damage from hot or cold environments, or to resist damage from suffocation',
          },
        },
      },
    ],
    situationalNotes: [{}],
    map: 'entries',
  },
  'pf1/f5FPqAYWlKj3zCIY': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'skill.ste',
        bonusType: 'untyped',
        value: { formula: '2 + 2 * min(1, floor(@skillRanks.ste / 10))' },
      },
      {
        target: 'skill.esc',
        bonusType: 'untyped',
        value: { formula: '2 + 2 * min(1, floor(@skillRanks.esc / 10))' },
      },
    ],
    situationalNotes: [{}],
    map: 'entries',
  },
  'pf1/fVRnBIHR4Jq6btvm': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [{ target: 'save.fort', bonusType: 'untyped', value: 2 }],
    map: 'entries',
  },
  'pf1/go4xOiSUP8R1QJ5N': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'cmb',
        bonusType: 'untyped',
        value: 2,
        condition: { situation: 'overrun' },
      },
      {
        target: 'cmd',
        bonusType: 'untyped',
        value: 2,
        condition: {
          situation: { local: 'against a overrun combat maneuver' },
        },
      },
    ],
    situationalNotes: [{ target: 'cmb', situation: 'overrun' }, {}],
    prerequisites: [
      { ability: 'strength', min: 13, kind: 'ability' },
      { feat: 'pf1/FUW5mIXHNBBIQ1Sq', kind: 'feat' },
      { bab: 1, kind: 'bab' },
    ],
    map: 'entries',
  },
  'pf1/h9nHYLxXvIXBTmup': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [{}],
    map: 'entries',
  },
  'pf1/iAbIGhm7T2OK9Brt': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [{ target: 'save.will', bonusType: 'untyped', value: 2 }],
    map: 'entries',
  },
  'pf1/jCxcObXJfdDrx4WS': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'skill.acr',
        bonusType: 'untyped',
        value: { formula: '2 + 2 * min(1, floor(@skillRanks.acr / 10))' },
      },
      {
        target: 'skill.fly',
        bonusType: 'untyped',
        value: { formula: '2 + 2 * min(1, floor(@skillRanks.fly / 10))' },
      },
    ],
    situationalNotes: [{}],
    map: 'entries',
  },
  'pf1/lxDJhpqwtR3J4UXx': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'cmb',
        bonusType: 'untyped',
        value: { formula: '@ability.dex.mod - @ability.str.mod' },
        condition: {
          situation: { local: 'Small or larger (baseline CMB uses Strength)' },
        },
      },
    ],
    map: 'entries',
  },
  // Weapon Focus's drafted curation record (feat-data-gaps, CRB p. 136): +1
  // on attack rolls with the chosen weapon, and a Note for the Special line.
  'pf1/n250dFlbykAIAg5Z': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'attack',
        bonusType: 'untyped',
        value: 1,
        condition: { weapon: '$choice' },
      },
    ],
    situationalNotes: [{}],
    prerequisites: [
      {
        unchecked: 'Proficiency with selected weapon, base attack bonus +1',
        kind: 'unchecked',
      },
    ],
    map: 'entries',
  },
  'pf1/pmAO1Sni8xx71pLF': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    situationalNotes: [
      {
        target: 'attack',
        situation: { local: 'melee attack misses because of concealment' },
      },
      {
        target: 'ac',
        situation: { local: 'against an invisible melee attacker' },
      },
    ],
    map: 'entries',
  },
  'pf1/qQCgBVieojhmMuHL': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    prerequisites: [
      { proficiency: { category: 'light' }, kind: 'proficiency' },
    ],
    map: 'entries',
  },
  'pf1/rMR6ahXEfYqASE7D': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [
      {
        target: 'skill.clm',
        bonusType: 'untyped',
        value: { formula: '2 + 2 * min(1, floor(@skillRanks.clm / 10))' },
      },
      {
        target: 'skill.swm',
        bonusType: 'untyped',
        value: { formula: '2 + 2 * min(1, floor(@skillRanks.swm / 10))' },
      },
    ],
    situationalNotes: [{}],
    map: 'entries',
  },
  'pf1/ugQyUpqPBDsqLyra': {
    detail: { kind: 'feat', repeatable: 'unreviewed' },
    modifiers: [],
    prerequisites: [
      { ability: 'dexterity', min: 13, kind: 'ability' },
      { feat: 'pf1/JreaiTHdyWFNj3Tb', kind: 'feat' },
      { feat: 'pf1/R7L4SlGRlnThqFrP', kind: 'feat' },
      { bab: 4, kind: 'bab' },
    ],
    map: 'entries',
  },
  'pf1-content/05MMkjlN0ScXUTBu': {
    detail: {
      kind: 'companion',
      abilities: { cha: 8, con: 16, dex: 15, int: 5, str: 16, wis: 13 },
      size: 'lg',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/069F47e2x4CbT6s9': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 15, dex: 13, int: 2, str: 16, wis: 12 },
      size: 'lg',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/0HYMCNjMV5vWgMXP': {
    detail: {
      kind: 'companion',
      abilities: { cha: 3, con: 14, dex: 16, int: 1, str: 12, wis: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/0dheEWrsMf3PmJx7': {
    detail: {
      kind: 'companion',
      abilities: { cha: 5, con: 12, dex: 12, int: 2, str: 11, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/1RjcNzVhEXnqX49a': {
    detail: {
      kind: 'companion',
      abilities: { cha: 2, con: 15, dex: 13, int: 1, str: 13, wis: 8 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/1TKzaADXfegSnjhK': {
    detail: {
      kind: 'companion',
      abilities: { cha: 9, con: 14, dex: 12, int: 2, str: 13, wis: 13 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/1VW3mG5GKwwKbg3J': {
    detail: {
      kind: 'companion',
      abilities: { cha: 9, con: 14, dex: 15, int: 2, str: 13, wis: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/1sb1K1yZf4pRqmXd': {
    detail: {
      kind: 'companion',
      abilities: { cha: 5, con: 12, dex: 15, int: 2, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/2J0JEqZ5SpamzaMF': {
    detail: {
      kind: 'companion',
      abilities: { cha: 3, con: 13, int: 2, str: 14, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/2LtTEZAsntNmWmG8': {
    detail: {
      kind: 'companion',
      abilities: { cha: 5, con: 12, dex: 12, int: 2, str: 12, wis: 11 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/2s3csaWdDryve4qI': {
    detail: {
      kind: 'companion',
      abilities: { cha: 5, con: 12, dex: 15, int: 2, str: 12, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/2w6OtWKz2ADigas3': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, con: 12, dex: 11, int: 0, str: 12, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/3QD7b8CvfD8u4Ekr': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, dex: 19, int: 2, str: 11, wis: 14 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/3YP27rnin2SOm66N': {
    detail: {
      kind: 'companion',
      abilities: { cha: 9, dex: 17, int: 2, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/3gWiIT6wfp48VKQA': {
    detail: {
      kind: 'companion',
      abilities: { cha: 3, con: 15, int: 2, str: 14, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/3lDv7SOQ7qlh6QYc': {
    detail: {
      kind: 'companion',
      abilities: { cha: 17, con: 15, dex: 14, int: 2, str: 12, wis: 14 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/3ovmfxSd9xrbw1n5': {
    detail: {
      kind: 'companion',
      abilities: { cha: 2, con: 12, dex: 11, int: 0, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/3vvtBw96moHqfzSF': {
    detail: {
      kind: 'companion',
      abilities: { cha: 2, con: 13, dex: 17, int: 1, str: 15, wis: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/41GwMgim7Z5dwik3': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, con: 13, dex: 13, int: 2, str: 12, wis: 14 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/44iselcQOq2m9fSw': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 18, dex: 14, int: 1, str: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/46qq9zjnSn2r9rtG': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 13, dex: 17, int: 1, str: 14, wis: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/4kZeyWjKaREF00Nl': {
    detail: {
      kind: 'companion',
      abilities: { cha: 2, con: 13, dex: 15, int: 1, str: 6, wis: 13 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/6DXrq6NtqFWgvEyS': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 11, dex: 14, int: 2, str: 9, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/6FOxz8ngNQMwWrNl': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, con: 12, dex: 17, int: 2, str: 13, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/7b62oYvW4q9S4say': {
    detail: {
      kind: 'companion',
      abilities: { cha: 9, con: 14, dex: 15, int: 2, str: 15, wis: 12 },
      size: 'lg',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/7gLtm4v0aBs1WRnz': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 12, dex: 15, int: 2, str: 16, wis: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/8FdYkAhWuCcKGlvm': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, dex: 17, int: 2, str: 13, wis: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/8PqE9d5Ex8r409TY': {
    detail: {
      kind: 'companion',
      abilities: { cha: 4, con: 12, dex: 13, int: 2, str: 13, wis: 11 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/8ibKUci3hXAncNDy': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, con: 13, dex: 14, int: 2, str: 12, wis: 11 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/8k8IHdEIaFAHMdoN': {
    detail: {
      kind: 'companion',
      abilities: { cha: 2, con: 11, dex: 15, int: 1, str: 8, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/9gMnOdTPE6GA1DGi': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 15, dex: 15, int: 2, str: 13, wis: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/AEX2YcCfyaCtFR6u': {
    detail: {
      kind: 'companion',
      abilities: { cha: 12, dex: 21, int: 2, str: 9, wis: 14 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/AV2WOjlRix1lcC0l': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, con: 11, dex: 13, int: 2, wis: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/AW3VITgDDJPu69xQ': {
    detail: {
      kind: 'companion',
      abilities: { cha: 3, con: 15, dex: 15, int: 2, str: 18, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/AneYpTO9krD90Tml': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 14, dex: 17, int: 0, str: 12, wis: 13 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/BDBP9wCceNN8XZv2': {
    detail: {
      kind: 'companion',
      abilities: { con: 9, dex: 18, int: 2, str: 11, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/BFRZBcOQNN3hLe11': {
    detail: {
      kind: 'companion',
      abilities: { cha: 5, con: 14, dex: 17, int: 2, wis: 13 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/CMS1vnJdbhgPgUgv': {
    detail: {
      kind: 'companion',
      abilities: { cha: 5, con: 13, dex: 16, int: 1, str: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/CTRzv8eNNM7gNcYY': {
    detail: {
      kind: 'companion',
      abilities: { cha: 2, con: 17, int: 0, str: 9, wis: 11 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/CUtM5zW0uGUF5mpP': {
    detail: {
      kind: 'companion',
      abilities: { con: 13, dex: 15, int: 2, str: 13, wis: 14 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/CZZ7FCQJBdv4sFpJ': {
    detail: {
      kind: 'companion',
      abilities: { dex: 16, int: 2, str: 14, wis: 15 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/DEb1vX2JY5bX8yvK': {
    detail: {
      kind: 'companion',
      abilities: { cha: 11, con: 9, dex: 19, int: 2, str: 12, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/DSrlTqY0EQiv3hu7': {
    detail: {
      kind: 'companion',
      abilities: { con: 15, dex: 12, int: 0, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/E2bw3ELvajWCKEdD': {
    detail: {
      kind: 'companion',
      abilities: { cha: 2, dex: 17, int: 0 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/E5MCzjrco6oeRp53': {
    detail: {
      kind: 'companion',
      abilities: { cha: 8, con: 14, dex: 19, int: 2, wis: 15 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/EB6K8b6pSRQATVeT': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, con: 12, dex: 17, int: 2, str: 16, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/Ehk4a9KDNxdLbYbL': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 9, dex: 17, int: 2, str: 9, wis: 14 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/EkjLSPKMmKXDEHaD': {
    detail: {
      kind: 'companion',
      abilities: { cha: 5, con: 15, dex: 12, int: 2, str: 14, wis: 13 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/ElJkjjFsejLqqNtN': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, con: 14, dex: 15, int: 2, str: 12, wis: 15 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/FI9UVtPoURAgBs3d': {
    detail: {
      kind: 'companion',
      abilities: { cha: 1, con: 12, dex: 14, int: 0, str: 9 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/FWt7EW1Dop66HVTZ': {
    detail: {
      kind: 'companion',
      abilities: { cha: 2, con: 15, dex: 14, int: 1, str: 15, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/FXjKVbjntRyKsmoc': {
    detail: {
      kind: 'companion',
      abilities: { cha: 4, con: 12, dex: 13, int: 1, str: 14, wis: 11 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/FqphZO7YpW2wuooq': {
    detail: {
      kind: 'companion',
      abilities: { cha: 2, con: 13, dex: 15, int: 1, wis: 11 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/G32pvYtsCGQAtt8C': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, con: 12, dex: 13, int: 2, str: 15 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/G7RkYsCbqR9MSUsE': {
    detail: {
      kind: 'companion',
      abilities: { cha: 5, con: 14, dex: 17, int: 2, str: 12, wis: 15 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/GQyHeK5JOBalwUq5': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 12, dex: 17, int: 2, str: 13, wis: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/GfqFXxHpQeKWsbit': {
    detail: {
      kind: 'companion',
      abilities: { cha: 4, con: 12, dex: 16, int: 2, str: 14, wis: 11 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/GnpWIV4XttCn4qJn': {
    detail: {
      kind: 'companion',
      abilities: { cha: 5, con: 13, dex: 16, int: 2, str: 15, wis: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/Gtbb8GMqOg1vXSVT': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, con: 13, dex: 14, int: 2, str: 14, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/H89RKqvwE706ScsJ': {
    detail: {
      kind: 'companion',
      abilities: { cha: 9, con: 14, dex: 15, int: 1, str: 12, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/HzFvBqDs4PgBcqpx': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 11, dex: 15, int: 2, wis: 15 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/IV1vycYRSNG5wvzY': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 14, dex: 13, int: 2, str: 11, wis: 13 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/IWkgUDqf5E2RD6Tj': {
    detail: {
      kind: 'companion',
      abilities: { cha: 2, con: 15, dex: 14, int: 1, str: 15, wis: 14 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/IsmkeLEi17ScWiXz': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, con: 15, dex: 13, int: 2, wis: 14 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/K9EmqXKPBAo7WNxz': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 15, dex: 17, int: 2, str: 13, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/KdQcpfADC8Q7mboC': {
    detail: {
      kind: 'companion',
      abilities: { cha: 2, con: 13, dex: 13, int: 0, str: 9 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/KydnfsYxEQKqBhw3': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, con: 11, dex: 17, int: 0, str: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/L4MjkZqFkJK2tBr4': {
    detail: {
      kind: 'companion',
      abilities: { dex: 18, int: 2, wis: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/LJouU7rai472j5UQ': {
    detail: {
      kind: 'companion',
      abilities: { cha: 4, con: 15, dex: 12, int: 2, str: 13, wis: 13 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/LRClXkfV5fMK92gl': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 12, dex: 15, int: 2, wis: 14 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/LVceriwBjsnf9nUZ': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, con: 11, dex: 17, int: 2, wis: 14 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/LtCGEyj5KljAlws8': {
    detail: {
      kind: 'companion',
      abilities: { cha: 5, con: 14, dex: 17, int: 2, str: 12, wis: 15 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/MCTkRQkQsVtHJjVB': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, dex: 19, int: 2, str: 11, wis: 14 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/MU1xJ8o2XLMl7NVw': {
    detail: {
      kind: 'companion',
      abilities: { cha: 13, con: 11, dex: 18, int: 2, str: 11, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/NHhcLda2sprgVtfR': {
    detail: {
      kind: 'companion',
      abilities: { cha: 4, con: 12, dex: 16, int: 2, str: 14, wis: 11 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/NWkx3nCuPjrmfcS5': {
    detail: {
      kind: 'companion',
      abilities: { cha: 9, con: 12, dex: 17, int: 0, str: 13, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/NpQHNTIaJCIVyoPD': {
    detail: {
      kind: 'companion',
      abilities: { cha: 4, con: 12, dex: 12, int: 2, str: 14, wis: 11 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/NsnNWoj6lQ1LGlmt': {
    detail: {
      kind: 'companion',
      abilities: { cha: 8, con: 13, dex: 15, int: 2, str: 15, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/O7zwDUnK1fVhKY12': {
    detail: {
      kind: 'companion',
      abilities: { cha: 1, con: 13, dex: 8, int: 0, str: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/OKLgB7hF67dP6d91': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 16, dex: 13, int: 1, str: 15, wis: 9 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/ON3lPEFm1wHZ8GLN': {
    detail: {
      kind: 'companion',
      abilities: { cha: 2, con: 13, dex: 13, int: 0, str: 14, wis: 11 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/P0cf6hPXFis6JZLv': {
    detail: {
      kind: 'companion',
      abilities: { cha: 12, con: 15, dex: 12, int: 2, str: 9, wis: 13 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/POpc1a3pxVLn3IBJ': {
    detail: {
      kind: 'companion',
      abilities: { cha: 8, con: 11, dex: 16, int: 2, str: 11, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/PalYgqKfnMj9BgWc': {
    detail: {
      kind: 'companion',
      abilities: { cha: 2, con: 11, dex: 17, int: 0, str: 8 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/PttyY458QWaxiKSx': {
    detail: {
      kind: 'companion',
      abilities: { cha: 14, con: 17, dex: 17, int: 2, str: 11, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/Qbxc6ZZWJqEjJ0wd': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 13, dex: 15, int: 2, str: 15, wis: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/QyxfAqvDZyMeLER9': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, con: 15, dex: 15, int: 2, str: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/R410WuiWcnxbqEGQ': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 15, dex: 14, int: 2, str: 14, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/RbcTQsGSqeTxQDTm': {
    detail: {
      kind: 'companion',
      abilities: { cha: 2, con: 11, dex: 15, int: 2, str: 14, wis: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/SEy7YIN6ZDBIPfGt': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 13, dex: 15, int: 2, str: 15, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/TINRItIJpQteBvWH': {
    detail: {
      kind: 'companion',
      abilities: { dex: 16, int: 2, str: 14, wis: 15 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/TIpkHepscgu9gvgV': {
    detail: {
      kind: 'companion',
      abilities: { con: 11, dex: 14, int: 2, str: 13, wis: 13 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/TNMDxKWHItC9Qx90': {
    detail: {
      kind: 'companion',
      abilities: { cha: 5, con: 14, dex: 15, int: 2, str: 15, wis: 11 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/TWSLrJMZ0zECT4Zc': {
    detail: {
      kind: 'companion',
      abilities: { cha: 3, con: 14, dex: 17, int: 2, str: 12, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/Tlj7Lrd0R5ZpQfre': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 13, dex: 15, int: 2, str: 15, wis: 12 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/TvmWFfRnfjb9PMv7': {
    detail: {
      kind: 'companion',
      abilities: { cha: 9, con: 12, dex: 16, int: 2, str: 11, wis: 13 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/UEk45MdPdqnp514r': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 12, dex: 15, int: 2, str: 8, wis: 14 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/UEsdui4Y2hb0oALq': {
    detail: {
      kind: 'companion',
      abilities: { cha: 7, con: 14, dex: 13, int: 2, str: 13, wis: 14 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/V76jeMzJf3YlJSww': {
    detail: {
      kind: 'companion',
      abilities: { cha: 3, con: 13, dex: 11, int: 1, str: 12 },
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
  'pf1-content/VXdeJTyaJknQLalZ': {
    detail: {
      kind: 'companion',
      abilities: { cha: 6, con: 14, dex: 13, int: 1, wis: 13 },
      size: 'sm',
      creatureTypes: [],
    },
    modifiers: [],
    map: 'resources',
  },
};

export const gateRows: Readonly<Record<string, GateRow>> = {
  'pf1-content/0RRzAISUevCLqcrZ': { kind: 'admitted' },
  'pf1-content/0VOzNrORXJjHEEHe': { kind: 'admitted' },
  'pf1-content/0sY03JuSvzQcMHja': { kind: 'admitted' },
  'pf1-content/0wTHpOq0DwKVzpdr': { kind: 'admitted' },
  'pf1-content/17dPLHjA3j6BKfIH': { kind: 'admitted' },
  'pf1-content/18qjMjleexi1wO7R': { kind: 'admitted' },
  'pf1-content/1TO09L6Wa8VasAVe': { kind: 'admitted' },
  'pf1-content/1ZKtmktEk4za36nm': { kind: 'admitted' },
  'pf1-content/1ywyc84me8yK0Bau': { kind: 'admitted' },
  'pf1-content/1z9eTs6uxIAjoQHC': { kind: 'admitted' },
  'pf1-content/28McsVsX40Cyt0qN': { kind: 'admitted' },
  'pf1-content/28mZaOq3CfDqL9O4': { kind: 'admitted' },
  'pf1-content/2vmaLzoKk7Ri4Lkl': { kind: 'admitted' },
  'pf1-content/3Vz0BnUvfPxl0g6q': { kind: 'admitted' },
  'pf1-content/3lGeXAtaPAMM1QYP': { kind: 'admitted' },
  'pf1-content/3mtia22foEU8CA8y': { kind: 'admitted' },
  'pf1-content/3pGnFgpDimSEwHhs': { kind: 'admitted' },
  'pf1-content/44AmrK1t4uDywex6': { kind: 'admitted' },
  'pf1-content/47R7dzs488PktZ0N': { kind: 'admitted' },
  'pf1-content/4FpsrdOdZN2Guv6H': { kind: 'admitted' },
  'pf1-content/4OyCfYX4wp02wesU': { kind: 'admitted' },
  'pf1-content/4XqrcCdeUcqQSqKp': { kind: 'admitted' },
  'pf1-content/5BDDxVM0QS9zJMkR': {
    kind: 'held',
    missingNotices: ['PZO90100'],
  },
  'pf1-content/5RwAF7SPxLZSkU9I': { kind: 'admitted' },
  'pf1-content/5ZfByFMfpQ2xsJsE': { kind: 'admitted' },
  'pf1-content/5t22SvLyN9ou1TlC': { kind: 'admitted' },
  'pf1-content/5wxzZrLbI7VXiGgN': { kind: 'admitted' },
  'pf1-content/5yzou4GrccvAA3sb': { kind: 'admitted' },
  'pf1-content/6jpkHSPYLaGhgOw6': { kind: 'admitted' },
  'pf1-content/6moCHpaNcqmJbQSs': { kind: 'admitted' },
  'pf1-content/6tQ7vviaExYHUJAe': { kind: 'admitted' },
  'pf1-content/6vSSaXW9jhdn976n': { kind: 'admitted' },
  'pf1-content/73KsLBovvqUtczcP': { kind: 'admitted' },
  'pf1-content/78XqKvmqNkAImdK0': { kind: 'held', missingNotices: ['PZO1002'] },
  'pf1-content/7RZHBGxdecIbAqbz': {
    kind: 'held',
    missingNotices: [],
    hold: 'pf-special-qualities-501-applies-to-7RZHBGxdecIbAqbz',
  },
  'pf1-content/7YygZ0xtPXaE3WUz': { kind: 'admitted' },
  'pf1-content/7fHKRzJYYwizpUMo': { kind: 'admitted' },
  'pf1-content/88ERXWXRioVhUKWK': { kind: 'admitted' },
  'pf1-content/8VA336eJRW3B8GhW': { kind: 'admitted' },
  'pf1-content/8XFHtmGIuSTSGsS1': {
    kind: 'held',
    missingNotices: [],
    hold: 'pf-special-qualities-501-applies-to-8XFHtmGIuSTSGsS1',
  },
  'pf1-content/8eEuMLcS3IX2WkI7': { kind: 'admitted' },
  'pf1-content/90I0SDekCD84WpH6': { kind: 'admitted' },
  'pf1-content/93qmS50ukqnnzrAL': { kind: 'admitted' },
  'pf1-content/9CcdDASLZSOQm5Y3': { kind: 'admitted' },
  'pf1-content/9LhCuuEOtw3z0ZkL': { kind: 'admitted' },
  'pf1-content/9bXtjuH2QvRblIkH': { kind: 'admitted' },
  'pf1-content/9eJlwjX0CSpGSSNI': { kind: 'admitted' },
  'pf1-content/9fivEFrDK7Cmq1AC': { kind: 'admitted' },
  'pf1-content/9hXZpZlWsV5ejf4e': { kind: 'admitted' },
  'pf1-content/9yJWvdUkS0fVUG84': { kind: 'admitted' },
  'pf1-content/A8j4ZpDkqgl8e2yb': { kind: 'admitted' },
  'pf1-content/ACzoYPDdehPgL2Fk': { kind: 'admitted' },
  'pf1-content/AbviDKQpdEJkzRH3': { kind: 'admitted' },
  'pf1-content/B2KAHgk7GdtzAU5R': { kind: 'admitted' },
  'pf1-content/B93hPhBUnXDXKNBt': { kind: 'admitted' },
  'pf1-content/Bd0lZDCWLWjgEJzv': { kind: 'admitted' },
  'pf1-content/BiquORGSwwA0ZzMK': { kind: 'admitted' },
  'pf1-content/Bpy6935X1nKbZ2pS': { kind: 'admitted' },
  'pf1-content/BvL8j0FzVJuGJrjZ': { kind: 'admitted' },
  'pf1-content/C1QoYqp2W4lIoWJs': { kind: 'admitted' },
  'pf1-content/C5npQL4wTJI5x2Ts': { kind: 'admitted' },
  'pf1-content/C6AUebRJctWVhZI4': { kind: 'admitted' },
  'pf1-content/CLpsUU5y1nKMJOqH': { kind: 'admitted' },
  'pf1-content/CM8GyE1jGgZG196v': { kind: 'admitted' },
  'pf1-content/Cnr3KLmajjgLo22f': { kind: 'admitted' },
  'pf1-content/CooESOIAcPJ1Q5s6': { kind: 'admitted' },
  'pf1-content/D15nrpSqMUZMb076': { kind: 'admitted' },
  'pf1-content/DAlEgkoi3Ar16Sbs': { kind: 'admitted' },
  'pf1-content/DR161atTx3xeLuR3': { kind: 'admitted' },
  'pf1-content/DaZMtTHcqd5colrz': { kind: 'admitted' },
  'pf1-content/DkboXHWEmWAKrS1O': { kind: 'admitted' },
  'pf1-content/E5jfgma2vpopfrkr': { kind: 'admitted' },
  'pf1-content/EPlL3UMiOp0ayBU4': { kind: 'admitted' },
  'pf1-content/ESa4zBfizx2LWPGx': { kind: 'admitted' },
  'pf1-content/EbMvtdTfBOUGczcy': { kind: 'admitted' },
  'pf1-content/EbYg8o7SI2E7Dwcm': { kind: 'admitted' },
  'pf1-content/EgBFCQmcAkuF2Xmq': { kind: 'admitted' },
  'pf1-content/EiB85MCGNZYd1uQG': { kind: 'admitted' },
  'pf1-content/ErHgYTMtC7fVFUTN': { kind: 'admitted' },
  'pf1-content/FEykXTn6oR0PWKn2': { kind: 'admitted' },
  'pf1-content/FsOY4SRWAqWVf6WB': { kind: 'admitted' },
  'pf1-content/GT0akONArUpmFmPy': { kind: 'admitted' },
  'pf1-content/GWEmWfngvQvEqjkY': { kind: 'admitted' },
  'pf1-content/GeB93KLI83vfW64j': { kind: 'admitted' },
  'pf1-content/GelmnVEp62GQJRiK': { kind: 'admitted' },
  'pf1-content/GsUGX1vNeH8t0bls': { kind: 'admitted' },
  'pf1-content/HdND5N1lvTdJPZhT': { kind: 'admitted' },
  'pf1-content/HnjpvtpaVj6KSX9N': { kind: 'admitted' },
  'pf1-content/HpBIIDCEuBanx6OI': { kind: 'admitted' },
  'pf1-content/I2hjMefCiSOzrj3D': { kind: 'admitted' },
  'pf1-content/IG36xYuXJzzvobjM': { kind: 'admitted' },
  'pf1-content/Ib74ZPp13bNo6K38': { kind: 'admitted' },
  'pf1-content/IfHEHbLRBFpC85Dp': { kind: 'admitted' },
  'pf1-content/Ii2yw8yoj7FFtOJj': { kind: 'admitted' },
  'pf1-content/IiBaJz4vhmuKk6y4': { kind: 'admitted' },
  'pf1-content/ImsFX0ll29kkrRlH': { kind: 'admitted' },
  'pf1-content/ItkNjxs4dChOdyzd': { kind: 'admitted' },
  'pf1-content/JEMOQ1rWJuPjYE3Y': { kind: 'admitted' },
  'pf1/B4tsrPOAtyEOmwAr': { kind: 'admitted' },
  'pf1/EbgtpUXqVup5iXeD': { kind: 'admitted' },
  'pf1/GgqfqGq8vopOdN32': { kind: 'admitted' },
  'pf1/OrbV3Q6U2BdnL8tR': { kind: 'admitted' },
  'pf1/XttM5JcGilkhdFCW': { kind: 'admitted' },
  'pf1/YtzidlXTKvVyiNcY': { kind: 'admitted' },
  'pf1/iYSmTvVIXZt2uMov': { kind: 'admitted' },
  'pf1/mUPO7LpDVJtOoP4W': { kind: 'admitted' },
  'pf1/ooxP3ifhV6kC0wTM': { kind: 'admitted' },
  'pf1/yNMQccEicirDocG7': { kind: 'admitted' },
  'pf1/1sU57tRb1My6XZMC': { kind: 'admitted' },
  'pf1/3xwmfkQBA3R0Cozz': { kind: 'held', missingNotices: [] },
  'pf1/5gG3V7rB4Q7LoBFT': { kind: 'held', missingNotices: [] },
  'pf1/GrbQIXcmp5VXxYA7': { kind: 'held', missingNotices: [] },
  'pf1/MZnbCVzqpvPsMvfT': { kind: 'held', missingNotices: [] },
  'pf1/PfmCJRQ9qOgwcUxb': { kind: 'held', missingNotices: [] },
  'pf1/cuOCNj2vlx0Q1X3J': { kind: 'held', missingNotices: [] },
  'pf1/h9ogVoyFP7qMBJhg': { kind: 'held', missingNotices: [] },
  'pf1/iMix2jm1eh8V6cCN': { kind: 'held', missingNotices: [] },
  'pf1/ogIJ8XWiWFlJIF6S': { kind: 'held', missingNotices: [] },
  'pf1/pX3qRL8U1wfBcH80': { kind: 'held', missingNotices: [] },
  'pf1/qP52Vv8OelEql6Oq': { kind: 'failed' },
  'pf1/szjeStouwI3F3WdP': { kind: 'held', missingNotices: [] },
  'pf1-content/5uKoaeTitZUnfnQ1': { kind: 'admitted' },
  'pf1-content/FLDY1YB8IHw4G4gV': {
    kind: 'held',
    missingNotices: [],
    hold: 'pf-companion-features-507-improved-evasion-level',
  },
  'pf1-content/HYLK9yCcU73xaVNS': { kind: 'admitted' },
  'pf1-content/I9aVgYTVbwwmdZYz': { kind: 'admitted' },
  'pf1-content/Jcth45jjTCvvGBUS': { kind: 'admitted' },
  'pf1-content/ZaBFpK3HT49DAUpE': { kind: 'admitted' },
  'pf1-content/fZ8uC8TAnvzYp9YQ': { kind: 'failed' },
  'pf1-content/g6t6hQoc95ASlz7D': { kind: 'admitted' },
  'pf1-content/nWKp65a3AOFqJOs6': { kind: 'admitted' },
  'pf1-content/oczJR5oLDOOxV8mk': {
    kind: 'held',
    missingNotices: [],
    hold: 'pf-companion-features-507-improved-evasion-level',
  },
  'pf1-content/rSxgmcPwAAmFL4r9': { kind: 'admitted' },
  'pf1-content/w8QhU9qZ4VXxO4Ij': { kind: 'failed' },
  'pf1-content/05MMkjlN0ScXUTBu': { kind: 'admitted' },
  'pf1-content/069F47e2x4CbT6s9': { kind: 'admitted' },
  'pf1-content/0HYMCNjMV5vWgMXP': { kind: 'admitted' },
  'pf1-content/0dheEWrsMf3PmJx7': { kind: 'admitted' },
  'pf1-content/1RjcNzVhEXnqX49a': { kind: 'admitted' },
  'pf1-content/1TKzaADXfegSnjhK': { kind: 'admitted' },
  'pf1-content/1VW3mG5GKwwKbg3J': { kind: 'held', missingNotices: [] },
  'pf1-content/1sb1K1yZf4pRqmXd': { kind: 'admitted' },
  'pf1-content/2J0JEqZ5SpamzaMF': { kind: 'held', missingNotices: [] },
  'pf1-content/2LtTEZAsntNmWmG8': { kind: 'held', missingNotices: [] },
  'pf1-content/2s3csaWdDryve4qI': { kind: 'admitted' },
  'pf1-content/2w6OtWKz2ADigas3': { kind: 'admitted' },
  'pf1-content/3QD7b8CvfD8u4Ekr': { kind: 'admitted' },
  'pf1-content/3YP27rnin2SOm66N': { kind: 'admitted' },
  'pf1-content/3gWiIT6wfp48VKQA': { kind: 'admitted' },
  'pf1-content/3lDv7SOQ7qlh6QYc': { kind: 'held', missingNotices: [] },
  'pf1-content/3ovmfxSd9xrbw1n5': { kind: 'admitted' },
  'pf1-content/3vvtBw96moHqfzSF': { kind: 'admitted' },
  'pf1-content/41GwMgim7Z5dwik3': { kind: 'held', missingNotices: [] },
  'pf1-content/44iselcQOq2m9fSw': { kind: 'admitted' },
  'pf1-content/46qq9zjnSn2r9rtG': { kind: 'admitted' },
  'pf1-content/4kZeyWjKaREF00Nl': { kind: 'admitted' },
  'pf1-content/6DXrq6NtqFWgvEyS': { kind: 'admitted' },
  'pf1-content/6FOxz8ngNQMwWrNl': { kind: 'admitted' },
  'pf1-content/7b62oYvW4q9S4say': { kind: 'admitted' },
  'pf1-content/7gLtm4v0aBs1WRnz': { kind: 'held', missingNotices: [] },
  'pf1-content/8FdYkAhWuCcKGlvm': { kind: 'admitted' },
  'pf1-content/8PqE9d5Ex8r409TY': { kind: 'admitted' },
  'pf1-content/8ibKUci3hXAncNDy': { kind: 'admitted' },
  'pf1-content/8k8IHdEIaFAHMdoN': { kind: 'admitted' },
  'pf1-content/9gMnOdTPE6GA1DGi': { kind: 'admitted' },
  'pf1-content/AEX2YcCfyaCtFR6u': { kind: 'admitted' },
  'pf1-content/AV2WOjlRix1lcC0l': { kind: 'admitted' },
  'pf1-content/AW3VITgDDJPu69xQ': { kind: 'admitted' },
  'pf1-content/AneYpTO9krD90Tml': { kind: 'admitted' },
  'pf1-content/BDBP9wCceNN8XZv2': { kind: 'admitted' },
  'pf1-content/BFRZBcOQNN3hLe11': { kind: 'admitted' },
  'pf1-content/CMS1vnJdbhgPgUgv': { kind: 'held', missingNotices: [] },
  'pf1-content/CTRzv8eNNM7gNcYY': { kind: 'admitted' },
  'pf1-content/CUtM5zW0uGUF5mpP': { kind: 'admitted' },
  'pf1-content/CZZ7FCQJBdv4sFpJ': { kind: 'admitted' },
  'pf1-content/DEb1vX2JY5bX8yvK': { kind: 'admitted' },
  'pf1-content/DSrlTqY0EQiv3hu7': { kind: 'admitted' },
  'pf1-content/E2bw3ELvajWCKEdD': { kind: 'admitted' },
  'pf1-content/E5MCzjrco6oeRp53': { kind: 'admitted' },
  'pf1-content/EB6K8b6pSRQATVeT': { kind: 'admitted' },
  'pf1-content/Ehk4a9KDNxdLbYbL': { kind: 'admitted' },
  'pf1-content/EkjLSPKMmKXDEHaD': { kind: 'admitted' },
  'pf1-content/ElJkjjFsejLqqNtN': { kind: 'admitted' },
  'pf1-content/FI9UVtPoURAgBs3d': { kind: 'admitted' },
  'pf1-content/FWt7EW1Dop66HVTZ': { kind: 'admitted' },
  'pf1-content/FXjKVbjntRyKsmoc': { kind: 'admitted' },
  'pf1-content/FqphZO7YpW2wuooq': { kind: 'admitted' },
  'pf1-content/G32pvYtsCGQAtt8C': { kind: 'admitted' },
  'pf1-content/G7RkYsCbqR9MSUsE': { kind: 'admitted' },
  'pf1-content/GQyHeK5JOBalwUq5': { kind: 'admitted' },
  'pf1-content/GfqFXxHpQeKWsbit': { kind: 'admitted' },
  'pf1-content/GnpWIV4XttCn4qJn': { kind: 'admitted' },
  'pf1-content/Gtbb8GMqOg1vXSVT': { kind: 'admitted' },
  'pf1-content/H89RKqvwE706ScsJ': { kind: 'admitted' },
  'pf1-content/HzFvBqDs4PgBcqpx': { kind: 'admitted' },
  'pf1-content/IV1vycYRSNG5wvzY': { kind: 'held', missingNotices: [] },
  'pf1-content/IWkgUDqf5E2RD6Tj': { kind: 'admitted' },
  'pf1-content/IsmkeLEi17ScWiXz': { kind: 'held', missingNotices: [] },
  'pf1-content/K9EmqXKPBAo7WNxz': { kind: 'admitted' },
  'pf1-content/KdQcpfADC8Q7mboC': { kind: 'admitted' },
  'pf1-content/KydnfsYxEQKqBhw3': { kind: 'admitted' },
  'pf1-content/L4MjkZqFkJK2tBr4': { kind: 'admitted' },
  'pf1-content/LJouU7rai472j5UQ': { kind: 'admitted' },
  'pf1-content/LRClXkfV5fMK92gl': { kind: 'admitted' },
  'pf1-content/LVceriwBjsnf9nUZ': { kind: 'admitted' },
  'pf1-content/LtCGEyj5KljAlws8': { kind: 'admitted' },
  'pf1-content/MCTkRQkQsVtHJjVB': { kind: 'admitted' },
  'pf1-content/MU1xJ8o2XLMl7NVw': { kind: 'held', missingNotices: [] },
  'pf1-content/NHhcLda2sprgVtfR': { kind: 'admitted' },
  'pf1-content/NWkx3nCuPjrmfcS5': { kind: 'admitted' },
  'pf1-content/NpQHNTIaJCIVyoPD': { kind: 'admitted' },
  'pf1-content/NsnNWoj6lQ1LGlmt': { kind: 'admitted' },
  'pf1-content/O7zwDUnK1fVhKY12': { kind: 'admitted' },
  'pf1-content/OKLgB7hF67dP6d91': { kind: 'admitted' },
  'pf1-content/ON3lPEFm1wHZ8GLN': { kind: 'admitted' },
  'pf1-content/P0cf6hPXFis6JZLv': { kind: 'held', missingNotices: [] },
  'pf1-content/POpc1a3pxVLn3IBJ': { kind: 'admitted' },
  'pf1-content/PalYgqKfnMj9BgWc': { kind: 'admitted' },
  'pf1-content/PttyY458QWaxiKSx': { kind: 'admitted' },
  'pf1-content/Qbxc6ZZWJqEjJ0wd': { kind: 'admitted' },
  'pf1-content/QyxfAqvDZyMeLER9': { kind: 'held', missingNotices: [] },
  'pf1-content/R410WuiWcnxbqEGQ': { kind: 'admitted' },
  'pf1-content/RbcTQsGSqeTxQDTm': { kind: 'admitted' },
  'pf1-content/SEy7YIN6ZDBIPfGt': { kind: 'admitted' },
  'pf1-content/TINRItIJpQteBvWH': { kind: 'admitted' },
  'pf1-content/TIpkHepscgu9gvgV': { kind: 'admitted' },
  'pf1-content/TNMDxKWHItC9Qx90': { kind: 'held', missingNotices: [] },
  'pf1-content/TWSLrJMZ0zECT4Zc': { kind: 'admitted' },
  'pf1-content/Tlj7Lrd0R5ZpQfre': { kind: 'admitted' },
  'pf1-content/TvmWFfRnfjb9PMv7': { kind: 'admitted' },
  'pf1-content/UEk45MdPdqnp514r': { kind: 'admitted' },
  'pf1-content/UEsdui4Y2hb0oALq': { kind: 'held', missingNotices: [] },
  'pf1-content/V76jeMzJf3YlJSww': { kind: 'admitted' },
  'pf1-content/VXdeJTyaJknQLalZ': { kind: 'admitted' },
};
