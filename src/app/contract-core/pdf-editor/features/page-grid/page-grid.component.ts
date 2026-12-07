import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { PDF_DOCUMENT_TOOLS } from '../../components/tools-panel/pdf-document-tools.token';
import { extractFileName } from '../../pdf-tools';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { PageGridAction } from '../../enums/page-grid-action.enum';
import { PageGridCommand } from '../../enums/page-grid-command.enum';
import { PageGridGesture } from '../../enums/page-grid-gesture.enum';
import {
  deleteEdits,
  dropMoves,
  duplicateEdits,
  movesForOrder,
  orderAfterDrop,
  pageRangeText,
  pagesAfterDrop,
  pagesAfterDuplicate,
  rotateSelectedEdit,
} from './page-grid-edits';
import { dropIndex, inlineX, layoutGrid, markerRect, rectBetween, scrollToTile, tileAt, tileRect, tilesInRect, visibleWindow } from './page-grid-geometry';
import { type GridRect } from '../../models/page-grid-grid-rect.model';
import { focusStep, gridActions, keyCommand, trapTab } from './page-grid-keys';
import { PageGridAutoScroll } from './page-grid-autoscroll';
import { PageGridRenderer } from './page-grid-renderer';
import { bandSelection, chosenPages, clickPage, moveFocus, pruneSelection, selectAll, sortedPages } from './page-grid-selection';
import { type GridSelection } from '../../models/page-grid-grid-selection.model';
import { readGridSize, writeGridSize } from './page-grid-size';
import { GRID_SIZE } from '../../constants/page-grid-2.constants';
import type { PageGridGestureState } from '../../types/page-grid.types';

const PAGE_ASPECT = 1.414;
const LABEL_HEIGHT = 30;
const GAP = 16;
const PADDING = 20;
const FRAME_INSET = 8;
const DRAG_DISTANCE = 5;
const LONG_PRESS_MS = 380;

/**
 * Every page of the document as a grid: choose pages (click, Shift range, Ctrl add, a rubber band,
 * the keyboard), turn, copy, delete and extract them, and drag them into a new order. Only the
 * tiles in view exist, so a document of thousands of pages stays light. Every change goes through
 * the editor's page edits, and one gesture is one undo step.
 */
/** How often, and how many times, the grid looks again for pictures that failed to draw. */
const REPAINT_DELAY_MS = 900;
const REPAINT_TRIES = 6;

