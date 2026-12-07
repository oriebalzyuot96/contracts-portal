import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { checkUpload, UPLOAD_RULES } from 'src/app/shared/utils/upload-check.util';
import type { DetectedField } from '../../../../models/detected-field.model';
import { ONE_PER_PAGE } from '../../../../constants/detect.constants';
import { FeaturePanel } from '../../../../enums/editor-port-feature-panel.enum';
import { yieldToUi } from '../../../editor-port/event-loop.util';
import { FeaturePanelsService } from '../../../editor-port/feature-panels.service';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { PAGE_EDITOR } from '../../../../constants/image-tools-2.constants';
import { FormImportStage } from '../../../../enums/form-import-stage.enum';
import { appFieldType, planImport } from '../../form-import-map.util';
import { importRows } from '../../form-import-rows.util';
import { readFormWidgets, readOtherFormWidgets, removeFormFields } from '../../form-import-read.util';
import { fitWidgets } from '../../form-import-fit.util';
import { FormImportSource } from '../../../../enums/form-import-source.enum';
import { FormImportFileError } from '../../../../enums/form-import-file-error.enum';
import type {
  AcroWidget,
  FormFieldScan,
  FormImportOutcome,
  FormImportPort,
  RefusedField,
} from '../../../../types/form-import.types';
import { FormImportMemoryService } from '../form-import-memory/form-import-memory.service';

/**
 * A PDF that already has form fields: once it is shown, the person is asked whether to turn them
 * into the editor's own fields. Each becomes a field of the matching kind where the old one was
 * (or the nearest free spot), added one by one through the screen's add flow, so it goes to the
 * selected recipient under the screen's rules and settles into one undo step. The file's own
 * fields can then be taken out of it, so they do not show under the new ones or stay fillable.
 */
