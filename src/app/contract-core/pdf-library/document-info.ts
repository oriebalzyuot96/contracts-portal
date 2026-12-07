/** The document information dictionary: reading and writing its text and date entries. */
import type { PdfContext } from './context';
import { PdfDict, PdfHexString, PdfRef, PdfString, type PdfObject } from './objects';
import { DEFAULT_PRODUCER } from './constants/document-info.constants';
/** The information dictionary, made (and referenced from the trailer) when the file has none. */
export function infoDict(context: PdfContext): PdfDict {
  const existing = context.lookupMaybe(context.trailerInfo.Info, PdfDict);
  if (existing) return existing;
  const info = context.obj({});
  context.trailerInfo.Info = context.register(info);
  return info;
}

export function setInfo(context: PdfContext, key: string, value: PdfObject): void {
  infoDict(context).set(key, value);
  const ref = context.trailerInfo.Info;
  if (ref instanceof PdfRef) context.markDirty(ref.objectNumber);
}

/** Text stored as UTF-16 with a byte order mark, which every reader decodes as Unicode. */
export function setInfoText(context: PdfContext, key: string, text: string): void {
  setInfo(context, key, PdfHexString.fromText(text));
}

export function setInfoDate(context: PdfContext, key: string, date: Date): void {
  setInfo(context, key, PdfString.fromDate(date));
}

export function infoText(context: PdfContext, key: string): string | undefined {
  const value = infoDict(context).lookup(key);
  return value instanceof PdfString || value instanceof PdfHexString
    ? value.decodeText()
    : undefined;
}

export function infoDate(context: PdfContext, key: string): Date | undefined {
  const value = infoDict(context).lookup(key);
  return value instanceof PdfString || value instanceof PdfHexString
    ? value.decodeDate()
    : undefined;
}

/** Producer and modification date now; Creator and creation date when the file has none. */
export function stampMetadata(context: PdfContext, now = new Date()): void {
  const info = infoDict(context);
  setInfoText(context, 'Producer', DEFAULT_PRODUCER);
  setInfoDate(context, 'ModDate', now);
  if (!info.get('Creator')) setInfoText(context, 'Creator', DEFAULT_PRODUCER);
  if (!info.get('CreationDate')) setInfoDate(context, 'CreationDate', now);
}
