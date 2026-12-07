import type { PdfEditorFeatures } from '../../models/features-pdf-editor-features.model';
import type { CanvasBackground } from '../../types/layout-canvas-background.types';
import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  inject,
  signal,
  computed,
  ElementRef,
  DestroyRef,
  Injector,
  afterNextRender,
  effect,
  viewChild,
} from '@angular/core';
import { filterMenuItems, stepMenuItem, usableMenuItems } from './pdf-menu-filter';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';

import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, type MatMenuTrigger } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { InlineSvgComponent } from '../../../../shared/components/ui/inline-svg/inline-svg.component';
import { PdfSidePanelsService } from '../../../../shared/components/document/pdf-editor-bus/pdf-side-panels.service';
import { PdfAttachmentsBadgeService } from '../../../../shared/components/document/pdf-editor-bus/pdf-attachments-badge.service';
import { NgbTooltip } from '@ng-bootstrap/ng-bootstrap';
import { PDF_EDITOR_BRANDING } from '../helper/pdf-editor-branding.token';
import { TranslateModule } from '@ngx-translate/core';
import type { ButtonName, PdfPageTool } from '../../types/pdf-editor-toolbar.types';
import type { PdfToolbarMenuEntry, PdfToolbarMenuGroup } from '../../types/pdf-toolbar-menu.types';
import type { FeatureMenuItem } from '../../types/editor-port-feature-menu.types';
import type { FeaturePanel } from '../../enums/editor-port-feature-panel.enum';
import { ToolbarSubmenu } from '../../enums/toolbar-submenu.enum';
import { EDIT_PDF_SHORTCUT } from '../../constants/edit-keys.constants';
import { SheetThemeService } from 'src/app/core/services/appearance/sheet-theme.service';
import { PDF_FULLSCREEN_HANDLER } from '../../constants/fullscreen-handler.constants';
import { PagesSheetHostService } from 'src/app/shared/modern-editor/pages-sheet/pages-sheet-host.service';
import { PdfReadAloudService } from '../../features/read-aloud/pdf-read-aloud.service';
import { SheetThemeMenuComponent } from 'src/app/shared/components/layout/sheet-theme-menu/sheet-theme-menu.component';
export type { PdfPageTool } from '../../types/pdf-editor-toolbar.types';

/** Extra width the bar must have before the full toolbar comes back from compact. */
const TOOLBAR_SPARE_PX = 24;
/** At the first level the gaps close up and search, history and the Edit PDF name step into the menu; the page grid steps aside next, and zoom in / zoom out only once the row still overflows. */
const TIGHTEST = 3;

export type PdfViewTools = Pick<
  PdfEditorFeatures,
  | 'search'
  | 'download'
  | 'print'
  | 'downloadWord'
  | 'zoom'
  | 'thumbnails'
  | 'viewRotate'
  | 'pageNavigation'
  | 'fieldNavigation'
  | 'highlightFields'
  | 'highlightAllFields'
  | 'highlightEmptyFields'
>;

const ALL_VIEW_TOOLS: PdfViewTools = {
  search: true,
  download: true,
  print: true,
  downloadWord: true,
  zoom: true,
  thumbnails: true,
  viewRotate: true,
  pageNavigation: true,
  fieldNavigation: true,
  highlightFields: true,
  highlightAllFields: true,
  highlightEmptyFields: true,
};

/** Zoom sizes offered in the zoom menu, beside the two automatic fits. */
const ZOOM_PRESETS: readonly number[] = [50, 75, 100, 125, 150, 200];

const PHONE_FIELD_NAV_KEY = 'dc-approval-phone-field-row';

function readPhoneFieldNav(): boolean {
  try {
    return localStorage.getItem(PHONE_FIELD_NAV_KEY) === 'true';
  } catch {
    return false;
  }
}

