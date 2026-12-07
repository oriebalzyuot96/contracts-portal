/**
 * Ready-made content (Word's Quick Parts): contract clauses and whole pages built from plain text
 * with the open document's own styles, and saved selections kept as WordprocessingML fragments.
 */
import { Editor, setRunFlag } from './editor';
import { ParseContext, parseBlocks } from './parser';
import { Block, Inline, newParagraph, Paragraph, paragraphText, cachedParagraphText, walkParagraphs, paragraphList, setPPr } from './model';
import { placeholderText } from './placeholders';
import { writeBlocks } from './serializer';
import { ensureBuiltin } from './style-builtins';
import { newTable } from './table-ops';
import { attr, child, isW, make, parseXml, R_NS, W14_NS, W_NS, withProp } from './xml';
import { GalleryLang } from './building-blocks.enum';

export { GalleryLang };

export interface BilingualText {
  ar: string;
  en: string;
}

export interface ClauseText {
  title: string;
  body: readonly string[];
}

export interface ClauseTemplate {
  id: string;
  ar: ClauseText;
  en: ClauseText;
}

export type PagePart =
  | { kind: 'title'; text: BilingualText }
  | { kind: 'heading'; text: BilingualText }
  | { kind: 'para'; text: BilingualText; center?: boolean; bold?: boolean }
  | { kind: 'logo'; text: BilingualText }
  | { kind: 'gap' }
  | {
      kind: 'signatures';
      header: readonly [BilingualText, BilingualText, BilingualText];
      rows: readonly SignatureRow[];
    }
  | { kind: 'toc' };

export interface SignatureRow {
  label: BilingualText;
  first?: string;
  second?: string;
  /** Room to sign by hand. */
  tall?: boolean;
}

export interface PageTemplate {
  id: string;
  name: BilingualText;
  description: BilingualText;
  parts: readonly PagePart[];
}

/** `{{key}}` marks a variable in the gallery's texts; it becomes a placeholder in the editor's syntax. */
const VARIABLE = /\{\{\s*([^{}]+?)\s*\}\}/g;
const HALF_POINTS_TITLE = '40';
const SIGNATURE_ROW_TWIPS = '1000';
const GAP_TWIPS = '1800';

/** The text as it is inserted: every variable written as a placeholder. */
export function variableText(text: string, ed: Editor): string {
  return text.replace(VARIABLE, (_, key: string) => placeholderText(key, ed.placeholderSyntax));
}

/** The language the caret's paragraph is written in: right to left, or Arabic text, means Arabic. */
export function caretLanguage(ed: Editor): GalleryLang {
  const p = ed.currentPara();
  if (ed.doc.styles.para(p.pPr).bidi) return GalleryLang.Ar;
  return /[؀-ۿ]/.test(paragraphText(p)) ? GalleryLang.Ar : GalleryLang.En;
}

function runs(text: string, rtl: boolean, base: Element | null, ed: Editor): Inline[] {
  const out: Inline[] = [];
  const push = (s: string, dirRtl: boolean) => {
    if (s)
      out.push({
        kind: 'text',
        text: s,
        rPr: dirRtl ? setRunFlag(base, ['rtl'], true) : base,
        wrap: null,
      });
  };
  let last = 0;
  for (const m of text.matchAll(VARIABLE)) {
    push(text.slice(last, m.index), rtl);
    push(placeholderText(m[1], ed.placeholderSyntax), false);
    last = m.index! + m[0].length;
  }
  push(text.slice(last), rtl);
  return out;
}

export function paragraph(
  text: string,
  lang: GalleryLang,
  ed: Editor,
  pPr: Element | null = null,
  rPr: Element | null = null
): Paragraph {
  const p = newParagraph(
    lang === GalleryLang.Ar
      ? withProp(pPr, 'pPr', 'bidi', make('bidi'))
      : withProp(pPr, 'pPr', 'bidi', null)
  );
  p.inlines = runs(text, lang === GalleryLang.Ar, rPr, ed);
  return p;
}

function headingLevel(ed: Editor, p: Paragraph): number | null {
  const a = ed.doc.styles.para(p.pPr);
  if (a.outlineLvl !== undefined && a.outlineLvl < 9) return a.outlineLvl;
  const id = ed.doc.styles.paragraphStyleId(p.pPr) ?? '';
  const m = /^heading\s*(\d)$/i.exec(ed.doc.styles.styles.get(id)?.name ?? id);
  return m ? +m[1] - 1 : null;
}

/** A first-level numbered paragraph (not a bullet): how contracts without heading styles number their clauses. */
function numberedTitle(ed: Editor, p: Paragraph): boolean {
  const numPr = child(p.pPr, 'numPr');
  const numId = attr(child(numPr, 'numId'), 'val');
  const ilvl = Number(attr(child(numPr, 'ilvl'), 'val') ?? 0);
  if (!numId || numId === '0' || ilvl !== 0) return false;
  const level = ed.doc.numbering.level(numId, 0);
  return !!level && level.numFmt !== 'bullet';
}

