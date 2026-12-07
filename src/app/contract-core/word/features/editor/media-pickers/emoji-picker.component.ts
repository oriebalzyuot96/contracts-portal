import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  Injector,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { StorageKey } from '../../../core/enums/storage-key.enum';
import { StorageService, isStringArray } from '../../../core/services/storage/storage.service';
import { scheduleAfterRender } from '../../../core/utils/render-schedule.util';
import { prefersReducedMotion } from '../../../core/utils/theme-transition.util';
import { IconName } from '../../../shared/ui/icon/icon-name.enum';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { EMOJI_CATEGORIES, searchEmojis, type EmojiCategory, type EmojiItem } from './emoji.data';
import { PickerOverlay, gridKeyTarget } from './picker-overlay.util';

const RECENT_ID = 'recent';
const SEARCH_ID = 'search';
const RECENT_LIMIT = 24;
const PANEL_SIZE = { widthRem: 22, heightRem: 26 } as const;
const FINE_POINTER = '(pointer: fine)';
const SPY_OFFSET_PX = 12;

/** Mashroo3Hub-style emoji panel (categories, search, recent) for the Word editor. */
@Component({
  selector: 'dc-wce-emoji-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, TranslatePipe],
  templateUrl: './emoji-picker.component.html',
  styleUrl: './emoji-picker.component.scss',
  host: { class: 'wce-emoji-picker-host' },
})
export class EmojiPicker {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly storage = inject(StorageService);

  readonly open = input(false);
  readonly anchor = input<HTMLElement | null>(null);
  readonly picked = output<string>();
  readonly closed = output<void>();

  protected readonly icons = IconName;
  private readonly recent = signal<readonly string[]>(this.readRecent());
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('search');
  private readonly panelRef = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly bodyRef = viewChild<ElementRef<HTMLElement>>('body');
  private readonly overlay = new PickerOverlay(this.document, PANEL_SIZE);

