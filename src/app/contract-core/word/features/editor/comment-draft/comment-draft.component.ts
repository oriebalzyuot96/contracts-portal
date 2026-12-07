import { afterNextRender, ChangeDetectionStrategy, Component, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { MentionsService } from '../../../core/services/mentions/mentions.service';
import { authorColor } from '../../../engine/author-color';
import { COMMENT_COUNTER_FROM, COMMENT_MAX_LENGTH } from '../../../shared/constants/balloons.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { Avatar } from '../../../shared/ui/avatar/avatar.component';
import { Button } from '../../../shared/ui/button/button.component';
import { MentionInput } from '../mention-input/mention-input.component';

/**
 * A new comment being written. It takes the keyboard when it opens and grows with its text;
 * Ctrl+Enter posts, Escape cancels (asking first when something was typed). Post stays off while
 * the text is empty, and a counter appears near the length limit.
 */
@Component({
  selector: 'dc-wce-comment-draft',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Avatar, Button, MentionInput, TranslatePipe],
  templateUrl: './comment-draft.component.html',
  styleUrl: './comment-draft.component.scss',
})
export class CommentDraft {
  readonly me = input('');
  readonly users = input<readonly string[]>([]);
  readonly posted = output<string>();
  readonly cancelled = output<void>();

  protected readonly mentions = inject(MentionsService);
  protected readonly text = signal('');
  /** Escape or Cancel with text typed asks before throwing it away. */
  protected readonly confirming = signal(false);
  protected readonly maxLength = COMMENT_MAX_LENGTH;
  protected readonly color = authorColor;
  protected readonly empty = computed(() => !this.text().trim());
  protected readonly showCounter = computed(() => this.text().length >= COMMENT_COUNTER_FROM);
  private readonly box = viewChild.required(MentionInput);

  constructor() {
    afterNextRender(() => this.box().focus());
  }

  protected post(): void {
    if (!this.empty()) this.posted.emit(this.text().trim());
  }

  protected cancel(): void {
    if (this.empty() || this.confirming()) this.cancelled.emit();
    else this.confirming.set(true);
  }

  protected keepEditing(): void {
    this.confirming.set(false);
    this.box().focus();
  }
}
