import { ACCENTS, DELIMS, FUNCS, LIMIT_FUNCS, MATRICES, NARY, SYMBOLS } from './equation-symbols';

/** The parsed equation as a small tree, before it is written as OMML. */
export type MathNode =
  | { t: 'text'; v: string; plain?: boolean }
  | { t: 'seq'; items: MathNode[] }
  | { t: 'frac'; num: MathNode; den: MathNode }
  | { t: 'script'; base: MathNode; sub?: MathNode; sup?: MathNode }
  | { t: 'rad'; deg?: MathNode; body: MathNode }
  | { t: 'nary'; chr: string; sub?: MathNode; sup?: MathNode; body: MathNode }
  | { t: 'delim'; open: string; close: string; body: MathNode; auto?: boolean }
  | { t: 'matrix'; rows: MathNode[][] }
  | { t: 'func'; name: MathNode; body: MathNode }
  | { t: 'lim'; base: MathNode; lim: MathNode }
  | { t: 'acc'; chr: string; body: MathNode }
  | { t: 'bar'; top: boolean; body: MathNode };

export class LatexError extends Error {}

const NARY_CHARS = new Set(Object.values(NARY));
const CLOSERS: Record<string, string> = { '(': ')', '[': ']' };
const EMPTY: MathNode = { t: 'seq', items: [] };

/** Typed brackets around a fraction part, script or root body only group it, as in Word's linear format. */
function unparen(n: MathNode): MathNode {
  return n.t === 'delim' && n.auto && n.open === '(' ? n.body : n;
}

/**
 * Cuts matrix content into rows of cells: cells end at a top-level `&`, rows at `\\` or `@`.
 * Braces and nested environments keep their separators.
 */
function splitCells(s: string): string[][] {
  const rows: string[][] = [[]];
  let depth = 0;
  let from = 0;
  const cut = (at: number, row: boolean) => {
    rows[rows.length - 1].push(s.slice(from, at));
    if (row) rows.push([]);
  };
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (c === '\\') {
      const m = /^[A-Za-z]+/.exec(s.slice(k + 1));
      if (m) {
        if (m[0] === 'begin') depth++;
        else if (m[0] === 'end') depth--;
        k += m[0].length;
      } else if (s[k + 1] === '\\' && depth === 0) {
        cut(k, true);
        from = k + 2;
        k++;
      } else k++;
    } else if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (depth === 0 && (c === '&' || c === '@')) {
      cut(k, c === '@');
      from = k + 1;
    }
  }
  cut(s.length, false);
  const filled = rows.filter((r, i) => i < rows.length - 1 || r.some(c => c.trim()));
  if (!filled.length) throw new LatexError('empty matrix');
  return filled;
}

export class LatexParser {
  private i = 0;
  constructor(private readonly s: string) {}

  parse(): MathNode {
    const body = this.seq(() => false);
    if (this.i < this.s.length) throw new LatexError('unbalanced');
    return body;
  }

  private seq(stop: () => boolean): MathNode {
    const items: MathNode[] = [];
    for (this.skip(); this.i < this.s.length && !stop() && this.s[this.i] !== '}'; this.skip()) {
      if (this.s[this.i] === '/' && items.length) {
        this.i++;
        const num = items.pop()!;
        this.skip();
        if (this.i >= this.s.length || this.s[this.i] === '}') throw new LatexError('missing denominator');
        items.push({ t: 'frac', num: unparen(num), den: unparen(this.scripted()) });
        continue;
      }
      items.push(this.scripted());
    }
    return { t: 'seq', items };
  }

  private scripted(): MathNode {
    const base = this.atom();
    if (base.t === 'nary' || base.t === 'func') return base;
    const { sub, sup } = this.scripts();
    return sub || sup ? { t: 'script', base, sub, sup } : base;
  }

  private scripts(): { sub?: MathNode; sup?: MathNode } {
    let sub: MathNode | undefined;
    let sup: MathNode | undefined;
    for (;;) {
      this.skip();
      const c = this.s[this.i];
      if (c === '_' && !sub) (this.i++, (sub = unparen(this.argument())));
      else if (c === '^' && !sup) (this.i++, (sup = unparen(this.argument())));
      else break;
    }
    return { sub, sup };
  }

  private argument(): MathNode {
    this.skip();
    if (this.s[this.i] === '{') return this.group();
    if (this.i >= this.s.length || this.s[this.i] === '}') throw new LatexError('missing argument');
    return this.atom();
  }

  private group(): MathNode {
    if (this.s[this.i] !== '{') throw new LatexError('expected group');
    this.i++;
    const body = this.seq(() => false);
    if (this.s[this.i] !== '}') throw new LatexError('unbalanced');
    this.i++;
    return body;
  }

  /** The text of a {...} group as typed, for \text and environment names. */
  private rawGroup(): string {
    this.skip();
    if (this.s[this.i] !== '{') throw new LatexError('expected group');
    let depth = 0;
    for (let k = this.i; k < this.s.length; k++) {
      if (this.s[k] === '\\') k++;
      else if (this.s[k] === '{') depth++;
      else if (this.s[k] === '}' && --depth === 0) {
        const text = this.s.slice(this.i + 1, k);
        this.i = k + 1;
        return text;
      }
    }
    throw new LatexError('unbalanced');
  }

  private skip() {
    while (this.s[this.i] === ' ') this.i++;
  }

  private name(): string {
    const m = /^[A-Za-z]+/.exec(this.s.slice(this.i));
    if (!m) return '';
    this.i += m[0].length;
    return m[0];
  }

