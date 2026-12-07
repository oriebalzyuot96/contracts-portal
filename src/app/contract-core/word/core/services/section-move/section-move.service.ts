import { inject, Injectable } from '@angular/core';
import { moveSection, neighbourTarget, sectionSpan } from '../../../engine/section-move';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';

/**
 * Moving whole clauses: a heading with everything under it, from the Navigation pane (drag, or
 * Alt+Shift+Up and Down on a heading). Numbering follows the new order, cross-references are
 * brought up to date, and the move is one undo step.
 */
@Injectable()
export class SectionMoveService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);

  /**
   * Moves the section of the heading at the caret past its neighbour; true when the key was used.
   * Quietly (for the keys) it leaves the caret alone outside a heading, so the key does its usual work.
   */
  moveAtCaret(dir: -1 | 1, quiet = false): boolean {
    const ed = this.session.editor;
    if (!ed || ed.story) return false;
    const body = ed.doc.body;
    const index = body.indexOf(ed.currentPara());
    if (index < 0 || body[index].type !== 'p' || ed.headingLevel(ed.currentPara()) === null) {
      if (quiet) return false;
      this.feedback.info('WORD_EDITOR_MSG_SECTION_NOT_HEADING');
      return true;
    }
    const target = neighbourTarget(body, index, dir, (p) => ed.headingLevel(p));
    if (target === null) {
      this.feedback.info('WORD_EDITOR_MSG_SECTION_EDGE');
      return true;
    }
    this.move(index, target);
    return true;
  }

  /** Whether heading `pid` starts a section that can be moved (a heading at the top level of the body). */
  movable(pid: number): boolean {
    const ed = this.session.editor;
    const b = ed?.doc.body.find((x) => x.type === 'p' && x.id === pid);
    return !!ed && b?.type === 'p' && ed.headingLevel(b) !== null;
  }

  /**
   * Moves the section of heading `pid` next to heading `targetPid`: before it, or after the whole
   * section `targetPid` starts. A drop on itself or inside its own section does nothing.
   */
  moveHeading(pid: number, targetPid: number, after = false): boolean {
    const ed = this.session.editor;
    if (!ed || pid === targetPid) return false;
    const body = ed.doc.body;
    const index = body.findIndex((b) => b.type === 'p' && b.id === pid);
    const target = body.findIndex((b) => b.type === 'p' && b.id === targetPid);
    if (index < 0 || target < 0) return false;
    const before = after ? sectionSpan(body, target, (p) => ed.headingLevel(p))?.[1] : target;
    return before === undefined ? false : this.move(index, before);
  }

  private move(index: number, before: number): boolean {
    const { editor: ed, view } = this.session;
    if (!ed || !view || this.session.refuseReadOnly() || this.session.untracked()) return false;
    const next = moveSection(ed.doc.body, index, before, (p) => ed.headingLevel(p));
    if (!next) return false;
    ed.group(() => {
      ed.replaceBody(next);
      ed.updateAllFields(view.pageOf);
    });
    this.session.syncFormat();
    this.session.focus();
    this.feedback.info('WORD_EDITOR_MSG_SECTION_MOVED');
    return true;
  }
}
