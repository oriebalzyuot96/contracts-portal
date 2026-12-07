import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { FeedbackService } from '../../../core/services/feedback/feedback.service';
import type { StyleLoadResult } from '../../../engine/style-load';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { FileButton } from '../../../shared/ui/file-button/file-button.component';

const ACCEPT = '.docx,.docm,.dotx,.dotm';

/** Load styles from another Word file or template into this document, keeping or replacing styles of the same name. */
@Component({
  selector: 'dc-wce-style-load-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dialog, FileButton, TranslatePipe],
  templateUrl: './style-load-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class StyleLoadDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);

  protected readonly accept = ACCEPT;
  protected readonly replace = signal(false);
  protected readonly result = signal<StyleLoadResult | null>(null);

  protected async choose(file: File): Promise<void> {
    const editor = this.session.editor;
    if (!editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    try {
      const [{ DocxDocument }, { loadStyles }] = await Promise.all([import('../../../engine/document'), import('../../../engine/style-load')]);
      const other = await DocxDocument.open(new Uint8Array(await file.arrayBuffer()));
      this.session.run(e => this.result.set(loadStyles(e, other, this.replace())));
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_STYLE_FILE');
    }
  }
}
