/** New drawing runs (pictures, shapes) and wrap changes, built on first use. */
import { box, EMU, nextDrawingId, setAxis, WrapKind } from './objects';
import { A_NS, parseXml, R_NS, W14_NS, W_NS, WP_NS } from './xml';
import { fontworkShapeXml, FontworkLook } from './fontwork';
import { contourOf, presetOf, wrapPolygonElement } from './wrap-polygon';

const WPS_NS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape';
const MC_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const PIC_NS = 'http://schemas.openxmlformats.org/drawingml/2006/picture';

const WRAP_NAMES: Partial<Record<WrapKind, string>> = {
  [WrapKind.Square]: 'wrapSquare',
  [WrapKind.TopBottom]: 'wrapTopAndBottom',
  [WrapKind.Tight]: 'wrapTight',
  [WrapKind.Through]: 'wrapThrough',
};

function wrapElement(doc: Document, kind: WrapKind, run: Element): Element {
  const el = doc.createElementNS(WP_NS, 'wp:' + (WRAP_NAMES[kind] ?? 'wrapNone'));
  if (kind === WrapKind.Square || kind === WrapKind.Tight || kind === WrapKind.Through)
    el.setAttribute('wrapText', 'bothSides');
  if (kind === WrapKind.Tight || kind === WrapKind.Through)
    el.appendChild(wrapPolygonElement(doc, contourOf(presetOf(run))));
  return el;
}

const WRAPS = ['wrapNone', 'wrapSquare', 'wrapTight', 'wrapThrough', 'wrapTopAndBottom'];

/** Changes the text wrapping, converting between wp:inline and wp:anchor when needed (20.4). */
export function withWrap(source: Element, kind: WrapKind, x: number, y: number): Element {
  const run = source.cloneNode(true) as Element;
  const b = box(run);
  if (!b) return run;
  const doc = b.ownerDocument;
  const kept = Array.from(b.children);
  const named = (n: string) => kept.find(c => c.localName === n);
  if (kind === WrapKind.Inline) {
    const inline = doc.createElementNS(WP_NS, 'wp:inline');
    for (const a of ['distT', 'distB', 'distL', 'distR']) inline.setAttribute(a, '0');
    for (const n of ['extent', 'effectExtent', 'docPr', 'cNvGraphicFramePr', 'graphic']) {
      const c = named(n);
      if (c) inline.appendChild(c);
    }
    b.parentNode!.replaceChild(inline, b);
    return run;
  }
  if (b.localName === 'anchor') {
    const old = kept.find(c => WRAPS.includes(c.localName));
    b.insertBefore(wrapElement(doc, kind, run), old ?? named('docPr') ?? null);
    old?.remove();
    b.setAttribute('behindDoc', kind === WrapKind.Behind ? '1' : '0');
    return run;
  }
  const anchor = doc.createElementNS(WP_NS, 'wp:anchor');
  const attrs: Record<string, string> = {
    distT: '0',
    distB: '0',
    distL: '114300',
    distR: '114300',
    simplePos: '0',
    relativeHeight: '251658240',
    behindDoc: kind === WrapKind.Behind ? '1' : '0',
    locked: '0',
    layoutInCell: '1',
    allowOverlap: '1',
  };
  for (const [k, v] of Object.entries(attrs)) anchor.setAttribute(k, v);
  const simple = doc.createElementNS(WP_NS, 'wp:simplePos');
  simple.setAttribute('x', '0');
  simple.setAttribute('y', '0');
  anchor.appendChild(simple);
  for (const n of ['positionH', 'positionV']) {
    const pos = doc.createElementNS(WP_NS, 'wp:' + n);
    pos.setAttribute('relativeFrom', 'page');
    anchor.appendChild(pos);
  }
  setAxis(anchor, 'positionH', x);
  setAxis(anchor, 'positionV', y);
  for (const n of ['extent', 'effectExtent']) {
    const c = named(n);
    if (c) anchor.appendChild(c);
  }
  anchor.appendChild(wrapElement(doc, kind, run));
  for (const n of ['docPr', 'cNvGraphicFramePr', 'graphic']) {
    const c = named(n);
    if (c) anchor.appendChild(c);
  }
  b.parentNode!.replaceChild(anchor, b);
  return run;
}

