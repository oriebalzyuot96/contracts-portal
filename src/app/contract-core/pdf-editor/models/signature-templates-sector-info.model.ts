import type { Text2 } from '../types/signature-templates-text2.types';

export interface SectorInfo {
  readonly icon: string;
  /** Print colour of the sector's designs (the page is paper in every theme). */
  readonly accent: string;
  readonly title: Text2;
  readonly subtitle: Text2;
  /** Role of each party, in order; repeated when there are more parties. */
  readonly roles: readonly Text2[];
  /** An extra detail written for each party, such as an account or ID number. */
  readonly extra: Text2;
  /** The closing line above the signatures. */
  readonly note: Text2;
}
