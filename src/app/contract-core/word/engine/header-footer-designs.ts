/**
 * Word's Insert > Header, Footer and Page Number galleries. A design replaces the content of the
 * document's default header or footer (the one every page shows unless a section has a first-page
 * or even-page part of its own) with real paragraphs, tables and PAGE / NUMPAGES fields, in the
 * chosen theme's hex colours, so Word shows what the editor shows.
 */
import { BilingualText, GalleryLang, paragraph } from './building-blocks';
import { DesignTheme } from './designed-blocks';
import { PartType } from './document.types.enum';
import type { StoryPart } from './document.types';
import { Editor, setRunFlag } from './editor';
import { NumberFormat, NumberPlace, PartDesign } from './header-footer-designs.enum';
import { Block, Inline, Paragraph, bumpRev, newParagraph, paragraphText, walkParagraphs } from './model';
import { newTable, setTableBorderSpec } from './table-ops';
import { BorderLine, BorderScope } from './table-ops.enum';
import { R_NS, XML_NS, attr, child, kids, make, withProp } from './xml';

export { NumberFormat, NumberPlace, PartDesign };

export type PartKind = 'header' | 'footer';

const TEXT = {
  company: { ar: '{{company.name}}', en: '{{company.name}}' },
  title: { ar: 'عقد {{contract.title}}', en: '{{contract.title}} Agreement' },
  number: { ar: 'رقم العقد: {{contract.number}}', en: 'Agreement No. {{contract.number}}' },
  date: { ar: '{{contract.date}}', en: '{{contract.date}}' },
  logo: { ar: '[ مكان الشعار ]', en: '[ Logo ]' },
  confidential: { ar: 'سري وخاص', en: 'Private and confidential' },
} satisfies Record<string, BilingualText>;

const PAGE_WORDS: Record<GalleryLang, { page: string; of: string }> = {
  ar: { page: 'صفحة', of: 'من' },
  en: { page: 'Page', of: 'of' },
};
const SMALL = '18';
const RULE_SZ = '12';
const JC: Record<NumberPlace, string> = { start: 'left', center: 'center', end: 'right' };

function small(color: string | null, bold = false): Element | null {
  let rPr = bold ? setRunFlag(null, ['b', 'bCs'], true) : null;
  if (color) rPr = withProp(rPr, 'rPr', 'color', make('color', { val: color }));
  for (const n of ['sz', 'szCs']) rPr = withProp(rPr, 'rPr', n, make(n, { val: SMALL }));
  return rPr;
}

const aligned = (pPr: Element | null, place: NumberPlace) =>
  withProp(pPr, 'pPr', 'jc', make('jc', { val: JC[place] }));

function ruled(pPr: Element | null, side: 'top' | 'bottom', color: string): Element | null {
  const bdr = make('pBdr');
  bdr.appendChild(make(side, { val: 'single', sz: RULE_SZ, space: '6', color }));
  return withProp(pPr, 'pPr', 'pBdr', bdr);
}

/** A complex field's inlines (17.16.2): begin, code, separate, cached result, end. */
function fieldInlines(code: string, result: string, rPr: Element | null): Inline[] {
  const marker = (el: Element): Inline => {
    const r = make('r');
    if (rPr) r.appendChild(rPr.cloneNode(true));
    r.appendChild(el);
    return { kind: 'hidden', el: r, rPr, wrap: null };
  };
  const instr = make('instrText');
  instr.setAttributeNS(XML_NS, 'xml:space', 'preserve');
  instr.textContent = ` ${code} `;
  return [
    marker(make('fldChar', { fldCharType: 'begin' })),
    marker(instr),
    marker(make('fldChar', { fldCharType: 'separate' })),
    { kind: 'text', text: result, rPr, wrap: null },
    marker(make('fldChar', { fldCharType: 'end' })),
  ];
}

/** The inlines of a page number in one of the gallery's formats. */
export function pageNumberInlines(format: NumberFormat, lang: GalleryLang, rPr: Element | null): Inline[] {
  const rtl = lang === GalleryLang.Ar;
  const textRPr = rtl ? setRunFlag(rPr, ['rtl'], true) : rPr;
  const text = (s: string): Inline => ({ kind: 'text', text: s, rPr: textRPr, wrap: null });
  const page = fieldInlines('PAGE', '1', rPr);
  if (format === NumberFormat.Plain) return page;
  if (format === NumberFormat.Dashes) return [text('- '), ...page, text(' -')];
  const w = PAGE_WORDS[lang];
  return [text(w.page + ' '), ...page, text(` ${w.of} `), ...fieldInlines('NUMPAGES', '1', rPr)];
}

function numberParagraph(
  ed: Editor,
  place: NumberPlace,
  format: NumberFormat,
  lang: GalleryLang,
  pPr: Element | null = null,
  rPr: Element | null = null
): Paragraph {
  const p = paragraph('', lang, ed, aligned(pPr, place));
  p.inlines = pageNumberInlines(format, lang, rPr);
  return p;
}