export function imageRun(relId: string, name: string, w: number, h: number): Element {
  const id = nextDrawingId();
  const cx = Math.round(w * EMU);
  const cy = Math.round(h * EMU);
  const safe = name.replace(/[<>&"]/g, '');
  const xml = `<w:r xmlns:w="${W_NS}" xmlns:wp="${WP_NS}" xmlns:a="${A_NS}" xmlns:pic="${PIC_NS}" xmlns:r="${R_NS}"><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="${safe}"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="${PIC_NS}"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${safe}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  return parseXml(xml).documentElement;
}

/** A floating DrawingML shape wrapped in mc:AlternateContent, as Word writes it (Word 2010 onward). */
export function shapeRun(
  geom: string,
  textBox: boolean,
  x: number,
  y: number,
  w: number,
  h: number,
  bidi: boolean,
  custom?: { geometry: string; open: boolean }
): Element {
  const id = nextDrawingId();
  const cx = Math.round(w * EMU);
  const cy = Math.round(h * EMU);
  const para = bidi ? '<w:p><w:pPr><w:bidi/></w:pPr></w:p>' : '<w:p/>';
  const txbx = textBox ? `<wps:txbx><w:txbxContent>${para}</w:txbxContent></wps:txbx>` : '';
  const fill = textBox ? 'FFFFFF' : 'DCEFEB';
  const line = custom?.open || geom === 'line' || geom.startsWith('straightConnector') ? '' : `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>`;
  const xml = `<w:r xmlns:w="${W_NS}"><mc:AlternateContent xmlns:mc="${MC_NS}" xmlns:wps="${WPS_NS}" xmlns:wp="${WP_NS}" xmlns:a="${A_NS}"><mc:Choice Requires="wps"><w:drawing><wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="251659264" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>${Math.round(x * EMU)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>${Math.round(y * EMU)}</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="Shape ${id}"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="${WPS_NS}"><wps:wsp><wps:cNvSpPr${textBox ? ' txBox="1"' : ''}/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>${custom?.geometry ?? `<a:prstGeom prst="${geom}"><a:avLst/></a:prstGeom>`}${line}<a:ln w="12700"><a:solidFill><a:srgbClr val="0F6B5C"/></a:solidFill></a:ln></wps:spPr>${txbx}<wps:bodyPr rot="0" vert="horz" wrap="square" anchor="t"/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback/></mc:AlternateContent></w:r>`;
  return parseXml(xml).documentElement;
}

/** A floating Fontwork shape (Word's WordArt) at x, y on the page, in front of the text. */
export function fontworkRun(text: string, look: FontworkLook, x: number, y: number, w: number, h: number): Element {
  const id = nextDrawingId();
  const cx = Math.round(w * EMU);
  const cy = Math.round(h * EMU);
  const xml = `<w:r xmlns:w="${W_NS}" xmlns:w14="${W14_NS}"><mc:AlternateContent xmlns:mc="${MC_NS}" xmlns:wps="${WPS_NS}" xmlns:wp="${WP_NS}" xmlns:a="${A_NS}"><mc:Choice Requires="wps"><w:drawing><wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="251659264" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>${Math.round(x * EMU)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>${Math.round(y * EMU)}</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="Fontwork ${id}"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="${WPS_NS}"><wps:wsp><wps:cNvSpPr txBox="1"/>${fontworkShapeXml(text, look, cx, cy)}</wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback/></mc:AlternateContent></w:r>`;
  return parseXml(xml).documentElement;
}

/**
 * A copy of a Fontwork shape run with new text and look; size, place and wrapping are kept.
 * Returns null when the run holds no DrawingML shape.
 */
export function withFontwork(source: Element, text: string, look: FontworkLook): Element | null {
  const run = source.cloneNode(true) as Element;
  const wsp = run.getElementsByTagNameNS(WPS_NS, 'wsp')[0];
  if (!wsp) return null;
  const ext = wsp.getElementsByTagNameNS(A_NS, 'ext')[0];
  const fresh = parseXml(
    `<wps:wsp xmlns:wps="${WPS_NS}" xmlns:a="${A_NS}" xmlns:w="${W_NS}" xmlns:w14="${W14_NS}">${fontworkShapeXml(text, look, +(ext?.getAttribute('cx') ?? 0), +(ext?.getAttribute('cy') ?? 0))}</wps:wsp>`
  ).documentElement;
  for (const name of ['spPr', 'txbx', 'bodyPr'])
    for (const old of [...wsp.children].filter(c => c.namespaceURI === WPS_NS && c.localName === name)) old.remove();
  for (const c of [...fresh.children]) wsp.appendChild(run.ownerDocument.importNode(c, true));
  return run;
}
