/**
 * Helpers shared by the interactive features: reading strings, rectangles, colours and dates out
 * of dictionaries, mapping pages to indices, and drawing an appearance stream into a page.
 */
import type { PdfContext } from '../context';
import type { PdfDocument } from '../document';
import { ColorType } from '../enums/color-type.enum';
import { cmyk, grayscale, rgb, type PdfColor } from '../graphics';
import {
  formatNumber,
  PdfArray,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfString,
  type PdfObject,
} from '../objects';
import type { PdfPage, Rect } from '../page';
import type { AnnotationFlag } from '../enums/interactive-annotation-flag.enum';
import { INTERACTIVE_LIMITS } from '../constants/interactive-2.constants';
/** A string or name as text; undefined for anything else. */
export function textOf(object: PdfObject | undefined): string | undefined {
  if (object instanceof PdfString || object instanceof PdfHexString) return object.decodeText();
  if (object instanceof PdfName) return object.value;
  return undefined;
}

/** A dictionary entry as text, references followed. */
export function dictText(dict: PdfDict, key: string): string | undefined {
  return textOf(dict.lookup(key));
}

export function dictDate(dict: PdfDict, key: string): Date | undefined {
  const value = dict.lookup(key);
  return value instanceof PdfString || value instanceof PdfHexString
    ? value.decodeDate()
    : undefined;
}

/** Text as a PDF text string object: PDFDocEncoding when it fits, else UTF-16BE. */
export function pdfText(text: string): PdfString {
  return PdfString.of(text);
}

