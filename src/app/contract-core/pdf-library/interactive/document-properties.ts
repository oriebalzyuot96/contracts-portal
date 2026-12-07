/**
 * Document properties: the information dictionary and XMP a person edits, what else the file
 * says about itself (signed, tagged, scripts, attachments), and the removal of identifying data.
 */
import type { PdfDocument } from '../document';
import { infoDate, infoText, setInfoText } from '../document-info';
import { PdfBool, PdfDict, PdfRef } from '../objects';
import { findActiveContent, removeActiveContent } from './active-content';
import { ActiveContentKind } from '../enums/interactive-active-content-kind.enum';
import { getAttachments, removeAttachment } from './attachments';
import type {
  DocumentProperties,
  DocumentPropertiesChange,
  SensitiveRemoval,
} from '../types/interactive-document-properties.types';
import { readXmp, syncXmpFromInfo } from './xmp';

/** The information entries that stay when sensitive properties are removed. */
const KEPT_INFO_ENTRIES: ReadonlySet<string> = new Set(['Title', 'Trapped']);
const TEXT_ENTRIES = [
  ['title', 'Title'],
  ['author', 'Author'],
  ['subject', 'Subject'],
  ['keywords', 'Keywords'],
  ['creator', 'Creator'],
  ['producer', 'Producer'],
] as const;

function isTagged(doc: PdfDocument): boolean {
  const marked = doc.catalog.lookupMaybe('MarkInfo', PdfDict)?.lookup('Marked');
  return (marked instanceof PdfBool && marked.asBoolean()) || doc.catalog.has('StructTreeRoot');
}

/** The properties of an open document. */
export function readDocumentProperties(doc: PdfDocument): DocumentProperties {
  const context = doc.context;
  return {
    title: infoText(context, 'Title') ?? '',
    author: infoText(context, 'Author') ?? '',
    subject: infoText(context, 'Subject') ?? '',
    keywords: infoText(context, 'Keywords') ?? '',
    creator: infoText(context, 'Creator') ?? '',
    producer: infoText(context, 'Producer') ?? '',
    creationDate: infoDate(context, 'CreationDate'),
    modificationDate: infoDate(context, 'ModDate'),
    pageCount: doc.getPageCount(),
    version: doc.loadReport?.version ?? null,
    signed: doc.isSigned(),
    encrypted: doc.isEncrypted,
    tagged: isTagged(doc),
    hasJavaScript: findActiveContent(doc).some(
      found => found.kind === ActiveContentKind.JavaScript
    ),
    hasXmp: doc.catalog.has('Metadata'),
    attachments: getAttachments(doc, { withData: false }).length,
  };
}

/**
 * Removes what identifies the author or the software, and what a recipient could run or unpack:
 * every information entry but the title, the XMP packets, the embedded files and the scripts
 * and other active actions. The file must then be saved in full, or the old bytes stay in it.
 */
export function removeSensitiveProperties(doc: PdfDocument): SensitiveRemoval {
  const info = doc.getInfoDict();
  let infoEntries = 0;
  for (const key of [...info.rawEntries()].map(([entry]) => entry)) {
    if (KEPT_INFO_ENTRIES.has(key)) continue;
    info.delete(key);
    infoEntries++;
  }
  const infoRef = doc.context.trailerInfo.Info;
  if (infoRef instanceof PdfRef) doc.context.markDirty(infoRef.objectNumber);

  let xmpPackets = 0;
  for (const owner of [doc.catalog, ...doc.getPages().map(page => page.node)]) {
    if (owner.delete('Metadata')) xmpPackets++;
  }

  const files = getAttachments(doc, { withData: false });
  for (const file of files) removeAttachment(doc, file.name);
  doc.catalog.delete('AF');

  const activeContent = removeActiveContent(doc).length;
  doc.context.requireFullRewrite('sensitive properties removed');
  return { infoEntries, xmpPackets, attachments: files.length, activeContent };
}

/**
 * Applies a change to the properties. The XMP packet, when the file has one, is rewritten from the
 * information dictionary so the two agree; the modification date becomes now.
 */
export function applyDocumentProperties(
  doc: PdfDocument,
  change: DocumentPropertiesChange,
  now = new Date()
): SensitiveRemoval | null {
  const context = doc.context;
  for (const [field, key] of TEXT_ENTRIES) {
    const text = change[field];
    if (text === undefined) continue;
    if (text === '') {
      doc.getInfoDict().delete(key);
      const ref = context.trailerInfo.Info;
      if (ref instanceof PdfRef) context.markDirty(ref.objectNumber);
    } else {
      setInfoText(context, key, text);
    }
  }
  if (change.removeSensitive) return removeSensitiveProperties(doc);
  doc.setModificationDate(now);
  if (readXmp(doc)) syncXmpFromInfo(doc);
  return null;
}
