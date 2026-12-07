/**
 * Gradient and pattern fills of a drawn shape: read from a:gradFill and a:pattFill, written back in
 * DrawingML, and drawn as SVG paint servers.
 */
import { A_NS, kids } from './xml';

export interface GradientFill {
  kind: 'gradient';
  /** Colours #RRGGBB at positions 0 to 1, first to last. */
  stops: { pos: number; color: string }[];
  /** Direction in degrees clockwise from left to right (linear gradients). */
  angle: number;
  /** Colour runs outward from the middle instead of along a line. */
  radial: boolean;
}

export interface PatternFill {
  kind: 'pattern';
  /** DrawingML preset name (a:pattFill prst). */
  preset: string;
  fg: string;
  bg: string;
}

export type FillStyle = GradientFill | PatternFill;


const ANGLE_UNIT = 60000;
const POS_UNIT = 100000;
const BAYER = [0, 10, 2, 8, 5, 15, 7, 13, 1, 11, 3, 9, 4, 14, 6, 12];

const hex = (c: string) => c.replace('#', '').toUpperCase();

export function readFillStyle(
  fill: Element | undefined,
  colorOf: (el: Element | undefined) => string | null
): FillStyle | null {
  if (!fill) return null;
  if (fill.localName === 'pattFill') {
    const slot = (name: string) => kids(fill).find(c => c.localName === name);
    return {
      kind: 'pattern',
      preset: fill.getAttribute('prst') ?? 'pct50',
      fg: colorOf(slot('fgClr')) ?? '#000000',
      bg: colorOf(slot('bgClr')) ?? '#ffffff',
    };
  }
  if (fill.localName !== 'gradFill') return null;
  const list = kids(fill).find(c => c.localName === 'gsLst');
  const stops = kids(list)
    .filter(c => c.localName === 'gs')
    .map(gs => ({
      pos: Math.min(1, Math.max(0, +(gs.getAttribute('pos') ?? 0) / POS_UNIT)),
      color: colorOf(gs) ?? '#000000',
    }))
    .sort((a, b) => a.pos - b.pos);
  if (stops.length < 2) return null;
  const lin = kids(fill).find(c => c.localName === 'lin');
  return {
    kind: 'gradient',
    stops,
    angle: Math.round(+(lin?.getAttribute('ang') ?? 0) / ANGLE_UNIT) % 360,
    radial: kids(fill).some(c => c.localName === 'path'),
  };
}

function colour(doc: Document, rgb: string): Element {
  const e = doc.createElementNS(A_NS, 'a:srgbClr');
  e.setAttribute('val', hex(rgb));
  return e;
}

export function fillStyleElement(doc: Document, style: FillStyle): Element {
  if (style.kind === 'pattern') {
    const patt = doc.createElementNS(A_NS, 'a:pattFill');
    patt.setAttribute('prst', style.preset);
    const fg = doc.createElementNS(A_NS, 'a:fgClr');
    fg.appendChild(colour(doc, style.fg));
    const bg = doc.createElementNS(A_NS, 'a:bgClr');
    bg.appendChild(colour(doc, style.bg));
    patt.append(fg, bg);
    return patt;
  }
  const grad = doc.createElementNS(A_NS, 'a:gradFill');
  grad.setAttribute('rotWithShape', '1');
  const list = doc.createElementNS(A_NS, 'a:gsLst');
  for (const s of style.stops) {
    const gs = doc.createElementNS(A_NS, 'a:gs');
    gs.setAttribute('pos', String(Math.round(s.pos * POS_UNIT)));
    gs.appendChild(colour(doc, s.color));
    list.appendChild(gs);
  }
  grad.appendChild(list);
  if (style.radial) {
    const path = doc.createElementNS(A_NS, 'a:path');
    path.setAttribute('path', 'circle');
    const rect = doc.createElementNS(A_NS, 'a:fillToRect');
    for (const side of ['l', 't', 'r', 'b']) rect.setAttribute(side, '50000');
    path.appendChild(rect);
    grad.appendChild(path);
  } else {
    const lin = doc.createElementNS(A_NS, 'a:lin');
    lin.setAttribute('ang', String(Math.round(style.angle * ANGLE_UNIT)));
    lin.setAttribute('scaled', '0');
    grad.appendChild(lin);
  }
  return grad;
}

