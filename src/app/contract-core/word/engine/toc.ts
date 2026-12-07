/**
 * Word's Custom Table of Contents: how many heading levels show, whether page numbers show and the
 * leader before them. Levels and page numbers live in the TOC field code (\o "1-N", \n); the leader
 * is not in the code, Word keeps it on the right tab of each entry, so it is read back from there.
 */
import { Paragraph } from './model';
import { attr, child, make, withProp } from './xml';
import { RTL_RUN, styledParagraph, textInline } from './references';
import { TocLeader } from './toc.enum';

export { TocLeader };

export interface TocOptions {
  /** Heading levels shown, 1 to 9. */
  levels: number;
  pageNumbers: boolean;
  leader: TocLeader;
}

export const DEFAULT_TOC: TocOptions = { levels: 3, pageNumbers: true, leader: TocLeader.Dot };

export const MAX_TOC_LEVELS = 9;

const clampLevels = (n: number) => Math.min(MAX_TOC_LEVELS, Math.max(1, Math.round(n) || 1));

const LEVELS = /\\o\s+"\d-(\d)"/i;
const NO_PAGES = /\\n(?=\s|$)/i;

export function tocCode(o: Pick<TocOptions, 'levels' | 'pageNumbers'>): string {
  return ` TOC \\o "1-${clampLevels(o.levels)}" \\h \\z \\u${o.pageNumbers ? '' : ' \\n'} `;
}

export const isTocCode = (code: string) => /^\s*TOC\b/i.test(code);

/** A table of figures is a TOC field too (\c "Label"); it has no heading levels. */
export const isFiguresCode = (code: string) => /\\c(?=\s|$)/i.test(code);

export function tocLevels(code: string): number {
  const m = LEVELS.exec(code);
  return m ? clampLevels(+m[1]) : DEFAULT_TOC.levels;
}

export const tocShowsPages = (code: string) => !NO_PAGES.test(code);

/** The leader of an entry's right tab; an entry without one (no page numbers) reads as dots. */
export function tocLeaderOf(entry: Paragraph | undefined): TocLeader {
  const tabs = child(entry?.pPr ?? null, 'tabs');
  const right = Array.from(tabs?.children ?? []).find(t => attr(t, 'val') === 'right');
  if (!right) return TocLeader.Dot;
  const leader = attr(right, 'leader');
  return (Object.values(TocLeader) as string[]).includes(leader ?? '')
    ? (leader as TocLeader)
    : TocLeader.None;
}

export function readTocOptions(code: string, entry?: Paragraph): TocOptions {
  return { levels: tocLevels(code), pageNumbers: tocShowsPages(code), leader: tocLeaderOf(entry) };
}

const TITLE = { en: 'Table of Contents', ar: 'جدول المحتويات' };
const MANUAL = {
  en: [
    'Enter chapter title (level 1)',
    'Enter chapter title (level 2)',
    'Enter chapter title (level 3)',
  ],
  ar: [
    'اكتب عنوان الفصل (المستوى 1)',
    'اكتب عنوان الفصل (المستوى 2)',
    'اكتب عنوان الفصل (المستوى 3)',
  ],
};

/** The title Word's automatic tables put over the contents: TOC Heading style, or bold without it. */
export function tocTitleParagraph(arabic: boolean, style: string | null): Paragraph {
  const p = styledParagraph(style, arabic, pPr =>
    style ? pPr : withProp(pPr, 'pPr', 'keepNext', make('keepNext'))
  );
  p.inlines.push({
    ...textInline(TITLE[arabic ? 'ar' : 'en']),
    rPr: style
      ? arabic
        ? RTL_RUN()
        : null
      : withProp(arabic ? RTL_RUN() : null, 'rPr', 'b', make('b')),
  });
  return p;
}

/**
 * Word's Manual Table: a title and two rounds of level 1 to 3 entries to type over, with page
 * numbers after a dot leader. It is plain text, not a field, so Update leaves it alone.
 */
export function manualTocParagraphs(
  arabic: boolean,
  widthTwips: number,
  styleOf: (id: string) => string | null
): Paragraph[] {
  const out = [tocTitleParagraph(arabic, styleOf('TOCHeading'))];
  let page = 1;
  for (let round = 0; round < 2; round++)
    MANUAL[arabic ? 'ar' : 'en'].forEach((text, level) => {
      const style = styleOf(`TOC${level + 1}`);
      const p = styledParagraph(style, arabic, pPr => {
        const tabs = make('tabs');
        tabs.appendChild(
          make('tab', { val: 'right', leader: TocLeader.Dot, pos: String(widthTwips) })
        );
        const withTabs = withProp(pPr, 'pPr', 'tabs', tabs);
        return level && !style
          ? withProp(withTabs, 'pPr', 'ind', make('ind', { left: String(240 * level) }))
          : withTabs;
      });
      p.inlines.push(
        textInline(text),
        { kind: 'tab', rPr: null, wrap: null },
        textInline(String(page++))
      );
      out.push(p);
    });
  return out;
}
