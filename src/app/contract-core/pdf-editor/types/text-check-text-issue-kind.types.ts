/** The kinds of problem the document check finds in the PDF's text. */
export type TextIssueKind =
  | 'doubleSpace'
  | 'repeatedWord'
  | 'spaceBeforePunctuation'
  | 'missingSpaceAfterPunctuation'
  | 'lowercaseSentence'
  | 'mixedDigits'
  | 'unbalancedBrackets';
