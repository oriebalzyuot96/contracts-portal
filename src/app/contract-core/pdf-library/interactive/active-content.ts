/**
 * Active content: actions that run JavaScript, launch files, submit or import data, open
 * other files or unsafe URIs, additional-action triggers (/AA), document-level scripts and XFA.
 * `findActiveContent` reports them; `removeActiveContent` strips them from the document.
 */
import type { PdfDocument } from '../document';
import { PdfArray, PdfDict, type PdfObject } from '../objects';
import type { ActiveContentFinding } from '../types/interactive-active-content.types';
import { ActiveContentKind } from '../enums/interactive-active-content-kind.enum';
import { PdfForm } from './form';
import { isSafeUri, pageAnnots, textOf } from './shared';
import { INTERACTIVE_LIMITS } from '../constants/interactive-2.constants';
import { readNameTree } from './trees';

const MAX_CHAIN = 1000;

const KIND_BY_ACTION: Readonly<Record<string, ActiveContentKind>> = {
  JavaScript: ActiveContentKind.JavaScript,
  RichMediaExecute: ActiveContentKind.JavaScript,
  Launch: ActiveContentKind.Launch,
  SubmitForm: ActiveContentKind.SubmitForm,
  ImportData: ActiveContentKind.ImportData,
  GoToR: ActiveContentKind.ExternalFile,
  GoToE: ActiveContentKind.ExternalFile,
  Rendition: ActiveContentKind.Rendition,
};

class Scanner {
  readonly findings: ActiveContentFinding[] = [];
  readonly #seenActions = new Set<PdfDict>();

  constructor(
    readonly doc: PdfDocument,
    readonly remove: boolean
  ) {}

  /** The kind of one action dictionary, or undefined when it is harmless. */
  #kindOf(action: PdfDict): { kind: ActiveContentKind; detail?: string } | undefined {
    const type = action.name('S') ?? '';
    if (type === 'URI') {
      const uri = textOf(action.lookup('URI')) ?? '';
      return isSafeUri(uri)
        ? undefined
        : { kind: ActiveContentKind.UnsafeUri, detail: uri.slice(0, 80) };
    }
    const kind = KIND_BY_ACTION[type];
    if (!kind) return undefined;
    const target = textOf(action.lookup('F')) ?? textOf(action.lookup('URL'));
    return { kind, detail: target?.slice(0, 80) };
  }

  /**
   * Inspects an action and its /Next chain. Returns true when the action itself is active (the
   * caller removes the entry); an active action further down the chain is cut off at its /Next.
   */
  action(value: PdfObject | undefined, location: string): boolean {
    const context = this.doc.context;
    const first = context.lookupMaybe(value, PdfDict);
    if (!first) return false;
    let firstActive = false;
    const queue: [PdfDict, PdfDict | undefined][] = [[first, undefined]];
    for (let steps = 0; queue.length && steps < MAX_CHAIN; steps++) {
      const [action, owner] = queue.shift()!;
      if (this.#seenActions.has(action)) continue;
      this.#seenActions.add(action);
      const found = this.#kindOf(action);
      if (found) {
        this.findings.push({ ...found, location, action: action.name('S') });
        if (action === first) firstActive = true;
        else if (this.remove && owner) owner.delete('Next');
        if (this.remove) continue;
      }
      const next = context.lookup(action.get('Next'));
      const items = next instanceof PdfArray ? next.asArray() : next ? [next] : [];
      for (const item of items) {
        const dict = context.lookupMaybe(item, PdfDict);
        if (dict) queue.push([dict, action]);
      }
    }
    return firstActive;
  }

  /** An /A entry: removed when active. */
  actionEntry(owner: PdfDict, key: string, location: string): void {
    if (this.action(owner.get(key), `${location} /${key}`) && this.remove) owner.delete(key);
  }

  /** An /AA dictionary: reported, its actions inspected, and removed as a whole. */
  additionalActions(owner: PdfDict, location: string): void {
    const aa = owner.lookupMaybe('AA', PdfDict);
    if (!aa) return;
    this.findings.push({ kind: ActiveContentKind.AdditionalActions, location: `${location} /AA` });
    for (const [trigger, action] of aa.rawEntries())
      this.action(action, `${location} /AA /${trigger}`);
    if (this.remove) owner.delete('AA');
  }
}

function scanOutline(scanner: Scanner): void {
  const doc = scanner.doc;
  const root = doc.catalog.lookupMaybe('Outlines', PdfDict);
  if (!root) return;
  const seen = new Set<PdfDict>([root]);
  const stack: (PdfObject | undefined)[] = [root.get('First')];
  while (stack.length && seen.size < INTERACTIVE_LIMITS.maxOutlineItems) {
    const node = doc.context.lookupMaybe(stack.pop(), PdfDict);
    if (!node || seen.has(node)) continue;
    seen.add(node);
    scanner.actionEntry(node, 'A', `outline "${textOf(node.lookup('Title')) ?? ''}"`);
    stack.push(node.get('Next'), node.get('First'));
  }
}

function scan(doc: PdfDocument, remove: boolean): ActiveContentFinding[] {
  const scanner = new Scanner(doc, remove);
  const catalog = doc.catalog;
  scanner.actionEntry(catalog, 'OpenAction', 'catalog');
  scanner.additionalActions(catalog, 'catalog');
  const names = catalog.lookupMaybe('Names', PdfDict);
  if (names?.has('JavaScript')) {
    for (const [name] of readNameTree(doc.context, names.get('JavaScript')).entries) {
      scanner.findings.push({
        kind: ActiveContentKind.JavaScript,
        location: '/Names /JavaScript',
        detail: name.slice(0, 80),
      });
    }
    if (remove) names.delete('JavaScript');
  }
  const acroForm = catalog.lookupMaybe('AcroForm', PdfDict);
  if (acroForm?.has('XFA')) {
    scanner.findings.push({ kind: ActiveContentKind.Xfa, location: 'catalog /AcroForm /XFA' });
    if (remove) acroForm.delete('XFA');
  }
  doc.getPages().forEach((page, pageIndex) => {
    const where = `page ${pageIndex + 1}`;
    scanner.additionalActions(page.node, where);
    const annots = pageAnnots(page, false);
    const limit = Math.min(annots?.size() ?? 0, INTERACTIVE_LIMITS.maxAnnotationsPerPage);
    for (let i = 0; i < limit; i++) {
      const annot = doc.context.lookupMaybe(annots!.get(i), PdfDict);
      if (!annot) continue;
      scanner.actionEntry(annot, 'A', `${where} annotation ${i + 1}`);
      scanner.additionalActions(annot, `${where} annotation ${i + 1}`);
    }
  });
  const fieldNodes = new Set<PdfDict>();
  for (const field of PdfForm.of(doc).getFields())
    for (const node of field.chain) fieldNodes.add(node);
  for (const node of fieldNodes)
    scanner.additionalActions(node, `field "${textOf(node.lookup('T')) ?? ''}"`);
  scanOutline(scanner);
  return scanner.findings;
}

/** Every piece of active content in the document. */
export function findActiveContent(doc: PdfDocument): ActiveContentFinding[] {
  return scan(doc, false);
}

/**
 * Removes active content: active actions (and active links in harmless action chains),
 * every /AA, document-level JavaScript and XFA. Harmless actions (GoTo, safe URIs, Named) stay.
 * Returns what was removed.
 */
export function removeActiveContent(doc: PdfDocument): ActiveContentFinding[] {
  return scan(doc, true);
}
