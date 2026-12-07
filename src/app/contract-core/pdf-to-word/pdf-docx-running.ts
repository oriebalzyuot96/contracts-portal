import { runsOfLine, mergeRuns } from './pdf-docx-paragraphs';
import type {
  DocxAlign,
  DocxHeaderLine,
  DocxRunningText,
  DocxSourceLine,
  DocxSourcePage,
} from './pdf-docx.types';

const BAND = 0.12;
const REPEAT_SHARE = 0.6;
const DIGITS = /[\d٠-٩]+/g;
const PAGE_NUMBER_ONLY = /^[-–—\s]*[\d٠-٩]+[-–—\s]*$/;
/** A repeated line set larger than this share of the body text is a page heading, not a running header. */
const HEADING_SHARE = 1.15;
/** A running line that returns on at least this many pages and this share of them, but on fewer than most, belongs to a group of pages with their own header or footer. */
const VARIANT_PAGES = 3;
const VARIANT_SHARE = 0.25;
/** Own header and footer text is set smaller than the body text: a line as large as the body is body text that happens to sit near the edge. */
const SMALLER_THAN_BODY = 0.97;

type Where = 'header' | 'footer';

interface Candidate {
  page: number;
  line: DocxSourceLine;
  where: Where;
  key: string;
}

const valueOf = (digits: string): number =>
  Number(digits.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)));

/** The font size most of the text is set in, weighted by how much text each size carries. */
function bodyTextSize(pages: readonly DocxSourcePage[]): number {
  const weights = new Map<number, number>();
  for (const page of pages)
    for (const line of page.lines) {
      const size = Math.round(line.size * 2) / 2;
      weights.set(size, (weights.get(size) ?? 0) + line.text.trim().length);
    }
  let best = 0;
  let bestWeight = 0;
  for (const [size, weight] of weights)
    if (weight > bestWeight) {
      best = size;
      bestWeight = weight;
    }
  return best;
}

/** The line of each page nearest the page edge: a page that shows the same text twice (a large copy in the body, a small one in the footer) still has one running line. */
function nearestPerPage(group: readonly Candidate[]): Candidate[] {
  const best = new Map<number, Candidate>();
  for (const c of group) {
    const kept = best.get(c.page);
    if (!kept || (c.where === 'header' ? c.line.y < kept.line.y : c.line.y > kept.line.y)) best.set(c.page, c);
  }
  return [...best.values()];
}

const keyOf = (text: string): string => text.replace(DIGITS, '#').replace(/\s+/g, ' ').trim().toLowerCase();

function bandOf(line: DocxSourceLine, page: DocxSourcePage): Where | null {
  if (!page.height) return null;
  if (line.y + line.height <= page.height * BAND) return 'header';
  if (line.y >= page.height * (1 - BAND)) return 'footer';
  return null;
}

/** A picture at least this share of the page tall is a frame or a letterhead, not a card. */
const FRAME_SHARE = 0.9;
/** Pages on which a text must sit on a card to count as the card's everywhere. */
const CARD_PAGES = 2;

/**
 * The line sits on a picture or a filled box that reaches out of the edge band: a card that starts
 * near the top of many pages repeats its status badge there, but the badge belongs to the card.
 */
function onCard(line: DocxSourceLine, page: DocxSourcePage, where: Where): boolean {
  const middle = line.y + line.height / 2;
  const top = page.height * BAND;
  const bottom = page.height * (1 - BAND);
  const boxes = [...(page.pictures ?? []).filter(picture => picture.behind), ...(page.shapes ?? []).filter(shape => !shape.line && shape.fill)];
  return boxes.some(box => {
    const end = box.y + box.height;
    const holds = middle > box.y && middle < end && line.x >= box.x - 1 && line.x + line.width <= box.x + box.width + 1;
    const intoBody = where === 'header' ? end > top : box.y < bottom;
    return holds && intoBody && box.height < page.height * FRAME_SHARE;
  });
}

function alignOfRunning(line: DocxSourceLine, page: DocxSourcePage): DocxAlign {
  const gapLeft = line.x;
  const gapRight = page.width - (line.x + line.width);
  if (Math.abs(gapLeft - gapRight) < page.width * 0.04) return 'center';
  return gapLeft > gapRight ? 'right' : 'left';
}

