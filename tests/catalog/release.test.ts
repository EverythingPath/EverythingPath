// @vitest-environment node
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildCatalogRelease } from '../../scripts/catalog/release';
import {
  cleaveImport,
  cleaveReleases,
  cleaveVerification,
} from './cleave-release-fixture';
import type { ReleaseVerification } from '../../scripts/catalog/release-verification';
import {
  MAX_RELEASE_BATCH_BYTES,
  MAX_RELEASE_BATCH_ROWS,
  releaseByteCount,
  releaseFingerprint,
  releaseInputCategories,
  type ReleaseRow,
} from '../../src/lib/catalog/release-schema';

it('binds a manually numbered release to normalized inputs and bounded immutable output', async () => {
  const inputs = {
    upstream: 'upstream',
    remaps: 'remaps',
    curation: 'curation',
    localData: 'localData',
    parsers: 'parsers',
    sanitizers: 'sanitizers',
    ruleResources: 'ruleResources',
    legal: 'legal',
    attribution: 'attribution',
  };
  const release = await buildCatalogRelease({
    releaseNumber: 1,
    compatibility: { schema: 'sheet-v1', calculation: 'facts-v1' },
    inputs,
    rows: [
      {
        kind: 'definition',
        key: 'pf1/feat',
        payload: { name: 'Fixture feat' },
      },
    ],
  });
  expect(release.manifest.releaseNumber).toBe(1);
  expect(release.manifest.inputs.upstream).toMatch(/^[a-f0-9]{64}$/);
  expect(release.manifest.outputFingerprint).toBe(
    await releaseFingerprint(release.manifest.batches),
  );
  expect(
    await buildCatalogRelease({
      releaseNumber: 1,
      compatibility: { schema: 'sheet-v1', calculation: 'facts-v1' },
      inputs,
      rows: release.batches.flat(),
    }),
  ).toEqual(release);
});

it('refuses independently tampered output before any operator command runs', async () => {
  const { validateCatalogReleaseArtifact } =
    await import('../../src/lib/catalog/release-schema');
  const release = await buildCatalogRelease({
    releaseNumber: 1,
    compatibility: { schema: 'sheet-v1', calculation: 'facts-v1' },
    inputs: {
      upstream: [],
      remaps: [],
      curation: [],
      localData: [],
      parsers: [],
      sanitizers: [],
      ruleResources: [],
      legal: [],
      attribution: [],
    },
    rows: [
      {
        kind: 'definition',
        key: 'pf1/feat',
        payload: { name: 'Reviewed feat' },
      },
    ],
  });
  release.batches[0]![0]!.payload = { name: 'Tampered feat' };
  await expect(validateCatalogReleaseArtifact(release)).rejects.toThrow(
    'output fingerprint mismatch',
  );
});

