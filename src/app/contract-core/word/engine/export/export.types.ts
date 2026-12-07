import type { AnchorAxis } from '../model';

/** Where a floating picture behind the text sits, as the anchor gives it (a watermark is one). */
export interface FlowBehindText {
  h: AnchorAxis;
  v: AnchorAxis;
  washout: boolean;
}

/** The written header and footer of the ODT master page, with the automatic styles and fonts they use. */
export interface OdtMasterStories {
  fonts: string;
  automatic: string;
  header: string;
  footer: string;
}

/** A picture an ODT part refers to, stored once under Pictures/. */
export interface OdtPicture {
  path: string;
  type: string;
  bytes: Uint8Array;
}
