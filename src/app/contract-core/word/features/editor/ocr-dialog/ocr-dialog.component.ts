import { OCR_FIELD_KEYS } from '../../../core/constants/ocr-field-keys.constants';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { OcrDigitStyle } from '../../../../ocr/enums/ocr-digit-style.enum';
import { OcrLanguage } from '../../../../ocr/enums/ocr-language.enum';
import { OcrRegionKind } from '../../../../ocr/enums/ocr-region-kind.enum';
import type { OcrRegion } from '../../../../ocr/models/ocr-region.model';
import { regionSummary } from '../../../../ocr/utils/ocr-region-choices.util';
import { OcrImportMode } from '../../../core/enums/ocr-import-mode.enum';
import { OcrSourceKind } from '../../../core/enums/ocr-source.enum';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { FeedbackService } from '../../../core/services/feedback/feedback.service';
import { WordOcrLoaderService } from '../../../core/services/ocr/word-ocr-loader.service';
import { clipboardPicture, readableTransferFile, transferPictures } from '../../../core/utils/ocr-transfer-file.util';
import { ocrProgressPercent } from '../../../core/utils/ocr-progress-percent.util';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { ChoiceList } from '../../../shared/ui/choice-list/choice-list.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { FileButton } from '../../../shared/ui/file-button/file-button.component';
import { Textarea } from '../../../shared/ui/textarea/textarea.component';
import { OcrRegionOverlay } from './ocr-region-overlay/ocr-region-overlay.component';
import { OcrWordReview } from './ocr-word-review/ocr-word-review.component';
import { OcrCrop } from './ocr-crop/ocr-crop.component';

/**
 * Insert text from a picture, a picture file or a scanned PDF: choose what to read and in which
 * language, watch the progress, check the text (editable, with the doubtful words listed), copy it
 * or put it into the document. While the dialog is open a picture or PDF can also be dropped on it,
 * pasted with the keyboard wherever the focus is, pasted from the context menu of the paste box, or
 * read from the clipboard with the paste button.
 */
@Component({
  selector: 'dc-wce-ocr-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, ChoiceList, Dialog, FileButton, OcrCrop, OcrRegionOverlay, OcrWordReview, Textarea, TranslatePipe],
  templateUrl: './ocr-dialog.component.html',
  styleUrl: './ocr-dialog.component.scss',
  host: {
    '(document:paste)': 'onPaste($event)',
    '(dragenter)': 'onDragOver($event)',
    '(dragover)': 'onDragOver($event)',
    '(dragleave)': 'onDragLeave($event)',
    '(drop)': 'onDrop($event)',
  },
})
export class OcrDialog {
  protected readonly ocr = inject(WordOcrLoaderService).loaded();
  private readonly i18n = inject(I18nService);
  private readonly feedback = inject(FeedbackService);
  /** True while a file is dragged over the dialog. */
  protected readonly dragging = signal(false);
  /** A small preview of the chosen picture file, as an object URL that is freed when the file changes. */
  protected readonly thumbnail = signal<string | null>(null);

  constructor() {
    effect(onCleanup => {
      const file = this.ocr.file();
      if (!file || !file.type.startsWith('image/')) {
        this.thumbnail.set(null);
        return;
      }
      const url = URL.createObjectURL(file);
      this.thumbnail.set(url);
      onCleanup(() => URL.revokeObjectURL(url));
    });
  }
  protected readonly Source = OcrSourceKind;
  protected readonly pdfAccept = '.pdf,application/pdf';
  protected readonly imageAccept = 'image/png,image/jpeg,image/webp,image/gif,image/bmp';
  private readonly languages: readonly [OcrLanguage, string][] = [
    [OcrLanguage.Both, this.i18n.t('WORD_EDITOR_OCR_LANG_BOTH')],
    [OcrLanguage.Auto, this.i18n.t('WORD_EDITOR_OCR_LANG_AUTO')],
    [OcrLanguage.Arabic, this.i18n.t('WORD_EDITOR_OCR_LANG_AR')],
    [OcrLanguage.English, this.i18n.t('WORD_EDITOR_OCR_LANG_EN')],
  ];
  private readonly modes: readonly [OcrImportMode, string][] = [
    [OcrImportMode.Text, this.i18n.t('WORD_EDITOR_OCR_MODE_TEXT')],
    [OcrImportMode.Everything, this.i18n.t('WORD_EDITOR_OCR_MODE_ALL')],
  ];
  protected readonly choices = this.languages.map(([, label]) => label);
  protected readonly modeChoices = this.modes.map(([, label]) => label);
  protected readonly choice = computed(() => this.languages.find(([value]) => value === this.ocr.language())?.[1] ?? this.choices[0]);
  protected readonly modeChoice = computed(() => this.modes.find(([value]) => value === this.ocr.mode())?.[1] ?? this.modeChoices[0]);
  protected readonly doubtfulList = computed(() => this.ocr.doubtful().join(' · '));
  protected readonly included = computed(() => this.ocr.choices().map(choice => choice.include));
  protected readonly percent = computed(() => ocrProgressPercent(this.ocr.progress()));

