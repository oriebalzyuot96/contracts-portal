import { computed, inject, Injectable, signal } from '@angular/core';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { copyFileName } from '../../../editor-port/file-delivery.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { DocumentLanguage } from '../../../../enums/export-options-document-language.enum';
import { ExportBlockReason } from '../../../../enums/export-options-export-block-reason.enum';
import { ExportOption } from '../../../../enums/export-options-export-option.enum';
import { exportWithLibrary, inspectForExport, PDF_EXPORT_LIBRARY_HOOKS, supportedExportOptions } from '../../export-library.adapter';
import { PDF_EXPORT_BACKGROUND_RUNNER } from '../../../../constants/export-options.constants';
import type { ExportInspection, ExportRequest, ExportResult } from '../../../../types/export-options.types';

const COPY_SUFFIX = 'export';

/**
 * The options applied to the file when it is saved or downloaded. An accessible (tagged) file is
 * the default whenever the library can produce one.
 */
@Injectable()
export class ExportOptionsService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly hooks = inject(PDF_EXPORT_LIBRARY_HOOKS);
  private readonly background = inject(PDF_EXPORT_BACKGROUND_RUNNER);

  readonly supported: readonly ExportOption[] = supportedExportOptions(this.hooks);
  readonly selected = signal<ReadonlySet<ExportOption>>(
    new Set(this.supported.filter(option => option === ExportOption.Accessible))
  );
  readonly language = signal<DocumentLanguage>(
    this.host.lang().startsWith('ar') ? DocumentLanguage.Arabic : DocumentLanguage.English
  );
  readonly title = signal(this.host.fileName());
  readonly status = signal<TaskStatus>(TaskStatus.Idle);
  readonly result = signal<ExportResult | null>(null);
  readonly inspection = signal<ExportInspection | null>(null);

  readonly blocked = computed<ExportBlockReason | null>(() => this.inspection()?.blocked ?? null);
  readonly accessibleOn = computed(() => this.selected().has(ExportOption.Accessible));
  /** An accessible file needs a title; nothing else can be wrong with the choices. */
  readonly titleMissing = computed(() => this.accessibleOn() && !this.title().trim());
  readonly canExport = computed(() => !this.titleMissing() && this.status() !== TaskStatus.Working);
  /** The file size before and after the last download, when a smaller file was asked for. */
  readonly sizeOutcome = computed<{ before: number; after: number } | null>(() => {
    const result = this.result();
    return result && this.selected().has(ExportOption.ReduceSize)
      ? { before: result.before, after: result.after }
      : null;
  });
  /**
   * The editor's own download, set by the editor. When set, Download here hands over to it, so
   * there is one download (which asks about the fields) and these choices apply to it.
   */
  handOff: (() => void) | null = null;

  isSupported(option: ExportOption): boolean {
    return this.supported.includes(option);
  }

  toggle(option: ExportOption, on: boolean): void {
    if (!this.isSupported(option)) return;
    this.selected.update(current => {
      const next = new Set(current);
      if (on) next.add(option);
      else next.delete(option);
      return next;
    });
    this.result.set(null);
  }

  /** Reads the open file's own title and language, and whether it may be rewritten. */
  async inspect(): Promise<void> {
    const bytes = await this.host.documentBytes();
    if (!bytes) return;
    try {
      const found = await inspectForExport(bytes);
      this.inspection.set(found);
      if (found.title.trim()) this.title.set(found.title.trim());
      if (found.language.toLowerCase().startsWith('ar')) this.language.set(DocumentLanguage.Arabic);
      else if (found.language) this.language.set(DocumentLanguage.English);
    } catch {
      this.inspection.set(null);
    }
  }

  private request(): ExportRequest {
    return {
      options: this.selected(),
      accessible: { language: this.language(), title: this.title() },
    };
  }

  /**
   * The bytes to hand over for `bytes`: rewritten with the chosen options, or untouched when no
   * option is on, the file is signed or protected, or the rewrite fails. A download never breaks
   * because an option could not be applied.
   */
  async process(bytes: Uint8Array): Promise<Uint8Array> {
    this.result.set(null);
    if (!this.selected().size || this.titleMissing()) return bytes;
    this.status.set(TaskStatus.Working);
    try {
      const inspection = await inspectForExport(bytes);
      this.inspection.set(inspection);
      if (inspection.blocked) {
        this.result.set({ bytes, before: bytes.length, after: bytes.length, applied: [] });
        this.status.set(TaskStatus.Done);
        return bytes;
      }
      const result = await exportWithLibrary(bytes, this.request(), this.hooks, this.background);
      this.result.set(result);
      this.status.set(TaskStatus.Done);
      return result.bytes;
    } catch {
      this.result.set(null);
      this.status.set(TaskStatus.Failed);
      return bytes;
    }
  }

  /**
   * For the editor's own download: the bytes it is about to hand over, with the chosen options
   * applied. Null stays null (nothing to download).
   */
  prepare(source: Promise<Uint8Array> | null): Promise<Uint8Array> | null {
    return source ? source.then(bytes => this.process(bytes)) : null;
  }

  /** Downloads the open document with the chosen options applied. */
  async download(): Promise<boolean> {
    if (!this.canExport()) return false;
    if (this.handOff) {
      this.handOff();
      return true;
    }
    const bytes = await this.host.documentBytes();
    if (!bytes) return false;
    const out = await this.process(bytes);
    if (this.status() === TaskStatus.Failed) return false;
    this.host.saveFile(out, copyFileName(this.host.fileName(), COPY_SUFFIX));
    return true;
  }
}
