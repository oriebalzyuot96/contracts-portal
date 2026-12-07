import { DocxError, DocxErrorReason } from './errors';
import { MAX_XML_DEPTH, xmlDepthOver } from './xml-decode';
/** Namespace constants and small DOM helpers for WordprocessingML (ECMA-376 Part 1, transitional). */
export const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const WP_NS = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
export const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
export const WPS_NS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape';
export const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
export const CT_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
export const XML_NS = 'http://www.w3.org/XML/1998/namespace';
export const W14_NS = 'http://schemas.microsoft.com/office/word/2010/wordml';

let parser: DOMParser | null = null;

/** One parser for every part: DOMParser keeps no state between calls. */
export function xmlParser(): DOMParser {
  return (parser ??= new DOMParser());
}

/** A shared document only used as a factory for new elements; they are adopted on append. */
const factory = xmlParser().parseFromString(`<w:root xmlns:w="${W_NS}"/>`, 'application/xml');

/** True when the text has a `<!DOCTYPE` or `<!ENTITY` anywhere, in any letter case. */
export function declaresDtd(text: string): boolean {
  for (let i = text.indexOf('<!'); i >= 0; i = text.indexOf('<!', i + 2))
    if (asciiWordAt(text, i + 2, 'doctype') || asciiWordAt(text, i + 2, 'entity')) return true;
  return false;
}

function asciiWordAt(text: string, at: number, lower: string): boolean {
  for (let k = 0; k < lower.length; k++)
    if ((text.charCodeAt(at + k) | 0x20) !== lower.charCodeAt(k)) return false;
  return true;
}

/**
 * The error report a DOMParser left in a document, or null. Browsers put it where it is found
 * cheaply: Firefox and jsdom make it the root, Chrome and Safari insert it as a child of the root
 * (inside html > body when no root could be read).
 */
export function parseError(doc: Document): Element | null {
  const root = doc.documentElement;
  if (!root) return null;
  if (root.nodeName === 'parsererror') return root;
  for (let c = root.firstElementChild; c; c = c.nextElementSibling) {
    if (c.nodeName === 'parsererror') return c;
    if (root.localName === 'html' && c.localName === 'body')
      for (let d = c.firstElementChild; d; d = d.nextElementSibling)
        if (d.nodeName === 'parsererror') return d;
  }
  return null;
}

export function parseXml(text: string): Document {
  // OOXML never declares a DTD; refusing one rules out entity expansion (billion laughs) and external entities.
  if (declaresDtd(text)) throw new DocxError(DocxErrorReason.UnsafeXml);
  // The readers, layout and writer recurse per level; a crafted nesting is refused up front.
  if (xmlDepthOver(text))
    throw new DocxError(DocxErrorReason.BadXml, `nested deeper than ${MAX_XML_DEPTH}`);
  const doc = xmlParser().parseFromString(text, 'application/xml');
  const err = parseError(doc);
  if (err) throw new DocxError(DocxErrorReason.BadXml, (err.textContent ?? '').slice(0, 200));
  return doc;
}

const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export function serializeXml(doc: Document): string {
  const text = new XMLSerializer().serializeToString(doc);
  return XML_DECLARATION + withoutDeclaration(text);
}

/** The text after a leading XML declaration and the white space that follows it. */
function withoutDeclaration(text: string): string {
  if (!text.startsWith('<?xml')) return text;
  const end = text.indexOf('>');
  if (end < 0 || text.charCodeAt(end - 1) !== 63) return text;
  return text.slice(end + 1).trimStart();
}

export function isW(el: Element | null, name?: string): boolean {
  return !!el && el.namespaceURI === W_NS && (name === undefined || el.localName === name);
}

/**
 * The element children, walked by sibling links: reading `children` would leave a live collection
 * on the element that some DOMs (jsdom) rebuild in full on every later append or removal.
 */
export function kids(el: Element | null | undefined): Element[] {
  const out: Element[] = [];
  for (let c = el?.firstElementChild ?? null; c; c = c.nextElementSibling) out.push(c);
  return out;
}

export function child(el: Element | null | undefined, name: string): Element | null {
  if (!el) return null;
  for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
    if (c.namespaceURI === W_NS && c.localName === name) return c;
  }
  return null;
}

export function childrenNamed(el: Element | null | undefined, name: string): Element[] {
  return kids(el).filter(c => isW(c, name));
}

/** Reads a w:-namespaced attribute. */
export function attr(el: Element | null | undefined, name: string): string | null {
  return el ? el.getAttributeNS(W_NS, name) : null;
}

