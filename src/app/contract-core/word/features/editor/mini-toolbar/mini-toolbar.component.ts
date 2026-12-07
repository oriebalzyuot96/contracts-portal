import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ListKind, TableAction } from '../../../core/enums/editor-action.enum';
import { ListGallery } from '../../../core/enums/styles.enum';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { FeedbackService } from '../../../core/services/feedback/feedback.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ListsService } from '../../../core/services/lists/lists.service';
import { StylesService } from '../../../core/services/styles/styles.service';
import { keepEditorFocus } from '../../../core/utils/focus.util';
import { Cancel, scheduleAfter } from '../../../core/utils/schedule.util';
import { followSelectionGestures } from '../../../engine/selection-gestures';
import { ColorButton } from '../../../shared/ui/color-button/color-button.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { SIZE_OPTIONS } from '../constants/editor.constants';
import { alignOptions, highlightOptions } from '../editor.options';
import { runSelectSimilar, selectMenuOptions } from '../select-similar';

/** Room kept between the bar and the pointer, and between the bar and the window edges, in CSS pixels. */
const POINTER_GAP = 14;
const EDGE_GAP = 8;
/** The bar fades as the pointer moves away from it and goes once it is this far, in CSS pixels. */
const FADE_FROM = 60;
const GONE_AT = 220;
/** After a Select pick the view scrolls the first of the selected parts into view; that scroll keeps the bar. */
const SELECT_SCROLL_MS = 400;

/**
 * Word's mini toolbar: the formatting most often wanted for a selection, floating beside the
 * pointer that made it, with the table tools added when the selection is in a table.
 */
@Component({
  selector: 'dc-wce-mini-toolbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ColorButton, Dropdown, IconButton, TranslatePipe],
  templateUrl: './mini-toolbar.component.html',
  styleUrl: './mini-toolbar.component.scss',
})
export class MiniToolbar {
  readonly session = inject(EditorSessionService);
  readonly commands = inject(EditorCommandsService);
  readonly lists = inject(ListsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);
  private readonly feedback = inject(FeedbackService);
  private readonly styles = inject(StylesService);
  /** Opens a draft comment on the selection; the shell owns the balloons. */
  readonly commentRequested = output<void>();

  private readonly bar = viewChild<ElementRef<HTMLElement>>('bar');
  /** Where the pointer made the selection, in client coordinates; null while the bar is away. */
  protected readonly at = signal<{ x: number; y: number } | null>(null);
  protected readonly fade = signal(1);
  /** The selection is in a table, and is a block of whole cells. */
  protected readonly inTable = signal(false);
  protected readonly cells = signal(false);
  /** How many parts are selected together by a Select pick; 0 for a single selection. */
  protected readonly selectedCount = signal(0);
  private selectScrollUntil = 0;

  protected readonly ListKind = ListKind;
  protected readonly Gallery = ListGallery;
  protected readonly TableAction = TableAction;
  protected readonly keepFocus = keepEditorFocus;
  protected readonly sizeOptions = SIZE_OPTIONS;
  protected readonly highlightOptions = highlightOptions(this.t);
  private readonly fmt = this.session.fmt;
  protected readonly caret = {
    font: computed(() => this.fmt().font),
    size: computed(() => this.fmt().size),
    bold: computed(() => this.fmt().bold),
    italic: computed(() => this.fmt().italic),
    underline: computed(() => this.fmt().underline),
    color: computed(() => this.fmt().color),
    highlight: computed(() => this.fmt().highlight),
    align: computed(() => this.fmt().align),
    bullet: computed(() => this.fmt().bullet),
    number: computed(() => this.fmt().number),
  };
  protected readonly alignOptions = computed(() => alignOptions(this.t, this.fmt().rtl));
  protected readonly bulletOptions = computed(() => this.lists.options(ListGallery.Bullet));
  protected readonly numberOptions = computed(() => this.lists.options(ListGallery.Number));
  protected readonly insertOptions = computed<DropdownOption[]>(() => [
    { value: TableAction.RowAbove, label: this.t('WORD_EDITOR_TABLE_ROW_ABOVE'), testId: 'mini-insert-row-above' },
    { value: TableAction.RowBelow, label: this.t('WORD_EDITOR_TABLE_ROW_BELOW'), testId: 'mini-insert-row-below' },
    { value: TableAction.ColBefore, label: this.t('WORD_EDITOR_TABLE_COL_BEFORE'), testId: 'mini-insert-col-before' },
    { value: TableAction.ColAfter, label: this.t('WORD_EDITOR_TABLE_COL_AFTER'), testId: 'mini-insert-col-after' },
  ]);
  protected readonly deleteOptions = computed<DropdownOption[]>(() => [
    { value: TableAction.RowDelete, label: this.t('WORD_EDITOR_TABLE_ROW_DELETE'), testId: 'mini-delete-row' },
    { value: TableAction.ColDelete, label: this.t('WORD_EDITOR_TABLE_COL_DELETE'), testId: 'mini-delete-col' },
    { value: TableAction.TableDelete, label: this.t('WORD_EDITOR_TABLE_DELETE'), testId: 'mini-delete-table' },
  ]);
  protected readonly borderOptions = computed<DropdownOption[]>(() => [
    { value: TableAction.Borders, label: this.t('WORD_EDITOR_TABLE_BORDERS'), testId: 'mini-borders-on' },
    { value: TableAction.NoBorders, label: this.t('WORD_EDITOR_TABLE_NO_BORDERS'), testId: 'mini-borders-off' },
  ]);
  protected readonly selectOptions = computed(() => selectMenuOptions(this.session, this.t, 'mini-'));
  private lastHighlight = 'yellow';

