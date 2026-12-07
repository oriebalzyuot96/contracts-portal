import { asciiNumber } from './formula';

/** Splits a formula into numbers, cell references, names, operators and brackets; null at a character it cannot read. */
export enum Tok {
  Num,
  Ref,
  Name,
  Op,
  LParen,
  RParen,
  Comma,
  Colon,
  End,
}

export interface Token {
  kind: Tok;
  text: string;
}

const OPS = ['<>', '<=', '>=', '+', '-', '*', '/', '^', '%', '=', '<', '>', '&'];
const NUM = /(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;
const REF = /\$?([A-Za-z]{1,3})\$?(\d{1,7})(?![A-Za-z0-9_(])/y;
const NAME = /[A-Za-z_][A-Za-z0-9_.]*/y;
const SINGLE: Readonly<Record<string, Tok>> = { '(': Tok.LParen, ')': Tok.RParen, ',': Tok.Comma, ';': Tok.Comma, ':': Tok.Colon };

/** The match of a sticky pattern at `i`, or null. */
function stickyAt(re: RegExp, s: string, i: number): RegExpExecArray | null {
  re.lastIndex = i;
  return re.exec(s);
}

export function tokenize(src: string): Token[] | null {
  const s = asciiNumber(src);
  const out: Token[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const num = stickyAt(NUM, s, i);
    if (num) {
      out.push({ kind: Tok.Num, text: num[0] });
      i += num[0].length;
      continue;
    }
    const ref = stickyAt(REF, s, i);
    if (ref) {
      out.push({ kind: Tok.Ref, text: ref[1].toUpperCase() + ref[2] });
      i += ref[0].length;
      continue;
    }
    const name = stickyAt(NAME, s, i);
    if (name) {
      out.push({ kind: Tok.Name, text: name[0].toUpperCase() });
      i += name[0].length;
      continue;
    }
    const single = SINGLE;
    if (single[ch] !== undefined) {
      out.push({ kind: single[ch], text: ch });
      i++;
      continue;
    }
    const op = OPS.find(o => s.startsWith(o, i));
    if (!op) return null;
    out.push({ kind: Tok.Op, text: op });
    i += op.length;
  }
  out.push({ kind: Tok.End, text: '' });
  return out;
}
