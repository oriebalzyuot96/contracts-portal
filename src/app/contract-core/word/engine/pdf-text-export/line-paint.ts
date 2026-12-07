/**
 * One laid-out line as content operators in the line's own coordinates (its top left corner at
 * the origin, y downwards): highlights, text runs in visual order, underline and strikethrough,
 * tab leaders, and inline pictures, split into the parts the tags need (list label, text,
 * figures) plus the link areas.
 */
import { formatNumber, PdfHexString } from '@contract-core/pdf-library';
import type { TrueTypeFont } from '@contract-core/pdf-library/fonts/truetype';
import type { Line, Seg } from '../layout';
import type { Paragraph } from '../model';
import { hexColor } from './colors';
import { metricsOf, primaryFamily } from './font-map';
import { FontSet } from './font-set';
import { fillColor, strokeColor, textRunOps } from './glyphs';
import { type Languages, sameLanguage } from './language';
import { isTextual, lineItems, segText } from './line-items';
import { boxMatrix, cm } from './matrix';
import type { LineItem, LinkSpan } from './pdf-text-export.types';
import { imageOps, placeholderBoxOps } from './pictures';
import {
  SYMBOL_EXPORT_FAMILY,
  symbolFontFullyMapped,
  translateSymbolFontText,
} from './symbol-font-translate';
import { isVectorSymbolText, vectorSymbolOps } from './symbols';

const n = (v: number) => formatNumber(Math.round(v * 1000) / 1000);
const PX_PER_PT = 96 / 72;
/** Share of the font size Word's superscript and subscript shrink text to (fontFor applies it). */
const SCRIPT_SHRINK = 0.65;
const UNDERLINE_OFFSET = 0.11;
const STRIKE_OFFSET = 0.28;
const RULE_THICKNESS = 0.07;

export interface LineFigure {
  ops: string;
  alt: string;
  decorative: boolean;
}

export interface LinkArea {
  span: LinkSpan;
  x: number;
  width: number;
}

export interface LinePaint {
  label: string[];
  text: string[];
  figures: LineFigure[];
  links: LinkArea[];
  /** Logical text drawn, for the element's language. */
  plain: string;
}

export interface LinePainter {
  fonts: FontSet;
  font(font: TrueTypeFont): string;
  image(src: string): string | null;
  langs: Languages | null;
}

const sizePx = (seg: Seg) => seg.font.sizePt * PX_PER_PT;

/** Text the page shows for a piece: upper case for caps and small caps, a hyphen where the line breaks after it. */
function drawnText(item: LineItem): string {
  let text = item.text;
  const st = item.seg.style;
  if (st.caps || st.smallCaps) text = text.toUpperCase();
  if (item.seg.kind === 'text' && item.seg.hyphen && item.to === item.seg.text.length) text += '-';
  return text;
}

function exportText(seg: Seg): { family: string; text: string } {
  const raw = segText(seg);
  const family = primaryFamily(seg.font.family);
  if (!FontSet.isPictureFont(family)) return { family, text: raw };
  const text = translateSymbolFontText(family, raw);
  if (symbolFontFullyMapped(family, raw) || isVectorSymbolText(text)) {
    return { family: SYMBOL_EXPORT_FAMILY, text };
  }
  return { family, text: raw };
}

/** Characters of the line no bundled face can draw, by document font. */
export function lineMissing(line: Line, fonts: FontSet): { family: string; chars: string[] }[] {
  const out: { family: string; chars: string[] }[] = [];
  for (const seg of line.segs) {
    const raw = segText(seg);
    if (!raw.trim() || seg.xe || isVectorSymbolText(raw)) continue;
    const { family, text } = exportText(seg);
    if (isVectorSymbolText(text)) continue;
    const missing = fonts.pick(family, seg.font.bold, text, false, seg.font.italic).missing;
    if (missing.length) out.push({ family: primaryFamily(seg.font.family), chars: missing });
  }
  return out;
}

/**
 * The baseline from the line's top, as CSS places it: each span centres its font's content box in
 * the line height, the tallest above the baseline wins, and an inline picture sits on it.
 */
