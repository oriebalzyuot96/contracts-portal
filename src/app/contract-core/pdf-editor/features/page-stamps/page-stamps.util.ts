import { parsePageRange } from '../editor-port/page-range.util';
import type { PdfPageSize } from '../../types/pdf-feature-host.types';
import { DigitSystem } from '../../enums/page-stamps-digit-system.enum';
import { HeaderFooterSlot } from '../../enums/page-stamps-header-footer-slot.enum';
import { PageNumberFormat } from '../../enums/page-stamps-page-number-format.enum';
import { mirrorAnchor } from './page-number-presets.util';
import { StampAlign, StampBaseline } from '../../enums/page-stamps-stamp-align.enum';
import { StampAnchor } from '../../enums/page-stamps-stamp-anchor.enum';
import { StampInk } from '../../enums/page-stamps-stamp-ink.enum';
import { StampToken } from '../../enums/page-stamps-stamp-token.enum';
import { WatermarkKind } from '../../enums/page-stamps-watermark-kind.enum';
import type { HeaderFooterSettings, PageNumberSettings, PlannedStamp, StampContext, StampWords, WatermarkSettings } from '../../types/page-stamps.types';
import { WATERMARK_MARGIN, STAMP_INKS } from '../../constants/page-stamps-5.constants';

const ARABIC_INDIC_ZERO = 0x0660;

/** How far a header or footer rule sits from the text edge, in font sizes. */
const RULE_GAP = 1.3;
/** Left, centre and right share the width inside the margins. */
const SLOT_COLUMNS = 3;
const RULE_THICKNESS = 0.6;
const RULE_OPACITY = 0.5;
const ANCHOR_ALIGN: Readonly<Record<StampAnchor, readonly [StampAlign, StampBaseline]>> = {
  [StampAnchor.TopLeft]: [StampAlign.Left, StampBaseline.Top],
  [StampAnchor.TopCenter]: [StampAlign.Center, StampBaseline.Top],
  [StampAnchor.TopRight]: [StampAlign.Right, StampBaseline.Top],
  [StampAnchor.MiddleLeft]: [StampAlign.Left, StampBaseline.Middle],
  [StampAnchor.Center]: [StampAlign.Center, StampBaseline.Middle],
  [StampAnchor.MiddleRight]: [StampAlign.Right, StampBaseline.Middle],
  [StampAnchor.BottomLeft]: [StampAlign.Left, StampBaseline.Bottom],
  [StampAnchor.BottomCenter]: [StampAlign.Center, StampBaseline.Bottom],
  [StampAnchor.BottomRight]: [StampAlign.Right, StampBaseline.Bottom],
};

const HEADER_SLOTS: readonly HeaderFooterSlot[] = [
  HeaderFooterSlot.HeaderLeft,
  HeaderFooterSlot.HeaderCenter,
  HeaderFooterSlot.HeaderRight,
];

const SLOT_ANCHOR: Readonly<Record<HeaderFooterSlot, StampAnchor>> = {
  [HeaderFooterSlot.HeaderLeft]: StampAnchor.TopLeft,
  [HeaderFooterSlot.HeaderCenter]: StampAnchor.TopCenter,
  [HeaderFooterSlot.HeaderRight]: StampAnchor.TopRight,
  [HeaderFooterSlot.FooterLeft]: StampAnchor.BottomLeft,
  [HeaderFooterSlot.FooterCenter]: StampAnchor.BottomCenter,
  [HeaderFooterSlot.FooterRight]: StampAnchor.BottomRight,
};

/** An ink as a CSS colour, for the preview. */
export function inkCss(ink: StampInk): string {
  const { r, g, b } = STAMP_INKS[ink];
  const channel = (value: number): number => Math.round(value * 255);
  return `rgb(${channel(r)} ${channel(g)} ${channel(b)})`;
}

/** Latin digits written in the chosen digit system. */
export function withDigits(text: string, digits: DigitSystem): string {
  if (digits === DigitSystem.Latin) return text;
  return text.replace(/\d/g, digit => String.fromCharCode(ARABIC_INDIC_ZERO + Number(digit)));
}

/** The label of the page numbered `n` of `total`. */
export function pageNumberLabel(
  format: PageNumberFormat,
  digits: DigitSystem,
  n: number,
  total: number,
  context: StampWords
): string {
  const label = ((): string => {
    switch (format) {
      case PageNumberFormat.Number:
        return `${n}`;
      case PageNumberFormat.NumberOfTotal:
        return `${n} / ${total}`;
      case PageNumberFormat.PageNumber:
        return `${context.pageWord} ${n}`;
      case PageNumberFormat.PageNumberOfTotal:
        return `${context.pageWord} ${n} ${context.ofWord} ${total}`;
      case PageNumberFormat.Dashed:
        return `- ${n} -`;
    }
  })();
  return withDigits(label, digits);
}

/** A header or footer text with its placeholders filled in for one page. */
export function fillTokens(text: string, n: number, total: number, context: StampContext): string {
  return text
    .split(StampToken.Date)
    .join(context.dateText)
    .split(StampToken.FileName)
    .join(context.fileName)
    .split(StampToken.Pages)
    .join(`${total}`)
    .split(StampToken.Page)
    .join(`${n}`);
}

