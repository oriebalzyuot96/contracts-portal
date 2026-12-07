import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { SHAPE_CATALOGUE, shapeNameKey } from '../../features/shapes/shape-catalogue';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfTextService } from '../../services/text/pdf-text.service';
import { addColumn, addRow, removeColumn, removeRow, setTableRtl, shapeHoldsText } from '../../pdf-objects';
import { useTextFormat } from './pdf-format-model';
import { PdfFontMatchComponent } from '../font-match/pdf-font-match.component';
import { PdfSelect, type PdfSelectOption } from '../select/pdf-select.component';
import { ListKind } from '../../enums/list-kind.enum';
import { CharTransform } from '../../enums/char-transform.enum';
import { placeFormatBar } from './pdf-format-bar-place';
import { type FormatBarPlace } from '../../models/format-bar-place.model';

import { FORMAT_BAR_CAPTION } from '../../constants/format-bar-caption.constants';

const MOBILE_QUERY = '(max-width: 767.98px)';
/** Handles drawn outside a selected shape; the bar must not cover them. */
const OUTER_HANDLES = '.tl-rotate, .tl-adjust';

/** The selected box together with the handles that stick out of it. */
function withHandles(target: HTMLElement): {
  left: number;
  top: number;
  width: number;
  height: number;
} {
  const box = target.getBoundingClientRect();
  let left = box.left;
  let top = box.top;
  let right = box.right;
  let bottom = box.bottom;
  for (const handle of Array.from(target.querySelectorAll<HTMLElement>(OUTER_HANDLES))) {
    const r = handle.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    left = Math.min(left, r.left);
    top = Math.min(top, r.top);
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  }
  return { left, top, width: right - left, height: bottom - top };
}

/**
 * The formatting of the selected box, floating above it: font, size, bold / italic / underline,
 * colours and alignment, with the rest of Word's Home tools one click away. Tables, pictures and
 * shapes get their own tools. On phones it sits at the bottom, above the keyboard.
 *
 * It finds the selected box through the text layer's `.tl-box-on` element inside the same
 * positioned parent, so it has to be rendered next to the text layer.
 */
