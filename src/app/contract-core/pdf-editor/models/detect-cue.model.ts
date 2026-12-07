import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';

export interface Cue {
  readonly pattern: RegExp;
  readonly type: FieldType;
}
