import { afterNextRender, computed, Directive, effect, inject, input, output, signal, untracked } from '@angular/core';
import { EditorMode } from './core/enums/editor-mode.enum';
import { WordCollaboration, WordDocumentSource, WordEditorLoadError } from './core/models/embed.models';
import { WordEditorFeatures } from './core/models/editor-features.models';
import { EditorSessionService } from './core/services/editor-session/editor-session.service';
import { FeedbackService } from './core/services/feedback/feedback.service';
import { ProtectionService } from './core/services/protection/protection.service';
import { SecureFileService } from './core/services/secure-file/secure-file.service';
import { blobBase64, isEmptySource, sourceBytes } from './core/utils/embed-source.util';
import { DEFAULT_PLACEHOLDER_SYNTAX, PlaceholderSyntax } from './engine/placeholders';
import { Recipient } from './engine/recipients';
import { RecipientsService } from './core/services/recipients/recipients.service';
import type { TemplateIssue } from './engine/template-check';
import { AutosaveService } from './core/services/autosave/autosave.service';
import { ContractToolsService } from './core/services/contract-tools/contract-tools.service';
import { EditorFeaturesService } from './core/services/editor-features/editor-features.service';
import { FileActionsService } from './core/services/file-actions/file-actions.service';

/** The file name used when the embedding page gives none. */
const DEFAULT_NAME = 'document.docx';

/**
 * The editor's public API for pages that embed it. A document goes in through `document`; the dirty
 * state, the page count once open, and open failures come out as outputs; `save()`, `saveBlob()`,
 * `getText()` and `pageCount()` are called on the instance (template ref or viewChild).
 *
 * The shell component extends this class, so the API lives in one file and the shell only
 * provides `load` and `setMode`.
 */
@Directive()
export abstract class WordContractEditorApi {
  private readonly apiSession = inject(EditorSessionService);
  private readonly apiFeedback = inject(FeedbackService);
  private readonly apiProtection = inject(ProtectionService);
  private readonly apiSecure = inject(SecureFileService);
  private readonly apiRecipients = inject(RecipientsService);
  private readonly apiTools = inject(ContractToolsService);
  private readonly apiAutosave = inject(AutosaveService);
  private readonly apiFeatures = inject(EditorFeaturesService);
  private readonly apiFiles = inject(FileActionsService);

  /** The document to open: base64, a data: URL, bytes or a Blob. Each new value opens it again. */
  readonly document = input<WordDocumentSource | null>(null);
  /** The name shown for the document, and the one its saved versions are kept under. */
  readonly fileName = input(DEFAULT_NAME);
  /** Opens in view mode and hides the mode switcher, so the document cannot change. */
  readonly readonly = input(false);
  /** The working mode to open in (edit when not given); `readonly` wins over it. */
  readonly mode = input<EditorMode | null>(null);
  /** Hosted by a page that owns the file: the open, new, sample and download-save actions are hidden. */
  readonly embedded = input(false);
  /**
   * Optional parts of the editor, merged over the defaults (download, theme switch and accessibility
   * on; header, modes, users, restrict editing, signature fields, theme colours and sounds off).
   */
  readonly features = input<Partial<WordEditorFeatures>>({});
  /**
   * The marks placeholders are written with (`{ start: '{{', end: '}}' }`, for one). The fields panel
   * lists, highlights and inserts placeholders with them; the default slash-star marks when not given or incomplete.
   */
  readonly placeholderMarks = input<PlaceholderSyntax | null>(null);
  /**
   * The people who fill the signature fields (`{ id, name, color? }`), from the host's form. When
   * given, every field belongs to one of them and the editor's own recipient list is not editable.
   */
  readonly recipients = input<readonly Recipient[]>([]);
  /** Placeholder keys the template may use; the template check flags any other. Empty accepts any key. */
  readonly knownPlaceholders = input<readonly string[]>([]);
  /**
   * What autosaved copies are kept under, with the person's name: a template id, for one. The file
   * name when not given.
   */
  readonly documentKey = input('');
  /** Edit together with everyone in the same room, paragraph by paragraph; null to edit alone. */
  readonly collaboration = input<WordCollaboration | null>(null);

  /** The document differs from the last open or save (true), or matches it again (false). */
  readonly changed = output<boolean>();
  /** A document passed in `document` is open; the value is its page count. */
  readonly loaded = output<number>();
  /** Ctrl+S was pressed in an embedded editor, which does not save by itself: the host saves. */
  readonly saveRequested = output<void>();
  /** A document passed in `document` could not be opened. */
  readonly error = output<WordEditorLoadError>();

