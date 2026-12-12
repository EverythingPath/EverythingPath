import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['childNode'];
const allowed = new Set([
  'p',
  'br',
  'hr',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'sup',
  'sub',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'blockquote',
  'code',
  'pre',
]);
const discard = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'template',
  'svg',
  'math',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'img',
  'video',
  'audio',
]);
const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const unavailable = 'Reference unavailable';

// A description's text renders by one walk over each text node, left to
// right, matching at each position the first form that starts there, each by
// the grammar of its source:
// - a catalog link, the pattern links always had,
//   `@(UUID|Compendium)\[[^\]]+\](\{[^}]*\})?`, rendered as before; inside
//   its label (inside its anchor) a link stays text, as it always did;
// - PF1's roll table draw (pinned `module/chat/text-enrichers.mjs`),
//   `@Draw\[(?<ident>.*?)\](?:\{(?<label>.*?)\})?`: its label, else
//   "Reference unavailable";
// - PF1's inline roll (pinned `module/utils/lib.mjs:630`),
//   `\[\[(\/[a-zA-Z]+\s)?(.*?)(]{2,3})(?:{([^}]+)})?`, a third `]` closing a
//   bracketed term; a formula holding `[[` is no roll (an unclosed roll
//   before another). A `/r` or `/roll` roll renders as its label, else its
//   formula without the `# flavour`, unless that is empty, unbalanced or
//   reads roll data;
// - any other enricher, `@Word[ident]` and an optional `{label}` in the
//   draw's form, stays as written: from its start to its end no draw and no
//   roll renders, and a catalog link that starts there renders as the base
//   gives it (its own extent, which may pass the enricher's end, and its
//   label as written).
// So a text in which no draw and no roll renders reads as the base gave it.
// A label renders by the same walk. A candidate that does not match or does
// not render gives its first character as written and the walk goes on at
// the next, so a form after it reads as it would alone. A label holds no
// `}` and every label closes with one, so no form inside a label has a
// label: at most two walks nest (a text and a label).

/** PF1's `.` matches none of these: a draw's or roll's line ends at one. */
const lineBreaks = '\n\r\u2028\u2029';
const isLineBreak = (char: string) => char !== '' && lineBreaks.includes(char);
const isLetter = (char: string) => /^[A-Za-z]$/.test(char);
const isWhitespace = (char: string) => /^\s$/.test(char);
const isRollStop = (text: string, index: number) =>
  isLineBreak(text.charAt(index)) ||
  ['[[', ']]'].includes(text.slice(index, index + 2));

/** What a walk seeks: the next `]`, `}`, line break, or end of a formula. */
const soughtBy = {
  bracket: (text: string, index: number) => text.charAt(index) === ']',
  brace: (text: string, index: number) => text.charAt(index) === '}',
  lineBreak: (text: string, index: number) => isLineBreak(text.charAt(index)),
  rollStop: isRollStop,
};
type Sought = keyof typeof soughtBy;

/** Where a text is, which decides the forms it renders. */
type Context =
  /** A text node, or a draw's or roll's label. */
  | 'running'
  /** A catalog link's label, inside its anchor: a link there stays text. */
  | 'linkLabel';

interface Scope {
  link: (uuid: string) => { key: string; name: string } | undefined;
  isTextReference: (uuid: string) => boolean;
  /**
   * Test instrumentation, unread by the importer: the characters the walks
   * read, every walk step, seek and peek.
   */
  meter: { visits: number };
}

interface Rendered {
  html: string;
  end: number;
}

class Walk {
  readonly #answers = new Map<Sought, Int32Array>();
  /** The end of the furthest unknown enricher begun so far. */
  #protectedUntil = 0;

  constructor(
    readonly text: string,
    readonly context: Context,
    readonly scope: Scope,
  ) {}

  /** The character at `index`, counted as read. */
  charAt(index: number) {
    this.scope.meter.visits++;
    return this.text.charAt(index);
  }

  /**
   * The first index at or after `start` where `sought` holds, or -1. Every
   * answer is kept (as the answer plus two; zero is unknown), so each
   * character is read at most once for each kind, wherever the starts move.
   */
  seek(sought: Sought, start: number) {
    const answers = this.#getOrAllocateAndStoreAnswers(sought);
    let index = start;
    while (
      index < this.text.length &&
      answers[index] === 0 &&
      !soughtBy[sought](this.text, index)
    ) {
      this.scope.meter.visits++;
      index++;
    }
    const found = this.#answerAt(answers, index);
    answers.fill(found + 2, start, index + 1);
    return found;
  }

  /** Whether `at` lies inside an unknown enricher, where no draw or roll renders. */
  isProtected(at: number) {
    return at < this.#protectedUntil;
  }

  /** Marks the text up to `end` as inside an unknown enricher. */
  protectUntil(end: number) {
    this.#protectedUntil = Math.max(this.#protectedUntil, end);
  }

  /** As `seek`, but -1 when a line break comes first. */
  seekOnLine(sought: Sought, start: number) {
    const found = this.seek(sought, start);
    const lineBreak = this.seek('lineBreak', start);
    return found !== -1 && (lineBreak === -1 || found < lineBreak) ? found : -1;
  }

