import type { PdfSize } from './models/geometry-pdf-size.model';

/**
 * Maps a screen point to PDF points on one page, with the members the drop helpers read from
 * a `PagePointMapper`, so drops land in PDF points at any zoom.
 */
export class PdfPagePoints {
  constructor(
    private readonly element: () => HTMLElement | null,
    private readonly size: () => PdfSize | null
  ) {}

  get width(): number {
    return this.size()?.width ?? 0;
  }

  get height(): number {
    return this.size()?.height ?? 0;
  }

  getWidth(): number {
    return this.width;
  }

  getHeight(): number {
    return this.height;
  }

  getScenePoint(point: { clientX: number; clientY: number }): { x: number; y: number } {
    const rect = this.element()?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return { x: 0, y: 0 };
    return {
      x: ((point.clientX - rect.left) / rect.width) * this.width,
      y: ((point.clientY - rect.top) / rect.height) * this.height,
    };
  }
}
