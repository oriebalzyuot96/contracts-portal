import { Injectable } from '@angular/core';
import { deliverBlob, downloadFileName, downloadMimeType } from './file-download';
import { buildPdfjsGetDocumentBase } from './pdfjs-document-params';
import { loadPdfjs, type PdfjsLib } from './pdfjs-loader';

@Injectable()
export class FileHelper {
  private blobUrlCache = new Map<string, string>();
  /**
   * A forced-new URL points at the cached Blob, so it costs a URL and not another copy of the file.
   * The source confirms a key hit, since PDFs from one generator often share their length and first
   * and last bytes; it is normally the caller's own string, not a copy.
   */
  private blobCache = new Map<string, { blob: Blob; source: string; urls: Set<string> }>();

  private loadPdfjs(): Promise<PdfjsLib> {
    return loadPdfjs();
  }

  /** Resolves false, without throwing, when the payload is empty or not base64. */
  downloadFileFromBase64(
    base64String: string | null | undefined,
    filename: string | null | undefined,
    fileExtension: string
  ): Promise<boolean> {
    try {
      const bytes = this.decodeBase64ToBytes((base64String ?? '').replace(/^data:[^,]*,/, ''));
      if (bytes.length === 0) return Promise.resolve(false);
      deliverBlob(
        new Blob([bytes], { type: downloadMimeType(fileExtension) }),
        downloadFileName(filename, fileExtension)
      );
      return Promise.resolve(true);
    } catch {
      return Promise.resolve(false);
    }
  }

  extractFileNameAndExtension(base64: string): File | null {
    const dataUriMatch = base64.match(/^data:(.*?);base64,/);
    if (dataUriMatch) {
      const contentType = dataUriMatch[1];
      const extension = contentType.split('/')[1];
      const fileNameMatch = base64.split(';');
      const fileName = atob(fileNameMatch[fileNameMatch.length - 1]) || 'unknown.' + extension;
      return this.convertBase64ToFile(
        fileNameMatch[fileNameMatch.length - 2].replace('base64,', ''),
        contentType,
        fileName
      );
    } else {
      return null;
    }
  }

  convertBase64ToFile(base64String: string, contentType: string, name: string): File {
    let binaryString = atob(base64String);
    let len = binaryString.length;
    let bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    let blob = new Blob([bytes.buffer], { type: contentType });
    return new File([blob], name, { type: contentType });
  }

  /**
   * Decodes a base64 document into a single byte array.
   *
   * CN-901: the previous inline version copied the payload four times over — `atob` to a binary
   * string, then a per-1024-byte `slice()` (a fresh string each) into a boxed `Array` of numbers,
   * then a `Uint8Array` per slice, then a `Blob`, then a `FileReader` read back to an `ArrayBuffer`.
   * On a multi-megabyte contract that is thousands of throwaway strings and boxed arrays on the main
   * thread. One pass into one buffer replaces all of it.
   */
  private decodeBase64ToBytes(base64: string, isClean = false): Uint8Array<ArrayBuffer> {
    // Only pay for the whitespace strip when there is whitespace: `test` scans without allocating,
    // whereas `replace` always built a second full-length copy.
    const cleaned = !isClean && /\s/.test(base64) ? base64.replace(/\s+/g, '') : base64;

    const binary = atob(cleaned);
    const length = binary.length;
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  async getDocumentPagesBASE64(base64: string): Promise<number> {
    if (base64 == null || (typeof base64 === 'string' && base64.trim().length === 0)) {
      return 0;
    }

    let data: Uint8Array;
    try {
      // Passed straight to pdf.js — no Blob and no FileReader round trip, which also removes an
      // asynchronous hop from the approval page's critical path.
      data = this.decodeBase64ToBytes(base64);
    } catch {
      return 0;
    }

    let pdf: any = null;
    let loadingTask: any = null;

    try {
      const pdfjs = await this.loadPdfjs();

      const getDocument = (pdfjs as any).getDocument || (pdfjs as any).default?.getDocument;
      if (!getDocument || typeof getDocument !== 'function') {
        throw new Error('getDocument is not available in pdfjs-dist module');
      }

      const isMobile = window.innerWidth <= 768;
      loadingTask = getDocument({
        ...buildPdfjsGetDocumentBase(isMobile),
        data,
      });

      const timeout = isMobile ? 30000 : 60000;
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_, timeoutReject) => {
        timeoutHandle = setTimeout(() => {
          if (loadingTask) {
            try {
              loadingTask.destroy();
            } catch (e) {}
          }
          timeoutReject(new Error('PDF loading timeout'));
        }, timeout);
      });

      try {
        pdf = await Promise.race([loadingTask.promise, timeoutPromise]);
      } finally {
        // The original left this timer pending, so every page-count call kept a 30-60s timer alive
        // (and with it the loadingTask) even after the PDF had loaded.
        if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);
      }

