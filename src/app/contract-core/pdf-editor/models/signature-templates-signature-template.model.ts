import type { SignatureSector } from '../types/signature-templates-signature-sector.types';
import type { SignatureStyle } from '../types/signature-templates-signature-style.types';

/** One design of the gallery: a sector in a style. */
export interface SignatureTemplate {
  readonly id: string;
  readonly sector: SignatureSector;
  readonly style: SignatureStyle;
}