  protected readonly categories = computed((): readonly EmojiCategory[] => {
    const chars = this.recent();
    if (!chars.length) return EMOJI_CATEGORIES;
    return [
      {
        id: RECENT_ID,
        labelKey: 'EMOJI_CAT_RECENT',
        icon: '🕘',
        items: this.recentItems(chars),
      },
      ...EMOJI_CATEGORIES,
    ];
  });
  protected readonly query = signal('');
  protected readonly categoryId = signal(
    this.recent().length ? RECENT_ID : (EMOJI_CATEGORIES[0]?.id ?? 'smileys')
  );
  protected readonly searching = computed(() => this.query().trim().length > 0);
  protected readonly filtered = computed((): readonly EmojiItem[] => {
    const q = this.query().trim();
    if (!q) return [];
    const seen = new Set<string>();
    return searchEmojis(q).filter(e => !seen.has(e.char) && !!seen.add(e.char));
  });
  protected readonly sections = computed((): readonly EmojiCategory[] => {
    if (!this.searching()) {
      return this.categories().map(c => {
        const seen = new Set<string>();
        return { ...c, items: c.items.filter(i => !seen.has(i.char) && !!seen.add(i.char)) };
      });
    }
    return [{ id: SEARCH_ID, labelKey: 'EMOJI_RESULTS', icon: '', items: this.filtered() }];
  });
  protected readonly previewItem = signal<EmojiItem | null>(null);
  protected readonly activeKey = signal<string | null>(null);
  protected readonly tabStopKey = computed(() => {
    const active = this.activeKey();
    const sections = this.sections();
    const exists = sections.some(s => s.items.some(i => this.keyOf(s.id, i) === active));
    if (exists) return active;
    const first = sections.find(s => s.items.length);
    const item = first?.items[0];
    return first && item ? this.keyOf(first.id, item) : null;
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.previewItem.set(null);
        const fine = this.document.defaultView?.matchMedia(FINE_POINTER).matches ?? true;
        if (fine) {
          scheduleAfterRender(this.injector, () =>
            this.searchInput()?.nativeElement.focus({ preventScroll: true })
          );
        }
      });
    });
    afterRenderEffect(onCleanup => {
      const panel = this.panelRef()?.nativeElement;
      if (!panel || !this.open()) return;
      const host = this.host.nativeElement;
      const anchor = this.anchor() ?? host.parentElement ?? host;
      untracked(() => {
        this.overlay.attach(panel, anchor, () => this.closed.emit());
        this.scrollToSection(this.categoryId(), false);
      });
      onCleanup(() => this.overlay.dispose());
    });
    inject(DestroyRef).onDestroy(() => this.overlay.dispose());
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (!this.open()) return;
    this.closed.emit();
    this.overlay.focusTrigger();
  }

  protected keyOf(sectionId: string, item: EmojiItem): string {
    return `${sectionId}:${item.char}`;
  }

  protected setCategory(id: string): void {
    this.query.set('');
    const input = this.searchInput()?.nativeElement;
    if (input) input.value = '';
    this.categoryId.set(id);
    scheduleAfterRender(this.injector, () => this.scrollToSection(id, true));
  }

  protected onCategoryKey(event: KeyboardEvent, id: string): void {
    const list = this.categories();
    const rtl = this.isRtl();
    const i = list.findIndex(c => c.id === id);
    let next: EmojiCategory | undefined;
    if (event.key === 'ArrowRight') next = list[i + (rtl ? -1 : 1)];
    else if (event.key === 'ArrowLeft') next = list[i + (rtl ? 1 : -1)];
    else if (event.key === 'Home') next = list[0];
    else if (event.key === 'End') next = list[list.length - 1];
    if (!next) return;
    event.preventDefault();
    this.setCategory(next.id);
    this.panelRef()?.nativeElement.querySelector<HTMLElement>(`[data-cat="${next.id}"]`)?.focus();
  }

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.activeKey.set(null);
    this.bodyRef()?.nativeElement.scrollTo({ top: 0 });
  }

  protected clearSearch(): void {
    this.query.set('');
    const el = this.searchInput()?.nativeElement;
    if (el) {
      el.value = '';
      el.focus();
    }
    scheduleAfterRender(this.injector, () => this.scrollToSection(this.categoryId(), false));
  }

  protected onSearchKey(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      const first = this.filtered()[0];
      if (first) {
        event.preventDefault();
        this.pick(first);
      }
      return;
    }
    if (event.key !== 'ArrowDown') return;
    const first = this.cells()[0];
    if (!first) return;
    event.preventDefault();
    first.focus();
  }

  protected onGridKey(event: KeyboardEvent): void {
    const current = event.target;
    if (!(current instanceof HTMLElement) || !current.matches('.emoji-panel__item')) return;
    const target = gridKeyTarget(this.cells(), current, event.key, this.isRtl());
    if (!target) {
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        this.searchInput()?.nativeElement.focus();
      }
      return;
    }
    event.preventDefault();
    target.focus();
    target.scrollIntoView({ block: 'nearest' });
  }

  protected onCellFocus(sectionId: string, item: EmojiItem): void {
    this.activeKey.set(this.keyOf(sectionId, item));
    this.previewItem.set(item);
  }

  protected onCellHover(item: EmojiItem | null): void {
    this.previewItem.set(item);
  }

  protected onBodyScroll(): void {
    if (this.searching()) return;
    const body = this.bodyRef()?.nativeElement;
    if (!body) return;
    const sections = body.querySelectorAll<HTMLElement>('[data-section]');
    const top = body.scrollTop + SPY_OFFSET_PX;
    let current: string | null = null;
    for (const el of sections) {
      if (el.offsetTop <= top) current = el.dataset['section'] ?? current;
      else break;
    }
    const atEnd = body.scrollTop + body.clientHeight >= body.scrollHeight - 2;
    if (atEnd) current = sections[sections.length - 1]?.dataset['section'] ?? current;
    if (current && current !== this.categoryId()) this.categoryId.set(current);
  }

  protected pick(item: EmojiItem): void {
    const next = [item.char, ...this.recent().filter(c => c !== item.char)].slice(0, RECENT_LIMIT);
    this.recent.set(next);
    this.storage.writeJson(StorageKey.RecentEmojis, next);
    this.picked.emit(item.char);
  }

  private cells(): HTMLElement[] {
    const body = this.bodyRef()?.nativeElement;
    return body ? [...body.querySelectorAll<HTMLElement>('.emoji-panel__item')] : [];
  }

  private scrollToSection(id: string, smooth: boolean): void {
    const body = this.bodyRef()?.nativeElement;
    const section = body?.querySelector<HTMLElement>(`[data-section="${id}"]`);
    if (!body || !section) return;
    const animate = smooth && !prefersReducedMotion(this.document.documentElement);
    body.scrollTo({ top: section.offsetTop, behavior: animate ? 'smooth' : 'instant' });
  }

  private isRtl(): boolean {
    const panel = this.panelRef()?.nativeElement;
    return (panel?.dir || this.document.documentElement.dir) === 'rtl';
  }

  private readRecent(): readonly string[] {
    return this.storage.readJson(StorageKey.RecentEmojis, [], isStringArray);
  }

  private recentItems(chars: readonly string[]): readonly EmojiItem[] {
    const all = new Map(EMOJI_CATEGORIES.flatMap(c => c.items).map(i => [i.char, i]));
    return chars.map(c => all.get(c) ?? { char: c, name: c, keywords: [] });
  }
}