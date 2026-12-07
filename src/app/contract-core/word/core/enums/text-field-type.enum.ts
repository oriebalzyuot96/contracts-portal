/** The native input type a text field renders. */
export enum TextFieldType {
  Text = 'text',
  Number = 'number',
  Search = 'search',
  Date = 'date',
  Email = 'email',
  Tel = 'tel',
  Url = 'url',
  Password = 'password',
}
export type TextFieldTypeRef = TextFieldType | `${TextFieldType}`;
