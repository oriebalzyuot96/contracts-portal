/** What to do when a field name is already taken. */
export enum DuplicateNamePolicy {
  /** Throw a FormBuilderError. */
  Fail = 'fail',
  /** Append _2, _3, ... until the name is free. */
  Suffix = 'suffix',
}
