import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PdfImportMode } from '../../../core/enums/pdf-import.enum';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { PdfImportService } from '../../../core/services/pdf-import/pdf-import.service';
import { Button } from '../../../shared/ui/button/button.component';
import { ChoiceList } from '../../../shared/ui/choice-list/choice-list.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { FileButton } from '../../../shared/ui/file-button/file-button.component';

/** Import from PDF: pick the file, read what comes across, choose where it goes, then convert. */
@Component({
  selector: 'dc-wce-pdf-import-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, ChoiceList, Dialog, FileButton, TranslatePipe],
  templateUrl: './pdf-import-dialog.component.html',
  styleUrl: './pdf-import-dialog.component.scss',
})
export class PdfImportDialog {
  protected readonly importer = inject(PdfImportService);
  private readonly i18n = inject(I18nService);
  protected readonly Mode = PdfImportMode;
  protected readonly accept = '.pdf,application/pdf';
  protected readonly choices = [
    this.i18n.t('WORD_EDITOR_IMPORT_PDF_AT_CURSOR'),
    this.i18n.t('WORD_EDITOR_IMPORT_PDF_REPLACE'),
  ];
  protected readonly choice = computed(() =>
    this.importer.mode() === PdfImportMode.Replace ? this.choices[1] : this.choices[0]
  );

  protected pick(label: string): void {
    this.importer.setMode(label === this.choices[1] ? PdfImportMode.Replace : PdfImportMode.Cursor);
  }
}
