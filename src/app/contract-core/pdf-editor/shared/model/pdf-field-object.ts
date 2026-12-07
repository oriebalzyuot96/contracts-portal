import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import type { PdfPageCanvas } from './pdf-page-canvas';
import type { PdfEventHandler } from '../../types/model-pdf-event-handler.types';
import type { PdfRect } from '../../models/model-pdf-rect.model';
/** Minimal event emitter with `on` / `off` / `fire`. */
export class PdfEmitter {
  private handlers = new Map<string, Set<PdfEventHandler>>();

  on(name: string, handler: PdfEventHandler): void {
    let set = this.handlers.get(name);
    if (!set) {
      set = new Set();
      this.handlers.set(name, set);
    }
    set.add(handler);
  }

  /** Without a handler, removes every handler of the event. */
  off(name: string, handler?: PdfEventHandler): void {
    if (!handler) {
      this.handlers.delete(name);
      return;
    }
    this.handlers.get(name)?.delete(handler);
  }

  fire(name: string, event?: unknown): void {
    for (const handler of [...(this.handlers.get(name) ?? [])]) {
      handler(event);
    }
  }
}
/**
 * One editor field on a page, with the object API the editor logic uses
 * (position, scale, size, `data`, lock flags, `getScaledWidth`, `set` / `get`, events).
 * Coordinates are page scene units: PDF points at scale 1, origin top-left.
 */
export class PdfFieldObject extends PdfEmitter {
  type = 'group';
  left = 0;
  top = 0;
  width = 0;
  height = 0;
  scaleX = 1;
  scaleY = 1;
  angle = 0;
  originX: 'left' | 'center' | 'right' = 'left';
  originY: 'top' | 'center' | 'bottom' = 'top';
  canvas?: PdfPageCanvas;
  data!: FieldInterfaceNew;

  selectable = true;
  evented = true;
  hasControls = false;
  hasBorders = false;
  lockMovementX = false;
  lockMovementY = false;
  lockScalingX = false;
  lockScalingY = false;
  lockRotation = true;
  showSettingsIcon?: boolean;
  isOverlayLabel?: boolean;
  overlayFieldId?: string;
  backgroundColor?: string;
  dirty = false;

  constructor(data: FieldInterfaceNew, init: Partial<PdfRect> = {}) {
    super();
    this.data = data;
    Object.assign(this, init);
  }

  getScaledWidth(): number {
    return this.width * Math.abs(this.scaleX);
  }

  getScaledHeight(): number {
    return this.height * Math.abs(this.scaleY);
  }

  getCenterPoint(): { x: number; y: number } {
    const w = this.getScaledWidth();
    const h = this.getScaledHeight();
    const dx = this.originX === 'center' ? 0 : this.originX === 'right' ? -w / 2 : w / 2;
    const dy = this.originY === 'center' ? 0 : this.originY === 'bottom' ? -h / 2 : h / 2;
    return { x: this.left + dx, y: this.top + dy };
  }

  getBoundingRect(): PdfRect {
    const w = this.getScaledWidth();
    const h = this.getScaledHeight();
    const left =
      this.originX === 'center'
        ? this.left - w / 2
        : this.originX === 'right'
          ? this.left - w
          : this.left;
    const top =
      this.originY === 'center'
        ? this.top - h / 2
        : this.originY === 'bottom'
          ? this.top - h
          : this.top;
    return { left, top, width: w, height: h };
  }

  /** Nothing is cached in this model, so there are no corner coordinates to recompute. */
  setCoords(): this {
    return this;
  }

  set(keyOrProps: string | Record<string, unknown>, value?: unknown): this {
    const props = typeof keyOrProps === 'string' ? { [keyOrProps]: value } : keyOrProps;
    Object.assign(this, props);
    return this;
  }

  get(key: string): unknown {
    return (this as unknown as Record<string, unknown>)[key];
  }
}
