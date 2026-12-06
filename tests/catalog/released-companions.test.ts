// @vitest-environment node
// pbl-released-companions (PRD #251): the behaviour the batch units of the
// Item Abilities (pf-special-qualities-501), familiar features
// (companion-features-505), natural attacks (monster-abilities-506), animal
// companion features (pf-companion-features-507) and companions
// (pf-companions-508) checked, on entries and resources imported from the
// pinned store (`importReleasedEntries`): what the resolver, the sheet or a
// public calculation computes for an entry, and the rule-bearing fields and
// gate classes their proof blocks asserted. Two imports, the companions apart
// (released-companion-keys.ts says why); every batch entry is imported, as
// each unit compared every one with its preview. Expected values are literals
// here or in the generated tables of released-companion-tables.ts.
import { describe, expect, it } from 'vitest';
import { listCurationFormulaIssues } from '../../scripts/catalog/curation';
import { importCatalog } from '../../scripts/catalog/import';
import remaps from '../../scripts/catalog/reviewed-remaps.json';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import { importedCatalogEntrySchema } from '../../src/lib/catalog/imported-entry-schema';
import { representativeFamiliarProgression } from '../../src/lib/catalog/representative-familiars';
import {
  animalCompanionTable,
  representativeAnimalCompanions,
} from '../../src/lib/catalog/representative-animal-companions';
import { calculateCharacterSheet } from '../../src/lib/character-sheet';
import { naturalAttackProfiles } from '../../src/lib/character-sheet-natural-attacks';
import { abilitySheet } from './item-ability-sheet';
import {
  gateResults,
  releasedGate,
  type GateClass,
} from './released-companion-gate';
import {
  companionBatches,
  groupBatches,
  groupKeys,
  type CompanionBatch,
  type ImportGroup,
} from './released-companion-keys';
import {
  advancement,
  batchEntry,
  batchKey,
  companionSheet,
  druidCompanion,
  familiarAtMasterLevel,
  familiarSheet,
  featureDefinition,
  itemAbilityDefinition,
  retained,
} from './released-companion-sheet';
import {
  gateRows,
  type GateRow,
  incidentalDetailFields,
  incidentalFields,
  incidentalNoteFields,
  ruleBearingDetailFields,
  ruleBearingFields,
  ruleBearingNoteFields,
  ruleRows,
} from './released-companion-tables';
import {
  importReleasedEntries,
  releasedRecordFiles,
  type ReleasedEntry,
} from './released-entries';
import { materializePinnedTree } from './pinned-sources';

const imports = {
  features: await importReleasedEntries(groupKeys('features').named, {
    context: groupKeys('features').context,
  }),
  companions: await importReleasedEntries(groupKeys('companions').named, {
    context: groupKeys('companions').context,
  }),
} as const;
/**
 * A batch entry's imported row, by name, from its group's import and the map
 * the batch's rows belong to (`batchEntry`).
 */
const entry = (batch: CompanionBatch, name: string) =>
  batchEntry(imports[companionBatches[batch].group], batch, name);
/** The batch's imported entries, in its preview's order. */
const batchRows = (batch: CompanionBatch) =>
  Object.keys(companionBatches[batch].every).map((name) => entry(batch, name));

type Detail = ReleasedEntry['detail'];
function detailOf<Kind extends Detail['kind']>(row: ReleasedEntry, kind: Kind) {
  if (row.detail.kind !== kind)
    throw new Error(`${row.name} is ${row.detail.kind}, not ${kind}`);
  return row.detail as Extract<Detail, { kind: Kind }>;
}
/** Each Situational Note's structure: everything but its text. */
const noteShapes = (row: ReleasedEntry) =>
  (row.situationalNotes ?? []).map(({ text: _text, ...shape }) => shape);
const totals = (result: ReturnType<typeof calculateCharacterSheet>) =>
  Object.fromEntries(
    Object.entries(result.breakdowns).map(([key, row]) => [key, row.total]),
  );

/** A row's rule-bearing fields as released-companion-tables.ts holds them. */
function ruleFields(row: ReleasedEntry) {
  const ruleDetail = ruleBearingDetailFields[row.detail.kind] ?? [];
  const projected: Record<string, unknown> = {};
  const raw = row as unknown as Readonly<Record<string, unknown>>;
  for (const field of ruleBearingFields) {
    if (!(field in raw)) continue;
    if (field === 'detail')
      projected.detail = Object.fromEntries(
        Object.entries(row.detail).filter(([key]) => ruleDetail.includes(key)),
      );
    else if (field === 'situationalNotes')
      projected.situationalNotes = (row.situationalNotes ?? []).map((note) =>
        Object.fromEntries(
          Object.entries(note).filter(([key]) =>
            (ruleBearingNoteFields as readonly string[]).includes(key),
          ),
        ),
      );
    else projected[field] = raw[field];
  }
  return projected;
}

/** The import groups' literal sizes. */
const emittedCounts = { features: 135, companions: 143 } as const;
/**
 * Each import's emitted keys that no batch preview held, with the map they
 * are emitted in, and their number: none for the features import; for the
 * companions import, two of its context records, Improved Natural Armor and
 * Weapon Finesse.
 */
const withoutRow: Readonly<
  Record<ImportGroup, Readonly<Record<string, 'entries' | 'resources'>>>
> = {
  features: {},
  companions: {
    'pf1/n1wLrcwaqOSDqrOo': 'entries',
    'pf1/vWiTqHC4Y3Xn1Pme': 'entries',
  },
};
const withoutRowCounts = { features: 0, companions: 2 } as const;

/**
 * An emitted row against the lists and its table row: each of its fields,
 * detail fields and Note fields is listed; it validates with the entry
 * schema; and its raw rule-bearing fields, with the map it was emitted in,
 * equal its row's. A key without a row must be one its import lists, emitted
 * in the listed map.
 */
function expectTableRow(
  row: ReleasedEntry,
  map: 'entries' | 'resources',
  group: ImportGroup,
) {
  importedCatalogEntrySchema.parse(row);
  const listed = [...ruleBearingFields, ...incidentalFields] as string[];
  for (const field of Object.keys(row))
    expect(listed, `${row.name}: ${field}`).toContain(field);
  const kind = row.detail.kind;
  const detailFields = [
    ...(ruleBearingDetailFields[kind] ?? []),
    ...(incidentalDetailFields[kind] ?? []),
  ];
  for (const field of Object.keys(row.detail))
    expect(detailFields, `${row.name}: detail.${field}`).toContain(field);
  const noteFields = [
    ...ruleBearingNoteFields,
    ...incidentalNoteFields,
  ] as string[];
  for (const note of row.situationalNotes ?? [])
    for (const field of Object.keys(note))
      expect(noteFields, `${row.name}: Note ${field}`).toContain(field);
  const expected = ruleRows[row.externalKey];
  const unlisted = withoutRow[group][row.externalKey];
  if (unlisted) {
    expect(
      expected,
      `${row.externalKey} is listed without a row`,
    ).toBeUndefined();
    expect(map, row.externalKey).toBe(unlisted);
    return;
  }
  expect(expected, `${row.externalKey} has no row`).toBeDefined();
  expect({ ...ruleFields(row), map }, row.externalKey).toEqual(expected);
}

