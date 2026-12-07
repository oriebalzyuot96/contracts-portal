import type { OcrField } from '../../../../ocr/models/ocr-field.model';
import { extractFields } from '../../../../ocr/utils/ocr-fields.util';
import { computed, inject, Injectable, OnDestroy, signal } from '@angular/core';
import type { OcrFrame } from '../../../../ocr/models/ocr-frame.model';
import { cropImage } from '../../../../ocr/utils/ocr-crop.util';
import type { OcrReviewWord } from '../../models/ocr-review-word.model';
import { correctWordIn, reviewWords } from '../../utils/ocr-review-words.util';
import { OCR_PAGE_SOURCE } from '../../../../ocr/services/ocr-pdf-pages.service';
import { OcrDigitStyle } from '../../../../ocr/enums/ocr-digit-style.enum';
import { OcrLanguage } from '../../../../ocr/enums/ocr-language.enum';
import { OcrImageRejectedError } from '../../../../ocr/errors/ocr-image-rejected.error';
import type { OcrImage } from '../../../../ocr/models/ocr-image.model';
import { OcrRegionKind } from '../../../../ocr/enums/ocr-region-kind.enum';
import type { OcrLayout } from '../../../../ocr/models/ocr-layout.model';
import type { OcrRegion } from '../../../../ocr/models/ocr-region.model';
import type { OcrRegionChoice } from '../../../../ocr/models/ocr-region-choice.model';
import type { OcrPageResult } from '../../../../ocr/models/ocr-page-result.model';
import { OcrService } from '../../../../ocr/services/ocr.service';
import { defaultLayoutAnalyzer } from '../../../../ocr/utils/ocr-default-analyzer.util';
import { withoutRunningLines } from '../../../../ocr/utils/ocr-without-running-lines.util';
import { imageFromBlob } from '../../../../ocr/utils/ocr-image-source.util';
import { invalidIbanRanges } from '../../../../ocr/utils/ocr-iban.util';
import { applyRegionChoices, KEEP_REGION } from '../../../../ocr/utils/ocr-region-choices.util';
import { asPicture, mergeRegions, splitAtLargestGap } from '../../../../ocr/utils/ocr-region-edit.util';
import { OcrDirection } from '../../../../ocr/enums/ocr-direction.enum';
import { OCR_REVIEW_CONFIDENCE, OCR_REVIEW_WORDS } from '../../constants/ocr-blocks.constants';
import { OcrImportMode } from '../../enums/ocr-import-mode.enum';
import { OcrSourceKind } from '../../enums/ocr-source.enum';
import { TranslationKey } from '../../i18n/translation-key';
import { ocrParagraphs } from '../../utils/ocr-blocks.util';
import { ocrChartTable } from '../../utils/ocr-chart-table.util';
import { ocrInsertMessage } from '../../utils/ocr-insert-summary.util';
import { ocrLayoutBlocks } from '../../utils/ocr-layout-blocks.util';
import { previewCountAfterMerge, previewCountAfterSplit } from '../../utils/ocr-preview-count.util';
import { textParagraphs } from '../../utils/ocr-text-paragraphs.util';
import { pictureBlob } from '../../utils/picture-file.util';
import type { Block } from '../../../engine/model';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { WordOcrShapesService } from './word-ocr-shapes.service';
import { FeedbackService } from '../feedback/feedback.service';
import { I18nService } from '../i18n/i18n.service';
import { ocrSourceOf } from '../../utils/ocr-transfer-file.util';

/**
 * Insert text from a picture, a picture file or a scanned PDF. The text is read in the browser.
 * In "text" mode it is shown first, editable, with the doubtful words listed, and can be copied;
 * in "everything" mode tables and charts come in too. Either way it goes in at the cursor as one
 * undo step, as plain text runs (never markup).
 * The reader and its models stay loaded between readings and are freed with the editor.
 */
@Injectable()
export class WordOcrService implements OnDestroy {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly ocr = inject(OcrService);
  private readonly pages = inject(OCR_PAGE_SOURCE);
  private readonly i18n = inject(I18nService);
  private readonly shapes = inject(WordOcrShapesService);
  private readonly analyzer = defaultLayoutAnalyzer();

