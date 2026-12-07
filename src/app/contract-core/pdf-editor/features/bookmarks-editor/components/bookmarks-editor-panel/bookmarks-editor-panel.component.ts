import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { NumberingResult } from '../../../../enums/page-numbering-numbering-result.enum';
import { NumberingCommitService } from '../../../page-numbering/services/numbering-commit/numbering-commit.service';
import { injectIsRtl } from '../../../safety-shared/feature-direction';
import { bookmarkKeyAction } from '../../bookmark-tree.util';
import { BookmarkAction } from '../../../../enums/bookmarks-editor-bookmark-action.enum';
import { DropPlace } from '../../../../enums/bookmarks-editor-drop-place.enum';
import { BookmarksEditorService } from '../../services/bookmarks-editor/bookmarks-editor.service';

const RESULT_KEYS: Partial<Record<NumberingResult, string>> = {
  [NumberingResult.Done]: 'PDF_EDITOR_BOOKMARKS_EDIT_APPLIED',
  [NumberingResult.Failed]: 'PDF_EDITOR_NUMBERING_FAILED',
  [NumberingResult.SignaturesKept]: 'PDF_EDITOR_NUMBERING_SIGNATURES',
  [NumberingResult.Confirming]: 'PDF_EDITOR_NUMBERING_CONFIRM_TEXT',
};

const TOOLBAR: readonly { action: BookmarkAction; icon: string; key: string }[] = [
  { action: BookmarkAction.MoveUp, icon: 'arrow_upward', key: 'PDF_EDITOR_TOC_MOVE_UP' },
  { action: BookmarkAction.MoveDown, icon: 'arrow_downward', key: 'PDF_EDITOR_TOC_MOVE_DOWN' },
  { action: BookmarkAction.Outdent, icon: 'format_indent_decrease', key: 'PDF_EDITOR_TOC_OUTDENT' },
  { action: BookmarkAction.Indent, icon: 'format_indent_increase', key: 'PDF_EDITOR_TOC_INDENT' },
  { action: BookmarkAction.Remove, icon: 'delete', key: 'PDF_EDITOR_TOC_DELETE' },
];

/**
 * Edit bookmarks: the outline as a tree. Rename a bookmark in place, type the page it opens,
 * drag it (or Alt + arrows) to reorder it, nest it under the one above or take it out, delete it,
 * or add one for the page being looked at. Apply writes the outline into the file.
 */
@Component({
  selector: 'dc-pdf-bookmarks-editor',
  imports: [TranslatePipe, MatIconModule],
  providers: [BookmarksEditorService, NumberingCommitService],
  templateUrl: './bookmarks-editor-panel.component.html',
  styleUrl: './bookmarks-editor-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookmarksEditorPanelComponent extends FeatureDialog {
  protected readonly service = inject(BookmarksEditorService);
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly translate = inject(TranslateService);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly rtl = injectIsRtl();
  private readonly injector = inject(Injector);

  protected readonly toolbar = TOOLBAR;
  protected readonly Place = DropPlace;
  protected readonly dragging = signal<number | null>(null);
  protected readonly dropAt = signal<{ index: number; place: DropPlace } | null>(null);
  protected readonly badPage = signal<number | null>(null);
  protected readonly working = computed(() => this.service.status() === TaskStatus.Working);
  protected readonly messageKey = computed(() => {
    if (this.working()) return 'PDF_EDITOR_NUMBERING_WORKING';
    const result = this.service.result();
    return result ? (RESULT_KEYS[result] ?? null) : null;
  });

  constructor() {
    super();
    void this.service.load();
  }

  protected enabled(action: BookmarkAction): boolean {
    const can = this.service.can();
    switch (action) {
      case BookmarkAction.MoveUp:
        return can.up;
      case BookmarkAction.MoveDown:
        return can.down;
      case BookmarkAction.Indent:
        return can.indent;
      case BookmarkAction.Outdent:
        return can.outdent;
      default:
        return can.remove;
    }
  }

  protected run(action: BookmarkAction): void {
    if (this.service.act(action)) this.focusSelected();
  }

  protected add(): void {
    const page = this.host.currentPage() + 1;
    this.service.add(this.translate.instant('PDF_EDITOR_BOOKMARK_DEFAULT', { n: page }));
    this.focusSelected();
  }

  protected onRowKeydown(event: KeyboardEvent, index: number): void {
    const onRow = event.target === event.currentTarget;
    const action = bookmarkKeyAction(event.key, event.altKey, this.rtl());
    if (!action || (!onRow && !event.altKey)) return;
    event.preventDefault();
    event.stopPropagation();
    this.service.select(index);
    if (this.service.act(action)) this.focusSelected();
  }

  protected rename(index: number, event: Event): void {
    this.service.rename(index, (event.target as HTMLInputElement).value);
  }

  protected retarget(index: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    const ok = this.service.retarget(index, input.valueAsNumber);
    this.badPage.set(ok ? null : index);
  }

  protected dragStart(event: DragEvent, index: number): void {
    if (!this.service.canEdit()) return;
    this.dragging.set(index);
    this.service.select(index);
    event.dataTransfer?.setData('text/plain', String(index));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  protected dragOver(event: DragEvent, index: number): void {
    if (this.dragging() === null) return;
    event.preventDefault();
    const row = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const place = event.clientY < row.top + row.height / 2 ? DropPlace.Before : DropPlace.After;
    this.dropAt.set({ index, place });
  }

  protected drop(event: DragEvent): void {
    event.preventDefault();
    const from = this.dragging();
    const at = this.dropAt();
    this.dragEnd();
    if (from !== null && at) this.service.drop(from, at.index, at.place);
  }

  protected dragEnd(): void {
    this.dragging.set(null);
    this.dropAt.set(null);
  }

  protected apply(): void {
    void this.service.apply();
  }

  private focusSelected(): void {
    const index = this.service.selected();
    if (index === null) return;
    afterNextRender(
      () =>
        this.element.querySelector<HTMLElement>(`[data-testid="pdf-bm-item-${index}"]`)?.focus(),
      { injector: this.injector }
    );
  }
}
