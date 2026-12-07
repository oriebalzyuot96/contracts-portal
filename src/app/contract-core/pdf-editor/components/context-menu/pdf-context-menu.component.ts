import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { PdfFieldStore } from '../../services/field-store/pdf-field-store.service';
import { placeMenu } from '../../pdf-menu';
import { PdfMenuAction } from '../../types/menu-pdf-menu-action.types';
import { contextMenuItems } from '../../pdf-menu-items';
import { InlineSvgComponent } from '../../../../shared/components/ui/inline-svg/inline-svg.component';

/** The right-click / long-press / ContextMenu-key menu of fields and empty page spots. */
/** Field types the screens allow once per page for each recipient. */
const ONE_PER_PAGE_TYPES: ReadonlySet<string> = new Set(['Signature', 'Initials']);

@Component({
  selector: 'dc-pdf-context-menu',
  imports: [TranslateModule, InlineSvgComponent],
  templateUrl: './pdf-context-menu.component.html',
  styleUrl: './pdf-context-menu.component.scss',
  host: {
    '(document:pointerdown)': 'onOutside($event)',
    '(document:focusin)': 'onOutside($event)',
    '(window:blur)': 'close()',
    '(window:resize)': 'onResize()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfContextMenuComponent {
  private readonly context = inject(PdfEditorContext);
  private readonly store = inject(PdfFieldStore);
  private readonly engine = inject(PdfEngine);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  protected readonly state = this.context.menu;
  protected readonly items = computed(() => {
    const menu = this.state();
    if (!menu) return [];
    const current = this.context.recipients?.()?.find(r => r.current)?.key ?? null;
    const onPage = (this.store.fields?.() ?? []).filter(field => field.page === menu.page);
    const countOf = (type: string): number =>
      onPage.filter(
        field =>
          String(field.type) === type &&
          (current === null || this.context.recipientOf?.(field)?.key === current)
      ).length;
    const items = contextMenuItems(menu, this.context, this.store, this.engine.pagesCount()).map(
      item => {
        const type = item.action.startsWith('add:') ? item.action.slice(4) : '';
        if (!item.icon || !type) return item;
        if (!ONE_PER_PAGE_TYPES.has(type)) {
          const count = countOf(type);
          return count ? { ...item, typeCount: count } : item;
        }
        const used = !!this.context.typeLimitedOnPage?.(type, menu.page);
        return used
          ? { ...item, disabled: true, limited: true, pageCount: 1 }
          : { ...item, pageCount: 0 };
      }
    );
    return menu.size
      ? items
          .filter(item => item.kind === 'heading' || item.kind === 'recipients' || !!item.icon)
          .map(item => (item.separatorBefore ? { ...item, separatorBefore: false } : item))
      : items;
  });
  /** Signature or initials are offered: the menu states the one-per-page rule and the counts. */
  protected readonly ruleNote = computed(() =>
    this.items().some(item => item.pageCount !== undefined)
  );
  /** Some type is refused on this page, so the note says where it can go instead. */
  protected readonly limitNote = computed(() => this.items().some(item => item.limited));
  protected readonly position = signal({ left: 0, top: 0 });
  /** The chosen recipient's colour (or the "prefilled by you" colour), so the field tiles match who they add for. */
  protected readonly tileColor = computed(
    () => this.context.recipients?.()?.find(r => r.current)?.color ?? null
  );

  constructor() {
    afterRenderEffect(() => {
      const menu = this.state();
      const panel = this.panel()?.nativeElement;
      if (!menu || !panel) return;
      this.position.set(
        placeMenu(menu.x, menu.y, panel.offsetWidth, panel.offsetHeight, innerWidth, innerHeight)
      );
      panel.querySelector<HTMLElement>('[role=menuitem]:not(:disabled)')?.focus();
    });
  }

  protected choose(action: PdfMenuAction): void {
    const menu = this.state();
    this.close();
    if (menu) this.context.runMenuAction(action, menu);
  }

  /** Switches the recipient fields are added for; the menu stays open on the new choice. */
  protected pickRecipient(key: string): void {
    this.context.pickRecipient(key);
  }

  /** Gives the right-clicked field to another recipient; the menu closes. */
  protected moveTo(key: string): void {
    const field = this.state()?.field;
    this.close();
    if (field) this.context.moveToRecipient(field, key);
  }

  protected close(): void {
    this.context.menu.set(null);
  }

  private lastWidth = window.innerWidth;

  /** Phones resize the window as the address bar moves; only a new width closes the menu. */
  protected onResize(): void {
    if (window.innerWidth === this.lastWidth) return;
    this.lastWidth = window.innerWidth;
    this.close();
  }

  /** A press elsewhere, or the focus moving elsewhere (another menu opening, Tab), closes the menu. */
  protected onOutside(event: Event): void {
    if (this.state() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  protected onKey(event: KeyboardEvent): void {
    const buttons = [
      ...(this.panel()?.nativeElement.querySelectorAll<HTMLElement>(
        '[role^=menuitem]:not(:disabled)'
      ) ?? []),
    ];
    const index = buttons.indexOf(document.activeElement as HTMLElement);
    const focus = (next: number): void => {
      event.preventDefault();
      buttons[(next + buttons.length) % buttons.length]?.focus();
    };
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        return focus(index + 1);
      case 'ArrowUp':
      case 'ArrowLeft':
        return focus(index - 1);
      case 'Home':
        return focus(0);
      case 'End':
        return focus(buttons.length - 1);
      case 'Escape':
      case 'Tab':
        event.preventDefault();
        this.close();
    }
  }
}
