// @vitest-environment node
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importCatalog } from '../../scripts/catalog/import';
import { launchScopeIdentity } from '../../scripts/catalog/launch-inventory';
import type {
  LaunchManifest,
  LaunchRow,
} from '../../scripts/catalog/launch-inventory-schema';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import {
  repositoryFileSha256,
  verifyScopedImport,
} from '../../scripts/catalog/launch-verification';
import {
  accountRefusedScopeInputs,
  accountReleaseScope,
  readReleaseScope,
  releaseScopeContent,
  resolveReleaseScope,
  scopeRefusals,
  type ReleaseScope,
  type RetainedOmissions,
} from '../../scripts/catalog/release-scope';
import { runRetainedOmissions } from '../../scripts/catalog/retained-omissions';
import {
  convexValueBoundViolations,
  releaseRowBoundViolations,
} from './convex-value-bounds';
import { importPinnedFighter } from './pinned-fighter';
import { materializePinnedTree } from './pinned-sources';
import {
  exploiter,
  findOutcome,
  magicalLineage,
  pinnedFile,
  race,
  reducedManifest as reduce,
} from './release-scope-fixtures';

// Operator builds are in release-scope-build.test.ts, so this file never
// loads the reviewed attribution data.
// The whole committed manifest parses, inspects and resolves in about 7 s.
// One resolved copy serves every test: each full copy costs about 1 GB.
const slow = 120_000;
/** versatile-performance-choice: the nine optional Versatile Performance option rows. */
const versatilePerformanceOptions = new Set(
  [
    'act',
    'comedy',
    'dance',
    'keyboard-instruments',
    'oratory',
    'percussion-instruments',
    'sing',
    'string-instruments',
    'wind-instruments',
  ].map((option) => `everythingpath/bard-versatile-performance-${option}`),
);
const committedPath = new URL(
  '../../scripts/catalog/scopes/campaign-mvp-v1.json',
  import.meta.url,
);
const committedText = await readFile(committedPath, 'utf8');
const committedScope = await readReleaseScope({ version: 'campaign-mvp-v1' });
const committed = committedScope.manifest;
const committedIdentity = committedScope.binding.launchScopeIdentity;

const classRoots = committed.roots
  .filter(({ kind }) => kind === 'class')
  .map(({ key }) => key);
/** The committed manifest with one row replaced; every other row is shared, never mutated. */
function withRow(key: string, change: Partial<LaunchRow>): LaunchManifest {
  return {
    ...committed,
    rows: committed.rows.map((row) =>
      row.key === key ? { ...row, ...change } : row,
    ),
  };
}

const nonRootUpstream = committed.rows.find(
  ({ key, requirement }) =>
    requirement === 'required' &&
    key.startsWith('pf1/') &&
    !committed.roots.some((root) => root.key === key),
)!;

function reducedManifest(
  roots: string[],
  extra?: Parameters<typeof reduce>[2],
) {
  return reduce(committed, roots, extra);
}

function scopeOf(manifest: LaunchManifest) {
  return resolveReleaseScope({
    version: 'campaign-mvp-v1',
    document: {
      manifest,
      documentSha256: 'f'.repeat(64),
      recordsSha256: null,
    },
    committedIdentity,
  });
}

/**
 * Back-edges of a depth-first walk over non-citation edges, from the roots in
 * key order and each row's edges in manifest order.
 */
function countBackEdges(manifest: LaunchManifest) {
  const outgoing = new Map<string, string[]>();
  for (const edge of manifest.edges) {
    if (edge.kind === 'citation') continue;
    outgoing.set(edge.from, [...(outgoing.get(edge.from) ?? []), edge.to]);
  }
  const state = new Map<string, 'open' | 'done'>();
  let backEdges = 0;
  for (const root of manifest.roots.map(({ key }) => key).sort()) {
    if (state.has(root)) continue;
    state.set(root, 'open');
    const stack: [string, number][] = [[root, 0]];
    while (stack.length) {
      const top = stack[stack.length - 1]!;
      const targets = outgoing.get(top[0]) ?? [];
      if (top[1] === targets.length) {
        state.set(top[0], 'done');
        stack.pop();
        continue;
      }
      const next = targets[top[1]++]!;
      const seen = state.get(next);
      if (seen === 'open') backEdges++;
      else if (!seen) {
        state.set(next, 'open');
        stack.push([next, 0]);
      }
    }
  }
  return backEdges;
}

function remapOf(from: string, to: string) {
  return {
    from,
    to,
    kind: 'identity',
    reason: 'Test-only identity collision.',
    evidence: 'Test',
    reviewedBy: 'Test',
    reviewedOn: '2026-10-29',
  };
}

