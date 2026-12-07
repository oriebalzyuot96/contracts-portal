import { DocxDocument } from './document';
import { Editor } from './editor';
import { LayoutEngine, LayoutResult } from './layout';

/**
 * Debug check for incremental pagination, used by the layout equivalence tests: a layout must
 * equal a fresh full layout of the same document page for page. Installed on globalThis only when
 * the page address carries ?layoutcheck.
 */
export interface LayoutProbe {
  editor: Editor;
  /** Differences from a fresh full layout; empty when they agree. */
  check(): string[];
  /** Pages laid out again by the last layout and pages reused. */
  work(): { from: number; to: number; reused: number };
}

/** Each page as its size and its body content: line ranges per paragraph and table rows. */
export function pageRanges(r: LayoutResult): string[] {
  return r.pages.map((p) => {
    const parts = [`${p.width}x${p.height}`];
    for (const d of p.draws) {
      if (d.t === 'line' && !d.story) parts.push(`${d.para.id}:${d.line.start}-${d.line.end}`);
      else if (d.t === 'handle' && d.axis === 'row') parts.push(`row${d.table}.${d.index}`);
    }
    return parts.join(' ');
  });
}

/** Pages kept from before a definitions edit carry the version they were drawn with; their drawing is the same. */
const stripVersion = (key: string) => key.replace(/\|\d+$/, "");

export function layoutDiff(doc: DocxDocument, current: LayoutResult): string[] {
  const fresh = new LayoutEngine(doc).layout();
  const out: string[] = [];
  if (fresh.pages.length !== current.pages.length) out.push(`pages ${current.pages.length} != ${fresh.pages.length}`);
  const a = pageRanges(current);
  const b = pageRanges(fresh);
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) out.push(`page ${i + 1} ranges: ${a[i].slice(0, 160)} != ${b[i].slice(0, 160)}`);
    else if (stripVersion(current.pages[i].key) !== stripVersion(fresh.pages[i].key)) out.push(`page ${i + 1} drawing: ${firstDifference(current.pages[i].key, fresh.pages[i].key)}`);
    if (current.pages[i].index !== i) out.push(`page ${i + 1} has index ${current.pages[i].index}`);
  }
  return out.slice(0, 20);
}

export function layoutCheckWanted(): boolean {
  return new URLSearchParams(globalThis.location?.search ?? '').has('layoutcheck');
}

export function installLayoutProbe(probe: LayoutProbe | null) {
  (globalThis as { wceLayout?: LayoutProbe | null }).wceLayout = probe;
}

function firstDifference(a: string, b: string): string {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return `${a.slice(Math.max(0, i - 60), i + 60)} != ${b.slice(Math.max(0, i - 60), i + 60)}`;
}
