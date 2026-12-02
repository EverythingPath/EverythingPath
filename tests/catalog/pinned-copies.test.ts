// @vitest-environment node
import { expect, it } from 'vitest';
import {
  boundCopy,
  readFixtureTree,
} from '../../scripts/catalog/link-pinned-copies';

// Fixture trees made before the pinned store existed copied upstream files into
// their own folders. Every such copy that remains is a relative link into the
// store (tests/fixtures/pinned/README.md, "Links into the store"), and new
// tests read the store, so a fixture folder holds no copy: only the bound copy
// stays a file.
const tree = readFixtureTree(process.cwd());

it('holds no per-batch copy of a pinned file', () => {
  expect(
    tree.copies.map(({ path, pinned }) => `${path} (${pinned})`),
    'A fixture file under tests/fixtures/ is byte-identical to a pinned file: read the store, or replace the file by a relative link to its pinned file',
  ).toEqual([]);
});

it('keeps the one bound copy as a file, with its reason', () => {
  expect(tree.allowed.map(({ path }) => path)).toEqual([boundCopy.path]);
  expect(boundCopy.reason).toMatch(/verification projection/);
});

it('links only to a tracked file in the store, by a relative path, and the store holds no link', () => {
  expect(tree.linkProblems).toEqual([]);
});