/** The pStyle of a built-in heading, added to the styles when the document lacks it. Call inside a group. */
export function headingStyle(ed: Editor, level: 1 | 2 = 1): Element | null {
  const id = ed.doc.editDefs(d => ensureBuiltin(d.styles(), ed.doc.styles, `Heading${level}`));
  return withProp(null, 'pPr', 'pStyle', make('pStyle', { val: id }));
}

/**
 * The paragraph properties of a clause title: those of the clause title nearest before the caret
 * (a heading or a first-level numbered paragraph), so its style and numbering carry on; any heading
 * in the document otherwise; Heading 1 when there is none.
 */
function clauseTitlePPr(ed: Editor): Element | null {
  const list = paragraphList(ed.doc.body);
  const caret = ed.story ? -1 : list.findIndex(p => p.id === ed.sel.focus.pid);
  const isTitle = (p: Paragraph) =>
    !!cachedParagraphText(p).trim() && (headingLevel(ed, p) !== null || numberedTitle(ed, p));
  let model: Paragraph | undefined;
  for (let i = Math.max(caret, 0) - 1; i >= 0 && !model; i--) if (isTitle(list[i])) model = list[i];
  model ??= list.find(p => cachedParagraphText(p).trim() && headingLevel(ed, p) !== null);
  if (!model) return headingStyle(ed);
  let pPr = model.pPr;
  for (const name of ['sectPr', 'pageBreakBefore', 'rPr', 'jc', 'pPrChange'])
    pPr = withProp(pPr, 'pPr', name, null);
  return pPr;
}

/** Inserts a clause in one language as one undo step: its title takes the document's clause heading. */
export function insertClause(ed: Editor, clause: ClauseTemplate, lang: GalleryLang): boolean {
  const text = clause[lang];
  let done = false;
  ed.group(() => {
    const title = paragraph(text.title, lang, ed, clauseTitlePPr(ed));
    done = ed.insertBlocks([title, ...text.body.map(line => paragraph(line, lang, ed))]);
  });
  return done;
}

function bold(size?: string): Element | null {
  let rPr = setRunFlag(null, ['b', 'bCs'], true);
  if (size) for (const n of ['sz', 'szCs']) rPr = withProp(rPr, 'rPr', n, make(n, { val: size }));
  return rPr;
}

const centered = (pPr: Element | null = null) =>
  withProp(pPr, 'pPr', 'jc', make('jc', { val: 'center' }));

function boxed(): Element | null {
  const bdr = make('pBdr');
  for (const side of ['top', 'left', 'bottom', 'right'])
    bdr.appendChild(make(side, { val: 'single', sz: '8', space: '12', color: 'auto' }));
  const spacing = make('spacing', { before: '240', after: '480' });
  return withProp(withProp(centered(), 'pPr', 'pBdr', bdr), 'pPr', 'spacing', spacing);
}

function signatureTable(
  ed: Editor,
  part: Extract<PagePart, { kind: 'signatures' }>,
  lang: GalleryLang
): Block {
  const rtl = lang === GalleryLang.Ar;
  const table = newTable(part.rows.length + 1, 3, ed.doc.contentWidthTwips(), rtl);
  const fill = (row: number, col: number, text: string, strong: boolean) => {
    const cell = table.rows[row].cells[col];
    cell.blocks = [paragraph(text, lang, ed, null, strong ? bold() : null)];
  };
  part.header.forEach((h, col) => fill(0, col, h[lang], true));
  part.rows.forEach((r, i) => {
    fill(i + 1, 0, r.label[lang], true);
    fill(i + 1, 1, r.first ?? '', false);
    fill(i + 1, 2, r.second ?? '', false);
    if (r.tall)
      table.rows[i + 1].trPr = withProp(
        null,
        'trPr',
        'trHeight',
        make('trHeight', { val: SIGNATURE_ROW_TWIPS, hRule: 'atLeast' })
      );
  });
  return table;
}

function pageBlocks(
  ed: Editor,
  page: PageTemplate,
  lang: GalleryLang,
  pageOf: (p: Paragraph) => number
): Block[] {
  const out: Block[] = [];
  for (const part of page.parts) {
    if (part.kind === 'title')
      out.push(paragraph(part.text[lang], lang, ed, centered(), bold(HALF_POINTS_TITLE)));
    else if (part.kind === 'heading')
      out.push(paragraph(part.text[lang], lang, ed, headingStyle(ed)));
    else if (part.kind === 'para')
      out.push(
        paragraph(
          part.text[lang],
          lang,
          ed,
          part.center ? centered() : null,
          part.bold ? bold() : null
        )
      );
    else if (part.kind === 'logo') out.push(paragraph(part.text[lang], lang, ed, boxed()));
    else if (part.kind === 'gap')
      out.push(
        paragraph(
          '',
          lang,
          ed,
          withProp(null, 'pPr', 'spacing', make('spacing', { before: GAP_TWIPS }))
        )
      );
    else if (part.kind === 'signatures') out.push(signatureTable(ed, part, lang));
    else out.push(...ed.tocBlocks(pageOf));
  }
  if (out[out.length - 1]?.type !== 'p') out.push(paragraph('', lang, ed));
  return out;
}

