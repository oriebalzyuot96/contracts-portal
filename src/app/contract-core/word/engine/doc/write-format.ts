/** Character and paragraph property modifiers for the Word 97-2003 writer, from plain descriptions; unset fields write nothing. */
import { colorRef, Sprm, SprmList } from './write-bytes';

export interface BorderFormat {
  style: string;
  /** Eighths of a point. */
  size: number;
  color: string;
}

const BRC_TYPES: Record<string, number> = {
  single: 1, thick: 2, double: 3, dotted: 6, dashed: 7, dotDash: 8, dotDotDash: 9, triple: 10, thinThickSmallGap: 11,
  thickThinSmallGap: 12, wave: 20, doubleWave: 21, dashSmallGap: 22, dashDotStroked: 23,
};
const ICO = ['000000', '0000FF', '00FFFF', '00FF00', 'FF00FF', 'FF0000', 'FFFF00', 'FFFFFF', '000080', '008080', '008000', '800080', '800000', '808000', '808080', 'C0C0C0'];
const hex = (c: string) => c.replace('#', '').toUpperCase();
const real = (b: BorderFormat | null | undefined): b is BorderFormat => !!b && b.style !== 'nil' && b.style !== 'none';
const width = (b: BorderFormat) => Math.min(96, Math.max(2, b.size));

/** A Brc: the colour as a COLORREF (automatic flag when none), width, type and space. */
export function brcOf(b: BorderFormat): number[] {
  const c = hex(b.color);
  const rgb = /^[0-9A-F]{6}$/.test(c) ? colorRef(c).slice(0, 3).concat(0) : [0, 0, 0, 0xff];
  return [...rgb, width(b), BRC_TYPES[b.style] ?? 1, 0, 0];
}

/** A Brc80 for a table cell side: four zero bytes for none; colours outside the 16 of the Ico table become automatic. */
export function brc80Of(b: BorderFormat | null | undefined): number[] {
  if (!real(b)) return [0, 0, 0, 0];
  const ico = ICO.indexOf(hex(b.color));
  return [width(b), BRC_TYPES[b.style] ?? 1, ico >= 0 ? ico + 1 : 0, 0];
}

const TAB_KIND: Record<string, number> = { left: 0, center: 1, right: 2, decimal: 3, bar: 4 };
const TAB_LEADER: Record<string, number> = { none: 0, dot: 1, hyphen: 2, underscore: 3, heavy: 4, middleDot: 5 };
const MAX_TABS = 40;

const HALF_POINTS = 2;

/** An ISO date as the DTTM of a Word file (minute, hour, day, month, year since 1900); 0 when it does not read. */
export function dttmOf(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return 0;
  const [year, month, day, hour, minute] = m.slice(1).map(Number);
  if (year < 1900) return 0;
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (((year - 1900) << 20) | (month << 16) | (day << 11) | (hour << 6) | minute | (weekday << 29)) >>> 0;
}

export interface ChpFormat {
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  underline?: boolean;
  vertAlign?: string | null;
  color?: string | null;
  background?: string | null;
  sizePt?: number;
  font?: string;
  rtl?: boolean;
  istd?: number;
  /** A tracked change: the index of its author, and its date as a DTTM. */
  rev?: { del: boolean; ibst: number; dttm: number };
}

export interface ParaFormat {
  rtl?: boolean;
  jc?: number;
  pageBreakBefore?: boolean;
  inTable?: boolean;
  indentTw?: number;
  outline?: number;
  before?: number;
  after?: number;
  line?: number;
  lineRule?: string;
  firstTw?: number;
  keepNext?: boolean;
  keepLines?: boolean;
  ilfo?: number;
  ilvl?: number;
  tabs?: { pos: number; val: string; leader: string }[];
  borders?: Partial<Record<'top' | 'left' | 'bottom' | 'right' | 'between', BorderFormat>>;
}

/** What a writer needs of the shared tables: the index of a font name. */
export interface FontIndex {
  font(name: string): number;
}

