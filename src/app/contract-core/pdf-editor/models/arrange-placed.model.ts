import { PdfRect } from './geometry-pdf-rect.model';

export interface Placed {
  readonly id: string;
  readonly page: number;
  readonly rect: PdfRect;
}
