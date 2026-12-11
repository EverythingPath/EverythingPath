// @vitest-environment node
// sanitize-draw-rolls (PRD #251): how the sanitizer renders PF1's `@Draw`
// enricher and Foundry's deferred inline roll, beside the catalog links it
// already renders, and that every form it does not know stays as it was.
// The grammar is root's (fix round 2, amendment 1): each form by its
// source's pattern, one walk, a candidate that does not render giving its
// first character. A reference written from that grammar with the source
// patterns as regular expressions checks the scanner on every pair of a
// fixed alphabet of fragments, and a meter bounds the characters it reads.
import { describe, expect, it } from 'vitest';
import { sanitizeDescription } from '../../scripts/catalog/sanitize';

const table = 'Compendium.pf-content.pf-tables.RollTable.PTr7AMWWOFwEcd98';
const haste = 'Compendium.pf1.spells.Item.s9amdo5398alb5p0';

/** The sanitized text and every UUID the sanitizer asked `link` for. */
function render(html: string) {
  const asked: string[] = [];
  const text = sanitizeDescription({
    html,
    link: (uuid) => {
      asked.push(uuid);
      return uuid === haste
        ? { key: 'pf1/s9amdo5398alb5p0', name: 'Haste' }
        : undefined;
    },
  });
  return { text, asked };
}

describe('a roll table draw (@Draw)', () => {
  it('with a label renders as its label, asking no link', () => {
    expect(render(`<p>Method 2: @Draw[${table}]{Resonant Powers}</p>`)).toEqual(
      { text: '<p>Method 2: Resonant Powers</p>', asked: [] },
    );
  });

  it('without a label renders as Reference unavailable, asking no link', () => {
    expect(render(`<p>Method 2, Variable: @Draw[${table}]</p>`)).toEqual({
      text: '<p>Method 2, Variable: Reference unavailable</p>',
      asked: [],
    });
  });

  it('with an empty label renders as one without a label', () => {
    expect(render(`<p>@Draw[${table}]{}</p>`).text).toBe(
      '<p>Reference unavailable</p>',
    );
  });

  it('escapes its label', () => {
    expect(render(`<p>@Draw[${table}]{Gems &amp; Jewels}</p>`).text).toBe(
      '<p>Gems &amp; Jewels</p>',
    );
  });

  it('renders in a list item and a table cell, and twice in one text node', () => {
    expect(
      render(
        `<ul><li>@Draw[${table}]{First}</li></ul><table><tr><td>@Draw[${table}]{Cell}</td></tr></table><p>@Draw[${table}]{A} or @Draw[${table}]</p>`,
      ).text,
    ).toBe(
      '<ul><li>First</li></ul><table><tbody><tr><td>Cell</td></tr></tbody></table><p>A or Reference unavailable</p>',
    );
  });

  it('without a `]` on its line is no draw and stays as it is', () => {
    expect(render(`<p>@Draw[${table} unclosed</p>`)).toEqual({
      text: `<p>@Draw[${table} unclosed</p>`,
      asked: [],
    });
    expect(render(`<p>@Draw[${table}\n]{Table}</p>`).text).toBe(
      `<p>@Draw[${table}\n]{Table}</p>`,
    );
  });

  it('reads its ident and label by the PF1 pattern: either may be empty, the ident may hold `[`', () => {
    expect(render('<p>@Draw[]{x} @Draw[] @Draw[a[b]{c}</p>').text).toBe(
      '<p>x Reference unavailable c</p>',
    );
  });

  it('takes its ident to the first `]` on its line, as PF1 reads it', () => {
    // PF1's `(?<ident>.*?)` holds `[`: an unclosed draw before a link takes
    // the link's ident and label as its own.
    expect(
      render(
        `<p>@Draw[${table} unclosed, then @UUID[${haste}]{Haste} and @Draw[${table}]{Table}</p>`,
      ),
    ).toEqual({ text: '<p>Haste and Table</p>', asked: [] });
  });

  it('with a label that does not close on its line renders without one', () => {
    expect(render(`<p>@Draw[${table}]{a\nb}</p>`).text).toBe(
      '<p>Reference unavailable{a\nb}</p>',
    );
  });

  it('renders a deferred roll in its label', () => {
    expect(
      render(`<p>@Draw[${table}]{[[/r d100]] on the table}</p>`).text,
    ).toBe('<p>d100 on the table</p>');
  });
});

