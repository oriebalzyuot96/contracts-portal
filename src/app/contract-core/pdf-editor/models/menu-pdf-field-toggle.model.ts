/** A yes/no setting of a field the screen offers in the field's menu (Required, Read only). */
export interface PdfFieldMenuToggle {
  /** The screen's own name for the setting, handed back when it is toggled. */
  readonly key: string;
  /** Translation key of the row. */
  readonly label: string;
  readonly checked: boolean;
}
