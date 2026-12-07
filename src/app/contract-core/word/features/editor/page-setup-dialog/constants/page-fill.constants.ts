import type { FillKind } from '../types/page-fill.types';

/** The fills over the page colour, with the key of their names. */
export const FILL_KINDS: { kind: FillKind; key: string }[] = [
  { kind: 'solid', key: 'WORD_EDITOR_PAGE_FILL_SOLID' },
  { kind: 'gradient', key: 'WORD_EDITOR_PAGE_FILL_GRADIENT' },
  { kind: 'picture', key: 'WORD_EDITOR_PAGE_FILL_PICTURE' },
];
