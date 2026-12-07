/**
 * The page background beyond a plain colour: a two-colour gradient or a picture (w:background with
 * a VML v:background and v:fill, 17.2.1). The colour of w:background stays the first colour and the
 * fallback; Word shows the background only with w:displayBackgroundShape in the settings.
 */
import { PATTERN_TITLES, patternById, patternByTitle, patternSvgUrl } from './page-fill-presets';
import { R_NS, attr, child, make } from './xml';

export const VML_NS = 'urn:schemas-microsoft-com:vml';
const OFFICE_NS = 'urn:schemas-microsoft-com:office:office';

export type PageFill =
  /** `stops` (RRGGBB, evenly spaced) makes a preset gradient of more than two colours; `color2` is then its last. */
  | { kind: 'gradient'; color2: string; angle: number; stops?: string[] }
  | { kind: 'picture'; relId: string; src: string; tile: boolean }
  /** One of Word's patterns: the page colour on `color2`, kept as the pattern's bitmap `relId`. */
  | { kind: 'pattern'; pattern: string; color2: string; relId: string; src: string };

const HEX = /^[0-9A-Fa-f]{6}$/;

/** The solid colour of w:background (RRGGBB), or null. */
export function readPageColor(root: Element): string | null {
  const color = attr(child(root, 'background'), 'color');
  return color && HEX.test(color) ? color.toUpperCase() : null;
}

/** The gradient or picture of the page background, or null when it is a plain colour or none. */
export function readPageFill(root: Element, media: Map<string, string | null>): PageFill | null {
  const fill = child(root, 'background')
    ?.getElementsByTagNameNS(VML_NS, 'fill')[0];
  if (!fill) return null;
  const type = fill.getAttribute('type');
  const relId = fill.getAttributeNS(R_NS, 'id');
  const src = relId ? media.get(relId) : null;
  if (relId && src && (type === 'frame' || type === 'tile')) return { kind: 'picture', relId, src, tile: type === 'tile' };
  const color2 = (fill.getAttribute('color2') ?? '').replace('#', '');
  if (type === 'pattern' && relId && src && HEX.test(color2)) {
    const preset = patternByTitle(fill.getAttributeNS(OFFICE_NS, 'title'));
    return { kind: 'pattern', pattern: preset?.id ?? '', color2: color2.toUpperCase(), relId, src };
  }
  if (type === 'gradient' && HEX.test(color2)) {
    const stops = readStops(fill.getAttribute('colors'));
    return { kind: 'gradient', color2: color2.toUpperCase(), angle: Number(fill.getAttribute('angle')) || 0, ...(stops ? { stops } : {}) };
  }
  return null;
}

/** The colours of a VML gradient's `colors` list ("0 #aabbcc;.5 #ddeeff;1 #112233"), when it has more than two. */
function readStops(colors: string | null): string[] | undefined {
  const stops = (colors ?? '').split(';').map(s => s.trim().split(/\s+/)[1]?.replace('#', '') ?? '').filter(c => HEX.test(c));
  return stops.length > 2 ? stops.map(c => c.toUpperCase()) : undefined;
}

/** Replaces the w:background of the document element, placed before the body; nothing when there is neither colour nor fill. */
export function writePageBackground(root: Element, body: Element, color: string | null, fill: PageFill | null): void {
  child(root, 'background')?.remove();
  if (!color && !fill) return;
  const bg = make('background', { color: color ?? 'FFFFFF' });
  if (fill) {
    const doc = bg.ownerDocument;
    const holder = doc.createElementNS(VML_NS, 'v:background');
    holder.setAttribute('id', '_x0000_s1025');
    const el = doc.createElementNS(VML_NS, 'v:fill');
    if (fill.kind === 'gradient') {
      el.setAttribute('type', 'gradient');
      el.setAttribute('color2', '#' + fill.color2.toLowerCase());
      el.setAttribute('angle', String(fill.angle));
      el.setAttribute('focus', '100%');
      if (fill.stops && fill.stops.length > 2) {
        const last = fill.stops.length - 1;
        el.setAttribute('colors', fill.stops.map((c, i) => `${i === last ? 1 : Math.round((i / last) * 1000) / 1000} #${c.toLowerCase()}`).join(';'));
        el.setAttribute('method', 'none');
      }
    } else if (fill.kind === 'pattern') {
      el.setAttribute('type', 'pattern');
      el.setAttributeNS(R_NS, 'r:id', fill.relId);
      el.setAttribute('color2', '#' + fill.color2.toLowerCase());
      const preset = PATTERN_TITLES.get(fill.pattern);
      if (preset) el.setAttributeNS(OFFICE_NS, 'o:title', preset);
    } else {
      el.setAttribute('type', fill.tile ? 'tile' : 'frame');
      el.setAttributeNS(R_NS, 'r:id', fill.relId);
    }
    holder.appendChild(el);
    bg.appendChild(holder);
  }
  root.insertBefore(bg, body);
}

/** The CSS background of a page for the colour and fill; '' for none. A VML angle of 0 runs left to right, turning clockwise. */
export function pageBackgroundCss(color: string | null, fill: PageFill | null): string {
  const base = color ? '#' + color : '';
  if (fill?.kind === 'gradient' && fill.stops && fill.stops.length > 2)
    return `linear-gradient(${90 + fill.angle}deg, ${fill.stops.map(c => '#' + c).join(', ')})`;
  if (fill?.kind === 'gradient')
    return `linear-gradient(${90 + fill.angle}deg, ${base || '#FFFFFF'}, #${fill.color2})`;
  if (fill?.kind === 'pattern') {
    const preset = patternById(fill.pattern);
    return preset ? `${patternSvgUrl(preset, base || '#000000', '#' + fill.color2)} repeat` : `#${fill.color2} url("${fill.src}")`;
  }
  if (fill?.kind === 'picture')
    return fill.tile ? `${base} url("${fill.src}")` : `${base} url("${fill.src}") center / 100% 100% no-repeat`;
  return base;
}
