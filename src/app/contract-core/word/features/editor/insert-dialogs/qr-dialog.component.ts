import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { ObjectCommandsService } from '../../../core/services/object-commands/object-commands.service';
import { qrPng } from '../../../engine/qr-picture';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Textarea } from '../../../shared/ui/textarea/textarea.component';

/** Width and height a new QR code takes on the page, in pixels. */
const QR_SIDE_PX = 128;
const PREVIEW_SCALE = 3;

/** QR code: type or paste a text or an address; Insert puts the code in at the caret as a picture. */
@Component({
  selector: 'dc-wce-qr-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Textarea, TranslatePipe],
  templateUrl: './qr-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class QrDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly objects = inject(ObjectCommandsService);

  protected readonly text = signal((this.session.editor?.selectedText() ?? '').slice(0, 300));
  protected readonly picture = computed(() => {
    const value = this.text().trim();
    if (!value) return { src: '', error: false };
    try {
      const { bytes } = qrPng(value, PREVIEW_SCALE);
      return { src: URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/png' })), error: false };
    } catch {
      return { src: '', error: true };
    }
  });

  protected async apply(): Promise<void> {
    const value = this.text().trim();
    if (!value || this.picture().error) return;
    const { bytes } = qrPng(value);
    const done = await this.objects.insertImage(new Blob([bytes as BlobPart], { type: 'image/png' }), {
      name: 'qr-code.png',
      size: { w: QR_SIDE_PX, h: QR_SIDE_PX },
      alt: value,
    });
    if (done) this.closed.emit();
  }
}
