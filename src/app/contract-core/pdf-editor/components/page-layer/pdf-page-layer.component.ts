import { closestOf } from '../../pdf-event-target';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { resizeRect, type ResizeDir } from '../../pdf-layout';
import {
  angleFromPointer,
  isRotatable,
  rotationFromDrag,
  rotationOf,
} from '../../pdf-field-rotation';
import { localDelta, towards, turnedResize, turnedRoom } from '../../pdf-field-turn';
import { TranslateModule } from '@ngx-translate/core';
import { MatIconModule } from '@angular/material/icon';
import { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { PdfFieldLayerMode } from '../../enums/dom-field-layer-pdf-field-layer-mode.enum';
import { PdfFieldLook } from '../../models/dom-field-layer-pdf-field-look.model';
import {
  PdfLayerItem,
  PdfLayerPointer,
  PdfPageFieldLayerComponent,
} from '../../shared/page-field-layer/pdf-page-field-layer.component';
import type { PdfGuideLine } from '../../models/model-pdf-guide-line.model';
import { getPdfViewerDefaultResizeMinimums } from '../../../../shared/components/document/pdf-viewer/pdf-files/pdf-text-files';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfTextService } from '../../services/text/pdf-text.service';
import { PdfTextLayerComponent } from '../text-layer/pdf-text-layer.component';
import { PdfTabOrderBadgesComponent } from '../../features/tab-order/components/tab-order-badges/tab-order-badges.component';
import type { PdfEditorFeatures } from '../../models/features-pdf-editor-features.model';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { fieldKey, PdfFieldStore } from '../../services/field-store/pdf-field-store.service';
import { dropGroup, dropRect } from '../../pdf-page-drop';
import { DragSurface } from '../../pdf-drag-surface';
import type { DetectedField } from '../../models/detected-field.model';
import { clampGroupDelta, settleMoves } from '../../pdf-arrange';
import { spacingSnap } from '../../pdf-spacing';
import { lockedFieldTakesMenu } from '../../pdf-menu';
import {
  boundsOf,
  mmToPoints,
  moveGuide,
  onPage,
  removeGuide,
  snapToGrid,
  snapToGuides,
} from '../../pdf-layout';
import { GuideAxis } from '../../types/layout-guide-axis.types';
import { NO_GUIDES } from '../../constants/layout.constants';
import { RulerGuides } from '../../models/layout-ruler-guides.model';
import {
  clampToPage,
  findFreeSpot,
  limitEdges,
  limitScale,
  rectOf,
  snap,
} from '../../pdf-geometry';
import { PdfRect } from '../../models/geometry-pdf-rect.model';
import { checkUpload, UPLOAD_RULES } from 'src/app/shared/utils/upload-check.util';
import { tabOrdered } from '../../features/tab-order/tab-order';
import { LanguageCodeEnum } from '../../../../shared/types/enums/language-code.enum';
import {
  isDrag,
  keepsRatio,
  keyResizeRect,
  moveWithinPage,
  nudgeRect,
  stopAtOthers,
  RATIO_LOCKED_TYPES,
  resizeWithinPage,
  sameRect,
  toPageDelta,
} from '../../pdf-signer-arrange';
import { signerFieldFilled } from '../../shared/dom-field-layer/pdf-signer-field-state';

/** Fields the approval field guide steps over (as the editor's Next / Previous does). */
const GUIDE_SKIPPED_TYPES = new Set<FieldType>([
  FieldType.HijriDate,
  FieldType.SignDate,
  FieldType.QrCode,
]);

const DRAG_THRESHOLD_PX = 1;
const SNAP_PX = 6;
const PAGE_PAD = 1;

const FONT_SIZED_TYPES = new Set<FieldType>([
  FieldType.Text,
  FieldType.FullName,
  FieldType.Email,
  FieldType.Company,
  FieldType.JobTitle,
  FieldType.HijriDate,
  FieldType.SignDate,
  FieldType.Mobile,
  FieldType.Dropdown,
  FieldType.RadioGroup,
  FieldType.Checkbox,
  FieldType.Barcode,
]);

/**
 * Types whose box holds a line of text, so their minimum follows the font and the text. A check
 * box keeps its own square minimum whatever font its label uses.
 */
const TEXT_MINIMUM_TYPES = new Set<FieldType>(
  [...FONT_SIZED_TYPES].filter(type => type !== FieldType.Checkbox)
);

/**
 * Types drawn on the page and written to the file as a square whose side is the box width, so
 * every resize keeps the box square.
 */
export const SQUARE_TYPES = new Set<FieldType>([FieldType.Checkbox]);

/** Field types whose box can be resized on the page. */
export const RESIZABLE_TYPES = new Set<FieldType>([
  ...FONT_SIZED_TYPES,
  FieldType.Initials,
  FieldType.Signature,
  FieldType.Stamp,
  FieldType.QrCode,
]);
RESIZABLE_TYPES.delete(FieldType.Dropdown);
RESIZABLE_TYPES.delete(FieldType.RadioGroup);

/** The parts of a placed field that decide what its signer may do with it. */
export interface SignerArrangeSubject {
  type?: unknown;
  moveable?: unknown;
  resizeable?: unknown;
  isApproval?: unknown;
}

/**
 * What the sender lets the signer do with one of the signer's own fields. Only a flag saved as
 * true counts, so a field from an older contract can be neither moved nor resized. The signing
 * API sends every field as `immutable` and `isLocked` is the sender's editor lock, so neither
 * holds the signer back.
 */
