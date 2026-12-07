import {
  AnchorAxis,
  Block,
  GroupItem,
  Inline,
  ObjectInline,
  objectShapes,
  newId,
  newParagraph,
  Paragraph,
  ShapeInfo,
  Wrap,
} from './model';
import { A_NS, attr, child, emu, isW, kids, onOff, R_NS, WP_NS, W_NS } from './xml';
import { mainXfrm, NO_XFORM, readXform } from './xform';
import { TaskSlicer } from '../core/utils/schedule.util';
import type { ParseContext } from './parser.types';
import { cssColor } from './safe';
import { ommlLinear } from './equation';
import { C_NS, groupItems, noSelect, readAxis, readCrop, readShape, styleLength, VML_SHAPES, WRAPS } from './parser-shapes';
import { parseTable, parseTableSliced } from './parser-table';

export type { ParseContext } from './parser.types';

const VML_NS = 'urn:schemas-microsoft-com:vml';
const MC_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const M_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const DGM_NS = 'http://schemas.openxmlformats.org/drawingml/2006/diagram';

const RUN_WRAPPERS = new Set([
  'hyperlink',
  'smartTag',
  'ins',
  'del',
  'moveTo',
  'moveFrom',
  'fldSimple',
  'dir',
  'bdo',
  'sdt',
  'customXml',
]);
const KEEP_IN_WRAP = new Set(['sdtPr', 'sdtEndPr', 'smartTagPr', 'customXmlPr']);

/** Block-level content of w:body, w:tc, w:hdr, w:ftr (EG_BlockLevelElts). */
export function parseBlocks(
  container: Element,
  ctx: ParseContext,
  wrap: Wrap | null = null
): Block[] {
  const out: Block[] = [];
  for (const c of kids(container)) parseBlock(c, container, ctx, wrap, out);
  return out;
}

/** parseBlocks for a long body, in slices. A huge table yields between rows. */
export async function parseBlocksSliced(
  container: Element,
  ctx: ParseContext,
  slicer: TaskSlicer
): Promise<Block[]> {
  const out: Block[] = [];
  for (const c of kids(container)) {
    if (slicer.due()) await slicer.next();
    if (isW(c, 'tbl')) out.push(await parseTableSliced(c, ctx, null, parseBlock, slicer));
    else parseBlock(c, container, ctx, null, out);
  }
  return out;
}

function parseBlock(
  c: Element,
  container: Element,
  ctx: ParseContext,
  wrap: Wrap | null,
  out: Block[]
) {
  if (isW(c, 'p')) out.push(parseParagraph(c, ctx, wrap));
  else if (isW(c, 'tbl')) out.push(parseTable(c, ctx, wrap, parseBlock));
  else if (isW(c, 'sectPr') && isW(container, 'body')) return;
  else if (
    isW(c, 'sdt') &&
    (child(child(c, 'sdtContent'), 'p') ||
      child(child(c, 'sdtContent'), 'tbl') ||
      child(child(c, 'sdtContent'), 'sdt'))
  ) {
    out.push(...parseBlocks(child(c, 'sdtContent')!, ctx, makeWrap(c, wrap)));
  } else out.push({ type: 'raw', id: newId(), el: c, wrap });
}

function makeWrap(el: Element, parent: Wrap | null): Wrap {
  const copy = el.cloneNode(false) as Element;
  for (const c of kids(el)) {
    if (KEEP_IN_WRAP.has(c.localName)) copy.appendChild(c.cloneNode(true));
    else if (isW(c, 'sdtContent')) copy.appendChild(c.cloneNode(false));
  }
  return { el: copy, parent };
}

function parseParagraph(p: Element, ctx: ParseContext, wrap: Wrap | null): Paragraph {
  const para = newParagraph(child(p, 'pPr'), p.cloneNode(false) as Element);
  para.wrap = wrap;
  parseInlines(p, null, para.inlines, ctx);
  return para;
}

function parseInlines(el: Element, wrap: Wrap | null, out: Inline[], ctx: ParseContext) {
  for (const c of kids(el)) {
    if (isW(c, 'pPr')) continue;
    if (isW(c, 'r')) parseRun(c, wrap, out, ctx);
    else if (isW(c) && RUN_WRAPPERS.has(c.localName)) {
      const inner = c.localName === 'sdt' ? child(c, 'sdtContent') : c;
      const before = out.length;
      if (inner) parseInlines(inner, makeWrap(c, wrap), out, ctx);
      if (out.length === before) out.push({ kind: 'hidden', el: c, rPr: null, wrap });
    } else if (c.namespaceURI === M_NS) {
      // Equations show as one line of linear text; the OMML stays untouched in the file.
      const text = ommlLinear(c);
      out.push(
        text
          ? { kind: 'sym', run: c, display: text, rPr: null, wrap }
          : { kind: 'hidden', el: c, rPr: null, wrap }
      );
    } else out.push({ kind: 'hidden', el: c, rPr: null, wrap });
  }
}

