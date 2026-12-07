import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { WordFieldsBackendService } from '../../../core/services/word-fields-backend/word-fields-backend.service';
import type { WordFieldsPayload } from '../../../core/services/word-fields-backend/models/word-fields-backend.model';
import { Button } from '../../../shared/ui/button/button.component';

/** The template's field actions that go to the server: save the fields on the template, or use them for signing. */
@Component({
  selector: 'dc-wce-word-fields-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, TranslatePipe],
  templateUrl: './word-fields-actions.component.html',
  styleUrl: './word-fields-actions.component.scss',
})
export class WordFieldsActions {
  private readonly session = inject(EditorSessionService);
  protected readonly backend = inject(WordFieldsBackendService);
  protected readonly busy = signal(false);
  protected readonly count = computed(() => this.session.fields().length);

  protected save(): void {
    void this.send(p => this.backend.saveToTemplate(p));
  }

  protected sign(): void {
    void this.send(p => this.backend.useForSigning(p));
  }

  private async send(action: (p: WordFieldsPayload) => Promise<boolean>): Promise<void> {
    const doc = this.session.doc;
    if (!doc || this.busy()) return;
    this.busy.set(true);
    try {
      await action({ fields: [...doc.signatureFields], recipients: [...doc.signers] });
    } finally {
      this.busy.set(false);
    }
  }
}
