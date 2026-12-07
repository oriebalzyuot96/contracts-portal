import {
  FitType,
  type OutlineInput,
  type OutlineItem,
} from '@contract-core/pdf-library/interactive';
import type { TocEntry } from '../../types/page-numbering.types';
import type { TocEdit } from '../../models/page-numbering-toc-edit.model';
/** The bookmarks of an outline in reading order, with their depth. */
export function entriesFromOutline(items: readonly OutlineItem[]): TocEntry[] {
  const entries: TocEntry[] = [];
  const walk = (level: number, list: readonly OutlineItem[]): void => {
    for (const item of list) {
      const destination = item.destination;
      const target = destination && 'pageIndex' in destination ? destination : null;
      entries.push({
        id: entries.length + 1,
        title: item.title,
        level,
        page: target ? target.pageIndex : null,
        url: item.url,
        fit: target?.fit,
        args: target?.args,
        bold: item.bold,
        italic: item.italic,
        open: item.open,
      });
      walk(level + 1, item.children);
    }
  };
  walk(0, items);
  return entries;
}

/** The nesting the entries describe: an entry deeper than the one before it is its child. */
export function outlineFromEntries(entries: readonly TocEntry[]): OutlineInput[] {
  const roots: OutlineInput[] = [];
  const lists: OutlineInput[][] = [roots];
  for (const entry of entries) {
    const depth = Math.min(Math.max(entry.level, 0), lists.length - 1);
    const input: OutlineInput = {
      title: entry.title.trim(),
      bold: entry.bold,
      italic: entry.italic,
      open: entry.open,
      children: [],
    };
    if (entry.url) {
      input.url = entry.url;
    } else if (entry.page !== null) {
      input.destination = entry.fit
        ? { pageIndex: entry.page, fit: entry.fit, args: [...(entry.args ?? [])] }
        : { pageIndex: entry.page, fit: FitType.Fit };
    }
    lists.length = depth + 1;
    lists[depth].push(input);
    lists.push(input.children!);
  }
  return roots;
}

/** Where the entry at `index` and everything nested under it ends (exclusive). */
export function subtreeEnd(entries: readonly TocEntry[], index: number): number {
  let end = index + 1;
  while (end < entries.length && entries[end].level > entries[index].level) end++;
  return end;
}

export function canIndent(entries: readonly TocEntry[], index: number): boolean {
  return index > 0 && entries[index].level <= entries[index - 1].level;
}

export function canOutdent(entries: readonly TocEntry[], index: number): boolean {
  return entries[index].level > 0;
}

function shiftBranch(entries: readonly TocEntry[], index: number, by: number): TocEntry[] {
  const end = subtreeEnd(entries, index);
  return entries.map((entry, i) =>
    i >= index && i < end ? { ...entry, level: entry.level + by } : entry
  );
}

/** Indents the entry with its children; unchanged when it cannot go deeper. */
export function indentEntry(entries: readonly TocEntry[], index: number): readonly TocEntry[] {
  return canIndent(entries, index) ? shiftBranch(entries, index, 1) : entries;
}

export function outdentEntry(entries: readonly TocEntry[], index: number): readonly TocEntry[] {
  return canOutdent(entries, index) ? shiftBranch(entries, index, -1) : entries;
}

function previousSibling(entries: readonly TocEntry[], index: number): number {
  const level = entries[index].level;
  for (let i = index - 1; i >= 0; i--) {
    if (entries[i].level < level) return -1;
    if (entries[i].level === level) return i;
  }
  return -1;
}

export function canMoveUp(entries: readonly TocEntry[], index: number): boolean {
  return previousSibling(entries, index) >= 0;
}

export function canMoveDown(entries: readonly TocEntry[], index: number): boolean {
  const end = subtreeEnd(entries, index);
  return end < entries.length && entries[end].level === entries[index].level;
}

/** Swaps the entry and its children with the sibling before it. */
export function moveEntryUp(entries: readonly TocEntry[], index: number): TocEdit {
  const before = previousSibling(entries, index);
  if (before < 0) return { entries, index };
  const end = subtreeEnd(entries, index);
  return {
    entries: [
      ...entries.slice(0, before),
      ...entries.slice(index, end),
      ...entries.slice(before, index),
      ...entries.slice(end),
    ],
    index: before,
  };
}

/** Swaps the entry and its children with the sibling after it. */
export function moveEntryDown(entries: readonly TocEntry[], index: number): TocEdit {
  if (!canMoveDown(entries, index)) return { entries, index };
  const end = subtreeEnd(entries, index);
  const nextEnd = subtreeEnd(entries, end);
  return {
    entries: [
      ...entries.slice(0, index),
      ...entries.slice(end, nextEnd),
      ...entries.slice(index, end),
      ...entries.slice(nextEnd),
    ],
    index: index + (nextEnd - end),
  };
}

/** A new entry after the selected one and its children, at its level (or last, at the top level). */
export function addEntry(
  entries: readonly TocEntry[],
  after: number | null,
  entry: Pick<TocEntry, 'id' | 'title' | 'page'>
): TocEdit {
  const at = after === null ? entries.length : subtreeEnd(entries, after);
  const level = after === null ? 0 : entries[after].level;
  const added: TocEntry = { ...entry, level, bold: false, italic: false, open: false };
  return { entries: [...entries.slice(0, at), added, ...entries.slice(at)], index: at };
}

export function renameEntry(
  entries: readonly TocEntry[],
  index: number,
  title: string
): readonly TocEntry[] {
  return entries.map((entry, i) => (i === index ? { ...entry, title } : entry));
}

/** Points the entry at another page; its link and its saved view are dropped. */
export function retargetEntry(
  entries: readonly TocEntry[],
  index: number,
  page: number
): readonly TocEntry[] {
  return entries.map((entry, i) =>
    i === index ? { ...entry, page, url: undefined, fit: undefined, args: undefined } : entry
  );
}

/** Removes the entry and everything nested under it. */
export function deleteEntry(entries: readonly TocEntry[], index: number): readonly TocEntry[] {
  return [...entries.slice(0, index), ...entries.slice(subtreeEnd(entries, index))];
}

/** Whether every entry has a title, so the outline can be written. */
export function tocComplete(entries: readonly TocEntry[]): boolean {
  return entries.every(entry => entry.title.trim().length > 0);
}
