import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { OcrDigitStyle } from '../../../../../ocr/enums/ocr-digit-style.enum';
import { OcrLanguage } from '../../../../../ocr/enums/ocr-language.enum';
import { FeatureSelectComponent } from '../../../editor-port/components/feature-select/feature-select.component';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { OcrPanelStatus } from '../../../../enums/ocr-panel-status.enum';
import { OcrScope } from '../../../../enums/ocr-scope.enum';
import { OcrExistingText } from '../../../../enums/ocr-existing-text.enum';
import { OcrPdfService } from '../../services/ocr-pdf/ocr-pdf.service';
import { DIGIT_OPTIONS, LANGUAGE_OPTIONS, SCOPE_OPTIONS } from '../../../../constants/ocr-panel.constants';

/**
 * Reads scanned pages into searchable text: choose pages and language, watch the progress (and
 * stop it), check the words it was unsure of, then add the invisible text layer.
 */
@Component({
  selector: 'dc-pdf-ocr-panel',
  imports: [TranslatePipe, MatIconModule, FeatureSelectComponent],
  templateUrl: './ocr-panel.component.html',
  styleUrl: './ocr-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OcrPanelComponent extends FeatureDialog {
  protected readonly service = inject(OcrPdfService);
  protected readonly Status = OcrPanelStatus;
  protected readonly Scope = OcrScope;
  protected readonly ExistingText = OcrExistingText;
  protected readonly languageOptions = LANGUAGE_OPTIONS;
  protected readonly scopeOptions = SCOPE_OPTIONS;

  constructor() {
    super();
    inject(DestroyRef).onDestroy(() => {
      this.service.cancel();
      this.service.reset();
    });
  }

  protected onLanguage(value: string): void {
    const language = LANGUAGE_OPTIONS.find(option => option.value === value);
    if (language) this.service.language.set(language.value as OcrLanguage);
  }

  protected onScope(value: string): void {
    const scope = SCOPE_OPTIONS.find(option => option.value === value);
    if (scope) this.service.scope.set(scope.value as OcrScope);
  }

  protected onRange(event: Event): void {
    this.service.rangeText.set((event.target as HTMLInputElement).value);
  }

  protected onSkip(event: Event): void {
    this.service.skipTextPages.set((event.target as HTMLInputElement).checked);
  }

  protected readonly digitOptions = DIGIT_OPTIONS;

  protected onDigits(value: string): void {
    const style = DIGIT_OPTIONS.find(option => option.value === value);
    if (style) this.service.digitStyle.set(style.value as OcrDigitStyle);
  }

  protected onTashkeel(event: Event): void {
    this.service.stripTashkeel.set((event.target as HTMLInputElement).checked);
  }

  protected onRunningLines(event: Event): void {
    this.service.skipRunningLines.set((event.target as HTMLInputElement).checked);
  }

  protected partKey(kind: string): string {
    return `PDF_EDITOR_OCR_PART_${kind.toUpperCase()}`;
  }

  protected onPart(key: string): void {
    this.service.togglePart(key);
  }

  protected onEditable(event: Event): void {
    this.service.editableText.set((event.target as HTMLInputElement).checked);
  }

  protected onFast(event: Event): void {
    this.service.fastMode.set((event.target as HTMLInputElement).checked);
  }

  protected onEnhanceScan(event: Event): void {
    this.service.enhanceScan.set((event.target as HTMLInputElement).checked);
  }

  protected onKashida(event: Event): void {
    this.service.stripKashida.set((event.target as HTMLInputElement).checked);
  }

  protected onCharts(event: Event): void {
    this.service.rebuildCharts.set((event.target as HTMLInputElement).checked);
  }

  protected onCorrect(id: string, event: Event): void {
    this.service.correct(id, (event.target as HTMLInputElement).value);
  }

  protected percentText(confidence: number): number {
    return Math.round(confidence * 100);
  }

  protected override close(): void {
    this.service.close();
  }
}
