import { A_NS, R_NS, W_NS, WP_NS } from './xml';
import { mainXfrm, normal, turnedSize, XForm } from './xform';
import { WrapKind } from './objects.enum';
import { type FillStyle, fillStyleElement } from './shape-fill';

export { WrapKind };

/** DrawingML edits on a run that holds a drawing. The input run is treated as immutable. */
export const EMU = 9525;

export const box = (run: Element): Element | null => {
  const list = run.getElementsByTagNameNS(WP_NS, 'anchor');
  return list[0] ?? run.getElementsByTagNameNS(WP_NS, 'inline')[0] ?? null;
};

export function resized(source: Element, w: number, h: number): Element {
  const run = source.cloneNode(true) as Element;
  const cx = String(Math.round(w * EMU));
  const cy = String(Math.round(h * EMU));
  const b = box(run);
  const extent = b?.getElementsByTagNameNS(WP_NS, 'extent')[0];
  extent?.setAttribute('cx', cx);
  extent?.setAttribute('cy', cy);
  const xfrm = b?.getElementsByTagNameNS(A_NS, 'xfrm')[0];
  const ext = xfrm?.getElementsByTagNameNS(A_NS, 'ext')[0];
  ext?.setAttribute('cx', cx);
  ext?.setAttribute('cy', cy);
  return run;
}

export function setAxis(b: Element, name: 'positionH' | 'positionV', px: number) {
  const pos = b.getElementsByTagNameNS(WP_NS, name)[0];
  if (!pos) return;
  pos.setAttribute('relativeFrom', 'page');
  while (pos.firstChild) pos.removeChild(pos.firstChild);
  const off = b.ownerDocument.createElementNS(WP_NS, 'wp:posOffset');
  off.textContent = String(Math.round(px * EMU));
  pos.appendChild(off);
}

/**
 * Places a floating object by its distance from the page's left edge and from the top of the
 * paragraph it is anchored in, so it moves with that text (positionV relative to the paragraph).
 */
export function anchoredToParagraph(source: Element, x: number, yFromParagraph: number): Element {
  const run = source.cloneNode(true) as Element;
  const b = box(run);
  if (!b) return run;
  setAxis(b, 'positionH', x);
  setAxis(b, 'positionV', yFromParagraph);
  b.getElementsByTagNameNS(WP_NS, 'positionV')[0]?.setAttribute('relativeFrom', 'paragraph');
  return run;
}

/**
 * Places a floating object relative to the character it is anchored at: `dx` pixels from that
 * character and `dy` pixels below the top of its line (positionH from character, positionV from line).
 */
export function anchoredToCharacter(source: Element, dx: number, dy: number): Element {
  const run = source.cloneNode(true) as Element;
  const b = box(run);
  if (!b) return run;
  setAxis(b, 'positionH', dx);
  setAxis(b, 'positionV', dy);
  b.getElementsByTagNameNS(WP_NS, 'positionH')[0]?.setAttribute('relativeFrom', 'character');
  b.getElementsByTagNameNS(WP_NS, 'positionV')[0]?.setAttribute('relativeFrom', 'line');
  return run;
}

/** Moves a floating object to an absolute page position. */
export function moved(source: Element, x: number, y: number): Element {
  const run = source.cloneNode(true) as Element;
  const b = box(run);
  if (b) {
    setAxis(b, 'positionH', x);
    setAxis(b, 'positionV', y);
  }
  return run;
}

let drawingId = 1000;
/** A new wp:docPr id. */
export const nextDrawingId = () => ++drawingId;

/** The object a drawing run holds: pic:pic, wps:wsp, wpg:wgp, c:chart... */
export function drawingObject(run: Element): Element | null {
  return run.getElementsByTagNameNS(A_NS, 'graphicData')[0]?.firstElementChild ?? null;
}

/** Floating pictures, shapes and groups can join a group (wpg:wgp allows wsp, pic and grpSp). */
export const GROUPABLE = new Set(['wsp', 'pic', 'wgp']);

/**
 * Sets the rotation and flips of the object's transform (a:xfrm rot, flipH, flipV). A picture's
 * effect extent grows by what the turned box needs beyond the extent, as Word writes it (20.4.2.6).
 */
