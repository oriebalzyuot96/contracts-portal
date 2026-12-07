/** Colour maths for the colour picker: hex, RGB, HSV and HSL conversions, Word's tints and shades, and contrast. */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Hue in degrees (0 to 360), saturation and value from 0 to 1. */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

/** Hue in degrees (0 to 360), saturation and lightness from 0 to 1. */
export interface Hsl {
  h: number;
  s: number;
  l: number;
}

/** A parsed colour: RGB plus opacity from 0 to 1. */
export interface Rgba extends Rgb {
  a: number;
}

/** Which ink reads on top of a colour. */
export enum ContrastInk {
  Dark = 'dark',
  Light = 'light',
}

/** A tint (lighter) or shade (darker) of a theme colour, as Word names them: "Lighter 80%". */
export enum ShadeKind {
  Lighter = 'lighter',
  Darker = 'darker',
}

export interface ThemeShade {
  kind: ShadeKind;
  /** Whole percent, as in Word's colour names. */
  percent: number;
}

const HEX_INPUT = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const HEX_ANY = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(n) ? n : min));
}

/** True for what a person may type in the hex field: #RGB or #RRGGBB, the # optional. */
export function isHexInput(value: string): boolean {
  return HEX_INPUT.test(value.trim());
}

/** #RGB, #RRGGBB or #RRGGBBAA (the # optional) as RGB and opacity; anything else (including "auto") is null. */
export function parseColor(value: string | null | undefined): Rgba | null {
  const m = HEX_ANY.exec((value ?? '').trim());
  if (!m) return null;
  let hex = m[1];
  if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c);
  const n = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: hex.length === 8 ? Math.round((n(6) / 255) * 100) / 100 : 1 };
}

/** The colour as lower-case #rrggbb, dropping any opacity; null when it is not a hex colour. */
export function normalizeHex(value: string | null | undefined): string | null {
  const c = parseColor(value);
  return c ? rgbToHex(c) : null;
}

const byte = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0');

export function rgbToHex({ r, g, b }: Rgb): string {
  return `#${byte(r)}${byte(g)}${byte(b)}`;
}

/** #rrggbb, or #rrggbbaa when the colour is not fully opaque. */
export function rgbaToHex(c: Rgba): string {
  const a = clamp(c.a, 0, 1);
  return a >= 1 ? rgbToHex(c) : rgbToHex(c) + byte(a * 255);
}

export function hexToRgb(hex: string): Rgb {
  const c = parseColor(hex);
  return c ? { r: c.r, g: c.g, b: c.b } : { r: 0, g: 0, b: 0 };
}

export function rgbToHsv({ r, g, b }: Rgb): Hsv {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const d = max - Math.min(rn, gn, bn);
  return { h: hueOf(rn, gn, bn, max, d), s: max === 0 ? 0 : d / max, v: max };
}

export function hsvToRgb({ h, s, v }: Hsv): Rgb {
  const hh = (((h % 360) + 360) % 360) / 60;
  const sv = clamp(s, 0, 1);
  const vv = clamp(v, 0, 1);
  const c = vv * sv;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  const [r, g, b] = sector(hh, c, x);
  const m = vv - c;
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

export function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { h: hueOf(rn, gn, bn, max, d), s, l };
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const hh = (((h % 360) + 360) % 360) / 60;
  const ll = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * ll - 1)) * clamp(s, 0, 1);
  const x = c * (1 - Math.abs((hh % 2) - 1));
  const [r, g, b] = sector(hh, c, x);
  const m = ll - c / 2;
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

export function hexToHsv(hex: string): Hsv {
  return rgbToHsv(hexToRgb(hex));
}

export function hsvToHex(hsv: Hsv): string {
  return rgbToHex(hsvToRgb(hsv));
}

function hueOf(r: number, g: number, b: number, max: number, d: number): number {
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round(((h * 60 + 360) % 360) * 100) / 100;
}

function sector(hh: number, c: number, x: number): [number, number, number] {
  if (hh < 1) return [c, x, 0];
  if (hh < 2) return [x, c, 0];
  if (hh < 3) return [0, c, x];
  if (hh < 4) return [0, x, c];
  if (hh < 5) return [x, 0, c];
  return [c, 0, x];
}

/**
 * DrawingML's lumMod / lumOff (ECMA-376 20.1.2.3.20-21): the HSL lightness becomes
 * `l * mod + off`, which is how Word builds "Lighter 40%" (mod 0.6, off 0.4) and "Darker 25%" (mod 0.75).
 */
export function modulateLightness(hex: string, mod: number, off = 0): string {
  const hsl = rgbToHsl(hexToRgb(hex));
  return rgbToHex(hslToRgb({ ...hsl, l: clamp(hsl.l * mod + off, 0, 1) }));
}

export function applyShade(hex: string, shade: ThemeShade): string {
  const p = shade.percent / 100;
  return shade.kind === ShadeKind.Lighter ? modulateLightness(hex, 1 - p, p) : modulateLightness(hex, 1 - p);
}

const lighter = (...ps: number[]) => ps.map((percent) => ({ kind: ShadeKind.Lighter, percent }));
const darker = (...ps: number[]) => ps.map((percent) => ({ kind: ShadeKind.Darker, percent }));

/** The five tints and shades Word lists under a theme colour; which ones depends on how light the colour is. */
export function themeShades(hex: string): ThemeShade[] {
  const l = rgbToHsl(hexToRgb(hex)).l;
  if (l <= 0.001) return lighter(50, 35, 25, 15, 5);
  if (l >= 0.999) return darker(5, 15, 25, 35, 50);
  if (l < 0.2) return lighter(90, 75, 50, 25, 10);
  if (l > 0.8) return darker(10, 25, 50, 75, 90);
  return [...lighter(80, 60, 40), ...darker(25, 50)];
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance({ r, g, b }: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio between two colours, 1 to 21. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const BLACK: Rgb = { r: 0, g: 0, b: 0 };
const WHITE: Rgb = { r: 255, g: 255, b: 255 };

/** The ink (dark or light) with the stronger contrast on this colour, for a thumb ring or a tick drawn over it. */
export function contrastInk(hex: string): ContrastInk {
  const c = hexToRgb(hex);
  return contrastRatio(c, BLACK) >= contrastRatio(c, WHITE) ? ContrastInk.Dark : ContrastInk.Light;
}

/** A left-to-right CSS gradient through every hue, for the hue slider track. */
export function hueGradient(): string {
  const stops = [0, 60, 120, 180, 240, 300, 360].map((h) => hsvToHex({ h, s: 1, v: 1 }));
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

export function sameColor(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = parseColor(a);
  const y = parseColor(b);
  return !!x && !!y && rgbaToHex(x) === rgbaToHex(y);
}
