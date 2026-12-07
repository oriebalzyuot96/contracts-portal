import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RotateScope } from '../../../../enums/rotate-scope.enum';

/** Which pages a cleanup applies to: the page shown, every page, or a typed range. */
@Component({
  selector: 'dc-pdf-page-scope',
  imports: [TranslatePipe],
  templateUrl: './page-scope.component.html',
  styleUrl: './page-scope.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageScopeComponent {
  /** Prefix of the ids and test ids inside. */
  readonly name = input.required<string>();
  readonly scope = input.required<RotateScope>();
  readonly range = input.required<string>();
  readonly pageCount = input.required<number>();
  /** The translation key of what is wrong with the range, shown once `showError` is set. */
  readonly error = input<string | null>(null);
  readonly showError = input(false);
  readonly scopeChange = output<RotateScope>();
  readonly rangeChange = output<string>();

  protected readonly Scope = RotateScope;
  protected readonly scopes: readonly { value: RotateScope; key: string }[] = [
    { value: RotateScope.Current, key: 'PDF_EDITOR_ROTATE_SCOPE_CURRENT' },
    { value: RotateScope.All, key: 'PDF_EDITOR_ROTATE_SCOPE_ALL' },
    { value: RotateScope.Pages, key: 'PDF_EDITOR_ROTATE_SCOPE_PAGES' },
  ];
  protected readonly rangeError = computed(() =>
    this.scope() === RotateScope.Pages && this.showError() ? this.error() : null
  );

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
