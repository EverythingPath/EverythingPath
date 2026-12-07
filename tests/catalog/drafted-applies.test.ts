// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import type { RuleValueRecord } from '../../scripts/catalog/curation';
import { importCatalog } from '../../scripts/catalog/import';
import { reviewedUnsupportedChanges } from '../../scripts/catalog/racial-trait-rules';
import { readCommittedRegisterAdmission } from '../../scripts/catalog/register-admission';
import { createCatalogRelease } from '../../scripts/catalog/release';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import type { ReleaseRow } from '../../src/lib/catalog/release-schema';
import { legalResources } from '../../src/lib/catalog/legal-resources-data';
import { section15Registry } from '../../src/lib/catalog/section15-registry-data';
import { materializePinnedTree, pinnedRecordFile } from './pinned-sources';
import { gateOutcomeOf } from './released-admission';

/**
 * pbl-drafted-applies: a drafted rule-value record and a drafted change
 * replacement apply as checked ones do, and the entries they mark (the
 * import's `curation.unreviewed`), with the schedule increments that take
 * their label from them, read unverified with
 * `curation record not reviewed`; a held rule-value record applies nothing
 * and labels nothing; a drafted record meets every refusal a checked one
 * meets, and the build fails on it. The pinned CRB Fighter's features
 * (pp. 55-57) and the monk's Fast Movement (CRB p. 57, whose committed
 * replacement row is drafted) import through the real importer. A second tree
 * stands in for the whole corpus: it also holds every record a reviewed
 * unsupported change names, so `wholeCorpus` can be set and a record that
 * names nothing is refused, not left unestablished (those records fail the
 * gate on references outside the tree, which these cases do not read).
 * (Structure records: structure-curation-716.test.ts and the archetype
 * batches.)
 */
const armorTraining = 'pf1/5JFfSqLMCpbRmERa';
const bravery = 'pf1/h0Brxw6khcjlEf1T';
const monkFastMovement = 'pf1/CK5L0YJDENqBxLqv';
const packFiles = [
  'classes/fighter.WLqBCT5DqmGAx8Wd.yaml',
  'class-abilities/bonus-feats-fgt.CV8BsY3ciUb9TA1Y.yaml',
  'class-abilities/bravery.h0Brxw6khcjlEf1T.yaml',
  'class-abilities/armor-training.5JFfSqLMCpbRmERa.yaml',
  'class-abilities/weapon-training.RzEzudurxQFirFoF.yaml',
  'class-abilities/armor-training-heavy-armor.iqeyCQIIVnNt0p3h.yaml',
  'class-abilities/armor-mastery.NwTe1Q2utlsmOAqK.yaml',
  'class-abilities/weapon-mastery.McXAM1BoPHZLO1n4.yaml',
  'class-abilities/fast-movement-mnk.CK5L0YJDENqBxLqv.yaml',
];
const armorTrainingIncrements = [
  'everythingpath/fighter-armor-training-11',
  'everythingpath/fighter-armor-training-15',
  'everythingpath/fighter-armor-training-7',
];

let tree: Awaited<ReturnType<typeof materializePinnedTree>>;
let corpusTree: Awaited<ReturnType<typeof materializePinnedTree>>;
beforeAll(async () => {
  const files = packFiles.map((file) => `pf1/packs/${file}`);
  tree = await materializePinnedTree(files);
  corpusTree = await materializePinnedTree([
    ...files,
    ...(await Promise.all(
      [
        ...new Set(reviewedUnsupportedChanges.map((row) => row.externalKey)),
      ].map(pinnedRecordFile),
    )),
  ]);
}, 60_000);
afterAll(() => Promise.all([tree?.dispose(), corpusTree?.dispose()]));

