// @vitest-environment node
import { describe, expect, expectTypeOf, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';
import { transformWithEsbuild } from 'vite';
import type { LaunchRow } from '../../scripts/catalog/launch-inventory-schema';
import type { ScheduleClassName } from '../../scripts/catalog/pcgen/schedule-model';
import { reviewedSchedule } from '../../scripts/catalog/pcgen/schedules';
import {
  launchMechanismProofs,
  levelGrantRows,
  reviewedLevelGrants,
  type NamedMechanismProof,
} from '../../scripts/catalog/launch-mechanism-proofs';
import {
  currentMechanismProofs,
  repositoryFileSha256,
  verifyLaunchRows,
  type LaunchVerificationInput,
} from '../../scripts/catalog/launch-verification';
import { currentCalculationIdentity } from '../../src/lib/catalog/calculation-identities';
import { importedCatalogEntrySchema } from '../../src/lib/catalog/imported-entry-schema';
import {
  committedProjection,
  expectReviewedScopeAdmitted,
} from './launch-admission-control';
import {
  loadClassFeatureControl,
  provingKeys,
} from './launch-class-feature-evidence';
import {
  bodies as proofBodies,
  everyLevelClassKey,
  partKey as proofPartKey,
  readThrough,
  sharedClassKey,
} from '../feature-grants-proof';

// The class-feature level-grant family (#775): it proves "Feature/option
// grants and conditions" only for a reviewed parent that a required class's
// scoped entry lists, whose required increments the gate admits, and whose
// entry and edges carry nothing beyond the plain level grant the public
// saved-sheet proof covers. The rows and entries here are synthetic; the
// last describe block is the committed-inventory control.
const mechanism = 'Feature/option grants and conditions';
const proofTest = 'convex/characterSheetFeatureGrants.integration.test.ts';
const situationalProofTest =
  'convex/characterSheetFeatureGrantsSituational.integration.test.ts';
const slotsProofTest =
  'convex/characterSheetClassLevelSlots.integration.test.ts';
// The bodies, shapes and sheet reader the public proofs import, bound beside
// them.
const proofFixture = 'tests/feature-grants-proof.ts';
const slotsProofShapes = 'tests/class-level-slots-proof.ts';
const situationalReader = 'tests/situational-sheet.ts';
const repository = (path: string) => repositoryFileSha256('.', path);
const family = launchMechanismProofs.find(
  (proof): proof is NamedMechanismProof =>
    'mechanism' in proof && proof.family === 'class-feature-level-grants',
);
if (!family?.scope?.featureGrants)
  throw new Error('Missing the class-feature level-grant family');
const familyScope = family.scope;
const familyGrants = family.scope.featureGrants;

/** The registry with the family's reviewed list replaced by these records. */
function withRecords(reviewed: readonly object[]) {
  return launchMechanismProofs.map((proof) =>
    proof === family
      ? {
          ...family,
          scope: {
            ...familyScope,
            featureGrants: { ...familyGrants, reviewed },
          },
        }
      : proof,
  );
}
/** A synthetic reviewed record, with Situational outputs or without. */
const record = (key: string, situational?: object) => ({
  key,
  name: key,
  basis: 'Synthetic.',
  bodyNumbersNotNamedAsMechanism: 'none',
  unmodelledNumber: false,
  ...(situational ? { situational } : {}),
});
/** The registry with the family's reviewed list replaced. */
function withReviewed(keys: readonly string[]) {
  return withRecords(keys.map((key) => record(key)));
}

/**
 * Slice 1's ten plain level grants (#775; Inspire Courage and Smite Evil
 * joined slice 1b in class-situational-party).
 */
const sliceOneKeys = [
  'pf1/TaBxJdJQp5SFDPyn',
  'pf1/RENIeTVjWB7Mq6Mw',
  'pf1/msQWK7TW7mufzf8l',
  'pf1/NwTe1Q2utlsmOAqK',
  'pf1/2M56kfIOws5yYtxq',
  'pf1/2Og23i3rRXu5QQlg',
  'pf1/WNi2SBF6Z2zhBMCl',
  'pf1/yotHT522pQoKDhID',
  'pf1/7BfYNNkYjjBevun8',
  'pf1/Wl3FUflcmvQP0PaQ',
];
/**
 * Slice 1b's six (#775): Bravery, Trap Sense, Poison Resistance and Studied
 * Target, then Inspire Courage and Smite Evil (class-situational-party), each
 * with its curated Situational Modifiers.
 */
const situationalKeys = [
  'pf1/h0Brxw6khcjlEf1T',
  'pf1/BoEkMviJrW0PKmhj',
  'pf1/2qcz39w9O2Qlms0Q',
  'pf1/JnXrphJlr1ULx1MK',
  'pf1/h56K6HEBOItImPPL',
  'pf1/2TsDfK0SKC8IGVx4',
];
/**
 * Slice 3a's two (#783, root decision R1): Bonus Feat (CAV) and Bonus Feats
 * (MAG), each with its reviewed schedule slot.
 */
const scheduleSlotKeys = ['pf1/vfu0FW2XYF7cBUQp', 'pf1/gzBR0qkMdu0KkLV0'];
/** The reviewed rows whose body promises no number left uncalculated. */
const withoutNumbers = [
  "Slayer's Advance",
  'Bravery',
  'Trap Sense',
  'Poison Resistance',
  'Bonus Feat (CAV)',
  'Bonus Feats (MAG)',
];

const keys = {
  parent: 'pf1/proofParent',
  // Shaped exactly like the parent, and off the reviewed list: Rage Powers.
  control: 'pf1/proofRagePowers',
  sixth: 'everythingpath/proof-parent-6',
  tenth: 'everythingpath/proof-parent-10',
  optionalIncrement: 'everythingpath/proof-unchained-parent-6',
  required: 'pf1/proofClass',
  optional: 'pf1/proofUnchainedClass',
};
const optionGrants = (): LaunchRow['mechanisms'][number] => ({
  name: mechanism,
  disposition: 'recorded choice',
  status: 'outstanding',
  contract: 'Retain the complete feature option.',
  evidence: ['row.sources'],
});
function row(
  key: string,
  change: Partial<LaunchRow> = {},
): Parameters<typeof verifyLaunchRows>[0]['rows'][number] {
  return {
    key,
    kind: 'classFeature',
    catalogKey: key,
    requirement: 'required',
    holds: [],
    mechanisms: [optionGrants()],
    sources: [],
    ...change,
  };
}
const incrementRow = (key: string, requirement: LaunchRow['requirement']) =>
  row(key, {
    requirement,
    mechanisms: [
      {
        name: 'Reviewed schedule increment',
        disposition: 'calculated',
        status: 'reused',
        contract: 'Parent computes the benefit once.',
        evidence: ['tests/catalog/pcgen-schedules.test.ts'],
      },
    ],
  });
const classRow = (key: string, requirement: LaunchRow['requirement']) =>
  row(key, { kind: 'class', requirement, mechanisms: [] });

function entry(key: string, detail: object, rest: object = {}) {
  return {
    externalKey: key,
    upstreamKey: key,
    pack: 'class-abilities',
    name: key,
    detail,
    description: '',
    sources: [{ book: 'PZO1110' }],
    modifiers: [],
    unsupported: [],
    ...rest,
  };
}
const classEntry = (key: string, features: readonly [number, string][]) =>
  entry(key, {
    kind: 'class',
    hitDie: 10,
    bab: 'full',
    saves: { fort: 'good', ref: 'poor', will: 'poor' },
    classSkills: [],
    tag: key,
    classKind: 'base',
    skillRanksPerLevel: 2,
    featuresByLevel: features.map(([classLevel, externalKey]) => ({
      classLevel,
      externalKey,
    })),
    picksByLevel: [],
  });
const requiredFeatures: [number, string][] = [
  [2, keys.parent],
  [6, keys.sixth],
  [10, keys.tenth],
  [2, keys.control],
];

type Case = {
  rows?: Partial<Record<keyof typeof keys, Partial<LaunchRow>>>;
  parentEntry?: object;
  requiredClass?: object | null;
  optionalClass?: object;
  admitted?: readonly string[];
  held?: readonly string[];
  edges?: Parameters<typeof verifyLaunchRows>[0]['edges'];
  issues?: readonly string[];
  input?: Partial<LaunchVerificationInput>;
  registry?: readonly unknown[];
};
/** The case's scoped entries: the parent, the control and both classes. */
function scopedEntries(change: Case) {
  const required =
    change.requiredClass === undefined
      ? classEntry(keys.required, requiredFeatures)
      : change.requiredClass;
  return [
    change.parentEntry ?? entry(keys.parent, { kind: 'classFeature' }),
    entry(keys.control, { kind: 'classFeature' }),
    ...(required ? [required] : []),
    change.optionalClass ??
      classEntry(keys.optional, [[6, keys.optionalIncrement]]),
  ];
}
/** The parent's and the control's proven mechanisms, for one synthetic build. */
function proven(change: Case = {}) {
  const rows = [
    row(keys.parent),
    row(keys.control),
    incrementRow(keys.sixth, 'required'),
    incrementRow(keys.tenth, 'required'),
    incrementRow(keys.optionalIncrement, 'optional'),
    classRow(keys.required, 'required'),
    classRow(keys.optional, 'optional'),
  ].map((built) => {
    const named = Object.entries(keys).find(([, key]) => key === built.key);
    const override = named && change.rows?.[named[0] as keyof typeof keys];
    return override ? { ...built, ...override } : built;
  });
  const edges = [
    { from: keys.sixth, to: keys.parent, kind: 'requirement' as const },
    { from: keys.tenth, to: keys.parent, kind: 'requirement' as const },
    {
      from: keys.optionalIncrement,
      to: keys.parent,
      kind: 'requirement' as const,
    },
    ...(change.edges ?? []),
  ];
  const held = change.held ?? [];
  // The classes are unadmitted (root decision R1); everything else is
  // admitted, except an unadmitted optional increment.
  const admitted = (
    change.admitted ?? [keys.parent, keys.control, keys.sixth, keys.tenth]
  ).filter((key) => !held.includes(key));
  const input: LaunchVerificationInput = {
    admission: {
      admitted: admitted.map((externalKey) => ({
        externalKey,
        reason: 'Admitted.',
      })),
      held: held.map((externalKey) => ({ externalKey, reason: 'Held.' })),
      dependentOmissions: [],
      retainedExceptions: [],
      failures: [],
    },
    scopeBuild: {
      entries: scopedEntries(change),
      remaps: new Map(),
      resources: new Map(),
    },
    unsupported: {
      entries: [
        {
          externalKey: keys.parent,
          issues: (change.issues ?? ['gameContent']).map((field) => ({
            field,
            reason: 'Why.',
          })),
        },
      ],
    },
    proofs: {
      registry: change.registry ?? withReviewed([keys.parent]),
      sha256Of: repository,
    },
    proseCases: [],
    calculationIdentity: currentCalculationIdentity,
    stale: [],
    ...change.input,
  };
  const verified = verifyLaunchRows({ rows, edges }, input);
  const of = (key: string) =>
    verified.find((found) => found.key === key)?.mechanisms;
  return { parent: of(keys.parent), control: of(keys.control) };
}
const outstanding = { parent: [], control: [] };

describe('the class-feature level-grant family', () => {
  it('names its public saved-sheet proof with its current bytes, the current calculation identity and its reviewed rows', () => {
    expect(family).toMatchObject({
      mechanism,
      kinds: ['classFeature'],
      tests: [
        { path: proofTest },
        { path: situationalProofTest },
        { path: slotsProofTest },
        { path: proofFixture },
        { path: slotsProofShapes },
        { path: situationalReader },
      ],
      calculationIdentity: currentCalculationIdentity,
      disqualifying: ['changes', 'curation'],
      scope: {
        detailKind: 'classFeature',
        nonEmpty: [],
        empty: [
          'parentFeature',
          'part',
          'duplicateUpgrade',
          'picksByLevel',
          'spellcasting',
        ],
        featureGrants: { shape: 'level-grant' },
      },
    });
    expect(
      currentMechanismProofs({
        registry: launchMechanismProofs,
        sha256Of: repository,
      }),
    ).toContainEqual(family);
    // #775's fixed keys, each with a cited review basis and its body's
    // numbers recorded (owner question O1): slice 1's ten plain level
    // grants, slice 1b's six parents with Situational Modifiers, then #783's
    // two with their schedule slots.
    expect(reviewedLevelGrants.map(({ key }) => key).sort()).toEqual(
      [...sliceOneKeys, ...situationalKeys, ...scheduleSlotKeys].sort(),
    );
    expect(
      reviewedLevelGrants
        .filter(({ scheduleSlot }) => scheduleSlot)
        .map(({ key }) => key),
    ).toEqual(scheduleSlotKeys);
    expect(
      reviewedLevelGrants
        .filter(({ situational }) => situational)
        .map(({ key }) => key)
        .sort(),
    ).toEqual([...situationalKeys].sort());
    for (const reviewed of reviewedLevelGrants) {
      expect(reviewed.basis, reviewed.name).toMatch(
        /packs\/class-abilities\/.+\.yaml/,
      );
      expect(reviewed.bodyNumbersNotNamedAsMechanism, reviewed.name).not.toBe(
        '',
      );
    }
    expect(
      reviewedLevelGrants
        .filter(({ unmodelledNumber }) => !unmodelledNumber)
        .map(({ name }) => name),
    ).toEqual(withoutNumbers);
  });
  it('holds each public proof to the bodies, shapes or reader bound beside it: the path is among the imports the proof keeps after the runner’s transform', async () => {
    for (const [proof, bound] of [
      [proofTest, proofFixture],
      [situationalProofTest, situationalReader],
      [slotsProofTest, slotsProofShapes],
    ] as const) {
      // The transform the runner applies to the proof (Vite's esbuild
      // plugin, by the proof's own filename and so by its tsconfig): an
      // import it erases, such as one used only in a type, is no import.
      // The output's import declarations are read from its syntax tree;
      // relative means `./` or `../`.
      const { code } = await transformWithEsbuild(
        readFileSync(join('.', proof), 'utf8'),
        resolve(proof),
        { target: 'esnext' },
      );
      const output = ts.createSourceFile(proof, code, ts.ScriptTarget.Latest);
      const imported = output.statements
        .filter(ts.isImportDeclaration)
        .flatMap(({ moduleSpecifier: specifier }) =>
          ts.isStringLiteral(specifier) && /^\.\.?\//.test(specifier.text)
            ? [`${join(dirname(proof), specifier.text)}.ts`]
            : [],
        );
      expect(imported, proof).toContain(bound);
    }
  });
  it('lists the reviewed rows the owner’s answer to O1 counts: all eighteen, those without an unmodelled number, or none', () => {
    const named = (answer: Parameters<typeof levelGrantRows>[0]) =>
      levelGrantRows(answer).map(({ name }) => name);
    expect(named('count')).toHaveLength(18);
    expect(named('without-numbers')).toEqual(withoutNumbers);
    expect(named('none')).toEqual([]);
    // The registry is built with the owner's answer (O1: yes, all 18).
    expect(familyGrants.reviewed).toEqual(levelGrantRows('count'));
  });

  it('proves a reviewed parent whose required class lists it and whose required increments are admitted', () => {
    expect(proven()).toEqual({ parent: [mechanism], control: [] });
    // Retained source fields say nothing about the grant.
    expect(proven({ issues: ['gameContent', 'changesNote'] })).toEqual({
      parent: [mechanism],
      control: [],
    });
    // Both on the list: the identical control then proves too.
    expect(
      proven({ registry: withReviewed([keys.parent, keys.control]) }),
    ).toEqual({ parent: [mechanism], control: [mechanism] });
  });

  it('keeps the mechanism outstanding when no required class lists the row, or a required increment is not admitted', () => {
    // Only an optional class lists it.
    expect(
      proven({
        requiredClass: classEntry(keys.required, [[10, keys.tenth]]),
        optionalClass: classEntry(keys.optional, [
          [2, keys.parent],
          [2, keys.control],
        ]),
      }),
    ).toEqual(outstanding);
    expect(proven({ rows: { required: { requirement: 'optional' } } })).toEqual(
      outstanding,
    );
    // No class lists it, or the required class has no scoped entry.
    expect(proven({ requiredClass: classEntry(keys.required, []) })).toEqual(
      outstanding,
    );
    expect(proven({ requiredClass: null })).toEqual(outstanding);
    // A required increment unadmitted or held.
    expect(
      proven({ admitted: [keys.parent, keys.control, keys.sixth] }),
    ).toEqual({ parent: [], control: [] });
    expect(proven({ held: [keys.tenth] })).toEqual(outstanding);
    // An admitted optional increment changes nothing; an unadmitted one
    // (above, by default) doesn't refuse.
    expect(
      proven({
        admitted: [
          keys.parent,
          keys.control,
          keys.sixth,
          keys.tenth,
          keys.optionalIncrement,
        ],
      }),
    ).toEqual({ parent: [mechanism], control: [] });
  });

  it('keeps the mechanism outstanding when the entry carries Modifiers, slots, prerequisites, proficiencies or increment, pick or casting detail', () => {
    const parent = (rest: object, detail: object = {}) => {
      const parentEntry = entry(
        keys.parent,
        { kind: 'classFeature', ...detail },
        rest,
      );
      // Each refused entry is a valid imported entry: the field refuses it.
      expect(importedCatalogEntrySchema.safeParse(parentEntry).success).toBe(
        true,
      );
      return proven({ parentEntry });
    };
    const modifier = { target: 'save.will', bonusType: 'morale', value: 1 };
    for (const [label, rest] of [
      ['modifier', { modifiers: [modifier] }],
      ['feat slot', { grantsSlots: [{ kind: 'feat', count: 1 }] }],
      ['prerequisite', { prerequisites: [{ bab: 1 }] }],
      ['proficiency', { proficiencies: [{ group: 'Heavy armor' }] }],
    ] as const)
      expect(parent(rest), label).toEqual(outstanding);
    // A descriptive note restating the body (Armor Mastery's) is no Modifier.
    expect(
      parent({
        situationalNotes: [{ text: 'Damage reduction 5/— while armored.' }],
      }),
    ).toEqual({ parent: [mechanism], control: [] });
    for (const [label, detail] of [
      ['parentFeature', { parentFeature: keys.control }],
      ['part', { part: `2:${keys.parent}` }],
      ['duplicateUpgrade', { duplicateUpgrade: keys.control }],
      [
        'picksByLevel',
        { picksByLevel: [{ classLevel: 2, list: 'Rage Powers', count: 1 }] },
      ],
      [
        'spellcasting',
        { spellcasting: { chooses: 'domain', optionGrantsSpells: false } },
      ],
    ] as const)
      expect(parent({}, detail), label).toEqual(outstanding);
    // An entry of another kind.
    expect(
      proven({ parentEntry: entry(keys.parent, { kind: 'manual' }) }),
    ).toEqual(outstanding);
  });

  it('keeps the mechanism outstanding with an outgoing requirement edge, a changes or curation issue, stale evidence or no gate admission', () => {
    expect(
      proven({
        edges: [
          { from: keys.parent, to: 'pf1/proofOption', kind: 'requirement' },
        ],
      }),
    ).toEqual(outstanding);
    // Other outgoing edges (citations) don't refuse.
    expect(
      proven({
        edges: [{ from: keys.parent, to: 'rule/citation', kind: 'citation' }],
      }),
    ).toEqual({ parent: [mechanism], control: [] });
    for (const field of [
      'changes',
      'changes.0.formula',
      'curation',
      'curation.mechanics',
    ])
      expect(proven({ issues: [field] }), field).toEqual(outstanding);
    expect(
      proven({ input: { calculationIdentity: 'sha256:' + 'f'.repeat(64) } }),
    ).toEqual({ parent: [], control: [] });
    for (const stale of [
      proofTest,
      situationalProofTest,
      slotsProofTest,
      proofFixture,
      slotsProofShapes,
      situationalReader,
    ])
      expect(
        proven({
          input: {
            proofs: {
              registry: withReviewed([keys.parent]),
              sha256Of: (path) =>
                path === stale ? 'e'.repeat(64) : repository(path),
            },
          },
        }),
        stale,
      ).toEqual(outstanding);
    // Not admitted: the row isn't verified at all.
    expect(
      proven({ admitted: [keys.control, keys.sixth, keys.tenth] }),
    ).toEqual({ parent: undefined, control: [] });
  });

  it('never proves a class feature through an entry without the level-grant scope', () => {
    const unscoped = {
      family: 'feature-option-grants',
      mechanism,
      kinds: ['classFeature', 'companionFeature'],
      tests: [
        { path: proofTest, sha256: repository(proofTest) ?? '0'.repeat(64) },
      ],
      calculationIdentity: currentCalculationIdentity,
      disqualifying: [],
    };
    expect(proven({ registry: [unscoped] })).toEqual(outstanding);
    expect(
      proven({
        registry: [
          {
            ...unscoped,
            scope: { detailKind: 'classFeature', nonEmpty: [], empty: [] },
          },
        ],
      }),
    ).toEqual(outstanding);
    // The same entry still proves a row of another kind it names.
    expect(
      proven({
        registry: [unscoped],
        rows: { parent: { kind: 'companionFeature' } },
      }),
    ).toEqual({ parent: [mechanism], control: [] });
  });
});

// A parent with curated Situational Modifiers (#775 slice 1b, root decision
// R2 amended): its record binds the source bytes and the exact Situation
// outputs, shaped as Bravery's.
const sourceSha256 = 'c'.repeat(64);
const fear = {
  target: 'save.will',
  bonusType: 'untyped',
  value: { formula: 'floor((@classLevel.proofclass + 2) / 4)' },
  condition: { situation: 'fear' },
};
const situational = (modifiers: readonly object[] = [fear]) => ({
  sourceSha256,
  modifiers,
});
const bound = { rows: { parent: { sources: [source(sourceSha256)] } } };
function source(rawSha256: string): LaunchRow['sources'][number] {
  return {
    repository: 'pf1',
    pin: '418761d2e16a6037c0156bb4a241f7cea5a2986d',
    locator: 'packs/class-abilities/proof-parent.yaml',
    rawSha256,
    effectiveSha256: rawSha256,
  };
}
/** The parent, carrying these Modifiers, under these reviewed records. */
function provenSituational(
  modifiers: readonly object[],
  reviewed: readonly object[],
  change: Case = {},
) {
  return proven({
    ...bound,
    parentEntry: entry(keys.parent, { kind: 'classFeature' }, { modifiers }),
    registry: withRecords(reviewed),
    ...change,
  });
}

describe('the class-feature level-grant family with reviewed Situational Modifiers', () => {
  it('proves a listed parent whose entry carries exactly the reviewed Situation outputs from the reviewed source bytes', () => {
    expect(
      provenSituational([fear], [record(keys.parent, situational())]),
    ).toEqual({ parent: [mechanism], control: [] });
    // Every other structural check still holds: here, a required increment
    // unadmitted.
    expect(
      provenSituational([fear], [record(keys.parent, situational())], {
        admitted: [keys.parent, keys.control, keys.sixth],
      }),
    ).toEqual(outstanding);
  });

  it('keeps the mechanism outstanding when a Situation output differs from the reviewed one', () => {
    const differing = {
      target: { ...fear, target: 'save.ref' },
      'bonus type': { ...fear, bonusType: 'morale' },
      formula: {
        ...fear,
        value: { formula: 'floor((@classLevel.proofclass + 3) / 4)' },
      },
      'constant value': { ...fear, value: 1 },
      Situation: { ...fear, condition: { situation: 'charm' } },
      'local Situation': {
        ...fear,
        condition: { situation: { local: 'fear' } },
      },
    };
    for (const [label, modifier] of Object.entries(differing))
      expect(
        provenSituational([modifier], [record(keys.parent, situational())]),
        label,
      ).toEqual(outstanding);
    // An extra or a missing Modifier, either way round.
    const second = { ...fear, target: 'save.fort' };
    expect(
      provenSituational([fear, second], [record(keys.parent, situational())]),
    ).toEqual(outstanding);
    expect(
      provenSituational(
        [fear],
        [record(keys.parent, situational([fear, second]))],
      ),
    ).toEqual(outstanding);
    // No Modifier at all on the entry.
    expect(provenSituational([], [record(keys.parent, situational())])).toEqual(
      outstanding,
    );
    // The source bytes changed since the review.
    expect(
      provenSituational([fear], [record(keys.parent, situational())], {
        rows: { parent: { sources: [source('d'.repeat(64))] } },
      }),
    ).toEqual(outstanding);
  });

  it('refuses a parent with curated Modifiers that is unlisted, or listed without Situation outputs', () => {
    // Off the list: the control is listed instead.
    expect(
      provenSituational([fear], [record(keys.control, situational())]),
    ).toEqual(outstanding);
    // Listed as a plain level grant (slice 1's record): its Modifiers refuse.
    expect(provenSituational([fear], [record(keys.parent)])).toEqual(
      outstanding,
    );
  });

  it('refuses a parent with an unconditional curated Modifier', () => {
    const unconditional = { ...fear, condition: undefined };
    const { condition: _, ...bare } = fear;
    // An unconditional Modifier beside the reviewed one.
    expect(
      provenSituational([fear, bare], [record(keys.parent, situational())]),
    ).toEqual(outstanding);
    // A record reviewing an unconditional Modifier, or a Routine Option, is
    // no valid registry entry, so the family proves nothing at all.
    for (const [label, modifier] of [
      ['no condition', bare],
      ['undefined condition', unconditional],
      ['option', { ...fear, condition: { option: true } }],
    ] as const) {
      const registry = withRecords([
        record(keys.parent, situational([modifier])),
        record(keys.control),
      ]);
      expect(
        currentMechanismProofs({ registry, sha256Of: repository }).some(
          (proof) =>
            'family' in proof && proof.family === 'class-feature-level-grants',
        ),
        label,
      ).toBe(false);
      expect(provenSituational([modifier], [], { registry }), label).toEqual(
        outstanding,
      );
    }
  });

  it('keeps the mechanism outstanding when the entry also carries slots, prerequisites or proficiencies', () => {
    for (const [label, rest] of [
      ['feat slot', { grantsSlots: [{ kind: 'feat', count: 1 }] }],
      ['prerequisite', { prerequisites: [{ bab: 1 }] }],
      ['proficiency', { proficiencies: [{ group: 'Heavy armor' }] }],
    ] as const)
      expect(
        proven({
          ...bound,
          parentEntry: entry(
            keys.parent,
            { kind: 'classFeature' },
            { modifiers: [fear], ...rest },
          ),
          registry: withRecords([record(keys.parent, situational())]),
        }),
        label,
      ).toEqual(outstanding);
  });
});

describe('the class-feature level-grant family over the committed inventory', () => {
  it('proves exactly the reviewed rows at the base’s gate, and the list is what refuses the structurally identical rows', async () => {
    // Every admitted classFeature row carrying the mechanism at the base,
    // with its classes and increments (`loadClassFeatureControl`).
    const {
      project: projectAll,
      familyRows,
      admission,
    } = await loadClassFeatureControl((found) =>
      found.mechanisms.some(
        ({ name, status }) => name === mechanism && status === 'outstanding',
      ),
    );
    const project = (registry: readonly unknown[]) =>
      provingKeys(projectAll(registry), (name) => name === mechanism);
    const reviewed = familyGrants.reviewed.map(({ key }) => key).sort();
    // The committed registry over the real entries and the base's gate.
    const control = project(launchMechanismProofs);
    expect(control).toEqual(reviewed);
    expect(control).toEqual(
      [...sliceOneKeys, ...situationalKeys, ...scheduleSlotKeys].sort(),
    );
    // Listed without their reviewed Situation outputs, slice 1b's six prove
    // nothing: their curated Modifiers refuse them.
    expect(
      project(withReviewed(reviewed)).filter((key) =>
        situationalKeys.includes(key),
      ),
    ).toEqual([]);
    // Without the list (every admitted parent on it), the structural checks
    // alone pass more rows: the eleven chosen-option, conditional and
    // dual-shape parents (design Q4, risk 1), and Armor Training (Heavy
    // Armor), which the Fighter's entry lists at its Foundry level with no
    // grant edge in the inventory, so the design's rows missed it.
    // party-227-holds (#608 batch) admitted Exchange Spell (Low) and
    // (Medium), two more such parents the list doesn't name.
    const structural = project(
      withRecords(
        familyRows.map(
          ({ key }) =>
            familyGrants.reviewed.find((listed) => listed.key === key) ??
            record(key),
        ),
      ),
    );
    const byKey = new Map(familyRows.map((found) => [found.key, found.name]));
    expect(
      structural
        .filter((key) => !reviewed.includes(key))
        .map((key) => byKey.get(key))
        .sort(),
    ).toEqual([
      'Armor Training (Heavy Armor)',
      'Bloodline Spells (BLO)',
      'Bloodline Spells (SOR)',
      'Channel Energy',
      'Exchange Spell (Low)',
      'Exchange Spell (Medium)',
      'Favored Enemy',
      'Favored Terrain',
      'Rage Powers',
      'Revelation',
      'Rogue Talents',
      'Slow Fall',
      'Sorcerer Bloodline',
      'Weapon Mastery',
    ]);
    expect(reviewed.filter((key) => !structural.includes(key))).toEqual([]);
    // O1's other answers prove their own lists, and nothing else.
    for (const answer of ['without-numbers', 'none'] as const)
      expect(project(withRecords(levelGrantRows(answer))), answer).toEqual(
        levelGrantRows(answer)
          .map(({ key }) => key)
          .sort(),
      );
    // On the default path (#227): the committed projection still admits
    // every row of the family's reviewed scope
    // (`loadClassFeatureControl`). Negative: a projection missing any reviewed
    // row disagrees, naming that row.
    const { rows } = await committedProjection();
    expectReviewedScopeAdmitted({ rows, ...admission });
    // The committed projection proves the mechanism on exactly the list.
    expect(
      rows
        .filter(({ mechanisms }) => mechanisms.includes(mechanism))
        .map(({ key }) => key)
        .sort(),
    ).toEqual(reviewed);
  }, 180_000);
});

// The coverage tie: every class level at which a class lists a listed row
// (its acquisition or an increment, read from the reviewed schedules the
// importer builds `featuresByLevel` from, `pcgen/schedules.ts`), a row more
// than one class lists, and whole and part replacement, are shapes the public
// proof's bodies (`tests/feature-grants-proof.ts`, bound by bytes in the
// registry entry) carry and read: a class row at a class level the proof
// reads that class to, a feature two classes list, and an Archetype of each
// replacement scope.

/** Every reviewed schedule's class, so no schedule is left out. */
const scheduleClasses = [
  'Fighter',
  'Rogue',
  'Ranger',
  'Wizard',
  'Druid',
  'Summoner',
  'Summoner (Unchained)',
  'Hunter',
  'Shifter',
  'Monk',
  'Monk (Unchained)',
  'Brawler',
  'Ninja',
  'Rogue (Unchained)',
  'Bard',
  'Barbarian',
  'Barbarian (Unchained)',
  'Skald',
  'Bloodrager',
  'Paladin',
  'Antipaladin',
  'Cavalier',
  'Samurai',
  'Alchemist',
  'Investigator',
  'Slayer',
  'Vigilante',
  'Inquisitor',
  'Magus',
  'Cleric',
  'Sorcerer',
  'Oracle',
  'Witch',
] as const satisfies readonly ScheduleClassName[];

type Proof = (typeof proofBodies)[number];
const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? { ...value } : {};

const asList = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

/**
 * A class body's rows the proof reads: those at a class level from 1st to
 * the class's `readThrough`, as (class level, feature) pairs.
 */
function readRows(
  { externalKey, detail }: Proof,
  through: Readonly<Record<string, number>>,
) {
  const fields = asRecord(detail);
  if (fields.kind !== 'class') return [];
  return asList(fields.featuresByLevel).flatMap((row) => {
    const { classLevel, externalKey: feature } = asRecord(row);
    return typeof classLevel === 'number' &&
      classLevel <= (through[externalKey] ?? 0)
      ? [{ classLevel, feature: String(feature) }]
      : [];
  });
}

/** What the public bodies carry and the proof reads, in the tie's words. */
function exercised(bodies: readonly Proof[], through = readThrough) {
  const words = new Set<string>();
  for (const { detail } of bodies)
    for (const replacement of asList(asRecord(detail).replaces))
      words.add(`replace ${String(asRecord(replacement).scope)}`);
  const rows = bodies.flatMap((found) => readRows(found, through));
  for (const { classLevel } of rows) words.add(`grant at ${classLevel}`);
  const features = rows.map(({ feature }) => feature);
  if (new Set(features).size < features.length)
    words.add('listed by several classes');
  return words;
}

/** What the listed rows certify, in the same words. */
function certified(reviewed: readonly { key: string; name: string }[]) {
  const words = new Set(['replace whole', 'replace part']);
  for (const { key, name } of reviewed) {
    const listings = scheduleClasses.flatMap((className) =>
      (reviewedSchedule(className)?.features ?? []).filter(
        ({ externalKey }) => externalKey === key,
      ),
    );
    if (listings.length === 0)
      throw new Error(`No reviewed schedule lists ${name}`);
    for (const { levels } of listings)
      for (const level of levels) words.add(`grant at ${level}`);
    if (listings.length > 1) words.add('listed by several classes');
  }
  return words;
}

/** What the listed rows certify that the public bodies don't carry and read. */
const uncovered = (
  bodies: readonly Proof[] = proofBodies,
  through = readThrough,
  reviewed: readonly { key: string; name: string }[] = familyGrants.reviewed,
) => {
  const read = exercised(bodies, through);
  return [...certified(reviewed)].filter((word) => !read.has(word)).sort();
};

describe('the class-feature level-grant family’s coverage tie to its public proof', () => {
  it('names every reviewed schedule’s class', () => {
    expectTypeOf<
      Exclude<ScheduleClassName, (typeof scheduleClasses)[number]>
    >().toEqualTypeOf<never>();
    for (const className of scheduleClasses)
      expect(reviewedSchedule(className), className).toBeDefined();
  });

  it('certifies only class levels, listings and replacements the public bodies carry and read', () => {
    expect(uncovered()).toEqual([]);
  });

  it('names exactly what the bodies leave uncovered', () => {
    const levels = (...found: number[]) =>
      found.map((level) => `grant at ${level}`);
    // The every-level class read only to 18th leaves 19th and 20th unread.
    expect(
      uncovered(proofBodies, { ...readThrough, [everyLevelClassKey]: 18 }),
    ).toEqual(levels(19, 20));
    // Without the every-level and shared classes, only the 2nd, 6th and
    // 10th-level rows are read, and no feature has two listing classes.
    expect(
      uncovered(
        proofBodies.filter(
          ({ externalKey }) =>
            externalKey !== everyLevelClassKey &&
            externalKey !== sharedClassKey,
        ),
      ),
    ).toEqual(
      [
        ...levels(1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20),
        'listed by several classes',
      ].sort(),
    );
    // Without the part Archetype, a part replacement is uncovered.
    expect(
      uncovered(
        proofBodies.filter(({ externalKey }) => externalKey !== proofPartKey),
      ),
    ).toEqual(['replace part']);
  });
});
