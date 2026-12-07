import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PasteMode } from '../../../engine/paste-html';
import { PasteOptionsService } from '../../../core/services/paste-options/paste-options.service';
import { Icon } from '../../../shared/ui/icon/icon.component';

/** The small Paste Options chip under the caret after formatted text is pasted. */
@Component({
  selector: 'dc-wce-paste-options-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, TranslatePipe],
  templateUrl: './paste-options-chip.component.html',
  styleUrl: './paste-options-chip.component.scss',
})
export class PasteOptionsChip {
  protected readonly paste = inject(PasteOptionsService);
  protected readonly modes = [
    { mode: PasteMode.Keep, label: 'WORD_EDITOR_PASTE_KEEP_SOURCE', testId: 'paste-keep' },
    { mode: PasteMode.Match, label: 'WORD_EDITOR_PASTE_MATCH', testId: 'paste-match' },
    { mode: PasteMode.Text, label: 'WORD_EDITOR_PASTE_TEXT_ONLY', testId: 'paste-text' },
  ] as const;

  protected onKey(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    this.paste.dismiss();
  }
}
