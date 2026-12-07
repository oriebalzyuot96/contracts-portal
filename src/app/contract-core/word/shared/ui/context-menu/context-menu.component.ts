import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ClickOutside } from '../../directives/click-outside/click-outside.directive';
import { NgTemplateOutlet } from '@angular/common';
import { ViewportService } from '../../../core/services/viewport/viewport.service';
import { BottomSheet } from '../bottom-sheet/bottom-sheet.component';
import { Icon } from '../icon/icon.component';
import { MenuItem, MenuItemKind, MenuNode } from './context-menu.types';
import { whooshWhileOpen } from '../../../core/utils/look-sound.util';
import { watchPageScroll } from '../../../core/utils/page-scroll.util';

const MARGIN = 8;
/** A submenu overlaps its parent item by this much, so the pointer crosses no gap. */
const SUB_OVERLAP = 4;
/** The scroll the opening right click caused (the caret revealed) arrives a frame or two later. */
const SCROLL_GRACE_MS = 200;
const ITEM = '[role^="menuitem"]:not(:disabled)';

function nodes(items: MenuItem[], parent = ''): MenuNode[] {
  return items.map((item, i) => {
    const key = parent ? `${parent}.${i}` : `${i}`;
    return { item, key, depth: parent ? parent.split('.').length : 0, sub: item.submenu ? nodes(item.submenu, key) : null };
  });
}

/**
 * Custom right-click menu, laid out as Word's: it opens at the pointer and stays inside the window,
 * mirrors in right-to-left pages, and items with a submenu open it beside them on hover, click or
 * the arrow key toward it. Arrow keys move, Escape closes one level, Tab closes all; a click
 * outside, a scroll or a resize dismisses it.
 */
@Component({
  selector: 'dc-wce-context-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Icon, NgTemplateOutlet],
  hostDirectives: [ClickOutside],
  templateUrl: './context-menu.component.html',
  styleUrl: './context-menu.component.scss',
})
export class ContextMenu {
  readonly x = input.required<number>();
  readonly y = input.required<number>();
  readonly items = input.required<MenuItem[]>();
  readonly label = input.required<string>();
  readonly picked = output<string>();
  /** Escape or Tab: the caller gives the focus back. */
  readonly closed = output<void>();
  /** A pointer went down outside the menu, or the page scrolled or resized under it. */
  readonly dismissed = output<void>();
  protected readonly Kind = MenuItemKind;
  protected readonly pos = signal({ left: -9999, top: -9999 });
  protected readonly phone = inject(ViewportService).phone;
  protected readonly tree = computed(() => nodes(this.items()));
  /** Keys of the open submenus, one per depth. */
  protected readonly open = signal<string[]>([]);
  private readonly menu = viewChild<ElementRef<HTMLElement>>('menu');
  private readonly injector = inject(Injector);
  private openedByHover: string | null = null;

  constructor() {
    whooshWhileOpen();
    const outside = inject(ClickOutside);
    outside.clickOutside.subscribe(() => this.dismissed.emit());
    outside.watch(true);
    this.dismissOnScroll();
    afterRenderEffect(() => {
      const el = this.menu()?.nativeElement;
      if (!el) return;
      if (this.phone()) {
        if (this.pos().left !== 0) {
          this.pos.set({ left: 0, top: 0 });
          this.focusFirst(el);
        }
        return;
      }
      const x = this.x();
      const y = this.y();
      this.items();
      const { width, height } = el.getBoundingClientRect();
      // Viewport maths for a fixed panel: in right-to-left pages the menu grows leftward.
      const left = Math.max(MARGIN, Math.min(this.rtl(el) ? x - width : x, innerWidth - width - MARGIN));
      const top = Math.max(MARGIN, y + height > innerHeight - MARGIN ? y - height : y);
      if (left !== this.pos().left || top !== this.pos().top) {
        this.pos.set({ left, top });
        this.focusFirst(el);
      }
    });
    afterRenderEffect(() => {
      const open = this.open();
      const el = this.menu()?.nativeElement;
      if (!el || this.phone()) return;
      for (const key of open) this.placeSubmenu(el, key);
    });
  }

  protected isOpen(node: MenuNode): boolean {
    return this.open()[node.depth] === node.key;
  }

  /** The pointer over an item: its own submenu opens, deeper ones of its level close. */
  protected hover(node: MenuNode): void {
    const keep = this.open().slice(0, node.depth);
    if (node.sub && !this.isOpen(node)) this.openedByHover = node.key;
    this.setOpen(node.sub ? [...keep, node.key] : keep);
  }

  /**
   * A pointer reaches an item before it clicks it, so the click right after the hover that opened
   * the submenu leaves it open; a later click on the same item closes it.
   */
  protected toggle(node: MenuNode): void {
    const justHovered = this.openedByHover === node.key;
    this.openedByHover = null;
    if (justHovered && this.isOpen(node)) return;
    if (this.isOpen(node)) this.setOpen(this.open().slice(0, node.depth));
    else this.openSub(node.key, true);
  }

