import type { PdfFont } from '../types/page.types';

export interface ShapingFont extends PdfFont {
  layout?(text: string): { readonly glyphs: readonly { readonly gid: number }[] };
  finalize?(): void;
}