function columns(ed: Editor, lang: GalleryLang, cells: Paragraph[][], widths?: number[]): Block {
  const table = newTable(1, cells.length, ed.doc.contentWidthTwips(), lang === GalleryLang.Ar);
  setTableBorderSpec(table, { scope: BorderScope.None, line: BorderLine.Single, size: 4, color: 'auto' });
  cells.forEach((blocks, i) => (table.rows[0].cells[i].blocks = blocks));
  if (widths) {
    const total = ed.doc.contentWidthTwips();
    const grid = make('tblGrid');
    widths.forEach((share, i) => {
      const w = String(Math.round(total * share));
      grid.appendChild(make('gridCol', { w }));
      const cell = table.rows[0].cells[i];
      cell.tcPr = withProp(cell.tcPr, 'tcPr', 'tcW', make('tcW', { w, type: 'dxa' }));
    });
    table.tblGrid = grid;
  }
  return table;
}

/** The blocks of one designed header or footer; a part never ends in a table. */
export function headerFooterBlocks(
  ed: Editor,
  kind: PartKind,
  design: PartDesign,
  theme: DesignTheme,
  lang: GalleryLang
): Block[] {
  const para = (text: BilingualText, place: NumberPlace, rPr: Element | null, pPr: Element | null = null) =>
    paragraph(text[lang], lang, ed, aligned(pPr, place), rPr);
  const side = kind === 'header' ? 'bottom' : 'top';
  switch (design) {
    case PartDesign.Blank:
      return [paragraph('', lang, ed)];
    case PartDesign.ThreeColumns:
      return [
        columns(ed, lang, [
          [para(TEXT.company, NumberPlace.Start, small(theme.muted))],
          [para(TEXT.title, NumberPlace.Center, small(theme.primary, true))],
          [
            kind === 'header'
              ? para(TEXT.date, NumberPlace.End, small(theme.muted))
              : numberParagraph(ed, NumberPlace.End, NumberFormat.PageOfTotal, lang, null, small(theme.muted)),
          ],
        ]),
        paragraph('', lang, ed),
      ];
    case PartDesign.Logo: {
      const logoPPr = withProp(
        aligned(null, NumberPlace.Center),
        'pPr',
        'shd',
        make('shd', { val: 'clear', color: 'auto', fill: theme.soft })
      );
      return [
        columns(
          ed,
          lang,
          [
            [para(TEXT.logo, NumberPlace.Center, small(theme.muted), logoPPr)],
            [
              para(TEXT.company, NumberPlace.End, small(theme.primary, true)),
              para(TEXT.number, NumberPlace.End, small(theme.muted)),
            ],
          ],
          [0.3, 0.7]
        ),
        paragraph('', lang, ed, ruled(null, side, theme.primary)),
      ];
    }
    case PartDesign.Rule:
      return [
        para(
          kind === 'header' ? TEXT.title : TEXT.confidential,
          NumberPlace.Start,
          small(kind === 'header' ? theme.primary : theme.muted, kind === 'header'),
          ruled(null, side, theme.primary)
        ),
      ];
    case PartDesign.Band: {
      const pPr = withProp(null, 'pPr', 'shd', make('shd', { val: 'clear', color: 'auto', fill: theme.primary }));
      return [para(kind === 'header' ? TEXT.company : TEXT.confidential, NumberPlace.Center, small(theme.onPrimary, true), pPr)];
    }
    case PartDesign.PageNumber:
      return [
        numberParagraph(
          ed,
          NumberPlace.Center,
          NumberFormat.PageOfTotal,
          lang,
          ruled(null, side, theme.line),
          small(theme.muted)
        ),
      ];
  }
}

function refId(sect: Element | null | undefined, kind: PartKind, type: PartType): string | null {
  const ref = kids(sect).find(c => c.localName === `${kind}Reference` && attr(c, 'type') === type);
  return ref?.getAttributeNS(R_NS, 'id') ?? null;
}

/** The default header or footer part of every section that has one, creating the first section's when it has none. */
function defaultParts(ed: Editor, kind: PartKind, rtl: boolean): StoryPart[] {
  const out = new Set<StoryPart>();
  ed.sectionSources().forEach((source, i) => {
    const sect = () => (source ? child(source.pPr, 'sectPr') : ed.doc.finalSectPr);
    let id = refId(sect(), kind, PartType.Default);
    if (!id && i === 0) id = ed.doc.createPart(kind, source, rtl);
    const part = id ? ed.doc.headers.get(id) : null;
    if (part) out.add(part);
  });
  return [...out];
}

/** Runs a change of header and footer parts from the body, as one undo step, keeping the body caret. */
function editParts(ed: Editor, change: () => void) {
  ed.group(() => {
    if (ed.story) ed.setStory(null);
    const caret = { ...ed.sel.focus };
    change();
    ed.setStory(null, caret);
  });
}

function setBlocks(part: StoryPart, blocks: Block[]) {
  part.blocks = blocks;
  part.dirty = true;
}

