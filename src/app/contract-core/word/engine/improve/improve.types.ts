import type { Block, Paragraph, Table, TableRow, TextInline } from '../model';
import type { ImproveKind } from './improve.enum';

/** How many places each fix would change. */
export type ImproveCounts = Record<ImproveKind, number>;

/** Marks a paragraph as edited, so its layout is redone. */
export type TouchParagraph = (p: Paragraph) => void;

export interface FixedRow {
  table: Table;
  row: TableRow;
}

/** A run of empty paragraphs in one block list: the first stays, the others go. */
export interface EmptyRun {
  list: Block[];
  kept: Paragraph;
  extra: Paragraph[];
}

/** Two or more spaces at `at` in the inline's text. */
export interface SpaceRun {
  para: Paragraph;
  inline: TextInline;
  at: number;
  length: number;
}

export interface SpaceFindings {
  emptyRuns: EmptyRun[];
  spaceRuns: SpaceRun[];
}

/** A run whose direct font or size differs from the body's, with the run properties that fix it. */
export interface FontFix {
  para: Paragraph;
  inline: TextInline;
  rPr: Element | null;
}

export interface FontFindings {
  /** The body's most used fonts and size (points); null when the body has no such text. */
  latin: string | null;
  complex: string | null;
  size: number | null;
  fixes: FontFix[];
}

export interface ImproveOptions {
  /** The gallery style Redesign tables gives every table; one of TABLE_DESIGNS. */
  tableStyle?: string;
}
