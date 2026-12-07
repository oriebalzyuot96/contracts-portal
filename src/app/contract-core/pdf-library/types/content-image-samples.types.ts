export interface SampleLayout {
  width: number;
  height: number;
  bpc: number;
  components: number;
  /** Raw sample values (0..2^bpc-1) of one pixel that paints black, or for masks paints nothing. */
  blank: number[];
}

export interface SpaceInfo {
  components: number;
  /** Decoded component values (0..1 before the Decode array) that paint black. */
  black: number[];
}
