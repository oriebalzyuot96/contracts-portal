import { formatNumber, PdfDocument, rgb, type PdfPage } from '@contract-core/pdf-library';
import {
  MissingGlyphPolicy,
  TrueTypeFont,
  type TextDirection,
} from '@contract-core/pdf-library/fonts/truetype';
import type { VersionChange } from '../../types/compare-versions.types';
import type {
  CompareReportInput,
  ReportColor,
  ReportFonts,
  ReportVersion,
} from '../../types/compare-versions-compare-report.types';
import { REPORT_COLORS, REPORT_MAX_CHANGES } from '../../constants/compare-versions-2.constants';
import type { TextStyle } from '../../models/compare-versions-text-style.model';
const PAGE: readonly [number, number] = [595.28, 841.89];
const MARGIN = 48;
const LINE_GAP = 1.35;

/** Characters of one change's text written at most. */
const MAX_CHANGE_TEXT = 800;
/** Writes lines down the pages, starting a new page when one is full. */
class ReportPages {
  private page: PdfPage;
  private y = PAGE[1] - MARGIN;
  private readonly width = PAGE[0] - 2 * MARGIN;
  private readonly doc: PdfDocument;
  private readonly regular: TrueTypeFont;
  private readonly bold: TrueTypeFont;
  private readonly rtl: boolean;

  constructor(doc: PdfDocument, regular: TrueTypeFont, bold: TrueTypeFont, rtl: boolean) {
    this.doc = doc;
    this.regular = regular;
    this.bold = bold;
    this.rtl = rtl;
    this.page = doc.addPage([PAGE[0], PAGE[1]]);
  }

  text(content: string, style: TextStyle): void {
    const font = style.bold ? this.bold : this.regular;
    const indent = style.indent ?? 0;
    const lineHeight = style.size * LINE_GAP;
    for (const paragraph of font.wrap(content, this.width - indent, style.size)) {
      for (const line of paragraph.lines) {
        this.room(lineHeight);
        this.y -= style.size;
        const width = font.widthOfTextAtSize(line, style.size, { direction: paragraph.direction });
        const x = this.rtl ? PAGE[0] - MARGIN - indent - width : MARGIN + indent;
        this.draw(font, line, style.size, x, style.color ?? REPORT_COLORS.ink, paragraph.direction);
        this.y -= lineHeight - style.size;
      }
    }
  }

  gap(points: number): void {
    this.y -= points;
  }

  rule(): void {
    this.room(14);
    const { r, g, b } = REPORT_COLORS.rule;
    this.page.drawLine({
      start: { x: MARGIN, y: this.y - 6 },
      end: { x: PAGE[0] - MARGIN, y: this.y - 6 },
      thickness: 0.6,
      color: rgb(r, g, b),
    });
    this.y -= 14;
  }

  /** Keeps `height` free below the pen, starting a new page when there is not. */
  room(height: number): void {
    if (this.y - height >= MARGIN) return;
    this.page = this.doc.addPage([PAGE[0], PAGE[1]]);
    this.y = PAGE[1] - MARGIN;
  }

  private draw(
    font: TrueTypeFont,
    line: string,
    size: number,
    x: number,
    color: ReportColor,
    direction: TextDirection
  ): void {
    const key = this.page.addResource('Font', 'F', font.ref).asString();
    this.page.pushOperators(
      'BT',
      `${[color.r, color.g, color.b].map(formatNumber).join(' ')} rg`,
      `${key} ${formatNumber(size)} Tf`,
      `1 0 0 1 ${formatNumber(x)} ${formatNumber(this.y)} Tm`,
      font.showText(line, size, { direction }),
      'ET'
    );
  }
}

/**
 * A run of its own direction inside the line (first strong isolate): a Latin file name or a date
 * with its own marks keeps its order in a right-to-left line instead of mixing with what is around it.
 */
function isolate(text: string): string {
  return `⁨${text}⁩`;
}

function versionLine(label: string, version: ReportVersion): string {
  const name = isolate(version.name);
  return version.date ? `${label}: ${name} — ${isolate(version.date)}` : `${label}: ${name}`;
}

function clip(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > MAX_CHANGE_TEXT ? `${flat.slice(0, MAX_CHANGE_TEXT)}…` : flat;
}

function pageOf(change: VersionChange): number {
  return change.later?.pageIndex ?? change.earlier?.pageIndex ?? change.anchor?.pageIndex ?? 0;
}

function writeChanges(pages: ReportPages, input: CompareReportInput): void {
  const { texts } = input;
  const changes = input.comparison.changes.slice(0, REPORT_MAX_CHANGES);
  let currentPage = -1;
  for (const change of changes) {
    const page = pageOf(change);
    if (page !== currentPage) {
      currentPage = page;
      pages.gap(6);
      pages.room(40);
      pages.text(texts.page(page + 1), { size: 12, bold: true });
    }
    pages.text(texts.kind(change.kind), { size: 9, color: REPORT_COLORS.muted, indent: 8 });
    if (change.earlier?.text)
      pages.text(`${texts.removedMark} ${clip(change.earlier.text)}`, {
        size: 10,
        color: REPORT_COLORS.removed,
        indent: 8,
      });
    if (change.later?.text)
      pages.text(`${texts.addedMark} ${clip(change.later.text)}`, {
        size: 10,
        color: REPORT_COLORS.added,
        indent: 8,
      });
    pages.gap(3);
  }
  if (input.comparison.changes.length > changes.length)
    pages.text(texts.capped(changes.length), { size: 10, color: REPORT_COLORS.muted });
}

/**
 * A PDF report of a comparison: the title, both files with their dates, the summary counts, and
 * every text change page by page, removed words in red and added words in green. Text is shaped
 * with the embedded font, so Arabic joins and the report reads right to left on an Arabic screen.
 */
export async function writeCompareReport(
  input: CompareReportInput,
  fonts: ReportFonts
): Promise<Uint8Array> {
  const doc = await PdfDocument.create();
  doc.setTitle(input.texts.title, { showInWindowTitleBar: true });
  doc.setLanguage(input.rtl ? 'ar' : 'en');
  const options = { missingGlyphs: MissingGlyphPolicy.Notdef };
  const regular = TrueTypeFont.embed(doc, fonts.regular, options);
  const bold = TrueTypeFont.embed(doc, fonts.bold, options);
  const pages = new ReportPages(doc, regular, bold, input.rtl);
  const { texts, comparison } = input;

  pages.text(texts.title, { size: 20, bold: true });
  pages.gap(6);
  pages.text(versionLine(texts.earlier, input.earlier), { size: 10 });
  pages.text(versionLine(texts.later, input.later), { size: 10 });
  pages.text(`${texts.made}: ${isolate(input.made)}`, { size: 10, color: REPORT_COLORS.muted });
  pages.rule();

  pages.text(texts.summary, { size: 14, bold: true });
  if (comparison.summary.identical) pages.text(texts.same, { size: 11 });
  else for (const line of texts.counts) pages.text(line, { size: 11, indent: 8 });
  for (const note of texts.notes) pages.text(note, { size: 10, color: REPORT_COLORS.muted });

  if (comparison.changes.length) {
    pages.rule();
    pages.text(texts.changes, { size: 14, bold: true });
    writeChanges(pages, input);
  }
  regular.finalize();
  bold.finalize();
  return doc.save();
}
