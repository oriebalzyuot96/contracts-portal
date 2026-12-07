import { computed, inject, Injectable, signal } from '@angular/core';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { isRtlLanguage } from '../../../editor-port/event-loop.util';
import { copyFileName } from '../../../editor-port/file-delivery.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { FillableFailure } from '../../../../enums/fillable-export-fillable-failure.enum';
import { FILLABLE_FILE_SUFFIX } from '../../../../constants/fillable-export.constants';
import { FillableExportError } from '../../fillable-export.error';
import type {
  FillableBuildResult,
  FillablePlan,
  FillablePlanItem,
} from '../../../../types/fillable-export.types';
import { PDF_FILLABLE_LIBRARY } from '../../fillable-library.adapter';
import { PDF_FILLABLE_FIELD_SOURCE, PDF_FILLABLE_FONT } from '../../../../constants/fillable-export-2.constants';
import { fieldsToWrite, planFillableExport } from '../../fillable-plan';

const EMPTY_PLAN: FillablePlan = {
  items: [],
  written: 0,
  leftOut: 0,
  required: 0,
  readOnly: 0,
  byKind: [],
  flagged: [],
};

/**
 * Exports a copy of the document whose editor fields are real PDF form fields, so it can be
 * filled in any PDF reader. The open document is not changed.
 */
@Injectable()
export class FillableExportService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly library = inject(PDF_FILLABLE_LIBRARY);
  private readonly source = inject(PDF_FILLABLE_FIELD_SOURCE);
  private readonly loadFont = inject(PDF_FILLABLE_FONT);

  private readonly openState = signal(false);
  private readonly statusState = signal(TaskStatus.Idle);
  private readonly failureState = signal<FillableFailure | null>(null);
  private readonly failedFieldState = signal<FillablePlanItem | null>(null);
  private readonly resultState = signal<FillableBuildResult | null>(null);

  /** Both the library's form builder and the editor's fields are there. */
  readonly available = this.library !== null && this.source !== null;
  readonly isOpen = this.openState.asReadonly();
  readonly status = this.statusState.asReadonly();
  readonly failure = this.failureState.asReadonly();
  /** The field that could not be written, when one is to blame for the failure. */
  readonly failedField = this.failedFieldState.asReadonly();
  readonly result = this.resultState.asReadonly();

  readonly plan = computed<FillablePlan>(() => {
    if (!this.library || !this.source || !this.openState()) return EMPTY_PLAN;
    return planFillableExport(
      this.source.fields(),
      this.library,
      this.source,
      this.host.pagesCount()
    );
  });

  open(): void {
    if (!this.available) return;
    this.statusState.set(TaskStatus.Idle);
    this.failureState.set(null);
    this.failedFieldState.set(null);
    this.resultState.set(null);
    this.openState.set(true);
  }

  close(): void {
    this.openState.set(false);
  }

  async export(): Promise<boolean> {
    const plan = this.plan();
    if (!this.library || !this.source || !plan.written) return false;
    if (this.statusState() === TaskStatus.Working) return false;
    this.statusState.set(TaskStatus.Working);
    this.failureState.set(null);
    this.failedFieldState.set(null);
    this.resultState.set(null);
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new FillableExportError(FillableFailure.NoDocument);
      const result = await this.library.build(bytes, fieldsToWrite(this.source.fields(), plan), {
        loadFont: this.loadFont,
        rtl: isRtlLanguage(this.host.lang()),
      });
      this.host.saveFile(result.bytes, copyFileName(this.host.fileName(), FILLABLE_FILE_SUFFIX));
      this.resultState.set(result);
      this.statusState.set(TaskStatus.Done);
      return true;
    } catch (error) {
      const known = error instanceof FillableExportError ? error : null;
      this.failureState.set(known?.failure ?? FillableFailure.Failed);
      this.failedFieldState.set(plan.items.find(item => item.id === known?.fieldId) ?? null);
      this.statusState.set(TaskStatus.Failed);
      return false;
    }
  }
}
