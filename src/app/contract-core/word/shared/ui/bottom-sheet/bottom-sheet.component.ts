import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, Injector, input, output, signal, viewChild } from '@angular/core';
import { scheduleAfterRender } from '../../../core/utils/render-schedule.util';
import { IconButton } from '../icon-button/icon-button.component';
import { SheetSize } from './bottom-sheet.types';

/** Drag distance that closes the sheet or switches its height. */
const SWIPE = 70;
const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"]), a[href]';

/**
 * Phone sheet that slides up over a dimmed page. It opens at half height and snaps to full height
 * when its handle is dragged up (or pressed); a swipe down, a tap on the dimmed page or Escape
 * emits `closed`, and the caller removes it. Focus stays inside while it is open and goes back to
 * where it was when it closes.
 */
@Component({
  selector: 'dc-wce-bottom-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconButton],
  templateUrl: './bottom-sheet.component.html',
  styleUrl: './bottom-sheet.component.scss',
})
export class BottomSheet {
  readonly label = input.required<string>();
  /** Accessible name of the drag handle, which also switches the height. */
  readonly handleLabel = input<string>('');
  readonly testId = input<string | null>(null);
  /** Extra class on the sheet panel. */
  readonly sheetClass = input('');
  /** Starts at full height, for content that needs the room (dialogs with a pad). */
  readonly full = input(false);
  /** Hides the sheet without closing it, while something is dragged out of it onto the page. */
  readonly away = input(false);
  /** Shows the label as a title over the content, with a close button named by `closeLabel`. */
  readonly heading = input(false);
  readonly closeLabel = input('');
  /** Keeps the page behind from scrolling while the sheet is open; only the sheet's content scrolls. */
  readonly lockScroll = input(false);
  readonly closed = output<void>();

  protected readonly size = signal(SheetSize.Half);
  protected readonly offset = signal(0);
  protected readonly Size = SheetSize;
  /** The handle was dragged, so the click that ends the drag is not a press. */
  private dragged = false;
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  constructor() {
    let unlock: (() => void) | null = null;
    scheduleAfterRender(inject(Injector), () => {
      if (this.full()) this.size.set(SheetSize.Full);
      if (this.lockScroll()) unlock = lockPageScroll();
      const box = this.box().nativeElement;
      const first = box.querySelector<HTMLElement>(`.wce-content ${FOCUSABLE.split(', ').join(', .wce-content ')}`);
      (first ?? box).focus({ preventScroll: true });
    });
    inject(DestroyRef).onDestroy(() => {
      unlock?.();
      if (this.returnTo?.isConnected) this.returnTo.focus({ preventScroll: true });
    });
  }

  protected toggleSize() {
    if (this.dragged) {
      this.dragged = false;
      return;
    }
    this.size.update((s) => (s === SheetSize.Full ? SheetSize.Half : SheetSize.Full));
  }

  /** Drag the handle: down closes (or halves a full sheet), up makes it full. */
  protected startDrag(e: PointerEvent) {
    const handle = e.currentTarget;
    if (!(handle instanceof HTMLElement)) return;
    const start = e.clientY;
    let moved = false;
    handle.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const dy = ev.clientY - start;
      if (Math.abs(dy) > 4) moved = true;
      this.offset.set(Math.max(0, dy));
    };
    const up = (ev: PointerEvent) => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      const dy = ev.clientY - start;
      this.offset.set(0);
      this.dragged = moved;
      if (!moved) return;
      if (dy > SWIPE) {
        if (this.size() === SheetSize.Full && dy < SWIPE * 3) this.size.set(SheetSize.Half);
        else this.closed.emit();
      } else if (dy < -SWIPE / 2) this.size.set(SheetSize.Full);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  }

  /** Escape closes; Tab and Shift+Tab stay inside the sheet. */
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

/** Stops the page and its root from scrolling; the returned function puts their overflow back. */
function lockPageScroll(): () => void {
  const els = [document.documentElement, document.body];
  const before = els.map((el) => el.style.overflow);
  els.forEach((el) => (el.style.overflow = 'hidden'));
  return () => els.forEach((el, i) => (el.style.overflow = before[i]));
}