/** Inserts a page on a page of its own, as one undo step. False in a table or a header, where pages cannot go. */
export function insertPage(
  ed: Editor,
  page: PageTemplate,
  lang: GalleryLang,
  pageOf: (p: Paragraph) => number
): boolean {
  if (ed.story || ed.cellAt()) return false;
  let done = false;
  ed.group(() => {
    done = ed.insertBlocks(pageBlocks(ed, page, lang, pageOf), true);
  });
  return done;
}

// ---- saved selections ----

/** A selection kept for the gallery, or why it cannot be. */
export type Fragment = { xml: string; text: string } | { refused: 'empty' | 'objects' };

/** Marks that point at parts of the source document (comments, notes, bookmarks) and mean nothing elsewhere. */
const DROPPED = [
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
/** Pictures, shapes, charts and embedded objects live in parts of their own, which a fragment does not carry. */
const OBJECTS = ['drawing', 'pict', 'object'];
const MC_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const PREVIEW_CHARS = 240;

function hasObjects(root: Element): boolean {
  if (
    OBJECTS.some(n => root.getElementsByTagNameNS(W_NS, n).length) ||
    root.getElementsByTagNameNS(MC_NS, 'AlternateContent').length
  )
    return true;
  for (const el of Array.from(root.getElementsByTagName('*'))) {
    for (const a of Array.from(el.attributes)) if (a.namespaceURI === R_NS) return true;
  }
  return false;
}

function fragmentText(blocks: Block[]): string {
  const texts: string[] = [];
  let letters = 0;
  for (const p of walkParagraphs(blocks)) {
    const text = paragraphText(p);
    texts.push(text);
    letters += text.replace(/\s/g, '').length;
    if (letters > PREVIEW_CHARS) break;
  }
  return texts.join(' ').replace(/\s+/g, ' ').trim().slice(0, PREVIEW_CHARS);
}

/** The selected blocks as a `w:body` fragment. Pictures and other objects are refused, not dropped silently. */
export function selectionFragment(ed: Editor): Fragment {
  if (ed.collapsed) return { refused: 'empty' };
  const blocks = ed.selectedBlocks();
  const text = fragmentText(blocks);
  if (!text && !blocks.some(b => b.type === 'tbl')) return { refused: 'empty' };
  const body = parseXml(
    `<w:body xmlns:w="${W_NS}" xmlns:r="${R_NS}" xmlns:w14="${W14_NS}"/>`
  ).documentElement;
  writeBlocks(blocks, body);
  for (const name of DROPPED)
    for (const el of Array.from(body.getElementsByTagNameNS(W_NS, name))) el.remove();
  for (const link of Array.from(body.getElementsByTagNameNS(W_NS, 'hyperlink'))) {
    if (link.getAttributeNS(R_NS, 'id') === null) continue;
    link.replaceWith(...Array.from(link.childNodes));
  }
  if (hasObjects(body)) return { refused: 'objects' };
  return { xml: new XMLSerializer().serializeToString(body), text };
}

/**
 * The blocks of a saved fragment, ready for this document: styles and lists it does not define are
 * dropped, so the text falls back to Normal. Null when the fragment is unusable.
 */
export function fragmentBlocks(ed: Editor, xml: string): Block[] | null {
  let root: Element;
  try {
    root = parseXml(xml).documentElement;
  } catch {
    return null;
  }
  if (!isW(root, 'body') || hasObjects(root)) return null;
  const ctx: ParseContext = { media: new Map(), noteCount: { n: 0 } };
  const blocks = parseBlocks(root, ctx).filter(b => b.type !== 'raw');
  for (const p of walkParagraphs(blocks)) {
    const style = attr(child(p.pPr, 'pStyle'), 'val');
    if (style && !ed.doc.styles.styles.has(style)) setPPr(p, withProp(p.pPr, 'pPr', 'pStyle', null));
    const numPr = child(p.pPr, 'numPr');
    const numId = attr(child(numPr, 'numId'), 'val');
    if (
      numPr &&
      numId !== '0' &&
      !ed.doc.numbering.level(numId ?? '', Number(attr(child(numPr, 'ilvl'), 'val') ?? 0))
    )
      setPPr(p, withProp(p.pPr, 'pPr', 'numPr', null));
  }
  return blocks.length ? blocks : null;
}

/** Inserts a saved fragment at the caret as one undo step. */
export function insertFragment(ed: Editor, xml: string): boolean {
  const blocks = fragmentBlocks(ed, xml);
  return !!blocks && ed.insertBlocks(blocks);
}
