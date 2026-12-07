import { PdfDict } from '../objects';

export interface DrawAppearanceOptions {
  /** Resources for an appearance stream that has none (form fields relying on /DR). */
  fallbackResources?: PdfDict;
  /** The annotation flags (NoRotate, NoZoom). */
  flags?: number;
}
