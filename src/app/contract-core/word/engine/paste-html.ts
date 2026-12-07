import { strongDirection } from './direction';
import type { Editor } from './editor';
import { Inline, paragraphLength } from './model';
import { typedLink } from './safe';
import { applyStyle } from './style-edit';
import { make, withProp } from './xml';

/**
 * Pasted HTML from Word, Google Docs or the web, reduced to what a contract keeps: paragraphs,
 * headings, lists, bold, italic, underline, links and tables, each mapped to the document's own
 * styles. Fonts, colours, sizes and stray spans are dropped unless the source formatting is kept.
 * The markup is parsed into an inert document (no scripts run, nothing loads) and never inserted.
 */

export enum PasteMode {
  /** The document's own styles: structure kept, the source's fonts, colours and sizes dropped. */
  Match = 'match',
  /** As Match, plus the source's font, size and colour on the text. */
  Keep = 'keep',
  /** Text only, formatted like typed text. */
  Text = 'text',
}

export interface PastedRun {
  text: string;
  b: boolean;
  i: boolean;
  u: boolean;
  link: string | null;
  /** Source formatting, used only when it is kept: RRGGBB, half-points and a font name. */
  color: string | null;
  size: number | null;
  font: string | null;
}

export type PastedBlock =
  | { kind: 'para'; heading: number | null; list: 'bullet' | 'number' | null; runs: PastedRun[]; rtl?: true }
  | { kind: 'table'; rows: string[][] };

const DEPTH = 200;
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'HEAD', 'TITLE', 'META', 'LINK', 'BUTTON', 'SELECT', 'INPUT', 'TEXTAREA']);
const BLOCK = /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|PRE|SECTION|ARTICLE|HEADER|FOOTER|ADDRESS|DT|DD|FIGCAPTION)$/;
const BULLET_MARK = /^[\s ]*[·•o§▪■◦‣•-][\s ]*$/;

interface Fmt {
  b: boolean;
  i: boolean;
  u: boolean;
  link: string | null;
  color: string | null;
  size: number | null;
  font: string | null;
}

/** RRGGBB from a CSS colour (#rgb, #rrggbb or rgb()), or null. */
export function cssColor(value: string): string | null {
  const v = value.trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(v);
  if (m) return m[1].split('').map((c) => c + c).join('').toUpperCase();
  m = /^#([0-9a-f]{6})$/.exec(v);
  if (m) return m[1].toUpperCase();
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(v);
  if (m) return [m[1], m[2], m[3]].map((n) => Math.min(255, +n).toString(16).padStart(2, '0')).join('').toUpperCase();
  return null;
}

/** Half-points from a CSS font size in pt or px, or null. */
export function cssSize(value: string): number | null {
  const m = /^([\d.]+)(pt|px)$/.exec(value.trim());
  if (!m) return null;
  const pt = m[2] === 'pt' ? +m[1] : +m[1] * 0.75;
  return pt > 0 && pt < 400 ? Math.round(pt * 2) : null;
}

function headingOf(el: HTMLElement): number | null {
  const m = /^H([1-6])$/.exec(el.tagName);
  if (m) return +m[1];
  const cls = /\bMsoHeading([1-6])\b/.exec(el.className) ?? /\bheading-?([1-6])\b/i.exec(el.className);
  if (cls) return +cls[1];
  return /\bMsoTitle\b/.test(el.className) ? 1 : null;
}

/** Whether the element, or the nearest ancestor that says, reads right to left (dir attribute or direction style). */
function isRtl(el: HTMLElement | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    const dir = (e.getAttribute('dir') ?? /(?:^|;)\s*direction\s*:\s*(\w+)/i.exec(e.getAttribute('style') ?? '')?.[1] ?? '').toLowerCase();
    if (dir === 'rtl' || dir === 'ltr') return dir === 'rtl';
  }
  return false;
}

