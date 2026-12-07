import { computed, inject, Injectable, signal } from '@angular/core';
import { RotateScope } from '../../../enums/rotate-scope.enum';
import { yieldToUi } from '../../editor-port/event-loop.util';
import { FeaturePanelsService } from '../../editor-port/feature-panels.service';
import { PDF_FEATURE_HOST } from '../../editor-port/pdf-feature-host.token';
import { commonMargins, contentFractions, marginsAround } from '../content-box.util';
import { cropLeavesPage } from '../page-cleanup-edit';
import type { CropEdit, ShownMargins } from '../../../types/page-cleanup.types';
import { fromPoints, toPoints } from '../page-cleanup.units';
import { type LengthUnit } from '../../../types/page-cleanup-length-unit.types';
import { scopePages, shownAfter } from '../page-scope.util';
import { PAGE_EDIT_PORT } from '../../../constants/page-cleanup-6.constants';
import { BLANK_SCAN_CHUNK } from '../../../constants/page-cleanup-7.constants';
import { AUTO_CROP_RENDER_LIMIT, AUTO_CROP_PADDING, NO_MARGINS, CROP_SIDES } from '../../../constants/page-cleanup-8.constants';
import type { CropSide } from '../../../types/page-cleanup-crop-side.types';

const AUTO_CROP_WIDTH = 600;

