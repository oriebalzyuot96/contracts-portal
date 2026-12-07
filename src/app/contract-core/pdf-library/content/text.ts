/** Text extraction, layout and search; see the modules this re-exports. */
export { normalizeGlyphText, visualToLogical } from './bidi-order';
export { layoutBlocks } from './blocks';
export { collectGlyphs, extractText } from './extract';
export { layoutLines } from './layout';
export {
  cachedPageText,
  clearTextCache,
  getTextCacheLimits,
  setTextCacheLimits,
} from './text-cache';
export type { TextCacheLimits } from '../types/content-text-cache.types';
export { findInPage, findText, foldText, fromViewSpace, toQuadPoints, toViewSpace } from './search';
export type * from '../types/content-text.types';