describe('a deferred inline roll ([[/r …]], [[/roll …]])', () => {
  it('renders as its formula', () => {
    expect(
      render('<p>deals [[/r 3d6]] points of Strength damage</p>').text,
    ).toBe('<p>deals 3d6 points of Strength damage</p>');
    expect(render('<p>[[/roll 1d4+1]] nosoi</p>').text).toBe(
      '<p>1d4+1 nosoi</p>',
    );
  });

  it('with a label renders as its label', () => {
    expect(render('<p>[[/r 1d3]]{one to three} jann</p>').text).toBe(
      '<p>one to three jann</p>',
    );
  });

  it('reads its label to the first `}`: brackets, `{` and line breaks included', () => {
    expect(
      render('<p>[[/r 1d6]]{Damage [fire] {x\ny}, [[/r 1d6]]{}</p>').text,
    ).toBe('<p>Damage [fire] {x\ny, 1d6{}</p>');
  });

  it('renders after its command and any whitespace, a tab included', () => {
    expect(render('<p>deals [[/r\t3d6]] damage</p>').text).toBe(
      '<p>deals 3d6 damage</p>',
    );
  });

  it('renders a bracketed dice term, closed by a third bracket, as written', () => {
    expect(render('<p>takes [[/r 1d6[fire]]] damage</p>').text).toBe(
      '<p>takes 1d6[fire] damage</p>',
    );
  });

  it('reading roll data, renders its label and, without one, stays as it is', () => {
    expect(
      render('<p>[[/r 1d6 + @cl]]{Fire} and [[/r 1d6 + @cl]]</p>').text,
    ).toBe('<p>Fire and [[/r 1d6 + @cl]]</p>');
  });

  it('left unclosed, consumes nothing after it', () => {
    // The base sanitizer (684599114) renders this text node as
    // `<p>[[/r 1d6 unclosed, then [[/r 2d6]] and <a href="catalog:pf1/s9amdo5398alb5p0">Haste</a></p>`.
    expect(
      render(`<p>[[/r 1d6 unclosed, then [[/r 2d6]] and @UUID[${haste}]</p>`)
        .text,
    ).toBe(
      '<p>[[/r 1d6 unclosed, then 2d6 and <a href="catalog:pf1/s9amdo5398alb5p0">Haste</a></p>',
    );
  });

  it('with flavour text renders as its formula without the flavour', () => {
    expect(
      render('<p>takes [[/r 1d6 # Fire]] points of fire damage</p>').text,
    ).toBe('<p>takes 1d6 points of fire damage</p>');
  });

  it('renders in a paragraph, a list item and a table cell, and twice in one text node', () => {
    expect(
      render(
        '<p>roll [[/r d100]] now</p><ul><li>[[/r 1d4]]</li></ul><table><tr><th>d% [[/r d100]]</th><td>[[/r 1d3]] or [[/r 1d4+1]]</td></tr></table>',
      ).text,
    ).toBe(
      '<p>roll d100 now</p><ul><li>1d4</li></ul><table><tbody><tr><th>d% d100</th><td>1d3 or 1d4+1</td></tr></tbody></table>',
    );
  });

  it('leaves a malformed one, and every other roll, as it is', () => {
    for (const kept of [
      '[[/r d100]',
      '[[/r ]]',
      '[[/r]]',
      '[[/d 2d6]]',
      '[[/gmr 1d20]]',
      '[[/r 1d6[fire]]',
      '[[/r 1d6\n]]',
      '[[1d6]]',
      '[[@abilities.int.mod]]',
      '[[10[Base] + 2[SL] + 2[CAM]]]',
    ])
      expect(render(`<p>a ${kept} b</p>`).text).toBe(`<p>a ${kept} b</p>`);
  });

  it('leaves one that markup splits across text nodes as it is', () => {
    expect(render('<p>[[/r <b>1d20</b>]]{Roll}</p>').text).toBe(
      '<p>[[/r <b>1d20</b>]]{Roll}</p>',
    );
  });
});