export function baselineOf(line: Line): number {
  let base = 0;
  for (const seg of line.segs) {
    if (seg.kind === 'image') base = Math.max(base, seg.height ?? 0);
    else if (isTextual(seg) && !seg.style.vertAlign?.endsWith('script')) {
      const m = metricsOf(primaryFamily(seg.font.family));
      base = Math.max(base, line.height / 2 + ((m.ascent - m.descent) * sizePx(seg)) / 2);
    }
  }
  return base || line.height * 0.8;
}

function scriptShift(seg: Seg): number {
  const parent = sizePx(seg) / SCRIPT_SHRINK;
  if (seg.style.vertAlign === 'superscript') return -parent / 3;
  if (seg.style.vertAlign === 'subscript') return parent / 5;
  return 0;
}

const rect = (x: number, y: number, w: number, h: number, color: string) =>
  `${fillColor(color)} ${n(x)} ${n(y)} ${n(w)} ${n(h)} re f`;

function decorations(item: LineItem, baseline: number, color: string): string[] {
  const seg = item.seg;
  const st = seg.style;
  const size = sizePx(seg);
  const t = Math.max(1, size * RULE_THICKNESS);
  const out: string[] = [];
  const blankWords = st.underline === 'words' && !item.text.trim();
  const under = (st.underline && st.underline !== 'none' && !blankWords) || seg.rev?.type === 'ins';
  if (under) {
    const c = hexColor(st.underlineColor) ?? color;
    const y = baseline + size * UNDERLINE_OFFSET;
    const heavy = st.underline === 'thick' || !!st.underline?.endsWith('Heavy');
    out.push(rect(item.x, y, item.width, heavy ? t * 2 : t, c));
    if (st.underline === 'double') out.push(rect(item.x, y + t * 2, item.width, t, c));
  }
  if (st.strike || st.dstrike || seg.rev?.type === 'del') {
    const y = baseline - size * STRIKE_OFFSET;
    out.push(rect(item.x, y, item.width, t, color));
    if (st.dstrike) out.push(rect(item.x, y - t * 2, item.width, t, color));
  }
  return out;
}

function leader(item: LineItem, baseline: number, color: string): string | null {
  const kind = item.seg.leader;
  if (!kind || kind === 'none' || item.width <= 0) return null;
  const dash = kind === 'dot' ? '[1 2] 0 d' : kind === 'hyphen' ? '[3 2] 0 d' : '[] 0 d';
  const w = kind === 'heavy' ? 2 : 1;
  const y = baseline - w / 2;
  return `q ${strokeColor(color)} ${w} w ${dash} ${n(item.x)} ${n(y)} m ${n(item.x + item.width)} ${n(y)} l S Q`;
}

