/**
 * Fontwork (Word's WordArt): a shape with no fill or line whose text is bent to a preset warp
 * (a:prstTxWarp, 20.1.9.19) and painted with Word 2010 text effects. Word and LibreOffice open it
 * as WordArt; the page draws it as SVG text on a path, so Arabic keeps its joined letters.
 */
import { A_NS, kids, W14_NS, W_NS, WPS_NS } from './xml';
import { readEffects, TextEffects } from './text-effects';
import { FontworkWarp } from './fontwork.enum';

export { FontworkWarp };

export interface FontworkLook {
  warp: FontworkWarp;
  /** Text colour as RRGGBB; with `fill2` the text runs from one to the other, top to bottom. */
  fill: string;
  fill2: string | null;
  outline: string | null;
  shadow: boolean;
  font: string;
  bold: boolean;
  italic: boolean;
}

export interface Fontwork extends FontworkLook {
  text: string;
}

/** The gallery: each warp with a look, as Word's and LibreOffice's galleries pair them. */
export const FONTWORK_STYLES: readonly FontworkLook[] = [
  { warp: FontworkWarp.Plain, fill: '2F5496', fill2: '5B9BD5', outline: null, shadow: true, font: 'Arial', bold: true, italic: false },
  { warp: FontworkWarp.ArchUp, fill: 'C00000', fill2: 'FF7C80', outline: '7F0000', shadow: false, font: 'Arial', bold: true, italic: false },
  { warp: FontworkWarp.ArchDown, fill: '0F6B5C', fill2: '3FB59C', outline: null, shadow: true, font: 'Arial', bold: true, italic: false },
  { warp: FontworkWarp.Circle, fill: '7030A0', fill2: null, outline: null, shadow: false, font: 'Arial', bold: true, italic: false },
  { warp: FontworkWarp.CurveUp, fill: 'BF8F00', fill2: 'FFD966', outline: '7F6000', shadow: true, font: 'Georgia', bold: true, italic: false },
  { warp: FontworkWarp.CurveDown, fill: '1F3864', fill2: null, outline: null, shadow: true, font: 'Georgia', bold: true, italic: true },
  { warp: FontworkWarp.Wave, fill: '00B0F0', fill2: '0070C0', outline: null, shadow: false, font: 'Arial', bold: true, italic: false },
  { warp: FontworkWarp.SlantUp, fill: 'ED7D31', fill2: 'C55A11', outline: null, shadow: true, font: 'Arial', bold: true, italic: false },
  { warp: FontworkWarp.SlantDown, fill: '404040', fill2: null, outline: 'FFFFFF', shadow: true, font: 'Arial', bold: true, italic: false },
  { warp: FontworkWarp.Plain, fill: 'FFFFFF', fill2: null, outline: '2F5496', shadow: false, font: 'Arial', bold: true, italic: false },
];

export const FONTWORK_WARPS = Object.values(FontworkWarp);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
export const isRtlText = (s: string) => RTL.test(s);

/** w:rPr for the text: font, weight, colour with its w14 fill, outline and shadow. */
export function fontworkRunProps(look: FontworkLook, rtl: boolean): string {
  const font = esc(look.font);
  const fill = look.fill2
    ? `<w14:gradFill><w14:gsLst><w14:gs w14:pos="0"><w14:srgbClr w14:val="${look.fill}"/></w14:gs><w14:gs w14:pos="100000"><w14:srgbClr w14:val="${look.fill2}"/></w14:gs></w14:gsLst><w14:lin w14:ang="5400000" w14:scaled="0"/></w14:gradFill>`
    : `<w14:solidFill><w14:srgbClr w14:val="${look.fill}"/></w14:solidFill>`;
  return (
    `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>` +
    (look.bold ? '<w:b/><w:bCs/>' : '') +
    (look.italic ? '<w:i/><w:iCs/>' : '') +
    `<w:color w:val="${look.fill}"/><w:sz w:val="72"/><w:szCs w:val="72"/>` +
    (rtl ? '<w:rtl/>' : '') +
    (look.shadow
      ? '<w14:shadow w14:blurRad="38100" w14:dist="25400" w14:dir="2700000" w14:sx="100000" w14:sy="100000" w14:kx="0" w14:ky="0" w14:algn="tl"><w14:srgbClr w14:val="000000"><w14:alpha w14:val="60000"/></w14:srgbClr></w14:shadow>'
      : '') +
    (look.outline
      ? `<w14:textOutline w14:w="9525" w14:cap="flat" w14:cmpd="sng" w14:algn="ctr"><w14:solidFill><w14:srgbClr w14:val="${look.outline}"/></w14:solidFill><w14:prstDash w14:val="solid"/><w14:round/></w14:textOutline>`
      : '') +
    `<w14:textFill>${fill}</w14:textFill></w:rPr>`
  );
}

