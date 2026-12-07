import { closestOf } from '../../../../pdf-event-target';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { FeatureSelectComponent } from '../../../editor-port/components/feature-select/feature-select.component';
import { FeaturePanelsService } from '../../../editor-port/feature-panels.service';
import { featureOptions } from '../../../editor-port/feature-select.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { MeasureMode } from '../../../../enums/measure-mode.enum';
import { MeasureUnit } from '../../../../enums/measure-unit.enum';
import type { MeasurePoint } from '../../../../types/measure.types';
import { clientPointOf, formatRatio, pagePointAt, parseDecimal, readingText, sidesText } from '../../measure.util';
import { MEASURE_UNITS } from '../../../../constants/measure.constants';
import { MeasureService } from '../../services/measure/measure.service';
import type { MeasureShape, MeasureResultItem } from '../../../../types/measure-bar.types';

const TAP_SLOP_PX = 8;

const MODE_ITEMS: readonly { mode: MeasureMode; icon: string; labelKey: string }[] = [
  { mode: MeasureMode.Distance, icon: 'straighten', labelKey: 'PDF_EDITOR_MEASURE_MODE_DISTANCE' },
  { mode: MeasureMode.Polyline, icon: 'timeline', labelKey: 'PDF_EDITOR_MEASURE_MODE_PATH' },
  { mode: MeasureMode.Area, icon: 'crop_square', labelKey: 'PDF_EDITOR_MEASURE_MODE_AREA' },
  { mode: MeasureMode.Calibrate, icon: 'tune', labelKey: 'PDF_EDITOR_MEASURE_MODE_SCALE' },
];

const UNIT_KEYS: Readonly<Record<MeasureUnit, string>> = {
  [MeasureUnit.Millimetre]: 'PDF_EDITOR_MEASURE_UNIT_MM',
  [MeasureUnit.Centimetre]: 'PDF_EDITOR_MEASURE_UNIT_CM',
  [MeasureUnit.Metre]: 'PDF_EDITOR_MEASURE_UNIT_M',
  [MeasureUnit.Inch]: 'PDF_EDITOR_MEASURE_UNIT_IN',
  [MeasureUnit.Point]: 'PDF_EDITOR_MEASURE_UNIT_PT',
};

const RESULT_KEYS: Readonly<Record<MeasureMode, string>> = {
  [MeasureMode.Distance]: 'PDF_EDITOR_MEASURE_RESULT_DISTANCE',
  [MeasureMode.Polyline]: 'PDF_EDITOR_MEASURE_RESULT_PATH',
  [MeasureMode.Area]: 'PDF_EDITOR_MEASURE_RESULT_AREA',
  [MeasureMode.Calibrate]: 'PDF_EDITOR_MEASURE_RESULT_DISTANCE',
};

/**
 * The measure tool: click two points (or several, or two corners) on a page to read the distance,
 * path length or area in the unit of choice, taking the page's /UserUnit and an optional drawing
 * scale into account. The marks are drawn over the pages and disappear when the tool is closed.
 */
