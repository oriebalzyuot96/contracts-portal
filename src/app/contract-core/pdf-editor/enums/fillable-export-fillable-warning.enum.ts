/** Something about a field that a PDF form cannot carry as the editor shows it. */
export enum FillableWarning {
  /** Stamps, images, barcodes and QR codes have no form-field equivalent; the field is left out. */
  NotRepresentable = 'notRepresentable',
  /** A choice field without options cannot be written; the field is left out. */
  NoOptions = 'noOptions',
  /** The field sits on a page the document does not have, or has no size; it is left out. */
  OffPage = 'offPage',
  /** Written as an empty signature field, to be signed later in a PDF reader. */
  EmptySignature = 'emptySignature',
  /** Written as a text field holding the date; a PDF reader offers no calendar for it. */
  DateAsText = 'dateAsText',
  /** No label to use as the tooltip, so the field's type name is used. */
  TypeNameTooltip = 'typeNameTooltip',
}
