import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../icon/icon.component';
import { placePopover, supportsPopover } from '../overlay.util';

interface DayCell {
  iso: string;
  day: number;
  inMonth: boolean;
  today: boolean;
}

let nextId = 0;
const pad = (n: number): string => String(n).padStart(2, '0');
const toIso = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromIso = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
};

/** A calendar popover (WAI-ARIA date picker grid). Arrows move by day/week, PageUp/Down by month. */
@Component({
  selector: 'app-date-field',
  imports: [IconComponent, TranslatePipe],
  templateUrl: './date-field.component.html',
  styleUrl: './date-field.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DateFieldComponent {
  readonly value = model('');
  readonly labelledBy = input<string | null>(null);
  readonly invalid = input(false);
  readonly min = input('');

  protected readonly i18n = inject(I18nService);
  protected readonly id = `date-${++nextId}`;
  protected readonly open = signal(false);
  protected readonly focused = signal(toIso(new Date()));
  protected readonly display = computed(() => (this.value() ? this.i18n.date(`${this.value()}T12:00:00`) : ''));

  protected readonly monthLabel = computed(() => {
    const d = fromIso(this.focused());
    return new Intl.DateTimeFormat(this.i18n.lang() === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { month: 'long', year: 'numeric' }).format(d);
  });

  protected readonly weekdays = computed(() => {
    const fmt = new Intl.DateTimeFormat(this.i18n.lang() === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB', { weekday: 'short' });
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2026, 10, 1 + i)));
  });

  protected readonly weeks = computed<DayCell[][]>(() => {
    const focus = fromIso(this.focused());
    const first = new Date(focus.getFullYear(), focus.getMonth(), 1);
    const start = new Date(first);
    start.setDate(1 - first.getDay());
    const today = toIso(new Date());
    const weeks: DayCell[][] = [];
    for (let w = 0; w < 6; w++) {
      const row: DayCell[] = [];
      for (let d = 0; d < 7; d++) {
        const date = new Date(start);
        date.setDate(start.getDate() + w * 7 + d);
        const iso = toIso(date);
        row.push({ iso, day: date.getDate(), inMonth: date.getMonth() === focus.getMonth(), today: iso === today });
      }
      weeks.push(row);
    }
    return weeks;
  });

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  protected toggle(): void {
    const panel = this.panel().nativeElement;
    if (!supportsPopover(panel)) return;
    if (this.open()) {
      panel.hidePopover();
      return;
    }
    this.focused.set(this.value() || toIso(new Date()));
    panel.showPopover();
    placePopover(this.trigger().nativeElement, panel);
    this.focusDay();
  }

  protected onToggle(event: Event): void {
    this.open.set((event as ToggleEvent).newState === 'open');
  }

  protected disabledDay(iso: string): boolean {
    return !!this.min() && iso < this.min();
  }

  protected pick(iso: string): void {
    if (this.disabledDay(iso)) return;
    this.value.set(iso);
    const panel = this.panel().nativeElement;
    if (supportsPopover(panel)) panel.hidePopover();
    this.trigger().nativeElement.focus();
  }

  protected shiftMonth(delta: number): void {
    const d = fromIso(this.focused());
    d.setMonth(d.getMonth() + delta);
    this.focused.set(toIso(d));
  }

  protected onGridKey(event: KeyboardEvent): void {
    const rtl = this.i18n.dir() === 'rtl';
    const map: Record<string, number> = {
      ArrowRight: rtl ? -1 : 1,
      ArrowLeft: rtl ? 1 : -1,
      ArrowDown: 7,
      ArrowUp: -7,
    };
    const d = fromIso(this.focused());
    if (event.key in map) d.setDate(d.getDate() + map[event.key]);
    else if (event.key === 'PageDown') d.setMonth(d.getMonth() + 1);
    else if (event.key === 'PageUp') d.setMonth(d.getMonth() - 1);
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.pick(this.focused());
      return;
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.toggle();
      this.trigger().nativeElement.focus();
      return;
    } else return;
    event.preventDefault();
    this.focused.set(toIso(d));
    this.focusDay();
  }

  private focusDay(): void {
    queueMicrotask(() =>
      this.panel().nativeElement.querySelector<HTMLElement>(`[data-iso="${this.focused()}"]`)?.focus(),
    );
  }
}
