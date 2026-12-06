import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Tone } from '../../../core/data/data.enums';
import { Department } from '../../../core/data/data.types';
import { PortalStore } from '../../../core/data/portal-store.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { EmptyStateComponent } from '../../../shared/ui/empty-state/empty-state.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { MenuComponent } from '../../../shared/ui/menu/menu.component';
import { PillComponent } from '../../../shared/ui/pill/pill.component';
import { UsersUiService } from '../users-ui.service';

@Component({
  selector: 'app-departments-list',
  imports: [MenuComponent, PillComponent, EmptyStateComponent, IconComponent, TranslatePipe],
  templateUrl: './departments-list.component.html',
  styleUrl: './departments-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DepartmentsListComponent {
  private readonly store = inject(PortalStore);
  protected readonly ui = inject(UsersUiService);
  protected readonly query = signal('');

  protected readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.store
      .departments()
      .filter(d => !q || d.name.toLowerCase().includes(q) || d.code.toLowerCase().includes(q))
      .map(d => ({ department: d, members: this.store.usersIn(d.id) }));
  });

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected tone(d: Department): Tone {
    return d.active ? Tone.Success : Tone.Neutral;
  }

  protected viewUsers(d: Department): void {
    this.ui.showUsers({ dep: d.id });
  }
}