describe('the committed campaign-mvp-v1 scope', () => {
  const scope: ReleaseScope = committedScope;

  it('binds the committed documents and resolves exactly the required rows despite cycles', () => {
    const required = committed.rows
      .filter(({ requirement }) => requirement === 'required')
      .map(({ key }) => key)
      .sort();
    // #596 run A's six inventories add PZO9455/PZO9481 and require PZO9491 (+2 rows, +3 required, -1 optional).
    // #615 wave D's held Mercy requires PZO9475 (+1 row, +1 required).
    // The waves 1-2 correction's mapping books add PZO9283, PZO9424, PZO9431
    // and PZO9441 and require PZO9443, PZO9448 and PZO9460 (+4 rows, +7
    // required, -3 optional).
    // Wave CL7's Harrow bloodline mapping requires PZO9446 (+1 required, -1
    // optional).
    // pbl-notice-rows removes the 79 required notice rows (16745 - 79).
    expect(required).toHaveLength(16_666);
    expect(scope.closure).toEqual(required);
    expect(countBackEdges(committed)).toBe(51);
    const optional = new Set(
      committed.rows
        .filter(({ requirement }) => requirement === 'optional')
        .map(({ key }) => key),
    );
    expect(
      committed.edges.filter(
        ({ from, to, kind }) =>
          kind !== 'citation' && required.includes(from) && optional.has(to),
      ),
    ).toEqual([]);
    expect(scope.findings).toEqual([]);
    expect(scope.binding).toEqual({
      version: 'campaign-mvp-v1',
      // Computed independently of the scope module.
      launchScopeIdentity: launchScopeIdentity(JSON.parse(committedText)),
      documentSha256: createHash('sha256').update(committedText).digest('hex'),
      // The committed scope is keyed (v4): its records verify themselves.
      recordsSha256: null,
      roots: committed.roots.map(({ key }) => key).sort(),
      closureFingerprint: createHash('sha256')
        .update(
          JSON.stringify(
            required.map((key) => [
              key,
              committed.rows.find((row) => row.key === key)?.requirement,
            ]),
          ),
        )
        .digest('hex'),
    });
  });

  it(
    'imports every upstream closure row and cited target but the retained omissions, and no requirement, resource, local or EverythingPath row',
    async () => {
      const keys = new Set(scope.importKeys);
      for (const root of classRoots) expect(keys).toContain(root);
      expect(classRoots).toHaveLength(21);
      expect(keys).toContain(magicalLineage);
      expect(keys).not.toContain(exploiter);
      expect(
        scope.importKeys.every((key) => /^(?:pf1|pf1-content)\//.test(key)),
      ).toBe(true);
      const upstreamRequired = committed.rows.filter(
        ({ key, requirement }) =>
          requirement === 'required' && /^(?:pf1|pf1-content)\//.test(key),
      );
      expect(upstreamRequired).toHaveLength(4_261);
      for (const { key } of upstreamRequired) expect(keys).toContain(key);
      // Citation edges are mostly the retained-inventory edges (a class's or
      // race's complete inventory, `retainSourceInventory`), not description
      // citations; an optional row's own prose links are requirement edges,
      // which the import set never follows. Every cited optional row comes
      // too, a retained row, but the ones the retained omissions leave out.
      const omitted = new Set(scope.omitted);
      const cited = committed.edges.filter(
        ({ kind, from, to }) =>
          kind === 'citation' &&
          keys.has(from) &&
          /^(?:pf1|pf1-content)\//.test(to) &&
          committed.rows.find((row) => row.key === to)?.requirement ===
            'optional',
      );
      expect(cited.length).toBeGreaterThan(0);
      expect(
        cited.filter(({ to }) => !keys.has(to) && !omitted.has(to)),
      ).toEqual([]);
      expect([...keys].sort()).toEqual(scope.importKeys);
      // retained-import-omissions: the committed list leaves out the 96
      // retained rows the gate fails as broken references (research
      // mvp-release-build classes A, B and C), read here from the file itself.
      const list = JSON.parse(
        await readFile(
          new URL(
            '../../scripts/catalog/scopes/campaign-mvp-v1.retained-omissions.json',
            import.meta.url,
          ),
          'utf8',
        ),
      ) as { omissions: { key: string }[] };
      const listed = list.omissions.map(({ key }) => key);
      expect(listed).toHaveLength(96);
      expect(scope.omitted).toEqual(listed);
      const whole = await readReleaseScope({
        version: 'campaign-mvp-v1',
        omissions: 'none',
      });
      expect(whole.importKeys).toHaveLength(6_223);
      expect(scope.importKeys).toHaveLength(6_127);
      expect(scope.importKeys).toEqual(
        whole.importKeys.filter((key) => !listed.includes(key)),
      );
    },
    slow,
  );

  it('reports FAILED at HEAD and accounts every row exactly once', async () => {
    const tree = await materializePinnedTree([]);
    try {
      const artifact = await importCatalog({
        systemPath: tree.systemPath,
        contentPath: tree.contentPath,
        remaps: [],
        scopeKeys: [],
        wholeCorpus: false,
      });
      const gate = assessCatalogAdmission({
        artifact,
        registry: {},
      });
      const report = accountReleaseScope({
        scope,
        artifact,
        gate,
        authoredResources: ['builtin:casting-tables'],
      });
      expect(report.qualification.status).toBe('FAILED');
      // pbl-notice-rows removes the 99 notice rows, 79 required and 20
      // optional. versatile-performance-choice adds the nine optional
      // Versatile Performance option rows (inventoryFeatureOptions).
      expect(report.rows).toHaveLength(19_182);
      expect(new Set(report.rows.map(({ key }) => key)).size).toBe(19_182);
      const { counts } = report.qualification;
      expect(counts).toMatchObject({
        rows: 19_182,
        // Wave CL7: PZO9446 turns required.
        required: 16_666,
        optional: 2_516,
        outsideMvp: 2_516,
        included: 0,
      });
      expect(counts.included + counts.held + counts.dependentOmitted).toBe(
        counts.required,
      );
      expect(
        Object.values(counts.heldByCause).reduce((sum, n) => sum + n, 0),
      ).toBe(counts.held);
      const everythingpath = report.rows.filter(({ key }) =>
        key.startsWith('everythingpath/'),
      );
      // versatile-performance-choice: 318 + the nine Versatile Performance
      // options, optional rows the scope reports outside the MVP.
      expect(everythingpath).toHaveLength(327);
      expect(
        everythingpath
          .filter((row) => !versatilePerformanceOptions.has(row.key))
          .every(
            (row) => row.outcome === 'held' && row.cause === 'no-candidate',
          ),
      ).toBe(true);
      expect(
        everythingpath
          .filter((row) => versatilePerformanceOptions.has(row.key))
          .map((row) => [row.requirement, row.outcome]),
      ).toEqual(Array(9).fill(['optional', 'outside-mvp']));
      expect(findOutcome(report, exploiter)).toMatchObject({
        outcome: 'held',
        cause: 'no-candidate',
        owner: 771,
        path: [exploiter],
      });
      expect(
        findOutcome(report, 'resource/companion-progression-rules'),
      ).toMatchObject({ outcome: 'held', cause: 'no-candidate', owner: 770 });
      // A held requirement keeps its outstanding mechanism with its owner.
      // rule-rows-met: the mechanism is no hold, so it is the first blocker.
      const bloodrager = committed.rows.find(
        ({ key }) => key === 'rule/advanced/bloodrager-feat/0',
      )!;
      expect(bloodrager.holds).toEqual([]);
      const mechanism = bloodrager.mechanisms.find(
        ({ status }) => status === 'outstanding',
      )!;
      expect(findOutcome(report, bloodrager.key)).toMatchObject({
        outcome: 'held',
        cause: 'requirement',
        reason: `${mechanism.name}: ${mechanism.contract}`,
        owner: 739,
        blockers: expect.arrayContaining([
          {
            code: 'implementation',
            reason: `${mechanism.name}: ${mechanism.contract}`,
            owner: 739,
          },
          { code: 'admission', reason: 'admission is unreviewed.', owner: 768 },
        ]),
      });
      // A present resource still waits for its own manifest observations.
      expect(
        findOutcome(report, 'resource/builtin:casting-tables'),
      ).toMatchObject({ outcome: 'held', cause: 'requirement' });
      for (const prefix of ['rule/', 'local/'])
        expect(
          report.rows
            .filter(
              ({ key, requirement }) =>
                key.startsWith(prefix) && requirement === 'required',
            )
            .every(({ outcome }) => outcome === 'held'),
        ).toBe(true);
      const held = findOutcome(report, 'pf1/0c4lYDywj6bQ0i8r');
      expect(held).toMatchObject({ outcome: 'held', cause: 'no-candidate' });
      const nested = report.rows.flatMap((row) =>
        row.outcome === 'held' && row.path.length > 2 ? [row.path] : [],
      )[0];
      expect(committed.roots.some(({ key }) => key === nested?.[0])).toBe(true);
    } finally {
      await tree.dispose();
    }
  });

  // S3: an imported class brings its schedule's increments, which the gate
  // assesses with their parents instead of reporting no candidate.
  it("gate-assesses the Fighter's 20 schedule increments; the other increment and Exploiter rows still have no candidate", async () => {
    const artifact = await importPinnedFighter();
    const gate = assessCatalogAdmission({
      artifact,
      registry: {},
    });
    const report = accountReleaseScope({
      scope,
      artifact,
      gate,
      authoredResources: ['builtin:casting-tables'],
    });
    const everythingpath = report.rows.filter(({ key }) =>
      key.startsWith('everythingpath/'),
    );
    // versatile-performance-choice: 318 + the nine options (outside the MVP).
    expect(everythingpath).toHaveLength(327);
    const fighterRows = everythingpath.filter(({ key }) =>
      key.startsWith('everythingpath/fighter-'),
    );
    expect(fighterRows).toHaveLength(20);
    for (const row of fighterRows)
      expect(row, row.key).toMatchObject({
        outcome: 'held',
        cause: 'held',
        gate: 'held',
        // #227: the empty Registry has no reviewed notice for its book, or
        // a batch's named hold is kept (Weapon Training's owner-owed notices).
        reason: expect.stringMatching(
          /^Held under #227: (declared book .+ lacks reviewed notices|named holds kept): /,
        ),
      });
    expect(
      everythingpath
        .filter(
          (row) =>
            !fighterRows.includes(row) &&
            !versatilePerformanceOptions.has(row.key),
        )
        .every((row) => row.outcome === 'held' && row.cause === 'no-candidate'),
    ).toBe(true);
    expect(findOutcome(report, exploiter)).toMatchObject({
      outcome: 'held',
      cause: 'no-candidate',
    });
  });

  // Content verification: the scope projects its own build through
  // `verifyLaunchRows`, so an admitted, proof-complete row is included and a
  // resource the build emits from its bound bytes is satisfied.
  it(
    "includes the Fighter's admitted increments and a resource emitted from its bound bytes, and nothing the gate did not admit",
    async () => {
      const artifact = await importPinnedFighter();
      const fighterKeys = artifact.catalog.entries
        .map(({ externalKey }) => externalKey)
        .filter((key) => key.startsWith('everythingpath/fighter-'))
        .sort();
      const parents = [
        ...new Set(
          artifact.catalog.entries.flatMap(({ externalKey, detail }) =>
            fighterKeys.includes(externalKey) &&
            detail.kind === 'classFeature' &&
            detail.parentFeature
              ? [detail.parentFeature]
              : [],
          ),
        ),
      ];
      const admit = (keys: string[]) =>
        keys.map((externalKey) => ({
          externalKey,
          name: externalKey,
          reason: 'Admitted.',
          requiredNotices: ['PZO1110'],
          missingNotices: [],
          evidence: [],
        }));
      const gate = {
        passed: false,
        admitted: admit([...fighterKeys, ...parents]),
        held: [],
        dependentOmissions: [],
        retainedExceptions: [],
        requiredNotices: ['PZO1110'],
        failures: [],
      };
      const source = await readFile(
        new URL(
          '../../scripts/catalog/reviewed-casting-tables.json',
          import.meta.url,
        ),
        'utf8',
      );
      const report = accountReleaseScope({
        scope,
        artifact,
        gate,
        authoredResources: ['builtin:casting-tables'],
        resourceSources: {
          authored: [{ key: 'builtin:casting-tables', source }],
        },
      });
      expect(fighterKeys).toHaveLength(20);
      for (const key of fighterKeys)
        expect(findOutcome(report, key), key).toMatchObject({
          outcome: 'included',
          satisfiedBy: 'definition',
          gate: 'admitted',
        });
      // Bravery's grant, with its reviewed Situational Modifiers, is proven by
      // the class-feature level-grant family (#775 slice 1b): included.
      const bravery = 'pf1/h0Brxw6khcjlEf1T';
      expect(parents).toContain(bravery);
      expect(findOutcome(report, bravery)).toMatchObject({
        outcome: 'included',
        satisfiedBy: 'definition',
        gate: 'admitted',
      });
      // Every other parent feature keeps its outstanding mechanisms:
      // admitted, not included.
      const outstanding = parents.filter((key) => key !== bravery);
      expect(outstanding).not.toEqual([]);
      for (const key of outstanding)
        expect(findOutcome(report, key), key).toMatchObject({
          outcome: 'held',
          cause: 'requirement',
          gate: 'admitted',
          blockers: expect.arrayContaining([
            expect.objectContaining({ code: 'implementation' }),
          ]),
        });
      expect(
        findOutcome(report, 'resource/builtin:casting-tables'),
      ).toMatchObject({ outcome: 'included', satisfiedBy: 'requirement' });
      // The bytes must be the ones the row binds.
      const changed = accountReleaseScope({
        scope,
        artifact,
        gate,
        authoredResources: ['builtin:casting-tables'],
        resourceSources: {
          authored: [{ key: 'builtin:casting-tables', source: `${source} ` }],
        },
      });
      expect(
        findOutcome(changed, 'resource/builtin:casting-tables'),
      ).toMatchObject({ outcome: 'held', cause: 'requirement' });
      // An increment follows its parent: without the parent's admission none is included.
      const orphaned = accountReleaseScope({
        scope,
        artifact,
        gate: { ...gate, admitted: admit(fighterKeys) },
        authoredResources: ['builtin:casting-tables'],
      });
      for (const key of fighterKeys)
        expect(findOutcome(orphaned, key), key).toMatchObject({
          outcome: 'held',
          cause: 'requirement',
        });
      // The 20 increments, Bravery and the resource.
      expect(
        report.rows
          .filter(({ outcome }) => outcome === 'included')
          .map(({ key }) => key)
          .sort(),
      ).toEqual(
        [...fighterKeys, bravery, 'resource/builtin:casting-tables'].sort(),
      );
    },
    slow,
  );

  // #770 slice B: convex-test enforces neither the 8,192-value array limit
  // nor the 1 MiB document limit, so the committed report is checked here.
  it('keeps every content:scope row of the committed scope inside the Convex value limits', () => {
    expect(
      convexValueBoundViolations({ findings: Array<number>(8_193).fill(0) }),
    ).toHaveLength(1);
    const content = releaseScopeContent(
      accountRefusedScopeInputs({ scope, reason: 'Release inputs refused.' }),
    );
    const rows = [
      { kind: 'report', key: 'content:scope', payload: content.summary },
      ...content.chunks.map((payload, index) => ({
        kind: 'report',
        key: `content:scope:${index}`,
        payload,
      })),
    ];
    // pbl-notice-rows: 19272 - 99 notice rows; versatile-performance-choice:
    // + the nine optional option rows.
    expect(content.chunks.reduce((sum, chunk) => sum + chunk.length, 0)).toBe(
      19_182,
    );
    expect(rows.flatMap(releaseRowBoundViolations)).toEqual([]);
  });
});

describe('a copied manifest', () => {
  it(
    'refuses a demoted required dependency',
    () => {
      const { findings } = scopeOf(
        withRow(nonRootUpstream.key, { requirement: 'optional' }),
      );
      expect(findings.map(({ code }) => code)).toEqual(
        expect.arrayContaining(['drift', 'inventory-incomplete', 'demotion']),
      );
      expect(findings.find(({ code }) => code === 'demotion')).toMatchObject({
        key: nonRootUpstream.key,
        path: expect.arrayContaining([nonRootUpstream.key]),
      });
    },
    slow,
  );

  it(
    'refuses a removed required dependency',
    () => {
      const removed = committed.edges.find(
        ({ kind, to }) => kind !== 'citation' && to.startsWith('pf1/'),
      )!;
      const scope = scopeOf({
        ...committed,
        rows: committed.rows.filter(({ key }) => key !== removed.to),
      });
      expect(scope.findings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: 'drift' }),
          expect.objectContaining({
            code: 'dependency-missing',
            key: removed.to,
          }),
        ]),
      );
      const missing = scope.findings.find(
        ({ code, key }) => code === 'dependency-missing' && key === removed.to,
      );
      expect(missing?.path.at(-1)).toBe(removed.to);
      expect(committed.roots.some(({ key }) => key === missing?.path[0])).toBe(
        true,
      );
    },
    slow,
  );

  it(
    'refuses a required row no root reaches',
    () => {
      const orphan = nonRootUpstream.key;
      expect(
        scopeOf({
          ...committed,
          edges: committed.edges.filter(
            ({ to, kind }) => kind === 'citation' || to !== orphan,
          ),
        }).findings,
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: 'orphan', key: orphan }),
        ]),
      );
    },
    slow,
  );

  it('refuses an unknown version and a malformed manifest, and never infers one', async () => {
    await expect(
      readReleaseScope({ version: 'campaign-mvp-v2' }),
    ).rejects.toThrow('Unknown release scope');
    expect(() =>
      resolveReleaseScope({
        version: 'campaign-mvp-v1',
        document: {
          manifest: { ...committed, rows: 'not rows' },
          documentSha256: '0'.repeat(64),
          recordsSha256: null,
        },
        committedIdentity,
      }),
    ).toThrow();
  });
});

