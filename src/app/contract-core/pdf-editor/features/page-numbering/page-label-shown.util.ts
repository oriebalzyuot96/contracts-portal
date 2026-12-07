/** The label to show beside page `page` (0-based): the file's own one, unless it is just the number. */
export function pageLabelShown(labels: readonly string[] | null, page: number): string | null {
  const label = labels?.[page]?.trim();
  return label && label !== String(page + 1) ? label : null;
}
