import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output } from '@angular/core';
import { Icon } from '../icon/icon.component';
import { SegmentOption } from './segmented.types';

/** One choice out of a few, as a radio group of raised segments. Arrow keys move and choose. */
@Component({
  selector: 'dc-wce-segmented',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  templateUrl: './segmented.component.html',
  styleUrl: './segmented.component.scss',
})
export class Segmented<T = string> {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly options = input.required<SegmentOption<T>[]>();
  readonly value = input.required<T>();
  readonly label = input.required<string>();
  /** Lays the options out in this many columns (rows wrap) instead of one row. */
  readonly columns = input(0);
  readonly changed = output<T>();

  protected onKey(e: KeyboardEvent, i: number) {
    const rtl = getComputedStyle(this.host.nativeElement).direction === 'rtl';
    const forward = e.key === 'ArrowDown' || e.key === (rtl ? 'ArrowLeft' : 'ArrowRight');
    const back = e.key === 'ArrowUp' || e.key === (rtl ? 'ArrowRight' : 'ArrowLeft');
    if (!forward && !back) return;
    e.preventDefault();
    const list = this.options();
    const step = forward ? 1 : -1;
    let next = i;
    // Disabled options are passed over; when every other one is disabled, nothing moves.
    do next = (next + step + list.length) % list.length;
    while (next !== i && list[next].disabled);
    if (next === i) return;
    this.changed.emit(list[next].value);
    this.host.nativeElement.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  }
}
