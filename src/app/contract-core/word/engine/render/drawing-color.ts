/** DrawingML colours, fills and lines (ECMA-376 Part 1, 20.1.2.3 and 20.1.8), resolved against the theme. */
export const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';

export interface Theme {
  colors: Record<string, string>;
  minorFont: string;
  majorFont: string;
  /** Line widths of the theme's line style list, in EMU. */
  lines: number[];
}

export interface Paint {
  color: string;
  alpha: number;
}

const OFFICE: Record<string, string> = {
  dk1: '000000', lt1: 'FFFFFF', dk2: '44546A', lt2: 'E7E6E6', accent1: '4472C4', accent2: 'ED7D31', accent3: 'A5A5A5',
  accent4: 'FFC000', accent5: '5B9BD5', accent6: '70AD47', hlink: '0563C1', folHlink: '954F72',
};
const ALIASES: Record<string, string> = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };
const PRESET: Record<string, string> = {
  black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080',
  grey: '808080', orange: 'FFA500', lightGray: 'D3D3D3', darkGray: 'A9A9A9', navy: '000080', purple: '800080',
};

export const kids = (el: Element | null | undefined): Element[] => (el ? Array.from(el.children) : []);
export const kid = (el: Element | null | undefined, name: string): Element | null => kids(el).find((c) => c.localName === name) ?? null;

export function readTheme(doc: Document | null): Theme {
  // Keys are element names from the file, so the map has no prototype to pollute.
  const colors: Record<string, string> = Object.assign(Object.create(null), OFFICE);
  const root = doc?.documentElement;
  const scheme = root?.getElementsByTagNameNS(A, 'clrScheme')[0];
  for (const c of kids(scheme)) {
    const v = kid(c, 'srgbClr')?.getAttribute('val') ?? kid(c, 'sysClr')?.getAttribute('lastClr');
    if (v) colors[c.localName] = v;
  }
  const font = (name: string) => root?.getElementsByTagNameNS(A, name)[0]?.getElementsByTagNameNS(A, 'latin')[0]?.getAttribute('typeface') ?? '';
  const lst = root?.getElementsByTagNameNS(A, 'lnStyleLst')[0];
  return {
    colors,
    minorFont: font('minorFont') || 'Calibri',
    majorFont: font('majorFont') || 'Calibri Light',
    lines: kids(lst).map((l) => +(l.getAttribute('w') ?? 9525)),
  };
}

function toHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function fromHsl(h: number, s: number, l: number): [number, number, number] {
  if (!s) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    t = (t + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const hex = (v: number) => Math.round(clamp(v) * 255).toString(16).padStart(2, '0');

/** Resolves a colour element (srgbClr, schemeClr, …) with its transforms. */
export function resolveColor(el: Element | null, theme: Theme, placeholder: Paint | null = null): Paint | null {
  if (!el) return null;
  let base: string | null = null;
  let alpha = 1;
  const val = el.getAttribute('val') ?? '';
  switch (el.localName) {
    case 'srgbClr':
      base = val;
      break;
    case 'schemeClr':
      if (val === 'phClr' && placeholder) {
        base = placeholder.color.slice(1);
        alpha = placeholder.alpha;
      } else base = theme.colors[Object.hasOwn(ALIASES, val) ? ALIASES[val] : val] ?? null;
      break;
    case 'sysClr':
      base = el.getAttribute('lastClr') ?? (val === 'window' ? 'FFFFFF' : '000000');
      break;
    case 'prstClr':
      base = PRESET[val] ?? '000000';
      break;
    case 'scrgbClr':
      base = ['r', 'g', 'b'].map((k) => hex(+(el.getAttribute(k) ?? 0) / 100000)).join('');
      break;
    default:
      return null;
  }
  if (!base || !/^[0-9a-fA-F]{6}$/.test(base)) return null;
  let [r, g, b] = [0, 2, 4].map((i) => parseInt(base!.slice(i, i + 2), 16) / 255);
  for (const t of kids(el)) {
    const n = +(t.getAttribute('val') ?? 0) / 100000;
    switch (t.localName) {
      case 'alpha':
        alpha *= n;
        break;
      case 'tint':
        [r, g, b] = [r, g, b].map((c) => c + (1 - c) * (1 - n));
        break;
      case 'shade':
        [r, g, b] = [r, g, b].map((c) => c * n);
        break;
      case 'lumMod':
      case 'lumOff':
      case 'satMod': {
        let [h, s, l] = toHsl(r, g, b);
        if (t.localName === 'lumMod') l = clamp(l * n);
        else if (t.localName === 'lumOff') l = clamp(l + n);
        else s = clamp(s * n);
        [r, g, b] = fromHsl(h, s, l);
        break;
      }
      case 'inv':
        [r, g, b] = [1 - r, 1 - g, 1 - b];
        break;
      default:
        break;
    }
  }
  return { color: `#${hex(r)}${hex(g)}${hex(b)}`, alpha };
}

const COLOR_NAMES = ['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr'];
export const colorChild = (el: Element | null | undefined) => kids(el).find((c) => COLOR_NAMES.includes(c.localName)) ?? null;

/**
 * The fill of a shape-properties element: undefined when it says nothing, null for noFill.
 * Gradients use their middle stop; pattern fills their foreground.
 */
export function fillOf(spPr: Element | null | undefined, theme: Theme, ph: Paint | null = null): Paint | null | undefined {
  for (const c of kids(spPr)) {
    if (c.localName === 'noFill') return null;
    if (c.localName === 'solidFill') return resolveColor(colorChild(c), theme, ph);
    if (c.localName === 'gradFill') {
      const stops = kids(kid(c, 'gsLst'));
      const mid = stops[Math.floor(stops.length / 2)] ?? stops[0];
      return resolveColor(colorChild(mid), theme, ph);
    }
    if (c.localName === 'pattFill') return resolveColor(colorChild(kid(c, 'fgClr')), theme, ph);
  }
  return undefined;
}

export interface Stroke {
  /** undefined when the line names no fill (the default colour applies), null for noFill. */
  paint: Paint | null | undefined;
  /** Width in EMU. */
  width: number;
  dash: string | null;
}

/** The a:ln of shape properties: undefined when absent. */
export function lineOf(spPr: Element | null | undefined, theme: Theme, ph: Paint | null = null): Stroke | undefined {
  const ln = kid(spPr, 'ln');
  if (!ln) return undefined;
  const fill = fillOf(ln, theme, ph);
  const w = ln.getAttribute('w');
  return { paint: fill, width: w ? +w : 9525, dash: kid(ln, 'prstDash')?.getAttribute('val') ?? null };
}

export const fillAttr = (p: Paint | null | undefined, name = 'fill') =>
  p ? `${name}="${p.color}"${p.alpha < 1 ? ` ${name}-opacity="${p.alpha.toFixed(3)}"` : ''}` : `${name}="none"`;

export const escapeXml = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
