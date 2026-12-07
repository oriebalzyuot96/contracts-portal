/**
 * Text from file: the body of another Word file as blocks for this document. Pictures, shapes and
 * the marks that point into the other file (comments, notes, bookmarks) are left out; styles and
 * lists this document does not define fall back to Normal.
 */
import { DocxDocument } from './document';
import { Editor } from './editor';
import { fragmentBlocks } from './building-blocks';
import { Block } from './model';
import { writeBlocks } from './serializer';
import { parseXml, R_NS, W14_NS, W_NS } from './xml';

const MC_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const MARKS = [
  'commentRangeStart',
  'commentRangeEnd',
  'commentReference',
  'footnoteReference',
  'endnoteReference',
  'bookmarkStart',
  'bookmarkEnd',
  'permStart',
  'permEnd',
  'proofErr',
  'sectPr',
];
const OBJECTS = ['drawing', 'pict', 'object'];

function runOf(el: Element): Element {
  let at: Element | null = el;
  while (at && !(at.localName === 'r' && at.namespaceURI === W_NS)) at = at.parentElement;
  return at ?? el;
}

/** The blocks of the file's body, null when it has no text or table to insert. */
export async function fileBlocks(ed: Editor, bytes: Uint8Array): Promise<Block[] | null> {
  const other = await DocxDocument.open(bytes);
  const body = parseXml(
    `<w:body xmlns:w="${W_NS}" xmlns:r="${R_NS}" xmlns:w14="${W14_NS}"/>`
  ).documentElement;
  writeBlocks(other.body, body);
  for (const name of MARKS)
    for (const el of Array.from(body.getElementsByTagNameNS(W_NS, name))) el.remove();
  for (const name of OBJECTS)
    for (const el of Array.from(body.getElementsByTagNameNS(W_NS, name)))
      runOf(el).remove();
  for (const alt of Array.from(body.getElementsByTagNameNS(MC_NS, 'AlternateContent')))
    alt.remove();
  for (const link of Array.from(body.getElementsByTagNameNS(W_NS, 'hyperlink')))
    if (link.getAttributeNS(R_NS, 'id') !== null) link.replaceWith(...Array.from(link.childNodes));
  return fragmentBlocks(ed, new XMLSerializer().serializeToString(body));
}

/** Inserts the file's content at the caret as one undo step; false when there was nothing to insert. */
export async function insertFileContent(ed: Editor, bytes: Uint8Array): Promise<boolean> {
  const blocks = await fileBlocks(ed, bytes);
  return !!blocks && ed.insertBlocks(blocks);
}
