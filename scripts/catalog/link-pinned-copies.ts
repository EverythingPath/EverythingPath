import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';
import { readBlobTexts } from '../lib/git-blobs';

/**
 * The copies of pinned upstream files under `tests/fixtures` and the links
 * that replace them (tests/fixtures/pinned/README.md, "Links into the store").
 *
 * A copy is a tracked regular file under `tests/fixtures/` outside the store whose Git
 * blob equals a tracked file in `tests/fixtures/pinned/`: byte-identical by
 * the blob id, so the index is read and no file is hashed. It is read from
 * `git ls-files -s`, the state a commit records.
 */
const fixtures = 'tests/fixtures/';
const pinnedStore = 'tests/fixtures/pinned/';

/** The one copy that stays a file. */
export const boundCopy = {
  path: 'tests/fixtures/catalog/pf1-content/src/pf-traits/A_Shining_Beacon__Iomedae__01vYmsu0vnfOmlEN.yaml',
  reason:
    'An input of the verification projection (scripts/catalog/selection-import-rules.ts names it): the gate re-hashes its Git blob, which for a link would be the link text.',
} as const;

export type PinnedCopy = {
  /** The copy's repository path. */
  path: string;
  /** The pinned file it equals. */
  pinned: string;
  /** The link that replaces it: `pinned` relative to the copy's folder. */
  target: string;
};

export type FixtureLink = { path: string; target: string };

export type FixtureTree = {
  /** Copies to link, by path. */
  copies: PinnedCopy[];
  /** Copies that stay files (`boundCopy`). */
  allowed: PinnedCopy[];
  /** Every tracked symlink under `tests/fixtures`. */
  links: FixtureLink[];
  /** One line per link that is absolute, leaves the store, has no tracked file as its target or sits in the store. */
  linkProblems: string[];
};

type Entry = { mode: string; blob: string; path: string };

const git = (root: string, args: string[]) =>
  execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

function trackedEntries(root: string): Entry[] {
  return git(root, ['ls-files', '-s', '-z', '--', fixtures])
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const [meta = '', path = ''] = line.split('\t');
      const [mode = '', blob = ''] = meta.split(' ');
      return { mode, blob, path };
    });
}

const segmentsInCommon = (a: string, b: string) => {
  const left = a.split('/').reverse();
  const right = b.split('/').reverse();
  let count = 0;
  while (count < left.length && left[count] === right[count]) count += 1;
  return count;
};

/** The pinned file a copy links to: of several with its bytes, the one that shares most of its path, then the first. */
function pinnedFor(
  copy: string,
  [first, ...rest]: readonly [string, ...string[]],
) {
  return rest.reduce((best, candidate) => {
    const order =
      segmentsInCommon(copy, candidate) - segmentsInCommon(copy, best) ||
      (candidate < best ? 1 : -1);
    return order > 0 ? candidate : best;
  }, first);
}

function linkProblem(
  link: FixtureLink,
  files: ReadonlySet<string>,
  links: ReadonlySet<string>,
) {
  if (link.path.startsWith(pinnedStore))
    return 'the store holds no link; it is a file';
  if (posix.isAbsolute(link.target)) return 'its target is absolute';
  const resolved = posix.join(posix.dirname(link.path), link.target);
  if (!resolved.startsWith(pinnedStore))
    return `its target ${resolved} is outside ${pinnedStore}`;
  if (links.has(resolved)) return `its target ${resolved} is itself a link`;
  if (!files.has(resolved))
    return `its target ${resolved} is no tracked file in the store`;
  return undefined;
}

export function readFixtureTree(root: string): FixtureTree {
  const entries = trackedEntries(root);
  const stored = new Map<string, [string, ...string[]]>();
  const files = new Set<string>();
  for (const { mode, blob, path } of entries) {
    if (mode === '120000' || !path.startsWith(pinnedStore)) continue;
    const known = stored.get(blob);
    if (known) known.push(path);
    else stored.set(blob, [path]);
    files.add(path);
  }
  const symlinks = entries.filter(({ mode }) => mode === '120000');
  // A link's blob is its target.
  const targets = readBlobTexts(
    root,
    symlinks.map(({ blob }) => blob),
  );
  const links = symlinks.map(({ blob, path }) => ({
    path,
    // A blob Git did not print reads as no target, which linkProblem names.
    target: targets.get(blob) ?? '',
  }));
  const linked = new Set(links.map(({ path }) => path));
  const found = entries.flatMap(({ mode, blob, path }) => {
    const candidates = stored.get(blob);
    if (mode === '120000' || path.startsWith(pinnedStore) || !candidates)
      return [];
    const pinned = pinnedFor(path, candidates);
    return [
      { path, pinned, target: posix.relative(posix.dirname(path), pinned) },
    ];
  });
  return {
    copies: found.filter(({ path }) => path !== boundCopy.path),
    allowed: found.filter(({ path }) => path === boundCopy.path),
    links,
    linkProblems: links.flatMap((link) => {
      const problem = linkProblem(link, files, linked);
      return problem ? [`${link.path} -> ${link.target}: ${problem}`] : [];
    }),
  };
}
