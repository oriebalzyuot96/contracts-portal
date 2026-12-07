import { exactLineHeight, frameOf, paragraphsOf } from './pdf-docx-paragraphs';
import { driftOfKeyed, type LayoutStats, layoutStats, overflowShares, pageKey, scaleParagraphs, sourceLineKeys } from './pdf-docx-fit';
import { canvasTextWidth, letterFits, substituteFonts, withFonts, withLineFits, type TextWidth } from './pdf-docx-fonts';
import { numberLists } from './pdf-docx-lists';
import { withRuledTables } from './pdf-docx-ruled';
import { splitRunningText } from './pdf-docx-running';
import { pictureAnchorXml, pictureMediaName, shapeAnchorXml, textBoxAnchorXml } from './pdf-docx-pictures';
import { withTextBoxes } from './pdf-docx-boxes';
import { joinPageTables } from './pdf-docx-join';
import { MediaRegistry } from './pdf-docx-media';
import { LAYOUT_PLACEHOLDER_PNG, MAX_WORD_PAGE_SIDE, MIN_WORD_PAGE_SIDE } from './constants';
import { findFootnotes, footnoteOf, footnotesXml } from './pdf-docx-footnotes';
import { backgroundAnchorXml, HEAD, mediaName, paragraphXml, ROOT_NS } from './pdf-docx-xml';
import { runningDepth, runningDistance } from './pdf-docx-running-xml';
import type { DocxBackground, DocxFrame, DocxHeaderLine, DocxParagraph, DocxSourcePage } from './pdf-docx.types';
import { type BuiltDocument, type RunningPart, pack } from './pdf-docx-package';
import { tableEnd, colsXml, columnsXml } from './pdf-docx-columns-xml';

export { markBoldLines } from './pdf-docx-bold';
export { frameOf, markerOf, paragraphsOf } from './pdf-docx-paragraphs';
export { numberLists } from './pdf-docx-lists';
export { parseMarker } from './pdf-docx-list-markers';
export { splitRunningText } from './pdf-docx-running';
export type * from './pdf-docx.types';

const A4 = { width: 595.3, height: 841.9 };
const HEADER_REL_ID = 'rId2';
const FOOTER_REL_ID = 'rId3';
const RUNNING_REL = 3000;
const MIN_MARGIN = 0.1;

/** Word needs a paragraph after a table that ends the document; this one takes no room. */
const TABLE_END =
  '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>';

const emptyParagraph = (pageBreakBefore: boolean): DocxParagraph => ({
  text: '',
  size: 12,
  dir: 'rtl',
  bold: false,
  center: false,
  spaceBefore: 0,
  pageBreakBefore,
});

const FIT_ROUNDS = 8;
/** Each fitting round lays the whole document out again, so a document above this many pages gets fewer rounds and one layout instead of four. */
const LONG_DOCUMENT_PAGES = 20;
const LONG_FIT_ROUNDS = 4;

/** A layout whose lines drift from the PDF's by more than this many points (median) wrapped its paragraphs differently. */
const DRIFT_LIMIT = 3;

/** What a page too many or too few costs when layouts are compared, in points of drift. */
const DRIFT_PAGE_COST = 1000;

const FIT_STEP = 0.85;
/** The most one fitting round shrinks a page by, however much of it spilled over. */
const FIT_JUMP_LIMIT = 0.6;
/** The least a round shrinks a page that spilled a line or two, so the copy keeps the PDF's spacing as far as it can. */
const FIT_GENTLE_STEP = 0.96;
/** Only spacing shrinks, not the text, so a page is shrunk a little further than the share of it that stayed. */
const FIT_SHARE_MARGIN = 0.03;
const BACKGROUND_REL = 10;

/** The first text a page's paragraphs hold, a table's first cell included. */
function firstTextOf(list: readonly DocxParagraph[]): string {
  for (const p of list) {
    const text = p.table ? firstTextOf(p.table.rows[0]?.cells[0]?.paragraphs ?? []) : p.text;
    if (text.trim()) return text;
  }
  return '';
}

const FIRST_PICTURE_REL = 1000;
/** How far a picture may reach into the paragraph under it, in points, and still stand above it. */
const PICTURE_OVERLAP = 2;
/** A picture further than this above the paragraph after it stands apart from the text, like a logo above a title. */
const PICTURE_GAP = 40;