/** A rectangle array, normalised (lower-left first); undefined when it is not four finite numbers. */
export function rectOf(object: PdfObject | undefined, context?: PdfContext): Rect | undefined {
  const array = context
    ? context.lookupMaybe(object, PdfArray)
    : object instanceof PdfArray
      ? object
      : undefined;
  if (!array || array.size() < 4) return undefined;
  const [x1, y1, x2, y2] = array.asNumbers();
  if (![x1, y1, x2, y2].every(Number.isFinite)) return undefined;
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

export function rectArray(context: PdfContext, rect: Rect): PdfArray {
  return context.obj([rect.x, rect.y, rect.x + rect.width, rect.y + rect.height]);
}

/** A colour array (0, 1, 3 or 4 components); undefined for none or transparent. */
export function colorOf(object: PdfObject | undefined): PdfColor | undefined {
  if (!(object instanceof PdfArray)) return undefined;
  const values = object.asNumbers();
  if (!values.every(Number.isFinite)) return undefined;
  if (values.length === 1) return grayscale(values[0]);
  if (values.length === 3) return rgb(values[0], values[1], values[2]);
  if (values.length === 4) return cmyk(values[0], values[1], values[2], values[3]);
  return undefined;
}

export function colorComponents(color: PdfColor): number[] {
  if (color.type === ColorType.Grayscale) return [color.gray];
  if (color.type === ColorType.Cmyk) return [color.cyan, color.magenta, color.yellow, color.key];
  return [color.red, color.green, color.blue];
}

export function colorArray(context: PdfContext, color: PdfColor | undefined): PdfArray {
  return context.obj(color ? colorComponents(color) : []);
}

/** Fill operator for colour components as they appear in a dictionary (MK /BG, DA). */
export function fillOpFor(components: readonly number[]): string | undefined {
  const n = components.map(formatNumber).join(' ');
  if (components.length === 1) return `${n} g`;
  if (components.length === 3) return `${n} rg`;
  if (components.length === 4) return `${n} k`;
  return undefined;
}

export function strokeOpFor(components: readonly number[]): string | undefined {
  return fillOpFor(components)?.replace(/ (g|rg|k)$/, (_, op: string) => ` ${op.toUpperCase()}`);
}

/** Page index by page object number. */
export function pageIndexByObject(doc: PdfDocument): Map<number, number> {
  const map = new Map<number, number>();
  doc.getPages().forEach((page, index) => map.set(page.ref.objectNumber, index));
  return map;
}

/** The page an annotation dictionary sits on: its /P when that is a page, else the page whose /Annots holds it. */
export class AnnotationPageIndex {
  #byAnnot: Map<PdfDict, number> | null = null;
  #byObject: Map<number, number> | null = null;

  constructor(private readonly doc: PdfDocument) {}

  pageOf(annot: PdfDict): number | undefined {
    if (!this.#byAnnot) {
      this.#byAnnot = new Map();
      this.doc.getPages().forEach((page, index) => {
        const annots = page.node.lookupMaybe('Annots', PdfArray);
        if (!annots) return;
        const limit = Math.min(annots.size(), INTERACTIVE_LIMITS.maxAnnotationsPerPage);
        for (let i = 0; i < limit; i++) {
          const dict = this.doc.context.lookupMaybe(annots.get(i), PdfDict);
          if (dict && !this.#byAnnot!.has(dict)) this.#byAnnot!.set(dict, index);
        }
      });
    }
    const found = this.#byAnnot.get(annot);
    if (found !== undefined) return found;
    const p = annot.get('P');
    if (p instanceof PdfRef) {
      this.#byObject ??= pageIndexByObject(this.doc);
      return this.#byObject.get(p.objectNumber);
    }
    return undefined;
  }

  reset(): void {
    this.#byAnnot = null;
    this.#byObject = null;
  }
}

/** A page's /Annots array, made a direct array of the page (or the shared array it points to). */
export function pageAnnots(page: PdfPage, create: boolean): PdfArray | undefined {
  const existing = page.node.lookupMaybe('Annots', PdfArray);
  if (existing || !create) return existing;
  const fresh = new PdfArray(page.context);
  page.node.set('Annots', fresh);
  return fresh;
}

/** Removes every entry of an array that resolves to `target` (or is the reference `ref`). */
export function removeFromArray(
  context: PdfContext,
  array: PdfArray,
  target: PdfDict,
  ref?: PdfRef
): boolean {
  let removed = false;
  for (let i = array.size() - 1; i >= 0; i--) {
    const item = array.get(i);
    if (
      (ref && item === ref) ||
      (item instanceof PdfRef && ref && item.objectNumber === ref.objectNumber) ||
      context.lookup(item) === target
    ) {
      array.remove(i);
      removed = true;
    }
  }
  return removed;
}

/** A reference to the object, registering it when it is direct. */
export function refTo(context: PdfContext, object: PdfObject, existing?: PdfObject): PdfRef {
  if (existing instanceof PdfRef) return existing;
  return context.register(object);
}

/** A form XObject stream (registered) with the given bounding box, content and resources. */
export function formXObject(
  context: PdfContext,
  bbox: readonly [number, number, number, number],
  content: string | Uint8Array,
  resources?: PdfDict,
  matrix?: readonly number[]
): PdfRef {
  const stream = context.flateStream(content, {
    Type: 'XObject',
    Subtype: 'Form',
    FormType: 1,
    BBox: [...bbox],
    Matrix: matrix ? [...matrix] : undefined,
    Resources: resources ?? context.obj({}),
  });
  return context.register(stream);
}

export function numberOr(value: PdfObject | undefined, fallback: number): number {
  return value instanceof PdfNumber && Number.isFinite(value.value) ? value.value : fallback;
}

export function hasAnnotationFlag(flags: number, flag: AnnotationFlag): boolean {
  return (flags & flag) !== 0;
}

const SAFE_SCHEMES = ['http:', 'https:', 'mailto:', 'tel:'];

/**
 * Whether a link target uses a scheme a contract may carry: http, https, mailto or tel.
 * Whitespace and control characters are ignored first, as browsers do ("java\tscript:").
 */
export function isSafeUri(uri: string): boolean {
  let cleaned = '';
  for (const ch of uri) if (ch.charCodeAt(0) > 0x20 && ch.charCodeAt(0) !== 0x7f) cleaned += ch;
  cleaned = cleaned.toLowerCase();
  return SAFE_SCHEMES.some(scheme => cleaned.startsWith(scheme));
}

export function assertSafeUri(uri: string): void {
  if (!isSafeUri(uri))
    throw new RangeError(
      `Only http, https, mailto and tel links are written, not "${uri.slice(0, 40)}"`
    );
}