export function turned(source: Element, xf: XForm, w: number, h: number): Element {
  const run = source.cloneNode(true) as Element;
  const b = box(run);
  const xfrm = mainXfrm(b);
  if (!b || !xfrm) return run;
  const rot = Math.round(normal(xf.rot) * 60000) % 21600000;
  if (rot) xfrm.setAttribute('rot', String(rot));
  else xfrm.removeAttribute('rot');
  for (const [name, value] of [
    ['flipH', xf.flipH],
    ['flipV', xf.flipV],
  ] as const) {
    if (value) xfrm.setAttribute(name, '1');
    else xfrm.removeAttribute(name);
  }
  // Word widens the effect extent by the turn for pictures only; shapes keep theirs.
  const effect = b.getElementsByTagNameNS(WP_NS, 'effectExtent')[0];
  if (effect && drawingObject(run)?.localName === 'pic') {
    const t = turnedSize(w, h, normal(xf.rot));
    const dx = String(Math.max(0, Math.round(((t.w - w) / 2) * EMU)));
    const dy = String(Math.max(0, Math.round(((t.h - h) / 2) * EMU)));
    for (const [k, v] of [
      ['l', dx],
      ['r', dx],
      ['t', dy],
      ['b', dy],
    ])
      effect.setAttribute(k, v);
  }
  return run;
}

/**
 * A copy of a picture run with new alternative text (wp:docPr descr) and crop (a:srcRect after the
 * a:blip, in thousandths of a percent). A crop of zero on every edge removes the a:srcRect.
 */
export function withPictureLook(
  source: Element,
  look: { alt?: string; crop?: { l: number; t: number; r: number; b: number } | null }
): Element {
  const run = source.cloneNode(true) as Element;
  const b = box(run);
  if (look.alt !== undefined) {
    const pr = b?.getElementsByTagNameNS(WP_NS, 'docPr')[0];
    if (pr) {
      if (look.alt.trim()) pr.setAttribute('descr', look.alt.trim());
      else pr.removeAttribute('descr');
    }
  }
  if (look.crop !== undefined) {
    const blip = b?.getElementsByTagNameNS(A_NS, 'blip')[0];
    const fill = blip?.parentElement;
    if (blip && fill) {
      Array.from(fill.children)
        .filter(c => c.localName === 'srcRect')
        .forEach(c => fill.removeChild(c));
      const c = look.crop;
      if (c && (c.l || c.t || c.r || c.b)) {
        const rect = run.ownerDocument.createElementNS(A_NS, 'a:srcRect');
        for (const [k, v] of Object.entries(c))
          if (v) rect.setAttribute(k, String(Math.round(v * 100000)));
        fill.insertBefore(rect, blip.nextSibling);
      }
    }
  }
  return run;
}

const WPS_NS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape';
const FILLS = new Set(['noFill', 'solidFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill']);
const GEOMETRY = new Set(['xfrm', 'custGeom', 'prstGeom']);

/** The wps:wsp of the run's main branch (mc:Choice comes first), or null for pictures and groups. */
function mainShape(run: Element): Element | null {
  const obj = drawingObject(run);
  return obj?.localName === 'wsp' ? obj : null;
}

const own = (el: Element | null | undefined, ns: string, name: string) =>
  Array.from(el?.children ?? []).find(c => c.namespaceURI === ns && c.localName === name) ?? null;

/** A shape that can hold text: every wps:wsp except lines and connectors. */
export function canHoldText(run: Element): boolean {
  const wsp = mainShape(run);
  if (!wsp || own(wsp, WPS_NS, 'cNvCnPr')) return false;
  const geom = own(own(wsp, WPS_NS, 'spPr'), A_NS, 'prstGeom')?.getAttribute('prst') ?? 'rect';
  return geom !== 'line' && !geom.includes('Connector');
}

/**
 * A copy of a shape run that holds text, as Word's Add Text does: a wps:txbx with one centred
 * paragraph before wps:bodyPr, and the text anchored in the middle of the shape (20.1.2.1.1).
 * A shape that already has text is copied unchanged.
 */
