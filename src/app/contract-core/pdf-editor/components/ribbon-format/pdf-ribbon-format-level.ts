import { FORMAT_FULL_WIDTH, FORMAT_TABLET_WIDTH } from '../../constants/ribbon-format.constants';
/** 0: all groups; 1: Spacing and Clause style go to More; 2: a scrolling row of all groups. */
export function ribbonFormatLevel(width: number): 0 | 1 | 2 {
  if (width >= FORMAT_FULL_WIDTH) return 0;
  return width >= FORMAT_TABLET_WIDTH ? 1 : 2;
}