/** The paragraphs of the shape: one per line of the text, centred, with the look on every run. */
export function fontworkContent(text: string, look: FontworkLook): string {
  const rtl = isRtlText(text);
  const rPr = fontworkRunProps(look, rtl);
  return text
    .split(/\r?\n/)
    .map(
      line =>
        `<w:p><w:pPr>${rtl ? '<w:bidi/>' : ''}<w:jc w:val="center"/>${rPr}</w:pPr>` +
        (line ? `<w:r>${rPr}<w:t xml:space="preserve">${esc(line)}</w:t></w:r>` : '') +
        '</w:p>'
    )
    .join('');
}

/** wps:bodyPr of a Fontwork shape: unwrapped text bent to the warp, filling the box. */
export const fontworkBody = (warp: FontworkWarp) =>
  `<wps:bodyPr rot="0" spcFirstLastPara="0" vertOverflow="overflow" horzOverflow="overflow" vert="horz" wrap="none" lIns="91440" tIns="45720" rIns="91440" bIns="45720" numCol="1" spcCol="0" rtlCol="0" fromWordArt="1" anchor="ctr" anchorCtr="0" forceAA="0" compatLnSpc="1"><a:prstTxWarp prst="${warp}"><a:avLst/></a:prstTxWarp><a:noAutofit/></wps:bodyPr>`;

/** The wps:wsp children of a Fontwork shape after wps:cNvSpPr. */
export function fontworkShapeXml(text: string, look: FontworkLook, cx: number, cy: number): string {
  return (
    `<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></wps:spPr>` +
    `<wps:txbx><w:txbxContent>${fontworkContent(text, look)}</w:txbxContent></wps:txbx>` +
    fontworkBody(look.warp)
  );
}

const ownChild = (el: Element | null | undefined, ns: string, name: string) =>
  el ? (kids(el).find(c => c.namespaceURI === ns && c.localName === name) ?? null) : null;

/** The warp of a shape's text, or null when its text is not bent (a plain text box or shape). */
export function warpOf(wsp: Element | null | undefined): FontworkWarp | string | null {
  const body = ownChild(wsp, WPS_NS, 'bodyPr');
  const prst = ownChild(body, A_NS, 'prstTxWarp')?.getAttribute('prst') ?? null;
  if (prst && prst !== 'textNoShape') return prst;
  return body?.getAttribute('fromWordArt') === '1' ? FontworkWarp.Plain : null;
}

const w14Val = (el: Element | null | undefined) =>
  el ? (el.getElementsByTagNameNS(W14_NS, 'srgbClr')[0]?.getAttributeNS(W14_NS, 'val') ?? null) : null;