const n = (v: number) => String(Math.round(v * 1000) / 1000);

/** The two-colour gradient the dialog edits, from the first and last stop. */
export function simpleGradient(angle: number, from: string, to: string, radial: boolean): GradientFill {
  return {
    kind: 'gradient',
    stops: [
      { pos: 0, color: from },
      { pos: 1, color: to },
    ],
    angle,
    radial,
  };
}

function stopsSvg(g: GradientFill): string {
  return g.stops
    .map(s => `<stop offset="${n(s.pos)}" stop-color="${s.color}"/>`)
    .join('');
}

function tileOf(preset: string, fg: string): { size: number; ink: string } {
  const line = /^(dk|wd)/.test(preset) ? 2.4 : 1.2;
  const stroke = `stroke="${fg}" stroke-width="${line}" fill="none"`;
  const pct = /^pct(\d+)$/.exec(preset);
  if (pct) {
    const cells = Math.max(1, Math.round((+pct[1] / 100) * 16));
    const ink = BAYER.slice(0, cells)
      .map(i => `<rect x="${i % 4}" y="${Math.floor(i / 4)}" width="1" height="1" fill="${fg}"/>`)
      .join('');
    return { size: 4, ink };
  }
  if (/Check$/.test(preset))
    return { size: 4, ink: `<rect x="0" y="0" width="2" height="2" fill="${fg}"/><rect x="2" y="2" width="2" height="2" fill="${fg}"/>` };
  if (preset === 'dotGrid')
    return { size: 4, ink: `<rect x="0" y="0" width="1" height="1" fill="${fg}"/>` };
  const up = `<path d="M0 8L8 0M-2 2L2 -2M6 10L10 6" ${stroke}/>`;
  const down = `<path d="M0 0L8 8M-2 6L2 10M6 -2L10 2" ${stroke}/>`;
  const horz = `<path d="M0 ${line / 2}H8" ${stroke}/>`;
  const vert = `<path d="M${line / 2} 0V8" ${stroke}/>`;
  const small = /^sm/.test(preset) ? 4 : 8;
  if (/Grid$/.test(preset) || preset === 'cross')
    return {
      size: preset === 'cross' ? 8 : small,
      ink: `<path d="M0 ${line / 2}H${small} M${line / 2} 0V${small}" ${stroke}/>`,
    };
  if (/diagCross/i.test(preset)) return { size: 8, ink: up + down };
  if (/UpDiag/.test(preset)) return { size: 8, ink: up };
  if (/DnDiag/.test(preset)) return { size: 8, ink: down };
  if (/Vert/i.test(preset)) return { size: 8, ink: vert };
  if (/Horz/i.test(preset)) return { size: 8, ink: horz };
  return { size: 4, ink: `<rect x="0" y="0" width="2" height="2" fill="${fg}"/>` };
}

/** The SVG paint server for a gradient or pattern, to put in defs and reference as url(#id). */
export function fillStyleDefs(style: FillStyle, id: string): string {
  if (style.kind === 'gradient') {
    if (style.radial)
      return `<radialGradient id="${id}" cx="0.5" cy="0.5" r="0.5">${stopsSvg(style)}</radialGradient>`;
    const rad = (style.angle * Math.PI) / 180;
    const dx = Math.cos(rad) / 2;
    const dy = Math.sin(rad) / 2;
    return `<linearGradient id="${id}" x1="${n(0.5 - dx)}" y1="${n(0.5 - dy)}" x2="${n(0.5 + dx)}" y2="${n(0.5 + dy)}">${stopsSvg(style)}</linearGradient>`;
  }
  const tile = tileOf(style.preset, style.fg);
  const size = tile.size;
  return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${size}" height="${size}"><rect width="${size}" height="${size}" fill="${style.bg}"/>${tile.ink}</pattern>`;
}
