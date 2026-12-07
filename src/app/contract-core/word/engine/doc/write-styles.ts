/**
 * The style sheet of a Word 97-2003 file: Normal, the built-in slots up to istd 14 (Heading 1 to 9 where
 * used, Default Paragraph Font) and the document's other paragraph and character styles from istd 15,
 * each with its own paragraph and character properties.
 */
import { alignOf, type FlowStyle } from '../export/flow';
import type { ParaAttrs, RunAttrs } from '../styles.types';
import { ByteSink } from './write-bytes';
import { chpOf, paraOf } from './write-format';
import { jcOf, type Shared } from './write-story';

const NO_STYLE = 0xfff;
const USER_STI = 0xffe;
const DEFAULT_FONT_ISTD = 10;
const DEFAULT_FONT_STI = 65;
const FIRST_USER_ISTD = 15;
const KIND_PARAGRAPH = 1;
const KIND_CHARACTER = 2;

function std(sti: number, kind: number, base: number, next: number, name: string, upx: Uint8Array[]): Uint8Array {
  const out = new ByteSink().u16(sti).u16(kind | (base << 4)).u16(upx.length | (next << 4)).u16(0).u16(0);
  out.u16(name.length).utf16(name).u16(0);
  for (const u of upx) {
    out.u16(u.length).raw(u);
    if (u.length & 1) out.u8(0);
  }
  return out.toBytes();
}

function paraBytes(a: ParaAttrs | null, istd: number): Uint8Array {
  const rtl = !!a?.bidi;
  const props = a
    ? paraOf({
        rtl,
        jc: a.jc ? jcOf(alignOf(a.jc, rtl), rtl) : undefined,
        pageBreakBefore: a.pageBreakBefore,
        indentTw: rtl ? a.right : a.left,
        firstTw: a.hanging ? -a.hanging : a.firstLine,
        before: a.before,
        after: a.after,
        line: a.line,
        lineRule: a.lineRule,
        keepNext: a.keepNext,
        keepLines: a.keepLines,
        outline: a.outlineLvl,
      }).toBytes()
    : new Uint8Array(0);
  return new ByteSink().u16(istd).raw(props).toBytes();
}

function runBytes(a: RunAttrs | null, shared: Shared): Uint8Array {
  if (!a) return new Uint8Array(0);
  return chpOf(
    {
      bold: a.b,
      italic: a.i,
      strike: a.strike,
      underline: !!a.u && a.u !== 'none',
      vertAlign: a.vertAlign === 'superscript' || a.vertAlign === 'subscript' ? a.vertAlign : null,
      color: a.color && a.color !== 'auto' ? a.color : null,
      sizePt: a.sz !== undefined ? a.sz / 2 : undefined,
      font: a.ascii,
      rtl: a.rtl,
    },
    shared
  ).toBytes();
}

const headingNumber = (s: FlowStyle) => {
  const n = /^heading ?([1-9])$/i.exec(s.id) ?? /^heading ?([1-9])$/i.exec(s.name);
  return s.kind === 'paragraph' && n ? Number(n[1]) : 0;
};

/** The STSH of the file; fills `shared.istd` with the number of each style id. */
export function stylesheet(styles: FlowStyle[], shared: Shared): Uint8Array {
  const slots: (FlowStyle | null)[] = new Array(FIRST_USER_ISTD).fill(null);
  const user: FlowStyle[] = [];
  for (const s of styles) {
    const h = headingNumber(s);
    if (h && !slots[h]) slots[h] = s;
    else user.push(s);
  }
  const all = [...slots, ...user];
  all.forEach((s, istd) => s && shared.istd.set(s.id, istd));
  const istdOf = (id: string | null, kind: string) => (id ? (shared.istd.get(id) ?? NO_STYLE) : kind === 'paragraph' ? 0 : DEFAULT_FONT_ISTD);
  const entries: (Uint8Array | null)[] = all.map((s, istd) => {
    if (s) {
      const paragraph = s.kind === 'paragraph';
      const sti = headingNumber(s) || USER_STI;
      const upx = paragraph ? [paraBytes(s.para, istd), runBytes(s.run, shared)] : [runBytes(s.run, shared)];
      return std(sti, paragraph ? KIND_PARAGRAPH : KIND_CHARACTER, istdOf(s.basedOn, s.kind), s.next ? istdOf(s.next, s.kind) : istd, s.name, upx);
    }
    if (istd === 0) return std(0, KIND_PARAGRAPH, NO_STYLE, 0, 'Normal', [new ByteSink().u16(0).toBytes(), new Uint8Array(0)]);
    if (istd === DEFAULT_FONT_ISTD)
      return std(DEFAULT_FONT_STI, KIND_CHARACTER, NO_STYLE, DEFAULT_FONT_ISTD, 'Default Paragraph Font', [new Uint8Array(0)]);
    return null;
  });
  const out = new ByteSink();
  out.u16(20).u16(entries.length).u16(10);
  for (let i = 0; i < 8; i++) out.u16(0);
  entries.forEach(e => (e ? out.u16(e.length).raw(e) : out.u16(0)));
  return out.toBytes();
}
