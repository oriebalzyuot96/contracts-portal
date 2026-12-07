import { EditorMode } from '../../enums/editor-mode.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { StorageKey } from '../../enums/storage-key.enum';
import { TranslationKey } from '../../i18n/translation-key';
import { TranslationParams } from '../i18n/types/i18n.types';
import { StorageService } from '../storage/storage.service';
import { FeedbackService } from '../feedback/feedback.service';
import { SpellCheckerService } from '../spell-checker/spell-checker.service';
import type { EditorSessionService } from './editor-session.service';
import { paintFormatAtSelection } from './session-readers';

/** Panels whose lists walk the whole body: opening one rebuilds those lists on a long document. */
const DERIVED_PANELS = new Set([
  SidePanel.Outline,
  SidePanel.Review,
  SidePanel.Placeholders,
  SidePanel.TemplateCheck,
]);

/**
 * The format painter and spelling for one editing session. The session owns it and exposes its
 * methods as its own.
 */
export class SessionTools {
  constructor(
    private readonly session: EditorSessionService,
    private readonly feedback: FeedbackService,
    private readonly spell: SpellCheckerService,
    private readonly storage: StorageService
  ) {}

  setShowResolved(on: boolean): void {
    const s = this.session;
    s.showResolved.set(on);
    if (s.doc) s.doc.showResolved = on;
    s.view?.relayout();
  }

  pickUser(name: string): void {
    const s = this.session;
    s.author.set(name);
    if (s.editor) s.editor.author = name;
    this.feedback.info('WORD_EDITOR_MSG_CURRENT_USER', { name });
  }

  addUser(name: string): void {
    const s = this.session;
    const v = name.trim();
    if (!v) return;
    if (!s.users().includes(v)) {
      s.users.update(list => [...list, v]);
      this.storage.writeJson(StorageKey.Users, s.users());
    }
    this.pickUser(v);
  }

  /** One click paints once; a double click keeps it on until Escape or another click. */
  togglePainter(sticky: boolean): void {
    const s = this.session;
    if (!s.editor || s.refuseReadOnly()) return;
    if (s.painter() && !sticky) {
      s.painter.set(null);
      return;
    }
    s.painter.set({ fmt: s.editor.formatAt(), sticky });
    this.feedback.info(sticky ? 'WORD_EDITOR_MSG_PAINTER_STICKY' : 'WORD_EDITOR_MSG_PAINTER_ONCE');
  }

  paintSelection(): void {
    const s = this.session;
    const p = s.painter();
    const ed = s.editor;
    if (!p || !ed || !s.canEdit()) return;
    if (!paintFormatAtSelection(ed, p.fmt)) return;
    if (!p.sticky) s.painter.set(null);
    s.syncFormat();
  }

  /**
   * A notice for something just deleted, with an Undo that steps the editor's history back one
   * step, so Ctrl+Z and Ctrl+Y stay in line. It applies only while nothing else changed since.
   */
  offerUndo(key: TranslationKey, params?: TranslationParams): void {
    const s = this.session;
    const editor = s.editor;
    if (!editor) return;
    const stamp = editor.changes;
    const valid = () => s.editor === editor && editor.changes === stamp && editor.canUndo;
    this.feedback.info(key, params, {
      label: 'WORD_EDITOR_UNDO',
      valid,
      run: () => {
        editor.undo();
        this.feedback.info('WORD_EDITOR_MSG_RESTORED');
        s.focus();
      },
    });
  }

  panelAllowed(panel: SidePanel): boolean {
    const features = this.session.features;
    if (panel === SidePanel.Signatures) return features.signatures();
    if (panel === SidePanel.Placeholders) return features.placeholders();
    if (panel === SidePanel.Review) return features.review();
    if (panel === SidePanel.Versions) return features.versions();
    return true;
  }

  /** The control that had the focus when the side panel opened, which gets it back when the panel closes. */
  private panelOpener: HTMLElement | null = null;

  private returnFocusToOpener(): void {
    const opener = this.panelOpener;
    this.panelOpener = null;
    if (opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
  }

  toggleSide(panel: SidePanel): void {
    const s = this.session;
    if (!this.panelAllowed(panel)) return;
    const wasClosed = s.side() === null;
    if (wasClosed && document.activeElement instanceof HTMLElement) {
      this.panelOpener = document.activeElement;
    }
    s.side.update(v => (v === panel ? null : panel));
    if (s.side() === null) this.returnFocusToOpener();
    s.view?.setFieldMode(s.side() === SidePanel.Signatures && s.mode() === EditorMode.Edit);
    // The page area changed width.
    s.hooks.resize();
    if (s.side() === panel && DERIVED_PANELS.has(panel)) s.syncDocument(true);
  }

  async toggleSpell(): Promise<void> {
    const s = this.session;
    const on = !s.spellOn();
    s.spellOn.set(on);
    if (on) {
      await this.spell.load();
      if (!s.spellOn()) return;
      s.view?.setSpell(w => this.spell.check(w));
      this.feedback.info('WORD_EDITOR_MSG_SPELL_ON');
    } else s.view?.setSpell(null);
    s.focus();
  }
}
