import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Decorative progress ring; the text beside it carries the numbers for assistive tech. */
@Component({
  selector: 'dc-wce-progress-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './progress-ring.component.html',
  styleUrl: './progress-ring.component.scss',
  host: { 'aria-hidden': 'true', '[class.wce-done]': 'value() >= 1', '[style.--wce-ring-value]': 'turn()' },
})
export class ProgressRing {
  /** 0..1 */
  readonly value = input.required<number>();
  protected readonly turn = computed(() => `${Math.round(Math.min(1, Math.max(0, this.value())) * 1000) / 10}%`);
}
