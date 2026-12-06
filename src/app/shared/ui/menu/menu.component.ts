import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../icon/icon.types';
import { placePopover, supportsPopover } from '../overlay.util';
import { MenuItem } from './menu.types';

let nextId = 0;

/** An actions menu (WAI-ARIA menu button): arrows move, Enter picks, Escape closes. */
@Component({
  selector: 'app-menu',
  imports: [IconComponent],
  templateUrl: './menu.component.html',
  styleUrl: './menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuComponent<T extends string> {
  readonly items = input.required<readonly MenuItem<T>[]>();
  readonly label = input.required<string>();
  readonly icon = input<IconName>('dots');
  readonly text = input('');
  readonly picked = output<T>();

  protected readonly id = `menu-${++nextId}`;
  protected readonly open = signal(false);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  protected toggle(): void {
    if (this.open()) this.hide();
    else this.show(0);
  }

  protected onTriggerKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.show(event.key === 'ArrowDown' ? 0 : -1);
    }
  }

  protected onToggle(event: Event): void {
    this.open.set((event as ToggleEvent).newState === 'open');
  }

  protected onMenuKey(event: KeyboardEvent): void {
    const buttons = this.buttons();
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    const move = (i: number): void => {
      event.preventDefault();
      buttons[(i + buttons.length) % buttons.length]?.focus();
    };
    if (event.key === 'ArrowDown') move(index + 1);
    else if (event.key === 'ArrowUp') move(index - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(buttons.length - 1);
    else if (event.key === 'Escape') {
      event.preventDefault();
      this.hide();
      this.trigger().nativeElement.focus();
    } else if (event.key === 'Tab') this.hide();
  }

  protected pick(item: MenuItem<T>): void {
    if (item.disabled) return;
    this.hide();
    this.trigger().nativeElement.focus();
    this.picked.emit(item.id);
  }

  private show(focusIndex: number): void {
    const panel = this.panel().nativeElement;
    if (!supportsPopover(panel)) return;
    panel.showPopover();
    placePopover(this.trigger().nativeElement, panel);
    const buttons = this.buttons();
    buttons.at(focusIndex)?.focus();
  }

  private hide(): void {
    const panel = this.panel().nativeElement;
    if (supportsPopover(panel) && this.open()) panel.hidePopover();
  }

  private buttons(): HTMLButtonElement[] {
    return Array.from(this.panel().nativeElement.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
  }
}
