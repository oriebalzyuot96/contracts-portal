import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { PortalStore } from '../../core/data/portal-store.service';
import { TranslationKey } from '../../core/i18n/en';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { IconName } from '../../shared/ui/icon/icon.types';

interface NavLink {
  path: string;
  label: TranslationKey;
  icon: IconName;
  badge?: number;
}

@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive, IconComponent, TranslatePipe],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarComponent {
  readonly collapsed = input(false);
  readonly toggleCollapse = output<void>();
  readonly closeMobile = output<void>();

  private readonly store = inject(PortalStore);

  protected readonly links = computed<NavLink[]>(() => [
    { path: '/contracts', label: 'nav.contracts', icon: 'contract', badge: this.store.awaitingMe().length },
    { path: '/users', label: 'nav.users', icon: 'users' },
  ]);
}
