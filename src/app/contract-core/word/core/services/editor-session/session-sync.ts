import { untracked } from '@angular/core';
import type { DocxDocument } from '../../../engine/document';
import { SignatureField } from '../../../engine/fields';
import { strongDirection } from '../../../engine/direction';
import { paragraphText } from '../../../engine/model';
import { Cue } from '../../enums/cue.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { ScheduleSlot } from '../../utils/schedule.util';
import { FeedbackService } from '../feedback/feedback.service';
import { I18nService } from '../i18n/i18n.service';
import {
  DERIVED_DELAY_MS,
  DERIVED_SYNC_BUDGET_MS,
  LARGE_DOC_PAGES,
  QUIET_FACTOR,
  STATS_DELAY_MS,
} from './constants/editor-session.constants';
import type { EditorSessionService } from './editor-session.service';
import { sameCommentViews } from './session-equality';
import { caretFormat, commentViews, publishObjectState, selectedObjectState, styleGallery } from './session-readers';

/**
 * Mirrors the engine into the session's signals for one editing session: the document, the
 * derived lists, the caret format and the signature fields. The session owns it and exposes its
 * methods as its own.
 */
export class SessionSync {
  private readonly statsSlot = new ScheduleSlot();
  private readonly derivedSlot = new ScheduleSlot();
  private derivedCostMs = 0;
  private statsCostMs = 0;
  /** The `doc.signatureFields` array last copied into `fields`; the field store replaces it on every change. */
  private fieldsSource: SignatureField[] | null = null;
  private signersSource: DocxDocument['signers'] | null = null;
  /** Comment ids in document order at the last derived sync, so a moved comment still refreshes `comments`. */
  private commentOrder = '';
  private languageKey = '';

  constructor(
    private readonly session: EditorSessionService,
    private readonly feedback: FeedbackService,
    private readonly i18n: I18nService
  ) {}

  dispose(): void {
    this.statsSlot.cancel();
    this.derivedSlot.cancel();
  }

  syncStyles(): void {
    const s = this.session;
    if (!s.doc) return;
    s.styleOptions.set(styleGallery(s.doc));
    s.defsTick.set(s.doc.defsVersion);
  }

  /**
   * Mirrors the document into signals. On every edit of a long document, the lists that walk the
   * whole body (placeholders, revisions, comments) are refreshed once typing pauses, not per key.
   */
  syncDocument(immediate: boolean): void {
    const s = this.session;
    const { doc, editor, view } = s;
    if (!doc || !editor || !view) return;
    s.pageCount.set(view.pageCount);
    s.story.set(editor.story);
    s.canUndo.set(editor.canUndo);
    s.canRedo.set(editor.canRedo);
    s.tracking.set(editor.isTracking);
    if (doc.signatureFields !== this.fieldsSource || doc.signers !== this.signersSource) {
      this.fieldsSource = doc.signatureFields;
      this.signersSource = doc.signers;
      s.fields.set([...doc.signatureFields]);
      s.fieldTick.update(n => n + 1);
    }
    if (doc.defsVersion !== s.defsTick()) this.syncStyles();
    s.dirty.set(editor.changes !== s.savedChanges);
    this.feedback.revalidate();
    this.statsSlot.after(
      () => {
        if (!s.editor) return;
        const start = performance.now();
        s.stats.set(s.editor.stats());
        this.statsCostMs = performance.now() - start;
      },
      Math.max(STATS_DELAY_MS, this.statsCostMs * QUIET_FACTOR)
    );
    const cheap =
      s.layingOut() === null &&
      view.pageCount < LARGE_DOC_PAGES &&
      this.derivedCostMs <= DERIVED_SYNC_BUDGET_MS;
    if (immediate || cheap) {
      this.derivedSlot.cancel();
      this.syncDerived();
      return;
    }
    this.derivedSlot.after(
      () => this.syncDerived(),
      Math.max(DERIVED_DELAY_MS, this.derivedCostMs * QUIET_FACTOR)
    );
    s.hooks.layout();
  }

  syncFormat(): void {
    const s = this.session;
    const { editor, doc } = s;
    if (!editor || !doc) return;
    const p = editor.currentPara();
    const a = doc.styles.para(p.pPr);
    s.fmt.set(caretFormat(editor, doc));
    s.caretTick.update(n => n + 1);
    const script = strongDirection(paragraphText(p)) ?? (a.bidi ? 'rtl' : 'ltr');
    const languageKey = `${script}|${!!a.bidi}`;
    if (languageKey !== this.languageKey) {
      this.languageKey = languageKey;
      s.language.set({
        name: this.i18n.t(script === 'rtl' ? 'WORD_EDITOR_LANG_ARABIC' : 'WORD_EDITOR_LANG_ENGLISH'),
        dir: this.i18n.t(a.bidi ? 'WORD_EDITOR_DIR_RTL' : 'WORD_EDITOR_DIR_LTR'),
      });
    }
    s.canUndo.set(editor.canUndo);
    s.canRedo.set(editor.canRedo);
    const gate = s.view?.gate;
    s.editHere.set(gate ? gate(...editor.ordered()) : null);
    publishObjectState(s, selectedObjectState(editor, s.view));
  }

  /** Takes the fields after a change; a field added or removed plays its cue, whatever placed or deleted it. */
  syncFields(list: SignatureField[]): void {
    const s = this.session;
    const before = s.fields().length;
    this.fieldsSource = list;
    s.fields.set([...list]);
    if (list.length !== before) s.sound.play(list.length > before ? Cue.Pop : Cue.Remove);
  }

  refreshFields(): void {
    this.session.fieldTick.update(n => n + 1);
    this.session.syncDocument();
  }

  private syncDerived(): void {
    const s = this.session;
    const { doc, editor } = s;
    if (!doc || !editor) return;
    const start = performance.now();
    if (this.listsWanted()) {
      s.template.set(editor.outline());
      s.revisions.set(editor.revisions());
    }
    if (!doc.comments.length) {
      if (this.commentOrder || untracked(s.comments).length) {
        this.commentOrder = '';
        s.comments.set([]);
      }
    } else {
      const quotes = editor.commentQuotes();
      const order = [...quotes.keys()].join('\n');
      const views = commentViews(doc, editor, quotes);
      if (order !== this.commentOrder || !sameCommentViews(untracked(s.comments), views)) {
        this.commentOrder = order;
        s.comments.set(views);
      }
    }
    if (s.activeComment() && !doc.comments.some(c => c.id === s.activeComment()))
      s.activeComment.set(null);
    this.derivedCostMs = performance.now() - start;
    s.hooks.layout();
  }

  /**
   * Outline and revision lists walk the whole body. A long document rebuilds them when that panel
   * is open, or once typing pauses on a short document; comment balloons still need their quotes.
   */
  private listsWanted(): boolean {
    const side = this.session.side();
    if (
      side === SidePanel.Outline ||
      side === SidePanel.Review ||
      side === SidePanel.Placeholders ||
      side === SidePanel.TemplateCheck
    )
      return true;
    return (this.session.view?.pageCount ?? 0) < LARGE_DOC_PAGES;
  }
}
