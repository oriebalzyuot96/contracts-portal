import { PdfDict } from '../objects';

export interface FilterStep {
  name: string;
  params: PdfDict | undefined;
}