/** The fixture's rule value: Armor Training's dice, as no record gives them. */
const dice = { kind: 'dice', die: 6, amount: 1 } as const;
type State = 'drafted' | 'checked' | 'held';
function armorTrainingRecord(
  state: State,
  descriptionSha256: string,
  externalKey = armorTraining,
): RuleValueRecord {
  const shape: Pick<
    RuleValueRecord,
    'externalKey' | 'descriptionSha256' | 'outputs' | 'rationale'
  > = {
    externalKey,
    descriptionSha256,
    outputs: [{ kind: 'ruleValue', ruleValue: { ...dice } }],
    rationale: 'Fixture record (pbl-drafted-applies).',
  };
  if (state === 'checked')
    return {
      ...shape,
      status: 'checked',
      reviewedBy: 'Fixture reviewer',
      reviewedOn: '2026-11-27',
      receipt: `t3-review-${'0'.repeat(64)}`,
    };
  if (state === 'held')
    return {
      ...shape,
      status: 'held',
      heldReason: 'Fixture: known incomplete.',
    };
  return { ...shape, status: 'drafted' };
}

/**
 * Imports a tree with only the given rule-value records, then gates and
 * releases it: the plain tree, or the whole-corpus stand-in.
 */
async function build(
  ruleValues: readonly RuleValueRecord[],
  { wholeCorpus = false } = {},
) {
  const { systemPath, contentPath } = wholeCorpus ? corpusTree : tree;
  const artifact = await importCatalog({
    systemPath,
    contentPath,
    remaps: [],
    curation: { ...reviewedCuration, ruleValues: [...ruleValues] },
    wholeCorpus,
  });
  const gate = assessCatalogAdmission({
    artifact,
    registry: section15Registry,
  });
  const entryOf = (key: string) =>
    artifact.catalog.entries.find(({ externalKey }) => externalKey === key);
  const gapsOf = (key: string) =>
    gate.admitted.find((row) => row.externalKey === key)?.unverified;
  const unreviewedRows = () =>
    gate.admitted
      .filter(({ unverified }) =>
        unverified?.includes('curation record not reviewed'),
      )
      .map(({ externalKey }) => externalKey)
      .sort();
  const release = async () => {
    const rows: ReleaseRow[] = (
      await createCatalogRelease({
        artifact,
        attribution: await readCommittedRegisterAdmission(),
        legalResources,
        inputValues: {
          remaps: [],
          curation: [],
          localData: [],
          parsers: 'fixture-parser',
          sanitizers: 'fixture-sanitizer',
          ruleResources: [],
        },
        compatibility: { schema: 's', calculation: 'c' },
        releaseNumber: 1,
      })
    ).batches.flat();
    return (key: string) =>
      (
        rows.find((row) => row.kind === 'definition' && row.key === key)
          ?.payload as { verification?: unknown } | undefined
      )?.verification;
  };
  return { artifact, gate, entryOf, gapsOf, unreviewedRows, release };
}

/**
 * The SHA-256 of Armor Training's imported description (the pinned CRB
 * text), which a record reviewed against it binds.
 */
const armorTrainingSha256 =
  '10a6ba0f784f2ebc89cae5638f5214e203f925d9c55ada66a76ea639d113bdff';

describe('a drafted rule-value record and the drafted change replacement apply, labelled', () => {
  let built: Awaited<ReturnType<typeof build>>;
  beforeAll(async () => {
    built = await build([armorTrainingRecord('drafted', armorTrainingSha256)]);
  }, 120_000);

  it('gives the entries their values and Modifier, and lists both as unreviewed', () => {
    const { artifact, entryOf } = built;
    expect(entryOf(armorTraining)?.ruleValues).toEqual([
      { kind: 'dice', die: 6, amount: 1 },
    ]);
    expect(
      entryOf(monkFastMovement)?.modifiers.filter(
        ({ target }) => target === 'speed.land',
      ),
    ).toEqual([
      {
        target: 'speed.land',
        bonusType: 'enhancement',
        value: {
          formula:
            '10 * floor(max(@classLevel.monk, @classLevel.monkUnchained) / 3)',
        },
        condition: { unarmored: true },
      },
    ]);
    expect(artifact.curation.ruleValues).toEqual([
      { externalKey: armorTraining, status: 'applied' },
    ]);
    expect(artifact.curation.unreviewed).toEqual([
      'pf1/5JFfSqLMCpbRmERa',
      'pf1/CK5L0YJDENqBxLqv',
    ]);
  });

  it('admits them, and their increments, with the reason and no other entry; the gate passes', () => {
    const { gate, gapsOf, unreviewedRows } = built;
    expect(gate.failures).toEqual([]);
    expect(gate.passed).toBe(true);
    expect(unreviewedRows()).toEqual([
      'everythingpath/fighter-armor-training-11',
      'everythingpath/fighter-armor-training-15',
      'everythingpath/fighter-armor-training-7',
      'pf1/5JFfSqLMCpbRmERa',
      'pf1/CK5L0YJDENqBxLqv',
    ]);
    expect(gapsOf(monkFastMovement)).toEqual(['curation record not reviewed']);
    for (const key of armorTrainingIncrements)
      expect(gapsOf(key), key).toEqual(['curation record not reviewed']);
    expect(gapsOf(bravery)).toBeUndefined();
    expect(gapsOf('everythingpath/fighter-bravery-6')).toBeUndefined();
  });

  it('labels the released definitions unverified with the reason', async () => {
    const labelOf = await built.release();
    for (const key of [
      armorTraining,
      monkFastMovement,
      ...armorTrainingIncrements,
    ])
      expect(labelOf(key), key).toEqual({
        state: 'unverified',
        reasons: ['no verification projection', 'curation record not reviewed'],
      });
    expect(labelOf(bravery)).toEqual({
      state: 'unverified',
      reasons: ['no verification projection'],
    });
  });
});

