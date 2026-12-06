import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { EmptyStateComponent } from '../../shared/ui/empty-state/empty-state.component';
import { IconComponent } from '../../shared/ui/icon/icon.component';

@Component({
  selector: 'app-not-found',
  imports: [EmptyStateComponent, IconComponent, RouterLink, TranslatePipe],
  template: `
    <div class="page">
      <app-empty-state icon="search" [heading]="'notFound.title' | t" [text]="'notFound.text' | t">
        <a class="btn btn--primary" routerLink="/contracts"><app-icon name="contract" [size]="18" />{{ 'notFound.back' | t }}</a>
      </app-empty-state>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFoundComponent {}
