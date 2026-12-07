import { computed, Injectable, signal } from '@angular/core';
import {
  ContractType,
  DocumentKind,
  OwnerCategory,
  RecipientKind,
  RecipientRole,
  RecipientState,
  ReminderMethod,
  SigningOrder,
  SignMethod,
} from '../../../core/data/data.enums';
import { Contract, ContractDraft } from '../../../core/data/data.types';
import type { FieldInterfaceNew } from '../../../contract-core/pdf-shared/models/field.model';
import {
  EMAIL_PATTERN,
  NATIONAL_ID_PATTERN,
  SAUDI_MOBILE_PATTERN,
  UNIFIED_NUMBER_PATTERN,
} from '../../../shared/validation';
import { ContractFormModel, FieldErrors, FORM_STEPS, FormStep, RecipientForm } from './contract-form.types';

const today = (): string => new Date().toISOString().slice(0, 10);
const plusDays = (days: number): string => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
let seq = 0;
export const newRecipientId = (): string => `r-${Date.now().toString(36)}-${++seq}`;

function defaults(departmentId: string | null): ContractFormModel {
  return {
    fileName: '',
    type: null,
    category: OwnerCategory.Single,
    departmentId,
    startDate: today(),
    expiryDate: plusDays(365),
    notes: '',
    documents: [],
    recipients: [],
    signingOrder: SigningOrder.Sequential,
    signMethod: SignMethod.Nafath,
    expiryReminder: { enabled: true, method: ReminderMethod.Email, daysBefore: 30, repeatEveryDays: 7 },
    approvalReminder: { enabled: true, method: ReminderMethod.InApp, afterHours: 48 },
    promissoryEnabled: false,
    promissoryAmount: '',
    promissoryDueDate: plusDays(365),
  };
}

/** Wizard state shared by the form and its step components; provided per form instance. */
@Injectable()
export class ContractFormState {
  readonly model = signal<ContractFormModel>(defaults(null));
  readonly step = signal<FormStep>(FormStep.Basics);
  readonly attempted = signal<ReadonlySet<FormStep>>(new Set());
  readonly visited = signal<ReadonlySet<FormStep>>(new Set([FormStep.Basics]));
  readonly dirty = signal(false);
  /** The picked files, kept in memory only: the demo store saves document details, not their bytes. */
  readonly files = signal<ReadonlyMap<string, File>>(new Map());
  /** Fields placed in the PDF editor, per document id. */
  readonly pdfFields = signal<Readonly<Record<string, FieldInterfaceNew[]>>>({});
  /** Documents whose Word copy was changed in the editor. */
  readonly wordEdited = signal<ReadonlySet<string>>(new Set());

  readonly basicsErrors = computed<FieldErrors>(() => {
    const m = this.model();
    const e: FieldErrors = {};
    if (!m.fileName.trim()) e['fileName'] = 'validation.required';
    else if (m.fileName.trim().length < 3) e['fileName'] = 'validation.min3';
    if (!m.type) e['type'] = 'validation.required';
    if (!m.departmentId) e['departmentId'] = 'validation.required';
    if (!m.startDate) e['startDate'] = 'validation.required';
    if (!m.expiryDate) e['expiryDate'] = 'validation.required';
    else if (m.startDate && m.expiryDate <= m.startDate) e['expiryDate'] = 'validation.expiryAfterStart';
    return e;
  });

  readonly documentsErrors = computed<FieldErrors>(() =>
    this.model().documents.length ? {} : { documents: 'validation.documents' },
  );

  readonly recipientErrors = computed<Record<string, FieldErrors>>(() => {
    const out: Record<string, FieldErrors> = {};
    const emails = new Map<string, number>();
    for (const r of this.model().recipients) {
      const key = r.email.trim().toLowerCase();
      if (key) emails.set(key, (emails.get(key) ?? 0) + 1);
    }
    for (const r of this.model().recipients) {
      const e: FieldErrors = {};
      if (!r.name.trim()) e['name'] = 'validation.required';
      const idPattern = r.kind === RecipientKind.Entity ? UNIFIED_NUMBER_PATTERN : NATIONAL_ID_PATTERN;
      if (!r.idNumber.trim()) e['idNumber'] = 'validation.required';
      else if (!idPattern.test(r.idNumber.trim())) e['idNumber'] = r.kind === RecipientKind.Entity ? 'validation.unified' : 'validation.nationalId';
      if (!r.email.trim()) e['email'] = 'validation.required';
      else if (!EMAIL_PATTERN.test(r.email.trim())) e['email'] = 'validation.email';
      else if ((emails.get(r.email.trim().toLowerCase()) ?? 0) > 1) e['email'] = 'validation.emailDuplicate';
      if (!r.mobile.trim()) e['mobile'] = 'validation.required';
      else if (!SAUDI_MOBILE_PATTERN.test(r.mobile.trim())) e['mobile'] = 'validation.mobile';
      if (Object.keys(e).length) out[r.id] = e;
    }
    return out;
  });

  readonly recipientsErrors = computed<FieldErrors>(() => {
    const signers = this.model().recipients.filter(r => r.role === RecipientRole.Signer);
    if (!signers.length) return { recipients: 'validation.signer' };
    return Object.keys(this.recipientErrors()).length ? { recipients: 'validation.fixRecipients' } : {};
  });