describe('the two imports and their rule-bearing fields', () => {
  it.each(['features', 'companions'] as const)(
    'the %s import emits each named and context key it should, every field listed, and each rule-bearing field and map as its table row holds it',
    (group: ImportGroup) => {
      const { entries, resources } = imports[group];
      expect(entries.size + resources.size).toBe(emittedCounts[group]);
      // The population is the import's key lists: every emitted key is a
      // named or context key of the group.
      const { named, context } = groupKeys(group);
      const listed = new Set<string>([...named, ...context]);
      const emitted = [...entries.keys(), ...resources.keys()];
      for (const key of emitted) expect(listed.has(key), key).toBe(true);
      // Its rowless keys are exactly its exception list, both ways.
      const rowless = emitted.filter((key) => !(key in ruleRows)).sort();
      expect(rowless).toHaveLength(withoutRowCounts[group]);
      expect(rowless).toEqual(Object.keys(withoutRow[group]).sort());
      for (const row of entries.values()) expectTableRow(row, 'entries', group);
      for (const row of resources.values())
        expectTableRow(row, 'resources', group);
    },
  );

  it('has no table row beyond the 276 imported keys a preview held', () => {
    const imported = new Set(
      Object.values(imports).flatMap(({ entries, resources }) => [
        ...entries.keys(),
        ...resources.keys(),
      ]),
    );
    const keys = Object.keys(ruleRows);
    expect(keys).toHaveLength(276);
    for (const key of keys) expect(imported.has(key), key).toBe(true);
  });
});

/** Each batch's gate classes on the released import, by class. */
const gateCounts: Record<CompanionBatch, Partial<Record<GateClass, number>>> = {
  'pf-special-qualities-501': { admitted: 94, held: 4 },
  'companion-features-505': { admitted: 10 },
  'monster-abilities-506': { admitted: 1, held: 11, failed: 1 },
  'pf-companion-features-507': { admitted: 8, held: 2, failed: 2 },
  'pf-companions-508': { admitted: 86, held: 14 },
};

// A gate row carries missing notices only when held or omitted, a hold only
// when held, and the keys it depends on only (and always) when omitted.
const heldRow = {
  kind: 'held',
  missingNotices: [],
} as const satisfies GateRow;
// @ts-expect-error An admitted row has no missing notices.
void ({ kind: 'admitted', missingNotices: [] } satisfies GateRow);
// @ts-expect-error A failed row names no hold.
void ({ kind: 'failed', hold: 'h' } satisfies GateRow);
// @ts-expect-error An omission names the keys it depends on.
void ({ kind: 'omitted', missingNotices: [] } satisfies GateRow);
// @ts-expect-error An omission depends on at least one key.
void ({ ...heldRow, kind: 'omitted', dependsOn: [] } satisfies GateRow);
// @ts-expect-error A held row depends on nothing.
void ({ ...heldRow, dependsOn: ['k'] } satisfies GateRow);

/**
 * Checks a batch entry's gate result against its gate row: the class; a held
 * or omitted entry's missing notices, whole; the named hold its reason
 * gives; the keys an omission depends on. Returns the class.
 */
function expectGateRow(
  gate: Awaited<ReturnType<typeof releasedGate>>,
  name: string,
  key: string,
) {
  const row = gateRows[key];
  if (!row) throw new Error(`${name} (${key}) has no gate row`);
  const result = gate.get(key);
  if (!result) throw new Error(`The gate gives ${name} no result`);
  expect(result.kind, name).toBe(row.kind);
  if (row.missingNotices)
    expect(result.missingNotices, name).toEqual(row.missingNotices);
  if (row.hold) expect(result.reason, name).toContain(row.hold);
  for (const dependency of row.dependsOn ?? [])
    expect(result.reason, name).toContain(dependency);
  return result.kind;
}

// `gateResults` takes the gate's own row types (`gateResultsOf`'s): a
// failure-shaped row on an admission list, or a failure without its reason,
// does not compile.
type GateInput = Parameters<typeof gateResults>[0];
const failureRow = { externalKey: 'k', reason: 'r' };
// @ts-expect-error A failure-shaped row is no admitted row.
const asAdmitted: GateInput['admitted'] = [failureRow];
// @ts-expect-error A failure-shaped row is no held row.
const asHeld: GateInput['held'] = [failureRow];
// @ts-expect-error A failure-shaped row is no dependent omission.
const asOmitted: GateInput['dependentOmissions'] = [failureRow];
// @ts-expect-error A failure gives its reason.
const withoutReason: GateInput['failures'] = [{ externalKey: 'k' }];
void [asAdmitted, asHeld, asOmitted, withoutReason];

describe("the release's gate on the released imports", () => {
  const gates = {
    features: releasedGate(imports.features.artifact),
    companions: releasedGate(imports.companions.artifact),
  };
  it.each(
    (['features', 'companions'] as const).flatMap((group) =>
      groupBatches(group).map((batch) => [batch, group] as const),
    ),
  )(
    'gives each %s entry the class of its gate row: a held entry its missing notices, whole, and the named hold its reason gives',
    async (batch, group) => {
      const gate = await gates[group];
      const every = Object.entries<string>(companionBatches[batch].every);
      const counts: Partial<Record<GateClass, number>> = {};
      for (const [name, key] of every) {
        const kind = expectGateRow(gate, name, key);
        counts[kind] = (counts[kind] ?? 0) + 1;
      }
      expect(counts).toEqual(gateCounts[batch]);
    },
  );

  it('takes several rows for one key on one list as one class with all their reasons, admitted included, and refuses a key on two lists', () => {
    const refusedValue =
      'Refused rule-value record: reviewed against another description';
    const brokenLink =
      'Broken structure or reference: unresolved imported reference.';
    const row = (externalKey: string, reason: string, missing: string[]) => ({
      externalKey,
      name: externalKey,
      reason,
      requiredNotices: ['PZO1110', ...missing],
      missingNotices: missing,
      evidence: [],
    });
    const twice = gateResults(
      {
        admitted: [
          row('admitted-key', 'on its declared book', []),
          row('admitted-key', 'on its retained use', []),
        ],
        held: [
          row('held-key', 'first', ['PZO1']),
          row('held-key', 'second', ['PZO1']),
        ],
        dependentOmissions: [],
        failures: [
          { externalKey: 'failed-key', reason: refusedValue },
          { externalKey: 'failed-key', reason: brokenLink },
        ],
      },
      new Map([['failed-key', 'Failed']]),
    );
    expect(Object.fromEntries(twice)).toEqual({
      'admitted-key': {
        kind: 'admitted',
        reason: 'on its declared book\non its retained use',
        missingNotices: [],
      },
      'held-key': {
        kind: 'held',
        reason: 'first\nsecond',
        missingNotices: ['PZO1'],
      },
      'failed-key': {
        kind: 'failed',
        reason: `${refusedValue}\n${brokenLink}`,
        missingNotices: [],
      },
    });
    expect(() =>
      gateResults(
        {
          admitted: [],
          held: [row('both', 'held', [])],
          dependentOmissions: [],
          failures: [{ externalKey: 'both', reason: brokenLink }],
        },
        new Map(),
      ),
    ).toThrow('The gate classed both on two lists: held and failed.');
  });

  it('has a gate row for the 233 batch keys and no other', () => {
    const keys = Object.values(companionBatches).flatMap(({ every }) =>
      Object.values<string>(every),
    );
    expect(keys).toHaveLength(233);
    expect(Object.keys(gateRows).sort()).toEqual([...keys].sort());
  });

  it('holds Brawling and Defiant (Armor) on their appliesTo holds, and the Animal Companion and Improved Evasion (507) on the Improved Evasion level hold', async () => {
    const gate = await gates.features;
    for (const [batch, name, hold] of [
      [
        'pf-special-qualities-501',
        'Brawling',
        'pf-special-qualities-501-applies-to-7RZHBGxdecIbAqbz',
      ],
      [
        'pf-special-qualities-501',
        'Defiant (Armor)',
        'pf-special-qualities-501-applies-to-8XFHtmGIuSTSGsS1',
      ],
      [
        'pf-companion-features-507',
        'Animal Companion',
        'pf-companion-features-507-improved-evasion-level',
      ],
      [
        'pf-companion-features-507',
        'Improved Evasion',
        'pf-companion-features-507-improved-evasion-level',
      ],
    ] as const) {
      const result = gate.get(batchKey(batch, name));
      expect(result?.kind, name).toBe('held');
      expect(result?.reason, name).toContain(hold);
    }
  });

  it('fails the swarm attack, Multiattack and Animal Companion Feats, the three entries whose links stay unresolved', async () => {
    const gate = await gates.features;
    for (const [batch, name] of [
      ['monster-abilities-506', 'Swarm Attack'],
      ['pf-companion-features-507', 'Multiattack'],
      ['pf-companion-features-507', 'Animal Companion Feats'],
    ] as const)
      expect(gate.get(batchKey(batch, name))?.kind, name).toBe('failed');
  });
});

