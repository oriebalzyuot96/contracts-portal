export interface ProtoField {
  readonly field: number;
  readonly wire: number;
  readonly value: number;
  readonly bytes: Uint8Array | null;
}
