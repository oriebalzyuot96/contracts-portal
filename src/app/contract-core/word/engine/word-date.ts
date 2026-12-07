/**
 * Word stores comment and tracked-change times (`w:date`) as the writer's local clock time and marks
 * them with a `Z` it does not mean, and Word and LibreOffice read them back the same way. These keep
 * the editor to that convention so a time written here shows the same in Word.
 */

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** `when` as Word writes it: local clock time, seconds precision, a trailing `Z`. */
export function wordDate(when: Date = new Date()): string {
  return (
    `${pad(when.getFullYear(), 4)}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}` +
    `T${pad(when.getHours())}:${pad(when.getMinutes())}:${pad(when.getSeconds())}Z`
  );
}

const WORD_DATE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?Z?$/;

/** The moment a `w:date` names, read as local clock time; NaN when it is not a date. */
export function wordDateTime(value: string): number {
  const m = WORD_DATE.exec(value);
  if (!m) return +new Date(value);
  const [, y, mo, d, h, mi, s] = m;
  return +new Date(+y, +mo - 1, +d, +h, +mi, +(s ?? 0));
}
