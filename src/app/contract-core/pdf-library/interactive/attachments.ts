/** Embedded files (ISO 32000-1 7.11.4): the /Names /EmbeddedFiles tree, read, added to and removed from. */
import type { PdfDocument } from '../document';
import { decodeStream } from '../filters/decode';
import {
  PdfArray,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfRef,
  PdfStream,
  PdfString,
  type PdfObject,
} from '../objects';
import { dictDate, textOf } from './shared';
import { readNameTreeEntries, writeNameTree } from './trees';
import type { NameTreeEntry, NameTreeKey } from '../types/interactive-trees.types';
import type { AttachmentOptions, PdfAttachment, ReadAttachmentOptions } from '../types/interactive-attachments.types';

function embeddedTreeEntries(doc: PdfDocument): NameTreeEntry[] {
  const names = doc.catalog.lookupMaybe('Names', PdfDict);
  return names ? readNameTreeEntries(doc.context, names.get('EmbeddedFiles')).entries : [];
}

function readSpec(name: string, spec: PdfDict, withData: boolean): PdfAttachment {
  const ef = spec.lookupMaybe('EF', PdfDict);
  const stream = ef
    ? (ef.lookupMaybe('UF', PdfStream) ?? ef.lookupMaybe('F', PdfStream))
    : undefined;
  const params = stream?.dict.lookupMaybe('Params', PdfDict);
  const out: PdfAttachment = {
    name,
    fileName: textOf(spec.lookup('UF')) ?? textOf(spec.lookup('F')) ?? name,
  };
  const description = textOf(spec.lookup('Desc'));
  if (description !== undefined) out.description = description;
  const mime = stream?.dict.name('Subtype');
  if (mime) out.mimeType = mime;
  const size = params?.number('Size');
  if (size !== undefined) out.size = size;
  const created = params && dictDate(params, 'CreationDate');
  if (created) out.creationDate = created;
  const modified = params && dictDate(params, 'ModDate');
  if (modified) out.modificationDate = modified;
  const relationship = spec.name('AFRelationship');
  if (relationship) out.afRelationship = relationship;
  if (withData && stream) {
    try {
      out.data = decodeStream(stream);
    } catch {
      out.data = undefined;
    }
  }
  return out;
}

/** The embedded files, with their bytes unless `withData` is false. */
export function getAttachments(
  doc: PdfDocument,
  options: ReadAttachmentOptions = {}
): PdfAttachment[] {
  const out: PdfAttachment[] = [];
  for (const { name, value } of embeddedTreeEntries(doc)) {
    const spec = doc.context.lookupMaybe(value, PdfDict);
    if (spec) out.push(readSpec(name, spec, options.withData ?? true));
  }
  return out;
}

function namesDict(doc: PdfDocument): PdfDict {
  const existing = doc.catalog.lookupMaybe('Names', PdfDict);
  if (existing) return existing;
  const names = doc.context.obj({});
  doc.catalog.set('Names', names);
  return names;
}

/** Embeds a file under `name` (replacing one of the same name). */
export function addAttachment(
  doc: PdfDocument,
  data: Uint8Array,
  name: string,
  options: AttachmentOptions = {}
): PdfRef {
  const context = doc.context;
  const now = new Date();
  const stream = context.flateStream(data, {
    Type: 'EmbeddedFile',
    Subtype: options.mimeType ? PdfName.of(options.mimeType) : undefined,
    Params: {
      Size: data.length,
      CreationDate: PdfString.fromDate(options.creationDate ?? now),
      ModDate: PdfString.fromDate(options.modificationDate ?? options.creationDate ?? now),
    },
  });
  const streamRef = context.register(stream);
  const spec = context.obj({
    Type: 'Filespec',
    F: PdfString.of(asciiFileName(name)),
    UF: PdfHexString.fromText(name),
    Desc: options.description ? PdfString.of(options.description) : undefined,
    EF: { F: streamRef, UF: streamRef },
    AFRelationship: options.afRelationship ? PdfName.of(options.afRelationship) : undefined,
  });
  const specRef = context.register(spec);
  removeAttachment(doc, name);
  const entries: [NameTreeKey, PdfObject][] = embeddedTreeEntries(doc).map(entry => [
    entry.key,
    entry.value,
  ]);
  entries.push([name, specRef]);
  namesDict(doc).set('EmbeddedFiles', context.register(writeNameTree(context, entries)));
  if (options.afRelationship) {
    const af = doc.catalog.lookupMaybe('AF', PdfArray) ?? context.obj([]);
    af.push(specRef);
    doc.catalog.set('AF', af);
  }
  return specRef;
}

/** Removes the embedded file with this tree key (or file name); true when one was removed. */
export function removeAttachment(doc: PdfDocument, name: string): boolean {
  const names = doc.catalog.lookupMaybe('Names', PdfDict);
  if (!names?.has('EmbeddedFiles')) return false;
  const entries = embeddedTreeEntries(doc);
  const removed: PdfObject[] = [];
  const kept = entries.filter(({ name: key, value }) => {
    const spec = doc.context.lookupMaybe(value, PdfDict);
    const match =
      key === name || (spec && (textOf(spec.lookup('UF')) ?? textOf(spec.lookup('F'))) === name);
    if (match) removed.push(value);
    return !match;
  });
  if (!removed.length) return false;
  const tree = writeNameTree(
    doc.context,
    kept.map(entry => [entry.key, entry.value])
  );
  if (kept.length) names.set('EmbeddedFiles', doc.context.register(tree));
  else names.delete('EmbeddedFiles');
  const af = doc.catalog.lookupMaybe('AF', PdfArray);
  if (af) {
    for (let i = af.size() - 1; i >= 0; i--) {
      const item = af.get(i);
      if (
        removed.some(
          r =>
            r === item ||
            (r instanceof PdfRef && item instanceof PdfRef && r.objectNumber === item.objectNumber)
        )
      )
        af.remove(i);
    }
    if (!af.size()) doc.catalog.delete('AF');
  }
  return true;
}

/** A fallback /F for readers that ignore /UF: non-ASCII characters replaced. */
function asciiFileName(name: string): string {
  return name.replace(/[^\x20-\x7e]/g, '_');
}
