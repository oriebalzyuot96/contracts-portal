/** The kinds of form field the builder creates. */
export enum FormFieldKind {
  Text = 'text',
  /** A text field holding a date string. */
  Date = 'date',
  Checkbox = 'checkbox',
  RadioGroup = 'radioGroup',
  Dropdown = 'dropdown',
  ListBox = 'listBox',
  Signature = 'signature',
  /** An empty signature field for initials. */
  Initials = 'initials',
}