  protected readonly KIND_KEYS: Readonly<Record<OcrRegionKind, string>> = {
    [OcrRegionKind.Text]: this.i18n.t('WORD_EDITOR_OCR_REGION_TEXT'),
    [OcrRegionKind.Table]: this.i18n.t('WORD_EDITOR_OCR_REGION_TABLE'),
    [OcrRegionKind.Chart]: this.i18n.t('WORD_EDITOR_OCR_REGION_CHART'),
    [OcrRegionKind.Shape]: this.i18n.t('WORD_EDITOR_OCR_REGION_SHAPE'),
    [OcrRegionKind.Image]: this.i18n.t('WORD_EDITOR_OCR_REGION_IMAGE'),
  };

  protected readonly FIELD_KEYS = OCR_FIELD_KEYS;
  protected readonly STAMP_LABEL = this.i18n.t('WORD_EDITOR_OCR_REGION_STAMP');
  protected readonly Region = OcrRegionKind;

  protected summary(region: OcrRegion): string {
    return regionSummary(region);
  }

  private readonly digitStyles: readonly [OcrDigitStyle, string][] = [
    [OcrDigitStyle.Keep, this.i18n.t('WORD_EDITOR_OCR_DIGITS_KEEP')],
    [OcrDigitStyle.Latin, this.i18n.t('WORD_EDITOR_OCR_DIGITS_LATIN')],
    [OcrDigitStyle.ArabicIndic, this.i18n.t('WORD_EDITOR_OCR_DIGITS_ARABIC')],
  ];
  protected readonly digitChoices = this.digitStyles.map(([, label]) => label);
  protected readonly digitChoice = computed(() => this.digitStyles.find(([value]) => value === this.ocr.digitStyle())?.[1] ?? this.digitChoices[0]);

  protected pickDigits(label: string): void {
    const match = this.digitStyles.find(([, text]) => text === label);
    if (match) this.ocr.digitStyle.set(match[0]);
  }

  protected pick(label: string): void {
    const match = this.languages.find(([, text]) => text === label);
    if (match) this.ocr.language.set(match[0]);
  }

  protected pickMode(label: string): void {
    const match = this.modes.find(([, text]) => text === label);
    if (match) this.ocr.mode.set(match[0]);
  }

  private get accepting(): boolean {
    return this.ocr.isOpen() && !this.ocr.busy();
  }

  protected onPaste(event: ClipboardEvent): void {
    if (!this.accepting) return;
    const file = readableTransferFile(event.clipboardData);
    if (!file) return;
    event.preventDefault();
    event.stopPropagation();
    this.ocr.take(file);
  }

  protected onDragOver(event: DragEvent): void {
    if (!this.accepting || !Array.from(event.dataTransfer?.types ?? []).includes('Files')) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.dragging.set(true);
  }

  protected onDragLeave(event: DragEvent): void {
    const into = event.relatedTarget as Node | null;
    if (!into || !(event.currentTarget as Node).contains(into)) this.dragging.set(false);
  }

  protected onDrop(event: DragEvent): void {
    this.dragging.set(false);
    if (!this.accepting) return;
    event.preventDefault();
    const file = readableTransferFile(event.dataTransfer);
    const pictures = transferPictures(event.dataTransfer);
    if (file && this.ocr.file() && pictures.includes(file) && this.ocr.kind() === OcrSourceKind.Image) this.ocr.addPictures(pictures);
    else if (file) {
      this.ocr.take(file);
      this.ocr.addPictures(pictures.filter(picture => picture !== file));
    } else if (event.dataTransfer?.files.length) this.feedback.info('WORD_EDITOR_OCR_IMAGE_REFUSED');
  }

  /** The paste box only takes a paste: typing, deleting and dropping text into it do nothing. */
  protected keepEmpty(event: InputEvent): void {
    event.preventDefault();
  }

  protected async pasteFromClipboard(): Promise<void> {
    try {
      const file = await clipboardPicture(this.i18n.t('WORD_EDITOR_OCR_PASTED_NAME'));
      if (file) this.ocr.take(file);
      else this.feedback.info('WORD_EDITOR_OCR_PASTE_EMPTY');
    } catch {
      this.feedback.info('WORD_EDITOR_OCR_PASTE_KEYS');
    }
  }
}