      const numPages = pdf.numPages;

      try {
        if (pdf && typeof pdf.destroy === 'function') {
          pdf.destroy();
        }
      } catch (e) {}

      return numPages; // Return the number of pages in the PDF
    } catch (error) {
      try {
        if (pdf && typeof pdf.destroy === 'function') {
          pdf.destroy();
        }
        if (loadingTask && typeof loadingTask.destroy === 'function') {
          loadingTask.destroy();
        }
      } catch (e) {}
      throw error;
    }
  }

  async validateOfficeDocumentFileHeader(file: File): Promise<boolean> {
    const name = (file.name || '').toLowerCase();
    const dot = name.lastIndexOf('.');
    const ext = dot >= 0 ? name.slice(dot + 1) : '';
    if (ext !== 'docx' && ext !== 'doc') {
      return true;
    }
    try {
      const buf = await file.slice(0, 8).arrayBuffer();
      const u8 = new Uint8Array(buf);
      if (u8.length < 4) {
        return false;
      }
      if (ext === 'docx') {
        return u8[0] === 0x50 && u8[1] === 0x4b;
      }
      if (ext === 'doc') {
        return u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0;
      }
      return true;
    } catch {
      return false;
    }
  }

  async getDocumentPages(file: File): Promise<Number> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async () => {
        if (!reader.result) {
          reject(new Error('File reading failed'));
          return;
        }

        let pdf: any = null;
        let loadingTask: any = null;

        try {
          const buffer = reader.result as ArrayBuffer;
          const pdfjs = await this.loadPdfjs();

          const getDocument = (pdfjs as any).getDocument || (pdfjs as any).default?.getDocument;
          if (!getDocument || typeof getDocument !== 'function') {
            reject(new Error('getDocument is not available in pdfjs-dist module'));
            return;
          }

          const isMobile = window.innerWidth <= 768;
          loadingTask = getDocument({
            ...buildPdfjsGetDocumentBase(isMobile),
            data: buffer,
          });

          const timeout = isMobile ? 30000 : 60000;
          const timeoutPromise = new Promise((_, timeoutReject) => {
            setTimeout(() => {
              if (loadingTask) {
                try {
                  loadingTask.destroy();
                } catch (e) {}
              }
              timeoutReject(new Error('PDF loading timeout'));
            }, timeout);
          });

          pdf = await Promise.race([loadingTask.promise, timeoutPromise]);
          const numPages = pdf.numPages;

          try {
            if (pdf && typeof pdf.destroy === 'function') {
              pdf.destroy();
            }
          } catch (e) {}

          resolve(numPages);
        } catch (error) {
          try {
            if (pdf && typeof pdf.destroy === 'function') {
              pdf.destroy();
            }
            if (loadingTask && typeof loadingTask.destroy === 'function') {
              loadingTask.destroy();
            }
          } catch (e) {}
          reject(error);
        }
      };

      reader.onerror = error => {
        reject(error);
      };

      reader.readAsArrayBuffer(file);
    });
  }

  readFileAsBase64(
    file: File,
    fullBase64: boolean = true,
    includeFileName: boolean = false,
    onProgress?: (progress: number) => void
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      if (onProgress) {
        reader.onprogress = (event: ProgressEvent<FileReader>) => {
          if (event.lengthComputable && event.total > 0) {
            const percent = Math.round((event.loaded / event.total) * 100);
            onProgress(percent);
          }
        };
      }

      reader.onload = () => {
        if (!reader.result) {
          reject(new Error('File reading failed'));
          return;
        }

        let base64String = fullBase64
          ? (reader.result as string)
          : (reader.result as string).split(',')[1];

        if (includeFileName) {
          const encodedFileName = encodeURIComponent(file.name);
          base64String += ';' + encodedFileName;
        }
        resolve(base64String);
      };

      reader.onerror = error => {
        reject(error);
      };
      reader.readAsDataURL(file);
    });
  }

  /** Registration attachments are PDF or JPG; a JPEG's base64 starts with "/9j/". */
  attachmentContentType(base64File: string | null | undefined): 'image/jpeg' | 'application/pdf' {
    const payload = (base64File ?? '').replace(/^data:[^,]*,/, '');
    return payload.startsWith('/9j/') ? 'image/jpeg' : 'application/pdf';
  }

  getBlobUrl(base64File: string, contentType: string, forceNew = false): string {
    if (!base64File || typeof base64File !== 'string') {
      return '';
    }

    const cleanedBase64 = /\s/.test(base64File) ? base64File.replace(/\s+/g, '') : base64File;

    if (cleanedBase64 === '' || cleanedBase64 === 'null' || cleanedBase64 === 'undefined') {
      return '';
    }

    const cacheKey = `${contentType}::${cleanedBase64.length}::${cleanedBase64.slice(0, 32)}::${cleanedBase64.slice(-32)}`;
    let entry = this.blobCache.get(cacheKey);
    const isSameFile = entry?.source === cleanedBase64;
    if (!forceNew && isSameFile) {
      const cached = this.blobUrlCache.get(cacheKey);
      if (cached) {
        return cached;
      }
    }

    try {
      if (!entry || !isSameFile) {
        entry = {
          blob: new Blob([this.decodeBase64ToBytes(cleanedBase64, true)], { type: contentType }),
          source: cleanedBase64,
          urls: new Set<string>(),
        };
        this.blobCache.set(cacheKey, entry);
      }
      const blobUrl = URL.createObjectURL(entry.blob);
      entry.urls.add(blobUrl);
      this.blobUrlCache.set(cacheKey, blobUrl);
      return blobUrl;
    } catch (error) {
      return '';
    }
  }

  /** Whether `url` is the file `base64File` itself, a data URL of it, or a blob URL made from it here. */
  isUrlOf(url: string | null | undefined, base64File: string | null | undefined): boolean {
    if (!url || !base64File || typeof url !== 'string' || typeof base64File !== 'string') {
      return false;
    }
    const trimmedUrl = url.trim();
    const trimmedFile = base64File.trim();
    if (trimmedUrl === trimmedFile) return true;
    const payload = (value: string): string =>
      value.startsWith('data:') ? value.slice(value.indexOf(',') + 1) : value;
    const fileBytes = payload(trimmedFile);
    if (trimmedUrl.startsWith('data:')) return payload(trimmedUrl) === fileBytes;
    if (!trimmedUrl.startsWith('blob:')) return false;
    const cleaned = /\s/.test(fileBytes) ? fileBytes.replace(/\s+/g, '') : fileBytes;
    for (const entry of this.blobCache.values()) {
      if (entry.urls.has(trimmedUrl)) return entry.source === cleaned;
    }
    return false;
  }

  /**
   * Drops a file from the cache with every URL ever handed out for it. Screens call this when
   * they leave, since a URL they replaced without revoking would otherwise keep the whole file.
   */
  releaseFile(base64File: string | null | undefined, contentType = 'application/pdf'): void {
    if (!base64File || typeof base64File !== 'string') return;
    const cleanedBase64 = /\s/.test(base64File) ? base64File.replace(/\s+/g, '') : base64File;
    const cacheKey = `${contentType}::${cleanedBase64.length}::${cleanedBase64.slice(0, 32)}::${cleanedBase64.slice(-32)}`;
    const entry = this.blobCache.get(cacheKey);
    if (!entry || entry.source !== cleanedBase64) return;
    for (const url of entry.urls) {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
    this.blobCache.delete(cacheKey);
    this.blobUrlCache.delete(cacheKey);
  }

  /**
   * Saves a URL the page already holds; the URL is not revoked, so its owner keeps using it.
   * Resolves false when the file cannot be read.
   */
  async downloadUrl(url: string, fileName: string, fileExtension = 'pdf'): Promise<boolean> {
    try {
      const blob = await (await fetch(url)).blob();
      if (!blob.size) return false;
      deliverBlob(
        new Blob([blob], { type: downloadMimeType(fileExtension) }),
        downloadFileName(fileName, fileExtension)
      );
      return true;
    } catch {
      return false;
    }
  }

  /** The cached file is dropped only when the last of its URLs is revoked. */
  revokeBlobUrl(url: string | null | undefined): void {
    if (!url || typeof url !== 'string' || !url.startsWith('blob:')) {
      return;
    }
    try {
      URL.revokeObjectURL(url);
    } catch {}
    for (const [key, entry] of this.blobCache.entries()) {
      if (!entry.urls.delete(url)) continue;
      const [remaining] = entry.urls;
      if (remaining === undefined) {
        this.blobCache.delete(key);
        this.blobUrlCache.delete(key);
      } else if (this.blobUrlCache.get(key) === url) {
        this.blobUrlCache.set(key, remaining);
      }
      return;
    }
  }

  resolvePdfLoadSource(
    att:
      | {
          fileBase64?: string;
          byteArray?: string;
          orignalFileBase64?: string;
          originalFileBase64?: string;
          apiData?: { rawFile?: string };
        }
      | null
      | undefined
  ): string {
    if (!att) return '';
    const candidates = [
      att.fileBase64,
      att.byteArray,
      att.orignalFileBase64,
      att.originalFileBase64,
      att.apiData?.rawFile,
    ];
    for (const c of candidates) {
      if (typeof c === 'string' && c.trim() !== '' && c !== 'null' && c !== 'undefined') {
        return c.trim();
      }
    }
    return '';
  }

  readFileAsArrayBuffer(file: File | Blob): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        resolve(reader.result as ArrayBuffer); // Extracting only the base64 data
      };
      reader.onerror = error => {
        reject(error);
      };
      reader.readAsArrayBuffer(file);
    });
  }

  async convertFilesToBase64(files: File[]): Promise<string[]> {
    if (!files || files.length === 0) return [];

    const base64Promises: Promise<string>[] = files.map(file =>
      this.readFileAsBase64(file, false, false)
    );
    return await Promise.all(base64Promises);
  }

  convertMegabytesToBytes(megabytes: number): number {
    return megabytes * 1024 * 1024;
  }

  convertBytesToMegabytes(bytes: number): number {
    return bytes / (1024 * 1024);
  }

  async getFileSrcFromPath(filePath: string): Promise<string> {
    try {
      const blob = await this.fetchFileAsBlob(filePath); // Fetch the file as Blob
      const base64 = await this.blobToBase64(blob); // Convert Blob to base64
      const blobUrl = this.getBlobUrl(base64, 'application/pdf'); // Create Blob URL from base64
      return blobUrl;
    } catch (error) {
      throw error;
    }
  }

  private fetchFileAsBlob(filePath: string): Promise<Blob> {
    return new Promise((resolve, reject) => {
      fetch(filePath)
        .then(response => {
          if (!response.ok) {
            reject(new Error('Failed to fetch file'));
          }
          return response.blob(); // Return Blob object
        })
        .then(resolve)
        .catch(reject); // Handle errors
    });
  }

  private blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result as string;
        resolve(base64.split(',')[1]); // Extract base64 content (after 'data:' part)
      };
      reader.onerror = error => reject(error);
      reader.readAsDataURL(blob); // Read the Blob as Data URL
    });
  }

  calculateFileSizeFromBase64(base64String: string): number {
    const base64 = base64String.includes(',') ? base64String.split(',')[1] : base64String;
    const padding = base64.slice(-2) === '==' ? 2 : base64.slice(-1) === '=' ? 1 : 0;
    const fileSizeInBytes = Math.ceil((base64.length * 3) / 4) - padding;
    const fileSizeInMegabytes = fileSizeInBytes / (1024 * 1024);
    return fileSizeInMegabytes;
  }

  downloadWordFile(base64File: string, fileName: string = 'template.docx'): void {
    if (!base64File || typeof base64File !== 'string') {
      return;
    }

    let cleanBase64 = base64File.trim();
    const wordPrefix =
      'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,';
    if (cleanBase64.startsWith(wordPrefix)) {
      cleanBase64 = cleanBase64.substring(wordPrefix.length);
    }

    const finalFileName = fileName.endsWith('.docx') ? fileName : `${fileName}.docx`;

    const blobUrl = this.getBlobUrl(
      cleanBase64,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    if (!blobUrl) {
      return;
    }

    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = finalFileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setTimeout(() => {
      this.revokeBlobUrl(blobUrl);
    }, 100);
  }
}
