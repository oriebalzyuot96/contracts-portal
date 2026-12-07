/** Changes are batched for this long before they are sent. */
export const SEND_DELAY = 300;

/** A held block is released once the caret has left it for this long, or nothing was typed for IDLE. */
export const RELEASE_AFTER = 2000;

export const IDLE = 20000;

export const SWEEP = 1000;

export const RETRY_MAX = 30000;

/** Tries that never reach the server before co-editing gives up quietly (about 15 s with the backoff). */
export const MAX_FAILED_TRIES = 4;
