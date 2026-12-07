import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';

/** A translation key and its parameters, for a message the field shows under its value. */
export interface InlineTextEntryError {
  key: string;
  params?: Record<string, unknown>;
}

/**
 * Lets the signer type a text field's value on the page instead of in a side editor. The host
 * owns the rules: which placeholder a field shows, and whether a typed value is accepted. `commit`
 * saves an accepted value and returns null, or returns the reason it was refused.
 */
export interface ApprovalInlineTextEntry {
  /** The fields keep their boxed look but cannot be typed into (terms not accepted, read-only). */
  readOnly?: boolean;
  placeholder(field: FieldInterfaceNew): string;
  commit(field: FieldInterfaceNew, value: string): InlineTextEntryError | null;
}
