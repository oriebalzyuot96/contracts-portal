import type { StyledSpan } from '@contract-core/pdf-library/models/content-styled-span.model';
import type { SfntFont } from '@contract-core/pdf-library/fonts/truetype/sfnt';
import type { PageTextItem } from '../pdf-editor/models/text-edit-page-text-item.model';
import { officeFace } from '../word/engine/pdf-text-export/font-map';
import type { FontFace } from '../word/engine/pdf-text-export/pdf-text-export.enum';
import type { FontLoader } from '../word/engine/pdf-text-export/pdf-text-export.types';

/** A glyph the font names as one letter and whose advance says it is a ligature. */
export interface MisnamedGlyph {
  /** The middle of the glyph, in view space. */
  readonly x: number;
  readonly y: number;
  /** The letter the font gives it. */
  readonly from: string;
  /** The letters it stands for. */
  readonly to: string;
}

const LIGATURES = ['ti', 'tt', 'ft', 'fi', 'fl', 'ff', 'ffi', 'ffl', 'tf', 'fj', 'Th'] as const;

/**
 * Two advances this close, in font sizes, are the same glyph's. A PDF rounds its widths to a
 * thousandth of the font size, so a glyph lies up to 0.0005 from its twin's.
 */
const SAME_ADVANCE = 0.002;
/** An advance this far from the twin's for the letter the font names cannot be that letter. */
const OTHER_GLYPH = 0.01;
/** A font is trusted to share its twin's widths once this many of its letters were seen and this share of them agree. */
const MIN_LETTERS = 8;
const MIN_AGREEMENT = 0.9;

/** `fontLook` drops style words from a family, "Roman" among them. */
const FAMILY_ALIASES: Readonly<Record<string, string>> = { 'times new': 'times new roman' };

interface TwinWidths {
  advanceOf(letter: string): number | undefined;
  /** The advance of each ligature as the twin sets it: its ligature glyph's when it has one, else its letters' sum. */
  readonly ligatures: readonly { readonly text: string; readonly advance: number }[];
}

function faceOf(span: StyledSpan): FontFace | null {
  const family = span.look.family.trim().toLowerCase();
  return officeFace(FAMILY_ALIASES[family] ?? family, span.look.bold, span.look.italic);
}

async function twinWidths(bytes: Uint8Array): Promise<TwinWidths> {
  const { parseFont } = await import('@contract-core/pdf-library/fonts/truetype/sfnt');
  const { Shaper } = await import('@contract-core/pdf-library/fonts/truetype/shaper');
  const font: SfntFont = parseFont(bytes);
  const shaper = new Shaper(font);
  const em = font.head.unitsPerEm;
  const known = new Map<string, number | undefined>();
  return {
    advanceOf(letter) {
      if (!known.has(letter)) {
        const gid = font.glyphForCodePoint(letter.codePointAt(0) ?? 0);
        known.set(letter, gid ? font.advance(gid) / em : undefined);
      }
      return known.get(letter);
    },
    ligatures: LIGATURES.map(text => ({
      text,
      advance: shaper.shape(text, { kerning: false, ligatures: true }).advance / em,
    })),
  };
}

/** Whether the letters seen in a font are as wide as the twin's: a font that only shares the twin's name is left alone. */
function sharesWidths(spans: readonly StyledSpan[], twin: TwinWidths): boolean {
  const seen = new Set<string>();
  let agree = 0;
  for (const span of spans) {
    const letters = [...(span.advances?.text ?? '')];
    letters.forEach((letter, at) => {
      const advance = span.advances?.advance[at] ?? 0;
      const key = `${letter}${advance.toFixed(4)}`;
      const expected = twin.advanceOf(letter);
      if (expected === undefined || seen.has(key)) return;
      seen.add(key);
      if (Math.abs(advance - expected) <= SAME_ADVANCE) agree++;
    });
  }
  return seen.size >= MIN_LETTERS && agree >= seen.size * MIN_AGREEMENT;
}

