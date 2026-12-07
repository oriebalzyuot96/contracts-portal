import type { TrueTypeFont } from '../fonts/truetype';
import type { PdfColor } from '../graphics';
import type { PdfFont } from '../page';
import type { TextAlignment } from '../enums/interactive-text-alignment.enum';
import type { WidgetRotation } from '../enums/interactive-widget-rotation.enum';
import type { PdfField } from '../interactive/fields/field';

export interface FormWarning {
  field: string;
  message: string;
}

export interface AppearanceOptions {
  /**
   * A font for text the field's /DA font cannot show. When it draws a field, it is added to /DR
   * and the field's /DA names it, so viewers that regenerate the appearance use it too.
   */
  font?: PdfFont;
}

export interface FallbackFontOptions {
  /** The /DR key. Default `Fallback1`, `Fallback2`, ... */
  name?: string;
  /**
   * Embed only the glyphs used. Default false: a viewer that lets the user edit the field later
   * needs the whole font.
   */
  subset?: boolean;
}

/** A registered fallback font: the embedded font and its /DR key. */
export interface FallbackFont {
  font: TrueTypeFont;
  name: string;
}

export interface ChoiceOption {
  /** The export value. */
  value: string;
  /** The text shown. */
  display: string;
}

export interface SignatureInfo {
  signed: boolean;
  name?: string;
  reason?: string;
  location?: string;
  contactInfo?: string;
  date?: Date;
  filter?: string;
  subFilter?: string;
  byteRange?: number[];
}

/** Where a new widget goes and how it looks. */
export interface WidgetPlacement {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  borderColor?: PdfColor;
  backgroundColor?: PdfColor;
  borderWidth?: number;
  /** Rotation of the appearance; the page's own rotation when left out, so text reads upright. */
  rotate?: WidgetRotation;
}

export interface CommonFieldOptions {
  tooltip?: string;
  readOnly?: boolean;
  required?: boolean;
}

export interface TextFieldOptions extends WidgetPlacement, CommonFieldOptions {
  value?: string;
  /** 0 (the default) sizes the text to fit. */
  fontSize?: number;
  multiline?: boolean;
  maxLength?: number;
  comb?: boolean;
  password?: boolean;
  alignment?: TextAlignment;
  font?: PdfFont;
}

export interface CheckBoxOptions extends WidgetPlacement, CommonFieldOptions {
  checked?: boolean;
  /** The on-state name (printable ASCII). Default Yes. */
  onValue?: string;
}

export interface RadioOption extends WidgetPlacement {
  value: string;
}

export interface RadioGroupOptions extends CommonFieldOptions {
  selected?: string;
}

export interface ChoiceFieldOptions extends WidgetPlacement, CommonFieldOptions {
  options: readonly (string | ChoiceOption)[];
  selected?: string | readonly string[];
  fontSize?: number;
  /** Combo boxes: allow typing a value that is not an option. */
  editable?: boolean;
  /** List boxes: allow several selections. */
  multiSelect?: boolean;
  font?: PdfFont;
}

export interface FlattenOptions {
  /** Only these fields (by object or name); every field when left out. */
  fields?: readonly (PdfField | string)[];
  /** Regenerate appearances first when NeedAppearances is set. Default true. */
  updateAppearances?: boolean;
  /** Also flatten signature fields (which ends their signatures). Default false. */
  includeSignatures?: boolean;
  /** Passed to appearance generation. */
  font?: PdfFont;
}

export type FieldValue = string | string[] | boolean | undefined;

export interface FieldTreeResult {
  fields: PdfField[];
  truncated: boolean;
}
