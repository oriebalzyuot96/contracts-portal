import type { OptimizeNotice } from '../../types/optimize-notice.types';
import { savedPercent } from './byte-size.util';

/**
 * What to tell after "Optimise file size" ran: `after` is the smaller file's size, null when
 * nothing could be saved, undefined when reading or compacting the file failed.
 */
export function optimizeNotice(
  before: number,
  after: number | null | undefined,
  size: (bytes: number) => string
): OptimizeNotice {
  if (after === undefined) return { key: 'PDF_EDITOR_OPTIMIZE_FAILED' };
  if (after === null || after >= before) {
    return { key: 'PDF_EDITOR_OPTIMIZE_NONE_SIZE', params: { size: size(before) } };
  }
  return {
    key: 'PDF_EDITOR_OPTIMIZE_RESULT',
    params: { before: size(before), after: size(after), n: savedPercent(before, after) },
  };
}