// pf-special-qualities-501.
const ABILITIES = 'pf-special-qualities-501';
const ability = (name: string) => entry(ABILITIES, name);
const abilityDetail = (name: string) => detailOf(ability(name), 'itemAbility');
// The pinned tag "Universal Armor & Shield Qualities" (#764) imports as
// armorOrShield; Brawling is an armor quality tagged Melee Qualities and
// Defiant (Armor) covers shields under an Armor Qualities tag.
const UNIVERSAL_TAG = [
  'Energy Resistance, Greater',
  'Energy Resistance, Improved',
  'Fitting',
  'Fortification (light)',
  'Jarring',
  'Poison-Resistant',
  'Spell Resistance (19)',
  'Undead Controlling',
] as const;

describe('the Item Abilities (pf-special-qualities-501)', () => {
  it('imports the 98 Item Abilities', () => {
    const abilities = batchRows(ABILITIES);
    expect(abilities).toHaveLength(98);
    for (const row of abilities)
      expect(row.detail.kind, row.name).toBe('itemAbility');
  });

  it('imports the pinned Universal Armor & Shield Qualities as armor-or-shield abilities, Brawling for melee weapons and Defiant (Armor) for armor (#764)', () => {
    expect(UNIVERSAL_TAG).toHaveLength(8);
    for (const name of UNIVERSAL_TAG)
      expect(ability(name).detail, name).toMatchObject({
        kind: 'itemAbility',
        appliesTo: 'armorOrShield',
      });
    expect(abilityDetail('Brawling').appliesTo).toBe('melee');
    expect(abilityDetail('Defiant (Armor)').appliesTo).toBe('armor');
  });

  // #764: a curated foeEnhancement reaches the stored detail. The pinned Bane
  // (CRB p. 469): "+2 better than its actual bonus" against the foe. Bane is
  // #502's key; the import takes a test overlay of its curation record, which
  // `importReleasedEntries` does not take, so the case imports its store
  // record itself (`releasedRecordFiles`).
  it('maps a curated designated-foe enhancement onto the imported Item Ability', async () => {
    const bane = 'pf1-content/aaAmYJA3sBANIVeZ';
    const files = await releasedRecordFiles([bane]);
    expect(files).toEqual([
      'pf1-content/src/pf-special-qualities/Bane_aaAmYJA3sBANIVeZ.yaml',
    ]);
    const tree = await materializePinnedTree(files);
    try {
      const bounded = { ...tree, remaps, candidateKeys: [bane] };
      const uncurated = await importCatalog({
        ...bounded,
        curation: { situations: reviewedCuration.situations, records: [] },
        wholeCorpus: false,
      });
      const [input] = uncurated.curation.missing;
      if (!input) throw new Error('Bane has no Item Ability curation input');
      const artifact = await importCatalog({
        ...bounded,
        curation: {
          situations: reviewedCuration.situations,
          records: [
            {
              ...input,
              status: 'drafted',
              outputs: [
                {
                  kind: 'itemAbility',
                  bonusEquivalent: 1,
                  choice: 'creatureType',
                  foeEnhancement: 2,
                },
              ],
              rationale: 'Test overlay of the pinned Bane body.',
              diagnostics: [],
              seedBindings: [],
            },
          ],
        },
        wholeCorpus: false,
      });
      expect(artifact.catalog.entries[0]?.detail).toMatchObject({
        kind: 'itemAbility',
        appliesTo: 'weapon',
        bonusEquivalent: 1,
        choice: 'creatureType',
        foeEnhancement: 2,
      });
    } finally {
      await tree.dispose();
    }
  });

  // #764: Huntsman's "weapon's enhancement bonus" is an Item Ability formula;
  // the same formula on another kind of entry is unsupported.
  it('admits the item-enhancement formula on Item Ability records only', () => {
    const key = batchKey(ABILITIES, 'Huntsman');
    const huntsman = reviewedCuration.records.find(
      (row) => row.externalKey === key && row.kind === 'itemAbility',
    );
    if (!huntsman) throw new Error('Missing Huntsman record');
    expect(huntsman.outputs).toContainEqual(
      expect.objectContaining({ value: { formula: '@item.enhancement' } }),
    );
    expect(listCurationFormulaIssues({ record: huntsman })).toEqual([]);
    expect(
      listCurationFormulaIssues({ record: { ...huntsman, kind: 'note' } }),
    ).toEqual([expect.objectContaining({ field: 'curation.formula' })]);
  });

  it('gives the two tiered abilities their bonus equivalents and maps the structured damage dice, damage types, rule keys and choices', () => {
    // Each ability's bonus equivalent is its table row's (`ruleRows`); the
    // two the price line does not state as "+N bonus" are its tiers.
    expect(abilityDetail('Spell Resistance (19)').bonusEquivalent).toBe(5);
    expect(abilityDetail('Fortification (light)').bonusEquivalent).toBe(1);
    const abilities = batchRows(ABILITIES);
    expect(abilities).toHaveLength(98);
    expect(abilityDetail('Corrosive Burst').damageDice).toEqual([
      { on: 'hit', dice: '1d6', damageType: 'acid' },
      { on: 'crit', dice: '1d10', damageType: 'acid' },
    ]);
    // Huntsman's die is structured under its local Situation (#764); the
    // other situational dice stay Notes until their records are curated.
    expect(
      abilities
        .filter((row) => detailOf(row, 'itemAbility').damageDice)
        .map((row) => row.name)
        .sort(),
    ).toEqual(['Corrosive Burst', 'Huntsman', 'Sapping']);
    expect(abilityDetail('Huntsman').damageDice).toEqual([
      {
        on: 'hit',
        dice: '1d6',
        damageType: 'untyped',
        situation: {
          local:
            'against a creature the wielder has tracked with Survival in the past day',
        },
      },
    ]);
    expect(abilityDetail('Sapping').damageDice).toEqual([
      { on: 'hit', dice: '2d6', damageType: 'nonlethal' },
    ]);
    for (const name of ['Smashing', 'Neutralizing', 'Valiant', 'Blood-Hunting'])
      expect(
        ability(name).situationalNotes?.filter(
          (note) => note.target === 'damage',
        ),
        name,
      ).toHaveLength(1);
    expect(
      Object.fromEntries(
        abilities
          .filter((row) => detailOf(row, 'itemAbility').weaponDamageTypes)
          .map((row) => [
            row.name,
            detailOf(row, 'itemAbility').weaponDamageTypes,
          ]),
      ),
    ).toEqual({
      Underwater: ['bludgeoning', 'slashing'],
      Smashing: ['bludgeoning'],
      Flamboyant: ['piercing'],
      Bloodsong: ['piercing', 'slashing'],
      Vorpal: ['slashing'],
    });
    expect(ability('Speed').sourceKey).toBe('haste');
    // Bashing's sourceKey names its hand-written shield-bash rule (#764).
    expect(ability('Bashing').sourceKey).toBe('bashing');
    expect(
      abilities
        .filter((row) => row.sourceKey)
        .map((row) => row.name)
        .sort(),
    ).toEqual(['Bashing', 'Speed']);
    expect(abilityDetail('Defiant (Armor)').choice).toBe('creatureType');
    expect(
      abilities
        .filter((row) => detailOf(row, 'itemAbility').doublesThreat)
        .map((row) => row.name),
    ).toEqual([]);
  });

  it('curates Modifiers only where a sheet statistic and Situation fit the body exactly', () => {
    const abilities = batchRows(ABILITIES);
    expect(abilities).toHaveLength(98);
    const modifiers = Object.fromEntries(
      abilities
        .filter((row) => row.modifiers.length)
        .map((row) => [
          row.name,
          row.modifiers.map(({ target, bonusType, value, condition }) => [
            target,
            bonusType,
            value,
            condition?.weapon ??
              (typeof condition?.situation === 'object' &&
              'local' in condition.situation
                ? 'local'
                : (condition?.situation ?? null)),
          ]),
        ]),
    );
    expect(modifiers).toEqual({
      Adhesive: [['cmb', 'enhancement', 2, 'local']],
      'Arrow Catching': [['ac', 'deflection', 1, 'local']],
      Bashing: [
        ['attack', 'enhancement', 1, '$self'],
        ['damage', 'enhancement', 1, '$self'],
      ],
      Brawling: [
        ['attack', 'untyped', 2, 'local'],
        ['damage', 'untyped', 2, 'local'],
        ['cmb', 'untyped', 2, 'local'],
      ],
      Corsair: [['skill.acr', 'competence', 5, null]],
      Delving: [['saves', 'untyped', 4, 'local']],
      Fervent: [
        ['skill.blf', 'insight', 4, 'local'],
        ['skill.dis', 'insight', 4, 'local'],
        ['skill.slt', 'insight', 4, 'local'],
      ],
      'Greater Aquadynamic': [['skill.swm', 'competence', 15, null]],
      // "the weapon's enhancement bonus on Survival checks made to track any
      // creature the weapon has damaged in the past day" (#764).
      Huntsman: [
        ['skill.sur', 'enhancement', { formula: '@item.enhancement' }, 'local'],
      ],
      Malevolent: [
        ['skill.blf', 'competence', 2, 'local'],
        ['skill.int', 'competence', 2, 'local'],
      ],
      'Mind Buttressing': [['save.will', 'resistance', 2, null]],
      Neutralizing: [['saves', 'competence', 2, 'local']],
      'Poison-Resistant': [['saves', 'resistance', 3, 'poison']],
      Repositioning: [['cmb', 'enhancement', 2, 'reposition']],
      Runeforged: [
        ['saves', 'morale', 2, 'local'],
        ['skill.dip', 'untyped', -2, null],
        ['attack', 'untyped', -5, 'local'],
        ['save.will', 'untyped', -5, 'local'],
        ['skills', 'untyped', -5, 'local'],
        ['init', 'insight', 2, 'local'],
        ['ac', 'dodge', 1, 'local'],
      ],
      'Shadow, Greater': [['skill.ste', 'competence', 15, null]],
      'Slick, Greater': [['skill.esc', 'competence', 15, null]],
      'Slick, Improved': [['skill.esc', 'competence', 10, null]],
      'Sniping (greater)': [['skill.ste', 'competence', 15, 'local']],
      Sticky: [['cmb', 'untyped', 2, 'local']],
      Valiant: [
        ['cmb', 'untyped', 2, 'local'],
        ['cmd', 'untyped', 4, 'local'],
      ],
    });
    // The shared Situations match the body's condition exactly.
    for (const [name, situation] of [
      ['Poison-Resistant', 'poison'],
      ['Repositioning', 'reposition'],
    ] as const)
      expect(
        reviewedCuration.situations.find((row) => row.key === situation),
        name,
      ).toBeDefined();
  });

  it('calculates the reviewed outputs through the resolver on armor, a shield and a sword', () => {
    const key = (name: string) => batchKey(ABILITIES, name);
    const names = [
      'Corrosive Burst',
      'Speed',
      'Arrow Catching',
      'Bashing',
      'Shadow, Greater',
      'Mind Buttressing',
    ];
    const items = abilitySheet({
      items: [
        {
          id: 'sword',
          definition: 'longsword',
          state: {
            enhancement: 1,
            abilities: [
              { catalogEntryId: key('Corrosive Burst') },
              { catalogEntryId: key('Speed') },
            ],
          },
        },
        {
          id: 'shield',
          definition: 'heavy-shield',
          state: {
            enhancement: 1,
            abilities: [
              { catalogEntryId: key('Arrow Catching') },
              { catalogEntryId: key('Bashing') },
            ],
          },
        },
        {
          id: 'plate',
          definition: 'full-plate',
          state: {
            enhancement: 1,
            abilities: [
              { catalogEntryId: key('Shadow, Greater') },
              { catalogEntryId: key('Mind Buttressing') },
            ],
          },
        },
      ],
      routines: [
        {
          id: 'routine',
          weapon: 'sword',
          offHand: { kind: 'weapon', weaponEntryId: 'shield', mode: 'melee' },
        },
      ],
    });
    const calculated = calculateCharacterSheet({
      ...items,
      catalogEntries: [
        ...items.catalogEntries,
        ...names.map((name) => itemAbilityDefinition(ability(name))),
      ],
    });
    // Stealth: Dex +1, Greater Shadow +15 competence, armor check penalty
    // -6 (full plate -5 as masterwork, heavy steel shield -1).
    expect(calculated.breakdowns['skill.ste'].total).toBe(1 + 15 - 6);
    expect(calculated.breakdowns['skill.ste'].applied).toContainEqual(
      expect.objectContaining({
        bonusType: 'competence',
        value: 15,
        entryName: 'Shadow, Greater',
      }),
    );
    // Will: Mind Buttressing's +2 resistance.
    expect(calculated.derivedStatistics.will.total).toBe(2);
    // Arrow Catching's +1 deflection applies only against ranged weapons.
    expect(calculated.derivedStatistics.ac.total).toBe(10 + 10 + 3 + 1);
    expect(calculated.breakdowns['ac.other'].conditional).toEqual([
      expect.objectContaining({
        bonusType: 'deflection',
        value: 1,
        condition: { situation: { local: 'against ranged weapons' } },
      }),
    ]);
    const [routine] = calculated.attackRoutines;
    if (!routine) throw new Error('No attack routine');
    const main = routine.full.filter((line) => line.hand === 'main');
    const [first, second] = main;
    if (!first || !second) throw new Error('No two main-hand attacks');
    // Corrosive Burst: 1d6 acid on a hit and 1d10 acid on a critical hit.
    expect(
      first.extraDamage.map(({ dice, on, damageType }) => ({
        dice,
        on,
        damageType,
      })),
    ).toEqual([
      { dice: '1d6', on: 'hit', damageType: 'acid' },
      { dice: '1d10', on: 'crit', damageType: 'acid' },
    ]);
    // Speed (#764): "one extra attack with it" at the full base attack bonus:
    // BAB 11's three iterative attacks and one more at the first's bonus,
    // 11 + 3 - 6 (two weapons, the off hand not light) + 1.
    expect(main).toHaveLength(4);
    expect(second.extraAttack).toEqual({
      kind: 'haste',
      sheetEntryId: 'sword',
      name: 'Speed',
    });
    expect(first.attackBonus.total).toBe(9);
    expect(second.attackBonus.total).toBe(9);
    // Bashing (#764): the bash "acts as a +1 weapon" and deals damage "as if
    // it were a weapon of two size categories larger (... a Medium heavy
    // shield deals 1d8)": 11 + 3 - 10 + 1, Strength 1 + 1, 1d8.
    const bash = routine.full.find((line) => line.hand === 'off');
    if (!bash) throw new Error('No shield bash');
    expect([
      bash.attackBonus.total,
      bash.damageBonus.total,
      bash.damageDice,
    ]).toEqual([5, 2, '1d8']);
  });

  it('places the Universal Armor & Shield Qualities on armor or a shield', () => {
    expect(UNIVERSAL_TAG).toHaveLength(8);
    for (const name of UNIVERSAL_TAG)
      expect(itemAbilityDefinition(ability(name)).detail, name).toMatchObject({
        appliesTo: 'armorOrShield',
      });
  });
});

