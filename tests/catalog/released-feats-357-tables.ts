// pbl-released-feats-4 (PRD #251): the literal tables of
// released-feats-357.test.ts, captured at 16e682f7 by
// ep-orch/mvp-20261023/pbl-released-feats-4/generate-tables.mts; nothing here
// is read from a record, a store file or an import at test time.
//
// - `batchFields`: for every key the test imports that has a row in a
//   batch preview of feats-357 to feats-366 (by that batch), its name and its
//   rule-bearing fields as the preview row held them, which the batch proofs
//   bound the import to (where the importer now emits another value, the
//   importer's: Banner of Doom's prerequisites, which the whole store
//   resolves to the Banner class feature): the fields of
//   `ruleBearingFields` present on the
//   row (Situational Notes without their text) and those of
//   `ruleBearingDetailFields` in `detail`. `incidentalFields` and
//   `incidentalDetailFields` are the other fields of an imported feat
//   (importedCatalogEntrySchema); a field in neither list failed the
//   capture, and fails the test.
// - `batchGate`: for each named feat, the release gate's result on the
//   released import with the committed notice register: its class and, for
//   a feat it does not admit, the gate row's missing notices where it has
//   any, else the hold id or the dependency key its reason names
//   (`GateExpectation`, `expectGateResult` in released-buff-sheet.ts).
//   A feat is in it only where a whole-store import of the same keys gives
//   it the same result.
// - `importedWithoutRow` (fix r1): every key the test's import emits that
//   has no row in a batch preview of feats-357 to feats-366, with its name
//   and kind: the references' classes, class features, races, racial traits
//   and feats of other batches, and what the importer emits with them. No
//   preview of these batches holds them, so they have no row; the test
//   requires each emitted entry to be in `batchFields` or here, not both.