@Injectable()
export class FormImportService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly panels = inject(FeaturePanelsService);
  private readonly editPages = inject(PAGE_EDITOR);
  private readonly memory = inject(FormImportMemoryService);
  private port: FormImportPort | null = null;
  private checkedRevision = -1;
  private key = '';
  private run = 0;

  readonly widgets = signal<readonly AcroWidget[]>([]);
  /** The file has a signed signature, so its own form stays as it is. */
  readonly signed = signal(false);
  readonly removeOriginals = signal(true);
  readonly stage = signal<FormImportStage>(FormImportStage.Idle);
  readonly progress = signal<{ readonly done: number; readonly total: number } | null>(null);
  readonly outcome = signal<FormImportOutcome | null>(null);
  readonly source = signal<FormImportSource>(FormImportSource.ThisFile);
  /** The other PDF picked for its fields. */
  readonly fileName = signal('');
  readonly fileError = signal<FormImportFileError | null>(null);

  /** Rows the person unticked, by their id. */
  readonly unticked = signal<ReadonlySet<number>>(new Set());

  /** How many editor fields the file's fields make. */
  readonly count = computed(() => this.widgets().filter(widget => !!appFieldType(widget)).length);
  /** The file's fields as the dialog lists them, with why the screen would refuse one. */
  readonly rows = computed(() =>
    importRows(
      this.widgets(),
      this.port?.refusal,
      this.source() === FormImportSource.OtherFile ? this.host.pagesCount() : null
    )
  );
  readonly addable = computed(() => this.rows().filter(row => !row.skip));
  /** The rows that will be added: every addable one the person left ticked. */
  readonly chosen = computed(() => this.addable().filter(row => !this.unticked().has(row.id)));
  readonly busy = computed(() => this.stage() === FormImportStage.Adding);

  constructor() {
    effect(() => {
      const revision = this.host.documentRevision();
      const editable = this.host.canEdit();
      untracked(() => {
        if (editable) void this.inspect(revision);
      });
    });
  }

  /**
   * The editor's side of the import; nothing is offered until it is connected. It may be called
   * from the editor's constructor: the port is first used once the document is shown.
   */
  connect(port: FormImportPort): void {
    this.port = port;
    this.checkedRevision = -1;
  }

  /**
   * Reads the shown document's form once per document shown, and asks only when the document
   * itself has drawn form fields. An offer still showing for the document shown before goes away
   * when this one has none.
   */
  async inspect(revision: number): Promise<void> {
    const port = this.port;
    if (!port?.enabled() || revision === this.checkedRevision || this.busy()) return;
    if (this.source() === FormImportSource.OtherFile && this.stage() !== FormImportStage.Idle) return;
    this.checkedRevision = revision;
    const run = ++this.run;
    const askedFromMenu = this.isReadingOwnForm();
    const scan = await this.scanShown(port);
    if (run !== this.run) return;
    if (!scan?.widgets.some(widget => !!appFieldType(widget))) {
      if (askedFromMenu) this.stage.set(FormImportStage.Empty);
      else this.withdrawOffer();
      return;
    }
    if (this.memory.has(scan.key) && !askedFromMenu) return;
    this.offer(scan);
  }

  private async scanShown(port: FormImportPort): Promise<FormFieldScan | null> {
    if (!(await port.mayHaveForm().catch(() => false))) return null;
    const bytes = await this.host.documentBytes();
    return bytes ? readFormWidgets(bytes).catch(() => null) : null;
  }

  private isReadingOwnForm(): boolean {
    return this.source() === FormImportSource.ThisFile && this.stage() === FormImportStage.Reading;
  }

  private withdrawOffer(): void {
    if (this.source() !== FormImportSource.ThisFile || this.stage() !== FormImportStage.Offered) return;
    this.release();
    if (this.panels.open() === FeaturePanel.FormImport) this.panels.close();
  }

  /**
   * Opened from the menu: reads the shown document's form again, whether or not it was offered or
   * answered before, and lists its fields, or says the file has none.
   */
  async open(): Promise<void> {
    const port = this.port;
    if (!port?.enabled() || this.busy()) return;
    this.panels.show(FeaturePanel.FormImport);
    const offered = this.stage() === FormImportStage.Offered;
    if (offered && this.source() === FormImportSource.ThisFile) return;
    const run = this.startReading(FormImportSource.ThisFile);
    const bytes = await this.host.documentBytes();
    const scan = bytes ? await readFormWidgets(bytes).catch(() => null) : null;
    if (run !== this.run) return;
    if (scan?.widgets.some(widget => !!appFieldType(widget))) this.offer(scan);
    else this.stage.set(FormImportStage.Empty);
  }

  /** Opened from the menu to bring another PDF's form fields onto this one: asks for the file. */
  pickFile(): void {
    if (!this.port?.enabled() || this.busy()) return;
    this.startReading(FormImportSource.OtherFile);
    this.fileName.set('');
    this.stage.set(FormImportStage.Pick);
    this.panels.show(FeaturePanel.FormImport);
  }

  /**
   * Reads the picked PDF only for its form fields (it never replaces the document and is never
   * sent anywhere). Its fields land at the same place relative to their page, scaled to this
   * document's page sizes; those on pages this document does not have are listed, not added.
   */
  async readFile(file: File): Promise<void> {
    if (!this.port?.enabled() || this.busy()) return;
    const run = this.startReading(FormImportSource.OtherFile);
    this.fileName.set(file.name);
    if (await checkUpload(file, UPLOAD_RULES.pdf)) {
      if (run !== this.run) return;
      this.fileError.set(FormImportFileError.Invalid);
      this.stage.set(FormImportStage.Unreadable);
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const read = await readOtherFormWidgets(bytes);
    if (run !== this.run) return;
    if (read.error) {
      this.fileError.set(read.error);
      this.stage.set(FormImportStage.Unreadable);
      return;
    }
    const scan = read.scan;
    if (!scan?.widgets.some(widget => !!appFieldType(widget))) {
      this.stage.set(FormImportStage.Empty);
      return;
    }
    const widgets = fitWidgets(
      scan.widgets,
      page => scan.pageSizes[page] ?? null,
      this.host.pagesCount(),
      page => this.host.pageSize(page)
    );
    this.offer({ ...scan, widgets, signed: false });
    this.removeOriginals.set(false);
  }

  private startReading(source: FormImportSource): number {
    this.source.set(source);
    this.widgets.set([]);
    this.outcome.set(null);
    this.fileError.set(null);
    this.stage.set(FormImportStage.Reading);
    return ++this.run;
  }

  private offer(scan: FormFieldScan): void {
    this.key = scan.key;
    this.widgets.set(scan.widgets);
    this.unticked.set(new Set());
    this.signed.set(scan.signed);
    this.removeOriginals.set(!scan.signed);
    this.outcome.set(null);
    this.stage.set(FormImportStage.Offered);
  }

  /** Ticks or unticks one row. */
  tick(id: number, on: boolean): void {
    const next = new Set(this.unticked());
    if (on) next.delete(id);
    else next.add(id);
    this.unticked.set(next);
  }

  /** Ticks every addable row, or none. */
  tickAll(on: boolean): void {
    this.unticked.set(on ? new Set() : new Set(this.addable().map(row => row.id)));
  }

  /** "Not now": the question is not asked again for this document in this session. */
  decline(): void {
    if (this.key && this.source() === FormImportSource.ThisFile) this.memory.remember(this.key);
    this.release();
  }

  /** Forgets the offer (the dialog closed). */
  release(): void {
    if (this.busy()) return;
    this.run++;
    this.widgets.set([]);
    this.stage.set(FormImportStage.Idle);
    this.progress.set(null);
  }

  /**
   * Adds the fields through the screen, one at a time, skipping the kinds its rules refuse once
   * they are refused, then takes the file's own fields out of it when the person chose so (a
   * separate page step, which the editor can also take back).
   */
  async add(): Promise<FormImportOutcome | null> {
    const port = this.port;
    const ids = new Set(this.chosen().map(row => row.id));
    if (!port || this.stage() !== FormImportStage.Offered || !ids.size) return null;
    const run = ++this.run;
    const ownForm = this.source() === FormImportSource.ThisFile;
    if (ownForm) this.memory.remember(this.key);
    const widgets = this.widgets().filter((_, id) => ids.has(id));
    const found = planImport(widgets, port.placed(), page => this.host.pageSize(page));
    this.stage.set(FormImportStage.Adding);
    this.progress.set({ done: 0, total: found.length });
    let added = 0;
    const refusedFields: RefusedField[] = [];
    const refused = new Set<string>();
    const isRefused = (item: DetectedField): boolean =>
      refused.has(item.type) ||
      (ONE_PER_PAGE.has(item.type) && refused.has(`${item.type}@${item.page}`));
    try {
      for (const [index, item] of found.entries()) {
        let placed = 0;
        if (!isRefused(item)) {
          const result = await port.create([item]);
          placed = result ? result.added : 1;
          result?.refusedTypes.forEach(type => refused.add(type));
          result?.refusedOnPage?.forEach(({ type, page }) => refused.add(`${type}@${page}`));
        }
        added += placed;
        if (!placed) refusedFields.push({ label: item.label, type: item.type });
        this.progress.set({ done: index + 1, total: found.length });
        await yieldToUi();
      }
    } catch {
      this.stage.set(FormImportStage.Failed);
      this.progress.set(null);
      return null;
    }
    const removed =
      ownForm && this.removeOriginals() && !this.signed() ? await this.removeFromFile() : false;
    const outcome: FormImportOutcome = {
      added,
      refused: found.length - added,
      refusedFields,
      removed,
    };
    if (run === this.run) {
      this.outcome.set(outcome);
      this.progress.set(null);
      this.stage.set(FormImportStage.Done);
    }
    return outcome;
  }

  private async removeFromFile(): Promise<boolean> {
    const bytes = await this.host.documentBytes();
    const cleaned = bytes ? await removeFormFields(bytes).catch(() => null) : null;
    if (!cleaned) return false;
    return this.editPages({
      kind: 'replace',
      bytes: cleaned,
      label: 'PDF_EDITOR_FORM_IMPORT_REMOVED',
    });
  }
}
