/**
 * What changed after a signed revision: the signed prefix is loaded as its own document, every
 * object whose value differs between it and the final file is found (whatever the later index
 * sections claim), and each is sorted into a kind by the role it had when it was signed. Anything
 * that cannot be analysed with certainty is reported as `unknown`, never as unmodified.
 */
import type { PdfContext } from '../context';
import type { XrefEntry } from '../types/context.types';
import { PdfDocument } from '../document';
import { XrefEntryKind } from '../enums/xref-entry-kind.enum';
import { PdfEncryptedError, PdfLimitError, PdfParseError, PdfTypeError } from '../errors';
import { sameObject } from '../incremental';
import { PdfArray, PdfDict } from '../objects';
import { ChangeClassifier } from './change-classifier';
import { ChangeKind } from '../enums/signatures-change-kind.enum';
import { DocMdpPermission } from '../enums/signatures-doc-mdp-permission.enum';
import { ModificationStatus } from '../enums/signatures-modification-status.enum';
import { SIGNATURE_LIMITS } from '../constants/signatures.constants';
import type { ModificationOptions, ModificationReport } from '../types/signatures-modifications.types';
import { buildRevisionRoles } from './revision-roles';

/**
 * Kinds of change a DocMDP permission leaves open. Without a certification only FieldMDP locks
 * restrict form and annotation changes. Changes to the signed pages and locked fields are never
 * in the list.
 */
export function allowedKindsFor(permission: DocMdpPermission | undefined): ChangeKind[] {
  if (permission === DocMdpPermission.NoChanges) return [ChangeKind.Dss];
  const kinds = [ChangeKind.Dss, ChangeKind.Signature, ChangeKind.FormFill, ChangeKind.Metadata];
  return permission === DocMdpPermission.FormFillAndSign
    ? kinds
    : [...kinds, ChangeKind.Annotation];
}

/** The DocMDP P value from a signature dictionary's /Reference entries, if it certifies. */
export function docMdpPermissionOf(signature: PdfDict | undefined): DocMdpPermission | undefined {
  const refs = signature?.lookupMaybe('Reference', PdfArray);
  if (!refs) return undefined;
  for (let i = 0; i < refs.size() && i < 16; i++) {
    const ref = refs.lookupMaybe(i, PdfDict);
    if (ref?.name('TransformMethod') !== 'DocMDP') continue;
    const p = ref.lookupMaybe('TransformParams', PdfDict)?.number('P') ?? 2;
    return p === DocMdpPermission.NoChanges || p === DocMdpPermission.Annotate
      ? p
      : DocMdpPermission.FormFillAndSign;
  }
  return undefined;
}

function onlyPadding(bytes: Uint8Array, from: number): boolean {
  for (let i = from; i < bytes.length; i++) {
    const b = bytes[i];
    if (b !== 0x0a && b !== 0x0d && b !== 0x20 && b !== 0x09 && b !== 0x00 && b !== 0x0c)
      return false;
  }
  return true;
}

function sameEntry(a: XrefEntry | undefined, b: XrefEntry | undefined): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === XrefEntryKind.Offset && b.kind === XrefEntryKind.Offset)
    return a.offset === b.offset && a.generation === b.generation;
  if (a.kind === XrefEntryKind.Compressed && b.kind === XrefEntryKind.Compressed)
    return a.stream === b.stream && a.index === b.index;
  return a.kind === XrefEntryKind.Free;
}

/**
 * Whether both revisions read the object from the same bytes, so it cannot differ: the same file
 * offset, or the same slot of an object stream that itself sits at the same offset in both.
 */
function sameSource(n: number, revision: PdfContext, final: PdfContext): boolean {
  const before = revision.xrefEntries().get(n);
  const after = final.xrefEntries().get(n);
  if (!sameEntry(before, after) || !before) return false;
  if (before.kind === XrefEntryKind.Offset) return true;
  if (before.kind !== XrefEntryKind.Compressed) return true;
  const container = revision.xrefEntries().get(before.stream);
  return (
    container?.kind === XrefEntryKind.Offset &&
    sameEntry(container, final.xrefEntries().get(before.stream))
  );
}

function isReadError(error: unknown): error is Error {
  return (
    error instanceof PdfParseError ||
    error instanceof PdfLimitError ||
    error instanceof PdfEncryptedError ||
    error instanceof PdfTypeError
  );
}

/**
 * Compares the document with its revision ending at `signedEnd` (the end of the signature's byte
 * range). Never throws for a damaged file; the report says `unknown` instead.
 */
export async function analyzeModifications(
  finalDoc: PdfDocument,
  bytes: Uint8Array,
  signedEnd: number,
  options: ModificationOptions = {}
): Promise<ModificationReport> {
  const allowedKinds = options.allowedKinds ?? allowedKindsFor(options.permission);
  const base = { docMdpPermission: options.permission, allowedKinds };
  if (signedEnd >= bytes.length || onlyPadding(bytes, signedEnd))
    return { ...base, status: ModificationStatus.Unmodified, revisionsAfter: 0, changes: [] };
  const revisionsAfter = finalDoc.loadReport?.sections.filter(s => s >= signedEnd).length ?? 0;
  const unknown = (reason: string, changes: ModificationReport['changes'] = []) => ({
    ...base,
    status: ModificationStatus.Unknown,
    revisionsAfter,
    changes,
    reason,
  });
  if (!finalDoc.loadReport || finalDoc.loadReport.startXref < 0 || finalDoc.repairs.length)
    return unknown(
      'The file had to be repaired to be read, so what its later revisions changed cannot be established'
    );
  try {
    const revision = await PdfDocument.load(bytes.subarray(0, signedEnd), {
      updateMetadata: false,
      ignoreEncryption: true,
    });
    if (!revision.loadReport || revision.loadReport.startXref < 0)
      return unknown('The signed revision has no readable cross-reference index');
    const finalCtx = finalDoc.context;
    const revCtx = revision.context;
    const classifier = new ChangeClassifier(
      finalDoc,
      revision,
      buildRevisionRoles(revision),
      buildRevisionRoles(finalDoc)
    );
    classifier.trailer();
    const numbers = new Set<number>([
      ...revCtx.xrefEntries().keys(),
      ...finalCtx.xrefEntries().keys(),
    ]);
    if (numbers.size > SIGNATURE_LIMITS.maxVisitedObjects)
      return unknown('Too many objects to compare with the signed revision');
    for (const n of numbers) {
      if (sameSource(n, revCtx, finalCtx)) continue;
      const before = revCtx.getObject(n);
      const after = finalCtx.getObject(n);
      if (before === undefined) {
        if (after !== undefined) classifier.added(n, after);
      } else if (after === undefined || !sameObject(before, after)) {
        classifier.changed(n, before, after);
      }
    }
    if (finalDoc.repairs.length || revision.repairs.length)
      return unknown(
        'Objects were not where the index says, so what later revisions changed cannot be established',
        classifier.changes
      );
    const allowed = [...classifier.kinds].every(kind => allowedKinds.includes(kind));
    return {
      ...base,
      status: allowed ? ModificationStatus.Allowed : ModificationStatus.Disallowed,
      revisionsAfter,
      changes: classifier.changes,
    };
  } catch (error) {
    if (isReadError(error)) return unknown(`The revisions could not be compared: ${error.message}`);
    throw error;
  }
}
