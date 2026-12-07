/**
 * Document tools of the PDF editor that work on the whole file: page ranges, extracting pages,
 * optimising, comparing two documents, reading the document's bookmarks, and the version history
 * kept while editing. Pure helpers here; the panel and the editor do the showing and the saving.
 */
import type { PdfRect } from './models/geometry-pdf-rect.model';
import type { DiffKind } from './types/tools-diff-kind.types';
import type { PageDifference } from './models/tools-page-difference.model';
import type { OutlineEntry } from './models/tools-outline-entry.model';
import type { PdfOutlineNode } from './models/tools-pdf-outline-node.model';
import type { DocumentVersion } from './models/tools-document-version.model';
import { deliverBlob } from './features/image-tools/file-saver';

/** Arabic-Indic digits, the Arabic comma and dashes as the ASCII the range parser reads. */
function normalizeRangeText(input: string): string {
  return input
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[–—،]/g, m => (m === '،' ? ',' : '-'));
}

/** The file name for extracted pages: "1-3, ٥" gives pages-1-3_5.pdf. */
export function extractFileName(input: string): string {
  const label = normalizeRangeText(input)
    .replace(/[^0-9,-]/g, '')
    .replace(/,/g, '_');
  return `pages-${label || 'extract'}.pdf`;
}

/**
 * Pages a person typed, like "1-3, 5, 8-", as 0-based indexes in order without repeats. Pages past
 * the end are dropped; an open range ("8-") runs to the last page. Null when nothing valid is left.
 */
export function parsePageRanges(input: string, count: number): number[] | null {
  const pages = new Set<number>();
  const normalized = normalizeRangeText(input);
  for (const raw of normalized.split(',')) {
    const part = raw.trim();
    if (!part) continue;
    const match = /^(\d+)?\s*(-)?\s*(\d+)?$/.exec(part);
    if (!match || (!match[1] && !match[3])) return null;
    const from = match[1] ? +match[1] : 1;
    const to = match[2] ? (match[3] ? +match[3] : count) : from;
    if (from < 1 || to < from) return null;
    for (let page = from; page <= Math.min(to, count); page++) pages.add(page - 1);
  }
  return pages.size ? [...pages].sort((a, b) => a - b) : null;
}

/** A new PDF of just these pages (0-based), in this order. */
export async function extractPages(
  bytes: Uint8Array,
  pages: readonly number[]
): Promise<Uint8Array> {
  const { PdfDocument } = await import('@contract-core/pdf-library');
  const source = await PdfDocument.load(bytes, { ignoreEncryption: true });
  const target = await PdfDocument.create();
  const copies = await target.copyPages(source, [...pages]);
  copies.forEach(page => target.addPage(page));
  return target.save();
}

/**
 * The same document saved compactly (object streams, unused objects dropped). Null when that would
 * not make it smaller, so the original is kept.
 */
export async function optimizePdf(bytes: Uint8Array): Promise<Uint8Array | null> {
  const { PdfDocument } = await import('@contract-core/pdf-library');
  const doc = await PdfDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const compact = await doc.save({ useObjectStreams: true, addDefaultPage: false, dedupe: true });
  return compact.length < bytes.length ? compact : null;
}
/** Line-by-line difference (longest common subsequence), comparing lines with spacing normalised. */
export function diffLines(
  before: readonly string[],
  after: readonly string[]
): { kind: DiffKind; text: string }[] {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  const a = before.map(norm);
  const b = after.map(norm);
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0)
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const out: { kind: DiffKind; text: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: 'same', text: after[j] });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      out.push({ kind: 'removed', text: before[i++] });
    } else {
      out.push({ kind: 'added', text: after[j++] });
    }
  }
  while (i < a.length) out.push({ kind: 'removed', text: before[i++] });
  while (j < b.length) out.push({ kind: 'added', text: after[j++] });
  return out;
}
/** Compares two documents page by page (text only); pages that read the same are left out. */
export function compareDocuments(
  open: readonly (readonly string[])[],
  other: readonly (readonly string[])[]
): PageDifference[] {
  const result: PageDifference[] = [];
  for (let page = 0; page < Math.max(open.length, other.length); page++) {
    const diff = diffLines(other[page] ?? [], open[page] ?? []);
    const added = diff.filter(d => d.kind === 'added' && d.text.trim()).map(d => d.text);
    const removed = diff.filter(d => d.kind === 'removed' && d.text.trim()).map(d => d.text);
    if (added.length || removed.length) result.push({ page, added, removed });
  }
  return result;
}

/**
 * Where added lines sit on a page: each added text matched to the first line not yet used that
 * reads the same (spacing normalised). Texts with no matching line are left out.
 */
export function markAddedLines<T extends PdfRect & { readonly text: string }>(
  lines: readonly T[],
  added: readonly string[]
): PdfRect[] {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  const used = new Set<number>();
  const marks: PdfRect[] = [];
  for (const text of added) {
    const wanted = norm(text);
    const index = lines.findIndex((line, i) => !used.has(i) && norm(line.text) === wanted);
    if (index < 0) continue;
    used.add(index);
    const { x, y, width, height } = lines[index];
    marks.push({ x, y, width, height });
  }
  return marks;
}

/** Reads the document's bookmarks through pdf.js, resolving each to its page. */
export async function readOutline(doc: {
  getOutline(): Promise<PdfOutlineNode[] | null>;
  getDestination(id: string): Promise<unknown[] | null>;
  getPageIndex(ref: unknown): Promise<number>;
}): Promise<OutlineEntry[]> {
  const nodes = (await doc.getOutline()) ?? [];
  const resolve = async (node: PdfOutlineNode): Promise<OutlineEntry> => {
    let page: number | null = null;
    try {
      const dest = typeof node.dest === 'string' ? await doc.getDestination(node.dest) : node.dest;
      const ref = Array.isArray(dest) ? dest[0] : null;
      if (typeof ref === 'number') page = ref;
      else if (ref) page = await doc.getPageIndex(ref);
    } catch {
      page = null;
    }
    return {
      title: node.title || '—',
      page,
      children: await Promise.all((node.items ?? []).map(resolve)),
    };
  };
  return Promise.all(nodes.map(resolve));
}
/**
 * The versions kept while editing: the state before each page change, newest first, at most
 * `limit` (and at most `maxBytes` in all, oldest dropped first), so a big file cannot fill memory.
 */
export class VersionHistory {
  private list: DocumentVersion[] = [];
  private next = 1;

  constructor(
    private readonly limit = 12,
    private readonly maxBytes = 150 * 1024 * 1024
  ) {}

  get versions(): readonly DocumentVersion[] {
    return this.list;
  }

  add(label: string, bytes: Uint8Array, pages: number, at = new Date()): DocumentVersion {
    const version: DocumentVersion = { id: this.next++, label, at, bytes, pages };
    this.list = [version, ...this.list].slice(0, this.limit);
    let total = 0;
    this.list = this.list.filter(v => (total += v.bytes.length) <= this.maxBytes || v === version);
    return version;
  }

  get(id: number): DocumentVersion | undefined {
    return this.list.find(v => v.id === id);
  }

  clear(): void {
    this.list = [];
  }
}

/** Saves bytes as a file through a temporary link (the browser's own download). */
export function saveFile(bytes: Uint8Array, name: string, type = 'application/pdf'): void {
  deliverBlob(bytes, name, type);
}
