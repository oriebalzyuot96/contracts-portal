import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { mentionSegments } from '../../../core/utils/mentions.util';

/** Comment text with "@name" mentions of known people shown as chips. */
@Component({
  selector: 'dc-wce-comment-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './comment-text.component.html',
  styleUrl: './comment-text.component.scss',
})
export class CommentText {
  readonly text = input.required<string>();
  readonly names = input<readonly string[]>([]);
  protected readonly segments = computed(() => mentionSegments(this.text(), this.names()));
}