@Component({
  selector: 'dc-pdf-measure',
  imports: [TranslatePipe, MatIconModule, FeatureSelectComponent],
  templateUrl: './measure-bar.component.html',
  styleUrl: './measure-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeasureBarComponent {
  protected readonly service = inject(MeasureService);
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly panels = inject(FeaturePanelsService);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  protected readonly Mode = MeasureMode;
  protected readonly modes = MODE_ITEMS;
  protected readonly units = MEASURE_UNITS;
  protected readonly unitOptions = featureOptions(MEASURE_UNITS, UNIT_KEYS);
  /** The unit the known length of a scale line is typed in. */
  protected readonly realUnit = signal(MeasureUnit.Centimetre);
  /** Bumped when the pages move on screen, so the marks are laid out again. */
  private readonly layout = signal(0);
  protected readonly scaleText = computed(() => {
    const scale = this.service.scale();
    return scale ? formatRatio(scale.ratio) : null;
  });
  protected readonly liveText = computed(() => {
    const live = this.service.live();
    return live ? readingText(live, this.service.lang()) : null;
  });
  protected readonly liveSides = computed(() => {
    const live = this.service.live();
    return live ? sidesText(live, this.service.lang()) : '';
  });
  protected readonly results = computed<MeasureResultItem[]>(() => {
    const lang = this.service.lang();
    return this.service.readings().flatMap(({ measurement, reading }) =>
      reading
        ? [
            {
              id: measurement.id,
              key: RESULT_KEYS[measurement.mode],
              params: {
                value: readingText(reading, lang),
                sides: sidesText(reading, lang),
                page: measurement.page + 1,
              },
            },
          ]
        : []
    );
  });
  protected readonly shapes = computed<MeasureShape[]>(() => {
    this.layout();
    this.host.viewRevision();
    const lang = this.service.lang();
    const shapes: MeasureShape[] = [];
    const add = (
      id: string,
      page: number,
      points: readonly MeasurePoint[],
      mode: MeasureMode,
      reading: string | null,
      draft: boolean
    ): void => {
      const shape = this.shapeOf(id, page, points, mode, reading, draft);
      if (shape) shapes.push(shape);
    };
    for (const { measurement, reading } of this.service.readings()) {
      add(
        `m${measurement.id}`,
        measurement.page,
        measurement.points,
        measurement.mode,
        reading ? readingText(reading, lang) : null,
        false
      );
    }
    const pending = this.service.pendingScale();
    if (pending) add('scale', pending.page, pending.points, MeasureMode.Distance, null, false);
    const page = this.service.draftPage();
    if (page !== null) {
      const live = this.service.live();
      add(
        'draft',
        page,
        this.service.drafting(),
        this.service.mode(),
        live ? readingText(live, lang) : null,
        true
      );
    }
    return shapes;
  });
  protected readonly clip = computed(() => {
    this.layout();
    const root = this.scrollRoot();
    if (!root) return 'none';
    const box = root.getBoundingClientRect();
    const right = Math.max(0, window.innerWidth - box.right);
    const bottom = Math.max(0, window.innerHeight - box.bottom);
    return `inset(${Math.max(0, box.top)}px ${right}px ${bottom}px ${Math.max(0, box.left)}px)`;
  });

  constructor() {
    this.service.setMode(MeasureMode.Distance);
    void this.service.loadUserUnits();
    afterNextRender(() => {
      this.element.querySelector<HTMLElement>('[data-dialog-title]')?.focus();
      this.listen();
    });
  }

  private listen(): void {
    let down: { x: number; y: number; id: number; onPage: boolean } | null = null;
    const bump = (): void => this.layout.update(value => value + 1);
    const onDown = (event: PointerEvent): void => {
      const onPage = this.pageAt(event.target) !== null;
      down = { x: event.clientX, y: event.clientY, id: event.pointerId, onPage };
      if (onPage) event.stopPropagation();
    };
    const onMove = (event: PointerEvent): void => {
      const page = this.service.draftPage();
      if (page === null || event.pointerType === 'touch') return;
      const point = this.pointOn(page, event);
      if (point) this.service.move(page, point);
    };
    const onUp = (event: PointerEvent): void => {
      const start = down;
      down = null;
      if (!start?.onPage || start.id !== event.pointerId) return;
      event.stopPropagation();
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_SLOP_PX) return;
      const page = this.pageAt(event.target);
      const point = page === null ? null : this.pointOn(page, event);
      if (page !== null && point) this.service.place(page, point);
    };
    const onClick = (event: MouseEvent): void => {
      if (this.pageAt(event.target) !== null) event.stopPropagation();
    };
    const onDouble = (event: MouseEvent): void => {
      if (this.pageAt(event.target) === null) return;
      event.stopPropagation();
      if (this.service.canFinish() && this.service.draft().length > 2) this.service.undoPoint();
      this.service.finish();
    };
    const onKey = (event: KeyboardEvent): void => this.onKey(event);
    const opts = { capture: true } as const;
    document.addEventListener('pointerdown', onDown, opts);
    document.addEventListener('pointermove', onMove, opts);
    document.addEventListener('pointerup', onUp, opts);
    document.addEventListener('click', onClick, opts);
    document.addEventListener('dblclick', onDouble, opts);
    document.addEventListener('keydown', onKey, opts);
    document.addEventListener('scroll', bump, { capture: true, passive: true });
    window.addEventListener('resize', bump);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('pointerdown', onDown, opts);
      document.removeEventListener('pointermove', onMove, opts);
      document.removeEventListener('pointerup', onUp, opts);
      document.removeEventListener('click', onClick, opts);
      document.removeEventListener('dblclick', onDouble, opts);
      document.removeEventListener('keydown', onKey, opts);
      document.removeEventListener('scroll', bump, opts);
      window.removeEventListener('resize', bump);
      this.service.reset();
    });
  }

  private onKey(event: KeyboardEvent): void {
    const editing = closestOf(event.target, 'input, select, textarea');
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      if (!this.service.cancel()) this.close();
    } else if (event.key === 'Enter' && !editing && this.service.canFinish()) {
      event.preventDefault();
      this.service.finish();
    } else if (event.key === 'Backspace' && !editing && this.service.draft().length) {
      event.preventDefault();
      this.service.undoPoint();
    }
  }

  /** The page whose box holds the element, or null when it is not on a page. */
  private pageAt(target: EventTarget | null): number | null {
    if (!(target instanceof Node) || this.element.contains(target)) return null;
    for (let page = 0; page < this.host.pagesCount(); page++) {
      if (this.host.pageElement(page)?.contains(target)) return page;
    }
    return null;
  }

  private pointOn(page: number, event: MouseEvent): MeasurePoint | null {
    const box = this.host.pageElement(page)?.getBoundingClientRect();
    const size = this.host.pageSize(page);
    return box?.width && box.height && size
      ? pagePointAt(event.clientX, event.clientY, box, size)
      : null;
  }

  private scrollRoot(): HTMLElement | null {
    let node = this.host.pageElement(this.host.currentPage())?.parentElement ?? null;
    while (node) {
      const overflow = getComputedStyle(node).overflowY;
      if (overflow === 'auto' || overflow === 'scroll') return node;
      node = node.parentElement;
    }
    return null;
  }

  private shapeOf(
    id: string,
    page: number,
    points: readonly MeasurePoint[],
    mode: MeasureMode,
    reading: string | null,
    draft: boolean
  ): MeasureShape | null {
    const box = this.host.pageElement(page)?.getBoundingClientRect();
    const size = this.host.pageSize(page);
    if (!box || !size || !points.length) return null;
    const screen = points.map(point => clientPointOf(point, box, size));
    const first = screen[0];
    const last = screen[screen.length - 1];
    const area = mode === MeasureMode.Area && screen.length > 1;
    return {
      id,
      draft,
      area,
      points: screen,
      path: screen.map(point => `${point.x},${point.y}`).join(' '),
      rect: area
        ? {
            x: Math.min(first.x, last.x),
            y: Math.min(first.y, last.y),
            width: Math.abs(last.x - first.x),
            height: Math.abs(last.y - first.y),
          }
        : null,
      label: reading,
      labelAt: { x: last.x + 8, y: last.y - 8 },
    };
  }

  protected setMode(mode: MeasureMode): void {
    this.service.setMode(mode);
  }

  protected setUnit(choice: string): void {
    const unit = this.units.find(item => item === choice);
    if (unit) this.service.unit.set(unit);
  }

  protected pickRealUnit(choice: string): void {
    const unit = this.units.find(item => item === choice);
    if (unit) this.realUnit.set(unit);
  }

  protected applyScale(value: string): void {
    this.service.applyScale(parseDecimal(value), this.realUnit());
  }

  protected close(): void {
    this.panels.close();
  }
}
