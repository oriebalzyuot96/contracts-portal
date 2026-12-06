import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Permission, UserStatus } from '../../../core/data/data.enums';
import { User } from '../../../core/data/data.types';
import { initials, userTone } from '../../../core/data/labels';
import { PortalStore } from '../../../core/data/portal-store.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { AppDatePipe, RelativeTimePipe, TranslatePipe } from '../../../core/i18n/translate.pipe';
import { DialogComponent } from '../../../shared/ui/dialog/dialog.component';
import { DialogVariant } from '../../../shared/ui/dialog/dialog.enums';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { PillComponent } from '../../../shared/ui/pill/pill.component';
import { UsersUiService } from '../users-ui.service';
import { UserAction } from '../users.enums';

@Component({
  selector: 'app-user-view',
  imports: [DialogComponent, PillComponent, IconComponent, RouterLink, TranslatePipe, AppDatePipe, RelativeTimePipe],
  templateUrl: './user-view.component.html',
  styleUrl: './user-view.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserViewComponent {
  readonly user = input<User | null>(null);
  readonly closed = output<void>();

  private readonly store = inject(PortalStore);
  private readonly i18n = inject(I18nService);
  protected readonly ui = inject(UsersUiService);
  protected readonly drawer = DialogVariant.Drawer;
  protected readonly initials = initials;
  protected readonly Action = UserAction;
  protected readonly Status = UserStatus;

  /** The live record, so edits and status changes made while the drawer is open show up. */
  protected readonly current = computed(() => {
    const u = this.user();
    return u ? (this.store.user(u.id) ?? u) : null;
  });

  protected readonly permissions = computed(() => {
    const u = this.current();
    const role = u ? this.store.role(u.roleId) : undefined;
    return (role?.permissions ?? []).map((p: Permission) => this.i18n.t(`permission.${p}`));
  });

  protected readonly stats = computed(() => {
    const u = this.current();
    if (!u) return { created: 0, open: 0, awaiting: 0 };
    const contracts = this.store.contracts();
    return {
      created: contracts.filter(c => c.creatorId === u.id).length,
      open: contracts.filter(c => c.creatorId === u.id && this.store.isOpen(c)).length,
      awaiting: contracts.filter(c => c.recipients.some(r => r.email === u.email && this.store.isOpen(c))).length,
    };
  });

  protected tone(u: User) {
    return userTone(u.status);
  }
}