/** Margins to cut off pages, with a live view of the shown page, applied as one change. */
@Injectable()
export class CropPagesService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly port = inject(PAGE_EDIT_PORT);
  private readonly panels = inject(FeaturePanelsService);

  readonly unit = signal<LengthUnit>('mm');
  /** The margins to cut, in points; NaN while an input holds something that is not a number. */
  readonly margins = signal<ShownMargins>(NO_MARGINS);
  readonly scope = signal(RotateScope.Current);
  readonly range = signal('');
  readonly permanent = signal(false);
  readonly tried = signal(false);
  readonly detecting = signal(false);
  readonly detectFailed = signal(false);
  readonly busy = signal(false);
  readonly failed = signal(false);

  readonly pages = computed(() =>
    scopePages(this.scope(), this.range(), this.host.currentPage(), this.host.pagesCount())
  );
  readonly currentPage = computed(() => this.host.currentPage());
  readonly total = computed(() => this.host.pagesCount());
  readonly currentSize = computed(() => this.host.pageSize(this.host.currentPage()));

  private readonly validMargins = computed(() =>
    CROP_SIDES.every(side => Number.isFinite(this.margins()[side]))
  );

  /** What a margin is in the chosen unit, for its input. */
  shown(side: CropSide): number {
    return fromPoints(this.margins()[side], this.unit());
  }

  setSide(side: CropSide, value: number): void {
    const points = Number.isFinite(value) ? Math.max(0, toPoints(value, this.unit())) : Number.NaN;
    this.margins.update(current => ({ ...current, [side]: points }));
    this.failed.set(false);
  }

  /** What is wrong with the choice, as a translation key; null when it can be applied. */
  readonly error = computed<string | null>(() => {
    if (!this.validMargins()) return 'PDF_EDITOR_CROP_INVALID';
    const pages = this.pages();
    if (!pages) {
      return this.range().trim()
        ? 'PDF_EDITOR_CROP_RANGE_INVALID'
        : 'PDF_EDITOR_CROP_RANGE_REQUIRED';
    }
    const m = this.margins();
    if (CROP_SIDES.every(side => m[side] === 0)) return 'PDF_EDITOR_CROP_NOTHING';
    const probe = this.edit(pages);
    const tooSmall = pages.some(page => {
      const size = this.host.pageSize(page);
      return !!size && !cropLeavesPage(probe, size);
    });
    return tooSmall ? 'PDF_EDITOR_CROP_TOO_SMALL' : null;
  });

  /** Fields in the area being cut off; they are moved to the edge of what is left. */
  readonly fieldsCut = computed(() => {
    const pages = this.pages();
    if (!pages || !this.validMargins()) return 0;
    const m = this.margins();
    return this.port.fields().filter(field => {
      const size = this.host.pageSize(field.page);
      if (!size || !pages.includes(field.page)) return false;
      return (
        field.x < m.left ||
        field.y < m.top ||
        field.x + field.width > size.width - m.right ||
        field.y + field.height > size.height - m.bottom
      );
    }).length;
  });

  readonly canApply = computed(() => !this.error() && !this.busy());

  private edit(pages: readonly number[]): CropEdit {
    return {
      kind: 'crop',
      page: shownAfter(pages, this.host.currentPage()),
      pages,
      margins: this.margins(),
      permanent: this.permanent(),
    };
  }

  reset(): void {
    this.margins.set(NO_MARGINS);
    this.tried.set(false);
    this.failed.set(false);
    this.detectFailed.set(false);
    this.scope.set(RotateScope.Current);
    this.range.set('');
    this.permanent.set(false);
  }

  /**
   * Fills the margins from where the content of the chosen pages lies. Up to
   * {@link AUTO_CROP_RENDER_LIMIT} pages are drawn and their pixels read; for more, the extent of
   * what each page draws is read in the PDF worker. The smallest margins win, so no page loses content.
   */
  async autoCrop(): Promise<boolean> {
    const pages = this.pages();
    if (!pages || this.detecting()) return false;
    this.detecting.set(true);
    this.detectFailed.set(false);
    try {
      const found =
        pages.length <= AUTO_CROP_RENDER_LIMIT
          ? await this.marginsByPixels(pages)
          : await this.marginsByContent(pages);
      const margins = commonMargins(found);
      if (!margins) {
        this.detectFailed.set(true);
        return false;
      }
      this.margins.set(margins);
      return true;
    } catch {
      this.detectFailed.set(true);
      return false;
    } finally {
      this.detecting.set(false);
    }
  }

  private async marginsByPixels(pages: readonly number[]): Promise<ShownMargins[]> {
    const out: ShownMargins[] = [];
    const unread: number[] = [];
    for (const page of pages) {
      const size = this.host.pageSize(page);
      const canvas = size ? await this.port.renderPage(page, AUTO_CROP_WIDTH) : null;
      const context = canvas?.getContext('2d', { willReadFrequently: true });
      if (!size || !canvas || !context) {
        unread.push(page);
        continue;
      }
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      const fractions = contentFractions(image.data, canvas.width, canvas.height);
      if (fractions) out.push(marginsAround(fractions, size, AUTO_CROP_PADDING));
      await yieldToUi();
    }
    if (unread.length) out.push(...(await this.marginsByContent(unread)));
    return out;
  }

  private async marginsByContent(pages: readonly number[]): Promise<ShownMargins[]> {
    const bytes = await this.host.documentBytes();
    if (!bytes) return [];
    const { sharedPdfWorker } = await import('@contract-core/pdf-library');
    const out: ShownMargins[] = [];
    for (let start = 0; start < pages.length; start += BLANK_SCAN_CHUNK) {
      const chunk = pages.slice(start, start + BLANK_SCAN_CHUNK);
      for (const ink of await sharedPdfWorker().pageInk(bytes, chunk, true)) {
        const box = ink.bounds;
        if (!box || !ink.width || !ink.height) continue;
        out.push(
          marginsAround(
            {
              left: box.x / ink.width,
              top: box.y / ink.height,
              right: (box.x + box.width) / ink.width,
              bottom: (box.y + box.height) / ink.height,
            },
            { width: ink.width, height: ink.height },
            AUTO_CROP_PADDING
          )
        );
      }
      await yieldToUi();
    }
    return out;
  }

  async apply(): Promise<boolean> {
    this.tried.set(true);
    const pages = this.pages();
    if (this.busy() || this.error() || !pages) return false;
    this.busy.set(true);
    this.failed.set(false);
    try {
      const done = await this.port.applyEdit(this.edit(pages));
      if (done) this.panels.close();
      else this.failed.set(true);
      return done;
    } finally {
      this.busy.set(false);
    }
  }
}
