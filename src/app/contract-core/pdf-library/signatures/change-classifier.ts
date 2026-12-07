/**
 * Sorts each object a later revision added, replaced or removed into a kind of change. An object
 * that existed in the signed revision is judged by the role it had there (page tree, content,
 * resources, form field, annotation, validation data, metadata), whatever it was turned into; an
 * object that did not exist is judged by what references it now, and the object doing the
 * referencing is judged by its own signed role.
 */
import type { PdfDocument } from '../document';
import { sameObject } from '../incremental';
import { PdfArray, PdfDict, PdfRef, PdfStream, serialize, type PdfObject } from '../objects';
import { ChangeAction } from '../enums/signatures-change-action.enum';
import { ChangeKind } from '../enums/signatures-change-kind.enum';
import { SIGNATURE_LIMITS } from '../constants/signatures.constants';
import type { DocumentChange, FieldRole, RevisionRoles } from '../types/signatures-modifications.types';
import { isLocked } from './revision-roles';

const SIGNING_KEYS: ReadonlySet<string> = new Set(['V', 'AP', 'AS', 'F', 'M']);
const FILLING_KEYS: ReadonlySet<string> = new Set(['V', 'AP', 'AS', 'M', 'I', 'RV']);
const FORM_SETUP_KEYS: ReadonlySet<string> = new Set(['DR', 'DA', 'NeedAppearances']);
const VALIDATION_KEYS: ReadonlySet<string> = new Set(['DSS', 'Extensions', 'Version']);

function itemKey(item: PdfObject): string {
  return item instanceof PdfRef ? item.tag : serialize(item).slice(0, 4096);
}

function listDiff(
  before: PdfArray | undefined,
  after: PdfArray | undefined
): { added: PdfObject[]; removed: PdfObject[] } {
  const remaining = new Map<string, PdfObject[]>();
  for (const item of before?.asArray() ?? []) {
    const key = itemKey(item);
    remaining.set(key, [...(remaining.get(key) ?? []), item]);
  }
  const added: PdfObject[] = [];
  for (const item of after?.asArray() ?? []) {
    const bucket = remaining.get(itemKey(item));
    if (bucket?.length) bucket.pop();
    else added.push(item);
  }
  return { added, removed: [...remaining.values()].flat() };
}

function changedKeys(before: PdfDict, after: PdfDict): string[] {
  const keys = new Set<string>();
  for (const [key, value] of before.rawEntries())
    if (!sameObject(value, after.get(key))) keys.add(key);
  for (const [key] of after.rawEntries()) if (!before.has(key)) keys.add(key);
  return [...keys];
}

const dictOf = (object: PdfObject | undefined) =>
  object instanceof PdfStream ? object.dict : object instanceof PdfDict ? object : undefined;

const refNumber = (object: PdfObject | undefined) =>
  object instanceof PdfRef ? object.objectNumber : -1;

export class ChangeClassifier {
  readonly changes: DocumentChange[] = [];
  /** Every kind seen, including those of changes past the reporting cap. */
  readonly kinds = new Set<ChangeKind>();

  constructor(
    private readonly finalDoc: PdfDocument,
    private readonly revision: PdfDocument,
    private readonly signed: RevisionRoles,
    private readonly final: RevisionRoles
  ) {}

  add(objectNumber: number, action: ChangeAction, kind: ChangeKind, detail: string): void {
    this.kinds.add(kind);
    if (this.changes.length < SIGNATURE_LIMITS.maxReportedChanges)
      this.changes.push({ objectNumber, action, kind, detail });
  }

  /** Differences in the trailer itself. */
  trailer(): void {
    if (this.signed.catalog !== this.final.catalog)
      this.add(
        this.final.catalog,
        ChangeAction.Changed,
        ChangeKind.Other,
        'the trailer points at another document catalog'
      );
    const before = this.revision.context.trailerInfo.Encrypt;
    const after = this.finalDoc.context.trailerInfo.Encrypt;
    if (!sameObject(before, after))
      this.add(0, ChangeAction.Changed, ChangeKind.Other, 'the encryption dictionary changed');
  }

