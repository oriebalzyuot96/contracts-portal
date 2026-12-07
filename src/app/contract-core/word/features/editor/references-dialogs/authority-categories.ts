import { TranslationKey } from '../../../core/i18n/translation-key';
import { AUTHORITY_CATEGORIES, AuthorityCategory } from '../../../engine/authorities';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Translate } from '../types/editor.types';

const LABELS: Record<AuthorityCategory, TranslationKey> = {
  [AuthorityCategory.Cases]: 'WORD_EDITOR_AUTHORITY_CASES',
  [AuthorityCategory.Statutes]: 'WORD_EDITOR_AUTHORITY_STATUTES',
  [AuthorityCategory.Other]: 'WORD_EDITOR_AUTHORITY_OTHER',
  [AuthorityCategory.Rules]: 'WORD_EDITOR_AUTHORITY_RULES',
  [AuthorityCategory.Treatises]: 'WORD_EDITOR_AUTHORITY_TREATISES',
  [AuthorityCategory.Regulations]: 'WORD_EDITOR_AUTHORITY_REGULATIONS',
  [AuthorityCategory.Constitutional]: 'WORD_EDITOR_AUTHORITY_CONSTITUTIONAL',
};

/** Word's authority categories as dropdown options; the values are the category numbers as text. */
export function authorityCategoryOptions(t: Translate, testId: string): DropdownOption[] {
  return AUTHORITY_CATEGORIES.map(c => ({
    value: String(c),
    label: t(LABELS[c]),
    testId: `${testId}-${c}`,
  }));
}
