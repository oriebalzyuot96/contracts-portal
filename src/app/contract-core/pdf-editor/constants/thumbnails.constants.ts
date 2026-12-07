/** Marks a rail canvas: absent or `loading` until its page is painted, then `ready`. */
export const THUMB_STATE_ATTRIBUTE = 'data-thumb';

/** Which of the rail's speed-ups are on; all off draws the rail the way it was before them. */
export interface ThumbnailTuning {
  widePrefetch: boolean;
  draftFirst: boolean;
  keepLonger: boolean;
  idleFill: boolean;
  skipFastScroll: boolean;
}

export const THUMBNAIL_TUNING_OFF: ThumbnailTuning = {
  widePrefetch: false,
  draftFirst: false,
  keepLonger: false,
  idleFill: false,
  skipFastScroll: false,
};
