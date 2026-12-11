// @vitest-environment node
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { covers, git, moduleFile, trackedModules } from './tracked-modules';

// Every JS or TS module Git tracks, in every directory and at the root, and
// every module link: a tracked link must point to a module Git tracks inside
// the repository. Restored from the base's legal-record-guard.test.ts
// (pbl-delete-legal-records), which deleted the guard that also ran over
// these modules; the cases are the base's.
const modules = trackedModules(process.cwd());
const { files } = modules;

describe('reads every JS or TS module Git tracks', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'tracked-module-links-'));
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));

  it('in every directory and at the root, configuration included', () => {
    const tracked = git(process.cwd(), 'ls-files', '-z').filter((path) =>
      moduleFile.test(path),
    );
    const directories = new Set(
      tracked
        .filter((path) => path.includes('/'))
        .map((path) => path.split('/')[0]),
    );
    expect(directories.size).toBeGreaterThan(5);
    for (const directory of directories)
      expect(
        [...files.keys()].some((path) => path.startsWith(`${directory}/`)),
        directory,
      ).toBe(true);
    for (const config of [
      'next.config.ts',
      'playwright.config.ts',
      'eslint.config.mjs',
      'postcss.config.js',
    ])
      expect(files.has(config), config).toBe(true);
    expect(modules.problems).toEqual([]);
    for (const path of tracked) expect(covers(modules, path), path).toBe(true);
    for (const target of modules.links.values())
      expect(files.has(target), target).toBe(true);
  });

  // dedup-s1: a module can be a tracked link (a fixture into the pinned
  // store). A link is not enumerated as its own module: its target is, and
  // the target must itself be enumerated.
  const repository = (name: string, build: (root: string) => void) => {
    const root = join(scratch, name);
    mkdirSync(root);
    git(root, 'init', '-q');
    build(root);
    return root;
  };
  const write = (root: string, path: string, text: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const link = (root: string, path: string, target: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    symlinkSync(target, join(root, path));
  };

  it('covers a tracked link to a tracked module by its target, which is read', () => {
    const root = repository('linked', (root) => {
      write(root, 'pinned/bibliography.mjs', 'export const sources = [];\n');
      link(root, 'feats/bibliography.mjs', '../pinned/bibliography.mjs');
      git(root, 'add', '.');
    });
    const modules = trackedModules(root);
    expect([...modules.files.keys()]).toEqual(['pinned/bibliography.mjs']);
    expect([...modules.links]).toEqual([
      ['feats/bibliography.mjs', 'pinned/bibliography.mjs'],
    ]);
    expect(modules.problems).toEqual([]);
    for (const path of ['feats/bibliography.mjs', 'pinned/bibliography.mjs'])
      expect(covers(modules, path), path).toBe(true);
  });

  it.each([
    [
      'to an untracked file',
      (root: string) => {
        link(root, 'lib/link.ts', 'real.ts');
        git(root, 'add', 'lib/link.ts');
        write(root, 'lib/real.ts', 'export {};\n');
      },
      'lib/link.ts: links to lib/real.ts, which is not a module Git tracks',
    ],
    [
      'outside the repository',
      (root: string) => {
        link(root, 'lib/link.ts', '../../outside.ts');
        git(root, 'add', '.');
      },
      'lib/link.ts: links to ../outside.ts, outside the repository',
    ],
    [
      'to a directory',
      (root: string) => {
        write(root, 'lib/dir/index.ts', 'export {};\n');
        link(root, 'lib/link.ts', 'dir');
        git(root, 'add', '.');
      },
      'lib/link.ts: links to lib/dir, which is not a module Git tracks',
    ],
    [
      'to a file that is not a module',
      (root: string) => {
        write(root, 'lib/data.json', '{}\n');
        link(root, 'lib/link.mjs', 'data.json');
        git(root, 'add', '.');
      },
      'lib/link.mjs: links to lib/data.json, which is not a module Git tracks',
    ],
    [
      'to another link',
      (root: string) => {
        write(root, 'lib/real.ts', 'export {};\n');
        link(root, 'lib/middle.ts', 'real.ts');
        link(root, 'lib/link.ts', 'middle.ts');
        git(root, 'add', '.');
      },
      'lib/link.ts: links to lib/middle.ts, which is not a module Git tracks',
    ],
  ])('fails a link %s, by name', (name, build, problem) => {
    const modules = trackedModules(
      repository(name.replaceAll(' ', '-'), build),
    );
    expect(modules.problems).toEqual([problem]);
    const path = problem.slice(0, problem.indexOf(':'));
    expect(covers(modules, path), path).toBe(false);
  });
});
