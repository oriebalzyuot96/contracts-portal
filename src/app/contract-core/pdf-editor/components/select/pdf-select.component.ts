import { Directionality } from '@angular/cdk/bidi';
import {
  CdkConnectedOverlay,
  CdkOverlayOrigin,
  type ConnectedPosition,
} from '@angular/cdk/overlay';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import type { PdfSelectOption } from '../../types/pdf-select.types';
export type { PdfSelectOption } from '../../types/pdf-select.types';

let nextId = 0;

/**
 * The PDF editor's dropdown, in place of a native select: a combobox button with a listbox,
 * like the Word editor's. Arrow keys, Home/End, Enter/Space and Escape work while focus stays on
 * the button (so a text selection in the page is kept), the list flips above when there is no
 * room below, follows the reading direction, and sits in an overlay so panels never clip it.
 */
@Component({
  selector: 'dc-pdf-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, MatIcon],
  host: { class: 'pns', '[class.pns-caret]': 'caretOnly()', '[class.pns-open]': 'open()' },
  templateUrl: './pdf-select.component.html',
  styleUrl: './pdf-select.component.scss',
})
export class PdfSelect<T = string> {
  readonly options = input.required<PdfSelectOption<T>[]>();
  readonly value = input.required<T | null | undefined>();
  readonly label = input.required<string>();
  /** Shown when the value matches no option (mixed formatting, nothing picked). */
  readonly placeholder = input('');
  readonly disabled = input(false);
  readonly testId = input<string | null>(null);
  /** Shows only the arrow, as a list of presets beside an input. */
  readonly caretOnly = input(false);
  readonly changed = output<T>();
  /** The button was pressed: callers keep the page's text selection before focus can move. */
  readonly pressed = output<void>();

  protected readonly id = `pns-${nextId++}`;
  protected readonly open = signal(false);
  protected readonly active = signal(0);
  protected readonly width = signal(0);
  protected readonly positions = signal<ConnectedPosition[]>([]);
  private readonly overlayDir = inject(Directionality, { optional: true });
  protected readonly dir = signal<'rtl' | 'ltr'>('ltr');
  private readonly selected = computed(() => this.options().find(o => o.value === this.value()));
  protected readonly current = computed(
    () => this.selected()?.label ?? (this.placeholder() || String(this.value() ?? ''))
  );
  protected readonly currentFont = computed(() => this.selected()?.font ?? null);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');

  protected optionId(i: number): string {
    return `${this.id}-${i}`;
  }

  protected press(e: MouseEvent): void {
    e.preventDefault();
    this.pressed.emit();
  }

  protected toggle(): void {
    if (this.open()) {
      this.open.set(false);
      return;
    }
    this.active.set(
      Math.max(
        0,
        this.options().findIndex(o => o.value === this.value())
      )
    );
    const button = this.trigger().nativeElement;
    this.width.set(button.offsetWidth);
    // The overlay only knows the app-level direction; line the list up with the button's own reading
    // direction (the editor sets dir on its own elements, not always on <html>).
    const rtl = getComputedStyle(button).direction === 'rtl';
    this.dir.set(rtl ? 'rtl' : 'ltr');
    const first = rtl === (this.overlayDir?.value === 'rtl') ? 'start' : 'end';
    const second = first === 'start' ? 'end' : 'start';
    this.positions.set([
      { originX: first, originY: 'bottom', overlayX: first, overlayY: 'top' },
      { originX: first, originY: 'top', overlayX: first, overlayY: 'bottom' },
      { originX: second, originY: 'bottom', overlayX: second, overlayY: 'top' },
      { originX: second, originY: 'top', overlayX: second, overlayY: 'bottom' },
    ]);
    this.open.set(true);
    this.reveal();
  }

  protected outside(e: MouseEvent): void {
    if (!this.trigger().nativeElement.contains(e.target as Node)) this.open.set(false);
  }

  protected choose(v: T): void {
    this.open.set(false);
    if (v !== this.value()) this.changed.emit(v);
  }

  protected onKey(e: KeyboardEvent): void {
    const n = this.options().length;
    if (!n) return;
    if (!this.open()) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        this.toggle();
      }
      return;
    }
    if (e.key === 'ArrowDown') this.active.update(i => (i + 1) % n);
    else if (e.key === 'ArrowUp') this.active.update(i => (i - 1 + n) % n);
    else if (e.key === 'Home') this.active.set(0);
    else if (e.key === 'End') this.active.set(n - 1);
    else if (e.key === 'Enter' || e.key === ' ') this.choose(this.options()[this.active()].value);
    else if (e.key === 'Escape' || e.key === 'Tab') this.open.set(false);
    else return;
    if (e.key !== 'Tab') e.preventDefault();
    e.stopPropagation();
    this.reveal();
  }

  private reveal(): void {
    requestAnimationFrame(() =>
      document.getElementById(this.optionId(this.active()))?.scrollIntoView({ block: 'nearest' })
    );
  }
}
