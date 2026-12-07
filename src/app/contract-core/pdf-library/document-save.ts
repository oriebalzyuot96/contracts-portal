/**
 * Planning a document save before anything is written: whether the requested mode is possible,
 * which objects an incremental update appends, whether that update touches what the file's
 * signatures cover beyond the changes signing workflows allow (form filling, annotations,
 * validation data, metadata), and the identifier and version of a full rewrite.
 */
import type { PdfContext } from './context';
import { PdfSaveErrorCode } from './enums/save-error-code.enum';
import { SaveMode } from './enums/save-mode.enum';
import { PdfSaveError } from './errors';
import { changedObjects, sameObject } from './incremental';
import type { LoadReport } from './types/loader.types';
import { PDF_LIMITS } from './constants/limits.constants';
import { PdfArray, PdfDict, PdfHexString, PdfRef, PdfStream, type PdfObject } from './objects';
import { randomBytes } from './security/ciphers';
import type { SaveOptions } from './types/document.types';
import type { SaveRequest } from './models/document-save-save-request.model';

/** Page keys an incremental update of a signed file may change: its annotations and tab order. */
const PAGE_KEYS_ALLOWED: ReadonlySet<string> = new Set(['Annots', 'Tabs']);
/** Keys not followed when collecting what a page shows: back references and annotations. */
const NOT_FOLLOWED: ReadonlySet<string> = new Set(['Parent', 'P', 'Annots']);
const MAX_VISITED = 1_000_000;
const MAX_LISTED = 8;
/** The mode the options ask for, or a {@link PdfSaveError} when it cannot be honoured. */
export function requestedSaveMode(
  context: PdfContext,
  options: SaveOptions,
  request: SaveRequest
): SaveMode {
  if (options.mode === SaveMode.Incremental && !request.canSaveIncrementally)
    throw new PdfSaveError(
      'This document was not read from an intact file, so it cannot be saved incrementally',
      PdfSaveErrorCode.IncrementalUnavailable
    );
  const fullOnly = context.fullRewriteReason;
  if (fullOnly && options.mode === SaveMode.Incremental)
    throw new PdfSaveError(
      `An incremental save would keep the original bytes (${fullOnly}); save in full`,
      PdfSaveErrorCode.KeepsRemovedContent
    );
  if (
    request.signed &&
    !options.allowBreakingSignatures &&
    (fullOnly || options.mode === SaveMode.Full)
  )
    throw new PdfSaveError(
      'A full save invalidates the signatures of this file; pass allowBreakingSignatures to rewrite it',
      PdfSaveErrorCode.WouldInvalidateSignatures
    );
  if (fullOnly) return SaveMode.Full;
  return options.mode ?? (request.signed ? SaveMode.Incremental : SaveMode.Full);
}

/** The object as the file has it: re-read when it was changed, else the loaded one. */
function original(
  context: PdfContext,
  changed: ReadonlyMap<number, PdfObject | undefined>,
  objectNumber: number
): PdfObject | undefined {
  if (!context.hasXrefEntry(objectNumber)) return undefined;
  return changed.has(objectNumber)
    ? context.parseOriginal(objectNumber)
    : context.getObject(objectNumber);
}

/**
 * Objects of the file that make up its pages as signed: page tree nodes, and everything page
 * content and resources reference (annotations excluded). Read from the file's own version of
 * each changed object, so an edit cannot hide what an object was.
 */
function signedPageObjects(
  context: PdfContext,
  changed: ReadonlyMap<number, PdfObject | undefined>
): { tree: Set<number>; shown: Set<number>; pagesRoot: PdfObject | undefined } {
  const tree = new Set<number>();
  const shown = new Set<number>();
  const rootNumber =
    context.trailerInfo.Root instanceof PdfRef ? context.trailerInfo.Root.objectNumber : -1;
  const catalog = original(context, changed, rootNumber);
  const pagesRoot = catalog instanceof PdfDict ? catalog.get('Pages') : undefined;
  const nodes: { item: PdfObject | undefined; depth: number }[] = [{ item: pagesRoot, depth: 0 }];
  const content: PdfObject[] = [];
  while (nodes.length) {
    const { item, depth } = nodes.pop()!;
    if (!(item instanceof PdfRef) || tree.has(item.objectNumber)) continue;
    if (depth > PDF_LIMITS.maxPageTreeDepth) continue;
    tree.add(item.objectNumber);
    const node = original(context, changed, item.objectNumber);
    if (!(node instanceof PdfDict)) continue;
    for (const [key, value] of node.rawEntries()) {
      if (key === 'Kids') {
        const kids =
          value instanceof PdfRef ? original(context, changed, value.objectNumber) : value;
        if (value instanceof PdfRef) tree.add(value.objectNumber);
        if (kids instanceof PdfArray)
          for (let i = 0; i < kids.size(); i++) nodes.push({ item: kids.get(i), depth: depth + 1 });
      } else if (!NOT_FOLLOWED.has(key)) {
        content.push(value);
      }
    }
  }
  let visited = 0;
  while (content.length && ++visited < MAX_VISITED) {
    const object = content.pop()!;
    if (object instanceof PdfRef) {
      if (shown.has(object.objectNumber) || tree.has(object.objectNumber)) continue;
      shown.add(object.objectNumber);
      const target = original(context, changed, object.objectNumber);
      if (target) content.push(target);
    } else if (object instanceof PdfDict) {
      for (const [key, value] of object.rawEntries())
        if (!NOT_FOLLOWED.has(key)) content.push(value);
    } else if (object instanceof PdfArray) {
      for (let i = 0; i < object.size(); i++) content.push(object.get(i)!);
    } else if (object instanceof PdfStream) {
      content.push(object.dict);
    }
  }
  return { tree, shown, pagesRoot };
}