function parseRun(r: Element, wrap: Wrap | null, out: Inline[], ctx: ParseContext) {
  const rPr = child(r, 'rPr');
  if (onOff(child(rPr, 'vanish'))) {
    out.push({ kind: 'hidden', el: r, rPr, wrap });
    return;
  }
  const single = (c: Element) => {
    const copy = r.cloneNode(false) as Element;
    if (rPr) copy.appendChild(rPr.cloneNode(true));
    copy.appendChild(c.cloneNode(true));
    return copy;
  };
  for (const c of kids(r)) {
    if (!isW(c)) {
      const drawing =
        c.namespaceURI === MC_NS ? c.getElementsByTagNameNS(W_NS, 'drawing')[0] : null;
      const pict = c.namespaceURI === MC_NS ? c.getElementsByTagNameNS(W_NS, 'pict')[0] : null;
      if (drawing) out.push(parseDrawing(drawing, single(c), rPr, wrap, ctx));
      else if (pict) out.push(parsePict(pict, single(c), rPr, wrap, ctx));
      else out.push({ kind: 'hidden', el: single(c), rPr, wrap });
      continue;
    }
    switch (c.localName) {
      case 'rPr':
      case 'lastRenderedPageBreak':
        break;
      case 't':
      case 'delText': {
        const text = c.textContent ?? '';
        const last = out[out.length - 1];
        if (last?.kind === 'text' && last.rPr === rPr && last.wrap === wrap) last.text += text;
        else if (text) out.push({ kind: 'text', text, rPr, wrap });
        break;
      }
      case 'tab':
        out.push({ kind: 'tab', rPr, wrap });
        break;
      case 'cr':
        out.push({ kind: 'break', breakType: 'line', rPr, wrap });
        break;
      case 'br': {
        const t = attr(c, 'type');
        const clear = attr(c, 'clear');
        out.push({
          kind: 'break',
          breakType: t === 'page' ? 'page' : t === 'column' ? 'column' : 'line',
          ...(clear === 'left' || clear === 'right' || clear === 'all' ? { clear } : {}),
          rPr,
          wrap,
        });
        break;
      }
      case 'ptab':
        out.push({ kind: 'tab', rPr, wrap });
        break;
      case 'noBreakHyphen':
        out.push({ kind: 'sym', run: single(c), display: '‑', rPr, wrap });
        break;
      case 'softHyphen':
        out.push({ kind: 'sym', run: single(c), display: '­', rPr, wrap });
        break;
      case 'sym': {
        const code = parseInt(attr(c, 'char') ?? '', 16);
        const display = Number.isFinite(code)
          ? String.fromCharCode(code >= 0xf000 ? code - 0xf000 : code)
          : '□';
        out.push({ kind: 'sym', run: single(c), display, rPr, wrap });
        break;
      }
      case 'footnoteRef':
      case 'endnoteRef':
        out.push({ kind: 'sym', run: single(c), display: ' ', rPr, wrap });
        break;
      case 'footnoteReference':
      case 'endnoteReference':
        out.push({ kind: 'sym', run: single(c), display: String(++ctx.noteCount.n), rPr, wrap });
        break;
      case 'drawing':
        out.push(parseDrawing(c, single(c), rPr, wrap, ctx));
        break;
      case 'pict':
      case 'object':
        out.push(parsePict(c, single(c), rPr, wrap, ctx));
        break;
      default:
        out.push({ kind: 'hidden', el: single(c), rPr, wrap });
    }
  }
}

/** Reads a run built by the editor. */
export function parseRunForInsert(run: Element, out: Inline[]) {
  parseRun(run, null, out, { media: new Map(), noteCount: { n: 0 } });
}

/** Reads a drawing run made by the editor, with the media its pictures use. */
export function parseObjectRun(
  run: Element,
  media: Map<string, string | null>,
  rPr: Element | null,
  wrap: Wrap | null
): Inline {
  const drawing = run.getElementsByTagNameNS(W_NS, 'drawing')[0];
  return drawing
    ? parseDrawing(drawing, run, rPr, wrap, { media, noteCount: { n: 0 } })
    : { kind: 'hidden', el: run, rPr, wrap };
}

