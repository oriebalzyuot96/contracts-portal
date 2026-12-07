import { environment } from '../../../../../environments/environment';
import { NgClass } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  HostListener,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { MatIconModule } from '@angular/material/icon';
import { InlineSvgComponent } from '../../../../shared/components/ui/inline-svg/inline-svg.component';
import { PDF_EDITOR_BRANDING } from '../helper/pdf-editor-branding.token';
import type {
  PageFieldStatus,
  PdfDocItem,
  ThumbnailLayout,
  ThumbnailRailDoc,
} from '../../models/pdf-editor-thumbnails.model';
@Component({
  selector: 'dc-pdf-editor-thumbnails',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgClass, TranslateModule, MatIconModule, InlineSvgComponent],
  templateUrl: './pdf-editor-thumbnails.component.html',
  styleUrl: './pdf-editor-thumbnails.component.scss',
})
export class PdfEditorThumbnailsComponent {
  private static readonly PAGE_BLOCK_H = 178;
  private static readonly PAGE_GAP = 10;
  private static readonly RAIL_ROW_H = 188;
  private static readonly BODY_PAD = 20;
  private static readonly SPLIT_HANDLE_H = 18;
  private static readonly COLLAPSED_SCROLL_BUFFER = 12;
  private static readonly RAIL_ROW_OVERSCAN = 4;
  /** With the wide prefetch on, this many rows past the view exist and are drawn ahead of the scroll. */
  private static readonly RAIL_ROW_WIDE_OVERSCAN = 10;
  /** A scroll pauses this long before its rows are asked for; the service waits itself when it skips fast scrolls. */
  private static readonly RAIL_RENDER_DELAY_MS = 60;
  private readonly tuning = environment.pdfEditor.thumbnails;

