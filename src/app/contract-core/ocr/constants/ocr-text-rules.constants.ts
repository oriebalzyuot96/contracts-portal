/** Big-O notation read with a small o: o(1), o(n), o(n2), o(log n). */
export const COMPLEXITY_WORD = /^o(\((?:1|n|k|m|n\^?2|log)\)?)$/;
export const COMPLEXITY_TEXT = /\bo(\((?:1|n|k|m|n\^?2|n log n|log n)\))/g;

/** An answer badge read as a number and one letter: 4a, 12 ى. */
export const BADGE_READING = /^(?:(\d{1,3})\s?[A-Za-zىعيل]|[A-Za-zىعيل]\s?(\d{1,3}))$/;

/** The letter written before the number on an Arabic answer badge (the first letter of "answer"). */
export const BADGE_LETTER = 'ج';

/** A number of eight digits that is a date: day, month, year (or year, month, day). */
export const DATE_DMY = /^(\d{2})(\d{2})(\d{4})$/;
export const DATE_YMD = /^(\d{4})(\d{2})(\d{2})$/;

/** A run of this many digits or more next to a currency word is an amount, grouped in threes. */
export const AMOUNT_MIN_DIGITS = 5;

/** Currency words: riyal, dirham, dinar, dollar, SAR, USD. */
export const CURRENCY_WORD = /^(?:ريال|ريل|ر\.س|درهم|دينار|دولار|SAR|USD|AED|SR|\$)$/;

/** The Arabic thousands separator. */
export const ARABIC_THOUSANDS = '٬';
