import { LTR_CHAR, RTL_CHAR } from './direction';
import { ReadingLang } from './read-aloud-text.enum';

export { ReadingLang };

/** Read Aloud speeds offered, as Word offers them. */
export const READ_RATES = [0.75, 1, 1.25, 1.5] as const;
export type ReadRate = (typeof READ_RATES)[number];

/** The voice language for a paragraph: the script most of its letters are in, or its direction when none. */
export function readingLang(text: string, rtl: boolean): ReadingLang {
  let arabic = 0;
  let latin = 0;
  for (const ch of text) {
    if (RTL_CHAR.test(ch)) arabic++;
    else if (LTR_CHAR.test(ch)) latin++;
  }
  if (arabic === latin) return rtl ? ReadingLang.ArSA : ReadingLang.EnUS;
  return arabic > latin ? ReadingLang.ArSA : ReadingLang.EnUS;
}

/**
 * A paragraph split at sentence ends into pieces of at most `max` characters. Chrome cuts off an
 * utterance that runs longer than about fifteen seconds, so long paragraphs go in pieces.
 */
export function speechChunks(text: string, max = 220): string[] {
  const sentences = text.match(/[^.!?؟\n]+[.!?؟]*\s*/gu) ?? [];
  const out: string[] = [];
  let current = '';
  for (const s of sentences) {
    if (current && (current + s).length > max) {
      out.push(current.trim());
      current = '';
    }
    current += s;
    while (current.length > max) {
      const cut = current.lastIndexOf(' ', max) > 0 ? current.lastIndexOf(' ', max) : max;
      out.push(current.slice(0, cut).trim());
      current = current.slice(cut);
    }
  }
  if (current.trim()) out.push(current.trim());
  return out.filter(Boolean);
}

export interface VoiceLike {
  lang: string;
  name: string;
  localService?: boolean;
  default?: boolean;
}

/** A voice for the language: same region first, then same language, a voice on the device before an online one. */
export function pickVoice<V extends VoiceLike>(voices: readonly V[], lang: ReadingLang): V | null {
  const base = lang.slice(0, 2);
  const tag = (v: V) => v.lang.replace('_', '-').toLowerCase();
  const score = (v: V) => (tag(v) === lang.toLowerCase() ? 2 : 0) + (v.localService ? 1 : 0);
  const fits = voices.filter(v => tag(v).startsWith(base));
  return fits.sort((a, b) => score(b) - score(a))[0] ?? null;
}

/** Where each chunk of `speechChunks(text)` starts in the text. */
export function chunkOffsets(text: string, chunks: string[]): number[] {
  let at = 0;
  return chunks.map(c => {
    const i = text.indexOf(c, at);
    const off = i < 0 ? at : i;
    at = off + c.length;
    return off;
  });
}

/** The length of the word starting at `index`, for voices whose boundary events give no length. */
export function spokenWordLength(text: string, index: number): number {
  return /^[\p{L}\p{M}\p{N}_'’-]+/u.exec(text.slice(index))?.[0].length ?? 0;
}
