/** Works out what each object of a revision is for, from what references it in that revision. */
import type { PdfContext } from '../context';
import type { PdfDocument } from '../document';
import { PdfLimitError } from '../errors';
import {
  PdfArray,
  PdfDict,
  PdfHexString,
  PdfRef,
  PdfStream,
  PdfString,
  type PdfObject,
} from '../objects';
import { FieldLockAction } from '../enums/signatures-field-lock-action.enum';
import { FieldType } from '../enums/signatures-field-type.enum';
import { walkFormFields } from './fields';
import { SIGNATURE_LIMITS } from '../constants/signatures.constants';
import type { FieldLock, FieldRole, RevisionRoles } from '../types/signatures-modifications.types';

const BACK_REFERENCES: ReadonlySet<string> = new Set(['P', 'Parent']);
const CORE_SKIPPED: ReadonlySet<string> = new Set(['Annots', 'Metadata']);
const CATALOG_NON_CORE: ReadonlySet<string> = new Set(['AcroForm', 'DSS', 'Metadata', 'Perms']);

const refNumber = (object: PdfObject | undefined) =>
  object instanceof PdfRef ? object.objectNumber : -1;

/**
 * Object numbers referenced from `roots`, not following the keys in `skip`. A referenced number
 * counts even when no object is defined for it yet.
 */
export function collectReferences(
  context: PdfContext,
  roots: readonly (PdfObject | undefined)[],
  skip: ReadonlySet<string> = BACK_REFERENCES
): Set<number> {
  const found = new Set<number>();
  const stack = roots.filter((r): r is PdfObject => r !== undefined);
  let steps = 0;
  while (stack.length) {
    if (++steps > SIGNATURE_LIMITS.maxVisitedObjects)
      throw new PdfLimitError('Too many objects to classify changes after signing');
    const object = stack.pop()!;
    if (object instanceof PdfRef) {
      if (found.has(object.objectNumber)) continue;
      found.add(object.objectNumber);
      const target = context.getObject(object.objectNumber);
      if (target) stack.push(target);
    } else if (object instanceof PdfDict) {
      for (const [key, value] of object.rawEntries()) if (!skip.has(key)) stack.push(value);
    } else if (object instanceof PdfArray) {
      for (let i = 0; i < object.size(); i++) stack.push(object.get(i)!);
    } else if (object instanceof PdfStream) {
      stack.push(object.dict);
    }
  }
  return found;
}

function names(array: PdfArray | undefined): Set<string> {
  const out = new Set<string>();
  for (let i = 0; array && i < array.size() && i < 10_000; i++) {
    const item = array.lookup(i);
    if (item instanceof PdfString || item instanceof PdfHexString) out.add(item.decodeText());
  }
  return out;
}

function lockFrom(dict: PdfDict | undefined): FieldLock | undefined {
  if (!dict) return undefined;
  const action = dict.name('Action');
  const fields = names(dict.lookupMaybe('Fields', PdfArray));
  if (action === FieldLockAction.All) return { action: FieldLockAction.All, fields };
  if (action === FieldLockAction.Include) return { action: FieldLockAction.Include, fields };
  if (action === FieldLockAction.Exclude) return { action: FieldLockAction.Exclude, fields };
  return undefined;
}

/** The lock a signed signature field puts on other fields: its FieldMDP transform, else its /Lock. */
function lockOf(field: PdfDict, signature: PdfDict): FieldLock | undefined {
  const references = signature.lookupMaybe('Reference', PdfArray);
  for (let i = 0; references && i < references.size() && i < 16; i++) {
    const reference = references.lookupMaybe(i, PdfDict);
    if (reference?.name('TransformMethod') !== 'FieldMDP') continue;
    const lock = lockFrom(reference.lookupMaybe('TransformParams', PdfDict));
    if (lock) return lock;
  }
  return lockFrom(field.lookupMaybe('Lock', PdfDict));
}

export function isLocked(locks: readonly FieldLock[], name: string): boolean {
  const listed = (lock: FieldLock) =>
    [...lock.fields].some(field => name === field || name.startsWith(`${field}.`));
  return locks.some(lock => {
    if (lock.action === FieldLockAction.All) return true;
    return lock.action === FieldLockAction.Include ? listed(lock) : !listed(lock);
  });
}

export function buildRevisionRoles(doc: PdfDocument): RevisionRoles {
  const ctx = doc.context;
  const catalog = doc.catalog;
  const trailer = ctx.trailerInfo;
  const form = catalog.lookupMaybe('AcroForm', PdfDict);

  const coreRoots: PdfObject[] = [];
  for (const [key, value] of catalog.rawEntries())
    if (!CATALOG_NON_CORE.has(key)) coreRoots.push(value);
  const core = collectReferences(ctx, coreRoots, CORE_SKIPPED);

  const fields = new Map<number, FieldRole>();
  const fieldAppearance = new Map<number, FieldRole>();
  const signatureDicts = new Set<number>();
  const locks: FieldLock[] = [];
  for (const field of walkFormFields(doc)) {
    const signature = field.fieldType === FieldType.Signature;
    const value = signature ? ctx.lookupMaybe(field.dict.get('V'), PdfDict) : undefined;
    const role: FieldRole = { name: field.name, signature, signed: !!value };
    if (value) {
      const valueRef = refNumber(field.dict.get('V'));
      if (valueRef >= 0) signatureDicts.add(valueRef);
      const lock = lockOf(field.dict, value);
      if (lock) locks.push(lock);
    }
    if (field.ref) fields.set(field.ref.objectNumber, role);
    for (const widget of field.widgets) {
      if (widget.ref) fields.set(widget.ref.objectNumber, role);
      for (const n of collectReferences(ctx, [widget.dict.get('AP')]))
        if (!fieldAppearance.has(n)) fieldAppearance.set(n, role);
    }
  }

  const pages = new Set<number>();
  const annotsArrays = new Set<number>();
  const annotationRoots: PdfObject[] = [];
  for (const page of doc.getPages()) {
    pages.add(page.ref.objectNumber);
    const raw = page.node.get('Annots');
    if (raw instanceof PdfRef) annotsArrays.add(raw.objectNumber);
    const annots = ctx.lookupMaybe(raw, PdfArray);
    for (let i = 0; annots && i < annots.size(); i++) {
      const item = annots.get(i)!;
      if (!fields.has(refNumber(item))) annotationRoots.push(item);
    }
  }

  return {
    catalog: refNumber(trailer.Root),
    info: refNumber(trailer.Info),
    metadata: refNumber(catalog.get('Metadata')),
    reachable: collectReferences(ctx, [trailer.Root, trailer.Info], new Set()),
    core,
    pages,
    annotsArrays,
    annotations: collectReferences(ctx, annotationRoots),
    acroForm: refNumber(catalog.get('AcroForm')),
    fieldsArray: refNumber(form?.get('Fields')),
    fields,
    fieldAppearance,
    formResources: collectReferences(ctx, [form?.get('DR')]),
    dss: collectReferences(ctx, [catalog.get('DSS')]),
    infoReachable: collectReferences(ctx, [trailer.Info]),
    signatureDicts,
    locks,
  };
}