// companion-features-505.
const FAMILIAR_FEATURES = 'companion-features-505';
const familiarFeature = (name: string) => entry(FAMILIAR_FEATURES, name);
/**
 * The Familiar record's schedule (CRB p. 83), as the batch review recorded
 * it: each master level and the abilities it grants.
 */
const FAMILIAR_SCHEDULE = [
  [1, 'pf1/iYSmTvVIXZt2uMov', 'Alertness'],
  [1, 'pf1/YtzidlXTKvVyiNcY', 'Empathic Link'],
  [1, 'pf1/ooxP3ifhV6kC0wTM', 'Improved Evasion'],
  [1, 'pf1/B4tsrPOAtyEOmwAr', 'Share Spells'],
  [3, 'pf1/XttM5JcGilkhdFCW', 'Deliver Touch Spells'],
  [5, 'pf1/GgqfqGq8vopOdN32', 'Speak with Master'],
  [7, 'pf1/yNMQccEicirDocG7', 'Speak with Animals of Its Kind'],
  [11, 'pf1/OrbV3Q6U2BdnL8tR', 'Spell Resistance'],
  [13, 'pf1/mUPO7LpDVJtOoP4W', 'Scry on Familiar'],
] as const;
/** The Familiar's table (CRB p. 83), as the batch review recorded it. */
const FAMILIAR_TABLE = [
  { masterLevels: [1, 2], naturalArmor: 1, intelligence: 6 },
  { masterLevels: [3, 4], naturalArmor: 2, intelligence: 7 },
  { masterLevels: [5, 6], naturalArmor: 3, intelligence: 8 },
  { masterLevels: [7, 8], naturalArmor: 4, intelligence: 9 },
  { masterLevels: [9, 10], naturalArmor: 5, intelligence: 10 },
  { masterLevels: [11, 12], naturalArmor: 6, intelligence: 11 },
  { masterLevels: [13, 14], naturalArmor: 7, intelligence: 12 },
  { masterLevels: [15, 16], naturalArmor: 8, intelligence: 13 },
  { masterLevels: [17, 18], naturalArmor: 9, intelligence: 14 },
  { masterLevels: [19, 20], naturalArmor: 10, intelligence: 15 },
] as const;

