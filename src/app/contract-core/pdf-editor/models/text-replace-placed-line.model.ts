import { TextDirection } from '@contract-core/pdf-library/fonts/truetype';

export interface PlacedLine {
  readonly text: string;
  readonly direction: TextDirection;
  readonly left: number;
  readonly baseline: number;
}
