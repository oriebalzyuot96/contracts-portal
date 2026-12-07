import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { Icon } from '../icon/icon.component';
import { IconNameRef } from '../icon/icon-name.enum';

let nextId = 0;

/** A collapsible group with a header button; the body is projected and rendered only while open. */
@Component({
  selector: 'dc-wce-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  templateUrl: './section.component.html',
  styleUrl: './section.component.scss',
  host: { '[class.wce-open]': 'open()' },
})
export class Section {
  readonly heading = input.required<string>();
  readonly icon = input<IconNameRef | null>(null);
  readonly testId = input<string | null>(null);
  readonly open = model(false);
  protected readonly id = `sec-${nextId++}`;
}
