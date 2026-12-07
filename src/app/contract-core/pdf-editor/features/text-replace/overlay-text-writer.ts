/**
 * Writing edited text into a page as text: the old line's glyphs removed from the page content
 * (text only, nothing blacked out), and the new text drawn with an embedded TrueType font, shaped
 * so Arabic joins and reads right to left.
 */
import { formatNumber, type PdfDocument, type PdfPage, type StandardFont } from '@contract-core/pdf-library';
import { fromViewSpace } from '@contract-core/pdf-library/content';
import { redact } from '@contract-core/pdf-library/content/redact';
import { PdfHexString } from '@contract-core/pdf-library/objects';
import { wrapParagraphs } from '@contract-core/pdf-library/fonts/truetype/line-breaker';
import { TextDirection, TrueTypeFont } from '@contract-core/pdf-library/fonts/truetype';
import { TextAlign } from '../../enums/text-align.enum';
import type { PdfRect } from '../../models/geometry-pdf-rect.model';
import { OverlayTextMode } from '../../enums/text-replace-overlay-text-mode.enum';
import type { OverlayText, TextEraseReport } from '../../types/text-replace.types';
import type { OverlayFace } from '../../models/text-replace-overlay-face.model';
import type { PlacedLine } from '../../models/text-replace-placed-line.model';

/** Where the baseline of a line sits below the top of its line box, as drawn on the canvas. */
const BASELINE = 0.8;
/** How far a shown line may run past the box before it would have to wrap, in points. */
const FIT_TOLERANCE = 1;
const INVISIBLE = 3;