/** A companion feature's retained class associations, as [level, key]. */
function retainedSchedule(row: ReleasedEntry) {
  const [content] = retained(row, 'gameContent') as [
    { links: { classAssociations: { level: number; uuid: string }[] } },
  ];
  return content.links.classAssociations.map(
    ({ level, uuid }) => [level, uuid.split('.').at(-1)] as const,
  );
}

/**
 * The public familiar calculation at a master level against the literal
 * table and schedule: natural armor, Intelligence and spell resistance, and
 * the abilities it names.
 */
function expectFamiliarAtLevel(level: number) {
  const row = FAMILIAR_TABLE.find(({ masterLevels }) =>
    (masterLevels as readonly number[]).includes(level),
  );
  if (!row) throw new Error(`No table row for level ${level}`);
  const result = calculateCharacterSheet(
    familiarSheet(),
    familiarAtMasterLevel(level),
  );
  const progression = result.familiar?.progression;
  if (!progression) throw new Error(`No familiar progression at ${level}`);
  expect(progression, `level ${level}`).toMatchObject({
    level,
    naturalArmor: row.naturalArmor,
    intelligence: row.intelligence,
    spellResistance: level >= 11 ? level + 5 : null,
  });
  // ceil(level / 2), as the imported formulas compute.
  expect(progression.naturalArmor).toBe(Math.ceil(level / 2));
  expect(progression.intelligence).toBe(5 + Math.ceil(level / 2));
  expect(
    representativeFamiliarProgression.find(
      (entry) => entry.level === row.masterLevels[0],
    ),
  ).toEqual({
    level: row.masterLevels[0],
    naturalArmor: row.naturalArmor,
    intelligence: row.intelligence,
  });
  expect(result.abilities.intelligence.score).toBe(row.intelligence);
  expect(result.breakdowns['ac.natural'].total).toBe(row.naturalArmor);
  // The calculation names exactly the abilities the Familiar grants.
  expect(
    progression.specialAbilities.map((name) => name.toLowerCase()).sort(),
    `level ${level}`,
  ).toEqual(
    FAMILIAR_SCHEDULE.filter(([at]) => at <= level)
      .map(([, , name]) => name.toLowerCase())
      .sort(),
  );
}

