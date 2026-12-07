import type { DocumentProperties } from '@contract-core/pdf-library/interactive';

/** The text fields of the properties dialog. */
export interface PropertiesForm {
  readonly title: string;
  readonly author: string;
  readonly subject: string;
  readonly keywords: string;
  readonly creator: string;
  readonly producer: string;
}

export const EMPTY_PROPERTIES_FORM: PropertiesForm = {
  title: '',
  author: '',
  subject: '',
  keywords: '',
  creator: '',
  producer: '',
};

/** A read-only fact about the file: its label key and the value to show. */
export interface PropertyFact {
  readonly id: string;
  readonly labelKey: string;
  readonly value: string | null;
  /** The translation key of a yes/no answer, when the fact is one. */
  readonly answerKey: string | null;
}

export interface LoadedProperties {
  readonly properties: DocumentProperties;
  readonly bytes: number;
}
