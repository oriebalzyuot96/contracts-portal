import type { MergeFileState } from '../enums/pdf-merge-file-state.enum';

/** One file in the merge list. */
export interface MergePdfFile {
  readonly id: string;
  readonly name: string;
  readonly state: MergeFileState;
  /** Its page count; 0 until it is read or when it cannot be used. */
  readonly pages: number;
  /** The loader repaired damage in the file. */
  readonly repaired: boolean;
  /** The file's bytes, kept only while it can be merged. */
  readonly bytes: Uint8Array | null;
}
