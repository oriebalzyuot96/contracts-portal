import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslateModule } from '@ngx-translate/core';
import { type TextBox } from '../../models/text-edit-text-box.model';
import { FontMatchStatus } from '../../enums/text-font-match-status.enum';
import { PdfTextService } from '../../services/text/pdf-text.service';

const STATUS_KEYS: Readonly<Record<FontMatchStatus, string>> = {
  [FontMatchStatus.Original]: 'PDF_EDITOR_FONT_ORIGINAL',
  [FontMatchStatus.Matched]: 'PDF_EDITOR_FONT_MATCHED',
  [FontMatchStatus.Replaced]: 'PDF_EDITOR_FONT_REPLACED',
};

/**
 * What font an edited text box is written in: Original, Matched or Replaced, a "Covers original
 * text" tag when Apply can only hide the line it replaces, and, with `detail`, a warning with
 * a one-click fix when the font lacks letters of the text.
 */
@Component({
  selector: 'dc-pdf-font-match',
  imports: [TranslateModule, MatTooltipModule],
  templateUrl: './pdf-font-match.component.html',
  styleUrl: './pdf-font-match.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfFontMatchComponent {
  protected readonly text = inject(PdfTextService);
  readonly box = input.required<TextBox>();
  /** Also shows the missing letters and the button that switches to a font that has them. */
  readonly detail = input(false);

  protected readonly match = computed(() => this.text.fontMatchOf(this.box()));
  protected readonly covers = computed(() => this.text.coversOriginal(this.box()));
  protected readonly statusKey = computed(() => {
    const status = this.match()?.status;
    return status ? STATUS_KEYS[status] : null;
  });
  protected readonly hintKey = computed(() => {
    const key = this.statusKey();
    return key ? key + '_HINT' : null;
  });
  protected readonly warn = computed(() => !!this.match()?.missing.length);
  protected readonly letters = computed(() => this.match()?.missing.join(' ') ?? '');

  protected useCovering(): void {
    this.text.useCoveringFont(this.box().id);
  }
}
