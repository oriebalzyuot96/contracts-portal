import type { PdfColor } from './graphics.types';
import type { FormTextAlign } from '../enums/form-builder-form-text-align.enum';
import type { FormFont } from './form-builder-fonts.types';

/** Border and background of a widget, as written to /MK and /BS and drawn in its appearance. */
export interface WidgetStyle {
  readonly borderWidth: number;
  readonly borderColor?: PdfColor;
  readonly backgroundColor?: PdfColor;
}

export interface TextAppearanceInput {
  readonly font: FormFont;
  /** 0 sizes the text to the box. */
  readonly fontSize: number;
  readonly color: PdfColor;
  readonly align: FormTextAlign;
  readonly multiline?: boolean;
  readonly password?: boolean;
  /** Number of comb cells (/MaxLen), when the field is a comb. */
  readonly comb?: number;
}

export interface ListAppearanceInput {
  readonly font: FormFont;
  readonly fontSize: number;
  readonly color: PdfColor;
  readonly align: FormTextAlign;
  /** Indices of the selected rows. */
  readonly selected: ReadonlySet<number>;
}

/** The on and off content of a check box or radio button. */
export interface ButtonAppearanceOps {
  readonly on: string[];
  readonly off: string[];
}
