import { Block, Paragraph, paragraphList, paragraphText, TableRow } from './model';
import { PlaceholderKind } from './placeholders.enum';

export { PlaceholderKind };

// Default delimiters are slash-star and star-slash around a key; `#key` opens a repeat and `/key` closes it.
export const PLACEHOLDER_SOURCE = String.raw`/\*([#/]?)([a-zA-Z0-9_.-]+)\*/`;

/** The marks around a placeholder key, as the template's owner chose them. */
export interface PlaceholderSyntax {
  start: string;
  end: string;
}

export const DEFAULT_PLACEHOLDER_SYNTAX: PlaceholderSyntax = { start: '/*', end: '*/' };

const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const isDefault = (syntax: PlaceholderSyntax): boolean =>
  !syntax.start ||
  !syntax.end ||
  (syntax.start === DEFAULT_PLACEHOLDER_SYNTAX.start &&
    syntax.end === DEFAULT_PLACEHOLDER_SYNTAX.end);

/**
 * The pattern for one placeholder: group 1 is the repeat sign (# opens, / closes), group 2 the key.
 * Marks other than the default take any key up to the closing mark, trimmed, so Arabic keys match too.
 */
export function placeholderSource(syntax: PlaceholderSyntax = DEFAULT_PLACEHOLDER_SYNTAX): string {
  if (isDefault(syntax)) return PLACEHOLDER_SOURCE;
  const start = escapeRe(syntax.start);
  const end = escapeRe(syntax.end);
  const free = `(?!${start}|${end})`;
  return `${start}\\s*([#/]?)\\s*(${free}[^\\s#/](?:${free}[^\\n])*?)\\s*${end}`;
}

/** The text a placeholder for `key` is written as. */
export function placeholderText(
  key: string,
  syntax: PlaceholderSyntax = DEFAULT_PLACEHOLDER_SYNTAX
): string {
  return isDefault(syntax) ? `/*${key}*/` : `${syntax.start}${key}${syntax.end}`;
}

/**
 * The key a typed name is written with, or null when no key can carry it. Runs of spaces become
 * one; the default marks take no spaces, so there they become underscores ("Contract Number" is
 * Contract_Number), while other marks keep the name as typed. The key must read back whole.
 */
export function placeholderKey(
  name: string,
  syntax: PlaceholderSyntax = DEFAULT_PLACEHOLDER_SYNTAX
): string | null {
  const typed = name.trim().replace(/\s+/g, ' ');
  if (!typed) return null;
  const key = isDefault(syntax) ? typed.replace(/ /g, '_') : typed;
  const found = new RegExp(`^(?:${placeholderSource(syntax)})$`).exec(placeholderText(key, syntax));
  return found && !found[1] && found[2] === key ? key : null;
}

export interface PlaceholderHit {
  key: string;
  kind: PlaceholderKind;
  para: Paragraph;
  start: number;
  end: number;
}

export interface TemplateField {
  key: string;
  count: number;
  first: PlaceholderHit;
}
export interface TemplateRepeat extends TemplateField {
  fields: TemplateField[];
  closed: boolean;
}
export interface TemplateOutline {
  values: TemplateField[];
  repeats: TemplateRepeat[];
}

export type FillValue = string | number | FillData[];
export interface FillData {
  [key: string]: FillValue;
}

const regexes = new Map<string, RegExp>();

/**
 * The global pattern for the syntax, compiled once and shared: set `lastIndex` to 0 before use and
 * run it to the end (or reset it) before anything else can use it.
 */
export function placeholderRegex(syntax: PlaceholderSyntax = DEFAULT_PLACEHOLDER_SYNTAX): RegExp {
  const key = isDefault(syntax) ? '' : `${syntax.start}\u0000${syntax.end}`;
  let re = regexes.get(key);
  if (!re) {
    if (regexes.size >= 16) regexes.clear();
    re = new RegExp(placeholderSource(syntax), 'g');
    regexes.set(key, re);
  }
  return re;
}

/** The first character every placeholder of the syntax starts with. */
const openChar = (syntax: PlaceholderSyntax): string =>
  isDefault(syntax) ? DEFAULT_PLACEHOLDER_SYNTAX.start[0] : syntax.start[0];

