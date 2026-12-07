/** The list definitions (PlfLst) and list instances (PlfLfo) of a Word 97-2003 file: one list of nine levels per numId. */
import type { FlowList, FlowListLevel } from '../export/flow';
import { ByteSink, Sprm, SprmList } from './write-bytes';
import { chpOf } from './write-format';
import type { Shared } from './write-story';

const LSID_BASE = 0x2a000000;
const NO_STYLE = 0xfff;
const NFC: Record<string, number> = {
  decimal: 0, upperRoman: 1, lowerRoman: 2, upperLetter: 3, lowerLetter: 4, ordinal: 5, cardinalText: 6, ordinalText: 7,
  hex: 8, chicago: 9, decimalFullWidth: 14, decimalZero: 22, bullet: 23, hebrew1: 45, arabicAlpha: 46, hebrew2: 47, arabicAbjad: 48, none: 255,
};
const FOLLOW: Record<string, number> = { tab: 0, space: 1, nothing: 2 };
const JC: Record<string, number> = { left: 0, center: 1, right: 2 };

function level(l: FlowListLevel, shared: Shared): Uint8Array {
  const chars: number[] = [];
  const marks = new Array<number>(9).fill(0);
  let k = 0;
  for (let i = 0; i < l.text.length && chars.length < 255; i++) {
    const digit = /^%([1-9])/.exec(l.text.slice(i));
    if (digit) {
      if (k < 9) marks[k++] = chars.length + 1;
      chars.push(Number(digit[1]) - 1);
      i++;
    } else chars.push(l.text.charCodeAt(i));
  }
  const papx = new SprmList();
  if (l.leftTw) papx.word(Sprm.PIndLeft, l.leftTw);
  if (l.firstTw) papx.word(Sprm.PIndFirst, l.firstTw);
  const chpx = l.font ? chpOf({ font: l.font }, shared) : new SprmList();
  const [p, c] = [papx.toBytes(), chpx.toBytes()];
  const out = new ByteSink().u32(l.start).u8(NFC[l.numFmt] ?? 0).u8(JC[l.jc] ?? 0);
  out.raw(marks).u8(FOLLOW[l.suff] ?? 0).u32(0).u32(0).u8(c.length).u8(p.length).u8(0).u8(0);
  out.raw(p).raw(c).u16(chars.length);
  for (const ch of chars) out.u16(ch);
  return out.toBytes();
}

/** The two table-stream blocks for the lists, and the ilfo of each numId (1-based, in the order given). */
export function listTables(lists: FlowList[], shared: Shared): { lst: Uint8Array; lfo: Uint8Array } | null {
  if (!lists.length) return null;
  const lst = new ByteSink().u16(lists.length);
  const lfo = new ByteSink().u32(lists.length);
  lists.forEach((list, i) => {
    const lsid = LSID_BASE + i;
    lst.u32(lsid).u32(lsid);
    for (let k = 0; k < 9; k++) lst.u16(NO_STYLE);
    lst.u8(0).u8(0);
    lfo.u32(lsid).u32(0).u32(0).u8(0).u8(0).u8(0).u8(0);
    shared.ilfo.set(list.numId, i + 1);
  });
  for (const list of lists) for (const l of list.levels) lst.raw(level(l, shared));
  for (let i = 0; i < lists.length; i++) lfo.u32(0xffffffff);
  return { lst: lst.toBytes(), lfo: lfo.toBytes() };
}
