import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TextDirection } from '../../../core/enums/text-direction.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { SectionMoveService } from '../../../core/services/section-move/section-move.service';
import { scheduleAfter } from '../../../core/utils/schedule.util';
import {
  moveBlock,
  OUTLINE_ALL,
  OUTLINE_DEEPEST,
  OutlineRow,
  outlineRows,
  setOutlineLevel,
  shiftOutlineLevel,
  shownRows,
} from '../../../engine/outline';
import { Button } from '../../../shared/ui/button/button.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';

/** Rows drawn at first and added by each "Show more", so a very long document opens at once. */
const PAGE_OF_ROWS = 400;
/** Outline level value of body text in the level menu. */
const BODY_TEXT = -1;

/**
 * Word's Outline view: the body as an outline by heading level, over the pages. Show Level hides
 * the deeper levels, a heading folds what is under it, and the selected paragraph is promoted,
 * demoted or moved with what is under it. Every change is one undo step; the text itself is typed
 * in the page views.
 */
@Component({
  selector: 'dc-wce-outline-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dropdown, EmptyState, Icon, IconButton, TranslatePipe],
  templateUrl: './outline-view.component.html',
  styleUrl: './outline-view.component.scss',
})
export class OutlineView {
  protected readonly session = inject(EditorSessionService);
  private readonly sections = inject(SectionMoveService);
  private readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly All = OUTLINE_ALL;
  protected readonly rtl = this.i18n.dir === TextDirection.Rtl;
  /** How many heading levels show; OUTLINE_ALL adds the body text. */
  protected readonly upTo = signal(OUTLINE_ALL);
  protected readonly collapsed = signal<ReadonlySet<number>>(new Set());
  protected readonly firstLine = signal(false);
  protected readonly limit = signal(PAGE_OF_ROWS);
  private readonly changed = signal(0);

  protected readonly showOptions: DropdownOption<number>[] = [
    ...this.levels().map(n => ({
      value: n + 1,
      label: this.i18n.t('WORD_EDITOR_OUTLINE_LEVEL_N', { n: n + 1 }),
      testId: `outline-show-${n + 1}`,
    })),
    { value: OUTLINE_ALL, label: this.i18n.t('WORD_EDITOR_OUTLINE_ALL_LEVELS'), testId: 'outline-show-all' },
  ];
  protected readonly levelOptions: DropdownOption<number>[] = [
    ...this.levels().map(n => ({
      value: n,
      label: this.i18n.t('WORD_EDITOR_OUTLINE_LEVEL_N', { n: n + 1 }),
      testId: `outline-level-${n + 1}`,
    })),
    { value: BODY_TEXT, label: this.i18n.t('WORD_EDITOR_OUTLINE_BODY_TEXT'), testId: 'outline-level-body' },
  ];

  private readonly all = computed(() => {
    this.changed();
    this.session.docTick();
    this.session.caretTick();
    const ed = this.session.editor;
    return ed ? outlineRows(ed) : [];
  });
  protected readonly shown = computed(() => shownRows(this.all(), this.upTo(), this.collapsed()));
  protected readonly rows = computed(() => this.shown().slice(0, this.limit()));
  protected readonly more = computed(() => this.shown().length - this.rows().length);
  /** The selected row: the body block the caret is in. */
  protected readonly selected = signal<number | null>(this.caretRow());
  protected readonly current = computed(
    () => this.all().find(r => r.pid === this.selected()) ?? null
  );
  protected readonly level = computed(() => this.current()?.level ?? BODY_TEXT);

  private levels(): number[] {
    return Array.from({ length: OUTLINE_DEEPEST + 1 }, (_, i) => i);
  }

  /** The row holding the caret: its top-level paragraph, or the table it is in. */
  private caretRow(): number | null {
    const ed = this.session.editor;
    if (!ed || ed.story) return null;
    const rows = outlineRows(ed);
    const pid = ed.sel.focus.pid;
    const own = rows.find(r => r.pid === pid);
    if (own) return own.pid;
    const cell = ed.cellAt();
    const table = cell ? ed.doc.body.indexOf(cell.table) : -1;
    return rows.find(r => r.index === table)?.pid ?? rows[0]?.pid ?? null;
  }

  protected select(row: OutlineRow): void {
    this.selected.set(row.pid);
    this.session.editor?.setSelection({ pid: row.pid, off: 0 });
  }

  protected toggle(row: OutlineRow, open?: boolean): void {
    if (!row.parent) return;
    const next = new Set(this.collapsed());
    if (open ?? next.has(row.pid)) next.delete(row.pid);
    else next.add(row.pid);
    this.collapsed.set(next);
  }

  protected fold(open: boolean): void {
    const row = this.current();
    if (row) this.toggle(row, open);
  }

  protected showLevel(upTo: number): void {
    this.upTo.set(upTo);
    this.collapsed.set(new Set());
    this.limit.set(PAGE_OF_ROWS);
  }

  protected shift(by: -1 | 1): void {
    const pid = this.selected();
    if (pid !== null) this.edit(e => shiftOutlineLevel(e, pid, by));
  }

  protected setLevel(level: number): void {
    const pid = this.selected();
    if (pid !== null) this.edit(e => setOutlineLevel(e, pid, level === BODY_TEXT ? null : level));
  }

  /** A heading moves with everything under it past its neighbour; body text moves past one block. */
  protected move(dir: -1 | 1): void {
    const row = this.current();
    const ed = this.session.editor;
    if (!row || !ed) return;
    if (row.level !== null) {
      ed.setSelection({ pid: row.pid, off: 0 });
      this.sections.moveAtCaret(dir);
      this.changed.update(n => n + 1);
      this.refocus();
    } else this.edit(e => moveBlock(e, row.index, dir));
  }

  private edit(change: (e: NonNullable<EditorSessionService['editor']>) => boolean): void {
    this.session.run(e => void change(e));
    this.changed.update(n => n + 1);
    this.refocus();
  }

  /** The selected row keeps the keyboard after the list is drawn again. */
  private refocus(): void {
    scheduleAfter(
      () => this.host.nativeElement.querySelector<HTMLElement>('[aria-selected="true"]')?.focus(),
      0
    );
  }

  protected close(): void {
    const { editor, view } = this.session;
    const pid = this.selected();
    this.session.viewing.toggleOutline(false);
    const para = editor && pid !== null ? editor.para(pid) : null;
    if (para && view) view.revealAtTop(para);
  }

  protected onKey(e: KeyboardEvent, row: OutlineRow): void {
    const key = e.key;
    const forward = this.rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = this.rtl ? 'ArrowRight' : 'ArrowLeft';
    let used = true;
    if (e.altKey && e.shiftKey && (key === 'ArrowUp' || key === 'ArrowDown'))
      this.move(key === 'ArrowUp' ? -1 : 1);
    else if (e.altKey && e.shiftKey && (key === forward || key === back))
      this.shift(key === forward ? 1 : -1);
    else if (key === 'Tab') this.shift(e.shiftKey ? -1 : 1);
    else if (key === 'ArrowDown' || key === 'ArrowUp') this.step(row, key === 'ArrowDown' ? 1 : -1);
    else if (key === forward) this.toggle(row, true);
    else if (key === back) this.toggle(row, false);
    else if (key === 'Enter') this.close();
    else used = false;
    if (used) e.preventDefault();
  }

  private step(row: OutlineRow, dir: -1 | 1): void {
    const rows = this.rows();
    const next = rows[rows.findIndex(r => r.pid === row.pid) + dir];
    if (!next) return;
    this.select(next);
    this.refocus();
  }
}
