import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  RendererFactory2,
  signal,
  viewChild,
} from '@angular/core';
import { ClickOutside } from '../../directives/click-outside/click-outside.directive';
import { NgTemplateOutlet } from '@angular/common';
import { ViewportService } from '../../../core/services/viewport/viewport.service';
import { BottomSheet } from '../bottom-sheet/bottom-sheet.component';
import { Icon } from '../icon/icon.component';
import { IconNameRef } from '../icon/icon-name.enum';
import { DropdownOption } from './dropdown.types';
import { whooshOnOpen } from '../../../core/utils/look-sound.util';

/** Space kept between the list and the window edges. */
const EDGE = 8;
const MIN_LIST = 80;
const PREFERRED_LIST = 200;
const NAV_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter']);
let nextId = 0;

/** Accessible listbox-style dropdown. The app never uses a native select. */
@Component({
  selector: 'dc-wce-dropdown',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Icon, NgTemplateOutlet],
  hostDirectives: [ClickOutside],
  templateUrl: './dropdown.component.html',
  styleUrl: './dropdown.component.scss',
  host: {
    class: 'wce-dd',
    '[class.wce-dd-icon]': '!!icon() || caretOnly()',
    '[class.wce-dd-labelled]': 'showLabel()',
  },
})
export class Dropdown<T = string> {
  readonly options = input.required<DropdownOption<T>[]>();
  readonly value = input.required<T>();
  readonly label = input.required<string>();
  readonly placeholder = input('');
  readonly disabled = input(false);
  readonly busy = input(false);
  /** The list is a menu of actions: it lines up with the trigger's end edge. */
  readonly alignEnd = input(false);
  readonly testId = input<string | null>(null);
  /** Shows an icon instead of the current value, for compact action menus. */
  readonly icon = input<IconNameRef | null>(null);
  /** Shows only the arrow, as the menu half of a split button beside its action button. */
  readonly caretOnly = input(false);
  /** Writes the label beside the icon, for the few menus that must be found without hovering. */
  readonly showLabel = input(false);
  /** Shortcut keys added to the trigger's tooltip, such as "Ctrl+] / Ctrl+[". */
  readonly shortcut = input<string | null>(null);
  readonly changed = output<T>();
  protected readonly title = computed(() => (this.shortcut() ? `${this.label()} (${this.shortcut()})` : this.label()));

  protected readonly id = `dd-${nextId++}`;
  protected readonly open = signal(false);
  /** On phones the list opens as a bottom sheet. */
  protected readonly phone = inject(ViewportService).phone;
  protected readonly active = signal(0);
  protected readonly place = signal('');
  protected readonly current = computed(
    () => this.options().find((o) => o.value === this.value())?.label ?? (this.placeholder() || String(this.value())),
  );
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly renderer = inject(RendererFactory2).createRenderer(null, null);
  private stopEscape: (() => void) | null = null;
  /** What had focus when the list opened: the trigger after a key, the editor after a click. */
  private returnFocus: HTMLElement | null = null;

  constructor() {
    whooshOnOpen(this.open);
    const outside = inject(ClickOutside);
    outside.clickOutside.subscribe(() => this.open.set(false));
    effect(() => outside.watch(this.open()));
    effect(() => this.watchEscape(this.open()));
    inject(DestroyRef).onDestroy(() => this.watchEscape(false));
  }

  /**
   * Escape closes the open list and the arrows, Home, End and Enter move through it wherever focus is.
   * A click leaves focus in the editor, so the keys are caught on the document in the capture phase,
   * before the editor would handle them too.
   */
  private watchEscape(on: boolean): void {
    if (on === !!this.stopEscape) return;
    if (!on) {
      this.stopEscape?.();
      this.stopEscape = null;
      return;
    }
    const focused = document.activeElement;
    this.returnFocus = focused instanceof HTMLElement && focused !== document.body ? focused : null;
    this.stopEscape = this.renderer.listen(
      'document',
      'keydown',
      (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          this.open.set(false);
          (this.returnFocus ?? this.trigger().nativeElement).focus();
        } else if (NAV_KEYS.has(e.key) && e.target !== this.trigger().nativeElement) {
          e.preventDefault();
          e.stopPropagation();
          this.onTriggerKey(e, false);
        }
      },
      { capture: true }
    );
  }

  protected optionId(i: number): string {
    return `${this.id}-${i}`;
  }

  protected toggle() {
    if (!this.open()) {
      this.active.set(Math.max(0, this.options().findIndex((o) => o.value === this.value())));
      this.place.set(this.position());
    }
    this.open.update((v) => !v);
  }

  /** The list is fixed to the viewport so panels don't clip it; it opens upward when there is no room below. */
  private position(): string {
    const r = this.trigger().nativeElement.getBoundingClientRect();
    const below = innerHeight - r.bottom - EDGE;
    const above = r.top - EDGE;
    const down = below >= PREFERRED_LIST || below >= above;
    // Viewport maths for a fixed panel: the start edge follows the reading direction.
    const fromRight = (getComputedStyle(this.trigger().nativeElement).direction === 'rtl') !== this.alignEnd();
    const inline = fromRight ? `right:${Math.max(innerWidth - r.right, 4)}px` : `left:${Math.max(r.left, 4)}px`;
    const block = down ? `top:${r.bottom}px;max-height:${Math.max(below, MIN_LIST)}px` : `bottom:${innerHeight - r.top}px;max-height:${Math.max(above, MIN_LIST)}px`;
    return `${inline};${block}`;
  }

  protected choose(v: T) {
    this.open.set(false);
    this.changed.emit(v);
  }

  protected onTriggerKey(e: KeyboardEvent, refocus = true) {
    const n = this.options().length;
    if (!this.open()) {
      if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        this.toggle();
      }
      return;
    }
    if (e.key === 'ArrowDown') this.active.update((i) => (i + 1) % n);
    else if (e.key === 'ArrowUp') this.active.update((i) => (i - 1 + n) % n);
    else if (e.key === 'Home') this.active.set(0);
    else if (e.key === 'End') this.active.set(n - 1);
    else if (e.key === 'Enter' || e.key === ' ') this.choose(this.options()[this.active()].value);
    else if (e.key === 'Escape' || e.key === 'Tab') this.open.set(false);
    else return;
    if (e.key !== 'Tab') e.preventDefault();
    if (refocus) this.trigger().nativeElement.focus();
  }
}
