import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { parseColor } from '../../../core/utils/color.util';
import { ColorEmptyOptionRef } from '../color-picker-panel/color-picker-panel.types';
import { ColorPopover } from '../color-popover/color-popover.component';
import { Icon } from '../icon/icon.component';
import { IconNameRef } from '../icon/icon-name.enum';

/** Toolbar-sized colour button: an icon over a strip of the current colour; it opens the editor's colour panel. */
@Component({
  selector: 'dc-wce-color-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ColorPopover, Icon],
  host: { '[attr.label]': 'null', '[attr.title]': 'null' },
  templateUrl: './color-button.component.html',
  styleUrl: './color-button.component.scss',
})
export class ColorButton {
  readonly value = input.required<string>();
  readonly icon = input.required<IconNameRef>();
  readonly label = input.required<string>();
  readonly testId = input<string | null>(null);
  /** Adds an Automatic or No colour entry, which emits ''. */
  readonly empty = input<ColorEmptyOptionRef | null>(null);
  /** The property can be see-through: the panel offers opacity and may emit #rrggbbaa. */
  readonly alpha = input(false);
  /** The picked colour as #rrggbb (or '' for the empty entry). */
  readonly changed = output<string>();

  protected readonly open = signal(false);
  protected readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected hasColor(): boolean {
    return !!parseColor(this.value());
  }

  protected toggle(): void {
    if (this.open()) this.close();
    else this.open.set(true);
  }

  protected pick(color: string): void {
    this.changed.emit(color);
    this.close();
  }

  /** Focus goes back to the button unless the pick already moved it elsewhere (the editor takes it back after a format). */
  protected close(): void {
    const a = document.activeElement;
    const inside = !a || a === document.body || this.host.nativeElement.contains(a);
    this.open.set(false);
    if (inside) this.trigger().nativeElement.focus({ preventScroll: true });
  }
}