/** How long a finger rests on a field the signer may arrange before it is picked rather than filled. */
const LONG_PRESS_MS = 450;

export function signerArrangeRights(field: SignerArrangeSubject): {
  move: boolean;
  resize: boolean;
} {
  const own = String(field.isApproval) === 'true';
  return {
    move: own && field.moveable === true,
    resize: own && field.resizeable === true && RESIZABLE_TYPES.has(field.type as FieldType),
  };
}

/**
 * The smallest box a field may be resized to: its type's minimum, or what its font needs. The
 * signing page records each field's sent size as its minimum, so a signer's resize passes
 * `ownMinimums: false` to fall back to the type's minimum and may shrink the field.
 */
export function resizeMinimums(
  field: FieldInterfaceNew,
  ownMinimums = true
): { minW: number; minH: number } {
  const defaults = getPdfViewerDefaultResizeMinimums(field.type);
  const fontSize = Number(field.formatting?.fontSize);
  if (TEXT_MINIMUM_TYPES.has(field.type) && fontSize) {
    const calcW = fontSize * 0.5 * (field.defaultValue?.length || 0);
    return { minW: Math.min(Math.max(calcW, 100), 500), minH: fontSize };
  }
  return {
    minW: ownMinimums && field.minWidth > 0 ? field.minWidth : defaults.minW,
    minH: ownMinimums && field.minHeight > 0 ? field.minHeight : defaults.minH,
  };
}

function edgeGuides(rect: PdfRect, width: number, height: number): PdfGuideLine[] {
  const bottom = rect.y + rect.height;
  const right = rect.x + rect.width;
  return [
    { x1: 0, y1: rect.y, x2: width, y2: rect.y },
    { x1: 0, y1: bottom, x2: width, y2: bottom },
    { x1: rect.x, y1: 0, x2: rect.x, y2: height },
    { x1: right, y1: 0, x2: right, y2: height },
  ];
}

/**
 * The fields of one page, mounted inside pdf.js's page element only while the page is near the
 * screen. Geometry is PDF points at scale 1; zoom only changes how the layer draws them.
 */
@Component({
  selector: 'dc-pdf-page-layer',
  imports: [
    PdfPageFieldLayerComponent,
    PdfTextLayerComponent,
    PdfTabOrderBadgesComponent,
    TranslateModule,
    MatIconModule,
  ],
  templateUrl: './pdf-page-layer.component.html',
  styleUrl: './pdf-page-layer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-approval]': 'context.isApproval()',
    '[class.has-insert-open]': 'insertOpen()',
    '(document:pointerdown)': 'insertOpen.set(false)',
  },
})
export class PdfPageLayerComponent {
  readonly page = input.required<number>();

  protected readonly context = inject(PdfEditorContext);
  protected get features(): PdfEditorFeatures {
    return this.context.features();
  }
  private readonly store = inject(PdfFieldStore);
  private readonly engine = inject(PdfEngine);
  private readonly text = inject(PdfTextService);
  /** The + under the page, where the screen can change pages and the switch allows it. */
  protected readonly showInsert = computed(
    () => this.context.editing() && this.context.pageEditsOffered() && this.features.insertPages
  );
  protected readonly insertOpen = signal(false);

  protected closeInsert(event: Event): void {
    event.stopPropagation();
    this.insertOpen.set(false);
  }

  protected insert(what: 'blank' | 'signatures'): void {
    this.insertOpen.set(false);
    this.context.insertError.set(null);
    this.context.insertPages(this.page(), what);
  }

