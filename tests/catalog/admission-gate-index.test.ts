// @vitest-environment node
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { indexProblems, readIndexRows } from './doc-pointers';

const indexPath = 'docs/catalog-import/admission-gate.md';

describe('the admission gate’s index', () => {
  it('resolves every pointer of the committed index', () => {
    const markdown = readFileSync(indexPath, 'utf8');
    expect(readIndexRows(markdown).length).toBeGreaterThan(0);
    expect(indexProblems(markdown, process.cwd())).toEqual([]);
  });
});

describe('an index with a pointer that does not resolve', () => {
  // A tree of one module and one test file, and an index over it.
  const root = mkdtempSync(join(tmpdir(), 'admission-gate-index-'));
  const files: Record<string, string> = {
    'scripts/gate.ts': [
      'export function decide() {}',
      'const limit = 1;',
      'export type Outcome = "admitted";',
      'class Ledger {}',
      'export { limit, Ledger };',
    ].join('\n'),
    'tests/gate.test.ts': [
      "import { describe, it } from 'vitest';",
      "describe('the gate', () => {",
      "  it('admits a row', () => {});",
      "  it.each([1])('holds row %s', () => {});",
      '});',
    ].join('\n'),
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const index = (...rows: string[]) =>
    [
      '# Index',
      '',
      '## Outcomes',
      '',
      '| Question | Decided in | Shown by |',
      '| --- | --- | --- |',
      ...rows,
      '',
    ].join('\n');

  it('resolves names of each declared kind and titles with their describe chain', () => {
    expect(
      indexProblems(
        index(
          '| Which list? | `scripts/gate.ts`: `decide`, `limit`, `Outcome`, `Ledger` | `tests/gate.test.ts`: `admits a row`<br>`tests/gate.test.ts`: `the gate > holds row %s` |',
          '| Which other list? | `scripts/gate.ts`: `decide` | no test |',
        ),
        root,
      ),
    ).toEqual([]);
  });

  it.each([
    [
      'a missing module',
      '| Which list? | `scripts/absent.ts`: `decide` | no test |',
      'Outcomes: "Which list?" (line 7): no module scripts/absent.ts.',
    ],
    [
      'an undeclared name',
      '| Which list? | `scripts/gate.ts`: `decide`, `admit` | no test |',
      'Outcomes: "Which list?" (line 7): scripts/gate.ts declares no admit.',
    ],
    [
      'a missing test file',
      '| Which list? | `scripts/gate.ts`: `decide` | `tests/absent.test.ts`: `admits a row` |',
      'Outcomes: "Which list?" (line 7): no test file tests/absent.test.ts.',
    ],
    [
      'a title the test file does not hold',
      '| Which list? | `scripts/gate.ts`: `decide` | `tests/gate.test.ts`: `admits a held row` |',
      'Outcomes: "Which list?" (line 7): tests/gate.test.ts has no case admits a held row.',
    ],
    [
      'an empty Question cell',
      '|  | `scripts/gate.ts`: `decide` | no test |',
      'Outcomes: "" (line 7): empty Question cell.',
    ],
    [
      'an empty Decided in cell',
      '| Which list? |  | no test |',
      'Outcomes: "Which list?" (line 7): empty Decided in cell.',
    ],
    [
      'an empty Shown by cell',
      '| Which list? | `scripts/gate.ts`: `decide` |  |',
      'Outcomes: "Which list?" (line 7): empty Shown by cell.',
    ],
  ])('refuses %s, naming the row', (_kind, row, problem) => {
    expect(indexProblems(index(row), root)).toEqual([problem]);
  });
});
