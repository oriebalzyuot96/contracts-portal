/** A run of text pdf.js found on a page, in shown-page points (top-left origin). */
export interface PageTextItem {
  readonly text: string;
  readonly x: number;
  /** Top of the line box. */
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The font size, from the text matrix. */
  readonly size: number;
  /** 'serif', 'sans-serif' or 'monospace', as pdf.js guesses the font. */
  readonly family: string;
  readonly dir: 'ltr' | 'rtl';
  /** Set only when the page's fonts were read: the run's font is bold. */
  readonly bold?: boolean;
}
