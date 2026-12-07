import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import type { OcrImage } from '../../../../../ocr/models/ocr-image.model';
import type { OcrRegion } from '../../../../../ocr/models/ocr-region.model';
import { I18nService } from '../../../../core/services/i18n/i18n.service';
import { OCR_OVERLAY_KIND_KEYS, OCR_OVERLAY_MAX_WIDTH, OCR_OVERLAY_STAMP_KEY } from './constants/ocr-region-overlay.constants';
import type { OcrPictureSize } from './models/ocr-picture-size.model';
import type { OcrRegionMark } from './models/ocr-region-mark.model';
import { paintPreview } from './utils/ocr-preview-canvas.util';
import { regionFrame } from './utils/ocr-region-frame.util';

/**
 * The picture that was read with one outlined box per part found on it. A box is a toggle button:
 * pressing it emits the part's position in `regions`. The caller passes only the parts that belong
 * to this picture, in list order, so a box's position is its index in the caller's list.
 */
@Component({
  selector: 'dc-wce-ocr-region-overlay',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  templateUrl: './ocr-region-overlay.component.html',
  styleUrl: './ocr-region-overlay.component.scss',
})
export class OcrRegionOverlay {
  private readonly i18n = inject(I18nService);

  readonly image = input<OcrImage | null>(null);
  readonly regions = input<readonly OcrRegion[]>([]);
  readonly picked = input<readonly number[]>([]);
  readonly included = input<readonly boolean[]>([]);
  /** The space the boxes are measured in, when it is not the picture's own size. */
  readonly size = input<OcrPictureSize | null>(null);
  readonly pick = output<number>();

  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  protected readonly marks = computed<readonly OcrRegionMark[]>(() => {
    const size = this.size() ?? this.image();
    if (!size) return [];
    const picked = new Set(this.picked());
    const included = this.included();
    return this.regions().map((region, index) => ({
      index,
      frame: regionFrame(region.box, size),
      label: this.i18n.t('WORD_EDITOR_OCR_OVERLAY_PART', {
        index: index + 1,
        kind: this.i18n.t(region.stamp ? OCR_OVERLAY_STAMP_KEY : OCR_OVERLAY_KIND_KEYS[region.kind]),
      }),
      picked: picked.has(index),
      excluded: included[index] === false,
    }));
  });

  constructor() {
    afterRenderEffect(() => {
      const canvas = this.canvas()?.nativeElement;
      const image = this.image();
      if (canvas) paintPreview(canvas, image, OCR_OVERLAY_MAX_WIDTH);
    });
  }
}
