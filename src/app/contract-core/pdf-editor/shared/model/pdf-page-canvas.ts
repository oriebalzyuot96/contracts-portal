import { PdfEmitter, PdfFieldObject } from './pdf-field-object';

/**
 * One page's field model, with the canvas API the editor logic uses.
 * `width` / `height` are the zoomed CSS size of the page (like a canvas that has
 * `setZoom` applied), so `width / getZoom()` is the page in scene units.
 *
 * Nothing is painted here: the DOM field layer draws, and `renderAll` is a no-op kept so
 * existing call sites keep working.
 */
export class PdfPageCanvas extends PdfEmitter {
  width = 0;
  height = 0;
  selection = false;
  disposed = false;

  /** Page-canvas id, with the page index at the end (thumbnails read it). */
  readonly lowerCanvasEl: { id: string };

  private zoom = 1;
  private readonly extras = new Map<string, unknown>();
  private readonly objects: PdfFieldObject[] = [];
  private active?: PdfFieldObject;

  constructor(
    private readonly shell: HTMLElement | null,
    cssWidth = 0,
    cssHeight = 0,
    id = ''
  ) {
    super();
    this.lowerCanvasEl = { id };
    this.width = cssWidth;
    this.height = cssHeight;
  }

  getObjects(): PdfFieldObject[] {
    return this.objects;
  }

  add(...items: PdfFieldObject[]): number {
    for (const item of items) {
      if (!this.objects.includes(item)) {
        this.objects.push(item);
      }
      item.canvas = this;
    }
    return this.objects.length;
  }

  remove(...items: PdfFieldObject[]): PdfFieldObject[] {
    const removed: PdfFieldObject[] = [];
    for (const item of items) {
      const index = this.objects.indexOf(item);
      if (index >= 0) {
        this.objects.splice(index, 1);
        removed.push(item);
        if (item.canvas === this) item.canvas = undefined;
        if (this.active === item) this.active = undefined;
      }
    }
    return removed;
  }

  clear(): void {
    for (const item of this.objects) {
      if (item.canvas === this) item.canvas = undefined;
    }
    this.objects.length = 0;
    this.active = undefined;
  }

  getZoom(): number {
    return this.zoom;
  }

  setZoom(value: number): void {
    this.zoom = value;
  }

  getWidth(): number {
    return this.width;
  }

  getHeight(): number {
    return this.height;
  }

  setDimensions(size: { width: number; height: number }): void {
    this.width = size.width;
    this.height = size.height;
  }

  /** Named values (the move guides are kept under 'rulers'). */
  get(key: string): unknown {
    return this.extras.get(key);
  }

  set(key: string, value: unknown): this {
    this.extras.set(key, value);
    return this;
  }

  /** Readiness checks ask for a drawing context; there is none, so any truthy value will do. */
  getContext(): object {
    return this;
  }

  renderAll(): void {}

  requestRenderAll(): void {}

  getActiveObject(): PdfFieldObject | undefined {
    return this.active;
  }

  setActiveObject(obj: PdfFieldObject, e?: unknown): boolean {
    if (this.active === obj) return false;
    const event = this.active ? 'selection:updated' : 'selection:created';
    this.active = obj;
    this.fire(event, { selected: [obj], e });
    return true;
  }

  discardActiveObject(e?: unknown): boolean {
    if (!this.active) return false;
    const deselected = [this.active];
    this.active = undefined;
    this.fire('selection:cleared', { deselected, e });
    return true;
  }

  getElement(): HTMLElement | null {
    return this.shell;
  }

  /** Pointer position in page scene units (PDF points at scale 1). */
  getScenePoint(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const rect = this.shell?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (e.clientX - rect.left) / this.zoom, y: (e.clientY - rect.top) / this.zoom };
  }

  dispose(): void {
    this.clear();
    this.disposed = true;
  }
}