export function withShapeText(source: Element, bidi: boolean): Element {
  const run = source.cloneNode(true) as Element;
  const wsp = mainShape(run);
  if (!wsp || own(wsp, WPS_NS, 'txbx')) return run;
  const doc = run.ownerDocument;
  const w = (name: string) => doc.createElementNS(W_NS, 'w:' + name);
  const p = w('p');
  const pPr = w('pPr');
  if (bidi) pPr.appendChild(w('bidi'));
  const jc = w('jc');
  jc.setAttributeNS(W_NS, 'w:val', 'center');
  pPr.appendChild(jc);
  p.appendChild(pPr);
  const content = w('txbxContent');
  content.appendChild(p);
  const txbx = doc.createElementNS(WPS_NS, 'wps:txbx');
  txbx.appendChild(content);
  let body = own(wsp, WPS_NS, 'bodyPr');
  if (!body) {
    body = doc.createElementNS(WPS_NS, 'wps:bodyPr');
    wsp.appendChild(body);
  }
  wsp.insertBefore(txbx, body);
  if (!own(wsp, WPS_NS, 'cNvSpPr')?.hasAttribute('txBox')) {
    body.setAttribute('anchor', 'ctr');
    body.setAttribute('anchorCtr', '0');
  }
  return run;
}

/** Fill and outline of a shape: a colour as RRGGBB, null for none, or a picture's relationship id. */
export interface ShapeLook {
  fill?: string | null;
  picture?: string;
  line?: string | null;
  lineWidthPt?: number;
  /** Outline pattern: solid, dash, sysDot or dashDot. */
  dash?: string;
  /** Arrowheads at the start and end: none, triangle, stealth, oval or arrow. */
  head?: string;
  tail?: string;
  /** Opacity of the fill from 0 to 1. */
  alpha?: number;
  shadow?: boolean;
  /** A gradient or pattern fill; replaces any other fill. */
  fillStyle?: FillStyle;
}

function colourFill(doc: Document, rgb: string | null): Element {
  if (rgb === null) return doc.createElementNS(A_NS, 'a:noFill');
  const fill = doc.createElementNS(A_NS, 'a:solidFill');
  const clr = doc.createElementNS(A_NS, 'a:srgbClr');
  clr.setAttribute('val', rgb.replace('#', '').toUpperCase());
  fill.appendChild(clr);
  return fill;
}

function pictureFill(doc: Document, relId: string): Element {
  const fill = doc.createElementNS(A_NS, 'a:blipFill');
  fill.setAttribute('rotWithShape', '1');
  const blip = doc.createElementNS(A_NS, 'a:blip');
  blip.setAttributeNS(R_NS, 'r:embed', relId);
  const stretch = doc.createElementNS(A_NS, 'a:stretch');
  stretch.appendChild(doc.createElementNS(A_NS, 'a:fillRect'));
  fill.append(blip, stretch);
  return fill;
}

/**
 * A copy of a shape run with a new fill and outline in wps:spPr, in schema order: xfrm, geometry,
 * fill, a:ln (20.1.2.2.35). The outline keeps its dash, joins and ends.
 */
export function withShapeLook(source: Element, look: ShapeLook): Element {
  const run = source.cloneNode(true) as Element;
  const spPr = own(mainShape(run), WPS_NS, 'spPr');
  if (!spPr) return run;
  const doc = run.ownerDocument;
  const afterGeometry = () =>
    Array.from(spPr.children).find(c => !GEOMETRY.has(c.localName)) ?? null;
  if (look.fill !== undefined || look.picture !== undefined || look.fillStyle) {
    Array.from(spPr.children)
      .filter(c => FILLS.has(c.localName))
      .forEach(c => c.remove());
    spPr.insertBefore(
      look.fillStyle
        ? fillStyleElement(doc, look.fillStyle)
        : look.picture !== undefined
          ? pictureFill(doc, look.picture)
          : colourFill(doc, look.fill ?? null),
      afterGeometry()
    );
  }
  if (look.line !== undefined || look.lineWidthPt !== undefined) {
    let ln = own(spPr, A_NS, 'ln');
    if (!ln) {
      ln = doc.createElementNS(A_NS, 'a:ln');
      spPr.insertBefore(
        ln,
        Array.from(spPr.children).find(
          c => !GEOMETRY.has(c.localName) && !FILLS.has(c.localName)
        ) ?? null
      );
    }
    if (look.lineWidthPt !== undefined)
      ln.setAttribute('w', String(Math.round(Math.max(0, look.lineWidthPt) * 12700)));
    if (look.line !== undefined) {
      Array.from(ln.children)
        .filter(c => FILLS.has(c.localName))
        .forEach(c => c.remove());
      ln.insertBefore(colourFill(doc, look.line), ln.firstChild);
    }
  }
  if (look.dash !== undefined || look.head !== undefined || look.tail !== undefined) lineDecorOf(spPr, look);
  if (look.alpha !== undefined) fillAlphaOf(spPr, look.alpha);
  if (look.shadow !== undefined) shadowOf(spPr, look.shadow);
  return run;
}