it('holds a published definition whose book notice is no longer reviewed, reports its retirement as held with its last usable body, and carries every previously shipped notice version', async () => {
  const { importCatalog } = await import('../../scripts/catalog/import');
  const { createCatalogRelease } =
    await import('../../scripts/catalog/release');
  const { legalResources } =
    await import('../../src/lib/catalog/legal-resources-data');
  const { mkdir, mkdtemp, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const root = await mkdtemp(join(tmpdir(), 'release-admission-'));
  try {
    const system = join(root, 'system');
    const content = join(root, 'content');
    await mkdir(join(system, 'public'), { recursive: true });
    await mkdir(join(system, 'packs/feats'), { recursive: true });
    await mkdir(join(content, 'src'), { recursive: true });
    await writeFile(
      join(system, 'public/system.json'),
      JSON.stringify({ version: '11.11', packs: [{ name: 'feats' }] }),
    );
    await writeFile(
      join(content, 'module.json'),
      JSON.stringify({ version: '11.4.0', packs: [] }),
    );
    await writeFile(
      join(system, 'packs/feats/fixture.yaml'),
      JSON.stringify({
        _id: 'FixtureFeat',
        _key: '!items!FixtureFeat',
        name: 'Fixture feat',
        type: 'feat',
        system: {},
      }),
    );
    const artifact = await importCatalog({
      systemPath: system,
      contentPath: content,
      remaps: [],
      wholeCorpus: false,
    });
    const entry = artifact.catalog.entries[0]!;
    // The fixture feat declares the book its synthetic assessment required.
    entry.sources = [{ book: 'BOOK' }];
    const registry = {
      BOOK: {
        title: 'Fixture book',
        notice: 'Old printed notice',
        checkedAgainst: 'printed' as const,
        checkedOn: '2026-10-03',
        aliases: [],
        reviewStatus: 'reviewed' as const,
        provenance: ['Synthetic print'],
      },
    };
    const attribution = { registry };
    const options = {
      artifact,
      attribution,
      legalResources,
      inputValues: {
        remaps: [],
        curation: [],
        localData: [],
        parsers: 'test-parser',
        sanitizers: 'test-sanitizer',
        ruleResources: [],
      },
      compatibility: { schema: 'sheet-v1', calculation: 'facts-v1' },
    };
    const prior = await createCatalogRelease({ ...options, releaseNumber: 1 });
    entry.description = '<p>Changed after acceptance</p>';
    // The notice's correction is not yet reviewed: its book holds the feat.
    Object.assign(registry.BOOK, {
      notice: 'New corrected notice',
      reviewStatus: 'unreviewed',
      checkedAgainst: 'unreviewed',
    });
    const next = await createCatalogRelease({
      ...options,
      previous: prior,
      releaseNumber: 2,
    });
    expect(
      next.batches.flat().filter((row) => row.kind === 'definition'),
    ).toEqual([]);
    expect(
      next.batches.flat().find((row) => row.key === 'holds:pf1/FixtureFeat')
        ?.payload,
    ).toMatchObject({
      reason:
        'Held under #227: declared book BOOK lacks reviewed notices: BOOK.',
    });
    expect(
      next.batches.flat().find((row) => row.key === 'permanentNoticeSuperset')
        ?.payload,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ text: 'Old printed notice' }),
      ]),
    );
    expect(
      next.batches
        .flat()
        .find((row) => row.key === 'retirement:pf1/FixtureFeat')?.payload,
    ).toMatchObject({
      state: 'held',
      lastUsableDefinition: expect.objectContaining({ description: '' }),
    });
    const third = await createCatalogRelease({
      ...options,
      previous: next,
      releaseNumber: 3,
    });
    expect(
      third.batches.flat().filter((row) => row.kind === 'definition'),
    ).toEqual([]);
    expect(
      third.batches
        .flat()
        .find((row) => row.key === 'retirement:pf1/FixtureFeat')?.payload,
    ).toMatchObject({
      state: 'held',
      lastUsableDefinition: expect.objectContaining({ description: '' }),
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it.each(releaseInputCategories)(
  'changing %s binds a different artifact without relying on application code',
  async (category) => {
    const inputs = {
      upstream: { version: 1 },
      remaps: { version: 1 },
      curation: { version: 1 },
      localData: { version: 1 },
      parsers: { version: 1 },
      sanitizers: { version: 1 },
      ruleResources: { version: 1 },
      legal: { version: 1 },
      attribution: { version: 1 },
    };
    const options = {
      releaseNumber: 1,
      compatibility: { schema: 'sheet-v1', calculation: 'facts-v1' },
      inputs,
      rows: [{ kind: 'definition' as const, key: 'feat', payload: {} }],
    };
    const original = await buildCatalogRelease(options);
    const changed = await buildCatalogRelease({
      ...options,
      inputs: { ...inputs, [category]: { version: 2 } },
    });
    expect(changed.manifest.inputs[category]).not.toBe(
      original.manifest.inputs[category],
    );
    expect(changed.manifest.artifactFingerprint).not.toBe(
      original.manifest.artifactFingerprint,
    );
    expect(changed.manifest.outputFingerprint).toBe(
      original.manifest.outputFingerprint,
    );
    const withUnrelatedInput = {
      ...inputs,
      unrelatedApplication: 'new navbar',
    };
    expect(
      await buildCatalogRelease({
        ...options,
        inputs: withUnrelatedInput,
      }),
    ).toEqual(original);
  },
);

it('splits batches at row and UTF-8 byte limits and rejects one oversized record', async () => {
  const inputs = {
    upstream: [],
    remaps: [],
    curation: [],
    localData: [],
    parsers: [],
    sanitizers: [],
    ruleResources: [],
    legal: [],
    attribution: [],
  };
  const options = {
    releaseNumber: 1,
    compatibility: { schema: 's', calculation: 'c' },
    inputs,
  };
  const release = await buildCatalogRelease({
    ...options,
    rows: [
      { kind: 'report', key: 'a', payload: 'é'.repeat(150000) },
      { kind: 'report', key: 'b', payload: 'é'.repeat(150000) },
    ],
  });
  expect(release.batches.map((batch) => batch.length)).toEqual([1, 1]);
  await expect(
    buildCatalogRelease({
      ...options,
      rows: [{ kind: 'report', key: 'too-big', payload: 'é'.repeat(260000) }],
    }),
  ).rejects.toThrow('exceeds byte limit');
});

it('fills a batch to exactly the byte limit and starts the next one a byte later', async () => {
  const options = {
    releaseNumber: 1,
    compatibility: { schema: 's', calculation: 'c' },
    inputs: {
      upstream: [],
      remaps: [],
      curation: [],
      localData: [],
      parsers: [],
      sanitizers: [],
      ruleResources: [],
      legal: [],
      attribution: [],
    },
  };
  const row = (key: string, payload: string): ReleaseRow => ({
    kind: 'report',
    key,
    payload,
  });
  // Three rows and their two separating commas fill the batch exactly.
  const wide = 'é'.repeat(1000);
  const fill =
    MAX_RELEASE_BATCH_BYTES -
    releaseByteCount([row('a', wide), row('b', wide), row('c', '')]);
  const third = row('c', 'x'.repeat(fill));
  const exact = [row('a', wide), row('b', wide), third];
  expect(releaseByteCount(exact)).toBe(MAX_RELEASE_BATCH_BYTES);
  const fits = await buildCatalogRelease({
    ...options,
    rows: [...exact, row('d', '')],
  });
  expect(fits.batches.map((batch) => batch.length)).toEqual([3, 1]);
  expect(fits.manifest.batches.map(({ byteCount }) => byteCount)).toEqual(
    fits.batches.map((batch) => releaseByteCount(batch)),
  );
  expect(fits.manifest.batches[0]?.byteCount).toBe(MAX_RELEASE_BATCH_BYTES);
  const over = await buildCatalogRelease({
    ...options,
    rows: [row('a', wide), row('b', `${wide}x`), third],
  });
  expect(over.batches.map((batch) => batch.length)).toEqual([2, 1]);
  const rows = Array.from({ length: MAX_RELEASE_BATCH_ROWS + 1 }, (_, i) =>
    row(`r${String(i).padStart(3, '0')}`, ''),
  );
  const counted = await buildCatalogRelease({ ...options, rows });
  expect(counted.batches.map((batch) => batch.length)).toEqual([
    MAX_RELEASE_BATCH_ROWS,
    1,
  ]);
});

it('uses standard SHA-256, including multi-block and UTF-8 values', async () => {
  const { createHash } = await import('node:crypto');
  const { canonicalReleaseJson } =
    await import('../../src/lib/catalog/release-schema');
  for (const value of [
    '',
    'abc',
    'é'.repeat(500),
    { b: [1, true, null], a: 'text' },
  ]) {
    expect(await releaseFingerprint(value)).toBe(
      createHash('sha256').update(canonicalReleaseJson(value)).digest('hex'),
    );
  }
});

it('fingerprints the importer dependency graph and actual authored resources while excluding application modules', async () => {
  const { catalogImplementationInputs } =
    await import('../../scripts/catalog/release-inputs');
  const input = await catalogImplementationInputs();
  expect(input.parsers.files).toHaveProperty('scripts/catalog/map.ts');
  expect(input.parsers.files).toHaveProperty(
    'scripts/catalog/reviewed-item-ability-policies.json',
  );
  expect(input.parsers.files).toHaveProperty(
    'scripts/catalog/rules-journal-targets.json',
  );
  expect(
    Object.keys(input.parsers.files).some(
      (path) =>
        path.startsWith('src/app/') || path.startsWith('src/components/'),
    ),
  ).toBe(false);
  // #770: a release scope reads the launch inventory at run time, so neither
  // the committed manifest nor the inventory modules enter this fingerprint.
  expect(
    Object.keys(input.parsers.files).filter((path) =>
      /\/scopes\/|launch-inventory|release-scope/.test(path),
    ),
  ).toEqual([]);
  expect(input.ruleResources.representativeClassCatalog.definitions).toEqual(
    expect.arrayContaining([expect.objectContaining({ name: 'Fighter' })]),
  );
  expect(
    input.ruleResources.representativeArchetypeCatalog.definitions,
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ name: 'Archer' }),
      expect.objectContaining({ name: 'Scout' }),
    ]),
  );
  expect(
    input.ruleResources.representativeClassCatalog.featureSchedules.fighter,
  ).toHaveLength(26);
  expect(input.ruleResources.castingTables).toMatchObject({
    definitions: {
      version: 1,
      tables: {
        'prepared-full': {
          rows: expect.arrayContaining([
            {
              spellsPerDay: [
                3,
                1,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
              ],
            },
          ]),
        },
      },
      classes: { wizard: { ability: 'intelligence', record: 'book' } },
    },
  });
  expect(input.ruleResources.castingTables?.source).toContain(
    '"prepared-full"',
  );
});