  readonly isOpen = signal(false);
  readonly kind = signal(OcrSourceKind.Picture);
  readonly mode = signal(OcrImportMode.Text);
  readonly file = signal<File | null>(null);
  /** The part of the chosen picture file to read, marked by the person; null reads all of it. */
  readonly crop = signal<OcrFrame | null>(null);
  /** Further picture files read after the first one, as the following pages of the same text. */
  readonly morePictures = signal<readonly File[]>([]);
  readonly language = signal(OcrLanguage.Both);
  readonly digitStyle = signal(OcrDigitStyle.Keep);
  readonly stripTashkeel = signal(false);
  readonly stripKashida = signal(false);
  readonly fastMode = signal(false);
  readonly busy = signal(false);
  readonly error = signal<TranslationKey | null>(null);
  /** The recognised text waiting to be checked, or null before reading. */
  readonly preview = signal<string | null>(null);
  readonly doubtful = signal<readonly string[]>([]);
  /** An account number (IBAN) was read that fails the check digit test. */
  readonly ibanFailed = signal(false);
  /** The parts found in "everything" mode, waiting for the person to keep, drop or turn into text. */
  readonly regions = signal<readonly OcrRegion[]>([]);
  readonly choices = signal<readonly OcrRegionChoice[]>([]);
  /** Parts ticked for merging. */
  readonly picked = signal<readonly number[]>([]);
  /**
   * The picture of the first page that was analysed in "everything" mode, for drawing the parts
   * over it; null when there is none. Only the first page is previewed: the parts of later pages
   * are measured on their own page and are listed without a box. It is also dropped when parts of
   * the first page are merged with parts of a later page, as the joined part has no place on it.
   */
  readonly previewImage = signal<OcrImage | null>(null);
  /** Width and height of the layout the previewed picture belongs to; the boxes of its parts are in this space. */
  readonly previewSize = signal<Pick<OcrLayout, 'width' | 'height'> | null>(null);
  /** How many parts, from the start of `regions`, belong to the previewed page. */
  readonly previewCount = signal(0);
  /** The parts of the previewed page; their positions are their indexes in `regions`. */
  readonly previewRegions = computed(() => (this.previewImage() ? this.regions().slice(0, this.previewCount()) : []));
  readonly percent = computed(() => {
    const { done, total } = this.ocr.progress();
    return total > 0 ? Math.round((done / total) * 100) : 0;
  });
  readonly progress = this.ocr.progress;
  /** The first picture that was read in text mode, the size its word boxes are measured in, and its doubtful words. */
  readonly reviewImage = signal<OcrImage | null>(null);
  readonly reviewSize = signal<Pick<OcrLayout, 'width' | 'height'> | null>(null);
  readonly reviewWords = signal<readonly OcrReviewWord[]>([]);
  /** The dates, amounts, account numbers, phones, emails and identity numbers found in the text being checked. */
  readonly fields = computed<readonly OcrField[]>(() => extractFields(this.preview() ?? ''));
  private picture: Blob | null = null;
  private layouts: OcrLayout[] = [];
  private firstImage: OcrImage | null = null;

  /** Opens the dialog for the picture selected in the document, or for a file to be chosen; with no picture selected, for a picture file. */
  async request(kind: OcrSourceKind): Promise<void> {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.reset();
    const ref = kind === OcrSourceKind.Picture ? (this.session.view?.selectedObject ?? null) : null;
    const src = ref && this.session.editor.objectInfo(ref)?.src;
    this.kind.set(kind === OcrSourceKind.Picture && !src ? OcrSourceKind.Image : kind);
    if (src) {
      try {
        this.picture = await pictureBlob(src);
      } catch {
        return this.feedback.info('WORD_EDITOR_OCR_FAILED');
      }
    }
    this.isOpen.set(true);
  }

  choose(file: File): void {
    this.file.set(file);
    this.crop.set(null);
    this.preview.set(null);
    this.error.set(null);
  }

