export interface CmapTable {
  readonly format: number;
  lookup(codePoint: number): number;
}

export interface CmapSegment {
  start: number;
  end: number;
  delta: number;
  rangeOffsetAt: number;
}

export interface CmapCandidate {
  readonly rank: number;
  readonly offset: number;
}

/** A run of consecutive code points written as one format 4 segment. */
export interface CmapRun {
  start: number;
  end: number;
  delta: number;
}