function misnamedIn(span: StyledSpan, twin: TwinWidths): MisnamedGlyph[] {
  const found: MisnamedGlyph[] = [];
  const advances = span.advances;
  if (!advances) return found;
  [...advances.text].forEach((letter, at) => {
    const advance = advances.advance[at];
    const expected = twin.advanceOf(letter);
    if (expected === undefined || Math.abs(advance - expected) <= OTHER_GLYPH) return;
    const fits = twin.ligatures.filter(ligature => Math.abs(advance - ligature.advance) <= SAME_ADVANCE);
    // Two ligatures of one advance ("fi" and "fl" in Carlito) cannot be told apart by width.
    if (fits.length !== 1) return;
    found.push({
      x: advances.x[at],
      y: span.box.y + span.box.height / 2,
      from: letter,
      to: fits[0].text,
    });
  });
  return found;
}

/**
 * The ligature glyphs each page's fonts name as a single wrong letter ("acNve" for "active"), told
 * by width alone: the glyph's advance is not the named letter's in the font's metric twin, and is
 * one ligature's. Only fonts with a bundled twin whose other letters match it are judged. The twins
 * are loaded once for the whole document; when one cannot be loaded its font is left as it reads.
 */
export async function misnamedLigatures(pages: readonly (readonly StyledSpan[] | undefined)[], load?: FontLoader): Promise<MisnamedGlyph[][]> {
  const byFace = new Map<FontFace, StyledSpan[]>();
  for (const spans of pages)
    for (const span of spans ?? []) {
      const face = span.advances ? faceOf(span) : null;
      if (!face) continue;
      const list = byFace.get(face);
      if (list) list.push(span);
      else byFace.set(face, [span]);
    }
  const none = pages.map(() => [] as MisnamedGlyph[]);
  if (!byFace.size) return none;
  const twins = new Map<FontFace, TwinWidths>();
  try {
    const loader = load ?? (await import('../word/engine/pdf-text-export/font-set')).fetchFace;
    await Promise.all(
      [...byFace].map(async ([face, spans]) => {
        try {
          const twin = await twinWidths(await loader(face));
          if (sharesWidths(spans, twin)) twins.set(face, twin);
        } catch {
          twins.delete(face);
        }
      })
    );
  } catch {
    return none;
  }
  if (!twins.size) return none;
  return pages.map(spans =>
    (spans ?? []).flatMap(span => {
      const face = span.advances ? faceOf(span) : null;
      const twin = face ? twins.get(face) : undefined;
      return twin ? misnamedIn(span, twin) : [];
    })
  );
}

/** Where in the text the occurrence of `wanted` closest to `index` starts, or -1. */
function occurrenceNear(text: string, wanted: string, index: number): number {
  let best = -1;
  for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) if (best < 0 || Math.abs(at - index) < Math.abs(best - index)) best = at;
  return best;
}

/** The items with each misnamed glyph under them spelled as its ligature's letters. */
export function withLigaturesSpelled(items: readonly PageTextItem[], glyphs: readonly MisnamedGlyph[]): PageTextItem[] {
  if (!glyphs.length) return items as PageTextItem[];
  return items.map(item => {
    const under = glyphs
      .filter(g => g.x >= item.x && g.x <= item.x + item.width && g.y >= item.y - 1 && g.y <= item.y + item.height + 1)
      // From the right, so a letter that became two does not move the ones still to be found.
      .sort((a, b) => b.x - a.x);
    let text = item.text;
    for (const glyph of under) {
      const share = (glyph.x - item.x) / Math.max(item.width, 1);
      const at = occurrenceNear(text, glyph.from, (item.dir === 'rtl' ? 1 - share : share) * text.length);
      if (at >= 0) text = text.slice(0, at) + glyph.to + text.slice(at + glyph.from.length);
    }
    return text === item.text ? item : { ...item, text };
  });
}