it('reports authored resource changes without retiring still-present resources and retains removed resources', async () => {
  const { importCatalog } = await import('../../scripts/catalog/import');
  const { createCatalogRelease } =
    await import('../../scripts/catalog/release');
  const { legalResources } =
    await import('../../src/lib/catalog/legal-resources-data');
  const { readCommittedRegisterAdmission } =
    await import('../../scripts/catalog/register-admission');
  const artifact = await importCatalog({
    systemPath: 'tests/fixtures/catalog-release/pf1',
    contentPath: 'tests/fixtures/catalog-release/pf1-content',
    remaps: [],
    wholeCorpus: false,
  });
  const options = {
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
  };
  const authoredResources = [
    { key: 'builtin:casting-fixture', payload: { values: [1] } },
  ];
  const first = await createCatalogRelease({
    ...options,
    releaseNumber: 1,
    authoredResources,
  });
  const same = await createCatalogRelease({
    ...options,
    releaseNumber: 2,
    previous: first,
    authoredResources,
  });
  expect(
    same.batches
      .flat()
      .find((row) => row.key === 'resources:builtin:casting-fixture')?.payload,
  ).toMatchObject({ state: 'unchanged' });
  expect(
    same.batches
      .flat()
      .find((row) => row.key === 'retirement:builtin:casting-fixture'),
  ).toBeUndefined();
  const changed = await createCatalogRelease({
    ...options,
    releaseNumber: 3,
    previous: same,
    authoredResources: [
      { key: 'builtin:casting-fixture', payload: { values: [2] } },
    ],
  });
  expect(
    changed.batches
      .flat()
      .find((row) => row.key === 'resources:builtin:casting-fixture')?.payload,
  ).toMatchObject({ state: 'changed' });
  expect(
    changed.batches
      .flat()
      .find((row) => row.key === 'retirement:builtin:casting-fixture'),
  ).toBeUndefined();
  const removed = await createCatalogRelease({
    ...options,
    releaseNumber: 4,
    previous: changed,
  });
  expect(
    removed.batches
      .flat()
      .find((row) => row.key === 'retirement:builtin:casting-fixture')?.payload,
  ).toMatchObject({
    kind: 'resource',
    state: 'retired',
    lastUsableDefinition: { values: [2] },
  });
});

it('rejects one stable catalog identity shared by a definition and resource within or across batches', async () => {
  const inputs = {
    upstream: [],
    remaps: [],
    curation: [],
    localData: [],
    parsers: [],
    sanitizers: [],
    ruleResources: [],
    legal: [],
    attribution: [],
  };
  const options = {
    releaseNumber: 1,
    compatibility: { schema: 's', calculation: 'c' },
    inputs,
  };
  const definition: ReleaseRow = {
    kind: 'definition',
    key: 'shared-key',
    payload: {},
  };
  const resource: ReleaseRow = {
    kind: 'resource',
    key: 'shared-key',
    payload: {},
  };
  await expect(
    buildCatalogRelease({ ...options, rows: [definition, resource] }),
  ).rejects.toThrow('Duplicate release row');
  await expect(
    buildCatalogRelease({
      ...options,
      rows: [
        definition,
        ...Array.from(
          { length: 100 },
          (_, index): ReleaseRow => ({
            kind: 'definition',
            key: `other-${index}`,
            payload: {},
          }),
        ),
        resource,
      ],
    }),
  ).rejects.toThrow('Duplicate release row');
});

it('requires a new identity for accepted kind changes, including after an intervening retirement', async () => {
  const { importCatalog } = await import('../../scripts/catalog/import');
  const { createCatalogRelease } =
    await import('../../scripts/catalog/release');
  const { legalResources } =
    await import('../../src/lib/catalog/legal-resources-data');
  const artifact = await importCatalog({
    systemPath: 'tests/fixtures/catalog-release/pf1',
    contentPath: 'tests/fixtures/catalog-release/pf1-content',
    remaps: [],
    wholeCorpus: false,
  });
  const entry = artifact.catalog.entries[0]!;
  // The entry declares the book its synthetic assessment required.
  entry.sources = [{ book: 'BOOK' }];
  const registry = {
    BOOK: {
      title: 'Fixture',
      notice: 'Fixture notice',
      checkedAgainst: 'printed' as const,
      checkedOn: '2026-10-03',
      aliases: [],
      reviewStatus: 'reviewed' as const,
      provenance: ['Synthetic fixture'],
    },
  };
  const accepted = () => ({ registry });
  const options = {
    artifact,
    legalResources,
    inputValues: {
      remaps: [],
      curation: [],
      localData: [],
      parsers: 'p',
      sanitizers: 's',
      ruleResources: [],
    },
    compatibility: { schema: 's', calculation: 'c' },
  };
  const first = await createCatalogRelease({
    ...options,
    attribution: accepted(),
    releaseNumber: 1,
  });
  const retired = await createCatalogRelease({
    ...options,
    // Held on its book, which this register has no notice for: retired.
    attribution: { registry: {} },
    previous: first,
    releaseNumber: 2,
  });
  entry.detail = { kind: 'item', consumable: false, price: 0, weight: 0 };
  await expect(
    createCatalogRelease({
      ...options,
      attribution: accepted(),
      previous: first,
      releaseNumber: 2,
    }),
  ).rejects.toThrow('changed kind; use a new stable identity');
  await expect(
    createCatalogRelease({
      ...options,
      attribution: accepted(),
      previous: retired,
      releaseNumber: 3,
    }),
  ).rejects.toThrow('changed kind; use a new stable identity');
});

