import { computed, inject, Injectable, signal } from '@angular/core';
import { PdfDocument } from '@contract-core/pdf-library/document';
import { PdfEncryptedError } from '@contract-core/pdf-library/errors';
import {
  extractEmbeddedImage,
  listEmbeddedImages,
  type ExtractedImageFile,
} from '@contract-core/pdf-library/tools/extract-images';
import { yieldToUi } from '../../../editor-port/event-loop.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import type { ZipEntry } from '../../../../types/split-bookmarks.types';
import { zipFiles } from '../../../split-bookmarks/split-zip';
import { ImageToolStage } from '../../../../enums/image-tools-image-tool-stage.enum';
import { ToolBlock } from '../../../../enums/image-tools-tool-block.enum';
import { embeddedImageNames, zipFileName } from '../../file-names.util';
import { FILE_SAVER } from '../../file-saver';
import type { ListedImage, ToolProgress } from '../../../../types/image-tools.types';
import { MAX_THUMBNAILS } from '../../../../constants/image-tools-8.constants';

const MAX_THUMBNAIL_PIXELS = 25_000_000;
const MAX_THUMBNAIL_BYTES = 20 * 1024 * 1024;

/**
 * The pictures inside the open document: listed with a preview, page, size and format, chosen one
 * by one or all together, and saved as files (a JPEG as it is stored, other pictures as PNG) in
 * one ZIP, or alone when one is chosen. The open document is never changed.
 */
@Injectable()
export class ExtractImagesService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly saveFile = inject(FILE_SAVER);
  private run = 0;
  private document: PdfDocument | null = null;
  private thumbnails: Promise<void> = Promise.resolve();

  readonly stage = signal<ImageToolStage>(ImageToolStage.Preparing);
  readonly blocked = signal<ToolBlock | null>(null);
  readonly images = signal<readonly ListedImage[]>([]);
  readonly selected = signal<ReadonlySet<string>>(new Set());
  /** Pictures found in the file that cannot be saved (masks, JPEG 2000, scanner codecs). */
  readonly skipped = signal(0);
  /** The list stopped at its limit. */
  readonly truncated = signal(false);
  /** Chosen pictures that could not be written when saving. */
  readonly failed = signal(0);
  readonly progress = signal<ToolProgress | null>(null);

  readonly busy = computed(
    () =>
      this.stage() === ImageToolStage.Preparing ||
      this.stage() === ImageToolStage.Working ||
      this.stage() === ImageToolStage.Zipping
  );
  readonly chosen = computed(() =>
    this.images().filter(item => this.selected().has(item.image.id))
  );
  readonly canSave = computed(() => this.chosen().length > 0 && !this.busy());

  /** Reads the pictures of the document now open. */
  async open(): Promise<void> {
    this.release();
    const run = ++this.run;
    this.stage.set(ImageToolStage.Preparing);
    this.blocked.set(null);
    this.failed.set(0);
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      const document = await PdfDocument.load(bytes, { updateMetadata: false });
      if (document.isEncrypted) throw new PdfEncryptedError();
      await yieldToUi();
      if (run !== this.run) return;
      const listing = listEmbeddedImages(document, { shouldStop: () => run !== this.run });
      if (run !== this.run) return;
      this.document = document;
      this.images.set(
        listing.images.map((image, index) => ({ image, label: String(index + 1), thumbnail: '' }))
      );
      this.selected.set(new Set(listing.images.map(image => image.id)));
      this.skipped.set(listing.skipped);
      this.truncated.set(listing.truncated);
      this.stage.set(ImageToolStage.Ready);
      this.thumbnails = this.drawThumbnails(run);
    } catch (error) {
      if (run !== this.run) return;
      this.blocked.set(
        error instanceof PdfEncryptedError ? ToolBlock.Protected : ToolBlock.Unreadable
      );
      this.stage.set(ImageToolStage.Blocked);
    }
  }

  /** Resolves once the previews of the current list are drawn. */
  previewsDrawn(): Promise<void> {
    return this.thumbnails;
  }

  toggle(id: string): void {
    this.selected.update(current => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  selectAll(): void {
    this.selected.set(new Set(this.images().map(item => item.image.id)));
  }

  selectNone(): void {
    this.selected.set(new Set());
  }

  /** Writes the chosen pictures and downloads them. */
  async save(): Promise<boolean> {
    const document = this.document;
    if (!document || !this.canSave()) return false;
    const run = ++this.run;
    const chosen = this.chosen();
    this.stage.set(ImageToolStage.Working);
    this.failed.set(0);
    try {
      const files: { file: ExtractedImageFile; page: number }[] = [];
      let failed = 0;
      for (const [index, item] of chosen.entries()) {
        this.progress.set({ value: index, max: chosen.length });
        await yieldToUi();
        if (run !== this.run) return false;
        const file = await extractEmbeddedImage(document, item.image).catch(() => null);
        if (file) files.push({ file, page: item.image.pages[0] + 1 });
        else failed++;
      }
      this.failed.set(failed);
      if (!files.length) throw new Error('No picture could be written');
      const names = embeddedImageNames(
        this.host.fileName(),
        files.map(({ file, page }) => ({ page, extension: file.extension }))
      );
      if (files.length === 1) {
        this.saveFile(files[0].file.bytes, names[0], files[0].file.mime);
      } else {
        const entries: ZipEntry[] = files.map(({ file }, index) => ({
          name: names[index],
          bytes: file.bytes,
        }));
        this.stage.set(ImageToolStage.Zipping);
        this.progress.set({ value: 0, max: 100 });
        const zip = await zipFiles(entries, share => {
          if (run === this.run) this.progress.set({ value: Math.round(share * 100), max: 100 });
        });
        if (run !== this.run) return false;
        this.saveFile(zip, zipFileName(this.host.fileName(), 'pictures'), 'application/zip');
      }
      this.progress.set(null);
      this.stage.set(ImageToolStage.Done);
      return true;
    } catch {
      if (run === this.run) {
        this.progress.set(null);
        this.stage.set(ImageToolStage.Failed);
      }
      return false;
    }
  }

  /** Stops saving; whatever was written is dropped. */
  cancel(): void {
    if (this.stage() !== ImageToolStage.Working && this.stage() !== ImageToolStage.Zipping) return;
    this.run++;
    this.progress.set(null);
    this.stage.set(ImageToolStage.Cancelled);
  }

  /** Drops the document and the previews; call when the panel closes. */
  release(): void {
    this.run++;
    for (const item of this.images()) this.revoke(item.thumbnail);
    this.images.set([]);
    this.selected.set(new Set());
    this.document = null;
    this.thumbnails = Promise.resolve();
  }

  private async drawThumbnails(run: number): Promise<void> {
    const document = this.document;
    if (!document || typeof URL.createObjectURL !== 'function') return;
    const wanted = this.images().slice(0, MAX_THUMBNAILS);
    for (const item of wanted) {
      const { image } = item;
      if (image.width * image.height > MAX_THUMBNAIL_PIXELS) continue;
      if (image.storedBytes > MAX_THUMBNAIL_BYTES) continue;
      await yieldToUi();
      if (run !== this.run) return;
      const file = await extractEmbeddedImage(document, image).catch(() => null);
      if (!file || run !== this.run) continue;
      const url = URL.createObjectURL(new Blob([file.bytes as BlobPart], { type: file.mime }));
      this.images.update(list =>
        list.map(entry => (entry.image.id === image.id ? { ...entry, thumbnail: url } : entry))
      );
    }
  }

  private revoke(url: string): void {
    if (url && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
  }
}