describe('every other form', () => {
  it('a catalog link (@UUID) renders as before', () => {
    expect(
      render(
        `<p>@UUID[${haste}]{Hasted} @UUID[${haste}] @UUID[Compendium.pf1.spells.Item.missing]{Gone} @UUID[Compendium.pf1.spells.Item.missing]</p>`,
      ),
    ).toEqual({
      text: '<p><a href="catalog:pf1/s9amdo5398alb5p0">Hasted</a> <a href="catalog:pf1/s9amdo5398alb5p0">Haste</a> Gone Reference unavailable</p>',
      asked: [
        haste,
        haste,
        'Compendium.pf1.spells.Item.missing',
        'Compendium.pf1.spells.Item.missing',
      ],
    });
  });

  it('an enricher the sanitizer does not know stays as it is', () => {
    const kept =
      '<p>@Distance[60 ft;dual] @Toggle[Luckbringer] @Condition[paralyzed;info] @Weight[10;dual] @Heal[4d8+7;dual;card] @Save[will;dc=23]</p>';
    expect(render(kept)).toEqual({ text: kept, asked: [] });
  });

  it('an enricher the sanitizer does not know keeps a roll in its label', () => {
    // The base sanitizer (684599114) renders it unchanged.
    const kept =
      '<p>@Example[t]{[[/r 1d6]]} and @Action[attack]{[[/r 1d8]]}</p>';
    expect(render(kept)).toEqual({ text: kept, asked: [] });
  });

  it('a catalog link renders a deferred roll in its label', () => {
    expect(
      render(`<p>@UUID[${haste}]{[[/r 1d4]] rounds of haste}</p>`).text,
    ).toBe(
      '<p><a href="catalog:pf1/s9amdo5398alb5p0">1d4 rounds of haste</a></p>',
    );
  });
});

/** Links resolve when their UUID holds "hit"; `text` is a text reference. */
function renderProbe(text: string, meter?: { visits: number }) {
  return sanitizeDescription({
    html: `<p>${text}</p>`,
    link: (uuid) =>
      uuid.includes('hit')
        ? { key: `k/${uuid}`, name: `N(${uuid})` }
        : undefined,
    isTextReference: (uuid) => uuid === 'text',
    meter,
  });
}

