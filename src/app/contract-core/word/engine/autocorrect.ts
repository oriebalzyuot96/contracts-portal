/** What the editor tidies as the user types, each switchable on its own. */
export interface AutoCorrectOptions {
  /** Replacement table: (c) to a copyright sign, -- to an en dash, fractions, arrows, ellipsis. */
  replace: boolean;
  /** Straight quotes become curly ones. */
  smartQuotes: boolean;
  /** The first letter of a sentence is capitalised. */
  capitalise: boolean;
  /** "* " and "1. " at the start of a paragraph start a bulleted or numbered list. */
  lists: boolean;
  /** Web addresses typed in full become links. */
  links: boolean;
}

export const DEFAULT_AUTOCORRECT: AutoCorrectOptions = {
  replace: true,
  smartQuotes: true,
  capitalise: true,
  lists: true,
  links: true,
};

/** Everything off: what an editor does until the shell hands it the user's options. */
export const NO_AUTOCORRECT: AutoCorrectOptions = {
  replace: false,
  smartQuotes: false,
  capitalise: false,
  lists: false,
  links: false,
};

export const isAutoCorrectOptions = (v: unknown): v is AutoCorrectOptions =>
  !!v &&
  typeof v === 'object' &&
  (Object.keys(DEFAULT_AUTOCORRECT) as (keyof AutoCorrectOptions)[]).every(
    k => typeof (v as Record<string, unknown>)[k] === 'boolean'
  );

/** Replaced the moment the last character is typed. */
export const IMMEDIATE: readonly (readonly [string, string])[] = [
  ['(c)', '©'],
  ['(r)', '®'],
  ['(tm)', '™'],
  ['...', '…'],
  ['<->', '↔'],
  ['->', '→'],
  ['<-', '←'],
  ['=>', '⇒'],
];

const LONGEST_IMMEDIATE = Math.max(...IMMEDIATE.map(([key]) => key.length));

/** Replaced when the word they end is closed by a space or punctuation. */
export const AFTER_WORD: readonly (readonly [string, string])[] = [
  ['--', '–'],
  ['1/2', '½'],
  ['1/4', '¼'],
  ['3/4', '¾'],
];

/** Words that end in a full stop without ending a sentence. */
const ABBREVIATIONS = new Set(['e.g', 'i.e', 'etc', 'vs', 'no', 'art', 'cl', 'mr', 'mrs', 'dr', 'ltd', 'inc', 'co', 'st', 'approx', 'ref']);

/** A replacement of the `remove` characters before the caret by `insert`. */
export interface TextEdit {
  remove: number;
  insert: string;
}

const OPENERS = /[\s([{–—​‎‏ ]/;
const CLOSERS = /[\s.,;:!?)\]}]/;
const URL = /^(?:https?:\/\/|www\.)[^\s]+$/i;

/**
 * The correction for the character just typed, or null. `before` is the paragraph's text up to the
 * caret with the typed character as its last one.
 */
export function correctTyped(before: string, o: AutoCorrectOptions): TextEdit | null {
  const typed = before.slice(-1);
  const prev = before.slice(-2, -1);
  if (o.smartQuotes && (typed === '"' || typed === "'")) {
    const opening = !prev || OPENERS.test(prev);
    const quote = typed === '"' ? (opening ? '“' : '”') : opening ? '‘' : '’';
    return { remove: 1, insert: quote };
  }
  if (o.replace) {
    const tail = before.slice(-LONGEST_IMMEDIATE).toLowerCase();
    for (const [key, value] of IMMEDIATE)
      if (tail.endsWith(key)) return { remove: key.length, insert: value };
  }
  if (!CLOSERS.test(typed)) return null;
  const head = before.slice(0, -1);
  const word = /(\S+)$/.exec(head)?.[1] ?? '';
  if (!word) return null;
  if (o.replace) {
    const hit = AFTER_WORD.find(([key]) => key === word);
    if (hit) return { remove: word.length + 1, insert: hit[1] + typed };
  }
  if (o.capitalise && /^[a-z]/.test(word) && !/[.@/\d]/.test(word.slice(1))) {
    const lead = head.slice(0, head.length - word.length).trimEnd();
    const last = /(\S+)$/.exec(lead)?.[1] ?? '';
    const sentenceStart =
      lead === '' || (/[.!?]$/.test(lead) && !ABBREVIATIONS.has(last.replace(/\.$/, '').toLowerCase()));
    if (sentenceStart) return { remove: word.length + 1, insert: word[0].toUpperCase() + word.slice(1) + typed };
  }
  return null;
}

/** The list a paragraph that holds only this marker and a space starts, or null. */
export function listMarker(before: string): 'bullet' | 'number' | null {
  if (/^[*\-•–]\s$/.test(before)) return 'bullet';
  if (/^(?:\d{1,3}|[A-Za-z])[.)]\s$/.test(before)) return 'number';
  return null;
}

/** A web address ending just before the typed space or Enter, as the start offset in `head` and the link target. */
export function addressBefore(head: string): { start: number; url: string } | null {
  const token = /(\S+)$/.exec(head)?.[1];
  if (!token) return null;
  const trimmed = token.replace(/[.,;:!?)\]}]+$/, '');
  if (!URL.test(trimmed)) return null;
  return {
    start: head.length - token.length,
    url: /^www\./i.test(trimmed) ? 'https://' + trimmed : trimmed,
  };
}

/** The offsets of the address inside `head`, for a link on only the address and not on a trailing full stop. */
export function addressRange(head: string): { start: number; end: number; url: string } | null {
  const hit = addressBefore(head);
  if (!hit) return null;
  const token = /(\S+)$/.exec(head)![1];
  const trimmed = token.replace(/[.,;:!?)\]}]+$/, '');
  return { start: hit.start, end: hit.start + trimmed.length, url: hit.url };
}
