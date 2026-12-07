/** A recipient the empty spot's menu can add fields for; `current` is the one fields go to now. */
export interface PdfMenuRecipient {
  readonly key: string;
  readonly name: string;
  readonly color: string;
  readonly current: boolean;
  /** Fields can be moved to or from this recipient ("Prefilled by you" cannot). Defaults to true. */
  readonly movable?: boolean;
  /** The sender: takes any field but a signature, initials or QR code, and its own fields can move out. */
  readonly prefilled?: boolean;
  /** The `filledBy` values of this recipient's fields; without them fields are matched by colour. */
  readonly filledBy?: readonly string[];
}
