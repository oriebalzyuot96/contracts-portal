import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Button } from '../button/button.component';
import { Icon } from '../icon/icon.component';
import { IconButton } from '../icon-button/icon-button.component';
import { ToastTone, ToastToneRef } from './toast.types';

/**
 * A short message at the edge of the screen, with an optional action (Undo after a delete) and an
 * optional close button. Notices are a polite live region, errors an alert; the action is a real
 * button in the tab order and is read out with the message. Pointer or focus on the toast emits
 * `hold`, so its owner can keep it up while the user reaches for the action.
 */
@Component({
  selector: 'dc-wce-toast',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, IconButton],
  templateUrl: './toast.component.html',
  styleUrl: './toast.component.scss',
})
export class Toast {
  readonly text = input.required<string>();
  readonly tone = input<ToastToneRef>(ToastTone.Info);
  /** Label of the action button; no button when null. */
  readonly actionLabel = input<string | null>(null);
  /** Accessible name of the close button; no button when null. */
  readonly closeLabel = input<string | null>(null);
  readonly testId = input<string | null>(null);
  readonly action = output<void>();
  readonly closed = output<void>();
  readonly hold = output<boolean>();

  protected readonly isError = computed(() => this.tone() === ToastTone.Error);
  protected readonly icon = computed(() => (this.isError() ? 'alert' : this.tone() === ToastTone.Success ? 'check' : 'info'));
}
