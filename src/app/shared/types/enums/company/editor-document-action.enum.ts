export enum EditorDocumentActionEnum {
  Signature = 1,
  Initial,
  Stamp,
  SignDate,
  FullName,
  Company,
  JobTitle,
  Email,
  Text,
  CheckBox,
  DropDown,
  RadioButton,
  HijriDate,
  Barcode,
  Mobile,
  Image,
  QrCode,
}

export enum EditorDocumentFieldsTextEnum {
  Signature = 'SIGNATURE',
  Initial = 'INITIAL',
  Stamp = 'STAMP',
  SignDate = 'SIGN_DATE',
  FullName = 'FULL_NAME',
  Company = 'COMPANY',
  JobTitle = 'JOB_TITLE',
  Email = 'EMAIL',
  Text = 'TEXT',
  CheckBox = 'CHECK_BOX',
  DropDown = 'DROP_DOWN',
  RadioButton = 'RADIO',
  HijriDate = 'HIJRI_DATE',
  Barcode = 'BARCODE',
  Mobile = 'MOBILE',
  Image = 'IMAGE',
  QrCode = 'QR_CODE',
}

export const editorDocumentActionToText: Record<
  EditorDocumentActionEnum,
  EditorDocumentFieldsTextEnum
> = {
  [EditorDocumentActionEnum.Signature]: EditorDocumentFieldsTextEnum.Signature,
  [EditorDocumentActionEnum.Initial]: EditorDocumentFieldsTextEnum.Initial,
  [EditorDocumentActionEnum.Stamp]: EditorDocumentFieldsTextEnum.Stamp,
  [EditorDocumentActionEnum.SignDate]: EditorDocumentFieldsTextEnum.SignDate,
  [EditorDocumentActionEnum.FullName]: EditorDocumentFieldsTextEnum.FullName,
  [EditorDocumentActionEnum.Company]: EditorDocumentFieldsTextEnum.Company,
  [EditorDocumentActionEnum.JobTitle]: EditorDocumentFieldsTextEnum.JobTitle,
  [EditorDocumentActionEnum.Email]: EditorDocumentFieldsTextEnum.Email,
  [EditorDocumentActionEnum.Text]: EditorDocumentFieldsTextEnum.Text,
  [EditorDocumentActionEnum.CheckBox]: EditorDocumentFieldsTextEnum.CheckBox,
  [EditorDocumentActionEnum.DropDown]: EditorDocumentFieldsTextEnum.DropDown,
  [EditorDocumentActionEnum.RadioButton]: EditorDocumentFieldsTextEnum.RadioButton,
  [EditorDocumentActionEnum.HijriDate]: EditorDocumentFieldsTextEnum.HijriDate,
  [EditorDocumentActionEnum.Barcode]: EditorDocumentFieldsTextEnum.Barcode,
  [EditorDocumentActionEnum.Mobile]: EditorDocumentFieldsTextEnum.Mobile,
  [EditorDocumentActionEnum.Image]: EditorDocumentFieldsTextEnum.Image,
  [EditorDocumentActionEnum.QrCode]: EditorDocumentFieldsTextEnum.QrCode,
};

/** The palette action that adds a field of a given PDF editor field type (`FieldType` value). */
export const fieldTypeToEditorAction: Readonly<Record<string, EditorDocumentActionEnum>> = {
  Signature: EditorDocumentActionEnum.Signature,
  Initials: EditorDocumentActionEnum.Initial,
  Stamp: EditorDocumentActionEnum.Stamp,
  SignDate: EditorDocumentActionEnum.SignDate,
  FullName: EditorDocumentActionEnum.FullName,
  Company: EditorDocumentActionEnum.Company,
  JobTitle: EditorDocumentActionEnum.JobTitle,
  Email: EditorDocumentActionEnum.Email,
  Text: EditorDocumentActionEnum.Text,
  Checkbox: EditorDocumentActionEnum.CheckBox,
  Dropdown: EditorDocumentActionEnum.DropDown,
  RadioGroup: EditorDocumentActionEnum.RadioButton,
  HijriDate: EditorDocumentActionEnum.HijriDate,
  Barcode: EditorDocumentActionEnum.Barcode,
  Mobile: EditorDocumentActionEnum.Mobile,
  Image: EditorDocumentActionEnum.Image,
  QrCode: EditorDocumentActionEnum.QrCode,
};

/** The PDF editor field types (`FieldType` values) whose palette action is one of `actions`. */
export function fieldTypesForEditorActions(actions: readonly number[]): string[] {
  return Object.entries(fieldTypeToEditorAction)
    .filter(([, action]) => actions.includes(action))
    .map(([type]) => type);
}
