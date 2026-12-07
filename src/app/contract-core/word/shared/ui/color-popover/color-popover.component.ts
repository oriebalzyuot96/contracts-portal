import { ChangeDetectionStrategy, Component, ElementRef, inject, Injector, input, output, signal } from '@angular/core';
import { ViewportService } from '../../../core/services/viewport/viewport.service';
import { scheduleAfterRender } from '../../../core/utils/render-schedule.util';
import { BottomSheet } from '../bottom-sheet/bottom-sheet.component';
import { ColorPickerPanel } from '../color-picker-panel/color-picker-panel.component';
import { ColorEmptyOptionRef } from '../color-picker-panel/color-picker-panel.types';

/** Space kept between the popover and the window edges. */
const EDGE = 8;
const GAP = 4;
/** Room below the trigger that is enough for the swatches; with less, it opens on the roomier side. */
const PREFERRED_HEIGHT = 340;
const FOCUSABLE = 'button:not(:disabled):not([tabindex="-1"]), input:not(:disabled), [tabindex="0"]';

/**
 * The colour panel opened from a colour control: a popover fixed beside `anchor` on desktop, a
 * bottom sheet on phones. Escape, a press outside or Tab past the ends never leave it in a bad
 * state: Escape and outside presses emit `closed`, and Tab cycles inside. The caller removes it
 * and decides where focus goes.
 */
@Component({
  selector: 'dc-wce-color-popover',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, ColorPickerPanel],
  host: { '(document:pointerdown)': 'onDocumentDown($event)', '(window:resize)': 'reposition()' },
  templateUrl: './color-popover.component.html',
  styleUrl: './color-popover.component.scss',
})
export class ColorPopover {
  readonly anchor = input.required<HTMLElement>();
  readonly label = input.required<string>();
  readonly value = input('');
  readonly empty = input<ColorEmptyOptionRef | null>(null);
  readonly alpha = input(false);
  readonly picked = output<string>();
  readonly closed = output<void>();

  protected readonly phone = inject(ViewportService, { optional: true })?.phone ?? signal(false);
  protected readonly place = signal('');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    scheduleAfterRender(inject(Injector), () => this.reposition());
  }

  protected reposition(): void {
    if (!this.phone()) this.place.set(this.position());
  }

  /** Fixed to the viewport so dialogs and panels don't clip it; the start edge follows the reading direction. */
  private position(): string {
    const anchor = this.anchor();
    const r = anchor.getBoundingClientRect();
    const box = this.host.nativeElement.querySelector<HTMLElement>('.wce-cp-pop');
    const width = box?.offsetWidth || 0;
    const rtl = getComputedStyle(anchor).direction === 'rtl';
    const start = rtl ? r.right - width : r.left;
    const left = Math.max(EDGE, Math.min(start, innerWidth - width - EDGE));
    const below = innerHeight - r.bottom - EDGE - GAP;
    const above = r.top - EDGE - GAP;
    const down = below >= PREFERRED_HEIGHT || below >= above;
    const block = down ? `top:${r.bottom + GAP}px;max-height:${Math.max(below, 160)}px` : `bottom:${innerHeight - r.top + GAP}px;max-height:${Math.max(above, 160)}px`;
    return `left:${left}px;${block}`;
  }

  protected onDocumentDown(e: PointerEvent): void {
    if (this.phone() || !(e.target instanceof Node)) return;
    if (this.host.nativeElement.contains(e.target) || this.anchor().contains(e.target)) return;
    this.closed.emit();
  }

  /** Escape closes; Tab and Shift+Tab stay inside the popover. */
  protected onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.closed.emit();
      return;
    }
    if (e.key !== 'Tab') return;
    const box = e.currentTarget as HTMLElement;
    const items = Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE));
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
