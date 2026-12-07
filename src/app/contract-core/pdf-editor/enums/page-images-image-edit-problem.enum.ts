/** Why a picture could not be changed. */
export enum ImageEditProblem {
  /** The chosen file is not a PNG or JPEG picture. */
  NotPicture = 'notPicture',
  /** The page changed since the pictures were read. */
  Stale = 'stale',
  /** The picture is stored in a way that cannot be cut here. */
  CannotCrop = 'cannotCrop',
}
