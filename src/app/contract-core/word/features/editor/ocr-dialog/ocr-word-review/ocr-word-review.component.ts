import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import type { OcrImage } from '../../../../../ocr/models/ocr-image.model';
import type { OcrReviewWord } from '../../../../core/models/ocr-review-word.model';
import { Button } from '../../../../shared/ui/button/button.component';
import { TextField } from '../../../../shared/ui/text-field/text-field.component';
import { OCR_OVERLAY_MAX_WIDTH } from '../ocr-region-overlay/constants/ocr-region-overlay.constants';
import type { OcrPictureSize } from '../ocr-region-overlay/models/ocr-picture-size.model';
import { paintPreview } from '../ocr-region-overlay/utils/ocr-preview-canvas.util';
import { regionFrame } from '../ocr-region-overlay/utils/ocr-region-frame.util';
import type { OcrWordCorrection } from './models/ocr-word-correction.model';

/**
 * The picture that was read with the doubtful words outlined on it. Pressing a word opens it for
 * correction under the picture: type the right word and press Enter (or Apply) to put it into the
 * text and move to the next doubtful word. A word put right is drawn in the done colour.
 */
@Component({
  selector: 'dc-wce-ocr-word-review',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, TextField, TranslatePipe],
  templateUrl: './ocr-word-review.component.html',
  styleUrl: './ocr-word-review.component.scss',
})
export class OcrWordReview {
  readonly image = input<OcrImage | null>(null);
  readonly size = input<OcrPictureSize | null>(null);
  readonly words = input<readonly OcrReviewWord[]>([]);
  readonly corrected = output<OcrWordCorrection>();

  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  protected readonly selected = signal<number | null>(null);
  protected readonly draft = signal('');

  protected readonly marks = computed(() => {
    const size = this.size() ?? this.image();
    if (!size) return [];
    return this.words().map((word, index) => ({ index, word, frame: regionFrame(word.box, size) }));
  });
  protected readonly current = computed(() => {
    const index = this.selected();
    return index === null ? null : (this.words()[index] ?? null);
  });
  protected readonly left = computed(() => this.words().filter(word => !word.fixed).length);

  constructor() {
    afterRenderEffect(() => {
      const canvas = this.canvas()?.nativeElement;
      const image = this.image();
      if (canvas) paintPreview(canvas, image, OCR_OVERLAY_MAX_WIDTH);
    });
  }

  protected open(index: number): void {
    this.selected.set(index);
    this.draft.set(this.words()[index]?.text ?? '');
  }

  /** Puts the typed word into the text and opens the next word that is still doubtful. */
  protected apply(): void {
    const index = this.selected();
    const value = this.draft().trim();
    if (index === null || !value) return;
    this.corrected.emit({ index, value });
    const words = this.words();
    const after = words.findIndex((word, position) => position > index && !word.fixed);
    const next = after >= 0 ? after : words.findIndex((word, position) => position !== index && !word.fixed);
    if (next >= 0) this.open(next);
    else this.selected.set(null);
  }
}
