/**
 * The part of the editor's field model the builder reads, typed structurally so this library
 * does not import UI code. The editor's `FieldInterfaceNew` and its variants are assignable.
 */
export interface EditorFieldLike {
  readonly id: string;
  /** The editor's `FieldType` value. */
  readonly type: string;
  /** Zero-based page index. */
  readonly page: number;
  /** Top-left corner on the displayed page, in PDF points at scale 1. */
  readonly position: { readonly x: number; readonly y: number };
  readonly size: { readonly width: number; readonly height: number };
  readonly required?: boolean;
  readonly immutable?: boolean;
  readonly isRTL?: boolean;
  readonly description?: string;
  readonly value?: string | number | boolean | null;
  readonly defaultValue?: string;
  readonly formatting?: { readonly fontSize?: number };
  readonly options?: readonly string[];
  readonly characterLimit?: number;
  readonly checked?: boolean;
  readonly format?: string;
}