/** Whether a page tree node changed in more than its annotations. */
function nodeChanged(before: PdfObject | undefined, after: PdfObject | undefined): boolean {
  if (!(before instanceof PdfDict) || !(after instanceof PdfDict))
    return !sameObject(before, after);
  const keys = new Set([...before.rawEntries()].map(([key]) => key));
  for (const [key] of after.rawEntries()) keys.add(key);
  for (const key of keys)
    if (!PAGE_KEYS_ALLOWED.has(key) && !sameObject(before.get(key), after.get(key))) return true;
  return false;
}

/**
 * Object numbers among `changed` that alter what the signed pages show or which pages there are:
 * content streams, resources, page boxes and rotation, the page tree. Form filling, annotations,
 * validation data and metadata are not among them.
 */
export function signedContentChanges(
  context: PdfContext,
  changed: ReadonlyMap<number, PdfObject | undefined>
): number[] {
  const { tree, shown, pagesRoot } = signedPageObjects(context, changed);
  const out: number[] = [];
  const catalog = context.lookupMaybe(context.trailerInfo.Root, PdfDict);
  if (!sameObject(catalog?.get('Pages'), pagesRoot)) out.push(refNumber(context.trailerInfo.Root));
  for (const [objectNumber, current] of changed) {
    if (!context.hasXrefEntry(objectNumber)) continue;
    if (shown.has(objectNumber)) out.push(objectNumber);
    else if (tree.has(objectNumber) && nodeChanged(context.parseOriginal(objectNumber), current))
      out.push(objectNumber);
  }
  return out;
}

const refNumber = (object: PdfObject | undefined) =>
  object instanceof PdfRef ? object.objectNumber : -1;

/** Throws when an incremental update would change what the signatures of the file cover. */
export function assertSignedContentKept(
  context: PdfContext,
  changed: ReadonlyMap<number, PdfObject | undefined>
): void {
  const touched = signedContentChanges(context, changed);
  if (!touched.length) return;
  const listed = touched.slice(0, MAX_LISTED).join(', ');
  throw new PdfSaveError(
    `This change edits signed page content or the page tree (objects ${listed}${
      touched.length > MAX_LISTED ? ', ...' : ''
    }), which invalidates the signatures; pass allowBreakingSignatures to save it anyway`,
    PdfSaveErrorCode.WouldInvalidateSignatures
  );
}

/**
 * The objects an incremental update appends, or null when the save is a full rewrite: asked
 * for, impossible, or what `auto` chooses for this many changes.
 */
export function incrementalChanges(
  context: PdfContext,
  requested: SaveMode,
  canSaveIncrementally: boolean,
  choose: (changed: number) => SaveMode
): Map<number, PdfObject | undefined> | null {
  if (requested === SaveMode.Full || !canSaveIncrementally) return null;
  const changed = changedObjects(context);
  return requested === SaveMode.Auto && choose(changed.size) === SaveMode.Full ? null : changed;
}

/** A full rewrite keeps the first file identifier and gives this version a new second one. */
export function refreshDocumentId(context: PdfContext): void {
  const id = context.lookupMaybe(context.trailerInfo.ID, PdfArray);
  if (context.trailerInfo.Encrypt && id) return;
  const first = id?.get(0) ?? PdfHexString.fromBytes(randomBytes(16));
  context.trailerInfo.ID = new PdfArray(context, [first, PdfHexString.fromBytes(randomBytes(16))]);
}

/** The header version of a full rewrite: 1.7, or the file's own when it is newer. */
export function outputVersion(report: LoadReport | null): string {
  return report && report.version > '1.7' ? report.version : '1.7';
}
