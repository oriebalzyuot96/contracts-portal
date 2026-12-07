export interface Range {
  readonly low: number;
  readonly high: number;
}

export interface CidRange extends Range {
  readonly cid: number;
  readonly bytes: number;
}
