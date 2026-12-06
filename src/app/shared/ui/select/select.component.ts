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
import { IconComponent } from '../icon/icon.component';
import { placePopover, supportsPopover } from '../overlay.util';
import { SelectOption } from './select.types';

let nextId = 0;

/** A custom listbox: opens on click, Enter, Space or the arrow keys; types ahead; closes on Escape. */
@Component({
  selector: 'app-select',
  imports: [IconComponent],
  templateUrl: './select.component.html',
  styleUrl: './select.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectComponent<T> {
  readonly options = input.required<readonly SelectOption<T>[]>();
  readonly value = model<T | null>(null);
  readonly placeholder = input('');
  readonly ariaLabel = input('');
  readonly labelledBy = input<string | null>(null);
  readonly invalid = input(false);
  readonly disabled = input(false);
  readonly compact = input(false);

  protected readonly id = `select-${++nextId}`;
  protected readonly open = signal(false);
  protected readonly active = signal(-1);
  protected readonly selected = computed(() => this.options().find(o => o.value === this.value()) ?? null);

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private typed = '';
  private typedAt = 0;

  protected toggle(event: MouseEvent): void {
    // Enter and Space are handled on keydown; a keyboard-generated click (detail 0) would reopen the list.
    if (event.detail === 0) return;
    if (this.open()) this.close();
    else this.show();
  }

  protected show(): void {
    if (this.disabled()) return;
    const panel = this.panel().nativeElement;
    if (!supportsPopover(panel)) return;
    panel.showPopover();
    this.open.set(true);
    placePopover(this.trigger().nativeElement, panel, true);
    const index = this.options().findIndex(o => o.value === this.value());
    this.active.set(index >= 0 ? index : this.firstEnabled(0, 1));
  }

  protected close(focusTrigger = true): void {
    const panel = this.panel().nativeElement;
    if (supportsPopover(panel) && this.open()) panel.hidePopover();
    this.open.set(false);
    if (focusTrigger) this.trigger().nativeElement.focus();
  }

  protected onToggle(event: Event): void {
    this.open.set((event as ToggleEvent).newState === 'open');
  }

  protected pick(option: SelectOption<T>): void {
    if (option.disabled) return;
    this.value.set(option.value);
    this.close();
  }

  protected onKeydown(event: KeyboardEvent): void {
    const opts = this.options();
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        if (!this.open()) {
          this.show();
          return;
        }
        const step = event.key === 'ArrowDown' ? 1 : -1;
        this.active.set(this.firstEnabled(this.active() + step, step));
        this.scrollActive();
        return;
      }
      case 'Home':
      case 'End':
        if (!this.open()) return;
        event.preventDefault();
        this.active.set(event.key === 'Home' ? this.firstEnabled(0, 1) : this.firstEnabled(opts.length - 1, -1));
        this.scrollActive();
        return;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (this.open() && opts[this.active()]) this.pick(opts[this.active()]);
        else this.show();
        return;
      case 'Escape':
        if (this.open()) {
          event.preventDefault();
          this.close();
        }
        return;
      case 'Tab':
        if (this.open()) this.close(false);
        return;
      default:
        if (event.key.length === 1) this.typeAhead(event.key, event.timeStamp);
    }
  }

  private typeAhead(char: string, now: number): void {
    this.typed = now - this.typedAt > 700 ? char : this.typed + char;
    this.typedAt = now;
    const q = this.typed.toLowerCase();
    const index = this.options().findIndex(o => !o.disabled && o.label.toLowerCase().startsWith(q));
    if (index < 0) return;
    if (this.open()) {
      this.active.set(index);
      this.scrollActive();
    } else {
      this.value.set(this.options()[index].value);
    }
  }

  private firstEnabled(from: number, step: 1 | -1): number {
    const opts = this.options();
    if (!opts.length) return -1;
    let i = (from + opts.length) % opts.length;
    for (let n = 0; n < opts.length; n++) {
      if (!opts[i].disabled) return i;
      i = (i + step + opts.length) % opts.length;
    }
    return -1;
  }

  private scrollActive(): void {
    this.panel().nativeElement.querySelector(`#${this.id}-opt-${this.active()}`)?.scrollIntoView({ block: 'nearest' });
  }
}
