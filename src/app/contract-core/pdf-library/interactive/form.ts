/**
 * Interactive forms (AcroForm, ISO 32000-1 12.7): typed access to the fields, default
 * resources and fonts, NeedAppearances, removing fields and flattening them into the pages.
 */
import type { PdfDocument } from '../document';
import { TrueTypeFont } from '../fonts/truetype';
import { PdfArray, PdfBool, PdfDict, PdfRef, PdfString } from '../objects';
import type { PdfFont } from '../page';
import type {
  AppearanceOptions,
  CheckBoxOptions,
  ChoiceFieldOptions,
  FallbackFont,
  FallbackFontOptions,
  FieldValue,
  FlattenOptions,
  FormWarning,
  RadioGroupOptions,
  RadioOption,
  TextFieldOptions,
} from '../types/interactive-acroform.types';
import { readFieldTree } from './field-tree';
import { PdfButton, PdfCheckBox, PdfRadioGroup } from './fields/button-fields';
import { PdfComboBox, PdfListBox } from './fields/choice-fields';
import type { PdfField, PdfWidget } from './fields/field';
import { PdfSignatureField, PdfUnknownField } from './fields/other-fields';
import { PdfTextField } from './fields/text-field';
import { currentAppearance, drawAppearanceIntoPage } from './flatten';
import {
  createCheckBox,
  createChoiceField,
  createRadioGroup,
  createTextField,
} from './form-builder';
import { AnnotationPageIndex, pageAnnots, removeFromArray } from './shared';

export class PdfForm {
  readonly warnings: FormWarning[] = [];
  #fields: PdfField[] | null = null;
  #truncated = false;
  #fallback: FallbackFont | undefined;
  readonly #pages: AnnotationPageIndex;

  private constructor(readonly doc: PdfDocument) {
    this.#pages = new AnnotationPageIndex(doc);
  }

  static of(doc: PdfDocument): PdfForm {
    return new PdfForm(doc);
  }

  /** The catalog's /AcroForm; with `create`, made when missing. */
  acroForm(create = false): PdfDict | undefined {
    const existing = this.doc.catalog.lookupMaybe('AcroForm', PdfDict);
    if (existing || !create) return existing;
    const form = this.doc.context.obj({ Fields: [], DA: PdfString.of('/Helv 0 Tf 0 g') });
    this.doc.catalog.set('AcroForm', this.doc.context.register(form));
    return form;
  }

  /** The form's default resources (/DR); with `create`, made when missing. */
  defaultResources(create: boolean): PdfDict | undefined {
    const form = this.acroForm(create);
    if (!form) return undefined;
    const existing = form.lookupMaybe('DR', PdfDict);
    if (existing || !create) return existing;
    const dr = this.doc.context.obj({ Font: {} });
    form.set('DR', dr);
    return dr;
  }

