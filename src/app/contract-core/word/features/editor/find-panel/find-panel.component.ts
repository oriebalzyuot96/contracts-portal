import { FIND_PREFILL_MAX } from '../../../core/constants/find.constants';
import { ScheduleSlot } from '../../../core/utils/schedule.util';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  afterNextRender,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import { StepDirection } from '../../../core/enums/editor-action.enum';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { FeedbackService } from '../../../core/services/feedback/feedback.service';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { FindFormat, formatActive } from '../../../engine/find-format';
import { Switch } from '../../../shared/ui/switch/switch.component';
import {
  FindOptions,
  FindPatternError,
  queryProblem,
  replacementFor,
} from '../../../engine/find-text';
import { cachedParagraphText, paragraphText } from '../../../engine/model';
import { showBlock } from '../../../engine/view-block';
import type { Hit } from './types/find-panel.types';
import type { ResultRow } from './models/find-panel.model';

/** How many results the list shows; the counter and stepping still cover every hit. */
const MAX_RESULTS = 200;
/** Characters of context shown on each side of a hit. */
const CONTEXT = 28;

/** Find in the document text, step through the hits, and replace one or all. */
const LARGE_DOCUMENT_PAGES = 10;
const SEARCH_DELAY_MS = 200;

@Component({
  selector: 'dc-wce-find-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dropdown, EmptyState, Icon, IconButton, Switch, TextField, TranslatePipe],
  templateUrl: './find-panel.component.html',
  styleUrl: './find-panel.component.scss',
})
export class FindPanel {
  protected readonly session = inject(EditorSessionService);
  private readonly searchSlot = new ScheduleSlot();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly feedback = inject(FeedbackService);
  protected readonly Panel = SidePanel;
  protected readonly Step = StepDirection;
  protected readonly matchCase = signal(false);
  protected readonly wholeWord = signal(false);
  protected readonly ignoreDiacritics = signal(true);
  protected readonly regex = signal(false);
  private readonly i18n = inject(I18nService);
  /** Find by format: the choices that restrict the search to text in a format. */
  protected readonly byFormat = signal(false);
  protected readonly format = signal<FindFormat>({});
  protected readonly styleChoices = computed<DropdownOption<string>[]>(() => [
    { value: '', label: this.i18n.t('WORD_EDITOR_FIND_FORMAT_ANY_STYLE') },
    ...(this.session.styleOptions() as DropdownOption<string>[]),
  ]);
  protected readonly formatSwitches = [
    ['bold', 'WORD_EDITOR_FIND_FORMAT_BOLD'],
    ['italic', 'WORD_EDITOR_FIND_FORMAT_ITALIC'],
    ['underline', 'WORD_EDITOR_FIND_FORMAT_UNDERLINE'],
    ['strike', 'WORD_EDITOR_FIND_FORMAT_STRIKE'],
    ['highlight', 'WORD_EDITOR_FIND_FORMAT_HIGHLIGHT'],
  ] as const;
  /** A regex query that is not valid, or could freeze the page (FindPatternError), so it is not searched. */
  private readonly problem = computed(() => queryProblem(this.session.findQuery(), this.options()));
  protected readonly badPattern = computed(() => !!this.problem());
  /** The hint under the regex switch: how to write a pattern, or why this one is not searched. */
  protected readonly patternHint = computed(() => {
    const problem = this.problem();
    if (problem === FindPatternError.TooSlow) return 'WORD_EDITOR_FIND_REGEX_SLOW';
    return problem ? 'WORD_EDITOR_FIND_REGEX_BAD' : 'WORD_EDITOR_FIND_REGEX_HINT';
  });
  private readonly hitList = signal<Hit[]>([]);
  protected readonly count = computed(() => this.hitList().length);
  protected readonly index = signal(-1);
  /** Text typed in the replace box. */
  protected readonly replacement = signal('');
  protected readonly maxResults = MAX_RESULTS;
  protected readonly results = computed<ResultRow[]>(() =>
    this.hitList()
      .slice(0, MAX_RESULTS)
      .map((h, index) => row(h, index))
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.searchSlot.cancel());
    if (!this.session.findQuery()) {
      const picked = this.session.editor?.selectedText?.() ?? '';
      if (picked && picked.length <= FIND_PREFILL_MAX && !/[\r\n]/.test(picked))
        this.session.findQuery.set(picked);
    }
    this.refresh();
    this.searched = this.session.findQuery();
    // Find is asked for by a key: the box takes the focus, also when the panel was already open.
    effect(() => {
      this.session.findFocus();
      untracked(() => afterNextRender(() => this.focusQuery(), { injector: this.injector }));
    });
    // A query set from outside the box (a voice «ابحث عن…») finds at once while the panel is open.
    effect(() => {
      const q = this.session.findQuery();
      untracked(() => {
        if (q === this.searched) return;
        this.searched = q;
        this.index.set(-1);
        this.refresh();
      });
    });
  }

  private focusQuery() {
    const box = this.host.nativeElement.querySelector<HTMLInputElement>('[data-testid="find-text"]');
    box?.focus();
    box?.select();
  }

  /** The query the hits were last found for. */
  private searched = '';

  private options(): FindOptions {
    return {
      matchCase: this.matchCase(),
      wholeWord: this.wholeWord(),
      ignoreDiacritics: this.ignoreDiacritics(),
      regex: this.regex(),
      ...(this.byFormat() && formatActive(this.format()) ? { format: this.format() } : {}),
    };
  }

  /** Whether a format restricts the search, so that an empty query still finds text. */
  protected readonly formatOn = computed(() => this.byFormat() && formatActive(this.format()));

  protected setFormat(change: Partial<FindFormat>) {
    this.format.update(f => ({ ...f, ...change }));
    this.index.set(-1);
    this.refresh();
  }

  protected setFlag(key: 'bold' | 'italic' | 'underline' | 'strike' | 'highlight', on: boolean) {
    this.setFormat({ [key]: on });
  }

  protected toggleByFormat(on: boolean) {
    this.byFormat.set(on);
    this.index.set(-1);
    this.refresh();
  }

  /** Finds again with the current query and options; the current hit is forgotten. */
  private refresh(): Hit[] {
    const q = this.session.findQuery();
    const editor = this.session.editor;
    const options = this.options();
    const key = `${editor?.changes}|${editor?.story}|${q}|${JSON.stringify(options)}`;
    if (editor && key === this.foundKey && editor === this.foundIn) return this.hitList();
    const hits = q || this.formatOn() ? (editor?.findAll(q, options) ?? []) : [];
    this.foundKey = key;
    this.foundIn = editor;
    this.hitList.set(hits);
    return hits;
  }

  /** What the hit list was last found for: the editor, its edit count, the story, query and options. */
  private foundKey = '';
  private foundIn: unknown = null;

  protected setQuery(query: string) {
    this.searched = query;
    this.session.findQuery.set(query);
    this.index.set(-1);
    if (this.session.pageCount() > LARGE_DOCUMENT_PAGES)
      this.searchSlot.after(() => this.refresh(), SEARCH_DELAY_MS);
    else this.refresh();
  }

  protected setOption(
    option: 'matchCase' | 'wholeWord' | 'ignoreDiacritics' | 'regex',
    on: boolean
  ) {
    this[option].set(on);
    this.index.set(-1);
    this.refresh();
  }

  /** Enter steps to the next hit and Shift+Enter to the previous one, as in Word. */
  protected onFindKey(e: KeyboardEvent) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    this.move(e.shiftKey ? StepDirection.Back : StepDirection.Forward);
  }

  protected move(step: StepDirection) {
    const hits = this.refresh();
    if (!hits.length) return;
    // Before any hit is current, stepping back starts from the last hit.
    const from = this.index() < 0 && step < 0 ? hits.length : this.index();
    this.goTo((from + step + hits.length) % hits.length);
  }

  /** Selects every hit as a block selection, so one typing, deletion or format change covers them all. */
  protected selectAll() {
    const view = this.session.view;
    if (!view) return;
    const hits = this.refresh();
    showBlock(view, hits.map(h => ({ from: { pid: h.para.id, off: h.start }, to: { pid: h.para.id, off: h.end } })));
  }

  protected goTo(i: number) {
    const h = this.hitList()[i];
    if (!h) return;
    this.index.set(i);
    this.session.view?.reveal(h.para, h.start, h.end);
  }

  protected replaceCurrent() {
    const editor = this.session.editor;
    if (!editor || this.session.refuseReadOnly()) return;
    const h = this.refresh()[this.index()];
    if (!h) return this.move(StepDirection.Forward);
    const matched = paragraphText(h.para).slice(h.start, h.end);
    editor.replaceOne(
      h.para,
      h.start,
      h.end,
      replacementFor(matched, this.session.findQuery(), this.replacement(), this.options())
    );
    this.index.update(i => i - 1);
    this.move(StepDirection.Forward);
  }

  /** WPS-style clean-up; tracked changes can't record it, so it waits until tracking is off. */
  protected tidy(kind: 'emptyParagraphs' | 'spaces' | 'trailing') {
    const editor = this.session.editor;
    if (!editor || this.session.refuseReadOnly()) return;
    if (editor.isTracking) return this.feedback.info('WORD_EDITOR_MSG_NOT_TRACKABLE');
    let n = 0;
    this.session.run(e => (n = e.tidy(kind)));
    this.feedback.info(n ? 'WORD_EDITOR_MSG_TIDIED' : 'WORD_EDITOR_MSG_TIDY_NOTHING', { n });
    this.refresh();
  }

  protected replaceAll() {
    if (this.session.refuseReadOnly()) return;
    const n =
      this.session.editor?.replaceAll(
        this.session.findQuery(),
        this.replacement(),
        this.options()
      ) ?? 0;
    this.feedback.info('WORD_EDITOR_MSG_REPLACED', { n });
    this.index.set(-1);
    this.foundKey = '';
    this.hitList.set([]);
  }
}

function row(h: Hit, index: number): ResultRow {
  const text = cachedParagraphText(h.para);
  const from = Math.max(0, h.start - CONTEXT);
  const to = Math.min(text.length, h.end + CONTEXT);
  return {
    index,
    before: (from > 0 ? '…' : '') + text.slice(from, h.start),
    match: text.slice(h.start, h.end),
    after: text.slice(h.end, to) + (to < text.length ? '…' : ''),
  };
}
