import type { PdfDocument } from '../document';
import { PdfArray, PdfDict, PdfRef, type PdfObject } from '../objects';

/**
 * Takes the signature fields out of a part split from a signed file: after the split the
 * signature no longer covers the bytes it was made over, so the part must not list it.
 */
export function removeSignatureFields(part: PdfDocument): void {
  const context = part.context;
  const roots = new Set<number>();
  for (const page of part.getPages()) {
    const annots = page.node.lookupMaybe('Annots', PdfArray);
    if (!annots) continue;
    for (let i = annots.size() - 1; i >= 0; i--) {
      const item = annots.get(i);
      const widget = item === undefined ? undefined : context.lookupMaybe(item, PdfDict);
      if (!widget || widget.name('Subtype') !== 'Widget') continue;
      let ref: PdfRef | undefined = item instanceof PdfRef ? item : undefined;
      let field: PdfDict = widget;
      let type = field.name('FT');
      for (let depth = 0; depth < 32; depth++) {
        const parent: PdfObject | undefined = field.get('Parent');
        const parentDict = context.lookupMaybe(parent, PdfDict);
        if (!(parent instanceof PdfRef) || !parentDict) break;
        ref = parent;
        field = parentDict;
        type ??= field.name('FT');
      }
      if (type !== 'Sig') continue;
      annots.remove(i);
      if (ref) roots.add(ref.objectNumber);
    }
  }
  const form = part.catalog.lookupMaybe('AcroForm', PdfDict);
  const fields = form?.lookupMaybe('Fields', PdfArray);
  if (!form || !fields) return;
  for (let i = fields.size() - 1; i >= 0; i--) {
    const entry = fields.get(i);
    if (entry instanceof PdfRef && roots.has(entry.objectNumber)) fields.remove(i);
  }
  if (roots.size) form.delete('SigFlags');
}