  #drFonts(): PdfDict {
    const dr = this.defaultResources(true)!;
    let fonts = dr.lookupMaybe('Font', PdfDict);
    if (!fonts) {
      fonts = this.doc.context.obj({});
      dr.set('Font', fonts);
    }
    return fonts;
  }

  /** The /DR key of a font, adding the font to /DR when it is not there yet. */
  registerResourceFont(font: PdfFont): string {
    const fonts = this.#drFonts();
    for (const [key, value] of fonts.rawEntries()) {
      if (
        value === font.ref ||
        (value instanceof PdfRef && value.objectNumber === font.ref.objectNumber)
      )
        return key;
    }
    const key = fonts.uniqueKey('FC');
    fonts.set(key, font.ref);
    return key.value;
  }

  /**
   * Registers an embedded TrueType font (e.g. an Arabic-capable OFL font) that draws values the
   * /DA font has no glyphs for: they are shaped and laid out right to left instead of being
   * left to the viewer. The font goes into /DR, and fields it draws name it in their /DA.
   */
  registerFallbackFont(
    source: Uint8Array | ArrayBuffer | TrueTypeFont,
    options: FallbackFontOptions = {}
  ): FallbackFont {
    const font =
      source instanceof TrueTypeFont
        ? source
        : TrueTypeFont.embed(this.doc, source, { subset: options.subset ?? false });
    const fonts = this.#drFonts();
    const name = options.name ?? fonts.uniqueKey('Fallback').value;
    fonts.set(name, font.ref);
    font.finalize();
    this.#fallback = { font, name };
    return this.#fallback;
  }

  get fallbackFont(): FallbackFont | undefined {
    return this.#fallback;
  }

  get needAppearances(): boolean {
    return this.acroForm()?.lookupMaybe('NeedAppearances', PdfBool)?.value ?? false;
  }

  setNeedAppearances(on: boolean): void {
    const form = this.acroForm(on);
    if (!form) return;
    if (on) form.set('NeedAppearances', PdfBool.True);
    else form.delete('NeedAppearances');
  }

  /** True when the field tree had a cycle or exceeded the ceilings (the rest was skipped). */
  get truncated(): boolean {
    this.getFields();
    return this.#truncated;
  }

  warn(field: string, message: string): void {
    this.warnings.push({ field, message });
  }

  pageIndexOf(annot: PdfDict): number | undefined {
    return this.#pages.pageOf(annot);
  }

  /** Forgets the cached field list (after the tree or the pages changed). */
  invalidate(): void {
    this.#fields = null;
    this.#pages.reset();
  }

  getFields(): PdfField[] {
    if (!this.#fields) {
      const tree = readFieldTree(this);
      this.#fields = tree.fields;
      this.#truncated = tree.truncated;
    }
    return this.#fields.slice();
  }

  getField(name: string): PdfField | undefined {
    return this.getFields().find(field => field.name === name);
  }

  #typed<T extends PdfField>(
    name: string,
    type: abstract new (...args: never[]) => T,
    label: string
  ): T {
    const field = this.getField(name);
    if (!field) throw new Error(`The form has no field "${name}"`);
    if (!(field instanceof type))
      throw new Error(`"${name}" is a ${field.type} field, not a ${label}`);
    return field;
  }

  getTextField(name: string): PdfTextField {
    return this.#typed(name, PdfTextField, 'text field');
  }

  getCheckBox(name: string): PdfCheckBox {
    return this.#typed(name, PdfCheckBox, 'check box');
  }

  getRadioGroup(name: string): PdfRadioGroup {
    return this.#typed(name, PdfRadioGroup, 'radio group');
  }

  getComboBox(name: string): PdfComboBox {
    return this.#typed(name, PdfComboBox, 'combo box');
  }

  getListBox(name: string): PdfListBox {
    return this.#typed(name, PdfListBox, 'list box');
  }

  getSignature(name: string): PdfSignatureField {
    return this.#typed(name, PdfSignatureField, 'signature field');
  }

  /** Field values by name, for export. */
  getValues(): Record<string, FieldValue> {
    const out: Record<string, FieldValue> = {};
    for (const field of this.getFields())
      if (!(field.name in out)) out[field.name] = field.getValue();
    return out;
  }

  #drawable(field: PdfField): boolean {
    return !(
      field instanceof PdfSignatureField ||
      field instanceof PdfButton ||
      field instanceof PdfUnknownField
    );
  }

  #regenerate(field: PdfField, options: AppearanceOptions): boolean {
    if (
      field instanceof PdfTextField ||
      field instanceof PdfComboBox ||
      field instanceof PdfListBox
    ) {
      return field.updateAppearances(options);
    }
    return field.updateAppearances();
  }

  /**
   * Regenerates the appearances of every text and choice field (and of check boxes and radios
   * without appearances). Clears NeedAppearances when every field could be drawn; otherwise
   * leaves it set and records why in `warnings`.
   */
  updateAppearances(options: AppearanceOptions = {}): boolean {
    let all = true;
    for (const field of this.getFields()) {
      if (this.#drawable(field) && !this.#regenerate(field, options)) all = false;
    }
    if (all) this.setNeedAppearances(false);
    return all;
  }

  /** Removes a field: its widgets from their pages and the field from the tree. */
  removeField(field: PdfField): void {
    for (const widget of field.widgets) this.#removeWidget(widget);
    this.#detach(field.dict, field.chain.slice(1), field.ref);
    this.invalidate();
  }

  #removeWidget(widget: PdfWidget): void {
    const index = widget.pageIndex;
    const pages = index === undefined ? this.doc.getPages() : [this.doc.getPage(index)];
    for (const page of pages) {
      const annots = pageAnnots(page, false);
      if (annots) removeFromArray(this.doc.context, annots, widget.dict, widget.ref);
    }
  }

  #detach(dict: PdfDict, ancestors: readonly PdfDict[], ref: PdfRef | undefined): void {
    const context = this.doc.context;
    const parent = ancestors[0];
    const siblings = parent
      ? parent.lookupMaybe('Kids', PdfArray)
      : this.acroForm()?.lookupMaybe('Fields', PdfArray);
    if (!siblings) return;
    removeFromArray(context, siblings, dict, ref);
    if (parent && !siblings.size()) this.#detach(parent, ancestors.slice(1), undefined);
  }

  /**
   * Draws the fields' appearances into their pages and removes the fields and widgets. Widgets
   * without a usable appearance get one generated first; when one still cannot be drawn its value
   * is lost and a warning says so. When every field is gone the /AcroForm is removed too.
   * Returns the names of the flattened fields.
   */
  flatten(options: FlattenOptions = {}): string[] {
    const appearanceOptions = { font: options.font };
    if ((options.updateAppearances ?? true) && this.needAppearances)
      this.updateAppearances(appearanceOptions);
    const all = this.getFields();
    const wanted = options.fields
      ? all.filter(field => options.fields!.some(f => f === field || f === field.name))
      : all.filter(field => options.includeSignatures || !(field instanceof PdfSignatureField));
    const dr = this.defaultResources(false);
    const flattened: string[] = [];
    for (const field of wanted) {
      const visible = field.widgets.filter(w => !w.hidden && w.pageIndex !== undefined && w.rect);
      if (visible.some(w => !w.hasAppearance) && this.#drawable(field))
        this.#regenerate(field, appearanceOptions);
      for (const widget of field.widgets) {
        if (visible.includes(widget)) {
          const appearance = currentAppearance(this.doc.context, widget.dict);
          const drawn = drawAppearanceIntoPage(
            this.doc.getPage(widget.pageIndex!),
            appearance,
            widget.rect!,
            {
              fallbackResources: dr,
              flags: widget.flags,
            }
          );
          if (!drawn && field.getValue() !== undefined)
            this.warn(field.name, 'A widget had no appearance to flatten; its value is not shown');
        }
        this.#removeWidget(widget);
      }
      this.#detach(field.dict, field.chain.slice(1), field.ref);
      flattened.push(field.name);
    }
    this.#fallback?.font.finalize();
    this.invalidate();
    const roots = this.acroForm()?.lookupMaybe('Fields', PdfArray);
    if (roots && !roots.size()) this.doc.catalog.delete('AcroForm');
    return flattened;
  }

  createTextField(name: string, options: TextFieldOptions): PdfTextField {
    return createTextField(this, name, options);
  }

  createCheckBox(name: string, options: CheckBoxOptions): PdfCheckBox {
    return createCheckBox(this, name, options);
  }

  createRadioGroup(
    name: string,
    buttons: readonly RadioOption[],
    options: RadioGroupOptions = {}
  ): PdfRadioGroup {
    return createRadioGroup(this, name, buttons, options);
  }

  createComboBox(name: string, options: ChoiceFieldOptions): PdfComboBox {
    return createChoiceField(this, name, options, true) as PdfComboBox;
  }

  createListBox(name: string, options: ChoiceFieldOptions): PdfListBox {
    return createChoiceField(this, name, options, false) as PdfListBox;
  }
}
