/**
 * Removes redacted terms from the document-level places text is kept: /Info, XMP (document and
 * page), outline titles, page labels, form field values, annotation contents on every page and
 * embedded file names and descriptions. All changes go through the redaction plan.
 */
import type { PdfContext } from '../context';
import { decodeStream } from '../filters/decode';
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfHexString,
  PdfRef,
  PdfStream,
  PdfString,
  type PdfObject,
} from '../objects';
import { ScrubTarget } from '../enums/content-scrub-target.enum';
import { plainDict, type RedactionPlan } from './redact-plan';
import type { RedactionReport } from '../types/content-redact.types';
import { scrubStringObject, scrubXml, type TermMatcher } from './scrub';

const MAX_ITEMS = 100_000;

export class DocumentScrubber {
  readonly #seen = new Set<PdfObject>();

  constructor(
    readonly context: PdfContext,
    readonly plan: RedactionPlan,
    readonly matcher: TermMatcher,
    readonly report: RedactionReport
  ) {}

  #count(target: ScrubTarget, location: string): void {
    this.report.scrubbed[target]++;
    if (this.report.scrubbedLocations.length < 500) this.report.scrubbedLocations.push(location);
  }

  /** Scrubs string values of `keys` in a dictionary; returns whether any changed. */
  #keys(dict: PdfDict, keys: readonly string[]): boolean {
    let changed = false;
    for (const key of keys) {
      const value = this.context.lookup(dict.get(key));
      if (value instanceof PdfArray) {
        const items = value
          .asArray()
          .map(item => scrubStringObject(item, this.context, this.matcher) ?? item);
        if (items.some((item, i) => item !== value.get(i))) {
          this.plan.set(dict, key, new PdfArray(this.context, items));
          changed = true;
        }
        continue;
      }
      const clean = scrubStringObject(value, this.context, this.matcher);
      if (clean) {
        this.plan.set(dict, key, clean);
        changed = true;
      }
    }
    return changed;
  }

  #xmp(owner: PdfDict, label: string): void {
    const metadata = owner.lookupMaybe('Metadata', PdfStream);
    if (!metadata) return;
    let xml: string;
    try {
      xml = new TextDecoder('utf-8', { fatal: true }).decode(decodeStream(metadata));
    } catch {
      return;
    }
    const cleaned = scrubXml(xml, this.matcher);
    if (cleaned === xml) return;
    this.plan.set(
      owner,
      'Metadata',
      this.plan.add(
        PdfStream.plain(plainDict(this.context, metadata), new TextEncoder().encode(cleaned), false)
      )
    );
    this.#count(ScrubTarget.Xmp, label);
  }

  /** Visits the entries of a number or name tree (cycles and depth bounded). */
  #tree(
    root: PdfDict | undefined,
    key: string,
    visit: (pairs: PdfArray, index: number, owner: PdfDict) => void
  ): void {
    const stack: { node: PdfDict; depth: number }[] = root ? [{ node: root, depth: 0 }] : [];
    const seen = new Set<PdfDict>();
    while (stack.length) {
      const { node, depth } = stack.pop()!;
      if (seen.has(node) || depth > 32) continue;
      seen.add(node);
      const pairs = node.lookupMaybe(key, PdfArray);
      if (pairs)
        for (let i = 0; i + 1 < pairs.size() && i < MAX_ITEMS; i += 2) visit(pairs, i, node);
      for (const kid of node.lookupMaybe('Kids', PdfArray)?.asArray() ?? []) {
        const dict = this.context.lookupMaybe(kid, PdfDict);
        if (dict) stack.push({ node: dict, depth: depth + 1 });
      }
    }
  }

  info(): void {
    const info = this.context.lookupMaybe(this.context.trailerInfo.Info, PdfDict);
    if (!info) return;
    for (const [key] of info.rawEntries())
      if (this.#keys(info, [key])) this.#count(ScrubTarget.Info, `Info/${key}`);
  }

  metadata(catalog: PdfDict, page: PdfDict): void {
    this.#xmp(catalog, 'XMP');
    this.#xmp(page, 'Page XMP');
  }

  outlines(catalog: PdfDict): void {
    const root = catalog.lookupMaybe('Outlines', PdfDict);
    const stack: PdfObject[] = root?.get('First') ? [root.get('First')!] : [];
    let visited = 0;
    while (stack.length && visited++ < MAX_ITEMS) {
      const ref = stack.pop()!;
      const item = this.context.lookupMaybe(ref, PdfDict);
      if (!item || this.#seen.has(item)) continue;
      this.#seen.add(item);
      if (this.#keys(item, ['Title'])) this.#count(ScrubTarget.Outline, 'Outline');
      for (const key of ['Next', 'First']) {
        const next = item.get(key);
        if (next) stack.push(next);
      }
    }
  }

  pageLabels(catalog: PdfDict): void {
    this.#tree(catalog.lookupMaybe('PageLabels', PdfDict), 'Nums', (pairs, i) => {
      const label = this.context.lookupMaybe(pairs.get(i + 1), PdfDict);
      if (label && this.#keys(label, ['P'])) this.#count(ScrubTarget.PageLabel, 'PageLabel');
    });
  }

  fields(catalog: PdfDict): void {
    const form = catalog.lookupMaybe('AcroForm', PdfDict);
    const stack: { item: PdfObject; depth: number }[] = (
      form?.lookupMaybe('Fields', PdfArray)?.asArray() ?? []
    ).map(item => ({ item, depth: 0 }));
    let visited = 0;
    while (stack.length && visited++ < MAX_ITEMS) {
      const { item, depth } = stack.pop()!;
      const field = this.context.lookupMaybe(item, PdfDict);
      if (!field || this.#seen.has(field) || depth > 32) continue;
      this.#seen.add(field);
      const kids = field.lookupMaybe('Kids', PdfArray)?.asArray() ?? [];
      if (this.#keys(field, ['V', 'DV', 'RV', 'TU'])) {
        this.#count(
          ScrubTarget.FormField,
          `Field ${field.lookupMaybe('T', PdfString)?.decodeText() ?? field.lookupMaybe('T', PdfHexString)?.decodeText() ?? ''}`.trim()
        );
        if (field.has('AP')) this.plan.delete(field, 'AP');
        for (const kid of kids) {
          const widget = this.context.lookupMaybe(kid, PdfDict);
          if (widget?.has('AP')) this.plan.delete(widget, 'AP');
        }
        if (form) this.plan.set(form, 'NeedAppearances', PdfBool.True);
      }
      for (const kid of kids) stack.push({ item: kid, depth: depth + 1 });
    }
  }

  #fileSpec(spec: PdfDict | undefined, label: string): void {
    if (
      spec &&
      !this.#seen.has(spec) &&
      (this.#seen.add(spec), this.#keys(spec, ['F', 'UF', 'Desc']))
    )
      this.#count(ScrubTarget.EmbeddedFile, label);
  }

  annotations(catalog: PdfDict): void {
    const stack: { node: PdfObject | undefined; depth: number }[] = [
      { node: catalog.get('Pages'), depth: 0 },
    ];
    const seen = new Set<number>();
    let visited = 0;
    while (stack.length && visited++ < MAX_ITEMS) {
      const { node, depth } = stack.pop()!;
      if (node instanceof PdfRef) {
        if (seen.has(node.objectNumber)) continue;
        seen.add(node.objectNumber);
      }
      const dict = this.context.lookupMaybe(node, PdfDict);
      if (!dict || depth > 64) continue;
      const kids = dict.lookupMaybe('Kids', PdfArray);
      if (kids) {
        for (const kid of kids.asArray()) stack.push({ node: kid, depth: depth + 1 });
        continue;
      }
      for (const item of dict.lookupMaybe('Annots', PdfArray)?.asArray() ?? []) {
        const annot = this.context.lookupMaybe(item, PdfDict);
        if (!annot || this.#seen.has(annot)) continue;
        this.#seen.add(annot);
        if (this.#keys(annot, ['Contents', 'RC', 'Subj', 'T'])) {
          this.#count(
            ScrubTarget.AnnotationContents,
            `Annotation ${annot.name('Subtype') ?? ''}`.trim()
          );
          if (annot.name('Subtype') !== 'Widget' && annot.has('AP')) this.plan.delete(annot, 'AP');
        }
        this.#fileSpec(annot.lookupMaybe('FS', PdfDict), 'FileAttachment');
      }
    }
  }

  embeddedFiles(catalog: PdfDict): void {
    const tree = catalog.lookupMaybe('Names', PdfDict)?.lookupMaybe('EmbeddedFiles', PdfDict);
    const edited = new Map<PdfDict, PdfObject[]>();
    this.#tree(tree, 'Names', (pairs, i, owner) => {
      const key = scrubStringObject(pairs.get(i), this.context, this.matcher);
      if (key) {
        let items = edited.get(owner);
        if (!items) edited.set(owner, (items = pairs.asArray()));
        items[i] = key;
        this.plan.set(owner, 'Names', new PdfArray(this.context, items));
        this.#count(ScrubTarget.EmbeddedFile, 'EmbeddedFiles name');
      }
      this.#fileSpec(this.context.lookupMaybe(pairs.get(i + 1), PdfDict), 'EmbeddedFile');
    });
  }
}
