import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';

export type GlobalShortcut = 'help' | 'goToPage' | 'properties' | `add:${FieldType}`;
