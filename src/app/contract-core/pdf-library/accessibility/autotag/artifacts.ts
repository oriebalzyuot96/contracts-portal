/**
 * Content that is not part of the document's meaning: running headers and footers (the same text,
 * the page's own number aside, at the same place on several pages, set no larger than body text
 * and among the lines nearest the top or bottom edge), page numbers, and images repeated at the
 * same place (letterhead logos).
 */
import type { PdfStream } from '../../objects';
import type { PageScan } from '../../types/accessibility-autotag.types';
import { AtomKind } from '../../enums/accessibility-atom-kind.enum';
import { ArtifactReason } from '../../enums/accessibility-autotag-report.enum';
import { toView } from './page-scan';
import { lineSize } from './tables';
import type { Occurrence } from '../../models/accessibility-occurrence.model';

/** Share of the page height counted as the top or bottom margin. */
const MARGIN = 0.12;
const POSITION_TOLERANCE = 4;
const PAGE_NUMBER =
  /^[-–—\s]*(page|p\.|صفحة|الصفحة)?\s*[\d٠-٩۰-۹]+\s*((of|من|\/|-)\s*[\d٠-٩۰-۹]+)?[-–—\s]*$/i;

/** Lines nearest the top or bottom edge that may be running text. */
const EDGE_LINES = 2;

const DIGITS = '0123456789';
const toWestern = (text: string) =>
  text.replace(/[٠-٩۰-۹]/g, d => DIGITS[(d.charCodeAt(0) - (d >= '۰' ? 0x6f0 : 0x660)) % 10]);

/** The text with the page's own number (as a whole number) replaced, for comparing pages. */
function normalize(text: string, pageNumber: number): string {
  return toWestern(text)
    .replace(/\d+/g, n => (Number(n) === pageNumber ? '#' : n))
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** The pages needed for something to count as repeated: half of them, and at least two. */
const repeatThreshold = (pages: number) => Math.max(2, Math.ceil(pages / 2));
function repeated(groups: Map<string, Occurrence[]>, pages: number): Occurrence[] {
  const out: Occurrence[] = [];
  for (const list of groups.values()) {
    if (new Set(list.map(o => o.page)).size < repeatThreshold(pages)) continue;
    const ys = list.map(o => o.y).sort((a, b) => a - b);
    const xs = list.map(o => o.x).sort((a, b) => a - b);
    const y = ys[ys.length >> 1];
    const x = xs[xs.length >> 1];
    const near = list.filter(
      o => Math.abs(o.y - y) <= POSITION_TOLERANCE && Math.abs(o.x - x) <= 3 * POSITION_TOLERANCE
    );
    if (new Set(near.map(o => o.page)).size >= repeatThreshold(pages)) out.push(...near);
  }
  return out;
}

/** For each page, the lines (by index) that are running headers, footers or page numbers. */
export function findRunningText(
  scans: readonly PageScan[],
  bodySize: number
): Map<number, Map<number, ArtifactReason>> {
  const result = new Map<number, Map<number, ArtifactReason>>();
  const groups = new Map<string, Occurrence[]>();
  const mark = (page: number, line: number, reason: ArtifactReason) => {
    let lines = result.get(page);
    if (!lines) result.set(page, (lines = new Map()));
    if (!lines.has(line)) lines.set(line, reason);
  };
  for (const scan of scans) {
    const boxes = scan.lines.map(line => toView(scan, line.bbox));
    const order = boxes.map((_, i) => i).sort((a, b) => boxes[a].y - boxes[b].y);
    const edge = new Set([...order.slice(0, EDGE_LINES), ...order.slice(-EDGE_LINES)]);
    scan.lines.forEach((line, index) => {
      const box = boxes[index];
      const top = box.y < MARGIN * scan.height;
      const bottom = box.y + box.height > (1 - MARGIN) * scan.height;
      if ((!top && !bottom) || !edge.has(index) || lineSize(scan, line) > 1.05 * bodySize) return;
      const text = line.text.trim();
      if (!text) return;
      if (PAGE_NUMBER.test(text)) {
        mark(scan.index, index, ArtifactReason.PageNumber);
        return;
      }
      const key = `${top ? 't' : 'b'}|${normalize(text, scan.index + 1)}`;
      let list = groups.get(key);
      if (!list) groups.set(key, (list = []));
      list.push({ page: scan.index, line: index, y: box.y, x: box.x });
    });
  }
  for (const o of repeated(groups, scans.length)) mark(o.page, o.line, ArtifactReason.HeaderFooter);
  return result;
}

/** For each page, the image atoms that show the same image at the same place as other pages. */
export function findRepeatedImages(scans: readonly PageScan[]): Map<number, Set<number>> {
  const ids = new Map<PdfStream, number>();
  const groups = new Map<string, Occurrence[]>();
  for (const scan of scans) {
    scan.atoms.forEach((atom, index) => {
      if (atom.kind !== AtomKind.Image || !atom.image || !atom.bounds) return;
      let id = ids.get(atom.image);
      if (id === undefined) ids.set(atom.image, (id = ids.size));
      const box = toView(scan, atom.bounds);
      const key = `${id}|${Math.round(box.width / 2)}|${Math.round(box.height / 2)}`;
      let list = groups.get(key);
      if (!list) groups.set(key, (list = []));
      list.push({ page: scan.index, line: index, y: box.y, x: box.x });
    });
  }
  const result = new Map<number, Set<number>>();
  for (const o of repeated(groups, scans.length)) {
    let set = result.get(o.page);
    if (!set) result.set(o.page, (set = new Set()));
    set.add(o.line);
  }
  return result;
}
