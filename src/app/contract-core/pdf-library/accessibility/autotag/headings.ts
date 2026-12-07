/**
 * Headings from font size and weight: the body size is the size most text is set in; a short
 * block clearly larger than it, or short and bold when body text is not, may be a heading. The
 * heading styles found (size, then bold before regular) give the levels H1 to H6, and levels are
 * then kept from skipping (an H3 straight after an H1 becomes an H2).
 */
import type { TextBlock } from '../../types/content-text.types';
import type { HeadingStyle } from '../../types/accessibility-analysis.types';

const LARGER = 1.15;
const MAX_HEADING_LINES = 3;
const MAX_HEADING_CHARS = 200;
const MAX_BOLD_HEADING_CHARS = 120;

export const roundSize = (size: number) => Math.round(size * 2) / 2;

/** Body size and whether body text is bold, from (size, characters, bold characters) samples. */
export class BodyStyle {
  readonly #chars = new Map<number, number>();
  #bold = 0;
  #total = 0;

  add(size: number, chars: number, bold: number): void {
    const key = roundSize(size);
    this.#chars.set(key, (this.#chars.get(key) ?? 0) + chars);
    this.#bold += bold;
    this.#total += chars;
  }

  get size(): number {
    let best = 0;
    let count = -1;
    for (const [size, chars] of this.#chars)
      if (chars > count || (chars === count && size < best)) [best, count] = [size, chars];
    return best || 10;
  }

  get bold(): boolean {
    return this.#total > 0 && this.#bold / this.#total > 0.5;
  }
}

export const styleKey = (style: HeadingStyle) => `${roundSize(style.size)}|${style.bold ? 1 : 0}`;

/** The heading style of a block, or null when it does not look like a heading. */
export function headingStyle(block: TextBlock, body: BodyStyle): HeadingStyle | null {
  const text = block.text.trim();
  if (!text || block.lines.length > MAX_HEADING_LINES || text.length > MAX_HEADING_CHARS)
    return null;
  if (!/\p{L}/u.test(text)) return null;
  const size = block.fontSize.median;
  const bold = block.fontWeight.boldRatio >= 0.8;
  if (size >= LARGER * body.size) return { size, bold };
  if (
    bold &&
    !body.bold &&
    size >= 0.95 * body.size &&
    block.lines.length <= 2 &&
    text.length <= MAX_BOLD_HEADING_CHARS
  )
    return { size, bold };
  return null;
}

/** Level (1 to 6) of each heading style: larger first, bold before regular at one size. */
export function headingLevels(
  styles: Iterable<HeadingStyle>,
  title?: HeadingStyle
): Map<string, number> {
  const unique = new Map<string, HeadingStyle>();
  for (const style of styles)
    unique.set(styleKey(style), { size: roundSize(style.size), bold: style.bold });
  const ordered = [...unique.entries()].sort(
    (a, b) => b[1].size - a[1].size || Number(b[1].bold) - Number(a[1].bold)
  );
  const titleKey = title ? styleKey(title) : undefined;
  if (titleKey && unique.has(titleKey)) {
    const at = ordered.findIndex(([key]) => key === titleKey);
    ordered.unshift(...ordered.splice(at, 1));
  }
  return new Map(ordered.map(([key], i) => [key, Math.min(6, i + 1)]));
}

/** Levels in document order kept from skipping: the first is 1, each at most one deeper than the last. */
export function withoutSkips(levels: readonly number[]): number[] {
  const out: number[] = [];
  let previous = 0;
  for (const level of levels) {
    const next = Math.max(1, Math.min(level, previous + 1));
    out.push(next);
    previous = next;
  }
  return out;
}
