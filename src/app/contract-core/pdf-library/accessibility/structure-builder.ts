/**
 * Builds the logical structure of a tagged PDF while content is drawn: structure elements
 * (headings, paragraphs, lists, tables, figures, links, form fields) in reading order, marked
 * content sequences (BDC/EMC with MCIDs) tying drawn content to them, the parent tree readers
 * use to go from content back to structure, and artifacts for content that is not part of the
 * document's meaning (running headers and footers, page numbers, stamps, decorations).
 */
import type { PdfDocument } from '../document';
import { StructureType } from '../enums/structure-type.enum';
import {
  PdfArray,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfNumber,
  PdfRef,
  type PdfObject,
} from '../objects';
import type { PdfPage } from '../page';
import type { ElementOptions, StructureOptions } from '../types/accessibility.types';
import type { OpenElement } from '../models/accessibility-open-element.model';
/** Characters that would end a PDF name or string token; escaped when used in properties. */
const textString = (text: string) => PdfHexString.fromText(text).toString();

export class StructureBuilder {
  readonly #doc: PdfDocument;
  readonly #rootRef: PdfRef;
  readonly #stack: OpenElement[] = [];
  /** Page → its /StructParents key and the element of each MCID on it. */
  readonly #pages = new Map<PdfPage, { key: number; elements: PdfRef[] }>();
  /** /StructParent keys of annotations (links, widgets) → their element. */
  readonly #objects = new Map<number, PdfRef>();
  #nextKey = 0;

  constructor(doc: PdfDocument, options: StructureOptions) {
    this.#doc = doc;
    const context = doc.context;
    this.#rootRef = context.nextRef();
    const document = this.#element(StructureType.Document, { lang: options.lang }, this.#rootRef);
    this.#stack.push(document);
    context.assign(this.#rootRef, context.obj({ Type: 'StructTreeRoot', K: [document.ref] }));
    doc.catalog.set('StructTreeRoot', this.#rootRef);
    doc.catalog.set('MarkInfo', context.obj({ Marked: true }));
    doc.setLanguage(options.lang);
    if (options.title) doc.setTitle(options.title, { showInWindowTitleBar: true });
  }

  #element(type: StructureType, options: ElementOptions, parent: PdfRef): OpenElement {
    const context = this.#doc.context;
    const kids = new PdfArray(context);
    const dict = context.obj({ Type: 'StructElem', S: type, P: parent, K: kids });
    if (options.lang) dict.set('Lang', PdfHexString.fromText(options.lang));
    if (options.alt !== undefined) dict.set('Alt', PdfHexString.fromText(options.alt));
    if (options.actualText !== undefined)
      dict.set('ActualText', PdfHexString.fromText(options.actualText));
    if (options.title) dict.set('T', PdfHexString.fromText(options.title));
    if (options.scope) dict.set('A', context.obj({ O: 'Table', Scope: options.scope }));
    const ref = context.register(dict);
    return { ref, dict, kids };
  }

  get #current(): OpenElement {
    return this.#stack[this.#stack.length - 1];
  }

  /** Opens a grouping element (a section, list, table, row) under the current one. */
  begin(type: StructureType, options: ElementOptions = {}): PdfRef {
    const element = this.#element(type, options, this.#current.ref);
    this.#current.kids.push(element.ref);
    this.#stack.push(element);
    return element.ref;
  }

  /** Closes the element opened last. The document element itself stays open. */
  end(): void {
    if (this.#stack.length > 1) this.#stack.pop();
  }

  #pageEntry(page: PdfPage): { key: number; elements: PdfRef[] } {
    let entry = this.#pages.get(page);
    if (!entry) {
      entry = { key: this.#nextKey++, elements: [] };
      this.#pages.set(page, entry);
    }
    return entry;
  }

  /**
   * Draws content as a new element of `type` under the current element: whatever `draw` puts on
   * the page is wrapped in a marked-content sequence with the element's MCID.
   */
  mark(page: PdfPage, type: StructureType, options: ElementOptions, draw: () => void): PdfRef {
    const element = this.#element(type, options, this.#current.ref);
    this.#current.kids.push(element.ref);
    const entry = this.#pageEntry(page);
    const mcid = entry.elements.length;
    entry.elements.push(element.ref);
    element.dict.set('Pg', page.ref);
    element.kids.push(PdfNumber.of(mcid));
    const properties =
      options.actualText !== undefined ? ` /ActualText ${textString(options.actualText)}` : '';
    page.pushOperators(`/${type} <</MCID ${mcid}${properties}>> BDC`);
    draw();
    page.pushOperators('EMC');
    return element.ref;
  }

  /** Draws content that is not part of the document's meaning (pagination, stamps, decoration). */
  artifact(page: PdfPage, draw: () => void, kind = 'Pagination'): void {
    page.pushOperators(`/Artifact <</Type /${kind}>> BDC`);
    draw();
    page.pushOperators('EMC');
  }

  /** Ties an annotation (a link or a form widget) to a new element through an object reference. */
  annotation(
    page: PdfPage,
    annotation: PdfRef,
    type: StructureType.Link | StructureType.Form,
    options: ElementOptions = {}
  ): PdfRef {
    const context = this.#doc.context;
    const element = this.#element(type, options, this.#current.ref);
    this.#current.kids.push(element.ref);
    element.dict.set('Pg', page.ref);
    element.kids.push(context.obj({ Type: 'OBJR', Obj: annotation, Pg: page.ref }));
    const key = this.#nextKey++;
    this.#objects.set(key, element.ref);
    const dict = context.lookupMaybe(annotation, PdfDict);
    dict?.set('StructParent', PdfNumber.of(key));
    if (dict && options.alt) dict.set('Contents', PdfHexString.fromText(options.alt));
    return element.ref;
  }

  /** Writes the parent tree and ties each page to it; call once all content is drawn. */
  finish(): void {
    const context = this.#doc.context;
    const nums: PdfObject[] = [];
    const entries: [number, PdfObject][] = [];
    for (const [page, entry] of this.#pages) {
      page.node.set('StructParents', PdfNumber.of(entry.key));
      page.node.set('Tabs', PdfName.of('S'));
      entries.push([entry.key, new PdfArray(context, entry.elements)]);
    }
    for (const [key, element] of this.#objects) entries.push([key, element]);
    for (const [key, value] of entries.sort((a, b) => a[0] - b[0]))
      nums.push(PdfNumber.of(key), value);
    const root = context.lookup(this.#rootRef, PdfDict);
    root.set('ParentTree', context.register(context.obj({ Nums: nums })));
    root.set('ParentTreeNextKey', PdfNumber.of(this.#nextKey));
  }
}
