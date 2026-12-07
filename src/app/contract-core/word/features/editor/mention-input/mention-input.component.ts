import { ChangeDetectionStrategy, Component, computed, input, output, signal, viewChild } from '@angular/core';
import { MentionQuery } from '../../../core/models/comment-thread.models';
import { mentionMatches, mentionQuery } from '../../../core/utils/mentions.util';
import { TranslatePipe } from '@ngx-translate/core';
import { Avatar } from '../../../shared/ui/avatar/avatar.component';
import { Button } from '../../../shared/ui/button/button.component';
import { Textarea } from '../../../shared/ui/textarea/textarea.component';
import { authorColor } from '../../../engine/author-color';

/** Most people listed under the box while an @name is typed. */
const MAX_SUGGESTIONS = 5;
let nextId = 0;

/**
 * Comment text box with @mentions: typing @ lists people from the user picker; arrows move,
 * Enter or Tab inserts "@name ". Ctrl+Enter (or Enter, for one-line replies) submits; Escape
 * reports so the owner can cancel.
 */
@Component({
  selector: 'dc-wce-mention-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Avatar, Button, Textarea, TranslatePipe],
  templateUrl: './mention-input.component.html',
  styleUrl: './mention-input.component.scss',
})
export class MentionInput {
  readonly value = input('');
  readonly label = input.required<string>();
  readonly placeholder = input('');
  readonly testId = input<string | null>(null);
  readonly users = input<readonly string[]>([]);
  readonly maxLength = input<number | null>(null);
  readonly rows = input(2);
  /** Enter alone submits (replies); otherwise Enter is a new line and Ctrl+Enter submits. */
  readonly enterSubmits = input(false);
  readonly valueChange = output<string>();
  readonly submitted = output<void>();
  readonly escaped = output<void>();

  protected readonly listId = `mentions-${nextId++}`;
  protected readonly query = signal<MentionQuery | null>(null);
  protected readonly index = signal(0);
  protected readonly suggestions = computed(() => {
    const q = this.query();
    // A name typed out in full needs no list.
    if (!q || this.users().includes(q.query)) return [];
    return mentionMatches(this.users(), q.query).slice(0, MAX_SUGGESTIONS);
  });
  protected readonly color = authorColor;
  private readonly area = viewChild.required(Textarea);

  focus(): void {
    this.area().focus();
  }

  protected onInput(text: string): void {
    this.valueChange.emit(text);
    this.query.set(mentionQuery(text, this.area().caret()));
    this.index.set(0);
  }

  protected onKey(e: KeyboardEvent): void {
    const list = this.suggestions();
    if (list.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        this.index.update((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        this.pick(list[this.index()]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.query.set(null);
        return;
      }
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || (this.enterSubmits() && !e.shiftKey))) {
      e.preventDefault();
      this.submitted.emit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.escaped.emit();
    }
  }

  /** Replaces the typed "@na" with "@name " and keeps typing after it. */
  protected pick(name: string): void {
    const q = this.query();
    if (!q) return;
    const text = this.value();
    const caret = q.start + 1 + q.query.length;
    const insert = `@${name} `;
    this.area().replace(text.slice(0, q.start) + insert + text.slice(caret), q.start + insert.length);
    this.query.set(null);
    this.area().focus();
  }
}
