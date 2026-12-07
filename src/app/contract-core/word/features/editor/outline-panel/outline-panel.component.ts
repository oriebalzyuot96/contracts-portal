import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { SectionMoveService } from '../../../core/services/section-move/section-move.service';
import { TranslatePipe } from '@ngx-translate/core';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { scheduleAfter } from '../../../core/utils/schedule.util';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { navigatorItems, NavKind } from '../../../engine/navigator';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { NAV_KINDS } from './constants/outline-panel.constants';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { headingParents, navResults, NavTab, unfolded } from './nav-pane';

/** Deepest level indented; Word's outline goes to nine, contracts rarely past three. */
const MAX_INDENT = 4;

/**
 * Word's Navigation pane, in three tabs. Headings: the document's headings, indented by level, with
 * the one the caret is under marked; a click moves the caret there, a branch folds under its
 * heading, and a heading can be dragged, or moved with Alt+Shift+Up and Down, with its section.
 * Pages: a card per page. Results: the hits of a search, each with the text round it.
 */
@Component({
  selector: 'dc-wce-outline-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dropdown, EmptyState, Icon, IconButton, Segmented, TextField, TranslatePipe],
  templateUrl: './outline-panel.component.html',
  styleUrl: './outline-panel.component.scss',
})
export class OutlinePanel {
  protected readonly session = inject(EditorSessionService);
  protected readonly Panel = SidePanel;
  protected readonly Kind = NavKind;
  private readonly i18n = inject(I18nService);
  protected readonly Tab = NavTab;
  protected readonly tab = signal(NavTab.Headings);
  protected readonly tabOptions: SegmentOption<NavTab>[] = [
    { value: NavTab.Headings, label: this.i18n.t('WORD_EDITOR_NAV_TAB_HEADINGS'), testId: 'nav-tab-headings' },
    { value: NavTab.Pages, label: this.i18n.t('WORD_EDITOR_NAV_TAB_PAGES'), testId: 'nav-tab-pages' },
    { value: NavTab.Results, label: this.i18n.t('WORD_EDITOR_NAV_TAB_RESULTS'), testId: 'nav-tab-results' },
  ];
  private readonly pagesRail = viewChild<ElementRef<HTMLElement>>('pages');
  /** The Results tab's search text, and the hit last gone to. */
  protected readonly query = signal('');
  protected readonly hit = signal(-1);
  protected readonly results = computed(() => {
    this.session.stats();
    const q = this.query().trim();
    const story = this.session.editor?.story;
    const hits = q && !story ? (this.session.editor?.findAll(q) ?? []) : [];
    return { total: hits.length, list: navResults(hits) };
  });
  /** Headings whose branch is folded away. */
  protected readonly folded = signal<ReadonlySet<number>>(new Set());
  /** What the pane lists: the headings, or one kind of object. */
  protected readonly kind = signal(NavKind.Headings);
  protected readonly kindOptions: DropdownOption<NavKind>[] = NAV_KINDS.map(k => ({
    value: k.kind,
    label: this.i18n.t(k.label),
    testId: 'nav-kind-' + k.kind,
  }));
  protected readonly itemKey = computed(() => NAV_KINDS.find(k => k.kind === this.kind())!.item);
  protected readonly objects = computed(() => {
    this.session.stats();
    this.session.pageCount();
    const doc = this.session.doc;
    return doc && this.kind() !== NavKind.Headings ? navigatorItems(doc, this.kind()) : [];
  });
  private readonly sections = inject(SectionMoveService);
  protected readonly dragging = signal<number | null>(null);
  /** Where a dragged heading would land: before or after the section of this heading. */
  protected readonly dropAt = signal<{ pid: number; after: boolean } | null>(null);
  /** Rebuilt with the word count, a moment after typing stops, so long documents stay quick. */
  protected readonly headings = computed(() => {
    this.session.stats();
    this.session.pageCount();
    const ed = this.session.editor;
    if (!ed) return [];
    // Mirrors SectionMoveService.movable: a section moves when its heading is at the top level of the body.
    const movable = new Set<number>();
    for (const b of ed.doc.body)
      if (b.type === 'p' && ed.headingLevel(b) !== null) movable.add(b.id);
    const list = ed.headings();
    const parents = headingParents(list);
    return list.map(h => ({
      ...h,
      indent: Math.min(h.level, MAX_INDENT),
      movable: movable.has(h.pid),
      parent: parents.has(h.pid),
    }));
  });
  protected readonly shownHeadings = computed(() => unfolded(this.headings(), this.folded()));

