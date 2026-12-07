/** Date and time for lists and notices, in the app's locale. */
export function formatDateTime(time: number | string, locale: string): string {
  const d = new Date(time);
  if (isNaN(+d)) return '';
  return d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}

/** Short date and time for comment balloons. */
export function formatShortDateTime(time: number | string, locale: string): string {
  const d = new Date(time);
  if (isNaN(+d)) return '';
  return d.toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Local date and minutes without separators that file names refuse, for download names. */
export function fileStamp(time: number): string {
  return new Date(time).toISOString().slice(0, 16).replace(':', '');
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/** "5 minutes ago" in the app's locale with Latin digits; older than a week shows the date. */
export function formatRelative(time: number | string, now: number, locale: string): string {
  const t = +new Date(time);
  if (isNaN(t)) return '';
  const ago = Math.max(0, now - t);
  if (ago >= WEEK) return formatShortDateTime(time, locale);
  const rtf = new Intl.RelativeTimeFormat(`${locale}-u-nu-latn`, { numeric: 'auto' });
  if (ago < MINUTE) return rtf.format(0, 'second');
  if (ago < HOUR) return rtf.format(-Math.floor(ago / MINUTE), 'minute');
  if (ago < DAY) return rtf.format(-Math.floor(ago / HOUR), 'hour');
  return rtf.format(-Math.floor(ago / DAY), 'day');
}