it('digests only the supplied UTF-8 byte view asynchronously', async () => {
  const { sha256 } = await import('../../src/lib/catalog/release-sha256');
  const bytes = new TextEncoder().encode('xabcx');
  await expect(sha256(bytes.subarray(1, 4))).resolves.toBe(
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
});

it('keeps a retained exception reported with its notice, carries it and the notice into a later release while its key is held, and clears it when the key is admitted again', async () => {
  const {
    createCatalogRelease,
    computeFingerprint,
    entry,
    original,
    options,
    row,
  } = await cleaveReleases();
  const first = await createCatalogRelease({
    ...options,
    attribution: original,
    releaseNumber: 1,
  });
  expect(row(first, entry.externalKey)).toMatchObject({ name: 'Cleave' });

  // Release 2: a Character's edited copy keeps the last usable body as a
  // reported retained exception.
  const use = {
    useId: 'vessa-cleave-copy',
    externalKey: entry.externalKey,
    name: 'Cleave (Ironfang drill)',
    characterId: 'vessa',
    definitionFingerprint: computeFingerprint(entry),
    admittedRelease: 1,
    requiredNotices: ['CRB'],
  };
  const exception = {
    useId: use.useId,
    externalKey: use.externalKey,
    definitionFingerprint: use.definitionFingerprint,
    reason: 'Attribution evidence revoked; the existing copy is kept.',
    requiredNotices: ['CRB'],
  };
  const second = await createCatalogRelease({
    ...options,
    attribution: {
      ...original,
      retainedUses: [use],
      retainedExceptions: [exception],
    },
    previous: first,
    releaseNumber: 2,
  });
  expect(row(second, entry.externalKey)).toBeUndefined();
  expect(row(second, 'holds')).toMatchObject({ retainedExceptions: 1 });

  // Release 3 declares no retained use, and its register has no reviewed CRB
  // notice, so Cleave is held: release 2's retained exception is carried,
  // and the notice stays published.
  const rollback = await createCatalogRelease({
    ...options,
    attribution: { registry: {} },
    previous: second,
    releaseNumber: 3,
  });
  expect(row(rollback, entry.externalKey)).toBeUndefined();
  expect(row(rollback, `retirement:${entry.externalKey}`)).toMatchObject({
    lastUsableDefinition: expect.objectContaining({ name: 'Cleave' }),
  });
  expect(row(rollback, `holds:retained:${use.useId}`)).toMatchObject({
    externalKey: entry.externalKey,
    reason: exception.reason,
  });
  expect(row(rollback, 'holds')).toMatchObject({ retainedExceptions: 1 });
  expect(row(rollback, 'permanentNoticeSuperset')).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: 'registry:CRB' })]),
  );

  // Release 4: the CRB notice is reviewed again, so Cleave is admitted under
  // its stable identity and the exception and the retirement row go.
  const restored = await createCatalogRelease({
    ...options,
    attribution: original,
    previous: rollback,
    releaseNumber: 4,
  });
  expect(row(restored, entry.externalKey)).toMatchObject({ name: 'Cleave' });
  expect(row(restored, `holds:retained:${use.useId}`)).toBeUndefined();
  expect(row(restored, `retirement:${entry.externalKey}`)).toBeUndefined();
  expect(row(restored, 'holds')).toMatchObject({ retainedExceptions: 0 });
});

it('keeps reporting a retained exception its inputs declare while a revised definition of its key is admitted, and clears it once they no longer declare it', async () => {
  const {
    createCatalogRelease,
    computeFingerprint,
    artifact,
    entry,
    original,
    options,
    row,
  } = await cleaveReleases();
  const first = await createCatalogRelease({
    ...options,
    attribution: original,
    releaseNumber: 1,
  });
  // A Character's copy of release 1's Cleave, declared with the inputs.
  const use = {
    useId: 'vessa-cleave-copy',
    externalKey: entry.externalKey,
    name: 'Cleave (Ironfang drill)',
    characterId: 'vessa',
    definitionFingerprint: computeFingerprint(entry),
    admittedRelease: 1,
    requiredNotices: ['CRB'],
  };
  const exception = {
    useId: use.useId,
    externalKey: use.externalKey,
    definitionFingerprint: use.definitionFingerprint,
    reason: 'The existing copy is kept.',
    requiredNotices: ['CRB'],
  };
  // Release 2 imports a revised Cleave on its declared book.
  const revised = structuredClone(artifact);
  const revisedCleave = revised.catalog.entries.find(
    ({ externalKey }) => externalKey === entry.externalKey,
  );
  if (!revisedCleave) throw new Error('Missing Cleave');
  revisedCleave.description = '<p>Revised Cleave.</p>';
  const declared = await createCatalogRelease({
    ...options,
    artifact: revised,
    attribution: {
      ...original,
      retainedUses: [use],
      retainedExceptions: [exception],
    },
    previous: first,
    releaseNumber: 2,
  });
  expect(row(declared, entry.externalKey)).toMatchObject({
    name: 'Cleave',
    description: '<p>Revised Cleave.</p>',
  });
  expect(row(declared, `holds:retained:${use.useId}`)).toMatchObject({
    externalKey: entry.externalKey,
    reason: 'The existing copy is kept.',
  });
  expect(row(declared, 'holds')).toMatchObject({ retainedExceptions: 1 });
  // Release 3's inputs no longer declare it: the admitted key carries
  // nothing.
  const undeclared = await createCatalogRelease({
    ...options,
    artifact: revised,
    attribution: original,
    previous: declared,
    releaseNumber: 3,
  });
  expect(row(undeclared, `holds:retained:${use.useId}`)).toBeUndefined();
  expect(row(undeclared, 'holds')).toMatchObject({ retainedExceptions: 0 });
});

it('admits Cleave again on its declared book in a release after the one that admitted it', async () => {
  const { createCatalogRelease, entry, original, options, row } =
    await cleaveReleases();
  const first = await createCatalogRelease({
    ...options,
    attribution: original,
    releaseNumber: 1,
  });
  const beforeRevocation = await createCatalogRelease({
    ...options,
    attribution: original,
    previous: first,
    releaseNumber: 2,
  });
  expect(row(beforeRevocation, entry.externalKey)).toMatchObject({
    name: 'Cleave',
  });
});