/**
 * The paragraph a picture between paragraphs is written in: the first one below it, when it starts
 * close under the picture. Anchored to that paragraph, the picture moves with the text when the copy
 * wraps a line more or less than the PDF, instead of staying where the PDF had it while the text
 * slides under it. -1 for a picture above all the text or far from the paragraph after it, which
 * stays anchored to the page.
 */
function hostParagraph(list: readonly DocxParagraph[], picture: { y: number; height: number }): number {
  const bottom = picture.y + picture.height - PICTURE_OVERLAP;
  const host = list.findIndex(p => !p.table && p.top !== undefined && p.top >= bottom);
  if (host <= 0 || (list[host].top ?? 0) - bottom > PICTURE_GAP) return -1;
  return host;
}
const FIRST_DRAWING_ID = 100;

/**
 * Room left under the lowest line. Word rules a table a little taller than the PDF drew it, a border's
 * width a row, and a page with no room to spare then sends its last row to a page of its own.
 */
const FLOW_SLACK = 36;
/** The body stops this far above the footer. */
const FOOTER_GAP = 2;

/**
 * The text area with its top and bottom moved out to the line boxes of the paragraphs: a box of an
 * exact line height taller than the glyphs reaches above the first line and below the last one.
 * Every page starts with a break of its own, so the room left under the lowest line pulls nothing up;
 * it ends `reserved` points above the page's foot, where the footer starts.
 */
function flowFrame(body: readonly DocxSourcePage[], glyphs: DocxFrame, reserved = 0): DocxFrame {
  let top = glyphs.top;
  let bottom = glyphs.bottom;
  body.forEach((page, index) => {
    const list = paragraphsOf(page, index === 0, glyphs);
    const first = list[0];
    if (first?.top !== undefined) top = Math.min(top, first.top);
    let end = -Infinity;
    for (const p of list) if (p.top !== undefined) end = Math.max(end, p.top + exactLineHeight(p) * (p.lineCount ?? 1));
    if (end > -Infinity) bottom = Math.max(bottom, end);
  });
  const shortest = Math.min(...body.map(page => page.height));
  return { ...glyphs, top, bottom: Math.max(bottom, Math.min(bottom + FLOW_SLACK, shortest - Math.max(MIN_MARGIN, reserved))) };
}

/** The page size Word can hold: a hostile or broken PDF can declare a page of any size. */
const wordPageSize = (page: { width: number; height: number }): { width: number; height: number } => ({
  width: Math.min(MAX_WORD_PAGE_SIDE, Math.max(MIN_WORD_PAGE_SIDE, page.width)),
  height: Math.min(MAX_WORD_PAGE_SIDE, Math.max(MIN_WORD_PAGE_SIDE, page.height)),
});

const MIN_PAGE_LINES = 8;
const SECTION_SLACK = 4;

