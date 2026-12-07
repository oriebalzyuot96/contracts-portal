import { inject, Injectable } from '@angular/core';
import type { ObjectRef } from '../../../engine/editor';
import { FONTWORK_STYLES, FontworkLook } from '../../../engine/fontwork';
import { Cue } from '../../enums/cue.enum';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { I18nService } from '../i18n/i18n.service';
import { SoundService } from '../sound/sound.service';

/** A new Fontwork shape's size in pixels, and how far below the top of the page it goes. */
const NEW_W = 420;
const NEW_H = 140;
const NEW_TOP = 96;

/**
 * Insert Fontwork (Word's WordArt): a gallery of bent, painted text placed as a floating shape.
 * Its text and look are changed through the same dialog, each change one undo step.
 */
@Injectable()
export class FontworkService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly sound = inject(SoundService);
  private readonly i18n = inject(I18nService);

  openInsert(): void {
    if (!this.canChange()) return;
    const selected = this.session.editor?.selectedText().trim() ?? '';
    this.session.fontworkDialog.set({
      text: selected.slice(0, 200) || this.i18n.t('WORD_EDITOR_FONTWORK_SAMPLE'),
      look: FONTWORK_STYLES[0],
      ref: null,
    });
  }

  openEdit(ref: ObjectRef | null): void {
    const fw = ref && this.session.editor?.objectInfo(ref)?.shape?.fontwork;
    if (!ref || !fw || !this.canChange()) return;
    const { text, ...look } = fw;
    this.session.fontworkDialog.set({ text, look, ref });
  }

  /** Inserts the Fontwork in the middle of the current page, or changes `ref`, as one undo step. */
  async apply(text: string, look: FontworkLook, ref: ObjectRef | null): Promise<boolean> {
    const { editor, view } = this.session;
    if (!editor || !view || !text.trim() || !this.canChange()) return false;
    try {
      if (ref) {
        if (!(await editor.setFontwork(ref, text, look))) return false;
        view.selectObject(ref);
      } else {
        const pageW = (view.pageSizePt(view.currentPage()).width * 4) / 3;
        const lines = text.split('\n').filter(l => l.trim()).length || 1;
        const h = Math.round(NEW_H * Math.min(2.5, 0.7 + lines * 0.3));
        const added = await editor.insertFontwork(text, look, Math.max(0, (pageW - NEW_W) / 2), NEW_TOP, NEW_W, h);
        view.selectObject(added);
        this.sound.play(Cue.Pop);
      }
      view.focus();
      return true;
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_FONTWORK');
      return false;
    }
  }

  private canChange(): boolean {
    return !this.session.refuseReadOnly() && !this.session.untracked();
  }
}
