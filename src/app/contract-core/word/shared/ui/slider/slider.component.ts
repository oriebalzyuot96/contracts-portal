import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Range slider with its label and current value; `valueChange` while dragging, `committed` on release. */
@Component({
  selector: 'dc-wce-slider',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './slider.component.html',
  styleUrl: './slider.component.scss',
})
export class Slider {
  readonly value = input.required<number>();
  readonly min = input(0);
  readonly max = input(100);
  readonly step = input(1);
  readonly label = input.required<string>();
  readonly unit = input('');
  readonly testId = input<string | null>(null);
  readonly valueChange = output<number>();
  readonly committed = output<number>();

  protected read(e: Event): number {
    return Number((e.target as HTMLInputElement).value);
  }
}
