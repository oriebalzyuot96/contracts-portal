import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { authorColor } from '../../../engine/author-color';
import { CommentEdit, CommentResolve, ThreadReply, ThreadView } from '../../../core/models/comment-thread.models';
import { ClockService } from '../../../core/services/clock/clock.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { formatDateTime, formatRelative } from '../../../core/utils/date.util';
import { wordDateTime } from '../../../engine/word-date';
import { COLLAPSE_REPLIES_AFTER, COMMENT_MAX_LENGTH } from '../../../shared/constants/balloons.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { Avatar } from '../../../shared/ui/avatar/avatar.component';
import { Button } from '../../../shared/ui/button/button.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { CommentText } from '../comment-text/comment-text.component';
import { MentionInput } from '../mention-input/mention-input.component';

/**
 * One comment thread, as on a Word balloon: author colour, relative time (exact on hover), an
 * "edited" mark, mentions as chips, replies (long threads collapsed) and a reply box while focused.
 * Everyone who may comment can reply and resolve; only the author edits or deletes their comment.
 */
@Component({
  selector: 'dc-wce-comment-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Avatar, Button, CommentText, IconButton, MentionInput, NgTemplateOutlet, TranslatePipe],
  host: { class: 'wce-comment-card', '[class.wce-pin-reply]': 'pinReply()', '[class.wce-active]': 'active()' },
  templateUrl: './comment-card.component.html',
  styleUrl: './comment-card.component.scss',
})
export class CommentCard {
  readonly thread = input.required<ThreadView>();
  readonly active = input(false);
  readonly canComment = input(true);
  /** The current person: their own comments get edit and delete. */
  readonly me = input('');
  readonly users = input<readonly string[]>([]);
  readonly showQuote = input(false);
  /** In the phone sheet the reply box stays at the bottom, above the keyboard. */
  readonly pinReply = input(false);
  readonly focused = output<string>();
  readonly edited = output<CommentEdit>();
  readonly replied = output<CommentEdit>();
  readonly resolved = output<CommentResolve>();
  readonly removed = output<string>();

  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);
  protected readonly color = authorColor;
  protected readonly maxLength = COMMENT_MAX_LENGTH;
  /** Id of the comment or reply being edited, its text, and the reply being typed. */
  protected readonly editing = signal<string | null>(null);
  protected readonly editText = signal('');
  protected readonly replyText = signal('');
  protected readonly expanded = signal(false);
  protected readonly names = computed(() => [...this.users(), this.thread().author, ...this.thread().replies.map((r) => r.author)]);
  protected readonly hiddenReplies = computed(() => {
    const n = this.thread().replies.length;
    return !this.expanded() && n > COLLAPSE_REPLIES_AFTER ? n - 1 : 0;
  });
  protected readonly shownReplies = computed(() => this.thread().replies.slice(this.hiddenReplies()));

  /** The times shown, formatted once: the relative ones again on each clock tick, the exact ones per thread. */
  private readonly dates = computed(() => {
    const t = this.thread();
    return [...new Set([t.date, ...t.replies.map((r) => r.date)])];
  });
  private readonly agoTexts = computed(() => {
    const now = this.clock.now();
    const locale = this.i18n.dateLocale;
    return new Map(this.dates().map((d) => [d, formatRelative(wordDateTime(d), now, locale)]));
  });
  private readonly exactTexts = computed(() => {
    const locale = this.i18n.dateLocale;
    return new Map(this.dates().map((d) => [d, formatDateTime(wordDateTime(d), locale)]));
  });

  protected ago(date: string): string {
    return this.agoTexts().get(date) ?? formatRelative(wordDateTime(date), this.clock.now(), this.i18n.dateLocale);
  }

  protected exact(date: string): string {
    return this.exactTexts().get(date) ?? formatDateTime(wordDateTime(date), this.i18n.dateLocale);
  }

  protected mine(c: ThreadReply): boolean {
    return this.canComment() && !!this.me() && c.author === this.me();
  }

  protected startEdit(c: ThreadReply): void {
    this.editing.set(c.id);
    this.editText.set(c.text);
    this.focused.emit(this.thread().id);
  }

  protected save(): void {
    const id = this.editing();
    const text = this.editText().trim();
    if (id && text) this.edited.emit({ id, text });
    this.editing.set(null);
  }

  protected expand(e: Event): void {
    e.stopPropagation();
    this.expanded.set(true);
  }

  protected reply(): void {
    const text = this.replyText().trim();
    if (!text) return;
    this.replied.emit({ id: this.thread().id, text });
    this.replyText.set('');
  }
}
