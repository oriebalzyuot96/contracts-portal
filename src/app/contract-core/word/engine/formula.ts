/**
 * Spreadsheet formulas as Excel and Word's = field write them, evaluated without `eval`.
 *
 * Grammar (lowest precedence first):
 *   compare  := concat (("=" | "<>" | "<" | ">" | "<=" | ">=") concat)*
 *   concat   := additive
 *   additive := term (("+" | "-") term)*
 *   term     := power (("*" | "/") power)*
 *   power    := unary ("^" unary)*
 *   unary    := ("+" | "-") unary | postfix
 *   postfix  := primary "%"*
 *   primary  := number | ref | ref ":" ref | ABOVE | LEFT | BELOW | RIGHT | name "(" args ")" | "(" compare ")"
 *
 * References are A1 style, with optional $ anchors. Columns and rows are zero-based in the
 * context, so A1 is (0, 0).
 */

import { Tok, Token, tokenize } from './formula-tokens';
export enum FormulaError {
  DivZero = '#DIV/0!',
  Ref = '#REF!',
  Name = '#NAME?',
  Value = '#VALUE!',
  Syntax = '#SYNTAX!',
  Cycle = '#CIRC!',
}

export enum Direction {
  Above = 'ABOVE',
  Below = 'BELOW',
  Left = 'LEFT',
  Right = 'RIGHT',
}

/** A value a formula produces: a number, or the error that stopped it. */
export type FormulaValue = number | FormulaError;

/** What a formula reads. `cell` gives null for an empty cell and an error for one that failed. */
export interface FormulaContext {
  cell(col: number, row: number): number | null | FormulaError;
  /** Word's ABOVE, LEFT, BELOW and RIGHT: the numbers beside the cell holding the formula. */
  direction?(dir: Direction): number[];
  cols?: number;
  rows?: number;
}

const ERRORS: ReadonlySet<string> = new Set(Object.values(FormulaError));

export const isFormulaError = (v: unknown): v is FormulaError =>
  typeof v === 'string' && ERRORS.has(v);

/** Arabic-Indic and Persian digits and the Arabic decimal and thousands separators, as ASCII. */
export function asciiNumber(text: string): string {
  return text
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');
}

/**
 * The number a cell shows, read as Word does: thousands separators, a currency sign or code,
 * a trailing % and accounting parentheses are allowed; anything else is not a number.
 */
