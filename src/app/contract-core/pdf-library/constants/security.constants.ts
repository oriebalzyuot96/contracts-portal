/** Permission bits: print, modify, copy, annotate, fill forms, extract for accessibility, assemble, print high quality. */
export const PERMISSIONS = {
  print: 1 << 2,
  modify: 1 << 3,
  copy: 1 << 4,
  annotate: 1 << 5,
  fillForms: 1 << 8,
  accessibility: 1 << 9,
  assemble: 1 << 10,
  printHighQuality: 1 << 11,
  all: -4,
} as const;
