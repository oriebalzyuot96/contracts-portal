/** What the text editor needs to type a key into the selected box. */
export interface EditModeTyping {
  selected(): { readonly kind?: string } | null;
  insertText(text: string): boolean;
}
