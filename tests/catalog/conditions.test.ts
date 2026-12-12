import { createHash } from 'node:crypto';
import {
  appendFile,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { runCapturedProcess } from '../../scripts/catalog/process';
import { appendConditionResources } from '../../scripts/catalog/conditions';
import { importCatalog } from '../../scripts/catalog/import';
import { dirname, join, resolve } from 'node:path';
// @vitest-environment node
import { expect, test } from 'vitest';
import { buildConditionCatalogArtifact } from '../../scripts/catalog/conditions';
import {
  assessCatalogAdmission,
  computeFingerprint,
} from '../../scripts/catalog/admission';
import { readCommittedRegisterAdmission } from '../../scripts/catalog/register-admission';
import { gateOutcomeOf } from './released-admission';

// #227: a condition is admitted on its declared book, the Core Rulebook,
// whatever its content.
const onDeclaredBook = 'Admitted under #227: declared book CRB.';
const register = await readCommittedRegisterAdmission();
const reasonOf = (
  rows: readonly { name: string; reason: string }[],
  name: string,
) => rows.find((row) => row.name === name)?.reason;

test('release resources follow current files, and a changed resource hash changes the extraction but not the gate', async () => {
  const artifact = await buildConditionCatalogArtifact();
  const calculator = artifact.catalog.localResources.find(
    (resource) => resource.path === 'src/lib/character-sheet.ts',
  );
  expect(calculator?.sha256).not.toBe(
    'f3d4064fbecee5cc5a2326f32197fa98aac890c4c46d5461669c6e39fca28d67',
  );
  for (const resource of artifact.catalog.localResources) {
    expect(resource.sha256).toBe(
      createHash('sha256')
        .update(await readFile(resource.path))
        .digest('hex'),
    );
  }
  expect(assessCatalogAdmission({ artifact, ...register }).held).toEqual([]);
  const reviewedResources = structuredClone(artifact);
  const reviewedCalculator = reviewedResources.catalog.localResources.find(
    (resource) => resource.path === 'src/lib/character-sheet.ts',
  );
  if (!reviewedCalculator) throw new Error('Missing calculator resource');
  reviewedCalculator.sha256 =
    'f3d4064fbecee5cc5a2326f32197fa98aac890c4c46d5461669c6e39fca28d67';
  expect(computeFingerprint(artifact)).not.toBe(
    computeFingerprint(reviewedResources),
  );
  expect(
    assessCatalogAdmission({
      artifact: reviewedResources,
      ...register,
    }),
  ).toEqual(assessCatalogAdmission({ artifact, ...register }));
});

test('all 34 locally authored condition candidates pass the ordinary attribution and notice admission gate', async () => {
  const artifact = await buildConditionCatalogArtifact();
  const report = assessCatalogAdmission({
    artifact,
    ...(await readCommittedRegisterAdmission()),
  });
  expect(report.failures).toEqual([]);
  expect(report.held).toEqual([]);
  expect(report.admitted).toHaveLength(34);
  expect(report.requiredNotices).toEqual(['CRB']);
  expect(
    artifact.catalog.localResources.map((resource) => resource.path),
  ).toEqual([
    'src/lib/catalog/data/reviewed-conditions.json',
    'docs/ai/pf1-core-rules/pf1-crb-conditions.md',
    'src/lib/character-sheet-conditions.ts',
    'src/lib/character-sheet.ts',
  ]);
});

test.each([{ school: 'evocation' }, { castingClass: 'wizard' }])(
  'adding a spellcasting restriction %j to a condition Modifier keeps it admitted on its declared book',
  async (restriction) => {
    const artifact = await buildConditionCatalogArtifact();
    const dazzled = artifact.catalog.entries.find(
      (entry) => entry.name === 'Dazzled',
    );
    if (!dazzled) throw new Error('Missing Dazzled');
    dazzled.modifiers = dazzled.modifiers.map((modifier) => ({
      ...modifier,
      condition: { ...modifier.condition, ...restriction },
    }));
    const report = assessCatalogAdmission({ artifact, ...register });
    expect(report.held).toEqual([]);
    expect(report.admitted).toHaveLength(34);
    expect(reasonOf(report.admitted, 'Dazzled')).toBe(onDeclaredBook);
  },
);

test('absent optional spellcasting restrictions preserve condition admission when represented as undefined', async () => {
  const artifact = await buildConditionCatalogArtifact();
  const dazzled = artifact.catalog.entries.find(
    (entry) => entry.name === 'Dazzled',
  );
  if (!dazzled) throw new Error('Missing Dazzled');
  if (!dazzled.modifiers.some((modifier) => modifier.condition))
    throw new Error('Missing conditional Dazzled Modifier');
  dazzled.modifiers = dazzled.modifiers.map((modifier) =>
    modifier.condition
      ? {
          ...modifier,
          condition: {
            ...modifier.condition,
            school: undefined,
            castingClass: undefined,
          },
        }
      : modifier,
  );
  const report = assessCatalogAdmission({
    artifact,
    ...(await readCommittedRegisterAdmission()),
  });
  expect(report.held).toEqual([]);
  expect(report.admitted).toHaveLength(34);
});

test('an edited condition definition stays admitted on its declared book, and a lost notice holds every condition', async () => {
  const artifact = await buildConditionCatalogArtifact();
  const blinded = artifact.catalog.entries.find(
    (entry) => entry.name === 'Blinded',
  );
  if (!blinded) throw new Error('Missing Blinded');
  blinded.modifiers = [{ target: 'ac', bonusType: 'untyped', value: -7 }];
  const changed = assessCatalogAdmission({ artifact, ...register });
  expect(changed.held).toEqual([]);
  expect(reasonOf(changed.admitted, 'Blinded')).toBe(onDeclaredBook);
  const { CRB: _crb, ...registry } = register.registry;
  const missing = assessCatalogAdmission({
    artifact: await buildConditionCatalogArtifact(),
    ...register,
    registry,
  });
  expect(missing.admitted).toEqual([]);
  expect(missing.held).toHaveLength(34);
});

test('local candidates are genuinely inventoried, and a condition with changed metadata stays admitted on its declared book', async () => {
  const artifact = await buildConditionCatalogArtifact();
  artifact.comparison.records = artifact.comparison.records.filter(
    (entry) => entry.name !== 'Panicked',
  );
  const missing = assessCatalogAdmission({ artifact, ...register });
  expect(missing.failures).toContainEqual(
    expect.objectContaining({
      externalKey: 'local/crb-condition/panicked',
      reason: 'Unaccounted candidate: absent from import inventory.',
    }),
  );
  const panicked = artifact.catalog.entries.find(
    (entry) => entry.name === 'Panicked',
  );
  if (panicked?.detail.kind !== 'condition')
    throw new Error('Missing Panicked');
  panicked.detail.unmodeled = [];
  artifact.comparison.records = (
    await buildConditionCatalogArtifact()
  ).comparison.records;
  expect(
    reasonOf(
      assessCatalogAdmission({ artifact, ...register }).admitted,
      'Panicked',
    ),
  ).toBe(onDeclaredBook);
  const changed = await buildConditionCatalogArtifact();
  const first = changed.catalog.entries[0];
  if (first?.detail.kind !== 'condition') throw new Error('Missing condition');
  first.detail.deniesDexterityBonus = true;
  expect(
    reasonOf(
      assessCatalogAdmission({ artifact: changed, ...register }).admitted,
      'Bleed',
    ),
  ).toBe(onDeclaredBook);
});

// pbl-register-only: the command's gate reads the register and frozen stored
// notices.
test('the register-only condition gate admits every condition on its declared book, with no evidence ids', async () => {
  const artifact = await buildConditionCatalogArtifact();
  const gate = assessCatalogAdmission({ artifact, ...register });
  expect(gate.admitted).toHaveLength(34);
  expect(gate.requiredNotices).toEqual(['CRB']);
  for (const row of gate.admitted) {
    expect(row.reason).toBe(onDeclaredBook);
    expect(row.evidence).toEqual([]);
  }
});

test('the public offline condition command reproduces the committed admission report', async () => {
  const result = runCapturedProcess({
    command: process.execPath,
    args: ['--import', 'tsx', 'scripts/catalog-conditions.ts'],
  });
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  const committed = JSON.parse(
    await readFile('docs/catalog-import/conditions-admission.json', 'utf8'),
  );
  expect(JSON.parse(result.stdout)).toEqual(committed);
});

test('the condition command admits all 34 conditions on their declared book (#227) from the register alone, and a resolver edit changes the release fingerprint', async () => {
  const root = await mkdtemp(join(tmpdir(), 'condition-resolver-review-'));
  try {
    for (const path of [
      'package.json',
      'scripts/catalog-conditions.ts',
      'scripts/catalog/conditions.ts',
      'scripts/catalog/admission.ts',
      // The command reads the notice register only (pbl-register-only).
      'scripts/catalog/register-admission.ts',
      'scripts/catalog/stored-required-notices.ts',
      'scripts/catalog/stored-required-notices.json',
      // #227: the gate reads the declared-book rule and its exceptions.
      'scripts/catalog/attribution/attribution-227.ts',
      'scripts/catalog/attribution/attribution-227.json',
      // #227: a resolved-reference exception reads the importer's link
      // resolution (`uuidKey`).
      'scripts/catalog/records.ts',
      'scripts/catalog/rules-journal-targets.json',
      'scripts/catalog/values.ts',
      'src/lib/character-sheet-skill-definitions.ts',
      // #227: and its scripted match for records that declare no book.
      'scripts/catalog/attribution/attribution-227-matches.ts',
      'scripts/catalog/attribution/attribution-227-matches.json',
      // A reviewed-record match applies only while its reviewed PCGen
      // record does (cavalier-master-tactician).
      'scripts/catalog/reviewed-pcgen-records.ts',
      'scripts/catalog/reviewed-pcgen-records.json',
      // A book-line match applies only while its reviewed book line does
      // (book-line-records), whose header is read against Foundry's book names.
      'scripts/catalog/reviewed-book-lines.ts',
      'scripts/catalog/reviewed-book-lines.json',
      'scripts/catalog/section15/registry-aliases.ts',
      // It reads its saved line's book from the crosswalk (fix r4).
      'scripts/catalog/pcgen-books.ts',
      'scripts/catalog/pcgen-books.json',
      'scripts/catalog/pcgen-notice-books.json',
      // and the saved line itself, in the pinned store, since the record step
      // checked the Master Tactician record (tactician-promote).
      'tests/fixtures/pinned/pcgen/data/pathfinder/paizo/roleplaying_game/advanced_players_guide/apg_abilities_class.lst',
      // and the lists the checked book lines read, with Foundry's book names
      // their headers are read against (book-line-records-check).
      ...[
        'advanced_class_guide/acg_abilities_class.lst',
        'core_essentials/ce_races_familiar_cr.lst',
        'core_essentials/ce_races_familiar_um.lst',
        'core_rulebook/cr_abilities_class.lst',
        'core_rulebook/cr_races_companion.lst',
        'pathfinder_unchained/pu_abilities_class.lst',
        'ultimate_combat/uc_abilities_class.lst',
        'ultimate_wilderness/uw_abilities_class.lst',
      ].map(
        (list) =>
          `tests/fixtures/pinned/pcgen/data/pathfinder/paizo/roleplaying_game/${list}`,
      ),
      'tests/fixtures/pinned/pf1/module/registry/sources.mjs',
      // #716 P10a: the gate reads the Section 15 confirmations.
      'scripts/catalog/section15/section15-confirmations.ts',
      'scripts/catalog/section15/section15-confirmations-716.json',
      // Both find the pinned PCGen store through one resolver (fix r5).
      'scripts/catalog/pinned-pcgen-store.ts',
      'scripts/catalog/inventory.ts',
      'scripts/catalog/prd-identity.ts',
      'scripts/catalog/review-receipts.ts',
      'src/lib/catalog',
      'src/lib/character-sheet-conditions.ts',
      'src/lib/character-sheet.ts',
      'docs/ai/pf1-core-rules/pf1-crb-conditions.md',
    ]) {
      const destination = join(root, path);
      await mkdir(dirname(destination), { recursive: true });
      await cp(resolve(path), destination, { recursive: true });
    }
    const artifact = await buildConditionCatalogArtifact();
    await symlink(resolve('node_modules'), join(root, 'node_modules'));
    const args = [
      '--import',
      fileURLToPath(import.meta.resolve('tsx')),
      'scripts/catalog-conditions.ts',
    ];
    const baseline = runCapturedProcess({
      command: process.execPath,
      args,
      cwd: root,
    });
    expect(baseline.stderr).toBe('');
    expect(baseline.status).toBe(0);
    const before = JSON.parse(baseline.stdout);
    expect(before.admission.admitted).toHaveLength(34);
    expect(before.admission.held).toEqual([]);
    expect(before).toEqual(
      JSON.parse(
        await readFile('docs/catalog-import/conditions-admission.json', 'utf8'),
      ),
    );

    for (const admitted of before.admission.admitted)
      expect(admitted.reason).toBe(onDeclaredBook);

    await appendFile(
      join(root, 'src/lib/character-sheet-conditions.ts'),
      '\n// Resolver source changed after attribution review.\n',
    );
    const changed = runCapturedProcess({
      command: process.execPath,
      args,
      cwd: root,
    });
    expect(changed.stderr).toBe('');
    const after = JSON.parse(changed.stdout);
    // Each condition stays admitted on its declared book.
    expect(after.admission.held).toEqual([]);
    expect(after.admission.admitted).toHaveLength(34);
    for (const admitted of after.admission.admitted)
      expect(admitted.reason).toBe(onDeclaredBook);
    expect(changed.status).toBe(0);
    expect(
      computeFingerprint({
        ...artifact,
        catalog: { ...artifact.catalog, localResources: after.localResources },
      }),
    ).not.toBe(
      computeFingerprint({
        ...artifact,
        catalog: { ...artifact.catalog, localResources: before.localResources },
      }),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('release preparation explicitly appends local definitions, inventory and fingerprint resources to upstream extraction', async () => {
  const upstream = await importCatalog({
    systemPath: resolve('tests/fixtures/catalog/pf1'),
    contentPath: resolve('tests/fixtures/catalog/pf1-content'),
    remaps: [],
    wholeCorpus: false,
  });
  const complete = await appendConditionResources(upstream);
  expect(
    complete.catalog.entries.filter(
      (entry) => entry.detail.kind === 'condition',
    ),
  ).toHaveLength(34);
  expect(
    complete.comparison.records.filter((entry) => entry.repo === 'local'),
  ).toHaveLength(34);
  expect(complete.catalog.localResources).toHaveLength(4);
  expect(
    assessCatalogAdmission({
      artifact: complete,
      ...(await readCommittedRegisterAdmission()),
    }).admitted.filter((entry) =>
      entry.externalKey.startsWith('local/crb-condition/'),
    ),
  ).toHaveLength(34);
  await expect(appendConditionResources(complete)).rejects.toThrow(
    'already present',
  );
});

// gate-outcome-cases: the whole gate outcome of Blinded, Bleed and Panicked
// with the CRB notice lost: held. Closes `blinded-name`, `bleed-name`,
// `panicked-name` (`results-base.tsv`). Each outcome is compared with the rows
// the gate gave at 6332a837, written out.
test('the whole gate outcome of local/crb-condition/blinded, local/crb-condition/bleed and local/crb-condition/panicked with the CRB notice lost: held', async () => {
  const { CRB: _crb, ...registry } = register.registry;
  const missing = assessCatalogAdmission({
    artifact: await buildConditionCatalogArtifact(),
    ...register,
    registry,
  });
  expect(gateOutcomeOf(missing, 'local/crb-condition/blinded')).toEqual([
    {
      list: 'held',
      row: {
        externalKey: 'local/crb-condition/blinded',
        name: 'Blinded',
        reason:
          'Held under #227: declared book CRB lacks reviewed notices: CRB.',
        requiredNotices: ['CRB'],
        missingNotices: ['CRB'],
        evidence: [],
      },
    },
  ]);
  expect(gateOutcomeOf(missing, 'local/crb-condition/bleed')).toEqual([
    {
      list: 'held',
      row: {
        externalKey: 'local/crb-condition/bleed',
        name: 'Bleed',
        reason:
          'Held under #227: declared book CRB lacks reviewed notices: CRB.',
        requiredNotices: ['CRB'],
        missingNotices: ['CRB'],
        evidence: [],
      },
    },
  ]);
  expect(gateOutcomeOf(missing, 'local/crb-condition/panicked')).toEqual([
    {
      list: 'held',
      row: {
        externalKey: 'local/crb-condition/panicked',
        name: 'Panicked',
        reason:
          'Held under #227: declared book CRB lacks reviewed notices: CRB.',
        requiredNotices: ['CRB'],
        missingNotices: ['CRB'],
        evidence: [],
      },
    },
  ]);
});