/** Whether the paragraph's text can hold a placeholder at all: it has the opening mark's first character. */
function mayHold(p: Paragraph, c: string): boolean {
  if (c === '\t' || c === '\n' || c === '￼') return true;
  for (const i of p.inlines) {
    if (i.kind === 'text') {
      if (i.text.includes(c)) return true;
    } else if (i.kind === 'sym' && i.display[0] === c) return true;
  }
  return false;
}

export function hitsIn(
  p: Paragraph,
  syntax: PlaceholderSyntax = DEFAULT_PLACEHOLDER_SYNTAX
): PlaceholderHit[] {
  const out: PlaceholderHit[] = [];
  if (!mayHold(p, openChar(syntax))) return out;
  const re = placeholderRegex(syntax);
  const text = paragraphText(p);
  re.lastIndex = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const kind: PlaceholderKind =
      m[1] === '#'
        ? PlaceholderKind.Open
        : m[1] === '/'
          ? PlaceholderKind.Close
          : PlaceholderKind.Value;
    out.push({ key: m[2], kind, para: p, start: m.index, end: m.index + m[0].length });
  }
  return out;
}

const hitsByParagraph = new WeakMap<
  Paragraph,
  { rev: number; inlines: unknown[]; re: RegExp; hits: PlaceholderHit[] }
>();

/**
 * `hitsIn`, kept per paragraph until its revision changes. Only for reading a document between
 * edits: the result is shared, so it must not be changed.
 */
export function paragraphHits(
  p: Paragraph,
  syntax: PlaceholderSyntax = DEFAULT_PLACEHOLDER_SYNTAX
): readonly PlaceholderHit[] {
  const re = placeholderRegex(syntax);
  const hit = hitsByParagraph.get(p);
  if (hit && hit.rev === p.rev && hit.inlines === p.inlines && hit.re === re) return hit.hits;
  const hits = hitsIn(p, syntax);
  hitsByParagraph.set(p, { rev: p.rev, inlines: p.inlines, re, hits });
  return hits;
}

export function findPlaceholders(
  blocks: Block[],
  syntax: PlaceholderSyntax = DEFAULT_PLACEHOLDER_SYNTAX
): PlaceholderHit[] {
  const out: PlaceholderHit[] = [];
  for (const p of paragraphList(blocks)) for (const h of hitsIn(p, syntax)) out.push(h);
  return out;
}

const outlines = new WeakMap<Block[], { re: RegExp; outline: TemplateOutline }>();

const sameField = (a: TemplateField, b: TemplateField): boolean =>
  a.key === b.key &&
  a.count === b.count &&
  a.first.para === b.first.para &&
  a.first.kind === b.first.kind &&
  a.first.start === b.first.start &&
  a.first.end === b.first.end;

const sameFields = (a: TemplateField[], b: TemplateField[]): boolean =>
  a.length === b.length && a.every((f, i) => sameField(f, b[i]));

function sameOutline(a: TemplateOutline, b: TemplateOutline): boolean {
  return (
    sameFields(a.values, b.values) &&
    a.repeats.length === b.repeats.length &&
    a.repeats.every((r, i) => {
      const o = b.repeats[i];
      return sameField(r, o) && r.closed === o.closed && sameFields(r.fields, o.fields);
    })
  );
}

/**
 * Groups the template's markers: top-level values and repeat sections with their inner fields.
 * Returns the previous outline object of the same blocks when nothing in it changed.
 */
