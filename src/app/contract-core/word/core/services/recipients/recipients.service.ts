import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Recipient, sameSigners, signersFor } from '../../../engine/recipients';
import { EditorSessionService } from '../editor-session/editor-session.service';

/**
 * The recipients the host page passes in. While it passes any, they are the document's signers:
 * every field is assigned to one of them, coloured by them, and the editor does not add, rename or
 * remove recipients of its own.
 */
@Injectable()
export class RecipientsService {
  private readonly session = inject(EditorSessionService);
  readonly recipients = signal<readonly Recipient[]>([]);
  readonly hostOwned = computed(() => this.recipients().length > 0);

  constructor() {
    effect(() => {
      const view = this.session.viewRef();
      const list = this.recipients();
      if (view && list.length) untracked(() => this.apply());
    });
  }

  /** Makes the open document's signers match the host's recipients; true when they changed. */
  apply(): boolean {
    const { doc, view } = this.session;
    if (!doc || !view) return false;
    const next = signersFor(this.recipients(), doc.signers);
    if (!next.length || sameSigners(next, doc.signers)) return false;
    doc.signers = next;
    if (!next.some((s) => s.id === view.store.activeSigner)) view.store.activeSigner = next[0].id;
    view.refreshFields();
    this.session.refreshFields();
    return true;
  }
}
