/** A picture file bigger than this is refused before it is read. */
export const MAX_IMAGE_BYTES = 40 * 1024 * 1024;

/** More pixels than this (width x height) is refused before decoding: a small file can unpack to gigabytes. */
export const MAX_IMAGE_PIXELS = 100_000_000;

/** One side may not exceed this many pixels. */
export const MAX_IMAGE_SIDE = 30_000;
