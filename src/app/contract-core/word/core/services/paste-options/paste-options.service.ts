import { computed, inject, Injectable, signal } from '@angular/core';
import type { Editor } from '../../../engine/editor';
import { PasteMode } from '../../../engine/paste-html';
import type { EditorView } from '../../../engine/view';
import { EditorSessionService } from '../editor-session/editor-session.service';
import type { PasteOffer } from './models/paste-options.model';

/**
 * Word's Paste Options after pasting formatted text: keep the source formatting, match the
 * document (the default), or text only. A choice takes the paste back and pastes it again, so the
 * paste stays one undo step; the offer lasts until the next change.
 */
@Injectable()
export class PasteOptionsService {
  private readonly session = inject(EditorSessionService);
  private readonly offer = signal<PasteOffer | null>(null);
  readonly current = computed(() => {
    this.session.caretTick();
    const o = this.offer();
    return o && this.session.editor?.changes === o.changes ? o : null;
  });

  attach(editor: Editor, view: EditorView): void {
    this.offer.set(null);
    editor.onPasted = p => {
      const at = view.caretPoint();
      this.offer.set({ ...p, x: at?.x ?? 0, y: at?.y ?? 0 });
    };
  }

  choose(mode: PasteMode): void {
    const o = this.current();
    const ed = this.session.editor;
    if (!o || !ed) return this.dismiss();
    if (mode === o.mode) return this.session.focus();
    ed.undoSilently();
    ed.pasteHtml(o.html, o.plain, mode);
    this.session.syncFormat();
    this.session.focus();
  }

  dismiss(): void {
    this.offer.set(null);
  }
}