/**
 * The header or footer line for a group of repeated lines, or null when the group cannot be written
 * as one: a number that changes from page to page and is neither the page number nor the page count
 * (or is zero-padded, as a Bates number is, which Word's PAGE field cannot show) would come out the
 * same on every page, so those lines stay in the body of their pages.
 */
function lineOf(group: Candidate[], pages: readonly DocxSourcePage[]): DocxHeaderLine | null {
  const first = group[0];
  const page = pages[first.page];
  const numbers = (c: Candidate) => c.line.text.trim().match(DIGITS) ?? [];
  const parts: DocxHeaderLine['parts'][number][] = [];
  const pieces = first.line.text.trim().split(DIGITS);
  const groups = numbers(first);
  for (let index = 0; index < pieces.length; index++) {
    const piece = pieces[index];
    if (piece) parts.push({ text: piece });
    const digits = groups[index];
    if (digits === undefined) continue;
    const texts = group.map(c => numbers(c)[index] ?? '');
    const column = texts.map(valueOf);
    const padded = texts.some(text => text.length > 1 && /^[0٠]/.test(text));
    if (!padded && group.every((c, i) => column[i] === c.page + 1)) parts.push({ field: 'PAGE' });
    else if (!padded && column.every(v => v === pages.length)) parts.push({ field: 'NUMPAGES' });
    else if (texts.every(text => text === digits)) parts.push({ text: digits });
    else return null;
  }
  const runs = mergeRuns(runsOfLine(first.line));
  const look = { ...(runs[0] ?? { text: '', size: first.line.size }), text: '', size: first.line.size };
  return {
    look,
    parts,
    align: alignOfRunning(first.line, page),
    dir: first.line.dir,
    x: first.line.x,
    width: first.line.width,
    pageWidth: page.width,
    height: first.line.height,
    edge: Math.max(
      0,
      first.where === 'header' ? first.line.y : page.height - (first.line.y + first.line.height)
    ),
  };
}

/**
 * Takes the lines that repeat at the top or bottom of the pages out of their bodies: text that
 * returns on most pages (a running title) and page numbers ("2", "Page 2 of 5"). They come back as
 * header and footer lines, with the page number and count as fields, so the Word document does not
 * carry them as body text on every page. A repeated line set larger than the body text is a page
 * heading and stays on its page.
 */
export function splitRunningText(pages: readonly DocxSourcePage[]): {
  body: DocxSourcePage[];
  running: DocxRunningText;
  /** Set when some pages have a header or footer of their own: each page's running text, the shared lines included. */
  perPage?: DocxRunningText[];
} {
  const found: Candidate[] = [];
  const carded = new Map<string, number>();
  pages.forEach((page, index) => {
    for (const line of page.lines) {
      const where = bandOf(line, page);
      const text = line.text.trim();
      if (!where || !text) continue;
      const key = keyOf(text);
      const id = `${where}|${key}`;
      if (onCard(line, page, where)) carded.set(id, (carded.get(id) ?? 0) + 1);
      else found.push({ page: index, line, where, key });
    }
  });
  // A text seen on cards on a few pages is the cards' on the others too, where no picture was cut for them.
  const candidates = found.filter(c => (carded.get(`${c.where}|${c.key}`) ?? 0) < CARD_PAGES);
  const byKey = new Map<string, Candidate[]>();
  for (const c of candidates) {
    const id = `${c.where}|${c.key}`;
    byKey.set(id, [...(byKey.get(id) ?? []), c]);
  }
  const needed = Math.max(2, Math.ceil(pages.length * REPEAT_SHARE));
  const bodySize = bodyTextSize(pages);
  const taken = new Set<DocxSourceLine>();
  const header: DocxHeaderLine[] = [];
  const footer: DocxHeaderLine[] = [];
  for (const all of byKey.values()) {
    const group = nearestPerPage(all);
    const distinct = new Set(group.map(c => c.page)).size;
    const numberOnly = PAGE_NUMBER_ONLY.test(group[0].line.text);
    const lone = group.length === 1 && numberOnly && group[0].where === 'footer';
    if (distinct !== group.length || (!lone && distinct < needed)) continue;
    if (bodySize && group.some(c => c.line.size > bodySize * HEADING_SHARE)) continue;
    const running = lineOf(group, pages);
    if (!running) continue;
    group.forEach(c => taken.add(c.line));
    (group[0].where === 'header' ? header : footer).push(running);
  }
  const byHeight = (a: DocxHeaderLine, b: DocxHeaderLine) => b.edge - a.edge;
  const own = ownRunning(pages, candidates, taken, bodySize);
  header.sort((a, b) => a.edge - b.edge);
  footer.sort(byHeight);
  return {
    body: pages.map(page => ({ ...page, lines: page.lines.filter(line => !taken.has(line)) })),
    running: { header, footer },
    perPage: own
      ? pages.map((_, index) => ({
          header: [...header, ...(own.get(index)?.header ?? [])].sort((a, b) => a.edge - b.edge),
          footer: [...footer, ...(own.get(index)?.footer ?? [])].sort(byHeight),
        }))
      : undefined,
  };
}

