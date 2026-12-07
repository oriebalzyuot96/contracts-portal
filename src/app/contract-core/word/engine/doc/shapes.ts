import { Bytes, readPlc } from './bytes';
import { FcLcb, Fib } from './fib';
import { EscherRecord, FspFlag } from './shapes.enum';
import { DocDrawings, EscherShape, Fspa, TextBoxStory } from './shapes.types';

const FSPA_SIZE = 26;
const FTXBXS_SIZE = 22;
/** Containers nest a few levels deep; a crafted file must not recurse without end. */
const MAX_DEPTH = 16;

/**
 * Reads the floating shapes of a Word 97 document: the OfficeArt drawing (OfficeArtContent at
 * DggInfo, [MS-DOC] 2.9.172), the FSPA anchors of the main and header documents, and the text box
 * stories (PlcftxbxTxt and PlcfHdrtxbxTxt).
 */
export function readDrawings(fib: Fib, table: Bytes): DocDrawings {
  const shapes = new Map<number, EscherShape>();
  const blips: number[] = [];
  const dgg = fib.fcLcb(FcLcb.DggInfo);
  const end = Math.min(table.length, dgg.fc + dgg.lcb);
  let o = dgg.fc;
  if (dgg.lcb >= 8 && table.u16(o + 2) === EscherRecord.DggContainer) {
    const len = table.u32(o + 4);
    walk(table, o + 8, Math.min(end, o + 8 + len), 0, shapes, blips);
    o += 8 + len;
    // OfficeArtWordDrawing: a dgglbl byte (0 main document, 1 headers) and an OfficeArtDgContainer.
    while (o + 9 <= end) {
      const at = o + 1;
      const recLen = table.u32(at + 4);
      if (table.u16(at + 2) === EscherRecord.DgContainer)
        walk(table, at + 8, Math.min(end, at + 8 + recLen), 0, shapes, blips);
      o = at + 8 + recLen;
    }
  }
  const hddBase = fib.ccpText + fib.ccpFtn;
  const anchors = new Map<number, Fspa>();
  for (const f of readFspas(table, fib, FcLcb.PlcSpaMom, 0)) anchors.set(f.cp, f);
  for (const f of readFspas(table, fib, FcLcb.PlcSpaHdr, hddBase)) anchors.set(f.cp, f);
  const txbxBase = hddBase + fib.ccpHdd + fib.ccpAtn + fib.ccpEdn;
  const textBoxes = [
    ...readTextBoxes(table, fib, FcLcb.PlcftxbxTxt, txbxBase, fib.ccpTxbx, false),
    ...readTextBoxes(
      table,
      fib,
      FcLcb.PlcfHdrtxbxTxt,
      txbxBase + fib.ccpTxbx,
      fib.ccpHdrTxbx,
      true
    ),
  ];
  return { shapes, blips, anchors, textBoxes };
}

function walk(
  b: Bytes,
  start: number,
  end: number,
  depth: number,
  shapes: Map<number, EscherShape>,
  blips: number[]
) {
  if (depth > MAX_DEPTH) return;
  let o = start;
  while (o + 8 <= end) {
    const verInst = b.u16(o);
    const type = b.u16(o + 2);
    const len = b.u32(o + 4);
    const body = o + 8;
    const next = Math.min(end, body + len);
    if (type === EscherRecord.SpContainer) {
      const shape = readShape(b, body, next);
      if (shape) shapes.set(shape.spid, shape);
    } else if (type === EscherRecord.Fbse) {
      blips.push(o);
    } else if ((verInst & 0xf) === 0xf) {
      walk(b, body, next, depth + 1, shapes, blips);
    }
    if (len > end - body) break;
    o = body + len;
  }
}

function readShape(b: Bytes, start: number, end: number): EscherShape | null {
  let shape: EscherShape | null = null;
  const props = new Map<number, number>();
  let clientTextId: number | null = null;
  for (let o = start; o + 8 <= end; ) {
    const verInst = b.u16(o);
    const type = b.u16(o + 2);
    const len = b.u32(o + 4);
    const body = o + 8;
    if (type === EscherRecord.Fsp && len >= 8) {
      shape = {
        spid: b.u32(body),
        type: verInst >> 4,
        flags: b.u32(body + 4),
        props,
        clientTextId: null,
      };
    } else if (type === EscherRecord.Opt || type === EscherRecord.TertiaryOpt) {
      const count = verInst >> 4;
      for (let i = 0; i < count && body + i * 6 + 6 <= end; i++) {
        const id = b.u16(body + i * 6);
        // Complex properties (strings, arrays) hold a byte count here; none of them is needed.
        if (!(id & 0x8000)) props.set(id & 0x3fff, b.u32(body + i * 6 + 2));
      }
    } else if (type === EscherRecord.ClientTextbox && len >= 4) {
      clientTextId = b.u32(body);
    }
    if (len > end - body) break;
    o = body + len;
  }
  if (!shape || shape.flags & FspFlag.Deleted) return null;
  shape.clientTextId = clientTextId;
  return shape;
}

function readFspas(table: Bytes, fib: Fib, index: FcLcb, base: number): Fspa[] {
  const { fc, lcb } = fib.fcLcb(index);
  const plc = readPlc(table, fc, lcb, FSPA_SIZE);
  const out: Fspa[] = [];
  for (let i = 0; i < plc.count; i++) {
    const at = plc.dataAt(i);
    const flags = table.u16(at + 20);
    out.push({
      cp: base + plc.cps[i],
      spid: table.u32(at),
      left: table.i32(at + 4),
      top: table.i32(at + 8),
      right: table.i32(at + 12),
      bottom: table.i32(at + 16),
      bx: (flags >> 1) & 3,
      by: (flags >> 3) & 3,
      wr: (flags >> 5) & 15,
      wrk: (flags >> 9) & 15,
      belowText: !!(flags & 0x4000),
    });
  }
  return out;
}

/** The last entry of a text box PLC is a placeholder Word adds; it has no story of its own. */
function readTextBoxes(
  table: Bytes,
  fib: Fib,
  index: FcLcb,
  base: number,
  ccp: number,
  header: boolean
): TextBoxStory[] {
  if (ccp <= 0) return [];
  const { fc, lcb } = fib.fcLcb(index);
  const plc = readPlc(table, fc, lcb, FTXBXS_SIZE);
  const out: TextBoxStory[] = [];
  for (let i = 0; i < plc.count - 1; i++) {
    const start = Math.min(Math.max(0, plc.cps[i]), ccp);
    const end = Math.min(Math.max(start, plc.cps[i + 1]), ccp);
    if (end > start)
      out.push({
        start: base + start,
        end: base + end,
        lid: table.i32(plc.dataAt(i) + 14),
        header,
      });
  }
  return out;
}

/** The text box story a shape shows: by its lTxid (high word is the 1-based story), else by FTXBXS.lid. */
export function storyOfShape(
  d: DocDrawings,
  shape: EscherShape,
  header: boolean,
  txid: number | undefined
): TextBoxStory | null {
  const own = d.textBoxes.filter(t => t.header === header);
  const byLid = own.find(t => t.lid === shape.spid);
  if (byLid) return byLid;
  const id = txid ?? shape.clientTextId;
  if (id === null || id === undefined) return null;
  return own[(id >>> 16) - 1] ?? null;
}
