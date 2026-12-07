/** Formatted disk pages (FKP, 512 bytes) for characters and paragraphs, and the bin tables that name them. */
import { ByteSink } from './write-bytes';
import type { Span } from './write-story';

export const PAGE = 512;
const CHP_BX = 1;
const PAP_BX = 13;

export interface Fkp {
  page: Uint8Array;
  firstFc: number;
  lastFc: number;
}

interface Entry {
  fc: number;
  props: Uint8Array | null;
}

/** Packs entries into pages: the fc of each entry's start, and the end of the last one. */
function pack(entries: Entry[], endFc: number, bx: number, data: (e: Entry) => Uint8Array): Fkp[] {
  const pages: Fkp[] = [];
  let i = 0;
  while (i < entries.length) {
    const used: { entry: Entry; bytes: Uint8Array }[] = [];
    let size = 0;
    while (i + used.length < entries.length) {
      const entry = entries[i + used.length];
      const bytes = entry.props ? data(entry) : new Uint8Array(0);
      const n = used.length + 1;
      if (used.length && (n + 1) * 4 + n * bx + 2 + size + bytes.length > PAGE) break;
      used.push({ entry, bytes });
      size += bytes.length;
    }
    const last = i + used.length >= entries.length;
    const lastFc = last ? endFc : entries[i + used.length].fc;
    const out = new Uint8Array(PAGE);
    const v = new DataView(out.buffer);
    used.forEach((u, k) => v.setUint32(k * 4, u.entry.fc, true));
    v.setUint32(used.length * 4, lastFc, true);
    let end = PAGE - 2;
    used.forEach((u, k) => {
      if (!u.bytes.length) return;
      const off = end - u.bytes.length;
      out.set(u.bytes, off);
      out[(used.length + 1) * 4 + k * bx] = off / 2;
      end = off;
    });
    out[PAGE - 1] = used.length;
    pages.push({ page: out, firstFc: used[0].entry.fc, lastFc });
    i += used.length;
  }
  return pages;
}

/** Character formatting pages over the story: runs without formatting have no entry data. */
export function chpFkps(spans: Span[], total: number, fcOf: (cp: number) => number): Fkp[] {
  const entries: Entry[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.start > at) entries.push({ fc: fcOf(at), props: null });
    entries.push({ fc: fcOf(s.start), props: s.props });
    at = s.end;
  }
  if (at < total) entries.push({ fc: fcOf(at), props: null });
  return pack(entries, fcOf(total), CHP_BX, e => {
    const p = e.props!;
    const out = new Uint8Array(1 + p.length + ((1 + p.length) & 1));
    out[0] = p.length;
    out.set(p, 1);
    return out;
  });
}

/** Paragraph formatting pages: each entry is the style index and property modifiers of a paragraph. */
export function papFkps(spans: Span[], fcOf: (cp: number) => number): Fkp[] {
  const entries = spans.map(s => ({ fc: fcOf(s.start), props: s.props }));
  const total = spans.length ? fcOf(spans[spans.length - 1].end) : 0;
  return pack(entries, total, PAP_BX, e => {
    const p = e.props!;
    const cb = Math.ceil((p.length + 1) / 2);
    if (cb > 255) throw new Error('A paragraph has more formatting than a page of the file can hold');
    const out = new Uint8Array(cb * 2);
    out[0] = cb;
    out.set(p, 1);
    return out;
  });
}

/** A PlcBte: the first fc of each page, the end of the last, and the page numbers. */
export function binTable(pages: Fkp[], firstPage: number): Uint8Array {
  const out = new ByteSink();
  for (const p of pages) out.u32(p.firstFc);
  out.u32(pages.length ? pages[pages.length - 1].lastFc : 0);
  pages.forEach((_, i) => out.u32(firstPage + i));
  return out.toBytes();
}
