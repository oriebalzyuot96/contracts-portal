import { Block, newParagraph, objectShapes, Paragraph, ShapeInfo, walkParagraphs } from './model';
import { Note, NoteKind, NotePart, PartType, StoryPart } from './document.types';
import { DocxPackage } from './package';
import { writeBlocks } from './serializer';
import { declareW14 } from './text-effects';
import {
  attr,
  child,
  childrenNamed,
  make,
  numAttr,
  onOff,
  parseXml,
  R_NS,
  W_NS,
  withProp,
} from './xml';

export const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
export const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};
export const SVG = 'image/svg+xml';

/** Reads a blob as a data: URL. */
export function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** FNV-1a hash of bytes, as eight hex digits. */
export function fnv(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** A new footnotes or endnotes part holding only the separator notes Word expects. */
export function newNotePart(kind: NoteKind): NotePart {
  const tag = `${kind}s`;
  const sep = [
    ['-1', 'separator', 'separator'],
    ['0', 'continuationSeparator', 'continuationSeparator'],
  ]
    .map(
      ([id, type, mark]) =>
        `<w:${kind} w:type="${type}" w:id="${id}"><w:p><w:r><w:${mark}/></w:r></w:p></w:${kind}>`
    )
    .join('');
  return {
    path: `word/${tag}.xml`,
    root: parseXml(`<w:${tag} xmlns:w="${W_NS}" xmlns:r="${R_NS}">${sep}</w:${tag}>`),
    isNew: true,
    dirty: true,
  };
}

/** Adds an empty note with its reference mark paragraph, and marks its part for writing. */
export function addNote(
  parts: Partial<Record<NoteKind, NotePart>>,
  notes: Map<string, Note>,
  kind: NoteKind,
  bidi: boolean
): { key: string; id: string } {
  const part = (parts[kind] ??= newNotePart(kind));
  part.dirty = true;
  const prefix = kind === 'footnote' ? 'fn' : 'en';
  let max = 0;
  for (const n of notes.values()) if (n.kind === kind) max = Math.max(max, +n.id);
  const id = String(max + 1);
  const key = `${prefix}:${id}`;
  notes.set(key, { kind, id, blocks: [noteParagraph(kind, bidi)] });
  return { key, id };
}

/** The first paragraph of a new note: its superscript reference mark and a space. */
export function noteParagraph(kind: NoteKind, bidi: boolean): Paragraph {
  const para = newParagraph(bidi ? withProp(null, 'pPr', 'bidi', make('bidi')) : null);
  const rPr = withProp(null, 'rPr', 'vertAlign', make('vertAlign', { val: 'superscript' }));
  const run = make('r');
  run.appendChild(rPr!.cloneNode(true));
  run.appendChild(make(`${kind}Ref`));
  para.inlines.push(
    { kind: 'sym', run, display: ' ', rPr, wrap: null },
    { kind: 'text', text: ' ', rPr: null, wrap: null }
  );
  return para;
}

/** Rewrites the notes of a part, keeping only the notes the body still references. */
export function writeNoteElements(
  kind: NoteKind,
  part: NotePart,
  body: Block[],
  notes: Iterable<Note>
): void {
  const root = part.root.documentElement;
  for (const el of childrenNamed(root, kind)) if (!attr(el, 'type')) root.removeChild(el);
  const referenced = new Set<string>();
  for (const p of walkParagraphs(body)) {
    for (const i of p.inlines) {
      if (i.kind === 'sym') {
        const id = attr(child(i.run, `${kind}Reference`), 'id');
        if (id) referenced.add(id);
      }
    }
  }
  for (const note of notes) {
    if (note.kind !== kind || !referenced.has(note.id)) continue;
    const el = make(kind, { id: note.id });
    writeBlocks(note.blocks, el);
    root.appendChild(el);
  }
}

/** Writes a dirty notes part to the package, adding its relationship and content type when it is new. */
export async function writeNotePart(
  pkg: DocxPackage,
  kind: NoteKind,
  part: NotePart,
  body: Block[],
  notes: Iterable<Note>
): Promise<void> {
  writeNoteElements(kind, part, body, notes);
  pkg.writeXml(part.path, part.root);
  if (part.isNew) {
    await pkg.addRelationship(pkg.mainPart, `${REL}/${kind}s`, part.path.slice('word/'.length));
    await pkg.setContentType(part.path, `${CT}${kind}s+xml`);
    part.isNew = false;
  }
  part.dirty = false;
}

/** The default tab stop, page facing and hyphenation settings, in pixels; tabPx is 0 when unset. */
export function readLayoutSettings(sRoot: Element | undefined) {
  return {
    tabPx: (numAttr(child(sRoot, 'defaultTabStop'), 'val') ?? 0) / 15,
    evenAndOdd: onOff(child(sRoot, 'evenAndOddHeaders')) === true,
    mirrorMargins: onOff(child(sRoot, 'mirrorMargins')) === true,
    gutterAtTop: onOff(child(sRoot, 'gutterAtTop')) === true,
    hyphenation: {
      auto: onOff(child(sRoot, 'autoHyphenation')) === true,
      zone: (numAttr(child(sRoot, 'hyphenationZone'), 'val') ?? 360) / 15,
      limit: numAttr(child(sRoot, 'consecutiveHyphenLimit'), 'val') ?? 0,
      caps: onOff(child(sRoot, 'doNotHyphenateCaps')) !== true,
    },
  };
}

/** Finds a text box or shape by id in the blocks, including shapes nested in text boxes. */
export function findShapeIn(blocks: Block[], id: number): ShapeInfo | null {
  for (const p of walkParagraphs(blocks)) {
    for (const i of p.inlines) {
      if (i.kind !== 'image' && i.kind !== 'anchor') continue;
      for (const shape of objectShapes(i)) {
        if (shape.id === id) return shape;
        const inner = shape.blocks && findShapeIn(shape.blocks, id);
        if (inner) return inner;
      }
    }
  }
  return null;
}

/** Writes a header or footer part, adding its relationship and content type when it is new. */
export async function writeStoryPart(pkg: DocxPackage, part: StoryPart): Promise<void> {
  const el = part.root.documentElement;
  const content = part.root.createDocumentFragment();
  writeBlocks(part.blocks, content);
  el.replaceChildren(content);
  declareW14(el);
  pkg.writeXml(part.path, part.root);
  if (!part.isNew) return;
  const name = part.path.slice('word/'.length);
  await pkg.addRelationship(pkg.mainPart, `${REL}/${part.kind}`, name, part.id);
  await pkg.setContentType(part.path, `${CT}${part.kind}+xml`);
  part.isNew = false;
}

/** Writes a definition part, adding its relationship and content type when the package had none. */
export async function writeDefPart(
  pkg: DocxPackage,
  kind: 'styles' | 'numbering',
  doc: Document
): Promise<void> {
  const rel = (await pkg.rels(pkg.mainPart)).find(r => r.type.endsWith('/' + kind));
  const path = rel ? pkg.resolveTarget(pkg.mainPart, rel.target) : `word/${kind}.xml`;
  pkg.writeXml(path, doc);
  if (rel) return;
  await pkg.addRelationship(pkg.mainPart, `${REL}/${kind}`, `${kind}.xml`);
  await pkg.setContentType(path, `${CT}${kind}+xml`);
}

/** Adds a nine-level bullet or numbered list definition to a numbering part; returns its numId. */
export function addListDefinition(numberingDoc: Document, kind: 'bullet' | 'number'): string {
  const root = numberingDoc.documentElement;
  const ids = (name: string, a: string) =>
    Array.from(root.children)
      .filter(c => c.localName === name)
      .map(c => +(attr(c, a) ?? 0));
  const abstractId = String(Math.max(-1, ...ids('abstractNum', 'abstractNumId')) + 1);
  const numId = String(Math.max(0, ...ids('num', 'numId')) + 1);
  const abs = make('abstractNum', { abstractNumId: abstractId });
  abs.appendChild(make('multiLevelType', { val: 'hybridMultilevel' }));
  for (let i = 0; i < 9; i++) {
    const lvl = make('lvl', { ilvl: String(i) });
    lvl.appendChild(make('start', { val: '1' }));
    lvl.appendChild(make('numFmt', { val: kind === 'bullet' ? 'bullet' : 'decimal' }));
    lvl.appendChild(make('lvlText', { val: kind === 'bullet' ? '•' : `%${i + 1}.` }));
    lvl.appendChild(make('lvlJc', { val: 'left' }));
    const pPr = make('pPr');
    pPr.appendChild(make('ind', { left: String(720 * (i + 1)), hanging: '360' }));
    lvl.appendChild(pPr);
    abs.appendChild(lvl);
  }
  root.insertBefore(abs, Array.from(root.children).find(c => c.localName === 'num') ?? null);
  const num = make('num', { numId });
  num.appendChild(make('abstractNumId', { val: abstractId }));
  root.appendChild(num);
  return numId;
}

/** A new empty header or footer part with a free name, and the section reference that points to it. */
export function newHeaderFooter(
  pkg: DocxPackage,
  headers: Map<string, StoryPart>,
  kind: 'header' | 'footer',
  bidi: boolean,
  type: PartType
): { id: string; part: StoryPart; ref: Element } {
  let n = 1;
  const taken = new Set([...headers.values()].map(p => p.path));
  while (taken.has(`word/${kind}${n}.xml`) || pkg.has(`word/${kind}${n}.xml`)) n++;
  const id = `rIdDx${kind[0]}${n}`;
  const tag = kind === 'header' ? 'hdr' : 'ftr';
  const root = parseXml(`<w:${tag} xmlns:w="${W_NS}" xmlns:r="${R_NS}"/>`);
  const para = newParagraph(bidi ? withProp(null, 'pPr', 'bidi', make('bidi')) : null);
  const part: StoryPart = {
    id,
    kind,
    path: `word/${kind}${n}.xml`,
    root,
    blocks: [para],
    dirty: true,
    isNew: true,
  };
  const ref = make(`${kind}Reference`, { type });
  ref.setAttributeNS(R_NS, 'r:id', id);
  return { id, part, ref };
}

/** Text width of a section, in twips. */
export function contentWidthOf(sectPr: Element | null | undefined): number {
  const mar = child(sectPr, 'pgMar');
  return (
    (numAttr(child(sectPr, 'pgSz'), 'w') ?? 11906) -
    (numAttr(mar, 'left') ?? 1440) -
    (numAttr(mar, 'right') ?? 1440)
  );
}
