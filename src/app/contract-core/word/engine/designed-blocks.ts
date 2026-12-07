/**
 * Designed pages and starter documents for the ready-made content gallery. A design is data (bands,
 * frames, styled tables) turned into real WordprocessingML: paragraph shading and borders, cell
 * shading and coloured table borders, all in the chosen colour theme's own hex colours, so Word
 * shows exactly what the preview shows. Designs are body-only: headers and footers stay the document's.
 */
import {
  BilingualText,
  ClauseTemplate,
  GalleryLang,
  headingStyle,
  paragraph,
} from './building-blocks';
import { Editor, setRunFlag } from './editor';
import { Block, Paragraph, paragraphLength, setPPr } from './model';
import { newTable, setTableBorderSpec } from './table-ops';
import { make, withProp } from './xml';
import { BorderLine } from './table-ops.enum';
import { BorderScope } from './table-ops.enum';

/** A colour theme for the designs: hex colours without '#', written into the document as they are. */
export interface DesignTheme {
  id: string;
  name: BilingualText;
  /** Bands, headings, table headers and frames. */
  primary: string;
  /** Light washes: banded rows, totals, soft boxes. */
  soft: string;
  /** Table lines and thin rules. */
  line: string;
  /** Text on the primary colour. */
  onPrimary: string;
  /** Secondary text: captions, contact lines. */
  muted: string;
}

/** A table cell's text: the same in both languages, or one per language. */
export type DesignCell = string | BilingualText;

export type DesignPart =
  | { kind: 'band'; text: BilingualText; large?: boolean }
  | { kind: 'title'; text: BilingualText }
  | { kind: 'subtitle'; text: BilingualText }
  | { kind: 'heading'; text: BilingualText }
  | {
      kind: 'para';
      text: BilingualText;
      center?: boolean;
      bold?: boolean;
      muted?: boolean;
      small?: boolean;
    }
  | { kind: 'logo'; text: BilingualText }
  | { kind: 'rule' }
  | { kind: 'gap'; large?: boolean }
  | { kind: 'frame'; double?: boolean; parts: readonly DesignPart[] }
  | {
      kind: 'table';
      head: readonly DesignCell[];
      rows: readonly (readonly DesignCell[])[];
      totals?: number;
      tallRows?: boolean;
    }
  | { kind: 'footer'; text: BilingualText }
  | { kind: 'toc' };

export interface DesignedPage {
  id: string;
  name: BilingualText;
  description: BilingualText;
  parts: readonly DesignPart[];
}

/** A whole starter document: a designed cover, numbered clauses from the clause library and a closing page. */
export interface DesignedTemplate {
  id: string;
  name: BilingualText;
  description: BilingualText;
  cover: DesignedPage;
  clauses: readonly string[];
  closing: DesignedPage;
}

const SIZE = {
  band: '36',
  bandLarge: '52',
  title: '44',
  subtitle: '28',
  heading: '30',
  small: '18',
} as const;
const GAP_TWIPS = { normal: '480', large: '1800' } as const;
const TALL_ROW_TWIPS = '900';
/** Eighths of a point. */
const BORDER = { frame: '18', frameDouble: '12', rule: '12', table: '4' } as const;

function runProps(
  color: string | null,
  opts: { bold?: boolean; size?: string } = {}
): Element | null {
  let rPr = opts.bold ? setRunFlag(null, ['b', 'bCs'], true) : null;
  if (color) rPr = withProp(rPr, 'rPr', 'color', make('color', { val: color }));
  if (opts.size)
    for (const n of ['sz', 'szCs']) rPr = withProp(rPr, 'rPr', n, make(n, { val: opts.size }));
  return rPr;
}

function spacing(pPr: Element | null, before: string, after: string): Element | null {
  return withProp(pPr, 'pPr', 'spacing', make('spacing', { before, after }));
}

const centered = (pPr: Element | null = null) =>
  withProp(pPr, 'pPr', 'jc', make('jc', { val: 'center' }));
const shaded = (pPr: Element | null, fill: string) =>
  withProp(pPr, 'pPr', 'shd', make('shd', { val: 'clear', color: 'auto', fill }));

function borders(
  pPr: Element | null,
  sides: readonly string[],
  color: string,
  sz: string,
  val = 'single',
  space = '4'
): Element | null {
  const bdr = make('pBdr');
  for (const side of sides) bdr.appendChild(make(side, { val, sz, space, color }));
  return withProp(pPr, 'pPr', 'pBdr', bdr);
}

const ALL_SIDES = ['top', 'left', 'bottom', 'right'] as const;

function cellText(cell: DesignCell, lang: GalleryLang): string {
  return typeof cell === 'string' ? cell : cell[lang];
}

