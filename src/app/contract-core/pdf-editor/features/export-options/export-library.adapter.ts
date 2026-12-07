import { InjectionToken } from '@angular/core';
import { PdfDocument } from '@contract-core/pdf-library';
import { PdfEncryptedError } from '@contract-core/pdf-library';
import { PdfBool, PdfDict, PdfHexString, PdfString } from '@contract-core/pdf-library';
import {
  autoTagDocument,
  isTagged as hasStructureTree,
  type AutoTagReport,
} from '@contract-core/pdf-library/accessibility/autotag';
import { ExportBlockReason } from '../../enums/export-options-export-block-reason.enum';
import { ExportOption } from '../../enums/export-options-export-option.enum';
import { canvasRecodeJpeg, shrinkDocument } from './shrink.util';
import type {
  AccessibleExportSettings,
  ExportBackgroundRunner,
  ExportInspection,
  ExportRequest,
  ExportResult,
  PdfExportLibraryHooks,
} from '../../types/export-options.types';

/**
 * Tags the open file for accessible output with the language and title the user chose. A file
 * that already has a structure tree keeps it (only its language and title are rewritten). Tagging
 * fails closed: on a `PdfAutoTagError` the document is unchanged and the error propagates, so the
 * export reports a failure instead of handing over a file that claims to be accessible.
 */
export function tagForExport(
  doc: PdfDocument,
  settings: AccessibleExportSettings
): AutoTagReport | null {
  if (hasStructureTree(doc)) return null;
  return autoTagDocument(doc, { lang: settings.language, title: settings.title || undefined });
}

/**
 * The library's entry points for tagging an existing file and for linearizing one. Adding a hook
 * here is all it takes to offer its option.
 */
export const LIBRARY_EXPORT_HOOKS: PdfExportLibraryHooks = {
  tagDocument: (doc, settings) => {
    tagForExport(doc, settings);
  },
  linearize: async bytes => (await import('@contract-core/pdf-library/linearize')).linearize(bytes),
  recodeImage: canvasRecodeJpeg,
};

export const PDF_EXPORT_LIBRARY_HOOKS = new InjectionToken<PdfExportLibraryHooks>(
  'PDF_EXPORT_LIBRARY_HOOKS',
  { providedIn: 'root', factory: () => LIBRARY_EXPORT_HOOKS }
);
/** The options the library can carry out, in the order they are offered. */
export function supportedExportOptions(hooks: PdfExportLibraryHooks): ExportOption[] {
  const options: ExportOption[] = [];
  if (hooks.tagDocument) options.push(ExportOption.Accessible);
  if (hooks.linearize) options.push(ExportOption.FastWebView);
  options.push(ExportOption.ReduceSize);
  return options;
}

function isTagged(doc: PdfDocument): boolean {
  const marked = doc.catalog.lookupMaybe('MarkInfo', PdfDict)?.lookupMaybe('Marked', PdfBool);
  return !!marked?.value && doc.catalog.has('StructTreeRoot');
}

function languageOf(doc: PdfDocument): string {
  return doc.catalog.lookupMaybe('Lang', PdfString, PdfHexString)?.decodeText() ?? '';
}

/** Reads what the file says about itself and whether it may be rewritten. */
export async function inspectForExport(bytes: Uint8Array): Promise<ExportInspection> {
  try {
    const doc = await PdfDocument.load(bytes, { updateMetadata: false });
    return {
      title: doc.getTitle() ?? '',
      language: languageOf(doc),
      tagged: isTagged(doc),
      blocked: doc.isSigned() ? ExportBlockReason.Signed : null,
    };
  } catch (error) {
    if (error instanceof PdfEncryptedError) {
      return { title: '', language: '', tagged: false, blocked: ExportBlockReason.Protected };
    }
    throw error;
  }
}

/**
 * Rewrites `bytes` with the chosen options. The caller checks {@link inspectForExport} first: a
 * signed or protected file is never rewritten.
 */
export async function exportWithLibrary(
  bytes: Uint8Array,
  request: ExportRequest,
  hooks: PdfExportLibraryHooks,
  background: ExportBackgroundRunner | null = null
): Promise<ExportResult> {
  const before = bytes.length;
  const wants = (option: ExportOption): boolean =>
    request.options.has(option) && supportedExportOptions(hooks).includes(option);
  const accessible = wants(ExportOption.Accessible);
  const reduce = wants(ExportOption.ReduceSize);
  const linearize = wants(ExportOption.FastWebView);
  const applied: ExportOption[] = [];
  let out = bytes;

  if (reduce && !accessible && background?.shouldRun(bytes)) {
    out = await background.optimize(bytes);
    if (hooks.recodeImage) {
      const doc = await PdfDocument.load(out, { updateMetadata: false });
      const report = await shrinkDocument(doc, hooks.recodeImage);
      if (report.compressedStreams || report.recodedImages) {
        out = await doc.save({ useObjectStreams: true, dedupe: true, addDefaultPage: false });
      }
    }
    applied.push(ExportOption.ReduceSize);
  } else if (accessible || reduce) {
    const doc = await PdfDocument.load(bytes, { updateMetadata: accessible });
    if (accessible && hooks.tagDocument) {
      const title = request.accessible.title.trim();
      doc.setLanguage(request.accessible.language);
      if (title) doc.setTitle(title, { showInWindowTitleBar: true });
      await hooks.tagDocument(doc, { ...request.accessible, title });
      applied.push(ExportOption.Accessible);
    }
    if (reduce) await shrinkDocument(doc, hooks.recodeImage ?? null);
    out = await doc.save({ useObjectStreams: reduce, dedupe: reduce, addDefaultPage: false });
    if (reduce) applied.push(ExportOption.ReduceSize);
  }
  if (reduce && !accessible && out.length >= before) {
    out = bytes;
    applied.splice(applied.indexOf(ExportOption.ReduceSize), 1);
  }
  if (linearize && hooks.linearize) {
    out = await hooks.linearize(out);
    applied.push(ExportOption.FastWebView);
  }
  return { bytes: out, before, after: out.length, applied };
}
