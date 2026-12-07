/** A line that ends with one of these, or is only a closing brace, is a line of code. */
export const CODE_LINE_END = /[;{}]$|^[})\]]+[;,]?$/;

/** Marks that settle a line as code on their own. */
export const CODE_STRONG = /=>|==|!=|->|::|\(\)|<\/?[A-Za-z][^>]*>|\w\([^)]*\)\s*[;{]|\b(?:function|const|let|var|return|import|class|def|SELECT|FROM|WHERE)\b.*[=(;{]/;

/** Marks that count towards a line being code when two of them are present. */
export const CODE_WEAK = /[{}[\]()<>=_;]/g;

/** A line is code only when this share of its characters are Latin letters, digits, spaces or code marks. */
export const CODE_MIN_PLAIN_SHARE = 0.9;

/** The look-alikes of a double bar between two spaces. */
export const DOUBLE_BAR_LOOKALIKES = /(^|\s)(?:\|[lI1]|[lI1]\||ll)(?=\s|$)/g;

/** Lines that follow each other at most this many line heights apart belong to one block of code. */
export const CODE_BLOCK_GAP = 1.2;

/** A name introduced by one of these words (`let l1 = 0`) cannot start with a digit. */
export const CODE_DECLARATION = /\b(let|const|var|function|class|def|int|float|double|string|bool)(\s+)(\d)(\w*)/g;

/** The letter a digit at the start of a name stands for in a reading: the digit's look-alike. */
export const CODE_NAME_LETTER: Readonly<Record<string, string>> = { '0': 'O', '1': 'l', '5': 'S', '8': 'B' };
