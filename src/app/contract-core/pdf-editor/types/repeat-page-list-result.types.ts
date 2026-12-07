/** Why a typed page list cannot be used (a translation key), or the 0-based pages it names. */
export type PageListResult = { pages: number[]; error: null } | { pages: []; error: string };