function build(pages: readonly DocxSourcePage[], sections = false): BuiltDocument {
  const split = splitRunningText(pages);
  const noted = findFootnotes(split.body.map(page => withTextBoxes(withRuledTables(page))));
  const body = noted.pages;
  const running = split.running;
  const footers = split.perPage ? split.perPage.map(own => own.footer) : [running.footer];
  const reserved = Math.max(0, ...footers.filter(lines => lines.length).map(lines => runningDepth(lines) + FOOTER_GAP));
  const frame = flowFrame(body, frameOf(body), reserved);
  const frames = body.map(page => {
    const own = page.lines.filter(line => line.text.trim()).length >= MIN_PAGE_LINES ? flowFrame([page], frameOf([page]), reserved) : frame;
    return own;
  });
  const sectioned = sections && frames.some(f => Math.abs(f.left - frame.left) > SECTION_SLACK || Math.abs(f.right - frame.right) > SECTION_SLACK);
  const media: BuiltDocument['media'] = [];
  let drawingId = FIRST_DRAWING_ID;
  const registry = new MediaRegistry();
  const addMedia = (pageIndex: number, picture: DocxBackground, index: number): string => {
    const known = registry.find(picture);
    if (known) return known;
    const relId = index < 0 ? `rId${BACKGROUND_REL + pageIndex}` : `rId${FIRST_PICTURE_REL + media.length}`;
    media.push({ relId, name: index < 0 ? mediaName(pageIndex, picture.mime) : pictureMediaName(pageIndex, index, picture.mime), data: picture.data, mime: picture.mime });
    registry.remember(picture, relId);
    return relId;
  };
  const first = pages[0];
  const size = first?.width && first?.height ? wordPageSize(first) : A4;
  const margin = (points: number, max: number) =>
    Math.round(Math.min(max, Math.max(MIN_MARGIN, points)) * 20);
  const hasLines = body.some(page => page.lines.length);
  const parts: RunningPart[] = [];
  const partOf = (kind: 'hdr' | 'ftr', lines: readonly DocxHeaderLine[]): string => {
    if (!lines.length) return '';
    const key = JSON.stringify(lines);
    let part = parts.find(candidate => candidate.kind === kind && JSON.stringify(candidate.lines) === key);
    if (!part) {
      const same = parts.filter(candidate => candidate.kind === kind).length + 1;
      part = split.perPage
        ? { kind, relId: `rId${RUNNING_REL + parts.length}`, name: `${kind === 'hdr' ? 'header' : 'footer'}${same}.xml`, lines }
        : { kind, relId: kind === 'hdr' ? HEADER_REL_ID : FOOTER_REL_ID, name: `${kind === 'hdr' ? 'header' : 'footer'}1.xml`, lines };
      parts.push(part);
    }
    return `<w:${kind === 'hdr' ? 'header' : 'footer'}Reference w:type="default" r:id="${part.relId}"/>`;
  };
  const pageRunning = body.map((_, index) => split.perPage?.[index] ?? running);
  const pageRefs = pageRunning.map(own => partOf('hdr', own.header) + partOf('ftr', own.footer));
  const edgeOf = (lines: readonly DocxHeaderLine[]): number => (lines.length ? Math.round(runningDistance(lines) * 20) : 708);
  const boundary = (index: number): boolean => index < body.length - 1 && pageRefs[index] !== pageRefs[index + 1];
  const sectionOf = (f: DocxFrame, index: number, look: { start?: 'continuous' | 'nextPage'; cols?: string; bidi?: boolean } = {}): string => {
    const l = margin(hasLines ? f.left : 72, size.width * 0.4);
    const r = margin(hasLines ? size.width - f.right : 72, size.width * 0.4);
    const t = margin(hasLines ? f.top : 72, size.height * 0.4);
    const b = margin(hasLines ? size.height - f.bottom : 72, size.height * 0.4);
    const own = pageRunning[index] ?? running;
    return (
      `<w:sectPr>${pageRefs[index] ?? ''}${look.start ? `<w:type w:val="${look.start}"/>` : ''}<w:pgSz w:w="${Math.round(size.width * 20)}" w:h="${Math.round(size.height * 20)}"` +
      `${size.width > size.height ? ' w:orient="landscape"' : ''}/>` +
      `<w:pgMar w:top="${hasLines ? -t : t}" w:right="${r}" w:bottom="${hasLines ? -b : b}" w:left="${l}" w:header="${edgeOf(own.header)}" w:footer="${edgeOf(own.footer)}" w:gutter="0"/>${look.cols ?? ''}${look.bidi ? '<w:bidi/>' : ''}</w:sectPr>`
    );
  };
  const blocks: string[] = [];
  let sectionStart = 0;
  let openContinuous = false;
  if (!body.length) blocks.push(paragraphXml(emptyParagraph(false)));
  const pageParagraphs = body.map((page, index) => {
    const made: DocxParagraph[] = paragraphsOf(page, index === 0, sectioned ? frames[index] : frame);
    if (!made.length) made.push(emptyParagraph(false));
    if ((sectioned || boundary(index - 1)) && index > 0) made[0] = { ...made[0], pageBreakBefore: false };
    if (!page.fitScale || page.fitScale >= 1) return made;
    // The space above a paragraph that carries a picture is the picture's room: shrunk, the picture would climb over the text above it.
    const hosts = new Set((page.pictures ?? []).filter(picture => !picture.behind).map(picture => hostParagraph(made, picture)));
    return scaleParagraphs(made, page.fitScale).map((paragraph, at) => (hosts.has(at) ? { ...paragraph, spaceBefore: made[at].spaceBefore } : paragraph));
  });
  const footPage = pages[0] ?? A4;
  const footnotes = noted.footnotes.map(note =>
    footnoteOf(note, (lines, area) => paragraphsOf({ width: footPage.width, height: footPage.height, lines }, true, area), frame)
  );
  const anchored = (page: DocxSourcePage): boolean => !!page.background || !!page.shapes?.length || !!page.pictures?.length;
  const joined = joinPageTables(
    pageParagraphs,
    body.map((_, index) => (sectioned ? frames[index] : frame)),
    index => !sectioned && !boundary(index) && (pageParagraphs[index + 1].length > 1 || !anchored(body[index + 1]))
  );
  const numbering = numberLists(joined);
  body.forEach((page, index) => {
    const list = joined[index];
    let anchor = '';
    if (page.background)
      anchor += backgroundAnchorXml(addMedia(index, page.background, -1), drawingId++, page.width, page.height);
    for (const shape of page.shapes ?? []) anchor += shapeAnchorXml(drawingId++, shape);
    const carried = list.map(() => '');
    (page.pictures ?? []).forEach((picture, at) => {
      const relId = addMedia(index, picture, at);
      const host = picture.behind ? -1 : hostParagraph(list, picture);
      if (host < 0) anchor += pictureAnchorXml(relId, drawingId++, picture);
      else carried[host] += pictureAnchorXml(relId, drawingId++, picture, list[host].top);
    });
    const f = sectioned ? frames[index] : frame;
    const closes = (sectioned || boundary(index)) && index < body.length - 1;
    const close = (): string => {
      const xml = sectionOf(f, index, openContinuous ? { start: 'continuous' } : {});
      openContinuous = false;
      return xml;
    };
    const push = (xml: string, ends: boolean) => {
      blocks.push(xml);
      if (ends) sectionStart = blocks.length;
    };
    list.forEach((paragraph, at) => {
      const boxes = (paragraph.boxes ?? []).map(box => textBoxAnchorXml(drawingId++, box)).join('');
      const leading = (at === 0 ? anchor : '') + carried[at] + boxes;
      const last = at === list.length - 1;
      const table = paragraph.table;
      if (table?.flow) {
        const opened = blocks.length > sectionStart;
        const start = paragraph.pageBreakBefore ? 'nextPage' : opened || openContinuous ? 'continuous' : undefined;
        if (opened) push(tableEnd(close()), true);
        push(columnsXml(paragraph, leading, sectionOf(f, index, { start, cols: colsXml(table), bidi: table.rtl })), true);
        openContinuous = true;
        if (last && closes) push(tableEnd(close()), true);
        return;
      }
      const section = last && closes && !table ? close() : '';
      push(paragraphXml(paragraph, leading, section), !!section);
    });
    const end = list.at(-1)?.table;
    if (end && !end.flow && closes) push(tableEnd(close()), true);
    else if (end && index === body.length - 1) push(TABLE_END, false);
  });

  const sectPr = sectionOf(sectioned ? frames[frames.length - 1] : frame, Math.max(0, body.length - 1), openContinuous ? { start: 'continuous' } : {});
  return {
    xml: `${HEAD}<w:document ${ROOT_NS}><w:body>${blocks.join('')}${sectPr}</w:body></w:document>`,
    running,
    frame,
    numbering,
    pageCount: body.length,
    pageKeys: pageParagraphs.map(list => pageKey(firstTextOf(list))),
    footnotes,
    media,
    parts,
  };
}