describe('a checked or held rule-value record', () => {
  it('a checked one applies and labels nothing; only the drafted replacement’s entry is unreviewed', async () => {
    const { artifact, entryOf, unreviewedRows } = await build([
      armorTrainingRecord('checked', armorTrainingSha256),
    ]);
    expect(entryOf(armorTraining)?.ruleValues).toEqual([
      { kind: 'dice', die: 6, amount: 1 },
    ]);
    expect(artifact.curation.unreviewed).toEqual(['pf1/CK5L0YJDENqBxLqv']);
    expect(unreviewedRows()).toEqual(['pf1/CK5L0YJDENqBxLqv']);
  }, 120_000);

  it('a held one applies nothing, is reported held and labels nothing', async () => {
    const { artifact, gate, entryOf, unreviewedRows } = await build([
      armorTrainingRecord('held', armorTrainingSha256),
    ]);
    expect(entryOf(armorTraining)?.ruleValues).toBeUndefined();
    expect(artifact.curation.ruleValues).toEqual([
      {
        externalKey: armorTraining,
        status: 'held',
        reason: 'Fixture: known incomplete.',
      },
    ]);
    expect(unreviewedRows()).toEqual(['pf1/CK5L0YJDENqBxLqv']);
    expect(gate.passed).toBe(true);
  }, 120_000);
});

describe('a drafted or held rule-value record meets every refusal a checked one meets, and the build fails (must refuse)', () => {
  const staleHash = 'f'.repeat(64);
  it.each(['drafted', 'checked', 'held'] as const)(
    'a %s record bound to another description: refused, nothing applied, the gate fails naming it',
    async (state) => {
      const { artifact, gate, entryOf } = await build([
        armorTrainingRecord(state, staleHash),
      ]);
      const reason = `The rule-value record was reviewed against another description (sha256:${staleHash}; the entry's is sha256:${armorTrainingSha256}); it gives no rule values until it is reviewed again.`;
      expect(artifact.curation.ruleValues).toEqual([
        { externalKey: armorTraining, status: 'refused', reason },
      ]);
      expect(entryOf(armorTraining)?.ruleValues).toBeUndefined();
      expect(artifact.curation.unreviewed).toEqual(['pf1/CK5L0YJDENqBxLqv']);
      expect(gate.passed).toBe(false);
      expect(gate.failures).toContainEqual({
        externalKey: armorTraining,
        reason: `Refused rule-value record: ${reason}`,
      });
    },
    120_000,
  );

  it.each(['drafted', 'checked', 'held'] as const)(
    'a %s record naming nothing in the whole corpus: refused, the gate fails naming it',
    async (state) => {
      const { artifact, gate } = await build(
        [armorTrainingRecord(state, armorTrainingSha256, 'pf1/typo')],
        { wholeCorpus: true },
      );
      const reason =
        'No entry pf1/typo is in the import, and the scope being built does not leave it out.';
      expect(artifact.curation.ruleValues).toEqual([
        { externalKey: 'pf1/typo', status: 'refused', reason },
      ]);
      expect(gate.passed).toBe(false);
      expect(gate.failures).toContainEqual({
        externalKey: 'pf1/typo',
        reason: `Refused rule-value record: ${reason}`,
      });
    },
    120_000,
  );
});

