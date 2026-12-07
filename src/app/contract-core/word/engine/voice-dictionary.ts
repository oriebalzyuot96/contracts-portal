import { escapeRegExp, foldSpoken, stripMarks } from './spoken-fold';

/** A word or name the recogniser keeps getting wrong, and what to write instead. */
export interface VoiceCorrection {
  heard: string;
  write: string;
}

/** One user's dictation dictionary: corrections, and words always written with their own spelling. */
export interface VoiceDictionary {
  corrections: VoiceCorrection[];
  words: string[];
}

export const EMPTY_VOICE_DICTIONARY: VoiceDictionary = { corrections: [], words: [] };

/** Where a word ends in Arabic or English: a space, a mark, or the ends of the text. */
const EDGE = '[\\s.,;:!?()«»"،؛؟]';

/** Replaces each whole-word occurrence of `from` (matched as the recogniser spells it, any case) with `to`. */
function replaceSpoken(text: string, from: string, to: string): string {
  const key = foldSpoken(stripMarks(from).trim());
  if (!key) return text;
  const re = new RegExp(`(^|${EDGE})${escapeRegExp(key)}(?=$|${EDGE})`, 'gu');
  const bare = stripMarks(text);
  const matches = [...foldSpoken(bare).matchAll(re)];
  if (!matches.length) return text;
  let out = '';
  let last = 0;
  for (const m of matches) {
    const start = m.index + m[1].length;
    out += bare.slice(last, start) + to;
    last = start + key.length;
  }
  return out + bare.slice(last);
}

/**
 * A finished phrase with the user's dictionary applied before it is typed: corrections first,
 * longest heard text first so a longer name is not cut by a shorter one, then custom words in
 * their own spelling ("azm holding" → "AZM Holding").
 */
export function applyVoiceDictionary(text: string, dict: VoiceDictionary): string {
  let out = text;
  const corrections = [...dict.corrections].sort((a, b) => b.heard.length - a.heard.length);
  for (const c of corrections) out = replaceSpoken(out, c.heard, c.write);
  for (const w of [...dict.words].sort((a, b) => b.length - a.length)) out = replaceSpoken(out, w, w);
  return out;
}