/** Word's list paragraphs carry their marker as text in a span styled mso-list:Ignore. */
function wordListKind(el: HTMLElement): 'bullet' | 'number' | null {
  const style = el.getAttribute('style') ?? '';
  if (!/\bMsoListParagraph/.test(el.className) && !/mso-list\s*:\s*l\d/i.test(style)) return null;
  const marker = Array.from(el.querySelectorAll<HTMLElement>('span')).find((s) => /mso-list\s*:\s*ignore/i.test(s.getAttribute('style') ?? ''));
  return marker && BULLET_MARK.test(marker.textContent ?? '') ? 'bullet' : 'number';
}

/** The pasted HTML as blocks; empty paragraphs between blocks are dropped. */
export function parsePastedHtml(html: string): PastedBlock[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const blocks: PastedBlock[] = [];
  let current: Extract<PastedBlock, { kind: 'para' }> | null = null;
  const para = (heading: number | null = null, list: 'bullet' | 'number' | null = null, rtl = false) => {
    current = { kind: 'para', heading, list, runs: [], ...(rtl ? { rtl: true as const } : {}) };
    blocks.push(current);
    return current;
  };
  const close = () => {
    current = null;
  };
  const listStack: ('bullet' | 'number')[] = [];

  const walk = (node: Node, fmt: Fmt, depth: number) => {
    if (depth > DEPTH) return;
    for (const n of Array.from(node.childNodes)) {
      if (n.nodeType === 3) {
        const text = (n.nodeValue ?? '').replace(/[\s ]+/g, ' ');
        const open = current as Extract<PastedBlock, { kind: 'para' }> | null;
        if (!text.trim() && !open?.runs.length) continue;
        const target = open ?? para();
        const last = target.runs[target.runs.length - 1];
        const same = last && last.b === fmt.b && last.i === fmt.i && last.u === fmt.u && last.link === fmt.link && last.color === fmt.color && last.size === fmt.size && last.font === fmt.font;
        if (same) last.text += text;
        else target.runs.push({ text, ...fmt });
        continue;
      }
      if (n.nodeType !== 1) continue;
      const el = n as HTMLElement;
      const tag = el.tagName.toUpperCase();
      if (SKIP.has(tag)) continue;
      const style = el.style;
      if (/mso-list\s*:\s*ignore/i.test(el.getAttribute('style') ?? '')) continue;
      if (tag === 'BR') {
        para(current?.heading ?? null, null, current?.rtl);
        continue;
      }
      if (tag === 'TABLE') {
        close();
        const rows = Array.from(el.querySelectorAll('tr'))
          .filter((tr) => tr.closest('table') === el)
          .map((tr) => Array.from(tr.children).filter((c) => c.tagName === 'TD' || c.tagName === 'TH').map((c) => (c.textContent ?? '').replace(/[\s ]+/g, ' ').trim()));
        if (rows.some((r) => r.length)) blocks.push({ kind: 'table', rows: rows.filter((r) => r.length) });
        continue;
      }
      if (tag === 'UL' || tag === 'OL') {
        close();
        listStack.push(tag === 'UL' ? 'bullet' : 'number');
        walk(el, fmt, depth + 1);
        listStack.pop();
        close();
        continue;
      }
      const weight = style.fontWeight;
      const next: Fmt = {
        b: weight === 'normal' || weight === '400' ? false : fmt.b || tag === 'B' || tag === 'STRONG' || weight === 'bold' || +weight >= 600,
        i: style.fontStyle === 'normal' ? false : fmt.i || tag === 'I' || tag === 'EM' || style.fontStyle === 'italic',
        u: fmt.u || tag === 'U' || /underline/.test(style.textDecoration || style.textDecorationLine || ''),
        link: tag === 'A' && el.getAttribute('href') ? typedLink(el.getAttribute('href')!) : fmt.link,
        color: (style.color && cssColor(style.color)) || fmt.color,
        size: (style.fontSize && cssSize(style.fontSize)) || fmt.size,
        font: style.fontFamily ? style.fontFamily.split(',')[0].replace(/["']/g, '').trim() || fmt.font : fmt.font,
      };
      if (BLOCK.test(tag)) {
        const open = current as Extract<PastedBlock, { kind: 'para' }> | null;
        // A paragraph inside a list item (as Google Docs writes them) is the item itself.
        if (open && !open.runs.length && tag !== 'LI') {
          open.heading ??= headingOf(el);
          if (isRtl(el)) open.rtl = true;
          walk(el, next, depth + 1);
          close();
          continue;
        }
        const list = tag === 'LI' ? (listStack[listStack.length - 1] ?? 'bullet') : wordListKind(el);
        para(headingOf(el), list, isRtl(el));
        walk(el, next, depth + 1);
        close();
      } else walk(el, next, depth + 1);
    }
  };
  walk(doc.body, { b: false, i: false, u: false, link: null, color: null, size: null, font: null }, 0);
  return blocks.filter((b) => b.kind === 'table' || b.runs.some((r) => r.text.trim())).map((b) => (b.kind === 'para' ? { ...b, runs: trimRuns(b.runs) } : b));
}

function trimRuns(runs: PastedRun[]): PastedRun[] {
  const out = runs.map((r) => ({ ...r }));
  if (out.length) out[0].text = out[0].text.replace(/^\s+/, '');
  if (out.length) out[out.length - 1].text = out[out.length - 1].text.replace(/\s+$/, '');
  return out.filter((r) => r.text);
}

function runProps(r: PastedRun, keep: boolean, rtl: boolean): Element | null {
  let rPr: Element | null = null;
  const flag = (names: string[]) => names.forEach((n) => (rPr = withProp(rPr, 'rPr', n, make(n))));
  if (keep && r.font) rPr = withProp(rPr, 'rPr', 'rFonts', make('rFonts', { ascii: r.font, hAnsi: r.font, cs: r.font }));
  if (r.b) flag(['b', 'bCs']);
  if (r.i) flag(['i', 'iCs']);
  if (keep && r.color && r.color !== '000000') rPr = withProp(rPr, 'rPr', 'color', make('color', { val: r.color }));
  if (keep && r.size) {
    rPr = withProp(rPr, 'rPr', 'sz', make('sz', { val: String(r.size) }));
    rPr = withProp(rPr, 'rPr', 'szCs', make('szCs', { val: String(r.size) }));
  }
  if (r.u) rPr = withProp(rPr, 'rPr', 'u', make('u', { val: 'single' }));
  if (rtl) flag(['rtl']);
  return rPr;
}

/** Splits text where its direction changes, so each piece gets the right w:rtl. */
function directionPieces(text: string): { text: string; rtl: boolean }[] {
  const out: { text: string; rtl: boolean | null }[] = [];
  for (const ch of text) {
    const d = strongDirection(ch);
    const last = out[out.length - 1];
    if (last && (!d || last.rtl === null || last.rtl === (d === 'rtl'))) {
      last.text += ch;
      last.rtl ??= d ? d === 'rtl' : null;
    } else {
      // Spaces that end a right-to-left piece move to the left-to-right piece that follows.
      let lead = '';
      if (last?.rtl && d === 'ltr') {
        lead = /\s+$/.exec(last.text)?.[0] ?? '';
        last.text = last.text.slice(0, last.text.length - lead.length);
      }
      out.push({ text: lead + ch, rtl: d ? d === 'rtl' : null });
    }
  }
  return out.map((p) => ({ text: p.text, rtl: !!p.rtl }));
}

const blockText = (b: PastedBlock) => (b.kind === 'table' ? b.rows.map((r) => r.join('\t')).join('\n') : b.runs.map((r) => r.text).join(''));

/** The text the blocks hold, paragraphs on lines and table cells split by tabs. */
export function pastedText(blocks: readonly PastedBlock[]): string {
  return blocks.map(blockText).join('\n');
}

/**
 * Pastes the HTML into the editor as one undo step. Headings take the document's Heading styles,
 * list items its bullets and numbering, links become hyperlinks and tables become tables.
 */
export function pasteCleanHtml(ed: Editor, html: string, mode: PasteMode = PasteMode.Match): void {
  const blocks = parsePastedHtml(html);
  if (!blocks.length) return;
  if (mode === PasteMode.Text) {
    ed.pasteText(pastedText(blocks));
    return;
  }
  const keep = mode === PasteMode.Keep;
  // A table cannot be built inside a cell, so a pasted table there becomes one line per row.
  const inCell = !!ed.cellAt(ed.ordered()[0]);
  const slice: Inline[][] = [];
  const links: { para: number; from: number; to: number; url: string }[] = [];
  for (const b of blocks) {
    if (b.kind === 'table') {
      for (const row of b.rows) {
        if (inCell) {
          const line = row.filter(Boolean).join(' ');
          slice.push(line ? [{ kind: 'text', text: line, rPr: null, wrap: null }] : []);
          continue;
        }
        slice.push(row.flatMap((cell, i): Inline[] => [
          ...(i ? [{ kind: 'tab' as const, rPr: null, wrap: null }] : []),
          ...(cell ? [{ kind: 'text' as const, text: cell, rPr: null, wrap: null }] : []),
        ]));
      }
      continue;
    }
    const inlines: Inline[] = [];
    let off = 0;
    for (const r of b.runs) {
      if (r.link) links.push({ para: slice.length, from: off, to: off + r.text.length, url: r.link });
      for (const piece of directionPieces(r.text)) inlines.push({ kind: 'text', text: piece.text, rPr: runProps(r, keep, piece.rtl), wrap: null });
      off += r.text.length;
    }
    slice.push(inlines);
  }
  ed.group(() => {
    const startPid = ed.ordered()[0].pid;
    const start = ed.paragraphs().findIndex((p) => p.id === startPid);
    ed.pasteSlice(slice);
    const end = { ...ed.sel.focus };
    const pasted = ed.paragraphs().slice(start, start + slice.length);
    const select = (from: number, to: number) => {
      const a = pasted[from];
      const b = pasted[to];
      if (a && b) ed.setSelection({ pid: a.id, off: 0 }, { pid: b.id, off: paragraphLength(b) });
    };
    let row = 0;
    const tables: [number, number, number][] = [];
    for (let k = 0; k < blocks.length; k++) {
      const b = blocks[k];
      if (b.kind === 'table') {
        if (!inCell) tables.push([row, row + b.rows.length - 1, Math.max(...b.rows.map((r) => r.length))]);
        row += b.rows.length;
        continue;
      }
      if (b.rtl) {
        select(row, row);
        ed.setBidi(true);
      }
      if (b.heading) {
        select(row, row);
        const id = ed.doc.styles.styles.has(`Heading${b.heading}`) ? `Heading${b.heading}` : `Heading${Math.min(b.heading, 3)}`;
        applyStyle(ed, id);
      }
      row++;
    }
    for (let k = 0, r = 0; k < blocks.length; ) {
      const b = blocks[k];
      if (b.kind === 'para' && b.list) {
        let n = 1;
        while (k + n < blocks.length && blocks[k + n].kind === 'para' && (blocks[k + n] as { list: string | null }).list === b.list) n++;
        select(r, r + n - 1);
        ed.toggleList(b.list);
        k += n;
        r += n;
      } else {
        r += b.kind === 'table' ? b.rows.length : 1;
        k++;
      }
    }
    for (const l of links) {
      const p = pasted[l.para];
      if (!p || l.to <= l.from) continue;
      ed.setSelection({ pid: p.id, off: l.from }, { pid: p.id, off: l.to });
      ed.setLink(l.url);
    }
    // Later tables first, so the rows of earlier ones keep their places.
    for (const [from, to, cols] of tables.reverse()) {
      select(from, to);
      ed.convertTextToTable('\t', cols);
    }
    if (!tables.length) ed.setSelection(end);
  });
}
