import { Bytes, readPlc, readSttb } from './bytes';
import { dttm } from './sprm';
import { applyChp, Chp } from './chp';
import { Fib, FcLcb } from './fib';
import { readFonts } from './fonts';
import { Lists, readLists } from './lists';
import { readSections, Sep } from './sep';
import { readStyleSheet, StyleSheet, styleIds } from './stsh';
import { DocText, FcRuns, readChpxRuns, readPapxRuns } from './text';

/** Notes of one kind: reference positions in the main text and their stories. */
export interface Notes {
  refs: number[];
  custom: boolean[];
  stories: [number, number][];
}

export interface Annotation {
  ref: number;
  author: string;
  initials: string;
  /** The date of the comment as an ISO date and time, when the file has one (AtrdExtra). */
  date: string | null;
  story: [number, number];
  range: [number, number] | null;
}

export interface Bookmark {
  name: string;
  start: number;
  end: number;
}

/** Everything read from the streams, before any XML is written. */
export interface DocModel {
  fib: Fib;
  word: Bytes;
  table: Bytes;
  data: Bytes | null;
  text: DocText;
  chpx: FcRuns;
  papx: FcRuns;
  fonts: string[];
  sheet: StyleSheet;
  styleIds: Map<number, string>;
  lists: Lists;
  sections: Sep[];
  facingPages: boolean;
  defaultTab: number;
  /** Header stories, as absolute character positions: story i is [hdd[i], hdd[i+1]). */
  hdd: number[];
  footnotes: Notes;
  endnotes: Notes;
  comments: Annotation[];
  bookmarks: Bookmark[];
  revAuthors: string[];
  /** Resolved character properties of a style, for "opposite of the style" toggles. */
  styleChp(istd: number): Chp;
}

export function readModel(fib: Fib, word: Bytes, table: Bytes, data: Bytes | null): DocModel {
  const text = new DocText(word, table, fib);
  const sheet = readStyleSheet(table, fib);
  const ftnBase = fib.ccpText;
  const hddBase = ftnBase + fib.ccpFtn;
  const atnBase = hddBase + fib.ccpHdd;
  const ednBase = atnBase + fib.ccpAtn;
  const plc = (i: FcLcb, cb: number) => {
    const { fc, lcb } = fib.fcLcb(i);
    return readPlc(table, fc, lcb, cb);
  };
  const dop = fib.fcLcb(FcLcb.Dop);
  const memo = new Map<number, Chp>();
  const styleChp = (istd: number, depth = 0): Chp => {
    const hit = memo.get(istd);
    if (hit) return hit;
    const s = sheet.styles[istd];
    if (!s || depth > 10) return {};
    const base = s.basedOn >= 0 && s.basedOn !== istd ? { ...styleChp(s.basedOn, depth + 1) } : {};
    const chp = applyChp(base, s.chpx);
    memo.set(istd, chp);
    return chp;
  };
  return {
    fib, word, table, data, text, sheet,
    chpx: readChpxRuns(word, table, fib),
    papx: readPapxRuns(word, table, fib),
    fonts: readFonts(table, fib),
    styleIds: styleIds(sheet),
    lists: readLists(table, fib),
    sections: readSections(word, table, fib),
    facingPages: dop.lcb > 0 && !!(table.u8(dop.fc) & 1),
    defaultTab: dop.lcb > 12 ? table.u16(dop.fc + 10) : 720,
    hdd: fib.ccpHdd ? plc(FcLcb.PlcfHdd, 0).cps.map((cp) => cp + hddBase) : [],
    footnotes: readNotes(plc(FcLcb.PlcffndRef, 2), plc(FcLcb.PlcffndTxt, 0), table, ftnBase, text),
    endnotes: readNotes(plc(FcLcb.PlcfendRef, 2), plc(FcLcb.PlcfendTxt, 0), table, ednBase, text),
    comments: readAnnotations(table, fib, atnBase),
    bookmarks: readBookmarks(table, fib),
    revAuthors: (() => { const r = fib.fcLcb(FcLcb.SttbfRMark); return readSttb(table, r.fc, r.lcb).strings; })(),
    styleChp: (istd) => styleChp(istd),
  };
}

