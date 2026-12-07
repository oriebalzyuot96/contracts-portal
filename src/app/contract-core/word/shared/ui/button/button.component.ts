import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';
import { Icon } from '../icon/icon.component';
import { IconNameRef } from '../icon/icon-name.enum';
import {
  ButtonSize,
  ButtonSizeRef,
  ButtonType,
  ButtonTypeRef,
  ButtonVariant,
  ButtonVariantRef,
} from './button.types';

/**
 * The app's button. The label is projected; clicks, key presses and pointer presses bubble from the
 * inner button, so callers listen with (click), (keydown) and (pointerdown) on the host.
 * ARIA state goes through inputs onto the real control.
 */
@Component({
  selector: 'dc-wce-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  templateUrl: './button.component.html',
  styleUrl: './button.component.scss',
  host: {
    '[class.wce-block]': 'block()',
    '[attr.role]': 'null',
    '[attr.title]': 'null',
    '[attr.label]': 'null',
    '[attr.type]': 'null',
  },
})
export class Button {
  readonly variant = input<ButtonVariantRef>(ButtonVariant.Ghost);
  readonly size = input<ButtonSizeRef>(ButtonSize.Md);
  readonly icon = input<IconNameRef | null>(null);
  readonly iconEnd = input<IconNameRef | null>(null);
  readonly iconSize = input(16);
  readonly testId = input<string | null>(null);
  readonly disabled = input(false);
  readonly type = input<ButtonTypeRef>(ButtonType.Button);
  /** Accessible name when the projected text isn't enough. */
  readonly label = input<string | null>(null);
  readonly title = input<string | null>(null);
  readonly role = input<string | null>(null);
  readonly pressed = input<boolean | null>(null);
  readonly checked = input<boolean | null>(null);
  readonly selected = input<boolean | null>(null);
  readonly expanded = input<boolean | null>(null);
  readonly current = input<boolean | null>(null);
  readonly controls = input<string | null>(null);
  readonly busy = input(false);
  readonly tabIndex = input<number | null>(null);
  readonly block = input(false);

  protected readonly classes = computed(() => {
    const v = this.variant();
    if (v === ButtonVariant.Plain) return 'wce-plain';
    if (v === ButtonVariant.Link) return 'wce-link-btn';
    return `wce-btn wce-${v === ButtonVariant.Ghost ? 'ghost' : v}${this.size() === ButtonSize.Sm ? ' wce-small' : ''}`;
  });
  private readonly el = viewChild.required<ElementRef<HTMLButtonElement>>('el');

  focus(): void {
    this.el().nativeElement.focus();
  }
}
