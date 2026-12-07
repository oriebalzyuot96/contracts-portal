/** Why the builder refused its input. */
export enum FormBuilderErrorCode {
  TooManyFields = 'tooManyFields',
  TooManyOptions = 'tooManyOptions',
  InvalidOptions = 'invalidOptions',
  InvalidName = 'invalidName',
  DuplicateName = 'duplicateName',
  DuplicateId = 'duplicateId',
  ValueTooLong = 'valueTooLong',
  TooltipTooLong = 'tooltipTooLong',
  InvalidMaxLength = 'invalidMaxLength',
  InvalidValue = 'invalidValue',
  InvalidRect = 'invalidRect',
  PageOutOfRange = 'pageOutOfRange',
}
