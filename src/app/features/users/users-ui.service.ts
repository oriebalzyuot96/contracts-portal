import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { UserStatus } from '../../core/data/data.enums';
import { Department, User } from '../../core/data/data.types';
import { PortalStore } from '../../core/data/portal-store.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { Language } from '../../core/i18n/i18n.enums';
import { ConfirmService } from '../../shared/ui/confirm/confirm.service';
import { MenuItem } from '../../shared/ui/menu/menu.types';
import { ToastService } from '../../shared/ui/toast/toast.service';
import { DepartmentAction, UserAction, UsersTab } from './users.enums';

interface UserFormState {
  open: boolean;
  user: User | null;
}

interface DepartmentFormState {
  open: boolean;
  department: Department | null;
}

/** Which user dialogs are open, and what each row action does. Provided by the users page. */
@Injectable()
export class UsersUiService {
  private readonly store = inject(PortalStore);
  private readonly i18n = inject(I18nService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly userForm = signal<UserFormState>({ open: false, user: null });
  readonly viewing = signal<User | null>(null);
  readonly resetting = signal<User | null>(null);
  readonly departmentForm = signal<DepartmentFormState>({ open: false, department: null });

  isSelf(user: User): boolean {
    return user.id === this.store.currentUser()?.id;
  }

  roleName(roleId: string): string {
    const role = this.store.role(roleId);
    if (!role) return '—';
    return this.i18n.lang() === Language.Ar ? role.nameAr : role.name;
  }

  departmentName(departmentId: string): string {
    return this.store.department(departmentId)?.name ?? '—';
  }

  statusLabel(status: UserStatus): string {
    return this.i18n.t(`userStatus.${status}`);
  }

  addUser(): void {
    this.userForm.set({ open: true, user: null });
  }

  addDepartment(): void {
    this.departmentForm.set({ open: true, department: null });
  }

  userMenu(user: User): MenuItem<UserAction>[] {
    const t = this.i18n.t.bind(this.i18n);
    const self = this.isSelf(user);
    const items: MenuItem<UserAction>[] = [
      { id: UserAction.View, label: t('users.action.view'), icon: 'eye' },
      { id: UserAction.Edit, label: t('users.action.edit'), icon: 'edit' },
    ];
    if (user.status === UserStatus.Active) items.push({ id: UserAction.Reset, label: t('users.action.reset'), icon: 'lock' });
    if (user.status === UserStatus.Invited) items.push({ id: UserAction.Resend, label: t('users.action.resend'), icon: 'mail' });
    if (user.status === UserStatus.Inactive) items.push({ id: UserAction.Activate, label: t('users.action.activate'), icon: 'check' });
    if (user.status !== UserStatus.Inactive) {
      items.push({ id: UserAction.Deactivate, label: t('users.action.deactivate'), icon: 'minus', disabled: self });
    }
    items.push({ id: UserAction.Delete, label: t('users.action.delete'), icon: 'trash', danger: true, disabled: self, separatorBefore: true });
    return items;
  }

  async runUser(user: User, action: UserAction): Promise<void> {
    const t = this.i18n.t.bind(this.i18n);
    switch (action) {
      case UserAction.View:
        this.viewing.set(user);
        return;
      case UserAction.Edit:
        this.viewing.set(null);
        this.userForm.set({ open: true, user });
        return;
      case UserAction.Reset:
        this.resetting.set(user);
        return;
      case UserAction.Resend:
        this.toast.success(t('users.resent', { email: user.email }));
        return;
      case UserAction.Activate:
        this.store.setUserStatus(user.id, UserStatus.Active);
        this.toast.success(t('users.activated', { name: user.name }));
        return;
      case UserAction.Deactivate: {
        const answer = await this.confirm.ask({
          heading: t('users.confirmDeactivateTitle', { name: user.name }),
          text: t('users.confirmDeactivateText'),
          confirmLabel: t('users.action.deactivate'),
        });
        if (!answer.confirmed) return;
        this.store.setUserStatus(user.id, UserStatus.Inactive);
        this.toast.info(t('users.deactivated', { name: user.name }));
        return;
      }
      case UserAction.Delete: {
        const answer = await this.confirm.ask({
          heading: t('users.confirmDeleteTitle', { name: user.name }),
          text: t('users.confirmDeleteText'),
          confirmLabel: t('users.action.delete'),
          danger: true,
        });
        if (!answer.confirmed) return;
        this.viewing.set(null);
        this.store.deleteUser(user.id);
        this.toast.success(t('users.deleted', { name: user.name }));
        return;
      }
    }
  }

  departmentMenu(department: Department): MenuItem<DepartmentAction>[] {
    const t = this.i18n.t.bind(this.i18n);
    const members = this.store.usersIn(department.id);
    return [
      { id: DepartmentAction.Edit, label: t('departments.action.edit'), icon: 'edit' },
      { id: DepartmentAction.ViewUsers, label: t('departments.action.viewUsers'), icon: 'users', disabled: !members },
      department.active
        ? { id: DepartmentAction.Deactivate, label: t('departments.action.deactivate'), icon: 'minus' }
        : { id: DepartmentAction.Activate, label: t('departments.action.activate'), icon: 'check' },
      {
        id: DepartmentAction.Delete,
        label: members ? t('departments.action.deleteBlocked') : t('departments.action.delete'),
        icon: 'trash',
        danger: true,
        disabled: members > 0,
        separatorBefore: true,
      },
    ];
  }

  async runDepartment(department: Department, action: DepartmentAction): Promise<void> {
    const t = this.i18n.t.bind(this.i18n);
    switch (action) {
      case DepartmentAction.Edit:
        this.departmentForm.set({ open: true, department });
        return;
      case DepartmentAction.ViewUsers:
        this.showUsers({ dep: department.id });
        return;
      case DepartmentAction.Activate:
        this.store.setDepartmentActive(department.id, true);
        this.toast.success(t('departments.activated', { name: department.name }));
        return;
      case DepartmentAction.Deactivate: {
        const answer = await this.confirm.ask({
          heading: t('departments.confirmDeactivateTitle', { name: department.name }),
          text: t('departments.confirmDeactivateText'),
          confirmLabel: t('departments.action.deactivate'),
        });
        if (!answer.confirmed) return;
        this.store.setDepartmentActive(department.id, false);
        this.toast.info(t('departments.deactivated', { name: department.name }));
        return;
      }
      case DepartmentAction.Delete: {
        if (this.store.usersIn(department.id)) return;
        const answer = await this.confirm.ask({
          heading: t('departments.confirmDeleteTitle', { name: department.name }),
          text: t('departments.confirmDeleteText'),
          confirmLabel: t('departments.action.delete'),
          danger: true,
        });
        if (!answer.confirmed) return;
        this.store.deleteDepartment(department.id);
        this.toast.success(t('departments.deleted', { name: department.name }));
        return;
      }
    }
  }

  showUsers(filter: { role?: string; dep?: string }): void {
    void this.router.navigate([], {
      queryParams: { tab: null, role: filter.role ?? null, dep: filter.dep ?? null, status: null },
      queryParamsHandling: 'merge',
    });
  }

  tabParam(tab: UsersTab): string | null {
    return tab === UsersTab.Users ? null : tab;
  }
}