@Component({
  selector: 'dc-pdf-format-bar',
  imports: [
    NgTemplateOutlet,
    TranslateModule,
    MatIconModule,
    MatTooltipModule,
    MatMenuModule,
    PdfSelect,
    PdfFontMatchComponent,
  ],
  templateUrl: './pdf-format-bar.component.html',
  styleUrl: './pdf-format-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.fb-mobile]': 'mobile()',
    '[class.fb-placed]': '!!place()',
    '[class.fb-below]': '!!place()?.below',
    '[style.top.px]': 'mobile() ? null : place()?.top',
    '[style.left.px]': 'mobile() ? null : place()?.left',
    '[style.--fb-bottom.px]': 'mobile() ? mobileBottom() : null',
  },
})
export class PdfFormatBarComponent {
  protected readonly ListKind = ListKind;
  protected readonly CharTransform = CharTransform;
  protected readonly text = inject(PdfTextService);
  private readonly context = inject(PdfEditorContext);
  private readonly translate = inject(TranslateService);
  protected readonly features = this.context.features;
  /** Height of the docked ribbon above the pages; the bar never goes under it. */
  readonly topInset = input(0);
  /** Height of the ribbon's bottom sheet on phones; the bar sits above it. */
  readonly bottomInset = input(0);
  /** The ribbon's Text tab carries the text tools, so on wider screens the bar leaves them to it. */
  readonly docked = input(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly barRef = viewChild<ElementRef<HTMLElement>>('bar');
  protected readonly place = signal<FormatBarPlace | null>(null);
  protected readonly mobile = signal(false);
  private readonly keyboard = signal(0);
  protected readonly mobileBottom = computed(
    () => Math.max(this.keyboard(), this.bottomInset()) + 8
  );
  /** The second row of tools is open. */
  protected readonly expanded = signal(false);

  private readonly lang = toSignal(this.translate.onLangChange, { initialValue: null });
  private readonly fmt = useTextFormat();
  protected readonly fontOptions = this.fmt.fontOptions;
  protected readonly sizeOptions = this.fmt.sizeOptions;
  protected readonly lineHeightOptions = this.fmt.lineHeightOptions;
  protected readonly strokeWidthOptions: PdfSelectOption<number>[] = [0.5, 1, 1.5, 2, 3, 4, 6].map(
    w => ({ value: w, label: String(w) })
  );
  protected readonly opacityOptions: PdfSelectOption<number>[] = [
    100, 90, 80, 70, 60, 50, 40, 30, 20, 10,
  ].map(p => ({
    value: p,
    label: p + '%',
  }));
  protected readonly shapeOptions = computed<PdfSelectOption<string>[]>(() => {
    this.lang();
    return SHAPE_CATALOGUE.map(s => ({
      value: s.id,
      label: this.translate.instant(shapeNameKey(s.id)),
    }));
  });
  protected readonly paragraphGaps = this.fmt.paragraphGaps;
  protected readonly cropSides = ['top', 'right', 'bottom', 'left'] as const;
  /** The patch a box had before it was switched off, to bring it back. */

  protected readonly box = this.fmt.box;
  protected readonly kind = computed(() => this.box()?.kind ?? 'text');
  protected readonly caption = computed(() => FORMAT_BAR_CAPTION[this.kind()] ?? null);
  /** The selected box takes typed text (not a picture, shape or table). */
  protected readonly textBox = computed(() => {
    const box = this.box();
    return !!box && (!box.kind || box.kind === 'text');
  });
  protected readonly shown = computed(
    () => !!this.box() && !(this.docked() && !this.mobile() && this.kind() === 'text')
  );
  protected readonly opacityPercent = computed(() =>
    Math.round((this.box()?.shape?.opacity ?? 1) * 100)
  );
  /** Turns the selected shape a quarter either way (degrees, clockwise positive). */
  protected turnShape(by: number): void {
    const turn = this.box()?.shape?.rotation ?? 0;
    this.text.setShape({ rotation: (((turn + by) % 360) + 360) % 360 });
  }
  protected readonly shapeAngle = computed(() => Math.round(this.box()?.shape?.rotation ?? 0));
  /** Sets the selected shape's turn, in whole degrees clockwise. */
  protected setShapeAngle(value: string): void {
    const angle = Number(value);
    if (value.trim() === '' || !Number.isFinite(angle)) return;
    this.text.setShape({ rotation: ((Math.round(angle) % 360) + 360) % 360 });
  }
  /** The gallery entry the selected shape is. */
  protected readonly shapeKind = computed(() => {
    const shape = this.box()?.shape;
    if (!shape?.preset) return shape?.type;
    return SHAPE_CATALOGUE.find(e => e.prst === shape.preset)?.id ?? shape.type;
  });
  /** The selected shape holds words, so the text tools apply to them too. */
  protected readonly shapeText = computed(() => {
    const box = this.box();
    return box?.kind === 'shape' && this.features().vectorShapes && shapeHoldsText(box.shape);
  });
  protected readonly style = this.fmt.style;
  protected readonly chars = this.fmt.chars;
  protected readonly highlightValue = this.fmt.highlightValue;
  protected readonly list = this.fmt.list;
  protected readonly rtl = this.fmt.rtl;

  protected readonly toggles = this.fmt.toggles;
  protected readonly cases = this.fmt.cases;
  protected readonly aligns = this.fmt.aligns;
  protected readonly alignIcon = this.fmt.alignIcon;
  protected readonly dirLabel = this.fmt.dirLabel;

  constructor() {
    const destroyRef = inject(DestroyRef);
    const media = typeof matchMedia === 'function' ? matchMedia(MOBILE_QUERY) : null;
    this.mobile.set(!!media?.matches);
    const onMedia = () => {
      this.mobile.set(!!media?.matches);
      this.schedule();
    };
    media?.addEventListener?.('change', onMedia);
    const onMove = () => this.schedule();
    document.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', onMove);
    viewport?.addEventListener('scroll', onMove);
    let observer: ResizeObserver | null = null;
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      observer = new ResizeObserver(onMove);
      observer.observe(this.host);
    });
    destroyRef.onDestroy(() => {
      media?.removeEventListener?.('change', onMedia);
      document.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
      viewport?.removeEventListener('resize', onMove);
      viewport?.removeEventListener('scroll', onMove);
      observer?.disconnect();
      if (this.frame) cancelAnimationFrame(this.frame);
    });
    effect(() => {
      this.box();
      this.text.boxes();
      this.expanded();
      this.topInset();
      this.bottomInset();
      afterNextRender(() => this.schedule(), { injector: this.injector });
    });
  }

  private frame = 0;

  private schedule(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.reposition();
    });
  }

  /** Measures the selected box and the bar, and moves the bar next to the box. */
  protected reposition(): void {
    const viewport = window.visualViewport;
    this.keyboard.set(
      viewport
        ? Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop))
        : 0
    );
    const bar = this.barRef()?.nativeElement;
    const parent = this.host.offsetParent as HTMLElement | null;
    const target = parent?.querySelector<HTMLElement>('.tl-box-on');
    if (!bar || !parent || !target || this.mobile()) {
      this.place.set(null);
      return;
    }
    const bounds = parent.getBoundingClientRect();
    const rect = withHandles(target);
    this.place.set(
      placeFormatBar(
        {
          left: rect.left - bounds.left,
          top: rect.top - bounds.top,
          width: rect.width,
          height: rect.height,
        },
        { width: bar.offsetWidth, height: bar.offsetHeight },
        { width: parent.clientWidth, height: parent.clientHeight },
        { topInset: this.topInset(), rtl: this.rtl() }
      )
    );
  }

  protected readonly set = this.fmt.set;
  protected readonly keepFocus = this.fmt.keepFocus;
  protected readonly flip = this.fmt.flip;
  protected readonly setSize = this.fmt.setSize;
  protected readonly step = this.fmt.step;
  protected readonly indent = this.fmt.indent;
  protected readonly cycleDir = this.fmt.cycleDir;

  protected readonly toggleCover = (): void => this.text.toggleCover();
  protected readonly setCoverColor = (color: string): void => this.text.setCoverColor(color);

  protected removeBox(): void {
    const box = this.box();
    if (box) this.text.remove(box.id);
  }

  protected turnImage(by: 90 | -90): void {
    const current = this.box()?.image?.rotate ?? 0;
    this.text.adjustImage({ rotate: ((((current + by) % 360) + 360) % 360) as 0 | 90 | 180 | 270 });
  }

  protected cropOf(side: (typeof this.cropSides)[number]): number {
    return Math.round((this.box()?.image?.crop?.[side] ?? 0) * 100);
  }

  protected setCrop(side: (typeof this.cropSides)[number], percent: number): void {
    const crop = {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      ...this.box()?.image?.crop,
      [side]: percent / 100,
    };
    this.text.adjustImage({ crop });
  }

  /** Mirrors the table: the first column moves to the other side and Tab changes direction. */
  protected mirrorTable(): void {
    this.text.setTable(table => setTableRtl(table, !table.rtl));
  }

  /** Word's table tools, around the cell being typed in (the last row or column when none is). */
  protected tableEdit(
    action: 'rowAbove' | 'rowBelow' | 'colBefore' | 'colAfter' | 'rowDelete' | 'colDelete'
  ): void {
    const box = this.box();
    if (!box?.table) return;
    const cell = this.text.activeCell();
    const row = cell?.boxId === box.id ? cell.row : box.table.rows.length - 1;
    const col = cell?.boxId === box.id ? cell.col : (box.table.rows[0]?.length ?? 1) - 1;
    this.text.setTable(table => {
      switch (action) {
        case 'rowAbove':
          return addRow(table, row - 1);
        case 'rowBelow':
          return addRow(table, row);
        case 'colBefore':
          return addColumn(table, col - 1);
        case 'colAfter':
          return addColumn(table, col);
        case 'rowDelete':
          return removeRow(table, row);
        case 'colDelete':
          return removeColumn(table, col);
      }
    });
  }
}
