/** Quiet time after the last change of a page before its thumbnail is copied again. */
export const THUMBS_IDLE_MS = 300;

/** Longest wait for an idle moment once that quiet time is over, so a busy page still gets its copy. */
export const THUMBS_IDLE_TIMEOUT_MS = 200;

/** Most time thumbnail copies take in one task before the rest wait for the next frame. */
export const THUMBS_FILL_BUDGET_MS = 12;
