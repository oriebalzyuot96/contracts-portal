import { Bytes } from './bytes';
import { Border, brc, brc80, borderXml, Shading, shd, shd80, shdXml } from './common';
import { sgcOf, sprms } from './sprm';

/** A tab stop; `clear` removes one the style set. */
export interface TabStop {
  pos: number;
  val: string;
  leader: string;
}

/** Paragraph properties carried to w:pPr. Unset means "as the style". */
export interface Pap {
  istd: number;
  jc?: string;
  /** The Word 97 sprms are physical (page left and right); the newer ones logical. */
  jc80?: string;
  indLeft80?: number;
  indRight80?: number;
  bidi?: boolean;
  indLeft?: number;
  indRight?: number;
  indFirst?: number;
  before?: number;
  after?: number;
  beforeAuto?: boolean;
  afterAuto?: boolean;
  line?: { val: number; rule: string };
  keep?: boolean;
  keepNext?: boolean;
  pageBreakBefore?: boolean;
  widowControl?: boolean;
  contextualSpacing?: boolean;
  outlineLvl?: number;
  ilvl?: number;
  ilfo?: number;
  tabs?: TabStop[];
  borders?: Partial<Record<'top' | 'left' | 'bottom' | 'right' | 'between', Border | null>>;
  shd?: Shading | null;
  inTable?: boolean;
  ttp?: boolean;
  itap?: number;
  innerCell?: boolean;
  innerTtp?: boolean;
  /** Offset of a grpprl in the Data stream (sprmPHugePapx). */
  huge?: number;
  /** Table sprms of a row-end paragraph. */
  tableSprms?: Uint8Array[];
}

const JC = ['left', 'center', 'right', 'both', 'distribute', 'mediumKashida', 'numTab', 'highKashida', 'lowKashida', 'thaiDistribute'];
const TAB_JC = ['left', 'center', 'right', 'decimal', 'bar', 'clear', 'num', 'left'];
const TAB_LEADER = ['none', 'dot', 'hyphen', 'underscore', 'heavy', 'middleDot'];
const BORDER_OPS: Record<number, ['top' | 'left' | 'bottom' | 'right' | 'between', boolean]> = {
  0x6424: ['top', true], 0x6425: ['left', true], 0x6426: ['bottom', true], 0x6427: ['right', true], 0x6428: ['between', true],
  0xc64e: ['top', false], 0xc64f: ['left', false], 0xc650: ['bottom', false], 0xc651: ['right', false], 0xc652: ['between', false],
};

/** Applies the paragraph sprms of a grpprl and keeps its table sprms aside. */
export function applyPap(pap: Pap, grpprl: Uint8Array | null): Pap {
  for (const { op, arg } of sprms(grpprl)) {
    if (sgcOf(op) === 5) {
      (pap.tableSprms ??= []).push(rebuild(op, arg));
      continue;
    }
    const border = BORDER_OPS[op];
    if (border) {
      (pap.borders ??= {})[border[0]] = border[1] ? brc80(arg, 0) : brc(arg, 0);
      continue;
    }
    switch (op) {
      case 0x4600: pap.istd = arg.u16(0); break;
      case 0x2403: pap.jc80 = JC[arg.u8(0)] ?? 'left'; break;
      case 0x2461: pap.jc = JC[arg.u8(0)] ?? 'left'; break;
      case 0x2405: pap.keep = arg.u8(0) === 1; break;
      case 0x2406: pap.keepNext = arg.u8(0) === 1; break;
      case 0x2407: pap.pageBreakBefore = arg.u8(0) === 1; break;
      case 0x260a: pap.ilvl = arg.u8(0); break;
      case 0x460b: pap.ilfo = arg.i16(0); break;
      case 0x840e: pap.indRight80 = arg.i16(0); break;
      case 0x845d: pap.indRight = arg.i16(0); break;
      case 0x840f: pap.indLeft80 = arg.i16(0); break;
      case 0x845e: pap.indLeft = arg.i16(0); break;
      case 0x8411: case 0x8460: pap.indFirst = arg.i16(0); break;
      case 0x6412: {
        const val = arg.i16(0);
        const mult = arg.i16(2);
        pap.line = mult ? { val, rule: 'auto' } : val < 0 ? { val: -val, rule: 'exact' } : { val, rule: 'atLeast' };
        break;
      }
      case 0xa413: pap.before = arg.u16(0); break;
      case 0xa414: pap.after = arg.u16(0); break;
      case 0x245b: pap.beforeAuto = arg.u8(0) === 1; break;
      case 0x245c: pap.afterAuto = arg.u8(0) === 1; break;
      case 0xc60d: case 0xc615: pap.tabs = changeTabs(pap.tabs ?? [], arg, op === 0xc615); break;
      case 0x2416: pap.inTable = arg.u8(0) === 1; break;
      case 0x2417: pap.ttp = arg.u8(0) === 1; break;
      case 0x6649: pap.itap = arg.i32(0); break;
      case 0x664a: pap.itap = (pap.itap ?? 0) + arg.i32(0); break;
      case 0x244b: pap.innerCell = arg.u8(0) === 1; break;
      case 0x244c: pap.innerTtp = arg.u8(0) === 1; break;
      case 0x2431: pap.widowControl = arg.u8(0) === 1; break;
      case 0x246d: pap.contextualSpacing = arg.u8(0) === 1; break;
      case 0x2640: pap.outlineLvl = arg.u8(0); break;
      case 0x2441: pap.bidi = arg.u8(0) === 1; break;
      case 0x442d: pap.shd = shd80(arg, 0); break;
      case 0xc64d: pap.shd = shd(arg, 0); break;
      case 0x6646: pap.huge = arg.u32(0); break;
    }
  }
  return pap;
}

