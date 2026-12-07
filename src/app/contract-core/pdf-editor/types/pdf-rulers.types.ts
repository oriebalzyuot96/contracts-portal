export interface Colors {
  bar: string;
  paper: string;
  mute: string;
  accent: string;
  line: string;
  guide: string;
}

export interface Ruler {
  origin: number;
  length: number;
  cm: number;
  band: [number, number] | null;
  pointer: number | null;
  /** Guides of the current page, in px from the start of the span. */
  marks: number[];
  vertical: boolean;
}
