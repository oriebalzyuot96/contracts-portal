import type { PropertiesForm } from '../types/document-properties.types';

export interface PropertyField {
  readonly id: keyof PropertiesForm;
  readonly labelKey: string;
}
