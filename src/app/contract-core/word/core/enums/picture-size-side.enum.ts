/** The side of a picture a typed size sets. */
export enum PictureSizeSide {
  Width = 'w',
  Height = 'h',
}

/** A drag on the crop stage that is not a handle: moving the crop box or panning the zoomed picture. */
export enum CropGesture {
  Move = 'move',
  Pan = 'pan',
}
