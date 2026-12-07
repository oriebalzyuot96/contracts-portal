/** The ways Change Case rewrites text. */
export enum CaseMode {
  Sentence = 'sentence',
  Lower = 'lower',
  Upper = 'upper',
  Title = 'title',
  Toggle = 'toggle',
}

/** One letter in the case asked for; a letter whose case form has another length is left as it is. */
const letter = (c: string, up: boolean) => {
  const d = up ? c.toLocaleUpperCase() : c.toLocaleLowerCase();
  return d.length === c.length ? d : c;
};

const isLetter = (c: string) => c.toLocaleLowerCase() !== c.toLocaleUpperCase();

/**
 * The text in the chosen case, the same length as before so positions still hold: Sentence capitalises
 * the first letter of the text and of each sentence, Title the first letter of each word, Toggle swaps
 * each letter. Scripts without case (Arabic) pass through unchanged.
 */
export function convertCase(text: string, mode: CaseMode): string {
  let out = '';
  let wordStart = true;
  let sentenceStart = true;
  for (const c of text) {
    const cased = isLetter(c);
    switch (mode) {
      case CaseMode.Lower:
        out += letter(c, false);
        break;
      case CaseMode.Upper:
        out += letter(c, true);
        break;
      case CaseMode.Toggle:
        out += cased ? letter(c, c === c.toLocaleLowerCase()) : c;
        break;
      case CaseMode.Title:
        out += cased ? letter(c, wordStart) : c;
        break;
      case CaseMode.Sentence:
        out += cased ? letter(c, sentenceStart) : c;
        break;
    }
    if (cased) sentenceStart = false;
    else if (/[.!?؟]/.test(c)) sentenceStart = true;
    wordStart = !cased && !/[\p{L}\p{N}'’]/u.test(c);
  }
  return out;
}