  protected async insertFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.context.insertError.set(null);
    const problem = await checkUpload(file, UPLOAD_RULES.pdf);
    if (problem) {
      this.context.insertError.set(
        problem === 'tooLarge' ? 'PDF_EDITOR_UPLOAD_TOO_LARGE' : 'PDF_EDITOR_INSERT_NOT_PDF'
      );
      return;
    }
    this.insertOpen.set(false);
    this.context.insertPages(this.page(), 'pdf', file);
  }

  /** The page's text is being edited: fields step back so clicks reach the text. */
  protected readonly textMode = computed(
    () => this.text.active() && this.context.editing() && this.features.editText
  );

  protected readonly guides = signal<PdfGuideLine[]>([]);
  protected readonly previewId = signal<string | null>(null);
  protected readonly previewGroup = signal<ReadonlySet<string> | null>(null);
  protected readonly preview = signal<{
    dx: number;
    dy: number;
    scale: number;
    rotation?: number;
  } | null>(null);
  protected readonly zoom = computed(() => (this.engine.zoomPercent() ?? 100) / 100);
  protected readonly pageSize = computed(() => {
    this.engine.zoomPercent();
    return this.engine.pageSize(this.page());
  });

  private readonly fields = computed(() => this.store.byPage().get(this.page()) ?? []);

  /** Guides show with the rulers, only while fields are being placed. */
  protected readonly showGuides = computed(
    () => this.context.rulers() && this.context.editing() && this.features.rulers
  );
  protected readonly pageGuides = computed<RulerGuides>(() =>
    this.showGuides() ? (this.context.rulerGuides().get(this.page()) ?? NO_GUIDES) : NO_GUIDES
  );
  protected readonly draft = computed(() => {
    const draft = this.context.guideDraft();
    return draft && draft.page === this.page() ? draft : null;
  });
  /** The grid spacing in PDF points. */
  protected readonly gridPoints = computed(() => mmToPoints(this.context.gridStepMm()));
  /** The grid step fields land on while dragged; 0 when the grid is hidden or snapping is off. */
  private readonly snapStep = computed(() =>
    this.context.grid() && this.context.snapToGrid() && this.context.editing() && this.features.grid
      ? this.gridPoints()
      : 0
  );

  protected toCm(points: number): string {
    return ((points / 72) * 2.54).toFixed(1);
  }

  /** Snaps a dragged box to the grid, then to the guides; the guides win where both apply. */
  private snapToLayout(rect: PdfRect, threshold: number): PdfRect {
    const step = this.snapStep();
    const next = step ? { ...rect, ...snapToGrid(rect, step) } : rect;
    const onGuide = snapToGuides(next, this.pageGuides(), threshold);
    return { ...next, x: onGuide.x ?? next.x, y: onGuide.y ?? next.y };
  }

  private setGuides(change: (guides: RulerGuides) => RulerGuides): void {
    const page = this.page();
    const all = new Map(this.context.rulerGuides());
    const next = change(all.get(page) ?? NO_GUIDES);
    if (next.x.length || next.y.length) all.set(page, next);
    else all.delete(page);
    this.context.rulerGuides.set(all);
  }

  protected deleteGuide(axis: GuideAxis, index: number): void {
    this.setGuides(guides => removeGuide(guides, axis, index));
  }

  /** Drags a guide along the page; dropped off the page, it is removed. */
  protected dragGuide(axis: GuideAxis, index: number, event: PointerEvent): void {
    if (event.button > 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
    const size = this.engine.pageSize(this.page());
    const element = this.engine.pageElement(this.page());
    if (!size || !element) return;
    const length = axis === 'x' ? size.width : size.height;
    let at = this.pageGuides()[axis][index];
    this.track(
      event,
      (_dx, _dy, move) => {
        const box = element.getBoundingClientRect();
        at =
          axis === 'x'
            ? ((move.clientX - box.left) / box.width) * size.width
            : ((move.clientY - box.top) / box.height) * size.height;
        if (onPage(at, length)) this.setGuides(guides => moveGuide(guides, axis, index, at));
      },
      () => {
        if (!onPage(at, length)) this.deleteGuide(axis, index);
      }
    );
  }

  /** Arrow keys move a focused guide a point (ten with Shift); Delete removes it. */
  protected guideKey(axis: GuideAxis, index: number, event: KeyboardEvent): void {
    const size = this.engine.pageSize(this.page());
    const back = axis === 'x' ? 'ArrowLeft' : 'ArrowUp';
    const forward = axis === 'x' ? 'ArrowRight' : 'ArrowDown';
    if (event.key === 'Delete' || event.key === 'Backspace') {
      this.deleteGuide(axis, index);
    } else if ((event.key === back || event.key === forward) && size) {
      const step = (event.shiftKey ? 10 : 1) * (event.key === back ? -1 : 1);
      const length = axis === 'x' ? size.width : size.height;
      const at = Math.min(length, Math.max(0, this.pageGuides()[axis][index] + step));
      this.setGuides(guides => moveGuide(guides, axis, index, at));
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }
  protected readonly diffMarks = computed(() => this.context.compareMarks().get(this.page()) ?? []);
  protected readonly suggestions = computed(() =>
    this.context.editing()
      ? (this.context.suggestionsHidden() ? [] : this.context.suggestions()).filter(
          found => found.page === this.page()
        )
      : []
  );

  protected readonly items = computed<PdfLayerItem[]>(() => {
    const selectedIds = this.store.selectedIds();
    const focusedId = this.store.focusedId();
    this.context.arrangeId();
    this.context.arranged();
    this.context.highlightAll();
    this.context.highlightEmpty();
    const approval = this.context.isApproval();
    const live = !this.context.isView() && !this.context.isFullscreen() && !this.textMode();
    return this.fields().map(field => ({
      field,
      look: approval
        ? this.approvalLook(field, live, focusedId)
        : this.editLook(field, live, selectedIds),
    }));
  });

  private approvalLook(
    field: FieldInterfaceNew,
    live: boolean,
    focusedId: string | null
  ): PdfFieldLook {
    const pulseAll = live && this.context.highlightAll();
    const focused = live && focusedId === fieldKey(field);
    const filled = this.approvalFieldFilled(field);
    const markRequired = live && !!field.required && !filled;
    const emptyMark = live && !filled && this.context.highlightEmpty();
    const outlinePulse = pulseAll && !emptyMark;
    const rights = this.arrangeRights(field, live);
    const key = fieldKey(field);
    return {
      mode: PdfFieldLayerMode.Approval,
      interactive: live,
      selected: (rights.move || rights.resize) && this.context.arrangeId() === key,
      focused,
      outlinePulse,
      emptyMark,
      markRequired,
      position: focused ? this.signerPosition(field) : null,
      highlightColor: focused || outlinePulse ? this.context.highlightColor(field) : undefined,
      showGear: focused && this.context.showsGear(field),
      controls: { resize: rights.resize, delete: false, settings: false, move: rights.move },
      cornersOnly: RATIO_LOCKED_TYPES.has(String(field.type)),
      arranged: this.context.arranged().has(key),
    };
  }

  /** What the sender lets the signer do with one of the signer's own fields on this screen. */
  private arrangeRights(
    field: FieldInterfaceNew,
    live: boolean
  ): { move: boolean; resize: boolean } {
    const allowed = live && this.features.approvalMoveResize;
    const rights = signerArrangeRights(field);
    return { move: allowed && rights.move, resize: allowed && rights.resize };
  }

  /** The signer's own fields in the order the field guide visits them. */
  private readonly signerOrder = computed(() =>
    tabOrdered(
      this.store
        .fields()
        .filter(
          field =>
            String(field.isApproval) === 'true' && !GUIDE_SKIPPED_TYPES.has(field.type as FieldType)
        ),
      this.context.lang() === LanguageCodeEnum.Arabic
    )
  );

  private signerPosition(field: FieldInterfaceNew): { index: number; total: number } | null {
    if (!this.context.inlineTextEntry()) return null;
    const order = this.signerOrder();
    const key = fieldKey(field);
    const index = order.findIndex(item => fieldKey(item) === key);
    return index < 0 ? null : { index: index + 1, total: order.length };
  }

  private approvalFieldFilled(field: FieldInterfaceNew): boolean {
    const value = field.value;
    return (
      String(field.defaultValue ?? '').trim() !== '' ||
      value === true ||
      (value != null && value !== false && String(value).trim() !== '')
    );
  }

  private editLook(
    field: FieldInterfaceNew,
    live: boolean,
    selectedIds: ReadonlySet<string>
  ): PdfFieldLook {
    const immutable = !!field.immutable;
    const canResize = RESIZABLE_TYPES.has(field.type);
    const emptyMark =
      live && this.context.highlightEmpty() && !!field.required && !this.approvalFieldFilled(field);
    return {
      mode: live ? PdfFieldLayerMode.Edit : PdfFieldLayerMode.View,
      interactive: live && !immutable,
      outlinePulse: live && this.context.highlightAll() && !emptyMark,
      emptyMark,
      locked: lockedFieldTakesMenu(live, field, this.features) && this.context.canToggleLock(field),
      selected: live && selectedIds.has(fieldKey(field)),
      focused: false,
      showGear: false,
      controls: {
        resize: !immutable && canResize,
        delete: !immutable,
        settings: !immutable,
        rotate: !immutable && isRotatable(field.type) && this.features.fieldRotation,
      },
      owner: live ? this.ownerOf(field) : null,
      handles: this.features.resizeHandles ? this.context.resizeHandles() : 'corner',
    };
  }

  private ownerOf(field: FieldInterfaceNew): { name: string; color: string } | null {
    if (!this.features.recipientChip) return null;
    const owner = this.context.recipientOf(field);
    return owner ? { name: owner.name, color: owner.color } : null;
  }

  protected onPointer(pointer: PdfLayerPointer): void {
    const field = this.fields().find(f => fieldKey(f) === pointer.fieldId);
    if (!field || pointer.event.button > 0) return;
    pointer.event.preventDefault?.();

    if (this.context.isApproval()) {
      this.onApprovalPointer(field, pointer);
      return;
    }
    if (pointer.control?.startsWith('resize-')) {
      this.resizeEdge(field, pointer.control.slice(7) as ResizeDir, pointer.event);
      return;
    }
    switch (pointer.control) {
      case 'rotate':
        this.rotate(field, pointer.event);
        return;
      case 'resize':
        this.resize(field, pointer.event);
        return;
      case 'settings':
        this.onRelease(() => this.context.openProperties(field));
        return;
      case 'delete':
        this.onRelease(() => this.context.requestDelete(field));
        return;
      default:
        if (this.context.painter()) {
          this.onRelease(() => this.context.paint(field));
          return;
        }
        if (
          this.features.multiSelect &&
          (pointer.event.shiftKey || pointer.event.ctrlKey || pointer.event.metaKey)
        ) {
          this.context.toggleSelected(field);
          return;
        }
        if (this.store.selectedIds().size > 1 && this.store.selectedIds().has(fieldKey(field))) {
          this.dragGroup(field, pointer.event);
          return;
        }
        this.selectAndDrag(field, pointer.event);
    }
  }

  private selectAndDrag(field: FieldInterfaceNew, event: PointerEvent): void {
    this.context.select(field);
    if (field.immutable) return;

    const id = fieldKey(field);
    const start = rectOf(field);
    const page = this.engine.pageSize(this.page());
    const others = this.fields()
      .filter(other => fieldKey(other) !== id)
      .map(rectOf);
    const source = this.engine.pageElement(this.page());
    const origin = source?.getBoundingClientRect();
    const surface = new DragSurface(this.engine, this.page(), () => this.zoom());
    const grab = surface.grabOffset(event.clientX, event.clientY, origin, start);
    const crossPage = this.canLeavePage([field]);
    let moved = false;
    let target = start;
    let landing: { page: number; rect: PdfRect } | null = null;
    let last: { dx: number; dy: number; move: PointerEvent } | null = null;
    const cues = surface.cues(source, () => {
      if (last) apply(last.dx, last.dy, last.move);
    });

    const apply = (dx: number, dy: number, move: PointerEvent): void => {
      last = { dx, dy, move };
      const zoom = this.zoom();
      const shift = surface.shift(source, origin);
      const px = dx - shift.x;
      const py = dy - shift.y;
      if (crossPage) cues.follow(move.clientY);
      const other =
        crossPage && !move.altKey ? surface.otherPageAt(move.clientX, move.clientY) : null;
      if (other) {
        landing = {
          page: other.page,
          rect: dropRect(
            other.box,
            start,
            other.scale,
            move.clientX,
            move.clientY,
            grab,
            other.size
          ),
        };
        cues.over(other.page);
        this.previewId.set(id);
        this.preview.set({ dx: px, dy: py, scale: 1 });
        this.guides.set([]);
        return;
      }
      landing = null;
      cues.over(null);
      target = clampToPage({ ...start, x: start.x + px / zoom, y: start.y + py / zoom }, page);
      let spacing: PdfGuideLine[] = [];
      if (!move.altKey) {
        const step = this.snapStep();
        if (step) target = clampToPage({ ...target, ...snapToGrid(target, step) }, page);
        target = clampToPage({ ...target, ...snap(target, others, SNAP_PX / zoom) }, page);
        const spaced = spacingSnap(target, others, SNAP_PX / zoom);
        target = clampToPage({ ...target, x: spaced.x ?? target.x, y: spaced.y ?? target.y }, page);
        spacing = spaced.guides;
        const onGuide = snapToGuides(target, this.pageGuides(), SNAP_PX / zoom);
        target = clampToPage(
          { ...target, x: onGuide.x ?? target.x, y: onGuide.y ?? target.y },
          page
        );
      }
      this.previewId.set(id);
      this.preview.set({
        dx: (target.x - start.x) * zoom,
        dy: (target.y - start.y) * zoom,
        scale: 1,
      });
      if (page) this.guides.set([...edgeGuides(target, page.width, page.height), ...spacing]);
    };

    this.track(
      event,
      (dx, dy, move) => {
        if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        if (!moved) this.context.dragging.set(this.page());
        moved = true;
        apply(dx, dy, move);
      },
      () => {
        cues.end();
        this.context.dragging.set(null);
        this.clearPreview();
        if (!moved) return;
        const drop = landing as { page: number; rect: PdfRect } | null;
        if (drop) {
          this.store.moveToPage(id, drop.page, drop.rect, index => this.engine.pageSize(index));
          this.context.edited();
          return;
        }
        const spot = findFreeSpot(target, others, page);
        this.store.patch(id, {
          position: { x: spot.x, y: spot.y },
          isMoving: false,
          skipCollisionResolution: false,
        });
        this.context.edited();
      }
    );
  }

  private onApprovalPointer(field: FieldInterfaceNew, pointer: PdfLayerPointer): void {
    const rights = this.arrangeRights(field, this.approvalLive());
    const control = pointer.control;
    if (control?.startsWith('resize-')) {
      if (rights.resize) this.signerResize(field, control.slice(7) as ResizeDir, pointer.event);
      return;
    }
    if (control === 'move') {
      if (rights.move) this.signerPress(field, true, pointer.event);
      return;
    }
    if (control !== null && control !== 'gear') return;
    if (control === 'gear') {
      this.context.arrangeId.set(null);
      this.context.approvalEdit(field);
      return;
    }
    if (!rights.move && !rights.resize) {
      this.context.arrangeId.set(null);
      this.context.approvalPress(field);
      return;
    }
    this.signerPress(
      field,
      rights.move && pointer.event.pointerType !== 'touch',
      pointer.event,
      rights.move || rights.resize
    );
  }

  private approvalLive(): boolean {
    return !this.context.isView() && !this.context.isFullscreen() && !this.textMode();
  }

  /**
   * A press on a field the signer may move: travelling past the slop moves it, always within its
   * own page, and a tap fills it. A filled field is picked by its first tap (handles and its toolbar) and opened by the next one;
   * an empty field opens at once, since filling it is what the signer came for. A finger moves the
   * field from its grip only, so a swipe that starts on the field still scrolls the document; a
   * finger held still on a field the signer may arrange picks it instead (grip and handles shown,
   * nothing opened), since a tap on an empty field would open it before its handles could show.
   */
  private signerPress(
    field: FieldInterfaceNew,
    movable: boolean,
    event: PointerEvent,
    arrangeable = false
  ): void {
    const id = fieldKey(field);
    const start = rectOf(field);
    const page = this.engine.pageSize(this.page());
    const others = this.otherRects(field);
    const wasPicked = this.context.arrangeId() === id;
    const source = this.engine.pageElement(this.page());
    const origin = source?.getBoundingClientRect();
    const surface = new DragSurface(this.engine, this.page(), () => this.zoom());
    const place = (dx: number, dy: number): void => {
      const shift = surface.shift(source, origin);
      this.previewId.set(id);
      const delta = toPageDelta(dx - shift.x, dy - shift.y, this.zoom());
      target = stopAtOthers(moveWithinPage(start, delta.x, delta.y, page), target, others);
      const zoom = this.zoom();
      this.preview.set({
        dx: (target.x - start.x) * zoom,
        dy: (target.y - start.y) * zoom,
        scale: 1,
      });
      this.ghost.set({ ...target, rotation: 0 });
    };
    let moving = false;
    let target = start;
    let heldToPick = false;
    const holdTimer =
      event.pointerType === 'touch' && arrangeable
        ? window.setTimeout(() => {
            heldToPick = true;
            this.context.arrangeId.set(id);
            this.focusPicked(id);
            navigator.vibrate?.(15);
          }, LONG_PRESS_MS)
        : 0;
    this.track(
      event,
      (dx, dy) => {
        if (holdTimer && !heldToPick && isDrag(dx, dy, event.pointerType)) clearTimeout(holdTimer);
        if (!movable) return;
        if (!moving && !isDrag(dx, dy, event.pointerType)) return;
        if (!moving) this.context.arrangeId.set(id);
        moving = true;
        place(dx, dy);
      },
      up => {
        clearTimeout(holdTimer);
        this.clearPreview();
        this.ghost.set(null);
        if (up.type === 'pointercancel' || heldToPick) return;
        if (moving) {
          if (!sameRect(target, start)) this.context.signerArrange(id, target);
          this.focusPicked(id);
          return;
        }
        this.context.arrangeId.set(id);
        if (signerFieldFilled(field) && !wasPicked) {
          this.focusPicked(id);
          return;
        }
        this.context.approvalPress(field);
      }
    );
  }

  /** Resizes the signer's field from a handle; pictures keep their proportions, Shift keeps any. */
  private signerResize(field: FieldInterfaceNew, dir: ResizeDir, event: PointerEvent): void {
    const id = fieldKey(field);
    const start = rectOf(field);
    const page = this.engine.pageSize(this.page());
    const others = this.otherRects(field);
    const { minW, minH } = resizeMinimums(field, false);
    this.context.arrangeId.set(id);
    let next = start;
    this.track(
      event,
      (dx, dy, move) => {
        const delta = toPageDelta(dx, dy, this.zoom());
        next = stopAtOthers(
          resizeWithinPage(
            start,
            dir,
            delta.x,
            delta.y,
            { width: minW, height: minH },
            page,
            keepsRatio(field.type, move.shiftKey)
          ),
          next,
          others
        );
        this.ghost.set({ ...next, rotation: 0 });
      },
      () => {
        this.ghost.set(null);
        if (!sameRect(next, start)) this.context.signerArrange(id, next);
        this.focusPicked(id);
      }
    );
  }

  /** The picked field's toolbar: Edit opens it, Reset puts it back where the sender placed it. */
  protected onArrangeAction(fieldId: string, action: 'edit' | 'reset'): void {
    const field = this.fields().find(f => fieldKey(f) === fieldId);
    if (!field) return;
    if (action === 'edit') {
      this.context.approvalPress(field);
      return;
    }
    this.context.signerArrange(fieldId, null);
    this.focusPicked(fieldId);
  }

  /** Puts keyboard focus on the picked field, so the arrow keys move it. */
  private focusPicked(id: string): void {
    const layer = this.engine.pageElement(this.page());
    requestAnimationFrame(() => {
      const root = layer ?? document;
      const host = root.querySelector<HTMLElement>(
        `dc-pdf-field-view[data-field-id="${CSS.escape(id)}"]`
      );
      host?.focus({ preventScroll: true });
    });
  }

  /** Enter on a field reached with the keyboard selects it, as a press does. */
  protected onFieldKeySelect(fieldId: string): void {
    const field = this.fields().find(f => fieldKey(f) === fieldId);
    if (field) this.context.select(field);
  }

  /** Delete on a field reached with the keyboard asks for its removal, as its delete button does. */
  protected onFieldKeyRemove(fieldId: string): void {
    const field = this.fields().find(f => fieldKey(f) === fieldId);
    if (field && !field.immutable) this.context.requestDelete(field);
  }

  /**
   * Keys on a field the signer may arrange: Alt+arrows move it and Alt+Shift+arrows resize it,
   * plain arrows move it once it is picked, Enter opens it, Escape lets it go.
   */
  protected onArrangeKey(fieldId: string, event: KeyboardEvent): void {
    const field = this.fields().find(f => fieldKey(f) === fieldId);
    if (!field) return;
    const rights = this.arrangeRights(field, this.approvalLive());
    const picked = this.context.arrangeId() === fieldId;
    if (event.key === 'Escape') {
      if (!picked) return;
      this.context.arrangeId.set(null);
    } else if (event.key === 'Enter' || event.key === ' ') {
      this.context.approvalPress(field);
    } else {
      const next = this.keyArranged(field, rights, picked, event);
      if (!next) return;
      if (!sameRect(next, rectOf(field))) {
        this.context.arrangeId.set(fieldId);
        this.context.signerArrange(fieldId, next);
        this.focusPicked(fieldId);
      }
    }
    event.preventDefault();
    event.stopPropagation();
  }

  private keyArranged(
    field: FieldInterfaceNew,
    rights: { move: boolean; resize: boolean },
    picked: boolean,
    event: KeyboardEvent
  ): PdfRect | null {
    const page = this.engine.pageSize(this.page());
    if (event.altKey && event.shiftKey) {
      if (!rights.resize) return null;
      const { minW, minH } = resizeMinimums(field, false);
      const resized = keyResizeRect(
        rectOf(field),
        event.key,
        this.context.lang() === LanguageCodeEnum.Arabic,
        { width: minW, height: minH },
        page,
        keepsRatio(field.type, false)
      );
      if (!resized) return null;
      return stopAtOthers(resized, rectOf(field), this.otherRects(field));
    }
    if (!rights.move || (!event.altKey && !picked)) return null;
    const nudged = nudgeRect(rectOf(field), event.key, !event.altKey && event.shiftKey, page);
    if (!nudged) return null;
    return stopAtOthers(nudged, rectOf(field), this.otherRects(field));
  }

  private otherRects(field: FieldInterfaceNew): PdfRect[] {
    const id = fieldKey(field);
    return this.fields()
      .filter(other => fieldKey(other) !== id)
      .map(rectOf);
  }

  /** Fields can be dragged off this page: none of them is one copy of a multi-page placement. */
  private canLeavePage(fields: readonly FieldInterfaceNew[]): boolean {
    return (
      this.features.crossPageDrag &&
      this.engine.pagesCount() > 1 &&
      !fields.some(field => this.isPlacedOnSeveralPages(field))
    );
  }

  protected isCurrentSuggestion(found: DetectedField): boolean {
    return this.context.suggestions()[this.context.suggestionCursor()] === found;
  }

  /** One of the copies of a placement on several pages (they share pageLocationUuId). */
  private isPlacedOnSeveralPages(field: FieldInterfaceNew): boolean {
    const group = field.pageLocationUuId;
    if (!group) return false;
    const id = fieldKey(field);
    return this.store
      .fields()
      .some(other => other.pageLocationUuId === group && fieldKey(other) !== id);
  }

  /**
   * Moves every selected field on this page together; the group stops at the page edge as one.
   * Dragged onto another page, the group lands there keeping its layout, as one undo step.
   */
  private dragGroup(field: FieldInterfaceNew, event: PointerEvent): void {
    const group = this.store.selectedFields().filter(f => f.page === this.page() && !f.immutable);
    const anchor = group.findIndex(f => fieldKey(f) === fieldKey(field));
    if (anchor < 0) return;
    const ids = new Set(group.map(fieldKey));
    const rects = group.map(rectOf);
    const page = this.engine.pageSize(this.page());
    const others = this.fields()
      .filter(other => !ids.has(fieldKey(other)))
      .map(rectOf);
    const source = this.engine.pageElement(this.page());
    const origin = source?.getBoundingClientRect();
    const surface = new DragSurface(this.engine, this.page(), () => this.zoom());
    const grab = surface.grabOffset(event.clientX, event.clientY, origin, rects[anchor]);
    const crossPage = this.canLeavePage(group);
    let delta = { dx: 0, dy: 0 };
    let moved = false;
    let landing: { page: number; rects: PdfRect[] } | null = null;
    let last: { dx: number; dy: number; move: PointerEvent } | null = null;
    const cues = surface.cues(source, () => {
      if (last) apply(last.dx, last.dy, last.move);
    });

    const apply = (dx: number, dy: number, move: PointerEvent): void => {
      last = { dx, dy, move };
      const zoom = this.zoom();
      const shift = surface.shift(source, origin);
      const px = dx - shift.x;
      const py = dy - shift.y;
      if (crossPage) cues.follow(move.clientY);
      this.previewGroup.set(ids);
      const other =
        crossPage && !move.altKey ? surface.otherPageAt(move.clientX, move.clientY) : null;
      if (other) {
        landing = {
          page: other.page,
          rects: dropGroup(
            other.box,
            rects,
            anchor,
            other.scale,
            move.clientX,
            move.clientY,
            grab,
            other.size
          ),
        };
        cues.over(other.page);
        this.preview.set({ dx: px, dy: py, scale: 1 });
        return;
      }
      landing = null;
      cues.over(null);
      let shiftX = px / zoom;
      let shiftY = py / zoom;
      const box = boundsOf(rects);
      if (box && !move.altKey) {
        const moving = { ...box, x: box.x + shiftX, y: box.y + shiftY };
        const snapped = this.snapToLayout(moving, SNAP_PX / zoom);
        shiftX += snapped.x - moving.x;
        shiftY += snapped.y - moving.y;
      }
      delta = clampGroupDelta(rects, shiftX, shiftY, page);
      this.preview.set({ dx: delta.dx * zoom, dy: delta.dy * zoom, scale: 1 });
    };

    this.track(
      event,
      (dx, dy, move) => {
        if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        if (!moved) this.context.dragging.set(this.page());
        moved = true;
        apply(dx, dy, move);
      },
      () => {
        cues.end();
        this.context.dragging.set(null);
        this.previewGroup.set(null);
        this.clearPreview();
        if (!moved) {
          this.store.select(null);
          this.context.select(field);
          return;
        }
        const drop = landing as { page: number; rects: PdfRect[] } | null;
        if (drop) {
          this.store.moveManyToPage(
            group.map((f, i) => ({ id: fieldKey(f), rect: drop.rects[i] })),
            drop.page,
            index => this.engine.pageSize(index)
          );
          this.context.edited();
          return;
        }
        if (!delta.dx && !delta.dy) return;
        // Dragged fields that meet a field left behind move aside without landing on each other.
        const settled = settleMoves(
          group.map(f => ({
            id: fieldKey(f),
            page: f.page,
            rect: { ...rectOf(f), x: rectOf(f).x + delta.dx, y: rectOf(f).y + delta.dy },
          })),
          () => others,
          () => page
        );
        this.store.patchMany(
          group.map(f => ({
            id: fieldKey(f),
            change: {
              position: settled.get(fieldKey(f))!,
              isMoving: false,
              skipCollisionResolution: false,
            },
          }))
        );
        this.context.edited();
      }
    );
  }

  /** Turns a picture field around its centre; Shift snaps to 15 degrees. */
  private rotate(field: FieldInterfaceNew, event: PointerEvent): void {
    const id = fieldKey(field);
    const host = closestOf(event.target, '[data-field-id]');
    if (!host) return;
    const box = host.getBoundingClientRect();
    const centre = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    const start = rotationOf(field);
    const grabbed = angleFromPointer(centre, { x: event.clientX, y: event.clientY });
    let turn = start;
    this.track(
      event,
      (_dx, _dy, move) => {
        const angle = angleFromPointer(centre, { x: move.clientX, y: move.clientY });
        turn = rotationFromDrag(start, grabbed, angle, move.shiftKey);
        this.previewId.set(id);
        this.preview.set({ dx: 0, dy: 0, scale: 1, rotation: turn });
      },
      () => {
        this.clearPreview();
        if (turn === start) return;
        this.store.patch(id, { rotation: turn });
        this.context.edited();
      }
    );
  }

  protected resetRotation(id: string): void {
    const field = this.fields().find(f => fieldKey(f) === id);
    if (!field || !rotationOf(field)) return;
    this.store.patch(id, { rotation: 0 });
    this.context.edited();
  }

  /** Uniform scaling from the top-left corner, as the corner control does. */
  private resize(field: FieldInterfaceNew, event: PointerEvent): void {
    const id = fieldKey(field);
    const start = rectOf(field);
    const page = this.engine.pageSize(this.page());
    const { minW, minH } = resizeMinimums(field);
    const others = this.fields()
      .filter(other => fieldKey(other) !== id)
      .map(rectOf);
    const turn = isRotatable(field.type) ? rotationOf(field) : 0;
    const base = Math.hypot(start.width, start.height) || 1;
    const lowest = Math.max(minW / start.width, minH / start.height);
    const highest = page
      ? Math.min(
          (page.width - start.x - PAGE_PAD) / start.width,
          (page.height - start.y - PAGE_PAD) / start.height
        )
      : Infinity;
    let ratio = 1;

    this.track(
      event,
      (dx, dy) => {
        const zoom = this.zoom();
        const local = localDelta(dx, dy, turn);
        const raw = Math.hypot(start.width + local.x / zoom, start.height + local.y / zoom) / base;
        const wanted = Math.min(highest, Math.max(lowest, raw));
        ratio = turn
          ? this.turnedRatio(start, wanted, turn, others)
          : limitScale(start, wanted, others);
        this.previewId.set(id);
        this.preview.set({ dx: 0, dy: 0, scale: ratio });
      },
      () => {
        this.clearPreview();
        if (ratio === 1) return;
        const grown = { ...start, width: start.width * ratio, height: start.height * ratio };
        const next = turnedResize(start, grown, turn);
        this.store.patch(id, {
          ...(turn ? { position: { x: next.x, y: next.y } } : {}),
          size: { width: next.width, height: next.height },
          sizeUserResized: true,
        });
        this.context.edited();
      }
    );
  }

  /** Resizes from a side or corner handle: an outline follows the pointer, the field changes on release. */
  private resizeEdge(field: FieldInterfaceNew, dir: ResizeDir, event: PointerEvent): void {
    const id = fieldKey(field);
    const start = rectOf(field);
    const page = this.engine.pageSize(this.page());
    const { minW, minH } = resizeMinimums(field);
    const turn = isRotatable(field.type) ? rotationOf(field) : 0;
    const others = this.fields()
      .filter(other => fieldKey(other) !== id)
      .map(rectOf);
    let next = start;
    this.track(
      event,
      (dx, dy, e) => {
        const zoom = this.zoom();
        const local = localDelta(dx, dy, turn);
        const upright = resizeRect(
          start,
          dir,
          local.x / zoom,
          local.y / zoom,
          { width: Math.min(minW, start.width), height: Math.min(minH, start.height) },
          turn ? null : page,
          e.shiftKey || SQUARE_TYPES.has(field.type)
        );
        if (turn) {
          const along = (t: number) => turnedResize(start, towards(start, upright, t), turn);
          next = along(turnedRoom(along, turn, others));
        } else {
          next = limitEdges(start, upright, others);
        }
        this.ghost.set({ ...next, rotation: turn });
      },
      () => {
        this.ghost.set(null);
        if (
          next.x === start.x &&
          next.y === start.y &&
          next.width === start.width &&
          next.height === start.height
        )
          return;
        this.store.patch(id, {
          position: { x: next.x, y: next.y },
          size: { width: next.width, height: next.height },
          sizeUserResized: true,
        });
        this.context.edited();
      }
    );
  }

  /** The largest scale up to `wanted` at which a turned field stays clear of `others`. */
  private turnedRatio(start: PdfRect, wanted: number, turn: number, others: PdfRect[]): number {
    if (wanted <= 1) return wanted;
    const grown = { ...start, width: start.width * wanted, height: start.height * wanted };
    const along = (t: number) => turnedResize(start, towards(start, grown, t), turn);
    return 1 + (wanted - 1) * turnedRoom(along, turn, others);
  }

  /** The outline of a field being resized from its handles, in page points. */
  protected readonly ghost = signal<(PdfRect & { rotation: number }) | null>(null);

  private clearPreview(): void {
    this.previewId.set(null);
    this.preview.set(null);
    this.guides.set([]);
  }

  private onRelease(run: () => void): void {
    const up = (): void => {
      window.removeEventListener('pointerup', up);
      run();
    };
    window.addEventListener('pointerup', up);
  }

  private track(
    start: PointerEvent,
    move: (dx: number, dy: number, event: PointerEvent) => void,
    end: (last: PointerEvent) => void
  ): void {
    let frame = 0;
    let last: PointerEvent | null = null;
    const report = (): void => {
      frame = 0;
      if (last) move(last.clientX - start.clientX, last.clientY - start.clientY, last);
    };
    const onMove = (event: PointerEvent): void => {
      if (event.pointerId !== start.pointerId) return;
      last = event;
      frame ||= requestAnimationFrame(report);
    };
    const onUp = (event: PointerEvent): void => {
      if (event.pointerId !== start.pointerId) return;
      cancelAnimationFrame(frame);
      report();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      end(event);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }
}
