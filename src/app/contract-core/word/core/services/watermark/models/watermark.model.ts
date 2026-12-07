import type { WatermarkSpec } from '../../../../engine/watermark';

/** What the watermark dialog opens with. */
export interface WatermarkRequest {
  text: string;
  exists: boolean;
  /** The settings of the watermark the document has, or null. */
  spec: WatermarkSpec | null;
}
