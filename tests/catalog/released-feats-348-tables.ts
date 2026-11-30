// pbl-released-feats-3 (PRD #251): the literal tables of
// released-feats-348.test.ts, captured at 0a3d18d6 by
// ep-orch/mvp-20261023/pbl-released-feats-3/generate-tables.mts; nothing here
// is read from a record, a store file or an import at test time.
//
// - `batchFields`: for every key the test imports that has a row in a
//   batch preview of feats-348 to feats-356 (by that batch), its name and its
//   rule-bearing fields as the preview row held them, which the batch proofs
//   bound the import to: the fields of `ruleBearingFields` present on the
//   row (Situational Notes without their text) and those of
//   `ruleBearingDetailFields` in `detail`. `incidentalFields` and
//   `incidentalDetailFields` are the other fields of an imported feat
//   (importedCatalogEntrySchema); a field in neither list failed the
//   capture, and fails the test.
// - `batchAdmission`: for each named feat, the committed Attribution
//   Assessment's status, the gate's result as the batch tests ran it (the
//   assessment path alone) and as a release build runs it (the committed
//   notice register), on the released import.
export const ruleBearingFields = [
  'modifiers',
  'situationalNotes',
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
  'sourceKey',
  'attributionFrom',
  'provenance',
  'verification',
  'description',
  'guidanceText',
  'prerequisiteText',
  'sources',
  'unsupported',
] as const;

export const ruleBearingDetailFields = [
  'repeatable',
  'additionalTraits',
] as const;

export const incidentalDetailFields = ['kind', 'featTypes'] as const;

