/** Background renderer for EMF, WMF and TIFF pictures, so decoding never blocks typing. */
import { renderPicture } from './picture';
import { PictureJob, PictureResult } from './picture-job';

addEventListener('message', async (e: MessageEvent<PictureJob>) => {
  const { id, bytes, widthPx, heightPx } = e.data;
  let blob: Blob | null = null;
  try {
    blob = await renderPicture(bytes, widthPx, heightPx);
  } catch {
    blob = null;
  }
  const result: PictureResult = { id, blob };
  postMessage(result);
});
