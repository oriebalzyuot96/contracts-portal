import { UPLOAD_RULES, type UploadProblem, type UploadRule } from 'src/app/shared/utils/upload-check.util';
import { ImageRejection } from '../enums/image-tools-image-rejection.enum';

/** The longest side a picture keeps; larger ones are redrawn smaller. */
export const MAX_PICTURE_SIDE = 3000;

/** The biggest picture file taken in. */
export const MAX_PICTURE_BYTES = 80 * 1024 * 1024;

/** The biggest total size of all the picture files in one list. */
export const MAX_PICTURES_TOTAL_BYTES = 80 * 1024 * 1024;

/** The content rule a picture file must meet: a picture type whose bytes match, up to the picture size limit. */
export const PICTURE_UPLOAD_RULE: UploadRule = { ...UPLOAD_RULES.image, maxBytes: MAX_PICTURE_BYTES };

/** Why a picture file that failed the content rule was not added. */
export const PICTURE_PROBLEM_REASON: Readonly<Record<UploadProblem, ImageRejection>> = {
  empty: ImageRejection.Unreadable,
  tooLarge: ImageRejection.TooLarge,
  badType: ImageRejection.Unsupported,
};
