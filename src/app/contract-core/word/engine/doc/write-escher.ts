/**
 * Floating text boxes of a Word 97-2003 file: the OfficeArt drawing (DggInfo: a drawing group container,
 * then the main document's drawing with one text box shape each), the FSPA anchors (PlcSpaMom) and the
 * text box story table (PlcftxbxTxt). The text of each box is a story after the endnotes.
 */
import type { FlowTextBox } from '../export/flow';
import { ByteSink } from './write-bytes';

const FIRST_SPID = 1025;
const SHAPE_TEXT_BOX = 202;
const SHAPE_PATRIARCH = 0;
const FSP_PATRIARCH = 0x5;
const FSP_HAVE_ANCHOR_AND_TYPE = 0xa00;
const EMU_PER_PX = 9525;
const FTXBXS_SIZE = 22;

enum Rec {
  Dgg = 0xf006,
  DggContainer = 0xf000,
  Dg = 0xf008,
  DgContainer = 0xf002,
  SpgrContainer = 0xf003,
  Spgr = 0xf009,
  SpContainer = 0xf004,
  Fsp = 0xf00a,
  Opt = 0xf00b,
  ClientTextbox = 0xf00d,
}

enum Prop {
  LTxid = 0x0080,
  FillColor = 0x0181,
  FillBooleans = 0x01bf,
  LineColor = 0x01c0,
  LineWidth = 0x01cb,
  LineBooleans = 0x01ff,
}

const FILLED = (1 << 20) | (1 << 4);
const NOT_FILLED = 1 << 20;
const LINED = (1 << 19) | (1 << 3);
const NOT_LINED = 1 << 19;

const record = (ver: number, inst: number, type: Rec, body: Uint8Array): Uint8Array =>
  new ByteSink().u16(ver | (inst << 4)).u16(type).u32(body.length).raw(body).toBytes();

const container = (type: Rec, parts: Uint8Array[]): Uint8Array => record(0xf, 0, type, new ByteSink().raw(parts.flatMap(p => Array.from(p))).toBytes());

/** A COLORREF-less integer as the shape properties hold it: blue, green, red from the top byte down. */
function colorValue(hex: string | null, fallback: number): number {
  const v = (hex ?? '').replace('#', '');
  return /^[0-9a-f]{6}$/i.test(v) ? parseInt(v.slice(0, 2), 16) | (parseInt(v.slice(2, 4), 16) << 8) | (parseInt(v.slice(4, 6), 16) << 16) : fallback;
}

function shape(box: FlowTextBox, index: number): Uint8Array {
  const spid = FIRST_SPID + index;
  const props: [Prop, number][] = [
    [Prop.LTxid, (index + 1) << 16],
    [Prop.FillColor, colorValue(box.fill, 0xffffff)],
    [Prop.FillBooleans, box.fill ? FILLED : NOT_FILLED],
    [Prop.LineColor, colorValue(box.line, 0)],
    [Prop.LineWidth, Math.round(box.lineWidth * EMU_PER_PX)],
    [Prop.LineBooleans, box.line ? LINED : NOT_LINED],
  ];
  const opt = new ByteSink();
  for (const [id, value] of props) opt.u16(id).u32(value);
  return container(Rec.SpContainer, [
    record(2, SHAPE_TEXT_BOX, Rec.Fsp, new ByteSink().u32(spid).u32(FSP_HAVE_ANCHOR_AND_TYPE).toBytes()),
    record(3, props.length, Rec.Opt, opt.toBytes()),
    record(0, 0, Rec.ClientTextbox, new ByteSink().u32((index + 1) << 16).toBytes()),
  ]);
}

/** The content of DggInfo for the boxes of the main document. */
export function drawingBlock(boxes: FlowTextBox[]): Uint8Array {
  const dgg = new ByteSink().u32(FIRST_SPID + boxes.length).u32(2).u32(boxes.length + 1).u32(1).u32(1).u32(boxes.length + 2);
  const group = container(Rec.DggContainer, [record(0, 0, Rec.Dgg, dgg.toBytes())]);
  const patriarch = container(Rec.SpContainer, [
    record(1, 0, Rec.Spgr, new ByteSink().raw(new Array(16).fill(0)).toBytes()),
    record(2, SHAPE_PATRIARCH, Rec.Fsp, new ByteSink().u32(FIRST_SPID - 1).u32(FSP_PATRIARCH).toBytes()),
  ]);
  const dg = container(Rec.DgContainer, [
    record(0, 1, Rec.Dg, new ByteSink().u32(boxes.length + 1).u32(FIRST_SPID + boxes.length).toBytes()),
    container(Rec.SpgrContainer, [patriarch, ...boxes.map(shape)]),
  ]);
  return new ByteSink().raw(group).u8(0).raw(dg).toBytes();
}

/** PlcSpaMom: the anchor characters and the FSPA of each box. */
export function fspaPlc(cps: number[], boxes: FlowTextBox[], textEnd: number): Uint8Array {
  const out = new ByteSink();
  for (const cp of cps) out.u32(cp);
  out.u32(textEnd);
  boxes.forEach((b, i) => {
    const flags = (b.bx << 1) | (b.by << 3) | (b.wrap << 5) | (b.behind ? 0x4000 : 0);
    out.u32(FIRST_SPID + i).u32(b.left).u32(b.top).u32(b.left + b.width).u32(b.top + b.height).u16(flags).u32(0);
  });
  return out.toBytes();
}

/** PlcftxbxTxt: where each box's story starts, with the placeholder entry Word adds at the end. */
export function textBoxPlc(starts: number[], storyLength: number): Uint8Array {
  const out = new ByteSink();
  for (const s of starts) out.u32(s);
  out.u32(storyLength).u32(storyLength);
  for (let i = 0; i <= starts.length; i++) {
    const data = new Array(FTXBXS_SIZE).fill(0);
    const at = new ByteSink().u32(i < starts.length ? FIRST_SPID + i : 0).toBytes();
    data.splice(14, 4, ...Array.from(at));
    out.raw(data);
  }
  return out.toBytes();
}