function shadeCell(tcPr: Element | null, fill: string): Element | null {
  return withProp(tcPr, 'tcPr', 'shd', make('shd', { val: 'clear', color: 'auto', fill }));
}

function designTable(
  ed: Editor,
  part: Extract<DesignPart, { kind: 'table' }>,
  theme: DesignTheme,
  lang: GalleryLang
): Block {
  const cols = part.head.length;
  const table = newTable(
    part.rows.length + 1,
    cols,
    ed.doc.contentWidthTwips(),
    lang === GalleryLang.Ar
  );
  setTableBorderSpec(table, {
    scope: BorderScope.All,
    line: BorderLine.Single,
    size: +BORDER.table,
    color: theme.line,
  });
  const totals = part.totals ?? 0;
  const fill = (
    row: number,
    col: number,
    text: string,
    rPr: Element | null,
    pPr: Element | null,
    shade: string | null
  ) => {
    const cell = table.rows[row].cells[col];
    cell.blocks = [paragraph(text, lang, ed, spacing(pPr, '60', '60'), rPr)];
    if (shade) cell.tcPr = shadeCell(cell.tcPr, shade);
  };
  part.head.forEach((h, col) =>
    fill(0, col, cellText(h, lang), runProps(theme.onPrimary, { bold: true }), null, theme.primary)
  );
  table.rows[0].trPr = withProp(table.rows[0].trPr, 'trPr', 'tblHeader', make('tblHeader'));
  part.rows.forEach((row, i) => {
    const r = i + 1;
    const total = i >= part.rows.length - totals;
    const banded = !total && i % 2 === 1;
    row.forEach((c, col) =>
      fill(
        r,
        col,
        cellText(c, lang),
        total || col === 0 ? runProps(null, { bold: true }) : null,
        null,
        total || banded ? theme.soft : null
      )
    );
    if (part.tallRows)
      table.rows[r].trPr = withProp(
        table.rows[r].trPr,
        'trPr',
        'trHeight',
        make('trHeight', { val: TALL_ROW_TWIPS, hRule: 'atLeast' })
      );
  });
  return table;
}

function partBlocks(
  ed: Editor,
  part: DesignPart,
  theme: DesignTheme,
  lang: GalleryLang,
  pageOf: (p: Paragraph) => number,
  frame: Element | null
): Block[] {
  const p = (text: string, pPr: Element | null, rPr: Element | null) =>
    paragraph(text, lang, ed, frame ? framed(pPr, frame) : pPr, rPr);
  switch (part.kind) {
    case 'band': {
      const size = part.large ? SIZE.bandLarge : SIZE.band;
      const pPr = borders(
        shaded(spacing(centered(), '0', '240'), theme.primary),
        ['top', 'bottom'],
        theme.primary,
        '48',
        'single',
        '12'
      );
      return [p(part.text[lang], pPr, runProps(theme.onPrimary, { bold: true, size }))];
    }
    case 'title':
      return [
        p(
          part.text[lang],
          spacing(centered(), '240', '120'),
          runProps(theme.primary, { bold: true, size: SIZE.title })
        ),
      ];
    case 'subtitle':
      return [
        p(
          part.text[lang],
          spacing(centered(), '0', '240'),
          runProps(theme.muted, { size: SIZE.subtitle })
        ),
      ];
    case 'heading': {
      const pPr = borders(
        spacing(headingStyle(ed), '240', '200'),
        ['bottom'],
        theme.primary,
        BORDER.rule,
        'single',
        '6'
      );
      return [p(part.text[lang], pPr, runProps(theme.primary, { bold: true, size: SIZE.heading }))];
    }
    case 'para': {
      const pPr = part.center ? centered() : null;
      return [
        p(
          part.text[lang],
          pPr,
          runProps(part.muted ? theme.muted : null, {
            bold: part.bold,
            size: part.small ? SIZE.small : undefined,
          })
        ),
      ];
    }
    case 'logo': {
      const pPr = borders(
        shaded(spacing(centered(), '240', '240'), theme.soft),
        ALL_SIDES,
        theme.line,
        BORDER.rule,
        'dashed',
        '12'
      );
      return [p(part.text[lang], pPr, runProps(theme.muted))];
    }
    case 'rule':
      return [
        p('', borders(spacing(null, '0', '240'), ['bottom'], theme.primary, BORDER.rule), null),
      ];
    case 'gap':
      return [p('', spacing(null, part.large ? GAP_TWIPS.large : GAP_TWIPS.normal, '0'), null)];
    case 'frame': {
      const el = make('pBdr');
      const sz = part.double ? BORDER.frameDouble : BORDER.frame;
      for (const side of ALL_SIDES)
        el.appendChild(
          make(side, {
            val: part.double ? 'double' : 'single',
            sz,
            space: '24',
            color: theme.primary,
          })
        );
      return part.parts.flatMap(inner => partBlocks(ed, inner, theme, lang, pageOf, el));
    }
    case 'table':
      return [designTable(ed, part, theme, lang)];
    case 'footer': {
      const pPr = borders(
        spacing(centered(), '480', '0'),
        ['top'],
        theme.line,
        BORDER.rule,
        'single',
        '8'
      );
      return [p(part.text[lang], pPr, runProps(theme.muted, { size: SIZE.small }))];
    }
    case 'toc':
      return ed.tocBlocks(pageOf);
  }
}