export function cellNumber(text: string): number | null {
  let t = asciiNumber(text).replace(/[\s ‏‎]/g, '');
  if (!t) return null;
  const negative = /^\(.*\)$/.test(t);
  if (negative) t = t.slice(1, -1);
  const percent = t.endsWith('%');
  if (percent) t = t.slice(0, -1);
  t = t.replace(/^(?:[$€£¥﷼]|SAR|ر\.?س\.?)/i, '').replace(/(?:[$€£¥﷼]|SAR|ر\.?س\.?)$/i, '');
  if (!/^[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?$/.test(t) || !/\d/.test(t)) return null;
  const n = Number(t.replace(/,/g, '')) * (percent ? 0.01 : 1);
  return negative ? -n : n;
}

/** Column letters for a zero-based index: 0 → A, 25 → Z, 26 → AA. */
export function columnName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function columnIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** A parsed argument: one value, or the list a range or direction stands for. */
type Arg = FormulaValue | { list: (number | null | FormulaError)[] };

class Fail {
  constructor(readonly error: FormulaError) {}
}

const MAX_RANGE_CELLS = 100_000;

class Parser {
  private at = 0;
  constructor(
    private readonly toks: Token[],
    private readonly ctx: FormulaContext
  ) {}

  run(): FormulaValue {
    const v = this.compare();
    if (this.peek().kind !== Tok.End) throw new Fail(FormulaError.Syntax);
    return v;
  }

  private peek(): Token {
    return this.toks[this.at];
  }

  private next(): Token {
    return this.toks[this.at++];
  }

  private isOp(...ops: string[]): boolean {
    const t = this.peek();
    return t.kind === Tok.Op && ops.includes(t.text);
  }

  private compare(): FormulaValue {
    let left = this.additive();
    while (this.isOp('=', '<>', '<', '>', '<=', '>=')) {
      const op = this.next().text;
      const right = this.additive();
      const [a, b] = [num(left), num(right)];
      left =
        op === '=' ? +(a === b) : op === '<>' ? +(a !== b) : op === '<' ? +(a < b) : op === '>' ? +(a > b) : op === '<=' ? +(a <= b) : +(a >= b);
    }
    return left;
  }

  private additive(): FormulaValue {
    let left = this.term();
    while (this.isOp('+', '-')) {
      const op = this.next().text;
      const right = num(this.term());
      left = op === '+' ? num(left) + right : num(left) - right;
    }
    return left;
  }

  private term(): FormulaValue {
    let left = this.power();
    while (this.isOp('*', '/')) {
      const op = this.next().text;
      const right = num(this.power());
      if (op === '/' && right === 0) throw new Fail(FormulaError.DivZero);
      left = op === '*' ? num(left) * right : num(left) / right;
    }
    return left;
  }

  private power(): FormulaValue {
    let left = this.unary();
    while (this.isOp('^')) {
      this.next();
      left = Math.pow(num(left), num(this.unary()));
    }
    return left;
  }

  private unary(): FormulaValue {
    if (this.isOp('+', '-')) {
      const op = this.next().text;
      const v = num(this.unary());
      return op === '-' ? -v : v;
    }
    let v = this.primary();
    while (this.isOp('%')) {
      this.next();
      v = num(v) / 100;
    }
    return v;
  }

  private primary(): FormulaValue {
    const arg = this.operand();
    if (typeof arg === 'object') {
      // A range on its own is its single cell, as =A1:A1; anything wider needs a function.
      if (arg.list.length !== 1) throw new Fail(FormulaError.Value);
      return value(arg.list[0]);
    }
    return arg;
  }

  private operand(): Arg {
    const t = this.next();
    switch (t.kind) {
      case Tok.Num:
        return Number(t.text);
      case Tok.LParen: {
        const v = this.compare();
        if (this.next().kind !== Tok.RParen) throw new Fail(FormulaError.Syntax);
        return v;
      }
      case Tok.Ref: {
        if (this.peek().kind === Tok.Colon) {
          this.next();
          const end = this.next();
          if (end.kind !== Tok.Ref) throw new Fail(FormulaError.Syntax);
          return { list: this.range(t.text, end.text) };
        }
        const [c, r] = cellOf(t.text);
        return value(this.read(c, r));
      }
      case Tok.Name: {
        if ((Object.values(Direction) as string[]).includes(t.text)) {
          if (!this.ctx.direction) throw new Fail(FormulaError.Ref);
          return { list: this.ctx.direction(t.text as Direction) };
        }
        if (t.text === 'TRUE' || t.text === 'FALSE') return +(t.text === 'TRUE');
        if (t.text === 'PI' && this.peek().kind !== Tok.LParen) return Math.PI;
        if (this.next().kind !== Tok.LParen) throw new Fail(FormulaError.Name);
        const args: Arg[] = [];
        if (this.peek().kind !== Tok.RParen) {
          do args.push(this.argument());
          while (this.peek().kind === Tok.Comma && this.next());
        }
        if (this.next().kind !== Tok.RParen) throw new Fail(FormulaError.Syntax);
        return call(t.text, args);
      }
      default:
        throw new Fail(FormulaError.Syntax);
    }
  }

  /** A function argument: a range or direction stays a list, anything else is one value. */
  private argument(): Arg {
    const start = this.at;
    const t = this.peek();
    const after = this.toks[this.at + 1]?.kind;
    if (t.kind === Tok.Ref && (after === Tok.Comma || after === Tok.RParen)) {
      // A lone cell is a one-cell range, so an empty one is skipped as Excel does, not read as 0.
      this.next();
      const [c, r] = cellOf(t.text);
      return { list: [this.read(c, r)] };
    }
    const listLike = t.kind === Tok.Ref || (t.kind === Tok.Name && (Object.values(Direction) as string[]).includes(t.text));
    if (listLike) {
      const arg = this.operand();
      const after = this.peek();
      if (typeof arg === 'object' && (after.kind === Tok.Comma || after.kind === Tok.RParen)) return arg;
      this.at = start;
    }
    return this.compare();
  }

  private read(c: number, r: number): number | null | FormulaError {
    const { cols, rows } = this.ctx;
    if ((cols !== undefined && c >= cols) || (rows !== undefined && r >= rows)) return FormulaError.Ref;
    return this.ctx.cell(c, r);
  }

  private range(from: string, to: string): (number | null | FormulaError)[] {
    const [c1, r1] = cellOf(from);
    const [c2, r2] = cellOf(to);
    const [cl, ch] = [Math.min(c1, c2), Math.max(c1, c2)];
    const [rl, rh] = [Math.min(r1, r2), Math.max(r1, r2)];
    if ((ch - cl + 1) * (rh - rl + 1) > MAX_RANGE_CELLS) throw new Fail(FormulaError.Ref);
    const out: (number | null | FormulaError)[] = [];
    for (let r = rl; r <= rh; r++) for (let c = cl; c <= ch; c++) out.push(this.read(c, r));
    return out;
  }
}

function cellOf(ref: string): [number, number] {
  const m = /^([A-Z]+)(\d+)$/.exec(ref)!;
  return [columnIndex(m[1]), Number(m[2]) - 1];
}

/** A cell read as one value: empty counts as 0, an error stops the formula. */
function value(v: number | null | FormulaError): number {
  if (isFormulaError(v)) throw new Fail(v);
  return v ?? 0;
}

function num(v: FormulaValue): number {
  if (isFormulaError(v)) throw new Fail(v);
  return v;
}

/** The numbers of a function's arguments; empty cells in ranges are skipped, as in Excel. */
function numbers(args: Arg[]): number[] {
  const out: number[] = [];
  for (const a of args) {
    if (typeof a === 'object') {
      for (const v of a.list) {
        if (isFormulaError(v)) throw new Fail(v);
        if (v !== null) out.push(v);
      }
    } else out.push(num(a));
  }
  return out;
}

function scalar(args: Arg[], i: number): number {
  const a = args[i];
  if (a === undefined) throw new Fail(FormulaError.Value);
  return typeof a === 'object' ? value(a.list.length === 1 ? a.list[0] : FormulaError.Value) : num(a);
}

function round(n: number, digits: number): number {
  const f = Math.pow(10, Math.trunc(digits));
  return (Math.sign(n) * Math.round(Math.abs(n) * f + Number.EPSILON)) / f;
}

function call(name: string, args: Arg[]): FormulaValue {
  switch (name) {
    case 'SUM':
      return numbers(args).reduce((a, b) => a + b, 0);
    case 'PRODUCT':
      return numbers(args).reduce((a, b) => a * b, 1);
    case 'AVERAGE': {
      const list = numbers(args);
      if (!list.length) throw new Fail(FormulaError.DivZero);
      return list.reduce((a, b) => a + b, 0) / list.length;
    }
    case 'MIN':
    case 'MAX': {
      const list = numbers(args);
      if (!list.length) return 0;
      let best = list[0];
      for (let k = 1; k < list.length; k++)
        best = name === 'MIN' ? Math.min(best, list[k]) : Math.max(best, list[k]);
      return best;
    }
    case 'COUNT':
      return numbers(args).length;
    case 'ABS':
      return Math.abs(scalar(args, 0));
    case 'INT':
      return Math.floor(scalar(args, 0));
    case 'SQRT': {
      const n = scalar(args, 0);
      if (n < 0) throw new Fail(FormulaError.Value);
      return Math.sqrt(n);
    }
    case 'ROUND':
      return round(scalar(args, 0), args.length > 1 ? scalar(args, 1) : 0);
    case 'MOD': {
      const d = scalar(args, 1);
      if (d === 0) throw new Fail(FormulaError.DivZero);
      const n = scalar(args, 0);
      return n - d * Math.floor(n / d);
    }
    case 'SIGN':
      return Math.sign(scalar(args, 0));
    case 'IF':
      return scalar(args, 0) !== 0 ? scalar(args, 1) : args.length > 2 ? scalar(args, 2) : 0;
    case 'AND':
      return +numbers(args).every(n => n !== 0);
    case 'OR':
      return +numbers(args).some(n => n !== 0);
    case 'NOT':
      return +(scalar(args, 0) === 0);
    default:
      throw new Fail(FormulaError.Name);
  }
}

/** The function names a formula may call, for the Paste Function list. */
export const FORMULA_FUNCTIONS = [
  'SUM',
  'AVERAGE',
  'MIN',
  'MAX',
  'COUNT',
  'PRODUCT',
  'ROUND',
  'ABS',
  'INT',
  'MOD',
  'SQRT',
  'SIGN',
  'IF',
  'AND',
  'OR',
  'NOT',
] as const;

/** Evaluates a formula, with or without its leading "=". */
export function evaluateFormula(src: string, ctx: FormulaContext): FormulaValue {
  const body = src.trim().replace(/^=/, '');
  if (!body) return FormulaError.Syntax;
  const toks = tokenize(body);
  if (!toks) return FormulaError.Syntax;
  try {
    const v = new Parser(toks, ctx).run();
    return Number.isFinite(v) ? v : FormulaError.Value;
  } catch (e) {
    if (e instanceof Fail) return e.error;
    throw e;
  }
}

export const isFormula = (text: string): boolean => /^\s*=/.test(text);

/**
 * Evaluates a grid of cell texts as a sheet: a cell starting with "=" is a formula over the
 * other cells, any other cell is read as a number (or empty). Formulas that refer to
 * themselves, directly or through others, give #CIRC!. ABOVE, LEFT, BELOW and RIGHT read
 * the numbers from the formula's cell outwards, skipping empty cells and stopping at the first
 * cell of text once a number was found, so a header row or label column is left out.
 */
export function evaluateSheet(cells: string[][]): (number | null | FormulaError)[][] {
  const at = sheetReader(cells);
  return cells.map((row, r) => row.map((_, c) => at(c, r)));
}

/**
 * The value of each cell of a sheet as `evaluateSheet` gives it, worked out only for the cells
 * asked for and the cells their formulas read.
 */
export function sheetReader(cells: string[][]): (c: number, r: number) => number | null | FormulaError {
  const rows = cells.length;
  let cols = 0;
  for (const line of cells) if (line.length > cols) cols = line.length;
  // Cells read have 0 <= c < cols and r >= -1 (A0 reads row -1), so the key is unique.
  const stride = cols + 1;
  const done = new Map<number, number | null | FormulaError>();
  const visiting = new Set<number>();
  const at = (c: number, r: number): number | null | FormulaError => {
    const key = r * stride + c;
    const known = done.get(key);
    if (known !== undefined) return known;
    if (visiting.has(key)) return FormulaError.Cycle;
    const text = cells[r]?.[c] ?? '';
    let v: number | null | FormulaError;
    if (isFormula(text)) {
      visiting.add(key);
      v = evaluateFormula(text, { cell: at, cols, rows, direction: dir => toward(c, r, dir) });
      visiting.delete(key);
    } else v = cellNumber(text);
    done.set(key, v);
    return v;
  };
  const STEP: Record<Direction, [number, number]> = {
    [Direction.Above]: [0, -1],
    [Direction.Below]: [0, 1],
    [Direction.Left]: [-1, 0],
    [Direction.Right]: [1, 0],
  };
  const toward = (c: number, r: number, dir: Direction): number[] => {
    const [dc, dr] = STEP[dir];
    const out: number[] = [];
    for (let x = c + dc, y = r + dr; x >= 0 && y >= 0 && x < cols && y < rows; x += dc, y += dr) {
      const v = at(x, y);
      if (isFormulaError(v)) throw new Fail(v);
      if (v !== null) out.push(v);
      else if ((cells[y]?.[x] ?? '').trim() && out.length) break;
    }
    return out;
  };
  return at;
}

/**
 * A number in a Word numeric picture (\# switch), for the pictures contracts use:
 * "0", "0.00", "#,##0", "#,##0.00", with optional text around them and a negative
 * section after ";". Without a picture the number keeps up to ten decimals, as Word shows it.
 */
export function formatPicture(n: number, picture: string | null): string {
  if (!picture) return String(round(n, 10));
  const [pos, neg] = picture.split(';');
  const section = n < 0 && neg !== undefined ? neg : pos;
  const m = /([#0][#0,]*)(?:\.([#0]+))?/.exec(section);
  if (!m) return section;
  const decimals = m[2]?.length ?? 0;
  const grouped = m[1].includes(',');
  const abs = Math.abs(round(n, decimals));
  let text = abs.toFixed(decimals);
  if (grouped) {
    const [int, frac] = text.split('.');
    text = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac ? '.' + frac : '');
  }
  const sign = n < 0 && neg === undefined && abs !== 0 ? '-' : '';
  return section.slice(0, m.index) + sign + text + section.slice(m.index + m[0].length);
}
