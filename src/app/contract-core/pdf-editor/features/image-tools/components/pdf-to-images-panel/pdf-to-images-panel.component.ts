import { PdfPagesPipe } from '../../../../shared/helper/pdf-pages.pipe';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { ImageExportFormat } from '../../../../enums/image-tools-image-export-format.enum';
import { ImageToolStage } from '../../../../enums/image-tools-image-tool-stage.enum';
import { PageScope } from '../../../../enums/image-tools-page-scope.enum';
import { PdfToImagesService } from '../../services/pdf-to-images/pdf-to-images.service';
import { EXPORT_DPI_CHOICES, MAX_EXPORT_PAGES } from '../../../../constants/image-tools-10.constants';

/**
 * PDF to pictures: choose the pages (this page, a range such as 1-3, 5, or all), PNG or JPG with
 * its quality, and the resolution; the pages are drawn one at a time and saved as one picture or a
 * ZIP archive, with progress and a way to stop.
 */
@Component({
  selector: 'dc-pdf-to-images-panel',
  imports: [PdfPagesPipe, TranslatePipe, MatIconModule],
  templateUrl: './pdf-to-images-panel.component.html',
  styleUrl: './pdf-to-images-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfToImagesPanelComponent extends FeatureDialog {
  protected readonly service = inject(PdfToImagesService);
  protected readonly host = inject(PDF_FEATURE_HOST);

  protected readonly Stage = ImageToolStage;
  protected readonly Scope = PageScope;
  protected readonly Format = ImageExportFormat;
  protected readonly scopes: readonly PageScope[] = [
    PageScope.Current,
    PageScope.Range,
    PageScope.All,
  ];
  protected readonly scopeKeys: Record<PageScope, string> = {
    [PageScope.Current]: 'PDF_EDITOR_PDF2IMG_SCOPE_CURRENT',
    [PageScope.Range]: 'PDF_EDITOR_PDF2IMG_SCOPE_RANGE',
    [PageScope.All]: 'PDF_EDITOR_PDF2IMG_SCOPE_ALL',
  };
  protected readonly formats: readonly ImageExportFormat[] = [
    ImageExportFormat.Png,
    ImageExportFormat.Jpg,
  ];
  protected readonly dpiChoices = EXPORT_DPI_CHOICES;
  protected readonly maxPages = MAX_EXPORT_PAGES;
  protected readonly qualityPercent = computed(() => Math.round(this.service.quality() * 100));
  protected readonly stoppable = computed(() => this.service.busy());

  constructor() {
    super();
    this.service.open();
  }

  protected onRange(input: HTMLInputElement): void {
    this.service.rangeText.set(input.value);
  }

  protected onQuality(input: HTMLInputElement): void {
    const value = Number(input.value);
    if (Number.isFinite(value)) this.service.quality.set(Math.min(1, Math.max(0.5, value)));
  }

  protected start(): void {
    void this.service.export();
  }

  protected stop(): void {
    this.service.cancel();
    this.focusHeading();
  }
}
