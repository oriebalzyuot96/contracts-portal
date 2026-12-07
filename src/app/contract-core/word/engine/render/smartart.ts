/**
 * SmartArt from its pre-rendered drawing part ([MS-ODRAWXML] 2.4: dsp:drawing/dsp:spTree with dsp:sp
 * shapes). Each shape is DrawingML: geometry, fill and line from spPr or the style references, and a
 * text body placed in dsp:txXfrm, wrapped at spaces and drawn as SVG text.
 */
import {
  colorChild,
  escapeXml,
  fillAttr,
  fillOf,
  kid,
  kids,
  lineOf,
  Paint,
  readTheme,
  resolveColor,
  Theme,
} from './drawing-color';
import { adjustments, customPath, presetPath } from './geometry';

const EMU = 9525;
const RTL = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;

interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  flipH: boolean;
  flipV: boolean;
}

function frameOf(xfrm: Element | null): Frame | null {
  const off = kid(xfrm, 'off');
  const ext = kid(xfrm, 'ext');
  if (!xfrm || !off || !ext) return null;
  return {
    x: +(off.getAttribute('x') ?? 0) / EMU,
    y: +(off.getAttribute('y') ?? 0) / EMU,
    w: +(ext.getAttribute('cx') ?? 0) / EMU,
    h: +(ext.getAttribute('cy') ?? 0) / EMU,
    rot: +(xfrm.getAttribute('rot') ?? 0) / 60000,
    flipH: xfrm.getAttribute('flipH') === '1',
    flipV: xfrm.getAttribute('flipV') === '1',
  };
}

function transformOf(f: Frame): string {
  let t = `translate(${f.x.toFixed(2)} ${f.y.toFixed(2)})`;
  if (f.rot) t += ` rotate(${f.rot.toFixed(3)} ${(f.w / 2).toFixed(2)} ${(f.h / 2).toFixed(2)})`;
  if (f.flipH || f.flipV)
    t += ` translate(${f.flipH ? f.w : 0} ${f.flipV ? f.h : 0}) scale(${f.flipH ? -1 : 1} ${f.flipV ? -1 : 1})`;
  return t;
}

/** Colour carried by a style reference (a:fillRef, a:lnRef, a:fontRef), used for phClr. */
function refColor(
  style: Element | null,
  name: string,
  theme: Theme
): { idx: number; paint: Paint | null } {
  const ref = kid(style, name);
  return {
    idx: +(ref?.getAttribute('idx') ?? 0) || 0,
    paint: resolveColor(colorChild(ref), theme),
  };
}

interface Piece {
  text: string;
  font: string;
  px: number;
  fill: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  width: number;
}

interface TextLine {
  pieces: Piece[];
  width: number;
  height: number;
  rtl: boolean;
  align: string;
}

let measurer: OffscreenCanvasRenderingContext2D | null | undefined;
function measure(p: Omit<Piece, 'width'>): number {
  if (measurer === undefined)
    measurer =
      typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(1, 1).getContext('2d');
  if (!measurer) return p.text.length * p.px * 0.55;
  measurer.font = `${p.italic ? 'italic ' : ''}${p.bold ? 'bold ' : ''}${p.px}px ${p.font}`;
  return measurer.measureText(p.text).width;
}

/** A word wider than `max` cut into the longest pieces that fit; any other word as it is. */
function breakLongWord(p: Omit<Piece, 'width'>, word: string, max: number): string[] {
  if (measure({ ...p, text: word }) <= max) return [word];
  const out: string[] = [];
  let chunk = '';
  for (const ch of word) {
    if (chunk && measure({ ...p, text: chunk + ch }) > max) {
      out.push(chunk);
      chunk = '';
    }
    chunk += ch;
  }
  if (chunk) out.push(chunk);
  return out;
}

/** Breaks a paragraph's runs into lines no wider than `max`, at spaces (or anywhere for one long word). */
function wrap(
  pieces: Omit<Piece, 'width'>[],
  max: number,
  rtl: boolean,
  align: string
): TextLine[] {
  const lines: TextLine[] = [];
  let cur: Piece[] = [];
  let width = 0;
  const flush = () => {
    while (cur.length && !cur[cur.length - 1].text.trim()) width -= cur.pop()!.width;
    lines.push({
      pieces: cur,
      width,
      height: Math.max(0, ...cur.map(c => c.px)) * 1.2,
      rtl,
      align,
    });
    cur = [];
    width = 0;
  };
  for (const p of pieces) {
    for (const word of p.text.split(/(?<=\s)/).flatMap(w => breakLongWord(p, w, max))) {
      const piece = { ...p, text: word, width: measure({ ...p, text: word }) };
      if (width + piece.width > max && cur.some(c => c.text.trim())) flush();
      if (!cur.length && !word.trim()) continue;
      cur.push(piece);
      width += piece.width;
    }
  }
  if (cur.length || !lines.length) flush();
  return lines;
}

