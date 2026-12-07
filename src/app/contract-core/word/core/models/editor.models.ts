import { Comment } from '../../engine/comments';

export interface DocStats {
  words: number;
  chars: number;
  charsNoSpaces: number;
  paragraphs: number;
}

/** The word-count dialog: whole document, the selection when there is one, and pages. */
export interface CountSummary {
  doc: DocStats;
  sel: DocStats | null;
  pages: number;
}

/** Formatting at the caret, mirrored by the toolbar. `align` is a ParagraphAlign value. */
export interface FormatState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  /** Word highlight colour name at the caret (w:highlight), or null. */
  highlight: string | null;
  font: string;
  size: number;
  color: string;
  style: string;
  align: string;
  rtl: boolean;
  line: number;
  bullet: boolean;
  number: boolean;
}

/** A top-level comment with the text it covers and its replies. */
export interface CommentView extends Comment {
  quote: string;
  replies: Comment[];
}

export type RowValues = Partial<Record<string, string>>;

/** Copied formatting while the format painter is on; `sticky` keeps it on after one use. */
export interface PainterState {
  fmt: { rPr: Element | null; pPr: Element | null };
  sticky: boolean;
}

/** Script and paragraph direction shown in the status bar, as translated labels. */
export interface LanguageInfo {
  name: string;
  dir: string;
}

/** Where a selection or a placed field sits: page and point in page units. */
export interface PagePoint {
  page: number;
  ptX: number;
  ptY: number;
}
