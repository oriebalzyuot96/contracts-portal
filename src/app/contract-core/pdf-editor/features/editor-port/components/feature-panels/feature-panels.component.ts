import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { HugeFileConfirmComponent } from '../../../huge-file-guard/components/huge-file-confirm/huge-file-confirm.component';
import { HugeFileGuardService } from '../../../huge-file-guard/services/huge-file-guard.service';
import { AccessibilityCheckPanelComponent } from '../../../accessibility-check/components/accessibility-check-panel/accessibility-check-panel.component';
import { BookletPanelComponent } from '../../../booklet/components/booklet-panel/booklet-panel.component';
import { BackgroundJobComponent } from '../../../background-save/components/background-job/background-job.component';
import { ExportOptionsPanelComponent } from '../../../export-options/components/export-options-panel/export-options-panel.component';
import { BlankPagesPanelComponent } from '../../../page-cleanup/components/blank-pages-panel/blank-pages-panel.component';
import { CropPagesPanelComponent } from '../../../page-cleanup/components/crop-pages-panel/crop-pages-panel.component';
import { ResizePagesPanelComponent } from '../../../page-cleanup/components/resize-pages-panel/resize-pages-panel.component';
import { NUpPanelComponent } from '../../../n-up/components/n-up-panel/n-up-panel.component';
import { PageStampsPanelComponent } from '../../../page-stamps/components/page-stamps-panel/page-stamps-panel.component';
import { SplitBookmarksPanelComponent } from '../../../split-bookmarks/components/split-bookmarks-panel/split-bookmarks-panel.component';
import { ExtractImagesPanelComponent } from '../../../image-tools/components/extract-images-panel/extract-images-panel.component';
import { ImagesToPdfPanelComponent } from '../../../image-tools/components/images-to-pdf-panel/images-to-pdf-panel.component';
import { PdfToImagesPanelComponent } from '../../../image-tools/components/pdf-to-images-panel/pdf-to-images-panel.component';
import { SplitRangesPanelComponent } from '../../../image-tools/components/split-ranges-panel/split-ranges-panel.component';
import { ChartDialogComponent } from '../../../charts/components/chart-dialog/chart-dialog.component';
import { FeaturePanel } from '../../../../enums/editor-port-feature-panel.enum';
import { PropertiesPanelComponent } from '../../../document-properties/components/properties-panel/properties-panel.component';
import { MeasureBarComponent } from '../../../measure/components/measure-bar/measure-bar.component';
import { BatesPanelComponent } from '../../../page-numbering/components/bates-panel/bates-panel.component';
import { PageImagesBarComponent } from '../../../page-images/components/page-images-bar/page-images-bar.component';
import { LinkEditBarComponent } from '../../../link-edit/components/link-edit-bar/link-edit-bar.component';
import { BookmarksEditorPanelComponent } from '../../../bookmarks-editor/components/bookmarks-editor-panel/bookmarks-editor-panel.component';
import { FeaturePanelsService } from '../../feature-panels.service';
import { InsertPdfPanelComponent } from '../../../insert-pdf/components/insert-pdf-panel/insert-pdf-panel.component';
import { MergePdfPanelComponent } from '../../../merge-pdf/components/merge-pdf-panel/merge-pdf-panel.component';
import { OcrPanelComponent } from '../../../ocr/components/ocr-panel/ocr-panel.component';
import { FormImportPanelComponent } from '../../../form-import/components/form-import-panel/form-import-panel.component';

/**
 * The one place the editor puts in its template for the PDF library panels: whichever panel is
 * open (each exists only while open), and the background job when one runs.
 */
@Component({
  selector: 'dc-pdf-feature-panels',
  imports: [
    AccessibilityCheckPanelComponent,
    BackgroundJobComponent,
    ExportOptionsPanelComponent,
    NUpPanelComponent,
    PageStampsPanelComponent,
    BookletPanelComponent,
    SplitBookmarksPanelComponent,
    PropertiesPanelComponent,
    BatesPanelComponent,
    MeasureBarComponent,
    PageImagesBarComponent,
    LinkEditBarComponent,
    BookmarksEditorPanelComponent,
    ImagesToPdfPanelComponent,
    PdfToImagesPanelComponent,
    ExtractImagesPanelComponent,
    SplitRangesPanelComponent,
    BlankPagesPanelComponent,
    CropPagesPanelComponent,
    ResizePagesPanelComponent,
    InsertPdfPanelComponent,
    MergePdfPanelComponent,
    FormImportPanelComponent,
    ChartDialogComponent,
    OcrPanelComponent,
    HugeFileConfirmComponent,
  ],
  templateUrl: './feature-panels.component.html',
  styleUrl: './feature-panels.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FeaturePanelsComponent {
  protected readonly panels = inject(FeaturePanelsService);
  protected readonly Panel = FeaturePanel;
  protected readonly guard = inject(HugeFileGuardService);

  constructor() {
    effect(() => {
      this.panels.open();
      this.guard.forget();
    });
  }
}