function textSvg(body: Element, theme: Theme, fontColor: Paint | null, frame: Frame): string {
  const bodyPr = kid(body, 'bodyPr');
  const ins = (name: string, d: number) => +(bodyPr?.getAttribute(name) ?? d) / EMU;
  const scale = +(kid(bodyPr, 'normAutofit')?.getAttribute('fontScale') ?? 100000) / 100000;
  const box = { x: ins('lIns', 91440), y: ins('tIns', 45720) };
  const innerW = Math.max(frame.w - box.x - ins('rIns', 91440), 1);
  const innerH = Math.max(frame.h - box.y - ins('bIns', 45720), 1);
  const lines: TextLine[] = [];
  for (const p of kids(body).filter(c => c.localName === 'p')) {
    const pPr = kid(p, 'pPr');
    const runs = kids(p).filter(r => r.localName === 'r' || r.localName === 'fld');
    const text = runs.map(r => kid(r, 't')?.textContent ?? '').join('');
    const rtl = pPr?.getAttribute('rtl') === '1' || RTL.test(text);
    const endSz = kid(p, 'endParaRPr')?.getAttribute('sz');
    const pieces: Omit<Piece, 'width'>[] = [];
    const bullet = kid(pPr, 'buChar')?.getAttribute('char');
    for (const r of runs) {
      const rPr = kid(r, 'rPr');
      const t = kid(r, 't')?.textContent ?? '';
      if (!t) continue;
      const sz = +(rPr?.getAttribute('sz') ?? endSz ?? 1800) / 100;
      const colour = fillOf(rPr, theme, fontColor) ?? fontColor ?? { color: '#000000', alpha: 1 };
      const face = kid(rPr, RTL.test(t) ? 'cs' : 'latin')?.getAttribute('typeface');
      const family = `${face && !face.startsWith('+') ? `'${face.replace(/'/g, '')}', ` : ''}'${theme.minorFont}', Arial, sans-serif`;
      const piece = {
        text: t,
        font: family,
        px: (sz * scale * 96) / 72,
        fill: colour.color,
        bold: rPr?.getAttribute('b') === '1',
        italic: rPr?.getAttribute('i') === '1',
        underline: !!rPr?.getAttribute('u') && rPr.getAttribute('u') !== 'none',
      };
      if (bullet && !pieces.length)
        pieces.push({ ...piece, text: bullet + ' ', bold: false, italic: false, underline: false });
      pieces.push(piece);
    }
    if (!pieces.length) continue;
    const indent = +(pPr?.getAttribute('marL') ?? 0) / EMU;
    lines.push(...wrap(pieces, innerW - indent, rtl, pPr?.getAttribute('algn') ?? 'l'));
  }
  if (!lines.length) return '';
  const total = lines.reduce((a, l) => a + l.height, 0);
  const anchor = bodyPr?.getAttribute('anchor') ?? 't';
  let y = box.y + (anchor === 'ctr' ? (innerH - total) / 2 : anchor === 'b' ? innerH - total : 0);
  let out = '';
  for (const l of lines) {
    const base = y + l.height * 0.8;
    y += l.height;
    // text-anchor start/end follow the line direction in SVG.
    const left = l.align === 'l' || l.align === 'just' || l.align === 'dist';
    const x = l.align === 'ctr' ? box.x + innerW / 2 : left ? box.x : box.x + innerW;
    const textAnchor = l.align === 'ctr' ? 'middle' : left !== l.rtl ? 'start' : 'end';
    const spans = l.pieces.map(p => {
      let a = `font-size="${p.px.toFixed(2)}" fill="${p.fill}" font-family="${escapeXml(p.font)}"`;
      if (p.bold) a += ' font-weight="bold"';
      if (p.italic) a += ' font-style="italic"';
      if (p.underline) a += ' text-decoration="underline"';
      return `<tspan ${a}>${escapeXml(p.text)}</tspan>`;
    });
    out += `<text x="${x.toFixed(2)}" y="${base.toFixed(2)}" text-anchor="${textAnchor}" direction="${l.rtl ? 'rtl' : 'ltr'}" xml:space="preserve">${spans.join('')}</text>`;
  }
  return out;
}

