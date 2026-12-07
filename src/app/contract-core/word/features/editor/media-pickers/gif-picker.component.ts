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
import { PickerOverlay, gridKeyTarget } from './picker-overlay.util';
import {
  GIF_CATEGORY_LABEL_KEYS,
  GIF_ITEMS,
  GifCategory,
  gifLegacyId,
  gifStillUrl,
  gifsInCategory,
  searchGifs,
  type GifItem,
} from './gif.data';

const RECENT_LIMIT = 9;
const PANEL_SIZE = { widthRem: 24, heightRem: 30 } as const;
const FINE_POINTER = '(pointer: fine)';

/** Mashroo3Hub-style GIF panel (GIPHY tiles, categories, search) for the Word editor. */
@Component({
  selector: 'dc-wce-gif-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, TranslatePipe],
  templateUrl: './gif-picker.component.html',
  styleUrl: './gif-picker.component.scss',
  host: { class: 'wce-gif-picker-host', style: 'display:contents' },
})
export class GifPicker {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly document = inject(DOCUMENT);
  private readonly storage = inject(StorageService);
  private readonly injector = inject(Injector);

  readonly open = input(false);
  readonly anchor = input<HTMLElement | null>(null);
  readonly picked = output<GifItem>();
  readonly closed = output<void>();

  protected readonly icons = IconName;
  protected readonly query = signal('');
  protected readonly category = signal<GifCategory>(GifCategory.All);
  private readonly broken = signal<ReadonlySet<string>>(new Set());
  private readonly loaded = signal<ReadonlySet<string>>(new Set());
  private readonly recentIds = signal<readonly string[]>(this.readRecent());
  protected readonly still = signal(false);
  protected readonly activeId = signal<string | null>(null);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('search');
  private readonly panelRef = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly gridRef = viewChild<ElementRef<HTMLElement>>('grid');
  private readonly overlay = new PickerOverlay(this.document, PANEL_SIZE);

  protected readonly categories = computed(() => {
    const list = Object.values(GifCategory);
    return this.recentIds().length ? list : list.filter(c => c !== GifCategory.Recent);
  });
  protected readonly labelKeys = GIF_CATEGORY_LABEL_KEYS;

  private readonly source = computed((): readonly GifItem[] => {
    const q = this.query().trim();
    if (q) return searchGifs(q);
    if (this.category() === GifCategory.Recent) {
      const byId = new Map<string, GifItem>();
      for (const g of GIF_ITEMS) {
        byId.set(gifLegacyId(g), g);
        byId.set(g.id, g);
      }
      const seen = new Set<string>();
      return this.recentIds()
        .map(id => byId.get(id))
        .filter((g): g is GifItem => !!g && !seen.has(g.id) && !!seen.add(g.id));
    }
    return gifsInCategory(this.category());
  });

  protected readonly filtered = computed(() => {
    const broken = this.broken();
    return this.source().filter(g => !broken.has(g.id));
  });
  protected readonly failed = computed(() => this.source().length > 0 && !this.filtered().length);
  protected readonly searching = computed(() => this.query().trim().length > 0);
  protected readonly tabStopId = computed(() => {
    const items = this.filtered();
    const active = this.activeId();
    return items.some(g => g.id === active) ? active : (items[0]?.id ?? null);
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.still.set(prefersReducedMotion(this.document.documentElement));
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
      untracked(() => this.overlay.attach(panel, anchor, () => this.closed.emit()));
      onCleanup(() => this.overlay.detach());
    });
    inject(DestroyRef).onDestroy(() => this.overlay.detach());
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (!this.open()) return;
    this.closed.emit();
    this.overlay.focusTrigger();
  }

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.activeId.set(null);
    this.resetScroll();
  }

  protected clearSearch(): void {
    this.query.set('');
    const el = this.searchInput()?.nativeElement;
    if (el) {
      el.value = '';
      el.focus();
    }
  }

  protected selectCategory(c: GifCategory): void {
    this.category.set(c);
    this.activeId.set(null);
    this.resetScroll();
  }

  protected onCategoryKey(event: KeyboardEvent, current: GifCategory): void {
    const list = this.categories();
    const rtl = this.isRtl();
    const i = list.indexOf(current);
    let next: GifCategory | undefined;
    if (event.key === 'ArrowRight') next = list[i + (rtl ? -1 : 1)];
    else if (event.key === 'ArrowLeft') next = list[i + (rtl ? 1 : -1)];
    else if (event.key === 'Home') next = list[0];
    else if (event.key === 'End') next = list[list.length - 1];
    if (!next) return;
    event.preventDefault();
    this.selectCategory(next);
    this.panelRef()?.nativeElement.querySelector<HTMLElement>(`[data-cat="${next}"]`)?.focus();
  }

  protected onSearchKey(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown') return;
    const first = this.tiles()[0];
    if (!first) return;
    event.preventDefault();
    first.focus();
  }

  protected onGridKey(event: KeyboardEvent): void {
    const current = event.target;
    if (!(current instanceof HTMLElement) || !current.matches('.gif-panel__item')) return;
    const target = gridKeyTarget(this.tiles(), current, event.key, this.isRtl());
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

  protected onTileFocus(item: GifItem): void {
    this.activeId.set(item.id);
  }

  protected retry(): void {
    this.broken.set(new Set());
    this.loaded.set(new Set());
  }

  protected preview(item: GifItem): string {
    return this.still() ? gifStillUrl(item) : item.previewUrl;
  }

  protected isLoaded(id: string): boolean {
    return this.loaded().has(id);
  }

  protected markLoaded(id: string): void {
    this.loaded.update(set => new Set(set).add(id));
  }

  protected markBroken(id: string): void {
    this.broken.update(set => new Set(set).add(id));
  }

  protected pick(item: GifItem): void {
    this.rememberRecent(item.id);
    this.picked.emit(item);
  }

  private tiles(): HTMLElement[] {
    const grid = this.gridRef()?.nativeElement;
    return grid ? [...grid.querySelectorAll<HTMLElement>('.gif-panel__item')] : [];
  }

  private resetScroll(): void {
    this.gridRef()?.nativeElement.scrollTo({ top: 0 });
  }

  private isRtl(): boolean {
    const panel = this.panelRef()?.nativeElement;
    return (panel?.dir || this.document.documentElement.dir) === 'rtl';
  }

  private readRecent(): readonly string[] {
    return this.storage.readJson(StorageKey.RecentGifs, [], isStringArray);
  }

  private rememberRecent(id: string): void {
    const legacy = GIF_ITEMS.find(g => g.id === id);
    const drop = new Set([id, legacy ? gifLegacyId(legacy) : id]);
    const next = [id, ...this.recentIds().filter(x => !drop.has(x))].slice(0, RECENT_LIMIT);
    this.recentIds.set(next);
    this.storage.writeJson(StorageKey.RecentGifs, next);
  }
}