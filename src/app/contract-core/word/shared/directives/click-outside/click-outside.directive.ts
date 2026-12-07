import { DestroyRef, Directive, ElementRef, inject, output, RendererFactory2 } from '@angular/core';

/**
 * Emits when a pointer goes down anywhere outside the host element. The document listener exists
 * only while `watch(true)` is in force, so closed dropdowns do not each hear every pointer down.
 */
@Directive({ selector: '[dcWceClickOutside]' })
export class ClickOutside {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly renderer = inject(RendererFactory2).createRenderer(null, null);
  private stop: (() => void) | null = null;
  readonly clickOutside = output<PointerEvent>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.watch(false));
  }

  watch(on: boolean): void {
    if (on === !!this.stop) return;
    if (on)
      this.stop = this.renderer.listen('document', 'pointerdown', (e: PointerEvent) =>
        this.onPointerDown(e)
      );
    else {
      this.stop?.();
      this.stop = null;
    }
  }

  protected onPointerDown(e: PointerEvent): void {
    if (e.target instanceof Node && this.host.nativeElement.contains(e.target)) return;
    this.clickOutside.emit(e);
  }
}
