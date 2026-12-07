import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';
import { paintShape } from '../../../../pdf-objects';
import { type ShapeStyle } from '../../../../models/objects-shape-style.model';

/** The most pixels a side of the drawing may have; browsers refuse larger canvases. */
const MAX_SIDE = 8192;

/**
 * A shape drawn live as vector paths straight onto a canvas sized to the screen's pixels at the
 * current zoom, so its edges stay sharp at every zoom and match what the saved file draws.
 */
@Component({
  selector: 'dc-pdf-shape-live',
  template: '<canvas #canvas aria-hidden="true"></canvas>',
  styles: `
    :host {
      display: block;
    }
    canvas {
      display: block;
      width: 100%;
      height: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfShapeLive {
  readonly shape = input.required<ShapeStyle>();
  /** The shape's box in PDF points. */
  readonly width = input.required<number>();
  readonly height = input.required<number>();
  readonly zoom = input.required<number>();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    effect(() => {
      const shape = this.shape();
      const width = this.width();
      const height = this.height();
      const scale = pixelsPerPoint(this.zoom(), devicePixelRatio || 1, width, height);
      const canvas = this.canvas().nativeElement;
      canvas.width = Math.max(1, Math.ceil(width * scale));
      canvas.height = Math.max(1, Math.ceil(height * scale));
      const g = canvas.getContext('2d');
      if (!g) return;
      g.scale(scale, scale);
      paintShape(g, shape, width, height);
    });
  }
}

/** Canvas pixels per PDF point: the screen's own at this zoom, kept inside what a canvas can hold. */
export function pixelsPerPoint(zoom: number, ratio: number, width: number, height: number): number {
  const wanted = Math.max(zoom, 0.1) * ratio;
  const limit = MAX_SIDE / Math.max(width, height, 1);
  return Math.min(wanted, limit);
}
