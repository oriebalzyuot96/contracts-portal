/** Today as dd/MM/yyyy, with Arabic-Indic digits in a right-to-left paragraph. */
export function todayText(rtl: boolean, now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const text = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
  return rtl ? text.replace(/\d/g, d => String.fromCharCode(0x0660 + +d)) : text;
}
