import { inject, Injectable, signal } from '@angular/core';
import { isFilled } from '../../../engine/fields';
import { exportFrameFromRoot, prepareWordPdfExport } from '../../../engine/export/export-pipeline';
import { parsePageRange } from '../../../engine/pdf-text-export/page-range';
import { runWithBusySignal } from '../../utils/busy.util';
import { baseName, downloadBlob } from '../../utils/download.util';
import { dataUrlToBlob, fieldPng } from '../../utils/field-image.util';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { ProtectionService } from '../protection/protection.service';
import { SecureFileService } from '../secure-file/secure-file.service';
import { VersionsService } from '../versions/versions.service';
import { AutosaveService } from '../autosave/autosave.service';
import { SoundService } from '../sound/sound.service';
import { Cue } from '../../enums/cue.enum';
import { PdfKind, PdfPages, PdfPaper } from '../../enums/pdf-export.enum';
import { PdfComments } from '../../../engine/pdf-text-export/pdf-text-export.enum';
import { PdfExportChoices } from './pdf-export-choices';
import { StorageKey } from '../../enums/storage-key.enum';
import { StorageService } from '../storage/storage.service';
import { WrapKind } from '../../../engine/objects.enum';
import { DocumentFormat } from '../../enums/document-format.enum';
import type { PdfExportProgress } from './pdf-export-progress.model';
import { EditorFeaturesService } from '../editor-features/editor-features.service';

const POINTS_TO_PX = 96 / 72;
/** Exported pages are paper: this is the print colour of white paper, not a theme colour. */
const WHITE_PAPER = '#ffffff';

/** The page copies on the chosen paper: white paper drops the page colour from the copies only. */
export function paperPages<T extends { el: HTMLElement }>(pages: T[], paper: PdfPaper): T[] {
  if (paper === PdfPaper.White) for (const p of pages) p.el.style.background = WHITE_PAPER;
  return pages;
}

/** Saving and exporting the open document. Each action is busy-locked so a double click runs it once. */
@Injectable()
export class FileActionsService {
  private readonly session = inject(EditorSessionService);
  private readonly features = inject(EditorFeaturesService, { optional: true });
  private readonly feedback = inject(FeedbackService);
  private readonly versions = inject(VersionsService);
  private readonly protection = inject(ProtectionService);
  private readonly secure = inject(SecureFileService);
  private readonly sound = inject(SoundService);
  private readonly autosave = inject(AutosaveService);
  private readonly storage = inject(StorageService);
  readonly saving = signal(false);
  readonly exporting = signal(false);
  /** Set while a PDF export runs: layout, paint, then write. */
  readonly pdfExportProgress = signal<PdfExportProgress | null>(null);
  /** The PDF export dialog waiting for its choices. */
  readonly pdfRequest = signal<PdfKind | null>(null);
  /** Remembered per person; white paper by default, whatever page colour the document has. */
  readonly pdfPaper = signal<PdfPaper>(
    this.storage.readText(StorageKey.PdfPaper) === PdfPaper.PageColor
      ? PdfPaper.PageColor
      : PdfPaper.White
  );
  /** Loads the PDF writer and saves its file; a spec replaces them with fakes. */
  loadPdfEngine: () => Promise<typeof import('../../../engine/pdf-export')> = () =>
    import('../../../engine/pdf-export');
  saveBlob: (blob: Blob, name: string) => void = downloadBlob;
  /** Pages to export such as "1-3, 5"; empty for all. Cleared whenever the export dialog opens. */
  readonly pdfRange = signal('');
  /** Bookmarks from the headings; on by default. */
  readonly pdfBookmarks = signal(true);
  /** Comments, tags, picture quality, watermark and passwords of the next export. */
  readonly pdfChoices = new PdfExportChoices();
  /** Text by default; pictures when asked for, for this export only. */
  readonly pdfPages = signal<PdfPages>(PdfPages.Text);

