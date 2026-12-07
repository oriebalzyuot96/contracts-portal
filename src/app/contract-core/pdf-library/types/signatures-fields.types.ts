import type { PdfDict, PdfRef } from '../objects';

export interface FormFieldNode {
  readonly ref?: PdfRef;
  readonly dict: PdfDict;
  /** Fully qualified name (partial names joined with dots). */
  readonly name: string;
  /** Field type, inherited from ancestors. */
  readonly fieldType?: string;
  /** Terminal field or merged field/widget: the dicts that are widgets of this field. */
  readonly widgets: readonly { readonly ref?: PdfRef; readonly dict: PdfDict }[];
}

export interface SignatureFieldInfo extends FormFieldNode {
  /** The signature dictionary (/V), when the field is signed. */
  readonly signature?: PdfDict;
  readonly signatureRef?: PdfRef;
}
