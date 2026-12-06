import { computed, effect, Injectable, signal } from '@angular/core';
import { AppearanceStorageKey } from '../appearance/appearance.enums';
import { safeStorage } from '../appearance/safe-storage';
import {
  ContractStatus,
  HistoryAction,
  RecipientRole,
  RecipientState,
  UserStatus,
} from './data.enums';
import {
  Contract,
  ContractDraft,
  Department,
  DepartmentDraft,
  HistoryEntry,
  PortalData,
  Role,
  User,
  UserDraft,
} from './data.types';
import { createSeed, CURRENT_USER_ID } from './seed';

const OPEN_STATUSES: readonly ContractStatus[] = [
  ContractStatus.Pending,
  ContractStatus.PartiallySigned,
  ContractStatus.NoResponse,
];

/**
 * The demo's back end: every list and every change lives here, kept in localStorage so a refresh
 * keeps what the visitor did. "Reset demo data" restores the seed.
 */
@Injectable({ providedIn: 'root' })
export class PortalStore {
  private readonly data = signal<PortalData>(this.load());

  readonly contracts = computed(() => this.data().contracts);
  readonly users = computed(() => this.data().users);
  readonly roles = computed(() => this.data().roles);
  readonly departments = computed(() => this.data().departments);
  readonly currentUser = computed(() => this.users().find(u => u.id === CURRENT_USER_ID) ?? this.users()[0]);

  readonly awaitingMe = computed(() =>
    this.contracts().filter(c => this.isAwaiting(c, this.currentUser())),
  );

  constructor() {
    effect(() => safeStorage.write(AppearanceStorageKey.Data, JSON.stringify(this.data())));
  }

  resetDemo(): void {
    this.data.set(createSeed());
  }

  // ---------- lookups ----------
  contract(id: string): Contract | undefined {
    return this.contracts().find(c => c.id === id);
  }

  user(id: string): User | undefined {
    return this.users().find(u => u.id === id);
  }

  role(id: string): Role | undefined {
    return this.roles().find(r => r.id === id);
  }

  department(id: string): Department | undefined {
    return this.departments().find(d => d.id === id);
  }

  isOpen(c: Contract): boolean {
    return OPEN_STATUSES.includes(c.status);
  }

  isAwaiting(c: Contract, user: User | undefined): boolean {
    if (!user || !this.isOpen(c)) return false;
    return c.recipients.some(r => r.state === RecipientState.Current && r.email === user.email);
  }

  // ---------- contracts ----------
  saveDraft(draft: ContractDraft, id?: string): Contract {
    const existing = id ? this.contract(id) : undefined;
    const now = new Date().toISOString();
    const actor = this.currentUser()?.name ?? '';
    const contract: Contract = existing
      ? { ...existing, ...draft, updatedAt: now, history: [this.entry(actor, HistoryAction.Edited), ...existing.history] }
      : {
          ...draft,
          id: this.newId('c'),
          reference: `CN${Date.now().toString().slice(-10)}`,
          createdAt: now,
          updatedAt: now,
          status: ContractStatus.Draft,
          history: [this.entry(actor, HistoryAction.Created)],
        };
    this.upsertContract(contract);
    return contract;
  }

  send(id: string): void {
    this.patchContract(id, c => {
      const recipients = c.recipients.map(r => ({ ...r, state: RecipientState.Waiting, actedAt: undefined }));
      const first = recipients.find(r => r.role !== RecipientRole.Copy);
      if (first) first.state = RecipientState.Current;
      const actor = this.currentUser()?.name ?? '';
      const resubmitted = c.status === ContractStatus.Rejected;
      return {
        ...c,
        recipients,
        status: ContractStatus.Pending,
        reason: undefined,
        history: [this.entry(actor, resubmitted ? HistoryAction.Resubmitted : HistoryAction.Sent), ...c.history],
      };
    });
  }

  cancel(id: string, reason: string): void {
    this.patchContract(id, c => ({
      ...c,
      status: ContractStatus.Cancelled,
      reason,
      history: [this.entry(this.currentUser()?.name ?? '', HistoryAction.Cancelled, reason), ...c.history],
    }));
  }

  /** Acts for whoever is current: approve or sign moves the contract on; reject stops it. */
  act(id: string, approve: boolean, note?: string): void {
    this.patchContract(id, c => {
      const recipients = c.recipients.map(r => ({ ...r }));
      const current = recipients.find(r => r.state === RecipientState.Current);
      if (!current) return c;
      current.actedAt = new Date().toISOString();
      if (!approve) {
        current.state = RecipientState.Rejected;
        current.note = note;
        return {
          ...c,
          recipients,
          status: ContractStatus.Rejected,
          reason: note,
          history: [this.entry(current.name, HistoryAction.Rejected, note), ...c.history],
        };
      }
      current.state = RecipientState.Done;
      const action = current.role === RecipientRole.Approver ? HistoryAction.Approved : HistoryAction.Signed;
      const next = recipients.find(r => r.state === RecipientState.Waiting && r.role !== RecipientRole.Copy);
      if (next) next.state = RecipientState.Current;
      else recipients.filter(r => r.role === RecipientRole.Copy).forEach(r => (r.state = RecipientState.Done));
      const signedAny = recipients.some(r => r.role === RecipientRole.Signer && r.state === RecipientState.Done);
      let status = ContractStatus.Pending;
      if (!next) status = ContractStatus.Active;
      else if (signedAny) status = ContractStatus.PartiallySigned;
      return { ...c, recipients, status, history: [this.entry(current.name, action), ...c.history] };
    });
  }

