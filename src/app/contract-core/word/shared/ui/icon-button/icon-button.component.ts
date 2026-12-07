import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from '../icon/icon.component';
import { IconNameRef } from '../icon/icon-name.enum';
import {
  IconButtonSize,
  IconButtonSizeRef,
  IconButtonTone,
  IconButtonToneRef,
} from '../../../core/enums/icon-button.enum';

/** Icon-only button. The label is its accessible name and tooltip; clicks bubble to the host. */
@Component({
  selector: 'dc-wce-icon-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { '[attr.role]': 'null', '[attr.label]': 'null', '[attr.tooltip]': 'null' },
  templateUrl: './icon-button.component.html',
  styleUrl: './icon-button.component.scss',
})
export class IconButton {
  protected readonly Size = IconButtonSize;
  protected readonly Tone = IconButtonTone;
  readonly icon = input.required<IconNameRef>();
  readonly label = input.required<string>();
  /** Longer tooltip; the label is used when it is not set. */
  readonly tooltip = input<string | null>(null);
  readonly size = input<IconButtonSizeRef>(IconButtonSize.Md);
  readonly iconSize = input(18);
  readonly tone = input<IconButtonToneRef>(IconButtonTone.Default);
  readonly pressed = input<boolean | null>(null);
  readonly disabled = input(false);
  readonly testId = input<string | null>(null);
  readonly role = input<string | null>(null);
  readonly tabIndex = input<number | null>(null);
}
