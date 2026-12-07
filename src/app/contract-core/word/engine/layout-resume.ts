import { Block } from './model';

/** True when layout may reuse draws aimed at `expected`: same object, or undo restored the same id. */
export function sameBodyBlock(expected: Block, got: Block): boolean {
  return expected === got || (expected.type === got.type && expected.id === got.id);
}

/**
 * What a page started with, so pagination can start again at that page after an edit and can
 * recognise the same start later on. `sig` is null for a page that cannot be resumed cleanly: one
 * that starts inside a split table row, inside a paragraph re-broken around objects, with repeated
 * table header rows, after keep-with-next pulled lines over, or inside balanced columns.
 */
export interface PageMark {
  sig: string | null;
  /** Body index of the block the page starts with. */
  blk: number;
  /** Line start offset in that paragraph, or row index in that table. */
  from: number;
  /** Section index. */
  k: number;
  first: boolean;
  lineNo: number;
  /** The line count goes on from the page before: no restart of the count at the top of this page. */
  chained: boolean;
  /** The line count restarts partway down this page. */
  cut: boolean;
  suppress: boolean;
  /** Highest body block index the paginator looked at while this page was being filled. */
  seen: number;
  /** The page starts with repeated table header rows, which a resume has to place again. */
  hdr: boolean;
}

/** The inputs a layout depends on, compared between edits. */
export interface LayoutInputs {
  /** One signature per body block: identity, revision, list label and comment depth. */
  sigs: string[];
  blocks: Block[];
  /** Everything outside the body blocks: definitions, notes, headers, display settings. */
  global: string;
  /** Section properties, one per section, in order. */
  sects: string[];
  /** Body index of each section's first block. */
  starts: number[];
  /** Revisions of the paragraphs of each note ("n:fn:1") and header or footer part ("h:rId5"). */
  parts: Map<string, string>;
}

export type ResumePlan =
  | { kind: 'same' }
  | { kind: 'full' }
  /**
   * Paginate again from `page`; pages whose start matches the old layout after `suffix` are reused.
   * `tailSync` false after undo rolls a block revision back and stale tail marks must not match.
   */
  | { kind: 'resume'; page: number; suffix: number; delta: number; parts?: Set<string>; tailSync?: boolean };

/**
 * Where pagination must start again after an edit. Pages before the first one that looked at a
 * changed block are kept; the page chosen must have a clean start. Changes outside the body
 * blocks, to the first section's properties, or block identities (undo restores copies) lay out
 * everything again.
 */
export function planResume(
  prev: LayoutInputs | null,
  marks: PageMark[],
  now: LayoutInputs,
  firstChangedRow: (blk: number) => number | null = () => null,
  /** First page that shows one of the changed parts; -1 when none does, null when that cannot be told. */
  firstPartPage: (parts: Set<string>) => number | null = () => null
): ResumePlan {
  if (!prev || prev.global !== now.global || !marks.length) return { kind: 'full' };
  const parts = new Set<string>();
  for (const [k, v] of now.parts) if (prev.parts.get(k) !== v) parts.add(k);
  for (const k of prev.parts.keys()) if (!now.parts.has(k)) parts.add(k);
  // Pages that show a changed note are only found by laying them out, so no page may end the pass early.
  const noteChanged = [...parts].some(k => k.startsWith('n:'));
  let partPage = -1;
  if (parts.size) {
    const first = firstPartPage(parts);
    if (first === null) return { kind: 'full' };
    partPage = first;
  }
  const a = prev.sigs;
  const b = now.sigs;
  const min = Math.min(a.length, b.length);
  let changed = 0;
  while (changed < min && a[changed] === b[changed]) changed++;
  let suffix = 0;
  while (suffix < min - changed && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
  // Unchanged blocks keep the same id so page draws still point at them; undo may replace the array.
  for (let i = 0; i < changed; i++) if (!sameBodyBlock(prev.blocks[i], now.blocks[i])) return { kind: 'full' };
  for (let i = 1; i <= suffix; i++) {
    const pi = prev.blocks.length - i;
    const ni = now.blocks.length - i;
    if (!sameBodyBlock(prev.blocks[pi], now.blocks[ni])) return { kind: 'full' };
  }
  let section = 0;
  while (
    section < prev.sects.length &&
    section < now.sects.length &&
    prev.sects[section] === now.sects[section]
  )
    section++;
  const sectionsSame = section === prev.sects.length && section === now.sects.length;
  if (changed === a.length && changed === b.length && sectionsSame) {
    if (partPage < 0) return { kind: 'same' };
    let page = partPage;
    while (page > 0 && !marks[page].sig) page--;
    return { kind: 'resume', page, suffix: noteChanged ? b.length : 0, delta: 0, parts };
  }
  if (!sectionsSame) {
    // New section properties change every page of the section, and the type of a section can
    // change how the columns of the section before it are balanced.
    if (section === 0) return { kind: 'full' };
    changed = Math.min(changed, Math.max(0, now.starts[section] - 1));
  }
  let page = marks.findIndex(m => m.seen >= changed);
  if (page < 0) page = marks.length - 1;
  // Inside an edited table, start at the last page that begins at or before the first changed row.
  const row = changed < b.length && changed < a.length ? firstChangedRow(changed) : null;
  if (row !== null && sectionsSame) {
    for (let p = marks.length - 1; p > page; p--) {
      const m = marks[p];
      if (m.blk === changed && m.sig && m.from <= row) {
        page = p;
        break;
      }
    }
  }
  if (partPage >= 0) page = Math.min(page, partPage);
  while (page > 0 && !marks[page].sig) page--;
  return {
    kind: 'resume',
    page,
    suffix: noteChanged ? b.length : b.length - suffix,
    delta: b.length - a.length,
    ...(parts.size ? { parts } : {}),
  };
}

/**
 * Thrown out of pagination when a new page starts exactly like a page of the old layout, but for
 * `lines` more lines counted before it, which move the old pages' line numbers on.
 */
export class SyncHit {
  constructor(
    readonly newPage: number,
    readonly oldPage: number,
    readonly lines = 0
  ) {}
}

/** Thrown when a resume point cannot be found again in the blocks; the caller lays out in full. */
export const RESUME_FAILED = new Error('resume point not found');

/** Thrown out of pagination when a page starts cleanly after the deadline of a layout in steps. */
export class PauseHit {
  constructor(readonly page: number) {}
}