describe("the reviewers' probes of rounds 1 and 2", () => {
  it.each([
    // Round 1: a tab after the command, a bracketed term, roll data with a label.
    ['[[/r\t1d6]] [[/r 1d6[fire]]] [[/r @cl]]{Fire}', '1d6 1d6[fire] Fire'],
    // Round 1: an unclosed draw, then a valid one (PF1 reads one draw).
    ['@Draw[t unclosed, then @Draw[t]{Table}', 'Table'],
    // Round 1: a roll in a rendered link's label renders.
    ['@UUID[hit]{[[/r 1d4]] rounds}', '<a href="catalog:k/hit">1d4 rounds</a>'],
    // Round 2: a roll label holds brackets.
    ['[[/r @cl]]{Fire [critical]}', 'Fire [critical]'],
    ['[[/r 1d6]]{Fire [critical]}', 'Fire [critical]'],
    ['[[/r 1d6]]{Damage [fire]}', 'Damage [fire]'],
    // Round 2: an unclosed roll before a draw leaves the draw as alone.
    [
      '[[/r unclosed, see [@Draw[t]]',
      '[[/r unclosed, see [Reference unavailable]',
    ],
    ['[[/r 1d6 then [@Draw[t]]', '[[/r 1d6 then [Reference unavailable]'],
    // Round 2: a draw's label holds a link, which resolves.
    ['@Draw[t]{See @UUID[hit]}', 'See <a href="catalog:k/hit">N(hit)</a>'],
  ])('%j', (text, shown) => {
    expect(renderProbe(text)).toBe(`<p>${shown}</p>`);
  });

  // An unknown enricher reads as on the base (684599114): its links resolve,
  // its rolls stay as written.
  it.each([
    [
      '@Example[t]{@UUID[hit] and [[/r 1d6]]}',
      '<p>@Example[t]{<a href="catalog:k/hit">N(hit)</a> and [[/r 1d6]]}</p>',
    ],
    [
      '@Example[t]{[[/r 1d6]] and @UUID[hit]}',
      '<p>@Example[t]{[[/r 1d6]] and <a href="catalog:k/hit">N(hit)</a>}</p>',
    ],
    [
      '@Example[t]{[[/r 1d6]]} and @Action[attack]{[[/r 1d8]]}',
      '<p>@Example[t]{[[/r 1d6]]} and @Action[attack]{[[/r 1d8]]}</p>',
    ],
    [
      '@Example[t]{see @UUID[hit]}',
      '<p>@Example[t]{see <a href="catalog:k/hit">N(hit)</a>}</p>',
    ],
    // Round 3: a link that starts inside an unknown enricher keeps its own
    // extent, past the enricher's end, and its label as written.
    ['@Foo[a@UUID[hit]{a\nb}', '<p>@Foo[a<a href="catalog:k/hit">a\nb</a></p>'],
    [
      '@Foo[@UUID[hit]{one\ntwo}',
      '<p>@Foo[<a href="catalog:k/hit">one\ntwo</a></p>',
    ],
    [
      '@Foo[a]{@UUID[hit} tail]',
      '<p>@Foo[a]{<a href="catalog:k/hit} tail">N(hit} tail)</a></p>',
    ],
    [
      '@Foo[a@Compendium[pack.hit]{a\nb}',
      '<p>@Foo[a<a href="catalog:k/Compendium.pack.hit">a\nb</a></p>',
    ],
    [
      '@Foo[@Compendium[pack.hit]{one\ntwo}',
      '<p>@Foo[<a href="catalog:k/Compendium.pack.hit">one\ntwo</a></p>',
    ],
    [
      '@Foo[a]{@Compendium[pack.hit} tail]',
      '<p>@Foo[a]{<a href="catalog:k/Compendium.pack.hit} tail">N(Compendium.pack.hit} tail)</a></p>',
    ],
  ])('%j reads as on the base', (text, base) => {
    expect(renderProbe(text)).toBe(base);
  });
});

describe('a text holding only catalog links', () => {
  // Each literal is the base sanitizer's (684599114) output, run in a
  // scratch copy (R/sanitize-draw-rolls/grammar-check-r2.txt and its like).
  it.each([
    ['@UUID[hit[b]', '<p><a href="catalog:k/hit[b">N(hit[b)</a></p>'],
    ['@UUID[hit]{}', '<p><a href="catalog:k/hit"></a></p>'],
    ['@UUID[miss]{}', '<p></p>'],
    [
      '@UUID[hit]{see @UUID[hit2]}',
      '<p><a href="catalog:k/hit">see @UUID[hit2]</a></p>',
    ],
    // The depth: a link's label holds no `}`, so a link in it has no label.
    [
      '@UUID[hit]{see @UUID[hit2]{two}}',
      '<p><a href="catalog:k/hit">see @UUID[hit2]{two</a>}</p>',
    ],
    ['@UUID[hit]{a\nb}', '<p><a href="catalog:k/hit">a\nb</a></p>'],
    ['@UUID[hit\nx]', '<p><a href="catalog:k/hit\nx">N(hit\nx)</a></p>'],
    [
      '@Compendium[pack.hit]{Pack} and @UUID[miss]',
      '<p><a href="catalog:k/Compendium.pack.hit">Pack</a> and Reference unavailable</p>',
    ],
    ['@UUID[text]{Kept} @UUID[text]', '<p>Kept Reference unavailable</p>'],
    [
      '@UUID[hit]{a @Foo[b]{c} d}',
      '<p><a href="catalog:k/hit">a @Foo[b]{c</a> d}</p>',
    ],
    ['@UUID[] @UUID[hit', '<p>@UUID[] @UUID[hit</p>'],
    [
      '@UUID[hit]{unclosed @UUID[hit2]',
      '<p><a href="catalog:k/hit">N(hit)</a>{unclosed <a href="catalog:k/hit2">N(hit2)</a></p>',
    ],
  ])('%j reads as on the base', (text, base) => {
    expect(renderProbe(text)).toBe(base);
  });
});