  protected onKey(e: KeyboardEvent): void {
    const el = this.menu()?.nativeElement;
    const active = document.activeElement as HTMLElement | null;
    if (!el || !active || !el.contains(active)) return this.rootKey(e, el);
    const panel = active.closest<HTMLElement>('[role="menu"]') ?? el;
    const items = this.panelItems(panel);
    const i = items.indexOf(active);
    const go = (n: number) => {
      e.preventDefault();
      items[(n + items.length) % items.length]?.focus();
    };
    const rtl = this.rtl(el);
    const forward = e.key === (rtl ? 'ArrowLeft' : 'ArrowRight');
    const back = e.key === (rtl ? 'ArrowRight' : 'ArrowLeft');
    const inRow = !!active.closest('.wce-menu-icons, .wce-menu-chips');
    const owner = active.dataset['owner'];
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(items.length - 1);
    else if (forward && owner) {
      e.preventDefault();
      this.openSub(owner, true);
    } else if ((e.key === 'Enter' || e.key === ' ') && owner) {
      e.preventDefault();
      this.openSub(owner, true);
    } else if ((e.key === 'Enter' || e.key === ' ') && i >= 0 && e.target === active) {
      e.preventDefault();
      e.stopPropagation();
      active.click();
    } else if (forward && inRow) go(i + 1);
    else if (back && inRow) go(i - 1);
    else if (back && panel !== el) {
      e.preventDefault();
      this.closeLevel(panel);
    } else if (e.key === 'Escape' && panel !== el) {
      e.preventDefault();
      e.stopPropagation();
      this.closeLevel(panel);
    } else this.rootKey(e, el);
  }

  private rootKey(e: KeyboardEvent, el: HTMLElement | undefined): void {
    const menuKey = e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10');
    if (e.key === 'Escape' || e.key === 'Tab' || menuKey) {
      e.preventDefault();
      e.stopPropagation();
      this.closed.emit();
    } else if (el && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      this.focusFirst(el);
    }
  }

  private setOpen(keys: string[]): void {
    this.open.set(keys);
    afterNextRender(
      () => {
        const el = this.menu()?.nativeElement;
        if (el && !this.phone()) for (const key of this.open()) this.placeSubmenu(el, key);
      },
      { injector: this.injector }
    );
  }

  /** Opens a submenu, closing others of its level, and moves the focus to its first item. */
  private openSub(key: string, focus: boolean): void {
    const depth = key.split('.').length - 1;
    this.setOpen([...this.open().slice(0, depth), key]);
    if (!focus) return;
    afterNextRender(
      () => {
        const panel = this.menu()?.nativeElement.querySelector<HTMLElement>(`[data-path="${key}"]`);
        if (panel) this.focusFirst(panel);
      },
      { injector: this.injector }
    );
  }

  private closeLevel(panel: HTMLElement): void {
    const key = panel.dataset['path'] ?? '';
    const depth = key.split('.').length - 1;
    this.setOpen(this.open().slice(0, depth));
    this.menu()?.nativeElement.querySelector<HTMLElement>(`[data-owner="${key}"]`)?.focus();
  }

  /** The enabled items of one panel, not those of the submenus open inside it. */
  private panelItems(panel: HTMLElement): HTMLElement[] {
    return Array.from(panel.querySelectorAll<HTMLElement>(ITEM)).filter(b => b.closest('[role="menu"]') === panel);
  }

  private focusFirst(panel: HTMLElement): void {
    this.panelItems(panel)[0]?.focus({ preventScroll: true });
  }

  private rtl(el: HTMLElement): boolean {
    return getComputedStyle(el).direction === 'rtl';
  }

  /** Beside its item, on the reading-order side when it fits there and on the other side when not. */
  private placeSubmenu(root: HTMLElement, key: string): void {
    const panel = root.querySelector<HTMLElement>(`[data-path="${key}"]`);
    const owner = root.querySelector<HTMLElement>(`[data-owner="${key}"]`);
    if (!panel || !owner) return;
    const at = owner.getBoundingClientRect();
    const { width, height } = panel.getBoundingClientRect();
    const after = at.right - SUB_OVERLAP;
    const before = at.left - width + SUB_OVERLAP;
    const fitsAfter = after + width <= innerWidth - MARGIN;
    const fitsBefore = before >= MARGIN;
    const rtl = this.rtl(root);
    let left = rtl ? (fitsBefore || !fitsAfter ? before : after) : fitsAfter || !fitsBefore ? after : before;
    left = Math.max(MARGIN, Math.min(left, innerWidth - width - MARGIN));
    const top = Math.max(MARGIN, Math.min(at.top - MARGIN, innerHeight - height - MARGIN));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }

  private dismissOnScroll(): void {
    const opened = performance.now();
    const onScroll = (e: Event) => {
      const el = this.menu()?.nativeElement;
      if (e.target instanceof Node && el?.contains(e.target)) return;
      if (this.phone() || performance.now() - opened < SCROLL_GRACE_MS) return;
      this.dismissed.emit();
    };
    const onResize = () => {
      if (!this.phone()) this.dismissed.emit();
    };
    inject(DestroyRef).onDestroy(watchPageScroll(onScroll, onResize));
  }
}
