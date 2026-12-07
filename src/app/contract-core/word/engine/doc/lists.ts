import { Bytes } from './bytes';
import { applyChp, Chp, rPrXml } from './chp';
import { esc } from './common';
import { Fib, FcLcb } from './fib';
import { applyPap, Pap, pPrXml } from './pap';

/** One list level (LVL, [MS-DOC] 2.9.150). */
interface Level {
  start: number;
  nfc: number;
  jc: number;
  follow: number;
  legal: boolean;
  noRestart: boolean;
  text: string;
  papx: Uint8Array;
  chpx: Uint8Array;
}

interface List {
  lsid: number;
  simple: boolean;
  hybrid: boolean;
  levels: Level[];
}

interface Override {
  lsid: number;
  starts: Map<number, number>;
}

/** The document's lists (PlfLst) and list instances (PlfLfo) for numbering.xml. */
export interface Lists {
  lists: List[];
  overrides: Override[];
}

const LSTF = 28;
const LVLF = 28;

export function readLists(table: Bytes, fib: Fib): Lists {
  const out: Lists = { lists: [], overrides: [] };
  const lst = fib.fcLcb(FcLcb.PlfLst);
  if (lst.lcb >= 2) {
    const count = table.i16(lst.fc);
    let o = lst.fc + 2 + count * LSTF;
    for (let i = 0; i < count; i++) {
      const at = lst.fc + 2 + i * LSTF;
      const flags = table.u8(at + 26);
      const simple = !!(flags & 1);
      const list: List = { lsid: table.i32(at), simple, hybrid: !!(flags & 0x10), levels: [] };
      for (let l = 0; l < (simple ? 1 : 9); l++) {
        const [level, next] = readLevel(table, o);
        list.levels.push(level);
        o = next;
      }
      out.lists.push(list);
    }
  }
  const lfo = fib.fcLcb(FcLcb.PlfLfo);
  if (lfo.lcb >= 4) {
    const count = table.i32(lfo.fc);
    let data = lfo.fc + 4 + count * 16;
    for (let i = 0; i < count; i++) {
      const at = lfo.fc + 4 + i * 16;
      const ov: Override = { lsid: table.i32(at), starts: new Map() };
      const clfolvl = table.u8(at + 12);
      data += 4;
      for (let k = 0; k < clfolvl; k++) {
        const startAt = table.i32(data);
        const bits = table.u32(data + 4);
        data += 8;
        const ilvl = bits & 0xf;
        if (bits & 0x10) ov.starts.set(ilvl, startAt);
        if (bits & 0x20) data = readLevel(table, data)[1];
      }
      out.overrides.push(ov);
    }
  }
  return out;
}

function readLevel(b: Bytes, o: number): [Level, number] {
  const flags = b.u8(o + 5);
  const nums: number[] = [];
  for (let i = 0; i < 9; i++) nums.push(b.u8(o + 6 + i));
  const cbChpx = b.u8(o + 24);
  const cbPapx = b.u8(o + 25);
  const papx = b.slice(o + LVLF, cbPapx);
  const chpx = b.slice(o + LVLF + cbPapx, cbChpx);
  const xst = o + LVLF + cbPapx + cbChpx;
  const cch = b.u16(xst);
  const raw = b.utf16(xst + 2, cch);
  // Placeholder characters (0-8) stand for the number of that level; rgbxchNums gives their 1-based positions.
  const marks = new Set(nums.filter((n) => n > 0));
  let text = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    text += marks.has(i + 1) && c < 9 ? `%${c + 1}` : raw[i].replace('%', '%%');
  }
  const level: Level = {
    start: b.i32(o),
    nfc: b.u8(o + 4),
    jc: flags & 3,
    legal: !!(flags & 4),
    noRestart: !!(flags & 8),
    follow: b.u8(o + 15),
    text,
    papx,
    chpx,
  };
  return [level, xst + 2 + cch * 2];
}

const NFC: Record<number, string> = {
  0: 'decimal', 1: 'upperRoman', 2: 'lowerRoman', 3: 'upperLetter', 4: 'lowerLetter', 5: 'ordinal', 6: 'cardinalText',
  7: 'ordinalText', 8: 'hex', 9: 'chicago', 14: 'decimalFullWidth', 22: 'decimalZero', 23: 'bullet', 45: 'hebrew1',
  46: 'arabicAlpha', 47: 'hebrew2', 48: 'arabicAbjad', 255: 'none',
};
const FOLLOW = ['tab', 'space', 'nothing'];
const LVL_JC = ['left', 'center', 'right'];

/** numbering.xml, or null when the document has no lists. */
export function numberingXml(lists: Lists, fonts: string[], ns: string): string | null {
  if (!lists.lists.length || !lists.overrides.length) return null;
  const abstracts = lists.lists.map((list, id) => {
    const type = list.simple ? 'singleLevel' : list.hybrid ? 'hybridMultilevel' : 'multilevel';
    const levels = list.levels.map((lv, ilvl) => {
      const pap = applyPap({ istd: 0 } as Pap, lv.papx);
      const chp: Chp = applyChp({}, lv.chpx);
      const pPr = pPrXml({ ...pap, istd: 0 }, '', '');
      const rPr = rPrXml(chp, fonts, () => null);
      return (
        `<w:lvl w:ilvl="${ilvl}"><w:start w:val="${lv.start}"/><w:numFmt w:val="${NFC[lv.nfc] ?? 'decimal'}"/>` +
        (lv.noRestart ? '<w:lvlRestart w:val="0"/>' : '') +
        (lv.legal ? '<w:isLgl/>' : '') +
        `<w:suff w:val="${FOLLOW[lv.follow] ?? 'tab'}"/><w:lvlText w:val="${esc(lv.text)}"/><w:lvlJc w:val="${LVL_JC[lv.jc] ?? 'left'}"/>` +
        (pPr ? `<w:pPr>${pPr}</w:pPr>` : '') +
        (rPr ? `<w:rPr>${rPr}</w:rPr>` : '') +
        '</w:lvl>'
      );
    });
    const nsid = (list.lsid >>> 0).toString(16).toUpperCase().padStart(8, '0');
    return `<w:abstractNum w:abstractNumId="${id}"><w:nsid w:val="${nsid}"/><w:multiLevelType w:val="${type}"/>${levels.join('')}</w:abstractNum>`;
  });
  const nums = lists.overrides.map((ov, i) => {
    const abs = Math.max(0, lists.lists.findIndex((l) => l.lsid === ov.lsid));
    const starts = [...ov.starts].map(([lvl, start]) => `<w:lvlOverride w:ilvl="${lvl}"><w:startOverride w:val="${start}"/></w:lvlOverride>`).join('');
    return `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${abs}"/>${starts}</w:num>`;
  });
  return `<w:numbering ${ns}>${abstracts.join('')}${nums.join('')}</w:numbering>`;
}
