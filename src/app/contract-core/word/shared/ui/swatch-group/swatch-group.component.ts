import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, signal } from '@angular/core';
import { ColorPopover } from '../color-popover/color-popover.component';
import { Icon } from '../icon/icon.component';
import { SwatchOption } from './swatch-group.types';

/**
 * One colour out of a few, as a radio group of round swatches. Arrow keys move and choose. When
 * `pickerFor` names an option (a "custom" swatch), pressing that swatch also opens the colour
 * panel, and the colour picked there comes out of `colorPicked`.
 */
@Component({
  selector: 'dc-wce-swatch-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ColorPopover, Icon],
  templateUrl: './swatch-group.component.html',
  styleUrl: './swatch-group.component.scss',
})
export class SwatchGroup<T = string> {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly options = input.required<SwatchOption<T>[]>();
  readonly value = input.required<T>();
  readonly label = input.required<string>();
  /** The option whose swatch opens the colour panel; null keeps the group a plain radio group. */
  readonly pickerFor = input<T | null>(null);
  /** The colour (#rrggbb) of the picker swatch, shown as the panel's current colour. */
  readonly pickerValue = input('');
  readonly changed = output<T>();
  readonly colorPicked = output<string>();

  protected readonly pickerAnchor = signal<HTMLElement | null>(null);

  protected onKey(e: KeyboardEvent, i: number) {
    const rtl = getComputedStyle(this.host.nativeElement).direction === 'rtl';
    const forward = e.key === 'ArrowDown' || e.key === (rtl ? 'ArrowLeft' : 'ArrowRight');
    const back = e.key === 'ArrowUp' || e.key === (rtl ? 'ArrowRight' : 'ArrowLeft');
    if (!forward && !back) return;
    e.preventDefault();
    const list = this.options();
    const next = (i + (forward ? 1 : -1) + list.length) % list.length;
    this.changed.emit(list[next].value);
    this.host.nativeElement.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  }

  protected choose(o: SwatchOption<T>, el: HTMLElement) {
    this.changed.emit(o.value);
    if (this.isPicker(o)) this.pickerAnchor.set(this.pickerAnchor() ? null : el);
  }

  protected isPicker(o: SwatchOption<T>): boolean {
    return this.pickerFor() !== null && o.value === this.pickerFor();
  }

  protected pick(color: string) {
    this.colorPicked.emit(color);
    this.closePicker();
  }

  protected closePicker() {
    const anchor = this.pickerAnchor();
    const a = document.activeElement;
    const inside = !a || a === document.body || this.host.nativeElement.contains(a);
    this.pickerAnchor.set(null);
    if (inside) anchor?.focus({ preventScroll: true });
  }

  /** The chosen swatch takes the tab stop; with none chosen, the first does. */
  protected tabStop(o: SwatchOption<T>, i: number): number {
    const chosen = this.options().some((x) => x.value === this.value());
    return o.value === this.value() || (!chosen && i === 0) ? 0 : -1;
  }
}
