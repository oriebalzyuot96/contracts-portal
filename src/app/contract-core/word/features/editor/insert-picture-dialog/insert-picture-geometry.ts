import { CropHandle } from '../../../core/enums/crop-handle.enum';
import { KEY_STEP, KEY_STEP_LARGE, MIN_ZOOM } from './constants/insert-picture-dialog.constants';
import { CropRect, PictureEdit, Size } from './models/insert-picture.model';
import { moveCrop, resizeCrop } from './insert-picture.util';
import type { PanOffset } from './models/insert-picture-geometry.model';

/** The picture inside a box of the turned shape: sized as unturned, then flipped and turned about its centre. */
export function imageBoxOf(edit: Pick<PictureEdit, 'turn' | 'flipH' | 'flipV'>, oriented: Size) {
  const { turn, flipH, flipV } = edit;
  const quarter = turn % 180 !== 0;
  return {
    width: quarter ? (oriented.h / oriented.w) * 100 : 100,
    height: quarter ? (oriented.w / oriented.h) * 100 : 100,
    transform: `translate(-50%, -50%) scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1}) rotate(${turn}deg)`,
    thumb: `scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1}) rotate(${turn}deg)`,
  };
}

/** The result preview: the turned picture placed so only the crop shows. */
export function resultBoxOf(crop: CropRect, display: Size) {
  return {
    width: 100 / crop.w,
    height: 100 / crop.h,
    left: (-crop.x / crop.w) * 100,
    top: (-crop.y / crop.h) * 100,
    ratio: display.w / display.h,
  };
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * The crop after an arrow key, or null for any other key. Arrows move the crop; with Shift they
 * move its end and bottom edges; Alt takes larger steps. The stage is always left to right.
 */
export function cropAfterKey(
  e: Pick<KeyboardEvent, 'key' | 'altKey' | 'shiftKey'>,
  crop: CropRect,
  ratio: number | null
): CropRect | null {
  const v = ARROWS[e.key];
  if (!v) return null;
  const step = e.altKey ? KEY_STEP_LARGE : KEY_STEP;
  if (!e.shiftKey) return moveCrop(crop, v[0] * step, v[1] * step);
  const handle: CropHandle = v[0] ? CropHandle.E : CropHandle.S;
  return resizeCrop(crop, handle, v[0] * step, v[1] * step, ratio);
}

/** Keeps a pan offset within the zoomed frame, sized as the stylesheet sizes it inside the stage. */
export function clampPanOffset(
  p: PanOffset,
  stage: { width: number; height: number } | null,
  oriented: Size,
  zoom: number
): PanOffset {
  if (!stage) return { x: 0, y: 0 };
  const ratio = oriented.w / oriented.h;
  const width = Math.min(stage.width, stage.height * ratio) * (zoom / MIN_ZOOM);
  const maxX = Math.max(0, (width - stage.width) / 2);
  const maxY = Math.max(0, (width / ratio - stage.height) / 2);
  return { x: Math.max(-maxX, Math.min(maxX, p.x)), y: Math.max(-maxY, Math.min(maxY, p.y)) };
}
