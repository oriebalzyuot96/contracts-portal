import { EmptyState } from '../../../shared/ui/empty-state/empty-state.component';
import { MentionsService } from '../../../core/services/mentions/mentions.service';
import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal } from '@angular/core';
import { CommentFilter, CommentSort } from '../../../core/enums/comment-filter.enum';
import { StepDirection } from '../../../core/enums/editor-action.enum';
import { SidePanel } from '../../../core/enums/side-panel.enum';
import { CommentView } from '../../../core/models/editor.models';
import { ThreadView } from '../../../core/models/comment-thread.models';
import { CommentLayoutService } from '../../../core/services/comment-layout/comment-layout.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ReviewService } from '../../../core/services/review/review.service';
import { mentions } from '../../../core/utils/mentions.util';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { Chip } from '../../../shared/ui/chip/chip.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { Switch } from '../../../shared/ui/switch/switch.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { CommentCard } from '../comment-card/comment-card.component';
import { COMMENT_FILTERS } from '../constants/editor.constants';

/**
 * Every comment of the document: filters (all, open, resolved, mine, mentioning me), a search in
 * the text, and order by place in the document or by time. Clicking a card goes to its text; the
 * card of the comment at the caret scrolls into view.
 */
@Component({
  selector: 'dc-wce-comments-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, EmptyState, Chip, CommentCard, Icon, IconButton, Segmented, Switch, TextField, TranslatePipe],
  templateUrl: './comments-panel.component.html',
  styleUrl: './comments-panel.component.scss',
})
export class CommentsPanel {
  protected readonly session = inject(EditorSessionService);
  protected readonly people = inject(MentionsService);
  protected readonly comments = inject(CommentLayoutService);
  protected readonly review = inject(ReviewService);
  private readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly Panel = SidePanel;
  protected readonly Step = StepDirection;
  protected readonly filters = COMMENT_FILTERS;
  protected readonly filter = signal(CommentFilter.All);
  protected readonly sort = signal(CommentSort.Position);
  protected readonly search = signal('');
  protected readonly sortOptions: SegmentOption<CommentSort>[] = [
    { value: CommentSort.Position, label: this.i18n.t('WORD_EDITOR_COMMENT_SORT_POSITION'), testId: 'comment-sort-position' },
    { value: CommentSort.Time, label: this.i18n.t('WORD_EDITOR_COMMENT_SORT_TIME'), testId: 'comment-sort-time' },
  ];

  protected readonly list = computed<ThreadView[]>(() => {
    const me = this.session.author();
    const q = this.search().trim().toLocaleLowerCase();
    const f = this.filter();
    const keep = (c: CommentView) =>
      (f === CommentFilter.All
        || (f === CommentFilter.Open && !c.done)
        || (f === CommentFilter.Resolved && c.done)
        || (f === CommentFilter.Mine && (c.author === me || c.replies.some((r) => r.author === me)))
        || (f === CommentFilter.Mentions && [c, ...c.replies].some((x) => mentions(x.text, me))))
      && (!q || [c, ...c.replies].some((x) => x.text.toLocaleLowerCase().includes(q) || x.author.toLocaleLowerCase().includes(q)));
    const all = this.session.comments().filter(keep);
    const order = this.order();
    const sorted = !order
      ? [...all].sort((a, b) => b.date.localeCompare(a.date) || +b.id - +a.id)
      : [...all].sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
    return sorted.map((c) => this.view(c));
  });
  /** Whether the active comment's card is in the list, so a search that keeps it there scrolls nothing. */
  private readonly activeShown = computed(() => {
    const id = this.session.activeComment();
    return !!id && this.list().some((c) => c.id === id);
  });

  constructor() {
    // The card of the comment at the caret (or chosen on the page) scrolls into the panel's view.
    afterRenderEffect(() => {
      const id = this.session.activeComment();
      this.activeShown();
      if (!id) return;
      this.host.nativeElement.querySelector(`[data-comment="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
    });
  }

  /** Comments in the order their text appears in the document; null while sorted by time. */
  private readonly order = computed(() => {
    this.session.comments();
    if (this.sort() !== CommentSort.Position) return null;
    const spans = this.session.editor?.commentSpans() ?? [];
    return new Map(spans.map((s, i) => [s.id, i]));
  });

  /**
   * One view per comment for as long as the session keeps that comment object (each change to the
   * comments makes new ones), so filtering and searching hand the cards the same thread.
   */
  private readonly views = new WeakMap<CommentView, ThreadView>();

  private view(c: CommentView): ThreadView {
    let v = this.views.get(c);
    if (!v) {
      v = {
        id: c.id, author: c.author, date: c.date, text: c.text, done: c.done, quote: c.quote, edited: !!c.edited,
        replies: c.replies.map((r) => ({ id: r.id, author: r.author, date: r.date, text: r.text, edited: !!r.edited })),
      };
      this.views.set(c, v);
    }
    return v;
  }

  protected setFilter(f: CommentFilter): void {
    this.filter.set(f);
  }

  protected open(id: string): void {
    if (this.session.activeComment() === id) return;
    this.comments.goTo(id);
  }
}
