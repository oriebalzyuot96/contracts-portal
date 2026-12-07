import { RedactPattern } from '../../../../engine/redact';

/** One kind of personal data the Redact dialog can find, with its label. */
export interface RedactChoice {
  pattern: RedactPattern;
  label: string;
}
