import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { RotateDirection } from '../../enums/rotate-direction.enum';
import { RotateScope } from '../../enums/rotate-scope.enum';
import { rotateEditFor } from '../../pdf-page-rotate';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import type { RotateOption } from '../../types/pdf-rotate-panel.types';

/**
 * Turns pages a quarter left or right, or upside down: the shown page, every page, or a typed
 * range. The rotation is one page edit, so it is one step to undo.
 */
@Component({
  selector: 'dc-pdf-rotate-panel',
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './pdf-rotate-panel.component.html',
  styleUrl: './pdf-rotate-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfRotatePanelComponent {
  private readonly context = inject(PdfEditorContext);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  /** The page shown now (0-based). */
  readonly page = input.required<number>();
  readonly pageCount = input.required<number>();
  readonly closed = output<void>();

  protected readonly open = this.context.rotatePanel;
  protected readonly Scope = RotateScope;
  protected readonly directions: readonly RotateOption<RotateDirection>[] = [
    { value: RotateDirection.Left, labelKey: 'PDF_EDITOR_ROTATE_LEFT_90', icon: 'rotate_left' },
    { value: RotateDirection.Right, labelKey: 'PDF_EDITOR_ROTATE_RIGHT_90', icon: 'rotate_right' },
    { value: RotateDirection.Half, labelKey: 'PDF_EDITOR_ROTATE_180', icon: 'sync' },
  ];
  protected readonly scopes: readonly RotateOption<RotateScope>[] = [
    {
      value: RotateScope.Current,
      labelKey: 'PDF_EDITOR_ROTATE_SCOPE_CURRENT',
      icon: 'description',
    },
    { value: RotateScope.All, labelKey: 'PDF_EDITOR_ROTATE_SCOPE_ALL', icon: 'library_books' },
    { value: RotateScope.Pages, labelKey: 'PDF_EDITOR_ROTATE_SCOPE_PAGES', icon: 'filter_list' },
  ];

  protected readonly direction = linkedSignal<boolean, RotateDirection>({
    source: this.open,
    computation: () => RotateDirection.Right,
  });
  protected readonly scope = linkedSignal<boolean, RotateScope>({
    source: this.open,
    computation: () => RotateScope.Current,
  });
  protected readonly range = linkedSignal<boolean, string>({
    source: this.open,
    computation: () => '',
  });
  /** The range error shows once the person tried to apply, then follows what they type. */
  protected readonly tried = linkedSignal<boolean, boolean>({
    source: this.open,
    computation: () => false,
  });

  private readonly edit = computed(() =>
    rotateEditFor({
      direction: this.direction(),
      scope: this.scope(),
      range: this.range(),
      current: this.page(),
      count: this.pageCount(),
    })
  );
  protected readonly rangeError = computed(() => {
    if (this.scope() !== RotateScope.Pages || this.edit()) return null;
    return this.range().trim()
      ? 'PDF_EDITOR_ROTATE_RANGE_INVALID'
      : 'PDF_EDITOR_ROTATE_RANGE_REQUIRED';
  });
  protected readonly showRangeError = computed(() => this.tried() && !!this.rangeError());

  constructor() {
    afterRenderEffect(() => {
      if (!this.open()) return;
      this.panel()?.nativeElement.querySelector<HTMLElement>('input:checked')?.focus();
    });
  }

  protected pickScope(scope: RotateScope): void {
    this.scope.set(scope);
    if (scope !== RotateScope.Pages) return;
    this.panel()?.nativeElement.querySelector<HTMLInputElement>('#rp-range')?.focus();
  }

  protected apply(): void {
    const edit = this.edit();
    if (!edit) {
      this.tried.set(true);
      this.panel()?.nativeElement.querySelector<HTMLInputElement>('#rp-range')?.focus();
      return;
    }
    this.close();
    void this.context.editPages(edit);
  }

  protected close(): void {
    this.open.set(false);
    this.closed.emit();
  }
}