  render() {
    let html = '';
    let plainStart = 0;
    let at = 0;
    while (at < this.text.length) {
      this.scope.meter.visits++;
      const form = renderFormAt(this, at);
      if (!form) {
        at++;
        continue;
      }
      html += escapeHtml(this.text.slice(plainStart, at)) + form.html;
      plainStart = at = form.end;
    }
    return html + escapeHtml(this.text.slice(plainStart));
  }

  #getOrAllocateAndStoreAnswers(sought: Sought) {
    let answers = this.#answers.get(sought);
    if (!answers) {
      answers = new Int32Array(this.text.length + 1);
      this.#answers.set(sought, answers);
    }
    return answers;
  }

  #answerAt(answers: Int32Array, index: number) {
    const known = answers[index] ?? 0;
    if (known !== 0) return known - 2;
    if (index >= this.text.length) return -1;
    this.scope.meter.visits++;
    return index;
  }
}

const renderText = (text: string, context: Context, scope: Scope) =>
  new Walk(text, context, scope).render();

function renderFormAt(walk: Walk, at: number): Rendered | undefined {
  const char = walk.text.charAt(at);
  if (char === '@') return renderEnricherAt(walk, at);
  if (char !== '[' || walk.isProtected(at)) return undefined;
  return renderRollAt(walk, at);
}

/** `@Word[` at `at`: the word and the index after its `[`. */
function readEnricherWord(walk: Walk, at: number) {
  let index = at + 1;
  while (isLetter(walk.charAt(index))) index++;
  return index > at + 1 && walk.charAt(index) === '['
    ? { word: walk.text.slice(at + 1, index), open: index + 1 }
    : undefined;
}

const linkWords = new Set(['UUID', 'Compendium']);

function renderEnricherAt(walk: Walk, at: number): Rendered | undefined {
  const opening = readEnricherWord(walk, at);
  if (!opening) return undefined;
  if (linkWords.has(opening.word)) return renderLinkAt(walk, at, opening);
  const enricher = matchEnricher(walk, opening.open);
  if (!enricher) return undefined;
  if (opening.word !== 'Draw') {
    // An unknown enricher renders nothing itself: it gives its `@` as
    // written, and the walk goes on through it with draws and rolls held.
    walk.protectUntil(enricher.end);
    return undefined;
  }
  if (walk.isProtected(at)) return undefined;
  return { html: renderDraw(walk, enricher.label), end: enricher.end };
}

/** A catalog link by the pattern links always had, ident and label to the first `]` and `}`. */
function matchLink(walk: Walk, opening: { word: string; open: number }) {
  const close = walk.seek('bracket', opening.open);
  if (close <= opening.open) return undefined;
  const ident = walk.text.slice(opening.open, close);
  const labelClose =
    walk.charAt(close + 1) === '{' ? walk.seek('brace', close + 2) : -1;
  return {
    uuid: opening.word === 'Compendium' ? `Compendium.${ident}` : ident,
    label:
      labelClose === -1 ? undefined : walk.text.slice(close + 2, labelClose),
    end: labelClose === -1 ? close + 1 : labelClose + 1,
  };
}

function renderLinkAt(
  walk: Walk,
  at: number,
  opening: { word: string; open: number },
): Rendered | undefined {
  const link = matchLink(walk, opening);
  if (!link) return undefined;
  const html =
    walk.context === 'linkLabel'
      ? escapeHtml(walk.text.slice(at, link.end))
      : renderLink(walk, link, walk.isProtected(at));
  return { html, end: link.end };
}

function renderLink(
  walk: Walk,
  { uuid, label }: { uuid: string; label: string | undefined },
  isProtected: boolean,
) {
  // Asked of every link, labelled or not, so that a reference that refuses
  // (a stale reviewed non-catalog link) refuses in both forms; only a
  // labelled one is kept as its label.
  const isText = walk.scope.isTextReference(uuid);
  const shownLabel =
    label === undefined ? undefined : renderLinkLabel(walk, label, isProtected);
  if (shownLabel !== undefined && isText) return shownLabel;
  const resolved = walk.scope.link(uuid);
  const shown = shownLabel ?? escapeHtml(resolved?.name ?? unavailable);
  return resolved
    ? `<a href="catalog:${escapeHtml(resolved.key)}">${shown}</a>`
    : shown;
}

/** A link's label: as written inside an unknown enricher, else with its draws and rolls rendered. */
const renderLinkLabel = (walk: Walk, label: string, isProtected: boolean) =>
  isProtected ? escapeHtml(label) : renderText(label, 'linkLabel', walk.scope);

/** `[ident]{label}` in the draw's form: lazily, each on its line. */
function matchEnricher(walk: Walk, open: number) {
  const close = walk.seekOnLine('bracket', open);
  if (close === -1) return undefined;
  const labelClose =
    walk.charAt(close + 1) === '{' ? walk.seekOnLine('brace', close + 2) : -1;
  return labelClose === -1
    ? { label: undefined, end: close + 1 }
    : { label: walk.text.slice(close + 2, labelClose), end: labelClose + 1 };
}

