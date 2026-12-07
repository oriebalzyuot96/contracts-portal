/** Following another person's caret in a shared document: the view jumps to the block their caret is in. */
import { signal } from '@angular/core';
import { type Block, type Paragraph, walkParagraphs } from '../../../engine/model';
import type { EditorView } from '../../../engine/view';
import type { CollabUser } from './models/collaboration.model';

export class CollabFollow {
  /** The person whose caret the view follows, or null. */
  readonly following = signal<string | null>(null);

  constructor(
    private readonly users: () => CollabUser[],
    private readonly reveal: (caret: string) => void
  ) {}

  /** Starts following the person and jumps to their block at once; a second call for the same person stops. */
  toggle(id: string): void {
    this.following.update(now => (now === id ? null : id));
    if (this.following()) this.jump(id);
  }

  stop(): void {
    this.following.set(null);
  }

  /** The room changed: follows the person's caret to its new block, or stops when they have left. */
  usersChanged(before: CollabUser[]): void {
    const id = this.following();
    if (!id) return;
    const now = this.users().find(u => u.id === id);
    if (!now) this.stop();
    else if (now.caret !== before.find(u => u.id === id)?.caret) this.jump(id);
  }

  private jump(id: string): void {
    const caret = this.users().find(u => u.id === id)?.caret;
    if (caret) this.reveal(caret);
  }
}

/** Scrolls the view to the top of the block with the key, without moving the caret. */
export function revealBlock(view: EditorView, body: Block[], keys: (string | null)[], caret: string): void {
  const n = keys.indexOf(caret);
  const first: Paragraph | undefined = n < 0 ? undefined : [...walkParagraphs([body[n]])][0];
  if (first) view.revealAtTop(first);
}
