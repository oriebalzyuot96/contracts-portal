import { SignatureField } from '../../../../../engine/fields';

/** Yes/no settings shared by every field kind. */
export type FieldFlag = keyof Pick<
  SignatureField,
  'required' | 'readOnly' | 'locked' | 'fixedSize' | 'forceApply'
>;

/** Position and size settings, in points. */
export type FieldBox = keyof Pick<SignatureField, 'x' | 'y' | 'width' | 'height'>;
