/**
 * Word's Insert > Cover Page. The cover is a designed page held in a block-level content control
 * from the "Cover Pages" building block gallery (w:docPartObj, 17.5.2.12), which is how Word itself
 * marks a cover: Word's own Remove Current Cover Page finds it, and so does ours. It always sits
 * at the very start of the body and ends in a page break of its own, so removing it leaves the
 * rest of the document as it was.
 */
import { GalleryLang } from './building-blocks';
import { newControlId } from './content-controls';
import { DesignedPage, DesignTheme, designedPageBlocks } from './designed-blocks';
import { Editor } from './editor';
import { Block, Paragraph, Wrap, newParagraph, walkParagraphs } from './model';
import { W_NS, attr, child, make } from './xml';

const COVER_GALLERY = 'Cover Pages';

function coverWrap(): Wrap {
  const sdt = make('sdt');
  const pr = make('sdtPr');
  const part = make('docPartObj');
  part.append(make('docPartGallery', { val: COVER_GALLERY }), make('docPartUnique'));
  pr.append(make('id', { val: newControlId() }), part);
  sdt.append(pr, make('sdtContent'));
  return { el: sdt, parent: null };
}

function isCoverWrap(w: Wrap): boolean {
  if (w.el.localName !== 'sdt' || w.el.namespaceURI !== W_NS) return false;
  const part = child(child(w.el, 'sdtPr'), 'docPartObj');
  return attr(child(part, 'docPartGallery'), 'val') === COVER_GALLERY;
}

function inCover(b: Block): boolean {
  for (let w = b.wrap; w; w = w.parent) if (isCoverWrap(w)) return true;
  return false;
}

/** Whether the document has a cover page. */
export function hasCoverPage(ed: Editor): boolean {
  return ed.doc.body.some(inCover);
}

function dropCover(body: Block[]): boolean {
  const kept = body.filter(b => !inCover(b));
  if (kept.length === body.length) return false;
  if (!kept.some(b => b.type !== 'raw')) kept.unshift(newParagraph());
  body.splice(0, body.length, ...kept);
  return true;
}

function firstParagraph(blocks: Block[]): Paragraph {
  return walkParagraphs(blocks).next().value as Paragraph;
}

/**
 * Puts a designed cover on a page of its own at the start of the document, in place of any cover
 * already there, as one undo step. The caret goes to the cover's first paragraph.
 */
export function insertCoverPage(
  ed: Editor,
  page: DesignedPage,
  theme: DesignTheme,
  lang: GalleryLang,
  pageOf: (p: Paragraph) => number
): boolean {
  ed.group(() => {
    if (ed.story) ed.setStory(null);
    const body = ed.doc.body;
    dropCover(body);
    const blocks = designedPageBlocks(ed, page, theme, lang, pageOf);
    const last = blocks[blocks.length - 1] as Paragraph;
    last.inlines.push({ kind: 'break', breakType: 'page', rPr: null, wrap: null });
    const wrap = coverWrap();
    for (const b of blocks) b.wrap = wrap;
    body.unshift(...blocks);
    ed.setStory(null, { pid: firstParagraph(blocks).id, off: 0 });
  });
  return true;
}

/** Word's Remove Current Cover Page, as one undo step; false when the document has no cover. */
export function removeCoverPage(ed: Editor): boolean {
  if (!hasCoverPage(ed)) return false;
  ed.group(() => {
    if (ed.story) ed.setStory(null);
    dropCover(ed.doc.body);
    ed.setStory(null, { pid: firstParagraph(ed.doc.body).id, off: 0 });
  });
  return true;
}
