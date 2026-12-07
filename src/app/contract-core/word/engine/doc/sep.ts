import { Bytes, readPlc } from './bytes';
import { Fib, FcLcb } from './fib';
import { sprms } from './sprm';

/** Section properties ([MS-DOC] 2.9.260) with Word's defaults. */
export interface Sep {
  cpStart: number;
  cpEnd: number;
  bkc: number;
  titlePage: boolean;
  width: number;
  height: number;
  landscape: boolean;
  left: number;
  right: number;
  top: number;
  bottom: number;
  header: number;
  footer: number;
  gutter: number;
  columns: number;
  columnSpace: number;
  evenColumns: boolean;
  columnWidths: number[];
  columnSpaces: number[];
  bidi: boolean;
  vAlign: number;
  pgnStart: number | null;
  pgnFormat: number;
  lineNumbers: { countBy: number; distance: number; restart: number; start: number } | null;
}

const BKC = ['continuous', 'nextColumn', 'nextPage', 'evenPage', 'oddPage'];
const V_ALIGN = ['top', 'center', 'both', 'bottom'];
const PGN_FMT: Record<number, string> = { 0: 'decimal', 1: 'upperRoman', 2: 'lowerRoman', 3: 'upperLetter', 4: 'lowerLetter', 46: 'arabicAlpha', 48: 'arabicAbjad' };
const LINE_RESTART = ['newPage', 'newSection', 'continuous'];

function defaults(cpStart: number, cpEnd: number): Sep {
  return {
    cpStart, cpEnd, bkc: 2, titlePage: false, width: 12240, height: 15840, landscape: false,
    left: 1800, right: 1800, top: 1440, bottom: 1440, header: 720, footer: 720, gutter: 0,
    columns: 1, columnSpace: 720, evenColumns: true, columnWidths: [], columnSpaces: [], bidi: false, vAlign: 0,
    pgnStart: null, pgnFormat: 0, lineNumbers: null,
  };
}

/** Reads PlcfSed and each section's SEPX. */
export function readSections(word: Bytes, table: Bytes, fib: Fib): Sep[] {
  const { fc, lcb } = fib.fcLcb(FcLcb.PlcfSed);
  const plc = readPlc(table, fc, lcb, 12);
  const out: Sep[] = [];
  for (let i = 0; i < plc.count; i++) {
    const sep = defaults(plc.cps[i], plc.cps[i + 1]);
    const fcSepx = table.u32(plc.dataAt(i) + 2);
    if (fcSepx !== 0xffffffff && fcSepx < word.length) {
      const cb = word.i16(fcSepx);
      applySep(sep, word.slice(fcSepx + 2, cb));
    }
    let restart = false;
    for (const s of sprms(fcSepx !== 0xffffffff ? word.slice(fcSepx + 2, word.i16(fcSepx)) : null)) {
      if (s.op === 0x3011) restart = s.arg.u8(0) === 1;
    }
    if (!restart) sep.pgnStart = null;
    out.push(sep);
  }
  if (!out.length) out.push(defaults(0, fib.ccpText));
  return out;
}

function applySep(sep: Sep, grpprl: Uint8Array) {
  const lines = { countBy: 0, distance: 0, restart: 0, start: 1 };
  for (const { op, arg } of sprms(grpprl)) {
    switch (op) {
      case 0x3009: sep.bkc = arg.u8(0); break;
      case 0x300a: sep.titlePage = arg.u8(0) === 1; break;
      case 0xb01f: sep.width = arg.u16(0); break;
      case 0xb020: sep.height = arg.u16(0); break;
      case 0x301d: sep.landscape = arg.u8(0) === 2; break;
      case 0xb021: sep.left = arg.u16(0); break;
      case 0xb022: sep.right = arg.u16(0); break;
      case 0x9023: sep.top = arg.i16(0); break;
      case 0x9024: sep.bottom = arg.i16(0); break;
      case 0xb017: sep.header = arg.u16(0); break;
      case 0xb018: sep.footer = arg.u16(0); break;
      case 0xb025: sep.gutter = arg.u16(0); break;
      case 0x500b: sep.columns = arg.u16(0) + 1; break;
      case 0x900c: sep.columnSpace = arg.i16(0); break;
      case 0x3005: sep.evenColumns = arg.u8(0) === 1; break;
      case 0xf203: sep.columnWidths[arg.u8(0)] = arg.u16(1); break;
      case 0xf204: sep.columnSpaces[arg.u8(0)] = arg.u16(1); break;
      case 0x3228: sep.bidi = arg.u8(0) === 1; break;
      case 0x301a: sep.vAlign = arg.u8(0); break;
      case 0x501c: sep.pgnStart = arg.u16(0); break;
      case 0x7044: sep.pgnStart = arg.u32(0); break;
      case 0x300e: sep.pgnFormat = arg.u8(0); break;
      case 0x5015: lines.countBy = arg.u16(0); break;
      case 0x9016: lines.distance = arg.i16(0); break;
      case 0x3013: lines.restart = arg.u8(0); break;
      case 0x501b: lines.start = arg.u16(0) + 1; break;
    }
  }
  if (lines.countBy) sep.lineNumbers = lines;
}

/** w:sectPr for a section; `refs` holds its header and footer references. */
export function sectPrXml(sep: Sep, refs: string): string {
  let x = refs;
  if (sep.bkc !== 2) x += `<w:type w:val="${BKC[sep.bkc] ?? 'nextPage'}"/>`;
  x += `<w:pgSz w:w="${sep.width}" w:h="${sep.height}"${sep.landscape ? ' w:orient="landscape"' : ''}/>`;
  x += `<w:pgMar w:top="${sep.top}" w:right="${sep.right}" w:bottom="${sep.bottom}" w:left="${sep.left}" w:header="${sep.header}" w:footer="${sep.footer}" w:gutter="${sep.gutter}"/>`;
  if (sep.lineNumbers) {
    const l = sep.lineNumbers;
    x += `<w:lnNumType w:countBy="${l.countBy}"${l.distance ? ` w:distance="${l.distance}"` : ''} w:start="${l.start - 1}" w:restart="${LINE_RESTART[l.restart] ?? 'newPage'}"/>`;
  }
  const fmt = PGN_FMT[sep.pgnFormat];
  if (sep.pgnStart !== null || (fmt && fmt !== 'decimal')) {
    x += `<w:pgNumType${fmt && fmt !== 'decimal' ? ` w:fmt="${fmt}"` : ''}${sep.pgnStart !== null ? ` w:start="${sep.pgnStart}"` : ''}/>`;
  }
  if (sep.columns > 1) {
    if (sep.evenColumns || sep.columnWidths.length < sep.columns) {
      x += `<w:cols w:num="${sep.columns}" w:space="${sep.columnSpace}"/>`;
    } else {
      const cols = sep.columnWidths.slice(0, sep.columns).map((w, i) => `<w:col w:w="${w}"${i < sep.columns - 1 ? ` w:space="${sep.columnSpaces[i] ?? sep.columnSpace}"` : ''}/>`);
      x += `<w:cols w:num="${sep.columns}" w:equalWidth="0">${cols.join('')}</w:cols>`;
    }
  }
  if (sep.vAlign) x += `<w:vAlign w:val="${V_ALIGN[sep.vAlign] ?? 'top'}"/>`;
  if (sep.titlePage) x += '<w:titlePg/>';
  if (sep.bidi) x += '<w:bidi/>';
  return x;
}