  /**
   * Downloads the document and keeps a version of it in this browser. A .docm stays a .docm with
   * its macros; an encrypted file asks whether to keep its password.
   */
  save(): Promise<void> {
    return runWithBusySignal(this.saving, async () => {
      const { doc, editor } = this.session;
      if (!doc || !editor) return;
      try {
        if (this.secure.encrypted && (await this.secure.askKeep(this.session.fileName())) === null)
          return;
        this.protection.beforeSave();
        const blob = await this.secure.seal(await doc.save());
        const name = `${baseName(this.session.fileName())}.${doc.macros ? 'docm' : 'docx'}`;
        this.session.fileName.set(name);
        downloadBlob(blob, name);
        this.session.savedChanges = editor.changes;
        this.session.dirty.set(false);
        this.session.savedAt.set(Date.now());
        this.feedback.success('WORD_EDITOR_MSG_SAVED');
        void this.autosave.clear();
        // Give the keyboard back before the version write, so an immediate Ctrl+Z reaches the document.
        this.session.focus();
        await this.storeVersion(blob, '', true);
      } catch (err) {
        this.feedback.fail(err, 'WORD_EDITOR_ERR_SAVE');
      }
      // Keys typed next belong to the document, not to the save button.
      this.session.focus();
    });
  }

  /**
   * Downloads the document as it is now, without marking it saved or keeping a version; the
   * embedding page still owns saving. A password-protected document stays protected.
   */
  downloadCopy(): Promise<void> {
    return runWithBusySignal(this.exporting, async () => {
      const { doc } = this.session;
      if (!doc) return;
      try {
        const blob = await this.secure.seal(await doc.save());
        downloadBlob(blob, `${baseName(this.session.fileName())}.${doc.macros ? 'docm' : 'docx'}`);
        this.sound.play(Cue.Success);
      } catch (err) {
        this.feedback.fail(err, 'WORD_EDITOR_ERR_SAVE');
      }
    });
  }

  /**
   * Downloads the pages as a PDF, laid out exactly as the editor shows them, with real text that can
   * be selected and searched (a page no bundled font can draw is a picture); the .docx stays the
   * document of record.
   */
  exportPdf(): Promise<void> {
    return this.writePdf(PdfKind.Standard);
  }

  /**
   * The same pages as an archival PDF (PDF/A-2b) with
   * bookmarks from the headings and the document's title, author and language.
   */
  exportPdfA(): Promise<void> {
    return this.writePdf(PdfKind.Archive);
  }

  /** Opens the PDF export choices (paper colour) before making the PDF. */
  requestPdf(kind: PdfKind): void {
    if (this.features && !this.features.exportPdf()) return;
    if (this.session.view) this.pdfRequest.set(kind);
  }

  setPdfPages(pages: PdfPages): void {
    this.pdfPages.set(pages);
  }

  setPdfPaper(paper: PdfPaper): void {
    this.pdfPaper.set(paper);
    this.storage.writeText(StorageKey.PdfPaper, paper);
  }

  /**
   * The pages as PDF bytes, made as `exportPdf` makes them but not downloaded; null when no
   * document is open. A failure is thrown for the caller to handle.
   */
  async pdfBytes(): Promise<Uint8Array | null> {
    return (await this.renderPdf(PdfKind.Standard))?.bytes ?? null;
  }