function shapeSvg(sp: Element, theme: Theme): string {
  const spPr = kid(sp, 'spPr');
  const frame = frameOf(kid(spPr, 'xfrm'));
  if (!frame || frame.w <= 0 || frame.h <= 0) return '';
  const style = kid(sp, 'style');
  const fillRef = refColor(style, 'fillRef', theme);
  const lnRef = refColor(style, 'lnRef', theme);
  const fontRef = refColor(style, 'fontRef', theme);
  let fill = fillOf(spPr, theme, fillRef.paint);
  if (fill === undefined) fill = fillRef.idx > 0 ? fillRef.paint : null;
  const line = lineOf(spPr, theme, lnRef.paint);
  let stroke = line?.paint;
  if (stroke === undefined) stroke = lnRef.idx > 0 ? lnRef.paint : null;
  const width =
    (kid(spPr, 'ln')?.getAttribute('w') ? line!.width : (theme.lines[lnRef.idx - 1] ?? 12700)) /
    EMU;
  const prst = kid(spPr, 'prstGeom');
  const cust = kid(spPr, 'custGeom');
  const d = cust
    ? customPath(cust, frame.w, frame.h)
    : presetPath(prst?.getAttribute('prst') ?? 'rect', frame.w, frame.h, adjustments(prst));
  let out = `<g transform="${transformOf(frame)}">`;
  if (fill || stroke) {
    const dash =
      line?.dash && line.dash !== 'solid'
        ? ` stroke-dasharray="${(width * 3).toFixed(2)} ${(width * 2).toFixed(2)}"`
        : '';
    out += `<path d="${d}" ${fillAttr(fill)} ${fillAttr(stroke, 'stroke')} stroke-width="${width.toFixed(2)}"${dash} stroke-linejoin="round"/>`;
  }
  out += '</g>';
  const body = kid(sp, 'txBody');
  if (body) {
    const tf = frameOf(kid(sp, 'txXfrm')) ?? { ...frame, flipH: false, flipV: false };
    const html = textSvg(
      body,
      theme,
      fontRef.paint ?? resolveColor(colorChild(kid(style, 'fontRef')), theme),
      tf
    );
    if (html)
      out += `<g transform="${transformOf({ ...tf, flipH: false, flipV: false })}">${html}</g>`;
  }
  return out;
}

function groupSvg(group: Element, theme: Theme): string {
  let out = '';
  for (const c of kids(group)) {
    if (c.localName === 'sp') out += shapeSvg(c, theme);
    else if (c.localName === 'grpSp') {
      // Child offsets and extents map the group's own coordinate space onto its frame.
      const xfrm = kid(kid(c, 'grpSpPr'), 'xfrm');
      const f = frameOf(xfrm);
      const chOff = kid(xfrm, 'chOff');
      const chExt = kid(xfrm, 'chExt');
      if (f && chOff && chExt) {
        const sx = f.w / (+(chExt.getAttribute('cx') ?? 0) / EMU || f.w || 1);
        const sy = f.h / (+(chExt.getAttribute('cy') ?? 0) / EMU || f.h || 1);
        const ox = +(chOff.getAttribute('x') ?? 0) / EMU;
        const oy = +(chOff.getAttribute('y') ?? 0) / EMU;
        out += `<g transform="${transformOf(f)} scale(${sx.toFixed(5)} ${sy.toFixed(5)}) translate(${(-ox).toFixed(2)} ${(-oy).toFixed(2)})">${groupSvg(c, theme)}</g>`;
      } else out += groupSvg(c, theme);
    }
  }
  return out;
}

export function diagramSvg(
  xml: string,
  themeDoc: Document | null,
  w: number,
  h: number
): string | null {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) return null;
  const tree = Array.from(doc.getElementsByTagNameNS('*', 'spTree'))[0];
  if (!tree) return null;
  const body = groupSvg(tree, readTheme(themeDoc));
  if (!body) return null;
  const W = Math.max(w, 1);
  const H = Math.max(h, 1);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
}
