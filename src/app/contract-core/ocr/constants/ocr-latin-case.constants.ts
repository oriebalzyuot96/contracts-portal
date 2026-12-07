/** Capitals that look like their small letters and differ only in size. */
export const LATIN_CASE_AMBIGUOUS = 'CKOPSUVWXZ';

/** Names that really have such a capital after small letters ("McCain", "MacKay"): left as they are. */
export const LATIN_CASE_KEEP_PREFIXES: readonly string[] = ['Mc', 'Mac'];
