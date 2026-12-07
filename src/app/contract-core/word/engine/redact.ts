/** What the Redact dialog can look for on its own; anything else is typed as custom text. */
export enum RedactPattern {
  Email = 'email',
  Iban = 'iban',
  NationalId = 'nationalId',
  Phone = 'phone',
  Card = 'card',
}

export interface RedactSpec {
  patterns: RedactPattern[];
  /** Words or phrases to black out, matched ignoring case; a line written as /pattern/ is a regular expression. */
  custom: string[];
}

/** The character a redacted letter becomes. */
export const MASK = '█';

const PATTERNS: Record<RedactPattern, RegExp> = {
  [RedactPattern.Email]: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
  [RedactPattern.Iban]: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?\d{1,4})?\b/g,
  [RedactPattern.NationalId]: /(?<!\d)[12]\d{9}(?!\d)/g,
  [RedactPattern.Phone]: /(?<!\d)(?:\+\d{1,3}[ -]?\d{6,12}|(?:00966|966|0)?5\d{8})(?!\d)/g,
  [RedactPattern.Card]: /(?<!\d)(?:\d[ -]?){13,18}\d(?!\d)/g,
};

/** Western digits for Arabic-Indic and Persian ones, letter for letter, so offsets stay the same. */
function digitsFolded(text: string): string {
  return text.replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 0xf));
}

function customRegex(line: string): RegExp | null {
  const t = line.trim();
  if (!t) return null;
  const literal = /^\/(.+)\/([a-z]*)$/.exec(t);
  try {
    return literal
      ? new RegExp(literal[1], literal[2].includes('g') ? literal[2] : literal[2] + 'g')
      : new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  } catch {
    return null;
  }
}

/** The ranges of `text` the spec blacks out, sorted, with overlapping ones joined. */
export function redactionRanges(text: string, spec: RedactSpec): [number, number][] {
  const folded = digitsFolded(text);
  const found: [number, number][] = [];
  const scan = (re: RegExp, source: string) => {
    re.lastIndex = 0;
    for (let m = re.exec(source); m; m = re.exec(source)) {
      if (!m[0]) re.lastIndex++;
      else found.push([m.index, m.index + m[0].length]);
    }
  };
  for (const p of spec.patterns) scan(new RegExp(PATTERNS[p]), folded);
  for (const line of spec.custom) {
    const re = customRegex(line);
    if (re) scan(re, text);
  }
  found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: [number, number][] = [];
  for (const r of found) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

/** The text with every blacked-out range turned into mask characters of the same length. */
export function redactedText(text: string, ranges: [number, number][]): string {
  let out = text;
  for (const [a, b] of [...ranges].reverse()) out = out.slice(0, a) + MASK.repeat(b - a) + out.slice(b);
  return out;
}
