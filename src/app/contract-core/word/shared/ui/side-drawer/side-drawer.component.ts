import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, Injector, input, output, viewChild } from '@angular/core';
import { scheduleAfterRender } from '../../../core/utils/render-schedule.util';

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"]), a[href]';

/**
 * Desktop drawer docked to the end edge over a dimmed page; the phone counterpart is the bottom
 * sheet. Escape or a click on the dimmed page emits `closed`, and the caller removes it. Focus
 * stays inside while it is open and goes back to where it was when it closes.
 */
@Component({
  selector: 'dc-wce-side-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './side-drawer.component.html',
  styleUrl: './side-drawer.component.scss',
})
export class SideDrawer {
  readonly label = input.required<string>();
  readonly testId = input<string | null>(null);
  readonly width = input(380);
  readonly closed = output<void>();
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  constructor() {
    scheduleAfterRender(inject(Injector), () => {
      const box = this.box().nativeElement;
      (box.querySelector<HTMLElement>(FOCUSABLE) ?? box).focus({ preventScroll: true });
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.returnTo?.isConnected) this.returnTo.focus({ preventScroll: true });
    });
  }

  /** Escape closes; Tab and Shift+Tab stay inside the drawer. */
  protected onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.closed.emit();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = Array.from(this.box().nativeElement.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
}