// gate-outcome-cases: the whole gate outcome of
// everythingpath/fighter-bravery-6 with the drafted record (admitted), and of
// Armor Training with a drafted, checked or held record bound to another
// description (admitted and failures). Closes `bravery-held`, `row-removed`
// (`results-base.tsv`). Each outcome is compared with the rows the gate gave at
// 6332a837, written out.
describe('drafted-applies: whole gate outcomes (gate-outcome-cases)', () => {
  it('the whole gate outcome of everythingpath/fighter-bravery-6 with the drafted record: admitted', async () => {
    const { gate } = await build([
      armorTrainingRecord('drafted', armorTrainingSha256),
    ]);
    expect(gateOutcomeOf(gate, 'everythingpath/fighter-bravery-6')).toEqual([
      {
        list: 'admitted',
        row: {
          externalKey: 'everythingpath/fighter-bravery-6',
          name: 'Bravery +2',
          reason: 'Admitted under #227: declared book PZO1110.',
          requiredNotices: ['PZO1110'],
          missingNotices: [],
          evidence: [],
        },
      },
    ]);
  }, 120_000);

  it('the whole gate outcome of pf1/5JFfSqLMCpbRmERa (Armor Training) with a drafted, checked or held record bound to another description: admitted and failures', async () => {
    const staleHash = 'f'.repeat(64);
    const outcomeWith = async (state: 'drafted' | 'checked' | 'held') =>
      gateOutcomeOf(
        (await build([armorTrainingRecord(state, staleHash)])).gate,
        armorTraining,
      );
    expect(await outcomeWith('drafted')).toEqual([
      {
        list: 'admitted',
        row: {
          externalKey: 'pf1/5JFfSqLMCpbRmERa',
          name: 'Armor Training',
          reason: 'Admitted under #227: declared book PZO1110.',
          requiredNotices: ['PZO1110'],
          missingNotices: [],
          evidence: [],
        },
      },
      {
        list: 'failures',
        row: {
          externalKey: 'pf1/5JFfSqLMCpbRmERa',
          reason:
            "Refused rule-value record: The rule-value record was reviewed against another description (sha256:ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff; the entry's is sha256:10a6ba0f784f2ebc89cae5638f5214e203f925d9c55ada66a76ea639d113bdff); it gives no rule values until it is reviewed again.",
        },
      },
    ]);
    expect(await outcomeWith('checked')).toEqual([
      {
        list: 'admitted',
        row: {
          externalKey: 'pf1/5JFfSqLMCpbRmERa',
          name: 'Armor Training',
          reason: 'Admitted under #227: declared book PZO1110.',
          requiredNotices: ['PZO1110'],
          missingNotices: [],
          evidence: [],
        },
      },
      {
        list: 'failures',
        row: {
          externalKey: 'pf1/5JFfSqLMCpbRmERa',
          reason:
            "Refused rule-value record: The rule-value record was reviewed against another description (sha256:ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff; the entry's is sha256:10a6ba0f784f2ebc89cae5638f5214e203f925d9c55ada66a76ea639d113bdff); it gives no rule values until it is reviewed again.",
        },
      },
    ]);
    expect(await outcomeWith('held')).toEqual([
      {
        list: 'admitted',
        row: {
          externalKey: 'pf1/5JFfSqLMCpbRmERa',
          name: 'Armor Training',
          reason: 'Admitted under #227: declared book PZO1110.',
          requiredNotices: ['PZO1110'],
          missingNotices: [],
          evidence: [],
        },
      },
      {
        list: 'failures',
        row: {
          externalKey: 'pf1/5JFfSqLMCpbRmERa',
          reason:
            "Refused rule-value record: The rule-value record was reviewed against another description (sha256:ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff; the entry's is sha256:10a6ba0f784f2ebc89cae5638f5214e203f925d9c55ada66a76ea639d113bdff); it gives no rule values until it is reviewed again.",
        },
      },
    ]);
  }, 120_000);
});