const LINE_ORDER = ['noFill', 'solidFill', 'gradFill', 'pattFill', 'prstDash', 'custDash', 'round', 'bevel', 'miter', 'headEnd', 'tailEnd'];

/** Writes the outline pattern and arrowheads of the a:ln in the order the schema wants them. */
function lineDecorOf(spPr: Element, look: ShapeLook) {
  const ln = own(spPr, A_NS, 'ln');
  if (!ln) return;
  const doc = ln.ownerDocument;
  const set = (name: string, attrs: Record<string, string> | null) => {
    Array.from(ln.children).filter(c => c.localName === name).forEach(c => c.remove());
    if (!attrs) return;
    const e = doc.createElementNS(A_NS, 'a:' + name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    const rank = LINE_ORDER.indexOf(name);
    ln.insertBefore(e, Array.from(ln.children).find(c => LINE_ORDER.indexOf(c.localName) > rank) ?? null);
  };
  if (look.dash !== undefined) set('prstDash', look.dash === 'solid' ? null : { val: look.dash });
  if (look.head !== undefined) set('headEnd', look.head === 'none' ? null : { type: look.head });
  if (look.tail !== undefined) set('tailEnd', look.tail === 'none' ? null : { type: look.tail });
}

/** Sets the opacity of the shape's solid fill (a:alpha inside its colour); 1 removes it. */
function fillAlphaOf(spPr: Element, alpha: number) {
  const colour = own(spPr, A_NS, 'solidFill')?.firstElementChild;
  if (!colour) return;
  Array.from(colour.children).filter(c => c.localName === 'alpha').forEach(c => c.remove());
  if (alpha >= 1) return;
  const a = colour.ownerDocument.createElementNS(A_NS, 'a:alpha');
  a.setAttribute('val', String(Math.round(Math.max(0, alpha) * 100000)));
  colour.appendChild(a);
}

/** Adds or removes the outer shadow of a shape (a:effectLst after the outline). */
function shadowOf(spPr: Element, on: boolean) {
  Array.from(spPr.children).filter(c => c.localName === 'effectLst').forEach(c => c.remove());
  if (!on) return;
  const doc = spPr.ownerDocument;
  const list = doc.createElementNS(A_NS, 'a:effectLst');
  const shadow = doc.createElementNS(A_NS, 'a:outerShdw');
  for (const [k, v] of Object.entries({ blurRad: '50800', dist: '38100', dir: '2700000', algn: 'tl', rotWithShape: '0' })) shadow.setAttribute(k, v);
  const colour = doc.createElementNS(A_NS, 'a:srgbClr');
  colour.setAttribute('val', '000000');
  const alpha = doc.createElementNS(A_NS, 'a:alpha');
  alpha.setAttribute('val', '40000');
  colour.appendChild(alpha);
  shadow.appendChild(colour);
  list.appendChild(shadow);
  const ln = own(spPr, A_NS, 'ln');
  const after = ln ? ln.nextSibling : (Array.from(spPr.children).filter(c => GEOMETRY.has(c.localName) || FILLS.has(c.localName)).pop()?.nextSibling ?? null);
  spPr.insertBefore(list, after);
}

/** The stacking order of a floating object (wp:anchor relativeHeight); higher draws on top. */
export function relativeHeight(run: Element): number {
  const b = box(run);
  return b?.localName === 'anchor' ? +(b.getAttribute('relativeHeight') ?? 0) || 0 : 0;
}

export function withRelativeHeight(source: Element, z: number): Element {
  const run = source.cloneNode(true) as Element;
  const b = box(run);
  if (b?.localName === 'anchor')
    b.setAttribute('relativeHeight', String(Math.max(0, Math.round(z))));
  return run;
}

/** A shape Word made as a text box (wps:cNvSpPr txBox="1"). */
export function isTextBox(run: Element): boolean {
  return ['1', 'true'].includes(
    own(mainShape(run), WPS_NS, 'cNvSpPr')?.getAttribute('txBox') ?? ''
  );
}
