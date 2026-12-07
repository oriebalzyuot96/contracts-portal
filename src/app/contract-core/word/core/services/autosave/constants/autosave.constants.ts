export const AUTOSAVE_DELAY_MS = 10_000;

export const AUTOSAVE_KEEP = 5;

/**
 * Keeping a copy writes and compresses the whole package, which holds up typing: it waits for a
 * pause this long, but never more than AUTOSAVE_MAX_WAIT_MS after the first change.
 */
export const AUTOSAVE_QUIET_MS = 2_000;

export const AUTOSAVE_MAX_WAIT_MS = 60_000;
