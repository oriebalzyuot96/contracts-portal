import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { byteSizeLabel, savedPercent } from '../../../editor-port/byte-size.util';
import { FeatureSelectComponent } from '../../../editor-port/components/feature-select/feature-select.component';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { featureOptions } from '../../../editor-port/feature-select.util';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { DocumentLanguage } from '../../../../enums/export-options-document-language.enum';
import { ExportBlockReason } from '../../../../enums/export-options-export-block-reason.enum';
import { ExportOption } from '../../../../enums/export-options-export-option.enum';
import { ExportOptionsService } from '../../services/export-options/export-options.service';

/**
 * The choices applied to the PDF as it is downloaded: accessible (tagged) output first, then fast
 * web view and a smaller file. Only what the PDF library can do is listed.
 */
@Component({
  selector: 'dc-pdf-export-options-panel',
  imports: [TranslatePipe, MatIconModule, FeatureSelectComponent],
  templateUrl: './export-options-panel.component.html',
  styleUrl: './export-options-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExportOptionsPanelComponent extends FeatureDialog {
  protected readonly service = inject(ExportOptionsService);
  private readonly translate = inject(TranslateService);

  protected readonly Option = ExportOption;
  protected readonly Status = TaskStatus;
  protected readonly languages: readonly DocumentLanguage[] = [
    DocumentLanguage.Arabic,
    DocumentLanguage.English,
  ];
  protected readonly labels: Record<ExportOption, string> = {
    [ExportOption.Accessible]: 'PDF_EDITOR_EXPORT_ACCESSIBLE',
    [ExportOption.FastWebView]: 'PDF_EDITOR_EXPORT_FAST_WEB',
    [ExportOption.ReduceSize]: 'PDF_EDITOR_EXPORT_REDUCE',
  };
  protected readonly icons: Record<ExportOption, string> = {
    [ExportOption.Accessible]: 'accessibility_new',
    [ExportOption.FastWebView]: 'bolt',
    [ExportOption.ReduceSize]: 'compress',
  };
  protected readonly hints: Record<ExportOption, string> = {
    [ExportOption.Accessible]: 'PDF_EDITOR_EXPORT_ACCESSIBLE_HINT',
    [ExportOption.FastWebView]: 'PDF_EDITOR_EXPORT_FAST_WEB_HINT',
    [ExportOption.ReduceSize]: 'PDF_EDITOR_EXPORT_REDUCE_HINT',
  };
  protected readonly languageLabels: Record<DocumentLanguage, string> = {
    [DocumentLanguage.Arabic]: 'PDF_EDITOR_EXPORT_LANGUAGE_AR',
    [DocumentLanguage.English]: 'PDF_EDITOR_EXPORT_LANGUAGE_EN',
  };
  protected readonly languageOptions = featureOptions(this.languages, this.languageLabels);
  protected readonly blockedKeys: Record<ExportBlockReason, string> = {
    [ExportBlockReason.Signed]: 'PDF_EDITOR_EXPORT_BLOCKED_SIGNED',
    [ExportBlockReason.Protected]: 'PDF_EDITOR_EXPORT_BLOCKED_PROTECTED',
  };

  protected readonly saved = computed(() => {
    const result = this.service.result();
    return result ? savedPercent(result.before, result.after) : 0;
  });

  constructor() {
    super();
    void this.service.inspect();
  }

  protected sizeText(bytes: number): string {
    const { value, unitKey } = byteSizeLabel(bytes);
    return this.translate.instant(unitKey, { n: value });
  }

  protected onToggle(option: ExportOption, event: Event): void {
    this.service.toggle(option, (event.target as HTMLInputElement).checked);
  }

  protected onLanguage(choice: string): void {
    const language = this.languages.find(item => item === choice);
    if (language) this.service.language.set(language);
  }

  protected onTitle(event: Event): void {
    this.service.title.set((event.target as HTMLInputElement).value);
  }

  protected download(): void {
    void this.service.download();
  }
}
