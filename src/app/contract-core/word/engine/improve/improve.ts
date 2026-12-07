import type { Editor } from '../editor';
import { ensureTableStyle } from '../table-styles';
import { findEmptySpace, tidyEmptySpace } from './empty-space';
import { IMPROVE_KINDS, TABLE_DESIGNS } from './improve.constants';
import { ImproveKind } from './improve.enum';
import type { ImproveCounts, ImproveOptions, TouchParagraph } from './improve.types';
import { clearOddSpacing, findOddSpacing } from './line-spacing';
import { findMixedFonts, unifyFonts } from './mixed-fonts';
import { findFixedRows, relaxFixedRows } from './row-heights';
import { findTables, restyleTables } from './table-designs';

/** Finds what one fix would change in the body and, given `touch`, changes it. Returns how many places. */
function run(ed: Editor, kind: ImproveKind, touch: TouchParagraph | null, options: ImproveOptions = {}): number {
  const body = ed.doc.body;
  switch (kind) {
    case ImproveKind.Rows: {
      const found = findFixedRows(body);
      return touch ? relaxFixedRows(found, touch) : found.length;
    }
    case ImproveKind.Spacing: {
      const found = findOddSpacing(body, ed.doc.styles);
      return touch ? clearOddSpacing(found, touch) : found.length;
    }
    case ImproveKind.Empty: {
      const found = { emptyRuns: findEmptySpace(body).emptyRuns, spaceRuns: [] };
      return touch ? tidyEmptySpace(found, touch) : found.emptyRuns.reduce((n, r) => n + r.extra.length, 0);
    }
    case ImproveKind.Spaces: {
      const found = { emptyRuns: [], spaceRuns: findEmptySpace(body).spaceRuns };
      return touch ? tidyEmptySpace(found, touch) : found.spaceRuns.length;
    }
    case ImproveKind.Fonts: {
      const found = findMixedFonts(body, ed.doc.styles).fixes;
      return touch ? unifyFonts(found, touch) : found.length;
    }
    case ImproveKind.Tables: {
      const found = findTables(body);
      return touch ? restyleTables(found, options.tableStyle!, touch) : found.length;
    }
  }
}

/** What each fix would change in the document's body; nothing is edited. */
export function scanImprovements(ed: Editor): ImproveCounts {
  return Object.fromEntries(IMPROVE_KINDS.map(kind => [kind, run(ed, kind, null)])) as ImproveCounts;
}

/** How many places the given fixes would change together. */
export function countImprovements(ed: Editor, kinds: readonly ImproveKind[]): number {
  return kinds.reduce((n, kind) => n + run(ed, kind, null), 0);
}

/**
 * Applies the chosen fixes to the body as one undo step and returns how many places changed. Each
 * fix looks at the document as the fixes before it left it. Tables are redesigned only with one of
 * TABLE_DESIGNS. Nothing is recorded when nothing would change, or while changes are tracked,
 * which could not record these edits.
 */
export function applyImprovements(ed: Editor, kinds: readonly ImproveKind[], options: ImproveOptions = {}): number {
  const style = options.tableStyle;
  const designed = !!style && TABLE_DESIGNS.includes(style);
  const chosen = IMPROVE_KINDS.filter(kind => kinds.includes(kind) && (kind !== ImproveKind.Tables || designed));
  if (ed.isTracking || !countImprovements(ed, chosen)) return 0;
  let n = 0;
  ed.group(() => {
    if (chosen.includes(ImproveKind.Tables)) ed.doc.editDefs(d => ensureTableStyle(d.styles(), style!));
    ed.editBody(touch => {
      for (const kind of chosen) n += run(ed, kind, touch, options);
    });
  });
  return n;
}
