import type { PdfRef } from '../objects';

/** An embedded image. */
export class PdfImage {
  constructor(
    readonly ref: PdfRef,
    readonly width: number,
    readonly height: number
  ) {}

  scale(factor: number): { width: number; height: number } {
    return { width: this.width * factor, height: this.height * factor };
  }

  scaleToFit(width: number, height: number): { width: number; height: number } {
    return this.scale(Math.min(width / this.width, height / this.height));
  }

  size(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }
}