  /** A file is being opened; the open buttons wait. */
  protected readonly opening = signal(false);
  /** The mode a passed document opens in. */
  protected readonly startMode = computed(() => (this.readonly() ? EditorMode.View : (this.mode() ?? EditorMode.Edit)));
  private readonly rendered = signal(false);
  /** Opens run one after another; a request replaced by a newer one is skipped. */
  private queue: Promise<unknown> = Promise.resolve();
  private request = 0;

  protected abstract load(data: Uint8Array, name: string, mode?: EditorMode): Promise<void>;
  protected abstract setMode(mode: EditorMode, quiet?: boolean): void;

  constructor() {
    // The engine draws into the shell's surface, which exists after the first render.
    afterNextRender(() => this.rendered.set(true));
    effect(() => {
      const src = this.document();
      if (!this.rendered() || isEmptySource(src)) return;
      untracked(() => void this.open(src, this.fileName()));
    });
    effect(() => this.apiSession.locked.set(this.readonly()));
    effect(() => {
      const mode = this.startMode();
      untracked(() => {
        if (this.apiSession.ready() && !this.opening()) this.setMode(this.apiProtection.startMode(mode), true);
      });
    });
    effect(() => {
      const marks = this.placeholderMarks();
      const syntax = marks?.start?.trim() && marks?.end?.trim() ? { start: marks.start.trim(), end: marks.end.trim() } : DEFAULT_PLACEHOLDER_SYNTAX;
      untracked(() => this.apiSession.setPlaceholderSyntax(syntax));
    });
    effect(() => {
      const list = this.recipients() ?? [];
      untracked(() => this.apiRecipients.recipients.set(list));
    });
    effect(() => {
      const keys = this.knownPlaceholders();
      untracked(() => this.apiTools.knownKeys.set(keys));
    });
    let dirty = false;
    effect(() => {
      const now = this.apiSession.dirty();
      if (now === dirty) return;
      dirty = now;
      untracked(() => this.changed.emit(now));
    });
  }

  /** Opens a document now (the `document` input does this by itself). Resolves true once it is open. */
  open(src: WordDocumentSource, name = this.fileName()): Promise<boolean> {
    const id = ++this.request;
    const run = this.queue.then(() => (id === this.request ? this.openNow(src, name || DEFAULT_NAME) : false));
    this.queue = run;
    return run;
  }

  /** The open document as a .docx Blob. The editor counts it as saved from here on. */
  async saveBlob(): Promise<Blob> {
    const { doc, editor } = this.apiSession;
    if (!doc || !editor) throw new Error('No document is open');
    this.apiProtection.beforeSave();
    const blob = await this.apiSecure.seal(await doc.save());
    this.apiSession.savedChanges = editor.changes;
    this.apiSession.dirty.set(false);
    void this.apiAutosave.clear();
    if (this.apiFeatures.versions()) void this.apiFiles.storeVersion(blob, '', true);
    return blob;
  }

  /**
   * The template check: placeholder marks, unknown keys, broken cross-references, clause numbering,
   * empty headings, missing signature fields and unused defined terms, errors first. Call it before
   * saving and refuse the save while any issue has severity 'error', if the page wants that.
   */
  checkTemplate(): TemplateIssue[] {
    return this.apiTools.check();
  }

  /** The open document as plain base64 of a .docx (no data: URL prefix). */
  async save(): Promise<string> {
    return blobBase64(await this.saveBlob());
  }

  /** The document's text, one paragraph per line (table cells included), or '' when nothing is open. */
  async getText(): Promise<string> {
    const doc = this.apiSession.doc;
    if (!doc) return '';
    const { paragraphText, walkParagraphs } = await import('./engine/model');
    return [...walkParagraphs(doc.body)].map(paragraphText).join('\n');
  }

  /** Pages in the open document's current layout; 0 when nothing is open. */
  pageCount(): number {
    return this.apiSession.ready() ? this.apiSession.pageCount() : 0;
  }

  /** The document has changes that `save()` has not returned yet. */
  isDirty(): boolean {
    return this.apiSession.dirty();
  }

  private async openNow(src: WordDocumentSource, name: string): Promise<boolean> {
    const s = this.apiSession;
    const before = s.doc;
    let cause: unknown = null;
    this.opening.set(true);
    try {
      await this.load(await sourceBytes(src), name, this.startMode());
    } catch (err) {
      // Only reading the input can throw here; the shell reports its own failures.
      cause = err;
      this.apiFeedback.fail(err, 'WORD_EDITOR_ERR_OPEN');
    } finally {
      this.opening.set(false);
    }
    const message = this.apiFeedback.error();
    if (s.doc && s.doc !== before && !message) {
      this.loaded.emit(s.pageCount());
      return true;
    }
    this.error.emit({ message: message || 'cancelled', cause });
    return false;
  }
}
