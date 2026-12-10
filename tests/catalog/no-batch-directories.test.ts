// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

// The per-batch snapshot directories (tests/fixtures/<family>-<N>/ and the
// wave directories tests/fixtures/wave-cl<N>/) went with the per-book
// licensing plan (pbl-delete-snapshots, PRD #251). This guard keeps one from
// coming back: a tracked path whose first directory under tests/fixtures/ has
// a batch name fails, unless the name is on the allowlist below. The per-entry
// legal records under scripts/catalog/legal/ went too
// (pbl-delete-legal-records): any tracked path there fails.
const batchName = /^(?:[a-z][a-z0-9-]*-[0-9]+|wave-cl[0-9]+)$/;

/** Directories with a batch-shaped name that are not batch snapshots. */
const allowlist: ReadonlyMap<string, string> = new Map([
  ['review-757', 'review receipt fixtures'],
  ['review-766', 'review receipt fixtures'],
  ['t3-direct-dispatch-2026-11-21', 'a recorded T3 dispatch round'],
]);

/** A message for each path under a batch-named directory, in order. */
function batchDirectoryProblems(paths: readonly string[]): string[] {
  return paths.flatMap((path) => {
    if (path.startsWith('scripts/catalog/legal/'))
      return [
        `${path}: per-entry legal records are not part of the catalog any more; licensing is per book: the Section 15 Registry (src/lib/catalog/data/section15-registry.json) and the stored notices (scripts/catalog/stored-required-notices.json)`,
      ];
    const [top, fixtures, name, ...rest] = path.split('/');
    if (top !== 'tests' || fixtures !== 'fixtures' || !name || !rest.length)
      return [];
    if (!batchName.test(name) || allowlist.has(name)) return [];
    return [
      `${path}: a per-batch snapshot directory is not part of the catalog any more; test inputs live in the pinned store (tests/fixtures/pinned/README.md)`,
    ];
  });
}

describe('no per-batch snapshot directory under tests/fixtures', () => {
  it('passes on the tracked tree', () => {
    const tracked = execFileSync(
      'git',
      ['ls-files', '-z', 'tests/fixtures', 'scripts/catalog/legal'],
      { encoding: 'utf8', maxBuffer: 1 << 28 },
    )
      .split('\0')
      .filter(Boolean);
    expect(tracked.length).toBeGreaterThan(0);
    expect(batchDirectoryProblems(tracked)).toEqual([]);
  });

  it('fails on a path under a batch directory, naming it and the pinned store', () => {
    expect(
      batchDirectoryProblems([
        'tests/fixtures/pinned/pf1/packs/feats/x.yaml',
        'tests/fixtures/feats-999/x.json',
        'tests/fixtures/wave-cl6/binding-preview.json',
      ]),
    ).toEqual([
      'tests/fixtures/feats-999/x.json: a per-batch snapshot directory is not part of the catalog any more; test inputs live in the pinned store (tests/fixtures/pinned/README.md)',
      'tests/fixtures/wave-cl6/binding-preview.json: a per-batch snapshot directory is not part of the catalog any more; test inputs live in the pinned store (tests/fixtures/pinned/README.md)',
    ]);
  });

  it('fails on a path under scripts/catalog/legal/, naming the per-book inputs', () => {
    expect(
      batchDirectoryProblems([
        'scripts/catalog/attribution/attribution-227.json',
        'scripts/catalog/legal/feats-999.json',
      ]),
    ).toEqual([
      'scripts/catalog/legal/feats-999.json: per-entry legal records are not part of the catalog any more; licensing is per book: the Section 15 Registry (src/lib/catalog/data/section15-registry.json) and the stored notices (scripts/catalog/stored-required-notices.json)',
    ]);
  });

  it.each([...allowlist])('passes the allowlisted %s (%s)', (name) => {
    expect(batchName.test(name)).toBe(true);
    expect(batchDirectoryProblems([`tests/fixtures/${name}/x.json`])).toEqual(
      [],
    );
  });
});
