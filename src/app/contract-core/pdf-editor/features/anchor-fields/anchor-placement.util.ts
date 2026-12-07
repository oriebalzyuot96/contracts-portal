import type { PdfRect } from '../../models/geometry-pdf-rect.model';
import type { PdfSize } from '../../models/geometry-pdf-size.model';
import { AnchorAlign } from '../../enums/anchor-fields-anchor-align.enum';
import { MatchPick } from '../../enums/anchor-fields-match-pick.enum';
import type { AnchorOffset } from '../../models/anchor-fields-anchor-offset.model';
/**
 * The rectangle for a field of `field` size placed around the phrase `box`: beside it, above, below
 * or over it, per `align` (start and end are the phrase's reading start and end, so Arabic mirrors),
 * then moved by `offset` and kept inside the page.
 */
export function placeAroundPhrase(
  box: PdfRect,
  align: AnchorAlign,
  offset: AnchorOffset,
  field: PdfSize,
  page: PdfSize,
  rtl: boolean
): PdfRect {
  const horizontal = align.endsWith('start') ? 'start' : align.endsWith('end') ? 'end' : 'middle';
  const vertical = align.startsWith('top') ? 'top' : align.startsWith('bottom') ? 'bottom' : 'middle';
  const side = rtl ? -1 : 1;
  const isStart = horizontal === 'start';
  const beside = align === AnchorAlign.Start || align === AnchorAlign.End;
  let x: number;
  if (beside) {
    const after = horizontal === 'end';
    const physicalRight = after !== rtl;
    x = physicalRight ? box.x + box.width : box.x - field.width;
  } else if (horizontal === 'middle') {
    x = box.x + (box.width - field.width) / 2;
  } else {
    const physicalLeft = isStart !== rtl;
    x = physicalLeft ? box.x : box.x + box.width - field.width;
  }
  const y =
    vertical === 'top'
      ? box.y - field.height
      : vertical === 'bottom'
        ? box.y + box.height
        : box.y + (box.height - field.height) / 2;
  return {
    x: clamp(x + offset.x * side, page.width - field.width),
    y: clamp(y + offset.y, page.height - field.height),
    width: field.width,
    height: field.height,
  };
}

function clamp(value: number, max: number): number {
  return Math.max(0, Math.min(Math.max(0, max), value));
}

/** The indexes of the matches that get a field by default for the chosen pick. */
export function pickedIndexes(count: number, pick: MatchPick): ReadonlySet<number> {
  if (!count) return new Set();
  if (pick === MatchPick.First) return new Set([0]);
  if (pick === MatchPick.Last) return new Set([count - 1]);
  return new Set(Array.from({ length: count }, (_, index) => index));
}
