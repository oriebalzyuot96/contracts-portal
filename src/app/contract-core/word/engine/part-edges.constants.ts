/** The name tags on the header and footer edges, by the variant of the page's header or footer. */
export const PART_EDGE_LABELS = {
  default: { header: 'WORD_EDITOR_PART_HEADER', footer: 'WORD_EDITOR_PART_FOOTER' },
  first: { header: 'WORD_EDITOR_PART_EDGE_FIRST_HEADER', footer: 'WORD_EDITOR_PART_EDGE_FIRST_FOOTER' },
  odd: { header: 'WORD_EDITOR_PART_EDGE_ODD_HEADER', footer: 'WORD_EDITOR_PART_EDGE_ODD_FOOTER' },
  even: { header: 'WORD_EDITOR_PART_EDGE_EVEN_HEADER', footer: 'WORD_EDITOR_PART_EDGE_EVEN_FOOTER' },
} as const;
