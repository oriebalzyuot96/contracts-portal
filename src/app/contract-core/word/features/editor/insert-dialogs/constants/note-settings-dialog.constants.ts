/** Number formats the note settings offer, by ST_NumberFormat, with the key of their names. */
export const NOTE_FORMAT_CHOICES: { value: string; key: string }[] = [
  { value: 'decimal', key: 'WORD_EDITOR_NOTE_FMT_DECIMAL' },
  { value: 'lowerRoman', key: 'WORD_EDITOR_NOTE_FMT_LOWER_ROMAN' },
  { value: 'upperRoman', key: 'WORD_EDITOR_NOTE_FMT_UPPER_ROMAN' },
  { value: 'lowerLetter', key: 'WORD_EDITOR_NOTE_FMT_LOWER_LETTER' },
  { value: 'upperLetter', key: 'WORD_EDITOR_NOTE_FMT_UPPER_LETTER' },
  { value: 'arabicAbjad', key: 'WORD_EDITOR_NOTE_FMT_ABJAD' },
  { value: 'arabicAlpha', key: 'WORD_EDITOR_NOTE_FMT_ALPHA' },
  { value: 'hindiNumbers', key: 'WORD_EDITOR_NOTE_FMT_HINDI' },
  { value: 'chicago', key: 'WORD_EDITOR_NOTE_FMT_CHICAGO' },
];

export const NOTE_RESTART_CHOICES: { value: string; key: string }[] = [
  { value: 'continuous', key: 'WORD_EDITOR_NOTE_RESTART_CONTINUOUS' },
  { value: 'eachSect', key: 'WORD_EDITOR_NOTE_RESTART_SECTION' },
];

export const NOTE_RESTART_PAGE_CHOICE = { value: 'eachPage', key: 'WORD_EDITOR_NOTE_RESTART_PAGE' };

/** Where footnotes stand: at the foot of the page, right under the text, or at the end of the section. */
export const FOOT_POS_CHOICES: { value: string; key: string }[] = [
  { value: 'pageBottom', key: 'WORD_EDITOR_NOTE_POS_PAGE_BOTTOM' },
  { value: 'beneathText', key: 'WORD_EDITOR_NOTE_POS_BENEATH' },
  { value: 'sectEnd', key: 'WORD_EDITOR_NOTE_POS_SECTION_END' },
];

/** Where endnotes stand: after the last paragraph of the document, or at the end of each section. */
export const END_POS_CHOICES: { value: string; key: string }[] = [
  { value: 'docEnd', key: 'WORD_EDITOR_NOTE_POS_DOC_END' },
  { value: 'sectEnd', key: 'WORD_EDITOR_NOTE_POS_SECTION_END' },
];
