import { computed, inject, type Provider } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { PdfFieldStore } from '../../services/field-store/pdf-field-store.service';
import type { PageEdit } from '../../types/page-ops-page-edit.types';
import { FIELD_TYPE_LABEL } from '../../constants/fields-list.constants';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { createPageEditPort } from '../page-cleanup/page-edit-port.factory';
import { PAGE_EDIT_PORT } from '../../constants/page-cleanup-6.constants';
import { PDF_FILLABLE_FIELD_SOURCE } from '../../constants/fillable-export-2.constants';
import type { EditorFieldSource } from '../../types/fillable-export.types';
import { SaveDecision } from '../../enums/signatures-save-decision.enum';
import { PAGE_EDITOR } from '../../constants/image-tools-2.constants';
import { PdfSignaturesService } from '../signatures/pdf-signatures.service';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { SignatureBreakAnswer } from '../../enums/editor-port-signature-break-answer.enum';
import { createPdfFeatureHost } from './pdf-feature-host';
import { PDF_FEATURE_HOST } from './pdf-feature-host.token';
import { PDF_LIBRARY_FEATURE_PROVIDERS } from '../../constants/editor-port-2.constants';

/**
 * The PDF library features for one editor, with their host built over the editor's engine and
 * context. A changed document goes in through the editor's own page-edit path, so it lands in
 * the version history like any other change. List it in the editor component's providers.
 */
export function providePdfLibraryFeatures(): Provider[] {
  return [
    ...PDF_LIBRARY_FEATURE_PROVIDERS,
    {
      provide: PDF_FEATURE_HOST,
      useFactory: () => {
        const engine = inject(PdfEngine);
        const context = inject(PdfEditorContext);
        const signatures = inject(PdfSignaturesService);
        return createPdfFeatureHost({
          lang: context.lang,
          pagesCount: engine.pagesCount,
          currentPage: engine.currentPage,
          zoomPercent: engine.zoomPercent,
          documentRevision: engine.documentRevision,
          fileName: context.fileName,
          isView: context.isView,
          pageEditsOffered: context.pageEditsOffered,
          versionHistory: computed(() => context.features().versionHistory),
          shownPdfBytes: () => engine.shownPdfBytes(),
          pageSize: index => engine.pageSize(index),
          pageElement: index => engine.pageElement(index),
          goToPage: index => engine.goToPage(index),
          revealRect: (index, rect) => engine.revealRect(index, rect),
          pageTextRuns: index => engine.pageTextRuns(index),
          replaceDocument: (bytes, label) =>
            context.editPages({ kind: 'replace', bytes, label }, true),
          confirmSignatureBreak: async () => {
            if (!signatures.signed().length) return SignatureBreakAnswer.NotSigned;
            const decision = await signatures.confirmSave({ incrementalPossible: false });
            return decision === SaveDecision.Cancel
              ? SignatureBreakAnswer.Cancelled
              : SignatureBreakAnswer.Agreed;
          },
        });
      },
    },
    { provide: PAGE_EDIT_PORT, useFactory: createPageEditPort },
    {
      provide: PAGE_EDITOR,
      useFactory: () => {
        const context = inject(PdfEditorContext);
        return (edit: PageEdit) => context.editPages(edit, true);
      },
    },
    {
      provide: PDF_FILLABLE_FIELD_SOURCE,
      useFactory: (): EditorFieldSource => {
        const store = inject(PdfFieldStore);
        const translate = inject(TranslateService);
        return {
          fields: () => store.fields(),
          typeLabel: field => translate.instant(FIELD_TYPE_LABEL[field.type as FieldType]),
        };
      },
    },
  ];
}