@Component({
  selector: 'dc-pdf-editor-toolbar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslateModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatDividerModule,
    MatAutocompleteModule,
    FormsModule,
    ReactiveFormsModule,
    InlineSvgComponent,
    NgbTooltip,
    SheetThemeMenuComponent,
  ],
  templateUrl: './pdf-editor-toolbar.component.html',
  styleUrls: ['./pdf-editor-toolbar.component.scss', '../pdf-editor.component.scss'],
})
export class PdfEditorToolbarComponent {
  private readonly branding = inject(PDF_EDITOR_BRANDING);
  protected readonly sheetLookOn = inject(SheetThemeService).enabled;

  /** Phone signing: whether the Previous field / Next field row shows; remembered per browser. */
  protected readonly phoneFieldNavOpen = signal(readPhoneFieldNav());
  /**
   * Phone signing page with fields: Previous / Next field sit in the first row, and the zoom and
   * full screen controls move to a second row the signer opens and closes.
   */
  protected readonly phoneFieldRow = computed(
    () =>
      this.isSmallScreen() &&
      this.isApprovalMode() &&
      !!this.existingFieldsLength() &&
      !this.hideNavigationButtons()
  );

  protected togglePhoneFieldNav(): void {
    const next = !this.phoneFieldNavOpen();
    this.phoneFieldNavOpen.set(next);
    try {
      localStorage.setItem(PHONE_FIELD_NAV_KEY, String(next));
    } catch {
      // Storage can be blocked (private mode); the choice then lasts for this page only.
    }
  }
  protected readonly reader = inject(PdfReadAloudService);
  protected readonly sheetLookMenu = viewChild(SheetThemeMenuComponent);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private spaceObserver?: ResizeObserver;
  private spaceObserved: Element[] = [];
  private spaceFrame = 0;
  private cramped = false;
  /** Width the full toolbar needed when it last overflowed; it comes back only with room to spare. */
  private fullWidthNeeded = 0;
  /** How far the compact toolbar is trimmed because a side panel leaves it less room than the window width suggests. */
  protected readonly tight = signal(0);
  /** Width the toolbar needed at each level it was trimmed from. */
  private readonly tightNeeded: number[] = [];
  /**
   * The bar width at which a trimmed level was given back. A level that overflows again straight
   * away needs at least that width to come back, so a bar whose width differs between the two
   * layouts settles instead of flipping.
   */
  private readonly givenBackAt: (number | undefined)[] = [];
  private uncrampedAt: number | undefined;

