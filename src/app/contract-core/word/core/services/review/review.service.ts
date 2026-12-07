import { inject, Injectable } from '@angular/core';
import { Revision } from '../../../engine/revisions';
import { StepDirection } from '../../enums/editor-action.enum';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { SoundService } from '../sound/sound.service';
import { Cue } from '../../enums/cue.enum';

/** Tracked changes (accept, reject, step through them) and changes to comments (answer, edit, resolve, delete). */
@Injectable()
export class ReviewService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly sound = inject(SoundService);

  resolve(r: Revision, accept: boolean) {
    if (!this.session.canResolve()) return this.feedback.info('WORD_EDITOR_MSG_RESOLVE_MODES');
    this.session.editor?.resolveRevision(r.key, accept);
    this.sound.play(accept ? Cue.Accept : Cue.Remove);
    this.session.focus();
  }

  resolveAll(accept: boolean) {
    if (!this.session.canResolve()) return this.feedback.info('WORD_EDITOR_MSG_RESOLVE_MODES');
    this.session.editor?.resolveAll(accept);
    this.sound.play(accept ? Cue.Accept : Cue.Remove);
    this.session.offerUndo(accept ? 'WORD_EDITOR_MSG_ACCEPTED_ALL' : 'WORD_EDITOR_MSG_REJECTED_ALL');
    this.session.focus();
  }

  goRevision(r: Revision) {
    if (r.para) this.session.view?.reveal(r.para, r.start, r.end);
  }

  /** Previous or next tracked change from the caret, wrapping around. */
  stepChange(dir: StepDirection) {
    const ed = this.session.editor;
    if (!ed || ed.story) return;
    const list = this.session.revisions().filter((r) => r.para);
    if (!list.length) return this.feedback.info('WORD_EDITOR_MSG_NO_CHANGES');
    const at = ed.sel.focus;
    const cmp = (r: Revision) => ed.compare({ pid: r.para!.id, off: r.start }, at);
    const next = dir === StepDirection.Forward
      ? list.find((r) => cmp(r) > 0) ?? list[0]
      : [...list].reverse().find((r) => cmp(r) < 0 && ed.compare({ pid: r.para!.id, off: r.end }, at) < 0) ?? list[list.length - 1];
    this.goRevision(next);
  }

  reply(id: string, text: string): boolean {
    const editor = this.session.editor;
    if (!text || !editor || !this.session.canComment()) return false;
    editor.author = this.session.author();
    editor.reply(id, text);
    return true;
  }

  editComment(id: string, text: string) {
    if (this.ownComment(id)) this.session.editor?.editComment(id, text);
  }

  resolveComment(id: string, done: boolean) {
    if (this.session.canComment()) this.session.editor?.resolveComment(id, done);
  }

  deleteComment(id: string) {
    if (!this.ownComment(id)) return;
    this.session.editor?.deleteComment(id);
    this.sound.play(Cue.Remove);
  }

  /** Deletes every comment and reply the current person wrote; says how many went. */
  deleteMyComments() {
    const doc = this.session.doc;
    const editor = this.session.editor;
    if (!doc || !editor || !this.session.canComment()) return;
    const mine = doc.comments.filter(c => c.author === this.session.author()).map(c => c.id);
    if (!editor.deleteComments(mine)) return this.feedback.info('WORD_EDITOR_COMMENTS_DELETED', { n: 0 });
    this.sound.play(Cue.Remove);
    this.session.offerUndo('WORD_EDITOR_COMMENTS_DELETED', { n: mine.length });
  }

  /** Only the author changes or deletes a comment, and only where comments may be written. */
  private ownComment(id: string): boolean {
    const c = this.session.doc?.comments.find((x) => x.id === id);
    if (!c || !this.session.canComment()) return false;
    if (c.author === this.session.author()) return true;
    this.feedback.info('WORD_EDITOR_MSG_COMMENT_NOT_YOURS');
    return false;
  }
}