export function outline(
  blocks: Block[],
  syntax: PlaceholderSyntax = DEFAULT_PLACEHOLDER_SYNTAX
): TemplateOutline {
  const values = new Map<string, TemplateField>();
  const repeats = new Map<string, TemplateRepeat>();
  const repeatFields = new Map<TemplateRepeat, Map<string, TemplateField>>();
  const stack: TemplateRepeat[] = [];
  const bump = (m: Map<string, TemplateField>, h: PlaceholderHit) => {
    const f = m.get(h.key);
    if (f) f.count++;
    else m.set(h.key, { key: h.key, count: 1, first: h });
  };
  for (const p of paragraphList(blocks))
    for (const h of paragraphHits(p, syntax)) {
      if (h.kind === PlaceholderKind.Open) {
        const r: TemplateRepeat = repeats.get(h.key) ?? {
          key: h.key,
          count: 0,
          first: h,
          fields: [],
          closed: false,
        };
        r.count++;
        repeats.set(h.key, r);
        stack.push(r);
      } else if (h.kind === PlaceholderKind.Close) {
        let at = stack.length - 1;
        while (at >= 0 && stack[at].key !== h.key) at--;
        if (at >= 0) {
          stack[at].closed = true;
          stack.length = at;
        }
      } else if (stack.length) {
        const r = stack[stack.length - 1];
        let fields = repeatFields.get(r);
        if (!fields) {
          fields = new Map();
          repeatFields.set(r, fields);
        }
        const f = fields.get(h.key);
        if (f) f.count++;
        else {
          const field = { key: h.key, count: 1, first: h };
          fields.set(h.key, field);
          r.fields.push(field);
        }
      } else bump(values, h);
    }
  const result: TemplateOutline = { values: [...values.values()], repeats: [...repeats.values()] };
  const re = placeholderRegex(syntax);
  const last = outlines.get(blocks);
  if (last && last.re === re && sameOutline(last.outline, result)) return last.outline;
  outlines.set(blocks, { re, outline: result });
  return result;
}
/** Text edits the fill algorithm needs from the editor, so history stays in one place. */
export interface FillHost {
  /** The marks placeholders are written with; the default ones when not given. */
  readonly placeholderSyntax?: PlaceholderSyntax;
  replaceRange(p: Paragraph, start: number, end: number, value: string): void;
  splitForRepeat(
    p: Paragraph,
    start: number,
    end: number,
    count: number,
    fill: (copy: Paragraph, index: number) => void
  ): void;
  copyBlock<T extends Block>(b: T): T;
  copyRow(r: TableRow): TableRow;
}

const keyParts = new Map<string, string[]>();

function partsOf(key: string): string[] {
  let parts = keyParts.get(key);
  if (!parts) {
    if (keyParts.size >= 1024) keyParts.clear();
    parts = key.split('.');
    keyParts.set(key, parts);
  }
  return parts;
}

function lookup(scopes: FillData[], key: string): FillValue | undefined {
  let parts: string[] | null = null;
  for (let i = scopes.length - 1; i >= 0; i--) {
    const scope = scopes[i];
    if (key in scope) return scope[key];
    let v: unknown = scope;
    for (const part of (parts ??= partsOf(key)))
      v = v && typeof v === 'object' ? (v as FillData)[part] : undefined;
    if (v !== undefined) return v as FillValue;
  }
  return undefined;
}

function replaceValues(
  p: Paragraph,
  scopes: FillData[],
  host: FillHost,
  hits: readonly PlaceholderHit[] = hitsIn(p, host.placeholderSyntax)
): number {
  let filled = 0;
  for (let k = hits.length - 1; k >= 0; k--) {
    const h = hits[k];
    if (h.kind !== PlaceholderKind.Value) continue;
    const v = lookup(scopes, h.key);
    if (v === undefined || Array.isArray(v)) continue;
    host.replaceRange(p, h.start, h.end, String(v));
    filled++;
  }
  return filled;
}

const closeOf = (
  hits: readonly PlaceholderHit[],
  key: string,
  after: number
): PlaceholderHit | undefined =>
  hits.find(h => h.kind === PlaceholderKind.Close && h.key === key && h.start >= after);

