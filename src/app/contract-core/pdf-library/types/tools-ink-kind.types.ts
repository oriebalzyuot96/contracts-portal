/**
 * Deciding from what a page shows (its marks, in points on the shown page, top-left origin)
 * whether the page is blank, and where its content lies. No PDF objects, so it loads anywhere.
 */

export type InkKind = 'text' | 'image' | 'path';
