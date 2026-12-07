/**
 * Images: tiny ones and those covering the page under its text are decoration; the rest are
 * figures. A figure's alternative text is only taken from a block that is clearly its caption (it
 * starts "Figure", "Fig.", "Chart", "شكل", "صورة" ... and sits right above or below the image), and
 * is then reported as a guess; otherwise it stays empty for a person to write.
 */
import type { Rect } from '../../page';
import { ArtifactReason } from '../../enums/accessibility-autotag-report.enum';

const MIN_SIDE = 4;
const MIN_AREA = 100;
const BACKGROUND_SHARE = 0.85;
const CAPTION_GAP = 24;
const MAX_ALT = 250;
const CAPTION =
  /^(figure|fig\.?|image|picture|photo|chart|diagram|graph|exhibit|الشكل|شكل|صورة|الصورة|رسم|الرسم|مخطط|المخطط)(\s|[\d٠-٩:.\-–]|$)/i;

/** Why an image on a page is an artifact, or null for a figure. */
export function imageArtifact(
  box: Rect,
  page: { width: number; height: number },
  pageHasText: boolean
): ArtifactReason | null {
  if (box.width < MIN_SIDE || box.height < MIN_SIDE || box.width * box.height < MIN_AREA)
    return ArtifactReason.Decoration;
  const visibleWidth = Math.min(box.x + box.width, page.width) - Math.max(box.x, 0);
  const visibleHeight = Math.min(box.y + box.height, page.height) - Math.max(box.y, 0);
  const share =
    (Math.max(0, visibleWidth) * Math.max(0, visibleHeight)) / (page.width * page.height);
  if (pageHasText && share >= BACKGROUND_SHARE) return ArtifactReason.Background;
  return null;
}

export const isCaption = (text: string) => CAPTION.test(text.trim());

/**
 * The caption next to an image among text blocks (boxes on the displayed page): the nearest block
 * starting like a caption, at most a short gap above or below, overlapping the image horizontally.
 */
export function findCaption<T extends { box: Rect; text: string }>(
  image: Rect,
  blocks: readonly T[]
): T | null {
  let best: T | null = null;
  let bestGap = Infinity;
  for (const block of blocks) {
    const overlap =
      Math.min(image.x + image.width, block.box.x + block.box.width) -
      Math.max(image.x, block.box.x);
    if (overlap < 0.3 * Math.min(image.width, block.box.width)) continue;
    const below = block.box.y - (image.y + image.height);
    const above = image.y - (block.box.y + block.box.height);
    const gap = below >= -2 ? below : above >= -2 ? above : Infinity;
    if (gap > CAPTION_GAP || gap >= bestGap || !isCaption(block.text)) continue;
    best = block;
    bestGap = gap;
  }
  return best;
}

/** Caption text made fit for /Alt: one line, not too long. */
export function captionAlt(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > MAX_ALT ? `${flat.slice(0, MAX_ALT - 1)}…` : flat;
}