function userRect(page: PdfPage, rect: PdfRect): PdfRect {
  const a = fromViewSpace(page, { x: rect.x, y: rect.y });
  const b = fromViewSpace(page, { x: rect.x + rect.width, y: rect.y + rect.height });
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

/**
 * Removes the text of the page under `rect` (shown-page points) from its content streams. Returns
 * whether the area still needs covering: when no text could be removed there (the text is drawn
 * as shapes or a picture, or the content cannot be rewritten), which is counted in `report`, or
 * when pictures or drawn shapes sit under the text.
 */
export function eraseText(page: PdfPage, rect: PdfRect, report?: TextEraseReport): boolean {
  try {
    const result = redact(page, [userRect(page, rect)], {
      textOnly: true,
      fillColor: null,
      removeAnnotations: false,
      scrubMetadata: false,
    });
    if (result.glyphsRemoved > 0) return result.graphicsUnder > 0;
  } catch {
    // The content could not be rewritten; the cover keeps hiding the old text.
  }
  if (report) report.notRemoved++;
  return true;
}

/** Each font file embedded once per document. */
export class OverlayFonts {
  readonly #fonts = new Map<Uint8Array, TrueTypeFont | null>();
  readonly #doc: PdfDocument;

  constructor(doc: PdfDocument) {
    this.#doc = doc;
  }

  face(spec: OverlayText): OverlayFace | null {
    if (spec.standardFont) {
      try {
        return standardFace(this.#doc.embedStandardFont(spec.standardFont));
      } catch {
        return null;
      }
    }
    return this.get(spec.font);
  }

  get(bytes: Uint8Array): TrueTypeFont | null {
    if (!this.#fonts.has(bytes)) {
      let font: TrueTypeFont | null = null;
      try {
        font = TrueTypeFont.embed(this.#doc, bytes);
      } catch {
        font = null;
      }
      this.#fonts.set(bytes, font);
    }
    return this.#fonts.get(bytes) ?? null;
  }

  /** Subsets the fonts used into the file; call once everything is drawn. */
  finalize(): void {
    for (const font of this.#fonts.values()) font?.finalize();
  }
}
/** A standard font (WinAnsi, left to right) as an overlay face. */
export function standardFace(font: StandardFont): OverlayFace {
  return {
    ref: font.ref,
    canEncode: text => font.metrics.canEncode(text),
    wrap: (text, maxWidth, size) =>
      wrapParagraphs(
        text,
        maxWidth,
        TextDirection.Ltr,
        () => TextDirection.Ltr,
        line => font.widthOfTextAtSize(line, size)
      ),
    widthOfTextAtSize: (text, size) => font.widthOfTextAtSize(text, size),
    showText: text => `${PdfHexString.fromBytes(font.encodeText(text)).toString()} Tj`,
  };
}
/** The lines of the text where the box's canvas drawing puts them, or null when `visible` text would have to wrap. */
function placeLines(font: OverlayFace, spec: OverlayText, visible: boolean): PlacedLine[] | null {
  const inner = Math.max(spec.rect.width / 4, spec.rect.width - spec.indent);
  const origin = spec.rtl ? 0 : spec.rect.width - inner;
  const direction = spec.rtl ? TextDirection.Rtl : TextDirection.Ltr;
  const lineBox = spec.size * spec.lineHeight;
  const lines =
    visible && !spec.wrap
      ? spec.text.split('\n').map(text => ({ text, direction }))
      : font
          .wrap(spec.text, inner, spec.size, { direction })
          .flatMap(paragraph =>
            paragraph.lines.map(text => ({ text, direction: paragraph.direction }))
          );
  const placed: PlacedLine[] = [];
  for (const [index, line] of lines.entries()) {
    const width = font.widthOfTextAtSize(line.text, spec.size, { direction: line.direction });
    if (visible && !spec.wrap && width > inner + FIT_TOLERANCE) return null;
    const rtl = line.direction === TextDirection.Rtl;
    let offset: number;
    if (spec.align === TextAlign.Center) offset = (inner - width) / 2;
    else if (spec.align === TextAlign.End) offset = rtl ? 0 : inner - width;
    else offset = rtl ? inner - width : 0;
    placed.push({
      text: line.text,
      direction: line.direction,
      left: spec.rect.x + origin + offset,
      baseline: spec.rect.y + index * lineBox + (lineBox - spec.size) / 2 + spec.size * BASELINE,
    });
  }
  return placed;
}

/** The size at which the widest line of `spec` just fits its rect: the given size, or smaller when the line is wider. */
function fittedSize(font: OverlayFace, spec: OverlayText): number {
  const inner = Math.max(spec.rect.width / 4, spec.rect.width - spec.indent);
  const direction = spec.rtl ? TextDirection.Rtl : TextDirection.Ltr;
  const widest = Math.max(...spec.text.split('\n').map(text => font.widthOfTextAtSize(text, spec.size, { direction })));
  return widest > inner && widest > 0 ? spec.size * (inner / widest) : spec.size;
}

/** A point of the shown page, moved with the turn the text has (none: where it is). */
function turned(spec: OverlayText, x: number, y: number): { x: number; y: number } {
  if (!spec.turn?.degrees) return { x, y };
  const { degrees, cx, cy } = spec.turn;
  const angle = (degrees * Math.PI) / 180;
  const dx = x - cx;
  const dy = y - cy;
  return {
    x: cx + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: cy + dx * Math.sin(angle) + dy * Math.cos(angle),
  };
}

/**
 * Draws the text into the page. Shown text is drawn only when the font has every character and
 * each line fits the box without wrapping; false then means nothing was drawn and the box's
 * picture should be used. Hidden text (under the picture) is always drawn when the font has the
 * characters, so the words can be found and copied.
 */
export function writeOverlayText(page: PdfPage, font: OverlayFace, original: OverlayText): boolean {
  const visible = original.mode === OverlayTextMode.Visible;
  if (!original.text.trim() || !font.canEncode(original.text.replace(/\n/g, ''))) return false;
  const spec = visible && original.fit && !original.wrap ? { ...original, size: fittedSize(font, original) } : original;
  const lines = placeLines(font, spec, visible);
  if (!lines) return false;
  const key = page.addResource('Font', 'F', font.ref).asString();
  const { r, g, b } = spec.color;
  const ops = [
    'q',
    'BT',
    visible ? `${[r, g, b].map(formatNumber).join(' ')} rg` : `${INVISIBLE} Tr`,
    `${key} ${formatNumber(spec.size)} Tf`,
  ];
  for (const line of lines) {
    if (!line.text.trim()) continue;
    const start = fromViewSpace(page, turned(spec, line.left, line.baseline));
    const next = fromViewSpace(page, turned(spec, line.left + 1, line.baseline));
    const dx = next.x - start.x;
    const dy = next.y - start.y;
    ops.push(
      `${[dx, dy, -dy, dx, start.x, start.y].map(formatNumber).join(' ')} Tm`,
      font.showText(line.text, spec.size, { direction: line.direction })
    );
  }
  ops.push('ET', 'Q');
  page.pushOperators(...ops);
  return true;
}
