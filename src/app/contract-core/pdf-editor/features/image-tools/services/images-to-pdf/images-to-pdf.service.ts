import { computed, inject, Injectable, signal } from '@angular/core';
import { checkUpload } from 'src/app/shared/utils/upload-check.util';
import { ImagePageSize } from '@contract-core/pdf-library/enums/image-page-size.enum';
import {
  ImageFormat,
  imagesToPdf,
  type ImagePageItem,
  type ImagePageOptions,
} from '@contract-core/pdf-library/tools/image-pages';
import { PDF_EDITOR_FEATURES } from '../../../../constants/features.constants';
import { OcrLanguage } from '../../../../../ocr/enums/ocr-language.enum';
import { FeaturePanel } from '../../../../enums/editor-port-feature-panel.enum';
import { FeaturePanelsService } from '../../../editor-port/feature-panels.service';
import { OcrPdfBytesService } from '../../../ocr/services/ocr-pdf-bytes/ocr-pdf-bytes.service';
import { OcrPdfService } from '../../../ocr/services/ocr-pdf/ocr-pdf.service';
import { yieldToUi } from '../../../editor-port/event-loop.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { ImageRejection } from '../../../../enums/image-tools-image-rejection.enum';
import { ImageToolStage } from '../../../../enums/image-tools-image-tool-stage.enum';
import { InsertPosition } from '../../../../enums/image-tools-insert-position.enum';
import { MarginChoice } from '../../../../enums/image-tools-margin-choice.enum';
import { FILE_SAVER } from '../../file-saver';
import { PAGE_EDITOR } from '../../../../constants/image-tools-2.constants';
import { baseName } from '../../file-names.util';
import type {
  PictureRejected,
  PreparedPicture,
  QuarterTurns,
  ToolProgress,
} from '../../../../types/image-tools.types';
import { PICTURE_ENCODER } from '../../../../constants/image-tools-5.constants';
import {
  MAX_PICTURE_BYTES,
  MAX_PICTURES_TOTAL_BYTES,
  PICTURE_PROBLEM_REASON,
  PICTURE_UPLOAD_RULE,
} from '../../../../constants/image-tools-6.constants';
import { preparePicture } from '../../picture-prepare.util';
import { MAX_PICTURES, MARGIN_POINTS } from '../../../../constants/image-tools-9.constants';

/**
 * Pictures as PDF pages: the list the person arranges (order, turns, removals), the page size and
 * margin, and then either the pictures added to the open document in one editor step or a new PDF
 * downloaded. Nothing leaves the browser.
 */
