import { DestroyRef, Directive, ElementRef, inject, output } from '@angular/core';

/**
 * Touch start and end on the host, listened to as passive. A template `(touchstart)` binding can
 * cancel, so the browser waits for script before it starts scrolling anything under the host.
 */
@Directive({ selector: '[dcPassiveTouch]', standalone: true })
export class PassiveTouchDirective {
  readonly passiveTouchStart = output<TouchEvent>();
  readonly passiveTouchEnd = output<TouchEvent>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const start = (event: TouchEvent): void => this.passiveTouchStart.emit(event);
    const end = (event: TouchEvent): void => this.passiveTouchEnd.emit(event);
    host.addEventListener('touchstart', start, { passive: true });
    host.addEventListener('touchend', end, { passive: true });
    inject(DestroyRef).onDestroy(() => {
      host.removeEventListener('touchstart', start);
      host.removeEventListener('touchend', end);
    });
  }
}
