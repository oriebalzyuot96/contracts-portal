/** Saved parts per person: browser storage holds a few megabytes for the whole site, so the gallery keeps well under it. */
export const GALLERY_LIMITS = {
  parts: 100,
  name: 80,
  partChars: 200_000,
  storeChars: 1_000_000,
} as const;
