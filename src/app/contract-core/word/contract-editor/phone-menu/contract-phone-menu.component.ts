import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../shared/ui/button/button.component';
import { IconButton } from '../../shared/ui/icon-button/icon-button.component';
import { BottomSheet } from '../../shared/ui/bottom-sheet/bottom-sheet.component';
import { ThemeService } from '../../core/services/theme/theme.service';
import { EditorSessionService } from '../../core/services/editor-session/editor-session.service';
import { FileActionsService } from '../../core/services/file-actions/file-actions.service';
import { EditorFeaturesService } from '../../core/services/editor-features/editor-features.service';
import { AppearanceService } from '../../core/services/appearance/appearance.service';
import { PdfImportService } from '../../core/services/pdf-import/pdf-import.service';
import { PdfKind } from '../../core/enums/pdf-export.enum';
import { CONTRACT_EDITOR } from '../contract-editor.token';
import { WordOcrLoaderService } from '../../core/services/ocr/word-ocr-loader.service';
import { OcrSourceKind } from '../../core/enums/ocr-source.enum';

/**
 * The contract header's actions on phones, behind one button: download, PDF and PDF/A export,
 * PDF import, text from a picture, the display, design and theme switches, and the tour, listed in a
 * titled sheet.
 */
@Component({
  selector: 'dc-wce-contract-phone-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, Button, IconButton, BottomSheet],
  templateUrl: './contract-phone-menu.component.html',
  styleUrl: './contract-phone-menu.component.scss',
})
export class ContractPhoneMenu {
  protected readonly theme = inject(ThemeService);
  protected readonly session = inject(EditorSessionService);
  protected readonly files = inject(FileActionsService);
  protected readonly featureSet = inject(EditorFeaturesService);
  protected readonly appearance = inject(AppearanceService);
  protected readonly pdfImport = inject(PdfImportService);
  protected readonly host = inject(CONTRACT_EDITOR);
  protected readonly PdfKind = PdfKind;
  private readonly wordOcr = inject(WordOcrLoaderService);
  readonly open = signal(false);

  /** Each action closes the sheet first, so a dialog it opens comes up over the page. */
  protected download(): void {
    this.open.set(false);
    this.files.downloadCopy();
  }

  protected exportPdf(kind: PdfKind): void {
    this.open.set(false);
    this.files.requestPdf(kind);
  }

  protected importPdf(): void {
    this.open.set(false);
    this.pdfImport.request();
  }

  protected ocr(): void {
    this.open.set(false);
    void this.wordOcr.request(OcrSourceKind.Image);
  }

  protected guide(): void {
    this.open.set(false);
    this.host.guideOpen.set(true);
  }

  protected tour(): void {
    this.open.set(false);
    this.host.startTour();
  }

  protected showDisplay(): void {
    this.open.set(false);
    this.host.displayOpen.set(true);
  }
}
