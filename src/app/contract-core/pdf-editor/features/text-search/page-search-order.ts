import { PDF_MAX_LIVE_PAGES } from '../../../shared/doc-scale.constants';

/** Page indices to search: current page, neighbors, then the rest in order. */
export function pageSearchOrder(pageCount: number, currentPage: number, radius = PDF_MAX_LIVE_PAGES): number[] {
  if (pageCount <= 0) return [];
  const center = Math.min(Math.max(0, currentPage), pageCount - 1);
  const order: number[] = [];
  const seen = new Set<number>();
  const add = (page: number): void => {
    if (page >= 0 && page < pageCount && !seen.has(page)) {
      seen.add(page);
      order.push(page);
    }
  };
  add(center);
  for (let delta = 1; delta <= radius; delta++) {
    add(center - delta);
    add(center + delta);
  }
  for (let page = 0; page < pageCount; page++) {
    add(page);
  }
  return order;
}