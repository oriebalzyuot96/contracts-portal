export interface OcrModelRecord {
  readonly id: string;
  readonly file: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly source: string;
  readonly licence: string;
  readonly role?: string;
  readonly alphabet?: string;
  readonly alphabetSize?: number;
}
