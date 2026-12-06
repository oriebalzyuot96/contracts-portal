import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { Router } from '@angular/router';
import { ThemeMode } from '../../core/appearance/appearance.enums';
import { ThemeService } from '../../core/appearance/theme.service';
import { initials } from '../../core/data/labels';
import { PortalStore } from '../../core/data/portal-store.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { Language } from '../../core/i18n/i18n.enums';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ConfirmService } from '../../shared/ui/confirm/confirm.service';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { MenuComponent } from '../../shared/ui/menu/menu.component';
import { MenuItem } from '../../shared/ui/menu/menu.types';
import { ToastService } from '../../shared/ui/toast/toast.service';

enum AccountAction {
  Appearance = 'appearance',
  Reset = 'reset',
}

@Component({
  selector: 'app-topbar',
  imports: [IconComponent, MenuComponent, TranslatePipe],
  templateUrl: './topbar.component.html',
  styleUrl: './topbar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TopbarComponent {
  readonly openMenu = output<void>();
  readonly openAppearance = output<void>();

  protected readonly theme = inject(ThemeService);
  protected readonly i18n = inject(I18nService);
  protected readonly store = inject(PortalStore);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  protected readonly dark = computed(() => this.theme.mode() === ThemeMode.Dark);
  protected readonly otherLanguage = computed(() => (this.i18n.lang() === Language.Ar ? 'English' : 'العربية'));
  protected readonly me = this.store.currentUser;
  protected readonly myInitials = computed(() => initials(this.me()?.name ?? ''));
  protected readonly myRole = computed(() => {
    const role = this.store.role(this.me()?.roleId ?? '');
    if (!role) return '';
    return this.i18n.lang() === Language.Ar ? role.nameAr : role.name;
  });
  protected readonly pending = computed(() => this.store.awaitingMe().length);

  protected readonly accountItems = computed<MenuItem<AccountAction>[]>(() => [
    { id: AccountAction.Appearance, label: this.i18n.t('appearance.title'), icon: 'a11y' },
    { id: AccountAction.Reset, label: this.i18n.t('shell.resetDemo'), icon: 'refresh', separatorBefore: true },
  ]);

  protected search(event: Event): void {
    event.preventDefault();
    const input = (event.target as HTMLFormElement).elements.namedItem('q') as HTMLInputElement | null;
    const q = input?.value.trim() ?? '';
    void this.router.navigate(['/contracts'], { queryParams: { q: q || null } });
  }

  protected openPending(): void {
    void this.router.navigate(['/contracts'], { queryParams: { tab: 'mine' } });
  }

  protected async onAccount(action: AccountAction): Promise<void> {
    if (action === AccountAction.Appearance) {
      this.openAppearance.emit();
      return;
    }
    const answer = await this.confirm.ask({
      heading: this.i18n.t('shell.resetDemo'),
      text: this.i18n.t('shell.resetDemoText'),
      confirmLabel: this.i18n.t('shell.resetDemoConfirm'),
      danger: true,
    });
    if (!answer.confirmed) return;
    this.store.resetDemo();
    this.toast.success(this.i18n.t('shell.resetDemoDone'));
  }
}