function marked(ops: string, lang: string | null, actualText: string | null): string {
  if (!lang && actualText === null) return ops;
  const props = [
    lang ? `/Lang ${PdfHexString.fromText(lang).toString()}` : '',
    actualText !== null ? `/ActualText ${PdfHexString.fromText(actualText).toString()}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return `/Span <<${props}>> BDC ${ops} EMC`;
}

export function paintLine(
  painter: LinePainter,
  para: Paragraph,
  line: Line,
  links: readonly LinkSpan[],
  leafLang: string | null
): LinePaint {
  const { fonts } = painter;
  const measure = (seg: Seg, from: number, to: number) => {
    const text = segText(seg).slice(from, to);
    const family = primaryFamily(seg.font.family);
    return fonts
      .pick(family, seg.font.bold, text, false, seg.font.italic)
      .font.widthOfTextAtSize(text, 1);
  };
  const { items } = lineItems(line, measure);
  const baseline = baselineOf(line);
  const out: LinePaint = { label: [], text: [], figures: [], links: [], plain: '' };
  // Pieces are placed visually but drawn in reading order, so readers that string text together in
  // content order (pdf.js, copy and paste) get each line as it was typed.
  const reading = [...items].sort((a, b) => a.segIndex - b.segIndex || a.from - b.from);
  for (const item of reading) {
    const seg = item.seg;
    if (seg.xe) continue;
    const color = seg.rev?.color ?? hexColor(seg.style.color) ?? '#000000';
    const base = baseline + scriptShift(seg);
    const target = seg.kind === 'label' ? out.label : out.text;
    if (seg.kind === 'image') {
      if (seg.src && !seg.shape) out.figures.push(inlineFigure(painter, item, baseline));
      continue;
    }
    if (seg.kind === 'tab') {
      const rule = leader(item, baseline, color);
      if (rule) target.push(rule);
      continue;
    }
    let text = drawnText(item);
    if (!text) continue;
    out.plain += item.text;
    const background = hexColor(seg.style.background);
    const size = sizePx(seg);
    if (background) {
      const m = metricsOf(primaryFamily(seg.font.family));
      target.push(
        rect(item.x, base - m.ascent * size, item.width, (m.ascent + m.descent) * size, background)
      );
    }
    let family = primaryFamily(seg.font.family);
    if (FontSet.isPictureFont(family)) {
      const translated = translateSymbolFontText(family, text);
      if (symbolFontFullyMapped(family, text) || isVectorSymbolText(translated)) {
        text = translated;
        family = SYMBOL_EXPORT_FAMILY;
      }
    }
    if (isVectorSymbolText(text)) {
      const ops = vectorSymbolOps(text, item.x, base, item.width, size, color);
      target.push(marked(ops, null, item.text));
    } else if (text.trim()) {
      const pick = fonts.pick(family, seg.font.bold, text, true, seg.font.italic);
      const kashida = seg.kashida
        ?.filter(([k]) => k > item.from && k <= item.to)
        .map(([k, c]) => [k - item.from, c] as const);
      const { ops } = textRunOps({
        font: pick.font,
        resource: painter.font(pick.font),
        text,
        rtl: item.rtl,
        size,
        x: item.x,
        baseline: base,
        width: item.width,
        letterSpacing: seg.style.letterSpacing || line.letterSpacing,
        wordSpacing: line.wordSpacing,
        italic: seg.font.italic && !pick.slanted,
        color,
        kashida,
      });
      const lang = painter.langs?.textLang(para, seg.start + item.from, item.text) ?? null;
      const ownLang = lang && leafLang && !sameLanguage(lang, leafLang) ? lang : null;
      const shaped = item.rtl || !!kashida?.length || text !== item.text;
      target.push(marked(ops, ownLang, shaped ? item.text : null));
    }
    target.push(...decorations(item, base, color));
    for (const span of links) {
      const from = Math.max(span.start, seg.start + item.from);
      const to = Math.min(span.end, seg.start + item.to);
      if (to <= from || item.to === item.from) continue;
      const share = item.width / (item.to - item.from);
      const offset = item.rtl ? seg.start + item.to - to : from - seg.start - item.from;
      out.links.push({ span, x: item.x + offset * share, width: (to - from) * share });
    }
  }
  return out;
}

function inlineFigure(painter: LinePainter, item: LineItem, baseline: number): LineFigure {
  const seg = item.seg;
  const obj = seg.obj;
  const h = seg.height ?? item.width;
  const resource = painter.image(seg.src!);
  const decorative = !!obj?.run.getElementsByTagNameNS('*', 'decorative').length;
  const alt = obj?.alt ?? '';
  if (!resource) {
    const top = baseline - h;
    const w = obj?.widthPx ?? item.width;
    const ih = obj?.heightPx ?? h;
    const x = item.x + (item.width - w) / 2;
    return {
      ops: placeholderBoxOps(x, top + (h - ih) / 2, w, ih),
      alt: alt || 'image unavailable',
      decorative,
    };
  }
  const iw = obj?.widthPx ?? item.width;
  const ih = obj?.heightPx ?? h;
  const top = baseline - h;
  const m = boxMatrix(item.x + (item.width - iw) / 2, top + (h - ih) / 2, iw, ih, obj?.xf ?? null);
  return { ops: `q ${cm(m)} ${imageOps(resource, iw, ih, obj?.crop)} Q`, alt, decorative };
}