  /**
   * Takes a dropped or pasted file in place of what the dialog was opened for: a PDF is read as
   * scanned pages and a picture as a picture file, and an earlier result is cleared. Anything else
   * is refused with a message. Ignored while a reading runs.
   */
  take(file: File): void {
    if (this.busy()) return;
    const kind = ocrSourceOf(file);
    if (!kind) return this.feedback.info('WORD_EDITOR_OCR_IMAGE_REFUSED');
    this.reset();
    this.kind.set(kind);
    this.choose(file);
  }

  /** Adds picture files to be read after the chosen one. Only while a picture file is chosen and nothing was read yet. */
  addPictures(files: readonly File[]): void {
    if (this.busy() || this.kind() !== OcrSourceKind.Image || !this.file() || this.preview() !== null || this.regions().length) return;
    const pictures = files.filter(file => ocrSourceOf(file) === OcrSourceKind.Image);
    if (!pictures.length) return;
    this.crop.set(null);
    this.morePictures.update(list => [...list, ...pictures]);
  }

  get canRead(): boolean {
    const ready = this.kind() === OcrSourceKind.Picture ? !!this.picture : !!this.file();
    return !this.busy() && ready && this.preview() === null && this.regions().length === 0;
  }

  /** Reads the source. In text mode this ends with the preview; in everything mode with the insertion. */
  async confirm(): Promise<void> {
    if (!this.canRead) return;
    const mine = ++this.run;
    this.ocr.reset();
    this.busy.set(true);
    this.error.set(null);
    const results = new Map<number, OcrPageResult>();
    this.layouts = [];
    this.clearPreview();
    try {
      await this.read(results, mine);
      if (mine !== this.run) return;
      const ordered = [...results.entries()].sort(([a], [b]) => a - b).map(([, result]) => result);
      if (!ordered.some(result => result.lines.length)) {
        this.error.set('WORD_EDITOR_OCR_NONE');
        return;
      }
      if (this.mode() === OcrImportMode.Everything) {
        const parts = this.merged().regions;
        this.regions.set(parts);
        this.choices.set(parts.map(() => KEEP_REGION));
        this.showPreview();
        return;
      }
      const paragraphs = ocrParagraphs(withoutRunningLines(ordered)).map(p => p.inlines.map(i => (i.kind === 'text' ? i.text : i.kind === 'break' ? '\n' : '')).join(''));
      this.preview.set(paragraphs.join('\n'));
      this.doubtful.set(this.weakWords(ordered));
      this.reviewSize.set({ width: ordered[0].width, height: ordered[0].height });
      this.reviewWords.set(reviewWords(ordered[0], OCR_REVIEW_CONFIDENCE, OCR_REVIEW_WORDS));
      this.ibanFailed.set(ordered.some(result => result.lines.some(line => invalidIbanRanges(line.words.map(word => word.text)).length > 0)));
    } catch (error) {
      if (mine !== this.run) return;
      this.error.set(error instanceof OcrImageRejectedError ? 'WORD_EDITOR_OCR_IMAGE_REFUSED' : 'WORD_EDITOR_OCR_FAILED');
    } finally {
      this.busy.set(false);
    }
  }

  ngOnDestroy(): void {
    this.run++;
    this.ocr.release();
  }

  togglePick(index: number): void {
    this.picked.update(list => (list.includes(index) ? list.filter(item => item !== index) : [...list, index]));
  }

  /** Joins the ticked parts into one text part, for a page that was cut where it should not be. */
  mergePicked(): void {
    const rightToLeft = this.merged().direction === OcrDirection.RightToLeft;
    const before = this.regions();
    const picked = this.picked();
    const after = mergeRegions(before, picked, rightToLeft);
    const count = previewCountAfterMerge(this.previewCount(), picked, before.length, after.length);
    if (count === null) this.clearPreview();
    else this.previewCount.set(count);
    this.replaceRegions(after);
  }

  /** Cuts a text part where its lines are furthest apart. */
  splitPart(index: number): void {
    const before = this.regions();
    const after = splitAtLargestGap(before, index);
    this.previewCount.update(count => previewCountAfterSplit(count, index, before.length, after.length));
    this.replaceRegions(after);
  }

