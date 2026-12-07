import type { TrueTypeFont } from '@contract-core/pdf-library/fonts/truetype';

export interface LoadedFont {
  data: Uint8Array;
  font: TrueTypeFont | null;
}
