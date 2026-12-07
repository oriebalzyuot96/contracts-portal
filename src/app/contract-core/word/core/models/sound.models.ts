/** One synthesized tone: a pitch glide from f0 to f1 Hz over d seconds at gain g, starting `at` seconds in. */
export interface Tone {
  f0: number;
  f1: number;
  d: number;
  g: number;
  type?: OscillatorType;
  at?: number;
  /** Filtered noise swept from f0 to f1 Hz instead of a pitch: a whoosh. */
  noise?: boolean;
}