  /** Keeps a part as a picture instead of reading it. */
  keepAsPicture(index: number): void {
    this.replaceRegions(asPicture(this.regions(), index));
  }

  /** Keeps or drops a part. */
  toggleRegion(index: number): void {
    this.updateChoice(index, choice => ({ ...choice, include: !choice.include }));
  }

  /** Brings a part in as plain text instead of its table, chart or shape. */
  toggleAsText(index: number): void {
    this.updateChoice(index, choice => ({ ...choice, asText: !choice.asText }));
  }

  /**
   * Puts the checked parts into the document. The first chart is not inserted blindly: the Word
   * chart dialog opens with the numbers that were read, so they can be corrected first.
   */
  insertRegions(): void {
    const layout = applyRegionChoices({ ...this.merged(), regions: this.regions() }, this.choices());
    const chart = layout.regions.find(region => region.kind === OcrRegionKind.Chart && region.chart);
    const rest = { ...layout, regions: layout.regions.filter(region => region !== chart) };
    const blocks = ocrLayoutBlocks(rest);
    if (blocks.length) this.session.run(editor => void editor.insertBlocks(blocks));
    if (chart?.chart) {
      this.session.chartDialog.set({
        table: ocrChartTable(chart.chart, {
          category: this.i18n.t('WORD_EDITOR_CHART_CATEGORY'),
          series: this.i18n.t('WORD_EDITOR_CHART_SERIES'),
        }),
        ref: null,
      });
    }
    void this.shapes.insertAll(layout);
    const message = ocrInsertMessage(layout.regions, blocks.length);
    this.feedback.success(message.key, message.params);
    this.close();
  }

  private replaceRegions(parts: readonly OcrRegion[]): void {
    this.regions.set(parts);
    this.choices.set(parts.map(() => KEEP_REGION));
    this.picked.set([]);
  }

  private showPreview(): void {
    const first = this.layouts[0];
    if (!first || !this.firstImage) return;
    this.previewCount.set(first.regions.length);
    this.previewSize.set({ width: first.width, height: first.height });
    this.previewImage.set(this.firstImage);
  }

  private clearPreview(): void {
    this.firstImage = null;
    this.reviewImage.set(null);
    this.reviewSize.set(null);
    this.reviewWords.set([]);
    this.previewImage.set(null);
    this.previewSize.set(null);
    this.previewCount.set(0);
  }

  private updateChoice(index: number, change: (choice: OcrRegionChoice) => OcrRegionChoice): void {
    this.choices.update(list => list.map((choice, position) => (position === index ? change(choice) : choice)));
  }

  /** Puts a doubtful word right in the text being checked and marks it as done on the picture. */
  correctWord(index: number, value: string): void {
    const word = this.reviewWords()[index];
    if (!word) return;
    this.preview.update(text => (text === null ? text : correctWordIn(text, word.text, value)));
    this.doubtful.update(list => list.filter(item => item !== word.text));
    this.reviewWords.update(list => list.map((item, position) => (position === index ? { ...item, text: value, fixed: true } : item)));
  }

  setPreview(text: string): void {
    this.preview.set(text);
  }

  /** Puts the checked text into the document. */
  insertPreview(): void {
    const text = this.preview();
    if (text === null) return;
    const blocks = textParagraphs(text);
    if (!blocks.length) {
      this.error.set('WORD_EDITOR_OCR_NONE');
      return;
    }
    this.insert(blocks);
  }

  async copyPreview(): Promise<void> {
    const text = this.preview();
    if (text === null) return;
    await this.copyText(text);
  }

  /** Types a value found in the text into the document at the cursor; the dialog stays open for the next one. */
  insertValue(value: string): void {
    this.session.run(editor => void editor.insertText(value));
    this.feedback.info('WORD_EDITOR_OCR_FIELD_INSERTED');
  }