@Injectable()
export class ImagesToPdfService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly encoder = inject(PICTURE_ENCODER);
  private readonly saveFile = inject(FILE_SAVER);
  private readonly editPages = inject(PAGE_EDITOR);
  private readonly textLayer = inject(OcrPdfBytesService);
  private readonly ocrPanel = inject(OcrPdfService);
  private readonly panels = inject(FeaturePanelsService);
  private nextId = 0;
  private run = 0;

  readonly pictures = signal<readonly PreparedPicture[]>([]);
  readonly rejected = signal<readonly PictureRejected[]>([]);
  readonly size = signal<ImagePageSize>(ImagePageSize.A4);
  readonly margin = signal<MarginChoice>(MarginChoice.Small);
  readonly position = signal<InsertPosition>(InsertPosition.AfterCurrent);
  readonly stage = signal<ImageToolStage>(ImageToolStage.Ready);
  readonly progress = signal<ToolProgress | null>(null);
  /** The list was shortened to the limit. */
  readonly tooMany = signal(false);
  /** Reading text from the pictures is offered when the OCR feature is on. */
  readonly ocrOffered = inject(PDF_EDITOR_FEATURES).ocr;
  /** Make the new pages searchable by reading the text in the pictures. */
  readonly recogniseText = signal(false);
  /** What the person last did to the list, for screen readers. */
  readonly announcement = signal('');

  readonly busy = computed(
    () => this.stage() === ImageToolStage.Preparing || this.stage() === ImageToolStage.Working
  );
  readonly reducedCount = computed(() => this.pictures().filter(p => p.reduced).length);
  readonly canInsert = computed(() => this.host.canEdit() && this.host.pagesCount() > 0);
  readonly canSave = computed(() => this.pictures().length > 0 && !this.busy());
  readonly insertAt = computed(() => {
    const count = this.host.pagesCount();
    switch (this.position()) {
      case InsertPosition.Start:
        return 0;
      case InsertPosition.End:
        return count;
      default:
        return Math.min(count, this.host.currentPage() + 1);
    }
  });

  /** Starts a fresh list. */
  open(): void {
    this.dispose();
    this.stage.set(ImageToolStage.Ready);
    if (!this.canInsert()) this.position.set(InsertPosition.End);
  }

  /** Frees the previews of the pictures. */
  dispose(): void {
    this.run++;
    for (const picture of this.pictures()) this.revoke(picture.previewUrl);
    this.pictures.set([]);
    this.rejected.set([]);
    this.tooMany.set(false);
    this.progress.set(null);
  }

  /** Reads the chosen files and adds the pictures among them to the end of the list. */
  async addFiles(files: readonly File[]): Promise<void> {
    if (!files.length || this.busy()) return;
    const run = ++this.run;
    this.stage.set(ImageToolStage.Preparing);
    const added: PreparedPicture[] = [];
    const refused: PictureRejected[] = [];
    let totalBytes = this.pictures().reduce((sum, picture) => sum + picture.fileBytes, 0);
    for (const [index, file] of files.entries()) {
      this.progress.set({ value: index, max: files.length });
      await yieldToUi();
      if (run !== this.run) return;
      if (this.pictures().length + added.length >= MAX_PICTURES) {
        this.tooMany.set(true);
        refused.push({ name: file.name, reason: ImageRejection.TooMany });
        continue;
      }
      if (file.size <= MAX_PICTURE_BYTES && totalBytes + file.size > MAX_PICTURES_TOTAL_BYTES) {
        refused.push({ name: file.name, reason: ImageRejection.TotalTooLarge });
        continue;
      }
      try {
        const problem = await checkUpload(file, PICTURE_UPLOAD_RULE);
        if (problem) {
          refused.push({ name: file.name, reason: PICTURE_PROBLEM_REASON[problem] });
          continue;
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const outcome = await preparePicture(bytes, this.encoder);
        if (run !== this.run) return;
        if (!outcome.item) {
          refused.push({ name: file.name, reason: outcome.rejection ?? ImageRejection.Unreadable });
          continue;
        }
        totalBytes += file.size;
        added.push({
          id: `picture-${this.nextId++}`,
          name: file.name,
          item: outcome.item,
          userTurns: 0,
          previewUrl: this.preview(outcome.item.bytes, outcome.item.format),
          reduced: outcome.reduced,
          fileBytes: file.size,
        });
      } catch {
        refused.push({ name: file.name, reason: ImageRejection.Unreadable });
      }
    }
    this.pictures.update(list => [...list, ...added]);
    this.rejected.set(refused);
    this.progress.set(null);
    this.stage.set(ImageToolStage.Ready);
  }

  /** Moves a picture `by` places up (negative) or down the list. */
  move(id: string, by: number): void {
    const from = this.pictures().findIndex(picture => picture.id === id);
    if (from >= 0) this.moveTo(id, from + by);
  }

  /** Puts a picture at position `to` (0-based) of the list. */
  moveTo(id: string, to: number): void {
    const list = [...this.pictures()];
    const from = list.findIndex(picture => picture.id === id);
    const target = Math.max(0, Math.min(list.length - 1, to));
    if (from < 0 || from === target) return;
    const [picture] = list.splice(from, 1);
    list.splice(target, 0, picture);
    this.pictures.set(list);
    this.announcement.set(`${picture.name}: ${target + 1} / ${list.length}`);
  }

  /** Turns a picture a quarter clockwise. */
  rotate(id: string): void {
    this.pictures.update(list =>
      list.map(picture =>
        picture.id === id
          ? { ...picture, userTurns: ((picture.userTurns + 90) % 360) as QuarterTurns }
          : picture
      )
    );
  }

  remove(id: string): void {
    const gone = this.pictures().find(picture => picture.id === id);
    if (gone) this.revoke(gone.previewUrl);
    this.pictures.update(list => list.filter(picture => picture.id !== id));
    this.tooMany.set(false);
  }

  /** The pictures as page items, the person's turns added to the file's own. */
  pageItems(): ImagePageItem[] {
    return this.pictures().map(({ item, userTurns }) => ({
      ...item,
      turns: ((item.turns + userTurns) % 360) as QuarterTurns,
    }));
  }

  private options(): ImagePageOptions {
    return { size: this.size(), margin: MARGIN_POINTS[this.margin()] };
  }

  /** Adds the pictures to the open document as pages, as one step the editor can take back. */
  async insert(): Promise<boolean> {
    if (!this.canSave() || !this.canInsert()) return false;
    const run = ++this.run;
    this.stage.set(ImageToolStage.Working);
    try {
      const done = await this.editPages({
        kind: 'insertImages',
        at: this.insertAt(),
        images: this.pageItems(),
        options: this.options(),
      });
      if (run !== this.run) return false;
      this.stage.set(done ? ImageToolStage.Done : ImageToolStage.Ready);
      if (done && this.recogniseText()) {
        const first = this.insertAt();
        this.ocrPanel.presetRange(first, first + this.pictures().length - 1);
        this.panels.show(FeaturePanel.Ocr);
      }
      return done;
    } catch {
      if (run === this.run) this.stage.set(ImageToolStage.Failed);
      return false;
    }
  }

  /** Downloads the pictures as a new PDF, leaving the open document as it is. */
  async saveAsNew(): Promise<boolean> {
    if (!this.canSave()) return false;
    const run = ++this.run;
    this.stage.set(ImageToolStage.Working);
    try {
      const raw = await imagesToPdf(this.pageItems(), this.options());
      const bytes = this.recogniseText() ? await this.textLayer.addTextLayer(raw, OcrLanguage.Both) : raw;
      if (run !== this.run) return false;
      const only = this.pictures().length === 1 ? this.pictures()[0].name : '';
      const name = only ? baseName(only.replace(/\.\w+$/, '')) : 'images';
      this.saveFile(bytes, `${name}.pdf`, 'application/pdf');
      this.stage.set(ImageToolStage.Done);
      return true;
    } catch {
      if (run === this.run) this.stage.set(ImageToolStage.Failed);
      return false;
    }
  }

  private preview(bytes: Uint8Array, format: ImageFormat): string {
    if (typeof URL.createObjectURL !== 'function') return '';
    const mime = format === ImageFormat.Png ? 'image/png' : 'image/jpeg';
    return URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  }

  private revoke(url: string): void {
    if (url && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
  }
}