// The base's own replacement (684599114 `scripts/catalog/sanitize.ts:76-99`,
// copied): its one link pattern over the whole text node, leftmost first,
// the rest escaped. Wherever no draw and no roll renders, the scanner's
// output equals it.
function baseRenderText(value: string): string {
  return value
    .split(/(@(?:UUID|Compendium)\[[^\]]+\](?:\{[^}]*\})?)/g)
    .map((part) => {
      const match = /^@(UUID|Compendium)\[([^\]]+)\](?:\{([^}]*)\})?$/.exec(
        part,
      );
      if (!match) return escapeText(part);
      const uuid =
        match[1] === 'Compendium' ? `Compendium.${match[2]}` : (match[2] ?? '');
      const textReference = uuid === 'text';
      if (match[3] !== undefined && textReference) return escapeText(match[3]);
      const resolved = resolveLink(uuid);
      const label = escapeText(
        match[3] ?? resolved?.name ?? 'Reference unavailable',
      );
      return resolved
        ? `<a href="catalog:${escapeText(resolved.key)}">${label}</a>`
        : label;
    })
    .join('');
}

// The reference: root's grammar (fix round 2, amendment 1, with round 3's
// invariant), each form by its source's pattern as a regular expression,
// independent of the scanner's code. Its inputs are short, so its patterns
// may backtrack. It counts the draws and rolls it renders.
const referencePatterns = {
  // The base sanitizer's (684599114) link pattern.
  link: /@(UUID|Compendium)\[([^\]]+)\](?:\{([^}]*)\})?/y,
  // PF1's, pinned `module/chat/text-enrichers.mjs:1206`.
  draw: /@Draw\[(.*?)\](?:\{(.*?)\})?/y,
  // PF1's, pinned `module/utils/lib.mjs:630`.
  roll: /\[\[(\/[a-zA-Z]+\s)?(.*?)(]{2,3})(?:{([^}]+)})?/y,
  // Any other enricher, in the draw's form.
  enricher: /@([A-Za-z]+)\[(.*?)\](?:\{(.*?)\})?/y,
};
interface ReferenceWalk {
  text: string;
  context: 'running' | 'linkLabel';
  /** The end of the furthest unknown enricher begun so far. */
  protectedUntil: number;
  renders: { count: number };
}
type ReferenceForm = { end: number; html: string } | undefined;

const escapeText = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const resolveLink = (uuid: string) =>
  uuid.includes('hit') ? { key: `k/${uuid}`, name: `N(${uuid})` } : undefined;

function matchAt(pattern: RegExp, text: string, at: number) {
  pattern.lastIndex = at;
  return pattern.exec(text);
}

function referenceRender(
  text: string,
  context: ReferenceWalk['context'],
  renders: { count: number },
): string {
  const walk: ReferenceWalk = { text, context, protectedUntil: 0, renders };
  let html = '';
  let at = 0;
  while (at < text.length) {
    referenceProtect(walk, at);
    const form = referenceFormAt(walk, at);
    html += form ? form.html : escapeText(text.charAt(at));
    at = form ? form.end : at + 1;
  }
  return html;
}

/** An unknown enricher at `at` holds draws and rolls to its end. */
function referenceProtect(walk: ReferenceWalk, at: number) {
  const enricher = matchAt(referencePatterns.enricher, walk.text, at);
  if (enricher && !['UUID', 'Compendium', 'Draw'].includes(enricher[1] ?? ''))
    walk.protectedUntil = Math.max(
      walk.protectedUntil,
      at + enricher[0].length,
    );
}

function referenceFormAt(walk: ReferenceWalk, at: number): ReferenceForm {
  const link = referenceLinkAt(walk, at);
  if (link || at < walk.protectedUntil) return link;
  return referenceDrawAt(walk, at) ?? referenceRollAt(walk, at);
}

function referenceLinkAt(walk: ReferenceWalk, at: number): ReferenceForm {
  const link = matchAt(referencePatterns.link, walk.text, at);
  if (!link) return undefined;
  const html =
    walk.context === 'linkLabel'
      ? escapeText(link[0])
      : referenceLink(link, at < walk.protectedUntil, walk.renders);
  return { end: at + link[0].length, html };
}

