import { computed, inject, Injectable, signal } from '@angular/core';
import { PdfImportFailure } from '../../../../pdf-editor/enums/pdf-import-failure.enum';
import { PdfImportError } from '../../../../pdf-editor/pdf-import-error';
import { PDF_IMPORT_MAX_BYTES } from '../../../../pdf-editor/constants/import-error.constants';
import type { DocxDocument } from '../../../engine/document';
import type { ReplacedPageSettings } from '../../../engine/document-replace.types';
import type { Block } from '../../../engine/model';
import type { PageFill } from '../../../engine/page-fill';
import { PdfImportMode } from '../../enums/pdf-import.enum';
import { TranslationKey } from '../../i18n/translation-key';
import { runWithBusySignal } from '../../utils/busy.util';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { WordConvertStage } from '../../../../pdf-to-word/enums/word-convert-stage.enum';
import { PDF_TO_DOCX } from './pdf-import.token';

export interface PdfImportConvertProgress {
  readonly stage: WordConvertStage;
  readonly done: number;
  readonly total: number;
}

const BYTES_PER_MB = 1024 * 1024;

const FAILURE_KEYS: Record<PdfImportFailure, TranslationKey> = {
  [PdfImportFailure.NotPdf]: 'WORD_EDITOR_IMPORT_PDF_ERR_NOT_PDF',
  [PdfImportFailure.TooLarge]: 'WORD_EDITOR_IMPORT_PDF_ERR_TOO_LARGE',
  [PdfImportFailure.Encrypted]: 'WORD_EDITOR_IMPORT_PDF_ERR_ENCRYPTED',
  [PdfImportFailure.NoText]: 'WORD_EDITOR_IMPORT_PDF_ERR_NO_TEXT',
  [PdfImportFailure.Failed]: 'WORD_EDITOR_IMPORT_PDF_ERR_FAILED',
};

function looksLikePdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

/**
 * Import from PDF: the chosen PDF is turned into Word content in the browser and put into the open
 * document at the cursor or in place of everything. The conversion finishes before the document is
 * touched, and the change is one undo step.
 */