export function numAttr(el: Element | null | undefined, name: string): number | null {
  const v = attr(el, name);
  if (v === null || v === '') return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

/** ST_OnOff: absent val means true; "0", "false" and "off" mean false. */
export function onOff(el: Element | null | undefined): boolean | null {
  if (!el) return null;
  const v = attr(el, 'val');
  return !(v === '0' || v === 'false' || v === 'off');
}

export function make(name: string, attrs?: Record<string, string>): Element {
  const el = factory.createElementNS(W_NS, 'w:' + name);
  for (const [k, v] of Object.entries(attrs ?? {})) el.setAttributeNS(W_NS, 'w:' + k, v);
  return el;
}

/** Schema child order of CT_RPr (17.3.2.28 / EG_RPrBase as serialized by conforming producers). */
export const RPR_ORDER = [
  'rStyle',
  'rFonts',
  'b',
  'bCs',
  'i',
  'iCs',
  'caps',
  'smallCaps',
  'strike',
  'dstrike',
  'outline',
  'shadow',
  'emboss',
  'imprint',
  'noProof',
  'snapToGrid',
  'vanish',
  'webHidden',
  'color',
  'spacing',
  'w',
  'kern',
  'position',
  'sz',
  'szCs',
  'highlight',
  'u',
  'effect',
  'bdr',
  'shd',
  'fitText',
  'vertAlign',
  'rtl',
  'cs',
  'em',
  'lang',
  'eastAsianLayout',
  'specVanish',
  'oMath',
  'rPrChange',
];

/** Schema child order of CT_PPr (17.3.1.26). */
export const PPR_ORDER = [
  'pStyle',
  'keepNext',
  'keepLines',
  'pageBreakBefore',
  'framePr',
  'widowControl',
  'numPr',
  'suppressLineNumbers',
  'pBdr',
  'shd',
  'tabs',
  'suppressAutoHyphens',
  'kinsoku',
  'wordWrap',
  'overflowPunct',
  'topLinePunct',
  'autoSpaceDE',
  'autoSpaceDN',
  'bidi',
  'adjustRightInd',
  'snapToGrid',
  'spacing',
  'ind',
  'contextualSpacing',
  'mirrorIndents',
  'suppressOverlap',
  'jc',
  'textDirection',
  'textAlignment',
  'textboxTightWrap',
  'outlineLvl',
  'divId',
  'cnfStyle',
  'rPr',
  'sectPr',
  'pPrChange',
];

const TCPR_ORDER = [
  'cnfStyle',
  'tcW',
  'gridSpan',
  'hMerge',
  'vMerge',
  'tcBorders',
  'shd',
  'noWrap',
  'tcMar',
  'textDirection',
  'tcFitText',
  'vAlign',
  'hideMark',
];
const TRPR_ORDER = [
  'cnfStyle',
  'divId',
  'gridBefore',
  'gridAfter',
  'wBefore',
  'wAfter',
  'cantSplit',
  'trHeight',
  'tblHeader',
  'tblCellSpacing',
  'jc',
  'hidden',
  'ins',
  'del',
  'trPrChange',
];
const TBLPR_ORDER = [
  'tblStyle',
  'tblpPr',
  'tblOverlap',
  'bidiVisual',
  'tblStyleRowBandSize',
  'tblStyleColBandSize',
  'tblW',
  'jc',
  'tblCellSpacing',
  'tblInd',
  'tblBorders',
  'shd',
  'tblLayout',
  'tblCellMar',
  'tblLook',
  'tblCaption',
  'tblDescription',
  'tblPrChange',
];
const ranks = (order: string[]) => new Map(order.map((name, i) => [name, i]));
const ORDERS: Record<string, Map<string, number>> = {
  rPr: ranks(RPR_ORDER),
  pPr: ranks(PPR_ORDER),
  tcPr: ranks(TCPR_ORDER),
  trPr: ranks(TRPR_ORDER),
  tblPr: ranks(TBLPR_ORDER),
};

/**
 * Returns a copy of a property container with `name` replaced by `value` (or removed when null).
 * Property elements are treated as immutable by the whole engine, which lets undo snapshots share them.
 */
export function withProp(
  source: Element | null,
  container: 'rPr' | 'pPr' | 'tcPr' | 'trPr' | 'tblPr',
  name: string,
  value: Element | null
): Element | null {
  const copy = source ? (source.cloneNode(true) as Element) : make(container);
  const existing = child(copy, name);
  if (existing) copy.removeChild(existing);
  if (value) {
    const order = ORDERS[container];
    const rank = order.get(name) ?? -1;
    // Word 2010 text effects (w14:glow, w14:shadow, w14:textOutline...) sit at the end of w:rPr, before w:rPrChange.
    const w14Rank = container === 'rPr' ? (order.get('rPrChange') ?? -1) - 0.5 : -1;
    let before: Element | null = null;
    for (let c = copy.firstElementChild; c; c = c.nextElementSibling) {
      const r = c.namespaceURI === W14_NS ? w14Rank : (order.get(c.localName) ?? -1);
      if ((c.namespaceURI === W_NS || c.namespaceURI === W14_NS) && r > rank) {
        before = c;
        break;
      }
    }
    copy.insertBefore(value, before);
  }
  return copy.children.length || copy.attributes.length ? copy : null;
}

/** Twentieths of a point to CSS pixels at 96dpi. */
export const twip = (v: number) => v / 15;
/** English Metric Units to CSS pixels. */
export const emu = (v: number) => v / 9525;
/** CSS pixels to PDF points. */
export const pxToPt = (v: number) => (v * 72) / 96;
export const ptToPx = (v: number) => (v * 96) / 72;