function referenceDrawAt(walk: ReferenceWalk, at: number): ReferenceForm {
  const draw = matchAt(referencePatterns.draw, walk.text, at);
  if (!draw) return undefined;
  walk.renders.count++;
  const html = draw[2]
    ? referenceRender(draw[2], walk.context, walk.renders)
    : 'Reference unavailable';
  return { end: at + draw[0].length, html };
}

function referenceRollAt(walk: ReferenceWalk, at: number): ReferenceForm {
  const roll = matchAt(referencePatterns.roll, walk.text, at);
  const html = roll ? referenceRoll(roll, walk) : undefined;
  if (!roll || html === undefined) return undefined;
  walk.renders.count++;
  return { end: at + roll[0].length, html };
}

/** What the base gives a link; outside an unknown enricher its label's draws and rolls render. */
function referenceLink(
  match: RegExpExecArray,
  isProtected: boolean,
  renders: { count: number },
) {
  const [, kind, ident = '', label] = match;
  const uuid = kind === 'Compendium' ? `Compendium.${ident}` : ident;
  const labelOf = (written: string) =>
    isProtected
      ? escapeText(written)
      : referenceRender(written, 'linkLabel', renders);
  const shownLabel = label === undefined ? undefined : labelOf(label);
  if (shownLabel !== undefined && uuid === 'text') return shownLabel;
  const resolved = resolveLink(uuid);
  const shown =
    shownLabel ?? escapeText(resolved?.name ?? 'Reference unavailable');
  return resolved
    ? `<a href="catalog:${escapeText(resolved.key)}">${shown}</a>`
    : shown;
}