export function chpOf(r: ChpFormat, fonts: FontIndex): SprmList {
  const list = new SprmList();
  if (r.istd !== undefined) list.word(Sprm.CIstd, r.istd);
  if (r.rev) {
    const { del, ibst, dttm } = r.rev;
    list.byte(del ? Sprm.CRevDel : Sprm.CRevIns, 1).word(del ? Sprm.CDelAuthor : Sprm.CInsAuthor, ibst);
    if (dttm) list.dword(del ? Sprm.CDelDate : Sprm.CInsDate, dttm);
  }
  if (r.rtl) list.byte(Sprm.CBiDi, 1).byte(Sprm.CComplex, 1);
  if (r.font) {
    const f = fonts.font(r.font);
    list.word(Sprm.CFontAscii, f).word(Sprm.CFontHAnsi, f).word(Sprm.CFontCs, f);
  }
  if (r.sizePt !== undefined) {
    const size = Math.max(2, Math.round(r.sizePt * HALF_POINTS));
    list.word(Sprm.CSize, size).word(Sprm.CSizeCs, size);
  }
  if (r.bold) list.byte(Sprm.CBold, 1).byte(Sprm.CBoldBi, 1);
  if (r.italic) list.byte(Sprm.CItalic, 1).byte(Sprm.CItalicBi, 1);
  if (r.strike) list.byte(Sprm.CStrike, 1);
  if (r.underline) list.byte(Sprm.CUnderline, 1);
  if (r.vertAlign) list.byte(Sprm.CVertAlign, r.vertAlign === 'superscript' ? 1 : 2);
  if (r.color && /^#?[0-9a-f]{6}$/i.test(r.color))
    list.dword(Sprm.CColor, new DataView(Uint8Array.from(colorRef(r.color)).buffer).getUint32(0, true));
  if (r.background) list.sized(Sprm.CShade, [0, 0, 0, 0xff, ...colorRef(r.background), 0, 0]);
  return list;
}

export function paraOf(p: ParaFormat): SprmList {
  const list = new SprmList();
  if (p.rtl) list.byte(Sprm.PBiDi, 1);
  if (p.jc !== undefined) list.byte(Sprm.PJc, p.jc);
  if (p.keepLines) list.byte(Sprm.PKeepLines, 1);
  if (p.keepNext) list.byte(Sprm.PKeepNext, 1);
  if (p.pageBreakBefore) list.byte(Sprm.PPageBreakBefore, 1);
  if (p.inTable) list.byte(Sprm.PInTable, 1);
  if (p.ilvl !== undefined) list.byte(Sprm.PIlvl, p.ilvl);
  if (p.ilfo !== undefined) list.word(Sprm.PIlfo, p.ilfo);
  if (p.indentTw) list.word(p.rtl ? Sprm.PIndRight : Sprm.PIndLeft, p.indentTw);
  if (p.firstTw) list.word(Sprm.PIndFirst, p.firstTw);
  if (p.before) list.word(Sprm.PBefore, p.before);
  if (p.after) list.word(Sprm.PAfter, p.after);
  if (p.line !== undefined && (p.line !== 240 || (p.lineRule ?? 'auto') !== 'auto')) {
    const rule = p.lineRule ?? 'auto';
    list.dword(Sprm.PLine, ((rule === 'auto' ? 1 : 0) << 16) | ((rule === 'exact' ? -p.line : p.line) & 0xffff));
  }
  if (p.outline !== undefined) list.byte(Sprm.POutlineLvl, p.outline);
  const sides = [['top', Sprm.PBrcTop], ['left', Sprm.PBrcLeft], ['bottom', Sprm.PBrcBottom], ['right', Sprm.PBrcRight], ['between', Sprm.PBrcBetween]] as const;
  for (const [side, op] of sides) {
    const b = p.borders?.[side];
    if (real(b)) list.sized(op, brcOf(b));
  }
  const tabs = (p.tabs ?? []).filter(t => t.val in TAB_KIND).slice(0, MAX_TABS);
  if (tabs.length) {
    const data = [0, tabs.length];
    for (const t of tabs) data.push(t.pos & 255, (t.pos >> 8) & 255);
    for (const t of tabs) data.push(TAB_KIND[t.val] | ((TAB_LEADER[t.leader] ?? 0) << 3));
    list.sized(Sprm.PChgTabs, data);
  }
  return list;
}