export const batchFields = {
  'feats-348': {
    'pf1-content/Pw3Lk60sTAhLaixx': {
      name: 'Sure-Footed',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'to keep your balance',
            },
          },
        },
        {
          target: 'save.ref',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'to avoid falling',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked: 'Quadruped animal or magical beast',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/PzMe8e2iGno248GZ': {
      name: 'Secret Language',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'circumstance',
          value: 5,
          condition: {
            situation: {
              local:
                'to pass secret messages to another character with Secret Language',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.blf',
          min: 1,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.lin',
          min: 1,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.sen',
          min: 1,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/PzwcPJPD4saDXt0c': {
      name: 'Draconic Breath',
      modifiers: [
        {
          target: 'save.fort',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'against sleep effects',
            },
          },
        },
        {
          target: 'save.fort',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'against paralysis effects',
            },
          },
        },
        {
          target: 'save.ref',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'against sleep effects',
            },
          },
        },
        {
          target: 'save.ref',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'against paralysis effects',
            },
          },
        },
        {
          target: 'save.will',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'against sleep effects',
            },
          },
        },
        {
          target: 'save.will',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'against paralysis effects',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/EDwa6PyFqI0cP5Pd',
          kind: 'feat',
        },
        {
          race: ['pf1/LMNzbqGSRAFQFE2Y'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/QEMM0xx0ZWIwHhoD': {
      name: 'Sisterhood Rampart',
      modifiers: [
        {
          target: 'ac.shield',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'while using Sisterhood Style and benefiting from Shield Wall with adjacent allies',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'charisma',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/7mD4ZksvKFaorAfj',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/PopIdrPioTyBwlQH',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/Zu2Gk9aejJSM5oPY',
          kind: 'feat',
        },
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
          choice: 'longsword',
          kind: 'feat',
        },
        {
          bab: 4,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/QEacJaPIlEau0E7Q': {
      name: 'Master Sniper',
      modifiers: [
        {
          target: 'attack.ranged',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local: 'when making the two ranged attacks with Master Sniper',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/oyMcDftKfn3jiPkl',
          kind: 'feat',
        },
        {
          feat: 'pf1/NABgOSBRECIREaha',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.ste',
          min: 6,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/QIfBQJx80B2KQjn0': {
      name: 'Measure Foe',
      modifiers: [
        {
          target: 'skill.sen',
          bonusType: 'untyped',
          value: -10,
          condition: {
            situation: {
              local:
                'when measuring a foe by observing movements rather than attacks',
            },
          },
        },
        {
          target: 'attack.melee',
          bonusType: 'insight',
          value: 1,
          condition: {
            situation: {
              local:
                'against a foe successfully measured with Measure Foe before it improves its abilities',
            },
          },
        },
        {
          target: 'attack.ranged',
          bonusType: 'insight',
          value: 1,
          condition: {
            situation: {
              local:
                'against a foe successfully measured with Measure Foe before it improves its abilities',
            },
          },
        },
        {
          target: 'ac.other',
          bonusType: 'insight',
          value: 1,
          condition: {
            situation: {
              local:
                'against a foe successfully measured with Measure Foe before it improves its abilities',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/UmEqDZKct7px3Vu9',
          kind: 'feat',
        },
        {
          bab: 1,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/QKOkVQK9z6CUk7mD': {
      name: "Marksman's Utility",
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'on utility shot attacks when you have both Marksman’s Utility and the utility shot deed',
            },
          },
        },
        {
          target: 'attack.ranged',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'on utility shot attacks when you have both Marksman’s Utility and the utility shot deed',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 6,
          kind: 'bab',
        },
        {
          unchecked: 'weapon training class feature with a ranged weapon',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/QO9VGFgyGFzIxpSt': {
      name: 'Favored Enemy Spellcasting',
      modifiers: [
        {
          target: 'spellDC',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'when a creature of the chosen type that is not already your favored enemy saves against your spell',
            },
          },
        },
        {
          target: 'spellDC',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'when a creature of the chosen type that is already your favored enemy saves against your spell',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Ability to cast spells',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/QPCkumnUx0drEa5J': {
      name: 'Critical Focus (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/JNlMhMhcDO8wkXiw',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/QTXygu0gK9R5jCTK': {
      name: 'Witch Knife (Mythic)',
      modifiers: [
        {
          target: 'spellDC',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'when casting a witch spell using your witch knife as an additional focus component',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/04r9dXVFjR0pE7iY',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/QVdASjqHGb74VdAu': {
      name: 'Draconic Manifestation',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Access to natural claw attacks',
          kind: 'unchecked',
        },
        {
          kind: 'unchecked',
          unchecked: 'bloodrager or sorcerer with the draconic bloodline',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/QmQVSgZBDBcECMRz': {
      name: 'Bull-Catcher Style',
      modifiers: [
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on the Bull-Catcher Style readied grapple against a charging creature',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/ZmQkRk93nbHxsQSt',
          kind: 'feat',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/QmeyBQw47UorjWdq': {
      name: 'Improved Stonecunning',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'wisdom',
          min: 13,
          kind: 'ability',
        },
        {
          race: ['pf1/nEltI9y37rKJTeWo'],
          kind: 'race',
        },
        {
          unchecked: 'stonecunning racial trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/Qrve69GfrraQF5rM': {
      name: 'Draconic Heritage',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'charisma',
          min: 13,
          kind: 'ability',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/QtW2TyQXsDLnBQPf': {
      name: 'Rat Stack',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          unchecked: 'swarming racial trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/QwfwylVnJI0Ko9o1': {
      name: 'Lastwall Phalanx',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 3,
          kind: 'bab',
        },
        {
          alignment: ['LG', 'NG', 'CG'],
          kind: 'alignment',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/R351L670WEKmPCFW': {
      name: 'Enforcer',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.int',
          min: 1,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/R3RZo53TCPJtMWmb': {
      name: 'Sure Grasp',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.clm',
          min: 1,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/R7d2SXMMYnnp8DKF': {
      name: 'Holy Water Assault',
      modifiers: [
        {
          target: 'skill.hea',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'to first aid within one hour after pouring holy water on your hands, with Heal 5 ranks',
            },
          },
        },
        {
          target: 'skill.hea',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'to treat wounds within one hour after pouring holy water on your hands, with Heal 5 ranks',
            },
          },
        },
        {
          target: 'skill.hea',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'to treat poison within one hour after pouring holy water on your hands, with Heal 5 ranks',
            },
          },
        },
        {
          target: 'skill.hea',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'to treat disease within one hour after pouring holy water on your hands, with Heal 5 ranks',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 1,
          kind: 'bab',
        },
        {
          skillRanks: 'skill.kre',
          min: 3,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/RADDhLqKsKxEROeZ': {
      name: 'Charging Hurler',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/8rsFtye3PwM6CKli',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/RAE2UmEwHjpOhzLt': {
      name: 'Derro Magister',
      modifiers: [
        {
          target: 'skill.hea',
          bonusType: 'racial',
          value: 4,
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'charisma',
          min: 20,
          kind: 'ability',
        },
        {
          unchecked: 'derro',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/RE9Gem7B8oMUDIlN': {
      name: 'Regenerate Muscles',
      modifiers: [
        {
          target: 'ability.str',
          bonusType: 'enhancement',
          value: 2,
          condition: {
            situation: {
              local:
                'while Regenerate Muscles is active and regeneration is suppressed',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/FUW5mIXHNBBIQ1Sq',
          kind: 'feat',
        },
        {
          unchecked: 'regeneration',
          kind: 'unchecked',
        },
        {
          unchecked: 'troll',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/RHgM4cgHBEdnC8d4': {
      name: 'Armor Material Expertise',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              bab: 6,
              kind: 'bab',
            },
            {
              classLevel: 'pf1/WLqBCT5DqmGAx8Wd',
              min: 4,
              kind: 'classLevel',
            },
          ],
        },
        {
          classFeature: 'pf1/5JFfSqLMCpbRmERa',
          classFeatureName: 'Armor Training',
          classFeatureClass: 'pf1/WLqBCT5DqmGAx8Wd',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/RJhnAXsdsuog6Iez': {
      name: 'Improved Improvisation',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'intelligence',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1-content/Blkn380DkM6kDDxy',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/RjXcI00OCMOiOEvX',
          kind: 'feat',
        },
        {
          race: ['pf1/e6IaBxKgMxy1yKlr'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/RQWKXq6vKsqGDJMK': {
      name: 'Ferocious Feint',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.blf',
          min: 1,
          kind: 'skillRanks',
        },
        {
          unchecked: 'animal companion',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/RVxrlNpMs792UryV': {
      name: 'Hellknights Obedience',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Hellknight Obedience',
          kind: 'unchecked',
        },
        {
          skillRanks: 'skill.kpl',
          min: 3,
          kind: 'skillRanks',
        },
        {
          unchecked: 'must swear allegiance to a single Hellknight order',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/RaYdrJZKGny4VOKR': {
      name: 'Ambuscading Spell',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/RjXcI00OCMOiOEvX': {
      name: 'Improvisation',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on acrobatics checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.apr',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'on appraise checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'on bluff checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.clm',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'on climb checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.crf',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'on craft checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on diplomacy checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.dev',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on disable device checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.dis',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'on disguise checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.esc',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on escape artist checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.fly',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'on fly checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.han',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on handle animal checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.hea',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'on heal checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on intimidate checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.kar',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on knowledge arcana checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.kdu',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on knowledge dungeoneering checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.ken',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on knowledge engineering checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.kge',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on knowledge geography checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.khi',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on knowledge history checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.klo',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on knowledge local checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.kna',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on knowledge nature checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.kno',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on knowledge nobility checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.kpl',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on knowledge planes checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.kre',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on knowledge religion checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.lin',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on linguistics checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on perception checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.prf',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'on perform checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.pro',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on profession checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.rid',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'on ride checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.sen',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on sense motive checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.slt',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on sleight of hand checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.spl',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on spellcraft checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.ste',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'on stealth checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.sur',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'on survival checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.swm',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'on swim checks while you have no ranks in that skill',
            },
          },
        },
        {
          target: 'skill.umd',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on use magic device checks while you have no ranks in that skill',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'intelligence',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1-content/Blkn380DkM6kDDxy',
          kind: 'feat',
        },
        {
          race: ['pf1/e6IaBxKgMxy1yKlr'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-349': {
    'pf1-content/RoPj7l8WXPKyqS4L': {
      name: 'Confabulist',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: -5,
          condition: {
            situation: {
              local:
                'on the immediate second attempt at the same deception after a failed Bluff',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.blf',
          min: 9,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.sen',
          min: 9,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/RyVxVGbRmdwBgXCU': {
      name: 'Tenacious Hunter',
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
        {
          skillRanks: 'skill.per',
          min: 3,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.ste',
          min: 3,
          kind: 'skillRanks',
        },
        {
          unchecked: 'animal companion',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/S5iCMyQ7Hs0Rk5v9': {
      name: 'Earth Child Style',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'wisdom',
          min: 13,
          kind: 'ability',
        },
        {
          anyOf: [
            {
              race: ['pf1/nEltI9y37rKJTeWo'],
              kind: 'race',
            },
            {
              race: ['pf1/efwHEwjvL9Z94MJI'],
              kind: 'race',
            },
          ],
        },
        {
          unchecked: 'defensive training racial trait',
          kind: 'unchecked',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.acr',
          min: 3,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/S9OKiF3JIuCS2qoi': {
      name: 'Expressionless',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'dealing with a creature of a race other than your own',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/PsRZOF49ZKtorZbs'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/SB3E4j08XkCkwNBP': {
      name: 'Advanced Ranger Trap',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Trap class feature',
          kind: 'unchecked',
        },
        {
          classLevel: 'pf1/w3wjj6s3N69BsMc3',
          min: 5,
          kind: 'classLevel',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/SKt6Km93btanGemf': {
      name: 'Demon Grafter',
      modifiers: [
        {
          target: 'skill.hea',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'regarding evil outsiders or creatures that already have a demonic graft',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/WukNGqrdCNu3iTmJ',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.hea',
          min: 5,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.kpl',
          min: 5,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.spl',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/SLYOi30vMD9qqwPz': {
      name: 'Combat Rhythm',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              bab: 6,
              kind: 'bab',
            },
            {
              classLevel: 'pf1/W8dxwZ1CZiwLKsqr',
              min: 6,
              kind: 'classLevel',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/SRK4eODvdrmnwsiI': {
      name: 'Moonlight Stalker',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'having concealment from the opponent, without using the stamina increase',
            },
          },
        },
        {
          target: 'damage',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'having concealment from the opponent, without using the stamina increase',
            },
          },
        },
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'having total concealment from the opponent and spending 2 stamina points',
            },
          },
        },
        {
          target: 'damage',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'having total concealment from the opponent and spending 2 stamina points',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'intelligence',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/pmAO1Sni8xx71pLF',
          kind: 'feat',
        },
        {
          feat: 'pf1/NFxHebU1XhEs5WJh',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.blf',
          min: 3,
          kind: 'skillRanks',
        },
        {
          kind: 'unchecked',
          unchecked: 'darkvision or low-light vision racial trait',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/SfFN5R9OZYY781He': {
      name: 'Spell Bane',
      modifiers: [
        {
          target: 'spellDC',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'against a creature of the type currently affected by your bane class feature',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/MpvhQz62qw68D2pd',
          classFeatureName: 'Bane',
          classFeatureClass: 'pf1/Fv3FbmXptuDRiL5y',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/SsdPdlzJIWm6swbe': {
      name: 'Dragonheart',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'against auras, breath weapons, spell-like abilities, spells, supernatural abilities or other special attacks of a dragon-type creature',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.kar',
          min: 1,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/Sy1Oj9L3AKXIvfqK': {
      name: 'Hellcat Stealth',
      modifiers: [
        {
          target: 'skill.ste',
          bonusType: 'untyped',
          value: -10,
          condition: {
            situation: {
              local:
                'while observed in normal or bright light using Hellcat Stealth',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/2JWwVMFeqHnFDFSv',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.ste',
          min: 6,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/Szp8HlwFdISHc1FN': {
      name: 'Corsair of Taldor',
      modifiers: [
        {
          target: 'init',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'while on a ship',
            },
          },
        },
        {
          target: 'damage',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'using a light or one-handed weapon while on a ship',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked:
            'Spent at least 1 month working on a ship for Jean Coremont',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/T1EoFUaI9PrW6Rqi': {
      name: 'Train Plants',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.han',
          min: 5,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.kna',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/T2TE00MgRWL9kzxT': {
      name: 'Light Gravity Acclimation',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'with fewer than 10 Acrobatics ranks; use instead of Acrobatic',
            },
          },
        },
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'with 10 or more Acrobatics ranks; use instead of Acrobatic',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          skillRanks: 'skill.acr',
          min: 3,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/T6L4jsjOxcq4tJDs': {
      name: 'Octopus Focus',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/JreaiTHdyWFNj3Tb',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/k4Y7qSzxO7UUzyjO',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.acr',
          min: 3,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.per',
          min: 3,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/T7dzpe6Iz75SAht0': {
      name: 'Practiced Leadership',
      modifiers: [],
      situationalNotes: [
        {},
        {
          target: 'save.will',
          situation: 'enchantment',
        },
      ],
      prerequisites: [
        {
          feat: 'pf1/R3a1OV18RwDJftvq',
          kind: 'feat',
        },
        {
          unchecked: 'membership in the same organization as your cohort',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/TA7qGwyL5uXk7dfP': {
      name: 'Skill Focus (Linguistics)',
      modifiers: [
        {
          target: 'skill.lin',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.lin / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/TFskvSIcNo3ZkdJw': {
      name: 'Dispel Synergy',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.spl',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/TISUoG7zo5mKTdmY': {
      name: 'Improved Mounted Archery',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/rp9HV7wYcMb333si',
          kind: 'feat',
        },
        {
          feat: 'pf1/0spsP9ylE3goD3jc',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.rid',
          min: 1,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/TW19JQGoIeX2coYf': {
      name: 'Natural Poison Harvester',
      modifiers: [
        {
          target: 'skill.crf',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'creating poison harvested from poisonous monsters using Craft alchemy',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Craft (alchemy) 6 ranks',
          kind: 'unchecked',
        },
        {
          skillRanks: 'skill.sur',
          min: 6,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/TWS6OGyHTuY2WnR8': {
      name: 'Strike True',
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'on your next melee attack before turn end after focusing with a move action',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/NFxHebU1XhEs5WJh',
          kind: 'feat',
        },
        {
          bab: 6,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/Ta1GLdnipoC2qpCO': {
      name: 'Aquadynamic Focus',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
          kind: 'feat',
        },
        {
          bab: 1,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ThyyhbYxRxu29CQ6': {
      name: 'Focused Plant Expertise',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Favored enemy (plant) class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/TipcRf5Ey3w9DTdu': {
      name: 'Improved Wilding Strike',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 16,
          kind: 'ability',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/NkhzNoWJx6Gvd68a',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/4fqoaibc3jzmEeNf',
          kind: 'feat',
        },
        {
          bab: 11,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-350': {
    'pf1-content/TyjXzuNjbuuNymRF': {
      name: 'Gruesome Shapechanger',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Shapechanger subtype',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/U2JBWS5r21jzKDnJ': {
      name: 'Canny Tumble',
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local:
                'Next melee attack against the opponent successfully tumbled past, before next turn',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/JreaiTHdyWFNj3Tb',
          kind: 'feat',
        },
        {
          feat: 'pf1/R7L4SlGRlnThqFrP',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.acr',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/U3OOzQ6h1kt096wI': {
      name: 'Barracuda Style',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'wisdom',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.acr',
          min: 3,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.swm',
          min: 3,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/UEe2U9Fufb7Aw99w': {
      name: 'Citystep',
      modifiers: [
        {
          target: 'skill.ste',
          bonusType: 'circumstance',
          value: 5,
          condition: {
            situation: {
              local: 'Using a crowd as cover',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.ste',
          min: 1,
          kind: 'skillRanks',
        },
        {
          race: ['pf1/cCepRrfH5SalFfT4'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/UHGTb3NPHxp6v7yl': {
      name: 'Skill Focus (Knowledge [Engineering])',
      modifiers: [
        {
          target: 'skill.ken',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.ken / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/UMILhEGQEBiLJDea': {
      name: 'Extend the Bulwark',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/UNnCTo0ZAWqfzFjt': {
      name: 'Improved Studied Combatant',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'intelligence',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/SS99IHuvIvzQ1v92',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/5BQDRohYhtKZkurW',
          kind: 'feat',
        },
        {
          bab: 8,
          kind: 'bab',
        },
        {
          unchecked: '1 rank in at least one Knowledge skill',
          kind: 'unchecked',
        },
        {
          unchecked:
            'no levels in a class that has the inspiration class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/UOMK9A0wgK0YhaIc': {
      name: 'Camouflaged Trap',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Craft (traps) 4 ranks',
          kind: 'unchecked',
        },
        {
          skillRanks: 'skill.sur',
          min: 4,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/USRzjcpYZZR080Er': {
      name: 'Grow Plant Creature',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/T1EoFUaI9PrW6Rqi',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.han',
          min: 5,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.kna',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/UUavwDYPvq6KYlHK': {
      name: 'Lingering Spell-Like Ability',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked: 'Spell-like ability at caster level 4th or higher',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/UmEqDZKct7px3Vu9': {
      name: 'Street Smarts',
      modifiers: [
        {
          target: 'skill.klo',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'skill.klo has fewer than 10 ranks',
            },
          },
        },
        {
          target: 'skill.klo',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'skill.klo has at least 10 ranks',
            },
          },
        },
        {
          target: 'skill.sen',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'skill.sen has fewer than 10 ranks; Street Smarts chosen instead of Alertness',
            },
          },
        },
        {
          target: 'skill.sen',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'skill.sen has at least 10 ranks; Street Smarts chosen instead of Alertness',
            },
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/Us9i3JVE0L4RnSk4': {
      name: 'Lifeless Gaze',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'insight',
          value: 2,
        },
        {
          target: 'save.will',
          bonusType: 'insight',
          value: 2,
          condition: {
            situation: {
              local: 'Against emotion effects',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/iAbIGhm7T2OK9Brt',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.blf',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/UuqhWdKLhEgC5ozO': {
      name: 'Feral Combat Training',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          unchecked: 'Weapon Focus with selected natural weapon',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/UuzwtItUEummTtP4': {
      name: 'Finesse Shot',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/QKOkVQK9z6CUk7mD',
          kind: 'feat',
        },
        {
          bab: 7,
          kind: 'bab',
        },
        {
          unchecked: 'weapon training class feature with a ranged weapon',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/UvIaGITyLMo7bCrh': {
      name: "Erastil's Blessing",
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
          choice: 'longbow',
          kind: 'feat',
        },
        {
          unchecked: 'must be a worshiper of Erastil',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/UzUCB8ZJHrM6Ly2P': {
      name: 'Got Your Back',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'intelligence',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/NFxHebU1XhEs5WJh',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/V9zVLrLpYiPeiEJS': {
      name: 'Stone Shroud',
      modifiers: [
        {
          target: 'skill.ste',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'In rocky terrain or underground',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'wisdom',
          min: 13,
          kind: 'ability',
        },
        {
          skillRanks: 'skill.ste',
          min: 1,
          kind: 'skillRanks',
        },
        {
          race: ['pf1/nEltI9y37rKJTeWo'],
          kind: 'race',
        },
        {
          unchecked: 'stonecunning racial trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/VDfgfGuIg4g7ID2B': {
      name: 'Horn of the Criosphinx',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              bab: 6,
              kind: 'bab',
            },
            {
              classLevel: 'pf1/W8dxwZ1CZiwLKsqr',
              min: 6,
              kind: 'classLevel',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/VELtWb5IvSZzThdx': {
      name: 'Dragon Style',
      modifiers: [
        {
          target: 'save.fort',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Dragon Style active: against sleep, paralysis or stunning',
            },
          },
        },
        {
          target: 'save.ref',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Dragon Style active: against sleep, paralysis or stunning',
            },
          },
        },
        {
          target: 'save.will',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Dragon Style active: against sleep, paralysis or stunning',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 15,
          kind: 'ability',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.acr',
          min: 3,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/VHaiYxN3xrxojyrM': {
      name: 'Signature Strike Style',
      modifiers: [
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Seeing through the disguise of a creature bearing your Signature Strike mark',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/53urYIbYYpQuoSLd',
          kind: 'feat',
        },
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
          kind: 'feat',
        },
        {
          bab: 7,
          kind: 'bab',
        },
        {
          skillRanks: 'skill.int',
          min: 7,
          kind: 'skillRanks',
        },
        {
          kind: 'unchecked',
          unchecked:
            'Improved Called Shot, targeted strike swashbuckler deed, or targeting gunslinger deed',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/VHzSd1JxQIWbG47Q': {
      name: 'Fanged Crown Massacre',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/JSPFo2fBkNlrtVqi',
          kind: 'feat',
        },
        {
          feat: 'pf1/h9nHYLxXvIXBTmup',
          kind: 'feat',
        },
        {
          unchecked: 'Perform (oratory) 3 ranks',
          kind: 'unchecked',
        },
        {
          alignment: ['LE', 'NE', 'CE'],
          kind: 'alignment',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/VKiygqYNaKA9BkbE': {
      name: 'Fencing Grace',
      modifiers: [
        {
          target: 'cmd',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Disarm attempt against your one-handed rapier with at least 1 panache point',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/vWiTqHC4Y3Xn1Pme',
          kind: 'feat',
        },
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
          choice: 'rapier',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/VLetlbtJTMmminuk': {
      name: 'Merciless Magic',
      modifiers: [
        {
          target: 'spellDC',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'Target is blinded, dying, entangled, exhausted, frightened, helpless, nauseated, panicked, paralyzed or stunned',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Ability to cast spells, kobold',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/VMRjHhqxyVpv4HM9': {
      name: 'Secret Signs',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'Passing secret messages',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'intelligence',
          min: 13,
          kind: 'ability',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/VR2zERzwwCgp5paQ': {
      name: 'Climbing Vine',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 13,
          kind: 'ability',
        },
        {
          race: ['pf1/KMpuFun7YDFyuO8z'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-351': {
    'pf1-content/VW6EZdtpT2QRIfAG': {
      name: 'Azata Style',
      modifiers: [
        {
          target: 'ac.other',
          bonusType: 'dodge',
          value: 1,
          condition: {
            situation: {
              local:
                'Azata Style active; moved at least 15 feet this round, until next turn',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/JreaiTHdyWFNj3Tb',
          kind: 'feat',
        },
        {
          feat: 'pf1/R7L4SlGRlnThqFrP',
          kind: 'feat',
        },
        {
          bab: 2,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/VYUDCYrWzOrjpovg': {
      name: 'Verdant Step',
      modifiers: [],
      situationalNotes: [{}, {}],
      prerequisites: [
        {
          ability: 'constitution',
          min: 13,
          kind: 'ability',
        },
        {
          characterLevel: 7,
          kind: 'characterLevel',
        },
        {
          unchecked: 'plant type',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/VfnijmM0H8CcXBSE': {
      name: 'Careful Flyer',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Moving less than half your fly speed; Acrobatics to avoid attacks of opportunity',
            },
          },
        },
        {
          target: 'ac.other',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Moving less than half your fly speed; against movement-provoked attacks of opportunity',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/jCxcObXJfdDrx4WS',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.fly',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/Vi8Fh4JceKVHZ7jK': {
      name: 'Skill Focus (Bluff)',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.blf / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/Vrzs2zJqvwPWDLJ2': {
      name: 'Cornugon Trip',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 15,
          kind: 'ability',
        },
        {
          feat: 'pf1/gTrGPxzN054GfpkM',
          kind: 'feat',
        },
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
          choice: 'spiked chain',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/Vvz4wGmyxEdAaJa0': {
      name: 'Skill Focus (Knowledge [Arcana])',
      modifiers: [
        {
          target: 'skill.kar',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.kar / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/VwYz6ieJnqzvIug7': {
      name: 'Warmonger',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'competence',
          value: 4,
          condition: {
            situation: {
              local:
                'Convincing another character to go to war or attack a creature or group',
            },
          },
        },
        {
          target: 'skill.dip',
          bonusType: 'competence',
          value: 4,
          condition: {
            situation: {
              local:
                'Convincing another character to go to war or attack a creature or group',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'charisma',
          min: 13,
          kind: 'ability',
        },
        {
          race: ['pf1/19JcztRuEWbrOqQW'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/W35cDfQfRW8Zrazm': {
      name: 'Weapon of the Chosen',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: "Weapon Focus with deity's favored weapon",
          kind: 'unchecked',
        },
        {
          unchecked: 'must worship and receive spells from a deity',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/W8k16rGxYmLIPnOP': {
      name: 'Cry Challenge',
      modifiers: [
        {
          target: 'ac.other',
          bonusType: 'dodge',
          value: 4,
          condition: {
            situation: {
              local:
                'Against attacks of opportunity provoked by the chosen Cry Challenge 5-foot step',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/GjXeTboo2ZfulGuq',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/W9hMgl8wSLN2SaVN': {
      name: 'Tenacious Transmutation',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/V2zY7BltkpSXwejy',
          choice: 'transmutation',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/W9w0FjWGsCw2irrD': {
      name: "Protector's Strike",
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 5,
          kind: 'bab',
        },
        {
          classFeature: 'pf1/2TsDfK0SKC8IGVx4',
          classFeatureName: 'Smite Evil',
          classFeatureClass: 'pf1/ohptcds1d5oG6Bjh',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/WAMiF3vYl7sOZLHd': {
      name: 'Phantom Ally',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/ryQboCpsLfFBCzdL',
          classFeatureName: 'Phantom',
          classFeatureClass: 'pf1/iYAQs7zjFbgcmect',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/WHaeKmq9f8Ri4DKi': {
      name: 'Tandem Evasion',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/JreaiTHdyWFNj3Tb',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/WMfe0yuef5IYgE7i': {
      name: 'Skill Focus (Knowledge [Nature])',
      modifiers: [
        {
          target: 'skill.kna',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.kna / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/WSRZEwNGpQUNcvI9': {
      name: 'Extreme Mood Swings',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: -1,
          condition: {
            situation: {
              local: 'Against fear effects; not drunk or worse',
            },
          },
        },
        {
          target: 'saves',
          bonusType: 'untyped',
          value: -1,
          condition: {
            situation: {
              local: 'Against emotion effects; not drunk or worse',
            },
          },
        },
        {
          target: 'saves',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local: 'Against fear effects; drunk or worse',
            },
          },
        },
        {
          target: 'saves',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local: 'Against emotion effects; drunk or worse',
            },
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/WSe4jQzRSsR6lC71': {
      name: 'Realistic Likeness',
      modifiers: [
        {
          target: 'skill.dis',
          bonusType: 'circumstance',
          value: 10,
          condition: {
            situation: {
              local:
                'Using racial change shape to impersonate an encountered human individual',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/GAoJIy6ycj3OovQT'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/WUTskZGqwJYS4scG': {
      name: 'Bullseye Shot',
      modifiers: [
        {
          target: 'attack.ranged',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'Next ranged attack before turn end after Bullseye Shot steadying action',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/8rsFtye3PwM6CKli',
          kind: 'feat',
        },
        {
          feat: 'pf1/53urYIbYYpQuoSLd',
          kind: 'feat',
        },
        {
          bab: 5,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/WhK3MVzZDTCnY6j2': {
      name: "Winter's Strike",
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Nature Magic or the ability to cast druid or ranger spells',
        },
        {
          feat: 'pf1/26k1Gi7t5BoqxhIj',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.kna',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/WhP6MUGzJI3YVVWh': {
      name: 'Mark of the Devoted',
      modifiers: [
        {
          target: 'save.will',
          bonusType: 'morale',
          value: 1,
        },
      ],
      situationalNotes: [
        {},
        {
          situation: 'death',
        },
      ],
      prerequisites: [
        {
          unchecked: '1st-level character',
          kind: 'unchecked',
        },
        {
          unchecked: 'human of Mwangi ethnicity',
          kind: 'unchecked',
        },
        {
          unchecked: 'Walkena worshiper',
          kind: 'unchecked',
        },
        {
          unchecked:
            'must personally create a token worth at least 50 gp prior to an 8-hour branding ritual during which you survive taking 2d6 points of fire damage',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/WmEE6BOuP5Uh7pEE': {
      name: 'Improved Armor Focus',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/zBrrZynIB0EXagds',
          kind: 'feat',
        },
        {
          bab: 6,
          kind: 'bab',
        },
        {
          unchecked: 'proficiency with selected armor',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/WogqX5Ng7J59zsR8': {
      name: 'Swordplay Deflection',
      modifiers: [
        {
          target: 'ac.other',
          bonusType: 'shield',
          value: 4,
          condition: {
            situation: {
              local:
                'Swordplay Style active; against successfully parried opponent until next turn',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/NFxHebU1XhEs5WJh',
          kind: 'feat',
        },
        {
          feat: 'pf1/tocde3sKG1O3GKgd',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/pVEVblu8Ln9TC2f5',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/q5koBlSJhsT4Piwg',
          kind: 'feat',
        },
        {
          unchecked: 'Weapon Focus with the chosen weapon',
          kind: 'unchecked',
        },
        {
          bab: 7,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/WpBVJBVM75adw1we': {
      name: 'All-Consuming Swing',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/FUW5mIXHNBBIQ1Sq',
          kind: 'feat',
        },
        {
          feat: 'pf1/Zeq6RWYv5otvg8q7',
          kind: 'feat',
        },
        {
          feat: 'pf1/26k1Gi7t5BoqxhIj',
          kind: 'feat',
        },
        {
          bab: 8,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/WtVQV3QZvm2VHIAX': {
      name: 'Close-Quarters Thrower',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/JreaiTHdyWFNj3Tb',
          kind: 'feat',
        },
        {
          unchecked: 'Weapon Focus with selected thrown weapon',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/WukNGqrdCNu3iTmJ': {
      name: 'Demonologist',
      modifiers: [
        {
          target: 'skill.kar',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Knowledge checks related to Abyss or demons',
            },
          },
        },
        {
          target: 'skill.kdu',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Knowledge checks related to Abyss or demons',
            },
          },
        },
        {
          target: 'skill.ken',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Knowledge checks related to Abyss or demons',
            },
          },
        },
        {
          target: 'skill.kge',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Knowledge checks related to Abyss or demons',
            },
          },
        },
        {
          target: 'skill.khi',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Knowledge checks related to Abyss or demons',
            },
          },
        },
        {
          target: 'skill.klo',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Knowledge checks related to Abyss or demons',
            },
          },
        },
        {
          target: 'skill.kna',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Knowledge checks related to Abyss or demons',
            },
          },
        },
        {
          target: 'skill.kno',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Knowledge checks related to Abyss or demons',
            },
          },
        },
        {
          target: 'skill.kpl',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Knowledge checks related to Abyss or demons',
            },
          },
        },
        {
          target: 'skill.kre',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Knowledge checks related to Abyss or demons',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.kpl',
          min: 3,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/WyRDIP73bd9fFmuE': {
      name: 'Mobile Fortress',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 15,
          kind: 'ability',
        },
        {
          feat: 'pf1-content/BWBVdB9mTeHtNlLF',
          kind: 'feat',
        },
        {
          feat: 'pf1/7mD4ZksvKFaorAfj',
          kind: 'feat',
        },
        {
          proficiency: {
            category: 'towerShield',
          },
          kind: 'proficiency',
        },
        {
          bab: 4,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/X93H05feJgPXLpHK': {
      name: 'Shapeless Familiar',
      modifiers: [],
      situationalNotes: [{}, {}, {}, {}],
      prerequisites: [
        {
          unchecked: 'Familiar class feature',
          kind: 'unchecked',
        },
        {
          casterLevel: 7,
          kind: 'casterLevel',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-352': {
    'pf1-content/XchsraCeXVXw16Bf': {
      name: 'Fury of the Tainted',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'competence',
          value: 4,
          condition: {
            situation: {
              local:
                'While raging; against spells and effects with the good descriptor',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'charisma',
          min: 13,
          kind: 'ability',
        },
        {
          unchecked: 'rage class feature',
          kind: 'unchecked',
        },
        {
          race: ['pf1/nVjKDLZSRONzYm8f'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/XnJjz7As3jJkS4iF': {
      name: 'Skill Focus (Survival)',
      modifiers: [
        {
          target: 'skill.sur',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.sur / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/XqffHbY9Ba425Ntk': {
      name: 'Torchbearer',
      modifiers: [],
      situationalNotes: [{}, {}, {}],
      prerequisites: [
        {
          characterLevel: 5,
          kind: 'characterLevel',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/XsbqOEjgpJyJbkx3': {
      name: 'Improved Weapon of the Chosen',
      modifiers: [],
      situationalNotes: [{}, {}],
      prerequisites: [
        {
          unchecked: "Weapon Focus with your deity's favored weapon",
          kind: 'unchecked',
        },
        {
          feat: 'pf1-content/W35cDfQfRW8Zrazm',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/Y6M5B3pbR8E7dltB': {
      name: 'Flickering Step',
      modifiers: [],
      situationalNotes: [{}, {}],
      prerequisites: [
        {
          skillRanks: 'skill.kpl',
          min: 9,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/Y9Jmzqn4bISJzl0Y': {
      name: 'Glorious Blaze',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/bOv30pyHB1gFbSTj'],
          kind: 'race',
        },
        {
          unchecked: 'worshipper of Sarenrae',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/YDdUK4StNpNBjLDR': {
      name: 'Stable Gallop',
      modifiers: [],
      situationalNotes: [
        {},
        {
          situation: 'charging',
        },
      ],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked: 'Animal or magical beast',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/YLm1ODpv3a1OrHmy': {
      name: 'Fey Friend',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Against fey',
            },
          },
        },
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Against fey',
            },
          },
        },
        {
          target: 'skill.sen',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Against fey',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Worshiper of one of the Eldest',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/YLoXh7G40xYHsQAB': {
      name: 'Flaying Critical',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/JNlMhMhcDO8wkXiw',
          kind: 'feat',
        },
        {
          bab: 11,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/YNHfrB0Te89xCLcz': {
      name: 'Peacemaker',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'charisma',
          min: 13,
          kind: 'ability',
        },
        {
          alignment: ['LG', 'NG', 'CG'],
          kind: 'alignment',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/YNyygfA3poYrC4ju': {
      name: 'Lingering Breath',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Dragon disciple level 3rd',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/YWaRkei9aQiDv1TJ': {
      name: 'Warrior Priest',
      modifiers: [
        {
          target: 'init',
          bonusType: 'untyped',
          value: 1,
        },
        {
          target: 'concentration',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Casting defensively',
            },
          },
        },
        {
          target: 'concentration',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Casting while grappled',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Ability to cast divine spells, domain or mystery class feature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/Yruf2nfY9TDZ2JV3': {
      name: 'Unconquerable Resolve',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/fdEn4hZJkIhJEwrQ',
          classFeatureName: 'Resolve',
          classFeatureClass: 'pf1/yM8xfml1Xrccfwux',
          kind: 'classFeature',
        },
        {
          classLevel: 'pf1/yM8xfml1Xrccfwux',
          min: 1,
          kind: 'classLevel',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/Z7kvSCJd3aMgwXrn': {
      name: 'Skill Focus (Ride)',
      modifiers: [
        {
          target: 'skill.rid',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.rid / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/Z8MNJ7ekNySaffDh': {
      name: 'True Deception',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 10,
          condition: {
            situation: {
              local:
                'Using master disguise/master of disguise to act like the specific individual whose appearance you took',
            },
          },
        },
      ],
      situationalNotes: [{}, {}, {}, {}],
      prerequisites: [
        {
          ability: 'charisma',
          min: 17,
          kind: 'ability',
        },
        {
          skillRanks: 'skill.dis',
          min: 17,
          kind: 'skillRanks',
        },
        {
          kind: 'unchecked',
          unchecked:
            'master disguise master ninja trick or master of disguise advanced rogue talent',
        },
        {
          anyOf: [
            {
              classLevel: 'pf1/DGDOm05afSJj454X',
              min: 10,
              kind: 'classLevel',
            },
            {
              classLevel: 'pf1/24b0LaabeAlUx5gN',
              min: 10,
              kind: 'classLevel',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ZFEJs5h1WKI9qsVO': {
      name: 'Dwarven Hatred Style',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 1,
          kind: 'bab',
        },
        {
          unchecked: 'defensive training and hatred racial traits',
          kind: 'unchecked',
        },
        {
          unchecked: 'Medium size',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ZPU7PrIZIYhfotNg': {
      name: "Scavenger's Eye",
      modifiers: [
        {
          target: 'skill.apr',
          bonusType: 'untyped',
          value: 2,
          stacksWithinEntry: true,
        },
        {
          target: 'skill.apr',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Determining the most valuable item in a hoard',
            },
          },
          stacksWithinEntry: true,
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/yAS41rHv0WzDmuRm'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ZRkknePy6wjAgoVH': {
      name: 'Skill Focus (Swim)',
      modifiers: [
        {
          target: 'skill.swm',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.swm / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ZVo0OmFcIrxNaFUz': {
      name: 'Targeted Blow',
      modifiers: [],
      situationalNotes: [{}, {}],
      prerequisites: [
        {
          ability: 'strength',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/FUW5mIXHNBBIQ1Sq',
          kind: 'feat',
        },
        {
          bab: 9,
          kind: 'bab',
        },
        {
          unchecked: 'weapon training class feature with a melee weapon',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ZVowrbWj1ZXEKqj7': {
      name: 'Ancestral Weapon Mastery',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 1,
          kind: 'bab',
        },
        {
          unchecked: 'weapon familiarity racial trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ZgUgwKn3ypjvWQVH': {
      name: 'Improved Punishing Step',
      modifiers: [],
      situationalNotes: [
        {},
        {
          situation: 'charging',
        },
      ],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/JreaiTHdyWFNj3Tb',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/LuuFyWa6KYLfisCC',
          kind: 'feat',
        },
        {
          bab: 8,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-353': {
    'pf1-content/Zh3A2qFgGt3oMqj1': {
      name: 'Ghost Whisperer',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Against undead creatures or when speaking Necril',
            },
          },
        },
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Against undead creatures or when speaking Necril',
            },
          },
        },
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Against undead creatures or when speaking Necril',
            },
          },
        },
        {
          target: 'skill.sen',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Against undead creatures or when speaking Necril',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Ability to cast 3rd-level spells',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ZjLL9int4e1waDht': {
      name: 'Client',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            "The character must own a business that can supply a single type of good worth 10 gp or more in bulk to a Keleshite merchant house, or a business that can donate a unique rare good (an antique, an object of archeological interest, an artwork, or a magical weapon) of the patron's choice at least once per month",
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ZkAWUMDp6T4CDSaY': {
      name: 'Brutal Grappler',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              race: ['pf1/dCAXgdA6Db1Z3ccz'],
              kind: 'race',
            },
            {
              race: ['pf1/JOuAdPAOTat7d5v6'],
              kind: 'race',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ZqU9xWo7pj37ZDHQ': {
      name: 'Taunt',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'charisma',
          min: 13,
          kind: 'ability',
        },
        {
          kind: 'unchecked',
          unchecked: 'Small size or smaller',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/Zu2Gk9aejJSM5oPY': {
      name: 'Sisterhood Style',
      modifiers: [],
      prerequisites: [
        {
          ability: 'charisma',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/7mD4ZksvKFaorAfj',
          kind: 'feat',
        },
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
          choice: 'longsword',
          kind: 'feat',
        },
        {
          bab: 2,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/a3MUIUA68jld5jy4': {
      name: 'Artifact Hunter',
      modifiers: [
        {
          target: 'skill.umd',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Emulating a class feature, ability score, race or alignment; fewer than 10 Use Magic Device ranks',
            },
          },
        },
        {
          target: 'skill.umd',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'Emulating a class feature, ability score, race or alignment; at least 10 Use Magic Device ranks',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked:
            'You must have come within sight of a legendary artifact at some point in your past',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/aJZLfvBLTzWIC6vM': {
      name: 'Lead from the Back',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/bOv30pyHB1gFbSTj'],
          kind: 'race',
        },
        {
          skillRanks: 'skill.int',
          min: 1,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/aaAHydqHvwHIa2RD': {
      name: 'Clarifying Channel',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Channel energy class feature',
          kind: 'unchecked',
        },
        {
          unchecked: 'worshiper of Shelyn',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/amFEdi4O5RmoDzsY': {
      name: 'Demonic Nemesis',
      modifiers: [
        {
          target: 'damage',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Against followers of your chosen demon lord',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/EswjYGIzAlg1fdTb',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.kpl',
          min: 6,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/bFUBdF3m5jBYsnTw': {
      name: 'Dragon Roar',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 15,
          kind: 'ability',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/VELtWb5IvSZzThdx',
          kind: 'feat',
        },
        {
          feat: 'pf1/GsjouI6B8X7BA5wN',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.acr',
          min: 8,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/bKF3OsTwhLzpD9iS': {
      name: 'Incorporeal Intuition',
      modifiers: [
        {
          target: 'skill.kre',
          bonusType: 'untyped',
          value: -5,
          condition: {
            situation: {
              local:
                'Identifying an adjacent incorporeal creature sensed through a solid wall',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Psychic Sensitivity or the ability to cast psychic spells',
        },
        {
          feat: 'pf1-content/jDVyrcOaQchalM3C',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/bSvHafwjbsYsXeoW': {
      name: 'Gory Finish',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/3cq9YbgcMrAXC76j',
          kind: 'feat',
        },
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/bX7KwmeNRQv2tBTh': {
      name: 'Ironhide',
      modifiers: [
        {
          target: 'ac.natural',
          bonusType: 'naturalArmor',
          value: 1,
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'constitution',
          min: 13,
          kind: 'ability',
        },
        {
          anyOf: [
            {
              race: ['pf1/nEltI9y37rKJTeWo'],
              kind: 'race',
            },
            {
              race: ['pf1/dCAXgdA6Db1Z3ccz'],
              kind: 'race',
            },
            {
              race: ['pf1/JOuAdPAOTat7d5v6'],
              kind: 'race',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-354': {
    'pf1-content/bbJYORXfTotMVd8C': {
      name: 'Marked for Glory',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              feat: 'pf1/fVRnBIHR4Jq6btvm',
              kind: 'feat',
            },
            {
              feat: 'pf1/iAbIGhm7T2OK9Brt',
              kind: 'feat',
            },
            {
              feat: 'pf1/0bZf3SDkvVOe2ujH',
              kind: 'feat',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/bdXjKpXnyPC4oT2e': {
      name: 'Horn Rider',
      modifiers: [
        {
          target: 'ac',
          bonusType: 'shield',
          value: 1,
          condition: {
            situation: {
              local: 'Lashed into a horn harness',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 1,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/bkw0OuBdByzeWF0N': {
      name: 'Breadth of Experience',
      modifiers: [
        {
          target: 'skill.kar',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.kdu',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.ken',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.kge',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.khi',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.klo',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.kna',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.kno',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.kpl',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.kre',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.pro',
          bonusType: 'untyped',
          value: 2,
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              race: ['pf1/nEltI9y37rKJTeWo'],
              kind: 'race',
            },
            {
              race: ['pf1/NgIhxRI0axrf3fcO'],
              kind: 'race',
            },
            {
              race: ['pf1/efwHEwjvL9Z94MJI'],
              kind: 'race',
            },
          ],
        },
        {
          unchecked: '100+ years old',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/bpw5tgVOLDUnnUVx': {
      name: 'Twin Thunders Flurry',
      modifiers: [
        {
          target: 'damage',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: 'giants',
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              race: ['pf1/nEltI9y37rKJTeWo'],
              kind: 'race',
            },
            {
              race: ['pf1/efwHEwjvL9Z94MJI'],
              kind: 'race',
            },
          ],
        },
        {
          unchecked: 'defensive training racial trait',
          kind: 'unchecked',
        },
        {
          kind: 'unchecked',
          unchecked:
            'Improved Two-Weapon Fighting and Two-Weapon Fighting, or flurry of blows class feature',
        },
        {
          feat: 'pf1-content/uKpaIMlvkfLq4jsc',
          kind: 'feat',
        },
        {
          unchecked: 'Weapon Focus with both wielded weapons',
          kind: 'unchecked',
        },
        {
          bab: 6,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/btPa6TNK9LcIw9iX': {
      name: "Death's Suitor",
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Risen Guard 20 TPA',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/bvQnjX9YQLDPjSZG': {
      name: 'Noble Impostor',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.kno',
          bonusType: 'untyped',
          value: 2,
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Must not be a member of an established family or a member of nobility',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/bzX2o8NWubib5ZXv': {
      name: "Summoner's Call",
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Eidolon class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/cAwcKnzi84f2yfOy': {
      name: 'Liberator',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'Actions directly freeing prisoners or slaves',
            },
          },
        },
        {
          target: 'damage',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'Weapon damage directly freeing prisoners or slaves',
            },
          },
        },
        {
          target: 'skills',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'Skill checks directly freeing prisoners or slaves',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'You must have been enslaved for at least 6 months, or have the Imprisoned or Kidnapped background (see Ultimate Campaign)',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/cBvfSXqWUJwjJUwU': {
      name: 'Dampen Presence',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/2JWwVMFeqHnFDFSv',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.ste',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/cFiVg0c7ro1BdYIM': {
      name: 'Vigilant Eidolon',
      modifiers: [
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'Eidolon in reach, neither helpless nor unconscious; fewer than 10 Perception ranks',
            },
          },
        },
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 8,
          condition: {
            situation: {
              local:
                'Eidolon in reach, neither helpless nor unconscious; at least 10 Perception ranks',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Eidolon class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/cJF0aAObbmVXfdp6': {
      name: 'Weather Eye',
      modifiers: [
        {
          target: 'skill.sur',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'To predict weather',
            },
          },
        },
        {
          target: 'save.fort',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'To avoid effects of extreme weather',
            },
          },
        },
        {
          target: 'save.ref',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'To avoid effects of extreme weather',
            },
          },
        },
        {
          target: 'save.will',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'To avoid effects of extreme weather',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.sur',
          min: 3,
          kind: 'skillRanks',
        },
        {
          unchecked: 'must worship nature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/cTJiZhkeQumzpGxw': {
      name: 'Consecrate Spell',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/FHY3oIk5zSOFncJH'],
          kind: 'race',
        },
        {
          kind: 'unchecked',
          unchecked: 'able to prepare or cast consecrate',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/cUCQG4oji7I1SaPM': {
      name: 'Coven Caster',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/9FBT6uqlRgaw9gug'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/cWQhG1ssb128lunj': {
      name: 'Multiweapon Defense',
      modifiers: [
        {
          target: 'ac',
          bonusType: 'shield',
          value: 1,
          condition: {
            situation: {
              local:
                'Forgo 1 qualifying nonprimary full attacks for this round',
            },
          },
        },
        {
          target: 'ac',
          bonusType: 'shield',
          value: 2,
          condition: {
            situation: {
              local:
                'Forgo 2 qualifying nonprimary full attacks for this round',
            },
          },
        },
        {
          target: 'ac',
          bonusType: 'shield',
          value: 3,
          condition: {
            situation: {
              local:
                'Forgo 3 qualifying nonprimary full attacks for this round',
            },
          },
        },
        {
          target: 'ac',
          bonusType: 'shield',
          value: 4,
          condition: {
            situation: {
              local:
                'Forgo 4 qualifying nonprimary full attacks for this round',
            },
          },
        },
        {
          target: 'ac',
          bonusType: 'shield',
          value: 5,
          condition: {
            situation: {
              local:
                'Forgo 5 qualifying nonprimary full attacks for this round',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked: 'Three or more arms',
        },
        {
          ability: 'dexterity',
          min: 21,
          kind: 'ability',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/cc1Jj3os0dY81sno': {
      name: 'Master of Knowledge',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'intelligence',
          min: 17,
          kind: 'ability',
        },
        {
          unchecked: 'Skill Focus (Knowledge [any])',
          kind: 'unchecked',
        },
        {
          unchecked: 'worshiper of Irori',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/cfMjSNPlWH9pwL55': {
      name: 'Pummeling Style',
      modifiers: [],
      prerequisites: [
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          kind: 'unchecked',
          unchecked:
            "base attack bonus +6, brawler's flurry class feature, or flurry of blows class feature",
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/cjbzb4zTZEMWCu5X': {
      name: 'Improved Second Chance',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'intelligence',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/NFxHebU1XhEs5WJh',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/qfC7oCO4ISFFJ2Pq',
          kind: 'feat',
        },
        {
          bab: 11,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/cpGAovhufue6G7bN': {
      name: 'Gruesome Butcher',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Story goal complete: checks against selected hated foes',
            },
          },
        },
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Story goal complete: checks against selected hated foes',
            },
          },
        },
        {
          target: 'skill.sen',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Story goal complete: checks against selected hated foes',
            },
          },
        },
        {
          target: 'skill.sur',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Story goal complete: checks against selected hated foes',
            },
          },
        },
        {
          target: 'skill.kar',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Story goal complete: checks against selected hated foes',
            },
          },
        },
        {
          target: 'skill.kdu',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Story goal complete: checks against selected hated foes',
            },
          },
        },
        {
          target: 'skill.ken',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Story goal complete: checks against selected hated foes',
            },
          },
        },
        {
          target: 'skill.kge',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Story goal complete: checks against selected hated foes',
            },
          },
        },
        {
          target: 'skill.khi',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Story goal complete: checks against selected hated foes',
            },
          },
        },
        {
          target: 'skill.klo',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Story goal complete: checks against selected hated foes',
            },
          },
        },
        {
          target: 'skill.kna',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Story goal complete: checks against selected hated foes',
            },
          },
        },
        {
          target: 'skill.kno',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Story goal complete: checks against selected hated foes',
            },
          },
        },
        {
          target: 'skill.kpl',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Story goal complete: checks against selected hated foes',
            },
          },
        },
        {
          target: 'skill.kre',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Story goal complete: checks against selected hated foes',
            },
          },
        },
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Story goal complete: weapon attack against selected hated foes',
            },
          },
        },
        {
          target: 'damage',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Story goal complete: weapon damage against selected hated foes',
            },
          },
        },
        {
          target: 'skill.sen',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'Identify affiliation with selected hated group',
            },
          },
        },
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'Conceal animosity toward selected hated group',
            },
          },
        },
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'Conceal animosity toward selected hated group',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'You must have been rendered unconscious and left for dead on a battlefield between warring factions or have the Child Soldier or Drafted background',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/cqz3hSaAJFyt3Zcb': {
      name: 'Master Delver',
      modifiers: [
        {
          target: 'skill.kdu',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'To notice traps',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: "Explored part of Cassomir's locker",
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/cyK44btojdJOkGx7': {
      name: 'Eagle Knight Candidate',
      modifiers: [
        {
          target: 'damage',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'Steel Falcons branch: weapon attack target from which you have concealment',
            },
          },
        },
        {
          target: 'damage',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Steel Falcons branch: weapon attack target from which you have total concealment',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          characterLevel: 5,
          kind: 'characterLevel',
        },
        {
          kind: 'unchecked',
          unchecked:
            "convince four different Eagle Knights and either a member of the People's Council or an Andoran town mayor to write letters of commendation on your behalf",
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/d1ztf5KTbWcUIVdi': {
      name: 'Protective Strike',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/2TsDfK0SKC8IGVx4',
          classFeatureName: 'Smite Evil',
          classFeatureClass: 'pf1/ohptcds1d5oG6Bjh',
          kind: 'classFeature',
        },
        {
          bab: 5,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/d5qs4TJ5AdB9OAAv': {
      name: 'Shared Quarry',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/Bs5i98ja24ODe9WL',
          classFeatureName: "Hunter's Bond",
          classFeatureClass: 'pf1/w3wjj6s3N69BsMc3',
          kind: 'classFeature',
        },
        {
          classFeature: 'pf1/5NS7Ec3WhKIkhygg',
          classFeatureName: 'Quarry',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/dDeR8L4cSMfwAlxO': {
      name: 'Two-Weapon Grace',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 15,
          kind: 'ability',
        },
        {
          anyOf: [
            {
              feat: 'pf1-content/VKiygqYNaKA9BkbE',
              kind: 'feat',
            },
            {
              feat: 'pf1-content/lHpkh9WRLYgOP5kA',
              kind: 'feat',
            },
            {
              feat: 'pf1-content/Gux7KiSpRLj6nKxW',
              kind: 'feat',
            },
          ],
        },
        {
          feat: 'pf1/Ee7JHADKEK37tTHs',
          kind: 'feat',
        },
        {
          feat: 'pf1/vWiTqHC4Y3Xn1Pme',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/dGxYT9TB3sSYamDu': {
      name: 'Curse of Vengeance',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Ability to cast at least one spell or spell-like ability with the curse descriptor, worshiper of Calistria',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/dIbKLsAK4nFxTfBV': {
      name: 'Dilettante',
      modifiers: [
        {
          target: 'skill.kar',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Knowledge (arcana): 1–5 ranks, without Skill Focus applying',
            },
          },
        },
        {
          target: 'skill.kdu',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Knowledge (dungeoneering): 1–5 ranks, without Skill Focus applying',
            },
          },
        },
        {
          target: 'skill.ken',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Knowledge (engineering): 1–5 ranks, without Skill Focus applying',
            },
          },
        },
        {
          target: 'skill.kge',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Knowledge (geography): 1–5 ranks, without Skill Focus applying',
            },
          },
        },
        {
          target: 'skill.khi',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Knowledge (history): 1–5 ranks, without Skill Focus applying',
            },
          },
        },
        {
          target: 'skill.klo',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Knowledge (local): 1–5 ranks, without Skill Focus applying',
            },
          },
        },
        {
          target: 'skill.kna',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Knowledge (nature): 1–5 ranks, without Skill Focus applying',
            },
          },
        },
        {
          target: 'skill.kno',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Knowledge (nobility): 1–5 ranks, without Skill Focus applying',
            },
          },
        },
        {
          target: 'skill.kpl',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Knowledge (planes): 1–5 ranks, without Skill Focus applying',
            },
          },
        },
        {
          target: 'skill.kre',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Knowledge (religion): 1–5 ranks, without Skill Focus applying',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: '2 ranks each in 5 different Knowledge skills',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/dIz51jC6UFheVPp1': {
      name: 'Combat Advice',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-355': {
    'pf1-content/daZZaDdI1XjKtM7C': {
      name: 'Storm Soul',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked: 'Cloud or storm giant',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ddPt6AhKSpdqX3Ip': {
      name: 'Imperial Prankster',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: 'lawfulCreatures',
          },
        },
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'Against creatures with the lawful subtype',
            },
          },
        },
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: 'lawfulCreatures',
          },
        },
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'Against creatures with the lawful subtype',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.blf',
          min: 5,
          kind: 'skillRanks',
        },
        {
          alignment: ['CG', 'CN', 'CE'],
          kind: 'alignment',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/de9FzUGuksd92xw1': {
      name: 'Weapon Trick',
      modifiers: [],
      situationalNotes: [{}, {}, {}],
      prerequisites: [
        {
          bab: 1,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/eAroDzSWozgl0Dg7': {
      name: 'Carrion Feeder',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'racial',
          value: 2,
          condition: {
            situation: {
              local: 'Against diseases',
            },
          },
        },
        {
          target: 'saves',
          bonusType: 'racial',
          value: 2,
          condition: {
            situation: {
              local: 'Against ingested poisons',
            },
          },
        },
        {
          target: 'skill.sur',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Finding food only for yourself',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/yAS41rHv0WzDmuRm'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/eFyuvoylwJ6lHg5N': {
      name: 'Foment the Blood',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Channel energy class feature',
          kind: 'unchecked',
        },
        {
          unchecked: 'orc',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/eGb7zPHVQ6cKD7gj': {
      name: 'Punch Through',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 6,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/eLQUV5Hswm8vNLfE': {
      name: 'Skill Focus (Climb)',
      modifiers: [
        {
          target: 'skill.clm',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.clm / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/eYfUrw8uY6ZZc4fo': {
      name: 'Harrying Partners',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Any teamwork feat',
          kind: 'unchecked',
        },
        {
          bab: 6,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/eYlp0y98cTJdNsbs': {
      name: 'Brain Eater',
      modifiers: [
        {
          target: 'skills',
          bonusType: 'insight',
          value: 2,
          condition: {
            situation: {
              local:
                'Within 1 hour after Brain Eater successfully consumes an eligible brain',
            },
          },
        },
        {
          target: 'save.will',
          bonusType: 'insight',
          value: 2,
          condition: {
            situation: {
              local:
                'Within 1 hour after Brain Eater successfully consumes an eligible brain',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Ghoul',
          kind: 'unchecked',
        },
        {
          ability: 'intelligence',
          min: 17,
          kind: 'ability',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ejuZ8Ks96TecyX5t': {
      name: 'Prosperity and Pride',
      modifiers: [
        {
          target: 'skill.apr',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'In a large city or smaller settlement, with fewer than 10 ranks in Appraise',
            },
          },
        },
        {
          target: 'skill.apr',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'In a large city or smaller settlement, with at least 10 ranks in Appraise',
            },
          },
        },
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'In a large city or smaller settlement, with fewer than 10 ranks in Diplomacy',
            },
          },
        },
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'In a large city or smaller settlement, with at least 10 ranks in Diplomacy',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Be a member of House Corcina, or have the Craftsperson, Inheritance, Well-Connected Friend, or Worldshaker background',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/enjkCyGSFmbiu0pa': {
      name: 'Fey Insight',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Interacting with fey, with fewer than 10 ranks in Bluff',
            },
          },
        },
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'Interacting with fey, with at least 10 ranks in Bluff',
            },
          },
        },
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Interacting with fey, with fewer than 10 ranks in Diplomacy',
            },
          },
        },
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'Interacting with fey, with at least 10 ranks in Diplomacy',
            },
          },
        },
        {
          target: 'skill.sen',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Interacting with fey, with fewer than 10 ranks in Sense Motive',
            },
          },
        },
        {
          target: 'skill.sen',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'Interacting with fey, with at least 10 ranks in Sense Motive',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'wisdom',
          min: 13,
          kind: 'ability',
        },
        {
          anyOf: [
            {
              skillRanks: 'skill.kna',
              min: 2,
              kind: 'skillRanks',
            },
            {
              skillRanks: 'skill.kpl',
              min: 2,
              kind: 'skillRanks',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/eo9OTgGyXBLHvkgx': {
      name: 'Shared Manipulation',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'charisma',
          min: 13,
          kind: 'ability',
        },
        {
          race: ['pf1/cCepRrfH5SalFfT4'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-356': {
    'pf1-content/f2WshZMmze9U5mkR': {
      name: 'Smiting Reversal',
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'untyped',
          value: {
            formula: 'max(0, @ability.cha.mod)',
          },
          condition: {
            situation: {
              local:
                'the Smiting Reversal attack of opportunity after an enemy targets you with smite (three uses per day)',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/FUW5mIXHNBBIQ1Sq',
          kind: 'feat',
        },
        {
          feat: 'pf1/8snLqsJN4LLL00Nq',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/f2iCF2zi27HT6dZC': {
      name: 'Lie Low',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/f3r6wtifa8bXlcJG': {
      name: 'Underfoot (APG)',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'dodge',
          value: 4,
          condition: {
            situation: {
              local:
                'moving past larger opponents without provoking attacks of opportunity',
            },
          },
        },
        {
          target: 'ac.other',
          bonusType: 'dodge',
          value: 2,
          condition: {
            situation: {
              local:
                "attacks of opportunity caused by movement within or out of a larger opponent's threatened area",
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/JreaiTHdyWFNj3Tb',
          kind: 'feat',
        },
        {
          feat: 'pf1/R7L4SlGRlnThqFrP',
          kind: 'feat',
        },
        {
          kind: 'unchecked',
          unchecked: 'Small size or smaller',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/f5NWlh7TrEkSCOMR': {
      name: 'Focused Eidolon',
      modifiers: [
        {
          target: 'concentration',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'while adjacent to your eidolon',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Shield ally class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/f6205iAK11nSvJ4h': {
      name: 'Implement Mastery',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/Zpd2gNTIy9U84n79',
          classFeatureName: 'Implements',
          classFeatureClass: 'pf1/5uUzVl0gLZ23vY96',
          kind: 'classFeature',
        },
        {
          classFeature: 'pf1/dv8TDGs9c7h4awY2',
          classFeatureName: 'Mental Focus',
          classFeatureClass: 'pf1/5uUzVl0gLZ23vY96',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/f63OPHzNQGt9Nhi4': {
      name: "Horn Rider's Charge",
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/bdXjKpXnyPC4oT2e',
          kind: 'feat',
        },
        {
          bab: 1,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/f67nU3eGsrLLqyVj': {
      name: 'Stage Combatant',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'the Stage Combatant no-damage attack with a Weapon Focus weapon while at least 1 stamina point remains',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
          kind: 'feat',
        },
        {
          bab: 5,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/f6eUT8iA6W8aVJGP': {
      name: 'Efreeti Style',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'constitution',
          min: 13,
          kind: 'ability',
        },
        {
          ability: 'wisdom',
          min: 15,
          kind: 'ability',
        },
        {
          feat: 'pf1-content/1NiYcDLPZqYUT0Jc',
          kind: 'feat',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          anyOf: [
            {
              bab: 9,
              kind: 'bab',
            },
            {
              classLevel: 'pf1/W8dxwZ1CZiwLKsqr',
              min: 5,
              kind: 'classLevel',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/f8BDCG8XvJlfGfFG': {
      name: 'Quick Steal',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'intelligence',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/NFxHebU1XhEs5WJh',
          kind: 'feat',
        },
        {
          feat: 'pf1/Kbuy0bkPlOYz5yaO',
          kind: 'feat',
        },
        {
          bab: 6,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/f8QVFNPfSBI2aaQx': {
      name: 'Sneaking Precision',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Sneak attack +6d6',
          kind: 'unchecked',
        },
        {
          feat: 'pf1/JNlMhMhcDO8wkXiw',
          kind: 'feat',
        },
        {
          unchecked: 'any critical feat',
          kind: 'unchecked',
        },
        {
          bab: 9,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/f8o2kLU2ZXYAd3fz': {
      name: 'Designated Antagonist',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/GjXeTboo2ZfulGuq',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fARpusOlN7OGXPiU': {
      name: 'Unaging',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/cCepRrfH5SalFfT4'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fCE1fEo64KYoNdp3': {
      name: 'Improved Stench',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Stench universal monster ability',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fCn7TNdREiH7fzuv': {
      name: 'Chokehold',
      modifiers: [
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: -5,
          condition: {
            situation: {
              local:
                'attempting a Chokehold against a grappled opponent no more than one size category larger, without spending stamina',
            },
          },
        },
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: -1,
          condition: {
            situation: {
              local:
                'attempting a Chokehold against a grappled opponent no more than one size category larger, spending 2 stamina points',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/ZmQkRk93nbHxsQSt',
          kind: 'feat',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          anyOf: [
            {
              bab: 6,
              kind: 'bab',
            },
            {
              classLevel: 'pf1/W8dxwZ1CZiwLKsqr',
              min: 5,
              kind: 'classLevel',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fDQ2qPeWQefFBfjR': {
      name: 'Studied Expertise',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Inspirational expertise investigator talent',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fFuCeuATSZFDaTZj': {
      name: 'Shingle Runner',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Acrobatics has fewer than 10 ranks',
            },
          },
        },
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'Acrobatics has at least 10 ranks',
            },
          },
        },
        {
          target: 'skill.clm',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Climb has fewer than 10 ranks',
            },
          },
        },
        {
          target: 'skill.clm',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'Climb has at least 10 ranks',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 12,
          kind: 'ability',
        },
        {
          unchecked: 'Acrobatics',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fG44L53UQrnkacyz': {
      name: 'Penetrating Possession',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked: 'Magic jar as a known spell or spell-like ability',
        },
        {
          ability: 'charisma',
          min: 21,
          kind: 'ability',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fGtXEmUtSsDwWOSB': {
      name: 'Startoss Style',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/8rsFtye3PwM6CKli',
          kind: 'feat',
        },
        {
          unchecked: 'Weapon Focus with the chosen weapon',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fH2aOis8zndL85fw': {
      name: 'Letter Fury',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/bOv30pyHB1gFbSTj'],
          kind: 'race',
        },
        {
          unchecked: 'rage class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fHvNPNa91KL197Qg': {
      name: 'Draconic Glide',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'against sleep effects',
            },
          },
        },
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'against paralysis effects',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/EDwa6PyFqI0cP5Pd',
          kind: 'feat',
        },
        {
          race: ['pf1/LMNzbqGSRAFQFE2Y'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fM3rtAk0wq4AHhxv': {
      name: 'Knockout Artist',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Sneak attack class feature',
          kind: 'unchecked',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fN20UNTmpCcV2dG4': {
      name: 'Arctic Adaptation',
      modifiers: [
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'against creatures with racial Stealth bonuses in snowy conditions',
            },
          },
        },
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'to avoid becoming blinded or dazzled by ice or snow glare',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Favored terrain (cold) class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fOYw1zigQrxAbit5': {
      name: 'Supernal Feast',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'constitution',
          min: 15,
          kind: 'ability',
        },
        {
          race: ['pf1/FHY3oIk5zSOFncJH'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fPaVcekVqNZiQN2d': {
      name: 'Ferocious Resolve',
      modifiers: [
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                "while using Ferocious Resolve's ferocity at negative hit points",
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'constitution',
          min: 13,
          kind: 'ability',
        },
        {
          race: ['pf1/dCAXgdA6Db1Z3ccz'],
          kind: 'race',
        },
        {
          unchecked: 'orc ferocity racial trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fQ47aXiEFLPjdrk6': {
      name: 'Old Cults Awakener',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Old Cults 20 TPA',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fRRkzKgRy5vB7S2V': {
      name: 'Invested Magic',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fTVavapWxJXqNmWB': {
      name: 'Spell Trick',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/4IIOGeT5qafH4HRa',
          classFeatureName: 'Masterful Tricks',
          classFeatureClass: 'pf1/fLU25FvuRWMCSxPP',
          kind: 'classFeature',
        },
        {
          unchecked: 'ability to cast 4th-level mesmerist spells',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fUoPMjOAcW9esoOI': {
      name: 'Expert Explorer',
      modifiers: [
        {
          target: 'skills',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'using exploration rules to detect features in a territory',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              skillRanks: 'skill.kna',
              min: 5,
              kind: 'skillRanks',
            },
            {
              skillRanks: 'skill.sur',
              min: 5,
              kind: 'skillRanks',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fWc1udmTM9KqGKiO': {
      name: 'Victory Through Unity',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'You must have a familiar, and you must either be a member of House Merrosett or have the Initiated or Storied Lineage background',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fY4ZY21RX8cB4w3j': {
      name: 'Energized Wild Shape',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'wisdom',
          min: 19,
          kind: 'ability',
        },
        {
          bab: 6,
          kind: 'bab',
        },
        {
          unchecked: 'wild shape class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fYgxMpeziDF0dwqE': {
      name: 'Collective Recollection',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/faAkso9tXIClBqhZ': {
      name: 'Wasp Familiar',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          alignment: ['CN'],
          kind: 'alignment',
        },
        {
          unchecked: 'worshiper of Calistria',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fcV7our9U1yIXO7h': {
      name: 'Solitary Survivor',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 17,
          kind: 'ability',
        },
        {
          bab: 4,
          kind: 'bab',
        },
        {
          race: ['pf1/dCAXgdA6Db1Z3ccz'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fckcTrSaQ5mpDXsR': {
      name: 'Auspicious Birth',
      modifiers: [
        {
          target: 'save.ref',
          bonusType: 'luck',
          value: 1,
          condition: {
            situation: {
              local: 'Auspicious Birth: Apparent Retrograde was chosen',
            },
          },
        },
        {
          target: 'ac.other',
          bonusType: 'dodge',
          value: 1,
          condition: {
            situation: {
              local:
                'Auspicious Birth: Meteor Shower was chosen; resisting ranged attack 2 in the round before the start of your next turn',
            },
          },
        },
        {
          target: 'ac.other',
          bonusType: 'dodge',
          value: 2,
          condition: {
            situation: {
              local:
                'Auspicious Birth: Meteor Shower was chosen; resisting ranged attack 3 in the round before the start of your next turn',
            },
          },
        },
        {
          target: 'ac.other',
          bonusType: 'dodge',
          value: 3,
          condition: {
            situation: {
              local:
                'Auspicious Birth: Meteor Shower was chosen; resisting ranged attack 4 in the round before the start of your next turn',
            },
          },
        },
        {
          target: 'ac.other',
          bonusType: 'dodge',
          value: 4,
          condition: {
            situation: {
              local:
                'Auspicious Birth: Meteor Shower was chosen; resisting ranged attack 5 or later in the round before the start of your next turn',
            },
          },
        },
        {
          target: 'skills',
          bonusType: 'insight',
          value: 2,
          condition: {
            situation: {
              local:
                'Auspicious Birth: Passing Comet was chosen; using an occult skill unlock',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Must be taken at 1st level',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ffp2MgF3q4KpeFMD': {
      name: 'Nemesis',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked:
            'You must have at least one enemy who wishes to cause you great harm',
          kind: 'unchecked',
        },
        {
          kind: 'unchecked',
          unchecked:
            'If you have multiple enemies, the GM may keep the specific nemesis secret, or have many of your enemies work together against you',
        },
        {
          kind: 'unchecked',
          unchecked:
            'If your nemesis is not already a challenging foe, it either advances in strength to become a challenging foe or allies with others to achieve a higher challenge rating',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fgEKN4n5u2xzFa8g': {
      name: 'Expert Boarder',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: "climbing or swinging on a rope or ship's rigging",
            },
          },
        },
        {
          target: 'skill.clm',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: "climbing or swinging on a rope or ship's rigging",
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Affiliated with the Gray Corsairs',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fgPH8WVOMPxmvoAc': {
      name: 'Resolute Rager',
      modifiers: [],
      situationalNotes: [
        {
          target: 'saves',
          situation: 'fear',
        },
      ],
      prerequisites: [
        {
          unchecked: 'Orc',
          kind: 'unchecked',
        },
        {
          unchecked: 'rage class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fiuvsvDkSguIkd3V': {
      name: 'Hard-Headed',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'attack rolls using a helmet',
            },
          },
        },
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'combat maneuver checks using a helmet',
            },
          },
        },
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'against spells or special abilities that cause staggered or stunned',
            },
          },
        },
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'Hard-Headed: spending 1 stamina point before saving against a spell or special ability that causes staggered or stunned',
            },
          },
          stacksWithinEntry: true,
        },
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Hard-Headed: spending 2 stamina points before saving against a spell or special ability that causes staggered or stunned',
            },
          },
          stacksWithinEntry: true,
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 1,
          kind: 'bab',
        },
        {
          race: ['pf1/nEltI9y37rKJTeWo'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fn5AvVRuBgETl25B': {
      name: 'Touvette Defender',
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'morale',
          value: 4,
          condition: {
            situation: {
              local:
                'the once-per-day Touvette Defender smite against a noncitizen within Touvette',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Touvette affinity',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fncsOcMZZ8iufmLY': {
      name: 'Telepathic Distraction',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'charisma',
          min: 15,
          kind: 'ability',
        },
        {
          unchecked: 'serpentfolk',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fooInDdqhjKh9S63': {
      name: 'Craft Shoddy Item',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: '1 rank in appropriate Craft skill',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/foytNYMmsvpjYOQ8': {
      name: 'Rending Fury',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 6,
          kind: 'bab',
        },
        {
          unchecked: 'rend special attack',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fpAfwzcjnHJxXfij': {
      name: 'Sliding Axe Throw',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          bab: 1,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fpjstd1hMkQytnN0': {
      name: 'Surprise Strike',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/witYarhLcitwPfdM',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/GRDwQqsvtspPHrHj',
          kind: 'feat',
        },
        {
          bab: 6,
          kind: 'bab',
        },
        {
          race: ['pf1/Hf31mrYb3uucNyLO'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fqZym8k7Q2WhKwFy': {
      name: 'Brood Defender',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/JSPFo2fBkNlrtVqi',
          kind: 'feat',
        },
        {
          feat: 'pf1/h9nHYLxXvIXBTmup',
          kind: 'feat',
        },
        {
          race: ['pf1/4i8qiF2QnGnPOyKC'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ft149JvGjJ7Cn3eP': {
      name: 'Hidden Presence',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              ability: 'intelligence',
              min: 17,
              kind: 'ability',
            },
            {
              ability: 'charisma',
              min: 17,
              kind: 'ability',
            },
          ],
        },
        {
          kind: 'unchecked',
          unchecked: 'ability to cast possession or greater possession',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fu7BP2GeTayXIL02': {
      name: 'Draconic Paragon',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'against sleep effects',
            },
          },
        },
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'against paralysis effects',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/EDwa6PyFqI0cP5Pd',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/PzwcPJPD4saDXt0c',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/fHvNPNa91KL197Qg',
          kind: 'feat',
        },
        {
          characterLevel: 10,
          kind: 'characterLevel',
        },
        {
          race: ['pf1/LMNzbqGSRAFQFE2Y'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fuZcHmtLIVxry2no': {
      name: 'Blasting Charge',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 7,
          kind: 'bab',
        },
        {
          unchecked: 'ability to cast 2nd-level bloodrager spells',
          kind: 'unchecked',
        },
        {
          classFeature: 'pf1/5op6M5xchCJNsYRt',
          classFeatureName: 'Bloodrage',
          classFeatureClass: 'pf1/E27lMw9YNOAjS009',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fuz9WgSP5mgz2dgy': {
      name: 'Knowledgeable Spellcaster',
      modifiers: [
        {
          target: 'casterLevel',
          bonusType: 'untyped',
          value: 3,
          condition: {
            situation: {
              local:
                'spell resistance check against the creature identified using the chosen Knowledge skill, giving up one piece of information',
            },
          },
        },
        {
          target: 'casterLevel',
          bonusType: 'untyped',
          value: 5,
          condition: {
            situation: {
              local:
                'spell resistance check against the creature identified using the chosen Knowledge skill with at least 10 ranks, giving up two pieces of information',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked:
            'Knowledge (arcana, dungeoneering, local, nature, planes, or religion) 5 ranks',
          kind: 'unchecked',
        },
        {
          casterLevel: 7,
          kind: 'casterLevel',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fx5MVO1TD33R4vwi': {
      name: 'Wyvern Fury Style',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          proficiency: {
            baseType: 'whip',
          },
          kind: 'proficiency',
        },
        {
          skillRanks: 'skill.acr',
          min: 3,
          kind: 'skillRanks',
        },
        {
          kind: 'unchecked',
          unchecked:
            "brawler's flurry class feature or flurry of blows class feature",
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fxCpRSV2qHWxhqfq': {
      name: 'Azata Sprint',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/lxDJhpqwtR3J4UXx',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/ENjkpTWbbNAHEoi2',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/VW6EZdtpT2QRIfAG',
          kind: 'feat',
        },
        {
          feat: 'pf1/JreaiTHdyWFNj3Tb',
          kind: 'feat',
        },
        {
          feat: 'pf1/R7L4SlGRlnThqFrP',
          kind: 'feat',
        },
        {
          feat: 'pf1/9p0aAtCyLdcwnftS',
          kind: 'feat',
        },
        {
          bab: 10,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fxCtqefm2Tv6VwKt': {
      name: 'Charge Through',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/go4xOiSUP8R1QJ5N',
          kind: 'feat',
        },
        {
          feat: 'pf1/FUW5mIXHNBBIQ1Sq',
          kind: 'feat',
        },
        {
          bab: 1,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fxiP8tcuwUepg5k6': {
      name: 'Improved Bestial Transformation',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Vampire',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fyP8yuS4Wd8RxV5r': {
      name: 'Skill Focus (Artistry)',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fyqn8fgNDAcIYFDu': {
      name: 'Mental Stare',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/40X1l46RRbJE02qU',
          classFeatureName: 'Hypnotic Stare',
          classFeatureClass: 'pf1/fLU25FvuRWMCSxPP',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/fzNC6Iq7Nad9rovF': {
      name: 'Pack Intimidation',
      modifiers: [
        {
          target: 'skill.int',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local:
                'demoralizing a foe with 1 allies who have Pack Intimidation within 30 feet',
            },
          },
        },
        {
          target: 'skill.int',
          bonusType: 'circumstance',
          value: 4,
          condition: {
            situation: {
              local:
                'demoralizing a foe with 2 allies who have Pack Intimidation within 30 feet',
            },
          },
        },
        {
          target: 'skill.int',
          bonusType: 'circumstance',
          value: 6,
          condition: {
            situation: {
              local:
                'demoralizing a foe with 3 or more allies who have Pack Intimidation within 30 feet',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/dCAXgdA6Db1Z3ccz'],
          kind: 'race',
        },
        {
          unchecked: 'intimidating racial trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/g0bha9hOJKDaBzhk': {
      name: 'Efreeti Touch',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'constitution',
          min: 15,
          kind: 'ability',
        },
        {
          ability: 'wisdom',
          min: 17,
          kind: 'ability',
        },
        {
          feat: 'pf1-content/f6eUT8iA6W8aVJGP',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/z94ffSZLIiZkZjl1',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/1NiYcDLPZqYUT0Jc',
          kind: 'feat',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          anyOf: [
            {
              bab: 13,
              kind: 'bab',
            },
            {
              classLevel: 'pf1/W8dxwZ1CZiwLKsqr',
              min: 11,
              kind: 'classLevel',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/g4NJK0LglC0s5zy8': {
      name: 'Cornugon Shield',
      modifiers: [
        {
          target: 'ac.other',
          bonusType: 'shield',
          value: 1,
          condition: {
            situation: {
              local:
                'wielding a spiked chain without fighting defensively or using total defense',
            },
          },
        },
        {
          target: 'ac.other',
          bonusType: 'shield',
          value: 2,
          condition: {
            situation: {
              local:
                'wielding a spiked chain while fighting defensively or using total defense',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 15,
          kind: 'ability',
        },
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
          choice: 'spiked chain',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/g4dygpwC8Fk6l8fe': {
      name: 'Devotion against the Unnatural',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Animal companion',
          kind: 'unchecked',
        },
        {
          unchecked: 'devotion special ability',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/g4tQaWTMizPf7Qng': {
      name: 'Risky Striker',
      modifiers: [
        {
          target: 'ac.other',
          bonusType: 'untyped',
          value: {
            formula: '-1 - floor(@bab / 4)',
          },
          condition: {
            situation: {
              local:
                'Risky Striker chosen during a melee attack action or full attack, until your next turn',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 1,
          kind: 'bab',
        },
        {
          race: ['pf1/Hf31mrYb3uucNyLO'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/g6xBoz15NvQWCRCz': {
      name: 'Jinxed Spell',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Any two metamagic feats',
          kind: 'unchecked',
        },
        {
          unchecked: 'Halfling Jinx trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/g9UgoxrvvWuoYGfZ': {
      name: 'Snuffing Spell',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gAu5T1E3DYT5aZ3X': {
      name: 'Storm Warrior',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/daZZaDdI1XjKtM7C',
          kind: 'feat',
        },
        {
          kind: 'unchecked',
          unchecked: 'cloud or storm giant',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gAznukMqi8ttl8L1': {
      name: 'Eldritch Aid',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          casterLevel: 1,
          kind: 'casterLevel',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gBojuiDsSEz6hxTH': {
      name: "Drunkard's Recovery",
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'constitution',
          min: 13,
          kind: 'ability',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gCKYnpTqxnbublRb': {
      name: 'Divine Interference',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Divine spellcaster',
          kind: 'unchecked',
        },
        {
          casterLevel: 10,
          kind: 'casterLevel',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gCQSBfdZ95SpnlUd': {
      name: 'Storm of Arrows',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Hail of arrows class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gENatngTWirdAAfz': {
      name: 'Focused Worker',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gFjy5w5Mq8GthoGD': {
      name: 'Vast Spell',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          casterLevel: 3,
          kind: 'casterLevel',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gGx5DrPAWiFc0WOt': {
      name: 'Martial Dominance',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 5,
          kind: 'bab',
        },
        {
          skillRanks: 'skill.int',
          min: 1,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gKsH7B12x0Rhlqb3': {
      name: 'Cooperative Swarmer',
      modifiers: [
        {
          target: 'ac.other',
          bonusType: 'shield',
          value: 2,
          condition: {
            situation: {
              local:
                'sharing a square with a larger ally using Cooperative Swarmer',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Swarming racial trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gLis1IzmYmg0bUN6': {
      name: 'Unusual Heritage (Changeling)',
      modifiers: [
        {
          target: 'concentration',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'within 30 feet of at least two other changelings, fewer than two of whom have Unusual Heritage',
            },
          },
        },
        {
          target: 'concentration',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'within 30 feet of at least two other changelings who have Unusual Heritage',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/9FBT6uqlRgaw9gug'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gLs5eNBILbQUq33O': {
      name: 'Flying Tackle',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/go4xOiSUP8R1QJ5N',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gNuknTeASib69yIs': {
      name: 'Blissful Spell',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gOf4s0CoELJVx1gj': {
      name: 'Summon Neutral Monster',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'alignment',
          alignment: ['CN', 'LN', 'N'],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gQaZKfqEGPjFVMFp': {
      name: 'Thicket Channel',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Channel energy 7d6',
          kind: 'unchecked',
        },
        {
          unchecked: 'worshiper of Erastil',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gTRmenU8yrgPTswb': {
      name: 'Undermining Exploit',
      modifiers: [
        {
          target: 'cmb',
          bonusType: 'insight',
          value: 4,
          condition: {
            situation: {
              local:
                'against opponents occupying rocky difficult terrain such as rubble, broken ground, or steep stairs',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.kdu',
          min: 4,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gTmSnfMnPmDVkdOj': {
      name: 'Curative Mastery',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.umd',
          min: 1,
          kind: 'skillRanks',
        },
        {
          unchecked: 'base Fortitude bonus +2',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gTrLKWvfLbvBvWFL': {
      name: 'Turn Undead (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/O7Dn4bXZtMW0UstG',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gTvzsoU0bc6XZ8dV': {
      name: 'Favored Animal Focus',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Animal companion class feature',
          kind: 'unchecked',
        },
        {
          classFeature: 'pf1/4r83TfLHXrRmXtIn',
          classFeatureName: 'Animal Focus',
          classFeatureClass: 'pf1/Immo2BuSe5WGdRW9',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gUGpRrwpYXqaoxh1': {
      name: 'Seething Hatred',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/JnXrphJlr1ULx1MK',
          classFeatureName: 'Studied Target',
          classFeatureClass: 'pf1/cOY76lMUkupH534m',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gVzjGq0jWZrlWm48': {
      name: 'Wolf Style',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'wisdom',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.kna',
          min: 3,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gWM8gUOYaAhj9cNK': {
      name: 'Banish Possessor',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gagxv8M42Z8M0hvW': {
      name: 'Sidestep',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/JreaiTHdyWFNj3Tb',
          kind: 'feat',
        },
        {
          feat: 'pf1/R7L4SlGRlnThqFrP',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gbbz6IaCXGK6AGzH': {
      name: 'Boar Shred',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/zNP31vRQbRDWjBy9',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/14LVyS60Qg1McdDO',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.int',
          min: 9,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gdK48pqTMU4PCHYN': {
      name: 'Dimensional Disruption',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              feat: 'pf1/QvlxYVVsBDlykPKe',
              kind: 'feat',
            },
            {
              feat: 'pf1/QaMwiDFQdDwycTUO',
              kind: 'feat',
            },
          ],
        },
        {
          feat: 'pf1-content/nzhy9W2TW16sSspK',
          kind: 'feat',
        },
        {
          feat: 'pf1/h9nHYLxXvIXBTmup',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/s37YnyzMEl6K7YHQ',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.spl',
          min: 8,
          kind: 'skillRanks',
        },
        {
          classFeature: 'pf1/mpe3JHJMINddqLWr',
          classFeatureName: 'Arcane Pool',
          classFeatureClass: 'pf1/xZLcyrEKYZoJPS2k',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ggHoBrRoLXJSozSQ': {
      name: 'Favored Judgment',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'wisdom',
          min: 13,
          kind: 'ability',
        },
        {
          classFeature: 'pf1/qI4IouTn4uvDPSXv',
          classFeatureName: 'Judgment',
          classFeatureClass: 'pf1/Fv3FbmXptuDRiL5y',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ggykdmVsisYt7cKS': {
      name: 'Stick-Fighting Counter',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/lo2hoXCMbESWV4em',
          kind: 'feat',
        },
        {
          bab: 4,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/giE3eaeMHgHVapPd': {
      name: 'Combat Stamina',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 1,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gjNjS5Rx3aaaJPLk': {
      name: 'Juke',
      modifiers: [
        {
          target: 'ac.other',
          bonusType: 'dodge',
          value: 4,
          condition: {
            situation: {
              local:
                'against the opponent charging you, without a readied brace weapon against a charging foe',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/JreaiTHdyWFNj3Tb',
          kind: 'feat',
        },
        {
          feat: 'pf1/R7L4SlGRlnThqFrP',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/gagxv8M42Z8M0hvW',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gjvglVvpI6m9eaxb': {
      name: 'Deadly Horns',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 1,
          kind: 'bab',
        },
        {
          race: ['pf1/nVjKDLZSRONzYm8f'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gl54QrYzeHDar4Iv': {
      name: 'Claw Wrench',
      modifiers: [
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: -5,
          condition: {
            situation: {
              local:
                'Claw Wrench against a creature grappling another creature via grab',
            },
          },
        },
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Claw Wrench readied against a bite attack',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/ZmQkRk93nbHxsQSt',
          kind: 'feat',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/glm6vYbIvkxHBMBy': {
      name: 'Deathless Zealot',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 13,
          kind: 'ability',
        },
        {
          ability: 'constitution',
          min: 17,
          kind: 'ability',
        },
        {
          anyOf: [
            {
              race: ['pf1/JOuAdPAOTat7d5v6'],
              kind: 'race',
            },
            {
              race: ['pf1/dCAXgdA6Db1Z3ccz'],
              kind: 'race',
            },
          ],
        },
        {
          feat: 'pf1-content/J0OrSFwDOvp2XNgJ',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/uutpCVadAutfuCHi',
          kind: 'feat',
        },
        {
          feat: 'pf1/O0e0UCim27GPKFuW',
          kind: 'feat',
        },
        {
          feat: 'pf1/ehqx8txNRGMaNOPt',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/bX7KwmeNRQv2tBTh',
          kind: 'feat',
        },
        {
          bab: 12,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gn9coG3rA1djqnNi': {
      name: 'Weapon Bearer',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          characterLevel: 4,
          kind: 'characterLevel',
        },
        {
          unchecked: 'proficient with all martial weapons',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gnEE86ZNuZDQVIVW': {
      name: 'Deadly Troupe',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'circumstance',
          value: 4,
          condition: {
            situation: {
              local:
                'feinting against a foe threatened by an ally who also has Deadly Troupe',
            },
          },
        },
        {
          target: 'skill.blf',
          bonusType: 'circumstance',
          value: 4,
          condition: {
            situation: {
              local:
                'creating a diversion to hide from a foe threatened by an ally who also has Deadly Troupe',
            },
          },
        },
        {
          target: 'skill.acr',
          bonusType: 'circumstance',
          value: 4,
          condition: {
            situation: {
              local:
                'moving through the threatened squares of a foe threatened by an ally who also has Deadly Troupe',
            },
          },
        },
        {
          target: 'cmb',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local:
                'stealing from a foe threatened by an ally who also has Deadly Troupe',
            },
          },
        },
        {
          target: 'cmb',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local:
                'dirty trick against a foe threatened by an ally who also has Deadly Troupe',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked: 'Perform (act) or Perform (dance) 3 ranks',
        },
        {
          unchecked: 'human (Varisian)',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gpHQYsS62Pt945AW': {
      name: 'Critical Mastery (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/QPCkumnUx0drEa5J',
          kind: 'feat',
        },
        {
          feat: 'pf1/lRWXptGqGabk1vfH',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gqzcsS976aWvaGHA': {
      name: "Poisoner's Channel",
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Channel energy 3d6',
          kind: 'unchecked',
        },
        {
          unchecked: 'worshiper of Norgorber',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gsIJoSzfex2hHYPg': {
      name: 'Bounding Step',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'to keep your balance',
            },
          },
        },
        {
          target: 'save.ref',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'to avoid falling',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 15,
          kind: 'ability',
        },
        {
          feat: 'pf1/VMVAqGze4cs3naya',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gt8i0slZbAxG6lTb': {
      name: 'Improved Awesome Throw',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 25,
          kind: 'ability',
        },
        {
          feat: 'pf1-content/njTfIeFUlODWz8kC',
          kind: 'feat',
        },
        {
          feat: 'pf1/XGvS0hHv58XAeQij',
          kind: 'feat',
        },
        {
          kind: 'unchecked',
          unchecked: 'Throw Anything or rock throwing',
        },
        {
          kind: 'unchecked',
          unchecked: 'size Large or larger',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/gtX9G5wW8v27NHX8': {
      name: 'Murky Spell',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
} as const;

export const batchAdmission = {
  'feats-348': {
    'Ambuscading Spell': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Armor Material Expertise': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Bull-Catcher Style': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Charging Hurler': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Derro Magister': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Draconic Heritage': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Draconic Manifestation': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    Enforcer: {
      assessment: 'confirmed',
      batchGate: 'admitted',
      releaseGate: 'admitted',
    },
    'Favored Enemy Spellcasting': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Ferocious Feint': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Hellknights Obedience': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Holy Water Assault': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Improved Improvisation': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Improved Stonecunning': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    Improvisation: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Lastwall Phalanx': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    "Marksman's Utility": {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Master Sniper': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Measure Foe': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Rat Stack': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Regenerate Muscles': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Secret Language': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Sisterhood Rampart': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Sure Grasp': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Sure-Footed': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Witch Knife (Mythic)': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
  },
  'feats-349': {
    'Advanced Ranger Trap': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Aquadynamic Focus': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Combat Rhythm': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    Confabulist: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Corsair of Taldor': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Demon Grafter': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Dispel Synergy': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    Dragonheart: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Earth Child Style': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    Expressionless: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Focused Plant Expertise': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Hellcat Stealth': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Improved Mounted Archery': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Improved Wilding Strike': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Light Gravity Acclimation': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Moonlight Stalker': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Natural Poison Harvester': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Octopus Focus': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Practiced Leadership': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Skill Focus (Linguistics)': {
      assessment: 'confirmed',
      batchGate: 'admitted',
      releaseGate: 'admitted',
    },
    'Spell Bane': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Strike True': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Tenacious Hunter': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
  },
  'feats-350': {
    'Barracuda Style': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Camouflaged Trap': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Canny Tumble': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    Citystep: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Climbing Vine': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    "Erastil's Blessing": {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Extend the Bulwark': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Fanged Crown Massacre': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Feral Combat Training': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Finesse Shot': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Got Your Back': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Grow Plant Creature': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Gruesome Shapechanger': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Horn of the Criosphinx': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Improved Studied Combatant': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Lifeless Gaze': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Lingering Spell-Like Ability': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Merciless Magic': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Secret Signs': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Signature Strike Style': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Skill Focus (Knowledge [Engineering])': {
      assessment: 'confirmed',
      batchGate: 'admitted',
      releaseGate: 'admitted',
    },
    'Stone Shroud': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
  },
  'feats-351': {
    'All-Consuming Swing': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Azata Style': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Bullseye Shot': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Careful Flyer': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Close-Quarters Thrower': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Cornugon Trip': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Cry Challenge': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    Demonologist: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Extreme Mood Swings': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Improved Armor Focus': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Mark of the Devoted': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Mobile Fortress': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Phantom Ally': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    "Protector's Strike": {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Realistic Likeness': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Shapeless Familiar': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Skill Focus (Bluff)': {
      assessment: 'confirmed',
      batchGate: 'admitted',
      releaseGate: 'admitted',
    },
    'Skill Focus (Knowledge [Arcana])': {
      assessment: 'confirmed',
      batchGate: 'admitted',
      releaseGate: 'admitted',
    },
    'Skill Focus (Knowledge [Nature])': {
      assessment: 'confirmed',
      batchGate: 'admitted',
      releaseGate: 'admitted',
    },
    'Swordplay Deflection': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Tandem Evasion': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Tenacious Transmutation': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Verdant Step': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    Warmonger: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    "Winter's Strike": {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
  },
  'feats-352': {
    'Ancestral Weapon Mastery': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Dwarven Hatred Style': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Fey Friend': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Flaying Critical': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Flickering Step': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Fury of the Tainted': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Glorious Blaze': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Improved Punishing Step': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Improved Weapon of the Chosen': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Lingering Breath': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    Peacemaker: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    "Scavenger's Eye": {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Skill Focus (Ride)': {
      assessment: 'confirmed',
      batchGate: 'admitted',
      releaseGate: 'admitted',
    },
    'Skill Focus (Survival)': {
      assessment: 'confirmed',
      batchGate: 'admitted',
      releaseGate: 'admitted',
    },
    'Skill Focus (Swim)': {
      assessment: 'confirmed',
      batchGate: 'admitted',
      releaseGate: 'admitted',
    },
    'Stable Gallop': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Targeted Blow': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    Torchbearer: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'True Deception': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Unconquerable Resolve': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Warrior Priest': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
  },
  'feats-353': {
    'Artifact Hunter': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Brutal Grappler': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Clarifying Channel': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    Client: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Demonic Nemesis': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Dragon Roar': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Ghost Whisperer': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Gory Finish': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Incorporeal Intuition': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    Ironhide: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Lead from the Back': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    Taunt: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
  },
  'feats-354': {
    'Breadth of Experience': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Combat Advice': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Consecrate Spell': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Coven Caster': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Curse of Vengeance': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Dampen Presence': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    "Death's Suitor": {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    Dilettante: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Eagle Knight Candidate': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Gruesome Butcher': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Improved Second Chance': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    Liberator: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Marked for Glory': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Master Delver': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Master of Knowledge': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Multiweapon Defense': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Noble Impostor': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Protective Strike': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Pummeling Style': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Shared Quarry': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    "Summoner's Call": {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Twin Thunders Flurry': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Two-Weapon Grace': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Vigilant Eidolon': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Weather Eye': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
  },
  'feats-355': {
    'Brain Eater': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Carrion Feeder': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Fey Insight': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Foment the Blood': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Harrying Partners': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Imperial Prankster': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Prosperity and Pride': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Punch Through': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Shared Manipulation': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Skill Focus (Climb)': {
      assessment: 'confirmed',
      batchGate: 'admitted',
      releaseGate: 'admitted',
    },
    'Weapon Trick': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
  },
  'feats-356': {
    'Blissful Spell': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Cornugon Shield': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Deadly Horns': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Deadly Troupe': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Devotion against the Unnatural': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Draconic Glide': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Draconic Paragon': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Eldritch Aid': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Favored Animal Focus': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Hard-Headed': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    Juke: {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Pack Intimidation': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    "Poisoner's Channel": {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Risky Striker': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Shingle Runner': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Skill Focus (Artistry)': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Storm Warrior': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Studied Expertise': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
    'Summon Neutral Monster': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Telepathic Distraction': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'held',
    },
    'Underfoot (APG)': {
      assessment: 'unresolved',
      batchGate: 'held',
      releaseGate: 'admitted',
    },
  },
} as const;