/** The point of a page an anchor names, `margin` points in from the edges it touches. */
export function anchorPoint(
  anchor: StampAnchor,
  size: PdfPageSize,
  margin: number
): { x: number; y: number; align: StampAlign; baseline: StampBaseline } {
  const [align, baseline] = ANCHOR_ALIGN[anchor];
  const x =
    align === StampAlign.Left
      ? margin
      : align === StampAlign.Right
        ? size.width - margin
        : size.width / 2;
  const y =
    baseline === StampBaseline.Top
      ? margin
      : baseline === StampBaseline.Bottom
        ? size.height - margin
        : size.height / 2;
  return { x, y, align, baseline };
}

/** A watermark on every page of its range; null when the range cannot be read. */
export function planWatermark(
  settings: WatermarkSettings,
  pages: readonly PdfPageSize[]
): PlannedStamp[] | null {
  const range = parsePageRange(settings.range, pages.length);
  if (!range) return null;
  const isImage = settings.kind === WatermarkKind.Image;
  if (isImage ? !settings.image : !settings.text.trim()) return [];
  return range.map(page => {
    const size = pages[page];
    return {
      page,
      text: isImage ? null : settings.text.trim(),
      image: isImage ? settings.image : null,
      ...anchorPoint(settings.anchor, size, WATERMARK_MARGIN),
      size: isImage ? size.width * settings.imageScale : settings.fontSize,
      rotation: settings.rotation,
      opacity: settings.opacity,
      ink: settings.ink,
    };
  });
}

/** The pages of a range that get a stamp: all of them, or all but the first. */
function stampedPages(range: string, pageCount: number, skipFirst: boolean): number[] | null {
  const pages = parsePageRange(range, pageCount);
  return pages && skipFirst ? pages.slice(1) : pages;
}

/** A thin line across the page, under the header (top) or over the footer. */
function planRule(
  page: number,
  size: PdfPageSize,
  settings: HeaderFooterSettings,
  top: boolean
): PlannedStamp {
  const gap = settings.margin + settings.fontSize * RULE_GAP;
  return {
    page,
    text: null,
    image: null,
    x: size.width / 2,
    y: top ? gap : size.height - gap,
    align: StampAlign.Center,
    baseline: StampBaseline.Middle,
    size: RULE_THICKNESS,
    rule: size.width - settings.margin * 2,
    rotation: 0,
    opacity: RULE_OPACITY,
    ink: settings.ink,
  };
}

/**
 * The filled header and footer slots on every page of the range, with the even-page set on even
 * page numbers when odd and even pages differ, and the rules when asked for.
 */
export function planHeaderFooter(
  settings: HeaderFooterSettings,
  pages: readonly PdfPageSize[],
  context: StampContext
): PlannedStamp[] | null {
  const range = stampedPages(settings.range, pages.length, settings.skipFirst);
  if (!range) return null;
  return range.flatMap(page => {
    const texts = settings.oddEven && page % 2 === 1 ? settings.evenSlots : settings.slots;
    const slots = (Object.keys(SLOT_ANCHOR) as HeaderFooterSlot[]).filter(slot =>
      texts[slot].trim()
    );
    const stamps: PlannedStamp[] = slots.map(slot => ({
      page,
      text: fillTokens(texts[slot].trim(), page + 1, pages.length, context),
      image: null,
      ...anchorPoint(
        mirrorAnchor(SLOT_ANCHOR[slot], settings.mirror),
        pages[page],
        settings.margin
      ),
      size: settings.fontSize,
      maxWidth: (pages[page].width - settings.margin * 2) / SLOT_COLUMNS,
      rotation: 0,
      opacity: 1,
      ink: settings.ink,
    }));
    if (!settings.rule) return stamps;
    const hasHeader = slots.some(slot => HEADER_SLOTS.includes(slot));
    const hasFooter = slots.some(slot => !HEADER_SLOTS.includes(slot));
    if (hasHeader) stamps.push(planRule(page, pages[page], settings, true));
    if (hasFooter) stamps.push(planRule(page, pages[page], settings, false));
    return stamps;
  });
}

/** A number on every page of the range, counted from `startAt` along the range. */
export function planPageNumbers(
  settings: PageNumberSettings,
  pages: readonly PdfPageSize[],
  context: StampContext
): PlannedStamp[] | null {
  const range = stampedPages(settings.range, pages.length, settings.skipFirst);
  if (!range || !Number.isInteger(settings.startAt) || settings.startAt < 0) return null;
  const total = settings.startAt + range.length - 1;
  return range.map((page, position) => ({
    page,
    text: pageNumberLabel(
      settings.format,
      settings.digits,
      settings.startAt + position,
      total,
      settings.words ?? context
    ),
    image: null,
    ...anchorPoint(mirrorAnchor(settings.anchor, settings.mirror), pages[page], settings.margin),
    size: settings.fontSize,
    rotation: 0,
    opacity: 1,
    ink: settings.ink,
  }));
}
