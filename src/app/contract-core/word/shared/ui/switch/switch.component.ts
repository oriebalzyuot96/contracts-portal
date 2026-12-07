import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** On/off switch built on a native checkbox (role="switch"); the label is projected, `hint` sits under it. */
@Component({
  selector: 'dc-wce-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './switch.component.html',
  styleUrl: './switch.component.scss',
})
export class Switch {
  readonly checked = input(false);
  readonly disabled = input(false);
  readonly hint = input<string | null>(null);
  readonly testId = input<string | null>(null);
  readonly checkedChange = output<boolean>();

  protected read(e: Event): boolean {
    return (e.target as HTMLInputElement).checked;
  }
}