// retained-import-omissions: the scope refuses a wrong list. A reduced
// manifest with Human as its root: two optional rows its citation edges
// retain, the first linking the second by a requirement edge; an optional
// row nothing cites; and a required row only a citation edge reaches.
describe('the retained omissions', () => {
  const [linking, linked, uncited, cited, chained] = committed.rows.filter(
    ({ key, requirement }) =>
      requirement === 'optional' && key.startsWith('pf1/'),
  ) as [LaunchRow, LaunchRow, LaunchRow, LaunchRow, LaunchRow];
  const edge = (
    from: string,
    to: string,
    kind: LaunchManifest['edges'][number]['kind'],
  ) => ({
    from,
    to,
    kind,
    reason: 'Test-only edge.',
    condition: null,
    evidence: ['test'],
  });
  const manifest = reducedManifest([race.human], {
    rows: [
      linking,
      linked,
      uncited,
      { ...cited, requirement: 'required' },
      chained,
    ],
    edges: [
      edge(race.human, linking.key, 'citation'),
      edge(race.human, linked.key, 'citation'),
      edge(linking.key, linked.key, 'requirement'),
      edge(race.human, cited.key, 'citation'),
      edge(race.human, chained.key, 'citation'),
      edge(linked.key, chained.key, 'requirement'),
    ],
  });
  const document = {
    manifest,
    documentSha256: 'f'.repeat(64),
    recordsSha256: null,
  };
  const whole = resolveReleaseScope({
    version: 'campaign-mvp-v1',
    document,
    omissions: null,
  });
  const identity = whole.binding.launchScopeIdentity;
  const listOf = (
    keys: string[],
    launchScopeIdentity = identity,
  ): RetainedOmissions => ({
    version: 1,
    scopeVersion: 'campaign-mvp-v1',
    binding: { launchScopeIdentity, upstream: [] },
    omissions: keys.map((key) => ({
      key,
      name: key,
      reason: 'Broken structure or reference: pf1/Elsewhere.',
      retainedBy: [race.human],
    })),
  });
  const resolve = (omissions: RetainedOmissions, committedIdentity?: string) =>
    resolveReleaseScope({
      version: 'campaign-mvp-v1',
      document,
      committedIdentity,
      omissions,
    });
  const omissionFindings = (scope: ReleaseScope) =>
    scope.findings
      .filter(({ code }) => code.startsWith('omission'))
      .map(({ code, key }) => ({ code, key }));

  it('leaves out the listed retained rows, with no finding', () => {
    expect(whole.importKeys).toEqual(
      [race.human, linking.key, linked.key, cited.key, chained.key].sort(),
    );
    const scope = resolve(listOf([linking.key, linked.key].sort()));
    expect(omissionFindings(scope)).toEqual([]);
    expect(scope.omitted).toEqual([linking.key, linked.key].sort());
    expect(scope.importKeys).toEqual(
      [race.human, cited.key, chained.key].sort(),
    );
  });

  it('refuses, to a fixpoint and in any order, a listed row a non-citation edge reaches from a listed row it refused', () => {
    const findings = [
      {
        code: 'omission-non-citation-edge',
        key: linked.key,
        reason: `A listed retained omission is reached by a non-citation edge from ${linking.key}, which stays imported.`,
      },
      {
        code: 'omission-non-citation-edge',
        key: chained.key,
        reason: `A listed retained omission is reached by a non-citation edge from ${linked.key}, which stays imported.`,
      },
    ].sort((a, b) => (a.key < b.key ? -1 : 1));
    for (const keys of [
      [linked.key, chained.key],
      [chained.key, linked.key],
    ]) {
      const scope = resolve(listOf(keys));
      expect(
        scope.findings
          .filter(({ code }) => code.startsWith('omission'))
          .map(({ code, key, reason }) => ({ code, key, reason })),
      ).toEqual(findings);
      expect(scope.omitted).toEqual([]);
      expect(scope.importKeys).toEqual(whole.importKeys);
    }
  });

  it.each([
    [
      'a key in the closure',
      () => [race.human],
      () => [
        { code: 'omission-in-closure', key: race.human },
        { code: 'omission-required', key: race.human },
      ],
    ],
    [
      'a required row',
      () => [cited.key],
      () => [{ code: 'omission-required', key: cited.key }],
    ],
    [
      'a key with no manifest row',
      () => ['pf1/NoSuchRow0000000'],
      () => [{ code: 'omission-unknown', key: 'pf1/NoSuchRow0000000' }],
    ],
    [
      'an optional row no citation edge imports',
      () => [uncited.key],
      () => [{ code: 'omission-not-retained', key: uncited.key }],
    ],
    [
      'a row a non-citation edge reaches from a row that stays imported',
      () => [linked.key],
      () => [{ code: 'omission-non-citation-edge', key: linked.key }],
    ],
  ])('refuses %s, and leaves it in the import set', (_, keys, findings) => {
    const scope = resolve(listOf(keys()));
    expect(omissionFindings(scope)).toEqual(findings());
    expect(scope.omitted).toEqual([]);
    expect(scope.importKeys).toEqual(
      whole.importKeys.filter((key) => key !== 'pf1/NoSuchRow0000000'),
    );
  });

  it('refuses, before writing, a matching list resolved by a scope with any finding, naming its code, key and reason', async () => {
    const duplicated = {
      ...document,
      manifest: { ...manifest, rows: [...manifest.rows, linking] },
    };
    const own = resolveReleaseScope({
      version: 'campaign-mvp-v1',
      document: duplicated,
      omissions: null,
    }).binding.launchScopeIdentity;
    const directory = await mkdtemp(join(tmpdir(), 'retained-omissions-'));
    try {
      const path = join(directory, 'list.json');
      const refused = await runRetainedOmissions({
        write: true,
        build: () =>
          Promise.resolve({
            list: listOf([linking.key], own),
            remaining: [],
            passes: 1,
          }),
        refusals: (list) =>
          Promise.resolve(
            scopeRefusals(
              resolveReleaseScope({
                version: 'campaign-mvp-v1',
                document: duplicated,
                omissions: list,
              }),
            ),
          ),
        path,
        print: () => undefined,
      }).then(
        () => '',
        (error: Error) => error.message,
      );
      // The reduced manifest's inventory is incomplete, as its orphan shows;
      // the duplicate row adds its own finding.
      expect(refused.split('\n')).toEqual([
        'The scope refuses the retained omissions:',
        expect.stringMatching(
          /^- inventory-incomplete campaign-mvp-v1: The generic inventory is incomplete: \d+ errors \(.*duplicate-key.*\)\.$/,
        ),
        `- duplicate-key ${linking.key}: Duplicate manifest row key.`,
        expect.stringMatching(
          /^- orphan pf1\/\w+: Required row has no semantic path from a canonical root\.$/,
        ),
      ]);
      await expect(readFile(path, 'utf8')).rejects.toThrow('ENOENT');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('refuses a list bound to another scope document, naming the scope', () => {
    const scope = resolve(
      listOf([linking.key, linked.key].sort(), 'sha256:other'),
    );
    expect(
      scope.findings.filter(({ code }) => code === 'omissions-binding'),
    ).toEqual([
      expect.objectContaining({
        key: 'campaign-mvp-v1',
        reason: expect.stringContaining(
          `bound to campaign-mvp-v1 sha256:other, not this scope document's campaign-mvp-v1 ${identity}`,
        ),
      }),
    ]);
  });

  it('on a supplied copy that drifts, leaves out only the listed rows it retains, with no finding of its own', () => {
    const scope = resolve(
      listOf([race.human, linking.key, linked.key].sort(), 'sha256:other'),
      committedIdentity,
    );
    expect(scope.findings.map(({ code }) => code)).toContain('drift');
    expect(omissionFindings(scope)).toEqual([]);
    expect(
      scope.findings.filter(({ code }) => code === 'omissions-binding'),
    ).toEqual([]);
    expect(scope.importKeys).toEqual(
      [race.human, cited.key, chained.key].sort(),
    );
  });
});

// One rule, two readers (companion-resources-verified): the scope report
// (`accountReleaseScope`) and the projection build's step
// (`verifyScopedImport`) each project the same scoped import here, and both
// read its definitions through `scopeBuildDefinitions`. The Wolf is a
// companion, a kind release discovery accepts (#784); the Outsider a creature
// type, a kind it refuses. The importer emits both as resources.
describe("a scoped build's resources", () => {
  const wolf = 'pf1-content/9gMnOdTPE6GA1DGi';
  const outsider = 'pf1/cV7yHt8i5YCV0ZTd';

  it(
    "verify the structure of an accepted resource and never of a refused one, in the scope report, in the projection build's step and in the committed projection",
    async () => {
      const reduced = reducedManifest([wolf, outsider]);
      const manifest = {
        ...reduced,
        roots: reduced.rows.map(({ key, name, kind }) => ({ key, name, kind })),
      };
      const files = manifest.rows.map(({ sources }) => {
        const source = sources.find(({ repository }) =>
          ['pf1', 'pf1-content'].includes(repository),
        )!;
        return `${source.repository}/${source.locator}`;
      });
      const tree = await materializePinnedTree(files);
      try {
        const scope = scopeOf(manifest);
        const artifact = await importCatalog({
          systemPath: tree.systemPath,
          contentPath: tree.contentPath,
          remaps: [],
          scopeKeys: scope.importKeys,
          wholeCorpus: false,
        });
        expect(
          artifact.catalog.resources.map(({ externalKey }) => externalKey),
        ).toEqual(expect.arrayContaining([wolf, outsider]));
        expect(artifact.catalog.entries).toEqual([]);
        const gate = {
          admitted: [wolf, outsider].map((externalKey) => ({
            externalKey,
            name: externalKey,
            reason: 'Admitted.',
            requiredNotices: [],
            missingNotices: [],
            evidence: [],
          })),
          held: [],
          dependentOmissions: [],
          retainedExceptions: [],
          failures: [],
        };
        const report = accountReleaseScope({
          scope,
          artifact,
          gate,
          authoredResources: [],
        });
        const blockerCodes = (key: string) => {
          const outcome = report.rows.find((row) => row.key === key);
          expect(outcome, key).toMatchObject({
            requirement: 'required',
            gate: 'admitted',
          });
          return outcome && 'blockers' in outcome
            ? outcome.blockers.map(({ code }) => code)
            : [];
        };
        expect(blockerCodes(wolf)).not.toContain('admission');
        expect(blockerCodes(wolf)).not.toContain('structure');
        expect(blockerCodes(outsider)).not.toContain('admission');
        expect(blockerCodes(outsider)).toContain('structure');
        // The projection build's step, on the same import and gate.
        const rows = verifyScopedImport(scope.manifest, {
          admission: gate,
          catalog: artifact.catalog,
          resources: new Map(),
          unsupported: artifact.unsupported,
          sha256Of: (path) => repositoryFileSha256(process.cwd(), path),
        });
        const projectedOf = (key: string) =>
          rows.find((row) => row.key === key)?.verified;
        expect(projectedOf(wolf)).toEqual(['admission', 'structure']);
        expect(projectedOf(outsider)).toEqual(['admission']);
      } finally {
        await tree.dispose();
      }
      // The committed projection binds the projection builder's hash: a builder
      // that reads entries only makes it stale, and the projection regenerated
      // from that builder fails here.
      const projection = JSON.parse(
        await readFile(
          new URL(
            '../../scripts/catalog/scopes/campaign-mvp-v1.verification.json',
            import.meta.url,
          ),
          'utf8',
        ),
      ) as { rows: { key: string; verified: string[] }[] };
      const verifiedOf = (key: string) =>
        projection.rows.find((row) => row.key === key)?.verified;
      expect(verifiedOf(wolf)).toEqual(['admission', 'structure']);
      expect(verifiedOf(outsider)).toEqual(['admission']);
    },
    slow,
  );
});

/** The Celestial template: its pack's records are unassigned (inventory.ts). */
const celestialTemplate = 'pf1/8kHcvgFNoGObDhQ8';

describe('the scoped selector', () => {
  it(
    'lifts only the curation class cap and judges record coverage over the import set, packs and the corpus count over the corpus (G1)',
    async () => {
      const tree = await materializePinnedTree([
        ...classRoots.map((key) => {
          const file = committed.rows
            .find((row) => row.key === key)
            ?.sources.find(({ repository }) => repository === 'pf1')?.locator;
          if (!file) throw new Error(`No pinned class file for ${key}.`);
          return `pf1/${file}`;
        }),
        `pf1/packs/monster-templates/celestial.${celestialTemplate.slice('pf1/'.length)}.yaml`,
      ]);
      try {
        const base = {
          systemPath: tree.systemPath,
          contentPath: tree.contentPath,
          remaps: [],
          wholeCorpus: false,
        };
        await expect(
          importCatalog({
            ...base,
            candidateKeys: classRoots.slice(0, 4),
            wholeCorpus: false,
          }),
        ).rejects.toThrow('at most three class definitions');
        // Unchanged curation path: an unselected unassigned record is out of view.
        const batch = await importCatalog({
          ...base,
          candidateKeys: classRoots.slice(0, 3),
          wholeCorpus: false,
        });
        expect(batch.comparison.coverageComplete).toBe(true);
        const scoped = await importCatalog({
          ...base,
          scopeKeys: classRoots,
          wholeCorpus: false,
        });
        expect(
          scoped.comparison.records
            .map(({ externalKey }) => externalKey)
            .sort(),
        ).toEqual([...classRoots].sort());
        // An unassigned record outside the scope: the scope's coverage is
        // complete; the corpus's is not, and is reported with its count.
        expect(scoped.comparison.coverageComplete).toBe(true);
        expect(scoped.comparison.corpus).toEqual({
          coverageComplete: false,
          unassigned: 1,
        });
        // One inside the scope fails it.
        const withTemplate = await importCatalog({
          ...base,
          scopeKeys: [...classRoots, celestialTemplate],
          wholeCorpus: false,
        });
        expect(withTemplate.comparison.coverageComplete).toBe(false);
        // The unscoped import keeps the corpus-wide rule and no corpus field.
        const unscoped = await importCatalog(base);
        expect(unscoped.comparison.coverageComplete).toBe(false);
        expect(unscoped.comparison).not.toHaveProperty('corpus');
        await expect(
          importCatalog({
            ...base,
            candidateKeys: classRoots.slice(0, 1),
            scopeKeys: classRoots,
            wholeCorpus: false,
          }),
        ).rejects.toThrow('exclusive');
        // A missing pack, outside the scope's records, still fails it.
        const packs = join(tree.systemPath, 'packs');
        const emptyPack = (
          await Promise.all(
            (await readdir(packs)).map(async (name) => ({
              name,
              files: await readdir(join(packs, name)),
            })),
          )
        ).find(({ files }) => files.length === 0)?.name;
        if (!emptyPack) throw new Error('No empty pack to remove.');
        await rm(join(packs, emptyPack), { recursive: true });
        const missingPack = await importCatalog({
          ...base,
          scopeKeys: classRoots,
          wholeCorpus: false,
        });
        expect(missingPack.comparison.coverageComplete).toBe(false);
      } finally {
        await tree.dispose();
      }
    },
    slow,
  );
});

describe('qualification', () => {
  it(
    'qualifies only when every required row is included and the scope has no finding',
    async () => {
      const tree = await materializePinnedTree([pinnedFile[race.human]!]);
      try {
        const manifest = reducedManifest([race.human]);
        const human = manifest.rows.find(({ key }) => key === race.human)!;
        const verified = { state: 'verified' as const, evidence: ['test'] };
        // Only the test's in-memory copy claims verified observations.
        Object.assign(human, {
          holds: [],
          admission: verified,
          structure: verified,
          mechanisms: human.mechanisms.map((mechanism) => ({
            ...mechanism,
            status: 'reused' as const,
          })),
        });
        const scope = scopeOf(manifest);
        const artifact = await importCatalog({
          systemPath: tree.systemPath,
          contentPath: tree.contentPath,
          remaps: [],
          scopeKeys: scope.importKeys,
          wholeCorpus: false,
        });
        const entry = artifact.catalog.entries.find(
          ({ externalKey }) => externalKey === race.human,
        )!;
        const admitted = {
          passed: true,
          admitted: [
            {
              externalKey: entry.externalKey,
              name: entry.name,
              reason: 'Admitted.',
              requiredNotices: [],
              missingNotices: [],
              evidence: [],
            },
          ],
          held: [],
          dependentOmissions: [],
          retainedExceptions: [],
          requiredNotices: [],
          failures: [],
        };
        const input = {
          scope,
          artifact,
          gate: admitted,
          authoredResources: [],
        };
        expect(
          findOutcome(accountReleaseScope(input), race.human),
        ).toMatchObject({ outcome: 'included', gate: 'admitted' });
        expect(accountReleaseScope(input).qualification.status).toBe('FAILED');
        const clean = accountReleaseScope({
          ...input,
          scope: { ...scope, findings: [] },
        });
        expect(clean.qualification).toMatchObject({
          status: 'QUALIFIED',
          findings: [],
          counts: { required: 1, included: 1 },
        });
        // stats-d1 fix r2: a checked rule-value record whose entry unverified
        // inputs could not establish is a finding, so the same scope fails.
        expect(
          accountReleaseScope({
            ...input,
            scope: { ...scope, findings: [] },
            artifact: {
              ...artifact,
              curation: {
                ruleValues: [
                  {
                    externalKey: 'pf1/typo',
                    status: 'not-established',
                    reason: 'Not established: unverified inputs.',
                  },
                ],
              },
            },
          }).qualification,
        ).toMatchObject({
          status: 'FAILED',
          findings: [
            { code: 'rule-value-not-established', key: 'pf1/typo', path: [] },
          ],
          counts: { required: 1, included: 1 },
        });
        // A refused build includes nothing, even when the gate admitted it or a
        // requirement is satisfied.
        const rule = committed.rows.find(
          ({ key }) => key === 'rule/advanced/bloodrager-feat/0',
        )!;
        const satisfiedRule = {
          ...rule,
          holds: [],
          admission: verified,
          structure: verified,
          mechanisms: rule.mechanisms.map((mechanism) => ({
            ...mechanism,
            status: 'reused' as const,
          })),
        };
        const withRequirements = {
          ...scope,
          manifest: {
            ...scope.manifest,
            rows: [...scope.manifest.rows, satisfiedRule],
          },
          findings: [],
        };
        expect(
          findOutcome(
            accountReleaseScope({ ...input, scope: withRequirements }),
            rule.key,
          ),
        ).toMatchObject({ outcome: 'included' });
        const refused = accountReleaseScope({
          ...input,
          scope: withRequirements,
          refusal: 'Catalog Release legal gate failed.',
        });
        for (const key of [race.human, rule.key])
          expect(findOutcome(refused, key)).toMatchObject({
            outcome: 'held',
            cause: 'failed',
            reason: 'Catalog Release legal gate failed.',
          });
        expect(refused.qualification.status).toBe('FAILED');
        // Two manifest keys may not resolve to one release key.
        const twice = scopeOf(reducedManifest([race.human, race.halfOrc], {}));
        const remapped = accountReleaseScope({
          ...input,
          scope: { ...twice, findings: [] },
          artifact: {
            ...artifact,
            catalog: {
              ...artifact.catalog,
              remaps: [{ ...remapOf(race.halfOrc, race.human), applied: true }],
            },
          },
        });
        expect(remapped.qualification.findings).toEqual([
          expect.objectContaining({ code: 'duplicate-key', key: race.human }),
        ]);
      } finally {
        await tree.dispose();
      }
    },
    slow,
  );
});
