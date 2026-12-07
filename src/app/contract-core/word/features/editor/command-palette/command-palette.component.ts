import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { CommandRegistryService } from '../../../core/services/command-registry/command-registry.service';
import type { CommandView } from '../../../core/services/command-registry/models/command-registry.model';
import { COMMAND_GROUP_LABELS } from '../../../core/services/command-registry/constants/command-registry.constants';
import { Icon } from '../../../shared/ui/icon/icon.component';

const MAX_SHOWN = 200;
let nextId = 0;

/**
 * The command palette (Alt+Q, as Word's Tell Me; Ctrl+K stays Insert Link): every command that can run now, found by a few letters of its
 * name in Arabic or English; recently used first. Arrows move, Enter runs, Escape closes.
 */
@Component({
  selector: 'dc-wce-command-palette',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, TranslatePipe],
  templateUrl: './command-palette.component.html',
  styleUrl: './command-palette.component.scss',
  host: { '(keydown)': 'onKey($event)' },
})
export class CommandPalette {
  protected readonly registry = inject(CommandRegistryService);
  readonly closed = output<void>();
  protected readonly query = signal('');
  protected readonly active = signal(0);
  protected readonly listId = `palette-${nextId++}`;
  protected readonly groups = COMMAND_GROUP_LABELS;
  /** Taken when the palette opens: what can run at the caret as it was. */
  private readonly enabled = new Set(
    this.registry.all.filter(c => c.run && c.enabled?.() !== false).map(c => c.id)
  );
  protected readonly results = computed(() =>
    this.registry.search(this.query(), c => this.enabled.has(c.id)).slice(0, MAX_SHOWN)
  );
  protected readonly recent = computed(
    () => new Set(this.query().trim() ? [] : this.registry.recent())
  );
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('input');
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  constructor() {
    this.registry.loadOtherLanguage();
    afterNextRender(() => this.input()?.nativeElement.focus());
  }

  protected setQuery(q: string): void {
    this.query.set(q);
    this.active.set(0);
  }

  protected optionId(i: number): string {
    return `${this.listId}-${i}`;
  }

  protected onKey(e: KeyboardEvent): void {
    const n = this.results().length;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.closed.emit();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) {
      e.preventDefault();
      this.active.update(i => (i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n);
      this.list()
        ?.nativeElement.querySelector(`#${this.optionId(this.active())}`)
        ?.scrollIntoView?.({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const pick = this.results()[this.active()];
      if (pick) this.run(pick);
    }
  }

  protected onInput(e: Event): void {
    this.setQuery((e.target as HTMLInputElement).value);
  }

  protected run(v: CommandView): void {
    this.closed.emit();
    this.registry.run(v.id);
  }
}