/** A label-less roll's formula: without `# flavour`, unless empty, unbalanced or reading roll data. */
function referenceFormula(formula: string, closing: string) {
  const written = closing.length === 3 ? `${formula}]` : formula;
  const shown = written.replace(/#.*$/, '').trim();
  let brackets = shown.replaceAll(/[^[\]]/g, '');
  while (brackets.includes('[]')) brackets = brackets.replaceAll('[]', '');
  return shown === '' || shown.includes('@') || brackets !== ''
    ? undefined
    : escapeText(shown);
}

/** Root's narrowings: no `[[` in a formula; `/r` and `/roll` only; a shown formula. */
function referenceRoll(match: RegExpExecArray, walk: ReferenceWalk) {
  const [, command = '', formula = '', closing = '', label] = match;
  if (formula.includes('[[') || !/^\/r(?:oll)?\s$/i.test(command))
    return undefined;
  return label === undefined
    ? referenceFormula(formula, closing)
    : referenceRender(label, walk.context, walk.renders);
}

describe('the scanner against the reference and the base', () => {
  const fragments = [
    'see ',
    '@Draw[t]{Table}',
    '@Draw[t]',
    '@Draw[t',
    '@Draw[t {Table}',
    '@Draw[t]{}',
    '@Draw[t[u]',
    '@Draw[]',
    '@Draw[t\nu]',
    '@Draw[t]{a\nb}',
    '[[/r 1d6]]',
    '[[/r 1d6]]{Fire}',
    '[[/r 1d6',
    '[[/r 1d6{Fire}',
    '[[/r 1d6 + @cl]]',
    '[[/r 1d6 + @cl]]{Fire}',
    '[[/r 1d6[fire]]]',
    '[[/r 1d6]]]',
    '[[/r 1d6]]{}',
    '[[/r 1d6]]{a\nb}',
    '[[/r 1d\n6]]',
    '[[/r 1d6 [[2d6]]',
    '[[/r 1d6 # Fire]]',
    '[[/roll 2d4]]',
    '[[/d 2d6]]',
    '[[/r\t1d4]]',
    '[[1d6]]',
    '[[1d6]]{Imm}',
    '@UUID[hit]',
    '@UUID[miss]',
    '@UUID[hit]{Haste}',
    '@UUID[miss]{Gone}',
    '@UUID[hit[b]',
    '@UUID[hit]{}',
    '@UUID[hit\nx]',
    '@UUID[hit]{a\nb}',
    '@Compendium[pack.hit]',
    '@UUID[text]{Kept}',
    '@UUID[]',
    '@Foo[a]',
    '@Foo[a]{b}',
    '@Foo[a',
    '@Foo[a\nb]',
    '@Foo[a]{b\nc}',
    '@Foo[a[b]',
    // An unknown enricher holding the start of a link that ends outside it,
    // with and without a line break in the link's label, and holding forms.
    '@Foo[a@UUID[hit]{a\nb}',
    '@Foo[@UUID[hit]{one}',
    '@Foo[a]{@UUID[hit} tail]',
    '@Foo[a]{@UUID[hit} tail]{x\ny}',
    '@Foo[a@Compendium[pack.hit]{a\nb}',
    '@Foo[a]{@Compendium[pack.hit} tail]',
    '@Foo[a]{@UUID[hit',
    '@Foo[@UUID[',
    '@Foo[a]{[[/r 1d6]]}',
    '@Foo[@Draw[t]{x}',
    '\n',
    ' ',
    '{',
    '}',
    '[',
    ']',
    '@',
    '[[',
    ']]',
  ];
  const labelHosts = [
    (label: string) => `@UUID[hit]{${label}}`,
    (label: string) => `@UUID[miss]{${label}}`,
    (label: string) => `@UUID[text]{${label}}`,
    (label: string) => `@Draw[t]{${label}}`,
    (label: string) => `[[/r 1d6]]{${label}}`,
    (label: string) => `[[1d6]]{${label}}`,
    (label: string) => `@Foo[a]{${label}}`,
  ];
  const pairs = fragments.flatMap((first) =>
    fragments.map((second) => first + second),
  );
  const texts = [
    ...pairs,
    ...labelHosts.flatMap((host) => fragments.map(host)),
    ...labelHosts.flatMap((host) => pairs.map(host)),
  ];

  it('renders every pair of fragments, and every fragment and pair in every label, as the reference does, and as the base does wherever the reference renders no draw and no roll', () => {
    // 64 fragments: 4096 pairs, 448 labelled fragments and 28672 labelled
    // pairs, 33216 texts; 15661 of them render no draw and no roll by the
    // reference.
    expect(texts).toHaveLength(33216);
    const fromReference: string[] = [];
    const fromBase: string[] = [];
    let withoutDrawOrRoll = 0;
    for (const text of texts) {
      const renders = { count: 0 };
      const reference = referenceRender(text, 'running', renders);
      const shown = renderProbe(text);
      if (shown !== `<p>${reference}</p>`) fromReference.push(text);
      if (renders.count > 0) continue;
      withoutDrawOrRoll++;
      if (shown !== `<p>${baseRenderText(text)}</p>`) fromBase.push(text);
    }
    expect(fromReference).toEqual([]);
    expect(fromBase).toEqual([]);
    expect(withoutDrawOrRoll).toBe(15661);
  });
});

describe('the characters the scan reads', () => {
  // Each malformed run repeats an opening form that never closes, or a `{`
  // after a closed form with no `}` anywhere, or alternates openers; the
  // scan reads each character a bounded number of times, so for every run
  // the count is at most eight times the length at 8, 16 and 32 KiB, and
  // grows no faster than the length.
  it.each([
    '@Draw[',
    '[[/r ',
    '[[',
    '@',
    '@Foo[',
    '@UUID[',
    '@A[[[[[[[[[',
    '@Draw[t]{',
    '@UUID[hit]{',
    '@Foo[a]{',
    '@Foo[a]{{{{',
    '[[/r 1]]{',
    '@Draw[t]{@Draw[',
    '@Draw[[[/r @Foo[{',
    '[[/r @Foo[a]{@UUID[',
    '@Foo[a]{[[/r 1]] @UUID[hit] ',
  ])('of a run of %j is at most eight per character', (unit) => {
    const perCharacter = [8192, 16384, 32768].map((size) => {
      const text = unit.repeat(Math.ceil(size / unit.length)).slice(0, size);
      const meter = { visits: 0 };
      renderProbe(text, meter);
      return meter.visits / size;
    });
    for (const visits of perCharacter) expect(visits).toBeLessThanOrEqual(8);
    expect(perCharacter[2]).toBeLessThanOrEqual((perCharacter[0] ?? 0) + 0.01);
  });
});
