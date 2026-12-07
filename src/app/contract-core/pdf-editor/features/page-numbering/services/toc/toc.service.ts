import { computed, inject, Injectable, signal } from '@angular/core';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { NumberingResult } from '../../../../enums/page-numbering-numbering-result.enum';
import { readNumbering, writeToc } from '../../numbering-writer';
import type { TocEntry } from '../../../../types/page-numbering.types';
import { addEntry, canIndent, canMoveDown, canMoveUp, canOutdent, deleteEntry, indentEntry, moveEntryDown, moveEntryUp, outdentEntry, renameEntry, retargetEntry, tocComplete } from '../../toc.util';
import { type TocEdit } from '../../../../models/page-numbering-toc-edit.model';
import { NumberingCommitService } from '../numbering-commit/numbering-commit.service';

const APPLIED_NOTICE = 'PDF_EDITOR_TOC_APPLIED';

/** The bookmarks (table of contents) of the document, edited as an indented list. */
@Injectable()
export class TocService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly commit = inject(NumberingCommitService);

  readonly entries = signal<readonly TocEntry[]>([]);
  /** The index of the entry being worked on; null when none is. */
  readonly selected = signal<number | null>(null);
  readonly readFailed = signal(false);
  readonly truncated = signal(false);
  private loadedRevision = -1;
  private lastId = 0;

  readonly selectedEntry = computed(() => {
    const index = this.selected();
    return index === null ? null : (this.entries()[index] ?? null);
  });
  readonly can = computed(() => {
    const index = this.selected();
    const entries = this.entries();
    const editable = index !== null && this.host.canEdit();
    return {
      up: editable && canMoveUp(entries, index),
      down: editable && canMoveDown(entries, index),
      indent: editable && canIndent(entries, index),
      outdent: editable && canOutdent(entries, index),
      remove: editable,
      jump: editable && entries[index].page !== this.host.currentPage(),
    };
  });
  readonly complete = computed(() => tocComplete(this.entries()));
  readonly canApply = computed(
    () => this.host.canEdit() && this.complete() && !this.commit.working
  );

  /** Reads the document's bookmarks, once for each version of the document. */
  async load(): Promise<void> {
    const revision = this.host.documentRevision();
    if (revision === this.loadedRevision) return;
    this.loadedRevision = revision;
    this.readFailed.set(false);
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      const { toc, tocTruncated } = await readNumbering(bytes);
      this.lastId = toc.length;
      this.entries.set(toc);
      this.truncated.set(tocTruncated);
      this.selected.set(null);
    } catch {
      this.readFailed.set(true);
      this.entries.set([]);
    }
  }

  select(index: number | null): void {
    this.selected.set(index);
  }

  /** Adds a bookmark to the page being looked at, after the selected one. */
  add(title: string): void {
    const page = this.host.currentPage();
    const text = title.trim() || String(page + 1);
    this.edit(addEntry(this.entries(), this.selected(), { id: ++this.lastId, title: text, page }));
  }

  rename(index: number, title: string): void {
    this.entries.set(renameEntry(this.entries(), index, title));
    this.commit.reset();
  }

  moveUp(): void {
    this.withSelected(index => this.edit(moveEntryUp(this.entries(), index)));
  }

  moveDown(): void {
    this.withSelected(index => this.edit(moveEntryDown(this.entries(), index)));
  }

  indent(): void {
    this.withSelected(index => this.update(indentEntry(this.entries(), index)));
  }

  outdent(): void {
    this.withSelected(index => this.update(outdentEntry(this.entries(), index)));
  }

  /** Points the selected bookmark at the page being looked at. */
  jumpHere(): void {
    this.withSelected(index =>
      this.update(retargetEntry(this.entries(), index, this.host.currentPage()))
    );
  }

  remove(): void {
    this.withSelected(index => {
      this.update(deleteEntry(this.entries(), index));
      this.selected.set(null);
    });
  }

  async apply(): Promise<NumberingResult> {
    const entries = this.entries();
    if (!this.canApply()) return NumberingResult.Declined;
    const result = await this.commit.run(
      (bytes, allowBreaking) => writeToc(bytes, entries, allowBreaking),
      APPLIED_NOTICE
    );
    if (result === NumberingResult.Done) this.loadedRevision = -1;
    return result;
  }

  private withSelected(action: (index: number) => void): void {
    const index = this.selected();
    if (index !== null && this.host.canEdit()) action(index);
  }

  private update(entries: readonly TocEntry[]): void {
    this.entries.set(entries);
    this.commit.reset();
  }

  private edit(change: TocEdit): void {
    this.update(change.entries);
    this.selected.set(change.index);
  }
}