/** The text and look of a Fontwork shape, read from its first run. */
export function readFontwork(wsp: Element): Fontwork | null {
  const warp = warpOf(wsp);
  if (!warp) return null;
  const content = wsp.getElementsByTagNameNS(W_NS, 'txbxContent')[0];
  const paras = content ? [...content.getElementsByTagNameNS(W_NS, 'p')] : [];
  const text = paras.map(p => [...p.getElementsByTagNameNS(W_NS, 't')].map(t => t.textContent ?? '').join('')).join('\n');
  const rPr = content?.getElementsByTagNameNS(W_NS, 'r')[0]?.getElementsByTagNameNS(W_NS, 'rPr')[0] ?? null;
  const prop = (name: string) => ownChild(rPr, W_NS, name);
  const on = (name: string) => {
    const el = prop(name);
    return !!el && !/^(0|false|off)$/.test(el.getAttributeNS(W_NS, 'val') ?? '');
  };
  const textFill = ownChild(rPr, W14_NS, 'textFill');
  const stops = textFill ? [...textFill.getElementsByTagNameNS(W14_NS, 'gs')].map(w14Val).filter((v): v is string => !!v) : [];
  const fill = stops[0] ?? w14Val(textFill) ?? prop('color')?.getAttributeNS(W_NS, 'val') ?? '000000';
  const outline = ownChild(rPr, W14_NS, 'textOutline');
  const fonts = prop('rFonts');
  return {
    text,
    warp: (FONTWORK_WARPS as string[]).includes(warp) ? (warp as FontworkWarp) : FontworkWarp.Plain,
    fill: /^[0-9a-f]{6}$/i.test(fill) ? fill.toUpperCase() : '000000',
    fill2: stops.length > 1 ? stops[stops.length - 1].toUpperCase() : null,
    outline: outline && !outline.getElementsByTagNameNS(W14_NS, 'noFill')[0] ? (w14Val(outline) ?? '000000').toUpperCase() : null,
    shadow: !!ownChild(rPr, W14_NS, 'shadow') || on('shadow'),
    font: fonts?.getAttributeNS(W_NS, 'ascii') || fonts?.getAttributeNS(W_NS, 'cs') || 'Arial',
    bold: on('b') || on('bCs'),
    italic: on('i') || on('iCs'),
  };
}

/** The effects the page draws, as the run's own effects would be read. */
export function fontworkEffects(wsp: Element): TextEffects | null {
  const rPr = wsp.getElementsByTagNameNS(W_NS, 'txbxContent')[0]?.getElementsByTagNameNS(W_NS, 'rPr')[0];
  if (!rPr) return null;
  return readEffects({
    glow: ownChild(rPr, W14_NS, 'glow') ?? undefined,
    shadow14: ownChild(rPr, W14_NS, 'shadow') ?? undefined,
    textOutline: ownChild(rPr, W14_NS, 'textOutline') ?? undefined,
    textFill: ownChild(rPr, W14_NS, 'textFill') ?? undefined,
  });
}

// ---- drawing ----

interface WarpPath {
  d: string;
  /** Font size as a share of the box height (or the smaller side for a circle). */
  size: number;
  /** How much of the path the text spans. */
  span: number;
  /** Where the middle of the text sits along the path. */
  at: string;
  length: number;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Ramanujan's ellipse perimeter, for the length of an arc path. */
const ellipse = (rx: number, ry: number) => Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));

function warpPath(warp: FontworkWarp, w: number, h: number): WarpPath {
  const fs = (k: number) => h * k;
  switch (warp) {
    case FontworkWarp.ArchUp: {
      const f = fs(0.34);
      const rx = w / 2 - f * 0.8;
      const ry = Math.max(h - f * 1.05, h * 0.2);
      return { d: `M${r1(w / 2 - rx)},${r1(h)} A${r1(rx)},${r1(ry)} 0 0 1 ${r1(w / 2 + rx)},${r1(h)}`, size: 0.34, span: 0.94, at: '50%', length: ellipse(rx, ry) / 2 };
    }
    case FontworkWarp.ArchDown: {
      const f = fs(0.34);
      const rx = w / 2 - f * 0.35;
      const ry = Math.max(h - f * 0.3, h * 0.2);
      return { d: `M${r1(w / 2 - rx)},0 A${r1(rx)},${r1(ry)} 0 0 0 ${r1(w / 2 + rx)},0`, size: 0.34, span: 0.94, at: '50%', length: ellipse(rx, ry) / 2 };
    }
    case FontworkWarp.Circle: {
      const f = Math.min(w, h) * 0.16;
      const rx = w / 2 - f * 1.05;
      const ry = h / 2 - f * 1.05;
      const cx = w / 2;
      const cy = h / 2;
      return {
        d: `M${r1(cx - rx)},${r1(cy)} A${r1(rx)},${r1(ry)} 0 1 1 ${r1(cx + rx)},${r1(cy)} A${r1(rx)},${r1(ry)} 0 1 1 ${r1(cx - rx)},${r1(cy)}`,
        size: (Math.min(w, h) * 0.16) / h,
        span: 0.96,
        at: '25%',
        length: ellipse(rx, ry),
      };
    }
    case FontworkWarp.CurveUp:
      return { d: `M0,${r1(h * 0.88)} Q${r1(w / 2)},${r1(h * 0.18)} ${r1(w)},${r1(h * 0.88)}`, size: 0.46, span: 0.97, at: '50%', length: w * 1.12 };
    case FontworkWarp.CurveDown:
      return { d: `M0,${r1(h * 0.45)} Q${r1(w / 2)},${r1(h * 1.15)} ${r1(w)},${r1(h * 0.45)}`, size: 0.42, span: 0.97, at: '50%', length: w * 1.12 };
    case FontworkWarp.Wave:
      return { d: `M0,${r1(h * 0.62)} C${r1(w * 0.3)},${r1(h * 0.18)} ${r1(w * 0.7)},${r1(h * 1.06)} ${r1(w)},${r1(h * 0.62)}`, size: 0.4, span: 0.98, at: '50%', length: w * 1.15 };
    case FontworkWarp.SlantUp:
      return { d: `M0,${r1(h * 0.92)} L${r1(w)},${r1(h * 0.42)}`, size: 0.42, span: 0.98, at: '50%', length: Math.hypot(w, h * 0.5) };
    case FontworkWarp.SlantDown:
      return { d: `M0,${r1(h * 0.5)} L${r1(w)},${r1(h * 0.98)}`, size: 0.42, span: 0.98, at: '50%', length: Math.hypot(w, h * 0.48) };
    default:
      return { d: `M0,${r1(h * 0.8)} L${r1(w)},${r1(h * 0.8)}`, size: 0.78, span: 1, at: '50%', length: w };
  }
}

