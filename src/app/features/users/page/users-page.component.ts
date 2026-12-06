import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { UserStatus } from '../../../core/data/data.enums';
import { PortalStore } from '../../../core/data/portal-store.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { TabsComponent } from '../../../shared/ui/tabs/tabs.component';
import { TabItem } from '../../../shared/ui/tabs/tabs.types';
import { DepartmentFormComponent } from '../department-form/department-form.component';
import { DepartmentsListComponent } from '../departments-list/departments-list.component';
import { ResetPasswordComponent } from '../reset-password/reset-password.component';
import { RolesGridComponent } from '../roles-grid/roles-grid.component';
import { UserFormComponent } from '../user-form/user-form.component';
import { UserViewComponent } from '../user-view/user-view.component';
import { UsersListComponent } from '../users-list/users-list.component';
import { UsersUiService } from '../users-ui.service';
import { UsersTab } from '../users.enums';

const TABS = Object.values(UsersTab);

@Component({
  selector: 'app-users-page',
  imports: [
    TabsComponent,
    IconComponent,
    TranslatePipe,
    UsersListComponent,
    RolesGridComponent,
    DepartmentsListComponent,
    UserFormComponent,
    UserViewComponent,
    ResetPasswordComponent,
    DepartmentFormComponent,
  ],
  providers: [UsersUiService],
  templateUrl: './users-page.component.html',
  styleUrl: './users-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsersPageComponent {
  private readonly store = inject(PortalStore);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  protected readonly ui = inject(UsersUiService);
  protected readonly Tab = UsersTab;

  protected readonly tab = signal<UsersTab>(UsersTab.Users);
  protected readonly roleFilter = signal<string[]>([]);
  protected readonly departmentFilter = signal<string[]>([]);
  protected readonly statusFilter = signal<UserStatus[]>([]);

  protected readonly tabs = computed<TabItem<UsersTab>[]>(() => [
    { id: UsersTab.Users, label: this.i18n.t('users.tab.users'), icon: 'users', count: this.store.users().length },
    { id: UsersTab.Roles, label: this.i18n.t('users.tab.roles'), icon: 'shield', count: this.store.roles().length },
    { id: UsersTab.Departments, label: this.i18n.t('users.tab.departments'), icon: 'building', count: this.store.departments().length },
  ]);

  protected readonly summary = computed(() => {
    const users = this.store.users();
    return {
      active: users.filter(u => u.status === UserStatus.Active).length,
      invited: users.filter(u => u.status === UserStatus.Invited).length,
      inactive: users.filter(u => u.status === UserStatus.Inactive).length,
    };
  });

  constructor() {
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe(params => {
        const tab = params.get('tab') as UsersTab | null;
        this.tab.set(tab && TABS.includes(tab) ? tab : UsersTab.Users);
        const role = params.get('role');
        const dep = params.get('dep');
        const status = params.get('status') as UserStatus | null;
        if (role !== null) this.roleFilter.set([role]);
        if (dep !== null) this.departmentFilter.set([dep]);
        if (status !== null && Object.values(UserStatus).includes(status)) this.statusFilter.set([status]);
        if (role !== null || dep !== null || status !== null) {
          void this.router.navigate([], { queryParams: { role: null, dep: null, status: null }, queryParamsHandling: 'merge', replaceUrl: true });
        }
      });
  }

  protected setTab(tab: UsersTab): void {
    this.tab.set(tab);
    void this.router.navigate([], { queryParams: { tab: this.ui.tabParam(tab) }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected showStatus(status: UserStatus): void {
    this.statusFilter.set(this.statusFilter().length === 1 && this.statusFilter()[0] === status ? [] : [status]);
    this.setTab(UsersTab.Users);
  }

  protected isOnlyStatus(status: UserStatus): boolean {
    const s = this.statusFilter();
    return this.tab() === UsersTab.Users && s.length === 1 && s[0] === status;
  }

  protected readonly Status = UserStatus;
}
