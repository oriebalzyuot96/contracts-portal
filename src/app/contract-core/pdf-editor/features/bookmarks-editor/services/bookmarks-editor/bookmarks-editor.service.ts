import { computed, inject, Injectable, signal } from '@angular/core';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { NumberingResult } from '../../../../enums/page-numbering-numbering-result.enum';
import { readNumbering, writeToc } from '../../../page-numbering/numbering-writer';
import type { TocEntry } from '../../../../types/page-numbering.types';
import { NumberingCommitService } from '../../../page-numbering/services/numbering-commit/numbering-commit.service';
import { addEntry, canIndent, canMoveDown, canMoveUp, canOutdent, deleteEntry, indentEntry, moveEntryDown, moveEntryUp, outdentEntry, renameEntry, retargetEntry, tocComplete } from '../../../page-numbering/toc.util';
import { type TocEdit } from '../../../../models/page-numbering-toc-edit.model';
import { moveBranch } from '../../bookmark-tree.util';
import { BookmarkAction } from '../../../../enums/bookmarks-editor-bookmark-action.enum';
import type { DropPlace } from '../../../../enums/bookmarks-editor-drop-place.enum';

const APPLIED_NOTICE = 'PDF_EDITOR_BOOKMARKS_EDIT_APPLIED';

/**
 * The document's bookmarks as an editable tree: rename, point at another page, reorder (drag or
 * keys), nest and un-nest, delete and add. Apply writes the whole outline into the file as one
 * new version, which one undo takes back.
 */
@Injectable()
export class BookmarksEditorService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly commit = inject(NumberingCommitService);

  readonly entries = signal<readonly TocEntry[]>([]);
  readonly selected = signal<number | null>(null);
  readonly readFailed = signal(false);
  readonly truncated = signal(false);
  readonly changed = signal(false);
  readonly status = this.commit.status;
  readonly result = this.commit.result;
  readonly confirming = this.commit.confirming;
  readonly canEdit = this.host.canEdit;
  readonly pagesCount = this.host.pagesCount;
  private lastId = 0;

  readonly can = computed(() => {
    const index = this.selected();
    const entries = this.entries();
    const editable = index !== null && index < entries.length && this.host.canEdit();
    return {
      up: editable && canMoveUp(entries, index),
      down: editable && canMoveDown(entries, index),
      indent: editable && canIndent(entries, index),
      outdent: editable && canOutdent(entries, index),
      remove: editable,
    };
  });
  readonly complete = computed(() => tocComplete(this.entries()));
  readonly canApply = computed(
    () => this.host.canEdit() && this.changed() && this.complete() && !this.commit.working
  );

  async load(): Promise<void> {
    this.readFailed.set(false);
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      const { toc, tocTruncated } = await readNumbering(bytes);
      this.lastId = toc.length;
      this.entries.set(toc);
      this.truncated.set(tocTruncated);
      this.selected.set(toc.length ? 0 : null);
      this.changed.set(false);
    } catch {
      this.readFailed.set(true);
      this.entries.set([]);
    }
  }

  select(index: number | null): void {
    this.selected.set(index === null ? null : Math.max(0, Math.min(index, this.entries().length - 1)));
  }

  /** Adds a bookmark to the page being looked at, after the selected one and its children. */
  add(title: string): void {
    const page = this.host.currentPage();
    this.edit(addEntry(this.entries(), this.selected(), { id: ++this.lastId, title, page }));
  }

  rename(index: number, title: string): void {
    this.update(renameEntry(this.entries(), index, title));
  }

  /** Points the bookmark at page `page` (1-based); false when there is no such page. */
  retarget(index: number, page: number): boolean {
    const n = Math.round(page);
    if (!Number.isFinite(n) || n < 1 || n > this.host.pagesCount()) return false;
    if (this.entries()[index]?.page === n - 1) return true;
    this.update(retargetEntry(this.entries(), index, n - 1));
    return true;
  }

  drop(from: number, target: number, place: DropPlace): void {
    if (!this.host.canEdit()) return;
    const edit = moveBranch(this.entries(), from, target, place);
    if (edit.entries !== this.entries()) this.edit(edit);
  }

  /** Runs a list action on the selected bookmark; false when it does nothing there. */
  act(action: BookmarkAction): boolean {
    const index = this.selected();
    if (index === null) return false;
    const entries = this.entries();
    switch (action) {
      case BookmarkAction.SelectPrevious:
        this.select(index - 1);
        return true;
      case BookmarkAction.SelectNext:
        this.select(index + 1);
        return true;
      case BookmarkAction.MoveUp:
        return this.can().up && this.edit(moveEntryUp(entries, index));
      case BookmarkAction.MoveDown:
        return this.can().down && this.edit(moveEntryDown(entries, index));
      case BookmarkAction.Indent:
        return this.can().indent && this.update(indentEntry(entries, index));
      case BookmarkAction.Outdent:
        return this.can().outdent && this.update(outdentEntry(entries, index));
      case BookmarkAction.Remove: {
        if (!this.can().remove) return false;
        const next = deleteEntry(entries, index);
        this.update(next);
        this.selected.set(next.length ? Math.min(index, next.length - 1) : null);
        return true;
      }
    }
  }

  async apply(): Promise<NumberingResult> {
    const entries = this.entries();
    if (!this.canApply()) return NumberingResult.Declined;
    const result = await this.commit.run(
      (bytes, allowBreaking) => writeToc(bytes, entries, allowBreaking),
      APPLIED_NOTICE
    );
    if (result === NumberingResult.Done) this.changed.set(false);
    return result;
  }

  private update(entries: readonly TocEntry[]): true {
    this.entries.set(entries);
    this.changed.set(true);
    this.commit.reset();
    return true;
  }

  private edit(change: TocEdit): true {
    this.update(change.entries);
    this.selected.set(change.index);
    return true;
  }
}
