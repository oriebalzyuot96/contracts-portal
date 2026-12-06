import { ChangeDetectionStrategy, Component, computed, effect, inject, model, signal } from '@angular/core';
import { UserStatus } from '../../../core/data/data.enums';
import { User } from '../../../core/data/data.types';
import { initials, userTone } from '../../../core/data/labels';
import { PortalStore } from '../../../core/data/portal-store.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { RelativeTimePipe, TranslatePipe } from '../../../core/i18n/translate.pipe';
import { EmptyStateComponent } from '../../../shared/ui/empty-state/empty-state.component';
import { FilterMenuComponent } from '../../../shared/ui/filter-menu/filter-menu.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { MenuComponent } from '../../../shared/ui/menu/menu.component';
import { PagerComponent } from '../../../shared/ui/pager/pager.component';
import { PillComponent } from '../../../shared/ui/pill/pill.component';
import { SelectOption } from '../../../shared/ui/select/select.types';
import { UsersUiService } from '../users-ui.service';
import { UserAction } from '../users.enums';

@Component({
  selector: 'app-users-list',
  imports: [FilterMenuComponent, MenuComponent, PillComponent, PagerComponent, EmptyStateComponent, IconComponent, TranslatePipe, RelativeTimePipe],
  templateUrl: './users-list.component.html',
  styleUrl: './users-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsersListComponent {
  readonly roles = model<string[]>([]);
  readonly departments = model<string[]>([]);
  readonly statuses = model<UserStatus[]>([]);

  private readonly store = inject(PortalStore);
  private readonly i18n = inject(I18nService);
  protected readonly ui = inject(UsersUiService);
  protected readonly query = signal('');
  protected readonly page = signal(1);
  protected readonly pageSize = signal(10);
  protected readonly initials = initials;
  protected readonly View = UserAction.View;
  protected readonly Inactive = UserStatus.Inactive;

  protected readonly roleOptions = computed<SelectOption<string>[]>(() =>
    this.store.roles().map(r => ({ value: r.id, label: this.ui.roleName(r.id) })),
  );
  protected readonly departmentOptions = computed<SelectOption<string>[]>(() =>
    this.store.departments().map(d => ({ value: d.id, label: d.name, hint: d.code })),
  );
  protected readonly statusOptions = computed<SelectOption<UserStatus>[]>(() =>
    Object.values(UserStatus).map(s => ({ value: s, label: this.ui.statusLabel(s) })),
  );

  protected readonly filtered = computed(() => {
    this.i18n.lang();
    const q = this.query().trim().toLowerCase();
    const roles = this.roles();
    const deps = this.departments();
    const statuses = this.statuses();
    return this.store
      .users()
      .filter(u => !roles.length || roles.includes(u.roleId))
      .filter(u => !deps.length || deps.includes(u.departmentId))
      .filter(u => !statuses.length || statuses.includes(u.status))
      .filter(u => !q || [u.name, u.email, u.mobile, this.ui.departmentName(u.departmentId)].some(v => v.toLowerCase().includes(q)));
  });

  protected readonly visible = computed(() => {
    const start = (this.page() - 1) * this.pageSize();
    return this.filtered().slice(start, start + this.pageSize());
  });

  protected readonly activeFilterCount = computed(
    () => (this.query().trim() ? 1 : 0) + this.roles().length + this.departments().length + this.statuses().length,
  );

  constructor() {
    effect(() => {
      this.filtered();
      this.page.set(1);
    });
  }

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected clearFilters(): void {
    this.query.set('');
    this.roles.set([]);
    this.departments.set([]);
    this.statuses.set([]);
  }

  protected tone(u: User) {
    return userTone(u.status);
  }
}
