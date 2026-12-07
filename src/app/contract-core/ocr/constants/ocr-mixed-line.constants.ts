/** A word of the Arabic reading below this confidence may be replaced by a Latin or digit word. */
export const WEAK_WORD = 0.5;

/** A Latin or digit word is taken from the second reading only at or above this confidence. */
export const STRONG_LATIN_WORD = 0.6;

/** A gap between words wider than this many line heights may hide text the Arabic reader skipped. */
export const SUSPICIOUS_GAP = 1.5;

/** Two word boxes are the same word when they share this much of the smaller one's width. */
export const SAME_WORD_OVERLAP = 0.3;