  private async renderPdf(kind: PdfKind) {
    const { view, editor } = this.session;
    if (!view || !editor) return null;
    const engine = await this.loadPdfEngine();
    const { documentToPdf, PdfRenderMode } = engine;
    const commentMode = this.pdfChoices.comments();
    const root = view.root;
    const frame = exportFrameFromRoot(root);
    const name = baseName(this.session.fileName());
    const meta = { title: editor.doc.title || name, author: this.session.author() ?? '' };
    const progress = (phase: PdfExportProgress['phase'], done: number, total: number) =>
      this.pdfExportProgress.set({ phase, done, total });
    try {
      const printed = await prepareWordPdfExport(view, (phase, done, total) =>
        progress(phase, done, total)
      );
      const keep = parsePageRange(this.pdfRange(), printed.layout.pages.length);
      if (!keep) return null;
      const layout =
        keep.length === printed.layout.pages.length
          ? printed.layout
          : { ...printed.layout, pages: keep.map(n => printed.layout.pages[n - 1]) };
      const copies =
        keep.length === printed.pages.length
          ? printed.pages
          : keep.map(n => printed.pages[n - 1]).filter(Boolean);
      const paper = this.pdfPaper();
      // The PDF's language, bookmarks and tags come from the document itself, not the interface.
      const { bytes, report } = await documentToPdf(
        {
          layout,
          doc: editor.doc,
          headingLevel: p => editor.headingLevel(p),
          pages: paperPages(copies, paper),
          frame,
        },
        meta,
        {
          archive: kind === PdfKind.Archive,
          outline: this.pdfBookmarks(),
          tagged: this.pdfChoices.tagged(),
          imageQuality: this.pdfChoices.quality(),
          watermark: this.pdfChoices.watermarkOptions(),
          comments: {
            mode: commentMode,
            items:
              commentMode === PdfComments.None
                ? []
                : engine.placeComments(
                    layout.pages,
                    editor.doc.comments,
                    id => editor.commentRange(id)?.para ?? null
                  ),
          },
          protect: kind === PdfKind.Archive ? null : this.pdfChoices.protection(),
          paper: paper === PdfPaper.PageColor ? editor.doc.pageColor : null,
          paperFill: paper === PdfPaper.PageColor ? editor.doc.pageFill : null,
          mode: this.pdfPages() === PdfPages.Pictures ? PdfRenderMode.Image : PdfRenderMode.Text,
          onProgress: (done, total) => progress('write', done, total),
        }
      );
      return { bytes, report, name };
    } finally {
      this.pdfExportProgress.set(null);
    }
  }

  private writePdf(kind: PdfKind): Promise<void> {
    return runWithBusySignal(this.exporting, async () => {
      if (!this.session.view) return;
      try {
        const made = await this.renderPdf(kind);
        if (!made) return;
        const { PdfRenderMode } = await this.loadPdfEngine();
        const { bytes, report, name } = made;
        this.saveBlob(
          new Blob([bytes as BlobPart], { type: 'application/pdf' }),
          `${name}${kind === PdfKind.Archive ? '.pdfa' : ''}.pdf`
        );
        this.sound.play(Cue.Success);
        if (report.mode === PdfRenderMode.Text && report.rasterPages.length)
          this.feedback.info('WORD_EDITOR_MSG_PDF_PICTURE_PAGES', {
            pages: report.rasterPages.join(', '),
          });
        else if (kind === PdfKind.Archive) this.feedback.info('WORD_EDITOR_MSG_PDFA_DONE');
      } catch (err) {
        this.feedback.fail(err, 'WORD_EDITOR_ERR_EXPORT_PDF');
      }
    });
  }

  /** Saves a plain .docx copy without the VBA project; the open document becomes that .docx. */
  async saveWithoutMacros(): Promise<void> {
    const doc = this.session.doc;
    if (!doc) return;
    await doc.removeMacros();
    this.session.macros.set(false);
    await this.save();
  }

  /** Keeps a version in this browser; a password-protected document is stored encrypted. */
  async storeVersion(blob: Blob, note: string, sealed = false): Promise<void> {
    try {
      await this.versions.save(
        this.session.fileName(),
        sealed ? blob : await this.secure.seal(blob),
        this.session.author(),
        note
      );
    } catch {
      // IndexedDB can be unavailable (private windows); saving the file itself still worked.
    }
  }

