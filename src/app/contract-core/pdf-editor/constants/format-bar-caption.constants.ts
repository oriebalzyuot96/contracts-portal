/** What the floating format bar is working on, shown at its start so the bar explains itself. */
export const FORMAT_BAR_CAPTION: Readonly<Partial<Record<string, { icon: string; label: string }>>> =
  {
    text: { icon: 'title', label: 'PDF_EDITOR_FORMAT_BAR_TEXT' },
    table: { icon: 'table_chart', label: 'PDF_EDITOR_FORMAT_BAR_TABLE' },
    image: { icon: 'image', label: 'PDF_EDITOR_FORMAT_BAR_IMAGE' },
    shape: { icon: 'category', label: 'PDF_EDITOR_FORMAT_BAR_SHAPE' },
  };
