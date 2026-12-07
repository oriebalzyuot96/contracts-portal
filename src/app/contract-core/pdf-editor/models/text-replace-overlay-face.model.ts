import { type PdfRef } from '@contract-core/pdf-library';
import { TextDirection } from '@contract-core/pdf-library/fonts/truetype';
import type { WrappedParagraph } from '@contract-core/pdf-library/fonts/truetype';

/** What the writer needs of a font, whether embedded TrueType or one of the PDF standard fonts. */
export interface OverlayFace {
  readonly ref: PdfRef;
  canEncode(text: string): boolean;
  wrap(
    text: string,
    maxWidth: number,
    size: number,
    options: { direction: TextDirection }
  ): readonly WrappedParagraph[];
  widthOfTextAtSize(text: string, size: number, options: { direction: TextDirection }): number;
  showText(text: string, size: number, options: { direction: TextDirection }): string;
}