  /**
   * Downloads the document as ODT, EPUB, HTML or plain text. These formats reflow the text, so
   * they keep the content, styles, lists, tables and pictures but not the page layout.
   */
  exportAs(format: DocumentFormat): Promise<void> {
    return runWithBusySignal(this.exporting, async () => {
      const doc = this.session.doc;
      if (!doc) return;
      try {
        if (format === DocumentFormat.Template) {
          const { documentTemplate } = await import('../../../engine/export/template-write');
          const template = await documentTemplate(await doc.save());
          downloadBlob(template.blob, `${baseName(this.session.fileName())}.${template.extension}`);
          this.sound.play(Cue.Success);
          return;
        }
        const { documentFlow } = await import('../../../engine/export/flow');
        const flow = await documentFlow(doc, {
          pictures: format !== DocumentFormat.Text,
          rich: format === DocumentFormat.Doc,
          comments: format === DocumentFormat.Odt || format === DocumentFormat.Rtf,
        });
        let blob: Blob;
        if (format === DocumentFormat.Odt) blob = await (await import('../../../engine/export/odt-write')).documentOdt(flow);
        else if (format === DocumentFormat.Epub) blob = await (await import('../../../engine/export/epub-write')).documentEpub(flow);
        else if (format === DocumentFormat.Doc)
          blob = new Blob([(await import('../../../engine/doc/write-doc')).documentDoc(flow) as BlobPart], { type: 'application/msword' });
        else if (format === DocumentFormat.Rtf)
          blob = new Blob([(await import('../../../engine/export/rtf-write')).documentRtf(flow)], { type: 'application/rtf' });
        else {
          const html = await import('../../../engine/export/html-write');
          blob =
            format === DocumentFormat.Html
              ? new Blob([html.documentHtml(flow)], { type: 'text/html;charset=utf-8' })
              : new Blob(['\ufeff' + html.documentText(flow)], { type: 'text/plain;charset=utf-8' });
        }
        downloadBlob(blob, `${baseName(this.session.fileName())}.${format}`);
        this.sound.play(Cue.Success);
      } catch (err) {
        this.feedback.fail(err, 'WORD_EDITOR_ERR_EXPORT');
      }
    });
  }

  exportJson(): void {
    const { doc, view } = this.session;
    if (!doc || !view) return;
    const data = {
      document: this.session.fileName(),
      pages: this.session.pageCount(),
      signers: doc.signers,
      fields: doc.signatureFields,
    };
    downloadBlob(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      `${baseName(this.session.fileName())}.fields.json`
    );
    this.sound.play(Cue.Success);
  }

  /** A copy of the document with the filled values placed as pictures at their positions. */
  exportSigned(): Promise<void> {
    return runWithBusySignal(this.exporting, async () => {
      const { doc, editor, view } = this.session;
      if (!doc || !editor || !view) return;
      const changes = editor.changes;
      editor.recordChange();
      const { imageRun, withWrap } = await import('../../../engine/object-make');
      for (const f of doc.signatureFields.filter(isFilled)) {
        const png = await fieldPng(f);
        const para = view.firstParagraphOn(f.page);
        if (!para) continue;
        const blob = dataUrlToBlob(png);
        const { relId, src } = await doc.addImage(blob, `field-${f.id}.png`, null);
        const w = f.width * POINTS_TO_PX;
        const h = f.height * POINTS_TO_PX;
        const run = withWrap(
          imageRun(relId, f.label || f.type, w, h),
          WrapKind.Front,
          f.x * POINTS_TO_PX,
          f.y * POINTS_TO_PX
        );
        editor.burnImage(para, run, src, relId, w, h);
      }
      const blob = await doc.save();
      editor.undoSilently();
      // The burned pictures are undone again, so the document is as clean or dirty as it was.
      editor.changes = changes;
      this.session.dirty.set(changes !== this.session.savedChanges);
      await doc.save();
      downloadBlob(blob, `${baseName(this.session.fileName())}.signed.docx`);
      this.sound.play(Cue.Success);
    });
  }
}