  constructor() {
    // The Pages tab draws a card per page, and keeps the current page's card marked.
    let drawn: HTMLElement | null = null;
    const release = () => {
      if (drawn) this.session.view?.releaseThumbs(drawn);
      drawn = null;
    };
    inject(DestroyRef).onDestroy(release);
    effect(() => {
      const rail = this.pagesRail()?.nativeElement;
      this.session.pageCount();
      this.session.stats();
      const page = this.session.currentPage();
      const view = this.session.view;
      if (drawn && drawn !== rail) untracked(release);
      if (!rail || !view) return;
      drawn = rail;
      untracked(() => {
        view.renderThumbs(rail, n => this.i18n.t('WORD_EDITOR_PAGE_N', { n }));
        view.markThumb(rail, page);
      });
    });
  }

  protected toggleFold(pid: number): void {
    const next = new Set(this.folded());
    if (!next.delete(pid)) next.add(pid);
    this.folded.set(next);
  }

  /** Folds every branch, or opens them all. */
  protected foldAll(shut: boolean): void {
    this.folded.set(new Set(shut ? this.headings().filter(h => h.parent).map(h => h.pid) : []));
  }

  protected goHit(index: number): void {
    const r = this.results().list[index];
    const { editor, view } = this.session;
    if (!r || !editor || !view) return;
    if (editor.story) view.exitStory();
    this.hit.set(index);
    view.reveal(r.para, r.start, r.end);
  }
  /** The paragraph the caret is in, outside headers and footers; a move inside it changes nothing here. */
  private readonly caretPid = computed(() => {
    this.session.caretTick();
    const ed = this.session.editor;
    return ed && !ed.story ? ed.sel.focus.pid : null;
  });
  protected readonly current = computed(() => {
    const pid = this.caretPid();
    this.headings();
    const ed = this.session.editor;
    return ed && pid !== null ? ed.headingAt(pid) : null;
  });

  protected go(pid: number) {
    const { editor, view } = this.session;
    if (!editor || !view) return;
    if (editor.story) view.exitStory();
    view.revealAtTop(editor.para(pid));
  }

  protected canMove(pid: number): boolean {
    return this.session.canEdit() && this.sections.movable(pid);
  }

  protected onDragStart(e: DragEvent, pid: number) {
    if (!this.canMove(pid)) return e.preventDefault();
    this.dragging.set(pid);
    e.dataTransfer?.setData('text/plain', String(pid));
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }

  protected onDragOver(e: DragEvent, pid: number) {
    const from = this.dragging();
    if (from === null || from === pid) return;
    e.preventDefault();
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const after = e.clientY > box.top + box.height / 2;
    const at = this.dropAt();
    if (at?.pid !== pid || at.after !== after) this.dropAt.set({ pid, after });
  }

  protected onDrop(e: DragEvent) {
    e.preventDefault();
    const from = this.dragging();
    const at = this.dropAt();
    this.endDrag();
    if (from !== null && at) this.sections.moveHeading(from, at.pid, at.after);
  }

  protected endDrag() {
    this.dragging.set(null);
    this.dropAt.set(null);
  }

  /** Alt+Shift+Up or Down on a heading moves its section, as Word's Navigation pane does. */
  protected onKey(e: KeyboardEvent, pid: number) {
    if (!e.altKey || !e.shiftKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const { editor, view } = this.session;
    if (!editor || !view) return;
    editor.setSelection({ pid, off: 0 });
    this.sections.moveAtCaret(e.key === 'ArrowUp' ? -1 : 1);
    const target = e.currentTarget as HTMLElement;
    scheduleAfter(() => target.isConnected && target.focus(), 0);
  }
}
