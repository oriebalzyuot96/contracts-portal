import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../icon/icon.types';
import { placePopover, supportsPopover } from '../overlay.util';
import { SelectOption } from '../select/select.types';

let nextId = 0;

/** A filter chip that opens a checkable list; shows how many values are chosen. */
@Component({
  selector: 'app-filter-menu',
  imports: [IconComponent, TranslatePipe],
  templateUrl: './filter-menu.component.html',
  styleUrl: './filter-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilterMenuComponent<T> {
  readonly label = input.required<string>();
  readonly icon = input<IconName>('filter');
  readonly options = input.required<readonly SelectOption<T>[]>();
  readonly selected = model<readonly T[]>([]);

  protected readonly id = `filter-${++nextId}`;
  protected readonly open = signal(false);
  protected readonly count = computed(() => this.selected().length);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  protected toggleOpen(): void {
    const panel = this.panel().nativeElement;
    if (!supportsPopover(panel)) return;
    if (this.open()) {
      panel.hidePopover();
      return;
    }
    panel.showPopover();
    placePopover(this.trigger().nativeElement, panel, true);
    panel.querySelector<HTMLElement>('[role="menuitemcheckbox"]')?.focus();
  }

  protected onToggle(event: Event): void {
    this.open.set((event as ToggleEvent).newState === 'open');
  }

  protected isOn(value: T): boolean {
    return this.selected().includes(value);
  }

  protected flip(value: T): void {
    this.selected.update(list => (list.includes(value) ? list.filter(v => v !== value) : [...list, value]));
  }

  protected clear(): void {
    this.selected.set([]);
  }

  protected onKey(event: KeyboardEvent): void {
    const items = Array.from(this.panel().nativeElement.querySelectorAll<HTMLElement>('button'));
    const index = items.indexOf(event.target as HTMLElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.toggleOpen();
      this.trigger().nativeElement.focus();
    }
  }
}
