import type { PdfColor } from './graphics.types';
import type { PdfRef } from '../objects';
import type { PdfFont } from './page.types';
import type { DuplicateNamePolicy } from '../enums/form-builder-duplicate-name-policy.enum';
import type { FormFieldKind } from '../enums/form-builder-form-field-kind.enum';
import type { FormTextAlign } from '../enums/form-builder-form-text-align.enum';
import type { ReadingDirection } from '../enums/form-builder-reading-direction.enum';

/**
 * A rectangle on the page as the viewer shows it: PDF points at scale 1, origin at the top-left
 * corner of the displayed page (after /Rotate, relative to the crop box), y growing downwards.
 * This is the convention of the editor's field model (`position` and `size`).
 */
export interface ViewRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface FormFieldBase {
  /** The caller's identifier; results are reported under it. */
  readonly id: string;
  /** Partial field name (/T); the id when left out. Dots are replaced, the length is capped. */
  readonly name?: string;
  /** Zero-based page index. */
  readonly pageIndex: number;
  /** Tooltip read by assistive technology (/TU). */
  readonly tooltip?: string;
  readonly required?: boolean;
  readonly readOnly?: boolean;
  /** Explicit position in the page's tab order; fields without one follow in reading order. */
  readonly tabIndex?: number;
  /** Right-to-left content: right aligned by default, drawn with the complex-script font. */
  readonly rtl?: boolean;
}

export interface WidgetFieldBase extends FormFieldBase {
  readonly rect: ViewRect;
}

export interface TextStyleSpec {
  /** Font size in points; 0 (the default) sizes the text to the widget. */
  readonly fontSize?: number;
  /** Left by default, right for `rtl` fields. */
  readonly align?: FormTextAlign;
}

export interface TextFieldSpec extends WidgetFieldBase, TextStyleSpec {
  readonly kind: FormFieldKind.Text;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly multiline?: boolean;
  readonly password?: boolean;
  readonly maxLength?: number;
  /** Evenly spaced cells, one per character; needs `maxLength`. */
  readonly comb?: boolean;
}

/** A text field whose value is a date string, written as given (no format script is attached). */
export interface DateFieldSpec extends WidgetFieldBase, TextStyleSpec {
  readonly kind: FormFieldKind.Date;
  readonly value?: string;
  readonly defaultValue?: string;
}

export interface CheckboxFieldSpec extends WidgetFieldBase {
  readonly kind: FormFieldKind.Checkbox;
  readonly checked?: boolean;
  readonly defaultChecked?: boolean;
}

export interface RadioOptionSpec {
  /** The export value of the button. */
  readonly value: string;
  readonly rect: ViewRect;
  /** The group's page when left out. */
  readonly pageIndex?: number;
  readonly tooltip?: string;
}

export interface RadioGroupFieldSpec extends FormFieldBase {
  readonly kind: FormFieldKind.RadioGroup;
  readonly options: readonly RadioOptionSpec[];
  readonly selected?: string;
  readonly defaultSelected?: string;
  /** Let the user switch the selected button off again. Default false (/NoToggleToOff). */
  readonly allowDeselect?: boolean;
}

export interface ChoiceOptionSpec {
  /** The export value. */
  readonly value: string;
  /** The text shown; the value when left out. */
  readonly label?: string;
}

export interface DropdownFieldSpec extends WidgetFieldBase, TextStyleSpec {
  readonly kind: FormFieldKind.Dropdown;
  readonly options: readonly ChoiceOptionSpec[];
  readonly selected?: string;
  readonly defaultSelected?: string;
  /** Allow typing a value that is not an option. */
  readonly editable?: boolean;
}

export interface ListBoxFieldSpec extends WidgetFieldBase, TextStyleSpec {
  readonly kind: FormFieldKind.ListBox;
  readonly options: readonly ChoiceOptionSpec[];
  readonly selected?: readonly string[];
  readonly defaultSelected?: readonly string[];
  readonly multiSelect?: boolean;
}

/** An empty signature field (no /V), ready to be signed later. */
export interface SignatureFieldSpec extends WidgetFieldBase {
  readonly kind: FormFieldKind.Signature | FormFieldKind.Initials;
}

export type FormFieldSpec =
  | TextFieldSpec
  | DateFieldSpec
  | CheckboxFieldSpec
  | RadioGroupFieldSpec
  | DropdownFieldSpec
  | ListBoxFieldSpec
  | SignatureFieldSpec;

/**
 * Gives the bytes of a TrueType font for text Helvetica cannot draw, such as the bundled
 * {@link BUNDLED_FALLBACK_FONT_PATH} the application fetched; undefined when it has none. The
 * caller does any fetching: the core never performs network I/O.
 */
export type FormFontProvider = () => Uint8Array | undefined | Promise<Uint8Array | undefined>;

export interface FormBuilderOptions {
  /**
   * A TrueType font (file bytes, or a font already embedded in the document) for text Helvetica
   * cannot encode, such as Arabic. Without it such fields fall back to /NeedAppearances.
   */
  readonly font?: Uint8Array | PdfFont;
  /**
   * Supplies a fallback TrueType font when `font` is not given and a value needs glyphs
   * Helvetica lacks; the one installed with `setFormFontProvider` when left out. Asked at most
   * once per build, and only when needed.
   */
  readonly fontProvider?: FormFontProvider;
  /** Default {@link DuplicateNamePolicy.Fail}. */
  readonly duplicateNames?: DuplicateNamePolicy;
  /** Reading order for tab order. Default left to right. */
  readonly direction?: ReadingDirection;
  /** Border colour of the widgets (/MK /BC); `null` for none. Default mid grey. */
  readonly borderColor?: PdfColor | null;
  /** Border width in points. Default 1. */
  readonly borderWidth?: number;
  /** Background colour of the widgets (/MK /BG). Default none. */
  readonly backgroundColor?: PdfColor;
  /** Text colour. Default black. */
  readonly textColor?: PdfColor;
}

export interface BuiltFormField {
  readonly id: string;
  /** The fully qualified field name as written (sanitised, made unique). */
  readonly name: string;
  readonly kind: FormFieldKind;
  /** The field dictionary. */
  readonly ref: PdfRef;
  /** The widget annotations: the field itself, or one per radio button. */
  readonly widgets: readonly PdfRef[];
  /** True when the value could not be drawn and is left to the viewer. */
  readonly needsViewerAppearance: boolean;
}

export interface FormBuildResult {
  /** One entry per spec, in the order given. */
  readonly fields: readonly BuiltFormField[];
  readonly byId: ReadonlyMap<string, BuiltFormField>;
  /** Whether /NeedAppearances is set on the form after the build. */
  readonly needAppearances: boolean;
  readonly warnings: readonly string[];
}
