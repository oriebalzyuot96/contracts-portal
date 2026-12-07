/** Finds signature fields in a document's AcroForm field tree, and the widgets of every field. */
import type { PdfDocument } from '../document';
import {
  PdfArray,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfRef,
  PdfString,
  type PdfObject,
} from '../objects';
import { FieldType } from '../enums/signatures-field-type.enum';
import type { FormFieldNode, SignatureFieldInfo } from '../types/signatures-fields.types';
import { SIGNATURE_LIMITS } from '../constants/signatures.constants';

function text(value: PdfObject | undefined): string | undefined {
  return value instanceof PdfString || value instanceof PdfHexString
    ? value.decodeText()
    : undefined;
}

/** Walks every terminal field of the AcroForm (cycles and depth cut off). */
export function walkFormFields(doc: PdfDocument): FormFieldNode[] {
  const context = doc.context;
  const form = doc.catalog.lookupMaybe('AcroForm', PdfDict);
  const fields = form?.lookupMaybe('Fields', PdfArray);
  if (!fields) return [];
  const out: FormFieldNode[] = [];
  const seen = new Set<number>();
  const seenDirect = new Set<PdfDict>();
  const stack: {
    item: PdfObject | undefined;
    parentName: string;
    parentType?: string;
    depth: number;
  }[] = [];
  for (let i = fields.size() - 1; i >= 0; i--)
    stack.push({ item: fields.get(i), parentName: '', depth: 0 });
  let visited = 0;
  while (stack.length) {
    const { item, parentName, parentType, depth } = stack.pop()!;
    if (++visited > SIGNATURE_LIMITS.maxVisitedObjects || depth > SIGNATURE_LIMITS.maxFieldDepth)
      continue;
    const ref = item instanceof PdfRef ? item : undefined;
    if (ref) {
      if (seen.has(ref.objectNumber)) continue;
      seen.add(ref.objectNumber);
    }
    const dict = context.lookupMaybe(item, PdfDict);
    if (!dict || seenDirect.has(dict)) continue;
    seenDirect.add(dict);
    const partial = text(dict.lookup('T'));
    const name =
      partial === undefined ? parentName : parentName ? `${parentName}.${partial}` : partial;
    const fieldType = dict.lookupMaybe('FT', PdfName)?.value ?? parentType;
    const kids = dict.lookupMaybe('Kids', PdfArray);
    const kidDicts = kids
      ? kids.asArray().map(k => ({
          ref: k instanceof PdfRef ? k : undefined,
          dict: context.lookupMaybe(k, PdfDict),
        }))
      : [];
    const childFields = kidDicts.filter(
      k => k.dict && (k.dict.has('T') || k.dict.has('FT') || k.dict.has('Kids'))
    );
    if (childFields.length) {
      for (let i = childFields.length - 1; i >= 0; i--)
        stack.push({
          item: childFields[i].ref ?? childFields[i].dict,
          parentName: name,
          parentType: fieldType,
          depth: depth + 1,
        });
      continue;
    }
    const widgets = kidDicts.length
      ? kidDicts.filter((k): k is { ref: PdfRef | undefined; dict: PdfDict } => !!k.dict)
      : [{ ref, dict }];
    out.push({ ref, dict, name, fieldType, widgets });
    if (out.length > SIGNATURE_LIMITS.maxSignatureFields * 20) break;
  }
  return out;
}

/** Signature fields (/FT /Sig), signed or not. */
export function findSignatureFields(doc: PdfDocument): SignatureFieldInfo[] {
  const out: SignatureFieldInfo[] = [];
  for (const field of walkFormFields(doc)) {
    if (field.fieldType !== FieldType.Signature) continue;
    const raw = field.dict.get('V');
    const signature = doc.context.lookupMaybe(raw, PdfDict);
    out.push({ ...field, signature, signatureRef: raw instanceof PdfRef ? raw : undefined });
    if (out.length >= SIGNATURE_LIMITS.maxSignatureFields) break;
  }
  return out;
}
