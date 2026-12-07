import {
  AnchorAxis,
  AnchorInline,
  GroupItem,
  newId,
  newParagraph,
  ShapeInfo,
} from './model';
import { A_NS, emu, kids, ptToPx, R_NS, WP_NS, W_NS } from './xml';
import { readXform } from './xform';
import { cssColor, hexColor } from './safe';
import { readFontwork } from './fontwork';
import { readFillStyle } from './shape-fill';
import { readCustomPath } from './freeform';
import { parseBlocks, ParseContext } from './parser';

export const WPS_NS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape';
export const C_NS = 'http://schemas.openxmlformats.org/drawingml/2006/chart';

export function colorOf(el: Element | undefined): string | null {
  const rgb = el?.getElementsByTagNameNS(A_NS, 'srgbClr')[0]?.getAttribute('val');
  if (rgb) return hexColor(rgb);
  // Preset colour names (20.1.10.47) are CSS colour names too.
  const preset = el?.getElementsByTagNameNS(A_NS, 'prstClr')[0]?.getAttribute('val');
  if (preset) return cssColor(preset);
  return el?.getElementsByTagNameNS(A_NS, 'schemeClr')[0] ? '#4472c4' : null;
}

export function readShape(wsp: Element, ctx: ParseContext): ShapeInfo {
  const spPr = wsp.getElementsByTagNameNS(WPS_NS, 'spPr')[0];
  const direct = (name: string) =>
    kids(spPr).find(c => c.namespaceURI === A_NS && c.localName === name);
  const ln = direct('ln');
  const hasStyle = !!wsp.getElementsByTagNameNS(WPS_NS, 'style')[0];
  const lnNone = !!ln && kids(ln).some(c => c.localName === 'noFill');
  const inset = (name: string, fallback: number, body: Element | undefined) =>
    emu(+(body?.getAttribute(name) ?? fallback));
  const body = wsp.getElementsByTagNameNS(WPS_NS, 'bodyPr')[0];
  const content = wsp.getElementsByTagNameNS(W_NS, 'txbxContent')[0];
  const blocks = content ? parseBlocks(content, ctx) : null;
  if (blocks && !blocks.some(b => b.type === 'p')) blocks.push(newParagraph());
  const path = direct('prstGeom') ? null : readCustomPath(direct('custGeom'));
  const styled = readFillStyle(direct('gradFill') ?? direct('pattFill'), colorOf);
  const styleFill = styled ? (styled.kind === 'gradient' ? styled.stops[0].color : styled.fg) : null;
  return {
    id: newId(),
    geom: direct('prstGeom')?.getAttribute('prst') ?? (path ? 'custom' : 'rect'),
    ...(path ? { path } : {}),
    fill: direct('noFill') ? null : (colorOf(direct('solidFill')) ?? styleFill ?? (hasStyle ? '#4472c4' : null)),
    ...(styled ? { fillStyle: styled } : {}),
    stroke: lnNone ? null : ((ln ? colorOf(ln) : null) ?? (hasStyle ? '#2f528f' : null)),
    strokeWidth: emu(+(ln?.getAttribute('w') ?? 9525)),
    ...lineDecor(ln),
    ...fillAlpha(direct('solidFill')),
    ...(direct('effectLst')?.getElementsByTagNameNS(A_NS, 'outerShdw').length ? { shadow: true } : {}),
    pad: {
      left: inset('lIns', 91440, body),
      top: inset('tIns', 45720, body),
      right: inset('rIns', 91440, body),
      bottom: inset('bIns', 45720, body),
    },
    blocks,
    text: null,
    vert: VERT[body?.getAttribute('vert') ?? ''] ?? 0,
    anchor: ANCHORS[body?.getAttribute('anchor') ?? ''] ?? 't',
    ...(body?.getAttribute('wrap') === 'none' ? { noWrap: true } : {}),
    picture: !!direct('blipFill'),
    fontwork: readFontwork(wsp),
    dirty: false,
  };
}

/** The outline pattern and arrowheads of an a:ln, only what is not the default. */
function lineDecor(ln: Element | undefined): Partial<ShapeInfo> {
  const get = (name: string) => kids(ln).find(c => c.localName === name);
  const dash = get('prstDash')?.getAttribute('val');
  const head = get('headEnd')?.getAttribute('type');
  const tail = get('tailEnd')?.getAttribute('type');
  return {
    ...(dash && dash !== 'solid' ? { dash } : {}),
    ...(head && head !== 'none' ? { head } : {}),
    ...(tail && tail !== 'none' ? { tail } : {}),
  };
}

/** The opacity of a solid fill from the a:alpha of its colour, when it is not opaque. */
function fillAlpha(fill: Element | undefined): Partial<ShapeInfo> {
  const a = fill?.getElementsByTagNameNS(A_NS, 'alpha')[0]?.getAttribute('val');
  const alpha = a === null || a === undefined ? NaN : +a / 100000;
  return Number.isFinite(alpha) && alpha < 1 ? { alpha: Math.max(0, alpha) } : {};
}

const ANCHORS: Record<string, 't' | 'ctr' | 'b'> = { t: 't', ctr: 'ctr', b: 'b' };
const VERT: Record<string, 90 | -90> = { vert: 90, eaVert: 90, mongolianVert: 90, vert270: -90 };