/** The Fontwork drawn in a w by h box: each line of the text on its own copy of the warp. */
export function fontworkSvg(f: Fontwork, w: number, h: number, uid: string | number): string {
  const lines = f.text.split('\n').filter(l => l.trim());
  if (!lines.length || w < 2 || h < 2) return '';
  const lineH = h / lines.length;
  const path = warpPath(f.warp, w, lineH);
  const size = path.size * lineH;
  const fill = f.fill2 ? `url(#fw-g-${uid})` : `#${f.fill}`;
  const defs =
    (f.fill2
      ? `<linearGradient id="fw-g-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#${f.fill}"/><stop offset="1" stop-color="#${f.fill2}"/></linearGradient>`
      : '') +
    (f.shadow ? `<filter id="fw-s-${uid}" x="-10%" y="-10%" width="130%" height="140%"><feDropShadow dx="${r1(size * 0.05)}" dy="${r1(size * 0.06)}" stdDeviation="${r1(size * 0.04)}" flood-color="#000" flood-opacity="0.4"/></filter>` : '');
  const stroke = f.outline ? ` stroke="#${f.outline}" stroke-width="${r1(Math.max(0.6, size * 0.03))}" paint-order="stroke fill" stroke-linejoin="round"` : '';
  const style = `font-family:'${f.font.replace(/['\\]/g, '')}',Arial,sans-serif;font-weight:${f.bold ? 700 : 400};font-style:${f.italic ? 'italic' : 'normal'}`;
  const body = lines
    .map((line, i) => {
      const id = `fw-p-${uid}-${i}`;
      const rtl = isRtlText(line);
      const length = r1(path.length * path.span);
      return (
        `<path id="${id}" d="${path.d}" fill="none" transform="translate(0 ${r1(i * lineH)})"/>` +
        `<text font-size="${r1(size)}" fill="${fill}"${stroke}${f.shadow ? ` filter="url(#fw-s-${uid})"` : ''} direction="${rtl ? 'rtl' : 'ltr'}" style="${style}">` +
        `<textPath href="#${id}" startOffset="${path.at}" text-anchor="middle" textLength="${length}" lengthAdjust="spacingAndGlyphs">${esc(line)}</textPath></text>`
      );
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" class="dx-fontwork" viewBox="0 0 ${r1(w)} ${r1(h)}" width="100%" height="100%" style="overflow:visible;display:block" aria-hidden="true"><defs>${defs}</defs>${body}</svg>`;
}

/** The drawing as an image source, for previews that show it outside the page. */
export const fontworkImage = (f: Fontwork, w: number, h: number, uid: string | number) =>
  'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(fontworkSvg(f, w, h, uid));
