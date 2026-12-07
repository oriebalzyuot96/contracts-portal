import { computed, inject, Injectable, signal } from '@angular/core';
import { resizeLayout } from '@contract-core/pdf-library/tools/page-layout';
import { RotateScope } from '../../../enums/rotate-scope.enum';
import { FeaturePanelsService } from '../../editor-port/feature-panels.service';
import { PDF_FEATURE_HOST } from '../../editor-port/pdf-feature-host.token';
import { resizeTarget } from '../page-cleanup-edit';
import { MAX_PAGE_POINTS, MIN_PAGE_POINTS } from '../../../constants/page-cleanup-3.constants';
import type {
  PageSizePoints,
  ResizeEdit,
  ResizeFit,
  ResizeOrientation,
} from '../../../types/page-cleanup.types';
import { fromPoints, toPoints } from '../page-cleanup.units';
import { PAGE_PRESETS } from '../../../constants/page-cleanup-5.constants';
import { type LengthUnit } from '../../../types/page-cleanup-length-unit.types';
import { type PagePresetId } from '../../../types/page-cleanup-page-preset-id.types';
import { scopePages, shownAfter } from '../page-scope.util';
import { PAGE_EDIT_PORT } from '../../../constants/page-cleanup-6.constants';
import type { ResizePreview } from '../../../models/page-cleanup-resize-preview.model';
/** The target page size and how the old content sits on it, applied to pages as one change. */
@Injectable()
export class ResizePagesService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly port = inject(PAGE_EDIT_PORT);
  private readonly panels = inject(FeaturePanelsService);

  readonly preset = signal<PagePresetId>('a4');
  readonly unit = signal<LengthUnit>('mm');
  /** The custom size, in points; NaN while an input holds something that is not a number. */
  readonly custom = signal<PageSizePoints>({ width: 595.28, height: 841.89 });
  readonly fit = signal<ResizeFit>('scale');
  readonly orientation = signal<ResizeOrientation>('keep');
  readonly scope = signal(RotateScope.Current);
  readonly range = signal('');
  readonly tried = signal(false);
  readonly busy = signal(false);
  readonly failed = signal(false);

  readonly pages = computed(() =>
    scopePages(this.scope(), this.range(), this.host.currentPage(), this.host.pagesCount())
  );

  readonly currentPage = computed(() => this.host.currentPage());
  readonly total = computed(() => this.host.pagesCount());

  /** The size asked for, before the orientation; null when a custom size is not a number. */
  readonly size = computed<PageSizePoints | null>(() => {
    const preset = PAGE_PRESETS.find(item => item.id === this.preset());
    const size = preset?.size ?? this.custom();
    return Number.isFinite(size.width) && Number.isFinite(size.height) ? size : null;
  });

  readonly error = computed<string | null>(() => {
    const size = this.size();
    if (!size) return 'PDF_EDITOR_RESIZE_INVALID';
    const inRange = (value: number): boolean => value >= MIN_PAGE_POINTS && value <= MAX_PAGE_POINTS;
    if (!inRange(size.width) || !inRange(size.height)) return 'PDF_EDITOR_RESIZE_OUT_OF_RANGE';
    if (!this.pages()) {
      return this.range().trim()
        ? 'PDF_EDITOR_RESIZE_RANGE_INVALID'
        : 'PDF_EDITOR_RESIZE_RANGE_REQUIRED';
    }
    return null;
  });

  readonly canApply = computed(() => !this.error() && !this.busy());

  /** How the shown page sits on the new size, for the preview. */
  readonly preview = computed<ResizePreview | null>(() => {
    const size = this.size();
    const source = this.host.pageSize(this.host.currentPage());
    if (!size || !source || this.error() === 'PDF_EDITOR_RESIZE_OUT_OF_RANGE') return null;
    const target = resizeTarget(this.edit([this.host.currentPage()], size), source);
    return { source, target, layout: resizeLayout(source, target, this.fit()) };
  });

  shown(side: keyof PageSizePoints): number {
    return fromPoints(this.custom()[side], this.unit());
  }

  setCustom(side: keyof PageSizePoints, value: number): void {
    const points = Number.isFinite(value) ? toPoints(value, this.unit()) : Number.NaN;
    this.custom.update(current => ({ ...current, [side]: points }));
    this.failed.set(false);
  }

  /** Picks a preset; the custom size starts from it so switching to custom keeps the numbers. */
  pickPreset(id: PagePresetId): void {
    this.preset.set(id);
    const size = PAGE_PRESETS.find(item => item.id === id)?.size;
    if (size) this.custom.set(size);
  }

  reset(): void {
    this.pickPreset('a4');
    this.fit.set('scale');
    this.orientation.set('keep');
    this.scope.set(RotateScope.Current);
    this.range.set('');
    this.tried.set(false);
    this.failed.set(false);
  }

  private edit(pages: readonly number[], size: PageSizePoints): ResizeEdit {
    return {
      kind: 'resize',
      page: shownAfter(pages, this.host.currentPage()),
      pages,
      width: size.width,
      height: size.height,
      fit: this.fit(),
      orientation: this.orientation(),
    };
  }

  async apply(): Promise<boolean> {
    this.tried.set(true);
    const pages = this.pages();
    const size = this.size();
    if (this.busy() || this.error() || !pages || !size) return false;
    this.busy.set(true);
    this.failed.set(false);
    try {
      const done = await this.port.applyEdit(this.edit(pages, size));
      if (done) this.panels.close();
      else this.failed.set(true);
      return done;
    } finally {
      this.busy.set(false);
    }
  }
}
