import { computed, inject, Injectable, signal } from '@angular/core';
import type { DocxDocument } from '../../../engine/document';
import { DocxError, DocxErrorReason } from '../../../engine/errors';
import { CompareSide, CompareSource } from '../../enums/compare-documents.enum';
import { EditorMode } from '../../enums/editor-mode.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { TranslationKey } from '../../i18n/translation-key';
import { CompareSlot } from '../../models/compare-documents.models';
import { assertWordUpload } from '../../utils/word-upload.util';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { FileActionsService } from '../file-actions/file-actions.service';
import { I18nService } from '../i18n/i18n.service';
import { SecureFileService } from '../secure-file/secure-file.service';
import { DocumentLoader } from '../shell-versions/types/shell-versions.types';

/**
 * Review > Compare: an original and a revised Word document, either of which may be the open one,
 * are compared and the result opens as the editor's document, its differences as tracked changes
 * by the revised document's last author, ready to accept or reject in the Review panel.
 */
@Injectable()
export class CompareDocumentsService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly files = inject(FileActionsService);
  private readonly secure = inject(SecureFileService);
  private readonly i18n = inject(I18nService);
  /** Opens the result as the editor's document; set by the shell. */
  loader: DocumentLoader | null = null;
  readonly isOpen = signal(false);
  readonly original = signal<CompareSlot | null>(null);
  readonly revised = signal<CompareSlot | null>(null);
  readonly busy = signal(false);
  /** 0..1 while comparing. */
  readonly progress = signal(0);
  readonly percent = computed(() => Math.round(this.progress() * 100));
  readonly error = signal<TranslationKey | null>(null);
  readonly canRun = computed(() => {
    const o = this.original();
    const r = this.revised();
    return (
      !!o && !!r && !this.busy() && (o.source === CompareSource.File || r.source === CompareSource.File)
    );
  });
  private abort: AbortController | null = null;

  request(): void {
    if (!this.session.editor || this.session.refuseReadOnly()) return;
    this.original.set(this.current());
    this.revised.set(null);
    this.error.set(null);
    this.progress.set(0);
    this.isOpen.set(true);
  }

  /** Closes the dialog; while comparing, stops the comparison and leaves the document as it was. */
  close(): void {
    if (this.busy()) {
      this.abort?.abort();
      return;
    }
    this.isOpen.set(false);
    this.original.set(null);
    this.revised.set(null);
    this.error.set(null);
  }

  async choose(side: CompareSide, file: File): Promise<void> {
    this.error.set(null);
    try {
      await assertWordUpload(file);
    } catch (err) {
      return this.error.set(this.errorKey(err));
    }
    this.slot(side).set({ source: CompareSource.File, name: file.name, file });
  }

  /** Puts the open document on one side; the other side drops it if it held it. */
  useCurrent(side: CompareSide): void {
    this.error.set(null);
    const other = this.slot(side === CompareSide.Original ? CompareSide.Revised : CompareSide.Original);
    if (other()?.source === CompareSource.Current) other.set(null);
    this.slot(side).set(this.current());
  }

  swap(): void {
    if (this.busy()) return;
    const o = this.original();
    this.original.set(this.revised());
    this.revised.set(o);
  }

  async run(): Promise<void> {
    const o = this.original();
    const r = this.revised();
    if (!o || !r || !this.canRun() || !this.loader) return;
    this.busy.set(true);
    this.progress.set(0);
    this.error.set(null);
    const abort = (this.abort = new AbortController());
    const opened: DocxDocument[] = [];
    try {
      const [{ DocxDocument }, { compareDocuments }] = await Promise.all([
        import('../../../engine/document'),
        import('../../../engine/compare-documents'),
      ]);
      const open = async (slot: CompareSlot): Promise<DocxDocument | null> => {
        const bytes = await this.bytes(slot);
        if (!bytes) return null;
        const doc = await DocxDocument.open(bytes);
        opened.push(doc);
        return doc;
      };
      const before = await open(o);
      const after = before && (await open(r));
      if (!before || !after) return;
      const author = after.lastAuthor || this.i18n.t('WORD_EDITOR_COMPARISON_AUTHOR');
      const result = await compareDocuments(before, after, author, {
        signal: abort.signal,
        onProgress: done => this.progress.set(done),
      });
      abort.signal.throwIfAborted();
      const s = this.session;
      if (s.dirty() && s.doc)
        await this.files.storeVersion(await s.doc.save(), this.i18n.t('WORD_EDITOR_VERSION_BEFORE_COMPARE'));
      const name = `${this.i18n.t('WORD_EDITOR_COMPARE_RESULT_NAME', { name: baseName(r.name) })}.docx`;
      await this.loader(await result.data.arrayBuffer(), name, EditorMode.Edit);
      s.side.set(SidePanel.Review);
      this.busy.set(false);
      this.close();
      const params = { n: result.changes, original: o.name, revised: r.name };
      if (result.changes) this.feedback.info('WORD_EDITOR_MSG_COMPARE_DOCS_DONE', params);
      else this.feedback.info('WORD_EDITOR_MSG_COMPARE_DOCS_SAME', params);
    } catch (err) {
      if (!abort.signal.aborted) this.error.set(this.errorKey(err));
    } finally {
      for (const doc of opened) doc.dispose();
      this.abort = null;
      this.busy.set(false);
      this.progress.set(0);
    }
  }

  private slot(side: CompareSide) {
    return side === CompareSide.Original ? this.original : this.revised;
  }

  private current(): CompareSlot {
    return { source: CompareSource.Current, name: this.session.fileName(), file: null };
  }

  /** The file's bytes, unlocked when it has a password; null when the password is not given. */
  private async bytes(slot: CompareSlot): Promise<Uint8Array | null> {
    if (slot.source === CompareSource.Current) {
      const doc = this.session.doc;
      return doc ? new Uint8Array(await (await doc.save()).arrayBuffer()) : null;
    }
    const file = await this.secure.unlock(new Uint8Array(await slot.file!.arrayBuffer()), slot.name);
    return file?.data ?? null;
  }

  private errorKey(err: unknown): TranslationKey {
    if (err instanceof DocxError) {
      if (err.reason === DocxErrorReason.TooLarge) return 'WORD_EDITOR_ERR_DOC_TOO_LARGE';
      if (err.reason === DocxErrorReason.NotWord) return 'WORD_EDITOR_ERR_DOC_NOT_WORD';
      return 'WORD_EDITOR_COMPARE_ERR_UNREADABLE';
    }
    return 'WORD_EDITOR_COMPARE_ERR_FAILED';
  }
}

function baseName(name: string): string {
  return name.replace(/\.(docx|docm|doc)$/i, '');
}
