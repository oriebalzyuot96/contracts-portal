import type { PdfPageSize } from '../../types/pdf-feature-host.types';
import type { HitRedaction, SearchHit } from '../../types/text-search.types';
import { HIT_REDACTION_PAD } from '../../constants/hit-redaction.constants';

/**
 * The areas that cover every search match, one per line a match spans, grown by a small margin so
 * the tops and tails of the letters are covered too and cut at the page edge. A match with no
 * drawn area (read through the viewer's own text) is skipped. O(hits).
 */
export function hitRedactions(hits: readonly SearchHit[], pageSize: (page: number) => PdfPageSize): HitRedaction[] {
  const areas: HitRedaction[] = [];
  for (const hit of hits) {
    const size = pageSize(hit.page);
    for (const box of hit.boxes) {
      if (!(box.width > 0) || !(box.height > 0)) continue;
      const pad = box.height * size.height * HIT_REDACTION_PAD;
      const x = Math.max(0, box.left * size.width - pad);
      const y = Math.max(0, box.top * size.height - pad);
      const right = Math.min(size.width, (box.left + box.width) * size.width + pad);
      const bottom = Math.min(size.height, (box.top + box.height) * size.height + pad);
      areas.push({ page: hit.page, rect: { x, y, width: right - x, height: bottom - y } });
    }
  }
  return areas;
}
