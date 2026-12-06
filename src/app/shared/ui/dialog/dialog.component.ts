import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { IconComponent } from '../icon/icon.component';
import { DialogSize, DialogVariant } from './dialog.enums';

let nextId = 0;

/**
 * A modal on the native <dialog>: the browser traps focus, closes on Escape and returns focus.
 * Drawers slide from the inline end on desktop and rise as a bottom sheet on phones.
 */
@Component({
  selector: 'app-dialog',
  imports: [IconComponent],
  templateUrl: './dialog.component.html',
  styleUrl: './dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DialogComponent {
  readonly open = input(false);
  readonly heading = input.required<string>();
  readonly subheading = input('');
  readonly variant = input<DialogVariant>(DialogVariant.Center);
  readonly size = input<DialogSize>(DialogSize.Medium);
  readonly closed = output<void>();

  protected readonly i18n = inject(I18nService);
  protected readonly titleId = `dialog-title-${++nextId}`;
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => {
      const el = this.dialog().nativeElement;
      if (this.open() && !el.open) el.showModal();
      else if (!this.open() && el.open) el.close();
    });
  }

  protected onCancel(event: Event): void {
    event.preventDefault();
    this.closed.emit();
  }

  protected onBackdrop(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.closed.emit();
  }
}
