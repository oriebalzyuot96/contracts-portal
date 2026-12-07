import type { RangeProblem } from '../enums/image-tools-range-problem.enum';
import type { ToolBlock } from '../enums/image-tools-tool-block.enum';

/** Pages typed by the person, read against the other PDF. */
export interface PagePick {
  /** 0-based pages in the order typed, each once; null when the text cannot be used. */
  readonly pages: readonly number[] | null;
  readonly problem: RangeProblem | null;
  /** The part of the text that caused the problem. */
  readonly token: string;
  /** The problem is a range written backwards, like "5-2", inside the file. */
  readonly reversed?: boolean;
}

/** What reading the chosen file found, before anything is inserted. */
export interface InsertSourceCheck {
  readonly pages: number;
  readonly block: ToolBlock | null;
  /** The loader repaired damage in the file. */
  readonly repaired: boolean;
}

/** The file whose pages are being inserted. */
export interface InsertPdfSource {
  readonly bytes: Uint8Array;
  readonly pages: number;
  readonly repaired: boolean;
}