@Component({
  selector: 'dc-pdf-page-grid',
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './page-grid.component.html',
  styleUrl: './page-grid.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageGridComponent {
  private readonly context = inject(PdfEditorContext);
  private readonly engine = inject(PdfEngine);
  private readonly tools = inject(PDF_DOCUMENT_TOOLS);
  private readonly renderer = new PageGridRenderer();
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly surface = viewChild<ElementRef<HTMLElement>>('surface');
  private readonly root = viewChild<ElementRef<HTMLElement>>('root');
  readonly closed = output<void>();
  protected readonly open = this.context.pageGridOpen;
  protected readonly Action = PageGridAction;
  protected readonly size = GRID_SIZE;
  protected readonly tileWidth = signal(readGridSize());
  protected readonly selection = signal<GridSelection>({
    selected: new Set(),
    anchor: null,
    focus: 0,
  });
  protected readonly busy = signal(false);
  protected readonly confirmDelete = signal(false);
  protected readonly band = signal<GridRect | null>(null);
  protected readonly dropGap = signal<number | null>(null);
  protected readonly dragging = signal(false);

  private readonly areaWidth = signal(0);
  /** The grid is laid out only once its width is known, so the pages never jump into place. */
  protected readonly ready = computed(() => this.areaWidth() > 0);
  private readonly areaHeight = signal(0);
  private readonly scrollTop = signal(0);
  private gesture: PageGridGestureState | null = null;
  private readonly autoScroll = new PageGridAutoScroll();

  protected readonly count = this.engine.pagesCount;
  protected readonly rtl = computed(
    () => this.context.lang() === 'ar' || document.documentElement.dir === 'rtl'
  );
  protected readonly layout = computed(() => {
    const width = this.tileWidth();
    const thumb = Math.round(width * PAGE_ASPECT);
    return layoutGrid(this.count(), this.areaWidth(), {
      tileWidth: width,
      tileHeight: thumb + LABEL_HEIGHT,
      gap: GAP,
      padding: PADDING,
    });
  });
  protected readonly tiles = computed(() => {
    const layout = this.layout();
    const { first, last } = visibleWindow(layout, this.scrollTop(), this.areaHeight(), 1);
    return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => ({
      index: first + i,
      ...tileRect(layout, first + i),
    }));
  });
  protected readonly marker = computed(() => {
    const gap = this.dropGap();
    return gap === null ? null : markerRect(this.layout(), gap);
  });
  protected readonly chosen = computed(() => sortedPages(this.selection()));
  protected readonly focusId = computed(() => `pg-tile-${this.selection().focus}`);
  protected readonly canExtract = computed(() => this.context.features().extractPages);
  protected readonly actions = computed(() =>
    gridActions(!this.chosen().length || this.busy(), this.canExtract())
  );

  constructor() {
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.measure());
    inject(DestroyRef).onDestroy(() => {
      observer?.disconnect();
      this.autoScroll.stop();
      if (this.repaintTimer) clearTimeout(this.repaintTimer);
      this.renderer.destroy();
    });
    effect(() => {
      const element = this.scroller()?.nativeElement;
      if (!element) return;
      observer?.observe(element);
      untracked(() => this.measure());
    });
    effect(() => {
      if (!this.open()) return;
      untracked(() => this.onOpen());
    });
    effect(() => {
      this.engine.documentRevision();
      untracked(() => {
        this.renderer.forget();
        this.confirmDelete.set(false);
        this.selection.update(state => pruneSelection(state, this.count() - 1));
      });
    });
    afterRenderEffect(() => {
      if (!this.confirmDelete()) return;
      this.root()
        ?.nativeElement.querySelector<HTMLElement>('[data-testid="pdf-page-grid-delete-cancel"]')
        ?.focus();
    });
    afterRenderEffect(() => {
      const document = this.engine.shownDocument();
      const revision = this.engine.documentRevision();
      const tiles = this.tiles();
      const width = this.tileWidth();
      if (!document || !tiles.length) return;
      const box = {
        width: width - FRAME_INSET * 2,
        height: Math.round(width * PAGE_ASPECT) - FRAME_INSET * 2,
      };
      queueMicrotask(() => {
        const surface = untracked(() => this.surface())?.nativeElement;
        if (surface) this.renderer.requestAll(surface, document, box, revision);
      });
      this.repaintLater(box, REPAINT_TRIES);
    });
  }

  private repaintTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * A picture can fail to draw while the document is being rebuilt (after an edit, or while a page
   * tool is busy), and nothing would ask for it again. A few later looks draw what is still blank,
   * from the document the engine shows by then.
   */
  private repaintLater(box: { width: number; height: number }, triesLeft: number): void {
    if (this.repaintTimer) clearTimeout(this.repaintTimer);
    if (triesLeft <= 0) return;
    this.repaintTimer = setTimeout(() => {
      this.repaintTimer = null;
      const surface = this.surface()?.nativeElement;
      const document = this.engine.shownDocument();
      if (!surface || !document || !this.open()) return;
      const blank = [...surface.querySelectorAll<HTMLCanvasElement>('canvas[data-page]')].some(
        canvas => canvas.dataset['drawn'] !== canvas.dataset['wanted']
      );
      if (!blank) return;
      this.renderer.requestAll(surface, document, box, this.engine.documentRevision());
      this.repaintLater(box, triesLeft - 1);
    }, REPAINT_DELAY_MS);
  }

  protected isSelected(page: number): boolean {
    return this.selection().selected.has(page);
  }

  protected close(): void {
    this.cancelGesture();
    this.confirmDelete.set(false);
    this.open.set(false);
    this.closed.emit();
  }

  protected setSize(value: string): void {
    this.tileWidth.set(writeGridSize(Number(value)));
  }

  protected onScroll(): void {
    const element = this.scroller()?.nativeElement;
    if (element) this.scrollTop.set(element.scrollTop);
  }

  protected openPage(page: number): void {
    this.engine.goToPage(page);
    this.close();
  }

  protected run(action: PageGridAction): void {
    if (this.busy() || !this.chosen().length) return;
    const pages = this.chosen();
    switch (action) {
      case PageGridAction.RotateLeft:
      case PageGridAction.RotateRight: {
        const edit = rotateSelectedEdit(pages, action === PageGridAction.RotateLeft ? -90 : 90);
        if (edit) void this.work(() => this.context.editPages(edit, true));
        return;
      }
      case PageGridAction.Duplicate:
        void this.work(
          () => this.context.editPagesBatch(duplicateEdits(pages)),
          () => this.choose(pagesAfterDuplicate(pages))
        );
        return;
      case PageGridAction.Delete:
        if (!deleteEdits(pages, this.count())) return;
        this.confirmDelete.set(true);
        return;
      case PageGridAction.Extract:
        void this.extract(pages);
        return;
    }
  }

  protected confirmDeletion(): void {
    const edits = deleteEdits(this.chosen(), this.count());
    this.confirmDelete.set(false);
    if (!edits) return;
    void this.work(
      () => this.context.editPagesBatch(edits),
      () => this.choose(new Set())
    );
  }

  protected onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || this.busy() || this.gesture) return;
    const point = this.pointOf(event);
    const page = tileAt(this.layout(), point.x, point.y);
    const touch = event.pointerType === 'touch' || event.pointerType === 'pen';
    const modifiers = { shift: event.shiftKey, toggle: event.ctrlKey || event.metaKey };
    this.surface()?.nativeElement.setPointerCapture?.(event.pointerId);
    this.surface()?.nativeElement.focus({ preventScroll: true });
    if (page !== null && (modifiers.shift || modifiers.toggle)) {
      this.selection.update(state => clickPage(state, page, modifiers));
      return;
    }
    if (page !== null && !this.isSelected(page))
      this.selection.set(clickPage(this.selection(), page, modifiers));
    this.gesture = {
      kind: page !== null ? PageGridGesture.PressTile : PageGridGesture.PressBackground,
      pointerId: event.pointerId,
      start: point,
      client: { x: event.clientX, y: event.clientY },
      page,
      touch,
      timer: null,
      base: this.selection(),
      additive: modifiers.shift || modifiers.toggle,
    };
    if (touch) this.gesture.timer = setTimeout(() => this.beginGesture(), LONG_PRESS_MS);
  }

  protected onPointerMove(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    gesture.client = { x: event.clientX, y: event.clientY };
    if (
      gesture.kind === PageGridGesture.PressTile ||
      gesture.kind === PageGridGesture.PressBackground
    ) {
      const point = this.pointOf(event);
      const far = Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) > DRAG_DISTANCE;
      if (!far) return;
      if (gesture.touch) return this.cancelGesture();
      this.beginGesture();
    }
    this.updateGesture();
    this.startAutoScroll();
  }

  protected onPointerUp(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const kind = gesture.kind;
    if (kind === PageGridGesture.Drag) this.commitDrop();
    else if (kind === PageGridGesture.PressTile && gesture.page !== null) {
      this.selection.set(
        clickPage(this.selection(), gesture.page, { shift: false, toggle: false })
      );
    } else if (kind === PageGridGesture.PressBackground && !gesture.additive) {
      this.selection.update(state => ({ ...state, selected: new Set(), anchor: null }));
    }
    this.cancelGesture();
  }

  /** The surface holds the pointer capture, so a double click lands on it, not on the tile. */
  protected onDoubleClick(event: MouseEvent): void {
    const point = this.pointOf(event);
    const page = tileAt(this.layout(), point.x, point.y);
    if (page !== null) this.openPage(page);
  }

  protected onTouchMove(event: TouchEvent): void {
    const kind = this.gesture?.kind;
    if ((kind === PageGridGesture.Drag || kind === PageGridGesture.Band) && event.cancelable) {
      event.preventDefault();
    }
  }

  protected onContextMenu(event: Event): void {
    if (this.gesture?.touch) event.preventDefault();
  }

  protected onKeyDown(event: KeyboardEvent): void {
    const key = event.key;
    if (key === 'Escape') {
      event.stopPropagation();
      if (this.gesture) return this.cancelGesture();
      if (this.confirmDelete()) return this.confirmDelete.set(false);
      return this.close();
    }
    if (key === 'Tab') return trapTab(this.root()?.nativeElement, event);
    if (this.handleKey(event)) event.preventDefault();
    event.stopPropagation();
  }

  private handleKey(event: KeyboardEvent): boolean {
    if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLInputElement) {
      return false;
    }
    const count = this.count();
    const layout = this.layout();
    const step = focusStep(event.key, {
      rtl: this.rtl(),
      columns: layout.columns,
      rowsPerScreen: Math.floor(this.areaHeight() / (layout.tileHeight + layout.gap)),
      count,
    });
    if (step !== null) {
      this.selection.update(state => moveFocus(state, step, count, event.shiftKey));
      this.revealFocus();
      return true;
    }
    const command = keyCommand(event);
    if (command === PageGridCommand.SelectAll) {
      this.selection.update(state => selectAll(count, state.focus));
    } else if (command === PageGridCommand.Toggle) {
      this.selection.update(state => clickPage(state, state.focus, { shift: false, toggle: true }));
    } else if (command === PageGridCommand.Open) {
      this.openPage(this.selection().focus);
    } else if (command === PageGridCommand.Delete) {
      this.run(PageGridAction.Delete);
    }
    return command !== null;
  }

  private onOpen(): void {
    const page = Math.min(this.engine.currentPage(), Math.max(0, this.count() - 1));
    this.selection.set({ selected: new Set([page]), anchor: page, focus: page });
    this.confirmDelete.set(false);
    requestAnimationFrame(() => {
      this.measure();
      this.revealFocus();
      this.surface()?.nativeElement.focus({ preventScroll: true });
    });
  }

  private measure(): void {
    const element = this.scroller()?.nativeElement;
    if (!element) return;
    this.areaWidth.set(element.clientWidth);
    this.areaHeight.set(element.clientHeight);
    this.scrollTop.set(element.scrollTop);
  }

  private revealFocus(): void {
    const element = this.scroller()?.nativeElement;
    if (!element) return;
    element.scrollTop = scrollToTile(
      this.layout(),
      this.selection().focus,
      element.scrollTop,
      element.clientHeight
    );
    this.scrollTop.set(element.scrollTop);
  }

  private pointOf(event: { clientX: number; clientY: number }): { x: number; y: number } {
    const rect = this.surface()!.nativeElement.getBoundingClientRect();
    return {
      x: inlineX(event.clientX, rect.left, rect.width, this.rtl()),
      y: event.clientY - rect.top,
    };
  }

  private beginGesture(): void {
    const gesture = this.gesture;
    if (!gesture) return;
    if (gesture.timer) clearTimeout(gesture.timer);
    gesture.timer = null;
    if (gesture.kind === PageGridGesture.PressTile) {
      gesture.kind = PageGridGesture.Drag;
      this.dragging.set(true);
    } else if (gesture.kind === PageGridGesture.PressBackground) {
      gesture.kind = PageGridGesture.Band;
    }
    this.updateGesture();
    this.startAutoScroll();
  }

  private updateGesture(): void {
    const gesture = this.gesture;
    if (!gesture) return;
    const point = this.pointOf({ clientX: gesture.client.x, clientY: gesture.client.y });
    if (gesture.kind === PageGridGesture.Drag) {
      this.dropGap.set(dropIndex(this.layout(), point.x, point.y));
    } else if (gesture.kind === PageGridGesture.Band) {
      const rect = rectBetween(gesture.start.x, gesture.start.y, point.x, point.y);
      this.band.set(rect);
      this.selection.set(
        bandSelection(gesture.base, tilesInRect(this.layout(), rect), gesture.additive)
      );
    }
  }

  private startAutoScroll(): void {
    this.autoScroll.start(
      () => this.scroller()?.nativeElement,
      () => this.gesture?.client.y ?? null,
      () => {
        this.onScroll();
        this.updateGesture();
      }
    );
  }

  private cancelGesture(): void {
    const gesture = this.gesture;
    if (gesture?.timer) clearTimeout(gesture.timer);
    if (gesture) this.surface()?.nativeElement.releasePointerCapture?.(gesture.pointerId);
    this.gesture = null;
    this.autoScroll.stop();
    this.band.set(null);
    this.dropGap.set(null);
    this.dragging.set(false);
  }

  private commitDrop(): void {
    const gap = this.dropGap();
    if (gap === null) return;
    const selected = new Set(this.chosen());
    const order = orderAfterDrop(this.count(), selected, gap);
    if (!dropMoves(order)) return;
    const edits = movesForOrder(order, selected);
    void this.work(
      () => this.context.editPagesBatch(edits),
      () => this.choose(pagesAfterDrop(order, selected))
    );
  }

  private choose(pages: ReadonlySet<number>): void {
    this.selection.set(chosenPages(pages, this.count(), this.selection().focus));
  }

  private async work(change: () => Promise<boolean>, after?: () => void): Promise<void> {
    this.busy.set(true);
    try {
      if (await change()) after?.();
    } finally {
      this.busy.set(false);
    }
  }

  private async extract(pages: readonly number[]): Promise<void> {
    const document = this.engine.shownDocument();
    if (!document) return;
    await this.work(async () => {
      const bytes = await this.tools.extractPages(await document.getData(), pages);
      this.tools.saveFile(bytes, extractFileName(pageRangeText(pages)));
      return true;
    });
  }
}