@Injectable()
export class PdfImportService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly toDocx = inject(PDF_TO_DOCX);
  readonly isOpen = signal(false);
  readonly file = signal<File | null>(null);
  readonly mode = signal(PdfImportMode.Cursor);
  readonly busy = signal(false);
  readonly convertProgress = signal<PdfImportConvertProgress | null>(null);
  readonly error = signal<TranslationKey | null>(null);
  /** The document has text, tables or pictures that replacing would remove; read when a file is chosen. */
  readonly replaceWarns = signal(false);
  readonly sizeMb = computed(() => {
    const size = this.file()?.size ?? 0;
    return (size / BYTES_PER_MB).toFixed(1);
  });
  /** Files under a megabyte read better in kilobytes than as "0.0 MB". */
  readonly sizeInKb = computed(() => (this.file()?.size ?? 0) < BYTES_PER_MB);
  readonly sizeKb = computed(() => Math.max(1, Math.round((this.file()?.size ?? 0) / 1024)));

  request(): void {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.file.set(null);
    this.error.set(null);
    this.mode.set(PdfImportMode.Cursor);
    this.replaceWarns.set(false);
    this.isOpen.set(true);
  }

  close(): void {
    if (this.busy()) return;
    this.isOpen.set(false);
    this.file.set(null);
    this.error.set(null);
  }

  choose(file: File): void {
    this.error.set(null);
    if (!looksLikePdfFile(file)) return this.reject(PdfImportFailure.NotPdf);
    if (file.size > PDF_IMPORT_MAX_BYTES) return this.reject(PdfImportFailure.TooLarge);
    this.replaceWarns.set(this.hasContent());
    this.file.set(file);
  }

  clearFile(): void {
    if (this.busy()) return;
    this.file.set(null);
    this.error.set(null);
  }

  setMode(mode: PdfImportMode): void {
    this.mode.set(mode);
    this.error.set(null);
  }

  /** Converts the file, then changes the document; on any failure the document stays as it was. */
  confirm(): Promise<void> {
    return runWithBusySignal(this.busy, async () => {
      const file = this.file();
      const editor = this.session.editor;
      if (!file || !editor) return;
      this.error.set(null);
      if (this.mode() === PdfImportMode.Cursor && (editor.story || editor.cellAt()))
        return this.error.set('WORD_EDITOR_IMPORT_PDF_ERR_BODY_ONLY');
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        this.convertProgress.set(null);
        const onProgress = (stage: WordConvertStage, done: number, total: number) =>
          this.convertProgress.set({ stage, done, total });
        const { blocks, page } = await this.contentOf(await this.toDocx(bytes, onProgress));
        if (!blocks.length) throw new PdfImportError(PdfImportFailure.NoText);
        if (!this.apply(blocks, page)) return this.error.set('WORD_EDITOR_IMPORT_PDF_ERR_BODY_ONLY');
      } catch (err) {
        return this.error.set(FAILURE_KEYS[failureOf(err)]);
      } finally {
        this.convertProgress.set(null);
      }
      this.isOpen.set(false);
      this.file.set(null);
      this.feedback.success('WORD_EDITOR_IMPORT_PDF_DONE');
    });
  }

  hasContent(): boolean {
    const editor = this.session.editor;
    if (!editor) return false;
    return editor.doc.body.some(
      block =>
        block.type === 'tbl' ||
        (block.type === 'p' && block.inlines.some(inline => inline.kind !== 'text' || !!inline.text))
    );
  }

  private reject(failure: PdfImportFailure): void {
    this.file.set(null);
    this.error.set(FAILURE_KEYS[failure]);
  }

  private apply(blocks: Block[], page: ReplacedPageSettings): boolean {
    let done = false;
    const replace = this.mode() === PdfImportMode.Replace;
    this.session.run(editor => {
      if (replace) {
        editor.replaceDocument(blocks, page);
        done = true;
      } else done = editor.insertBlocks(blocks);
    });
    return done;
  }

  /** The converted document's blocks and page settings, with their pictures moved into the open document's package. */
  private async contentOf(docx: Uint8Array): Promise<{ blocks: Block[]; page: ReplacedPageSettings }> {
    const target = this.session.doc;
    if (!target) throw new PdfImportError(PdfImportFailure.Failed);
    const [{ DocxDocument }, { rebind }, { walkParagraphs }] = await Promise.all([
      import('../../../engine/document'),
      import('../../../engine/compare-diff'),
      import('../../../engine/model'),
    ]);
    const other = await DocxDocument.open(docx);
    try {
      const blocks = other.body.filter(block => block.type !== 'raw');
      for (const paragraph of walkParagraphs(blocks)) {
        for (const inline of paragraph.inlines) {
          if ((inline.kind !== 'image' && inline.kind !== 'anchor') || !inline.relId) continue;
          const picture = await target.adoptPicture(other, inline.relId);
          if (!picture) throw new PdfImportError(PdfImportFailure.Failed);
          inline.run = rebind(inline.run, picture.relId);
          inline.relId = picture.relId;
          inline.src = picture.src;
        }
      }
      const page: ReplacedPageSettings = {
        finalSectPr: other.finalSectPr,
        pageColor: other.pageColor,
        pageFill: await adoptPageFill(target, other),
        mirrorMargins: other.mirrorMargins,
        gutterAtTop: other.gutterAtTop,
      };
      return { blocks, page };
    } finally {
      other.dispose();
    }
  }
}

async function adoptPageFill(target: DocxDocument, other: DocxDocument): Promise<PageFill | null> {
  const fill = other.pageFill;
  if (!fill || fill.kind === 'gradient') return fill;
  const picture = await target.adoptPicture(other, fill.relId);
  return picture ? { ...fill, relId: picture.relId, src: picture.src } : null;
}

function failureOf(err: unknown): PdfImportFailure {
  return err instanceof PdfImportError ? err.failure : PdfImportFailure.Failed;
}