function readNotes(ref: ReturnType<typeof readPlc>, txt: ReturnType<typeof readPlc>, table: Bytes, base: number, text: DocText): Notes {
  const notes: Notes = { refs: [], custom: [], stories: [] };
  for (let i = 0; i < ref.count; i++) {
    const cp = ref.cps[i];
    notes.refs.push(cp);
    notes.custom.push(table.i16(ref.dataAt(i)) === 0 && text.charAt(cp) !== '\u0002');
    const start = txt.cps[i] ?? 0;
    const end = txt.cps[i + 1] ?? start;
    notes.stories.push([base + start, base + end]);
  }
  return notes;
}

/** Size of an ATRDPost10 in AtrdExtra. */
const ATRD_POST10 = 18;

function readAnnotations(table: Bytes, fib: Fib, base: number): Annotation[] {
  const get = (i: FcLcb) => fib.fcLcb(i);
  const refs = readPlc(table, get(FcLcb.PlcfandRef).fc, get(FcLcb.PlcfandRef).lcb, 30);
  const txt = readPlc(table, get(FcLcb.PlcfandTxt).fc, get(FcLcb.PlcfandTxt).lcb, 0);
  const owners: string[] = [];
  const own = get(FcLcb.GrpXstAtnOwners);
  for (let o = own.fc; o + 2 <= own.fc + own.lcb; ) {
    const cch = table.u16(o);
    owners.push(table.utf16(o + 2, cch));
    o += 2 + cch * 2;
  }
  // Ranges: bookmarks tagged with the annotation's lTag.
  const names = get(FcLcb.SttbfAtnBkmk);
  const tags = readSttb(table, names.fc, names.lcb).extra.map((at) => table.i32(at + 2));
  const tagIndex = new Map<number, number>();
  tags.forEach((t, i) => {
    if (!tagIndex.has(t)) tagIndex.set(t, i);
  });
  const bkf = readPlc(table, get(FcLcb.PlcfAtnBkf).fc, get(FcLcb.PlcfAtnBkf).lcb, 4);
  const bkl = readPlc(table, get(FcLcb.PlcfAtnBkl).fc, get(FcLcb.PlcfAtnBkl).lcb, 0);
  const out: Annotation[] = [];
  for (let i = 0; i < refs.count; i++) {
    const at = refs.dataAt(i);
    const cch = Math.min(9, table.u16(at));
    const tag = table.i32(at + 26);
    const k = tag !== -1 ? (tagIndex.get(tag) ?? -1) : -1;
    let range: [number, number] | null = null;
    if (k >= 0 && k < bkf.count) {
      const end = bkl.cps[table.u16(bkf.dataAt(k))];
      if (end !== undefined) range = [bkf.cps[k], end];
    }
    const extra = get(FcLcb.AtrdExtra);
    out.push({
      date: extra.lcb >= (i + 1) * ATRD_POST10 ? dttm(table.u32(extra.fc + i * ATRD_POST10)) : null,
      ref: refs.cps[i],
      initials: table.utf16(at + 2, cch),
      author: owners[table.u16(at + 20)] ?? '',
      story: [base + (txt.cps[i] ?? 0), base + (txt.cps[i + 1] ?? txt.cps[i] ?? 0)],
      range,
    });
  }
  return out;
}

function readBookmarks(table: Bytes, fib: Fib): Bookmark[] {
  const names = fib.fcLcb(FcLcb.SttbfBkmk);
  const list = readSttb(table, names.fc, names.lcb).strings;
  const f = fib.fcLcb(FcLcb.PlcfBkf);
  const l = fib.fcLcb(FcLcb.PlcfBkl);
  const bkf = readPlc(table, f.fc, f.lcb, 4);
  const bkl = readPlc(table, l.fc, l.lcb, 0);
  const out: Bookmark[] = [];
  for (let i = 0; i < Math.min(list.length, bkf.count); i++) {
    const end = bkl.cps[table.u16(bkf.dataAt(i))];
    if (end !== undefined && list[i]) out.push({ name: list[i], start: bkf.cps[i], end });
  }
  return out;
}