  constructor() {
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      this.spaceObserver = new ResizeObserver(() => this.scheduleSpaceCheck());
      this.scheduleSpaceCheck();
    });
    // A layout switch or new page count re-renders the groups; measure the toolbar that results.
    effect(() => {
      this.mediumScreen();
      this.isSmallScreen();
      this.numOfPages();
      afterNextRender(() => this.scheduleSpaceCheck(), { injector: this.injector });
    });
    inject(DestroyRef).onDestroy(() => {
      this.spaceObserver?.disconnect();
      cancelAnimationFrame(this.spaceFrame);
    });
  }

  private scheduleSpaceCheck(): void {
    cancelAnimationFrame(this.spaceFrame);
    this.spaceFrame = requestAnimationFrame(() => this.checkSpace());
  }

  /**
   * Reports cramped when the full toolbar overflows its bar, and clear only once the bar is wider
   * than the full toolbar needed, so the two layouts cannot flip-flop.
   */
  private checkSpace(): void {
    const observer = this.spaceObserver;
    const approvalBar = this.approvalLayout()
      ? this.host.querySelector<HTMLElement>('.approval-toolbar')
      : null;
    const bar = approvalBar ?? this.host.querySelector<HTMLElement>('#actions-bar');
    if (!observer || !bar) return;
    const groups = Array.from(bar.children) as HTMLElement[];
    const watched = [this.host, bar, ...groups];
    // Observing again reports a size at once, so only a changed set of elements is re-observed.
    if (
      watched.length !== this.spaceObserved.length ||
      watched.some((el, i) => el !== this.spaceObserved[i])
    ) {
      observer.disconnect();
      watched.forEach(el => observer.observe(el));
      this.spaceObserved = watched;
    }
    if (this.isSmallScreen()) this.setCramped(false);
    const available = bar.clientWidth;
    if (this.cramped && available >= this.fullWidthNeeded + TOOLBAR_SPARE_PX) {
      this.tight.set(0);
      this.uncrampedAt = available;
      return this.setCramped(false);
    }
    const style = getComputedStyle(bar);
    const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const need =
      groups.reduce((sum, group) => sum + Math.max(group.scrollWidth, group.offsetWidth), 0) +
      padding;
    // The signing page's own toolbar has no full layout to fall back to; it is only trimmed.
    if (approvalBar) {
      const gaps = (parseFloat(style.columnGap) || 0) * Math.max(groups.length - 1, 0);
      return this.fitCompact(available, need + gaps);
    }
    // Already compact: the full toolbar is not on screen to measure, so only the compact one is fitted.
    if (this.cramped || this.mediumScreen() || this.isSmallScreen())
      return this.fitCompact(available, need);
    this.tight.set(0);
    if (need > available + 1) {
      this.fullWidthNeeded = Math.max(need, this.uncrampedAt ?? 0);
      this.uncrampedAt = undefined;
      this.setCramped(true);
    } else this.uncrampedAt = undefined;
  }

  /** Trims the compact toolbar a level when it overflows, and gives a level back once there is room to spare. */
  private fitCompact(available: number, need: number): void {
    const level = this.tight();
    if (need > available + 1) {
      if (level < TIGHTEST) {
        this.tightNeeded[level] = Math.max(need, this.givenBackAt[level] ?? 0);
        this.givenBackAt[level] = undefined;
        this.tight.set(level + 1);
      }
      return;
    }
    this.givenBackAt[level] = undefined;
    if (level > 0 && available >= this.tightNeeded[level - 1] + TOOLBAR_SPARE_PX) {
      this.givenBackAt[level - 1] = available;
      this.tight.set(level - 1);
    }
  }

  private setCramped(cramped: boolean): void {
    if (this.cramped === cramped) return;
    this.cramped = cramped;
    this.crampedChange.emit(cramped);
  }

  readonly pdfDocs = input<{ uploaded?: unknown; attachments?: unknown[] }>({});
  readonly isSmallScreen = input(false);
  readonly mediumScreen = input(false);
  readonly numOfPages = input(0);
  readonly currentPageDuplicate = input(1);
  readonly pagesLength = input(0);
  /** The field arrows stay in the bar; with nothing to move between they are disabled, not hidden. */
  protected readonly fieldNavigationEnabled = computed(
    () =>
      this.isPrevNextVisible() &&
      (!this.isApprovalMode() || !!this.existingFieldsLength()) &&
      !this.hideNavigationButtons() &&
      this.isPrevNextEnabled()
  );

  /** When the files follow one another in one scroll, the file the current page belongs to. */
  private readonly pagerFile = computed(() => {
    const ranges = this.attachmentsBadge.fileRanges();
    if (!ranges?.length) return null;
    const index = this.currentPageDuplicate() - 1;
    return (
      ranges.find(range => index >= range.start && index < range.start + range.count) ?? ranges[0]
    );
  });
  /** The pager counts the pages of the file on screen when attachments follow the main file. */
  protected readonly pagerTotal = computed(
    () => this.pagerFile()?.count ?? this.attachmentsBadge.mainPageCount() ?? this.pagesLength()
  );
  protected readonly pagerCurrent = computed(() => {
    const file = this.pagerFile();
    if (file) return this.currentPageDuplicate() - file.start;
    return Math.min(this.currentPageDuplicate(), this.pagerTotal() || this.currentPageDuplicate());
  });

  /** A page typed in the pager is within the open file; the editor goes by the whole scroll. */
  protected pagerInputChange(event: Event): void {
    const file = this.pagerFile();
    const input = event.target as HTMLInputElement;
    const typed = parseInt(input.value, 10);
    if (file && Number.isFinite(typed)) {
      input.value = String(file.start + Math.min(Math.max(typed, 1), file.count));
    }
    this.onPageInputChange.emit(event);
  }
  /** The current page's own label (such as "iii") when it differs from its number. */
  readonly pageLabel = input<string | null>(null);
  readonly zoomInputValue = input('');
  /** Which automatic zoom is on (the page as wide as the viewer, or the whole page), if any. */
  readonly zoomFit = input<'width' | 'page' | null>(null);
  readonly isPrevNextVisible = input(false);
  readonly isPrevNextEnabled = input(false);
  readonly isApprovalMode = input(false);
  readonly existingFieldsLength = input(0);
  /** Every field on the document now, the ones added in this session included: the editor's count. */
  readonly fieldsOnDocument = input(0);
  readonly activeDocument = input<'uploaded' | number>('uploaded');
  readonly hideNavigationButtons = input(false);
  /** A page number past either end was typed: the page box says which pages there are. */
  readonly pageOutOfRange = input(false);
  /** The page box takes no more digits than the page count has, so 1000 cannot go into 20 pages. */
  protected readonly pageDigits = computed(() => String(Math.max(this.pagesLength(), 1)).length);
  readonly hideFieldNavigation = input(false);
  readonly isLargeWidthScreen = input(false);
  readonly shouldReverseToolbar = input(false);
  readonly toolbarPointerLocked = input(false);
  readonly isThumbnailDataReady = input(true);
  /** Undo and redo are offered while fields are being placed, not when signing or viewing. */
  readonly showHistory = input(false);
  /** Grid, rulers and detect: shown while fields are being placed. */
  readonly showEditTools = input(false);
  readonly canUndo = input(false);
  readonly canRedo = input(false);
  readonly gridOn = input(false);
  readonly rulersOn = input(false);
  readonly snapToGrid = input(true);
  /** The grid size picked, in millimetres. */
  readonly gridStepMm = input(10);
  readonly gridSteps = input<readonly number[]>([5, 10, 20]);
  readonly hasGuides = input(false);
  /** The host can create fields from detected suggestions. */
  readonly canDetect = input(false);
  /** Offer the Draw field toggle, and whether draw mode is on. */
  readonly canDraw = input(false);
  readonly drawOn = input(false);
  readonly toggleDraw = output<void>();
  readonly showGridToggle = input(true);
  readonly showRulersToggle = input(true);
  /** The fields list toggle, shown with the other editing views. */
  readonly showFieldsListToggle = input(false);
  readonly fieldsListOn = input(false);
  /** The sender's field review marks (all fields, empty required fields) are offered while editing. */
  readonly highlightOffered = input(false);
  readonly highlightAllOn = input(false);
  readonly highlightEmptyOn = input(false);
  /** Turn, move, delete and add-signatures-page tools for the page being looked at. */
  readonly showPageTools = input(false);
  /** Word's page extras offered with the page tools. */
  readonly pageExtras = input<{
    duplicate: boolean;
    watermark: boolean;
    pageNumbers: boolean;
    headerFooter?: boolean;
    flatten?: boolean;
    extract?: boolean;
    optimize?: boolean;
    compare?: boolean;
    versions?: boolean;
    bookmarks?: boolean;
    comments?: boolean;
    fillable?: boolean;
    imagesToPdf?: boolean;
    pdfToImages?: boolean;
    extractImages?: boolean;
    splitRanges?: boolean;
    removeBlank?: boolean;
    crop?: boolean;
    resize?: boolean;
    properties?: boolean;
    bates?: boolean;
    ocr?: boolean;
    measure?: boolean;
    mergePdfs?: boolean;
    pageGrid?: boolean;
  }>({ duplicate: false, watermark: false, pageNumbers: false });
  readonly pageToolsBusy = input(false);
  readonly canMovePageUp = input(false);
  readonly canMovePageDown = input(false);
  readonly canDeletePage = input(false);
  readonly detecting = input(false);
  readonly searchOpen = input(false);
  readonly readAloudOffered = input(false);
  /** The viewing tools this environment and screen offer; each hidden one is not shown anywhere. */
  readonly viewTools = input<PdfViewTools>(ALL_VIEW_TOOLS);
  readonly readerViewOffered = input(false);
  /** The pages sheet is open (phones). */
  readonly thumbnailsOpen = input(false);

  public readonly documentsColumnWidthPx = input<number>(0);

  readonly toggleThumbnail = output<void>();
  readonly changeColor = output<{ button: ButtonName; isHover: boolean }>();
  readonly fullView = output<void>();
  readonly fullWidth = output<void>();
  readonly gotoPreviousPage = output<void>();
  readonly gotoNextPage = output<void>();
  readonly goToFirstPage = output<void>();
  readonly goToLastPage = output<void>();
  readonly onPageInputPaste = output<ClipboardEvent>();
  readonly onPageInputKeyDown = output<KeyboardEvent>();
  readonly onPageInputChange = output<Event>();
  readonly onPageInputBlur = output<void>();
  readonly zoomIn = output<void>();
  readonly zoomOut = output<void>();
  /** A zoom picked from the zoom menu, as a percentage. */
  readonly zoomTo = output<number>();
  protected readonly zoomPresets = ZOOM_PRESETS;
  readonly goToPreviousField = output<void>();
  readonly goToNextField = output<void>();
  readonly externalDownload = output<void>();
  readonly downloadWord = output<void>();
  readonly externalPrint = output<void>();
  readonly presentationMode = output<void>();
  /** Off: the screen's own full screen switch (PDF_FULLSCREEN_HANDLER) takes Presentation mode's place. */
  readonly presentationOffered = input(true);
  private readonly fullscreenHandler = inject(PDF_FULLSCREEN_HANDLER);
  protected readonly fullScreenSwitchOffered = !!this.fullscreenHandler?.active;
  protected readonly fullScreenOn = computed(() => this.fullscreenHandler?.active?.() ?? false);
  /** A focus layout that sits beside presentation mode instead of replacing it. */
  protected readonly focusSwitchOffered =
    this.fullScreenSwitchOffered && !!this.fullscreenHandler?.keepsPresentation;
  protected readonly fullScreenLabelKey = this.fullscreenHandler?.labelKey ?? 'MRA_FULLSCREEN';

  protected toggleFullScreen(): void {
    this.fullscreenHandler?.toggle();
  }
  readonly rotateLeft = output<void>();
  readonly rotateRight = output<void>();
  readonly rotateMore = output<void>();
  /** True when the full toolbar does not fit its bar; the host then shows the compact layout. */
  readonly crampedChange = output<boolean>();
  readonly undo = output<void>();
  readonly redo = output<void>();
  readonly toggleGrid = output<void>();
  readonly toggleRulers = output<void>();
  readonly toggleSnap = output<void>();
  readonly gridStep = output<number>();
  readonly clearGuides = output<void>();
  readonly shortcuts = output<void>();
  readonly toggleFieldsList = output<void>();
  readonly highlightAll = output<void>();
  readonly highlightEmpty = output<void>();
  readonly pageTool = output<PdfPageTool>();
  /** Editing the PDF's text is offered, and whether it is on. */
  readonly showTextTools = input(false);
  readonly textEditing = input(false);
  protected readonly editPdfShortcut = EDIT_PDF_SHORTCUT;
  readonly showTextCheck = input(false);
  readonly showShortcuts = input(true);
  /** Round resize handles on every side of a field instead of the corner grip. */
  readonly showResizeHandles = input(false);
  readonly circleHandles = input(false);
  readonly toggleHandles = output<void>();
  /** The backgrounds offered behind the pages (none hides the item) and the one in use. */
  readonly canvasBackgrounds = input<readonly CanvasBackground[]>([]);
  readonly canvasBackground = input('grey');
  readonly canvasBackgroundChange = output<CanvasBackground>();
  /** Field corner roundness offered (none hides the item) and the one in use. */
  readonly fieldRadii = input<readonly number[]>([]);

  protected readonly Submenu = ToolbarSubmenu;
  /**
   * The option list open under its item. They open in place rather than as nested menus: the editor
   * menu scrolls, and a nested menu opened from a scrolled menu is placed off screen.
   */
  protected readonly openSubmenu = signal<ToolbarSubmenu | null>(null);

  protected toggleSubmenu(which: ToolbarSubmenu, event?: Event): void {
    const opening = this.openSubmenu() !== which;
    this.openSubmenu.set(opening ? which : null);
    const item = event?.currentTarget as HTMLElement | null;
    if (opening && item) {
      afterNextRender(() => item.nextElementSibling?.scrollIntoView({ block: 'nearest' }), {
        injector: this.injector,
      });
    }
  }

  protected gridStepLabel(step: number): string {
    return step < 10 ? `${step} mm` : `${step / 10} cm`;
  }

  /** Cell size of the grid size preview: grows with the step, kept readable inside the swatch. */
  protected gridPreviewCell(step: number): string {
    const px = Math.min(16, Math.max(5, Math.round(step * 0.7)));
    return `${px}px ${px}px`;
  }
  readonly fieldRadius = input(3);
  readonly fieldRadiusChange = output<number>();
  readonly detect = output<void>();
  readonly toggleSearch = output<void>();
  readonly readerViewRequested = output<void>();
  /** The right-click menu's actions for the selection, the current page and the document. */
  readonly contextMenu = input<readonly PdfToolbarMenuGroup[]>([]);
  readonly contextAction = output<PdfToolbarMenuEntry>();
  /** The document tools (page stamps, pages per sheet, booklet, split) offered here. */
  readonly featureItems = input<readonly FeatureMenuItem[]>([]);
  readonly featurePanel = output<FeaturePanel>();
  protected readonly sidePanels = inject(PdfSidePanelsService);
  protected readonly pagesSheet = inject(PagesSheetHostService);
  /** Laptop and tablet: the signing page's toolbar, with the editing tools added for the editors. */
  protected readonly approvalLayout = computed(() => !this.isSmallScreen());
  protected readonly attachmentsBadge = inject(PdfAttachmentsBadgeService);

  protected hoveredButton = signal<ButtonName | null>(null);

  /** The page tools' document-wide extras, listed with the document tools. */
  protected readonly documentToolExtras = computed(() => {
    if (!this.showPageTools()) return false;
    const extras = this.pageExtras();
    return !!(
      extras.bookmarks ||
      extras.versions ||
      extras.compare ||
      extras.extract ||
      extras.optimize ||
      extras.comments ||
      extras.fillable ||
      extras.imagesToPdf ||
      extras.pdfToImages ||
      extras.extractImages ||
      extras.splitRanges ||
      extras.removeBlank ||
      extras.crop ||
      extras.resize ||
      extras.properties ||
      extras.mergePdfs ||
      extras.pageGrid ||
      extras.bates ||
      extras.ocr
    );
  });

  /** The measure tool only reads the pages, so it is offered wherever the menu is. */
  protected readonly measureOffered = computed(() => !!this.pageExtras().measure);

  /** Where the page tools are hidden (signing), the bookmarks still open to jump to a section. */
  protected readonly bookmarksToRead = computed(
    () => !this.showPageTools() && !!this.pageExtras().bookmarks
  );

  /** The Document actions already offer the fields list, so its own toggle is left out. */
  protected readonly fieldsListInMenu = computed(() =>
    this.contextMenu().some(group =>
      group.entries.some(entry => entry.item.action === 'fieldsList')
    )
  );

  /** Closes the menu first, so a dialog the action opens is not covered and keeps the focus. */
  protected runAfterMenu(trigger: MatMenuTrigger, action: { emit(): void }): void {
    trigger.closeMenu();
    action.emit();
  }

  readonly actionsBarWidth = computed(() => {
    const ready = this.isThumbnailDataReady();
    const small = this.isSmallScreen();
    const rail = this.documentsColumnWidthPx();
    if (!ready && !small) return '100%';
    if (small || rail <= 0) return '100%';
    return `calc(100% - ${rail}px)`;
  });

  readonly hasPdfDocs = computed(
    () =>
      !!(this.pdfDocs().uploaded || (this.pdfDocs().attachments?.length ?? 0) > 0) ||
      this.pagesLength() > 0
  );

  /** The search button was pressed with a pointer, so the click that follows is already handled. */
  private searchPressed = false;

  /**
   * Search opens on the press itself: while fields are selected the editor re-renders between the
   * press and the release, and the browser then drops the click, so a first click did nothing.
   */
  protected searchPress(event: MouseEvent): void {
    if (event.button !== 0) return;
    this.searchPressed = true;
    this.toggleSearch.emit();
  }

  /** Keyboard and assistive-technology clicks come without a press; a pressed click is skipped. */
  protected searchClick(): void {
    if (this.searchPressed) {
      this.searchPressed = false;
      return;
    }
    this.toggleSearch.emit();
  }

  /** A key press starts a fresh activation, so a stale press never swallows a keyboard click. */
  protected searchKey(): void {
    this.searchPressed = false;
  }

  /** The ⋮ menu's search: what is typed, and how many rows match it. */
  protected readonly menuQuery = signal('');
  protected readonly menuShown = signal(0);
  private readonly menuSearch = viewChild<ElementRef<HTMLInputElement>>('menuSearch');
  private readonly menuBody = viewChild<ElementRef<HTMLElement>>('menuBody');
  private menuPanelKeys: { panel: HTMLElement; listener: (event: KeyboardEvent) => void } | null =
    null;

  /** The open menu's search box and rows, read from its panel (the viewChild may lag behind it). */
  private menuParts(): { search: HTMLInputElement | null; body: HTMLElement | null } {
    const panel = this.menuPanelKeys?.panel ?? null;
    const search =
      panel?.querySelector<HTMLInputElement>('.pdf-menu-search__input') ??
      this.menuSearch()?.nativeElement ??
      null;
    return {
      // A page theme may hide the search; typing then must not filter the rows unseen.
      search:
        search && !isHidden(search.closest<HTMLElement>('.pdf-menu-search') ?? search)
          ? search
          : null,
      body:
        panel?.querySelector<HTMLElement>('.pdf-menu-body') ??
        this.menuBody()?.nativeElement ??
        null,
    };
  }

  protected filterMenu(query: string): void {
    this.menuQuery.set(query);
    const body = this.menuParts().body;
    this.menuShown.set(body ? filterMenuItems(body, query) : 0);
  }

  protected resetMenuSearch(): void {
    if (this.menuPanelKeys) {
      this.menuPanelKeys.panel.removeEventListener('keydown', this.menuPanelKeys.listener, true);
      this.menuPanelKeys = null;
    }
    this.filterMenu('');
  }

  /**
   * Typing anywhere in the open menu goes into its search, and the arrows, Home and End move over
   * the rows showing and usable (Material's own keys would land on rows the search hid).
   */
  protected onMenuOpened(trigger: MatMenuTrigger): void {
    // Material puts the focus on the panel or its first row once it renders; the search takes it after.
    setTimeout(() => {
      if (!trigger.menuOpen) return;
      const id = (trigger.menu as { panelId?: string } | null)?.panelId;
      const panel =
        (id ? document.getElementById(id) : null) ??
        this.menuSearch()?.nativeElement.closest<HTMLElement>('.mat-mdc-menu-panel') ??
        null;
      if (!panel) return;
      // The search box sits beside the rows, so only the rows carry the menu role.
      panel.setAttribute('role', 'group');
      if (this.menuPanelKeys?.panel !== panel) {
        this.resetMenuSearch();
        const listener = (event: KeyboardEvent): void => this.onMenuPanelKey(event);
        panel.addEventListener('keydown', listener, true);
        this.menuPanelKeys = { panel, listener };
      }
      this.menuParts().search?.focus({ preventScroll: true });
    });
  }

  private onMenuPanelKey(event: KeyboardEvent): void {
    const { search, body } = this.menuParts();
    if (!search || !body || event.target === search) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    const take = (): void => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (event.key.length === 1 && event.key !== ' ') {
      take();
      search.focus();
      this.filterMenu(this.menuQuery() + event.key);
      return;
    }
    if (event.key === 'Backspace' && this.menuQuery()) {
      take();
      search.focus();
      this.filterMenu(this.menuQuery().slice(0, -1));
      return;
    }
    const items = usableMenuItems(body);
    const moves: Record<string, () => HTMLElement | null> = {
      ArrowDown: () => stepMenuItem(items, document.activeElement, 1),
      ArrowUp: () => stepMenuItem(items, document.activeElement, -1),
      Home: () => items[0] ?? null,
      End: () => items[items.length - 1] ?? null,
    };
    const move = moves[event.key];
    if (!move) return;
    take();
    move()?.focus();
  }

  /** In the search: the arrows step into the rows, Enter runs the first row, Escape clears first. */
  protected onMenuSearchKey(event: KeyboardEvent): void {
    const body = this.menuParts().body;
    const items = body ? usableMenuItems(body) : [];
    if (event.key === 'Escape' && this.menuQuery()) {
      event.preventDefault();
      event.stopPropagation();
      this.filterMenu('');
      return;
    }
    if (event.key === 'Escape' || event.key === 'Tab') return;
    event.stopPropagation();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      (event.key === 'ArrowDown' ? items[0] : items[items.length - 1])?.focus();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      items[0]?.click();
    }
  }

  /**
   * Some hosts cancel Enter on an ancestor so it never submits their form, which also cancels the
   * button's native click. Enter opens the menu here, on its search, and cancels that click.
   */
  protected openMenuWithEnter(event: Event, trigger: MatMenuTrigger): void {
    event.preventDefault();
    if (trigger.menuOpen) return;
    trigger.openMenu();
  }

  protected selectPageInput(event: FocusEvent): void {
    (event.target as HTMLInputElement | null)?.select();
  }

  onHover(button: ButtonName, isHover: boolean): void {
    this.hoveredButton.set(isHover ? button : null);
    this.changeColor.emit({ button, isHover });
  }

  onToggleThumbnail(): void {
    this.toggleThumbnail.emit();
  }

  getBrandingColor(button: ButtonName): string {
    const h = this.hoveredButton();
    if (h === button) {
      return this.branding.brandColor() ?? '#4534E4';
    }
    return 'var(--text-strong)';
  }

  getPrevNextColor(button: 'prevField' | 'nextField'): string {
    const h = this.hoveredButton();
    return h === button ? '#fff' : (this.branding.brandColor() ?? '#4534E4');
  }
}

/** Hidden by its own or a parent's display rule (a page theme can hide the menu search). */
function isHidden(element: HTMLElement): boolean {
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    if (getComputedStyle(node).display === 'none') return true;
    if (node.classList.contains('mat-mdc-menu-panel')) return false;
  }
  return false;
}
