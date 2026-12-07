import { inject, Injectable } from '@angular/core';
import { ViewMode } from '../../../engine/view.enum';
import { MODE_TIPS } from '../../../features/editor/constants/editor.constants';
import { Cue } from '../../enums/cue.enum';
import {
  COMMENTING_MODES,
  EditorMode,
  FIELD_MODES,
  TRACKED_MODES,
} from '../../enums/editor-mode.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { CommentLayoutService } from '../comment-layout/comment-layout.service';
import { EditorFeaturesService } from '../editor-features/editor-features.service';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { ProtectionService } from '../protection/protection.service';

/** Switching the editor's mode: what each mode turns on in the engine and the panels it closes. */
@Injectable()
export class ShellModeService {
  private readonly session = inject(EditorSessionService);
  private readonly features = inject(EditorFeaturesService);
  private readonly protect = inject(ProtectionService);
  private readonly comments = inject(CommentLayoutService);
  private readonly feedback = inject(FeedbackService);

  /** Sign and Check work on signature fields; with that feature off the editor stays out of them. */
  allowed(mode: EditorMode): boolean {
    return this.features.signatures() || !FIELD_MODES.includes(mode);
  }

  /** Switches to `mode`; `quiet` skips the protection check, the sound, the tip and the focus. */
  set(mode: EditorMode, quiet = false): void {
    if (this.session.locked()) mode = EditorMode.View;
    else if (!this.allowed(mode)) mode = EditorMode.Edit;
    if (!quiet && this.protect.refuseMode(mode)) return;
    const s = this.session;
    s.mode.set(mode);
    if (s.editor) {
      s.editor.forceTracking = TRACKED_MODES.includes(mode);
      s.editor.author = s.author();
    }
    if (mode !== EditorMode.Edit) s.view?.setFieldMode(false);
    s.view?.setMode(s.reading() ? ViewMode.View : mode);
    if (
      (mode !== EditorMode.Edit && s.side() === SidePanel.Signatures) ||
      FIELD_MODES.includes(mode)
    )
      s.side.set(null);
    if (!COMMENTING_MODES.includes(mode)) this.comments.clearDraft();
    s.painter.set(null);
    s.fieldTick.update(n => n + 1);
    s.syncDocument();
    if (quiet) return;
    s.sound.play(Cue.Switch);
    const tip = MODE_TIPS[mode];
    if (tip) this.feedback.info(tip, { name: s.author() });
    s.focus();
  }
}
