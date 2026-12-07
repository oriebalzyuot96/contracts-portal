import { computed, inject, Injectable, signal } from '@angular/core';
import { PdfDocument } from '@contract-core/pdf-library';
import { checkUpload, UPLOAD_RULES } from '../../../../../../shared/utils/upload-check.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { PictureSource } from '../../../../enums/image-tools-picture-source.enum';
import { sniffPicture } from '../../../image-tools/picture-sniff.util';
import { NumberingResult } from '../../../../enums/page-numbering-numbering-result.enum';
import { NumberingCommitService } from '../../../page-numbering/services/numbering-commit/numbering-commit.service';
import { sameRect } from '../../../page-objects/frame-geometry.util';
import type { ActiveFrame, PageRect } from '../../../../types/page-objects.types';
import { ImageEditKind } from '../../../../enums/page-images-image-edit-kind.enum';
import { ImageEditProblem } from '../../../../enums/page-images-image-edit-problem.enum';
import { ImageFit } from '../../../../enums/page-images-image-fit.enum';
import { ImageEditError } from '../../image-edit.error';
import { PAGE_IMAGE_CROPPER } from '../../image-cropper.adapter';
import { pageImages, writeImageEdit } from '../../page-image-writer';
import type {
  PageImage,
  PageImageChange,
  PageImageEdit,
  PictureFile,
} from '../../../../types/page-images.types';

const APPLIED_NOTICE = 'PDF_EDITOR_PAGE_IMAGE_APPLIED';
/** Pages read around the one being looked at. */
const PAGES_AROUND = 1;

/**
 * The pictures of the pages around the one being looked at, and the change being made to the one
 * picked: moved or resized, cut, replaced or removed. Each change is written as one new version
 * of the document, so one undo takes it back.
 */