import type { GateExpectation } from './released-buff-sheet';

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
  'feats-357': {
    'pf1-content/gz25EqiQRBU3Z503': {
      name: 'Survivor',
      modifiers: [],
      situationalNotes: [{}, {}],
      prerequisites: [
        {
          ability: 'constitution',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/O0e0UCim27GPKFuW',
          kind: 'feat',
        },
        {
          feat: 'pf1/ehqx8txNRGMaNOPt',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/h9xasCazltvi7Kga': {
      name: 'Swamp Dweller',
      modifiers: [
        {
          target: 'skill.swm',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Swim has fewer than 10 ranks',
            },
          },
        },
        {
          target: 'skill.swm',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'Swim has at least 10 ranks',
            },
          },
        },
        {
          target: 'skill.swm',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Swamp Dweller: in marshy terrain with fewer than 10 Swim ranks (doubles the bonus)',
            },
          },
          stacksWithinEntry: true,
        },
        {
          target: 'skill.swm',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'Swamp Dweller: in marshy terrain with at least 10 Swim ranks (doubles the bonus)',
            },
          },
          stacksWithinEntry: true,
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 13,
          kind: 'ability',
        },
        {
          unchecked: 'must have visited the Hao Jin Tapestry',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/hB9CJlHZ0cTfKBrc': {
      name: 'Point-Blank Shot (Mythic)',
      modifiers: [
        {
          target: 'attack.ranged',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: 'within30ft',
          },
        },
        {
          target: 'damage.ranged',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: 'within30ft',
          },
        },
      ],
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
    'pf1-content/hD1m5lZyYktfpt6h': {
      name: 'Mighty Bite',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 6,
          kind: 'bab',
        },
        {
          unchecked: 'bite attack',
          kind: 'unchecked',
        },
        {
          unchecked: 'rend',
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
    'pf1-content/hEQUR5oe3btRIlZB': {
      name: 'Esoteric Abjuration',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/hGoai3uMNNbpXepr': {
      name: 'Swamper',
      modifiers: [
        {
          target: 'skill.clm',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.swm',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Acrobatics checks to maintain your balance when moving across a slippery surface',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Favored terrain (swamp) class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/hKUr4z34XChiYgY1': {
      name: 'Elemental Strike',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              race: ['pf1/TPHe88Yhy4SsDpKo'],
              kind: 'race',
            },
            {
              race: ['pf1/4qEXPDlfIj1cIvCe'],
              kind: 'race',
            },
            {
              race: ['pf1/pbX1xj9Z0ZhUfKvZ'],
              kind: 'race',
            },
            {
              race: ['pf1/iqJvhd7NbmybUl0y'],
              kind: 'race',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/hUCZgoyZhTmh4Tjk': {
      name: 'Swarm Scatter',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/hUZ1tHuQJUL9RABs': {
      name: 'Spider Summoner',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            "Ability to cast summon monster or summon nature's ally spells, drow",
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/hYjTavS29zXWVwIq': {
      name: 'Shielded Caster',
      modifiers: [
        {
          target: 'concentration',
          bonusType: 'competence',
          value: 4,
          condition: {
            situation: {
              local:
                'Shielded Caster: adjacent to an ally who also has this feat',
            },
          },
        },
        {
          target: 'concentration',
          bonusType: 'competence',
          value: 1,
          condition: {
            situation: {
              local:
                'Shielded Caster: adjacent ally with this feat wields a buckler or light shield',
            },
          },
          stacksWithinEntry: true,
        },
        {
          target: 'concentration',
          bonusType: 'competence',
          value: 2,
          condition: {
            situation: {
              local:
                'Shielded Caster: adjacent ally with this feat wields a heavy or tower shield',
            },
          },
          stacksWithinEntry: true,
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ha1lYbP2D9octSFB': {
      name: 'Flumefire Rage',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'charisma',
          min: 15,
          kind: 'ability',
        },
        {
          anyOf: [
            {
              classFeature: 'pf1/5op6M5xchCJNsYRt',
              classFeatureName: 'Bloodrage',
              classFeatureClass: 'pf1/E27lMw9YNOAjS009',
              kind: 'classFeature',
            },
            {
              classFeature: 'pf1/x9TM9MHoUl4cv9Ht',
              classFeatureName: 'Elemental Focus',
              classFeatureClass: 'pf1/vh9TZBE6BRu9sCfE',
              kind: 'classFeature',
            },
            {
              feat: 'pf1-content/HZcLHUmCoWirryD0',
              choice: 'evocation',
              kind: 'feat',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/hbpk7wGKuFkRcnv1': {
      name: 'Deadhand Initiate',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                "Deadhand Initiate: using Deadhand Style with at least 1 ki point, against fear effects (raises the style's +2 to +4)",
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'wisdom',
          min: 19,
          kind: 'ability',
        },
        {
          feat: 'pf1-content/kBkmZgyx48oDzYNY',
          kind: 'feat',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.kre',
          min: 6,
          kind: 'skillRanks',
        },
        {
          unchecked: 'ki pool class feature',
          kind: 'unchecked',
        },
        {
          unchecked: 'nongood alignment',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/heUJkYInhlv0pgH6': {
      name: 'Reckless Rage',
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'untyped',
          value: -1,
          condition: {
            situation: {
              local:
                'Reckless Rage: using Power Attack while raging or using raging song',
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
                'Reckless Rage: using Power Attack while raging or using raging song',
            },
          },
        },
        {
          target: 'damage.melee',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Reckless Rage: using Power Attack while raging or using raging song, with a primary-hand weapon wielded in one hand or a primary natural weapon that does not add 1-1/2 times Strength (Power Attack +2)',
            },
          },
        },
        {
          target: 'damage.melee',
          bonusType: 'untyped',
          value: 3,
          condition: {
            situation: {
              local:
                'Reckless Rage: using Power Attack while raging or using raging song, with a two-handed weapon, a one-handed weapon wielded in two hands, or a primary natural weapon that adds 1-1/2 times Strength (Power Attack +50%)',
            },
          },
        },
        {
          target: 'damage.melee',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'Reckless Rage: using Power Attack while raging or using raging song, with an off-hand weapon or secondary natural weapon (Power Attack -50%)',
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
          kind: 'unchecked',
          unchecked: 'rage or raging song class feature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/hg5PNIV8c5SoeChq': {
      name: 'Stalwart',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/O0e0UCim27GPKFuW',
          kind: 'feat',
        },
        {
          feat: 'pf1/ehqx8txNRGMaNOPt',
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
    'pf1-content/hjFUkw4s4OA2YMQK': {
      name: 'Kinslayer',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Knowledge 3 ranks (see special)',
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
    'pf1-content/hoVLLjBl3gBYh885': {
      name: 'Stance of the Xorn',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'wisdom',
          min: 15,
          kind: 'ability',
        },
        {
          bab: 3,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/htoNOEwtY5Reb7pa': {
      name: 'Bull-Catcher Wrangler',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1-content/QmQVSgZBDBcECMRz',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/HjPc9WT7tHZfSOuL',
          kind: 'feat',
        },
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
              bab: 12,
              kind: 'bab',
            },
            {
              classLevel: 'pf1/iDlGMIezGuqqt8Us',
              min: 8,
              kind: 'classLevel',
            },
            {
              classLevel: 'pf1/W8dxwZ1CZiwLKsqr',
              min: 8,
              kind: 'classLevel',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/hv9hfAZJ1FVwjdeQ': {
      name: 'Divine Defiance',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'against divine spells and spell-like abilities granted by levels in a divine casting class',
            },
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/hypmqZQ4iwVR4BO0': {
      name: 'Masked Symbol',
      modifiers: [
        {
          target: 'skill.dip',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local:
                'Masked Symbol (Faith) in your masked persona: against creatures of your faith',
            },
          },
        },
        {
          target: 'skill.int',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local:
                'Masked Symbol (Faith) in your masked persona: against enemies of your faith',
            },
          },
        },
        {
          target: 'skill.int',
          bonusType: 'circumstance',
          value: 3,
          condition: {
            situation: {
              local: 'Masked Symbol (Fear) in your masked persona',
            },
          },
        },
        {
          target: 'skill.dip',
          bonusType: 'circumstance',
          value: 3,
          condition: {
            situation: {
              local: 'Masked Symbol (Hope) in your masked persona',
            },
          },
        },
        {
          target: 'skill.dis',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local:
                'Masked Symbol (Mystery) in your masked persona: Disguise checks to conceal your true identity',
            },
          },
        },
        {
          target: 'skill.ste',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local:
                'Masked Symbol (Mystery) in your masked persona: Stealth checks to enter or escape unseen',
            },
          },
        },
        {
          target: 'skill.blf',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local:
                'Masked Symbol (Trust) in your masked persona: Bluff checks to lie',
            },
          },
        },
        {
          target: 'skill.dip',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local:
                'Masked Symbol (Trust) in your masked persona: Diplomacy checks to make requests',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              skillRanks: 'skill.dis',
              min: 1,
              kind: 'skillRanks',
            },
            {
              classFeature: 'pf1/caHXpWVlJLxRKvOS',
              classFeatureName: 'Dual Identity',
              classFeatureClass: 'pf1/Yf5Wv9X09SUHYCqM',
              kind: 'classFeature',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/i2JOT2K67fEv7l9h': {
      name: 'Fey Foundling',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: 'death',
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'You may only select this feat at 1st level',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/iCZgzcSesNszQIkT': {
      name: 'Moonlight Summons',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/V2zY7BltkpSXwejy',
          choice: 'conjuration',
          kind: 'feat',
        },
        {
          unchecked: "able to cast summon nature's ally",
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/iE6lw3PPgFcGEdUP': {
      name: 'Tribal Scars',
      modifiers: [
        {
          target: 'save.fort',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'Tribal Scars (Bearpelt)',
            },
          },
        },
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Tribal Scars (Bearpelt)',
            },
          },
        },
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Tribal Scars (Greattusk): bull rush or overrun combat maneuver checks',
            },
          },
        },
        {
          target: 'skill.rid',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Tribal Scars (Greattusk)',
            },
          },
        },
        {
          target: 'save.ref',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'Tribal Scars (Ice Chasm)',
            },
          },
        },
        {
          target: 'skill.clm',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Tribal Scars (Ice Chasm)',
            },
          },
        },
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Tribal Scars (Night Hunt)',
            },
          },
        },
        {
          target: 'skill.sur',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Tribal Scars (Night Hunt)',
            },
          },
        },
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Tribal Scars (Raptorscale)',
            },
          },
        },
        {
          target: 'save.will',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'Tribal Scars (Slothjaw)',
            },
          },
        },
        {
          target: 'skill.han',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Tribal Scars (Slothjaw)',
            },
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/iOq9V3Kidk1c5KLr': {
      name: 'Selective Spell',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.spl',
          min: 10,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/iRl9HWxFnHT5aEqQ': {
      name: 'Basic Harmony',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked: 'Bardic performance or raging song',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/iV3k0QByOqvWZOhN': {
      name: 'Babble-Peddler',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.apr',
          min: 5,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.blf',
          min: 5,
          kind: 'skillRanks',
        },
        {
          race: ['pf1/efwHEwjvL9Z94MJI'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/iVIRdDzTPP5pbjyF': {
      name: 'Sap Adept',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Sneak attack +1d6',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-358': {
    'pf1-content/ikkSCZyFZni68ehV': {
      name: 'Weapon Specialization (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/YLCvMNeAF9V31m1h',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ilbaNfzWRIhpuE9v': {
      name: 'Aberrant Tumor',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Aberrant bloodline',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/imeCoEnoBVPxNxv7': {
      name: 'Prophet',
      modifiers: [
        {
          target: 'ac',
          bonusType: 'sacred',
          value: 1,
          condition: {
            situation: {
              local:
                'for 1 round per spell level after casting a beneficial spell on an ally, while nonevil and worshiping a nonevil deity, before earning the Completion Benefit',
            },
          },
        },
        {
          target: 'ac',
          bonusType: 'sacred',
          value: 2,
          condition: {
            situation: {
              local:
                'for 1 round per spell level after casting a beneficial spell on an ally, while nonevil and worshiping a nonevil deity, after earning the Completion Benefit',
            },
          },
        },
        {
          target: 'saves',
          bonusType: 'sacred',
          value: 2,
          condition: {
            situation: {
              local:
                'for 1 round per spell level after casting a beneficial spell on an ally, while nonevil and worshiping a nonevil deity, after earning the Completion Benefit',
            },
          },
        },
        {
          target: 'ac',
          bonusType: 'profane',
          value: 1,
          condition: {
            situation: {
              local:
                'for 1 round per spell level after casting a harmful spell on an enemy, while evil or worshiping an evil deity, before earning the Completion Benefit',
            },
          },
        },
        {
          target: 'ac',
          bonusType: 'profane',
          value: 2,
          condition: {
            situation: {
              local:
                'for 1 round per spell level after casting a harmful spell on an enemy, while evil or worshiping an evil deity, after earning the Completion Benefit',
            },
          },
        },
        {
          target: 'saves',
          bonusType: 'profane',
          value: 2,
          condition: {
            situation: {
              local:
                'for 1 round per spell level after casting a harmful spell on an enemy, while evil or worshiping an evil deity, after earning the Completion Benefit',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Ability to cast divine spells, and you must either have received a vision from your god (or another appropriate supernatural entity) or have the Marked by the Gods background (see Ultimate Campaign)',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ioQJ9z6WjG53pJlR': {
      name: 'Knocking Blows',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1-content/FkuLvwczla3jZ0eC',
          kind: 'feat',
        },
        {
          feat: 'pf1/FUW5mIXHNBBIQ1Sq',
          kind: 'feat',
        },
        {
          anyOf: [
            {
              bab: 11,
              kind: 'bab',
            },
            {
              classLevel: 'pf1/WLqBCT5DqmGAx8Wd',
              min: 8,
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
        {
          unchecked: 'proficiency with heavy armor',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/iuyQGv9f6vdPC1Nj': {
      name: 'Skill Focus (Spellcraft)',
      modifiers: [
        {
          target: 'skill.spl',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.spl / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/j7eMQ1ExZORIO63I': {
      name: 'Shield of Swings',
      modifiers: [
        {
          target: 'ac.shield',
          bonusType: 'shield',
          value: 4,
          condition: {
            situation: {
              local:
                "until the start of your next turn after a two-handed full attack in which you chose Shield of Swings' halved damage",
            },
          },
        },
        {
          target: 'cmd',
          bonusType: 'shield',
          value: 4,
          condition: {
            situation: {
              local:
                "until the start of your next turn after a two-handed full attack in which you chose Shield of Swings' halved damage",
            },
          },
        },
      ],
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
          bab: 1,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/jGXAMyboYYKQWotg': {
      name: 'Zealous Mind',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'to break free from a charm or compulsion effect cast by or coming from a chaotic source or a source of the opposite good/evil alignment',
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
          feat: 'pf1-content/dG6vwk8adXTfSRWa',
          kind: 'feat',
        },
        {
          alignment: ['LG', 'LN', 'LE'],
          kind: 'alignment',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/jIwfOsg6dGv2JJo3': {
      name: 'Kirin Strike',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'intelligence',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1-content/tK85SufzMoPuxy4B',
          kind: 'feat',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.kar',
          min: 9,
          kind: 'skillRanks',
        },
        {
          unchecked:
            'Knowledge (dungeoneering, local, nature, planes, or religion) 3 ranks',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/jNg8cge7WIP3pAdx': {
      name: 'Venomous Stare',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classLevel: 'pf1/fLU25FvuRWMCSxPP',
          min: 11,
          kind: 'classLevel',
        },
        {
          classFeature: 'pf1/EbVLpbO2masMTMBC',
          classFeatureName: 'Painful Stare',
          classFeatureClass: 'pf1/fLU25FvuRWMCSxPP',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/jPoy77r7OhzjAmLS': {
      name: 'Fighting Frenzy',
      modifiers: [],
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
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/jaI8lzC48tpuFbiR': {
      name: 'Bolster Undead',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Channel energy 6d6',
          kind: 'unchecked',
        },
        {
          unchecked: 'worshiper of Urgathoa',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/jcqOYxH8FNQCau12': {
      name: 'Allied Spellcaster',
      modifiers: [
        {
          target: 'casterLevel',
          bonusType: 'competence',
          value: 2,
          condition: {
            situation: {
              local:
                'level checks to overcome spell resistance while adjacent to an ally who also has this feat, when that ally does not have the same spell prepared or known with a slot available',
            },
          },
        },
        {
          target: 'casterLevel',
          bonusType: 'competence',
          value: 4,
          condition: {
            situation: {
              local:
                'level checks to overcome spell resistance while adjacent to an ally who also has this feat and has the same spell prepared or known with a slot available',
            },
          },
        },
      ],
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
    'pf1-content/jfRdLV0MkIelMjbz': {
      name: 'Starlight Summons',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/V2zY7BltkpSXwejy',
          choice: 'conjuration',
          kind: 'feat',
        },
        {
          unchecked: "able to cast summon nature's ally",
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/jjIG3FKAWS35a4cB': {
      name: 'Focused Ooze Expertise',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Favored enemy (ooze) class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/jyCfD72nFGwdZKbF': {
      name: 'Tag-Team Interrogation',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              feat: 'pf1/O0jbkTJcIji9BNiF',
              kind: 'feat',
            },
            {
              feat: 'pf1/L10V7jTzmMYz62zz',
              kind: 'feat',
            },
          ],
        },
        {
          skillRanks: 'skill.dip',
          min: 1,
          kind: 'skillRanks',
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
    'pf1-content/k4CSn9MxbqfqZk33': {
      name: 'Discerning Eye',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'racial',
          value: 2,
          condition: {
            situation: 'illusions',
          },
        },
        {
          target: 'skill.lin',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Linguistics checks to detect forgeries',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              race: ['pf1/NgIhxRI0axrf3fcO'],
              kind: 'race',
            },
            {
              race: ['pf1/cCepRrfH5SalFfT4'],
              kind: 'race',
            },
          ],
        },
        {
          unchecked: 'keen senses racial trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/k4Y7qSzxO7UUzyjO': {
      name: 'Octopus Style',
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
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.acr',
          min: 1,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.per',
          min: 1,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/k7ofbQTOkdJ8NQIs': {
      name: 'Criminal Reputation',
      modifiers: [
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'when interacting with criminals, with fewer than 10 Diplomacy ranks',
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
                'when interacting with criminals, with at least 10 Diplomacy ranks',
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
                'when interacting with criminals, with fewer than 10 Intimidate ranks',
            },
          },
        },
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'when interacting with criminals, with at least 10 Intimidate ranks',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.dip',
          min: 5,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.int',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kAuQhaJHSl8Ixboc': {
      name: 'Command Plants',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Channel energy class feature',
          kind: 'unchecked',
        },
        {
          unchecked: 'Plant domain',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kBkmZgyx48oDzYNY': {
      name: 'Deadhand Style',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'against fear effects while using Deadhand Style with at least 1 ki point in your ki pool',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'wisdom',
          min: 15,
          kind: 'ability',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.kre',
          min: 4,
          kind: 'skillRanks',
        },
        {
          unchecked: 'ki pool class feature',
          kind: 'unchecked',
        },
        {
          unchecked: 'nongood alignment',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kHAMv4fUkXHbBQr5': {
      name: 'Siege Commander',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Craft (siege weapon) 5 ranks',
          kind: 'unchecked',
        },
        {
          kind: 'unchecked',
          unchecked:
            'Knowledge (engineering) 5 ranks or Profession (siege engineer) 1 rank',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kIRoSYq0kPVcwo7H': {
      name: 'Persuasive (Mythic)',
      modifiers: [
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 2,
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/L10V7jTzmMYz62zz',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kIwMlVVYDRfoLLrH': {
      name: 'Crisis of Conscience',
      modifiers: [
        {
          target: 'save.will',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'to resist effects that discern your alignment, loyalties or intentions',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'alignment',
          alignment: ['LN', 'N', 'CN'],
        },
        {
          kind: 'unchecked',
          unchecked:
            'Your alignment must have shifted from either good or evil at least once since 1st level or the last time you completed this feat (see Special)',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kJrpKhtOh1Ldz2U6': {
      name: 'Improved Drag (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/e1zIVW9AcrmRrYvx',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kM5Wd6E0rTwV4yxT': {
      name: 'Deny Death',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Ki pool',
          kind: 'unchecked',
        },
        {
          feat: 'pf1/ehqx8txNRGMaNOPt',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kNe3aEHS1byqAX50': {
      name: 'Skill Focus (Sense Motive)',
      modifiers: [
        {
          target: 'skill.sen',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.sen / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kSI3WpP2rsR2VRH5': {
      name: 'Skill Focus (Perform)',
      modifiers: [
        {
          target: 'skill.prf',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.prf / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kTEzLPRNUVeqYocG': {
      name: 'Distant Spell Link',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              feat: 'pf1/9mcYid7xJY9NiySx',
              kind: 'feat',
            },
            {
              feat: 'pf1-content/KxoxorctRlefGwil',
              kind: 'feat',
            },
          ],
        },
        {
          kind: 'unchecked',
          unchecked:
            'animal companion, eidolon, familiar, or other allied creature with the share spells ability (Pathfinder RPG Core Rulebook 52)',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kTxM3FRmhGH20dBB': {
      name: 'Echoes of Stone',
      modifiers: [
        {
          target: 'skill.per',
          bonusType: 'racial',
          value: 4,
          condition: {
            situation: {
              local: 'Perception checks underground',
            },
          },
        },
        {
          target: 'skill.sur',
          bonusType: 'racial',
          value: 4,
          condition: {
            situation: {
              local:
                'Survival checks to avoid becoming lost in caverns and rocky areas',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/4qEXPDlfIj1cIvCe'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-359': {
    'pf1-content/kmWfGGEUEJbyd3NP': {
      name: 'Endure Pain',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked: 'Survived being tortured 10 or more times',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/knLdjQW8QsRUztCa': {
      name: 'Gray Maiden Initiate',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Female',
          kind: 'unchecked',
        },
        {
          unchecked: 'must be taken at 1st level',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kp4Nk3nHHn5QY67R': {
      name: 'Savage Surge',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/O0jbkTJcIji9BNiF',
          kind: 'feat',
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
    'pf1-content/kseNzX6OMcmuCllM': {
      name: 'Acrobatic (Mythic)',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.fly',
          bonusType: 'untyped',
          value: 2,
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/jCxcObXJfdDrx4WS',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kvThGRwqt4RxoR2f': {
      name: 'Bravery in Action',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/h0Brxw6khcjlEf1T',
          classFeatureName: 'Bravery',
          classFeatureClass: 'pf1/WLqBCT5DqmGAx8Wd',
          kind: 'classFeature',
        },
        {
          unchecked: 'worshiper of Cayden Cailean',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kzhjDdmqv2xJ8NbZ': {
      name: 'Seeds of Doubt',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Hex class feature',
          kind: 'unchecked',
        },
        {
          feat: 'pf1-content/hv9hfAZJ1FVwjdeQ',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/kziOJuoaWj4PdEMX': {
      name: 'Elven Spirit',
      modifiers: [
        {
          target: 'casterLevel',
          bonusType: 'racial',
          value: 2,
          condition: {
            situation: {
              local:
                'caster level checks to overcome spell resistance, when this feat grants elven magic',
            },
          },
        },
        {
          target: 'skill.spl',
          bonusType: 'racial',
          value: 2,
          condition: {
            situation: {
              local:
                'Spellcraft checks to identify the properties of magic items, when this feat grants elven magic',
            },
          },
        },
      ],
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
    'pf1-content/l2Y68iU5I7h4zrSM': {
      name: 'Cleansing Burst',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Able to cast remove disease or the ability to cure disease with a mercy, channel positive energy class feature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/l4JNljLZfIr5QnVs': {
      name: 'Feral Grace',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/vWiTqHC4Y3Xn1Pme',
          kind: 'feat',
        },
        {
          bab: 3,
          kind: 'bab',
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
    'pf1-content/l4lK6XOkJ9B9AMDC': {
      name: 'Leapfrog',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                "your next Acrobatics, Climb, Fly, Ride, or Swim check before the end of your next turn, after this feat's swift-action performance combat check",
            },
          },
        },
        {
          target: 'skill.clm',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                "your next Acrobatics, Climb, Fly, Ride, or Swim check before the end of your next turn, after this feat's swift-action performance combat check",
            },
          },
        },
        {
          target: 'skill.fly',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                "your next Acrobatics, Climb, Fly, Ride, or Swim check before the end of your next turn, after this feat's swift-action performance combat check",
            },
          },
        },
        {
          target: 'skill.rid',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                "your next Acrobatics, Climb, Fly, Ride, or Swim check before the end of your next turn, after this feat's swift-action performance combat check",
            },
          },
        },
        {
          target: 'skill.swm',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                "your next Acrobatics, Climb, Fly, Ride, or Swim check before the end of your next turn, after this feat's swift-action performance combat check",
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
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
    'pf1-content/lAlCUgGWKDsXC0Uw': {
      name: 'Eschew Materials (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/ElqchQT5WB625HPg',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/lBmQn9CDPsJ9vo6H': {
      name: 'Stunning Fist Adept',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/GsjouI6B8X7BA5wN',
          kind: 'feat',
        },
        {
          bab: 3,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/lGEPUZ3rLiw8OsKh': {
      name: 'Improved Beast Hunter',
      modifiers: [
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'fighting animals at least one size category larger than you that are native to a terrain chosen with Beast Hunter',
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
                'fighting animals at least one size category larger than you that are native to a terrain chosen with Beast Hunter',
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
                'fighting animals at least one size category larger than you that are native to a terrain chosen with Beast Hunter',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/1Q8MEwLBfL0Wio3d',
          kind: 'feat',
        },
        {
          bab: 3,
          kind: 'bab',
        },
        {
          anyOf: [
            {
              skillRanks: 'skill.kna',
              min: 3,
              kind: 'skillRanks',
            },
            {
              skillRanks: 'skill.sur',
              min: 3,
              kind: 'skillRanks',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/lIn6k7DTfR3Dw7Wp': {
      name: 'Fiendish Resilience',
      modifiers: [
        {
          target: 'save.ref',
          bonusType: 'competence',
          value: 4,
          condition: {
            situation: {
              local:
                'Reflex saves subject to your evasion against attacks that deal the energy type selected for this feat',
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
          classFeature: 'pf1/KQYCRLEdD4bGA5ak',
          classFeatureName: 'Evasion',
          kind: 'classFeature',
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
    'pf1-content/lJUd9BTqjNwSj4Wq': {
      name: "Eagle's Resolve",
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: 'mindAffecting',
          },
        },
        {
          target: 'attack',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local:
                'against the source of a mind-affecting effect whose saving throw you just succeeded at, for the rounds this feat gives',
            },
          },
        },
        {
          target: 'damage',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local:
                'against the source of a mind-affecting effect whose saving throw you just succeeded at, for the rounds this feat gives',
            },
          },
        },
        {
          target: 'saves',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local:
                'against the source of a mind-affecting effect whose saving throw you just succeeded at, for the rounds this feat gives',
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
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/lVxr2z4mjykzc46F': {
      name: 'Step of the Flighty Fey',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/ubx4PIbRqmVT93Ds'],
          kind: 'race',
        },
        {
          unchecked: 'feather step spell-like ability',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/lXmRbAWO1KhZuBuh': {
      name: 'Skill Focus (Profession)',
      modifiers: [
        {
          target: 'skill.pro',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.pro / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/lXqVX3zL9FAWFBhX': {
      name: 'Possessed Hand',
      modifiers: [
        {
          target: 'concentration',
          bonusType: 'untyped',
          value: -2,
        },
        {
          target: 'attack',
          bonusType: 'insight',
          value: 1,
          condition: {
            situation: {
              local:
                'attacks with your possessed hand using a one-handed weapon, light weapon, unarmed strike, or natural attack',
            },
          },
        },
        {
          target: 'damage',
          bonusType: 'insight',
          value: 1,
          condition: {
            situation: {
              local:
                'attacks with your possessed hand using a one-handed weapon, light weapon, unarmed strike, or natural attack',
            },
          },
        },
        {
          target: 'skill.dev',
          bonusType: 'insight',
          value: 1,
        },
        {
          target: 'skill.slt',
          bonusType: 'insight',
          value: 1,
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/lftNRMxw9dai1iZF': {
      name: 'Two-Weapon Fighting (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/Ee7JHADKEK37tTHs',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/liJ9GQwdBi7WIq1G': {
      name: 'Covering Shield',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/7mD4ZksvKFaorAfj',
          kind: 'feat',
        },
        {
          proficiency: {
            category: 'shield',
          },
          kind: 'proficiency',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/lkKeNrB5iwSdAsUL': {
      name: 'Haruspicy',
      modifiers: [
        {
          target: 'skills',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local:
                'skill checks for a single occult ritual or occult skill unlock begun within 1 minute after a successful coup de grace',
            },
          },
        },
        {
          target: 'casterLevel',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'a single divination or necromancy spell begun within 1 minute after a successful coup de grace, instead of the skill bonus',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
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
    'pf1-content/lqtmoNYSuxmGe10e': {
      name: 'Adept Champion',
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
    'pf1-content/lsymfxdjzlTDK4D1': {
      name: 'Convincing Persona',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'circumstance',
          value: 5,
          condition: {
            situation: {
              local:
                'Bluff checks to convince people your masked persona and your true identity are different people',
            },
          },
        },
        {
          target: 'skill.dis',
          bonusType: 'circumstance',
          value: 5,
          condition: {
            situation: {
              local: 'Disguise checks to maintain your masked persona',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Bluff 5 ranks, Perform (act) 5 ranks, or dual identity class feature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/luqd0AODfDsBFI4Q': {
      name: 'Altitude Affinity',
      modifiers: [
        {
          target: 'skill.sur',
          bonusType: 'competence',
          value: 2,
          condition: {
            situation: {
              local: 'Survival checks at altitudes of 5,000 feet or higher',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/ehqx8txNRGMaNOPt',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/lvhrOXNgrzbnr5SW': {
      name: 'Stunning Assault',
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'untyped',
          value: -5,
          condition: {
            option: true,
          },
        },
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: -5,
          condition: {
            option: true,
          },
        },
      ],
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
          bab: 16,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-360': {
    'pf1-content/m7Gf4U2EXzMGy5LV': {
      name: 'Guided Star',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/Gux7KiSpRLj6nKxW',
          kind: 'feat',
        },
        {
          unchecked: 'worshiper of Desna',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/mDwTQyjuSM0mhTu7': {
      name: 'Share Feature',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Animal companion',
          kind: 'unchecked',
        },
        {
          unchecked: 'master must have the chosen class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/mJ11fBwGr1pNC9Yn': {
      name: 'Virulent Venom',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/I34hZ82Wa8O0ibpX',
          kind: 'feat',
        },
        {
          race: ['pf1/ZVzH0qb1Tqety6fU'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/mOdu7FkjO7je7Xj3': {
      name: 'Cecaelia Focus Tattoo',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/NhEPoXIZWOOunSH7'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/mQIYbRIQI26TRyC7': {
      name: 'Jungle Survivalist',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: 'poison',
          },
        },
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'against diseases',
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
                'against the distraction ability of creatures with the swarm subtype',
            },
          },
        },
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Acrobatics and Climb checks when climbing trees',
            },
          },
        },
        {
          target: 'skill.clm',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Acrobatics and Climb checks when climbing trees',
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
                'Perception checks against creatures that gain a racial bonus on Stealth checks in vegetation',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Favored terrain ( jungle) class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/mRpWQelpCGpwTE2I': {
      name: 'Wings of Air',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Against an air/electricity descriptor or electricity-damage effect',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/VKUgfTRd170uSQyL',
          kind: 'feat',
        },
        {
          characterLevel: 9,
          kind: 'characterLevel',
        },
        {
          race: ['pf1/pbX1xj9Z0ZhUfKvZ'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/md8fm6Qy1Brh5ssh': {
      name: 'Extra Stamina',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/giE3eaeMHgHVapPd',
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
    'pf1-content/mgLY1fZyXqUR5cTR': {
      name: "Nature's Wrath",
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: -1,
          condition: {
            situation: {
              local: 'against anger or rage emotion effects',
            },
          },
        },
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'attack rolls against humanoid creatures',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'intelligence',
          min: 1,
          kind: 'ability',
        },
        {
          unchecked: 'any nongood alignment',
          kind: 'unchecked',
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
    'pf1-content/moU3KDOQEB4vtb1N': {
      name: 'Flexible Foe',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 5,
          kind: 'bab',
        },
        {
          unchecked: 'favored enemy (any humanoid or any outsider)',
          kind: 'unchecked',
        },
        {
          classFeature: 'pf1/XmALhWqXdN9yOmtd',
          classFeatureName: 'Favored Enemy',
          classFeatureClass: 'pf1/w3wjj6s3N69BsMc3',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/n0V2MR6FKmr3dohW': {
      name: 'Cursed Item Detection',
      modifiers: [
        {
          target: 'skill.spl',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: 'identifyMagicItems',
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.spl',
          min: 5,
          kind: 'skillRanks',
        },
        {
          kind: 'unchecked',
          unchecked:
            'ability to cast detect magic as a spell or spell-like ability',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/n4ovICgxC1B0m6Td': {
      name: 'Blood Vengeance',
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
        {
          unchecked: 'nonlawful',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/nCy3nrxoxHFIqsiu': {
      name: 'Twin Thunders Master',
      modifiers: [],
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
          feat: 'pf1-content/bpw5tgVOLDUnnUVx',
          kind: 'feat',
        },
        {
          unchecked: 'Weapon Focus with both wielded weapons',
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
    'pf1-content/nLjpqQWm5qN1p6be': {
      name: 'Goblin Cleaver',
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local:
                'additional attacks from Cleave or Great Cleave against humanoids (goblinoid)',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/Zeq6RWYv5otvg8q7',
          kind: 'feat',
        },
        {
          feat: 'pf1/FUW5mIXHNBBIQ1Sq',
          kind: 'feat',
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
    'pf1-content/nQILPX1CrxewS2gY': {
      name: 'Aphotic Explorer',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/ehqx8txNRGMaNOPt',
          kind: 'feat',
        },
        {
          race: ['pf1/Gy4jOckBEwMjByga'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/nS2t4OzZ0EjsAIv6': {
      name: 'Foeslayer',
      modifiers: [
        {
          target: 'ac',
          bonusType: 'dodge',
          value: 1,
          condition: {
            situation: {
              local:
                'against attacks by members of the group chosen for this feat',
            },
          },
        },
        {
          target: 'ac',
          bonusType: 'dodge',
          value: 2,
          condition: {
            situation: {
              local:
                "against attacks by members of the chosen group, after completing this feat's goal",
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'You must have been defeated and robbed of at least half your possessions by a particular group of humanoids or monstrous humanoids, or have the An Eye for an Eye, Hated Foe, Raiders, or Vengeance background (see Ultimate Campaign)',
        },
        {
          kind: 'unchecked',
          unchecked:
            'You may choose a specific race, such as duergar, or a broader group, such as goblinoids',
        },
        {
          kind: 'unchecked',
          unchecked:
            "At the GM's discretion, you may instead choose residents of a particular country, settlement, or tribe",
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/nStKEYNneZWVdhgt': {
      name: 'Graceful Flier',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/cKTRogbjMedE2Dk5',
          kind: 'feat',
        },
        {
          unchecked: 'fly speed',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ngLkJM9za5xaFYdH': {
      name: 'Focused Shot',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'intelligence',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/8rsFtye3PwM6CKli',
          kind: 'feat',
        },
        {
          feat: 'pf1/53urYIbYYpQuoSLd',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/nmVIvOcQlnDTz9F5': {
      name: 'Mage of the Wild',
      modifiers: [
        {
          target: 'concentration',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'in a terrain type you selected with Attuned to the Wild',
            },
          },
        },
        {
          target: 'skill.kar',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'in a terrain type you selected with Attuned to the Wild',
            },
          },
        },
        {
          target: 'skill.spl',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'in a terrain type you selected with Attuned to the Wild',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/b4NrtJVllcOQgmzF',
          kind: 'feat',
        },
        {
          race: ['pf1/NgIhxRI0axrf3fcO'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/nmYCsvUr4YFE7Rte': {
      name: 'Indomitable Mountain Style',
      modifiers: [
        {
          target: 'cmd',
          bonusType: 'morale',
          value: 4,
          condition: {
            situation: {
              local:
                'while using Indomitable Mountain Style and you have not taken a move action',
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
          feat: 'pf1/h9nHYLxXvIXBTmup',
          kind: 'feat',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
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
    'pf1-content/no227xoa8OKzVMM7': {
      name: 'Spirited Charge (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/jKVhOxHu6VmUgFdp',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/noDG2WpJQEe0v4zz': {
      name: 'Champion of Righteousness',
      modifiers: [
        {
          target: 'damage',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'weapon damage rolls against creatures that are chaotic or evil but not both',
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
                'weapon damage rolls against creatures that are both chaotic and evil',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: '10 Hit Dice',
          kind: 'unchecked',
        },
        {
          alignment: ['LG'],
          kind: 'alignment',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/nsD2bfpeQx7iP0uo': {
      name: 'Ferocious Horde',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local:
                'while you and an orc ally within 30 feet who also has this feat are both at or below half your full hit points',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/JOuAdPAOTat7d5v6'],
          kind: 'race',
        },
        {
          unchecked: 'ferocity racial trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/nzhy9W2TW16sSspK': {
      name: 'Banishing Critical',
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
    'pf1-content/o4RJJM2Tokn7Xgte': {
      name: 'Divination Guide',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          casterLevel: 3,
          kind: 'casterLevel',
        },
        {
          kind: 'unchecked',
          unchecked: 'ability to cast augury or divination',
        },
        {
          unchecked: 'must worship a deity',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/o5iYazOkDgdvKiWH': {
      name: 'Riving Strike',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/QvlxYVVsBDlykPKe',
          kind: 'feat',
        },
        {
          unchecked: 'ability to cast arcane spells',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/o62zf6BCtcr5Xd1G': {
      name: 'Sure and Fleet',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'racial',
          value: 2,
        },
        {
          target: 'skill.clm',
          bonusType: 'racial',
          value: 2,
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Fleet of foot racial trait',
          kind: 'unchecked',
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
    'pf1-content/o7e4O6KN5oarJQIA': {
      name: 'Hellknight Obsession',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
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
    'pf1-content/o7sHwUZNaq4pGcSR': {
      name: 'Aquatic Ancestry',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/iqJvhd7NbmybUl0y'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-361': {
    'pf1-content/o8TszWkCV4R9tEPm': {
      name: 'Greater Snap Shot',
      modifiers: [
        {
          target: 'damage.ranged',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'damage rolls of ranged attacks of opportunity that hit, with base attack bonus below +16',
            },
          },
        },
        {
          target: 'damage.ranged',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'damage rolls of ranged attacks of opportunity that hit, with base attack bonus +16 to +19',
            },
          },
        },
        {
          target: 'damage.ranged',
          bonusType: 'untyped',
          value: 6,
          condition: {
            situation: {
              local:
                'damage rolls of ranged attacks of opportunity that hit, with base attack bonus +20 or higher',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 17,
          kind: 'ability',
        },
        {
          feat: 'pf1-content/EiSKVmyOAd6mGdEb',
          kind: 'feat',
        },
        {
          feat: 'pf1/8rsFtye3PwM6CKli',
          kind: 'feat',
        },
        {
          feat: 'pf1/NABgOSBRECIREaha',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/tk0zKjZTUTvs0y7g',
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
    'pf1-content/o9pQvr3670R3NZ5r': {
      name: 'Frost Warrior',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Cold subtype',
          kind: 'unchecked',
        },
        {
          unchecked: 'giant subtype',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/oJPMppExCOxKY2bY': {
      name: 'Spirit Beacon',
      modifiers: [
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'Perception checks against creatures of the spirit category chosen for Spirit Beacon, with fewer than 10 Perception ranks',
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
                'Perception checks against creatures of the spirit category chosen for Spirit Beacon, with at least 10 Perception ranks',
            },
          },
        },
        {
          target: 'skill.sen',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'Sense Motive checks against creatures of the spirit category chosen for Spirit Beacon, with fewer than 10 Sense Motive ranks',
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
                'Sense Motive checks against creatures of the spirit category chosen for Spirit Beacon, with at least 10 Sense Motive ranks',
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
                'against creatures of the spirit category chosen for Spirit Beacon',
            },
          },
        },
        {
          target: 'save.will',
          bonusType: 'insight',
          value: 1,
          condition: {
            situation: {
              local:
                'Will saves against spells, spell-like abilities and supernatural abilities of creatures of the spirit category chosen for Spirit Beacon',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'wisdom',
          min: 15,
          kind: 'ability',
        },
        {
          feat: 'pf1/iAbIGhm7T2OK9Brt',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/oKIB45dXX3mFwaNr': {
      name: 'Graceful Athlete',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.acr',
          min: 1,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.clm',
          min: 1,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.swm',
          min: 1,
          kind: 'skillRanks',
        },
        {
          unchecked: 'racial bonus to Dexterity',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/oRQUwwLAXqRQaXyn': {
      name: 'Champion',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'against the foe of your single combat challenge',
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
                'against the foe of your single combat challenge, after the Completion Benefit',
            },
          },
        },
        {
          target: 'ac',
          bonusType: 'dodge',
          value: 1,
          condition: {
            situation: {
              local: 'against the foe of your single combat challenge',
            },
          },
        },
        {
          target: 'ac',
          bonusType: 'dodge',
          value: 2,
          condition: {
            situation: {
              local:
                'against the foe of your single combat challenge, after the Completion Benefit',
            },
          },
        },
        {
          target: 'attack',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local:
                'for 1 round after another combatant attacks you or your foe and ends the single combat challenge',
            },
          },
        },
        {
          target: 'ac',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local:
                'for 1 round after another combatant attacks you or your foe and ends the single combat challenge',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'You must have defeated a single challenging foe without any aid from another, or have the Champion of a God, Champion of the People, Competition Champion, or Gladiator background',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/oUIHgrM0eOPaGiVS': {
      name: 'Fox Trickery',
      modifiers: [
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'dirty trick combat maneuver checks while your Intelligence is at least 19',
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
          feat: 'pf1/NFxHebU1XhEs5WJh',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/HHQcDDhuWvytoPxl',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/1REFic8UHkIVM588',
          kind: 'feat',
        },
        {
          feat: 'pf1/LUOETW7Fm0oPKKWj',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/oXr83ujeuqXySBy1': {
      name: 'Meditation Master',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/or6X5YqxH7OFhWQY': {
      name: 'Sense Metals and Minerals',
      modifiers: [
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'Perception checks to notice natural deposits of precious metals or minerals',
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
                'Appraise checks to determine the worth of natural deposits of precious metals or minerals',
            },
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ot6nU8qmtzdM44Zn': {
      name: 'Ancient Tradition',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.khi',
          min: 3,
          kind: 'skillRanks',
        },
        {
          unchecked: 'must have a connection to a lost culture (see text)',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ow4Pjs5nSq1lKbuc': {
      name: 'Relic Familiarity',
      modifiers: [
        {
          target: 'skill.apr',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: "Appraise checks to determine an item's value",
            },
          },
        },
        {
          target: 'skill.spl',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: 'identifyMagicItems',
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/4i8qiF2QnGnPOyKC'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/oyMcDftKfn3jiPkl': {
      name: 'Expert Sniper',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.ste',
          min: 3,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pA0TH7AH1xxGEVxu': {
      name: 'Shamed',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'in a conflict observed by others not involved in the conflict',
            },
          },
        },
        {
          target: 'skills',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'in a conflict observed by others not involved in the conflict',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'You must have been publicly embarrassed, or must have the Bastard Born background',
        },
        {
          kind: 'unchecked',
          unchecked:
            "If the embarrassment didn't cause significant harm to your personal honor or social standing, it does not qualify for the feat prerequisites",
        },
        {
          unchecked: "The humiliation doesn't need to have been unjustified",
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pCsIfch45evA5Gf5': {
      name: 'Juju Way',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.kre',
          min: 3,
          kind: 'skillRanks',
        },
        {
          unchecked: 'human (Mwangi)',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pHQvAYBcon4qz8U2': {
      name: 'Associate',
      modifiers: [
        {
          target: 'skill.dip',
          bonusType: 'circumstance',
          value: 4,
          condition: {
            situation: {
              local:
                'Diplomacy checks to influence members of your chosen organization or to gather information about it',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Maintain a positive relationship with an organization for at least 6 months or achieve a major accomplishment on behalf of an organization',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pHq7uecoSn9xZrIo': {
      name: 'Vigilant Phantom',
      modifiers: [
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'Perception checks while your phantom is within your reach and neither helpless nor unconscious, with fewer than 10 Perception ranks',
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
                'Perception checks while your phantom is within your reach and neither helpless nor unconscious, with at least 10 Perception ranks',
            },
          },
        },
      ],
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
    'pf1-content/pJnY2ujJJeo4Zlta': {
      name: 'Underfoot (BotB)',
      modifiers: [
        {
          target: 'ac',
          bonusType: 'shield',
          value: 2,
          condition: {
            situation: {
              local: "while occupying an opponent's space",
            },
          },
        },
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'attack rolls against the creature whose space you share',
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
          unchecked: 'swarming racial trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pM6imATNTHL4ZoB7': {
      name: 'Gather Might',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/1omEP6hrq86Bt46B',
          classFeatureName: 'Gather Power',
          classFeatureClass: 'pf1/vh9TZBE6BRu9sCfE',
          kind: 'classFeature',
        },
        {
          classLevel: 'pf1/vh9TZBE6BRu9sCfE',
          min: 8,
          kind: 'classLevel',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pMTBAUgHsDaMQ9Bt': {
      name: 'Defensive Combat Training (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/F9mKy0SmRo4bTdni',
          kind: 'feat',
        },
        {
          unchecked: '4th mythic tier',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pVEVblu8Ln9TC2f5': {
      name: 'Swordplay Style',
      modifiers: [
        {
          target: 'ac',
          bonusType: 'shield',
          value: 1,
          condition: {
            situation: {
              local:
                'while using Swordplay Style with the chosen weapon and fighting defensively, taking total defense or using Combat Expertise',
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
          unchecked: 'Weapon Focus with the chosen weapon',
          kind: 'unchecked',
        },
        {
          bab: 3,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pWFvknFC5X9hMWyS': {
      name: 'Hands of Valor',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/WhE4j0Jc82npdMCP',
          classFeatureName: 'Lay on Hands',
          classFeatureClass: 'pf1/ohptcds1d5oG6Bjh',
          kind: 'classFeature',
        },
        {
          deity: 'Iomedae',
          kind: 'deity',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pajHF8qjTN9Pyams': {
      name: 'Stone Dodger',
      modifiers: [
        {
          target: 'ac',
          bonusType: 'dodge',
          value: 4,
          condition: {
            situation: {
              local:
                'against attacks from hurled rocks or similar projectiles while you can see and hear an ally with this feat',
            },
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pbKAANXy3YZp7hwQ': {
      name: 'Serpent Lash',
      modifiers: [
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: -4,
          condition: {
            situation: {
              local: 'reposition combat maneuvers made with your whip',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/vWiTqHC4Y3Xn1Pme',
          kind: 'feat',
        },
        {
          unchecked: 'proficient in whip',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ppandkNX4ZLUju6l': {
      name: 'Soulless Gaze',
      modifiers: [
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'while you have at least three damnation feats',
            },
          },
          stacksWithinEntry: true,
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pslODOJK0u0wOxqL': {
      name: 'Skill Focus (Craft)',
      modifiers: [
        {
          target: 'skill.crf',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.crf / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pv4k8dc4gHVCCd5T': {
      name: 'Esoteric Transmutation',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pwvYLo9TfMYa7Qu0': {
      name: 'Tenebrous Spell',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pxdIZET6b77AwZoA': {
      name: 'Celestial Servant',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Aasimar, animal companion, familiar, or mount class feature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/pzDMTrSgf6O2rftw': {
      name: 'Cunning',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/q0xhHAQgP3pWKg8I': {
      name: 'Virtuous Creed',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'You must be good',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/q735rEUke3Slvhrg': {
      name: 'Beacon of Hope',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Channel energy 3d6',
          kind: 'unchecked',
        },
        {
          unchecked: 'worshiper of Milani',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/q9hFk08r5GlOmRdY': {
      name: 'Deft Hands (Mythic)',
      modifiers: [
        {
          target: 'skill.dev',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.slt',
          bonusType: 'untyped',
          value: 2,
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/SMyexRzOm5PfjT5I',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qD2lU6ciACn98LPI': {
      name: 'Ferocious Beast',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.int',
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
    'pf1-content/qFce4BDmGzgpzRZ6': {
      name: 'Tengu Wings',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          characterLevel: 5,
          kind: 'characterLevel',
        },
        {
          race: ['pf1/yAS41rHv0WzDmuRm'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-362': {
    'pf1-content/qGzNausCzKvQH1KL': {
      name: 'Vindictive Fall',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/0bZf3SDkvVOe2ujH',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qIApIMMuzczqRPQi': {
      name: 'Voracious Blade',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
          choice: 'rhoka sword',
          kind: 'feat',
        },
        {
          bab: 4,
          kind: 'bab',
        },
        {
          unchecked: 'urdefhan',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qJAhf9dqridiHvmH': {
      name: 'Flame Blade Dervish',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'competence',
          value: 4,
          condition: {
            situation: {
              local: 'Acrobatics checks while your flame blade spell persists',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Ability to cast flame blade as a spell or spell-like ability',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qMLeiMrJnNZQebGl': {
      name: 'Team Pickpocketing',
      modifiers: [
        {
          target: 'skill.slt',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'the immediate-action Sleight of Hand check to pickpocket an adjacent opponent that an ally with this feat just feinted',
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
          skillRanks: 'skill.slt',
          min: 1,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qMngVnu4yNXHYXYc': {
      name: 'Foebane Magic',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked:
            'Ability to cast 1st-level spells, favored enemy class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qMpKHkMEayJpJHkI': {
      name: 'Overwatch Style',
      modifiers: [
        {
          target: 'attack.ranged',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local:
                'attack rolls with the two ranged attacks readied with Overwatch Style',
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
          feat: 'pf1/NABgOSBRECIREaha',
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
    'pf1-content/qQFEmLZJEWMU1G2E': {
      name: 'Thundering Spell',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qSxk9HqTyrmGibr5': {
      name: 'Demonic Style',
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'the attack roll of a charge while using Demonic Style (increment over the charge bonus)',
            },
          },
        },
        {
          target: 'damage.melee',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'melee attacks made as part of a charge while using Demonic Style',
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
          bab: 1,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qWcruct7zqZyKtbX': {
      name: 'Skill Focus (Disguise)',
      modifiers: [
        {
          target: 'skill.dis',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.dis / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qXtHHjhWOTv0hciA': {
      name: 'Focused Aberration Expertise',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Favored enemy (aberration) class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qYPyZMd1i34nCPnP': {
      name: 'Stabbing Shot',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local:
                'all attack rolls for a round in which you make a Stabbing Shot melee attack',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/NABgOSBRECIREaha',
          kind: 'feat',
        },
        {
          race: ['pf1/NgIhxRI0axrf3fcO'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qYyMsb1VDBtleA6r': {
      name: 'Pao-Lung Self-Improvement',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked:
            'Must be devoted to the philosophy of Pao- Lung and not worship any deities',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qZ6rUS0CqGWBToJP': {
      name: 'Urdefhan Bladebreaker',
      modifiers: [
        {
          target: 'cmb',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local:
                "combat maneuver checks to sunder an opponent's sword or other slender-bladed weapon while wielding a rhoka sword",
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
          unchecked: 'proficiency with the rhoka sword',
          kind: 'unchecked',
        },
        {
          unchecked: 'urdefhan',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qbZmKLXj4GgFJKND': {
      name: 'Stoic',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: 'fear',
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/iAbIGhm7T2OK9Brt',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qdPJMjDlqHK8YuTR': {
      name: 'Druidic Decoder',
      modifiers: [
        {
          target: 'skill.lin',
          bonusType: 'untyped',
          value: 5,
          condition: {
            situation: {
              local:
                'Linguistics checks to decipher writings in the Druidic language',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.lin',
          min: 1,
          kind: 'skillRanks',
        },
        {
          unchecked: 'cannot be a druid',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qdcBSDCjtq5KCKsq': {
      name: 'Owl Dive',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 17,
          kind: 'ability',
        },
        {
          feat: 'pf1-content/7i2uVUYd0h6qqKGP',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/AEgF9fHk9qUkt4cd',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/2JWwVMFeqHnFDFSv',
          kind: 'feat',
        },
        {
          anyOf: [
            {
              bab: 7,
              kind: 'bab',
            },
            {
              classLevel: 'pf1/W8dxwZ1CZiwLKsqr',
              min: 5,
              kind: 'classLevel',
            },
          ],
        },
        {
          skillRanks: 'skill.acr',
          min: 1,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.fly',
          min: 1,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.ste',
          min: 1,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qfC7oCO4ISFFJ2Pq': {
      name: 'Second Chance',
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
          bab: 6,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qkLJ4zL8xFgpvsFC': {
      name: 'Blistering Feint',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Bluff checks to feint while wielding a weapon that deals fire damage',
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
          race: ['pf1/TPHe88Yhy4SsDpKo'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qnpDMsJHML0DYi8N': {
      name: 'Position of Strength',
      modifiers: [
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'Intimidate checks against unarmed creatures while you wield a weapon you are proficient with',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.int',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qoQXyABPOK9XFT01': {
      name: 'Outer Planes Traveler',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'saves against spells and spell-like abilities with the descriptor of your chosen plane',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.kpl',
          min: 11,
          kind: 'skillRanks',
        },
        {
          kind: 'unchecked',
          unchecked:
            'ability to cast plane shift or gate as a spell or spell-like ability',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qov28nRAcG0RDT6x': {
      name: 'Octopus Thrash',
      modifiers: [
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: -5,
          condition: {
            situation: {
              local:
                'the single trip combat maneuver check against two adjacent foes made with Octopus Thrash',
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
          feat: 'pf1/gTrGPxzN054GfpkM',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/T6L4jsjOxcq4tJDs',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/k4Y7qSzxO7UUzyjO',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.acr',
          min: 7,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.per',
          min: 7,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qovseNnetTEkElrL': {
      name: 'Neckbreaker',
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'untyped',
          value: -5,
          condition: {
            situation: {
              local: 'the attack roll of a Neckbreaker Stunning Fist attempt',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/3Bz97S7E7IqOI4GI',
          kind: 'feat',
        },
        {
          feat: 'pf1/hc7CRKHvhmKRzNKb',
          kind: 'feat',
        },
        {
          feat: 'pf1/ZmQkRk93nbHxsQSt',
          kind: 'feat',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/K7NSrp2uPt6Anl0H',
          kind: 'feat',
        },
        {
          feat: 'pf1/GsjouI6B8X7BA5wN',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.hea',
          min: 12,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qp5jYHYMMuTunxoO': {
      name: 'Improved Reposition (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/CYHloH6aEnfgdxAV',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qq0LsI4SK3iar3m1': {
      name: 'Master Swimmer',
      modifiers: [
        {
          target: 'skill.swm',
          bonusType: 'racial',
          value: 2,
          condition: {
            situation: {
              local:
                'Swim checks, when the swim speed this feat grants is your only swim speed',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/ZRkknePy6wjAgoVH',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.swm',
          min: 10,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qqxRVJLQMoEx5t87': {
      name: 'Deceitful Incompetence',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/h9nHYLxXvIXBTmup',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qrnB5C0tVyUKcyW6': {
      name: 'Godless Healing',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Cannot have a patron deity',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/qskbxLctXvsv0gal': {
      name: 'Net Adept',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          proficiency: {
            baseType: 'net',
          },
          kind: 'proficiency',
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
    'pf1-content/qteiVh3XK8oIl6b2': {
      name: 'Stone Read',
      modifiers: [
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 3,
          condition: {
            situation: {
              local:
                'Perception checks in underground or mountainous environments, with fewer than 10 ranks in Knowledge (dungeoneering)',
            },
          },
        },
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 6,
          condition: {
            situation: {
              local:
                'Perception checks in underground or mountainous environments, with at least 10 ranks in Knowledge (dungeoneering)',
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
    'pf1-content/r3KmfFkjmuBbOwAv': {
      name: "Skald's Vigor",
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/sPqP7QFldieWEADi',
          classFeatureName: 'Raging Song',
          classFeatureClass: 'pf1/G2SqFdNKFxbujzbH',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/r3gyznIPVHLHBguh': {
      name: 'Improved Back to Back',
      modifiers: [
        {
          target: 'ac',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'AC against all flankers until the start of your next turn, after a swift action while adjacent to a flanked ally who also has this feat',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/cme31gKr7nTf4zHq',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.per',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/r6Ytpa6jCtZovGHf': {
      name: 'Guardian of the Wild',
      modifiers: [
        {
          target: 'ac',
          bonusType: 'dodge',
          value: 2,
          condition: {
            situation: {
              local: 'in a terrain type you selected with Attuned to the Wild',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/b4NrtJVllcOQgmzF',
          kind: 'feat',
        },
        {
          race: ['pf1/NgIhxRI0axrf3fcO'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/r7c5Urdl5332rYzt': {
      name: "Mother's Gift",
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
    'pf1-content/r9XAvlQ9lvVRl5LA': {
      name: 'Skill Focus (Knowledge [Geography])',
      modifiers: [
        {
          target: 'skill.kge',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.kge / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/rIdhUwoMwcmLTWgV': {
      name: 'Aldori Style Aegis',
      modifiers: [
        {
          target: 'ac',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local:
                'AC against attacks by creatures other than your designated focused target, while the designation lasts',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/M3eVZ3CBV0qt5i8m',
          kind: 'feat',
        },
        {
          feat: 'pf1/Q1cY8r0Pvb66pMG0',
          kind: 'feat',
        },
        {
          feat: 'pf1/h9nHYLxXvIXBTmup',
          kind: 'feat',
        },
        {
          proficiency: {
            baseType: 'Aldori dueling sword',
          },
          kind: 'proficiency',
        },
        {
          feat: 'pf1/vWiTqHC4Y3Xn1Pme',
          kind: 'feat',
        },
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
          choice: 'Aldori dueling sword',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/rMHkISbwTKbIhQeK': {
      name: 'Psychic Combatant',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'saving throws against psychic spells until your next turn, after spending 1 extra manifestation point',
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
                'saving throws against psychic spells until your next turn, after spending 3 extra manifestation points',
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
          kind: 'unchecked',
          unchecked:
            'Psychic Sensitivity or the ability to cast psychic spells or use psychic spell-like abilities',
        },
        {
          characterLevel: 3,
          kind: 'characterLevel',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/rQ9onSyxMWAsce8E': {
      name: 'Dragonfly Wings',
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                "melee attacks against opponents your size or smaller while using Dragonfly Style beside a vertical surface or a substitute creature (increment over Dragonfly Style's +1)",
            },
          },
        },
        {
          target: 'attack.melee',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'melee attacks against opponents one or two size categories larger than you while using Dragonfly Style beside a vertical surface or a substitute creature',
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
          ability: 'wisdom',
          min: 15,
          kind: 'ability',
        },
        {
          feat: 'pf1-content/HL1tf4QhVXVk969o',
          kind: 'feat',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.acr',
          min: 5,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.clm',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/rYNa23u7AepTsQh2': {
      name: 'Blood Drinker',
      modifiers: [
        {
          target: 'save.fort',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'for 1 hour after drinking fresh blood from a creature of your chosen humanoid subtype',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/puKk997wHX3kIRkR'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/rc0iVuQV77rLnNTz': {
      name: 'Improved Dirty Trick (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/LUOETW7Fm0oPKKWj',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/recLzgw8u1EM9pXf': {
      name: 'Janni Tempest',
      modifiers: [
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'the bull rush or trip check against an opponent you just hit with an unarmed attack while using Janni Style, as your next attack this turn',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/FtftynWKE4dMvwtT',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.acr',
          min: 5,
          kind: 'skillRanks',
        },
        {
          unchecked: 'Perform (dance) 5 ranks',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/rflY8e0Dp1pLpn1b': {
      name: 'Burning Amplification',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/rgBIBvoD35jrvf0C': {
      name: 'Raging Vitality',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'constitution',
          min: 15,
          kind: 'ability',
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
    'pf1-content/rgsj5ra8lAhEpOX0': {
      name: 'Mantis Wisdom',
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'unarmed attack rolls with Stunning Fist attempts while using Mantis Style',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/yux2Kaft8FDKqtsm',
          kind: 'feat',
        },
        {
          feat: 'pf1/GsjouI6B8X7BA5wN',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.hea',
          min: 6,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/rhHjULrhKX7dSb84': {
      name: 'Expanded Phrenic Pool',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/tFy3rxyljSq56HSg',
          classFeatureName: 'Phrenic Pool',
          classFeatureClass: 'pf1/0ahLHNR2864mih3n',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ri6m5LnRgj3gaTNn': {
      name: 'Uncanny Alertness',
      modifiers: [
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 1,
        },
        {
          target: 'skill.sen',
          bonusType: 'untyped',
          value: 1,
        },
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'saving throws against sleep and charm effects',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/Q1cY8r0Pvb66pMG0',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/rmihZ69sIssqqFRX': {
      name: 'Porcupine Defense',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'attacks of opportunity against a larger opponent attempting a combat maneuver against you',
            },
          },
        },
        {
          target: 'cmd',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                "CMD against a larger opponent's combat maneuver that does not provoke attacks of opportunity",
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
          feat: 'pf1/h9nHYLxXvIXBTmup',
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
    'pf1-content/rn51tWYTmqo0m2GR': {
      name: 'Net Maneuvering',
      modifiers: [
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'disarm checks made with a net in melee',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          proficiency: {
            baseType: 'net',
          },
          kind: 'proficiency',
        },
        {
          feat: 'pf1-content/qskbxLctXvsv0gal',
          kind: 'feat',
        },
        {
          bab: 3,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/rqtGPLTD3RxqMctu': {
      name: 'Saving Shield (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/7wKFKyTQ97nci84x',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-363': {
    'pf1-content/rudUlueWYyaGGg8u': {
      name: 'Channel Smite (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/ftBTltVkin3Ko3NJ',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/s2ot16TkBOcEiwjH': {
      name: 'Unbound Bravery',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/h0Brxw6khcjlEf1T',
          classFeatureName: 'Bravery',
          classFeatureClass: 'pf1/WLqBCT5DqmGAx8Wd',
          kind: 'classFeature',
        },
        {
          unchecked: 'worshiper of Cayden Cailean',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/s2uMCxNkdGwfvbCL': {
      name: 'Delectable Feint',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Bluff checks to feint living herbivorous or omnivorous creatures',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'constitution',
          min: 15,
          kind: 'ability',
        },
        {
          unchecked: 'delicious racial trait',
          kind: 'unchecked',
        },
        {
          race: ['pf1/2mWMyKiPWk6Y8cNx'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/s37YnyzMEl6K7YHQ': {
      name: 'Dimensional Awareness',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local:
                'attack of opportunity against a summoned or called creature that materializes in a space you threaten, if you identified the spell that summoned or called it',
            },
          },
        },
      ],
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
    'pf1-content/s3cdpvXKYSHaZqEX': {
      name: 'Fox Shape',
      modifiers: [
        {
          target: 'skill.dis',
          bonusType: 'racial',
          value: 10,
          condition: {
            situation: {
              local: 'in fox shape, Disguise checks made to appear as a fox',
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
          bab: 3,
          kind: 'bab',
        },
        {
          race: ['pf1/GAoJIy6ycj3OovQT'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/s44voHkO1Bl61ruf': {
      name: 'Courage in Numbers',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/iAbIGhm7T2OK9Brt',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/s5jsLCRZTnZ9q8us': {
      name: 'Burning Spell',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/s6Sy6KxxYSXDOmJa': {
      name: 'Skill Focus (Use Magic Device)',
      modifiers: [
        {
          target: 'skill.umd',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.umd / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/sHOIP1nYVrCwEfPs': {
      name: 'Improved Familiar (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/oRJlgRLS32fmoQpy',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/sQi2KLYCUMUZ1zj3': {
      name: 'Skill Focus (Diplomacy)',
      modifiers: [
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.dip / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/sRA506Q1aVWrJ0PY': {
      name: 'Tripping Staff (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/3SHNFH4sS98Nmxsc',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/sRLOSnPTluL2bGiz': {
      name: 'Skilled Driver',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/sSZHBv1JnIrCOgBj': {
      name: "Lamashtu's Mark",
      modifiers: [
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: "while Lamashtu's Mark is visible",
            },
          },
        },
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local: "while Lamashtu's Mark is visible",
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
          unchecked: 'Lamashtu as patron deity',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/sUJC4Ig5T64LHO0J': {
      name: 'Ledge Walker',
      modifiers: [
        {
          target: 'skill.clm',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'Climb checks to catch yourself or another creature while falling',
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
                'saving throws against effects that would cause you to fall prone, such as earthquakes; not your CMD against bull rush or trip',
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
          race: ['pf1/nEltI9y37rKJTeWo'],
          kind: 'race',
        },
        {
          kind: 'unchecked',
          unchecked: 'mountaineer or stability racial trait',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/sUwMFZMDtVqqLswV': {
      name: 'Skill Focus (Knowledge [Planes])',
      modifiers: [
        {
          target: 'skill.kpl',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.kpl / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/sWUweHL54Ai6YB9Q': {
      name: 'Monster Spotter',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Skill Focus (Knowledge [any])',
          kind: 'unchecked',
        },
        {
          unchecked: 'Knowledge (any) 3 ranks',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/saE9soBngr0ZFNiH': {
      name: 'Kinetic Counter',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Cold simple blast, fire simple blast, or water simple blast',
        },
        {
          unchecked: 'kinetic blast class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/smr8wncjHZB1RDgB': {
      name: 'One with the Land',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Favored terrain class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/spgl7Oa2XYHFTQMS': {
      name: 'Secured Armor',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          anyOf: [
            {
              bab: 11,
              kind: 'bab',
            },
            {
              classLevel: 'pf1/WLqBCT5DqmGAx8Wd',
              min: 8,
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
        {
          kind: 'unchecked',
          unchecked: 'proficiency with medium or heavy armor',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/t1z9yRVpSUDqJTzr': {
      name: 'Gate Breaker',
      modifiers: [
        {
          target: 'damage',
          bonusType: 'untyped',
          value: {
            formula: '@ability.str.mod',
          },
          condition: {
            situation: {
              local:
                'damage dealt to an object, unattended or damaged with a sunder combat maneuver',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1/lpXdFoT6OqS5vi2X',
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
    'pf1-content/tEVXizDdbuOyKCIy': {
      name: 'Sickening Spell',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/tFWADj9sdIRLjdOY': {
      name: 'Dolphin Style',
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'melee attack rolls against a creature adjacent to at least two of its other allies while you are not flanking it',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.swm',
          min: 3,
          kind: 'skillRanks',
        },
        {
          anyOf: [
            {
              bab: 3,
              kind: 'bab',
            },
            {
              classLevel: 'pf1/W8dxwZ1CZiwLKsqr',
              min: 3,
              kind: 'classLevel',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/tFt3Eddw6NWnNlbr': {
      name: 'Concilator',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked:
            'Must have successfully requested that the opposing sides of a violent encounter pause for parley',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/tGDTu0hHAPlAdGAp': {
      name: 'Duck and Cover',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/tHe1gBakQvcD75CV': {
      name: 'Sociable',
      modifiers: [
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'for rounds equal to your Charisma modifier (minimum 1) after you use Sociable as a move action',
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
          race: ['pf1/cCepRrfH5SalFfT4'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/tK1z7x1O5AJOrKLD': {
      name: 'Witty Feint',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.blf',
          min: 1,
          kind: 'skillRanks',
        },
        {
          classFeature: 'pf1/RzEzudurxQFirFoF',
          classFeatureName: 'Weapon Training',
          classFeatureClass: 'pf1/WLqBCT5DqmGAx8Wd',
          kind: 'classFeature',
        },
        {
          race: ['pf1/efwHEwjvL9Z94MJI'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/tK85SufzMoPuxy4B': {
      name: 'Kirin Style',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                "while using Kirin Style, saving throws against the attacks of a creature you identified with this style's Knowledge check",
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
                "while using Kirin Style, AC against the attacks of opportunity of a creature you identified with this style's Knowledge check",
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.kar',
          min: 6,
          kind: 'skillRanks',
        },
        {
          unchecked:
            'Knowledge (dungeoneering, local, nature, planes, or religion) 1 rank',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/tKQWRoWv3vWFvqFZ': {
      name: 'Cold Celerity',
      modifiers: [
        {
          target: 'init',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'in conditions of severe cold (below 0 degrees F)',
            },
          },
        },
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'in conditions of severe cold (below 0 degrees F)',
            },
          },
        },
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'for 1 round after any round in which you take cold damage',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/ehqx8txNRGMaNOPt',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/tZEAN61G7WEFHD4J': {
      name: 'Passing Trick',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Bluff check to feint granted by Passing Trick, if you have the Underfoot feat and the opponent is larger than you',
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
          feat: 'pf1/NFxHebU1XhEs5WJh',
          kind: 'feat',
        },
        {
          feat: 'pf1/JreaiTHdyWFNj3Tb',
          kind: 'feat',
        },
        {
          feat: 'pf1/tocde3sKG1O3GKgd',
          kind: 'feat',
        },
        {
          feat: 'pf1/R7L4SlGRlnThqFrP',
          kind: 'feat',
        },
        {
          kind: 'unchecked',
          unchecked: 'size Small or smaller',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/tcBSikJXg2YhVXPF': {
      name: 'Trick Riding',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.rid',
          min: 9,
          kind: 'skillRanks',
        },
        {
          feat: 'pf1/0spsP9ylE3goD3jc',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/teiSM40QeSq99TUv': {
      name: 'Brewmaster',
      modifiers: [
        {
          target: 'skill.crf',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Craft (alchemy) checks',
            },
          },
        },
        {
          target: 'skill.pro',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'Profession (brewer) checks',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Craft (alchemy) 1 rank',
          kind: 'unchecked',
        },
        {
          unchecked: 'Profession (brewer) 1 rank',
          kind: 'unchecked',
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
    'pf1-content/tfN4pIFsyXP6APY2': {
      name: 'Exploit Lore',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'for 1 minute against one creature whose abilities and weaknesses you identified with Knowledge (once per day)',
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
                'for 1 minute against one creature whose abilities and weaknesses you identified with Knowledge (once per day)',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/9Y9dpXEcjXGtH6Pe',
          classFeatureName: 'Monster Lore',
          classFeatureClass: 'pf1/Fv3FbmXptuDRiL5y',
          kind: 'classFeature',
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
    'pf1-content/tk0zKjZTUTvs0y7g': {
      name: 'Snap Shot',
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
          feat: 'pf1/NABgOSBRECIREaha',
          kind: 'feat',
        },
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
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
    'pf1-content/tqt5Hel9C3Y1oFeW': {
      name: "Murderer's Circle",
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/JreaiTHdyWFNj3Tb',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.acr',
          min: 4,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/twegYvMTdh6M3BPB': {
      name: 'Counterpunch',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'dexterity',
          min: 18,
          kind: 'ability',
        },
        {
          feat: 'pf1/h9nHYLxXvIXBTmup',
          kind: 'feat',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
          choice: 'unarmed strike',
          kind: 'feat',
        },
        {
          anyOf: [
            {
              bab: 16,
              kind: 'bab',
            },
            {
              classLevel: 'pf1/iDlGMIezGuqqt8Us',
              min: 12,
              kind: 'classLevel',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/txWcpxC65qJOn3zW': {
      name: 'Kyton Shield',
      modifiers: [
        {
          target: 'ac.shield',
          bonusType: 'shield',
          value: 1,
          condition: {
            situation: {
              local: 'while using Kyton Style and wielding a spiked chain',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'wisdom',
          min: 15,
          kind: 'ability',
        },
        {
          proficiency: {
            baseType: 'spiked chain',
          },
          kind: 'proficiency',
        },
        {
          feat: 'pf1-content/28CQTNWzgU6fLLoM',
          kind: 'feat',
        },
        {
          bab: 5,
          kind: 'bab',
        },
        {
          skillRanks: 'skill.kpl',
          min: 3,
          kind: 'skillRanks',
        },
        {
          unchecked: 'ki pool class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/tyJpdJoBzPnZDA1z': {
      name: 'Aldori Dueling Disciple',
      modifiers: [
        {
          target: 'skill.int',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local: 'Intimidate checks to demoralize opponents',
            },
          },
        },
        {
          target: 'skill.int',
          bonusType: 'morale',
          value: 4,
          condition: {
            situation: {
              local:
                'Intimidate checks to demoralize opponents while participating in a duel',
            },
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/tzJ2YuOHKCmSETdD': {
      name: 'Assisted Ascension',
      modifiers: [
        {
          target: 'skill.clm',
          bonusType: 'untyped',
          value: 5,
          condition: {
            situation: {
              local:
                'Climb checks to catch a falling ally who also has this feat',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.clm',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/u0XRueqIDgRusuCT': {
      name: 'Malleable Form',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.kpl',
          min: 7,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/u3w4OBPsgxe27OAu': {
      name: 'Reckless Moves',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'while using Reckless Moves with an adjacent ally who also has this feat as your counterweight',
            },
          },
        },
        {
          target: 'skill.clm',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'while using Reckless Moves with an adjacent ally who also has this feat as your counterweight',
            },
          },
        },
        {
          target: 'skill.ste',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'while using Reckless Moves with an adjacent ally who also has this feat as your counterweight',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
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
    'pf1-content/uB5YDpj1PGjlMlMZ': {
      name: 'Banner of Doom',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 8,
          kind: 'bab',
        },
        {
          classFeature: 'pf1/pqu1Mvo46iRpVH3I',
          classFeatureName: 'Banner',
          classFeatureClass: 'pf1/u1ed3H9xtYQXTP5v',
          kind: 'classFeature',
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
    'pf1-content/uDeWqzdgq8sVPk9s': {
      name: 'Second Wind',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/ehqx8txNRGMaNOPt',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-364': {
    'pf1-content/uHhrWODx1TFXFZHe': {
      name: 'Fascinated by the Mundane',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.dis',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.han',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.prf',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.umd',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'after completing the Fascinated by the Mundane goal',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'You must have a fey ancestor somewhere in your family line, and you must have the Adopted by the Fey, Fey Meeting, or Met a Fantastic Creature background (Ultimate Campaign 21, 30, and 24, respectively)',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/uKDDzUhvDC031NAz': {
      name: 'Psychic Virtuoso',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked: 'Psychic Sensitivity or ability to cast psychic spells',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/uKSYgayNlrxgPtfU': {
      name: 'Psychovore Style',
      modifiers: [
        {
          target: 'ac.other',
          bonusType: 'dodge',
          value: 1,
          condition: {
            situation: {
              local:
                'while using Psychovore Style, against attacks from the creature whose Sense Motive check you succeeded at, with fewer than 8 Sense Motive ranks',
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
                'while using Psychovore Style, against attacks from the creature whose Sense Motive check you succeeded at, with 8 to 12 Sense Motive ranks',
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
                'while using Psychovore Style, against attacks from the creature whose Sense Motive check you succeeded at, with 13 or more Sense Motive ranks',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.sen',
          min: 3,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/uKpaIMlvkfLq4jsc': {
      name: 'Twin Thunders',
      modifiers: [],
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
          unchecked: 'Two-Weapon Fighting or flurry of blows class feature',
        },
        {
          unchecked: 'Weapon Focus with both wielded weapons',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/uLMcLCAXpmEKwetW': {
      name: 'Censoring Critical',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/JNlMhMhcDO8wkXiw',
          kind: 'feat',
        },
        {
          bab: 15,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/uMz5DQihC4MuWo7T': {
      name: 'Ghost Guide',
      modifiers: [
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'when communicating with a ghost or haunt, with 10 or fewer Diplomacy ranks',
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
                'when communicating with a ghost or haunt, with more than 10 Diplomacy ranks',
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
                'when communicating with a ghost or haunt, with 10 or fewer Sense Motive ranks',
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
                'when communicating with a ghost or haunt, with more than 10 Sense Motive ranks',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'You have encountered a ghost or haunt, or have the Bones, the Died, the Raised Among the Dead, or The Dead One background (all of which are found in Ultimate Campaign)',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/uOF8cUz1P7hZ4e7m': {
      name: 'Pesh Healing',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked: 'Sahir-Afiyun or pesh addict',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/uTK3ZMUiSPw5zZOL': {
      name: 'Gnome Trickster (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/vOMOZeC9pwPuITj2',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/uTOTnKJzgr5SLtJb': {
      name: 'Hymn Singer',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Bardic performance',
          kind: 'unchecked',
        },
        {
          alignment: ['LG', 'NG', 'CG'],
          kind: 'alignment',
        },
        {
          unchecked: 'worshiper of a good deity',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/uZNgJGTL7DdNB3yD': {
      name: 'Intimidate Animals',
      modifiers: [
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: {
            formula: '@ability.wis.mod',
          },
          condition: {
            situation: {
              local: 'on Intimidate checks against animals',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/x2NFrzZxAjuc7WJc',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.int',
          min: 5,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.kna',
          min: 5,
          kind: 'skillRanks',
        },
        {
          unchecked: 'wild empathy class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/uavnT2MmiUpnXv6B': {
      name: 'Iconoclast',
      modifiers: [
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 5,
          condition: {
            situation: {
              local:
                'on the Intimidate check after destroying a holy or unholy symbol with this feat',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/hv9hfAZJ1FVwjdeQ',
          kind: 'feat',
        },
        {
          feat: 'pf1/lpXdFoT6OqS5vi2X',
          kind: 'feat',
        },
        {
          feat: 'pf1/FUW5mIXHNBBIQ1Sq',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.int',
          min: 3,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/udiuGOTJfhe85oMF': {
      name: 'Ironclad Logic',
      modifiers: [
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'on Diplomacy checks that add your Charisma modifier, with fewer than 10 Diplomacy ranks or Intelligence below 27',
            },
          },
        },
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 8,
          condition: {
            situation: {
              local:
                'on Diplomacy checks that add your Charisma modifier, with at least 10 Diplomacy ranks and Intelligence 27 or more',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'intelligence',
          min: 19,
          kind: 'ability',
        },
        {
          skillRanks: 'skill.dip',
          min: 3,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/uedVsjZ7zo1BcxaX': {
      name: 'Nightmare Scars',
      modifiers: [
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'to affect the attitude of magical beasts, monstrous humanoids or worshipers of Lamashtu',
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
                'to affect the attitude of magical beasts, monstrous humanoids or worshipers of Lamashtu',
            },
          },
        },
        {
          target: 'skill.dip',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local: 'to affect the attitude of any other creature',
            },
          },
        },
        {
          target: 'skill.han',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local: 'to affect the attitude of any other creature',
            },
          },
        },
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 2,
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Worshiper of Lamashtu',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/uftmPEw04YVRdcnK': {
      name: 'Lantern Glare',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/EZtWVr1MvjJODNSA',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/xZ9uRVfqe7WpflEL',
          kind: 'feat',
        },
        {
          feat: 'pf1/8rsFtye3PwM6CKli',
          kind: 'feat',
        },
        {
          feat: 'pf1/53urYIbYYpQuoSLd',
          kind: 'feat',
        },
        {
          kind: 'alignment',
          alignment: ['LG', 'NG', 'CG', 'LN', 'LE'],
        },
        {
          anyOf: [
            {
              casterLevel: 11,
              kind: 'casterLevel',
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
    'pf1-content/ugSOPnNDy1vcXowA': {
      name: 'Arcane Shield',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Arcane spellcaster',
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
    'pf1-content/v0qZH7YMlUDfQAIf': {
      name: 'Shield Snag',
      modifiers: [
        {
          target: 'skill.clm',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'when using a shield, on Climb checks to catch yourself on a wall or slope when falling',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/qYv70Ch9RQfi1LQQ',
          kind: 'feat',
        },
        {
          proficiency: {
            category: 'shield',
          },
          kind: 'proficiency',
        },
        {
          feat: 'pf1/Ee7JHADKEK37tTHs',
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
    'pf1-content/v0t360fQwWT3zZmT': {
      name: 'Primal Ancestry',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'wisdom',
          min: 13,
          kind: 'ability',
        },
        {
          unchecked: 'member of the Primordial Ones',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vCxjjlpIndtnSZFE': {
      name: 'Ancient Draconic',
      modifiers: [
        {
          target: 'casterLevel',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'on caster level checks to overcome spell resistance with arcane spells that have a verbal component',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Arcane caster level 5th',
          kind: 'unchecked',
        },
        {
          unchecked: 'speaks Draconic',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vFAcbmY5ebl88c2P': {
      name: 'Bless Equipment',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          casterLevel: 3,
          kind: 'casterLevel',
        },
        {
          unchecked: 'channel energy class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vOMOZeC9pwPuITj2': {
      name: 'Gnome Trickster',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'charisma',
          min: 13,
          kind: 'ability',
        },
        {
          race: ['pf1/efwHEwjvL9Z94MJI'],
          kind: 'race',
        },
        {
          unchecked: 'gnome magic racial trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vRjWh9GGi2iUzmsF': {
      name: 'Distance Thrower',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'strength',
          min: 13,
          kind: 'ability',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vUcSEiYWwBW7VfjB': {
      name: 'Focused Discipline',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: 'fear',
          },
        },
        {
          target: 'attack',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local:
                'for 1 round against the creature whose fear effect failed to affect you',
            },
          },
        },
        {
          target: 'damage',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local:
                'for 1 round against the creature whose fear effect failed to affect you',
            },
          },
        },
        {
          target: 'cmb',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local:
                'for 1 round against the creature whose fear effect failed to affect you',
            },
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vYeCnjlwcD0JsY9x': {
      name: 'Sympathetic Rage',
      modifiers: [
        {
          target: 'ability.str',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local: 'while in a sympathetic rage',
            },
          },
        },
        {
          target: 'ability.con',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local: 'while in a sympathetic rage',
            },
          },
        },
        {
          target: 'save.will',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local: 'while in a sympathetic rage',
            },
          },
        },
        {
          target: 'ac',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local: 'while in a sympathetic rage',
            },
          },
        },
      ],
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
        {
          unchecked: 'nonlawful',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vYuKAXflpkMvcHjc': {
      name: 'Tangle Feet',
      modifiers: [],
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
          unchecked: 'Underfoot',
          kind: 'unchecked',
        },
        {
          race: ['pf1/bOv30pyHB1gFbSTj'],
          kind: 'race',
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
    'pf1-content/vZI5uTnmKJuEXPnu': {
      name: 'Scorching Weapons',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'against fire attacks and spells with the fire or light descriptor',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/TPHe88Yhy4SsDpKo'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vZXZcEleuo9qyFIy': {
      name: 'Patient Strike',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'on the attack roll of an attack readied as a full-round action',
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
    'pf1-content/vd62vtADz4PTTlgg': {
      name: 'Black Powder Spectacle',
      modifiers: [
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: "for 1 round after making your weapon's report louder",
            },
          },
        },
        {
          target: 'skill.prf',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'for 1 round after creating an impressive flash',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked: 'Amateur Gunslinger or the grit class feature',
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
    'pf1-content/vdQNZjiXvUQiwmvk': {
      name: 'Skill Focus (Escape Artist)',
      modifiers: [
        {
          target: 'skill.esc',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.esc / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vk5vM2DwqirZoTNZ': {
      name: 'Earthtouched',
      modifiers: [
        {
          target: 'casterLevel',
          bonusType: 'racial',
          value: 1,
          condition: {
            situation: {
              local: 'when casting sorcerer spells with the earth descriptor',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'charisma',
          min: 15,
          kind: 'ability',
        },
        {
          unchecked: 'stone giant',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vkie3lLGq6LgYp8D': {
      name: 'Skill Focus (Appraise)',
      modifiers: [
        {
          target: 'skill.apr',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.apr / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vqly7rhPkAF6UZ0a': {
      name: 'Wings of the Androsphinx',
      modifiers: [
        {
          target: 'ac.other',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'against charge attacks',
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
          feat: 'pf1/NFxHebU1XhEs5WJh',
          kind: 'feat',
        },
        {
          feat: 'pf1/CYHloH6aEnfgdxAV',
          kind: 'feat',
        },
        {
          anyOf: [
            {
              bab: 1,
              kind: 'bab',
            },
            {
              classLevel: 'pf1/W8dxwZ1CZiwLKsqr',
              min: 1,
              kind: 'classLevel',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vrAmI62MxdBIXIOz': {
      name: 'Improved Stalwart',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/O0e0UCim27GPKFuW',
          kind: 'feat',
        },
        {
          feat: 'pf1/ehqx8txNRGMaNOPt',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/hg5PNIV8c5SoeChq',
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
    'pf1-content/vrYRirtaE2eNm3nU': {
      name: 'Skyseeker Thrash',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'constitution',
          min: 13,
          kind: 'ability',
        },
        {
          feat: 'pf1-content/eRtIjceT7zNWoXD2',
          kind: 'feat',
        },
        {
          feat: 'pf1/Mz8ZG6nqW3NKFZhK',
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
    'pf1-content/vrvc5SHTLDzxgDst': {
      name: 'Spiritual Training',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vtu7WABi0px6LzoW': {
      name: 'Monkey Style',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: {
            formula: 'max(0, @ability.wis.mod)',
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
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.acr',
          min: 5,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.clm',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vu2vHofRtiEe5c62': {
      name: 'Spring-Heeled Style',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'until the start of your next turn after moving 10 or more feet with a move action while using Spring-Heeled Style',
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
          anyOf: [
            {
              feat: 'pf1/ymtj17MI4MdwB0v2',
              kind: 'feat',
            },
            {
              feat: 'pf1/ugQyUpqPBDsqLyra',
              kind: 'feat',
            },
          ],
        },
        {
          bab: 4,
          kind: 'bab',
        },
        {
          unchecked: 'proficiency with light armor',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vu3bCWm5QLfFWrjn': {
      name: 'Death from Above',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vucTzos3FAzoZj5s': {
      name: 'Blighted Critical',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          casterLevel: 5,
          kind: 'casterLevel',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/vz4FGhNM5AbOYlev': {
      name: 'Legacy of Ozem',
      modifiers: [
        {
          target: 'damage',
          bonusType: 'sacred',
          value: 1,
          condition: {
            situation: {
              local: 'when using good-aligned weapons',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 5,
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
    'pf1-content/w8fjZ8PkQNw6mA0i': {
      name: 'Cruelty',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local:
                'for 1 round after dealing bleed damage, causing a fear or pain effect, or reducing an opponent to 0 or fewer hit points',
            },
          },
        },
        {
          target: 'damage',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local:
                'for 1 round after dealing bleed damage, causing a fear or pain effect, or reducing an opponent to 0 or fewer hit points',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Worshiper of Zon-Kuthon',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/w9TpJPxo2uaUTwhl': {
      name: 'Augment Summoning (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/7bJjKqNRrvpXJ4L3',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/wO28WNmxZ2oML0cW': {
      name: 'Electric Eel Style',
      modifiers: [
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'for 1 round on checks to grapple a creature that took electricity damage from your Elemental Fist',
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
    'pf1-content/wPsBzXRmPqq1sBH9': {
      name: 'Shadow Strike',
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
    'pf1-content/wXXzxLbolqoOAsjA': {
      name: 'Toxic Spray',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/I34hZ82Wa8O0ibpX',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/AXr2k74CBg9sKnYd',
          kind: 'feat',
        },
        {
          race: ['pf1/ZVzH0qb1Tqety6fU'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/wY18n9S4JtbN5VDd': {
      name: 'Shrewd Tactician',
      modifiers: [
        {
          target: 'skill.sen',
          bonusType: 'untyped',
          value: 3,
          condition: {
            situation: {
              local: "to resist a foe's Bluff check to feint in combat",
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/Q1cY8r0Pvb66pMG0',
          kind: 'feat',
        },
        {
          feat: 'pf1/h9nHYLxXvIXBTmup',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/wdrAN9P7S5beIMEx': {
      name: 'Hammer Throw',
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
          feat: 'pf1/gTrGPxzN054GfpkM',
          kind: 'feat',
        },
        {
          feat: 'pf1/8rsFtye3PwM6CKli',
          kind: 'feat',
        },
        {
          feat: 'pf1/53urYIbYYpQuoSLd',
          kind: 'feat',
        },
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
    'pf1-content/weePoRFNXCKBgP1S': {
      name: 'Skill Focus (Knowledge [Religion])',
      modifiers: [
        {
          target: 'skill.kre',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.kre / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-365': {
    'pf1-content/wehcjQxFeR0JRnSo': {
      name: 'Extended Animal Focus',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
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
    'pf1-content/wfx7b7xjizyIJXWm': {
      name: 'Startoss Comet',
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
          feat: 'pf1-content/fGtXEmUtSsDwWOSB',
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
    'pf1-content/wi6Oo8ZIpTfhIwOG': {
      name: 'Intuitive Spell',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/witYarhLcitwPfdM': {
      name: 'Cautious Fighter',
      modifiers: [
        {
          target: 'ac.other',
          bonusType: 'dodge',
          value: 2,
          condition: {
            situation: {
              local: 'when fighting defensively or using total defense',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/Hf31mrYb3uucNyLO'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/wkLQRe4mgUEQdUko': {
      name: 'Martial Mastery',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/GVjFNXqADJ9ey0aN',
          kind: 'feat',
        },
        {
          classLevel: 'pf1/WLqBCT5DqmGAx8Wd',
          min: 16,
          kind: 'classLevel',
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
    'pf1-content/wnRO71UYXPCsWlB7': {
      name: 'Linnorm Hunter Retreat',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          ability: 'charisma',
          min: 13,
          kind: 'ability',
        },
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
          feat: 'pf1-content/Z3UeOfVAM9syxe4D',
          kind: 'feat',
        },
        {
          bab: 4,
          kind: 'bab',
        },
        {
          kind: 'unchecked',
          unchecked: 'must have or be an animal companion',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/wnkxvLDmxYfzO3DR': {
      name: 'Natural Ruler',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Hold a leadership role related to running a kingdom',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/wobz3QY2HzfDV19o': {
      name: 'Gnawer',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/CLfVSSqawbVY0aDV',
          kind: 'feat',
        },
        {
          race: ['pf1/rAKaCt6BW3rVv2kN'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/wrIGw4uojygCUKZs': {
      name: 'Improved Rending Fury',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/foytNYMmsvpjYOQ8',
          kind: 'feat',
        },
        {
          bab: 9,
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
    'pf1-content/wwbT2JoGiY57wM8R': {
      name: 'Bat Shape',
      modifiers: [
        {
          target: 'skill.dis',
          bonusType: 'racial',
          value: 10,
          condition: {
            situation: {
              local: 'to appear as a bat',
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
          unchecked: 'werebat-kin',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/wxTMbdpIGLmPi04y': {
      name: 'Rapid Shot (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/NABgOSBRECIREaha',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/x0Osnt5f1VzVx9Mc': {
      name: 'Shaping Focus',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Wild shape class feature',
          kind: 'unchecked',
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
    'pf1-content/x2NFrzZxAjuc7WJc': {
      name: 'Greater Wild Empathy',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.kna',
          min: 5,
          kind: 'skillRanks',
        },
        {
          unchecked: 'wild empathy class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/x5m5Yt8WecURr21g': {
      name: 'Welcome Pain',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/iAbIGhm7T2OK9Brt',
          kind: 'feat',
        },
        {
          unchecked: 'worshiper of Zon-Kuthon',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/x7aISVUmTxBBBzPm': {
      name: 'No Name',
      modifiers: [
        {
          target: 'skill.blf',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.dis',
          bonusType: 'untyped',
          value: 10,
          condition: {
            situation: {
              local:
                'for 10 minutes per gunslinger level (minimum 10 minutes) after spending 1 grit point',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked: 'Grit class feature or Amateur Gunslinger feat',
        },
        {
          skillRanks: 'skill.blf',
          min: 4,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/x8sLoEBpOcCYczDo': {
      name: 'Shocking Amplification',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: -1,
          condition: {
            situation: {
              local:
                'on attack rolls with an electricity spell when using Shocking Amplification',
            },
          },
        },
        {
          target: 'spellDC',
          bonusType: 'untyped',
          value: -1,
          condition: {
            situation: {
              local:
                'for an electricity spell when using Shocking Amplification',
            },
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/xKJhMF8gS9c53RGl': {
      name: 'Bloody Assault',
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'untyped',
          value: -5,
          condition: {
            situation: {
              local: 'while using Bloody Assault',
            },
          },
        },
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: -5,
          condition: {
            situation: {
              local: 'while using Bloody Assault',
            },
          },
        },
      ],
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
          bab: 6,
          kind: 'bab',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/xQTsGbrEoZsqO2Tu': {
      name: "Garen's Discipline",
      modifiers: [
        {
          target: 'save.fort',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                "Fortitude saves chosen with Garen's Discipline (once per round, after using Combat Expertise, fighting defensively or total defense), with base attack bonus below +11",
            },
          },
        },
        {
          target: 'save.fort',
          bonusType: 'untyped',
          value: 3,
          condition: {
            situation: {
              local:
                "Fortitude saves chosen with Garen's Discipline (once per round, after using Combat Expertise, fighting defensively or total defense), with base attack bonus +11 to +15",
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
                "Fortitude saves chosen with Garen's Discipline (once per round, after using Combat Expertise, fighting defensively or total defense), with base attack bonus +16 or higher",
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
                "Reflex saves chosen with Garen's Discipline (once per round, after using Combat Expertise, fighting defensively or total defense), with base attack bonus below +11",
            },
          },
        },
        {
          target: 'save.ref',
          bonusType: 'untyped',
          value: 3,
          condition: {
            situation: {
              local:
                "Reflex saves chosen with Garen's Discipline (once per round, after using Combat Expertise, fighting defensively or total defense), with base attack bonus +11 to +15",
            },
          },
        },
        {
          target: 'save.ref',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                "Reflex saves chosen with Garen's Discipline (once per round, after using Combat Expertise, fighting defensively or total defense), with base attack bonus +16 or higher",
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
                "Will saves chosen with Garen's Discipline (once per round, after using Combat Expertise, fighting defensively or total defense), with base attack bonus below +11",
            },
          },
        },
        {
          target: 'save.will',
          bonusType: 'untyped',
          value: 3,
          condition: {
            situation: {
              local:
                "Will saves chosen with Garen's Discipline (once per round, after using Combat Expertise, fighting defensively or total defense), with base attack bonus +11 to +15",
            },
          },
        },
        {
          target: 'save.will',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                "Will saves chosen with Garen's Discipline (once per round, after using Combat Expertise, fighting defensively or total defense), with base attack bonus +16 or higher",
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/Q1cY8r0Pvb66pMG0',
          kind: 'feat',
        },
        {
          proficiency: {
            baseType: 'Aldori dueling sword',
          },
          kind: 'proficiency',
        },
        {
          feat: 'pf1/n250dFlbykAIAg5Z',
          choice: 'Aldori dueling sword',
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
    'pf1-content/xQzqqLwGexqmDMqV': {
      name: 'Accursed',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'You must carry a curse that can be lifted only by a quest or similar great undertaking, or have the Cursed Birth background',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/xSRzNmOWh9iQHE1w': {
      name: 'Merciless Precision',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Sneak attack class feature',
          kind: 'unchecked',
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
    'pf1-content/xTz0UzAGlMy0iT7u': {
      name: 'Shield Focus (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/7mD4ZksvKFaorAfj',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/xV4Pa9ec7ZCvsfgV': {
      name: 'Channel Deific Essence',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/ieww7CP6JK5pwtpg',
          kind: 'feat',
        },
        {
          unchecked: 'channel energy 5d6',
          kind: 'unchecked',
        },
        {
          classFeature: 'pf1/dMtxCqoMLtD9nEjU',
          classFeatureName: 'Domain (INQ)',
          classFeatureClass: 'pf1/Fv3FbmXptuDRiL5y',
          kind: 'classFeature',
        },
        {
          unchecked: 'same alignment as patron deity',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/xZ9uRVfqe7WpflEL': {
      name: 'Lantern Style',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/8rsFtye3PwM6CKli',
          kind: 'feat',
        },
        {
          kind: 'alignment',
          alignment: ['LG', 'NG', 'CG', 'LN', 'LE'],
        },
        {
          anyOf: [
            {
              casterLevel: 1,
              kind: 'casterLevel',
            },
            {
              classLevel: 'pf1/W8dxwZ1CZiwLKsqr',
              min: 1,
              kind: 'classLevel',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/xb8BTsO3L3mA5u7j': {
      name: 'Nimble Striker',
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
        {
          race: ['pf1/VE4d35yiptv2eyxm'],
          kind: 'race',
        },
        {
          unchecked: 'sprinter racial trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/xdH2VrkYx156Fqo3': {
      name: 'Magical Aptitude (Mythic)',
      modifiers: [
        {
          target: 'skill.spl',
          bonusType: 'untyped',
          value: 2,
        },
        {
          target: 'skill.umd',
          bonusType: 'untyped',
          value: 2,
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/CLSsMyNmdcNAOUKC',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/xeeJzl0wLx3cxk2I': {
      name: "Fury's Fall",
      modifiers: [
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: {
            formula: 'max(0, @ability.dex.mod)',
          },
          condition: {
            situation: 'trip',
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/gTrGPxzN054GfpkM',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/xgRstzkd1nDznrjH': {
      name: 'Skill Focus (Acrobatics)',
      modifiers: [
        {
          target: 'skill.acr',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.acr / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/xlP1vD2FVsJHGcwn': {
      name: 'Fey-Guarded',
      modifiers: [
        {
          target: 'saves',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local:
                'against enchantment and illusion spells and spell-like abilities cast by fey creatures',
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
              min: 3,
              kind: 'skillRanks',
            },
            {
              skillRanks: 'skill.kpl',
              min: 3,
              kind: 'skillRanks',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/xnL8kIYgC9Vr7wIi': {
      name: 'Great Hatred',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'on melee and thrown weapon attacks against targets of your hatred racial trait',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/efwHEwjvL9Z94MJI'],
          kind: 'race',
        },
        {
          unchecked: 'hatred racial trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/xnOsZbEMrjwvoPXO': {
      name: 'Sweeping Disarm',
      modifiers: [
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: -5,
          condition: {
            situation: {
              local: 'on the additional disarm attempt from Sweeping Disarm',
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
          feat: 'pf1/NFxHebU1XhEs5WJh',
          kind: 'feat',
        },
        {
          feat: 'pf1/711B9WNFgpdDKKf2',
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
    'pf1-content/xuwpIat8LGblZo7t': {
      name: 'Footslasher',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local: 'on the attack roll when using Footslasher',
            },
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/xxdVwy7jXtvorlZn': {
      name: 'Dog-Sniff-Hate',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'morale',
          value: 1,
          condition: {
            situation: {
              local: 'against canines',
            },
          },
        },
        {
          target: 'damage',
          bonusType: 'morale',
          value: 2,
          condition: {
            situation: {
              local: 'on weapon damage rolls against canines',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/9yua5ZlomvDj1c7D',
          kind: 'feat',
        },
        {
          race: ['pf1/bOv30pyHB1gFbSTj'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/xzOJssas5SotpF6p': {
      name: 'Improved Low Blow',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          bab: 4,
          kind: 'bab',
        },
        {
          race: ['pf1/Hf31mrYb3uucNyLO'],
          kind: 'race',
        },
        {
          unchecked: 'low-blow racial trait',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/y9zyQg7HBgXAwRPj': {
      name: 'Hardy Liver',
      modifiers: [
        {
          target: 'save.fort',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'against ingested poisons',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/fVRnBIHR4Jq6btvm',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/yA3ardvoZ80ydcA5': {
      name: 'Know Weakness',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'for 1 round against a creature you identified with a Knowledge check',
            },
          },
        },
        {
          target: 'damage',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'for 1 round against a creature you identified with a Knowledge check',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/Pb9pxYrx6tS87euP',
          classFeatureName: 'Bardic Knowledge',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/yPkOzzcdiepPCEGU': {
      name: 'Orc Weapon Expertise',
      modifiers: [
        {
          target: 'damage',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'Bully benefit: wielding an orc weapon you are proficient with, against creatures at least one size smaller',
            },
          },
        },
        {
          target: 'ac.shield',
          bonusType: 'shield',
          value: 1,
          condition: {
            situation: {
              local:
                'Defender benefit: wielding an orc weapon you are proficient with that is not two-handed',
            },
          },
        },
        {
          target: 'ac.shield',
          bonusType: 'shield',
          value: 2,
          condition: {
            situation: {
              local:
                'Defender benefit: wielding a two-handed orc weapon you are proficient with',
            },
          },
        },
        {
          target: 'cmb',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'Trickster benefit: on the chosen combat maneuver with an orc weapon you are proficient with',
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
          unchecked: 'orc',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/yQ9umvXGDD8OVgm4': {
      name: 'Runic Charge',
      modifiers: [
        {
          target: 'casterLevel',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local:
                'to overcome the spell resistance of the target of a touch spell delivered as part of a charge',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          casterLevel: 5,
          kind: 'casterLevel',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ySsoK8dR0dkZe49F': {
      name: "Dryad's Apprentice",
      modifiers: [
        {
          target: 'skill.crf',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local: 'on Craft checks involving wood',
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
          race: ['pf1/ubx4PIbRqmVT93Ds'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/yT08iuXDkvpoLpQB': {
      name: 'Expanded Arcana',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          casterLevel: 1,
          kind: 'casterLevel',
        },
        {
          unchecked: 'see Special',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/yWE76Q8lQxey0rE5': {
      name: 'Burn! Burn! Burn!',
      modifiers: [
        {
          target: 'save.ref',
          bonusType: 'competence',
          value: 4,
          condition: {
            situation: {
              local:
                'to avoid catching on fire or to put yourself out when on fire',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.dev',
          min: 1,
          kind: 'skillRanks',
        },
        {
          race: ['pf1/bOv30pyHB1gFbSTj'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/yWeoemMlICG9OzTw': {
      name: 'Desperate Battler',
      modifiers: [
        {
          target: 'attack.melee',
          bonusType: 'morale',
          value: 1,
          condition: {
            situation: {
              local:
                'when no ally is within 10 feet and you are not receiving aid another',
            },
          },
        },
        {
          target: 'damage.melee',
          bonusType: 'morale',
          value: 1,
          condition: {
            situation: {
              local:
                'when no ally is within 10 feet and you are not receiving aid another',
            },
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/yelJyBhjWtiIMgci': {
      name: 'Elemental Focus (Mythic)',
      modifiers: [
        {
          target: 'spellDC',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'for spells of the energy type chosen for mythic Elemental Focus',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/1frgqDSnQFiTq0MC',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/yg43xz1qpQ3jEGk2': {
      name: 'Shark Tear',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'while in Shark Style, against bleeding creatures',
            },
          },
        },
        {
          target: 'damage',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local: 'while in Shark Style, against bleeding creatures',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/RaOVZlAzRHFKyr24',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.swm',
          min: 6,
          kind: 'skillRanks',
        },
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
    'pf1-content/yh1uhwcYlbswN2Yq': {
      name: 'Gloom Strike',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: 1,
          condition: {
            situation: {
              local:
                'when you and the enemy you attack are both within dim light or darkness',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/pmAO1Sni8xx71pLF',
          kind: 'feat',
        },
        {
          race: ['pf1/6BKIB9hjKwSJorAZ'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ykyL3oNYmQhFKQHz': {
      name: 'Goblin Gunslinger',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/bOv30pyHB1gFbSTj'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ylnxyX4kccdSNziU': {
      name: 'Dragon Ferocity',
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
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/yqzAFEx6eQZ6vffO': {
      name: 'Tengu Raven Form',
      modifiers: [
        {
          target: 'ability.str',
          bonusType: 'size',
          value: 4,
          condition: {
            situation: {
              local: 'in raven form',
            },
          },
        },
        {
          target: 'ability.dex',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local: 'in raven form',
            },
          },
        },
        {
          target: 'ac.natural',
          bonusType: 'naturalArmor',
          value: 4,
          condition: {
            situation: {
              local: 'in raven form',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/qFce4BDmGzgpzRZ6',
          kind: 'feat',
        },
        {
          characterLevel: 7,
          kind: 'characterLevel',
        },
        {
          race: ['pf1/yAS41rHv0WzDmuRm'],
          kind: 'race',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/ysiVBfD42J1pcYyC': {
      name: 'Drow Nobility',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Able to use drow spell-like abilities, drow',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
  'feats-366': {
    'pf1-content/ysvwLWqMLwNmuR4W': {
      name: 'Storm Survivor',
      modifiers: [
        {
          target: 'skill.per',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local: 'in a storm, with fewer than 10 Perception ranks',
            },
          },
        },
        {
          target: 'skill.per',
          bonusType: 'circumstance',
          value: 4,
          condition: {
            situation: {
              local: 'in a storm, with at least 10 Perception ranks',
            },
          },
        },
        {
          target: 'skill.sur',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local: 'in a storm, with fewer than 10 Survival ranks',
            },
          },
        },
        {
          target: 'skill.sur',
          bonusType: 'circumstance',
          value: 4,
          condition: {
            situation: {
              local: 'in a storm, with at least 10 Survival ranks',
            },
          },
        },
        {
          target: 'saves',
          bonusType: 'circumstance',
          value: 2,
          condition: {
            situation: {
              local: 'against adverse effects from a storm',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          skillRanks: 'skill.kna',
          min: 2,
          kind: 'skillRanks',
        },
        {
          skillRanks: 'skill.sur',
          min: 2,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/yux2Kaft8FDKqtsm': {
      name: 'Mantis Style',
      modifiers: [],
      prerequisites: [
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          feat: 'pf1/GsjouI6B8X7BA5wN',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.hea',
          min: 3,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/yzW2Z4DOUDpEeM89': {
      name: 'Center of Power',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Leadership score 13',
          kind: 'unchecked',
        },
        {
          unchecked: 'hold a leadership role related to running a kingdom',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/z32SBXeVSPI3MFzu': {
      name: 'Elf-Magic Defense',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/XmALhWqXdN9yOmtd',
          classFeatureName: 'Favored Enemy',
          classFeatureClass: 'pf1/w3wjj6s3N69BsMc3',
          kind: 'classFeature',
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
    'pf1-content/z4REeulheKMLOc71': {
      name: 'Tempting Bargain',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          unchecked: 'Unchained summoner level 1st',
          kind: 'unchecked',
        },
        {
          unchecked: 'eidolon class feature',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/z7m0lwO20eac6IiO': {
      name: 'Reward of Grace',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'sacred',
          value: 1,
          condition: {
            situation: {
              local: 'for 1 round after using lay on hands',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/WhE4j0Jc82npdMCP',
          classFeatureName: 'Lay on Hands',
          classFeatureClass: 'pf1/ohptcds1d5oG6Bjh',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/z99WD7yC0tQWrXMD': {
      name: 'Studied Spell',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/zBrrZynIB0EXagds': {
      name: 'Armor Focus',
      modifiers: [],
      prerequisites: [
        {
          bab: 1,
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
    'pf1-content/zCmej18pfoicxUl1': {
      name: 'Jabbing Master',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/JreaiTHdyWFNj3Tb',
          kind: 'feat',
        },
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/Ga7V6a4VSOh1B3X8',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/NR7MpUUAISoFdEFR',
          kind: 'feat',
        },
        {
          feat: 'pf1/R7L4SlGRlnThqFrP',
          kind: 'feat',
        },
        {
          feat: 'pf1/FUW5mIXHNBBIQ1Sq',
          kind: 'feat',
        },
        {
          anyOf: [
            {
              bab: 12,
              kind: 'bab',
            },
            {
              classLevel: 'pf1/iDlGMIezGuqqt8Us',
              min: 8,
              kind: 'classLevel',
            },
            {
              classLevel: 'pf1/W8dxwZ1CZiwLKsqr',
              min: 8,
              kind: 'classLevel',
            },
          ],
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/zCrNeo6W5Lir5aKm': {
      name: 'Staggering Blow',
      modifiers: [
        {
          target: 'attack',
          bonusType: 'untyped',
          value: -2,
          condition: {
            situation: {
              local: 'when making a staggering strike with Vital Strike',
            },
          },
        },
      ],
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
    'pf1-content/zL5jIsjVdpJVh5xP': {
      name: 'Supernatural Spy',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Alchemist discovery, arcane discovery, arcanist exploit, or magus arcana class feature and you must either have observed a created magical effect you could not understand or have the Master Craftsman or the Unquenchable Hunger for Knowledge background',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/zMV50uc8XISVI8P2': {
      name: 'Shield Slam (Mythic)',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/GEo7nDHxddLxi66j',
          kind: 'feat',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/zNP31vRQbRDWjBy9': {
      name: 'Boar Ferocity',
      modifiers: [
        {
          target: 'skill.int',
          bonusType: 'untyped',
          value: 2,
          condition: {
            situation: {
              local: 'on Intimidate checks to demoralize opponents',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/2aTFNMs3pW6nUBlr',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/14LVyS60Qg1McdDO',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.int',
          min: 6,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/zPrKFlqlECPav3RK': {
      name: 'Dimensional Dervish',
      modifiers: [],
      prerequisites: [
        {
          kind: 'unchecked',
          unchecked:
            'Ability to use the abundant step class feature or cast dimension door, Dimensional Agility, Dimensional Assault, base attack bonus +6',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/zQYrK8PPgFxyizpv': {
      name: 'Cerberus Style',
      modifiers: [],
      prerequisites: [
        {
          feat: 'pf1/Zeq6RWYv5otvg8q7',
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
    'pf1-content/zWybSUTo0L3ti0Ve': {
      name: 'Skill Focus (Sleight of Hand)',
      modifiers: [
        {
          target: 'skill.slt',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.slt / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/zaUx5Qu2CdJkglKB': {
      name: 'Voice of the Sibyl',
      modifiers: [],
      prerequisites: [
        {
          ability: 'charisma',
          min: 15,
          kind: 'ability',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/zes8vxX3D6CKoYC2': {
      name: 'Skill Focus (Knowledge [History])',
      modifiers: [
        {
          target: 'skill.khi',
          bonusType: 'untyped',
          value: {
            formula: '3 + 3 * min(1, floor(@skillRanks.khi / 10))',
          },
        },
      ],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/zfXrl0SriAhaLyMy': {
      name: 'Empty Quiver Flexibility',
      modifiers: [],
      prerequisites: [
        {
          feat: 'pf1-content/7x1byHLp7haAp2Kw',
          kind: 'feat',
        },
        {
          feat: 'pf1/NABgOSBRECIREaha',
          kind: 'feat',
        },
        {
          feat: 'pf1-content/qYPyZMd1i34nCPnP',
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
    'pf1-content/zouzs8k8I25VXfwa': {
      name: 'Magic Trick',
      modifiers: [],
      situationalNotes: [{}],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/zptUvUmy6gk1JwVJ': {
      name: 'Smell Fear',
      modifiers: [
        {
          target: 'skill.per',
          bonusType: 'untyped',
          value: 4,
          condition: {
            situation: {
              local:
                'to detect shaken, frightened or panicked creatures using scent',
            },
          },
        },
      ],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1-content/ITqwFw6U32n5YDML',
          kind: 'feat',
        },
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
    'pf1-content/zqS2kFaxqbh6swvB': {
      name: 'Elemental Knowledge',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          classFeature: 'pf1/Fjsv2wNC223ofCE8',
          classFeatureName: 'Expanded Element',
          classFeatureClass: 'pf1/vh9TZBE6BRu9sCfE',
          kind: 'classFeature',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/zvGUIrZrYog7vxUC': {
      name: 'Fight On',
      modifiers: [],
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
    'pf1-content/zyQLakvaJwxlKEqY': {
      name: 'Swift Swimmer',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          race: ['pf1/LU6Rgor1wTS5cCRN'],
          kind: 'race',
        },
        {
          unchecked: 'swim speed',
          kind: 'unchecked',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
    'pf1-content/zyZVSe7lH6Bx3CKY': {
      name: 'Deadly Dealer',
      modifiers: [],
      situationalNotes: [{}],
      prerequisites: [
        {
          feat: 'pf1/QvlxYVVsBDlykPKe',
          kind: 'feat',
        },
        {
          skillRanks: 'skill.slt',
          min: 5,
          kind: 'skillRanks',
        },
      ],
      detail: {
        repeatable: 'unreviewed',
      },
    },
  },
} as const;

export const batchGate = {
  'feats-357': {
    'Babble-Peddler': {
      class: 'admitted',
    },
    'Basic Harmony': {
      class: 'admitted',
    },
    'Bull-Catcher Wrangler': {
      class: 'held',
    },
    'Deadhand Initiate': {
      class: 'admitted',
    },
    'Elemental Strike': {
      class: 'admitted',
    },
    'Esoteric Abjuration': {
      class: 'held',
    },
    'Fey Foundling': {
      class: 'admitted',
    },
    'Flumefire Rage': {
      class: 'admitted',
    },
    Kinslayer: {
      class: 'admitted',
    },
    'Masked Symbol': {
      class: 'admitted',
    },
    'Mighty Bite': {
      class: 'held',
    },
    'Moonlight Summons': {
      class: 'admitted',
    },
    'Point-Blank Shot (Mythic)': {
      class: 'admitted',
    },
    'Reckless Rage': {
      class: 'admitted',
    },
    'Sap Adept': {
      class: 'admitted',
    },
    'Selective Spell': {
      class: 'admitted',
    },
    'Shielded Caster': {
      class: 'admitted',
    },
    'Spider Summoner': {
      class: 'held',
      names: 'feats-357-spider-summoner-creature-origins',
    },
    'Stance of the Xorn': {
      class: 'admitted',
    },
    Survivor: {
      class: 'admitted',
    },
    'Swamp Dweller': {
      class: 'held',
    },
    Swamper: {
      class: 'admitted',
    },
    'Swarm Scatter': {
      class: 'held',
      missingNotices: ['PZO9439'],
    },
    'Tribal Scars': {
      class: 'held',
    },
  },
  'feats-358': {
    'Aberrant Tumor': {
      class: 'failure',
    },
    'Allied Spellcaster': {
      class: 'admitted',
    },
    'Bolster Undead': {
      class: 'admitted',
    },
    'Command Plants': {
      class: 'admitted',
    },
    'Criminal Reputation': {
      class: 'admitted',
    },
    'Crisis of Conscience': {
      class: 'admitted',
    },
    'Deny Death': {
      class: 'admitted',
    },
    'Discerning Eye': {
      class: 'admitted',
    },
    'Distant Spell Link': {
      class: 'admitted',
    },
    'Echoes of Stone': {
      class: 'admitted',
    },
    'Fighting Frenzy': {
      class: 'admitted',
    },
    'Focused Ooze Expertise': {
      class: 'admitted',
    },
    'Improved Drag (Mythic)': {
      class: 'admitted',
    },
    'Kirin Strike': {
      class: 'admitted',
    },
    'Knocking Blows': {
      class: 'admitted',
    },
    'Persuasive (Mythic)': {
      class: 'admitted',
    },
    Prophet: {
      class: 'admitted',
    },
    'Shield of Swings': {
      class: 'admitted',
    },
    'Siege Commander': {
      class: 'admitted',
    },
    'Skill Focus (Perform)': {
      class: 'admitted',
    },
    'Skill Focus (Sense Motive)': {
      class: 'admitted',
    },
    'Skill Focus (Spellcraft)': {
      class: 'admitted',
    },
    'Starlight Summons': {
      class: 'admitted',
    },
    'Tag-Team Interrogation': {
      class: 'admitted',
    },
    'Venomous Stare': {
      class: 'admitted',
    },
    'Weapon Specialization (Mythic)': {
      class: 'admitted',
    },
    'Zealous Mind': {
      class: 'admitted',
    },
  },
  'feats-359': {
    'Acrobatic (Mythic)': {
      class: 'admitted',
    },
    'Adept Champion': {
      class: 'admitted',
    },
    'Altitude Affinity': {
      class: 'admitted',
    },
    'Bravery in Action': {
      class: 'admitted',
    },
    'Cleansing Burst': {
      class: 'held',
    },
    'Convincing Persona': {
      class: 'admitted',
    },
    'Covering Shield': {
      class: 'admitted',
    },
    "Eagle's Resolve": {
      class: 'admitted',
    },
    'Elven Spirit': {
      class: 'admitted',
    },
    'Endure Pain': {
      class: 'admitted',
    },
    'Eschew Materials (Mythic)': {
      class: 'admitted',
    },
    'Feral Grace': {
      class: 'admitted',
    },
    'Fiendish Resilience': {
      class: 'admitted',
    },
    'Gray Maiden Initiate': {
      class: 'admitted',
    },
    Haruspicy: {
      class: 'admitted',
    },
    'Improved Beast Hunter': {
      class: 'admitted',
    },
    Leapfrog: {
      class: 'admitted',
    },
    'Possessed Hand': {
      class: 'admitted',
    },
    'Savage Surge': {
      class: 'admitted',
    },
    'Seeds of Doubt': {
      class: 'admitted',
    },
    'Skill Focus (Profession)': {
      class: 'admitted',
    },
    'Step of the Flighty Fey': {
      class: 'admitted',
    },
    'Stunning Assault': {
      class: 'admitted',
    },
    'Stunning Fist Adept': {
      class: 'admitted',
    },
    'Two-Weapon Fighting (Mythic)': {
      class: 'admitted',
    },
  },
  'feats-360': {
    'Aphotic Explorer': {
      class: 'held',
    },
    'Aquatic Ancestry': {
      class: 'admitted',
    },
    'Blood Vengeance': {
      class: 'admitted',
    },
    'Cecaelia Focus Tattoo': {
      class: 'held',
    },
    'Champion of Righteousness': {
      class: 'admitted',
    },
    'Cursed Item Detection': {
      class: 'admitted',
    },
    'Divination Guide': {
      class: 'admitted',
    },
    'Extra Stamina': {
      class: 'admitted',
    },
    'Ferocious Horde': {
      class: 'admitted',
    },
    'Flexible Foe': {
      class: 'admitted',
    },
    'Focused Shot': {
      class: 'admitted',
    },
    Foeslayer: {
      class: 'admitted',
    },
    'Goblin Cleaver': {
      class: 'admitted',
    },
    'Graceful Flier': {
      class: 'held',
    },
    'Guided Star': {
      class: 'admitted',
    },
    'Hellknight Obsession': {
      class: 'held',
    },
    'Indomitable Mountain Style': {
      class: 'admitted',
    },
    'Jungle Survivalist': {
      class: 'admitted',
    },
    'Mage of the Wild': {
      class: 'admitted',
    },
    "Nature's Wrath": {
      class: 'held',
    },
    'Riving Strike': {
      class: 'admitted',
    },
    'Share Feature': {
      class: 'admitted',
    },
    'Spirited Charge (Mythic)': {
      class: 'admitted',
    },
    'Sure and Fleet': {
      class: 'admitted',
    },
    'Twin Thunders Master': {
      class: 'admitted',
    },
    'Virulent Venom': {
      class: 'held',
    },
    'Wings of Air': {
      class: 'admitted',
    },
  },
  'feats-361': {
    'Ancient Tradition': {
      class: 'held',
    },
    Associate: {
      class: 'admitted',
    },
    'Beacon of Hope': {
      class: 'admitted',
    },
    'Celestial Servant': {
      class: 'admitted',
    },
    Champion: {
      class: 'admitted',
    },
    Cunning: {
      class: 'held',
    },
    'Defensive Combat Training (Mythic)': {
      class: 'admitted',
    },
    'Deft Hands (Mythic)': {
      class: 'admitted',
    },
    'Esoteric Transmutation': {
      class: 'held',
    },
    'Expert Sniper': {
      class: 'admitted',
    },
    'Ferocious Beast': {
      class: 'admitted',
    },
    'Fox Trickery': {
      class: 'admitted',
    },
    'Frost Warrior': {
      class: 'held',
    },
    'Gather Might': {
      class: 'held',
      missingNotices: ['PZO9493'],
    },
    'Graceful Athlete': {
      class: 'admitted',
    },
    'Greater Snap Shot': {
      class: 'admitted',
    },
    'Hands of Valor': {
      class: 'admitted',
    },
    'Juju Way': {
      class: 'admitted',
    },
    'Meditation Master': {
      class: 'admitted',
    },
    'Relic Familiarity': {
      class: 'admitted',
    },
    'Sense Metals and Minerals': {
      class: 'held',
    },
    'Serpent Lash': {
      class: 'admitted',
    },
    Shamed: {
      class: 'admitted',
    },
    'Skill Focus (Craft)': {
      class: 'admitted',
    },
    'Soulless Gaze': {
      class: 'admitted',
    },
    'Spirit Beacon': {
      class: 'admitted',
    },
    'Stone Dodger': {
      class: 'admitted',
    },
    'Swordplay Style': {
      class: 'admitted',
    },
    'Tenebrous Spell': {
      class: 'admitted',
    },
    'Tengu Wings': {
      class: 'admitted',
    },
    'Underfoot (BotB)': {
      class: 'admitted',
    },
    'Vigilant Phantom': {
      class: 'admitted',
    },
    'Virtuous Creed': {
      class: 'admitted',
    },
  },
  'feats-362': {
    'Aldori Style Aegis': {
      class: 'admitted',
    },
    'Blistering Feint': {
      class: 'admitted',
    },
    'Blood Drinker': {
      class: 'admitted',
    },
    'Burning Amplification': {
      class: 'admitted',
    },
    'Deceitful Incompetence': {
      class: 'held',
    },
    'Demonic Style': {
      class: 'held',
    },
    'Dragonfly Wings': {
      class: 'held',
      missingNotices: ['PZO9493'],
    },
    'Druidic Decoder': {
      class: 'admitted',
    },
    'Expanded Phrenic Pool': {
      class: 'admitted',
    },
    'Flame Blade Dervish': {
      class: 'admitted',
    },
    'Focused Aberration Expertise': {
      class: 'admitted',
    },
    'Foebane Magic': {
      class: 'admitted',
    },
    'Godless Healing': {
      class: 'admitted',
    },
    'Guardian of the Wild': {
      class: 'admitted',
    },
    'Improved Back to Back': {
      class: 'admitted',
    },
    'Improved Dirty Trick (Mythic)': {
      class: 'admitted',
    },
    'Improved Reposition (Mythic)': {
      class: 'admitted',
    },
    'Janni Tempest': {
      class: 'admitted',
    },
    'Mantis Wisdom': {
      class: 'admitted',
    },
    'Master Swimmer': {
      class: 'admitted',
    },
    "Mother's Gift": {
      class: 'admitted',
    },
    Neckbreaker: {
      class: 'admitted',
    },
    'Net Maneuvering': {
      class: 'admitted',
    },
    'Octopus Thrash': {
      class: 'held',
      missingNotices: ['PZO9493'],
    },
    'Outer Planes Traveler': {
      class: 'admitted',
    },
    'Overwatch Style': {
      class: 'admitted',
    },
    'Owl Dive': {
      class: 'admitted',
    },
    'Pao-Lung Self-Improvement': {
      class: 'held',
    },
    'Porcupine Defense': {
      class: 'admitted',
    },
    'Position of Strength': {
      class: 'held',
    },
    'Psychic Combatant': {
      class: 'admitted',
    },
    'Raging Vitality': {
      class: 'admitted',
    },
    'Saving Shield (Mythic)': {
      class: 'admitted',
    },
    'Second Chance': {
      class: 'admitted',
    },
    "Skald's Vigor": {
      class: 'admitted',
    },
    'Skill Focus (Disguise)': {
      class: 'admitted',
    },
    'Skill Focus (Knowledge [Geography])': {
      class: 'admitted',
    },
    'Stabbing Shot': {
      class: 'admitted',
    },
    Stoic: {
      class: 'admitted',
    },
    'Stone Read': {
      class: 'admitted',
    },
    'Team Pickpocketing': {
      class: 'admitted',
    },
    'Thundering Spell': {
      class: 'admitted',
    },
    'Uncanny Alertness': {
      class: 'admitted',
    },
    'Urdefhan Bladebreaker': {
      class: 'held',
    },
    'Vindictive Fall': {
      class: 'held',
    },
    'Voracious Blade': {
      class: 'held',
    },
  },
  'feats-363': {
    'Aldori Dueling Disciple': {
      class: 'admitted',
    },
    'Assisted Ascension': {
      class: 'held',
    },
    'Banner of Doom': {
      class: 'admitted',
    },
    Brewmaster: {
      class: 'admitted',
    },
    'Burning Spell': {
      class: 'admitted',
    },
    'Channel Smite (Mythic)': {
      class: 'admitted',
    },
    'Cold Celerity': {
      class: 'admitted',
    },
    Concilator: {
      class: 'admitted',
    },
    Counterpunch: {
      class: 'admitted',
    },
    'Courage in Numbers': {
      class: 'admitted',
    },
    'Delectable Feint': {
      class: 'admitted',
    },
    'Dimensional Awareness': {
      class: 'admitted',
    },
    'Dolphin Style': {
      class: 'admitted',
    },
    'Duck and Cover': {
      class: 'admitted',
    },
    'Exploit Lore': {
      class: 'admitted',
    },
    'Fox Shape': {
      class: 'admitted',
    },
    'Gate Breaker': {
      class: 'held',
    },
    'Improved Familiar (Mythic)': {
      class: 'admitted',
    },
    'Kinetic Counter': {
      class: 'admitted',
    },
    'Kirin Style': {
      class: 'admitted',
    },
    'Kyton Shield': {
      class: 'admitted',
    },
    "Lamashtu's Mark": {
      class: 'held',
      missingNotices: ['PZO1002'],
    },
    'Ledge Walker': {
      class: 'admitted',
    },
    'Malleable Form': {
      class: 'held',
    },
    'Monster Spotter': {
      class: 'admitted',
    },
    "Murderer's Circle": {
      class: 'admitted',
    },
    'One with the Land': {
      class: 'admitted',
    },
    'Passing Trick': {
      class: 'admitted',
    },
    'Reckless Moves': {
      class: 'admitted',
    },
    'Second Wind': {
      class: 'admitted',
    },
    'Secured Armor': {
      class: 'admitted',
    },
    'Sickening Spell': {
      class: 'admitted',
    },
    'Skill Focus (Diplomacy)': {
      class: 'admitted',
    },
    'Skill Focus (Knowledge [Planes])': {
      class: 'admitted',
    },
    'Skill Focus (Use Magic Device)': {
      class: 'admitted',
    },
    'Skilled Driver': {
      class: 'admitted',
    },
    Sociable: {
      class: 'admitted',
    },
    'Trick Riding': {
      class: 'admitted',
    },
    'Tripping Staff (Mythic)': {
      class: 'admitted',
    },
    'Unbound Bravery': {
      class: 'admitted',
    },
    'Witty Feint': {
      class: 'admitted',
    },
  },
  'feats-364': {
    'Ancient Draconic': {
      class: 'admitted',
    },
    'Arcane Shield': {
      class: 'admitted',
    },
    'Augment Summoning (Mythic)': {
      class: 'admitted',
    },
    'Black Powder Spectacle': {
      class: 'admitted',
    },
    'Bless Equipment': {
      class: 'admitted',
    },
    'Blighted Critical': {
      class: 'admitted',
    },
    'Censoring Critical': {
      class: 'held',
    },
    Cruelty: {
      class: 'admitted',
    },
    'Death from Above': {
      class: 'admitted',
    },
    'Distance Thrower': {
      class: 'admitted',
    },
    Earthtouched: {
      class: 'held',
    },
    'Electric Eel Style': {
      class: 'held',
    },
    'Fascinated by the Mundane': {
      class: 'admitted',
    },
    'Focused Discipline': {
      class: 'admitted',
    },
    'Ghost Guide': {
      class: 'admitted',
    },
    'Gnome Trickster (Mythic)': {
      class: 'admitted',
    },
    'Hammer Throw': {
      class: 'held',
    },
    'Hymn Singer': {
      class: 'admitted',
    },
    Iconoclast: {
      class: 'admitted',
    },
    'Improved Stalwart': {
      class: 'admitted',
    },
    'Intimidate Animals': {
      class: 'admitted',
    },
    'Ironclad Logic': {
      class: 'admitted',
    },
    'Lantern Glare': {
      class: 'held',
    },
    'Legacy of Ozem': {
      class: 'admitted',
    },
    'Monkey Style': {
      class: 'admitted',
    },
    'Nightmare Scars': {
      class: 'admitted',
    },
    'Patient Strike': {
      class: 'admitted',
    },
    'Pesh Healing': {
      class: 'admitted',
    },
    'Primal Ancestry': {
      class: 'admitted',
    },
    'Psychic Virtuoso': {
      class: 'admitted',
    },
    'Psychovore Style': {
      class: 'held',
    },
    'Scorching Weapons': {
      class: 'admitted',
    },
    'Shadow Strike': {
      class: 'admitted',
    },
    'Shield Snag': {
      class: 'admitted',
    },
    'Shrewd Tactician': {
      class: 'admitted',
    },
    'Skill Focus (Appraise)': {
      class: 'admitted',
    },
    'Skill Focus (Escape Artist)': {
      class: 'admitted',
    },
    'Skill Focus (Knowledge [Religion])': {
      class: 'admitted',
    },
    'Skyseeker Thrash': {
      class: 'held',
    },
    'Spiritual Training': {
      class: 'admitted',
    },
    'Spring-Heeled Style': {
      class: 'admitted',
    },
    'Sympathetic Rage': {
      class: 'admitted',
    },
    'Tangle Feet': {
      class: 'admitted',
    },
    'Toxic Spray': {
      class: 'held',
    },
    'Twin Thunders': {
      class: 'admitted',
    },
    'Wings of the Androsphinx': {
      class: 'admitted',
    },
  },
  'feats-365': {
    Accursed: {
      class: 'admitted',
    },
    'Bat Shape': {
      class: 'held',
      missingNotices: ['PZO9439'],
    },
    'Bloody Assault': {
      class: 'admitted',
    },
    'Burn! Burn! Burn!': {
      class: 'admitted',
    },
    'Cautious Fighter': {
      class: 'admitted',
    },
    'Channel Deific Essence': {
      class: 'held',
    },
    'Desperate Battler': {
      class: 'admitted',
    },
    'Dog-Sniff-Hate': {
      class: 'held',
    },
    'Dragon Ferocity': {
      class: 'admitted',
    },
    'Drow Nobility': {
      class: 'admitted',
    },
    "Dryad's Apprentice": {
      class: 'held',
    },
    'Elemental Focus (Mythic)': {
      class: 'admitted',
    },
    'Expanded Arcana': {
      class: 'admitted',
    },
    'Extended Animal Focus': {
      class: 'admitted',
    },
    'Fey-Guarded': {
      class: 'admitted',
    },
    Footslasher: {
      class: 'admitted',
    },
    "Fury's Fall": {
      class: 'admitted',
    },
    "Garen's Discipline": {
      class: 'admitted',
    },
    'Gloom Strike': {
      class: 'admitted',
    },
    Gnawer: {
      class: 'admitted',
    },
    'Goblin Gunslinger': {
      class: 'admitted',
    },
    'Great Hatred': {
      class: 'admitted',
    },
    'Greater Wild Empathy': {
      class: 'admitted',
    },
    'Hardy Liver': {
      class: 'admitted',
    },
    'Improved Low Blow': {
      class: 'admitted',
    },
    'Improved Rending Fury': {
      class: 'admitted',
    },
    'Intuitive Spell': {
      class: 'admitted',
    },
    'Know Weakness': {
      class: 'admitted',
    },
    'Lantern Style': {
      class: 'held',
    },
    'Linnorm Hunter Retreat': {
      class: 'held',
      missingNotices: ['PZO9493'],
    },
    'Magical Aptitude (Mythic)': {
      class: 'admitted',
    },
    'Martial Mastery': {
      class: 'admitted',
    },
    'Merciless Precision': {
      class: 'admitted',
    },
    'Natural Ruler': {
      class: 'admitted',
    },
    'Nimble Striker': {
      class: 'admitted',
    },
    'No Name': {
      class: 'admitted',
    },
    'Orc Weapon Expertise': {
      class: 'admitted',
    },
    'Rapid Shot (Mythic)': {
      class: 'admitted',
    },
    'Runic Charge': {
      class: 'held',
    },
    'Shaping Focus': {
      class: 'admitted',
    },
    'Shark Tear': {
      class: 'admitted',
    },
    'Shield Focus (Mythic)': {
      class: 'admitted',
    },
    'Shocking Amplification': {
      class: 'admitted',
    },
    'Skill Focus (Acrobatics)': {
      class: 'admitted',
    },
    'Startoss Comet': {
      class: 'admitted',
    },
    'Sweeping Disarm': {
      class: 'held',
      missingNotices: ['PZO9493'],
    },
    'Tengu Raven Form': {
      class: 'admitted',
    },
    'Welcome Pain': {
      class: 'admitted',
    },
  },
  'feats-366': {
    'Armor Focus': {
      class: 'admitted',
    },
    'Boar Ferocity': {
      class: 'admitted',
    },
    'Center of Power': {
      class: 'admitted',
    },
    'Cerberus Style': {
      class: 'held',
    },
    'Deadly Dealer': {
      class: 'admitted',
    },
    'Dimensional Dervish': {
      class: 'admitted',
    },
    'Elemental Knowledge': {
      class: 'held',
    },
    'Elf-Magic Defense': {
      class: 'admitted',
    },
    'Empty Quiver Flexibility': {
      class: 'admitted',
    },
    'Fight On': {
      class: 'admitted',
    },
    'Jabbing Master': {
      class: 'admitted',
    },
    'Magic Trick': {
      class: 'held',
    },
    'Mantis Style': {
      class: 'admitted',
    },
    'Reward of Grace': {
      class: 'admitted',
    },
    'Shield Slam (Mythic)': {
      class: 'admitted',
    },
    'Skill Focus (Knowledge [History])': {
      class: 'admitted',
    },
    'Skill Focus (Sleight of Hand)': {
      class: 'admitted',
    },
    'Smell Fear': {
      class: 'admitted',
    },
    'Staggering Blow': {
      class: 'admitted',
    },
    'Storm Survivor': {
      class: 'admitted',
    },
    'Studied Spell': {
      class: 'admitted',
    },
    'Supernatural Spy': {
      class: 'admitted',
    },
    'Swift Swimmer': {
      class: 'held',
    },
    'Tempting Bargain': {
      class: 'held',
    },
    'Voice of the Sibyl': {
      class: 'admitted',
    },
  },
} as const satisfies Record<string, Readonly<Record<string, GateExpectation>>>;

export const importedWithoutRow = [
  'everythingpath/fighter-armor-training-11', // Armor Training 3 (classFeature)
  'everythingpath/fighter-armor-training-15', // Armor Training 4 (classFeature)
  'everythingpath/fighter-armor-training-7', // Armor Training 2 (classFeature)
  'everythingpath/fighter-bravery-10', // Bravery +3 (classFeature)
  'everythingpath/fighter-bravery-14', // Bravery +4 (classFeature)
  'everythingpath/fighter-bravery-18', // Bravery +5 (classFeature)
  'everythingpath/fighter-bravery-6', // Bravery +2 (classFeature)
  'everythingpath/fighter-weapon-training-13', // Weapon Training 3 (classFeature)
  'everythingpath/fighter-weapon-training-17', // Weapon Training 4 (classFeature)
  'everythingpath/fighter-weapon-training-9', // Weapon Training 2 (classFeature)
  'everythingpath/paladin-smite-evil-10', // Smite Evil 4/day (classFeature)
  'everythingpath/paladin-smite-evil-13', // Smite Evil 5/day (classFeature)
  'everythingpath/paladin-smite-evil-16', // Smite Evil 6/day (classFeature)
  'everythingpath/paladin-smite-evil-19', // Smite Evil 7/day (classFeature)
  'everythingpath/paladin-smite-evil-4', // Smite Evil 2/day (classFeature)
  'everythingpath/paladin-smite-evil-7', // Smite Evil 3/day (classFeature)
  'everythingpath/ranger-favored-enemy-10', // 3rd Favored Enemy (classFeature)
  'everythingpath/ranger-favored-enemy-15', // 4th Favored Enemy (classFeature)
  'everythingpath/ranger-favored-enemy-20', // 5th Favored Enemy (classFeature)
  'everythingpath/ranger-favored-enemy-5', // 2nd Favored Enemy (classFeature)
  'local/race-ability-scores/pf1/19JcztRuEWbrOqQW', // Ability Score Modifiers (Hobgoblin) (racialTrait)
  'local/race-ability-scores/pf1/2mWMyKiPWk6Y8cNx', // Ability Score Modifiers (Ghoran) (racialTrait)
  'local/race-ability-scores/pf1/4i8qiF2QnGnPOyKC', // Ability Score Modifiers (Wyvaran) (racialTrait)
  'local/race-ability-scores/pf1/4qEXPDlfIj1cIvCe', // Ability Score Modifiers (Oread) (racialTrait)
  'local/race-ability-scores/pf1/6BKIB9hjKwSJorAZ', // Ability Score Modifiers (Fetchling) (racialTrait)
  'local/race-ability-scores/pf1/Gy4jOckBEwMjByga', // Ability Score Modifiers (Gillman) (racialTrait)
  'local/race-ability-scores/pf1/Hf31mrYb3uucNyLO', // Ability Score Modifiers (Halfling) (racialTrait)
  'local/race-ability-scores/pf1/JOuAdPAOTat7d5v6', // Ability Score Modifiers (Orc) (racialTrait)
  'local/race-ability-scores/pf1/LMNzbqGSRAFQFE2Y', // Ability Score Modifiers (Kobold) (racialTrait)
  'local/race-ability-scores/pf1/LU6Rgor1wTS5cCRN', // Ability Score Modifiers (Lizardfolk) (racialTrait)
  'local/race-ability-scores/pf1/NgIhxRI0axrf3fcO', // Ability Score Modifiers (Elf) (racialTrait)
  'local/race-ability-scores/pf1/NhEPoXIZWOOunSH7', // Ability Score Modifiers (Cecaelia) (racialTrait)
  'local/race-ability-scores/pf1/TPHe88Yhy4SsDpKo', // Ability Score Modifiers (Ifrit) (racialTrait)
  'local/race-ability-scores/pf1/VE4d35yiptv2eyxm', // Ability Score Modifiers (Catfolk) (racialTrait)
  'local/race-ability-scores/pf1/ZVzH0qb1Tqety6fU', // Ability Score Modifiers (Nagaji) (racialTrait)
  'local/race-ability-scores/pf1/bOv30pyHB1gFbSTj', // Ability Score Modifiers (Goblin) (racialTrait)
  'local/race-ability-scores/pf1/efwHEwjvL9Z94MJI', // Ability Score Modifiers (Gnome) (racialTrait)
  'local/race-ability-scores/pf1/iqJvhd7NbmybUl0y', // Ability Score Modifiers (Undine) (racialTrait)
  'local/race-ability-scores/pf1/nEltI9y37rKJTeWo', // Ability Score Modifiers (Dwarf) (racialTrait)
  'local/race-ability-scores/pf1/nVjKDLZSRONzYm8f', // Ability Score Modifiers (Tiefling) (racialTrait)
  'local/race-ability-scores/pf1/pbX1xj9Z0ZhUfKvZ', // Ability Score Modifiers (Sylph) (racialTrait)
  'local/race-ability-scores/pf1/puKk997wHX3kIRkR', // Ability Score Modifiers (Dhampir) (racialTrait)
  'local/race-ability-scores/pf1/rAKaCt6BW3rVv2kN', // Ability Score Modifiers (Ratfolk) (racialTrait)
  'local/race-ability-scores/pf1/yAS41rHv0WzDmuRm', // Ability Score Modifiers (Tengu) (racialTrait)
  'pf1-content/14LVyS60Qg1McdDO', // Boar Style (feat)
  'pf1-content/1NiYcDLPZqYUT0Jc', // Elemental Fist (feat)
  'pf1-content/1Q8MEwLBfL0Wio3d', // Beast Hunter (feat)
  'pf1-content/1REFic8UHkIVM588', // Fox Style (feat)
  'pf1-content/1frgqDSnQFiTq0MC', // Elemental Focus (feat)
  'pf1-content/28CQTNWzgU6fLLoM', // Kyton Style (feat)
  'pf1-content/2JWwVMFeqHnFDFSv', // Skill Focus (Stealth) (feat)
  'pf1-content/3Bz97S7E7IqOI4GI', // Bonebreaker (feat)
  'pf1-content/3SHNFH4sS98Nmxsc', // Tripping Staff (feat)
  'pf1-content/7i2uVUYd0h6qqKGP', // Owl Style (feat)
  'pf1-content/7wKFKyTQ97nci84x', // Saving Shield (feat)
  'pf1-content/7x1byHLp7haAp2Kw', // Empty Quiver Style (feat)
  'pf1-content/9yua5ZlomvDj1c7D', // Skill Focus (Perception) (feat)
  'pf1-content/AEgF9fHk9qUkt4cd', // Owl Swoop (feat)
  'pf1-content/AXr2k74CBg9sKnYd', // Viscous Venom (feat)
  'pf1-content/CLfVSSqawbVY0aDV', // Sharptooth (feat)
  'pf1-content/EZtWVr1MvjJODNSA', // Lantern Light (feat)
  'pf1-content/EiSKVmyOAd6mGdEb', // Improved Snap Shot (feat)
  'pf1-content/FkuLvwczla3jZ0eC', // Intense Blows (feat)
  'pf1-content/FtftynWKE4dMvwtT', // Janni Style (feat)
  'pf1-content/GVjFNXqADJ9ey0aN', // Martial Versatility (feat)
  'pf1-content/Ga7V6a4VSOh1B3X8', // Jabbing Dancer (feat)
  'pf1-content/Gux7KiSpRLj6nKxW', // Starry Grace (feat)
  'pf1-content/HHQcDDhuWvytoPxl', // Fox Insight (feat)
  'pf1-content/HL1tf4QhVXVk969o', // Dragonfly Style (feat)
  'pf1-content/HZcLHUmCoWirryD0', // Varisian Tattoo (feat)
  'pf1-content/HjPc9WT7tHZfSOuL', // Bull-Catcher Toss (feat)
  'pf1-content/ITqwFw6U32n5YDML', // Keen Scent (feat)
  'pf1-content/K7NSrp2uPt6Anl0H', // Jawbreaker (feat)
  'pf1-content/KxoxorctRlefGwil', // Reach Spell (feat)
  'pf1-content/M3eVZ3CBV0qt5i8m', // Aldori Style (feat)
  'pf1-content/NR7MpUUAISoFdEFR', // Jabbing Style (feat)
  'pf1-content/QmQVSgZBDBcECMRz', // Bull-Catcher Style (feat)
  'pf1-content/RaOVZlAzRHFKyr24', // Shark Style (feat)
  'pf1-content/T6L4jsjOxcq4tJDs', // Octopus Focus (feat)
  'pf1-content/VELtWb5IvSZzThdx', // Dragon Style (feat)
  'pf1-content/VKUgfTRd170uSQyL', // Airy Step (feat)
  'pf1-content/Z3UeOfVAM9syxe4D', // Linnorm Hunter Style (feat)
  'pf1-content/ZRkknePy6wjAgoVH', // Skill Focus (Swim) (feat)
  'pf1-content/b4NrtJVllcOQgmzF', // Attuned to the Wild (feat)
  'pf1-content/bpw5tgVOLDUnnUVx', // Twin Thunders Flurry (feat)
  'pf1-content/cKTRogbjMedE2Dk5', // Skill Focus (Fly) (feat)
  'pf1-content/cme31gKr7nTf4zHq', // Back to Back (feat)
  'pf1-content/dG6vwk8adXTfSRWa', // Unimpeachable Honor (feat)
  'pf1-content/eRtIjceT7zNWoXD2', // Skyseeker Style (feat)
  'pf1-content/fGtXEmUtSsDwWOSB', // Startoss Style (feat)
  'pf1-content/foytNYMmsvpjYOQ8', // Rending Fury (feat)
  'pf1-content/giE3eaeMHgHVapPd', // Combat Stamina (feat)
  'pf1-content/l7CqdrmNxsmEsBBG', // Orc (racialTrait)
  'pf1/0ahLHNR2864mih3n', // Psychic (class)
  'pf1/0bZf3SDkvVOe2ujH', // Lightning Reflexes (feat)
  'pf1/0spsP9ylE3goD3jc', // Mounted Combat (feat)
  'pf1/19JcztRuEWbrOqQW', // Hobgoblin (race)
  'pf1/1omEP6hrq86Bt46B', // Gather Power (classFeature)
  'pf1/26k1Gi7t5BoqxhIj', // Vital Strike (feat)
  'pf1/2TsDfK0SKC8IGVx4', // Smite Evil (classFeature)
  'pf1/2aTFNMs3pW6nUBlr', // Improved Unarmed Strike (feat)
  'pf1/2mWMyKiPWk6Y8cNx', // Ghoran (race)
  'pf1/4i8qiF2QnGnPOyKC', // Wyvaran (race)
  'pf1/4qEXPDlfIj1cIvCe', // Oread (race)
  'pf1/4r83TfLHXrRmXtIn', // Animal Focus (classFeature)
  'pf1/53urYIbYYpQuoSLd', // Precise Shot (feat)
  'pf1/5JFfSqLMCpbRmERa', // Armor Training (classFeature)
  'pf1/5op6M5xchCJNsYRt', // Bloodrage (classFeature)
  'pf1/6BKIB9hjKwSJorAZ', // Fetchling (race)
  'pf1/6GjOjO6r3R06fLwE', // Bard (class)
  'pf1/711B9WNFgpdDKKf2', // Improved Disarm (feat)
  'pf1/7bJjKqNRrvpXJ4L3', // Augment Summoning (feat)
  'pf1/7mD4ZksvKFaorAfj', // Shield Focus (feat)
  'pf1/8rsFtye3PwM6CKli', // Point-Blank Shot (feat)
  'pf1/9FBT6uqlRgaw9gug', // Changeling (race)
  'pf1/9Y9dpXEcjXGtH6Pe', // Monster Lore (classFeature)
  'pf1/9mcYid7xJY9NiySx', // Enlarge Spell (feat)
  'pf1/CLSsMyNmdcNAOUKC', // Magical Aptitude (feat)
  'pf1/CYHloH6aEnfgdxAV', // Improved Reposition (feat)
  'pf1/E27lMw9YNOAjS009', // Bloodrager (class)
  'pf1/EbVLpbO2masMTMBC', // Painful Stare (classFeature)
  'pf1/Ee7JHADKEK37tTHs', // Two-Weapon Fighting (feat)
  'pf1/ElqchQT5WB625HPg', // Eschew Materials (feat)
  'pf1/F9mKy0SmRo4bTdni', // Defensive Combat Training (feat)
  'pf1/FUW5mIXHNBBIQ1Sq', // Power Attack (feat)
  'pf1/Fjsv2wNC223ofCE8', // Expanded Element (classFeature)
  'pf1/Fv3FbmXptuDRiL5y', // Inquisitor (class)
  'pf1/G2SqFdNKFxbujzbH', // Skald (class)
  'pf1/GAoJIy6ycj3OovQT', // Kitsune (race)
  'pf1/GEo7nDHxddLxi66j', // Shield Slam (feat)
  'pf1/GsjouI6B8X7BA5wN', // Stunning Fist (feat)
  'pf1/Gy4jOckBEwMjByga', // Gillman (race)
  'pf1/Hf31mrYb3uucNyLO', // Halfling (race)
  'pf1/I34hZ82Wa8O0ibpX', // Spit Venom (feat)
  'pf1/Immo2BuSe5WGdRW9', // Hunter (class)
  'pf1/JNlMhMhcDO8wkXiw', // Critical Focus (feat)
  'pf1/JOuAdPAOTat7d5v6', // Orc (race)
  'pf1/JreaiTHdyWFNj3Tb', // Dodge (feat)
  'pf1/KQYCRLEdD4bGA5ak', // Evasion (classFeature)
  'pf1/L10V7jTzmMYz62zz', // Persuasive (feat)
  'pf1/LMNzbqGSRAFQFE2Y', // Kobold (race)
  'pf1/LU6Rgor1wTS5cCRN', // Lizardfolk (race)
  'pf1/LUOETW7Fm0oPKKWj', // Improved Dirty Trick (feat)
  'pf1/Mz8ZG6nqW3NKFZhK', // Step Up (feat)
  'pf1/NABgOSBRECIREaha', // Rapid Shot (feat)
  'pf1/NFxHebU1XhEs5WJh', // Combat Expertise (feat)
  'pf1/NgIhxRI0axrf3fcO', // Elf (race)
  'pf1/NhEPoXIZWOOunSH7', // Cecaelia (race)
  'pf1/O0e0UCim27GPKFuW', // Diehard (feat)
  'pf1/O0jbkTJcIji9BNiF', // Intimidating Prowess (feat)
  'pf1/Pb9pxYrx6tS87euP', // Bardic Knowledge (classFeature)
  'pf1/Q1cY8r0Pvb66pMG0', // Alertness (feat)
  'pf1/QaMwiDFQdDwycTUO', // Disruptive (feat)
  'pf1/QvlxYVVsBDlykPKe', // Arcane Strike (feat)
  'pf1/R7L4SlGRlnThqFrP', // Mobility (feat)
  'pf1/RzEzudurxQFirFoF', // Weapon Training (classFeature)
  'pf1/SMyexRzOm5PfjT5I', // Deft Hands (feat)
  'pf1/TPHe88Yhy4SsDpKo', // Ifrit (race)
  'pf1/V2zY7BltkpSXwejy', // Spell Focus (feat)
  'pf1/VE4d35yiptv2eyxm', // Catfolk (race)
  'pf1/W8dxwZ1CZiwLKsqr', // Monk (class)
  'pf1/WLqBCT5DqmGAx8Wd', // Fighter (class)
  'pf1/WhE4j0Jc82npdMCP', // Lay on Hands (classFeature)
  'pf1/XmALhWqXdN9yOmtd', // Favored Enemy (classFeature)
  'pf1/YLCvMNeAF9V31m1h', // Weapon Specialization (feat)
  'pf1/Yf5Wv9X09SUHYCqM', // Vigilante (class)
  'pf1/ZVzH0qb1Tqety6fU', // Nagaji (race)
  'pf1/Zeq6RWYv5otvg8q7', // Cleave (feat)
  'pf1/ZmQkRk93nbHxsQSt', // Improved Grapple (feat)
  'pf1/bOv30pyHB1gFbSTj', // Goblin (race)
  'pf1/cCepRrfH5SalFfT4', // Half-Elf (race)
  'pf1/caHXpWVlJLxRKvOS', // Dual Identity (classFeature)
  'pf1/dCAXgdA6Db1Z3ccz', // Half-Orc (race)
  'pf1/dMtxCqoMLtD9nEjU', // Domain (INQ) (classFeature)
  'pf1/e1zIVW9AcrmRrYvx', // Improved Drag (feat)
  'pf1/e6IaBxKgMxy1yKlr', // Human (race)
  'pf1/efwHEwjvL9Z94MJI', // Gnome (race)
  'pf1/ehqx8txNRGMaNOPt', // Endurance (feat)
  'pf1/fLU25FvuRWMCSxPP', // Mesmerist (class)
  'pf1/fVRnBIHR4Jq6btvm', // Great Fortitude (feat)
  'pf1/ftBTltVkin3Ko3NJ', // Channel Smite (feat)
  'pf1/gTrGPxzN054GfpkM', // Improved Trip (feat)
  'pf1/h0Brxw6khcjlEf1T', // Bravery (classFeature)
  'pf1/h9nHYLxXvIXBTmup', // Combat Reflexes (feat)
  'pf1/hc7CRKHvhmKRzNKb', // Greater Grapple (feat)
  'pf1/iAbIGhm7T2OK9Brt', // Iron Will (feat)
  'pf1/iDlGMIezGuqqt8Us', // Brawler (class)
  'pf1/iYAQs7zjFbgcmect', // Spiritualist (class)
  'pf1/ieww7CP6JK5pwtpg', // Alignment Channel (feat)
  'pf1/iqJvhd7NbmybUl0y', // Undine (race)
  'pf1/jCxcObXJfdDrx4WS', // Acrobatic (feat)
  'pf1/jKVhOxHu6VmUgFdp', // Spirited Charge (feat)
  'pf1/lpXdFoT6OqS5vi2X', // Improved Sunder (feat)
  'pf1/mpe3JHJMINddqLWr', // Arcane Pool (classFeature)
  'pf1/n250dFlbykAIAg5Z', // Weapon Focus (feat)
  'pf1/nEltI9y37rKJTeWo', // Dwarf (race)
  'pf1/nVjKDLZSRONzYm8f', // Tiefling (race)
  'pf1/oRJlgRLS32fmoQpy', // Improved Familiar (feat)
  'pf1/ohptcds1d5oG6Bjh', // Paladin (class)
  'pf1/pbX1xj9Z0ZhUfKvZ', // Sylph (race)
  'pf1/pmAO1Sni8xx71pLF', // Blind-Fight (feat)
  'pf1/pqu1Mvo46iRpVH3I', // Banner (classFeature)
  'pf1/puKk997wHX3kIRkR', // Dhampir (race)
  'pf1/qYv70Ch9RQfi1LQQ', // Improved Shield Bash (feat)
  'pf1/rAKaCt6BW3rVv2kN', // Ratfolk (race)
  'pf1/ryQboCpsLfFBCzdL', // Phantom (classFeature)
  'pf1/sPqP7QFldieWEADi', // Raging Song (classFeature)
  'pf1/tFy3rxyljSq56HSg', // Phrenic Pool (classFeature)
  'pf1/tocde3sKG1O3GKgd', // Improved Feint (feat)
  'pf1/u1ed3H9xtYQXTP5v', // Cavalier (class)
  'pf1/ubx4PIbRqmVT93Ds', // Gathlain (race)
  'pf1/ugQyUpqPBDsqLyra', // Spring Attack (feat)
  'pf1/vWiTqHC4Y3Xn1Pme', // Weapon Finesse (feat)
  'pf1/vh9TZBE6BRu9sCfE', // Kineticist (class)
  'pf1/w3wjj6s3N69BsMc3', // Ranger (class)
  'pf1/x9TM9MHoUl4cv9Ht', // Elemental Focus (classFeature)
  'pf1/xZLcyrEKYZoJPS2k', // Magus (class)
  'pf1/yAS41rHv0WzDmuRm', // Tengu (race)
  'pf1/ymtj17MI4MdwB0v2', // Shot on the Run (feat)
] as const;