  async copyText(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.feedback.info('WORD_EDITOR_OCR_COPIED');
    } catch {
      this.feedback.info('WORD_EDITOR_OCR_COPY_FAILED');
    }
  }

  cancel(): void {
    this.ocr.cancel();
  }

  close(): void {
    if (this.busy()) this.ocr.cancel();
    this.isOpen.set(false);
    this.reset();
  }

  /** Bumped by every reset, so a reading that ends after the dialog was closed does not write into the next one. */
  private run = 0;

  private reset(): void {
    this.run++;
    this.picture = null;
    this.layouts = [];
    this.clearPreview();
    this.file.set(null);
    this.morePictures.set([]);
    this.crop.set(null);
    this.preview.set(null);
    this.doubtful.set([]);
    this.ibanFailed.set(false);
    this.regions.set([]);
    this.choices.set([]);
    this.picked.set([]);
    this.error.set(null);
  }

  private insert(blocks: Block[]): void {
    this.session.run(editor => void editor.insertBlocks(blocks));
    this.feedback.success('WORD_EDITOR_OCR_DONE', { lines: blocks.length });
    this.close();
  }

  private merged(): OcrLayout {
    return { ...this.layouts[0], regions: this.layouts.flatMap(layout => layout.regions) };
  }

  private weakWords(results: readonly OcrPageResult[]): string[] {
    return results
      .flatMap(result => result.lines.flatMap(line => line.words))
      .filter(word => word.confidence < OCR_REVIEW_CONFIDENCE)
      .sort((a, b) => a.confidence - b.confidence)
      .slice(0, OCR_REVIEW_WORDS)
      .map(word => word.text);
  }

  private async read(results: Map<number, OcrPageResult>, mine: number): Promise<void> {
    const options = {
      language: this.language(),
      photo: true,
      autoTurn: this.kind() === OcrSourceKind.Image,
      straighten: this.kind() === OcrSourceKind.Image,
      returnImage: this.mode() === OcrImportMode.Everything || this.kind() !== OcrSourceKind.Pdf,
      digits: this.digitStyle(),
      stripTashkeel: this.stripTashkeel(),
      stripKashida: this.stripKashida(),
      fast: this.fastMode(),
    };
    let current: OcrImage | null = null;
    const onPage = (page: number, result: OcrPageResult) => {
      if (mine !== this.run) return;
      results.set(page, result);
      if (this.mode() === OcrImportMode.Text && page === 0) this.reviewImage.set(result.image ?? current);
      if (this.mode() !== OcrImportMode.Everything || !current) return;
      const image = result.image ?? current;
      if (!this.layouts.length) this.firstImage = image;
      this.layouts.push(this.analyzer.analyze(image, result));
    };
    if (this.kind() === OcrSourceKind.Image && this.morePictures().length) {
      const pictures = [this.file() as File, ...this.morePictures()];
      const render = async (page: number): Promise<OcrImage> => {
        const image = await imageFromBlob(pictures[page]);
        if (!image) throw new Error('The picture cannot be read');
        return (current = image);
      };
      const summary = await this.ocr.start({ pages: pictures.map((_, page) => page), render, options, onPage }).result;
      if (summary.error) throw summary.error;
      return;
    }
    if (this.kind() !== OcrSourceKind.Pdf) {
      const blob = this.kind() === OcrSourceKind.Image ? this.file() : this.picture;
      const whole = blob ? await imageFromBlob(blob) : null;
      if (!whole) throw new Error('The picture cannot be read');
      current = this.kind() === OcrSourceKind.Image ? cropImage(whole, this.crop()) : whole;
      const image = current;
      const summary = await this.ocr.start({ pages: [0], render: async () => image, options, onPage }).result;
      if (summary.error) throw summary.error;
      return;
    }
    const bytes = new Uint8Array(await (this.file() as File).arrayBuffer());
    const source = await this.pages.open(bytes);
    try {
      const all = Array.from({ length: source.pageCount }, (_, page) => page);
      const render = async (page: number): Promise<OcrImage> => (current = await source.render(page));
      const summary = await this.ocr.start({ pages: all, render, options, onPage }).result;
      if (summary.error) throw summary.error;
    } finally {
      source.close();
    }
  }
}