  private delimiter(): string {
    this.skip();
    const c = this.s[this.i++];
    if (c === undefined) throw new LatexError('missing delimiter');
    if (c !== '\\') return c;
    const n = this.name();
    if (n) return DELIMS[n] ?? '|';
    const e = this.s[this.i++];
    return e === '{' || e === '}' ? e : e === '|' ? '‖' : '|';
  }

  private atom(): MathNode {
    this.skip();
    const c = this.s[this.i];
    if (c === undefined) throw new LatexError('unexpected end');
    if (c === '{') return this.group();
    if (Object.hasOwn(CLOSERS, c)) return this.bracketed(c);
    if (NARY_CHARS.has(c)) {
      this.i++;
      return this.naryBody(c);
    }
    if (c === '√') {
      this.i++;
      return { t: 'rad', body: unparen(this.argument()) };
    }
    if (c !== '\\') {
      this.i++;
      return { t: 'text', v: c };
    }
    this.i++;
    const n = this.name();
    if (!n) {
      const sym = this.s[this.i++];
      return { t: 'text', v: sym === ',' || sym === ';' || sym === ' ' || sym === ':' ? ' ' : (sym ?? '') };
    }
    return this.command(n);
  }

  private command(n: string): MathNode {
    if (n === 'frac' || n === 'dfrac' || n === 'tfrac') {
      const num = this.argument();
      const den = this.argument();
      return { t: 'frac', num, den };
    }
    if (n === 'sqrt') return this.root();
    if (Object.hasOwn(NARY, n)) return this.naryBody(NARY[n]);
    if (n === 'left') return this.leftRight();
    if (n === 'text' || n === 'mathrm' || n === 'textrm' || n === 'operatorname') return { t: 'text', v: this.rawGroup(), plain: true };
    if (n === 'begin') return this.environment();
    if (Object.hasOwn(MATRICES, n)) return this.matrix(this.rawGroup(), MATRICES[n]);
    if (Object.hasOwn(ACCENTS, n)) return { t: 'acc', chr: ACCENTS[n], body: this.argument() };
    if (n === 'overline' || n === 'underline') return { t: 'bar', top: n === 'overline', body: this.argument() };
    if (FUNCS.has(n)) return this.func(n);
    if (Object.hasOwn(SYMBOLS, n)) return { t: 'text', v: SYMBOLS[n] };
    return { t: 'text', v: n };
  }

  private bracketed(open: string): MathNode {
    const close = CLOSERS[open];
    const start = this.i++;
    const body = this.seq(() => this.s[this.i] === close);
    if (this.s[this.i] === close) {
      this.i++;
      return { t: 'delim', open, close, body, auto: true };
    }
    if (body.t === 'seq') return { t: 'seq', items: [{ t: 'text', v: this.s[start] }, ...body.items] };
    return body;
  }

  private root(): MathNode {
    this.skip();
    let deg: MathNode | undefined;
    if (this.s[this.i] === '[') {
      const end = this.s.indexOf(']', this.i);
      if (end < 0) throw new LatexError('unbalanced');
      deg = new LatexParser(this.s.slice(this.i + 1, end)).parse();
      this.i = end + 1;
    }
    return { t: 'rad', deg, body: unparen(this.argument()) };
  }

  private leftRight(): MathNode {
    const open = this.delimiter();
    const body = this.seq(() => this.s.startsWith('\\right', this.i));
    if (!this.s.startsWith('\\right', this.i)) throw new LatexError('missing \\right');
    this.i += 6;
    const close = this.delimiter();
    return { t: 'delim', open: open === '.' ? '' : open, close: close === '.' ? '' : close, body };
  }

  private environment(): MathNode {
    const env = this.rawGroup().trim();
    if (!Object.hasOwn(MATRICES, env)) throw new LatexError('unknown environment');
    let depth = 0;
    for (let k = this.i; k < this.s.length; k++) {
      if (this.s.startsWith('\\begin', k)) depth++;
      else if (this.s.startsWith('\\end', k) && depth-- === 0) {
        const content = this.s.slice(this.i, k);
        this.i = k + 4;
        if (this.rawGroup().trim() !== env) throw new LatexError('mismatched environment');
        return this.matrix(content, MATRICES[env]);
      }
    }
    throw new LatexError('missing \\end');
  }

  private matrix(content: string, fence: [string, string] | null): MathNode {
    const cells = splitCells(content).map(row => row.map(c => new LatexParser(c.trim()).parse()));
    const cols = Math.max(...cells.map(r => r.length));
    const rows = cells.map(r => [...r, ...Array.from({ length: cols - r.length }, () => EMPTY)]);
    const m: MathNode = { t: 'matrix', rows };
    return fence ? { t: 'delim', open: fence[0], close: fence[1], body: m } : m;
  }

  /** A function name with its scripts (a limit under lim, max and min), then the term it applies to. */
  private func(n: string): MathNode {
    const word: MathNode = { t: 'text', v: n, plain: true };
    const { sub, sup } = this.scripts();
    const name: MathNode =
      sub && LIMIT_FUNCS.has(n) && !sup ? { t: 'lim', base: word, lim: sub } : sub || sup ? { t: 'script', base: word, sub, sup } : word;
    this.skip();
    const c = this.s[this.i];
    const ends = c === undefined || c === '}' || c === '&' || c === '@' || '+-=<>,'.includes(c) || this.s.startsWith('\\right', this.i);
    return { t: 'func', name, body: ends ? EMPTY : this.scripted() };
  }

  /** The body of a big operator is the term that follows its limits. */
  private naryBody(chr: string): MathNode {
    const { sub, sup } = this.scripts();
    this.skip();
    const body: MathNode = this.i < this.s.length && this.s[this.i] !== '}' ? this.scripted() : EMPTY;
    return { t: 'nary', chr, sub, sup, body };
  }
}