  remind(id: string): void {
    this.log(id, HistoryAction.Reminded);
  }

  resendLink(id: string): void {
    this.log(id, HistoryAction.LinkResent);
  }

  sendCopy(id: string, emails: readonly string[]): void {
    this.log(id, HistoryAction.CopySent, emails.join(', '));
  }

  close(id: string): void {
    this.patchContract(id, c => ({
      ...c,
      status: ContractStatus.Closed,
      history: [this.entry(this.currentUser()?.name ?? '', HistoryAction.Closed), ...c.history],
    }));
  }

  duplicate(id: string): Contract | undefined {
    const source = this.contract(id);
    if (!source) return undefined;
    const { id: _id, reference: _ref, createdAt: _c, updatedAt: _u, history: _h, status: _s, reason: _r, ...draft } = source;
    return this.saveDraft({
      ...draft,
      fileName: `${source.fileName} (copy)`,
      recipients: draft.recipients.map(r => ({ ...r, id: this.newId('p'), state: RecipientState.Waiting, actedAt: undefined })),
    });
  }

  deleteContract(id: string): void {
    this.data.update(d => ({ ...d, contracts: d.contracts.filter(c => c.id !== id) }));
  }

  // ---------- users ----------
  saveUser(draft: UserDraft, id?: string): User {
    const existing = id ? this.user(id) : undefined;
    const user: User = existing
      ? { ...existing, ...draft }
      : { ...draft, id: this.newId('u'), status: UserStatus.Invited, createdAt: new Date().toISOString() };
    this.data.update(d => ({
      ...d,
      users: existing ? d.users.map(u => (u.id === user.id ? user : u)) : [user, ...d.users],
    }));
    return user;
  }

  setUserStatus(id: string, status: UserStatus): void {
    this.data.update(d => ({ ...d, users: d.users.map(u => (u.id === id ? { ...u, status } : u)) }));
  }

  deleteUser(id: string): void {
    this.data.update(d => ({ ...d, users: d.users.filter(u => u.id !== id) }));
  }

  emailTaken(email: string, exceptId?: string): boolean {
    const e = email.trim().toLowerCase();
    return this.users().some(u => u.email.toLowerCase() === e && u.id !== exceptId);
  }

  // ---------- departments ----------
  saveDepartment(draft: DepartmentDraft, id?: string): Department {
    const existing = id ? this.department(id) : undefined;
    const dep: Department = existing ? { ...existing, ...draft } : { ...draft, id: this.newId('d'), active: true };
    this.data.update(d => ({
      ...d,
      departments: existing ? d.departments.map(x => (x.id === dep.id ? dep : x)) : [...d.departments, dep],
    }));
    return dep;
  }

  setDepartmentActive(id: string, active: boolean): void {
    this.data.update(d => ({ ...d, departments: d.departments.map(x => (x.id === id ? { ...x, active } : x)) }));
  }

  deleteDepartment(id: string): void {
    this.data.update(d => ({ ...d, departments: d.departments.filter(x => x.id !== id) }));
  }

  usersIn(departmentId: string): number {
    return this.users().filter(u => u.departmentId === departmentId).length;
  }

  usersWithRole(roleId: string): User[] {
    return this.users().filter(u => u.roleId === roleId);
  }

  codeTaken(code: string, exceptId?: string): boolean {
    const c = code.trim().toLowerCase();
    return this.departments().some(d => d.code.toLowerCase() === c && d.id !== exceptId);
  }

  // ---------- helpers ----------
  private log(id: string, action: HistoryAction, note?: string): void {
    this.patchContract(id, c => ({
      ...c,
      history: [this.entry(this.currentUser()?.name ?? '', action, note), ...c.history],
    }));
  }

  private patchContract(id: string, fn: (c: Contract) => Contract): void {
    this.data.update(d => ({
      ...d,
      contracts: d.contracts.map(c => (c.id === id ? { ...fn(c), updatedAt: new Date().toISOString() } : c)),
    }));
  }

  private upsertContract(contract: Contract): void {
    this.data.update(d => {
      const exists = d.contracts.some(c => c.id === contract.id);
      return {
        ...d,
        contracts: exists ? d.contracts.map(c => (c.id === contract.id ? contract : c)) : [contract, ...d.contracts],
      };
    });
  }

  private entry(actor: string, action: HistoryAction, note?: string): HistoryEntry {
    return { id: this.newId('h'), at: new Date().toISOString(), actor, action, note };
  }

  private newId(prefix: string): string {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  private load(): PortalData {
    try {
      const raw = safeStorage.read(AppearanceStorageKey.Data);
      if (raw) {
        const parsed = JSON.parse(raw) as PortalData;
        if (Array.isArray(parsed.contracts) && Array.isArray(parsed.users)) return parsed;
      }
    } catch {
      // Corrupt saved data: start again from the seed.
    }
    return createSeed();
  }
}
