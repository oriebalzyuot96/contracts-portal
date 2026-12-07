/** A reading may lose at most this many characters, or this share of them (the larger), and still be preferred for its confidence. */
export const READING_LOSS_CHARS = 3;
export const READING_LOSS_SHARE = 0.1;

/** A clearly longer reading wins unless its weakest character is more than this much less sure. */
export const READING_LONGER_MARGIN = 0.15;