/** Gives the document's header or footer one of the designs, in place of what it held. */
export function applyHeaderFooterDesign(
  ed: Editor,
  kind: PartKind,
  design: PartDesign,
  theme: DesignTheme,
  lang: GalleryLang
): boolean {
  editParts(ed, () => {
    for (const part of defaultParts(ed, kind, lang === GalleryLang.Ar))
      setBlocks(part, headerFooterBlocks(ed, kind, design, theme, lang));
  });
  return true;
}

const isBlank = (blocks: Block[]) =>
  blocks.every(b => b.type === 'p' && !b.inlines.some(i => i.kind !== 'hidden' || isFieldMark(i)));

/** Word's Remove Header / Remove Footer: empties every header (or footer) of the document. False when all are empty already. */
export function removeHeaderFooter(ed: Editor, kind: PartKind): boolean {
  const parts = [...ed.doc.headers.values()].filter(p => p.kind === kind && !isBlank(p.blocks));
  if (!parts.length) return false;
  editParts(ed, () => {
    for (const part of parts) setBlocks(part, [newParagraph()]);
  });
  return true;
}

function fldCharType(i: Inline): string | null {
  return i.kind === 'hidden' ? attr(child(i.el, 'fldChar'), 'fldCharType') : null;
}
const isFieldMark = (i: Inline) => i.kind === 'hidden' && (!!fldCharType(i) || !!child(i.el, 'instrText'));
const NUMBER_FIELD = /^\s*(PAGE|NUMPAGES)\b/i;
const NUMBER_WORDS = /^[\s\-–—|/]*(page|صفحة)?[\s\-–—|/]*(of|من)?[\s\-–—|/]*$/i;

/** Takes the PAGE and NUMPAGES fields out of a paragraph; true when it had any. */
function stripNumberFields(p: Paragraph): boolean {
  const kept: Inline[] = [];
  let found = false;
  for (let i = 0; i < p.inlines.length; i++) {
    const inl = p.inlines[i];
    if (inl.wrap?.el.localName === 'fldSimple' && NUMBER_FIELD.test(attr(inl.wrap.el, 'instr') ?? '')) {
      found = true;
      continue;
    }
    if (fldCharType(inl) !== 'begin') {
      kept.push(inl);
      continue;
    }
    let end = i + 1;
    let code = '';
    for (let depth = 1; end < p.inlines.length; end++) {
      const x = p.inlines[end];
      const type = fldCharType(x);
      if (type === 'begin') depth++;
      else if (type === 'end' && !--depth) break;
      else if (x.kind === 'hidden' && depth === 1) code += child(x.el, 'instrText')?.textContent ?? '';
    }
    if (end < p.inlines.length && NUMBER_FIELD.test(code)) {
      found = true;
      i = end;
    } else kept.push(inl);
  }
  if (found) p.inlines = kept;
  return found;
}

function stripNumbers(blocks: Block[]): { blocks: Block[]; changed: boolean } {
  let changed = false;
  const drop = new Set<Block>();
  for (const p of walkParagraphs(blocks)) {
    if (!stripNumberFields(p)) continue;
    bumpRev(p);
    changed = true;
    if (NUMBER_WORDS.test(paragraphText(p))) {
      p.inlines = [];
      drop.add(p);
    }
  }
  if (!changed) return { blocks, changed };
  const kept = blocks.filter(b => !drop.has(b));
  return { blocks: kept.some(b => b.type === 'p') ? kept : [...kept, newParagraph()], changed };
}

const hasNumbers = (blocks: Block[]) => {
  for (const p of walkParagraphs(blocks)) {
    const copy: Paragraph = { ...p, inlines: [...p.inlines] };
    if (stripNumberFields(copy)) return true;
  }
  return false;
};

/** Whether any header or footer shows a page number. */
export function hasPageNumbers(ed: Editor): boolean {
  return [...ed.doc.headers.values()].some(p => hasNumbers(p.blocks));
}

/**
 * Word's Page Number > Top of Page / Bottom of Page: a page number line in the document's header
 * or footer. Numbers already in that part are replaced; its other content stays.
 */
export function insertPageNumbers(
  ed: Editor,
  kind: PartKind,
  place: NumberPlace,
  format: NumberFormat,
  lang: GalleryLang
): boolean {
  editParts(ed, () => {
    for (const part of defaultParts(ed, kind, lang === GalleryLang.Ar)) {
      const rest = stripNumbers(part.blocks).blocks;
      const line = numberParagraph(ed, place, format, lang);
      const blocks = isBlank(rest) ? [line] : kind === 'header' ? [line, ...rest] : [...rest, line];
      setBlocks(part, blocks);
    }
  });
  return true;
}

/** Word's Remove Page Numbers: every PAGE and NUMPAGES field of every header and footer goes. False when there is none. */
export function removePageNumbers(ed: Editor): boolean {
  if (!hasPageNumbers(ed)) return false;
  editParts(ed, () => {
    for (const part of ed.doc.headers.values()) {
      const out = stripNumbers(part.blocks);
      if (out.changed) setBlocks(part, out.blocks);
    }
  });
  return true;
}
