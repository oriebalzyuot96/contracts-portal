/**
 * Finds what an incremental save has to append: objects added or replaced through the context,
 * and objects read from the file whose current value no longer matches the file (compared
 * structurally against a fresh parse, so edits made directly on dictionaries are caught without
 * any change tracking in the object model).
 */
import type { PdfContext } from './context';
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  PdfString,
  type PdfObject,
} from './objects';

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  if (a.buffer === b.buffer && a.byteOffset === b.byteOffset) return true;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Whether two objects are the same PDF value (references compared by number). */
export function sameObject(a: PdfObject | undefined, b: PdfObject | undefined, depth = 0): boolean {
  if (a === b) return true;
  if (!a || !b || a.constructor !== b.constructor || depth > 512) return false;
  if (a instanceof PdfNumber) return a.value === (b as PdfNumber).value;
  if (a instanceof PdfName) return a.value === (b as PdfName).value;
  if (a instanceof PdfBool) return a.value === (b as PdfBool).value;
  if (a instanceof PdfRef)
    return (
      a.objectNumber === (b as PdfRef).objectNumber &&
      a.generationNumber === (b as PdfRef).generationNumber
    );
  if (a instanceof PdfString || a instanceof PdfHexString)
    return sameBytes(a.bytes, (b as PdfString).bytes);
  if (a instanceof PdfArray) {
    const other = b as PdfArray;
    if (a.size() !== other.size()) return false;
    for (let i = 0; i < a.size(); i++)
      if (!sameObject(a.get(i), other.get(i), depth + 1)) return false;
    return true;
  }
  if (a instanceof PdfDict) {
    const other = b as PdfDict;
    if (a.size !== other.size) return false;
    for (const [key, value] of a.rawEntries())
      if (!sameObject(value, other.get(key), depth + 1)) return false;
    return true;
  }
  if (a instanceof PdfStream) {
    const other = b as PdfStream;
    if (a.pendingCompression || other.pendingCompression) return false;
    const strip = (dict: PdfDict) => {
      const copy = new PdfDict(dict.resolver);
      for (const [key, value] of dict.rawEntries()) if (key !== 'Length') copy.set(key, value);
      return copy;
    };
    return (
      sameBytes(a.contents, other.contents) &&
      sameObject(strip(a.dict), strip(other.dict), depth + 1)
    );
  }
  return true;
}

/**
 * Objects to append (undefined for a deleted object), by object number: everything added or
 * replaced through the context, and objects read from the file before this call whose value no
 * longer matches the file. Objects never read cannot have changed, so they are not parsed.
 */
export function changedObjects(context: PdfContext): Map<number, PdfObject | undefined> {
  const loaded = context.loadedObjectNumbers();
  const changed = new Map<number, PdfObject | undefined>();
  for (const objectNumber of context.dirtyObjects())
    changed.set(objectNumber, context.getObject(objectNumber));
  for (const objectNumber of loaded) {
    if (changed.has(objectNumber)) continue;
    const current = context.getObject(objectNumber);
    if (current !== undefined && !sameObject(current, context.parseOriginal(objectNumber)))
      changed.set(objectNumber, current);
  }
  return changed;
}