@Injectable()
export class PageImagesService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly commit = inject(NumberingCommitService);
  private readonly cropper = inject(PAGE_IMAGE_CROPPER);

  private readonly imagesState = signal<readonly PageImage[]>([]);
  private readonly selectedState = signal<string | null>(null);
  private readonly draftState = signal<PageRect | null>(null);
  private readonly cropState = signal<PageRect | null>(null);
  private readonly problemState = signal<ImageEditProblem | null>(null);
  private readonly unreadableState = signal(false);
  private doc: { revision: number; doc: Promise<PdfDocument> } | null = null;
  private run = 0;

  readonly images = this.imagesState.asReadonly();
  readonly selectedId = this.selectedState.asReadonly();
  readonly draft = this.draftState.asReadonly();
  readonly cropRect = this.cropState.asReadonly();
  readonly problem = this.problemState.asReadonly();
  readonly unreadable = this.unreadableState.asReadonly();
  readonly fit = signal(ImageFit.Keep);
  readonly status = this.commit.status;
  readonly result = this.commit.result;
  readonly confirming = this.commit.confirming;
  readonly canEdit = this.host.canEdit;

  readonly selected = computed(
    () => this.imagesState().find(image => image.id === this.selectedState()) ?? null
  );
  readonly cropping = computed(() => this.cropState() !== null);
  readonly active = computed<ActiveFrame | null>(() => {
    const image = this.selected();
    if (!image || !this.host.canEdit()) return null;
    const crop = this.cropState();
    if (crop) return { page: image.page, rect: crop, within: image.rect, crop: true };
    const size = this.host.pageSize(image.page);
    const within = size
      ? { x: 0, y: 0, width: size.width, height: size.height }
      : { x: -1e6, y: -1e6, width: 2e6, height: 2e6 };
    return { page: image.page, rect: this.draftState() ?? image.rect, within, crop: false };
  });
  /** The picked picture was moved or resized and the change is waiting for Apply. */
  readonly moved = computed(() => {
    const image = this.selected();
    const draft = this.draftState();
    return !!image && !!draft && !sameRect(image.rect, draft);
  });

  /** Reads the pictures of the pages around the one shown. */
  async load(): Promise<void> {
    const run = ++this.run;
    const revision = this.host.documentRevision();
    const current = this.host.currentPage();
    try {
      if (this.doc?.revision !== revision) {
        this.doc = { revision, doc: this.openDocument() };
        this.clearSelection();
      }
      const doc = await this.doc.doc;
      if (run !== this.run) return;
      const found: PageImage[] = [];
      let unreadable = false;
      const last = Math.min(doc.getPageCount() - 1, current + PAGES_AROUND);
      for (let page = Math.max(0, current - PAGES_AROUND); page <= last; page++) {
        const listing = pageImages(doc, page);
        found.push(...listing.images);
        unreadable ||= page === current && listing.unreadable;
      }
      this.imagesState.set(found);
      this.unreadableState.set(unreadable);
      if (this.selectedState() && !found.some(image => image.id === this.selectedState()))
        this.clearSelection();
    } catch {
      if (run !== this.run) return;
      this.doc = null;
      this.imagesState.set([]);
    }
  }

  select(id: string | null): void {
    if (id === this.selectedState()) return;
    this.selectedState.set(id);
    this.draftState.set(null);
    this.cropState.set(null);
    this.problemState.set(null);
    this.commit.reset();
  }

  /** The active frame was dragged or nudged. */
  place(rect: PageRect): void {
    if (this.cropState()) this.cropState.set(rect);
    else this.draftState.set(rect);
    this.commit.reset();
  }

  startCrop(): void {
    const image = this.selected();
    if (!image?.croppable || !this.host.canEdit()) return;
    this.draftState.set(null);
    this.cropState.set(image.rect);
    this.commit.reset();
  }

  /** Drops a pending move or crop; false when there was none. */
  cancel(): boolean {
    if (!this.draftState() && !this.cropState()) return false;
    this.draftState.set(null);
    this.cropState.set(null);
    this.commit.reset();
    return true;
  }

  async applyMove(): Promise<NumberingResult> {
    const draft = this.draftState();
    return this.moved() && draft
      ? this.apply(ImageEditKind.Move, { to: draft })
      : NumberingResult.Declined;
  }

  async applyCrop(): Promise<NumberingResult> {
    const keep = this.cropState();
    const image = this.selected();
    if (!keep || !image || sameRect(keep, image.rect)) return NumberingResult.Declined;
    return this.apply(ImageEditKind.Crop, { keep });
  }

  async remove(): Promise<NumberingResult> {
    return this.apply(ImageEditKind.Remove, {});
  }

  async replace(file: File): Promise<NumberingResult> {
    const picture = await readPicture(file);
    if (!picture) {
      this.problemState.set(ImageEditProblem.NotPicture);
      return NumberingResult.Declined;
    }
    return this.apply(ImageEditKind.Replace, { picture, fit: this.fit() });
  }

  private async apply(
    kind: ImageEditKind,
    change: PageImageChange
  ): Promise<NumberingResult> {
    const image = this.selected();
    if (!image || !this.host.canEdit()) return NumberingResult.Declined;
    this.problemState.set(null);
    const edit: PageImageEdit = {
      ...change,
      kind,
      page: image.page,
      opIndex: image.opIndex,
      name: image.name,
    };
    const result = await this.commit.run(async (bytes, allowBreaking) => {
      try {
        return await writeImageEdit(bytes, edit, this.cropper, allowBreaking);
      } catch (error) {
        if (error instanceof ImageEditError) this.problemState.set(error.problem);
        throw error;
      }
    }, APPLIED_NOTICE);
    if (result === NumberingResult.Done) {
      this.clearSelection();
      this.doc = null;
      await this.load();
    }
    return result;
  }

  private clearSelection(): void {
    this.selectedState.set(null);
    this.draftState.set(null);
    this.cropState.set(null);
  }

  private async openDocument(): Promise<PdfDocument> {
    const bytes = await this.host.documentBytes();
    if (!bytes) throw new Error('No document is open');
    return PdfDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  }
}

/** The file as a PNG or JPEG picture; null for anything else. */
async function readPicture(file: File): Promise<PictureFile | null> {
  if (await checkUpload(file, UPLOAD_RULES.image)) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const source = sniffPicture(bytes);
  return source === PictureSource.Png || source === PictureSource.Jpeg ? { bytes, source } : null;
}
