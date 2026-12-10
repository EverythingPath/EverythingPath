import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

/**
 * The pointers of an index doc whose tables have three columns: a question,
 * where it is decided (`module`: `name`, …) and which test cases show it
 * (`test file`: `case title`, or `no test`). Several pointers in one cell
 * are separated by `<br>`. `docs/catalog-import/admission-gate.md` is such
 * a doc; `tests/catalog/admission-gate-index.test.ts` keeps it resolving.
 */
export type IndexRow = {
  /** The heading the row's table sits under, and the row's question. */
  section: string;
  question: string;
  line: number;
  decidedIn: string;
  shownBy: string;
};

const cellsOf = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());

const isDivider = (line: string) =>
  /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(line.trim());

/** Every body row of every three-column table, under its heading. */
export function readIndexRows(markdown: string): IndexRow[] {
  const rows: IndexRow[] = [];
  let section = '';
  let inTable = false;
  for (const [index, line] of markdown.split('\n').entries()) {
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) section = heading[1]!.trim();
    if (!line.trim().startsWith('|')) {
      inTable = false;
      continue;
    }
    if (isDivider(line)) {
      inTable = true;
      continue;
    }
    if (!inTable) continue;
    const [question = '', decidedIn = '', shownBy = ''] = cellsOf(line);
    rows.push({
      section,
      question,
      line: index + 1,
      decidedIn,
      shownBy,
    });
  }
  return rows;
}

const items = (cell: string) =>
  cell
    .split(/<br\s*\/?>/)
    .map((item) => item.trim())
    .filter(Boolean);

/** `` `path`: `a`, `b` `` → the path and its names. */
function parseDecided(item: string) {
  const match = /^`([^`]+)`:\s*(.+)$/.exec(item);
  if (!match) return undefined;
  const names = match[2]!.split(',').map((name) => name.trim());
  if (!names.every((name) => /^`[^`]+`$/.test(name))) return undefined;
  return { path: match[1]!, names: names.map((name) => name.slice(1, -1)) };
}

/** `` `path`: `title` `` (or ``` ``title`` ``` for a title with a backtick). */
function parseShown(item: string) {
  const match = /^`([^`]+)`:\s*(``?)(.+)\2$/.exec(item);
  if (!match) return undefined;
  return { path: match[1]!, title: match[3]!.trim() };
}

const parse = (path: string, source: string) =>
  ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);

/** The top-level `function`, `const`, `type` and `class` names a module declares. */
export function declaredNames(path: string, source: string): Set<string> {
  const names = new Set<string>();
  for (const statement of parse(path, source).statements) {
    if (
      (ts.isFunctionDeclaration(statement) ||
        ts.isClassDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement)) &&
      statement.name
    )
      names.add(statement.name.text);
    if (
      ts.isVariableStatement(statement) &&
      statement.declarationList.flags & ts.NodeFlags.Const
    )
      for (const declaration of statement.declarationList.declarations)
        if (ts.isIdentifier(declaration.name)) names.add(declaration.name.text);
  }
  return names;
}

const testFunctions = new Set(['describe', 'it', 'test']);

/** `describe`, `it.each([…])`, `test.skipIf(…)`: the call names a case. */
function isCaseCall(callee: ts.Expression): boolean {
  if (ts.isIdentifier(callee)) return testFunctions.has(callee.text);
  if (ts.isPropertyAccessExpression(callee))
    return isCaseCall(callee.expression);
  if (ts.isCallExpression(callee)) return isCaseCall(callee.expression);
  return false;
}

const isDescribe = (callee: ts.Expression): boolean =>
  ts.isIdentifier(callee)
    ? callee.text === 'describe'
    : ts.isPropertyAccessExpression(callee) || ts.isCallExpression(callee)
      ? isDescribe(callee.expression)
      : false;

/**
 * Each case title as the source writes it (the first argument of a
 * `describe`, `it` or `test` call, `.each`, `.skipIf` and the like
 * included), and each with its `describe` chain joined as Vitest joins it
 * (`outer > inner`).
 */
export function caseTitles(path: string, source: string): Set<string> {
  const titles = new Set<string>();
  const visit = (node: ts.Node, chain: readonly string[]) => {
    let next = chain;
    if (ts.isCallExpression(node) && isCaseCall(node.expression)) {
      const [first] = node.arguments;
      if (first && ts.isStringLiteralLike(first)) {
        titles.add(first.text);
        titles.add([...chain, first.text].join(' > '));
        if (isDescribe(node.expression)) next = [...chain, first.text];
      }
    }
    ts.forEachChild(node, (child) => visit(child, next));
  };
  visit(parse(path, source), []);
  return titles;
}

type Read = (path: string) => string | undefined;

/** A "Decided in" item's problem: unreadable, no module, or a name it lacks. */
function decidedProblems(item: string, read: Read): string[] {
  const decided = parseDecided(item);
  if (!decided) return [`unreadable Decided in pointer ${item}.`];
  const source = read(decided.path);
  if (source === undefined) return [`no module ${decided.path}.`];
  const declared = declaredNames(decided.path, source);
  return decided.names
    .filter((name) => !declared.has(name))
    .map((name) => `${decided.path} declares no ${name}.`);
}

/** A "Shown by" item's problem: unreadable, no test file, or no such case. */
function shownProblems(item: string, read: Read): string[] {
  const shown = parseShown(item);
  if (!shown) return [`unreadable Shown by pointer ${item}.`];
  const source = read(shown.path);
  if (source === undefined) return [`no test file ${shown.path}.`];
  return caseTitles(shown.path, source).has(shown.title)
    ? []
    : [`${shown.path} has no case ${shown.title}.`];
}

function rowProblems(row: IndexRow, read: Read): string[] {
  const cells = [
    ['Question', row.question],
    ['Decided in', row.decidedIn],
    ['Shown by', row.shownBy],
  ] as const;
  return [
    ...cells.flatMap(([column, cell]) =>
      cell ? [] : [`empty ${column} cell.`],
    ),
    ...items(row.decidedIn).flatMap((item) => decidedProblems(item, read)),
    ...(row.shownBy === 'no test'
      ? []
      : items(row.shownBy).flatMap((item) => shownProblems(item, read))),
  ];
}

/**
 * Every pointer of the index that does not resolve against the tree at
 * `root`, each problem naming its row: a missing module, a name it doesn't
 * declare, a missing test file, a title the file doesn't hold, an empty or
 * unreadable cell.
 */
export function indexProblems(markdown: string, root: string): string[] {
  const read: Read = (path) =>
    existsSync(join(root, path))
      ? readFileSync(join(root, path), 'utf8')
      : undefined;
  const rows = readIndexRows(markdown);
  if (!rows.length) return ['The index has no table rows.'];
  return rows.flatMap((row) =>
    rowProblems(row, read).map(
      (problem) =>
        `${row.section}: "${row.question}" (line ${row.line}): ${problem}`,
    ),
  );
}