describe('the familiar features (companion-features-505)', () => {
  it('validates the Familiar schedule and table through master level 20 against the public familiar calculation', () => {
    const familiar = familiarFeature('Familiar');
    // The imported Familiar keeps its classAssociations as game content: the
    // reviewed schedule, each ability imported under its name.
    expect(FAMILIAR_SCHEDULE).toHaveLength(9);
    expect(retainedSchedule(familiar)).toEqual(
      FAMILIAR_SCHEDULE.map(([level, key]) => [level, key.slice(4)]),
    );
    for (const [, key, name] of FAMILIAR_SCHEDULE)
      expect(familiarFeature(name).externalKey).toBe(key);
    // The description's table rows (the importer keeps the table nowhere
    // else): the numbers only.
    const rows = [
      ...familiar.description.matchAll(
        /<tr><td>(\d+)\w+–(\d+)\w+<\/td><td>\+(\d+)<\/td><td>(\d+)<\/td>/g,
      ),
    ].map(([, from, to, armor, int]) => ({
      masterLevels: [Number(from), Number(to)],
      naturalArmor: Number(armor),
      intelligence: Number(int),
    }));
    expect(rows).toEqual(FAMILIAR_TABLE);
    // Both imported changes stay unmapped on the resource: the familiar
    // calculation supplies them on the companion.
    expect(
      (
        retained(familiar, 'changes') as { target: string; formula: string }[]
      ).map(({ target, formula }) => [target, formula]),
    ).toEqual([
      ['int', '5 + ceil(@classes.familiar.level / 2)'],
      ['nac', 'ceil(@classes.familiar.level / 2)'],
    ]);
    for (let level = 1; level <= 20; level++) expectFamiliarAtLevel(level);
  });

  it('shows the reviewed Notes on a familiar sheet without changing any statistic', () => {
    const features = batchRows(FAMILIAR_FEATURES);
    expect(features).toHaveLength(10);
    for (const row of features) expect(row.modifiers, row.name).toEqual([]);
    const familiarSide = [
      'Improved Evasion',
      'Share Spells',
      'Deliver Touch Spells',
      'Speak with Master',
      'Speak with Animals of Its Kind',
      'Spell Resistance',
    ];
    const plain = calculateCharacterSheet(
      familiarSheet(),
      familiarAtMasterLevel(11),
    );
    const reviewed = calculateCharacterSheet(
      familiarSheet(
        familiarSide.map((name) =>
          featureDefinition(familiarFeature(name), 'refused'),
        ),
      ),
      familiarAtMasterLevel(11),
    );
    expect(totals(reviewed)).toEqual(totals(plain));
    expect(reviewed.familiar?.progression?.spellResistance).toBe(16);
    // Improved Evasion's one Note is on Reflex; the other five abilities'
    // one Note each is an entry Note, in the order they are recorded.
    expect(
      reviewed.breakdowns['save.ref'].notes?.map((note) => note.entryName),
    ).toEqual(['Improved Evasion']);
    expect(reviewed.entryNotes.map((note) => note.entryName)).toEqual([
      'Share Spells',
      'Deliver Touch Spells',
      'Speak with Master',
      'Speak with Animals of Its Kind',
      'Spell Resistance',
    ]);
    // The imported Improved Evasion Note restated only evasion's success
    // case; its checked curation record is on Reflex.
    expect(
      reviewedCuration.records.filter(
        (record) =>
          record.externalKey ===
            batchKey(FAMILIAR_FEATURES, 'Improved Evasion') &&
          record.kind === 'note',
      ),
    ).toEqual([expect.objectContaining({ target: 'ref', status: 'checked' })]);
  });
});

// pf-companion-features-507.
const COMPANION_FEATURES = 'pf-companion-features-507';
const companionFeature = (name: string) => entry(COMPANION_FEATURES, name);
/**
 * The Animal Companion record's schedule (CRB p. 52), as the batch review
 * recorded it: each effective druid level and the feature it grants.
 */
const COMPANION_SCHEDULE = [
  [1, 'pf1-content/I9aVgYTVbwwmdZYz', 'Bonus Tricks'],
  [1, 'pf1-content/g6t6hQoc95ASlz7D', 'Link'],
  [1, 'pf1-content/rSxgmcPwAAmFL4r9', 'Natural Armor Bonus'],
  [1, 'pf1-content/ZaBFpK3HT49DAUpE', 'Share Spells'],
  [1, 'pf1-content/nWKp65a3AOFqJOs6', 'STR/DEX Bonus'],
  [1, 'pf1-content/w8QhU9qZ4VXxO4Ij', 'Animal Companion Feats'],
  [3, 'pf1-content/Jcth45jjTCvvGBUS', 'Evasion'],
  [4, 'pf1-content/HYLK9yCcU73xaVNS', 'Ability Score Increase'],
  [6, 'pf1-content/5uKoaeTitZUnfnQ1', 'Devotion'],
  [9, 'pf1-content/fZ8uC8TAnvzYp9YQ', 'Multiattack'],
  [15, 'pf1-content/FLDY1YB8IHw4G4gV', 'Improved Evasion'],
] as const;
/**
 * PCGen's Core Rulebook schedule (cr_abilities_companion.lst, line 46 at the
 * pinned data set), captured at the base: each feature's master level.
 */
const PCGEN_GATES = {
  'Bonus Tricks': 1,
  Link: 1,
  'Share Spells': 1,
  'Ability Score Increase': 4,
  Devotion: 6,
  Multiattack: 9,
  Evasion: 3,
  'Improved Evasion': 16,
} as const;

/**
 * The CRB wolf and horse animal companions (CRB pp. 53-54): starting scores,
 * natural armor and their advancement (level, natural armor, Str, Dex and Con
 * adjustments).
 */
const CRB_SPECIES = {
  Wolf: {
    scores: {
      strength: 13,
      dexterity: 15,
      constitution: 15,
      intelligence: 2,
      wisdom: 12,
      charisma: 6,
    },
    naturalArmor: 2,
    advancement: {
      level: 7,
      naturalArmor: 2,
      strength: 8,
      dexterity: -2,
      constitution: 4,
    },
  },
  Horse: {
    scores: {
      strength: 16,
      dexterity: 13,
      constitution: 15,
      intelligence: 2,
      wisdom: 12,
      charisma: 6,
    },
    naturalArmor: 4,
    advancement: {
      level: 4,
      naturalArmor: 0,
      strength: 2,
      dexterity: 0,
      constitution: 2,
    },
  },
} as const;