/** The sprm again as bytes, so table properties can be read later in their own pass. */
function rebuild(op: number, arg: Bytes): Uint8Array {
  const spra = op >> 13;
  const prefix = spra !== 6 ? 0 : op === 0xd608 ? 2 : 1;
  const out = new Uint8Array(2 + prefix + arg.length);
  out[0] = op & 0xff;
  out[1] = op >> 8;
  if (prefix === 2) {
    out[2] = (arg.length + 1) & 0xff;
    out[3] = (arg.length + 1) >> 8;
  } else if (prefix === 1) out[2] = arg.length & 0xff;
  out.set(arg.data, 2 + prefix);
  return out;
}

function changeTabs(tabs: TabStop[], arg: Bytes, withClose: boolean): TabStop[] {
  let o = 0;
  const del = arg.u8(o++);
  const removed: number[] = [];
  for (let i = 0; i < del; i++) removed.push(arg.i16(o + i * 2));
  o += del * 2 * (withClose ? 2 : 1);
  const add = arg.u8(o++);
  const added: TabStop[] = [];
  for (let i = 0; i < add; i++) {
    const tbd = arg.u8(o + add * 2 + i);
    added.push({ pos: arg.i16(o + i * 2), val: TAB_JC[tbd & 7] ?? 'left', leader: TAB_LEADER[(tbd >> 3) & 7] ?? 'none' });
  }
  const kept = tabs.filter((t) => !removed.includes(t.pos) && !added.some((a) => a.pos === t.pos));
  const cleared = removed.filter((p) => !tabs.some((t) => t.pos === p) && !added.some((a) => a.pos === p)).map((pos) => ({ pos, val: 'clear', leader: 'none' }));
  return [...kept, ...added, ...cleared].sort((a, b) => a.pos - b.pos);
}

const on = (name: string, v: boolean | undefined) => (v === undefined ? '' : v ? `<w:${name}/>` : `<w:${name} w:val="0"/>`);

/** w:pPr children in schema order; `head` is w:pStyle and `numPr` the list reference. */
export function pPrXml(pap: Pap, head: string, numPr: string): string {
  const swap = (v: string | undefined) => (pap.bidi && v === 'left' ? 'right' : pap.bidi && v === 'right' ? 'left' : v);
  const jc = pap.jc ?? swap(pap.jc80);
  const indLeft = pap.indLeft ?? (pap.bidi ? pap.indRight80 : pap.indLeft80);
  const indRight = pap.indRight ?? (pap.bidi ? pap.indLeft80 : pap.indRight80);
  let x = head;
  x += on('keepNext', pap.keepNext) + on('keepLines', pap.keep) + on('pageBreakBefore', pap.pageBreakBefore);
  x += on('widowControl', pap.widowControl);
  x += numPr;
  const b = pap.borders;
  if (b) {
    const inner = borderXml('top', b.top) + borderXml('left', b.left) + borderXml('bottom', b.bottom) + borderXml('right', b.right) + borderXml('between', b.between);
    if (inner) x += `<w:pBdr>${inner}</w:pBdr>`;
  }
  x += shdXml(pap.shd);
  if (pap.tabs?.length) x += `<w:tabs>${pap.tabs.map((t) => `<w:tab w:val="${t.val}"${t.leader !== 'none' ? ` w:leader="${t.leader}"` : ''} w:pos="${t.pos}"/>`).join('')}</w:tabs>`;
  x += on('bidi', pap.bidi);
  const sp: string[] = [];
  if (pap.before !== undefined) sp.push(`w:before="${pap.before}"`);
  if (pap.beforeAuto !== undefined) sp.push(`w:beforeAutospacing="${pap.beforeAuto ? 1 : 0}"`);
  if (pap.after !== undefined) sp.push(`w:after="${pap.after}"`);
  if (pap.afterAuto !== undefined) sp.push(`w:afterAutospacing="${pap.afterAuto ? 1 : 0}"`);
  if (pap.line) sp.push(`w:line="${pap.line.val}" w:lineRule="${pap.line.rule}"`);
  if (sp.length) x += `<w:spacing ${sp.join(' ')}/>`;
  const ind: string[] = [];
  // Indents are stored logically (leading and trailing edge), like w:ind in a bidi paragraph.
  if (indLeft !== undefined) ind.push(`w:left="${indLeft}"`);
  if (indRight !== undefined) ind.push(`w:right="${indRight}"`);
  if (pap.indFirst !== undefined) ind.push(pap.indFirst < 0 ? `w:hanging="${-pap.indFirst}"` : `w:firstLine="${pap.indFirst}"`);
  if (ind.length) x += `<w:ind ${ind.join(' ')}/>`;
  x += on('contextualSpacing', pap.contextualSpacing);
  if (jc) x += `<w:jc w:val="${jc}"/>`;
  if (pap.outlineLvl !== undefined && pap.outlineLvl < 9) x += `<w:outlineLvl w:val="${pap.outlineLvl}"/>`;
  return x;
}