/** Reads an object's drawing again after its XML changed. */
export function reparseObject(run: Element, old: ObjectInline): Inline {
  const ctx: ParseContext = { media: mediaOf([old]), noteCount: { n: 0 } };
  const out = parseDrawing(
    run.getElementsByTagNameNS(W_NS, 'drawing')[0],
    run,
    old.rPr,
    old.wrap,
    ctx
  );
  if (out.kind === 'image' || out.kind === 'anchor') {
    // The shape keeps its id and the text typed into it; its look comes from the new XML.
    if (out.shape && old.shape)
      out.shape = {
        ...out.shape,
        id: old.shape.id,
        text: old.shape.text,
        blocks: old.shape.blocks ?? out.shape.blocks,
        dirty: old.shape.dirty,
      };
    else out.shape = old.shape;
    out.src ??= old.src;
    // Text typed into a group's text boxes lives in the old shapes until it is saved.
    const before = objectShapes(old);
    let k = 0;
    const adopt = (items: GroupItem[] | null) =>
      items?.forEach(g => {
        if (g.shape) g.shape = before[k++] ?? g.shape;
        adopt(g.items);
      });
    if (out.group && objectShapes(out).length === before.length) adopt(out.group);
  }
  return out;
}

/** Relationship ids and loaded sources of objects and the pictures in their groups. */
export function mediaOf(list: ObjectInline[]): Map<string, string | null> {
  const out = new Map<string, string | null>();
  const walk = (items: GroupItem[] | null) =>
    items?.forEach(g => {
      if (g.rel) out.set(g.rel, g.src);
      walk(g.items);
    });
  for (const i of list) {
    if (i.relId) out.set(i.relId, i.src);
    walk(i.group);
  }
  return out;
}

/** Legacy VML: pictures, text boxes and WordArt watermarks in w:pict or w:object. */
function parsePict(
  pict: Element,
  run: Element,
  rPr: Element | null,
  wrap: Wrap | null,
  ctx: ParseContext
): Inline {
  const hidden: Inline = { kind: 'hidden', el: run, rPr, wrap };
  let shape: Element | undefined;
  for (const n of VML_SHAPES) if ((shape = pict.getElementsByTagNameNS(VML_NS, n)[0])) break;
  if (!shape) return hidden;
  const style: Record<string, string> = Object.create(null);
  for (const part of (shape.getAttribute('style') ?? '').split(';')) {
    const [k, v] = part.split(':');
    if (k && v) style[k.trim()] = v.trim();
  }
  const widthPx = styleLength(style['width']);
  const heightPx = styleLength(style['height']);
  if (!widthPx || !heightPx) return hidden;
  const imageData = shape.getElementsByTagNameNS(VML_NS, 'imagedata')[0];
  const relId = imageData?.getAttributeNS(R_NS, 'id') ?? '';
  const src = ctx.media.get(relId) ?? null;
  const textpath = shape.getElementsByTagNameNS(VML_NS, 'textpath')[0];
  const content = shape.getElementsByTagNameNS(W_NS, 'txbxContent')[0];
  let info: ShapeInfo | null = null;
  if (textpath || content || !imageData) {
    info = {
      id: newId(),
      geom:
        shape.localName === 'oval'
          ? 'ellipse'
          : shape.localName === 'roundrect'
            ? 'roundRect'
            : 'rect',
      fill: textpath ? null : cssColor(shape.getAttribute('fillcolor')),
      stroke: textpath ? null : (cssColor(shape.getAttribute('strokecolor')) ?? '#000000'),
      strokeWidth: 1,
      pad: { left: 9.6, top: 4.8, right: 9.6, bottom: 4.8 },
      blocks: content ? parseBlocks(content, ctx) : null,
      text: textpath?.getAttribute('string') ?? null,
      vert: 0,
      dirty: false,
    };
    if (textpath) {
      info.fill = cssColor(shape.getAttribute('fillcolor')) ?? '#c0c0c0';
      const font = /font-family:s*"?([^";]+)/.exec(textpath.getAttribute('style') ?? '')?.[1]?.trim();
      if (font) info.textFont = font;
      const opacity = parseFloat(shape.getElementsByTagNameNS(VML_NS, 'fill')[0]?.getAttribute('opacity') ?? '');
      if (opacity >= 0 && opacity < 1) info.alpha = opacity;
    }
  }
  const vml = {
    xf: { ...NO_XFORM, rot: parseFloat(style['rotation'] ?? '0') || 0 },
    turnable: false,
    group: null,
    ...(imageData?.getAttribute('gain') ? { washout: true } : {}),
  };
  if (style['position'] !== 'absolute') {
    return { kind: 'image', run, relId, src, widthPx, heightPx, shape: info, rPr, wrap, ...vml };
  }
  const axis = (rel: string, offset: string, pos: string): AnchorAxis => ({
    from:
      style[rel] === 'page'
        ? 'page'
        : style[rel] === 'margin'
          ? 'margin'
          : (style[rel] ?? 'column'),
    offsetPx: style[pos] ? null : (styleLength(style[offset]) ?? 0),
    align: style[pos] ?? null,
  });
  return {
    kind: 'anchor',
    run,
    relId,
    src,
    widthPx,
    heightPx,
    shape: info,
    rPr,
    wrap,
    ...vml,
    behind: parseInt(style['z-index'] ?? '0', 10) < 0,
    z: parseInt(style['z-index'] ?? '0', 10) || 0,
    wrapping: 'none',
    wrapSide: 'bothSides',
    dist: { t: 0, b: 0, l: 0, r: 0 },
    polygon: null,
    h: axis('mso-position-horizontal-relative', 'margin-left', 'mso-position-horizontal'),
    v: axis('mso-position-vertical-relative', 'margin-top', 'mso-position-vertical'),
  };
}

