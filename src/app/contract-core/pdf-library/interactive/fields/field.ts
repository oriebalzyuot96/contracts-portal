/** A form field and its widget annotations, with attributes inherited through the field tree. */
import { decodeStream } from '../../filters/decode';
import {
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  PdfString,
  type PdfObject,
} from '../../objects';
import type { Rect } from '../../page';
import { decodeTextString } from '../../text-encoding';
import type { FieldValue } from '../../types/interactive-acroform.types';
import { formatDefaultAppearance, parseDefaultAppearance } from '../appearance';
import type { DefaultAppearance } from '../../types/interactive-appearance.types';
import { AnnotationFlag } from '../../enums/interactive-annotation-flag.enum';
import { FieldFlag } from '../../enums/interactive-field-flag.enum';
import type { FieldType } from '../../enums/interactive-field-type.enum';
import { TextAlignment } from '../../enums/interactive-text-alignment.enum';
import type { PdfForm } from '../form';
import { currentAppearance } from '../flatten';
import { rectOf, textOf } from '../shared';

/** One widget annotation of a field. */
export class PdfWidget {
  constructor(
    readonly field: PdfField,
    readonly dict: PdfDict,
    readonly ref: PdfRef | undefined
  ) {}

  get rect(): Rect | undefined {
    return rectOf(this.dict.lookup('Rect'));
  }

  get pageIndex(): number | undefined {
    return this.field.form.pageIndexOf(this.dict);
  }

  get flags(): number {
    return this.dict.number('F') ?? 0;
  }

  get hidden(): boolean {
    return (this.flags & (AnnotationFlag.Hidden | AnnotationFlag.NoView)) !== 0;
  }

  /** Whether the widget has an appearance a viewer (or flattening) can draw. */
  get hasAppearance(): boolean {
    return currentAppearance(this.field.form.doc.context, this.dict) !== undefined;
  }

  /** Names of the widget's "on" appearance states (every /AP /N state but /Off). */
  get onStates(): string[] {
    const ap = this.dict.lookupMaybe('AP', PdfDict);
    const states = ap?.lookupMaybe('N', PdfDict) ?? ap?.lookupMaybe('D', PdfDict);
    return (states?.keys().map(k => k.value) ?? []).filter(name => name !== 'Off');
  }

  get state(): string | undefined {
    return this.dict.name('AS');
  }

  setState(name: string): void {
    this.dict.set('AS', PdfName.of(name));
  }
}

export abstract class PdfField {
  abstract readonly type: FieldType;

  constructor(
    readonly form: PdfForm,
    readonly dict: PdfDict,
    readonly ref: PdfRef | undefined,
    /** Fully qualified name: partial names of the field and its ancestors, joined by dots. */
    readonly name: string,
    /** The field dictionary, then its ancestors up to the root of the field tree. */
    readonly chain: readonly PdfDict[],
    readonly widgets: PdfWidget[]
  ) {}

  /** An attribute of the field or, when it lacks one, of the nearest ancestor that has it. */
  inherited(key: string): PdfObject | undefined {
    for (const node of this.chain) {
      const value = node.get(key);
      if (value !== undefined) return this.form.doc.context.lookup(value);
    }
    return undefined;
  }

  get partialName(): string | undefined {
    return textOf(this.dict.lookup('T'));
  }

  get alternateName(): string | undefined {
    return textOf(this.dict.lookup('TU'));
  }

  get flags(): number {
    const value = this.inherited('Ff');
    return value instanceof PdfNumber ? value.value : 0;
  }

  hasFlag(flag: FieldFlag): boolean {
    return (this.flags & flag) !== 0;
  }

  setFlag(flag: FieldFlag, on: boolean): void {
    const flags = on ? this.flags | flag : this.flags & ~flag;
    this.dict.set('Ff', PdfNumber.of(flags >>> 0));
  }

  isReadOnly(): boolean {
    return this.hasFlag(FieldFlag.ReadOnly);
  }

  setReadOnly(on: boolean): void {
    this.setFlag(FieldFlag.ReadOnly, on);
  }

  isRequired(): boolean {
    return this.hasFlag(FieldFlag.Required);
  }

  setRequired(on: boolean): void {
    this.setFlag(FieldFlag.Required, on);
  }

  isExported(): boolean {
    return !this.hasFlag(FieldFlag.NoExport);
  }

  defaultAppearance(): DefaultAppearance {
    const da = textOf(this.inherited('DA')) ?? textOf(this.form.acroForm()?.lookup('DA'));
    return parseDefaultAppearance(da);
  }

  setDefaultAppearance(da: DefaultAppearance): void {
    this.dict.set('DA', PdfString.of(formatDefaultAppearance(da)));
  }

  setFontSize(size: number): void {
    this.setDefaultAppearance({ ...this.defaultAppearance(), fontSize: size });
  }

  /** The quadding the field or form sets, if any. */
  explicitAlignment(): TextAlignment | undefined {
    const own = this.inherited('Q');
    const value = own instanceof PdfNumber ? own.value : this.form.acroForm()?.number('Q');
    if (value === TextAlignment.Center || value === TextAlignment.Right) return value;
    return value === TextAlignment.Left ? TextAlignment.Left : undefined;
  }

  alignment(): TextAlignment {
    return this.explicitAlignment() ?? TextAlignment.Left;
  }

  /** The value as stored, for export. */
  abstract getValue(): FieldValue;

  /** Regenerates the widgets' appearances from the current value; false when the viewer has to do it. */
  updateAppearances(): boolean {
    return true;
  }

  protected rawValue(): PdfObject | undefined {
    return this.inherited('V');
  }
}

/** A field value as text: a string, a name, or (rarely) a text stream. */
export function valueText(value: PdfObject | undefined): string | undefined {
  if (value instanceof PdfStream) {
    try {
      return decodeTextString(decodeStream(value, 16 * 1024 * 1024));
    } catch {
      return undefined;
    }
  }
  return textOf(value);
}
