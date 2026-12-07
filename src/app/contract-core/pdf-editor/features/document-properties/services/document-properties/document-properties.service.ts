import { computed, inject, Injectable, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import type {
  DocumentProperties,
  DocumentPropertiesChange,
} from '@contract-core/pdf-library/interactive';
import { SignatureBreakAnswer } from '../../../../enums/editor-port-signature-break-answer.enum';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { editPdfPages, pageEditFailureKey } from '../../../../pdf-page-ops';
import {
  EMPTY_PROPERTIES_FORM,
  type LoadedProperties,
  type PropertiesForm,
} from '../../../../types/document-properties.types';
import { changedFields, factsOf, formOf } from '../../document-properties.util';
import { PROPERTIES_SAVED_KEY, SENSITIVE_REMOVED_KEY } from '../../../../constants/document-properties-2.constants';

/**
 * Reads the open document's properties and writes changes as one document replacement (one undo
 * step). A change is made on the very bytes the dialog read, the document on screen, so what the
 * dialog shows and what it writes cannot drift apart.
 */
@Injectable()
export class DocumentPropertiesService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly translate = inject(TranslateService);

  private readonly loaded = signal<LoadedProperties | null>(null);
  private source: Uint8Array | null = null;
  readonly form = signal<PropertiesForm>(EMPTY_PROPERTIES_FORM);
  readonly status = signal<TaskStatus>(TaskStatus.Idle);
  /** The translation key of why the last read or write failed. */
  readonly errorKey = signal<string | null>(null);
  /** Asking for a second click before identifying data is removed. */
  readonly confirmingRemoval = signal(false);
  readonly removedDone = signal(false);

  readonly properties = computed<DocumentProperties | null>(
    () => this.loaded()?.properties ?? null
  );
  readonly facts = computed(() => {
    const loaded = this.loaded();
    if (!loaded) return [];
    return factsOf(loaded.properties, loaded.bytes, this.host.lang(), (key, params) =>
      this.translate.instant(key, params)
    );
  });
  readonly changed = computed(() => {
    const properties = this.properties();
    return properties ? changedFields(this.form(), properties) : null;
  });
  readonly canEdit = computed(() => this.host.canEdit() && this.status() !== TaskStatus.Working);
  readonly canSave = computed(() => this.canEdit() && !!this.changed());
  /** What removing the sensitive properties would take out, for the warning. */
  readonly signed = computed(() => !!this.properties()?.signed);

  async load(): Promise<void> {
    this.errorKey.set(null);
    this.confirmingRemoval.set(false);
    this.removedDone.set(false);
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      const { PdfDocument } = await import('@contract-core/pdf-library');
      const { readDocumentProperties } =
        await import('@contract-core/pdf-library/interactive');
      const doc = await PdfDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
      const properties = readDocumentProperties(doc);
      this.source = bytes;
      this.loaded.set({ properties, bytes: bytes.length });
      this.form.set(formOf(properties));
    } catch {
      this.source = null;
      this.loaded.set(null);
      this.errorKey.set('PDF_EDITOR_PROPS_READ_FAILED');
    }
  }

  patch(change: Partial<PropertiesForm>): void {
    this.form.update(current => ({ ...current, ...change }));
    this.touched();
  }

  async save(): Promise<boolean> {
    const changed = this.changed();
    if (!changed || !this.canSave()) return false;
    return this.write(changed, PROPERTIES_SAVED_KEY);
  }

  /** The first call asks; the second removes. */
  async removeSensitive(): Promise<boolean> {
    if (!this.canEdit()) return false;
    if (!this.confirmingRemoval()) {
      this.confirmingRemoval.set(true);
      return false;
    }
    this.confirmingRemoval.set(false);
    const done = await this.write({ removeSensitive: true }, SENSITIVE_REMOVED_KEY);
    this.removedDone.set(done);
    return done;
  }

  cancelRemoval(): void {
    this.confirmingRemoval.set(false);
  }

  private touched(): void {
    this.removedDone.set(false);
    if (this.status() !== TaskStatus.Working) this.status.set(TaskStatus.Idle);
  }

  private async write(change: DocumentPropertiesChange, noticeKey: string): Promise<boolean> {
    const source = this.source;
    if (!source) return false;
    this.status.set(TaskStatus.Working);
    this.errorKey.set(null);
    try {
      if ((await this.host.confirmSignatureBreak()) === SignatureBreakAnswer.Cancelled) {
        this.status.set(TaskStatus.Idle);
        return false;
      }
      const { bytes } = await editPdfPages(source, { kind: 'metadata', change }, undefined, true);
      const done = await this.host.replaceDocument(bytes, noticeKey);
      this.status.set(done ? TaskStatus.Done : TaskStatus.Idle);
      if (done) await this.load();
      return done;
    } catch (error) {
      this.errorKey.set(pageEditFailureKey(error));
      this.status.set(TaskStatus.Failed);
      return false;
    }
  }
}
