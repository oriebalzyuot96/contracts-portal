import { TranslationKey } from '../../core/i18n/translation-key';
import { RuleOp } from '../../engine/conditions.enum';
import { AmountFormat, VariableError, VariableType } from '../../engine/variables.enum';
import type { PreviewProblem } from '../../core/services/contract-tools/models/contract-tools.model';

/** How each comparison of a conditional clause reads. */
export const RULE_OP_LABELS: Record<RuleOp, TranslationKey> = {
  [RuleOp.Eq]: 'WORD_EDITOR_RULE_OP_EQ',
  [RuleOp.Ne]: 'WORD_EDITOR_RULE_OP_NE',
  [RuleOp.Gt]: 'WORD_EDITOR_RULE_OP_GT',
  [RuleOp.Lt]: 'WORD_EDITOR_RULE_OP_LT',
  [RuleOp.Empty]: 'WORD_EDITOR_RULE_OP_EMPTY',
};

export const VARIABLE_TYPE_LABELS: Record<VariableType, TranslationKey> = {
  [VariableType.Text]: 'WORD_EDITOR_VAR_TYPE_TEXT',
  [VariableType.Date]: 'WORD_EDITOR_VAR_TYPE_DATE',
  [VariableType.Amount]: 'WORD_EDITOR_VAR_TYPE_AMOUNT',
  [VariableType.Number]: 'WORD_EDITOR_VAR_TYPE_NUMBER',
  [VariableType.NationalId]: 'WORD_EDITOR_VAR_TYPE_NATIONALID',
  [VariableType.Iban]: 'WORD_EDITOR_VAR_TYPE_IBAN',
  [VariableType.Phone]: 'WORD_EDITOR_VAR_TYPE_PHONE',
  [VariableType.Email]: 'WORD_EDITOR_VAR_TYPE_EMAIL',
  [VariableType.List]: 'WORD_EDITOR_VAR_TYPE_LIST',
};

export const AMOUNT_FORMAT_LABELS: Record<AmountFormat, TranslationKey> = {
  [AmountFormat.Plain]: 'WORD_EDITOR_VAR_FORMAT_PLAIN',
  [AmountFormat.Grouped]: 'WORD_EDITOR_VAR_FORMAT_GROUPED',
  [AmountFormat.WordsAr]: 'WORD_EDITOR_VAR_FORMAT_WORDSAR',
  [AmountFormat.WordsEn]: 'WORD_EDITOR_VAR_FORMAT_WORDSEN',
};

export const VARIABLE_ERROR_LABELS: Record<VariableError, TranslationKey> = {
  [VariableError.Required]: 'WORD_EDITOR_VAR_ERR_REQUIRED',
  [VariableError.Amount]: 'WORD_EDITOR_VAR_ERR_AMOUNT',
  [VariableError.Number]: 'WORD_EDITOR_VAR_ERR_NUMBER',
  [VariableError.NationalId]: 'WORD_EDITOR_VAR_ERR_NATIONALID',
  [VariableError.Iban]: 'WORD_EDITOR_VAR_ERR_IBAN',
  [VariableError.Phone]: 'WORD_EDITOR_VAR_ERR_PHONE',
  [VariableError.Email]: 'WORD_EDITOR_VAR_ERR_EMAIL',
  [VariableError.Date]: 'WORD_EDITOR_VAR_ERR_DATE',
  [VariableError.List]: 'WORD_EDITOR_VAR_ERR_LIST',
};

/** A fill-preview problem: a placeholder with no variable defined for it. */
export const MISSING_VARIABLE_LABEL: TranslationKey = 'WORD_EDITOR_VAR_ERR_MISSING';

/** The message key for a fill-preview problem. */
export function variableProblemLabel(error: PreviewProblem['error']): TranslationKey {
  return error === 'missing'
    ? MISSING_VARIABLE_LABEL
    : VARIABLE_ERROR_LABELS[error as VariableError];
}
