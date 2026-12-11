// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseLaunchInventory } from '../../scripts/catalog/launch-inventory-document';
import type { LaunchManifest } from '../../scripts/catalog/launch-inventory-schema';
import { runCatalogReleaseOperator } from '../../scripts/catalog/release-operator';
import type { PartyScopeReport } from '../../scripts/catalog/party/party-release-scope';
import {
  decodePartyScope,
  partyScopeBytes,
} from '../../scripts/catalog/party/party-scope';
import type { ReleaseScopeReport } from '../../scripts/catalog/release-scope';
import {
  validateCatalogReleaseArtifact,
  type ReleaseRow,
} from '../../src/lib/catalog/release-schema';
import { materializePinnedTree } from './pinned-sources';
import {
  exploiter,
  findOutcome,
  magicalLineage,
  pinnedFile,
  race,
  reducedManifest as reduce,
} from './release-scope-fixtures';

// Each scoped build inspects its manifest: a few seconds even when reduced.
const slow = 120_000;
// The rule-value records the record step checked, in the overlay's order:
// stats-d1's three dice records (run t3-review-39c11ce7…), stats-dr's
// two damage reduction records (run t3-review-2201b12a…), stats-d3's nine
// per-day records (run t3-review-b9b39010…), maxima-promote-1's two, the
// Magus's Arcane Pool and Extra Arcane Pool (run t3-review-ecd7ad0e…), and
// reward-terms-1's two, Bardic Performance and Extra Performance (run
// t3-review-15c1fdab…), and domain-power-reward-terms' four, Fire Bolt,
// Rebuke Death, Touch of Glory and Restorative Touch (run t3-review-76b8733d…).
// This tree lacks their entries and isn't verified as the whole pinned
// corpus, so each Foundry one gives a scoped build here one
// rule-value-not-established finding (the launch scope's with an empty path);
// the checked Mad Dog record gives none, since these builds emit no PCGen and
// so omit its entry. Since pbl-drafted-applies a drafted record applies
// through the same checks, so stats-d3's drafted per-day records on Foundry
// entries give one too (Lay on Hands and Channel Energy twice: a checked dice
// record and a drafted per-day one); the Bladebound's is omitted, and since
// held-five-formulas the four Foundry records the boundary held, drafted,
// give one each and the Mad Dog's Rage is omitted. party-once-a-day's
// drafted records on Foundry entries (the Pitborn's Shatter, Suicidal and
// Divine Bond) give one each; its Bonded Holy Symbol, a PCGen entry, is
// omitted. party-situation-records' drafted Daylight record (the Aasimar's)
// gives one. In record order.
const checkedRuleValueKeys = [
  'pf1-content/LVToSTaVYtVk7Sa3',
  'pf1-content/TNbX1iRPplCIvhdO',
  'pf1-content/vSu5qB6TTcJiGeOS',
  'pf1/0BFuaPpChxXneJwF',
  'pf1/2TsDfK0SKC8IGVx4',
  'pf1/2ausI8g6SsmbOpgF',
  'pf1/3lfNiysSNv1ahV4F',
  'pf1/5op6M5xchCJNsYRt',
  'pf1/6yGoL82RidBHmXPb',
  'pf1/7BfYNNkYjjBevun8',
  'pf1/7gHiZBNHjwefbBLI',
  'pf1/8iWGEKKdoKTHsDy5',
  'pf1/Aj7SwIo94HfcpR9R',
  'pf1/CW99G919xJkrIWAu',
  'pf1/Jw6BEoNMBxfSN4cu',
  'pf1/MpvhQz62qw68D2pd',
  'pf1/PDiHqRkoHr3AeTUv',
  'pf1/PGTjF7uoFx7wP1WO',
  'pf1/RDgJ7awoKBhacWsu',
  'pf1/RENIeTVjWB7Mq6Mw',
  'pf1/S9lYCsz7oA7v3GzR',
  'pf1/V57hEfKt1MroRI91',
  'pf1/WNi2SBF6Z2zhBMCl',
  'pf1/WSqWT9ZIshtC5vlV',
  'pf1/WhE4j0Jc82npdMCP',
  'pf1/WhE4j0Jc82npdMCP',
  'pf1/YKyAQ2o5Yzox79B8',
  'pf1/ZfCUTi1MiLgR4T7I',
  'pf1/caNEmbCtoHA7NYtZ',
  'pf1/kXXz1lO4i7CibHJ9',
  'pf1/kXXz1lO4i7CibHJ9',
  'pf1/mpe3JHJMINddqLWr',
  'pf1/msQWK7TW7mufzf8l',
  'pf1/n4SWyKVcdmZK4t7d',
  'pf1/oP4Srsuk0dF2Zf9F',
  'pf1/pgRX4VpFemwv9R0E',
  'pf1/qI4IouTn4uvDPSXv',
  'pf1/tHObxrPeyhimmz9V',
  'pf1/yotHT522pQoKDhID',
  'pf1/z4NJaCcj9VZpBv7d',
];
const ruleValueNotEstablished = (key: string) => ({
  code: 'rule-value-not-established',
  key,
  reason: `The rule-value record for ${key} names no entry of these inputs, which are not verified as the whole pinned corpus, so whether the entry exists is not established; only a build from verified inputs can qualify.`,
});
const committed = parseLaunchInventory(
  JSON.parse(
    await readFile(
      new URL(
        '../../scripts/catalog/scopes/campaign-mvp-v1.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ),
);

function reducedManifest(
  roots: string[],
  extra?: Parameters<typeof reduce>[2],
) {
  return reduce(committed, roots, extra);
}

describe('a scoped build', () => {
  const temporary: string[] = [];
  let tree: Awaited<ReturnType<typeof materializePinnedTree>>;
  let root: string;
  let attribution: string;
  const baseRoots = [
    race.human,
    race.halfOrc,
    race.dwarf,
    magicalLineage,
    exploiter,
  ];
  // A real requirement row the Human root reaches in the committed manifest.
  const humanRequirement = committed.edges.find(
    ({ from, to, kind }) =>
      from === race.human &&
      kind !== 'citation' &&
      /^(?:rule|notice)\//.test(to),
  )!;
  const humanRule = committed.rows.find(
    ({ key }) => key === humanRequirement.to,
  )!;

  async function manifestFile(name: string, manifest: LaunchManifest) {
    const path = join(root, `${name}.json`);
    await writeFile(path, JSON.stringify(manifest));
    return path;
  }
  function buildArgs(
    artifact: string,
    manifest: string,
    extra: string[] = [],
    number = '1',
  ) {
    return [
      'build',
      '--number',
      number,
      '--schema',
      'character-sheet-v1',
      '--calculation',
      'facts-v1',
      '--system',
      tree.systemPath,
      '--content',
      tree.contentPath,
      '--artifact',
      artifact,
      '--allow-unverified-checkouts',
      '--attribution',
      attribution,
      '--scope',
      'campaign-mvp-v1',
      '--scope-manifest',
      manifest,
      ...extra,
    ];
  }
  async function build(args: string[]) {
    const error = await runCatalogReleaseOperator({ args }).then(
      () => undefined,
      (failure: unknown) => failure,
    );
    return error instanceof Error ? error.message : String(error);
  }
  async function readReport(artifact: string) {
    return JSON.parse(
      await readFile(artifact.replace(/\.json$/, '.scope.json'), 'utf8'),
    ) as ReleaseScopeReport & {
      release: { artifactFingerprint?: string; refused?: string };
    };
  }
  function chunkIndex(row: ReleaseRow) {
    return Number(row.key.slice('content:scope:'.length));
  }
  function rows(artifact: { batches: ReleaseRow[][] }) {
    return artifact.batches.flat();
  }

  beforeAll(async () => {
    tree = await materializePinnedTree(
      [race.human, race.halfOrc, race.dwarf, magicalLineage].map(
        (key) => pinnedFile[key]!,
      ),
    );
    root = await mkdtemp(join(tmpdir(), 'release-scope-'));
    temporary.push(root);
    // No assessments and no reviewed notice: every candidate is held (#227
    // admits a declared book only on a reviewed Registry notice).
    attribution = join(root, 'attribution.json');
    await writeFile(
      attribution,
      JSON.stringify({ assessments: [], evidence: {}, registry: {} }),
    );
  });
  afterAll(async () => {
    await tree.dispose();
    await Promise.all(
      temporary.map((path) => rm(path, { recursive: true, force: true })),
    );
  });

  it('binds scope and closure into a deterministic artifact and an always-written report', async () => {
    const plain = await manifestFile('plain', reducedManifest(baseRoots));
    const first = join(root, 'a/release.json');
    const second = join(root, 'b/release.json');
    for (const artifact of [first, second])
      expect(await build(buildArgs(artifact, plain))).toContain(
        'Scoped qualification FAILED',
      );
    const bytes = await readFile(first, 'utf8');
    expect(await readFile(second, 'utf8')).toBe(bytes);
    expect(await readReport(second)).toEqual(await readReport(first));
    const artifact = await validateCatalogReleaseArtifact(JSON.parse(bytes));
    const report = await readReport(first);
    // The scope's record coverage beside the corpus's (G1): this tree holds
    // only the scope's files, so both are complete.
    expect(report.release).toEqual({
      artifactFingerprint: artifact.manifest.artifactFingerprint,
      coverageComplete: true,
      corpus: { coverageComplete: true, unassigned: 0 },
    });
    expect(report.qualification.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'drift' }),
        expect.objectContaining({ code: 'inventory-incomplete' }),
      ]),
    );
    const summary = rows(artifact).find(
      (row) => row.kind === 'report' && row.key === 'content:scope',
    )?.payload;
    expect(summary).toEqual({
      binding: report.binding,
      qualification: report.qualification,
    });
    expect(
      rows(artifact)
        .filter((row) => row.key.startsWith('content:scope:'))
        .sort((a, b) => chunkIndex(a) - chunkIndex(b))
        .flatMap((row) => row.payload as unknown[]),
    ).toEqual(report.rows);
    expect(findOutcome(report, exploiter)).toMatchObject({
      outcome: 'held',
      cause: 'no-candidate',
    });
    expect(findOutcome(report, race.human)).toMatchObject({
      outcome: 'held',
      cause: 'held',
      gate: 'held',
    });
    expect(
      findOutcome(report, `local/race-ability-scores/${race.dwarf}`),
    ).toMatchObject({ outcome: 'held', gate: 'held' });

    // The scope is an input: the same import with no scope binds differently.
    const unscopedPath = join(root, 'unscoped/release.json');
    await runCatalogReleaseOperator({
      args: buildArgs(unscopedPath, plain).slice(0, -4),
    });
    const unscoped = await validateCatalogReleaseArtifact(
      JSON.parse(await readFile(unscopedPath, 'utf8')),
    );
    expect(unscoped.manifest.inputs.upstream).toBe(
      artifact.manifest.inputs.upstream,
    );
    expect(unscoped.manifest.inputs.localData).not.toBe(
      artifact.manifest.inputs.localData,
    );
    expect(
      rows(unscoped).some((row) => row.key.startsWith('content:scope')),
    ).toBe(false);

    // A changed closure (one more reached requirement) or root set rebinds.
    const wider = await manifestFile(
      'wider',
      reducedManifest(baseRoots, {
        rows: [humanRule],
        edges: [humanRequirement],
      }),
    );
    const fewer = await manifestFile(
      'fewer',
      reducedManifest(baseRoots.filter((key) => key !== exploiter)),
    );
    const fingerprints = [];
    for (const [name, manifest] of [
      ['wider', wider],
      ['fewer', fewer],
    ] as const) {
      const path = join(root, `${name}/release.json`);
      await build(buildArgs(path, manifest));
      const changed = await validateCatalogReleaseArtifact(
        JSON.parse(await readFile(path, 'utf8')),
      );
      expect(changed.manifest.inputs.upstream).toBe(
        artifact.manifest.inputs.upstream,
      );
      fingerprints.push(changed.manifest.artifactFingerprint);
    }
    expect(
      new Set([artifact.manifest.artifactFingerprint, ...fingerprints]).size,
    ).toBe(3);
    expect(
      findOutcome(
        await readReport(join(root, 'wider/release.json')),
        humanRule.key,
      ),
    ).toMatchObject({
      outcome: 'held',
      cause: 'requirement',
      path: [race.human, humanRule.key],
    });
  }, 150_000);

  it(
    'refuses a reused release number and a different scope identity against --previous',
    async () => {
      const plain = await manifestFile('previous', reducedManifest(baseRoots));
      const previous = join(root, 'p1/release.json');
      await build(buildArgs(previous, plain));
      expect(
        await build(
          buildArgs(join(root, 'p1-again/release.json'), plain, [
            '--previous',
            previous,
          ]),
        ),
      ).toContain('Release number must increase');
      const wider = await manifestFile(
        'previous-wider',
        reducedManifest(baseRoots, {
          rows: [humanRule],
          edges: [humanRequirement],
        }),
      );
      const next = join(root, 'p2/release.json');
      await build(buildArgs(next, wider, ['--previous', previous], '2'));
      expect((await readReport(next)).qualification.findings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: 'previous-drift' }),
        ]),
      );
      const same = join(root, 'p2-same/release.json');
      await build(buildArgs(same, plain, ['--previous', previous], '2'));
      expect(
        (await readReport(same)).qualification.findings.map(({ code }) => code),
      ).not.toContain('previous-drift');
    },
    slow,
  );

  it(
    'writes the report but no artifact when the existing gates fail',
    async () => {
      const races = Object.values(race);
      const manifest = await manifestFile('races', reducedManifest(races));
      const artifact = join(root, 'races/release.json');
      const racesTree = await materializePinnedTree(
        races.map((key) => pinnedFile[key]!),
      );
      const args = buildArgs(artifact, manifest);
      args[args.indexOf(tree.systemPath)] = racesTree.systemPath;
      args[args.indexOf(tree.contentPath)] = racesTree.contentPath;
      const message = await build(args).finally(() => racesTree.dispose());
      expect(message).toContain('Scoped qualification FAILED');
      expect(message).toContain('gates failed');
      await expect(readFile(artifact, 'utf8')).rejects.toThrow('ENOENT');
      const report = await readReport(artifact);
      expect(report.release).toMatchObject({
        refused: expect.stringContaining('Catalog Release gates failed'),
        gateFailures: 5,
        curationPassed: true,
        coverageComplete: true,
      });
      expect(findOutcome(report, race.halfling)).toMatchObject({
        outcome: 'held',
        cause: 'failed',
        gate: 'failed',
        reason: expect.stringContaining('unresolved imported reference'),
      });
      const local = report.rows.filter(({ key }) => key.startsWith('local/'));
      expect(local.map(({ key }) => key).sort()).toEqual(
        [race.dwarf, race.elf, race.gnome, race.halfling, race.tiefling]
          .map((key) => `local/race-ability-scores/${key}`)
          .sort(),
      );
      expect(local.every(({ outcome }) => outcome === 'held')).toBe(true);
      expect(report.qualification.counts).toMatchObject({
        required: 13,
        included: 0,
        held: 13,
      });
    },
    slow,
  );

  it('refuses a mistyped built-in rule resource before holding anything, scoped or not', async () => {
    // An authoring error, not a hold: the build would emit the supplied
    // resource again whatever it holds, and no release ever accepts it.
    const resources = join(root, 'mistyped-resources.json');
    await writeFile(
      resources,
      JSON.stringify([
        { key: 'builtin:casting-table', payload: { tables: [] } },
      ]),
    );
    const refusal =
      'Rule resource builtin:casting-table is no built-in resource; a supplied rule resource must be one of builtin:casting-tables, builtin:representative-class-catalog, builtin:representative-race-catalog, builtin:representative-archetype-catalog, builtin:representative-selection-catalog, builtin:representative-spellcasting-catalog.';
    const plain = await manifestFile('mistyped', reducedManifest(baseRoots));
    const artifact = join(root, 'mistyped/release.json');
    const message = await build(
      buildArgs(artifact, plain, ['--rule-resources', resources]),
    );
    expect(message).toContain('Scoped qualification FAILED');
    // The message quotes the first 300 characters; the report all of it.
    expect(message).toContain(
      'Release inputs refused: Rule resource builtin:casting-table is no built-in resource',
    );
    await expect(readFile(artifact, 'utf8')).rejects.toThrow('ENOENT');
    expect((await readReport(artifact)).release).toEqual({
      refused: refusal,
    });
    const unscoped = join(root, 'mistyped-unscoped/release.json');
    await expect(
      runCatalogReleaseOperator({
        args: [
          ...buildArgs(unscoped, plain).slice(0, -4),
          '--rule-resources',
          resources,
        ],
      }),
    ).rejects.toThrow(refusal);
    await expect(readFile(unscoped, 'utf8')).rejects.toThrow('ENOENT');
  }, 60_000);

  it(
    'fails the scope on a drafted or checked rule-value record whose entry these unverified inputs lack, one finding per such record, the committed ones too; a held record gives none (stats-d1 fix r2; pbl-drafted-applies)',
    async () => {
      const committedCuration = JSON.parse(
        await readFile('scripts/catalog/reviewed-curation.json', 'utf8'),
      ) as { ruleValues: Record<string, unknown>[] };
      // pbl-drafted-applies: a drafted record gives a finding as a checked
      // one does, so the test holds Lay on Hands' two records in memory.
      const held = 'pf1/WhE4j0Jc82npdMCP';
      const curation = join(root, 'rule-value-typo-curation.json');
      await writeFile(
        curation,
        JSON.stringify({
          ...committedCuration,
          ruleValues: [
            ...committedCuration.ruleValues.map((record) => {
              if (record.externalKey !== held) return record;
              const {
                reviewedBy: _by,
                reviewedOn: _on,
                receipt: _receipt,
                heldReason: _reason,
                ...rest
              } = record;
              return {
                ...rest,
                status: 'held',
                heldReason: 'Held in memory (release-scope-build.test.ts).',
              };
            }),
            {
              externalKey: 'pf1/typo',
              descriptionSha256: '0'.repeat(64),
              outputs: [
                {
                  kind: 'ruleValue',
                  ruleValue: { kind: 'dice', die: 6, amount: 1 },
                },
              ],
              rationale: 'A test record naming no entry.',
              status: 'checked',
              reviewedBy: 'Test fixture',
              reviewedOn: '2026-11-17',
              receipt: `t3-review-${'0'.repeat(64)}`,
            },
          ],
        }),
      );
      const manifest = await manifestFile(
        'rule-value-typo',
        reducedManifest([race.human]),
      );
      const artifactPath = join(root, 'rule-value-typo/release.json');
      expect(
        await build(
          buildArgs(artifactPath, manifest, ['--curation', curation]),
        ),
      ).toContain('Scoped qualification FAILED');
      const report = await readReport(artifactPath);
      expect(
        report.qualification.findings.filter(
          ({ code }) => code === 'rule-value-not-established',
        ),
      ).toEqual(
        [...checkedRuleValueKeys.filter((key) => key !== held), 'pf1/typo'].map(
          (key) => ({
            ...ruleValueNotEstablished(key),
            path: [],
          }),
        ),
      );
      const artifact = await validateCatalogReleaseArtifact(
        JSON.parse(await readFile(artifactPath, 'utf8')),
      );
      expect(
        rows(artifact).find(
          (row) => row.kind === 'report' && row.key === 'content:scope',
        )?.payload,
      ).toEqual({
        binding: report.binding,
        qualification: report.qualification,
      });
    },
    slow,
  );

  it(
    'refuses scope options without a scope, an unknown version and a malformed manifest',
    async () => {
      const malformed = join(root, 'malformed.json');
      await writeFile(
        malformed,
        JSON.stringify({ scopeVersion: 'campaign-mvp-v1' }),
      );
      const args = buildArgs(join(root, 'malformed/release.json'), malformed);
      const at = args.indexOf('--scope');
      expect(
        await build([...args.slice(0, at), ...args.slice(at + 2)]),
      ).toContain('--scope-manifest requires --scope');
      const unknown = [...args];
      unknown[at + 1] = 'campaign-mvp-v2';
      expect(await build(unknown)).toContain('Unknown release scope');
      expect(await build(args)).not.toContain('Scoped qualification');
      await expect(
        readFile(join(root, 'malformed/release.scope.json'), 'utf8'),
      ).rejects.toThrow('ENOENT');
    },
    slow,
  );

  it(
    'never loads the reviewed attribution data, with or without --attribution',
    async () => {
      // Per-book licensing (pbl-register-only): a build without --attribution
      // reads the committed notice register only. Unscoped, so the import
      // error isn't recorded as a refused scope input.
      const args = buildArgs(join(root, 'lazy/release.json'), '').slice(0, -4);
      const at = args.indexOf('--attribution');
      expect(
        await build([...args.slice(0, at), ...args.slice(at + 2)]),
      ).not.toContain('The reviewed attribution data was loaded.');
    },
    slow,
  );

  it(
    'writes the scope report when the release inputs are refused',
    async () => {
      // The committed scope against a checkout holding four of its roots.
      const artifact = join(root, 'incomplete/release.json');
      const args = buildArgs(artifact, '');
      const at = args.indexOf('--scope-manifest');
      const message = await build([
        ...args.slice(0, at),
        ...args.slice(at + 2),
      ]);
      expect(message).toContain('Scoped qualification FAILED');
      expect(message).toContain('Unknown candidate key');
      await expect(readFile(artifact, 'utf8')).rejects.toThrow('ENOENT');
      const report = await readReport(artifact);
      expect(report.binding.roots).toHaveLength(31);
      expect(report.release).toMatchObject({
        refused: expect.stringContaining('Unknown candidate key'),
      });
      for (const key of report.binding.roots)
        expect(findOutcome(report, key)).toMatchObject({
          outcome: 'held',
          path: [key],
        });
      expect(findOutcome(report, race.halfling)).toMatchObject({
        cause: 'failed',
        reason: expect.stringContaining('Unknown candidate key'),
      });
      // 16,737 since #615 wave D: held Mercy requires PZO9475. 16,744 since
      // the waves 1-2 correction: seven mapping-book notice rows turn required
      // (PZO9283, PZO9424, PZO9431, PZO9441, PZO9443, PZO9448, PZO9460).
      // 16,745 since wave CL7: Shadow Conjuration's Harrow bloodline mapping
      // requires PZO9446. 16,666 since pbl-notice-rows: the 79 required
      // notice rows go.
      expect(report.qualification.counts).toMatchObject({
        required: 16_666,
        included: 0,
      });
    },
    slow,
  );

  it(
    'builds campaign-party-v1 from a supplied copy, reporting each failing row per character, and refuses --pcgen for a scope without PCGen rows',
    async () => {
      // The committed party scope with Human alone: a drifted copy.
      const committedParty = decodePartyScope(
        JSON.parse(
          await readFile(
            'scripts/catalog/scopes/campaign-party-v1.json',
            'utf8',
          ),
        ),
      );
      const human = {
        key: race.human,
        kind: 'race',
        name: 'Human',
        characters: ['3'] as [string],
      };
      const supplied = join(root, 'party.json');
      await writeFile(
        supplied,
        partyScopeBytes({
          ...committedParty,
          roots: [{ key: race.human, group: 'race', characters: ['3'] }],
          rows: [human],
          edges: [],
        }),
      );
      const artifactPath = join(root, 'party/release.json');
      const args = buildArgs(artifactPath, supplied);
      args[args.indexOf('campaign-mvp-v1')] = 'campaign-party-v1';
      const failure = await build(args);
      expect(failure).toContain(
        'Scoped qualification FAILED for campaign-party-v1; artifact',
      );
      expect(failure).toContain('drift campaign-party-v1:');
      const report = (await readReport(
        artifactPath,
      )) as unknown as PartyScopeReport;
      expect(report.binding).toMatchObject({
        version: 'campaign-party-v1',
        roots: [race.human],
      });
      expect(report.qualification.findings.map(({ code }) => code)).toEqual([
        'drift',
        ...checkedRuleValueKeys.map(() => 'rule-value-not-established'),
      ]);
      expect(
        report.qualification.findings.filter(
          ({ code }) => code === 'rule-value-not-established',
        ),
      ).toEqual(checkedRuleValueKeys.map(ruleValueNotEstablished));
      // No reviewed notice: the gate holds Human, with its reason.
      expect(report.rows.find((row) => row.name === 'Human')).toMatchObject({
        subject: 'row',
        outcome: 'failed',
        cause: 'held',
      });
      // The committed exceptions pass their names; other names fail.
      expect(
        report.rows.find((row) => row.name === 'Lethal Stance'),
      ).toMatchObject({ subject: 'gap', outcome: 'excepted' });
      const third = report.qualification.characters.find(
        ({ id }) => id === '3',
      );
      expect(third).toEqual({
        id: '3',
        served: false,
        failing: [{ key: race.human, name: 'Human', cause: 'held' }],
        unreleased: 0,
      });
      const artifact = await validateCatalogReleaseArtifact(
        JSON.parse(await readFile(artifactPath, 'utf8')),
      );
      expect(
        rows(artifact).find(
          (row) => row.kind === 'report' && row.key === 'content:scope',
        )?.payload,
      ).toEqual({
        binding: report.binding,
        qualification: report.qualification,
      });

      const mvp = await manifestFile('pcgen', reducedManifest([race.human]));
      expect(
        await build([
          ...buildArgs(join(root, 'pcgen/release.json'), mvp),
          '--pcgen',
          tree.contentPath,
        ]),
      ).toContain(
        '--pcgen applies only to a scope with PCGen rows; campaign-mvp-v1 has none.',
      );
    },
    slow,
  );
});

// #413 F6c: `--production` lifts only the allocation refusal, so a party
// build that names it is refused before it reads an input or writes a file.
it('refuses --production on a campaign-party-v1 build before reading any input', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'party-production-'));
  try {
    const artifactPath = join(directory, 'release.json');
    await expect(
      runCatalogReleaseOperator({
        args: [
          'build',
          '--number',
          '1',
          '--system',
          '/nonexistent/system',
          '--content',
          '/nonexistent/content',
          '--pcgen',
          '/nonexistent/pcgen',
          '--artifact',
          artifactPath,
          '--scope',
          'campaign-party-v1',
          '--production',
        ],
      }),
    ).rejects.toThrow(
      '--production applies only to allocate or activate with --target-kind production.',
    );
    await expect(readFile(artifactPath)).rejects.toThrow('ENOENT');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
