import { toLatinDigits } from '../editor-port/page-range.util';
import { SplitMode } from '../../enums/image-tools-split-mode.enum';
import { RangeProblem } from '../../enums/image-tools-range-problem.enum';
import { splitFileNames } from './file-names.util';
import type { RangeParse, SplitFilePlan, SplitSettings } from '../../types/image-tools.types';
import { MAX_SPLIT_FILES } from '../../constants/image-tools-11.constants';

const SEPARATORS = /[,;\n،؛]/;
const TOKEN = /^(\d*)(-|–)?(\d*)$/;

function failed(problem: RangeProblem, token = ''): RangeParse {
  return { groups: null, problem, token };
}

/**
 * Page ranges such as `1-3, 4-6, 7-`: each comma-separated part is one file. `7-` runs to the last
 * page and `-3` starts at the first. Pages are 1-based, in either digit system; ranges may overlap.
 */
export function parseSplitRanges(text: string, pageCount: number): RangeParse {
  const parts = toLatinDigits(text)
    .split(SEPARATORS)
    .map(part => part.replace(/\s+/g, ''))
    .filter(Boolean);
  if (!parts.length) return failed(RangeProblem.Empty);
  if (parts.length > MAX_SPLIT_FILES) return failed(RangeProblem.OutOfRange, String(parts.length));
  const groups: number[][] = [];
  for (const part of parts) {
    const match = TOKEN.exec(part);
    if (!match || (!match[1] && !match[3])) return failed(RangeProblem.Invalid, part);
    const dash = !!match[2];
    const first = match[1] ? Number(match[1]) : 1;
    const last = match[3] ? Number(match[3]) : dash ? pageCount : first;
    if (first < 1 || last > pageCount || last < first) return failed(RangeProblem.OutOfRange, part);
    groups.push(Array.from({ length: last - first + 1 }, (_, i) => first - 1 + i));
  }
  return { groups, problem: null, token: '' };
}

/** The pages of each file for a mode, or the problem with what was typed. */
export function groupPages(
  mode: SplitMode,
  settings: SplitSettings,
  pageCount: number
): RangeParse {
  if (mode === SplitMode.Ranges) return parseSplitRanges(settings.ranges, pageCount);
  const size = mode === SplitMode.Single ? 1 : Math.floor(settings.every);
  if (!Number.isFinite(size) || size < 1)
    return failed(RangeProblem.Invalid, String(settings.every));
  const groups: number[][] = [];
  for (let first = 0; first < pageCount; first += size) {
    groups.push(
      Array.from({ length: Math.min(size, pageCount - first) }, (_, offset) => first + offset)
    );
  }
  if (groups.length > MAX_SPLIT_FILES)
    return failed(RangeProblem.OutOfRange, String(groups.length));
  return { groups, problem: null, token: '' };
}

/** The files a split would make, named from the pattern; null groups mean the input is unusable. */
export function planSplit(
  mode: SplitMode,
  settings: SplitSettings,
  pageCount: number,
  documentName: string
): { files: SplitFilePlan[]; parse: RangeParse } {
  const parse = groupPages(mode, settings, pageCount);
  if (!parse.groups) return { files: [], parse };
  const shown = parse.groups.map(pages => ({
    firstPage: pages[0] + 1,
    lastPage: pages[pages.length - 1] + 1,
  }));
  const names = splitFileNames(settings.pattern, documentName, shown);
  const files = parse.groups.map(
    (pages, index): SplitFilePlan => ({
      index,
      ...shown[index],
      pages,
      fileName: names[index],
    })
  );
  return { files, parse };
}
