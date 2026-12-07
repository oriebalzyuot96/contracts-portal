import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from '../icon/icon.component';
import { IconNameRef } from '../icon/icon-name.enum';

/** Rounded toggle or action with a colour dot, such as a recipient. Clicks bubble to the host. */
@Component({
  selector: 'dc-wce-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { '[attr.role]': 'null', '[attr.title]': 'null', '[attr.label]': 'null' },
  templateUrl: './chip.component.html',
  styleUrl: './chip.component.scss',
})
export class Chip {
  readonly color = input<string | null>(null);
  readonly pressed = input<boolean | null>(null);
  readonly current = input(false);
  readonly icon = input<IconNameRef | null>(null);
  readonly testId = input<string | null>(null);
  readonly label = input<string | null>(null);
  readonly title = input<string | null>(null);
  readonly role = input<string | null>(null);
  readonly tabIndex = input<number | null>(null);
}
