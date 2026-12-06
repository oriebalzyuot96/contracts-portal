import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Permission } from '../../../core/data/data.enums';
import { Role } from '../../../core/data/data.types';
import { initials } from '../../../core/data/labels';
import { PortalStore } from '../../../core/data/portal-store.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { Language } from '../../../core/i18n/i18n.enums';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { UsersUiService } from '../users-ui.service';

interface RoleCard {
  role: Role;
  name: string;
  description: string;
  members: { id: string; name: string }[];
  permissions: { id: Permission; label: string; granted: boolean }[];
}

const MAX_AVATARS = 4;

/** Read-only overview of what each role can do and who holds it. */
@Component({
  selector: 'app-roles-grid',
  imports: [IconComponent, TranslatePipe],
  templateUrl: './roles-grid.component.html',
  styleUrl: './roles-grid.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RolesGridComponent {
  private readonly store = inject(PortalStore);
  private readonly i18n = inject(I18nService);
  private readonly ui = inject(UsersUiService);
  protected readonly initials = initials;
  protected readonly maxAvatars = MAX_AVATARS;

  protected readonly cards = computed<RoleCard[]>(() => {
    const ar = this.i18n.lang() === Language.Ar;
    return this.store.roles().map(role => ({
      role,
      name: ar ? role.nameAr : role.name,
      description: ar ? role.descriptionAr : role.description,
      members: this.store.usersWithRole(role.id).map(u => ({ id: u.id, name: u.name })),
      permissions: Object.values(Permission).map(p => ({
        id: p,
        label: this.i18n.t(`permission.${p}`),
        granted: role.permissions.includes(p),
      })),
    }));
  });

  protected viewUsers(role: Role): void {
    this.ui.showUsers({ role: role.id });
  }
}