  readonly settingsErrors = computed<FieldErrors>(() => {
    const m = this.model();
    const e: FieldErrors = {};
    if (m.promissoryEnabled) {
      const amount = Number(m.promissoryAmount);
      if (!m.promissoryAmount.trim()) e['promissoryAmount'] = 'validation.required';
      else if (!Number.isFinite(amount) || amount <= 0) e['promissoryAmount'] = 'validation.amount';
      if (!m.promissoryDueDate) e['promissoryDueDate'] = 'validation.required';
    }
    return e;
  });

  readonly stepValid = computed<Record<FormStep, boolean>>(() => ({
    [FormStep.Basics]: !Object.keys(this.basicsErrors()).length,
    [FormStep.Documents]: !Object.keys(this.documentsErrors()).length,
    [FormStep.Recipients]: !Object.keys(this.recipientsErrors()).length,
    [FormStep.Fields]: true,
    [FormStep.Settings]: !Object.keys(this.settingsErrors()).length,
    [FormStep.Review]: true,
  }));

  readonly allValid = computed(() => FORM_STEPS.every(s => this.stepValid()[s]));
  readonly index = computed(() => FORM_STEPS.indexOf(this.step()));

  reset(departmentId: string | null): void {
    this.model.set(defaults(departmentId));
    this.step.set(FormStep.Basics);
    this.attempted.set(new Set());
    this.visited.set(new Set([FormStep.Basics]));
    this.dirty.set(false);
    this.clearEditorWork();
  }

  load(c: Contract): void {
    this.model.set({
      fileName: c.fileName,
      type: c.type,
      category: c.category,
      departmentId: c.departmentId,
      startDate: c.startDate,
      expiryDate: c.expiryDate,
      notes: c.notes,
      documents: c.documents.map(d => ({ ...d })),
      recipients: c.recipients.map(r => ({ id: r.id, kind: r.kind, role: r.role, name: r.name, idNumber: r.idNumber, email: r.email, mobile: r.mobile })),
      signingOrder: c.signingOrder,
      signMethod: c.signMethod,
      expiryReminder: { ...c.expiryReminder },
      approvalReminder: { ...c.approvalReminder },
      promissoryEnabled: c.promissoryNote.enabled,
      promissoryAmount: c.promissoryNote.enabled ? String(c.promissoryNote.amount) : '',
      promissoryDueDate: c.promissoryNote.dueDate,
    });
    this.visited.set(new Set(FORM_STEPS));
    this.step.set(FormStep.Basics);
    this.attempted.set(new Set());
    this.dirty.set(false);
    this.clearEditorWork();
  }

  addFile(id: string, file: File): void {
    this.files.update(m => new Map(m).set(id, file));
  }

  removeFile(id: string): void {
    this.files.update(m => {
      const next = new Map(m);
      next.delete(id);
      return next;
    });
    this.pdfFields.update(({ [id]: _, ...rest }) => rest);
  }

  setPdfFields(id: string, fields: FieldInterfaceNew[]): void {
    this.pdfFields.update(all => ({ ...all, [id]: fields }));
    this.dirty.set(true);
  }

  markWordEdited(id: string): void {
    this.wordEdited.update(s => new Set([...s, id]));
    this.dirty.set(true);
  }

  private clearEditorWork(): void {
    this.files.set(new Map());
    this.pdfFields.set({});
    this.wordEdited.set(new Set());
  }

  patch(partial: Partial<ContractFormModel>): void {
    this.model.update(m => ({ ...m, ...partial }));
    this.dirty.set(true);
  }

  patchRecipient(id: string, partial: Partial<RecipientForm>): void {
    this.patch({ recipients: this.model().recipients.map(r => (r.id === id ? { ...r, ...partial } : r)) });
  }

  showErrors(step: FormStep): boolean {
    return this.attempted().has(step);
  }

  markAttempted(step: FormStep): void {
    this.attempted.update(s => new Set([...s, step]));
  }

  goTo(step: FormStep): void {
    this.step.set(step);
    this.visited.update(s => new Set([...s, step]));
  }

  toDraft(creatorId: string): ContractDraft {
    const m = this.model();
    const entities = m.recipients.filter(r => r.kind === RecipientKind.Entity && r.role === RecipientRole.Signer).length;
    return {
      fileName: m.fileName.trim(),
      type: m.type ?? ContractType.Services,
      category: entities > 1 ? OwnerCategory.Multi : m.category,
      creatorId,
      departmentId: m.departmentId ?? '',
      startDate: m.startDate,
      expiryDate: m.expiryDate,
      notes: m.notes.trim(),
      signMethod: m.signMethod,
      signingOrder: m.signingOrder,
      recipients: m.recipients.map(r => ({ ...r, name: r.name.trim(), email: r.email.trim(), state: RecipientState.Waiting })),
      documents: m.documents.map((d, i) => ({ ...d, kind: i === 0 ? DocumentKind.Main : DocumentKind.Attachment })),
      expiryReminder: { ...m.expiryReminder },
      approvalReminder: { ...m.approvalReminder },
      promissoryNote: {
        enabled: m.promissoryEnabled,
        amount: m.promissoryEnabled ? Number(m.promissoryAmount) : 0,
        dueDate: m.promissoryDueDate,
      },
    };
  }
}