/** Pages whose copy of a line must sit at the same height for the line to count as fixed to the page rather than flowing text. */
const SAME_HEIGHT = 1.5;

/**
 * Whether the same text sits at the same place on at least VARIANT_PAGES pages of the group: body
 * text near the edge flows to a different height from page to page, a footer does not, even when it
 * is set as large as the body text.
 */
function holdsPlace(group: readonly Candidate[]): boolean {
  const heights = new Map<number, number>();
  for (const c of group) {
    const slot = Math.round(c.line.y / SAME_HEIGHT);
    heights.set(slot, (heights.get(slot) ?? 0) + 1);
  }
  return Math.max(...heights.values()) >= VARIANT_PAGES;
}

/**
 * The header and footer lines that only some pages have: a line with the very same text (numbers included) on at least
 * VARIANT_PAGES pages (and a quarter of them) anchors a page's own header or footer, which then takes
 * every line of that page's band at or beyond the anchor (the rest of an address block that differs
 * a little from page to page). The lines are marked taken so they leave the body. Null when no line anchors.
 */
function ownRunning(
  pages: readonly DocxSourcePage[],
  candidates: readonly Candidate[],
  taken: Set<DocxSourceLine>,
  bodySize: number
): Map<number, { header: DocxHeaderLine[]; footer: DocxHeaderLine[] }> | null {
  const left = candidates.filter(c => !taken.has(c.line));
  const groups = new Map<string, Candidate[]>();
  for (const c of left) {
    const id = `${c.where}|${c.line.text.replace(/\s+/g, ' ').trim()}`;
    groups.set(id, [...(groups.get(id) ?? []), c]);
  }
  const needed = Math.max(VARIANT_PAGES, Math.ceil(pages.length * VARIANT_SHARE));
  const anchors = new Map<string, number>();
  const pinned = new Set<string>();
  for (const all of groups.values()) {
    const group = nearestPerPage(all);
    const distinct = new Set(group.map(c => c.page)).size;
    if (distinct !== group.length || distinct < needed) continue;
    const pinnedGroup = holdsPlace(group);
    if (bodySize && group.some(c => c.line.size >= bodySize * SMALLER_THAN_BODY) && !pinnedGroup) continue;
    for (const c of group) {
      const id = `${c.page}|${c.where}`;
      if (pinnedGroup) pinned.add(id);
      const reach = c.where === 'header' ? c.line.y + c.line.height : c.line.y;
      const best = anchors.get(id);
      anchors.set(id, best === undefined ? reach : c.where === 'header' ? Math.max(best, reach) : Math.min(best, reach));
    }
  }
  if (!anchors.size) return null;
  const out = new Map<number, { header: DocxHeaderLine[]; footer: DocxHeaderLine[] }>();
  for (const c of left) {
    const reach = anchors.get(`${c.page}|${c.where}`);
    const bodySized = !!bodySize && c.line.size >= bodySize * SMALLER_THAN_BODY;
    if (reach === undefined || (bodySized && !pinned.has(`${c.page}|${c.where}`))) continue;
    const inside = c.where === 'header' ? c.line.y + c.line.height <= reach + 1 : c.line.y >= reach - 1;
    if (!inside) continue;
    const line = lineOf([c], pages);
    if (!line) continue;
    taken.add(c.line);
    const entry = out.get(c.page) ?? { header: [], footer: [] };
    entry[c.where].push(line);
    out.set(c.page, entry);
  }
  return out.size ? out : null;
}
