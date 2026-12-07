/** Signature fields (read-only here) and fields of an unknown type. */
import { PdfArray, PdfDict } from '../../objects';
import type { SignatureInfo } from '../../types/interactive-acroform.types';
import { FieldType } from '../../enums/interactive-field-type.enum';
import { dictDate, textOf } from '../shared';
import { PdfField, valueText } from './field';

export class PdfSignatureField extends PdfField {
  readonly type = FieldType.Signature;

  #signature(): PdfDict | undefined {
    return this.form.doc.context.lookupMaybe(this.dict.get('V'), PdfDict);
  }

  isSigned(): boolean {
    return this.#signature() !== undefined;
  }

  getValue(): boolean {
    return this.isSigned();
  }

  getSignatureInfo(): SignatureInfo {
    const v = this.#signature();
    if (!v) return { signed: false };
    return {
      signed: true,
      name: textOf(v.lookup('Name')),
      reason: textOf(v.lookup('Reason')),
      location: textOf(v.lookup('Location')),
      contactInfo: textOf(v.lookup('ContactInfo')),
      date: dictDate(v, 'M'),
      filter: v.name('Filter'),
      subFilter: v.name('SubFilter'),
      byteRange: v.lookupMaybe('ByteRange', PdfArray)?.asNumbers(),
    };
  }
}

export class PdfUnknownField extends PdfField {
  readonly type = FieldType.Unknown;

  getValue(): string | undefined {
    return valueText(this.rawValue());
  }
}
