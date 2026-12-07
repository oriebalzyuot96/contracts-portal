import { esc } from './common';
import { EscherProp } from './shapes.enum';
import { EscherShape, Fspa } from './shapes.types';

export const EMU_PER_TWIP = 635;
const PIC_URI = 'http://schemas.openxmlformats.org/drawingml/2006/picture';
const WPS_URI = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape';
/** Word's own base for wp:anchor/@relativeHeight; later shapes stack above earlier ones. */
const Z_BASE = 251659264;
const H_FROM = ['margin', 'page', 'column'];
const V_FROM = ['margin', 'page', 'paragraph'];
const WRAP_SIDE = ['bothSides', 'left', 'right', 'largest'];
const WRAP_TOP_BOTTOM = 1;
const WRAP_NONE = 3;
/** Default text box insets in EMUs ([MS-ODRAW] dxTextLeft… defaults). */
const INSET_X = 91440;
const INSET_Y = 45720;
const ANCHORS = ['t', 'ctr', 'b', 't', 'ctr', 'b'];
/** OfficeArtCOLORREF flags in the high byte: anything set names a palette, scheme or system colour. */
const COLOR_FLAGS = 0xff000000;

/** A shape's position and size from its FSPA, in EMUs, with the default box when the rectangle is empty. */
export function anchorBox(f: Fspa): {
  x: number;
  y: number;
  cx: number;
  cy: number;
  valid: boolean;
} {
  const w = f.right - f.left;
  const h = f.bottom - f.top;
  const valid = w > 0 && h > 0 && f.bx <= 2 && f.by <= 2;
  return {
    x: f.left * EMU_PER_TWIP,
    y: f.top * EMU_PER_TWIP,
    cx: (valid ? w : 2880) * EMU_PER_TWIP,
    cy: (valid ? h : 720) * EMU_PER_TWIP,
    valid,
  };
}

/** A floating drawing (wp:anchor) placed as its FSPA says, around the given a:graphicData. */
export function anchorXml(f: Fspa, id: number, name: string, graphicData: string): string {
  const { x, y, cx, cy } = anchorBox(f);
  const wrap =
    f.wr === WRAP_NONE
      ? '<wp:wrapNone/>'
      : f.wr === WRAP_TOP_BOTTOM
        ? '<wp:wrapTopAndBottom/>'
        : `<wp:wrapSquare wrapText="${WRAP_SIDE[f.wrk] ?? 'bothSides'}"/>`;
  return (
    `<w:drawing><wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="${Z_BASE + id}" ` +
    `behindDoc="${f.belowText ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>` +
    `<wp:positionH relativeFrom="${H_FROM[f.bx] ?? 'column'}"><wp:posOffset>${x}</wp:posOffset></wp:positionH>` +
    `<wp:positionV relativeFrom="${V_FROM[f.by] ?? 'paragraph'}"><wp:posOffset>${y}</wp:posOffset></wp:positionV>` +
    `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>${wrap}` +
    `<wp:docPr id="${id}" name="${esc(name)}"/><wp:cNvGraphicFramePr/>` +
    `<a:graphic>${graphicData}</a:graphic></wp:anchor></w:drawing>`
  );
}

const hexColor = (v: number) =>
  [v & 255, (v >> 8) & 255, (v >> 16) & 255]
    .map(n => n.toString(16).padStart(2, '0').toUpperCase())
    .join('');

/** A boolean of a property group: its value bit counts only when its "use" bit, 16 higher, is set. */
function flag(shape: EscherShape, prop: EscherProp, bit: number, fallback: boolean): boolean {
  const v = shape.props.get(prop);
  if (v === undefined || !(v & (1 << (bit + 16)))) return fallback;
  return !!(v & (1 << bit));
}

function colorOf(shape: EscherShape, prop: EscherProp, fallback: string): string {
  const v = shape.props.get(prop);
  return v === undefined || v & COLOR_FLAGS ? fallback : hexColor(v);
}

/** A text box (wps:wsp with txbxContent) holding `content`, with the shape's fill, line and insets. */
export function textBoxGraphic(
  shape: EscherShape,
  cx: number,
  cy: number,
  content: string
): string {
  const filled = flag(shape, EscherProp.FillBooleans, 4, true);
  const lined = flag(shape, EscherProp.LineBooleans, 3, true);
  const fill = filled
    ? `<a:solidFill><a:srgbClr val="${colorOf(shape, EscherProp.FillColor, 'FFFFFF')}"/></a:solidFill>`
    : '<a:noFill/>';
  const width = shape.props.get(EscherProp.LineWidth) ?? 9525;
  const line = lined
    ? `<a:ln w="${width}"><a:solidFill><a:srgbClr val="${colorOf(shape, EscherProp.LineColor, '000000')}"/></a:solidFill></a:ln>`
    : '<a:ln><a:noFill/></a:ln>';
  const p = shape.props;
  const insets =
    `lIns="${p.get(EscherProp.DxTextLeft) ?? INSET_X}" tIns="${p.get(EscherProp.DyTextTop) ?? INSET_Y}" ` +
    `rIns="${p.get(EscherProp.DxTextRight) ?? INSET_X}" bIns="${p.get(EscherProp.DyTextBottom) ?? INSET_Y}"`;
  const anchor = ANCHORS[p.get(EscherProp.AnchorText) ?? 0] ?? 't';
  return (
    `<a:graphicData uri="${WPS_URI}"><wps:wsp><wps:cNvSpPr txBox="1"/><wps:spPr>` +
    `<a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fill}${line}</wps:spPr>` +
    `<wps:txbx><w:txbxContent>${content}</w:txbxContent></wps:txbx>` +
    `<wps:bodyPr rot="0" vert="horz" wrap="square" ${insets} anchor="${anchor}"><a:noAutofit/></wps:bodyPr></wps:wsp></a:graphicData>`
  );
}

/** A picture (pic:pic) filling a cx by cy box. */
export function pictureGraphic(
  rId: string,
  id: number,
  name: string,
  cx: number,
  cy: number
): string {
  return (
    `<a:graphicData uri="${PIC_URI}"><pic:pic>` +
    `<pic:nvPicPr><pic:cNvPr id="${id}" name="${esc(name)}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    '</pic:pic></a:graphicData>'
  );
}

/** An inline picture of width by height twips. */
export function inlineXml(
  rId: string,
  id: number,
  name: string,
  width: number,
  height: number
): string {
  const cx = width * EMU_PER_TWIP;
  const cy = height * EMU_PER_TWIP;
  return (
    `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="${esc(name)}"/>` +
    `<a:graphic>${pictureGraphic(rId, id, name, cx, cy)}</a:graphic></wp:inline></w:drawing>`
  );
}

/** A 2x2 light grey bitmap, kept in the place of a picture that cannot be carried. */
export function placeholderBitmap(): Uint8Array {
  const out = new Uint8Array(70);
  const v = new DataView(out.buffer);
  out.set([0x42, 0x4d]);
  v.setUint32(2, 70, true);
  v.setUint32(10, 54, true);
  v.setUint32(14, 40, true);
  v.setInt32(18, 2, true);
  v.setInt32(22, 2, true);
  v.setUint16(26, 1, true);
  v.setUint16(28, 24, true);
  v.setUint32(34, 16, true);
  out.fill(0xd9, 54, 60);
  out.fill(0xd9, 62, 68);
  return out;
}
