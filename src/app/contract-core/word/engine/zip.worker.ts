/** Background DEFLATE for .docx packages, so autosave and Save never freeze typing. */
import { zipSync } from 'fflate';
import { loadZip } from './zip';
import { ZipJob, ZipResult } from './zip-job';

const STORE = /\.(?:png|jpe?g|gif|webp)$/i;

addEventListener('message', async (e: MessageEvent<ZipJob>) => {
  const { id, files, mimeType } = e.data;
  let blob: Blob | null = null;
  try {
    const payload: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {};
    for (const f of files) {
      const data = new Uint8Array(f.data);
      payload[f.name] = STORE.test(f.name) ? [data, { level: 0 }] : data;
    }
    const out = zipSync(payload);
    blob = new Blob([out], { type: mimeType });
  } catch {
    try {
      const JSZip = await loadZip();
      const zip = new JSZip();
      for (const f of files) zip.file(f.name, f.data);
      blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType });
    } catch {
      blob = null;
    }
  }
  const result: ZipResult = { id, blob };
  postMessage(result);
});