/**
 * Word draws consecutive paragraphs with identical borders as one box, so every paragraph of a
 * frame carries the same w:pBdr (any border of its own is replaced).
 */
function framed(pPr: Element | null, frame: Element): Element | null {
  return withProp(pPr, 'pPr', 'pBdr', frame.cloneNode(true) as Element);
}

/** The blocks of one designed page in one language and theme, ending on a paragraph. */
export function designedPageBlocks(
  ed: Editor,
  page: DesignedPage,
  theme: DesignTheme,
  lang: GalleryLang,
  pageOf: (p: Paragraph) => number
): Block[] {
  const out = page.parts.flatMap(part => partBlocks(ed, part, theme, lang, pageOf, null));
  if (out[out.length - 1]?.type !== 'p') out.push(paragraph('', lang, ed));
  return out;
}

/** Inserts a designed page on a page of its own, as one undo step. False in a table or a header. */
export function insertDesignedPage(
  ed: Editor,
  page: DesignedPage,
  theme: DesignTheme,
  lang: GalleryLang,
  pageOf: (p: Paragraph) => number
): boolean {
  if (ed.story || ed.cellAt()) return false;
  let done = false;
  ed.group(() => {
    done = ed.insertBlocks(designedPageBlocks(ed, page, theme, lang, pageOf), true);
  });
  return done;
}

/** Whether the body holds nothing yet: only empty paragraphs. */
export function isBlankDocument(ed: Editor): boolean {
  return ed.doc.body.every(b => b.type !== 'tbl' && (b.type !== 'p' || !paragraphLength(b)));
}

const CLAUSE_NUMBER: Record<GalleryLang, (n: number, title: string) => string> = {
  en: (n, title) => `${n}. ${title}`,
  ar: (n, title) => `البند (${n}): ${title}`,
};

function startPage(blocks: Block[]): Block[] {
  const first = blocks[0];
  if (first?.type === 'p')
    setPPr(first, withProp(first.pPr, 'pPr', 'pageBreakBefore', make('pageBreakBefore')));
  return blocks;
}

/** The whole starter document's blocks: cover, numbered clauses from a new page, closing page on its own page. */
export function designedTemplateBlocks(
  ed: Editor,
  template: DesignedTemplate,
  clauses: readonly ClauseTemplate[],
  theme: DesignTheme,
  lang: GalleryLang,
  pageOf: (p: Paragraph) => number
): Block[] {
  const cover = designedPageBlocks(ed, template.cover, theme, lang, pageOf);
  const body: Block[] = [];
  template.clauses.forEach((id, i) => {
    const clause = clauses.find(c => c.id === id);
    if (!clause) return;
    const text = clause[lang];
    const titlePPr = borders(
      spacing(headingStyle(ed), '240', '120'),
      ['bottom'],
      theme.line,
      BORDER.table,
      'single',
      '4'
    );
    body.push(
      paragraph(
        CLAUSE_NUMBER[lang](i + 1, text.title),
        lang,
        ed,
        titlePPr,
        runProps(theme.primary, { bold: true })
      )
    );
    for (const line of text.body) body.push(paragraph(line, lang, ed, spacing(null, '0', '120')));
  });
  const closing = designedPageBlocks(ed, template.closing, theme, lang, pageOf);
  return [...cover, ...startPage(body), ...startPage(closing)];
}

/**
 * Puts a starter document in, as one undo step: into a blank document, or in place of everything
 * when `replace` is set. Refused (false) when the document has content and `replace` is not set.
 */
export function insertDesignedTemplate(
  ed: Editor,
  template: DesignedTemplate,
  clauses: readonly ClauseTemplate[],
  theme: DesignTheme,
  lang: GalleryLang,
  pageOf: (p: Paragraph) => number,
  replace: boolean
): boolean {
  if (!replace && !isBlankDocument(ed)) return false;
  if (ed.story) ed.setStory(null);
  let done = false;
  ed.group(() => {
    const list = ed.paragraphs();
    const last = list[list.length - 1];
    ed.setSelection({ pid: list[0].id, off: 0 }, { pid: last.id, off: paragraphLength(last) });
    done = ed.insertBlocks(designedTemplateBlocks(ed, template, clauses, theme, lang, pageOf));
  });
  return done;
}