export function styleLength(v: string | undefined): number | null {
  if (!v) return null;
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return null;
  if (v.endsWith('in')) return n * 96;
  if (v.endsWith('px')) return n;
  return ptToPx(n);
}

const GROUP_CHILDREN = new Set(['wsp', 'pic', 'grpSp', 'graphicFrame']);
const xy = (el: Element | undefined, a: string, b: string) => [
  +(el?.getAttribute(a) ?? 0),
  +(el?.getAttribute(b) ?? 0),
];

/**
 * Children of a group (wpg:wgp or wpg:grpSp). Their a:xfrm boxes are in the group's child space,
 * a:chOff and a:chExt, which maps onto the group's box of w × h pixels (20.1.7.5).
 */
export function groupItems(grp: Element, ctx: ParseContext, w: number, h: number): GroupItem[] {
  const own = kids(kids(grp).find(c => c.localName === 'grpSpPr')).find(
    c => c.localName === 'xfrm'
  );
  const part = (n: string) => kids(own).find(c => c.localName === n);
  const [ox, oy] = xy(part('chOff') ?? part('off'), 'x', 'y');
  const [ew, eh] = xy(part('chExt') ?? part('ext'), 'cx', 'cy');
  const sx = w / (ew || 1);
  const sy = h / (eh || 1);
  const items: GroupItem[] = [];
  for (const c of kids(grp)) {
    if (!GROUP_CHILDREN.has(c.localName)) continue;
    const props = kids(c).find(x => x.localName === 'spPr' || x.localName === 'grpSpPr');
    const xfrm = kids(props ?? c).find(x => x.localName === 'xfrm');
    const [x, y] = xy(
      kids(xfrm).find(x => x.localName === 'off'),
      'x',
      'y'
    );
    const [cw, ch] = xy(
      kids(xfrm).find(x => x.localName === 'ext'),
      'cx',
      'cy'
    );
    const item: GroupItem = {
      x: (x - ox) * sx,
      y: (y - oy) * sy,
      w: cw * sx,
      h: ch * sy,
      xf: readXform(xfrm),
      shape: null,
      src: null,
      rel: '',
      items: null,
    };
    if (c.localName === 'wsp') {
      item.shape = readShape(c, ctx);
      if (item.shape.picture) {
        item.rel =
          c
            .getElementsByTagNameNS(WPS_NS, 'spPr')[0]
            ?.getElementsByTagNameNS(A_NS, 'blip')[0]
            ?.getAttributeNS(R_NS, 'embed') ?? '';
        item.src = ctx.media.get(item.rel) ?? null;
      }
    } else if (c.localName === 'grpSp') item.items = groupItems(c, ctx, item.w, item.h);
    else {
      const blip = c.getElementsByTagNameNS(A_NS, 'blip')[0]?.getAttributeNS(R_NS, 'embed');
      const chart = c.getElementsByTagNameNS(C_NS, 'chart')[0]?.getAttributeNS(R_NS, 'id');
      item.rel = blip ?? chart ?? '';
      item.src = ctx.media.get(item.rel) ?? null;
    }
    items.push(item);
  }
  return items;
}

export const WRAPS: Record<string, AnchorInline['wrapping']> = {
  wrapNone: 'none',
  wrapTopAndBottom: 'topBottom',
  wrapTight: 'tight',
  wrapThrough: 'through',
};

export function readAxis(box: Element, name: string): AnchorAxis {
  const pos = box.getElementsByTagNameNS(WP_NS, name)[0];
  const offset = pos?.getElementsByTagNameNS(WP_NS, 'posOffset')[0]?.textContent;
  return {
    from: pos?.getAttribute('relativeFrom') ?? 'column',
    offsetPx: offset ? emu(+offset) : null,
    align: pos?.getElementsByTagNameNS(WP_NS, 'align')[0]?.textContent ?? null,
  };
}

/** A picture's a:srcRect (beside its a:blip), in fractions; null when nothing is cut off. */
export function readCrop(blip: Element): { l: number; t: number; r: number; b: number } | null {
  let rect: Element | null = blip.parentElement?.firstElementChild ?? null;
  while (rect && rect.localName !== 'srcRect') rect = rect.nextElementSibling;
  const v = (n: string) => Math.max(0, Math.min(0.99, +(rect?.getAttribute(n) ?? 0) / 100000 || 0));
  const crop = { l: v('l'), t: v('t'), r: v('r'), b: v('b') };
  return crop.l || crop.t || crop.r || crop.b ? crop : null;
}

/** VML shape elements, in the order a picture's shape is looked for. */
export const VML_SHAPES = ['shape', 'rect', 'roundrect', 'oval'];

/** True when any *Locks element under the drawing forbids selecting it. */
export function noSelect(box: Element): boolean {
  const all = box.getElementsByTagName('*');
  for (let k = 0; k < all.length; k++) {
    const c = all[k];
    if (!c.localName.endsWith('Locks')) continue;
    const v = c.getAttribute('noSelect');
    if (v === '1' || v === 'true') return true;
  }
  return false;
}
