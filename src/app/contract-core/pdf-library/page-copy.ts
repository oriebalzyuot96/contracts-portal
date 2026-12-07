/** Copying pages from another document into a context, one batch at a time. */
import { yieldToEventLoop } from './byte-writer';
import type { PdfContext } from './context';
import { ObjectCopier } from './copier';
import { PdfArray, PdfDict, PdfHexString, PdfRef, PdfString, type PdfObject } from './objects';
import type { PdfPage } from './page';
import { inheritedAttributes } from './page-tree';

/**
 * Copies `pages` of `source` into `target`. `memo` (source object number to target reference)
 * is shared by every batch from the same source, so fonts and images are copied once. Each page
 * gets its own annotations; links between pages of the batch point at the copies.
 */
export async function copyForeignPages(
  source: PdfContext,
  target: PdfContext,
  memo: Map<number, PdfRef>,
  pages: readonly PdfPage[]
): Promise<{ ref: PdfRef; node: PdfDict }[]> {
  const copier = new ObjectCopier(source, target, memo);
  const refs = pages.map(() => target.nextRef());
  const batch = new Map<number, PdfRef>();
  pages.forEach((page, i) => {
    if (!batch.has(page.ref.objectNumber)) batch.set(page.ref.objectNumber, refs[i]);
  });
  const copies: { ref: PdfRef; node: PdfDict }[] = [];
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    for (const annot of page.node.lookupMaybe('Annots', PdfArray)?.asArray() ?? []) {
      if (annot instanceof PdfRef) memo.delete(annot.objectNumber);
    }
    const own = new Map(batch);
    own.set(page.ref.objectNumber, refs[i]);
    const node = copier.copyPage(page.node, inheritedAttributes(page), own);
    target.assign(refs[i], node);
    copies.push({ ref: refs[i], node });
    if (i % 500 === 499) await yieldToEventLoop();
  }
  for (const sourceNumber of batch.keys()) memo.delete(sourceNumber);
  return copies;
}

/** Whether the document carries signatures: SigFlags, permissions, or a signed signature field. */
export function hasSignatures(context: PdfContext, catalog: PdfDict): boolean {
  const form = catalog.lookupMaybe('AcroForm', PdfDict);
  if (((form?.number('SigFlags') ?? 0) & 1) === 1 || catalog.lookupMaybe('Perms', PdfDict))
    return true;
  const stack = (form?.lookupMaybe('Fields', PdfArray)?.asArray() ?? []).map(field => ({
    field,
    depth: 0,
  }));
  for (let seen = 0; stack.length && seen < 10_000; seen++) {
    const { field, depth } = stack.pop()!;
    const dict = context.lookupMaybe(field, PdfDict);
    if (!dict) continue;
    if (dict.name('FT') === 'Sig' && dict.lookupMaybe('V', PdfDict)) return true;
    if (depth < 8) {
      for (const kid of dict.lookupMaybe('Kids', PdfArray)?.asArray() ?? [])
        stack.push({ field: kid, depth: depth + 1 });
    }
  }
  return false;
}

/**
 * Makes form fields that came with copied pages part of the target's form: each copied widget's
 * root field joins /AcroForm /Fields (renamed on a name clash), and the source form's default
 * resources and appearance are carried over when the target has none.
 */
export function mergeFormFields(
  source: PdfContext,
  target: PdfContext,
  memo: Map<number, PdfRef>,
  sourceCatalog: PdfDict,
  targetCatalog: PdfDict,
  pages: readonly PdfDict[]
): void {
  const roots = new Map<number, PdfRef>();
  for (const page of pages) {
    for (const item of page.lookupMaybe('Annots', PdfArray)?.asArray() ?? []) {
      let ref: PdfRef | undefined = item instanceof PdfRef ? item : undefined;
      const widget = target.lookupMaybe(item, PdfDict);
      if (!widget || widget.name('Subtype') !== 'Widget') continue;
      let field: PdfDict = widget;
      for (let depth = 0; depth < 32; depth++) {
        const parent: PdfObject | undefined = field.get('Parent');
        const parentDict: PdfDict | undefined = target.lookupMaybe(parent, PdfDict);
        if (!(parent instanceof PdfRef) || !parentDict) break;
        ref = parent;
        field = parentDict;
      }
      if (ref && (field.has('FT') || field.has('T'))) roots.set(ref.objectNumber, ref);
    }
  }
  if (!roots.size) return;
  const form = targetCatalog.lookupMaybe('AcroForm', PdfDict) ?? target.obj({ Fields: [] });
  targetCatalog.set('AcroForm', form);
  const fields = form.lookupMaybe('Fields', PdfArray) ?? target.obj([]);
  form.set('Fields', fields);
  const names = new Set<string>();
  for (const existing of fields.asArray()) {
    const name = target.lookupMaybe(existing, PdfDict)?.lookup('T');
    if (name) names.add(String(name));
  }
  for (const ref of roots.values()) {
    if (fields.asArray().includes(ref)) continue;
    const field = target.lookup(ref, PdfDict);
    const name = field.lookup('T');
    if (name && names.has(String(name))) {
      let n = 2;
      while (names.has(`${String(name)}_${n}`)) n++;
      field.set('T', PdfHexString.fromText(`${decodeName(name)}_${n}`));
    }
    names.add(String(field.lookup('T')));
    fields.push(ref);
  }
  const sourceForm = sourceCatalog.lookupMaybe('AcroForm', PdfDict);
  if (sourceForm) {
    const copier = new ObjectCopier(source, target, memo);
    for (const key of ['DR', 'DA']) {
      const value = sourceForm.get(key);
      if (value !== undefined && !form.has(key)) form.set(key, copier.copy(value));
    }
  }
}

function decodeName(value: PdfObject): string {
  return value instanceof PdfString || value instanceof PdfHexString
    ? value.decodeText()
    : String(value);
}