function parseDrawing(
  drawing: Element,
  run: Element,
  rPr: Element | null,
  wrap: Wrap | null,
  ctx: ParseContext
): Inline {
  const hidden: Inline = { kind: 'hidden', el: run, rPr, wrap };
  const box = drawing.firstElementChild;
  if (!box) return hidden;
  const obj = box.getElementsByTagNameNS(A_NS, 'graphicData')[0]?.firstElementChild ?? null;
  const isGroup = obj?.localName === 'wgp';
  // A group's pictures belong to its children, not to the group.
  const blip = isGroup ? undefined : drawing.getElementsByTagNameNS(A_NS, 'blip')[0];
  const relId = blip?.getAttributeNS(R_NS, 'embed') ?? '';
  const shape = obj?.localName === 'wsp' ? readShape(obj, ctx) : null;
  const extent = box.getElementsByTagNameNS(WP_NS, 'extent')[0];
  const widthPx = emu(+(extent?.getAttribute('cx') ?? 0));
  const heightPx = emu(+(extent?.getAttribute('cy') ?? 0));
  const xfrm = mainXfrm(box);
  const common = {
    xf: readXform(xfrm),
    turnable: !!xfrm,
    group: isGroup ? groupItems(obj!, ctx, widthPx, heightPx) : null,
    alt: box.getElementsByTagNameNS(WP_NS, 'docPr')[0]?.getAttribute('descr') ?? '',
    crop: blip ? readCrop(blip) : null,
  };
  // Charts (c:chart r:id) and SmartArt (dgm:relIds r:dm) have no blip; their parts are drawn on demand.
  const part = blip
    ? relId
    : (drawing.getElementsByTagNameNS(C_NS, 'chart')[0]?.getAttributeNS(R_NS, 'id') ??
      drawing.getElementsByTagNameNS(DGM_NS, 'relIds')[0]?.getAttributeNS(R_NS, 'dm') ??
      '');
  const src = isGroup ? null : (ctx.media.get(part) ?? null);
  if (box.localName === 'inline') {
    return { kind: 'image', run, relId, src, widthPx, heightPx, shape, rPr, wrap, ...common };
  }
  const wrapNode = kids(box).find(c => c.localName.startsWith('wrap'));
  const wrapEl = wrapNode?.localName ?? 'wrapNone';
  const dist = (n: string) => emu(+(wrapNode?.getAttribute(n) ?? box.getAttribute(n) ?? 0));
  const poly = wrapNode?.getElementsByTagNameNS(WP_NS, 'wrapPolygon')[0];
  const points = kids(poly).map((c): [number, number] => [
    +(c.getAttribute('x') ?? 0) / 21600,
    +(c.getAttribute('y') ?? 0) / 21600,
  ]);
  return {
    kind: 'anchor',
    run,
    relId,
    src,
    widthPx,
    heightPx,
    rPr,
    wrap,
    behind: ['1', 'true'].includes(box.getAttribute('behindDoc') ?? ''),
    inCell: box.getAttribute('layoutInCell') !== '0',
    noSelect: noSelect(box),
    z: +(box.getAttribute('relativeHeight') ?? 0) || 0,
    h: readAxis(box, 'positionH'),
    v: readAxis(box, 'positionV'),
    wrapping: WRAPS[wrapEl] ?? 'square',
    wrapSide: wrapNode?.getAttribute('wrapText') ?? 'bothSides',
    dist: { t: dist('distT'), b: dist('distB'), l: dist('distL'), r: dist('distR') },
    polygon: points.length > 2 ? points : null,
    shape,
    ...common,
  };
}