  private railOverscan(): number {
    return this.tuning.widePrefetch
      ? PdfEditorThumbnailsComponent.RAIL_ROW_WIDE_OVERSCAN
      : PdfEditorThumbnailsComponent.RAIL_ROW_OVERSCAN;
  }
  private static readonly RAIL_RESYNC_MS = [120, 350, 800];
  private static readonly RAIL_SYNC_RETRIES = 30;
  private static readonly RAIL_SYNC_RETRY_MS = 100;
  private static readonly RAIL_PADDING_TOP = 4;
  readonly layout = input<ThumbnailLayout>('small');
  readonly isSmallScreen = input(false);
  readonly showThumbnail = input(false);
  readonly isFullscreen = input(false);
  readonly isApprovalMode = input(false);
  readonly isReadOnlyApproval = input(false);
  readonly pdfDocs = input<{ uploaded?: PdfDocItem | null; attachments?: PdfDocItem[] }>({
    uploaded: null,
    attachments: [],
  });
  readonly activeDocument = input<'uploaded' | number>('uploaded');
  readonly activeDocumentUpload = input<'uploaded' | number | null>('uploaded');
  readonly attachmentSectionsExpanded = input<boolean[]>([]);
  readonly currentPage = input(0);
  readonly toolbarPointerLocked = input(false);
  readonly mainUploadedPageCount = input(0);
  readonly documentsRailWidthPx = input(190);
  /** Main-document page index to its required-field progress; pages without fields are absent. */
  readonly pageStatus = input<ReadonlyMap<number, PageFieldStatus> | null>(null);
  /** The main document's fields left and filled, summed over its pages; null when it has none. */
  protected readonly mainFieldsProgress = computed(() => {
    const status = this.pageStatus();
    if (!status?.size) return null;
    let pending = 0;
    let done = 0;
    status.forEach(page => {
      pending += page.pending;
      done += page.done;
    });
    return pending + done ? { pending, done } : null;
  });
  readonly thumbnailClick = output<{ index: number; docIndex?: number }>();
  /** A page thumbnail asked for its menu (right-click, or Shift+F10 / the menu key); x and y are screen pixels. */
  readonly thumbnailMenu = output<{ index: number; docIndex?: number; x: number; y: number }>();
  readonly toggleDocumentRequest = output<'uploaded' | number>();
  /** Asks to close the pages sheet (phones): its close button, or Escape. */
  readonly closeRequest = output<void>();
  readonly panelExpanded = output<ThumbnailRailDoc>();
  readonly documentsRailResize = output<number>();
  readonly railRangeChange = output<{ doc: ThumbnailRailDoc; lo: number; hi: number }>();
  /** When true, only viewport-near thumbnail rows are mounted (from pdf-thumbnail-rail). */
  readonly useVirtualRail = input(false);
  private readonly injector = inject(Injector);
  private readonly hostElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);
  private railScrollWired = false;
  private railSyncRetries = 0;
  private readonly railFirst = signal(0);
  private readonly railEnd = signal(0);
  private railRenderTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly branding = inject(PDF_EDITOR_BRANDING);

  private lastExpandedThumbRenderKey: string | null = null;
  readonly expandedPaneHeightPx = signal<number | null>(null);
  readonly expandedPaneHeaderOffsetPx = signal<number | null>(null);
  protected paneSplitDragging = false;
  private paneSplitDragStartY = 0;
  private paneSplitDragStartHeight = 0;
  private paneSplitDragMaxHeight = 0;
  private paneSplitDragMinHeight = 0;
  readonly documentsContainerRef = viewChild<ElementRef<HTMLElement>>('documentsContainer');
  readonly hasUploaded = computed(() => !!this.pdfDocs().uploaded);
  readonly hasAttachments = computed(() => (this.pdfDocs().attachments?.length ?? 0) > 0);
  readonly showHorizontalRailResize = computed(() => false);
  private railDrag = false;
  private railDragStartX = 0;
  private railDragStartWidth = 0;

  onRailResizePointerDown(event: PointerEvent): void {
    if (!this.showHorizontalRailResize() || !this.documentsRailWidthPx()) return;
    event.preventDefault();
    event.stopPropagation();
    this.railDrag = true;
    this.railDragStartX = event.clientX;
    this.railDragStartWidth = this.documentsRailWidthPx();
    (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.layout() === 'small' && this.isSmallScreen() && this.showThumbnail())
      this.closeRequest.emit();
  }

  @HostListener('window:pointermove', ['$event'])
  onRailResizePointerMove(event: PointerEvent): void {
    if (!this.railDrag) return;
    const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
    const delta = event.clientX - this.railDragStartX;
    const next = rtl ? this.railDragStartWidth - delta : this.railDragStartWidth + delta;
    this.documentsRailResize.emit(next);
  }

  @HostListener('window:pointerup')
  @HostListener('window:pointercancel')
  onRailResizePointerEnd(): void {
    this.railDrag = false;
  }

  expandedDoc(): ThumbnailRailDoc | null {
    if (this.isUploadedThumbnailBodyExpanded()) {
      return { kind: 'uploaded' };
    }

    const arr = this.attachmentSectionsExpanded();

    for (let i = 0; i < arr.length; i++) {
      if (arr[i] === true) {
        return { kind: 'attachment', index: i };
      }
    }

    return null;
  }

  collapsedDocs(): ThumbnailRailDoc[] {
    const expanded = this.expandedDoc();

    return this.allDocumentsInNaturalOrder().filter(doc => {
      if (!expanded) {
        return true;
      }
      if (doc.kind === 'uploaded' && expanded.kind === 'uploaded') {
        return false;
      }
      if (doc.kind === 'attachment' && expanded.kind === 'attachment') {
        return doc.index !== expanded.index;
      }
      return true;
    });
  }

  allDocumentsInNaturalOrder(): ThumbnailRailDoc[] {
    const docs: ThumbnailRailDoc[] = [];

    if (this.pdfDocs().uploaded) {
      docs.push({ kind: 'uploaded' });
    }

    const attachments = this.pdfDocs().attachments ?? [];

    for (let i = 0; i < attachments.length; i++) {
      docs.push({ kind: 'attachment', index: i });
    }

    return docs;
  }

  getExpandedPageCount(): number {
    const doc = this.expandedDoc();

    if (!doc) {
      return 0;
    }

    if (doc.kind === 'uploaded') {
      return this.getUploadedTotalPageCount();
    }

    return this.pdfDocs().attachments?.[doc.index]?.numPages ?? 0;
  }

  collapsedFilesUseSplitLayout(): boolean {
    return this.collapsedDocs().length > 2;
  }

  collapsedPaneFillsAvailableSpace(): boolean {
    return (
      this.collapsedFilesUseSplitLayout() &&
      this.getExpandedPageCount() === 1 &&
      !this.expandedPaneUserSized()
    );
  }

  collapsedPeekRows(): number {
    const count = this.collapsedDocs().length;
    if (this.collapsedPaneFillsAvailableSpace()) {
      return count;
    }
    if (this.collapsedFilesUseSplitLayout()) {
      return Math.min(count, 3);
    }
    return count;
  }

  collapsedDisplayRows(): number {
    const count = this.collapsedDocs().length;
    if (count === 0) {
      return 0;
    }
    if (this.collapsedFilesUseSplitLayout() && count > 3) {
      return 3.5;
    }
    if (this.collapsedFilesUseSplitLayout()) {
      return Math.min(count, 3);
    }
    return count;
  }

  collapsedReservedHeightPx(): number {
    const count = this.collapsedDocs().length;
    if (count === 0 || this.collapsedPaneFillsAvailableSpace()) {
      return 0;
    }
    const rowH = this.isApprovalMode() ? 96 : 70;
    if (this.collapsedFilesUseSplitLayout()) {
      if (count > 3) {
        return 3 * rowH + rowH / 2 + PdfEditorThumbnailsComponent.COLLAPSED_SCROLL_BUFFER;
      }
      return this.collapsedPeekRows() * rowH + PdfEditorThumbnailsComponent.COLLAPSED_SCROLL_BUFFER;
    }
    return count * rowH + PdfEditorThumbnailsComponent.COLLAPSED_SCROLL_BUFFER;
  }

  usesDefaultSplitLayout(): boolean {
    return (
      this.isUploadedThumbnailBodyExpanded() &&
      this.hasAttachments() &&
      !this.isAnyAttachmentExpanded()
    );
  }

  isAnyAttachmentExpanded(): boolean {
    return (this.attachmentSectionsExpanded() ?? []).some(Boolean);
  }

  needsPageScrollInExpanded(): boolean {
    return this.getExpandedPageCount() > 3;
  }

  expandedShowsFewPages(): boolean {
    const n = this.getExpandedPageCount();
    return n >= 1 && n < 3;
  }

  expandedPageStackCapped(): boolean {
    return this.getExpandedPageCount() === 3;
  }

  expandedPanePageScroll(): boolean {
    return this.getExpandedPageCount() > 3 || this.expandedPaneUserSized();
  }

  showExpandedPaneResize(): boolean {
    return this.showDocPaneResize({ kind: 'uploaded' });
  }

  collapsedPaneLayoutGrown(): boolean {
    return (
      (this.expandedPaneUserSized() && this.usesDefaultSplitLayout()) ||
      this.collapsedPaneFillsAvailableSpace()
    );
  }

  expandedPaneUserSized(): boolean {
    return this.expandedPaneHeightPx() !== null;
  }

  collapsedPaneHeaderHeightPx(): number {
    return this.isApprovalMode() ? 96 : 70;
  }

  expandedPaneHeaderHeightPx(): number {
    const measured = this.expandedPaneHeaderOffsetPx();
    if (measured !== null && measured > 0) {
      return measured;
    }

    return this.isApprovalMode() ? 96 : 70;
  }

  getResizeHandleFillColor(): string {
    if (this.isApprovalMode()) {
      return this.branding.appliedBrandColor() ?? '#4534E4';
    }

    return '#4534E4';
  }

  expandedPaneMinHeightPx(): number {
    return (
      PdfEditorThumbnailsComponent.PAGE_BLOCK_H +
      PdfEditorThumbnailsComponent.BODY_PAD +
      PdfEditorThumbnailsComponent.SPLIT_HANDLE_H
    );
  }

  getExpandedPaneTopHeightPx(): number | null {
    const bodyH = this.expandedPaneHeightPx();
    if (bodyH === null) {
      return null;
    }

    return this.expandedPaneHeaderHeightPx() + bodyH;
  }

  getExpandedPaneBodyMaxHeightPx(doc: ThumbnailRailDoc): number {
    const pageCapContent =
      this.getDocExpandedBodyMaxHeightPx(doc) ??
      PdfEditorThumbnailsComponent.pageBodyHeightPx(this.getPageCountForDoc(doc));
    const pageCap = pageCapContent + PdfEditorThumbnailsComponent.SPLIT_HANDLE_H;

    const container = this.documentsContainerRef()?.nativeElement;
    if (!container) {
      return Math.max(this.expandedPaneMinHeightPx(), pageCap);
    }

    const available =
      container.getBoundingClientRect().height -
      this.collapsedReservedHeightPx() -
      this.expandedPaneHeaderHeightPx();

    return Math.max(
      this.expandedPaneMinHeightPx(),
      Math.min(pageCap, Math.max(this.expandedPaneMinHeightPx(), available))
    );
  }

  expandedPaneMaxHeightPx(): number {
    return (
      this.expandedPaneHeaderHeightPx() +
      PdfEditorThumbnailsComponent.pageBodyHeightPx(this.getExpandedPageCount())
    );
  }

  needsCollapsedFilesScroll(): boolean {
    if (!this.collapsedFilesUseSplitLayout() || this.collapsedPaneFillsAvailableSpace()) {
      return false;
    }

    if (this.collapsedPaneLayoutGrown()) {
      return this.collapsedDocs().length > this.collapsedPeekRows();
    }

    return this.collapsedDocs().length > 3;
  }

  onDocPaneSplitPointerDown(event: PointerEvent, doc: ThumbnailRailDoc): void {
    if (!this.showDocPaneResize(doc)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    const handle = event.currentTarget as HTMLElement;
    const wrap = handle.closest('.pdf-document-card__expanded-wrap') as HTMLElement | null;
    if (!wrap) {
      return;
    }

    const card = wrap.closest('.thumbnail-section.pdf-document-card') as HTMLElement | null;
    const headerEl = card?.querySelector('.pdf-document-card__header') as HTMLElement | null;
    const headerHeight = Math.round(headerEl?.getBoundingClientRect().height ?? 0);
    if (headerHeight > 0) {
      this.expandedPaneHeaderOffsetPx.set(headerHeight);
    }

    const maxH = this.getExpandedPaneBodyMaxHeightPx(doc);
    const measured = Math.round(wrap.getBoundingClientRect().height);
    const minH = this.expandedPaneMinHeightPx();
    const startHeight = Math.min(Math.max(this.expandedPaneHeightPx() ?? measured, minH), maxH);

    this.paneSplitDragging = true;
    this.paneSplitDragStartY = event.clientY;
    this.paneSplitDragStartHeight = startHeight;
    this.paneSplitDragMaxHeight = maxH;
    this.paneSplitDragMinHeight = minH;
    this.expandedPaneHeightPx.set(startHeight);

    handle.setPointerCapture?.(event.pointerId);
  }

  @HostListener('window:pointermove', ['$event'])
  onPaneSplitPointerMove(event: PointerEvent): void {
    if (!this.paneSplitDragging) {
      return;
    }
    const delta = event.clientY - this.paneSplitDragStartY;
    const next = Math.max(
      this.paneSplitDragMinHeight,
      Math.min(this.paneSplitDragMaxHeight, this.paneSplitDragStartHeight + delta)
    );
    this.expandedPaneHeightPx.set(next);
  }

  @HostListener('window:pointerup')
  @HostListener('window:pointercancel')
  onPaneSplitPointerEnd(): void {
    this.paneSplitDragging = false;
  }

  isDocBodyExpanded(doc: ThumbnailRailDoc): boolean {
    if (doc.kind === 'uploaded') {
      return this.isUploadedThumbnailBodyExpanded();
    }

    return this.isAttachmentThumbnailBodyExpanded(doc.index);
  }

  /** An opened card whose file is still being read, so its pages cannot be drawn yet. */
  isDocOpening(doc: ThumbnailRailDoc): boolean {
    const item =
      doc.kind === 'uploaded' ? this.pdfDocs().uploaded : this.getAttachmentPdf(doc.index);
    return !!item && item.proxy === null && this.isDocBodyExpanded(doc);
  }

  getDocumentDisplayName(doc: ThumbnailRailDoc): string {
    if (doc.kind === 'uploaded') {
      return (this.pdfDocs().uploaded?.name ?? '').trim();
    }

    return (this.pdfDocs().attachments?.[doc.index]?.name ?? '').trim();
  }

  getAttachmentPdf(index: number): PdfDocItem | undefined {
    return this.pdfDocs().attachments?.[index];
  }

  trackDocument(_index: number, doc: ThumbnailRailDoc): string {
    return doc.kind === 'uploaded' ? 'uploaded' : `attachment-${doc.index}`;
  }

  getPageCountForDoc(doc: ThumbnailRailDoc): number {
    if (doc.kind === 'uploaded') {
      return this.getUploadedTotalPageCount();
    }

    return this.getAttachmentPdf(doc.index)?.numPages ?? 0;
  }

  needsPageScrollForDoc(doc: ThumbnailRailDoc): boolean {
    return this.getPageCountForDoc(doc) > 3;
  }

  docShowsFewPages(doc: ThumbnailRailDoc): boolean {
    const n = this.getPageCountForDoc(doc);
    return n >= 1 && n < 3;
  }

  docPageStackCapped(doc: ThumbnailRailDoc): boolean {
    return this.getPageCountForDoc(doc) === 3;
  }

  docPanePageScroll(doc: ThumbnailRailDoc): boolean {
    return this.getPageCountForDoc(doc) > 3 || this.isDocExpandedUserSized(doc);
  }

  isDocActiveInViewer(doc: ThumbnailRailDoc): boolean {
    if (doc.kind === 'uploaded') {
      return this.activeDocument() === 'uploaded';
    }

    return this.activeDocument() === doc.index;
  }

  isDocCardActive(doc: ThumbnailRailDoc): boolean {
    return this.isDocBodyExpanded(doc) || this.isDocActiveInViewer(doc);
  }

  showDocPaneResize(doc: ThumbnailRailDoc): boolean {
    return (
      this.isDocBodyExpanded(doc) &&
      this.getPageCountForDoc(doc) > 1 &&
      this.allDocumentsInNaturalOrder().length > 1 &&
      !this.toolbarPointerLocked()
    );
  }

  isDocExpandedUserSized(doc: ThumbnailRailDoc): boolean {
    if (!this.expandedPaneUserSized()) {
      return false;
    }

    const expanded = this.expandedDoc();
    if (!expanded) {
      return false;
    }

    if (doc.kind === 'uploaded') {
      return expanded.kind === 'uploaded';
    }

    return expanded.kind === 'attachment' && doc.index === expanded.index;
  }

  getDocExpandedBodyMaxHeightPx(doc: ThumbnailRailDoc): number | null {
    if (!this.isDocBodyExpanded(doc) || this.getPageCountForDoc(doc) <= 1) {
      return null;
    }

    if (doc.kind === 'uploaded' && this.needsPageScrollForDoc(doc)) {
      return null;
    }

    return PdfEditorThumbnailsComponent.pageBodyHeightPx(this.getPageCountForDoc(doc));
  }

  getDocExpandedBodySplitHeightPx(doc: ThumbnailRailDoc): number | null {
    if (!this.isDocBodyExpanded(doc) || this.getPageCountForDoc(doc) <= 1) {
      return null;
    }
    if (doc.kind === 'uploaded' && this.needsPageScrollForDoc(doc)) {
      return null;
    }
    return this.getExpandedPaneBodyMaxHeightPx(doc);
  }

  private static pageBodyHeightPx(pageCount: number): number {
    if (pageCount <= 3) {
      return (
        pageCount * PdfEditorThumbnailsComponent.PAGE_BLOCK_H +
        Math.max(0, pageCount - 1) * PdfEditorThumbnailsComponent.PAGE_GAP +
        PdfEditorThumbnailsComponent.BODY_PAD
      );
    }

    return (
      3 * PdfEditorThumbnailsComponent.PAGE_BLOCK_H +
      2 * PdfEditorThumbnailsComponent.PAGE_GAP +
      PdfEditorThumbnailsComponent.BODY_PAD +
      PdfEditorThumbnailsComponent.PAGE_BLOCK_H / 2
    );
  }

  getDocExpandedBodyHeightPx(doc: ThumbnailRailDoc): number | null {
    if (!this.isDocExpandedUserSized(doc)) {
      return null;
    }

    return this.expandedPaneHeightPx();
  }

  showDocChevron(doc: ThumbnailRailDoc): boolean {
    return this.getPageCountForDoc(doc) > 0;
  }

  getDocPageCountLabel(doc: ThumbnailRailDoc): number {
    return this.getPageCountForDoc(doc);
  }

  toggleDocumentForRailDoc(doc: ThumbnailRailDoc): void {
    this.toggleDocument(doc.kind === 'uploaded' ? 'uploaded' : doc.index);
  }

  protected isCurrentThumb(index: number, docIndex?: number): boolean {
    const doc = docIndex === undefined ? 'uploaded' : docIndex;
    return this.activeDocument() === doc && index === this.currentPage();
  }

  protected statusOf(index: number, docIndex?: number): PageFieldStatus | null {
    if (docIndex !== undefined) return null;
    const status = this.pageStatus()?.get(index);
    return status && status.pending + status.done > 0 ? status : null;
  }

  onThumbnailClick(index: number, docIndex?: number): void {
    this.thumbnailClick.emit({ index, docIndex });
  }

  protected onThumbnailMenu(event: MouseEvent, index: number, docIndex?: number): void {
    event.preventDefault();
    this.thumbnailMenu.emit({ index, docIndex, x: event.clientX, y: event.clientY });
  }

  protected onThumbnailMenuKey(event: KeyboardEvent, index: number, docIndex?: number): void {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
    event.preventDefault();
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.thumbnailMenu.emit({ index, docIndex, x: box.left + box.width / 2, y: box.top + box.height / 2 });
  }

  getUploadedTotalPageCount(): number {
    return Math.max(this.mainUploadedPageCount(), this.pdfDocs().uploaded?.numPages ?? 0);
  }

  getPageIndicesForDoc(doc: ThumbnailRailDoc): number[] {
    const n = this.getPageCountForDoc(doc);
    return n > 0 ? Array.from({ length: n }, (_, i) => i) : [];
  }

  private isExpandedDoc(doc: ThumbnailRailDoc): boolean {
    const expanded = this.expandedDoc();
    if (!expanded || expanded.kind !== doc.kind) {
      return false;
    }
    return doc.kind === 'uploaded' || doc.index === (expanded as typeof doc).index;
  }

  railPages(doc: ThumbnailRailDoc): number[] {
    if (!this.useVirtualRail() || !this.isExpandedDoc(doc)) {
      return this.getPageIndicesForDoc(doc);
    }
    const end = Math.min(this.railEnd(), this.getPageCountForDoc(doc));
    const first = Math.min(this.railFirst(), end);
    return Array.from({ length: end - first }, (_, i) => first + i);
  }

  /** Spacers stand in for rows that are not created; padding would stop the list shrinking. */
  railSpacerBeforePx(doc: ThumbnailRailDoc): number {
    if (!this.useVirtualRail() || !this.isExpandedDoc(doc)) {
      return 0;
    }
    return this.railSpacerPx(this.railFirst());
  }

  railSpacerAfterPx(doc: ThumbnailRailDoc): number {
    if (!this.useVirtualRail() || !this.isExpandedDoc(doc)) {
      return 0;
    }
    return this.railSpacerPx(Math.max(0, this.getPageCountForDoc(doc) - this.railEnd()));
  }

  private railSpacerPx(rows: number): number {
    return rows > 0 ? rows * this.railRowPx() - PdfEditorThumbnailsComponent.PAGE_GAP : 0;
  }

  private railRowPx(): number {
    return PdfEditorThumbnailsComponent.RAIL_ROW_H + PdfEditorThumbnailsComponent.PAGE_GAP;
  }

  private railBody(): HTMLElement | null {
    return this.hostElement.querySelector<HTMLElement>('.thumbnail-body.pdf-document-pages');
  }

  private railScroller(body: HTMLElement): HTMLElement | null {
    let el: HTMLElement | null = body;
    while (el && el !== this.hostElement.parentElement) {
      const overflow = getComputedStyle(el).overflowY;
      const scrolls = overflow === 'auto' || overflow === 'scroll';
      if (scrolls && el.clientHeight > 0 && el.scrollHeight > el.clientHeight) {
        return el;
      }
      el = el.parentElement;
    }
    return null;
  }

  private syncRailRange(immediate = false): void {
    const doc = this.expandedDoc();
    const body = this.railBody();
    const count = doc ? this.getPageCountForDoc(doc) : 0;
    if (!doc || !body || count === 0) {
      // The drawer creates its rows after it opens; retry until the list and its page count exist.
      if (doc && this.railSyncRetries < PdfEditorThumbnailsComponent.RAIL_SYNC_RETRIES) {
        this.railSyncRetries++;
        setTimeout(
          () => this.syncRailRange(immediate),
          PdfEditorThumbnailsComponent.RAIL_SYNC_RETRY_MS
        );
      }
      return;
    }
    this.railSyncRetries = 0;
    const scroller = this.railScroller(body);
    const rowPx = this.railRowPx();
    const scrolled =
      scroller === body
        ? body.scrollTop
        : scroller
          ? scroller.getBoundingClientRect().top - body.getBoundingClientRect().top
          : 0;
    const offset = scrolled - PdfEditorThumbnailsComponent.RAIL_PADDING_TOP;
    const viewPx = Math.min(scroller?.clientHeight || window.innerHeight, window.innerHeight);
    const overscan = this.railOverscan();
    const first = Math.max(0, Math.floor(offset / rowPx) - overscan);
    const end = Math.min(count, Math.ceil((offset + viewPx) / rowPx) + overscan);
    this.railFirst.set(first);
    this.railEnd.set(end);

    if (this.railRenderTimer !== null) {
      clearTimeout(this.railRenderTimer);
      this.railRenderTimer = null;
    }
    const emit = () =>
      afterNextRender(
        () => this.railRangeChange.emit({ doc, lo: first, hi: Math.max(first, end - 1) }),
        { injector: this.injector }
      );
    if (immediate || this.tuning.skipFastScroll) {
      emit();
      return;
    }
    this.railRenderTimer = setTimeout(() => {
      this.railRenderTimer = null;
      emit();
    }, PdfEditorThumbnailsComponent.RAIL_RENDER_DELAY_MS);
  }

  private revealRailPage(page: number): void {
    const body = this.railBody();
    const expanded = this.expandedDoc();
    if (!body || !expanded) {
      return;
    }
    const active = this.activeDocument();
    const isActive =
      expanded.kind === 'uploaded' ? active === 'uploaded' : active === expanded.index;
    if (!isActive) {
      return;
    }
    const overscan = this.railOverscan();
    const first = this.railFirst();
    const end = this.railEnd();
    if (page >= first + (first > 0 ? overscan : 0) && page < end - overscan) {
      return;
    }
    const scroller = this.railScroller(body);
    if (!scroller) {
      return;
    }
    const bodyTop =
      scroller === body
        ? 0
        : body.getBoundingClientRect().top -
          scroller.getBoundingClientRect().top +
          scroller.scrollTop;
    scroller.scrollTop =
      bodyTop +
      PdfEditorThumbnailsComponent.RAIL_PADDING_TOP +
      Math.max(0, page - 1) * this.railRowPx();
    this.syncRailRange(true);
  }

  private watchRailScroll(): void {
    const onScroll = () => this.syncRailRange();
    this.hostElement.addEventListener('scroll', onScroll, { capture: true, passive: true });
    this.destroyRef.onDestroy(() => {
      this.hostElement.removeEventListener('scroll', onScroll, { capture: true });
      if (this.railRenderTimer !== null) {
        clearTimeout(this.railRenderTimer);
      }
    });
  }

  getUploadedPageArray(): number[] {
    return this.getPageIndicesForDoc({ kind: 'uploaded' });
  }

  getMainUploadedPageCountLabel(): number {
    return this.getUploadedTotalPageCount();
  }

  getAttachmentPagesArray(numPages: number | undefined): number[] {
    return numPages ? Array.from({ length: numPages }, (_, i) => i) : [];
  }

  isActiveAttachment(): boolean {
    return typeof this.activeDocument() === 'number';
  }

  isUploadedThumbnailBodyExpanded(): boolean {
    return this.activeDocumentUpload() === 'uploaded';
  }

  isAttachmentThumbnailBodyExpanded(docIndex: number): boolean {
    const arr = this.attachmentSectionsExpanded();

    return arr?.[docIndex] === true;
  }

  toggleDocument(doc: 'uploaded' | number): void {
    this.toggleDocumentRequest.emit(doc);
  }

  constructor() {
    effect(() => {
      if (!this.useVirtualRail()) return;
      const doc = this.expandedDoc();
      if (doc) this.getPageCountForDoc(doc);
      this.showThumbnail();
      this.pdfDocs();
      untracked(() => {
        afterNextRender(() => this.syncRailRange(true), { injector: this.injector });
        // The phone drawer slides in and lays out its rows after the first render.
        for (const ms of PdfEditorThumbnailsComponent.RAIL_RESYNC_MS) {
          setTimeout(() => this.syncRailRange(true), ms);
        }
      });
    });

    effect(() => {
      if (!this.useVirtualRail()) return;
      const page = this.currentPage();
      this.activeDocument();
      if (!this.showThumbnail()) return;
      untracked(() =>
        afterNextRender(() => this.revealRailPage(page), { injector: this.injector })
      );
    });

    effect(() => {
      if (!this.useVirtualRail() || this.railScrollWired) return;
      untracked(() => {
        this.railScrollWired = true;
        this.watchRailScroll();
      });
    });

    // The phone drawer opens on the page being read.
    effect(() => {
      if (this.layout() !== 'small' || !this.showThumbnail() || this.useVirtualRail()) return;
      untracked(() =>
        afterNextRender(
          () =>
            this.hostElement
              .querySelector('.pdf-page-tile.is-current')
              ?.scrollIntoView({ block: 'center', behavior: 'instant' }),
          { injector: this.injector }
        )
      );
    });

    effect(() => {
      const doc = this.expandedDoc();
      if (!doc) {
        this.lastExpandedThumbRenderKey = null;
        return;
      }

      const docKey = doc.kind === 'uploaded' ? 'uploaded' : `attachment-${doc.index}`;
      const pageCount =
        doc.kind === 'uploaded' ? this.getUploadedTotalPageCount() : this.getPageCountForDoc(doc);

      this.mainUploadedPageCount();
      this.pdfDocs();

      const renderKey = `${docKey}:${pageCount}`;
      if (renderKey === this.lastExpandedThumbRenderKey) {
        return;
      }

      untracked(() => {
        this.expandedPaneHeightPx.set(null);
        afterNextRender(
          () => {
            this.lastExpandedThumbRenderKey = renderKey;
            this.panelExpanded.emit(doc);
          },
          { injector: this.injector }
        );
      });
    });

    effect(() => {
      if (!this.usesDefaultSplitLayout()) {
        untracked(() => {
          this.expandedPaneHeightPx.set(null);
          this.expandedPaneHeaderOffsetPx.set(null);
        });
      }
    });
  }
}
