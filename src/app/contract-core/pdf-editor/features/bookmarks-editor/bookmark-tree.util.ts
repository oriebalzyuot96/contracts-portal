import type { TocEntry } from '../../types/page-numbering.types';
import { subtreeEnd } from '../page-numbering/toc.util';
import { type TocEdit } from '../../models/page-numbering-toc-edit.model';
import { BookmarkAction } from '../../enums/bookmarks-editor-bookmark-action.enum';
import { DropPlace } from '../../enums/bookmarks-editor-drop-place.enum';

/** Whether the entry at `index` lies inside the branch that starts at `root` (the root included). */
export function inBranch(entries: readonly TocEntry[], root: number, index: number): boolean {
  return index >= root && index < subtreeEnd(entries, root);
}

/**
 * Moves the bookmark at `from`, with everything under it, beside the one at `target`: just before
 * it, or after it and its children, at its level. Dropping a branch inside itself changes nothing.
 */
export function moveBranch(
  entries: readonly TocEntry[],
  from: number,
  target: number,
  place: DropPlace
): TocEdit {
  if (
    from < 0 ||
    target < 0 ||
    from >= entries.length ||
    target >= entries.length ||
    inBranch(entries, from, target)
  )
    return { entries, index: from };
  const end = subtreeEnd(entries, from);
  const shift = entries[target].level - entries[from].level;
  const branch = entries.slice(from, end).map(entry => ({ ...entry, level: entry.level + shift }));
  const rest = [...entries.slice(0, from), ...entries.slice(end)];
  const targetInRest = target > from ? target - branch.length : target;
  const at = place === DropPlace.Before ? targetInRest : subtreeEnd(rest, targetInRest);
  return { entries: [...rest.slice(0, at), ...branch, ...rest.slice(at)], index: at };
}

/**
 * The action of a key on a bookmark row. Alt with the arrows moves the bookmark; Alt with the
 * arrow pointing into the reading direction nests it under the one above, the other way takes it
 * out. Delete removes it.
 */
export function bookmarkKeyAction(
  key: string,
  alt: boolean,
  rtl: boolean
): BookmarkAction | null {
  const inward = rtl ? 'ArrowLeft' : 'ArrowRight';
  const outward = rtl ? 'ArrowRight' : 'ArrowLeft';
  if (alt) {
    if (key === 'ArrowUp') return BookmarkAction.MoveUp;
    if (key === 'ArrowDown') return BookmarkAction.MoveDown;
    if (key === inward) return BookmarkAction.Indent;
    if (key === outward) return BookmarkAction.Outdent;
    return null;
  }
  if (key === 'ArrowUp') return BookmarkAction.SelectPrevious;
  if (key === 'ArrowDown') return BookmarkAction.SelectNext;
  if (key === 'Delete') return BookmarkAction.Remove;
  return null;
}
