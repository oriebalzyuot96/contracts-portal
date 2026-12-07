import type { FillableKind } from '../enums/fillable-export-fillable-kind.enum';
import type { FillableWarning } from '../enums/fillable-export-fillable-warning.enum';

/** The part of the editor's field model a fillable export reads; `FieldInterfaceNew` fits it. */
export interface EditorFormField {
  readonly id: string;
  /** The editor's `FieldType` value. */
  readonly type: string;
  /** Zero-based page index. */
  readonly page: number;
  /** Top-left corner on the shown page, in PDF points. */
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

/** Where the export gets the editor's fields from; the editor provides it. */
export interface EditorFieldSource {
  fields(): readonly EditorFormField[];
  /** The name people see for a field's type, in the language in use. */
  typeLabel(field: EditorFormField): string;
}

/** What will happen to one editor field. */
export interface FillablePlanItem {
  readonly id: string;
  readonly pageIndex: number;
  /** The label that becomes the field's tooltip. */
  readonly label: string;
  /** Null when the field is left out. */
  readonly kind: FillableKind | null;
  readonly required: boolean;
  readonly readOnly: boolean;
  readonly warnings: readonly FillableWarning[];
}

export interface FillableKindCount {
  readonly kind: FillableKind;
  readonly count: number;
}

export interface FillablePlan {
  readonly items: readonly FillablePlanItem[];
  readonly written: number;
  readonly leftOut: number;
  readonly required: number;
  readonly readOnly: number;
  readonly byKind: readonly FillableKindCount[];
  /** Only the items that carry a warning. */
  readonly flagged: readonly FillablePlanItem[];
}

export interface FillableBuildOptions {
  /**
   * Loads the font for text the standard PDF fonts cannot write, such as Arabic. Called only when
   * some field needs it; a rejection leaves those values for the PDF reader to draw.
   */
  readonly loadFont: FillableFontLoader;
  /** Tab from right to left across a page. */
  readonly rtl: boolean;
}

export interface FillableBuildResult {
  readonly bytes: Uint8Array;
  readonly written: number;
  /** Fields whose value the PDF reader has to draw itself. */
  readonly drawnByReader: number;
  /** Some value needed the Arabic font and it could not be loaded. */
  readonly fontMissing: boolean;
  /** The form builder's own warnings, in English, for diagnostics. */
  readonly warnings: readonly string[];
}

/** What a fillable export needs from the PDF library. */
export interface FillableLibrary {
  /** The form-field kind an editor field becomes; null when it has no equivalent. */
  kindOf(field: EditorFormField): FillableKind | null;
  /** Writes `fields` (all representable) into the document as real form fields. */
  build(
    bytes: Uint8Array,
    fields: readonly EditorFormField[],
    options: FillableBuildOptions
  ): Promise<FillableBuildResult>;
}

export type FillableFontLoader = () => Promise<Uint8Array>;
