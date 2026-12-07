import type { DocxListFormat, DocxListMarker } from './pdf-docx.types';

const ALPHA = 'أبتثجحخدذرزسشصضطظعغفقكلمنهوي';

const BULLET_GLYPHS = new Map<string, string>([
  ['', '•'],
  ['', '▪'],
  ['', '❖'],
  ['', '➢'],
  ['', '✓'],
  ['', '○'],
  ['-', '-'],
  ['–', '–'],
  ['—', '—'],
  ['*', '•'],
]);

const PLAIN_BULLETS = '•◦▪■●○‣·□';
const ROMAN_VALUES: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
const ROMAN = /^m{0,3}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/;

function romanValue(text: string): number | null {
  const lower = text.toLowerCase();
  if (!ROMAN.test(lower)) return null;
  let total = 0;
  for (let i = 0; i < lower.length; i++) {
    const value = ROMAN_VALUES[lower[i]];
    const next = ROMAN_VALUES[lower[i + 1]] ?? 0;
    total += value < next ? -value : value;
  }
  return total;
}

const digitValue = (text: string): number =>
  Number(
    text
      .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0))
  );

/** What a list marker ("1.", "(a)", "iv)", "أ-", a bullet) says: its numbering format, value and punctuation. */
export function parseMarker(marker: string): DocxListMarker | null {
  const text = marker.trim();
  if (!text) return null;
  if ([...text].length === 1 && (PLAIN_BULLETS.includes(text) || BULLET_GLYPHS.has(text))) {
    const weak = !PLAIN_BULLETS.includes(text) && text.charCodeAt(0) < 0xf000;
    return { format: 'bullet', value: 1, open: '', close: '', depth: 1, bullet: BULLET_GLYPHS.get(text) ?? text, weak };
  }
  const dotted = /^(\d{1,3}(?:\.\d{1,3})+)\.?$/.exec(text);
  if (dotted) {
    const parts = dotted[1].split('.');
    return {
      format: 'decimal',
      value: Number(parts.at(-1)),
      open: '',
      close: text.endsWith('.') ? '.' : '',
      depth: parts.length,
      bullet: '',
      weak: false,
    };
  }
  const parts = /^(\()?(.+?)([.)\-])?$/.exec(text);
  if (!parts) return null;
  const [, open = '', body, close = ''] = parts;
  if (open && close !== ')') return null;
  if (!open && !close) return null;
  const make = (format: DocxListFormat, value: number, weak: boolean): DocxListMarker => ({
    format,
    value,
    open,
    close,
    depth: 1,
    bullet: '',
    weak,
  });
  if (/^\d{1,3}$/.test(body)) return make('decimal', Number(body), false);
  if (/^[٠-٩۰-۹]{1,3}$/.test(body)) return make('hindiNumbers', digitValue(body), false);
  if (/^[a-zA-Z]$/.test(body)) {
    const index = body.toLowerCase().charCodeAt(0) - 96;
    return make(body === body.toUpperCase() ? 'upperLetter' : 'lowerLetter', index, true);
  }
  if (/^[ivxlcdmIVXLCDM]{2,6}$/.test(body)) {
    const value = romanValue(body);
    return value === null ? null : make(body === body.toUpperCase() ? 'upperRoman' : 'lowerRoman', value, true);
  }
  if (body.length === 1 && ALPHA.includes(body)) {
    return make('arabicAlpha', ALPHA.indexOf(body) + 1, true);
  }
  return null;
}