describe('the animal companion features (pf-companion-features-507)', () => {
  it('validates the Animal Companion schedule, Hit Dice and table through effective druid level 20 against the public companion progression', () => {
    const root = companionFeature('Animal Companion');
    expect(COMPANION_SCHEDULE).toHaveLength(11);
    expect(retainedSchedule(root)).toEqual(
      COMPANION_SCHEDULE.map(([level, key]) => [level, key.slice(12)]),
    );
    for (const [, key, name] of COMPANION_SCHEDULE)
      expect(companionFeature(name).externalKey).toBe(key);
    const pinnedLevel = (name: string) =>
      COMPANION_SCHEDULE.find(([, , feature]) => feature === name)?.[0];
    // PCGen's Core Rulebook schedule agrees on every gated feature but
    // Improved Evasion (15 pinned, 16 in PCGen: held).
    for (const name of [
      'Bonus Tricks',
      'Link',
      'Share Spells',
      'Ability Score Increase',
      'Devotion',
      'Multiattack',
      'Evasion',
    ] as const)
      expect(PCGEN_GATES[name], name).toBe(pinnedLevel(name));
    expect([
      pinnedLevel('Improved Evasion'),
      PCGEN_GATES['Improved Evasion'],
    ]).toEqual([15, 16]);
    const [content] = retained(root, 'gameContent') as [{ customHD: string }];
    expect(content.customHD).toBe('(round(@item.level * 0.75) + 1)');
    // The progression names exactly these features of the schedule.
    const named = new Map([
      ['Link', 'link'],
      ['Share Spells', 'share spells'],
      ['Evasion', 'evasion'],
      ['Devotion', 'devotion'],
      ['Multiattack', 'multiattack'],
      ['Improved Evasion', 'improved evasion'],
    ]);
    // The CRB wolf (CRB p. 54): natural armor +2, Str 13, Dex 15; at 7th
    // level natural armor +2, Str +8, Dex -2.
    const wolf = CRB_SPECIES.Wolf;
    for (let level = 1; level <= 20; level++) {
      const table = animalCompanionTable[level - 1]!;
      const result = calculateCharacterSheet(
        companionSheet(),
        druidCompanion(level),
      );
      const progression = result.companionProgression;
      expect(progression, `level ${level}`).toMatchObject({
        status: 'active',
        effectiveLevel: level,
        // The imported customHD, round(level * 0.75) + 1.
        hitDice: Math.round(level * 0.75) + 1,
        // Bonus Tricks' floor(level / 3) + 1 and PCGen's 1 + level / 3.
        bonusTricks: Math.floor(level / 3) + 1,
      });
      // Ability Score Increase: PCGen's pool, one per 4 Hit Dice.
      const increases = [4, 9, 14, 20].filter((at) => at <= level).length;
      expect(progression?.budgets.abilityIncreases).toBe(increases);
      expect(increases).toBe(Math.floor((Math.round(level * 0.75) + 1) / 4));
      // Natural Armor Bonus and STR/DEX Bonus: the imported formulas and
      // PCGen's.
      expect(table.naturalArmor).toBe(Math.floor(level / 3) * 2);
      expect(table.strengthDexterity).toBe(Math.floor(level / 3));
      const advanced = level >= wolf.advancement.level;
      expect(result.breakdowns['ac.natural'].total, `level ${level}`).toBe(
        wolf.naturalArmor +
          Math.floor(level / 3) * 2 +
          (advanced ? wolf.advancement.naturalArmor : 0),
      );
      expect(result.abilities.strength.score).toBe(
        wolf.scores.strength +
          Math.floor(level / 3) +
          (advanced ? wolf.advancement.strength : 0),
      );
      expect(result.abilities.dexterity.score).toBe(
        wolf.scores.dexterity +
          Math.floor(level / 3) +
          (advanced ? wolf.advancement.dexterity : 0),
      );
      expect(
        progression?.features.map((name) => name.toLowerCase()).sort(),
        `level ${level}`,
      ).toEqual(
        COMPANION_SCHEDULE.filter(([at]) => at <= level)
          .map(([, , name]) => named.get(name))
          .filter(Boolean)
          .sort(),
      );
    }
  });

  it("shows the reviewed Notes and Devotion's situational Will bonus on a companion sheet without changing any other statistic", () => {
    // Each feature's Modifiers, selected by its key: Devotion's one, none
    // for the others.
    const every = Object.entries<string>(
      companionBatches[COMPANION_FEATURES].every,
    );
    expect(every).toHaveLength(12);
    for (const [name, key] of every)
      expect(entry(COMPANION_FEATURES, name).modifiers, name).toEqual(
        key === 'pf1-content/5uKoaeTitZUnfnQ1'
          ? [
              {
                target: 'save.will',
                bonusType: 'morale',
                value: 4,
                condition: { situation: 'enchantment' },
              },
            ]
          : [],
      );
    const side = [
      'Devotion',
      'Improved Evasion',
      'Evasion',
      'Share Spells',
      'Link',
      'Bonus Tricks',
      'Ability Score Increase',
      'STR/DEX Bonus',
      'Natural Armor Bonus',
    ];
    const definitions = side.map((name) =>
      featureDefinition(companionFeature(name), 'reviewed'),
    );
    const bare = calculateCharacterSheet(companionSheet(), druidCompanion(15));
    const reviewed = calculateCharacterSheet(
      companionSheet(definitions),
      druidCompanion(15),
    );
    expect(totals(reviewed)).toEqual(totals(bare));
    const enchanted = calculateCharacterSheet(companionSheet(definitions), {
      ...druidCompanion(15),
      situations: ['enchantment'],
    });
    // Devotion adds +4 morale to Will only while its Situation is selected:
    // the progression's Will +4 at 12 Hit Dice, then +8.
    expect(bare.breakdowns['save.will'].total).toBe(4);
    expect(enchanted.breakdowns['save.will'].total).toBe(8);
    const { 'save.will': _bareWill, ...bareRest } = totals(bare);
    const { 'save.will': _enchantedWill, ...enchantedRest } = totals(enchanted);
    expect(enchantedRest).toEqual(bareRest);
    // Improved Evasion's and Evasion's Notes are on Reflex; the other six
    // features' one Note each is an entry Note, in the order recorded.
    expect(
      reviewed.breakdowns['save.ref'].notes?.map((note) => note.entryName),
    ).toEqual(['Improved Evasion', 'Evasion']);
    expect(reviewed.entryNotes.map((note) => note.entryName)).toEqual([
      'Share Spells',
      'Link',
      'Bonus Tricks',
      'Ability Score Increase',
      'STR/DEX Bonus',
      'Natural Armor Bonus',
    ]);
    // The imported Link note is the master's bonus: no Modifier on the
    // companion's Handle Animal.
    expect(
      reviewedCuration.records.filter(
        (record) =>
          record.externalKey === batchKey(COMPANION_FEATURES, 'Link') &&
          record.kind === 'note',
      ),
    ).toEqual([
      expect.objectContaining({
        target: 'skill.han',
        status: 'checked',
        outputs: [],
      }),
    ]);
    expect(reviewed.breakdowns['skill.han']?.total).toBe(
      bare.breakdowns['skill.han']?.total,
    );
    expect(noteShapes(companionFeature('Ability Score Increase'))).toEqual([
      {},
    ]);
    // The imported changes stay unmapped: the progression calculates them.
    expect(
      Object.fromEntries(
        ['STR/DEX Bonus', 'Natural Armor Bonus', 'Multiattack'].map((name) => [
          name,
          (
            retained(companionFeature(name), 'changes') as { target: string }[]
          ).map(({ target }) => target),
        ]),
      ),
    ).toEqual({
      'STR/DEX Bonus': ['str', 'dex'],
      'Natural Armor Bonus': ['nac'],
      Multiattack: ['bonusFeats'],
    });
  });
});