/** word/footnotes.xml of the footnotes the pages hold, or an empty string without footnotes. */
export function footnotesPartXml(pages: readonly DocxSourcePage[]): string {
  const { footnotes } = build(pages);
  return footnotes.length ? footnotesXml(footnotes) : '';
}

/** word/numbering.xml of the lists the pages hold, or an empty string without lists. */
export function numberingXml(pages: readonly DocxSourcePage[]): string {
  return build(pages).numbering;
}

/** The body of word/document.xml: every page's paragraphs, a page break per PDF page, A4 or the first page's size. */
export function documentXml(pages: readonly DocxSourcePage[]): string {
  return build(pages).xml;
}

/**
 * A .docx built from a PDF's pages for editing in the Word editor. Text keeps its colour, weight,
 * slant, underline, font, alignment, indents and list tabs; a page's graphics (logo, rules, shapes),
 * when given as its `background`, sit behind the text as a picture anchored to the page; repeated
 * header and footer lines and page numbers move to the Word header and footer.
 */
export async function pdfPagesToDocx(
  source: readonly DocxSourcePage[],
  options: { readonly shrink?: boolean; readonly textWidth?: TextWidth | null } = {}
): Promise<Uint8Array> {
  const shrink = options.shrink !== false;
  const width = options.textWidth === undefined ? canvasTextWidth() : options.textWidth;
  const fonts = width ? substituteFonts(source, width) : null;
  const pages = width && fonts ? withLineFits(withFonts(source, fonts, letterFits(source, fonts, width)), width) : source;
  const plain = build(pages);
  const expected = plain.pageCount;
  const sourceLines = sourceLineKeys(pages.map(page => page.lines));
  const drifts = new WeakMap<LayoutStats, number>();
  const drift = (stats: LayoutStats): number => {
    let value = drifts.get(stats);
    if (value === undefined) drifts.set(stats, (value = driftOfKeyed(stats, sourceLines)));
    return value;
  };
  const miss = (stats: LayoutStats): number => Math.abs(stats.texts.length - expected) * DRIFT_PAGE_COST + drift(stats);

  const hardPages = pages.map(page => ({ ...page, hardBreaks: true }));
  const first = await fitted(pages, expected, shrink, false, plain);
  if (!first) return pack(plain);
  if (first.stats.texts.length === expected && drift(first.stats) <= DRIFT_LIMIT) return pack(first.built);
  if (pages.length > LONG_DOCUMENT_PAGES) return pack(first.built);
  let best = first;
  const consider = (candidate: Candidate | null): boolean => {
    if (candidate && miss(candidate.stats) < miss(best.stats)) best = candidate;
    return !!candidate && candidate.stats.texts.length === expected && drift(candidate.stats) <= DRIFT_LIMIT;
  };
  if (consider(await fitted(hardPages, expected, shrink, false))) return pack(best.built);
  if (build(pages, true).xml === plain.xml) return pack(best.built);
  if (consider(await fitted(pages, expected, shrink, true))) return pack(best.built);
  consider(await fitted(hardPages, expected, shrink, true));
  return pack(best.built);
}