  constructor() {
    const host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
    const inBar = (e: Event) => e.target instanceof Node && host.contains(e.target);
    const onPages = (e: Event) => e.target instanceof Element && !!e.target.closest('.dx-pages');
    let pending: Cancel | null = null;
    const later = (run: () => void) => {
      pending?.();
      pending = scheduleAfter(() => {
        pending = null;
        run();
      }, 0);
    };
    const onUp = (e: PointerEvent) => {
      if (inBar(e) || !onPages(e) || e.button !== 0) return;
      // The editor settles the selection on this pointerup, and the table tools on the click after it.
      later(() => this.showAt(e.clientX, e.clientY));
    };
    const onMenu = (e: MouseEvent) => {
      if (onPages(e)) later(() => this.showAt(e.clientX, e.clientY, true));
    };
    const onMove = (e: PointerEvent) => {
      const el = this.bar()?.nativeElement;
      if (!this.at() || !el || e.buttons) return;
      // A list opened from the bar hangs outside its box but is part of it: it neither fades nor goes.
      if (inBar(e) || el.querySelector('[aria-expanded="true"]')) {
        this.fade.set(1);
        return;
      }
      const r = el.getBoundingClientRect();
      const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right);
      const dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
      const far = Math.hypot(dx, dy);
      if (far >= GONE_AT) this.hide();
      else this.fade.set(far <= FADE_FROM ? 1 : 1 - (far - FADE_FROM) / (GONE_AT - FADE_FROM));
    };
    const onKey = (e: KeyboardEvent) => {
      if (!inBar(e) && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) this.hide();
    };
    const onScroll = (e: Event) => {
      if (!inBar(e) && performance.now() > this.selectScrollUntil) this.hide();
    };
    const stop = followSelectionGestures({ up: onUp, menu: onMenu, move: onMove, key: onKey, scroll: onScroll });
    inject(DestroyRef).onDestroy(() => {
      stop();
      pending?.();
    });
    effect(() => {
      this.session.caretTick();
      const view = this.session.view;
      if (!view || view.editor.collapsed) return this.hide();
      this.inTable.set(!!view.editor.cellAt());
      this.cells.set(view.cellSelection);
      this.selectedCount.set(view.editor.targets?.length ?? 0);
    });
    effect(() => {
      const at = this.at();
      const el = this.bar()?.nativeElement;
      if (!at || !el) return;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const left = Math.min(Math.max(at.x - w / 2, EDGE_GAP), innerWidth - w - EDGE_GAP);
      const above = at.y - h - POINTER_GAP;
      const top = above >= EDGE_GAP ? above : Math.min(at.y + POINTER_GAP * 2, innerHeight - h - EDGE_GAP);
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
    });
  }

  private showAt(x: number, y: number, menu = false) {
    const view = this.session.view;
    if (!view || !this.session.canEdit() || view.editor.collapsed || view.selectedObject) {
      if (!menu) this.hide();
      return;
    }
    this.inTable.set(!!view.editor.cellAt());
    this.cells.set(view.cellSelection);
    this.fade.set(1);
    this.at.set({ x, y });
  }

  hide() {
    if (this.at()) this.at.set(null);
  }

  protected pickHighlight(colour: string) {
    if (colour) this.lastHighlight = colour;
    this.commands.highlight(colour || null);
  }

  protected toggleHighlight() {
    this.commands.highlight(this.caret.highlight() ? null : this.lastHighlight);
  }

  protected selectSimilar(kind: string) {
    this.selectScrollUntil = performance.now() + SELECT_SCROLL_MS;
    runSelectSimilar(this.session, this.feedback, this.styles, kind);
  }

  protected shade(hex: string) {
    this.commands.tableAction(`shade:${hex.replace('#', '').toUpperCase()}`);
  }
}
