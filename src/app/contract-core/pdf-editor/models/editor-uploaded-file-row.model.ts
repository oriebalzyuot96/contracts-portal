export interface UploadedFileRow {
  isActiveContract?: boolean;
  needsSignature?: boolean;
  name?: string;
  fileBase64?: string;
  attachmentBase64?: string;
  orignalFileBase64?: string;
  [key: string]: unknown;
}
