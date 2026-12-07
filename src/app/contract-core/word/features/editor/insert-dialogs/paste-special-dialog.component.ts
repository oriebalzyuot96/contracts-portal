import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { ClipboardFormats, readClipboardFormats } from '../../../core/utils/clipboard-formats.util';
import { PasteMode } from '../../../engine/paste-html';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { PasteKind } from './enums/paste-kind.enum';
import { PasteChoice } from './models/paste-special-dialog.model';

const PREVIEW_CHARS = 300;

/**
 * Paste Special: lists what the clipboard holds (HTML, plain text, a picture) and pastes the chosen
 * format: with the source formatting, matching this document, as unformatted text, or as a picture.
 */
@Component({
  selector: 'dc-wce-paste-special-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, TranslatePipe],
  templateUrl: './paste-special-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class PasteSpecialDialog {
  readonly closed = output<void>();
  private readonly commands = inject(EditorCommandsService);
  private readonly session = inject(EditorSessionService);

  protected readonly loading = signal(true);
  protected readonly formats = signal<ClipboardFormats>({ html: null, text: null, image: null });
  protected readonly picked = signal<PasteKind | null>(null);
  protected readonly choices = computed<PasteChoice[]>(() => {
    const f = this.formats();
    const list: PasteChoice[] = [];
    if (f.html) {
      list.push({ kind: PasteKind.Keep, label: 'WORD_EDITOR_PASTE_KEEP_SOURCE' });
      list.push({ kind: PasteKind.Match, label: 'WORD_EDITOR_PASTE_MATCH' });
    }
    if (f.text) list.push({ kind: PasteKind.Text, label: 'WORD_EDITOR_PASTE_TEXT_ONLY' });
    if (f.image) list.push({ kind: PasteKind.Picture, label: 'WORD_EDITOR_PASTE_PICTURE' });
    return list;
  });
  protected readonly selected = computed(() => this.picked() ?? this.choices()[0]?.kind ?? null);
  protected readonly preview = computed(() => {
    const f = this.formats();
    const text = f.text ?? f.html?.replace(/<[^>]*>/g, ' ') ?? '';
    return text.replace(/\s+/g, ' ').trim().slice(0, PREVIEW_CHARS);
  });

  constructor() {
    void readClipboardFormats().then(formats => {
      this.formats.set(formats);
      this.loading.set(false);
    });
  }

  protected paste(): void {
    const kind = this.selected();
    const f = this.formats();
    if (!kind) return;
    if (kind === PasteKind.Picture && f.image)
      this.commands.openInsertPicture(new File([f.image], 'pasted-picture', { type: f.image.type }));
    else if (kind === PasteKind.Text) this.session.run(e => e.pasteText(f.text ?? ''));
    else if (f.html)
      this.session.run(e =>
        e.pasteHtml(f.html!, f.text ?? '', kind === PasteKind.Keep ? PasteMode.Keep : PasteMode.Match)
      );
    this.closed.emit();
  }
}
