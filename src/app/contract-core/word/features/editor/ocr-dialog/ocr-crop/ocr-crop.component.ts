import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import type { OcrFrame } from '../../../../../ocr/models/ocr-frame.model';
import { frameBetween } from '../../../../../ocr/utils/ocr-crop.util';

/**
 * The chosen picture, on which a part can be marked by dragging: only that part is then read. The
 * frame is given as shares of the picture, so it holds at any shown size. A new drag replaces the
 * frame; the caller clears it by setting `frame` to null.
 */
@Component({
  selector: 'dc-wce-ocr-crop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  templateUrl: './ocr-crop.component.html',
  styleUrl: './ocr-crop.component.scss',
})
export class OcrCrop {
  readonly source = input.required<string>();
  readonly frame = input<OcrFrame | null>(null);
  readonly changed = output<OcrFrame>();

  private start: { x: number; y: number } | null = null;
  /** The frame being dragged, shown until the pointer is let go. */
  protected readonly dragged = signal<OcrFrame | null>(null);
  protected readonly shown = computed(() => this.dragged() ?? this.frame());

  private at(event: PointerEvent): { x: number; y: number } {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
  }

  protected begin(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.start = this.at(event);
    this.dragged.set(null);
  }

  protected move(event: PointerEvent): void {
    if (!this.start) return;
    const now = this.at(event);
    this.dragged.set(frameBetween(this.start.x, this.start.y, now.x, now.y));
  }

  protected end(): void {
    const frame = this.dragged();
    this.start = null;
    this.dragged.set(null);
    if (frame && frame.width > 0 && frame.height > 0) this.changed.emit(frame);
  }
}