interface Candidate {
  readonly built: BuiltDocument;
  readonly stats: LayoutStats;
}

/**
 * The document as laid out to count its pages, every picture swapped for a one-pixel image:
 * pictures are anchored at a fixed size and never move text, so only the final file carries them.
 */
export function forLayout(built: BuiltDocument): BuiltDocument {
  if (!built.media.length) return built;
  return {
    ...built,
    media: built.media.map(item => ({ ...item, name: item.name.replace(/\.\w+$/, '.png'), data: LAYOUT_PLACEHOLDER_PNG, mime: 'image/png' })),
  };
}

const measure = async (built: BuiltDocument): Promise<LayoutStats | null> => layoutStats(await pack(forLayout(built), true));

/** The pages as a .docx whose overflowing pages have been shrunk until the layout has the page count the PDF had, or null when it cannot be laid out. */
async function fitted(
  pages: readonly DocxSourcePage[],
  expected: number,
  shrink: boolean,
  sections: boolean,
  unscaled: BuiltDocument = build(pages, sections)
): Promise<Candidate | null> {
  let built = unscaled;
  let stats = await measure(built);
  if (!stats) return null;
  const scales = new Map<number, number>();
  const rounds = pages.length > LONG_DOCUMENT_PAGES ? LONG_FIT_ROUNDS : FIT_ROUNDS;
  let previousCount = Infinity;
  for (let round = 0; shrink && round < rounds && stats.texts.length !== expected; round++) {
    const shares = overflowShares(stats, built.pageKeys);
    const over = [...shares.keys()];
    if (!over.length) break;
    // A page whose first text also occurs on the layout page before it is blamed for the lines that spilled from the page before it; once shrinking the blamed page stops helping, the page before shrinks too.
    const stalled = stats.texts.length >= previousCount;
    previousCount = stats.texts.length;
    const targets = new Set(stalled ? over.flatMap(index => (index > 0 ? [index - 1, index] : [index])) : over);
    for (const index of targets) {
      const share = stalled ? undefined : shares.get(index);
      const factor = share === undefined ? FIT_STEP : Math.min(FIT_GENTLE_STEP, Math.max(FIT_JUMP_LIMIT, share - FIT_SHARE_MARGIN));
      scales.set(index, (scales.get(index) ?? 1) * factor);
    }
    const next = build(pages.map((page, index) => (scales.has(index) ? { ...page, fitScale: scales.get(index) } : page)), sections);
    const nextStats = await measure(next);
    if (!nextStats) break;
    built = next;
    stats = nextStats;
  }
  return { built, stats };
}