// monster-abilities-506.
const ATTACKS = 'monster-abilities-506';
const attack = (name: string) => entry(ATTACKS, name);
// The role and Medium damage of each generic natural attack, as its body and
// the linked Natural Attacks table state them (Bestiary p. 301).
const NATURAL = {
  Bite: ['primary', '1d6', ['piercing', 'bludgeoning', 'slashing']],
  Claw: ['primary', '1d4', ['bludgeoning', 'slashing']],
  Gore: ['primary', '1d6', ['piercing']],
  Hoof: ['secondary', '1d4', ['bludgeoning']],
  Pincer: ['secondary', '1d6', ['bludgeoning']],
  Slam: ['primary', '1d4', ['bludgeoning']],
  Sting: ['primary', '1d4', ['piercing']],
  'Tail Slap': ['secondary', '1d6', ['bludgeoning']],
  Talon: ['primary', '1d4', ['slashing']],
  Tentacle: ['secondary', '1d4', ['bludgeoning']],
  Wing: ['secondary', '1d4', ['bludgeoning']],
} as const;
const PROFILE = {
  Bite: 'bite',
  Claw: 'claw',
  Gore: 'gore',
  Hoof: 'hoof',
  Pincer: 'pincer',
  Slam: 'slam',
  Sting: 'sting',
  'Tail Slap': 'tailSlap',
  Talon: 'talons',
  Tentacle: 'tentacle',
  Wing: 'wing',
} as const;

/**
 * A natural attack's imported weapon against its body's role, Medium dice
 * and damage types, and the sheet's own natural attack profile against them;
 * its first Note on attack, where the reviewed Note states the role.
 */
function expectNaturalAttack(
  name: keyof typeof NATURAL,
  [role, dice, types]: (typeof NATURAL)[keyof typeof NATURAL],
) {
  const weapon = detailOf(attack(name), 'item').weapon;
  if (!weapon) throw new Error(`${name} has no weapon`);
  expect(
    [weapon.dice, [...weapon.damageTypes].sort(), weapon.threat, weapon.mult],
    name,
  ).toEqual([dice, [...types].sort(), 20, 2]);
  // The sheet's own natural attack profile (Bestiary p. 301) agrees with the
  // body on role, Medium dice and damage types.
  const profile = naturalAttackProfiles[PROFILE[name]];
  expect(
    [profile.role, profile.dice[4], [...profile.damageTypes].sort()],
    name,
  ).toEqual([role, dice, [...types].sort()]);
  // The importer maps no role: the reviewed Note on attack states it.
  expect('naturalAttack' in weapon, name).toBe(false);
  expect(noteShapes(attack(name))[0], name).toEqual({ target: 'attack' });
}

describe('the natural attacks (monster-abilities-506)', () => {
  it('maps each natural attack as its body and the Natural Attacks table state it, and keeps the role a Note on attack', () => {
    const natural = Object.entries(NATURAL);
    expect(natural).toHaveLength(11);
    for (const [name, expected] of natural)
      expectNaturalAttack(name as keyof typeof NATURAL, expected);
    expect(['Bite', 'Claw'].map((name) => noteShapes(attack(name))[1])).toEqual(
      [{ target: 'damage' }, { target: 'damage' }],
    );
    // Swarm attack: no fixed dice (damage by Hit Dice is a Note); the unarmed
    // strike: 1d3 bludgeoning, light.
    const swarm = attack('Swarm Attack');
    expect(detailOf(swarm, 'item').weapon?.dice).toBeNull();
    expect(noteShapes(swarm).map((note) => note.target ?? null)).toEqual([
      'attack',
      'attack',
      'damage',
      'damage',
      null,
      null,
    ]);
    const unarmed = detailOf(attack('Unarmed Strike'), 'item').weapon;
    expect({
      dice: unarmed?.dice,
      handedness: unarmed?.handedness,
      damageTypes: unarmed?.damageTypes,
    }).toEqual({
      dice: '1d3',
      handedness: 'light',
      damageTypes: ['bludgeoning'],
    });
    expect(noteShapes(attack('Unarmed Strike'))).toEqual([
      { target: 'damage' },
      { target: 'attack' },
    ]);
    // No attack carries a Modifier.
    const attacks = batchRows(ATTACKS);
    expect(attacks).toHaveLength(13);
    for (const row of attacks) expect(row.modifiers, row.name).toEqual([]);
  });
});

// pf-companions-508.
const COMPANIONS = 'pf-companions-508';
const companion = (name: string) => entry(COMPANIONS, name);
describe('the companions (pf-companions-508)', () => {
  it('imports the 100 companions with no Modifier or Note', () => {
    const companions = batchRows(COMPANIONS);
    expect(companions).toHaveLength(100);
    for (const row of companions) {
      expect(row.detail.kind, row.name).toBe('companion');
      expect(row.modifiers, row.name).toEqual([]);
      expect(row.situationalNotes ?? [], row.name).toEqual([]);
    }
  });

  it('gives the wolf and the horse the starting statistics and advancement of the representative CRB species', () => {
    const species = Object.entries(CRB_SPECIES);
    expect(species).toHaveLength(2);
    for (const [name, expected] of species) {
      const row = companion(name);
      const { abilities } = detailOf(row, 'companion');
      const [content] = retained(row, 'gameContent') as [
        { attributes: { naturalAC: number } },
      ];
      expect({
        scores: {
          strength: abilities.str,
          dexterity: abilities.dex,
          constitution: abilities.con,
          intelligence: abilities.int,
          wisdom: abilities.wis,
          charisma: abilities.cha,
        },
        naturalArmor: content.attributes.naturalAC,
        advancement: advancement(row),
      }).toEqual(expected);
      // The representative species the sheet calculates holds the same.
      const representative =
        representativeAnimalCompanions[name === 'Wolf' ? 'wolf' : 'horse'];
      expect({
        scores: representative.scores,
        naturalArmor: representative.naturalArmor,
        advancement: {
          level: representative.advancement.level,
          naturalArmor: representative.advancement.naturalArmor,
          ...representative.advancement.scores,
        },
      }).toEqual(expected);
    }
  });

  // #716 E3: the tyrannosaurus (party character 4c) links Improved Natural
  // Armor under pf-content's feats pack, where no record has that `_id`; the
  // importer maps that one reviewed link to the system feat, so the record no
  // longer fails as a broken reference.
  it('imports the pinned tyrannosaurus with its Improved Natural Armor link resolved to the system feat', async () => {
    const row = companion('Tyrannosaurus');
    expect(
      row.unsupported.filter((issue) => issue.field === 'description.link'),
    ).toEqual([]);
    expect(JSON.stringify(row)).toContain('pf1/n1wLrcwaqOSDqrOo');
    const gate = await releasedGate(imports.companions.artifact);
    expect(gate.get(row.externalKey)?.kind).toBe('admitted');
  });
});