/** Replaces markers in place. Keys without data stay visible so a missing value can't pass silently. */
export function fillBlocks(list: Block[], scopes: FillData[], host: FillHost): number {
  let filled = 0;
  // Hits of paragraphs after the current one, which nothing has edited yet when they are read.
  const ahead = new Map<Paragraph, PlaceholderHit[]>();
  const hitsAhead = (p: Paragraph): PlaceholderHit[] => {
    let hits = ahead.get(p);
    if (!hits) {
      hits = hitsIn(p, host.placeholderSyntax);
      ahead.set(p, hits);
    }
    return hits;
  };
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (b.type === 'tbl') {
      filled += fillTable(b.rows, scopes, host);
      continue;
    }
    if (b.type !== 'p') continue;

    ahead.delete(b);
    const hits = hitsIn(b, host.placeholderSyntax);
    const open = hits.find(
      h => h.kind === PlaceholderKind.Open && Array.isArray(lookup(scopes, h.key))
    );
    if (open) {
      const data = lookup(scopes, open.key) as FillData[];
      const close = closeOf(hits, open.key, open.end);
      if (close) {
        host.splitForRepeat(b, open.start, close.end, data.length, (copy, index) => {
          const copyHits = hitsIn(copy, host.placeholderSyntax);
          for (let k = copyHits.length - 1; k >= 0; k--) {
            const h = copyHits[k];
            if (
              (h.kind === PlaceholderKind.Open || h.kind === PlaceholderKind.Close) &&
              h.key === open.key
            )
              host.replaceRange(copy, h.start, h.end, '');
          }
          filled += replaceValues(copy, [...scopes, data[index]], host);
        });
        i--;
        continue;
      }
      let j = i + 1;
      let end: PlaceholderHit | undefined;
      for (; j < list.length; j++) {
        const c = list[j];
        if (c.type === 'p' && (end = closeOf(hitsAhead(c), open.key, 0))) break;
      }
      if (end) {
        host.replaceRange(b, open.start, open.end, '');
        const closing = list[j] as Paragraph;
        ahead.delete(closing);
        host.replaceRange(closing, end.start, end.end, '');
        let section = list.slice(i, j + 1);
        const dropFirst = !paragraphText(b).trim();
        const dropLast = !paragraphText(closing).trim();
        section = section.slice(dropFirst ? 1 : 0, section.length - (dropLast ? 1 : 0));
        const copies: Block[] = [];
        data.forEach(item => {
          const copy = section.map(s => host.copyBlock(s));
          filled += fillBlocks(copy, [...scopes, item], host);
          copies.push(...copy);
        });
        list.splice(i, j - i + 1, ...copies);
        i += copies.length - 1;
        continue;
      }
    }
    filled += replaceValues(b, scopes, host, hits);
  }
  return filled;
}

function fillTable(rows: TableRow[], scopes: FillData[], host: FillHost): number {
  let filled = 0;
  // Hits per cell of rows at or after the current one, read before anything edits them.
  const ahead = new Map<TableRow, PlaceholderHit[][]>();
  const cellHits = (r: TableRow): PlaceholderHit[][] => {
    let hits = ahead.get(r);
    if (!hits) {
      hits = r.cells.map(c => findPlaceholders(c.blocks, host.placeholderSyntax));
      ahead.set(r, hits);
    }
    return hits;
  };
  const rowHits = (r: TableRow) => cellHits(r).flat();
  for (let i = 0; i < rows.length; i++) {
    const open = rowHits(rows[i]).find(
      h => h.kind === PlaceholderKind.Open && Array.isArray(lookup(scopes, h.key))
    );
    let j = i;
    let close: PlaceholderHit | undefined;
    if (open) {
      for (; j < rows.length; j++) {
        close = rowHits(rows[j]).find(h => h.kind === PlaceholderKind.Close && h.key === open.key);
        if (close) break;
      }
    }
    if (open && close) {
      // Only markers in whole rows are row repeats; a repeat inside one cell is handled below.
      const sameCell = cellHits(rows[i]).some(
        hits =>
          hits.some(h => h.para === open.para && h.start === open.start) &&
          hits.some(h => h.kind === PlaceholderKind.Close && h.key === open.key)
      );
      if (!(sameCell && rows[i].cells.length > 1)) {
        host.replaceRange(open.para, open.start, open.end, '');
        const fresh = hitsIn(close.para, host.placeholderSyntax).find(
          h => h.kind === PlaceholderKind.Close && h.key === open.key
        )!;
        host.replaceRange(close.para, fresh.start, fresh.end, '');
        const data = lookup(scopes, open.key) as FillData[];
        const section = rows.slice(i, j + 1);
        for (const r of section) ahead.delete(r);
        const copies: TableRow[] = [];
        data.forEach(item => {
          const copy = section.map(r => host.copyRow(r));
          filled += fillTable(copy, [...scopes, item], host);
          copies.push(...copy);
        });
        rows.splice(i, j - i + 1, ...copies);
        i += copies.length - 1;
        continue;
      }
    }
    ahead.delete(rows[i]);
    for (const c of rows[i].cells) filled += fillBlocks(c.blocks, scopes, host);
  }
  return filled;
}
