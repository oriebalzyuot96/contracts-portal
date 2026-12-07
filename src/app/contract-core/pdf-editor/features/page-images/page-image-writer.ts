import { PdfDocument, SaveMode, type PdfImage } from '@contract-core/pdf-library';
import type { Matrix } from '@contract-core/pdf-library/types/graphics.types';
import {
  describeEmbeddedImage,
  extractEmbeddedImage,
} from '@contract-core/pdf-library/tools/extract-images';
import {
  changeImagePlacement,
  listImagePlacements,
  moveMatrix,
  pageViewMatrix,
  removeImagePlacement,
  unitRegion,
  type ImagePlacement,
} from '@contract-core/pdf-library/tools/image-placements';
import { PictureSource } from '../../enums/image-tools-picture-source.enum';
import { ImageEditKind } from '../../enums/page-images-image-edit-kind.enum';
import { ImageEditProblem } from '../../enums/page-images-image-edit-problem.enum';
import { ImageFit } from '../../enums/page-images-image-fit.enum';
import { ImageEditError } from './image-edit.error';
import type {
  CropPlan,
  ImageCropper,
  PageImage,
  PageImageEdit,
  PageImageListing,
  PictureFile,
  PlacementFrame,
} from '../../types/page-images.types';

const PLACEMENT_ID = (page: number, opIndex: number) => `img-${page}-${opIndex}`;

/** The pictures of one page, for the editor. */
export function pageImages(doc: PdfDocument, pageIndex: number): PageImageListing {
  const listing = listImagePlacements(doc.getPage(pageIndex));
  const images = listing.placements.map((placement): PageImage => ({
    id: PLACEMENT_ID(pageIndex, placement.opIndex),
    page: pageIndex,
    opIndex: placement.opIndex,
    name: placement.name,
    rect: placement.shown,
    pixelWidth: placement.pixelWidth,
    pixelHeight: placement.pixelHeight,
    croppable: !!placement.ref && !!describeEmbeddedImage(doc, placement.ref),
  }));
  return { images, unreadable: listing.unreadable };
}

/** The matrix that draws a picture `width` by `height` inside a frame, centred, keeping its shape. */
export function fitMatrix(ctm: Matrix, width: number, height: number): Matrix {
  const frameWidth = Math.hypot(ctm[0], ctm[1]);
  const frameHeight = Math.hypot(ctm[2], ctm[3]);
  if (!frameWidth || !frameHeight || !width || !height) return [1, 0, 0, 1, 0, 0];
  const scale = Math.min(frameWidth / width, frameHeight / height);
  const w = (scale * width) / frameWidth;
  const h = (scale * height) / frameHeight;
  return [w, 0, 0, h, (1 - w) / 2, (1 - h) / 2];
}

/**
 * The pixels to keep for a crop to `keep` (page as shown), rounded out to whole pixels, and the
 * matrix that draws them exactly where they were.
 */
export function cropPlan(
  placement: PlacementFrame,
  view: Matrix,
  keep: { x: number; y: number; width: number; height: number }
): CropPlan | null {
  const region = unitRegion(placement.ctm, view, keep);
  const w = placement.pixelWidth;
  const h = placement.pixelHeight;
  if (!region || !w || !h) return null;
  const x0 = Math.max(0, Math.floor(region.x * w + 1e-6));
  const x1 = Math.min(w, Math.ceil((region.x + region.width) * w - 1e-6));
  const top = Math.max(0, Math.floor((1 - region.y - region.height) * h + 1e-6));
  const bottom = Math.min(h, Math.ceil((1 - region.y) * h - 1e-6));
  if (x1 <= x0 || bottom <= top) return null;
  return {
    area: { x: x0, y: top, width: x1 - x0, height: bottom - top },
    matrix: [(x1 - x0) / w, 0, 0, (bottom - top) / h, x0 / w, 1 - bottom / h],
  };
}

async function embed(doc: PdfDocument, picture: PictureFile): Promise<PdfImage> {
  try {
    return picture.source === PictureSource.Png
      ? await doc.embedPng(picture.bytes)
      : await doc.embedJpg(picture.bytes);
  } catch {
    throw new ImageEditError(ImageEditProblem.NotPicture);
  }
}

async function croppedPicture(
  doc: PdfDocument,
  placement: ImagePlacement,
  plan: CropPlan,
  cropper: ImageCropper
): Promise<PictureFile> {
  const described = placement.ref ? describeEmbeddedImage(doc, placement.ref) : null;
  const file = described ? await extractEmbeddedImage(doc, described) : null;
  const cut = file ? await cropper.crop({ bytes: file.bytes, mime: file.mime }, plan.area) : null;
  if (!cut) throw new ImageEditError(ImageEditProblem.CannotCrop);
  return cut;
}

/**
 * The document with one picture of one page changed. Only that drawing of the picture changes:
 * another page (or another spot) showing the same picture keeps it. Removing or replacing it
 * rewrites the file in full, so the old pixels do not stay behind in it.
 */
export async function writeImageEdit(
  bytes: Uint8Array,
  edit: PageImageEdit,
  cropper: ImageCropper,
  allowBreakingSignatures = false
): Promise<Uint8Array> {
  const doc = await PdfDocument.load(bytes);
  if (edit.page < 0 || edit.page >= doc.getPageCount())
    throw new ImageEditError(ImageEditProblem.Stale);
  const page = doc.getPage(edit.page);
  const placement = listImagePlacements(page).placements.find(
    item => item.opIndex === edit.opIndex && item.name === edit.name
  );
  if (!placement) throw new ImageEditError(ImageEditProblem.Stale);
  const view = pageViewMatrix(page);
  let done = false;
  switch (edit.kind) {
    case ImageEditKind.Remove:
      done = removeImagePlacement(page, edit.opIndex, edit.name);
      break;
    case ImageEditKind.Move: {
      const matrix = edit.to ? moveMatrix(placement.ctm, view, placement.shown, edit.to) : null;
      done = !!matrix && changeImagePlacement(page, edit.opIndex, edit.name, { matrix });
      break;
    }
    case ImageEditKind.Replace: {
      if (!edit.picture) throw new ImageEditError(ImageEditProblem.NotPicture);
      const image = await embed(doc, edit.picture);
      const matrix =
        edit.fit === ImageFit.Fit ? fitMatrix(placement.ctm, image.width, image.height) : undefined;
      done = changeImagePlacement(page, edit.opIndex, edit.name, { image: image.ref, matrix });
      break;
    }
    case ImageEditKind.Crop: {
      const plan = edit.keep ? cropPlan(placement, view, edit.keep) : null;
      if (!plan) throw new ImageEditError(ImageEditProblem.CannotCrop);
      const image = await embed(doc, await croppedPicture(doc, placement, plan, cropper));
      done = changeImagePlacement(page, edit.opIndex, edit.name, {
        image: image.ref,
        matrix: plan.matrix,
      });
      doc.context.requireFullRewrite('a picture was cut');
      break;
    }
  }
  if (!done) throw new ImageEditError(ImageEditProblem.Stale);
  return doc.save({ mode: SaveMode.Auto, allowBreakingSignatures });
}
