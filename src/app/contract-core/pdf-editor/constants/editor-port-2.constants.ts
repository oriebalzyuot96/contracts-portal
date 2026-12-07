import type { Provider } from '@angular/core';
import { AccessibilityCheckService } from '../features/accessibility-check/services/accessibility-check/accessibility-check.service';
import { BookletService } from '../features/booklet/services/booklet/booklet.service';
import { BackgroundSaveService } from '../features/background-save/services/background-save/background-save.service';
import { CompareVersionsService } from '../features/compare-versions/services/compare-versions/compare-versions.service';
import { PDF_EXPORT_BACKGROUND_RUNNER } from './export-options.constants';
import { ExportOptionsService } from '../features/export-options/services/export-options/export-options.service';
import { FillableExportService } from '../features/fillable-export/services/fillable-export/fillable-export.service';
import { NUpService } from '../features/n-up/services/n-up/n-up.service';
import { FindReplaceService } from '../features/find-replace/services/find-replace/find-replace.service';
import { BlankPagesService } from '../features/page-cleanup/services/blank-pages.service';
import { CropPagesService } from '../features/page-cleanup/services/crop-pages.service';
import { ResizePagesService } from '../features/page-cleanup/services/resize-pages.service';
import { PageStampsService } from '../features/page-stamps/services/page-stamps/page-stamps.service';
import { SplitBookmarksService } from '../features/split-bookmarks/services/split-bookmarks/split-bookmarks.service';
import { ExtractImagesService } from '../features/image-tools/services/extract-images/extract-images.service';
import { ImagesToPdfService } from '../features/image-tools/services/images-to-pdf/images-to-pdf.service';
import { PdfToImagesService } from '../features/image-tools/services/pdf-to-images/pdf-to-images.service';
import { SplitRangesService } from '../features/image-tools/services/split-ranges/split-ranges.service';
import { SignatureLtvService } from '../features/signature-ltv/services/signature-ltv/signature-ltv.service';
import { PDF_SEARCH_SOURCE } from '../features/text-search/pdf-search-source.token';
import { TextSearchService } from '../features/text-search/services/text-search/text-search.service';
import { FeaturePanelsService } from '../features/editor-port/feature-panels.service';
import { DocumentPropertiesService } from '../features/document-properties/services/document-properties/document-properties.service';
import { MeasureService } from '../features/measure/services/measure/measure.service';
import { BatesService } from '../features/page-numbering/services/bates/bates.service';
import { NumberingCommitService } from '../features/page-numbering/services/numbering-commit/numbering-commit.service';
import { PageLabelsService } from '../features/page-numbering/services/page-labels/page-labels.service';
import { TocService } from '../features/page-numbering/services/toc/toc.service';
import { InsertPdfService } from '../features/insert-pdf/services/insert-pdf/insert-pdf.service';
import { MergePdfService } from '../features/merge-pdf/services/merge-pdf/merge-pdf.service';
import { HugeFileGuardService } from '../features/huge-file-guard/services/huge-file-guard.service';
import { OcrPdfBytesService } from '../features/ocr/services/ocr-pdf-bytes/ocr-pdf-bytes.service';
import { OcrPdfService } from '../features/ocr/services/ocr-pdf/ocr-pdf.service';
import { FormImportService } from '../features/form-import/services/form-import/form-import.service';

/**
 * Everything the PDF library features need in one editor, beside the host the editor provides
 * under `PDF_FEATURE_HOST`. Large exports go through the background worker, and the search bar
 * reads the library-backed search.
 */
export const PDF_LIBRARY_FEATURE_PROVIDERS: Provider[] = [
  FeaturePanelsService,
  HugeFileGuardService,
  AccessibilityCheckService,
  BackgroundSaveService,
  ExportOptionsService,
  PageStampsService,
  NUpService,
  TextSearchService,
  FindReplaceService,
  FillableExportService,
  CompareVersionsService,
  SignatureLtvService,
  BookletService,
  SplitBookmarksService,
  DocumentPropertiesService,
  NumberingCommitService,
  BatesService,
  PageLabelsService,
  TocService,
  MeasureService,
  ImagesToPdfService,
  PdfToImagesService,
  ExtractImagesService,
  SplitRangesService,
  BlankPagesService,
  CropPagesService,
  ResizePagesService,
  InsertPdfService,
  MergePdfService,
  FormImportService,
  OcrPdfService,
  OcrPdfBytesService,
  { provide: PDF_EXPORT_BACKGROUND_RUNNER, useExisting: BackgroundSaveService },
  { provide: PDF_SEARCH_SOURCE, useExisting: TextSearchService },
];