/**
 * PF1 shows a draw's label, else (an empty one too) the table's name. No roll
 * table is a catalog entry, so it is never asked of `link`: without a label it
 * reads as an unresolved link does.
 */
const renderDraw = (walk: Walk, label: string | undefined) =>
  label ? renderText(label, walk.context, walk.scope) : unavailable;

/** `/letters` and one whitespace character at `at`: the command and its end. */
function readRollCommand(walk: Walk, at: number) {
  if (walk.charAt(at) !== '/') return undefined;
  let index = at + 1;
  while (isLetter(walk.charAt(index))) index++;
  return index > at + 1 && isWhitespace(walk.charAt(index))
    ? { name: walk.text.slice(at + 1, index), end: index + 1 }
    : undefined;
}

/** A roll's `{label}` at `at`: to the first `}`, not empty, any character. */
function matchRollLabel(walk: Walk, at: number) {
  if (walk.charAt(at) !== '{') return undefined;
  const close = walk.seek('brace', at + 1);
  return close > at + 1
    ? { text: walk.text.slice(at + 1, close), end: close + 1 }
    : undefined;
}

/** A formula's end from `start`: its first `]]` on the line, before any `[[`, and a third `]`. */
function matchRollClose(walk: Walk, start: number) {
  const close = walk.seek('rollStop', start);
  if (close === -1 || walk.charAt(close) !== ']') return undefined;
  const hasThird = walk.charAt(close + 2) === ']';
  return { close, hasThird, end: close + (hasThird ? 3 : 2) };
}

/** PF1's inline roll at `at`, its formula holding no `[[`. */
function matchRoll(walk: Walk, at: number) {
  if (walk.charAt(at + 1) !== '[') return undefined;
  const command = readRollCommand(walk, at + 2);
  const start = command?.end ?? at + 2;
  const closing = matchRollClose(walk, start);
  if (!closing) return undefined;
  const label = matchRollLabel(walk, closing.end);
  return {
    command: command?.name,
    formula:
      walk.text.slice(start, closing.close) + (closing.hasThird ? ']' : ''),
    label: label?.text,
    end: label?.end ?? closing.end,
  };
}

const hasBalancedBrackets = (formula: string) => {
  let depth = 0;
  for (const char of formula)
    if (char === '[') depth++;
    else if (char === ']' && --depth < 0) return false;
  return depth === 0;
};

/**
 * A deferred roll's text (`/r` or `/roll`, the commands the corpus uses), or
 * undefined. Foundry shows its label, else its formula without the
 * `# flavour` that captions the chat card; a formula that reads roll data
 * (`@`) needs a character's values, so without a label the roll is not
 * rendered, nor is an empty or unbalanced one, nor any other roll.
 */
function renderRoll(
  walk: Walk,
  roll: NonNullable<ReturnType<typeof matchRoll>>,
) {
  const { command, formula, label } = roll;
  if (command === undefined || !/^r(?:oll)?$/i.test(command)) return undefined;
  if (label !== undefined) return renderText(label, walk.context, walk.scope);
  walk.scope.meter.visits += formula.length;
  const shown = (formula.split('#', 1)[0] ?? '').trim();
  return shown === '' || shown.includes('@') || !hasBalancedBrackets(shown)
    ? undefined
    : escapeHtml(shown);
}

function renderRollAt(walk: Walk, at: number): Rendered | undefined {
  const roll = matchRoll(walk, at);
  const html = roll && renderRoll(walk, roll);
  return roll && html !== undefined ? { html, end: roll.end } : undefined;
}

export function sanitizeDescription({
  html,
  link,
  isTextReference = () => false,
  meter = { visits: 0 },
}: {
  html: string;
  link: (uuid: string) => { key: string; name: string } | undefined;
  /**
   * A link to a non-catalog reference, kept as its label when it has one
   * (#738); asked of every link, so it may refuse one, labelled or not.
   */
  isTextReference?: (uuid: string) => boolean;
  /** Counts the characters the walks read; a test passes one to read it. */
  meter?: { visits: number };
}): string {
  const scope: Scope = { link, isTextReference, meter };
  function render(node: Node): string {
    if (node.nodeName === '#text' && 'value' in node)
      return renderText(node.value, 'running', scope);
    if (!('tagName' in node) || discard.has(node.tagName)) return '';
    const body = node.childNodes.map(render).join('');
    if (node.tagName === 'a') {
      const href = node.attrs.find((attr) => attr.name === 'href')?.value;
      if (href) {
        try {
          const url = new URL(href);
          if (['http:', 'https:'].includes(url.protocol))
            return `<a href="${escapeHtml(url.href)}">${body}</a>`;
        } catch {
          /* Relative and malformed upstream links lose their target. */
        }
      }
      return body;
    }
    if (!allowed.has(node.tagName)) return body;
    return `<${node.tagName}>${body}${['br', 'hr'].includes(node.tagName) ? '' : `</${node.tagName}>`}`;
  }
  return parseFragment(html).childNodes.map(render).join('');
}
