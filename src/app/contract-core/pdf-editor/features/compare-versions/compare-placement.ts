import type { PageBox, PlacedBox, VersionChange, VersionPageSize } from '../../types/compare-versions.types';
import type { VersionSide } from '../../enums/compare-versions-version-side.enum';

/** A caret is this wide, as a share of the page width. */
const CARET_WIDTH = 0.4;

const percent = (value: number, of: number): number => (of > 0 ? (value / of) * 100 : 0);

function place(
  box: PageBox,
  size: VersionPageSize,
  change: VersionChange,
  active: boolean,
  caret: boolean
): PlacedBox {
  return {
    changeIndex: change.index,
    kind: change.kind,
    active,
    caret,
    left: percent(box.x + (caret ? box.width : 0), size.width),
    top: percent(box.y, size.height),
    width: caret ? CARET_WIDTH : percent(box.width, size.width),
    height: percent(box.height, size.height),
  };
}

/** The page of one version that shows a change: its words there, or the caret where they are missing. */
export function pageOfChange(change: VersionChange, side: VersionSide): number | null {
  const words = change[side];
  if (words) return words.pageIndex;
  return change.anchorSide === side && change.anchor ? change.anchor.pageIndex : null;
}

/** Every highlight of one version's page, as percentages of that page. */
export function placedBoxes(
  changes: readonly VersionChange[],
  side: VersionSide,
  pageIndex: number,
  size: VersionPageSize,
  activeIndex: number
): PlacedBox[] {
  const placed: PlacedBox[] = [];
  for (const change of changes) {
    const active = change.index === activeIndex;
    for (const box of change[side]?.boxes ?? []) {
      if (box.pageIndex === pageIndex) placed.push(place(box, size, change, active, false));
    }
    if (change.anchorSide === side && change.anchor?.pageIndex === pageIndex) {
      placed.push(place(change.anchor, size, change, active, true));
    }
  }
  return placed;
}
