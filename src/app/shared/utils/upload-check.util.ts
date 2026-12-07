/** What a file's first bytes say it is, whatever its name or reported type claims. */
export type FileKind = 'pdf' | 'zip' | 'ole' | 'png' | 'jpeg' | 'gif' | 'webp' | 'bmp' | 'svg';

export type UploadProblem = 'empty' | 'tooLarge' | 'badType';

/** Allowed extensions (lower case, without the dot), each with the contents it may hold, and a size cap. */
export interface UploadRule {
  readonly types: Readonly<Record<string, readonly FileKind[]>>;
  readonly maxBytes: number;
}

const MB = 1024 * 1024;
/** PDF allows a little junk before the header, so it is looked for in the first kilobyte. */
const HEAD_BYTES = 1024;

const IMAGE_KINDS = {
  png: ['png'],
  jpg: ['jpeg'],
  jpeg: ['jpeg'],
  gif: ['gif'],
  webp: ['webp'],
  bmp: ['bmp'],
} as const satisfies Record<string, readonly FileKind[]>;

export const UPLOAD_RULES = {
  pdf: { types: { pdf: ['pdf'] }, maxBytes: 50 * MB },
  /** A password-protected .docx is an OLE container, like a .doc. */
  word: { types: { docx: ['zip', 'ole'], docm: ['zip', 'ole'], doc: ['ole'] }, maxBytes: 50 * MB },
  image: { types: IMAGE_KINDS, maxBytes: 10 * MB },
  imageOrSvg: { types: { ...IMAGE_KINDS, svg: ['svg'] }, maxBytes: 10 * MB },
} as const satisfies Record<string, UploadRule>;

/** Every document and picture type a contract flow may take, checked by contents whatever the flow accepts. */
export const DOCUMENT_UPLOAD_RULE = {
  types: {
    ...UPLOAD_RULES.pdf.types,
    ...UPLOAD_RULES.word.types,
    ...UPLOAD_RULES.image.types,
  },
  maxBytes: Number.MAX_SAFE_INTEGER,
} as const satisfies UploadRule;

function startsWith(bytes: Uint8Array, signature: readonly number[], at = 0): boolean {
  return bytes.length >= at + signature.length && signature.every((b, i) => bytes[at + i] === b);
}

const ascii = (text: string) => [...text].map(c => c.charCodeAt(0));

export function detectFileKind(head: Uint8Array): FileKind | null {
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(head, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(head, ascii('GIF87a')) || startsWith(head, ascii('GIF89a'))) return 'gif';
  if (startsWith(head, ascii('RIFF')) && startsWith(head, ascii('WEBP'), 8)) return 'webp';
  if (startsWith(head, ascii('BM')) && head.length >= 14) return 'bmp';
  if (startsWith(head, [0x50, 0x4b, 0x03, 0x04])) return 'zip';
  if (startsWith(head, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'ole';
  const text = new TextDecoder('latin1').decode(head);
  if (text.includes('%PDF-')) return 'pdf';
  if (
    /^(﻿|\xEF\xBB\xBF)?\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(
      text
    )
  )
    return 'svg';
  return null;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

/**
 * Checks a chosen file before it is read: the size, the extension, and that its first bytes match
 * that extension. The file's reported MIME type is ignored, since the browser derives it from the name.
 */
export async function checkUpload(file: File, rule: UploadRule): Promise<UploadProblem | null> {
  if (!file.size) return 'empty';
  if (file.size > rule.maxBytes) return 'tooLarge';
  const extension = extensionOf(file.name);
  const allowed = Object.hasOwn(rule.types, extension) ? rule.types[extension] : undefined;
  if (!allowed) return 'badType';
  let head: Uint8Array;
  try {
    head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
  } catch {
    return 'badType';
  }
  const kind = detectFileKind(head);
  return kind && allowed.includes(kind) ? null : 'badType';
}

/** The size cap in whole megabytes, for messages. */
export function maxUploadMb(rule: UploadRule): number {
  return Math.round(rule.maxBytes / MB);
}
