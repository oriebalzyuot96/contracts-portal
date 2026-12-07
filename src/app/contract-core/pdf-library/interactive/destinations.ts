/**
 * Destinations (ISO 32000-1 12.3.2): explicit page destinations, named destinations in the
 * catalog's /Names /Dests tree and in the older /Dests dictionary.
 */
import type { PdfDocument } from '../document';
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNull,
  PdfNumber,
  PdfRef,
  PdfString,
  type PdfObject,
} from '../objects';
import { pageIndexByObject, textOf } from './shared';
import { readNameTree, readNameTreeEntries, writeNameTree } from './trees';
import type { NameTreeKey } from '../types/interactive-trees.types';
import { FitType } from '../enums/interactive-fit-type.enum';
import type {
  DestinationInput,
  PageDestination,
  PageDestinationInput,
  ResolvedDestination,
} from '../types/interactive-destinations.types';

const FIT_TYPES: readonly string[] = Object.values(FitType);

function explicit(
  doc: PdfDocument,
  array: PdfArray,
  pages: Map<number, number>
): PageDestination | undefined {
  const target = array.get(0);
  let pageIndex: number | undefined;
  if (target instanceof PdfRef) pageIndex = pages.get(target.objectNumber);
  else if (target instanceof PdfNumber && Number.isInteger(target.value)) pageIndex = target.value;
  if (pageIndex === undefined || pageIndex < 0 || pageIndex >= doc.getPageCount()) return undefined;
  const fitName = array.lookupMaybe(1, PdfName)?.value as FitType | undefined;
  const fit = fitName && FIT_TYPES.includes(fitName) ? fitName : FitType.Fit;
  const args: (number | null)[] = [];
  for (let i = 2; i < Math.min(array.size(), 6); i++) {
    const value = array.lookup(i);
    args.push(value instanceof PdfNumber && Number.isFinite(value.value) ? value.value : null);
  }
  return { pageIndex, fit, args };
}

/**
 * Resolves a destination value (an array, a name or string naming one, or a dictionary with /D),
 * following named destinations at most a few hops.
 */
export function resolveDestination(
  doc: PdfDocument,
  value: PdfObject | undefined,
  pages = pageIndexByObject(doc),
  named?: Map<string, PdfObject>
): ResolvedDestination | undefined {
  let current = doc.context.lookup(value);
  for (let hops = 0; hops < 4 && current !== undefined; hops++) {
    if (current instanceof PdfArray) return explicit(doc, current, pages);
    if (current instanceof PdfDict) {
      current = current.lookup('D');
      continue;
    }
    const name = textOf(current);
    if (name === undefined) return undefined;
    named ??= namedDestinationMap(doc);
    const target = named.get(name);
    if (target === undefined) return { name, unresolved: true };
    current = doc.context.lookup(target);
  }
  return undefined;
}

/** Named destinations from both places, the /Names /Dests tree winning over the old /Dests dictionary. */
export function namedDestinationMap(doc: PdfDocument): Map<string, PdfObject> {
  const map = new Map<string, PdfObject>();
  const old = doc.catalog.lookupMaybe('Dests', PdfDict);
  if (old) for (const [key, value] of old.rawEntries()) map.set(key, value);
  const names = doc.catalog.lookupMaybe('Names', PdfDict);
  if (names)
    for (const [key, value] of readNameTree(doc.context, names.get('Dests')).entries)
      map.set(key, value);
  return map;
}

/** Every named destination resolved to a page (names whose target is not a page are left out). */
export function getNamedDestinations(doc: PdfDocument): Map<string, PageDestination> {
  const pages = pageIndexByObject(doc);
  const named = namedDestinationMap(doc);
  const out = new Map<string, PageDestination>();
  for (const [name, value] of named) {
    const resolved = resolveDestination(doc, value, pages, named);
    if (resolved && !('unresolved' in resolved)) out.set(name, resolved);
  }
  return out;
}

/** The PDF array for a page destination. */
export function buildDestination(doc: PdfDocument, input: PageDestinationInput): PdfArray {
  const page = doc.getPage(input.pageIndex);
  const fit = input.fit ?? FitType.Xyz;
  let args = input.args;
  if (!args) {
    if (fit === FitType.Xyz) args = [input.left ?? null, input.top ?? null, input.zoom ?? null];
    else if (fit === FitType.FitH || fit === FitType.FitBH) args = [input.top ?? null];
    else if (fit === FitType.FitV || fit === FitType.FitBV) args = [input.left ?? null];
    else args = [];
  }
  return doc.context.obj([
    page.ref,
    PdfName.of(fit),
    ...args.map(v => (v === null || v === undefined ? PdfNull : PdfNumber.of(v))),
  ]);
}

/** The value to store for a destination: an array, or a string naming a named destination. */
export function destinationValue(doc: PdfDocument, input: DestinationInput): PdfObject {
  return 'name' in input ? PdfString.of(input.name) : buildDestination(doc, input);
}

function namesDict(doc: PdfDocument): PdfDict {
  const existing = doc.catalog.lookupMaybe('Names', PdfDict);
  if (existing) return existing;
  const names = doc.context.obj({});
  doc.catalog.set('Names', names);
  return names;
}

/** Adds (or replaces) a named destination in the /Names /Dests tree. */
export function setNamedDestination(
  doc: PdfDocument,
  name: string,
  destination: PageDestinationInput
): void {
  const names = namesDict(doc);
  const current: [NameTreeKey, PdfObject][] = readNameTreeEntries(doc.context, names.get('Dests'))
    .entries.filter(entry => entry.name !== name)
    .map(entry => [entry.key, entry.value]);
  current.push([name, doc.context.register(buildDestination(doc, destination))]);
  names.set('Dests', doc.context.register(writeNameTree(doc.context, current)));
  doc.catalog.lookupMaybe('Dests', PdfDict)?.delete(name);
}

/** Removes a named destination from both places; true when it existed. */
export function removeNamedDestination(doc: PdfDocument, name: string): boolean {
  let removed = doc.catalog.lookupMaybe('Dests', PdfDict)?.delete(name) ?? false;
  const names = doc.catalog.lookupMaybe('Names', PdfDict);
  if (names?.has('Dests')) {
    const entries = readNameTreeEntries(doc.context, names.get('Dests')).entries;
    const kept = entries.filter(entry => entry.name !== name);
    if (kept.length !== entries.length) {
      removed = true;
      const tree = writeNameTree(
        doc.context,
        kept.map(entry => [entry.key, entry.value])
      );
      if (kept.length) names.set('Dests', doc.context.register(tree));
      else names.delete('Dests');
    }
  }
  return removed;
}
