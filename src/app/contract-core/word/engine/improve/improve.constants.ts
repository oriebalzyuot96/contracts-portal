import type { TableLookOptions } from '../table-styles';
import { ImproveKind } from './improve.enum';

export const IMPROVE_KINDS: readonly ImproveKind[] = [ImproveKind.Rows, ImproveKind.Spacing, ImproveKind.Empty, ImproveKind.Spaces, ImproveKind.Fonts, ImproveKind.Tables];

/**
 * The fixes for what makes a document hard to edit. Repeated spaces, mixed fonts and a table
 * redesign change its look (spaces often stand for a blank to fill in), so they start unticked and
 * are not counted as problems.
 */
export const IMPROVE_DEFAULT_ON: readonly ImproveKind[] = [ImproveKind.Rows, ImproveKind.Spacing, ImproveKind.Empty];

/** A fixed line height is odd when it is below or above these multiples of the paragraph's largest font size. */
export const LINE_RATIO_MIN = 1;
export const LINE_RATIO_MAX = 1.8;
/** w:line is in twentieths of a point. */
export const TWIPS_PER_POINT = 20;
export const FIXED_LINE_RULES: readonly string[] = ['exact', 'atLeast'];

/** Paragraph properties that give an empty paragraph a job: it ends a section, carries a number, draws a rule. */
export const EMPTY_KEPT_PROPS: readonly string[] = ['sectPr', 'numPr', 'framePr', 'pageBreakBefore', 'pBdr', 'shd'];
/** Wrappers whose text may be edited; text in any other (content control, field, tracked insertion) is left alone. */
export const PLAIN_WRAPS: readonly string[] = ['hyperlink', 'smartTag'];
/** Placeholders and variables in either syntax, braces with stars or slashes with stars. */
export const PLACEHOLDER_SPANS = /\{\*[\s\S]*?\*\}|\/\*[\s\S]*?\*\//g;
export const SPACE_RUNS = / {2,}/g;
export const ONLY_SPACES = /^ *$/;
export const LEADING_SPACES = /^ */;
export const TRAILING_SPACES = / *$/;

export const LATIN_LETTERS = /[A-Za-zÀ-ɏ]/g;
export const COMPLEX_LETTERS = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/g;
/** Fonts whose glyphs are pictures: another font would change what the text shows. */
export const SYMBOL_FONTS: readonly string[] = ['symbol', 'wingdings', 'wingdings 2', 'wingdings 3', 'webdings', 'marlett', 'mt extra'];
/** Body sizes this close to the dominant size, in points, snap to it. */
export const SIZE_SNAP_POINTS = 1;
export const LATIN_FONT_ATTRS: readonly string[] = ['ascii', 'hAnsi', 'asciiTheme', 'hAnsiTheme'];
export const COMPLEX_FONT_ATTRS: readonly string[] = ['cs', 'cstheme'];
/** Outline levels below this are headings; 9 is body text. */
export const BODY_OUTLINE_LEVEL = 9;

/** The gallery styles Redesign tables offers; the first is chosen to start with. */
export const TABLE_DESIGNS: readonly string[] = ['DcTableGrid', 'DcTableAccent', 'DcTableBanded', 'DcTableDark', 'DcTableMinimal'];
/** A redesigned table shows its header row and its banded rows. */
export const TABLE_DESIGN_LOOK: TableLookOptions = { firstRow: true, lastRow: false, firstColumn: false, lastColumn: false, bandedRows: true, bandedColumns: false };
/** Borders and shading set by hand on a table and on a cell, which would hide a design's own. */
export const TABLE_OWN_LOOK: readonly string[] = ['tblBorders', 'shd'];
export const CELL_OWN_LOOK: readonly string[] = ['tcBorders', 'shd'];
