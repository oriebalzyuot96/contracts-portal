import type { TextIssueKind } from '../types/text-check-text-issue-kind.types';

export const TEXT_ISSUE_KINDS: readonly TextIssueKind[] = [
  'repeatedWord',
  'doubleSpace',
  'spaceBeforePunctuation',
  'missingSpaceAfterPunctuation',
  'lowercaseSentence',
  'mixedDigits',
  'unbalancedBrackets',
];

/** Translation keys naming each kind, and explaining it. */
export const TEXT_ISSUE_LABEL: Record<TextIssueKind, { title: string; hint: string }> = {
  doubleSpace: { title: 'PDF_EDITOR_CHECK_DOUBLE_SPACE', hint: 'PDF_EDITOR_CHECK_DOUBLE_SPACE_HINT' },
  repeatedWord: { title: 'PDF_EDITOR_CHECK_REPEATED', hint: 'PDF_EDITOR_CHECK_REPEATED_HINT' },
  spaceBeforePunctuation: { title: 'PDF_EDITOR_CHECK_SPACE_BEFORE', hint: 'PDF_EDITOR_CHECK_SPACE_BEFORE_HINT' },
  missingSpaceAfterPunctuation: { title: 'PDF_EDITOR_CHECK_SPACE_AFTER', hint: 'PDF_EDITOR_CHECK_SPACE_AFTER_HINT' },
  lowercaseSentence: { title: 'PDF_EDITOR_CHECK_CAPITAL', hint: 'PDF_EDITOR_CHECK_CAPITAL_HINT' },
  mixedDigits: { title: 'PDF_EDITOR_CHECK_DIGITS', hint: 'PDF_EDITOR_CHECK_DIGITS_HINT' },
  unbalancedBrackets: { title: 'PDF_EDITOR_CHECK_BRACKETS', hint: 'PDF_EDITOR_CHECK_BRACKETS_HINT' },
};
