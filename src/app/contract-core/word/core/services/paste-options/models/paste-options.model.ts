import type { PasteMode } from '../../../../engine/paste-html';

export interface PasteOffer {
  html: string;
  plain: string;
  mode: PasteMode;
  /** The editor's change count right after the paste; any later change retires the offer. */
  changes: number;
  x: number;
  y: number;
}
