import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from '../icon/icon.component';
import { IconNameRef } from '../icon/icon-name.enum';

/** What a panel shows when it has nothing to list: an icon, a short title and a hint. */
@Component({
  selector: 'dc-wce-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  templateUrl: './empty-state.component.html',
  styleUrl: './empty-state.component.scss',
})
export class EmptyState {
  readonly icon = input.required<IconNameRef>();
  readonly heading = input.required<string>();
  readonly hint = input('');
  readonly testId = input<string | null>(null);
}