  #locked(role: FieldRole): boolean {
    return !role.signature && isLocked(this.signed.locks, role.name);
  }

  /** Whether the field of `dict` holds a signature in the final revision (/V is inherited). */
  #signedNow(dict: PdfDict | undefined): boolean {
    let node = dict;
    for (let depth = 0; node && depth < SIGNATURE_LIMITS.maxFieldDepth; depth++) {
      if (node.has('V')) return !!node.lookupMaybe('V', PdfDict);
      node = node.lookupMaybe('Parent', PdfDict);
    }
    return false;
  }

  #fieldChange(n: number, role: FieldRole, key: string, signedNow: boolean): void {
    if (this.#locked(role))
      return this.add(
        n,
        ChangeAction.Changed,
        ChangeKind.LockedField,
        `locked field "${role.name}" changed (/${key})`
      );
    if (role.signature) {
      if (role.signed)
        return this.add(
          n,
          ChangeAction.Changed,
          ChangeKind.Other,
          `signed signature field "${role.name}" changed (/${key})`
        );
      if (signedNow && SIGNING_KEYS.has(key))
        return this.add(
          n,
          ChangeAction.Changed,
          ChangeKind.Signature,
          `signature field "${role.name}" signed (/${key})`
        );
      return this.add(
        n,
        ChangeAction.Changed,
        ChangeKind.Other,
        `unsigned signature field "${role.name}" changed (/${key})`
      );
    }
    if (FILLING_KEYS.has(key))
      return this.add(
        n,
        ChangeAction.Changed,
        ChangeKind.FormFill,
        `field "${role.name}" filled (/${key})`
      );
    this.add(n, ChangeAction.Changed, ChangeKind.Other, `field "${role.name}" /${key} changed`);
  }

  #annotsGrowth(n: number, before: PdfArray | undefined, after: PdfArray | undefined): void {
    const { added, removed } = listDiff(before, after);
    for (const item of removed) {
      const role = this.signed.fields.get(refNumber(item));
      if (role)
        this.add(n, ChangeAction.Changed, ChangeKind.Other, `widget of "${role.name}" removed`);
      else this.add(n, ChangeAction.Changed, ChangeKind.Annotation, 'annotation removed');
    }
    for (const item of added) {
      const role = this.final.fields.get(refNumber(item));
      if (!role) {
        const subtype = this.finalDoc.context.lookupMaybe(item, PdfDict)?.name('Subtype');
        this.add(
          n,
          ChangeAction.Changed,
          ChangeKind.Annotation,
          `${subtype ?? 'untyped'} annotation added`
        );
      } else if (role.signature && role.signed) {
        this.add(n, ChangeAction.Changed, ChangeKind.Signature, 'signature widget added');
      } else {
        this.add(n, ChangeAction.Changed, ChangeKind.Other, `widget of "${role.name}" added`);
      }
    }
  }

  #fieldsGrowth(n: number, before: PdfArray | undefined, after: PdfArray | undefined): void {
    const { added, removed } = listDiff(before, after);
    for (const item of removed) {
      const role = this.signed.fields.get(refNumber(item));
      const what = role?.signed ? `signature field "${role.name}"` : 'form field';
      this.add(n, ChangeAction.Changed, ChangeKind.Other, `${what} removed`);
    }
    for (const item of added) {
      const role = this.final.fields.get(refNumber(item));
      if (role?.signature && role.signed)
        this.add(n, ChangeAction.Changed, ChangeKind.Signature, 'signature field added');
      else this.add(n, ChangeAction.Changed, ChangeKind.Other, 'form field added');
    }
  }

  #acroFormDiff(n: number, before: PdfDict | undefined, after: PdfDict | undefined): void {
    if (!after) return this.add(n, ChangeAction.Changed, ChangeKind.Other, 'form removed');
    const keys = before ? changedKeys(before, after) : [...after.rawEntries()].map(([k]) => k);
    for (const key of keys) {
      if (key === 'Fields')
        this.#fieldsGrowth(
          n,
          before ? this.revision.context.lookupMaybe(before.get('Fields'), PdfArray) : undefined,
          this.finalDoc.context.lookupMaybe(after.get('Fields'), PdfArray)
        );
      else if (key === 'SigFlags')
        this.add(n, ChangeAction.Changed, ChangeKind.Signature, 'signature flags set');
      else if (FORM_SETUP_KEYS.has(key))
        this.add(n, ChangeAction.Changed, ChangeKind.FormFill, `form /${key} changed`);
      else this.add(n, ChangeAction.Changed, ChangeKind.Other, `form /${key} changed`);
    }
  }

  #catalogDiff(n: number, before: PdfDict, after: PdfDict): void {
    for (const key of changedKeys(before, after)) {
      if (VALIDATION_KEYS.has(key))
        this.add(n, ChangeAction.Changed, ChangeKind.Dss, `catalog /${key} changed`);
      else if (key === 'AcroForm')
        this.#acroFormDiff(
          n,
          this.revision.context.lookupMaybe(before.get('AcroForm'), PdfDict),
          this.finalDoc.context.lookupMaybe(after.get('AcroForm'), PdfDict)
        );
      else if (key === 'Metadata')
        this.add(n, ChangeAction.Changed, ChangeKind.Metadata, 'catalog /Metadata changed');
      else this.add(n, ChangeAction.Changed, ChangeKind.Other, `catalog /${key} changed`);
    }
  }

  #pageDiff(n: number, before: PdfDict, after: PdfDict): void {
    for (const key of changedKeys(before, after)) {
      if (key === 'Annots')
        this.#annotsGrowth(
          n,
          this.revision.context.lookupMaybe(before.get('Annots'), PdfArray),
          this.finalDoc.context.lookupMaybe(after.get('Annots'), PdfArray)
        );
      else this.add(n, ChangeAction.Changed, ChangeKind.Other, `page /${key} changed`);
    }
  }

  #appearanceChange(n: number, role: FieldRole): void {
    if (this.#locked(role))
      return this.add(
        n,
        ChangeAction.Changed,
        ChangeKind.LockedField,
        `appearance of locked field "${role.name}" changed`
      );
    if (!role.signature)
      return this.add(n, ChangeAction.Changed, ChangeKind.FormFill, 'field appearance changed');
    this.add(
      n,
      ChangeAction.Changed,
      ChangeKind.Other,
      `appearance of signature field "${role.name}" changed in place`
    );
  }

  /** An object of the signed revision whose value is different (or gone) in the final one. */
  changed(n: number, before: PdfObject, after: PdfObject | undefined): void {
    const s = this.signed;
    const beforeDict = dictOf(before);
    const afterDict = after instanceof PdfDict ? after : undefined;
    const action = after === undefined ? ChangeAction.Deleted : ChangeAction.Changed;
    const other = (detail: string) => this.add(n, action, ChangeKind.Other, detail);

    if (n === s.catalog) {
      if (before instanceof PdfDict && afterDict) return this.#catalogDiff(n, before, afterDict);
      return other('document catalog replaced');
    }
    if (s.pages.has(n)) {
      if (before instanceof PdfDict && afterDict) return this.#pageDiff(n, before, afterDict);
      return other('page replaced');
    }
    const field = s.fields.get(n);
    if (field) {
      if (!(before instanceof PdfDict) || !afterDict)
        return other(`field "${field.name}" replaced`);
      const signedNow = this.#signedNow(afterDict);
      for (const key of changedKeys(before, afterDict)) this.#fieldChange(n, field, key, signedNow);
      return;
    }
    if (n === s.acroForm)
      return this.#acroFormDiff(n, before instanceof PdfDict ? before : undefined, afterDict);
    if (n === s.fieldsArray || s.annotsArrays.has(n)) {
      const old = before instanceof PdfArray ? before : undefined;
      const now = after instanceof PdfArray ? after : undefined;
      if (!now) return other('list of fields or annotations replaced');
      return n === s.fieldsArray
        ? this.#fieldsGrowth(n, old, now)
        : this.#annotsGrowth(n, old, now);
    }
    if (s.signatureDicts.has(n)) return other('an existing signature dictionary was changed');
    if (s.core.has(n))
      return other(
        before instanceof PdfStream
          ? 'a stream of the signed pages was replaced'
          : `an object of the signed pages was replaced (${beforeDict?.name('Type') ?? 'untyped'})`
      );
    if (s.annotations.has(n))
      return this.add(n, action, ChangeKind.Annotation, 'existing annotation changed');
    const appearance = s.fieldAppearance.get(n);
    if (appearance) return this.#appearanceChange(n, appearance);
    if (s.formResources.has(n))
      return this.add(n, action, ChangeKind.FormFill, 'form resources changed');
    if (s.dss.has(n)) return this.add(n, action, ChangeKind.Dss, 'validation data changed');
    if (n === s.metadata) return this.add(n, action, ChangeKind.Metadata, 'XMP metadata changed');
    if (n === s.info || s.infoReachable.has(n))
      return this.add(n, action, ChangeKind.Metadata, 'document information changed');
    if (s.reachable.has(n)) return other('object changed');
    if (after !== undefined) this.added(n, after);
  }

  /** An object the signed revision did not have, or had without anything pointing at it. */
  added(n: number, object: PdfObject): void {
    const f = this.final;
    const add = (kind: ChangeKind, detail: string) => this.add(n, ChangeAction.Added, kind, detail);
    if (this.signed.reachable.has(n))
      return add(ChangeKind.Other, 'an object the signed revision referenced was defined later');
    if (f.signatureDicts.has(n)) {
      const timestamp = dictOf(object)?.name('Type') === 'DocTimeStamp';
      return add(ChangeKind.Signature, timestamp ? 'document timestamp added' : 'signature added');
    }
    const role = f.fields.get(n) ?? f.fieldAppearance.get(n);
    if (role) {
      if (role.signature)
        return role.signed
          ? add(ChangeKind.Signature, 'signature field or appearance added')
          : add(
              ChangeKind.Other,
              `unsigned signature field "${role.name}" or its appearance added`
            );
      if (f.fields.has(n)) return add(ChangeKind.Other, 'form field added');
      return this.#locked(role)
        ? add(ChangeKind.LockedField, `appearance of locked field "${role.name}" added`)
        : add(ChangeKind.FormFill, 'field appearance added');
    }
    if (f.dss.has(n)) return add(ChangeKind.Dss, 'validation data added');
    if (f.formResources.has(n)) return add(ChangeKind.FormFill, 'form resources added');
    if (f.annotations.has(n)) return add(ChangeKind.Annotation, 'annotation added');
    if (n === f.metadata || f.infoReachable.has(n))
      return add(ChangeKind.Metadata, 'metadata added');
    if (!f.reachable.has(n)) return;
    add(ChangeKind.Other, object instanceof PdfStream ? 'stream added' : 'object added');
  }
}
