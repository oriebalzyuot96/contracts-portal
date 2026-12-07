import { inject, Injectable } from '@angular/core';
import { applyImprovements, countImprovements, scanImprovements } from '../../../engine/improve/improve';
import { IMPROVE_DEFAULT_ON } from '../../../engine/improve/improve.constants';
import type { ImproveKind } from '../../../engine/improve/improve.enum';
import type { ImproveCounts, ImproveOptions } from '../../../engine/improve/improve.types';
import { InsertDialog } from '../../enums/editor-action.enum';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';

/**
 * Improve document: finds formatting that makes an uploaded contract hard to edit (fixed row
 * heights, odd line spacing, stacks of empty paragraphs, mixed fonts), and fixes what the dialog
 * ticks as one undo step. Not offered while changes are tracked, which could not record it.
 */
@Injectable()
export class ImproveService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);

  open(): void {
    const editor = this.session.editor;
    if (!editor || this.session.refuseReadOnly()) return;
    if (editor.isTracking) return this.feedback.info('WORD_EDITOR_MSG_NOT_TRACKABLE');
    this.session.insertDialog.set(InsertDialog.ImproveDocument);
  }

  /** What each fix would change now; null without a document. */
  counts(): ImproveCounts | null {
    return this.session.editor ? scanImprovements(this.session.editor) : null;
  }

  /** Applies the ticked fixes and says how many places changed. */
  apply(kinds: readonly ImproveKind[], options: ImproveOptions = {}): number {
    let count = 0;
    this.session.run(e => (count = applyImprovements(e, kinds, options)));
    if (count) this.feedback.success('WORD_EDITOR_IMPROVE_DONE', { count });
    else this.feedback.info('WORD_EDITOR_IMPROVE_NONE');
    return count;
  }

  /**
   * After a document opens: when it has problems the default fixes would solve, a notice offers the
   * dialog. Nothing is changed. Returns whether the notice was shown.
   */
  suggest(): boolean {
    const editor = this.session.editor;
    if (!editor || !this.session.canEdit() || editor.isTracking) return false;
    const count = countImprovements(editor, IMPROVE_DEFAULT_ON);
    if (!count) return false;
    this.feedback.info('WORD_EDITOR_IMPROVE_SUGGEST', { count }, {
      label: 'WORD_EDITOR_IMPROVE_SUGGEST_ACTION',
      run: () => this.open(),
      valid: () => this.session.editor === editor,
    });
    return true;
  }
}
