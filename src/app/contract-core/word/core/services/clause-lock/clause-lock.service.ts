import { inject, Injectable, signal } from '@angular/core';
import { LockedSpan, LockIndex, lockBlocks, lockTargets, touchesLockedText, unlockBlocks } from '../../../engine/clause-lock';
import { Pos, Wrap } from '../../../engine/model';
import { EDITING_MODES } from '../../enums/editor-mode.enum';
import { ScheduleSlot } from '../../utils/schedule.util';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { I18nService } from '../i18n/i18n.service';
import { ROLE_PROVIDER } from '../roles/role-provider.token';

/** Word's groups (w:edGrp) that own a template; only they may unlock its clauses. */
const OWNER_GROUP = /^(owners?|administrators?)$/i;

/**
 * Locked clauses: the selected paragraphs become a locked content control whose wording no one can
 * change while its placeholders stay fillable. Unlocking is for the template's owner: with a host
 * role provider that reports groups that means the owners or administrators group; without groups it
 * asks to confirm.
 */
@Injectable()
export class ClauseLockService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  private readonly roles = inject(ROLE_PROVIDER, { optional: true });
  private readonly paintSlot = new ScheduleSlot();
  private readonly index = new LockIndex();
  /** The last repaint shaded some clauses, so one with none to shade must clear them. */
  private painted = false;
  /** The locked clause waiting for the person to confirm its unlocking. */
  readonly unlockAsk = signal<Wrap | null>(null);

  spans(): LockedSpan[] {
    const ed = this.session.editor;
    if (!ed) return [];
    return this.index.spans(ed);
  }

  /**
   * For the protection gate: false when the change would touch locked wording; with locked clauses
   * in the document, whether the mode edits elsewhere (so delete keys next to a clause are checked);
   * null when the document has none.
   */
  gate(a: Pos, b: Pos): boolean | null {
    const ed = this.session.editor;
    if (!ed || ed.story) return null;
    const spans = this.spans();
    if (!spans.length) return null;
    if (touchesLockedText(ed, spans, a, b, this.session.placeholderSyntax())) return false;
    return EDITING_MODES.includes(this.session.mode());
  }

  /** The locked clause around the caret, if any. */
  clauseAtCaret(): Wrap | null {
    const ed = this.session.editor;
    if (!ed || ed.story) return null;
    const at = ed.sel.focus;
    return this.spans().find((s) => ed.compare(s.from, at) <= 0 && ed.compare(at, s.to) <= 0)?.wrap ?? null;
  }

  canUnlock(): boolean {
    const groups = this.roles?.groups() ?? [];
    return !groups.length || groups.some((g) => OWNER_GROUP.test(g));
  }

  lockSelection(): boolean {
    const ed = this.session.editor;
    if (!ed) return false;
    if (ed.story) {
      this.feedback.info('WORD_EDITOR_MSG_CLAUSE_BODY_ONLY');
      return false;
    }
    if (this.session.refuseReadOnly()) return false;
    const [a, b] = ed.ordered();
    const blocks = lockTargets(ed.doc.body, a, b);
    if (!blocks) {
      this.feedback.info('WORD_EDITOR_MSG_CLAUSE_CANNOT_LOCK');
      return false;
    }
    ed.group(() => lockBlocks(blocks, this.i18n.t('WORD_EDITOR_CLAUSE_LOCKED_TITLE')));
    this.session.syncFormat();
    this.repaint();
    this.feedback.info('WORD_EDITOR_MSG_CLAUSE_LOCKED');
    return true;
  }

  /** Asks to unlock the clause at the caret, or says why it cannot. */
  requestUnlock(): boolean {
    const wrap = this.clauseAtCaret();
    if (!wrap) {
      this.feedback.info('WORD_EDITOR_MSG_CLAUSE_NOT_LOCKED');
      return false;
    }
    if (!this.canUnlock()) {
      this.feedback.info('WORD_EDITOR_MSG_CLAUSE_OWNER_ONLY');
      return false;
    }
    this.unlockAsk.set(wrap);
    return true;
  }

  confirmUnlock(): void {
    const wrap = this.unlockAsk();
    const ed = this.session.editor;
    this.unlockAsk.set(null);
    if (!wrap || !ed || !this.canUnlock()) return;
    ed.group(() => unlockBlocks(ed.doc.body, wrap));
    this.session.syncFormat();
    this.repaint();
    this.feedback.info('WORD_EDITOR_MSG_CLAUSE_UNLOCKED');
    this.session.focus();
  }

  cancelUnlock(): void {
    this.unlockAsk.set(null);
    this.session.focus();
  }

  /** Shades locked clauses and puts a lock badge at the start of each. */
  repaint(): void {
    this.paintSlot.frame(() => {
      const view = this.session.view;
      if (!view) return;
      const spans = this.spans();
      if (!spans.length && !this.painted) return;
      this.painted = spans.length > 0;
      view.highlight(spans, 'dx-locked');
      const seen = new Set<Wrap>();
      const firsts = spans.filter((s) => !seen.has(s.wrap) && seen.add(s.wrap));
      const firstChar = (s: LockedSpan) => ({ pid: s.from.pid, off: s.to.pid === s.from.pid ? Math.min(s.from.off + 1, s.to.off) : s.from.off + 1 });
      view.highlight(firsts.map((s) => ({ from: s.from, to: firstChar(s) })), 'dx-locked-badge');
    });
  }
}
