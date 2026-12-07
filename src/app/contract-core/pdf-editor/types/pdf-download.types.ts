import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';

export interface OutputRequest {
  output: 'download' | 'print';
  readPdf: () => Promise<Uint8Array> | null;
  /** The last step before the file is handed over, after the fields are written into it. */
  finish?: (bytes: Uint8Array) => Promise<Uint8Array>;
  fields: FieldInterfaceNew[];
  /** Asked before a signed file is rewritten to write the fields in; false delivers it as it is. */
  confirmRewrite?: () => Promise<boolean>;
  /** Tells the person (a translation key) when the fields were not, or not all, written in. */
  notify?: (messageKey: string) => void;
  isApprovalMode: boolean;
  /** The document's name without its extension; the download falls back to a generic name. */
  fileName?: string;
  attachment?: {
    name?: string;
    attachmentBase64?: string;
    orignalFileBase64?: string;
    fileBase64?: string;
  };
}
