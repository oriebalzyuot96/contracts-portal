import { inject, Injectable } from '@angular/core';
import { FileHelper } from 'src/app/core/helpers/file-helper';
import { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import type { OutputRequest } from '../../types/pdf-download.types';
import { TEXT_FONT_LOADER } from '../../features/text-replace/text-font-loader.token';
import { STAMP_IMAGE_RASTERIZER } from '../../features/page-stamps/stamp-image-rasterizer.token';
import { deliverUrl } from '../../features/image-tools/file-saver';
import { looksLikePicture } from './field-picture.util';
const FALLBACK_NAME = 'template';

/** The fields a download writes into the PDF: those with a value, a signature only once drawn. */
export function fieldsToMerge(fields: readonly FieldInterfaceNew[]): FieldInterfaceNew[] {
  return fields.filter(f =>
    f.type === FieldType.Signature
      ? looksLikePicture(String(f.defaultValue || f.value || ''))
      : f.defaultValue || (typeof f.value === 'string' && f.value) || f['checked'] === true
  );
}

/**
 * Whether a download asks to include the fields: only for the document itself (an attachment is
 * handed over as it is) and only when some field would be written into it.
 */
export function asksAboutFields(
  fields: readonly FieldInterfaceNew[],
  onAttachment: boolean
): boolean {
  return !onAttachment && fieldsToMerge(fields).length > 0;
}

/** Attachments as they are, the contract with its fields written in by our own engine. */
@Injectable({ providedIn: 'root' })
export class PdfDownloadService {
  private readonly fileHelper = inject(FileHelper);
  private readonly loadFont = inject(TEXT_FONT_LOADER);
  private readonly rasterize = inject(STAMP_IMAGE_RASTERIZER);

  async run(request: OutputRequest): Promise<void> {
    const { output, attachment } = request;
    const base64 = request.isApprovalMode
      ? (attachment?.attachmentBase64 ?? attachment?.fileBase64)
      : (attachment?.orignalFileBase64 ?? attachment?.fileBase64);
    if (attachment && base64) {
      const data = base64.includes(',') ? base64.split(',')[1] : base64;
      const blobUrl = this.fileHelper.getBlobUrl(data, 'application/pdf', true);
      this.deliver(blobUrl, output, `${attachment.name || 'attachment'}.pdf`);
      return;
    }

    const bytes = await request.readPdf();
    if (!bytes) return;
    const filled = fieldsToMerge(request.fields);
    const merged = (filled.length && (await this.mergeFields(bytes, filled, request))) || bytes;
    const finished = request.finish ? await request.finish(merged) : merged;
    const pdf = new Blob([finished as BlobPart], { type: 'application/pdf' });
    this.deliver(
      URL.createObjectURL(pdf),
      output,
      `${request.fileName?.trim() || FALLBACK_NAME}.pdf`
    );
  }

  /** Returns null, after telling the person, when the fields could not be written into the file. */
  private async mergeFields(
    bytes: Uint8Array,
    filled: FieldInterfaceNew[],
    request: OutputRequest
  ): Promise<Uint8Array | null> {
    try {
      const { writeFieldValues } = await import('./pdf-fields-writer');
      const result = await writeFieldValues(bytes, filled, {
        loadFont: this.loadFont,
        rasterize: this.rasterize,
        confirmRewrite: request.confirmRewrite,
      });
      if (!result) {
        request.notify?.('PDF_EDITOR_FIELDS_NOT_WRITTEN');
        return null;
      }
      if (result.skipped.length) request.notify?.('PDF_EDITOR_FIELDS_PARTLY_WRITTEN');
      return result.bytes;
    } catch {
      request.notify?.('PDF_EDITOR_FIELDS_NOT_WRITTEN');
      return null;
    }
  }

  private deliver(blobUrl: string, output: 'download' | 'print', fileName: string): void {
    if (output === 'print') {
      this.print(blobUrl);
      return;
    }
    deliverUrl(blobUrl, fileName, () => this.fileHelper.revokeBlobUrl(blobUrl));
  }

  private print(blobUrl: string): void {
    document.querySelector('iframe[data-print-iframe]')?.remove();
    const iframe = document.createElement('iframe');
    // Chrome does not load a PDF reliably in a display:none frame.
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    iframe.src = blobUrl;
    iframe.setAttribute('data-print-iframe', 'true');
    const cleanup = (): void => {
      iframe.remove();
      this.fileHelper.revokeBlobUrl(blobUrl);
    };
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        window.addEventListener('afterprint', cleanup, { once: true });
      } catch {
        cleanup();
      }
    };
    iframe.onerror = cleanup;
    document.body.appendChild(iframe);
  }
}
