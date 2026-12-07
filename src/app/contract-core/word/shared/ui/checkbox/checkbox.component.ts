import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Icon } from '../icon/icon.component';

/** Checkbox with its label projected beside it. */
@Component({
  selector: 'dc-wce-checkbox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  templateUrl: './checkbox.component.html',
  styleUrl: './checkbox.component.scss',
})
export class Checkbox {
  readonly checked = input(false);
  readonly disabled = input(false);
  readonly testId = input<string | null>(null);
  /** Shown as a tinted box, for options of a recipient's field. */
  readonly color = input<string | null>(null);
  readonly checkedChange = output<boolean>();

  protected read(e: Event): boolean {
    return (e.target as HTMLInputElement).checked;
  }
}
