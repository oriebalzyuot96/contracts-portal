import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PdfKind, PdfPages, PdfPaper } from '../../../core/enums/pdf-export.enum';
import { FileActionsService } from '../../../core/services/file-actions/file-actions.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { Button } from '../../../shared/ui/button/button.component';
import { parsePageRange } from '../../../engine/pdf-text-export/page-range';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { TextFieldType } from '../../../core/enums/text-field-type.enum';
import { ImageQuality, PdfComments } from '../../../engine/pdf-text-export/pdf-text-export.enum';
import { WatermarkTone } from '../../../core/services/file-actions/enums/watermark-tone.enum';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';

/** The PDF export's choices: the paper the pages print on, and for PDF/A what the format holds. */
@Component({
  selector: 'dc-wce-pdf-export-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dialog, Segmented, TextField, TranslatePipe],
  templateUrl: './pdf-export-dialog.component.html',
  styleUrl: './pdf-export-dialog.component.scss',
})
export class PdfExportDialog {
  readonly kind = input.required<PdfKind>();
  readonly closed = output<void>();
  protected readonly files = inject(FileActionsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);
  private readonly session = inject(EditorSessionService);
  protected readonly Kind = PdfKind;
  protected readonly pageTotal = this.session.pageCount();
  protected readonly rangeValid = computed(
    () => parsePageRange(this.files.pdfRange(), this.pageTotal) !== null
  );

  protected readonly choices = this.files.pdfChoices;
  protected readonly Password = TextFieldType.Password;

  constructor() {
    this.files.pdfRange.set('');
    this.choices.reset();
  }

  protected readonly commentOptions: SegmentOption<PdfComments>[] = [
    { value: PdfComments.None, label: this.t('WORD_EDITOR_PDF_COMMENTS_NONE'), testId: 'pdf-comments-none' },
    { value: PdfComments.Annotations, label: this.t('WORD_EDITOR_PDF_COMMENTS_NOTES'), testId: 'pdf-comments-notes' },
    { value: PdfComments.Margin, label: this.t('WORD_EDITOR_PDF_COMMENTS_MARGIN'), testId: 'pdf-comments-margin' },
  ];
  protected readonly qualityOptions: SegmentOption<ImageQuality>[] = [
    { value: ImageQuality.High, label: this.t('WORD_EDITOR_PDF_QUALITY_HIGH'), testId: 'pdf-quality-high' },
    { value: ImageQuality.Standard, label: this.t('WORD_EDITOR_PDF_QUALITY_STANDARD'), testId: 'pdf-quality-standard' },
    { value: ImageQuality.Small, label: this.t('WORD_EDITOR_PDF_QUALITY_SMALL'), testId: 'pdf-quality-small' },
  ];
  protected readonly toneOptions: SegmentOption<WatermarkTone>[] = [
    { value: WatermarkTone.Grey, label: this.t('WORD_EDITOR_PDF_WATERMARK_GREY'), testId: 'pdf-watermark-grey' },
    { value: WatermarkTone.Red, label: this.t('WORD_EDITOR_PDF_WATERMARK_RED'), testId: 'pdf-watermark-red' },
    { value: WatermarkTone.Blue, label: this.t('WORD_EDITOR_PDF_WATERMARK_BLUE'), testId: 'pdf-watermark-blue' },
  ];
  protected readonly pageOptions: SegmentOption<PdfPages>[] = [
    { value: PdfPages.Text, label: this.t('WORD_EDITOR_PDF_PAGES_TEXT'), testId: 'pdf-pages-text' },
    {
      value: PdfPages.Pictures,
      label: this.t('WORD_EDITOR_PDF_PAGES_PICTURES'),
      testId: 'pdf-pages-pictures',
    },
  ];
  protected readonly paperOptions: SegmentOption<PdfPaper>[] = [
    {
      value: PdfPaper.White,
      label: this.t('WORD_EDITOR_PDF_PAPER_WHITE'),
      testId: 'pdf-paper-white',
    },
    {
      value: PdfPaper.PageColor,
      label: this.t('WORD_EDITOR_PDF_PAPER_PAGE_COLOR'),
      testId: 'pdf-paper-page',
    },
  ];

  protected exportNow(): void {
    const kind = this.kind();
    this.closed.emit();
    void (kind === PdfKind.Archive ? this.files.exportPdfA() : this.files.exportPdf());
  }
}