it('builds a release that admits a definition with a missing curation record, labelled unverified, beside the rest (#227 slice 4)', async () => {
  const { importCatalog } = await import('../../scripts/catalog/import');
  const { createCatalogRelease } =
    await import('../../scripts/catalog/release');
  const { reviewedCuration } =
    await import('../../scripts/catalog/reviewed-curation-data');
  const { legalResources } =
    await import('../../src/lib/catalog/legal-resources-data');
  const { readCommittedRegisterAdmission } =
    await import('../../scripts/catalog/register-admission');
  const { materializePinnedTree } = await import('./pinned-sources');
  const { readFile, writeFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { parse, stringify } = await import('yaml');
  // Core Rulebook pp. 117 and 122 (PZO1110), as pinned.
  const alertnessPath = 'packs/feats/alertness.Q1cY8r0Pvb66pMG0.yaml';
  const tree = await materializePinnedTree([
    `pf1/${alertnessPath}`,
    'pf1/packs/feats/dodge.JreaiTHdyWFNj3Tb.yaml',
  ]);
  try {
    const options = {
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
    };
    const inputs = {
      systemPath: tree.systemPath,
      contentPath: tree.contentPath,
      remaps: [],
      curation: reviewedCuration,
      wholeCorpus: false,
    };
    const definitions = (release: { batches: ReleaseRow[][] }) =>
      release.batches
        .flat()
        .filter((row) => row.kind === 'definition')
        .map((row) => row.key)
        .sort();
    const clean = await importCatalog(inputs);
    expect(clean.curation.passed).toBe(true);
    expect(
      definitions(await createCatalogRelease({ ...options, artifact: clean })),
    ).toEqual(['pf1/JreaiTHdyWFNj3Tb', 'pf1/Q1cY8r0Pvb66pMG0']);

    // An unrecorded context note on Alertness: no curation record covers it.
    const file = join(tree.systemPath, alertnessPath);
    const record = parse(await readFile(file, 'utf8'));
    record.system.contextNotes = [
      { target: 'skill.per', text: '+[[2]] on Perception to notice traps' },
    ];
    await writeFile(file, stringify(record));
    const artifact = await importCatalog(inputs);
    expect(artifact.curation.passed).toBe(false);
    expect(artifact.curation.missing).toEqual([
      expect.objectContaining({
        externalKey: 'pf1/Q1cY8r0Pvb66pMG0',
        kind: 'note',
      }),
    ]);
    const release = await createCatalogRelease({ ...options, artifact });
    expect(definitions(release)).toEqual([
      'pf1/JreaiTHdyWFNj3Tb',
      'pf1/Q1cY8r0Pvb66pMG0',
    ]);
    const rows = release.batches.flat();
    expect(
      rows.find((row) => row.key === 'holds:pf1/Q1cY8r0Pvb66pMG0'),
    ).toBeUndefined();
    const labelOf = (key: string) =>
      (
        rows.find((row) => row.kind === 'definition' && row.key === key)
          ?.payload as { verification?: unknown }
      ).verification;
    expect(labelOf('pf1/Q1cY8r0Pvb66pMG0')).toEqual({
      state: 'unverified',
      reasons: ['no verification projection', 'no curation record'],
    });
    expect(labelOf('pf1/JreaiTHdyWFNj3Tb')).toEqual({
      state: 'unverified',
      reasons: ['no verification projection'],
    });
    // The curation report lists the record and passes the release's gate, as
    // the Convex release validator requires.
    expect(rows.find((row) => row.key === 'curation')?.payload).toMatchObject({
      gatePassed: true,
      passed: true,
      summary: expect.objectContaining({ missing: 1 }),
    });
    expect(
      rows.find((row) => row.key === 'curation:missing:0')?.payload,
    ).toMatchObject({ externalKey: 'pf1/Q1cY8r0Pvb66pMG0' });
  } finally {
    await tree.dispose();
  }
});

it('refuses a retained use whose definition no earlier release published', async () => {
  const { createCatalogRelease, computeFingerprint, entry, original, options } =
    await cleaveReleases();
  const use = {
    useId: 'vessa-cleave-copy',
    externalKey: entry.externalKey,
    name: 'Cleave (Ironfang drill)',
    characterId: 'vessa',
    definitionFingerprint: computeFingerprint(entry),
    admittedRelease: 1,
    requiredNotices: ['CRB'],
  };
  await expect(
    createCatalogRelease({
      ...options,
      attribution: {
        ...original,
        retainedUses: [use],
        retainedExceptions: [
          {
            useId: use.useId,
            externalKey: use.externalKey,
            definitionFingerprint: use.definitionFingerprint,
            reason: 'Attribution evidence revoked; the existing copy is kept.',
            requiredNotices: ['CRB'],
          },
        ],
      },
      releaseNumber: 1,
    }),
  ).rejects.toThrow('Missing last usable retained definition: pf1/Cleave.');
});

it('refuses a base release whose holds report records revoked evidence or a #411 ledger entry, naming the keys', async () => {
  const { createCatalogRelease, original, options } = await cleaveReleases();
  const { releaseInputCategories } =
    await import('../../src/lib/catalog/release-schema');
  const first = await createCatalogRelease({
    ...options,
    attribution: original,
    releaseNumber: 1,
  });
  const withHolds = (
    holds: Record<string, unknown>,
    heldRows: ReleaseRow[] = [],
  ) =>
    buildCatalogRelease({
      releaseNumber: 1,
      compatibility: first.manifest.compatibility,
      inputs: Object.fromEntries(
        releaseInputCategories.map((category) => [category, null]),
      ) as Record<(typeof releaseInputCategories)[number], unknown>,
      rows: [
        ...first.batches.flat().map((row) =>
          row.kind === 'report' && row.key === 'holds'
            ? {
                ...row,
                payload: {
                  ...(row.payload as object),
                  ...holds,
                } as ReleaseRow['payload'],
              }
            : row,
        ),
        ...heldRows,
      ],
    });
  const ledger = await withHolds({
    revokedEvidence: ['comparison'],
    revocations: [{ externalKey: 'pf1/Cleave', evidence: ['comparison'] }],
  });
  await expect(
    createCatalogRelease({
      ...options,
      attribution: original,
      previous: ledger,
      releaseNumber: 2,
    }),
  ).rejects.toThrow(
    'The base release holds keys for revoked attribution evidence (#411): pf1/Cleave (comparison); revoked evidence: comparison. Attribution evidence is no longer read, so this build cannot keep them held.',
  );
  // A base from before the ledger: revoked evidence alone stops the build.
  const revokedOnly = await withHolds({
    revokedEvidence: ['comparison'],
    revocations: [],
  });
  await expect(
    createCatalogRelease({
      ...options,
      attribution: original,
      previous: revokedOnly,
      releaseNumber: 2,
    }),
  ).rejects.toThrow(
    'The base release holds keys for revoked attribution evidence (#411): none named; revoked evidence: comparison. Attribution evidence is no longer read, so this build cannot keep them held.',
  );
  // A ledger entry with no revoked evidence listed stops the build, naming
  // its key.
  const ledgerOnly = await withHolds({
    revokedEvidence: [],
    revocations: [{ externalKey: 'pf1/Dodge', evidence: ['dodge-review'] }],
  });
  await expect(
    createCatalogRelease({
      ...options,
      attribution: original,
      previous: ledgerOnly,
      releaseNumber: 2,
    }),
  ).rejects.toThrow(
    'The base release holds keys for revoked attribution evidence (#411): pf1/Dodge (dodge-review); revoked evidence: none. Attribution evidence is no longer read, so this build cannot keep them held.',
  );
  // Revoked evidence and no ledger entry, as a base from before the ledger
  // records it: the held row that names the evidence names its key.
  const revokedWithHeldRow = await withHolds(
    { revokedEvidence: ['comparison'], revocations: [] },
    [
      {
        kind: 'report',
        key: 'holds:pf1/Dodge',
        payload: { externalKey: 'pf1/Dodge', evidence: ['comparison'] },
      },
    ],
  );
  await expect(
    createCatalogRelease({
      ...options,
      attribution: original,
      previous: revokedWithHeldRow,
      releaseNumber: 2,
    }),
  ).rejects.toThrow(
    'The base release holds keys for revoked attribution evidence (#411): pf1/Dodge (comparison); revoked evidence: comparison. Attribution evidence is no longer read, so this build cannot keep them held.',
  );
  // The empty ledger every release since per-book licensing stores builds.
  await expect(
    createCatalogRelease({
      ...options,
      attribution: original,
      previous: first,
      releaseNumber: 2,
    }),
  ).resolves.toBeDefined();
});

describe('the verified/unverified label (#227 slice 4)', () => {
  const sourceBody = 'Source body mechanics';
  /** Cleave's released label, with Cleave's inventory row and projection. */
  async function cleaveLabel(
    projection: Parameters<typeof cleaveVerification>[0],
  ) {
    const { createCatalogRelease, entry, artifact, original, options, row } =
      await cleaveReleases();
    const release = await createCatalogRelease({
      ...options,
      attribution: original,
      artifact,
      releaseNumber: 1,
      verification: await cleaveVerification(projection),
    });
    return (row(release, entry.externalKey) as { verification?: unknown })
      .verification;
  }

  it('labels a definition verified when its structure is verified and no mechanism is outstanding', async () => {
    await expect(cleaveLabel({})).resolves.toEqual({ state: 'verified' });
  });

  it('labels a definition whose only outstanding mechanism is a recorded prose case verified (owner 2026-11-11 §3)', async () => {
    await expect(
      cleaveLabel({
        mechanisms: [{ name: sourceBody, status: 'outstanding' }],
        projected: {
          prose: [{ mechanism: sourceBody, category: 'attack-feat-text' }],
        },
      }),
    ).resolves.toEqual({ state: 'verified' });
  });

  it('labels a definition with an unproven mechanism unverified', async () => {
    await expect(
      cleaveLabel({
        mechanisms: [
          { name: sourceBody, status: 'outstanding' },
          { name: 'Reused grant', status: 'reused' },
        ],
      }),
    ).resolves.toEqual({
      state: 'unverified',
      reasons: ['unproven mechanism'],
    });
    // A mechanism the projection proves no longer counts.
    await expect(
      cleaveLabel({
        mechanisms: [{ name: sourceBody, status: 'outstanding' }],
        projected: { mechanisms: [sourceBody] },
      }),
    ).resolves.toEqual({ state: 'verified' });
  });

  it('labels a definition outside the launch inventory, or one whose structure or body the projection did not verify, unverified', async () => {
    await expect(cleaveLabel({ inInventory: false })).resolves.toEqual({
      state: 'unverified',
      reasons: ['outside the launch inventory'],
    });
    await expect(
      cleaveLabel({ projected: { verified: ['admission'], evidence: [] } }),
    ).resolves.toEqual({
      state: 'unverified',
      reasons: ['structure not verified'],
    });
    await expect(
      cleaveLabel({
        projected: { evidence: [`entry:sha256:${'0'.repeat(64)}`] },
      }),
    ).resolves.toEqual({
      state: 'unverified',
      reasons: ['definition differs from the verified one'],
    });
  });

  it('labels every definition unverified from a stale projection, or without one, never verified', async () => {
    const { statusVerification } = await import('../../scripts/mvp-status');
    const { launchVerificationSchema } =
      await import('../../scripts/catalog/launch-verification');
    const document = launchVerificationSchema.parse({
      version: 1,
      scopeVersion: 'campaign-mvp-v1',
      binding: {
        launchScopeIdentity: `sha256:${'1'.repeat(64)}`,
        calculationIdentity: `sha256:${'2'.repeat(64)}`,
        proofsSha256: '3'.repeat(64),
        gate: {
          extractionFingerprint: '4'.repeat(64),
          reviewedInputsFingerprint: '5'.repeat(64),
          legalResourcesFingerprint: '6'.repeat(64),
          upstream: [],
        },
        inputs: {},
        packages: {
          parsers: { dependencyVersions: {}, resolutionSha256: '9'.repeat(64) },
          imports: {},
        },
      },
      rows: [],
    });
    // The calculation identity moved since the projection was written.
    const status = await statusVerification(document, {
      scopeVersion: 'campaign-mvp-v1',
      launchScopeIdentity: document.binding.launchScopeIdentity,
      calculationIdentity: `sha256:${'8'.repeat(64)}`,
      proofsSha256: document.binding.proofsSha256,
      proofs: { registry: [], sha256Of: () => undefined },
      proseCases: [],
      sha256Of: () => Promise.resolve(undefined),
      packages: () => Promise.resolve(document.binding.packages),
    });
    expect(status.stale).toEqual(['the calculation identity changed']);
    // A stale projection gives its rows to nobody, even a verified row.
    await expect(cleaveLabel({ stale: status.stale })).resolves.toEqual({
      state: 'unverified',
      reasons: ['verification projection stale'],
    });
    const { createCatalogRelease, entry, artifact, original, options, row } =
      await cleaveReleases();
    const unlabelled = await createCatalogRelease({
      ...options,
      attribution: original,
      artifact,
      releaseNumber: 1,
    });
    expect(row(unlabelled, entry.externalKey)).toMatchObject({
      verification: {
        state: 'unverified',
        reasons: ['no verification projection'],
      },
    });
  });

  /**
   * The spec review's sequence (#227 slice 4 r1): Cleave released at
   * release 1, then retained from release 2 as a Character's copy keeps its
   * last usable body, each release built under
   * its own verification. Returns each release's Cleave body: the live
   * definition, else the retained one.
   */
  async function retainedCleave(
    verifications: readonly (ReleaseVerification | undefined)[],
  ) {
    const {
      createCatalogRelease,
      computeFingerprint,
      entry,
      original,
      options,
      row,
    } = await cleaveReleases();
    const use = {
      useId: 'vessa-cleave-copy',
      externalKey: entry.externalKey,
      name: 'Cleave (Ironfang drill)',
      characterId: 'vessa',
      definitionFingerprint: computeFingerprint(entry),
      admittedRelease: 1,
      requiredNotices: ['CRB'],
    };
    const held = {
      ...original,
      retainedUses: [use],
      retainedExceptions: [
        {
          useId: use.useId,
          externalKey: use.externalKey,
          definitionFingerprint: use.definitionFingerprint,
          reason: 'Attribution evidence revoked; the existing copy is kept.',
          requiredNotices: ['CRB'],
        },
      ],
    };
    const bodies: unknown[] = [];
    const retirements: unknown[] = [];
    let previous: Awaited<ReturnType<typeof createCatalogRelease>> | undefined;
    for (const [index, verification] of verifications.entries()) {
      previous = await createCatalogRelease({
        ...options,
        attribution: index === 0 ? original : held,
        previous,
        releaseNumber: index + 1,
        verification,
      });
      const retirement = row(previous, `retirement:${entry.externalKey}`);
      retirements.push(retirement);
      bodies.push(
        row(previous, entry.externalKey) ??
          (retirement as { lastUsableDefinition?: unknown } | undefined)
            ?.lastUsableDefinition,
      );
    }
    return { bodies, retirements, fingerprint: use.definitionFingerprint };
  }
  const labelled = (body: unknown, verification: unknown) => ({
    ...(body as object),
    verification,
  });

  it('relabels a retained definition released verified unverified when the projection is stale or absent at the next build, keeping its body and binding', async () => {
    const verified = await cleaveVerification();
    for (const [next, reasons] of [
      [
        await cleaveVerification({
          stale: ['the calculation identity changed'],
        }),
        ['verification projection stale'],
      ],
      [undefined, ['no verification projection']],
    ] as const) {
      const {
        bodies: [released, retained],
        retirements: [, retirement],
        fingerprint,
      } = await retainedCleave([verified, next]);
      expect(released).toMatchObject({ verification: { state: 'verified' } });
      // Only the label changes: the body and its retained binding stay.
      expect(retained).toEqual(
        labelled(released, { state: 'unverified', reasons }),
      );
      expect(retirement).toMatchObject({ definitionFingerprint: fingerprint });
    }
  });

  it('relabels a retained definition released unverified verified once the projection proves it, at every later build', async () => {
    const stale = await cleaveVerification({
      stale: ['the calculation identity changed'],
    });
    const {
      bodies: [released, proven, staleAgain],
      retirements,
      fingerprint,
    } = await retainedCleave([stale, await cleaveVerification(), stale]);
    expect(released).toMatchObject({
      verification: {
        state: 'unverified',
        reasons: ['verification projection stale'],
      },
    });
    expect(proven).toEqual(labelled(released, { state: 'verified' }));
    // Release 3 relabels the body release 2 retained.
    expect(staleAgain).toEqual(released);
    for (const retirement of retirements.slice(1))
      expect(retirement).toMatchObject({ definitionFingerprint: fingerprint });
  });

  it('labels a retained definition the import no longer carries unverified, since the build cannot compare it with the verified entry', async () => {
    const { createCatalogRelease, entry, artifact, original, options, row } =
      await cleaveReleases();
    const verification = await cleaveVerification();
    const released = await createCatalogRelease({
      ...options,
      attribution: original,
      releaseNumber: 1,
      verification,
    });
    const body = row(released, entry.externalKey);
    expect(body).toMatchObject({ verification: { state: 'verified' } });
    const dropped = await createCatalogRelease({
      ...options,
      artifact: {
        ...artifact,
        catalog: { ...artifact.catalog, entries: [] },
        comparison: { ...artifact.comparison, records: [] },
      },
      attribution: original,
      previous: released,
      releaseNumber: 2,
      verification,
    });
    expect(row(dropped, `retirement:${entry.externalKey}`)).toMatchObject({
      state: 'retired',
      lastUsableDefinition: labelled(body, {
        state: 'unverified',
        reasons: ['retained without its imported entry'],
      }),
    });
  });
});

describe('the label of an admitted imported resource (release-resource-labels)', () => {
  /** Share Spells (CRB p. 83, the pinned pf1 record), imported as a companion feature resource. */
  const shareSpells = {
    externalKey: 'pf1/B4tsrPOAtyEOmwAr',
    upstreamKey: 'pf1/B4tsrPOAtyEOmwAr',
    pack: 'companion-features',
    name: 'Share Spells',
    description:
      '<p>The master may cast a spell with a target of "You" on his familiar (as a touch spell) instead of on himself. The master may cast spells on his familiar even if the spells do not normally affect creatures of the familiar\u2019s type (magical beast).</p>',
    detail: {
      kind: 'companionFeature' as const,
      tag: '',
      associations: ['Familiar'],
    },
    sources: [{ book: 'CRB', pages: '83' }],
    modifiers: [],
    unsupported: [],
  };
  const castingTables = {
    key: 'builtin:casting-tables',
    payload: { definitions: { tables: {} } },
  };
  const sha256 = (entry: object) =>
    createHash('sha256').update(JSON.stringify(entry)).digest('hex');

  /**
   * Cleave (a definition) and Share Spells (a resource) in one import, each
   * with an admitted inventory record; `curation` overrides the import's.
   */
  async function prepareReleaseInputs(
    curation: { unreviewed?: string[] } = {},
  ) {
    const base = await cleaveReleases();
    const { artifact } = base;
    return {
      ...base,
      artifact: {
        ...artifact,
        curation: { ...artifact.curation, ...curation },
        catalog: { ...artifact.catalog, resources: [shareSpells] },
        comparison: {
          ...artifact.comparison,
          records: [
            ...artifact.comparison.records,
            {
              repo: 'pf1' as const,
              pack: 'companion-features',
              path: 'packs/companion-features/share-spells.B4tsrPOAtyEOmwAr.yaml',
              externalKey: shareSpells.upstreamKey,
              name: shareSpells.name,
              status: 'admitted' as const,
              reason: 'In scope',
            },
          ],
        },
      },
    };
  }

  /**
   * A verification that puts Cleave and Share Spells in the same state: each
   * an inventory row whose structure and imported entry the projection
   * verified, with `mechanisms` outstanding, read as current unless `stale`
   * names why not.
   */
  async function bothVerification({
    mechanisms = [],
    stale = [],
  }: {
    mechanisms?: { name: string; status: string }[];
    stale?: string[];
  } = {}) {
    const { releaseVerificationOf } =
      await import('../../scripts/catalog/release-verification');
    const subjects = [cleaveImport().entry, shareSpells];
    return releaseVerificationOf({
      inventory: subjects.map(({ externalKey }) => ({
        key: externalKey,
        catalogKey: externalKey,
        mechanisms,
      })),
      status: {
        rows: subjects.map((entry) => ({
          key: entry.externalKey,
          verified: ['admission', 'structure'],
          mechanisms: [],
          prose: [],
          evidence: [`entry:sha256:${sha256(entry)}`],
        })),
        stale,
      },
    });
  }

  /**
   * Builds release 1 from those inputs with the casting tables: returns
   * Cleave's and Share Spells's labels and the release.
   */
  async function buildRelease(
    verification: ReleaseVerification | undefined,
    curation?: { unreviewed?: string[] },
  ) {
    const { createCatalogRelease, artifact, original, options, row } =
      await prepareReleaseInputs(curation);
    const release = await createCatalogRelease({
      ...options,
      attribution: original,
      artifact,
      releaseNumber: 1,
      verification,
      authoredResources: [castingTables],
    });
    const kindOf = (key: string) =>
      release.batches.flat().find((candidate) => candidate.key === key)?.kind;
    expect([kindOf('pf1/Cleave'), kindOf(shareSpells.externalKey)]).toEqual([
      'definition',
      'resource',
    ]);
    const labelOf = (key: string) =>
      (row(release, key) as { verification?: unknown }).verification;
    return {
      definition: labelOf('pf1/Cleave'),
      resource: labelOf(shareSpells.externalKey),
      release,
      row,
    };
  }

  it('labels an admitted imported resource as it labels a definition in the same verification state: verified, unproven, without a projection or from a stale one', async () => {
    for (const [verification, label] of [
      [await bothVerification(), { state: 'verified' }],
      [
        await bothVerification({
          mechanisms: [
            {
              name: 'Feature/option grants and conditions',
              status: 'outstanding',
            },
          ],
        }),
        { state: 'unverified', reasons: ['unproven mechanism'] },
      ],
      [
        undefined,
        { state: 'unverified', reasons: ['no verification projection'] },
      ],
      [
        await bothVerification({
          stale: ['the calculation identity changed'],
        }),
        { state: 'unverified', reasons: ['verification projection stale'] },
      ],
    ] as const) {
      const { definition, resource } = await buildRelease(verification);
      expect({ definition, resource }).toEqual({
        definition: label,
        resource: label,
      });
    }
  });

  it("labels an admitted imported resource with the gate's curation gap, as a definition, and reports the labelled body's fingerprint", async () => {
    const { definition, resource, release, row } = await buildRelease(
      await bothVerification(),
      { unreviewed: ['pf1/Cleave', shareSpells.externalKey] },
    );
    const label = {
      state: 'unverified',
      reasons: ['curation record not reviewed'],
    };
    expect({ definition, resource }).toEqual({
      definition: label,
      resource: label,
    });
    expect(row(release, `resources:${shareSpells.externalKey}`)).toEqual({
      externalKey: shareSpells.externalKey,
      state: 'added',
      fingerprint: await releaseFingerprint({
        ...shareSpells,
        verification: label,
      }),
    });
  });

  it('releases a built-in resource without a label, and retains it without one', async () => {
    const { release, row } = await buildRelease(await bothVerification());
    expect(row(release, castingTables.key)).toEqual(castingTables.payload);
    const { createCatalogRelease, artifact, original, options } =
      await prepareReleaseInputs();
    const retired = await createCatalogRelease({
      ...options,
      attribution: original,
      artifact,
      previous: release,
      releaseNumber: 2,
      verification: await bothVerification(),
    });
    expect(row(retired, `retirement:${castingTables.key}`)).toEqual({
      externalKey: castingTables.key,
      kind: 'resource',
      state: 'retired',
      lastUsableDefinition: castingTables.payload,
      definitionFingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
  });

  it('relabels a retained imported resource by the rule of a retained definition: one the import no longer carries is unverified', async () => {
    const verification = await bothVerification();
    const { release, row } = await buildRelease(verification);
    expect(row(release, shareSpells.externalKey)).toEqual({
      ...shareSpells,
      verification: { state: 'verified' },
    });
    const { createCatalogRelease, artifact, original, options } =
      await prepareReleaseInputs();
    const dropped = await createCatalogRelease({
      ...options,
      attribution: original,
      artifact: {
        ...artifact,
        catalog: { ...artifact.catalog, resources: [] },
        comparison: {
          ...artifact.comparison,
          records: artifact.comparison.records.filter(
            ({ externalKey }) => externalKey !== shareSpells.upstreamKey,
          ),
        },
      },
      previous: release,
      releaseNumber: 2,
      verification,
      authoredResources: [castingTables],
    });
    expect(row(dropped, `retirement:${shareSpells.externalKey}`)).toEqual({
      externalKey: shareSpells.externalKey,
      kind: 'resource',
      state: 'retired',
      lastUsableDefinition: {
        ...shareSpells,
        verification: {
          state: 'unverified',
          reasons: ['retained without its imported entry'],
        },
      },
      definitionFingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
  });
});
