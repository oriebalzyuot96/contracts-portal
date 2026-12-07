/**
 * Finds objects that are byte-for-byte the same once references are followed through earlier
 * merges: identical images, fonts, font descriptors, graphics states and content streams, as
 * merged and copied documents often carry several times. The writer then keeps one of each and
 * points every reference at it. Pages, annotations and anything with a parent are never merged,
 * because their identity matters even when their bytes match.
 */
import { PdfDict, PdfRef, PdfStream, type PdfObject, type PdfSink } from './objects';
import { latin1 } from './text-encoding';

const MERGEABLE_TYPES = new Set([
  'Font',
  'FontDescriptor',
  'ExtGState',
  'Encoding',
  'XObject',
  'Pattern',
  'Shading',
  'ColorSpace',
]);
const MAX_KEY_LENGTH = 64 * 1024;

class KeySink implements PdfSink {
  text = '';
  constructor(readonly remap: (ref: PdfRef) => PdfRef) {}
  ascii(text: string): void {
    this.text += text;
  }
  bytes(data: Uint8Array): void {
    this.text += latin1(data);
  }
}

function fnv(bytes: Uint8Array): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < bytes.length; i++) {
    a = Math.imul(a ^ bytes[i], 16777619);
    b = Math.imul(b ^ bytes[bytes.length - 1 - i], 2246822519);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}:${bytes.length}`;
}

function mergeable(object: PdfObject): boolean {
  if (object instanceof PdfStream)
    return object.dict.name('Type') !== 'Metadata' && !object.dict.has('Parent');
  if (!(object instanceof PdfDict) || object.has('Parent') || object.has('P')) return false;
  const type = object.name('Type');
  return type !== undefined && MERGEABLE_TYPES.has(type);
}

/** Duplicate object number to the number of the copy kept. */
export function findDuplicates(
  objects: ReadonlyMap<number, PdfObject>,
  keep: ReadonlySet<number>
): Map<number, number> {
  const merged = new Map<number, number>();
  const refs = new Map<number, PdfRef>();
  for (const [n] of objects) refs.set(n, new PdfRef(n, 0));
  const remap = (ref: PdfRef) => {
    const target = merged.get(ref.objectNumber);
    return target === undefined ? ref : (refs.get(target) ?? ref);
  };
  for (let round = 0; round < 4; round++) {
    const seen = new Map<string, number>();
    let found = 0;
    for (const [objectNumber, object] of objects) {
      if (merged.has(objectNumber) || keep.has(objectNumber) || !mergeable(object)) continue;
      const sink = new KeySink(remap);
      let key: string;
      if (object instanceof PdfStream) {
        for (const [k, value] of object.dict.rawEntries()) {
          if (k === 'Length') continue;
          sink.ascii(`/${k} `);
          value.write(sink);
        }
        key = `S${sink.text}|${fnv(object.contents)}`;
      } else {
        object.write(sink);
        key = `D${sink.text}`;
      }
      if (key.length > MAX_KEY_LENGTH) continue;
      const first = seen.get(key);
      if (first === undefined) {
        seen.set(key, objectNumber);
        continue;
      }
      const original = objects.get(first);
      if (object instanceof PdfStream && original instanceof PdfStream) {
        const a = object.contents;
        const b = original.contents;
        let same = a.length === b.length;
        for (let i = 0; same && i < a.length; i++) same = a[i] === b[i];
        if (!same) continue;
      }
      merged.set(objectNumber, first);
      found++;
    }
    if (!found) break;
  }
  return merged;
}
